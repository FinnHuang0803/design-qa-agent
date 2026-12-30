// Runs the design QA agent on one page, one or more rounds, and saves each run (JSON) and its tool log (JSONL).
// The Gemini key is asked for with hidden typing (or read from GEMINI_API_KEY) and never written anywhere.
// save_report asks "y/n" in this terminal before writing a report file (DECISIONS.md 6).
// Usage:
//   node run-agent.mjs --url http://localhost:4320/about-test.html --tag v5-local --outdir eval/results/runs-v5-local
// Options: --prompt prompts/agent-v5.md (default), --thinking <level> (default: medium),
//          --tpm <tokens per minute> (wait between calls to stay under the free-tier limit; does not change the agent),
//          --report v5 (save_report takes one action per compare_to_spec row; default; v4 = the older format)
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { runAgent, readPrompt } from "./lib/agent.mjs";
import { askHidden, ask } from "./lib/gemini.mjs";
import { checkUrl } from "./lib/tools.mjs";

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const url = arg("url");
const tag = arg("tag", "run");
const rounds = Number(arg("rounds", "1"));
const outdir = resolve(arg("outdir", "runs"));
const promptFile = resolve(arg("prompt", "prompts/agent-v5.md"));
const thinking = arg("thinking", "medium");
const reportFormat = arg("report", "v5");
if (!["v4", "v5"].includes(reportFormat)) { console.error("--report must be v4 or v5."); process.exit(1); }
const tpm = arg("tpm") ? Number(arg("tpm")) : null; // free-tier tokens per minute: wait between calls if needed
if (!url || !checkUrl(url).ok) { console.error(`Give --url with http://localhost or http://127.0.0.1 (got ${url}).`); process.exit(1); }

// The local server must be running (node server.mjs in another tab).
try { const r = await fetch(url, { method: "HEAD" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); }
catch (e) { console.error(`Cannot open ${url} (${e.message}). Start the server first: node server.mjs`); process.exit(1); }

const key = process.env.GEMINI_API_KEY || (await askHidden("Gemini API key (paste, then Enter; it is not shown): "));
if (!key) { console.error("No key given."); process.exit(1); }
mkdirSync(outdir, { recursive: true });
const prompt = readPrompt(promptFile);
const task = `Check this page against the design system: ${url}\nThe main viewport is desktop (1440px wide).`;
const approve = async (preview) => {
  const a = await ask(`\n  save_report wants to write a report file (${preview}).\n  Write it? (y/n) `);
  return a.toLowerCase() === "y";
};

for (let n = 1; n <= rounds; n++) {
  const name = rounds > 1 ? `${tag}-run${n}` : tag;
  const logFile = join(outdir, `${name}.log.jsonl`);
  if (existsSync(join(outdir, `${name}.json`))) { console.error(`${name}.json already exists in ${outdir}; not overwriting. Use another --tag.`); process.exit(1); }
  console.log(`\n=== ${name}: ${url} ===`);
  const started = new Date().toISOString();
  const run = await runAgent({ key, prompt, task, logFile, approve, thinkingLevel: thinking, tpm, reportFormat, say: (m) => console.log(m) });
  const record = { name, url, prompt: relative(process.cwd(), promptFile), started, finished: new Date().toISOString(), ...run };
  writeFileSync(join(outdir, `${name}.json`), JSON.stringify(record, null, 2));
  const unsup = run.issues.filter((i) => i.guard.support === "unsupported").length;
  if (run.rowCoverage) console.log(`  rows: ${run.rowCoverage.withAction}/${run.rowCoverage.rows} with an action; ${run.rowActions.filter((r) => r.status === "unsupported_dismiss").length} unsupported_dismiss`);
  console.log(`  done: ${run.stopReason}${run.unfinished ? " (UNFINISHED)" : ""}, ${run.toolCalls} tool calls, ${run.modelCalls} model calls, ${run.tokens.total} tokens, ${run.issues.length} issues (${unsup} unsupported)`);
  if (/^model_error_http_(429|400)$/.test(run.stopReason)) { console.error("  Stopped: 429 / 400 are not retried."); break; }
}
console.log("\nAll done. You can close this tab.");
