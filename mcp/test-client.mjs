// Local test of the MCP server, no AI: starts mcp/server.ts over stdio like Claude Desktop would, lists the tools and
// the prompt, calls every tool once, saves a scripted v5 report and scores it with eval/score.mjs.
// Usage: node mcp/test-client.mjs   (node server.mjs must be running; writes nothing outside a temporary run folder)
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const TASK = resolve(import.meta.dirname, "..");
const TAG = "v5-mcptest"; // the scorer picks version rules from the tag (v5)
const OUT = join(TASK, "eval", "results", `runs-${TAG}`);
const TEST = "http://localhost:4320/about-test.html";
rmSync(OUT, { recursive: true, force: true });
rmSync(OUT + "-other", { recursive: true, force: true });

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " " + extra}`); };
const textOf = (r) => r.content.find((c) => c.type === "text")?.text ?? "";
const json = (r) => JSON.parse(textOf(r));

const client = new Client({ name: "design-qa-test", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(TASK, "mcp", "server.ts"), "--tag", TAG], cwd: TASK, stderr: "inherit" }));

const { tools } = await client.listTools();
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
check("5 tools listed", ["read_design_spec", "screenshot_page", "check_contrast", "compare_to_spec", "save_report"].every((n) => byName[n]) && tools.length === 5, tools.map((t) => t.name).join());
check("save_report is marked as writing, the others read-only", byName.save_report.annotations?.readOnlyHint === false && ["read_design_spec", "screenshot_page", "check_contrast", "compare_to_spec"].every((n) => byName[n].annotations?.readOnlyHint === true));
check("save_report takes rows (v5)", !!byName.save_report.inputSchema.properties.rows);
const { prompts } = await client.listPrompts();
const p = await client.getPrompt({ name: "design_qa", arguments: { url: "http://localhost:4320/about.html" } });
check("prompt design_qa = prompt v5 + the page", prompts.some((x) => x.name === "design_qa") && p.messages[0].content.text.startsWith(readFileSync(join(TASK, "prompts", "agent-v5.md"), "utf8").slice(0, 60)) && p.messages[0].content.text.includes("http://localhost:4320/about.html"));

const call = (name, args) => client.callTool({ name, arguments: args });
const toc = json(await call("read_design_spec", {}));
check("read_design_spec: table of contents", Array.isArray(toc.sections) && toc.sections.some((s) => s.id === "2"));
const s2 = json(await call("read_design_spec", { section: "2" }));
check("read_design_spec: §2 text", s2.id === "2" && s2.text.includes("nothing else is orange"));
const shot = await call("screenshot_page", { url: TEST, viewport: "desktop", theme: "light" });
check("screenshot_page: image + measured data", shot.content.some((c) => c.type === "image" && c.mimeType === "image/jpeg" && c.data.length > 1000) && json(shot).textElementsReturned > 0);
const con = json(await call("check_contrast", { fg: "#A3A3A3", bg: "#F5F3EF", fontSizePx: 15 }));
check("check_contrast: 2.28, fails AA", con.ratio === 2.28 && con.passesAA === false, JSON.stringify(con));
const cmp = json(await call("compare_to_spec", { url: TEST }));
check("compare_to_spec: 22 rows with row_id", cmp.rowCount === 22 && cmp.rows.every((r, i) => r.row_id === `R${i + 1}`), String(cmp.rowCount));
const refused = await call("screenshot_page", { url: "https://example.com/" });
check("non-localhost URL refused (isError)", refused.isError === true && /refused/i.test(textOf(refused)), textOf(refused));
const bad = await client.callTool({ name: "check_contrast", arguments: { fg: 5 } }).then((r) => r, (e) => ({ isError: true, text: e.message }));
check("wrong argument types rejected by the Zod schema", bad.isError === true);

// A scripted final answer: decoys dismissed with their exception sentences, everything else reported.
const rows = cmp.rows.map((r) => {
  if (r.rule === "T11") return { row_id: r.row_id, action: "dismiss", spec_quote: "Accent touches; nothing else is orange", reason: "Section labels may use the accent." };
  if (r.rule === "T12" || r.rule === "F4") return { row_id: r.row_id, action: "dismiss", spec_quote: "Chinese text is set heavier than the Latin text beside it", reason: "Chinese text is set heavier." };
  if (r.rule === "C2" && ["#F5F3EF", "#161514"].includes(r.actual)) return { row_id: r.row_id, action: "ask_human", reason: "Skip link colour is not in the spec." };
  return { row_id: r.row_id, action: "report" };
});
const saved = json(await call("save_report", { rows, issues: [], needs_human: [] }));
check("save_report: report and run record written, every row has an action", saved.saved === true && existsSync(saved.report) && existsSync(saved.runRecord) && saved.rows === "22/22 with an action" && saved.unsupportedDismiss === 0, JSON.stringify(saved));
// A second check, of the clean page: kept apart from the scored test-page runs.
const real = json(await call("compare_to_spec", { url: "http://localhost:4320/about.html" }));
const savedReal = json(await call("save_report", { rows: real.rows.map((r) => ({ row_id: r.row_id, action: "ask_human", reason: "test" })), issues: [], needs_human: [] }));
check("clean page check saved apart (runs-<tag>-other), 6 rows", real.rowCount === 6 && savedReal.runRecord.includes(`runs-${TAG}-other`) && existsSync(savedReal.runRecord.replace(/\.json$/, ".log.jsonl")), JSON.stringify(savedReal));
await client.close();

// The run record scores with the unchanged scorer.
const scored = JSON.parse(execFileSync(process.execPath, [join(TASK, "eval", "score.mjs"), TAG], { cwd: TASK, encoding: "utf8" }));
check("score.mjs scores the MCP run: 10/10 found, decoys 0, wrong_section 0, precision 1", scored.foundRate[0] === "10/10" && scored.decoyHitsAgentJudged === 0 && scored.wrongSection === 0 && scored.precision[0] === 1 && scored.v5RowCoverage[0] === "22/22" && scored.v5DecoyDismissLinesOk === true, JSON.stringify({ f: scored.foundRate, p: scored.precision, d: scored.decoyHits, w: scored.wrongSection }));
check("run record: model claude-desktop, tokens null, log has the compare rows", (() => { const r = JSON.parse(readFileSync(saved.runRecord, "utf8")); const log = readFileSync(join(OUT, `${r.name}.log.jsonl`), "utf8"); return r.model === "claude-desktop" && r.tokens === null && log.includes('"rows":[') && r.client?.name && r.promptUsed?.url === "http://localhost:4320/about.html"; })());

if (process.env.KEEP) process.exit(0);
// Clean up: the temporary run folder, its score files and the report file.
rmSync(OUT, { recursive: true, force: true });
rmSync(OUT + "-other", { recursive: true, force: true });
for (const f of [savedReal.report]) rmSync(f, { force: true });
for (const f of [join(TASK, "eval", "results", `${TAG}.json`), join(TASK, "eval", `needs-review-${TAG}.md`), saved.report]) rmSync(f, { force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
