// Shared QA checks (DECISIONS.md 49): what both brains (the Gemini loop in lib/agent.mjs and the MCP server) do with
// one check's tool results and final answer. Process facts, coverage, the evidence guard and the v5 row actions are
// computed here from the tool data, never taken from the model.
import { measuredToObject, findSpecQuote } from "./tools.mjs";
import { ToolDataCorpus, checkEvidence } from "./guard.mjs";

// Coverage record: only recorded and flagged, never used to stop the agent.
// A section counts as read if it or its parent was read ("7" covers 7.9; reading 7.9 covers a mention of 7.9 only).
const SECTION_RE = /§\s*(\d+(?:\.\d+)*[a-z]?)|\bsections?\s+((?:\d+(?:\.\d+)*[a-z]?)(?:\s*(?:,|and|&)\s*\d+(?:\.\d+)*[a-z]?)*)/gi;
export function sectionsMentioned(text) {
  const out = new Set();
  for (const m of String(text || "").matchAll(SECTION_RE)) {
    if (m[1]) out.add(m[1].toLowerCase());
    if (m[2]) for (const s of m[2].split(/\s*(?:,|and|&)\s*/i)) if (s) out.add(s.toLowerCase());
  }
  return [...out];
}
const isRead = (id, read) => read.some((r) => r === id || id.startsWith(r + ".") || (/^\d+$/.test(id) && r.startsWith(id + ".")));
export function buildCoverage(screenshots, specRead, contrastCalls, summary, issues) {
  const read = specRead.filter((s) => s !== "(contents)").map((s) => s.replace(/^§\s*/, "").toLowerCase());
  const mentioned = sectionsMentioned(summary);
  return {
    contrastCalls,
    screenshots, // "viewport/theme" per successful screenshot
    themesSeen: [...new Set(screenshots.map((s) => s.split("/")[1]))],
    viewportsSeen: [...new Set(screenshots.map((s) => s.split("/")[0]))],
    specSectionsRead: specRead,
    summaryMentionsUnread: mentioned.filter((id) => !isRead(id, read)),
    issuesCitingUnread: [...new Set(issues.map((i) => /(\d+(?:\.\d+)*[a-z]?)/i.exec(i.section)?.[1]?.toLowerCase()).filter((id) => id && !isRead(id, read)))],
  };
}

// v3.1: the process facts in the summary come from the tool log, not from the model,
// so they cannot name a section that was not read or a wrong number of checks.
export function processSummary(specRead, screenshots, toolSequence) {
  const counts = {};
  for (const t of toolSequence) counts[t] = (counts[t] || 0) + 1;
  const sections = specRead.map((s) => (s === "(contents)" ? "contents" : `§${s}`));
  return [
    `Design spec read: ${sections.length ? sections.join(", ") : "nothing"}.`,
    `Screenshots: ${screenshots.length ? screenshots.join(", ") : "none"}.`,
    `Tool calls: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}.`,
  ].join(" ");
}

// v5: turns the model's row actions into report records. A "report" row becomes an issue whose
// element, section, property, value and expected value are copied from the tool row; nothing the model wrote in
// those places is used. A "dismiss" needs a spec_quote found in a section read this run (else unsupported_dismiss).
export function applyRowActions(rows, actions, specRead, corpus) {
  const byId = new Map((rows || []).map((r) => [r.row_id, r]));
  const read = specRead.filter((s) => s !== "(contents)");
  const seen = new Set(), rowActions = [], issuesFromRows = [], unknownRowIds = [], duplicateRowIds = [];
  for (const a of Array.isArray(actions) ? actions : []) {
    const id = String(a?.row_id ?? "");
    const row = byId.get(id);
    if (!row) { unknownRowIds.push(id); continue; }
    if (seen.has(id)) { duplicateRowIds.push(id); continue; } // the first action for a row counts
    seen.add(id);
    const action = ["report", "dismiss", "ask_human"].includes(a.action) ? a.action : "invalid";
    const rec = { row_id: id, action, rule: row.rule, section: String(row.section), property: row.property, actual: String(row.actual),
      expected: String(row.expected ?? ""), selectors: row.selectors, modes: row.modes, reason: a.reason ? String(a.reason) : null, status: "ok" };
    if (action === "dismiss") {
      const q = findSpecQuote(a.spec_quote, read);
      Object.assign(rec, { spec_quote: a.spec_quote ?? null, spec_lines: q.lines, multiple_match: !!q.multipleMatch });
      if (!q.ok) Object.assign(rec, { status: "unsupported_dismiss", statusReason: q.reason });
    }
    if ((action === "dismiss" || action === "ask_human") && !rec.reason) rec.reasonMissing = true;
    if (action === "report") {
      const themes = [...new Set((row.modes || []).map((m) => String(m).split("/")[1]))];
      const measured = { [row.property]: String(row.actual) };
      issuesFromRows.push({ element: row.selectors[0], elements: row.selectors, section: String(row.section), theme: themes.length === 1 ? themes[0] : "both",
        measured, expected: String(row.expected ?? ""), description: rec.reason || `${row.rule}: ${row.property} ${row.actual}, expected ${row.expected}`,
        rowId: id, guard: checkEvidence(measured, corpus) });
    }
    rowActions.push(rec);
  }
  const missing = [...byId.keys()].filter((id) => !seen.has(id));
  return { rowActions, issuesFromRows, rowCoverage: { rows: byId.size, withAction: seen.size, missing, unknownRowIds, duplicateRowIds, complete: byId.size > 0 && missing.length === 0 } };
}

// State of one check: what the tools returned, in order. record() is called after every successful tool call.
export class QaSession {
  constructor() {
    this.corpus = new ToolDataCorpus();
    this.toolSequence = []; // every tool call started, successful or not
    this.screenshots = []; this.specRead = []; this.contrastCalls = 0;
    this.lastRows = null; // rows of the latest compare_to_spec call (v5 row actions point at them)
  }
  start(name) { this.toolSequence.push(name); }
  record(name, args, data) {
    if (name !== "save_report") this.corpus.add(data);
    if (name === "screenshot_page") this.screenshots.push(`${args.viewport || "desktop"}/${args.theme || "light"}`);
    if (name === "read_design_spec") this.specRead.push(args.section ? String(data.id) : "(contents)");
    if (name === "check_contrast") this.contrastCalls++;
    if (name === "compare_to_spec") this.lastRows = data.rows;
  }
  summary() { return processSummary(this.specRead, this.screenshots, this.toolSequence); }
  // The final answer (save_report arguments, or the wrap-up) -> report records.
  // Report fields: element, section, measured, expected, description (+ theme, recorded only).
  // The guard checks the measured values only: they must come from this check's tool data.
  finish(findings, reportFormat = "v4") {
    const issues = (findings?.issues || []).map((i) => {
      const measured = measuredToObject(i.measured);
      const raw = Array.isArray(i.measured) ? undefined : { measuredRaw: i.measured ?? null }; // kept when not a list, for a person to read
      return { element: String(i.element ?? ""), section: String(i.section ?? ""), theme: String(i.theme ?? ""), measured, ...raw,
        expected: String(i.expected ?? ""), description: String(i.description ?? ""), guard: checkEvidence(measured, this.corpus) };
    });
    const v5 = reportFormat === "v5" ? applyRowActions(this.lastRows, findings?.rows, this.specRead, this.corpus) : null;
    if (v5) issues.unshift(...v5.issuesFromRows);
    const summary = this.summary();
    const coverage = buildCoverage(this.screenshots, this.specRead, this.contrastCalls, summary, issues);
    return { issues, needs_human: findings?.needs_human || [], summary, coverage, ...(v5 ? { rowActions: v5.rowActions, rowCoverage: v5.rowCoverage } : {}) };
  }
}
