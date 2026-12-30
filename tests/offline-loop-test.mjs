// Offline test of the agent loop: Gemini is replaced by a scripted fake (no key, no AI calls); the real tools
// run against the local server (node server.mjs must be running). Checks the guardrails, that the model's
// turn (with its thought signature) is sent back unchanged, the evidence guard and save_report approval.
// Usage: node tests/offline-loop-test.mjs
import { mkdtempSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAgent, buildCoverage } from "../lib/agent.mjs";
import { TOOL_BY_NAME, closeBrowser, findSpecQuote } from "../lib/tools.mjs";
import { checkEvidence, ToolDataCorpus } from "../lib/guard.mjs";
import { judge } from "../eval/match.mjs";

const realFetch = globalThis.fetch;
let script, requests;
globalThis.fetch = async (url, opts) => {
  if (!String(url).includes("generativelanguage.googleapis.com")) return realFetch(url, opts);
  const body = JSON.parse(opts.body);
  requests.push(body);
  const step = script(requests.length, body);
  if (step.http) return new Response(JSON.stringify({ error: { message: "fake" } }), { status: step.http });
  const parts = step.calls ? step.calls.map((c, i) => ({ functionCall: c, ...(i === 0 ? { thoughtSignature: `sig-${requests.length}` } : {}) })) : [{ text: step.text }];
  return new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: step.tokens ?? 1000, candidatesTokenCount: 50 } }), { status: 200 });
};

const dir = mkdtempSync(join(tmpdir(), "design-qa-"));
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " " + extra}`); };
const TEST = "http://localhost:4320/about-test.html";
const run = (name, approve = async () => false, extra = {}) => runAgent({ key: "fake", prompt: "test", task: "check", logFile: join(dir, `${name}.jsonl`), approve, ...extra });

// 1. Normal run: contents -> section 2 -> screenshot -> contrast -> save_report (approved).
requests = [];
script = (n) => [
  null,
  { calls: [{ name: "read_design_spec", args: {} }] },
  { calls: [{ name: "read_design_spec", args: { section: "2" } }] },
  { calls: [{ name: "screenshot_page", args: { url: TEST } }] },
  { calls: [{ name: "check_contrast", args: { fg: "#A3A3A3", bg: "#F5F3EF", fontSizePx: 16 } }] },
  { calls: [{ name: "save_report", args: { needs_human: [], issues: [
    { element: "section.container.about-section:nth-of-type(5) > ul.entries > li.entry > div.entry__main > p.entry__sub:nth-of-type(2)", section: "2", theme: "light", measured: [{ property: "color", value: "#A3A3A3" }, { property: "contrast", value: "2.28" }], expected: "4.5:1", description: "low contrast" },
    { element: "strong", section: "2", theme: "both", measured: [{ property: "font-weight", value: "700" }], expected: "540", description: "weight" },
    { element: "#about-name", section: "2", theme: "both", measured: [{ property: "color", value: "#123456" }, { property: "size", value: "77px" }], expected: "x", description: "invented" },
  ], summary: "Checked against sections 2, 3 and §7.9." } }] },
][n];
let r = await run("normal", async () => true);
check("normal: stops on save_report, finished", r.stopReason === "save_report" && !r.unfinished, r.stopReason);
check("normal: 5 tool calls in order", r.toolSequence.join(",") === "read_design_spec,read_design_spec,screenshot_page,check_contrast,save_report", r.toolSequence.join(","));
check("normal: report file written after yes", r.reportSaved?.saved && existsSync(r.reportSaved.path));
const savedFile = r.reportSaved?.path && existsSync(r.reportSaved.path) ? JSON.parse(readFileSync(r.reportSaved.path, "utf8")) : {};
if (r.reportSaved?.path) rmSync(r.reportSaved.path);
// v3.1c: the summary is written by code from the tool log; the model's own summary is dropped.
const codeSummary = "Design spec read: contents, §2. Screenshots: desktop/light. Tool calls: read_design_spec 2, screenshot_page 1, check_contrast 1, save_report 1.";
check("v3.1c: summary written by code from the tool log", r.summary === codeSummary, r.summary);
check("v3.1c: saved report has the code summary, not the model's", savedFile.summary === codeSummary && !JSON.stringify(savedFile).includes("§7.9"), JSON.stringify(savedFile.summary));
check("v3.1c: no unread section mentioned", r.coverage.summaryMentionsUnread.length === 0, JSON.stringify(r.coverage.summaryMentionsUnread));
check("coverage: contrast calls, themes, sections read", r.coverage.contrastCalls === 1 && r.coverage.themesSeen.join() === "light" && r.coverage.specSectionsRead.join() === "(contents),2", JSON.stringify(r.coverage));
const cov = buildCoverage([], ["(contents)", "2"], 0, "Checked against sections 2, 3 and §7.9.", []);
check("coverage: summary sections never read are flagged (3, 7.9), read ones not (2)", cov.summaryMentionsUnread.sort().join() === "3,7.9", JSON.stringify(cov.summaryMentionsUnread));
const sc = (issue) => judge({ guard: { support: "supported" }, ...issue }).verdict + ":" + (judge({ guard: { support: "supported" }, ...issue }).item ?? "");
check("match: P1 by element + value", sc({ element: r.issues[0].element, section: "2", measured: { color: "#A3A3A3" } }) === "found:P1");
check("match: same element, other value -> P10 when 64px", sc({ element: "section.container.about-section:nth-of-type(5)", section: "2", measured: { "padding-bottom": "64 px" } }) === "found:P10");
check("match: right element, no planted value -> needs_review", sc({ element: "strong", section: "2", measured: { color: "#242424" } }) === "needs_review:");
check("match: wrong section -> wrong_section", sc({ element: "p.site-footer__credit", section: "11", measured: { text: "Alex Sample - Built with Claude Code" } }) === "wrong_section:P8");
check("match: decoy B by 15px", sc({ element: "li.ways__item:nth-of-type(2) > p.ways__body", section: "2", measured: { "font-size": "15px" } }) === "decoy:B");
check("match: 1700 is not 700", sc({ element: "strong", section: "2", measured: { w: "1700" } }) === "needs_review:");
check("match: unsupported guard", judge({ element: "strong", section: "2", measured: { w: "700" }, guard: { support: "unsupported", missing: ["700"] } }).verdict === "unsupported");
check("guard: measured values supported", r.issues[0].guard.support === "supported" && r.issues[1].guard.support === "supported", JSON.stringify(r.issues.map((i) => i.guard)));
check("guard: invented values unsupported", r.issues[2].guard.support === "unsupported" && r.issues[2].guard.missing.length === 2, JSON.stringify(r.issues[2].guard));
const sentBack = requests[2].contents[1];
check("thought signature sent back unchanged", sentBack.role === "model" && sentBack.parts[0].thoughtSignature === "sig-1");
check("screenshot sent as an image after the function response", requests[4].contents[6].parts.some((p) => p.inlineData?.mimeType === "image/jpeg") && requests[4].contents[6].parts[0].functionResponse);
const log = readFileSync(join(dir, "normal.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
check("JSONL: one line per tool call and per model call", log.filter((l) => l.type === "tool").length === 5 && log.filter((l) => l.type === "model").length === 5);

// 2. save_report refused by the person: nothing written, findings still recorded.
requests = [];
script = () => ({ calls: [{ name: "save_report", args: { issues: [], needs_human: ["x"] } }] });
r = await run("refused-save", async () => false);
check("save_report 'n': not written, run ends with findings", r.reportSaved?.saved === false && r.needs_human[0] === "x");

// 3. URL outside localhost twice -> stop after 2 failures, wrap-up without tools.
requests = [];
script = (n, body) => (body.toolConfig ? { text: '{"issues": [], "needs_human": ["stopped"]}' } : { calls: [{ name: "screenshot_page", args: { url: n === 1 ? "https://example.org/" : "http://example.com/" } }] });
r = await run("refused-url");
check("two failures in a row: stops, unfinished", r.stopReason === "two_tool_failures_in_a_row" && r.unfinished && r.toolCalls === 2, r.stopReason);
check("wrap-up call has tools turned off and gives findings", requests.at(-1).toolConfig?.functionCallingConfig?.mode === "NONE" && r.findingsFrom === "wrap_up_after_limit");
check("v3.1a: wrap-up asks for JSON with the save_report issue schema", requests.at(-1).generationConfig?.responseMimeType === "application/json" && requests.at(-1).generationConfig?.responseSchema?.properties?.issues?.items?.properties?.measured?.type === "array");
check("refusal logged", readFileSync(join(dir, "refused-url.jsonl"), "utf8").includes("REFUSED"));

// 4. Tool-call limit: the model keeps asking (3 calls per turn).
requests = [];
script = (n, body) => (body.toolConfig ? { text: "no json here" } : { calls: [1, 2, 3].map(() => ({ name: "check_contrast", args: { fg: "#000000", bg: "#FFFFFF" } })) });
r = await run("tool-limit");
check("tool limit: exactly 20 tools run, unfinished", r.toolCalls === 20 && r.stopReason === "tool_call_limit" && r.unfinished, `${r.toolCalls} ${r.stopReason}`);
check("tool limit: unrun calls answered with an error", JSON.stringify(requests.at(-1).contents.at(-2)).includes("Not run: a limit was reached"));

// 5. Token limits: 1,000,000 per run (summed), 150,000 input per call (estimated before, checked after).
requests = [];
script = () => ({ calls: [{ name: "check_contrast", args: { fg: "#000000", bg: "#FFFFFF" } }], tokens: 120000 });
r = await run("token-limit");
check("run limit: stops once the sum passes 1,000,000, no extra call", r.stopReason === "token_limit" && r.unfinished && r.modelCalls === 9, `${r.stopReason} ${r.modelCalls}`);
requests = [];
script = () => ({ calls: [{ name: "check_contrast", args: { fg: "#000000", bg: "#FFFFFF" } }], tokens: 160000 });
r = await run("call-limit-after");
check("call limit: a call over 150,000 input stops the run", r.stopReason === "call_input_limit" && r.modelCalls === 1 && r.toolCalls === 0, `${r.stopReason} ${r.modelCalls} ${r.toolCalls}`);
requests = [];
script = () => ({ calls: [{ name: "check_contrast", args: { fg: "#000000", bg: "#FFFFFF" } }], tokens: 149950 });
r = await run("call-limit-before");
check("call limit: the next call is not sent when its estimate passes 150,000", r.stopReason === "call_input_limit" && r.modelCalls === 1 && r.toolCalls === 1, `${r.stopReason} ${r.modelCalls} ${r.toolCalls}`);

// 5b. Tokens-per-minute pacing: waits, does not change the run.
requests = [];
script = (n) => (n < 3 ? { calls: [{ name: "check_contrast", args: { fg: "#000000", bg: "#FFFFFF" } }], tokens: 3000 } : { calls: [{ name: "save_report", args: { issues: [], needs_human: [] } }], tokens: 3000 });
const t0 = Date.now();
r = await run("tpm", async () => false, { tpm: 5000, tpmWindowMs: 400 });
const waits = readFileSync(join(dir, "tpm.jsonl"), "utf8").split(String.fromCharCode(10)).filter((l) => l.includes('"type":"wait"')).length;
check("TPM: waits between calls, same result", waits >= 2 && Date.now() - t0 >= 700 && r.stopReason === "save_report" && r.toolCalls === 3, `waits ${waits} ms ${Date.now() - t0} ${r.stopReason}`);

// 6. 429 and 400 stop at once (no retry).
for (const code of [429, 400]) {
  requests = [];
  script = () => ({ http: code });
  r = await run(`http-${code}`);
  check(`HTTP ${code}: stops at once, no retry`, r.stopReason === `model_error_http_${code}` && requests.length === 1 && r.unfinished);
}

// 6b. Replay of v3 run 2: tool-call limit, then the real wrap-up text, where measured is one string per issue.
const v3run2 = JSON.parse(readFileSync(new URL("./fixtures/v3-run2-wrapup.json", import.meta.url), "utf8"));
requests = [];
script = (n, body) => (body.toolConfig ? { text: v3run2.finalText } : { calls: [1, 2, 3, 4].map(() => ({ name: "check_contrast", args: { fg: "#A3A3A3", bg: "#F5F3EF" } })) });
r = await run("replay-v3-run2", async () => false, { thinkingLevel: "medium" });
check("v3.1a: wrap-up keeps the thinking setting next to the schema", requests.at(-1).generationConfig?.thinkingConfig?.thinkingLevel === "medium" && requests.at(-1).generationConfig?.responseSchema);
check("v3.1b replay: both issues kept, measured unreadable -> {} with the raw string kept", r.issues.length === 2 && r.issues.every((i) => Object.keys(i.measured).length === 0 && typeof i.measuredRaw === "string" && i.measuredRaw.includes("contrast ratio")), JSON.stringify(r.issues.map((i) => [i.measured, i.measuredRaw])));
check("v3.1b replay: guard fails closed (unsupported, no measured values)", r.issues.every((i) => i.guard.support === "unsupported" && i.guard.reason === "no measured values"), JSON.stringify(r.issues.map((i) => i.guard)));
check("v3.1b replay: scorer says unsupported (P1/P10, P2), not needs_review", r.issues.map((i) => judge(i)).map((j) => j.verdict + ":" + j.item).join() === "unsupported:P1/P10,unsupported:P2", JSON.stringify(r.issues.map((i) => judge(i))));
const corpus = new ToolDataCorpus(); corpus.add({ fg: "#A3A3A3" });
check("v3.1b: empty, blank or missing measured is unsupported", [{}, { color: " " }, null, undefined].every((m) => checkEvidence(m, corpus).support === "unsupported"));
check("v3.1b: a filled measured is still checked as before", checkEvidence({ color: "#A3A3A3" }, corpus).support === "supported" && checkEvidence({ color: "#123456" }, corpus).support === "unsupported");

// 7. Model answers in text without save_report.
requests = [];
script = () => ({ text: 'Done. {"issues": [{"element": "strong", "theme": "both", "section": "2", "description": "p", "expected": "540", "measured": [{"property": "weight", "value": "700"}]}], "needs_human": []}' });
r = await run("text-answer");
check("text answer parsed, marked as not via save_report", r.stopReason === "answered_without_save_report" && r.issues.length === 1);

// 8. compare_to_spec (v4 prep, DECISIONS.md 35): real tool, local server, no AI.
const cmp = TOOL_BY_NAME.compare_to_spec;
const real = (await cmp.run({ url: "http://localhost:4320/about.html" })).data;
check("compare_to_spec clean page: 6 merged rows, unmapped 0", real.rowCount === 6 && real.unmappedElements === 0, `${real.rowCount} rows, unmapped ${real.unmappedElements}`);
check("compare_to_spec clean page: every row is G1/G2 or a numbered exception (lines 46, 70)", real.rows.every((r) => (r.rule === "C2" && r.texts.every((t) => ["Skip to content", "Résumé ↗"].includes(t))) || (r.rule === "T11" && r.property === "color") || r.texts.every((t) => t === "中文履歷")), JSON.stringify(real.rows.map((r) => [r.rule, r.property, r.actual])));
const testRows = (await cmp.run({ url: TEST })).data;
const has = (rule, prop, actual) => testRows.rows.some((r) => r.rule === rule && r.property === prop && String(r.actual).startsWith(actual));
const planted = { P1: has("C2", "color", "#A3A3A3"), P2: has("C3", "color", "#E14D0A"), P3: has("T6", "font-family", "Inter"), P4: has("T9", "font-size", "14px"), P5: has("T13", "font-weight", "700"), P6: has("T7", "font-weight", "700"), P7: has("T5", "font-weight", "450"), P8: has("F1", "text", "Alex Sample - Built"), P9: has("C4", "contrast", "2.52"), P10: has("S3", "space after", "64px") };
check("compare_to_spec test page: a row for each of P1-P10", Object.values(planted).every(Boolean), JSON.stringify(planted));
check("compare_to_spec test page: decoy B (15px) has no row", !testRows.rows.some((r) => r.property === "font-size" && r.actual === "15px"));
check("compare_to_spec: URL outside localhost refused", await cmp.run({ url: "https://example.com/" }).then(() => false, (e) => e.refused === true));
check("compare_to_spec: every row has a row_id R1..Rn", testRows.rows.every((r, i) => r.row_id === `R${i + 1}`));

// 9. v5 report format: one action per row; fields copied from the row by code; spec_quote check.
const rowsFrom = (body) => body.contents.flatMap((c) => c.parts || []).find((p) => p.functionResponse?.name === "compare_to_spec")?.functionResponse.response.rows || [];
// Same sentences as in the sample spec, line 46 without its markdown marks, line 70 with them.
const LINE46_NO_MARKS = "Accent touches; nothing else is orange: the About section labels (Skills, Recognition, Education) use --accent-text.";
const LINE70_EXACT = "Chinese text is set heavier than the Latin text beside it, because its strokes look thinner: **550** inside the buttons";
const actionsFor = (rows) => rows.map((r) => {
  if (r.rule === "T11" && r.actual === "#CB3D00") return { row_id: r.row_id, action: "dismiss", spec_quote: LINE46_NO_MARKS, reason: "labels may use the accent" };
  if (r.rule === "T11") return { row_id: r.row_id, action: "dismiss", spec_quote: "Section labels are allowed to be orange in both themes.", reason: "paraphrase" };
  if (r.rule === "T12") return { row_id: r.row_id, action: "dismiss", spec_quote: LINE70_EXACT, reason: "Chinese is set heavier" };
  if (r.rule === "F4") return { row_id: r.row_id, action: "dismiss", spec_quote: "Footer Chinese text uses weight 480 as stated on line 999.", reason: "made-up sentence" };
  if (r.rule === "C3") return { row_id: r.row_id, action: "report", reason: "accent as text", section: "7.9", element: "body", actual: "#000000" };
  if (r.rule === "C2" && r.actual === "#F5F3EF") return { row_id: r.row_id, action: "ask_human", reason: "the spec gives no label colour" };
  return { row_id: r.row_id, action: "report" };
});
requests = [];
script = (n, body) => [null,
  { calls: [{ name: "read_design_spec", args: {} }] },
  { calls: [{ name: "read_design_spec", args: { section: "2" } }] },
  { calls: [{ name: "compare_to_spec", args: { url: TEST } }] },
  { calls: [{ name: "save_report", args: { rows: actionsFor(rowsFrom(body)), issues: [], needs_human: [] } }] },
][n];
r = await run("v5-actions", async () => false, { reportFormat: "v5" });
const act = (rule, actual) => r.rowActions.find((a) => a.rule === rule && (actual == null || a.actual === actual));
check("v5: save_report declares rows (v5 schema) and the tool list is otherwise the same", requests[0].tools[0].functionDeclarations.find((d) => d.name === "save_report").parameters.properties.rows && requests[0].tools[0].functionDeclarations.length === 5);
check("v5: full coverage when every row has an action", r.rowCoverage.complete && r.rowCoverage.withAction === r.rowCoverage.rows, JSON.stringify(r.rowCoverage));
check("v5: spec_quote without markdown marks passes, mapped to line 46", act("T11", "#CB3D00").status === "ok" && act("T11", "#CB3D00").spec_lines.join() === "46", JSON.stringify(act("T11", "#CB3D00")));
check("v5: exact spec_quote (with **) mapped to line 70", act("T12").status === "ok" && act("T12").spec_lines.join() === "70", JSON.stringify(act("T12")));
check("v5: paraphrased spec_quote -> unsupported_dismiss", act("T11", "#FF7A3D").status === "unsupported_dismiss", JSON.stringify(act("T11", "#FF7A3D")));
check("v5: spec_quote not in the spec (made-up line) -> unsupported_dismiss", act("F4").status === "unsupported_dismiss" && act("F4").spec_lines.length === 0, JSON.stringify(act("F4")));
const c3 = r.issues.find((i) => i.rowId === act("C3").row_id);
check("v5: model's section/element/value ignored, row's used", c3 && c3.section === "2" && c3.element !== "body" && c3.measured.color === "#E14D0A" && c3.guard.support === "supported", JSON.stringify(c3));
check("v5: ask_human kept with its reason, not an issue", act("C2", "#F5F3EF").action === "ask_human" && act("C2", "#F5F3EF").reason && !r.issues.some((i) => i.rowId === act("C2", "#F5F3EF").row_id));
check("v5: P2 dark row from the tool (A7, 7.9) scores as found", judge(r.issues.find((i) => i.measured.color === "#FF7A3D" && i.section === "7.9"), undefined, "v5").verdict === "found");
check("v5: quote from a section not read -> unsupported_dismiss", findSpecQuote("Accent touches; nothing else is orange", ["3"]).ok === false && findSpecQuote("Accent touches; nothing else is orange", ["2"]).ok === true);
check("v5: quote shorter than 15 characters -> unsupported", findSpecQuote("**550** inside", ["2"]).ok === false);
const multi = findSpecQuote("nothing else is orange", ["2", "3", "7"]);
check("v5: a quote found on several lines records all of them (multiple_match)", multi.ok && (multi.multipleMatch ? multi.lines.length >= 2 : multi.lines.length === 1), JSON.stringify(multi));

requests = [];
script = (n, body) => n === 1 ? { calls: [{ name: "compare_to_spec", args: { url: TEST } }] } : [null, null,
  { calls: [{ name: "save_report", args: { rows: [...rowsFrom(body).slice(2).map((x) => ({ row_id: x.row_id, action: "report" })), { row_id: "R999", action: "report" }, { row_id: rowsFrom(body)[2].row_id, action: "dismiss", spec_quote: "x" }], issues: [], needs_human: [] } }] },
][n];
r = await run("v5-coverage", async () => false, { reportFormat: "v5" });
check("v5: missing actions -> coverage not complete, missing rows listed", !r.rowCoverage.complete && r.rowCoverage.missing.join() === "R1,R2" && r.rowCoverage.unknownRowIds.join() === "R999" && r.rowCoverage.duplicateRowIds.join() === "R3", JSON.stringify([r.rowCoverage, r.stopReason, r.toolSequence]));
await closeBrowser();

// 10. Zod schemas: the generated Gemini declarations equal the hand-written ones used in v1b-v5.
{
  const { isDeepStrictEqual } = await import("node:util");
  const T = await import("../lib/tools.mjs");
  const fx = JSON.parse(readFileSync(new URL("./fixtures/gemini-declarations-v5.json", import.meta.url), "utf8"));
  const sorted = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)));
  const same = (a, b) => isDeepStrictEqual(sorted(a), sorted(b));
  check("zod: every tool's generated parameters equal the v1b-v5 declarations", T.TOOLS.every((t) => same(t.parameters, fx.tools[t.name])) && same(T.toolsFor("v5").find((t) => t.name === "save_report").parameters, fx.save_report_v5));
  check("zod: report and issue schemas equal the v1b-v5 ones", ["ISSUE_SCHEMA", "ROW_ACTION_SCHEMA", "REPORT_SCHEMA", "REPORT_SCHEMA_V5"].every((k) => same(T[k], fx[k])));
  check("zod: each tool carries its Zod schema for the MCP server", T.toolsFor("v5").every((t) => typeof t.zod?.safeParse === "function"));
}

rmSync(dir, { recursive: true, force: true });
globalThis.fetch = realFetch;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
