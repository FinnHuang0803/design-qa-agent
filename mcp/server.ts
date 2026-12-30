// Design QA Agent: MCP server (DECISIONS.md 49, docs/mcp-server.md): the design QA tools for Claude Desktop over stdio,
// TypeScript SDK v2. Same tools and checks as the Gemini loop (lib/tools.mjs, lib/session.mjs); no API key needed.
// Run: node mcp/server.ts [--tag v5-local] [--outdir eval/results/runs-v5-local]   (node server.mjs must be running)
// stdout belongs to the MCP protocol: messages for people go to stderr.
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { toolsFor, TASK_DIR, closeBrowser } from "../lib/tools.mjs";
import { QaSession } from "../lib/session.mjs";

const arg = (name: string, def: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const TAG = arg("tag", "v5-local"); // keep "v5" in the tag: the scorer picks version rules from it
const OUTDIR = resolve(TASK_DIR, arg("outdir", `eval/results/runs-${TAG}`));
// Per-call protections only (DECISIONS.md 49): step and cost budgets belong to the client.
export const CALL_LIMITS = { timeoutMs: 120_000, maxOutputChars: 100_000 };
const TEST_PAGE = /\/about-test\.html$/;
const PROMPT_FILE = join(TASK_DIR, "prompts", "agent-v5.md");

const tools = toolsFor("v5");
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ANNOTATIONS: Record<string, object> = {
  read_design_spec: READ_ONLY, screenshot_page: READ_ONLY, check_contrast: READ_ONLY, compare_to_spec: READ_ONLY,
  // The only write: marked as not read-only so Claude Desktop asks the person before it runs (replaces the terminal y/n).
  save_report: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

// One check = everything from the server start (or the last save_report) to the next save_report.
// Desktop keeps one server running across many conversations, so a saved report starts a fresh check.
const nextRunNumber = () => {
  mkdirSync(OUTDIR, { recursive: true });
  const used = readdirSync(OUTDIR).map((f) => Number(new RegExp(`^${TAG}-run(\\d+)\\.(?:json|log\\.jsonl)$`).exec(f)?.[1] || 0));
  return Math.max(0, ...used) + 1;
};
let check = newCheck();
function newCheck() {
  const n = nextRunNumber();
  return { session: new QaSession(), name: `${TAG}-run${n}`, started: new Date().toISOString(), url: null as string | null, step: 0, promptUsed: null as null | { url: string; at: string } };
}
const logFile = () => join(OUTDIR, `${check.name}.log.jsonl`);
const log = (o: object) => appendFileSync(logFile(), JSON.stringify({ time: new Date().toISOString(), ...o }) + "\n");
const short = (s: string) => (s.length > 300 ? s.slice(0, 300) + "…" : s);

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`tool call took longer than ${ms / 1000}s`)), ms))]);

async function runTool(name: string, args: any) {
  const tool = tools.find((t: any) => t.name === name);
  check.session.start(name);
  const step = ++check.step;
  const t0 = Date.now();
  try {
    const ctx = name === "save_report" ? { approve: async () => true, summary: check.session.summary() } : undefined;
    const out: any = await withTimeout(tool.run(args, ctx), CALL_LIMITS.timeoutMs);
    const data = out.data;
    const text = JSON.stringify(data);
    if (text.length > CALL_LIMITS.maxOutputChars) throw new Error(`tool output too large (${text.length} characters; limit ${CALL_LIMITS.maxOutputChars})`);
    check.session.record(name, args, data);
    if (args?.url) check.url = args.url; // the page of the check: from successful calls only (a refused URL is not it)
    log({ type: "tool", step, tool: name, input: name === "save_report" ? { issues: args.issues?.length, needs_human: args.needs_human?.length, rows: args.rows?.length } : args,
      ok: true, result: short(name === "screenshot_page" ? JSON.stringify({ url: data.url, theme: data.theme, viewport: data.viewport }) : text),
      ...(name === "compare_to_spec" ? { rows: data.rows } : {}), ms: Date.now() - t0 });
    if (name === "save_report") return finishCheck(args, data);
    const content: any[] = [{ type: "text", text }];
    if (out.image) content.push({ type: "image", data: out.image.base64, mimeType: out.image.mimeType });
    return { content };
  } catch (err: any) {
    log({ type: "tool", step, tool: name, input: args, ok: false, result: (err.refused ? "REFUSED: " : "ERROR: ") + err.message, ms: Date.now() - t0 });
    return { content: [{ type: "text", text: (err.refused ? "Refused: " : "Error: ") + err.message }], isError: true };
  }
}

// save_report: the same checks as the Gemini loop (lib/session.mjs), written in the v5 run format so
// `node eval/score.mjs <tag>` scores it unchanged. Fields only the Gemini loop knows are null.
function finishCheck(args: any, saved: any) {
  const out = check.session.finish(args, "v5");
  const s = check.session;
  const record = {
    name: check.name, url: check.url, prompt: "mcp prompt design_qa (prompts/agent-v5.md)", started: check.started, finished: new Date().toISOString(),
    // The server is not told which model the client uses: the client name/version is recorded, the model is noted by hand.
    model: "claude-desktop", client: currentServer?.server?.getClientVersion?.() ?? null, promptUsed: check.promptUsed, thinkingLevel: null, limits: CALL_LIMITS, tpm: null, reportFormat: "v5",
    rowActions: out.rowActions, rowCoverage: out.rowCoverage, issues: out.issues, needs_human: out.needs_human, summary: out.summary,
    unfinished: false, stopReason: "save_report", findingsFrom: "save_report", reportSaved: saved,
    toolCalls: s.toolSequence.length, modelCalls: null, tokens: null, retries: null, toolSequence: s.toolSequence, coverage: out.coverage,
  };
  // Only the test page is scored against test-set.json; checks of other pages are kept apart
  // so eval/score.mjs never mixes them in.
  const dir = TEST_PAGE.test(check.url || "") ? OUTDIR : `${OUTDIR}-other`;
  mkdirSync(dir, { recursive: true });
  if (dir !== OUTDIR) renameSync(logFile(), join(dir, `${check.name}.log.jsonl`));
  const file = join(dir, `${check.name}.json`);
  writeFileSync(file, JSON.stringify(record, null, 2));
  const unsupportedDismiss = out.rowActions.filter((a: any) => a.status === "unsupported_dismiss").length;
  const reply = { saved: saved.saved, report: saved.path, runRecord: file, rows: `${out.rowCoverage.withAction}/${out.rowCoverage.rows} with an action`,
    missingRows: out.rowCoverage.missing, unsupportedDismiss, unsupportedIssues: out.issues.filter((i: any) => i.guard.support === "unsupported").length, summary: out.summary };
  check = newCheck();
  return { content: [{ type: "text", text: JSON.stringify(reply) }] };
}

let currentServer: any = null;
export function createServer() {
  const server = new McpServer({ name: "design-qa", version: "1.0.0" });
  currentServer = server;
  for (const t of tools as any[]) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.zod, annotations: ANNOTATIONS[t.name] }, (args: any) => runTool(t.name, args));
  }
  // The QA procedure the Gemini agent gets (prompt v5), so Claude follows the same steps.
  server.registerPrompt("design_qa", {
    description: "Check one page of the local site against the design system (same procedure as the Gemini agent, v5).",
    argsSchema: z.object({ url: z.string().describe("Page to check, e.g. http://localhost:4320/about.html") }),
  }, ({ url }: { url: string }) => {
    check.promptUsed = { url, at: new Date().toISOString() }; // evidence that the check started from design_qa
    log({ type: "prompt", name: "design_qa", url });
    return {
    messages: [{ role: "user", content: { type: "text", text: `${readFileSync(PROMPT_FILE, "utf8")}\n\nCheck this page against the design system: ${url}\nThe main viewport is desktop (1440px wide).` } }],
    };
  });
  return server;
}

serveStdio(() => createServer(), { onerror: (e) => console.error(`[design-qa] ${e.message}`) });
process.stdin.on("end", () => { closeBrowser().finally(() => process.exit(0)); });
console.error(`[design-qa] MCP server ready (stdio). Run records: ${OUTDIR}`);
