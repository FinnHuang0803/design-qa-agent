// compare_to_spec (v4 prep): code compares the measured page with spec-rules.json and
// returns the differences, merged by rule + property + measured value. No AI.
// Rules: DECISIONS.md 35. Roles: lib/tools.mjs roleOf.
import { readFileSync } from "node:fs";
import { contrast } from "./tools.mjs"; // used at run time only (tools.mjs imports this file too)

export const SPEC_RULES = JSON.parse(readFileSync(new URL("../spec-rules.json", import.meta.url), "utf8"));
const RULE = Object.fromEntries(SPEC_RULES.rules.map((r) => [r.id, r]));
const tok = (name, theme) => SPEC_RULES.tokens[name][theme];
const colourOf = (role, theme) => tok(role.startsWith("--") ? role : SPEC_RULES.colourRoles[role], theme);

// Role -> rules, most specific first: a property is taken from the first rule that has it.
const ROLE_RULES = {
  "name in nav": ["T3"], "nav item": ["T4"], "nav item, selected": ["T5"], "hero / page title": ["T6"],
  "section heading, major": ["T7"], "section heading, minor": ["T8"], "lead paragraph": ["T9"], body: ["T10"],
  "button label, primary": ["T12"], "button label, secondary": ["T12"], emphasis: ["T13"],
  "footer link": ["F3"], "footer credit": ["F3"], "section label": ["T11"], capsule: ["K1"],
  "place line": ["A1"], "How I work title": ["A3"], "How I work body": ["A4"], "skill group label": ["A5"],
  "entry first line": ["A6"], "entry second line": ["A7"], "entry years": ["A8"], "closing line": ["A9"], "analytics note": ["A10"],
  "skip link": [], // no style in the spec: known_spec_gap G2
};
// Rules this tool does not check (the measurement has no data for them, or no element has their role).
export const NOT_CHECKED = ["S2", "S4", "S5", "S6", "N2", "N3", "N4", "K2", "T8"];

const px = (v) => parseFloat(v);
const PX_TOL = 0.5;

/** m: measurement from openAndMeasure(..., { withRoles: true }). Returns raw rows and merged rows for one mode. */
export function compareToSpec(m, { theme, viewport }) {
  const rows = [];
  const add = (el, property, actual, expected, ruleId) => {
    const r = RULE[ruleId];
    rows.push({ selector: el.selector, text: el.text, role: el.role ?? "unmapped", property, actual, expected, rule: ruleId,
      section: r.section, line: r.line ?? r.lines, page: r.page, theme, viewport });
  };
  const inRange = (actual, want, fluidMin) => {
    if (typeof want === "object") return actual >= want.min - PX_TOL && actual <= want.max + PX_TOL;
    if (viewport === "mobile" && fluidMin != null) return actual >= fluidMin - PX_TOL && actual <= want + PX_TOL;
    return Math.abs(actual - want) <= PX_TOL;
  };
  const wantText = (want, fluidMin, unit = "px") => (typeof want === "object" ? `${want.min}–${want.max}${unit}`
    : viewport === "mobile" && fluidMin != null ? `${fluidMin}–${want}${unit}` : `${want}${unit}`);

  const text = m.textElements;
  for (const el of text) {
    // Site-wide colour rules: C3 (accent never text), else C2 (palette text colours); C4 contrast from measured colours.
    let colourFlagged = false;
    if (theme === "light" && el.color === RULE.C3.notEqual.light) { add(el, "color", el.color, "not --accent #E14D0A", "C3"); colourFlagged = true; }
    else if (!RULE.C2.oneOf[theme].includes(el.color)) { add(el, "color", el.color, RULE.C2.oneOf[theme].join(" / "), "C2"); colourFlagged = true; }
    const c = contrast({ fg: el.color, bg: el.background, fontSizePx: px(el.fontSize), fontWeight: px(el.fontWeight) });
    if (c.ratio < RULE.C4.min) add(el, "contrast", `${c.ratio}:1 (${el.color} on ${el.background})`, `≥ ${RULE.C4.min}:1`, "C4");

    const ids = ROLE_RULES[el.role] ?? [];
    const pick = (prop) => { for (const id of ids) if (RULE[id][prop] != null) return [RULE[id][prop], id]; return [null, null]; };
    // Font family: from the role's rule; otherwise T2 (Inter) for any text without a display role.
    const [fam, famId] = pick("font-family");
    const wantFam = fam ?? RULE.T2.value;
    if (el.fontFamily !== wantFam) add(el, "font-family", el.fontFamily, wantFam, famId ?? "T2");
    if (!ids.length) continue;
    // Size
    if (el.role === "emphasis") {
      if (Math.abs(px(el.fontSize) - px(el.parentFontSize)) > PX_TOL) add(el, "font-size", el.fontSize, `same as its paragraph (${el.parentFontSize})`, "T13");
    } else {
      const [size, sizeId] = pick("font-size");
      if (size != null && !inRange(px(el.fontSize), size, RULE[sizeId].fluidMin)) add(el, "font-size", el.fontSize, wantText(size, RULE[sizeId].fluidMin), sizeId);
    }
    // Weight (footer: F4)
    const [weight, weightId] = el.role.startsWith("footer") ? [RULE.F4.value, "F4"] : pick("font-weight");
    if (weight != null && !inRange(px(el.fontWeight), weight)) add(el, "font-weight", el.fontWeight, wantText(weight, null, ""), weightId);
    // Role colour, only when the colour is in the palette (else C2/C3 already listed it). Buttons: A2.
    let roles = [], colourId = null;
    if (el.role.startsWith("button label")) { roles = [RULE.A2[el.role.endsWith("primary") ? "primary" : "secondary"]]; colourId = "A2"; }
    else { const [col, id] = pick("color"); roles = [].concat(col ?? []); colourId = id; }
    if (!colourFlagged && roles.length) {
      const ok = roles.map((x) => colourOf(x, theme));
      if (!ok.includes(el.color)) add(el, "color", el.color, roles.map((x, i) => `${x} ${ok[i]}`).join(" or "), colourId);
    }
    if (el.role === "footer credit" && el.text !== RULE.F1.value) add(el, "text", el.text, RULE.F1.value, "F1");
  }

  // Order of nav items and footer links (document order).
  const navText = text.filter((e) => e.role?.startsWith("nav item")).map((e) => e.text);
  const navWant = RULE.N1.value.filter((v) => v !== "theme toggle");
  if (navText.join("|") !== navWant.join("|")) add({ selector: "body > header nav", text: navText.join(", ") }, "order", navText.join(", "), navWant.join(", "), "N1");
  const footText = text.filter((e) => e.role === "footer link").map((e) => e.text);
  if (footText.join("|") !== RULE.F2.value.join("|")) add({ selector: "body > footer links", text: footText.join(", ") }, "order", footText.join(", "), RULE.F2.value.join(", "), "F2");

  // Blocks: nav height, space after each section of the page, footer height.
  const header = m.blocks.find((b) => /^header\b/.test(b.selector));
  if (header && Math.abs(header.height - RULE.S1.value) > PX_TOL) add({ selector: header.selector, text: "" }, "height", `${header.height}px`, `${RULE.S1.value}px`, "S1");
  const flow = m.blocks.filter((b) => b !== header);
  for (let i = 0; i < flow.length - 1; i++) {
    const b = flow[i], next = flow[i + 1];
    if (/^footer\b/.test(b.selector)) continue;
    // The first section fills the first screen (S2): its own bottom padding is part of that screen.
    const own = i === 0 ? 0 : px(b.paddingBottom);
    const space = own + Math.max(0, next.gapAbove ?? 0) + px(next.paddingTop);
    if (!inRange(space, RULE.S3.value, RULE.S3.fluidMin)) add({ selector: b.selector, text: "" }, "space after", `${space}px`, wantText(RULE.S3.value, RULE.S3.fluidMin), "S3");
  }
  const footer = flow.find((b) => /^footer\b/.test(b.selector));
  if (footer && !inRange(footer.height, RULE.S7.value, RULE.S7.fluidMin)) add({ selector: footer.selector, text: "" }, "height", `${footer.height}px`, wantText(RULE.S7.value, RULE.S7.fluidMin), "S7");

  const unmapped = text.filter((e) => !e.role);
  return { theme, viewport, textElementsChecked: text.length, unmapped: { count: unmapped.length, elements: unmapped.map((e) => `${e.selector} "${e.text}"`) },
    rawRows: rows.length, rows: mergeRows(rows), rulesNotChecked: NOT_CHECKED };
}

// Same rule + property + measured value -> one row, with the count, selectors and modes.
export function mergeRows(rows) {
  const out = new Map();
  for (const r of rows) {
    const k = `${r.rule}|${r.property}|${r.actual}`;
    const mode = r.modes ? null : `${r.viewport}/${r.theme}`;
    if (!out.has(k)) out.set(k, { rule: r.rule, section: r.section, line: r.line, page: r.page, property: r.property, actual: r.actual, expected: r.expected, count: 0, selectors: [], texts: [], modes: [] });
    const o = out.get(k);
    o.count += r.count ?? 1;
    for (const s of r.selectors ?? [r.selector]) if (!o.selectors.includes(s)) o.selectors.push(s);
    for (const t of r.texts ?? [r.text]) if (t && !o.texts.includes(t)) o.texts.push(t);
    for (const md of r.modes ?? [mode]) if (!o.modes.includes(md)) o.modes.push(md);
  }
  return [...out.values()];
}

// The agent's tool: all 4 modes in one call, rows merged over the modes.
export const MODES = [["desktop", "light"], ["desktop", "dark"], ["mobile", "light"], ["mobile", "dark"]];
export async function compareAllModes(url, openAndMeasure) {
  const modes = [];
  for (const [viewport, theme] of MODES) {
    const { m } = await openAndMeasure({ url, viewport, theme }, { shot: false, withRoles: true });
    modes.push(compareToSpec(m, { theme, viewport }));
  }
  return { merged: mergeRows(modes.flatMap((o) => o.rows)), modes };
}
