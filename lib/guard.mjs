// Evidence guard (DECISIONS.md 10): colour codes, px values and font weights in an issue's evidence must
// appear in data a tool returned in the same run. Otherwise the issue is "unsupported" (not counted as found).

const HEX_RE = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi;
const RGB_RE = /rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/gi;
const PX_RE = /(-?\d+(?:\.\d+)?)\s*px\b/gi;
const NUM_RE = /-?\d+(?:\.\d+)?/g;

export function normHex(h) {
  let s = h.replace("#", "").toUpperCase();
  if (s.length === 3) s = [...s].map((c) => c + c).join("");
  return "#" + s;
}
const rgbToHex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("").toUpperCase();

// Everything a tool returned in this run (JSON of the data, never the image), as a set of colours and numbers.
export class ToolDataCorpus {
  constructor() { this.hex = new Set(); this.nums = []; }
  add(data) {
    const s = typeof data === "string" ? data : JSON.stringify(data);
    for (const m of s.match(HEX_RE) || []) this.hex.add(normHex(m));
    for (const m of s.matchAll(RGB_RE)) this.hex.add(rgbToHex(m[1], m[2], m[3]));
    for (const m of s.match(NUM_RE) || []) this.nums.push(Number(m));
  }
  hasHex(h) { return this.hex.has(h); }
  // px values are compared within 0.5px (the browser reports e.g. 95.9994px for 96px); weights exactly.
  hasNum(n, tol = 0) { return this.nums.some((x) => Math.abs(x - n) <= tol); }
  toJSON() { return { hex: [...this.hex].length, nums: this.nums.length }; }
}

// Values the guard checks in one evidence object: [{ kind, value }].
export function evidenceValues(evidence) {
  const out = [];
  for (const [k, v] of Object.entries(evidence || {})) {
    const s = `${v}`;
    for (const m of s.match(HEX_RE) || []) out.push({ kind: "colour", value: normHex(m), raw: m });
    for (const m of s.matchAll(RGB_RE)) out.push({ kind: "colour", value: rgbToHex(m[1], m[2], m[3]), raw: m[0] });
    for (const m of s.matchAll(PX_RE)) out.push({ kind: "px", value: Number(m[1]), raw: m[0] });
    if (/weight/i.test(k) || /\bweight\b/i.test(s)) {
      // Font weights: 100–950 written without a unit, in a field about weight.
      const noPx = s.replace(PX_RE, " ").replace(HEX_RE, " ");
      for (const m of noPx.match(NUM_RE) || []) { const n = Number(m); if (n >= 100 && n <= 950 && Number.isInteger(n)) out.push({ kind: "weight", value: n, raw: m }); }
    }
  }
  return out;
}

// v3.1: no measured values, or measured that could not be read as a list, is
// "unsupported" (fail closed). Before, it passed as "supported, 0 values checked".
export function checkEvidence(evidence, corpus) {
  const filled = evidence && typeof evidence === "object" && Object.values(evidence).some((v) => String(v ?? "").trim());
  if (!filled) return { support: "unsupported", checked: 0, missing: [], reason: "no measured values" };
  const vals = evidenceValues(evidence);
  const missing = vals.filter((v) => (v.kind === "colour" ? !corpus.hasHex(v.value) : !corpus.hasNum(v.value, v.kind === "px" ? 0.5 : 0)));
  return { support: missing.length ? "unsupported" : "supported", checked: vals.length, missing: missing.map((m) => m.raw) };
}
