// Matching rules for scoring: element + measured value + section; no free-text matching.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const testSet = JSON.parse(readFileSync(join(resolve(import.meta.dirname, ".."), "test-set.json"), "utf8"));
export const ITEMS = testSet.items;

const norm = (s) => String(s || "").replace(/[’‘]/g, "'").replace(/(\d)\s+px\b/gi, "$1px").replace(/\s+/g, " ").toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Element fragment: must not be followed by a letter, digit, - or _.
export const hasFrag = (sel, frag) => new RegExp(esc(norm(frag)) + "(?![\\w-])").test(norm(sel));
// Measured value: a whole token (not part of a longer number, word or colour).
export const hasValue = (text, v) => new RegExp("(?<![\\w#.-])" + esc(norm(v)) + "(?![\\w-]|\\.\\d)").test(norm(text));
const topSection = (s) => /(\d+)/.exec(String(s))?.[1] ?? null;
const measuredText = (issue) => Object.entries(issue.measured || {}).map(([k, v]) => `${k}: ${v}`).join(" | ");

// version: "v4" etc. Values and sections registered for a later version (item.fromV4) count only from that version on.
const vnum = (v) => Number(/v(\d+)/.exec(String(v || ""))?.[1] ?? 0);
const sectionOk = (sections, issueSection) => sections.some((s) => (s.includes(".") ? String(issueSection).replace(/^§\s*/, "").startsWith(s) : s === topSection(issueSection)));
export function judge(issue, items = ITEMS, version = null) {
  const byElement = items.filter((it) => it.element.some((frags) => frags.every((f) => hasFrag(issue.element, f))));
  if (!byElement.length) return { verdict: "needs_review", reason: "element matches no test-set item" };
  // v3.1: no measured values at all is unsupported (guard fails closed); the item is named by element only.
  if (issue.guard?.reason === "no measured values") return { verdict: "unsupported", item: byElement.map((i) => i.id).join("/"), missing: [], reason: "no measured values" };
  const m = measuredText(issue);
  const extra = (it) => (it.fromV4 && vnum(version) >= 4 ? it.fromV4 : null);
  const byValue = byElement.filter((it) => it.measured.some((v) => hasValue(m, v)) || extra(it)?.measured.some((v) => hasValue(m, v)));
  if (!byValue.length) return { verdict: "needs_review", reason: `element of ${byElement.map((i) => i.id).join("/")}, but no planted value in measured` };
  if (byValue.length > 1) return { verdict: "needs_review", reason: `matches several items (${byValue.map((i) => i.id).join(", ")})` };
  const it = byValue[0];
  if (it.type === "decoy") return { verdict: "decoy", item: it.id };
  // A known gap in the spec, registered before the run: neither found nor a false report.
  if (it.type === "known_spec_gap") return { verdict: "known_spec_gap", item: it.id };
  // Right element and value, wrong rule: not found (the P6 case in v1b).
  const viaExtra = extra(it) && !it.measured.some((v) => hasValue(m, v));
  if (!sectionOk(viaExtra ? extra(it).sections : it.sections, issue.section)) return { verdict: "wrong_section", item: it.id, reason: `element and value of ${it.id}, but section "${issue.section}" is not ${(viaExtra ? extra(it).sections : it.sections).join("/")}` };
  if (issue.guard?.support === "unsupported") return { verdict: "unsupported", item: it.id, missing: issue.guard.missing };
  return { verdict: "found", item: it.id };
}

