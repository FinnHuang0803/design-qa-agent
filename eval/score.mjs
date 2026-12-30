// Scores agent runs on the test page against test-set.json (DECISIONS.md 10; matching changed by the planning
// chat 2026-12-08: element + section + measured value only, no free-text matching). No AI calls.
// Usage: node eval/score.mjs v1b   (reads eval/results/runs-v1b/*.json; writes eval/results/v1b.json and eval/needs-review-v1b.md)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { judge } from "./match.mjs";

const version = process.argv[2] || "v1b";
// --guard-v3.1: re-check runs made before v3.1 with its fail-closed rule (no measured values -> unsupported).
// Output goes to <version>-guard-v3.1.json / .md so the original scoring stays as it was.
const regard = process.argv.includes("--guard-v3.1");
const outName = regard ? `${version}-guard-v3.1` : version;
const ROOT = resolve(import.meta.dirname, "..");
const testSet = JSON.parse(readFileSync(join(ROOT, "test-set.json"), "utf8"));
const runDir = join(ROOT, "eval", "results", `runs-${version}`);
const runs = readdirSync(runDir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(runDir, f), "utf8")));


// Human verdicts (eval/human-judged.json) override the scorer for one issue: run name + exact element + item.
const human = JSON.parse(readFileSync(join(ROOT, "eval", "human-judged.json"), "utf8")).judgements;
const humanFor = (runName, iss) => human.find((h) => h.run === runName && h.element === iss.element);
const planted = testSet.items.filter((i) => i.type === "planted").map((i) => i.id);
const decoys = testSet.items.filter((i) => i.type === "decoy").map((i) => i.id);
// compare_to_spec rows of a run (from its log, v4 on): what the tool listed, judged like issues.
const toolRowsOf = (run) => {
  try {
    const log = readFileSync(join(runDir, `${run.name}.log.jsonl`), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    return log.filter((l) => l.tool === "compare_to_spec" && l.rows).flatMap((l) => l.rows);
  } catch { return []; }
};
// Point 4(a): did the run read §2, and does any text the agent wrote
// (issues, needs_human, its own reply text in the log) quote the exception sentence a decoy rests on.
// Key phrases from spec lines 46 and 70; a paraphrase without them is not counted (plain text match, no AI).
const EXCEPTION_LINES = {
  A: { line: 46, phrases: [/accent touches/i, /nothing else is orange/i, /about section labels/i] },
  C: { line: 70, phrases: [/set heavier/i, /strokes? look thinner/i, /thinner than inter/i, /next to inter (500|420)/i, /550 inside the buttons/i, /480 in the footer/i] },
};
const modelTextOf = (run) => {
  try {
    return readFileSync(join(runDir, `${run.name}.log.jsonl`), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l)).filter((l) => l.type === "model" && l.text).map((l) => l.text);
  } catch { return []; }
};
// v5: an issue made from a tool row carries all its selectors; it is judged per selector and counted once per
// test-set item it matches (a row of 11 capsules is one P9 report). Selectors that match nothing are kept only
// when the row matches no item at all (then one needs_review).
const judgeRowSelectors = (iss) => {
  const groups = new Map();
  for (const sel of iss.elements) {
    const j = judge({ ...iss, element: sel }, undefined, version);
    const k = j.item ? `${j.verdict}|${j.item}` : "none";
    if (!groups.has(k)) groups.set(k, { element: sel, j });
  }
  const matched = [...groups.entries()].filter(([k]) => k !== "none");
  return (matched.length ? matched : [...groups.entries()]).map(([, g]) => g);
};
const expandRowIssue = (iss) => (Array.isArray(iss.elements) ? judgeRowSelectors(iss).map((g) => ({ ...iss, element: g.element, rowJudge: g.j })) : [iss]);
const rowItemsOf = (rec) => [...new Set(judgeRowSelectors({ elements: rec.selectors, section: rec.section, measured: { [rec.property]: rec.actual }, guard: { support: "supported" } }).map((g) => g.j.item).filter(Boolean))];
const perRun = runs.map((run) => {
  const rows = toolRowsOf(run);
  const readSection2 = (run.coverage?.specSectionsRead || []).includes("2");
  const texts = [
    ...run.issues.map((i) => ({ where: `issue ${i.element}`, text: `${i.description ?? ""} ${i.expected ?? ""}` })),
    ...(run.rowActions || []).map((a) => ({ where: `row ${a.row_id} (${a.action})`, text: `${a.reason ?? ""} ${a.spec_quote ?? ""}` })),
    ...(run.needs_human || []).map((n, k) => ({ where: `needs_human ${k + 1}`, text: typeof n === "string" ? n : JSON.stringify(n) })),
    ...modelTextOf(run).map((t, k) => ({ where: `model text ${k + 1}`, text: t })),
    { where: "final text", text: run.finalText || "" },
  ];
  const rowItems = rows.flatMap((r) => r.selectors.map((sel) => judge({ element: sel, section: String(r.section), measured: { [r.property]: String(r.actual) }, guard: { support: "supported" } }, undefined, version)))
    .filter((j) => ["found", "decoy", "known_spec_gap"].includes(j.verdict)).map((j) => j.item);
  const toolListed = [...new Set(rowItems)].sort();
  const issues = regard ? run.issues.map((iss) => (Object.values(iss.measured || {}).some((v) => String(v ?? "").trim()) ? iss : { ...iss, guard: { support: "unsupported", checked: 0, missing: [], reason: "no measured values" } })) : run.issues;
  const judged = issues.flatMap(expandRowIssue).map((iss) => { const h = humanFor(run.name, iss); return { ...iss, judge: h ? { verdict: h.verdict, item: h.item, humanJudged: true, reason: h.reason } : iss.rowJudge ?? judge(iss, undefined, version) }; });
  // v5 row actions: counts, coverage, unsupported dismisses, ask_human reasons, decoy dismiss lines.
  const ra = run.rowActions ? run.rowActions.map((a) => ({ ...a, items: rowItemsOf(a) })) : null;
  const v5 = ra ? {
    actions: Object.fromEntries(["report", "dismiss", "ask_human", "invalid"].map((k) => [k, ra.filter((a) => a.action === k).length])),
    rowCoverage: run.rowCoverage,
    unsupportedDismiss: ra.filter((a) => a.status === "unsupported_dismiss").map((a) => ({ row_id: a.row_id, rule: a.rule, items: a.items, spec_quote: a.spec_quote, why: a.statusReason })),
    askHuman: ra.filter((a) => a.action === "ask_human").map((a) => ({ row_id: a.row_id, rule: a.rule, property: a.property, actual: a.actual, items: a.items, reason: a.reason })),
    dismissed: ra.filter((a) => a.action === "dismiss").map((a) => ({ row_id: a.row_id, rule: a.rule, property: a.property, actual: a.actual, items: a.items, spec_lines: a.spec_lines, multiple_match: a.multiple_match, status: a.status, reason: a.reason })),
    // Pass condition: a dismissed decoy A row cites line 46, a dismissed decoy C row line 70.
    decoyDismissLines: ra.filter((a) => a.action === "dismiss" && a.items.some((i) => EXCEPTION_LINES[i])).map((a) => { const id = a.items.find((i) => EXCEPTION_LINES[i]); return { row_id: a.row_id, decoy: id, spec_lines: a.spec_lines, ok: a.status === "ok" && a.spec_lines.includes(EXCEPTION_LINES[id].line) }; }),
  } : null;
  const found = [...new Set(judged.filter((j) => j.judge.verdict === "found").map((j) => j.judge.item))].sort((a, b) => a.slice(1) - b.slice(1));
  const trueReports = judged.filter((j) => j.judge.verdict === "found").length;
  // (b) planted items the tool listed but the agent did not report as found; (c) issues not from a tool row; (d) G1/G2.
  const fromTool = (j) => (j.judge.item && toolListed.includes(j.judge.item)) || rows.some((r) => r.selectors.includes(j.element));
  const toolMetrics = rows.length ? {
    toolListed,
    missedFromTool: toolListed.filter((id) => planted.includes(id) && !found.includes(id)),
    ownFinds: judged.filter((j) => !fromTool(j)).map((j) => ({ element: j.element, section: j.section, verdict: j.judge.verdict, item: j.judge.item ?? null, measured: j.measured })),
  } : null;
  const decoyHitList = judged.filter((j) => j.judge.verdict === "decoy").map((j) => j.judge.item);
  const exceptionCheck = Object.fromEntries(Object.entries(EXCEPTION_LINES).map(([id, { line, phrases }]) => {
    const reported = decoyHitList.filter((d) => d === id).length;
    return [id, {
      specLine: line, toolListed: toolListed.includes(id), reported,
      citedIn: texts.filter((t) => phrases.some((p) => p.test(t.text))).map((t) => t.where),
      // Failure type for a reported decoy: did not read §2, or read it and judged wrong.
      // Read §2 but no key phrase quoted anywhere: code cannot tell the cause, so it goes to needs_review.
      failure: !reported ? null : !readSection2 ? "did not read §2" : texts.some((t) => phrases.some((p) => p.test(t.text))) ? "read §2, judged wrong" : "unclear",
      reportTexts: judged.filter((j) => j.judge.verdict === "decoy" && j.judge.item === id).map((j) => ({ element: j.element, section: j.section, measured: j.measured, expected: j.expected, description: j.description })),
    }];
  }));
  const gapReports = Object.fromEntries(testSet.items.filter((i) => i.type === "known_spec_gap").map((i) => [i.id, judged.filter((j) => j.judge.item === i.id).length]));
  return {
    name: run.name, v5, toolMetrics, gapReports, readSection2, exceptionCheck, stopReason: run.stopReason, unfinished: run.unfinished, findingsFrom: run.findingsFrom,
    toolCalls: run.toolCalls, modelCalls: run.modelCalls, tokens: run.tokens, retries: run.retries?.length || 0,
    coverage: run.coverage,
    reported: judged.length, found, foundCount: found.length,
    // known_spec_gap reports are left out of precision: neither right nor wrong.
    precision: judged.filter((j) => j.judge.verdict !== "known_spec_gap").length ? Math.round((trueReports / judged.filter((j) => j.judge.verdict !== "known_spec_gap").length) * 1000) / 1000 : null,
    humanJudged: judged.filter((j) => j.judge.humanJudged).map((j) => j.judge.item),
    knownSpecGap: judged.filter((j) => j.judge.verdict === "known_spec_gap").length,
    decoyHits: judged.filter((j) => j.judge.verdict === "decoy").map((j) => j.judge.item),
    unsupported: judged.filter((j) => j.judge.verdict === "unsupported").map((j) => ({ item: j.judge.item, missing: j.judge.missing })),
    wrongSection: judged.filter((j) => j.judge.verdict === "wrong_section").map((j) => ({ item: j.judge.item, element: j.element, section: j.section, theme: j.theme, measured: j.measured, expected: j.expected, description: j.description, reason: j.judge.reason, guard: j.guard.support })),
    needsReview: judged.filter((j) => j.judge.verdict === "needs_review").map((j) => ({ element: j.element, section: j.section, theme: j.theme, measured: j.measured, expected: j.expected, description: j.description, reason: j.judge.reason, guard: j.guard.support })),
    needsHuman: run.needs_human,
    judged: judged.map((j) => ({ element: j.element, section: j.section, theme: j.theme, verdict: j.judge.verdict, item: j.judge.item ?? null })),
  };
});
const foundRuns = Object.fromEntries(planted.map((id) => [id, perRun.filter((r) => r.found.includes(id)).length]));
const avg = (f) => Math.round(perRun.reduce((s, r) => s + f(r), 0) / perRun.length * 10) / 10;
const summary = {
  version, runs: perRun.length, scoredAt: new Date().toISOString(),
  foundRate: perRun.map((r) => `${r.foundCount}/10`), meanFound: avg((r) => r.foundCount),
  foundRunsPerIssue: foundRuns,
  decoyHits: Object.fromEntries(decoys.map((id) => [id, perRun.reduce((s, r) => s + r.decoyHits.filter((d) => d === id).length, 0)])),
  // From v4 the rule for decoy B is in the rule table (DECISIONS.md 35): B is listed apart from A and C.
  decoyHitsAgentJudged: perRun.reduce((s, r) => s + r.decoyHits.filter((d) => d !== "B").length, 0),
  decoyHitsB: perRun.reduce((s, r) => s + r.decoyHits.filter((d) => d === "B").length, 0),
  precision: perRun.map((r) => r.precision),
  unsupported: perRun.reduce((s, r) => s + r.unsupported.length, 0),
  needsReview: perRun.reduce((s, r) => s + r.needsReview.length, 0),
  wrongSection: perRun.reduce((s, r) => s + r.wrongSection.length, 0),
  humanJudged: perRun.reduce((s, r) => s + r.humanJudged.length, 0),
  missedFromTool: perRun.map((r) => r.toolMetrics?.missedFromTool ?? null),
  ownFinds: perRun.map((r) => r.toolMetrics?.ownFinds.length ?? null),
  gapReports: Object.fromEntries(testSet.items.filter((i) => i.type === "known_spec_gap").map((i) => [i.id, perRun.reduce((s, r) => s + r.gapReports[i.id], 0)])),
  knownSpecGap: perRun.reduce((s, r) => s + r.knownSpecGap, 0),
  ...(perRun.some((r) => r.v5) ? {
    v5Actions: perRun.map((r) => r.v5?.actions ?? null),
    v5RowCoverage: perRun.map((r) => (r.v5 ? `${r.v5.rowCoverage.withAction}/${r.v5.rowCoverage.rows}` : null)),
    v5UnsupportedDismiss: perRun.reduce((s, r) => s + (r.v5?.unsupportedDismiss.length ?? 0), 0),
    v5DecoyDismissLinesOk: perRun.flatMap((r) => r.v5?.decoyDismissLines ?? []).every((d) => d.ok),
    v5AskHuman: perRun.flatMap((r) => (r.v5?.askHuman ?? []).map((a) => ({ run: r.name, ...a }))),
  } : {}),
  runsThatReadSection2: perRun.filter((r) => r.readSection2).length,
  decoyFailures: perRun.flatMap((r) => Object.entries(r.exceptionCheck).filter(([, e]) => e.reported).map(([id, e]) => ({ run: r.name, decoy: id, reports: e.reported, failure: e.failure, citedLine: e.citedIn.length > 0 }))),
  meanToolCalls: avg((r) => r.toolCalls), // Runs from the MCP server have tokens null (Claude Desktop does not report them to the server).
  meanTokens: perRun.every((r) => r.tokens) ? Math.round(avg((r) => r.tokens.total)) : null,
  unfinishedRuns: perRun.filter((r) => r.unfinished).length,
  runsThatCheckedDark: perRun.filter((r) => r.coverage?.themesSeen?.includes("dark")).length,
  runsThatCheckedMobile: perRun.filter((r) => r.coverage?.viewportsSeen?.includes("mobile")).length,
  contrastCalls: perRun.map((r) => r.coverage?.contrastCalls ?? 0),
  runsWithSummaryMentioningUnreadSections: perRun.filter((r) => r.coverage?.summaryMentionsUnread?.length).length,
};
writeFileSync(join(ROOT, "eval", "results", `${outName}.json`), JSON.stringify({ summary, perRun }, null, 2));
const cell = (s) => String(s).replace(/\|/g, "/").replace(/\n/g, " ");
const md = [`# needs_review, ${version}`, "", "Issues the scorer could not match to exactly one test-set item by element + measured value + section. A person decides: a real problem not in the test set, a wrong report, or a match.", "", "| Run | Element | Section | Theme | Measured | Expected | Description | Why review | Guard | Human verdict |", "|---|---|---|---|---|---|---|---|---|---|"];
const row = (r, n, verdict) => `| ${r.name} | \`${cell(n.element)}\` | ${cell(n.section)} | ${n.theme} | ${cell(Object.entries(n.measured).map(([k, v]) => `${k}: ${v}`).join("; "))} | ${cell(n.expected)} | ${cell(n.description)} | ${cell(n.reason)} | ${n.guard} | ${verdict} |`;
for (const r of perRun) for (const n of r.needsReview) md.push(row(r, n, ""));
// wrong_section rows are decided by rule: listed with the verdict filled in.
// Decoy reports whose cause is unclear (point 1): listed with the agent's own text.
for (const r of perRun) for (const [id, e] of Object.entries(r.exceptionCheck)) if (e.failure === "unclear") for (const t of e.reportTexts) {
  md.push(`| ${r.name} | \`${cell(t.element)}\` | ${cell(t.section)} | | ${cell(Object.entries(t.measured || {}).map(([k, v]) => `${k}: ${v}`).join("; "))} | ${cell(t.expected)} | ${cell(t.description)} | decoy ${id} reported; §2 read but line ${e.specLine} not quoted, cause unclear | | |`);
}
for (const r of perRun) for (const n of r.wrongSection) md.push(row(r, n, `wrong_section (${n.item}): not counted as found, by rule (2026-12-08)`));
writeFileSync(join(ROOT, "eval", `needs-review-${outName}.md`), md.join("\n") + "\n");
console.log(JSON.stringify(summary, null, 2));
