// Design QA Agent: tools, shared by the Gemini agent loop (agent.mjs) and, later, the MCP server.
// Each tool: { name, description, parameters (JSON schema subset Gemini accepts), run(args, ctx) }.
// run() returns { data } (sent to the model as JSON) and optionally { image: { mimeType, base64 } }.
// A tool that fails throws; the caller turns that into an error result and counts the failure.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { compareAllModes } from "./compare.mjs";
import { toGemini, ISSUE, ROW_ACTION, PARAMS, REPORT, REPORT_V5 } from "./schemas.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const TASK_DIR = resolve(HERE, "..");
const SPEC_FILE = resolve(TASK_DIR, "sample-spec/design-system.md");
// Uses a browser that is already installed (nothing is downloaded). QA_BROWSER: a Playwright channel name, e.g. "chrome".
const BROWSER = process.env.QA_BROWSER || "msedge";

// ---------------- URL guardrail (DECISIONS.md 7) ----------------
export const ALLOWED_HOSTS = ["localhost", "127.0.0.1"];
export function checkUrl(url) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, reason: `not a valid URL: ${url}` }; }
  if (u.protocol !== "http:") return { ok: false, reason: `only http:// is allowed, got ${u.protocol}` };
  if (!ALLOWED_HOSTS.includes(u.hostname)) return { ok: false, reason: `host ${u.hostname} is not allowed (only ${ALLOWED_HOSTS.join(", ")})` };
  return { ok: true };
}
export class RefusedError extends Error { constructor(msg) { super(msg); this.refused = true; } }

// ---------------- Browser (one per process) ----------------
let browserPromise = null;
function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({ channel: BROWSER, headless: true });
  }
  return browserPromise;
}
export async function closeBrowser() {
  if (browserPromise) { const b = await browserPromise; browserPromise = null; await b.close(); }
}

const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1280 / 1440 }, // screenshot comes out 1280 wide
  mobile: { width: 375, height: 812, deviceScaleFactor: 2 }, // 750 wide
};
const MAX_SHOT_CSS_HEIGHT = 6000;
const MAX_TEXT_ELEMENTS = 60;

// Runs inside the page: measures text elements, page blocks and iframes from computed styles.
function measurePage({ maxText, withRoles = false }) {
  const cv = document.createElement("canvas").getContext("2d");
  // Normalise any CSS colour to "#RRGGBB" (opaque) or "rgba(r, g, b, a)" via the canvas parser.
  const norm = (c) => { cv.fillStyle = "#000"; cv.fillStyle = c; const v = cv.fillStyle; return v.startsWith("#") ? v.toUpperCase() : v; };
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const r = (n) => Math.round(n);
  const sy = window.scrollY;
  // Unique selector: walk up from the element, adding :nth-of-type only where siblings share the tag,
  // until the selector matches one element (or an id is reached). State classes added by scripts (is-*) are left out.
  function selectorOf(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const part = (e) => {
      let s = e.tagName.toLowerCase() + [...e.classList].filter((c) => !/^is-/.test(c)).slice(0, 2).map((c) => "." + CSS.escape(c)).join("");
      const sibs = e.parentElement ? [...e.parentElement.children].filter((x) => x.tagName === e.tagName) : [];
      if (sibs.length > 1) s += `:nth-of-type(${sibs.indexOf(e) + 1})`;
      return s;
    };
    let sel = part(el);
    for (let cur = el.parentElement; document.querySelectorAll(sel).length > 1 && cur && cur !== document.documentElement; cur = cur.parentElement) {
      if (cur.id) { sel = `#${CSS.escape(cur.id)} > ${sel}`; break; }
      sel = `${part(cur)} > ${sel}`;
    }
    return sel;
  }
  // Opaque painted boxes on the page (page coordinates), in document order. Used to find what is really
  // behind a text: e.g. a button's fill is a sibling layer, not a parent.
  const painted = [];
  for (const e of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(e);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;
    if (alpha(cs.backgroundColor) < 1) continue;
    const rc = e.getBoundingClientRect();
    if (rc.width < 2 || rc.height < 2) continue;
    painted.push({ e, bg: norm(cs.backgroundColor), x: rc.left, y: rc.top + sy, w: rc.width, h: rc.height });
  }
  function background(el, rect) {
    let translucent = null, fromParents = null;
    for (let e = el; e; e = e.parentElement) {
      const bg = getComputedStyle(e).backgroundColor;
      const a = alpha(bg);
      if (a >= 1) { fromParents = norm(bg); break; }
      if (a > 0 && !translucent) translucent = norm(bg);
    }
    if (!fromParents) fromParents = norm(getComputedStyle(document.documentElement).backgroundColor);
    if (alpha(fromParents) < 1) fromParents = "#FFFFFF";
    // The last opaque box in document order that covers the text's centre (and is not inside the text element) wins.
    const cx = rect.left + rect.width / 2, cy = rect.top + sy + rect.height / 2;
    let behind = null;
    for (const p of painted) if (!el.contains(p.e) && cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h) behind = p;
    return { bg: behind && !behind.e.contains(el) ? behind.bg : fromParents, translucent };
  }
  // Element roles for compare_to_spec: HTML tags plus the site's own classes and position,
  // written from the page without planted issues and locked before the first scored run that used them. Measured styles (font, size, colour) are never used to decide a role.
  function roleOf(el) {
    const is = (sel) => el.matches(sel);
    if (is("a.skip-link")) return "skip link";
    if (el.closest("body > header")) {
      const a = el.closest("a");
      if (a?.matches(".site-nav__link")) return a.getAttribute("aria-current") ? "nav item, selected" : "nav item";
      if (a?.matches(".site-nav__name")) return "name in nav";
      return null;
    }
    if (el.closest("body > footer")) return el.closest("a.site-footer__link") ? "footer link" : is("p.site-footer__credit") ? "footer credit" : null;
    const btn = el.closest(".btn");
    if (btn && el.closest(".btn__label")) return btn.matches(".btn--primary") ? "button label, primary" : "button label, secondary";
    if (is("strong, b")) return "emphasis";
    if (is("h1")) return "hero / page title";
    if (is("h2.about-heading")) return "section heading, major";
    if (is("p.about-intro__place")) return "place line";
    if (is("p.about-intro__lead")) return "lead paragraph";
    if (is("h3.ways__title")) return "How I work title";
    if (is("p.ways__body")) return "How I work body";
    if (is("p.section-label")) return "section label";
    if (is("h3.skill-group__label")) return "skill group label";
    if (is("li.capsule")) return "capsule";
    if (is("p.entry__title")) return "entry first line";
    if (is("p.entry__sub")) return "entry second line";
    if (is("p.entry__year")) return "entry years";
    if (is("p.about-closing__line")) return "closing line";
    if (is("p.about-closing__note")) return "analytics note";
    if (is("p")) return "body";
    return null;
  }
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TITLE", "SVG", "TEMPLATE", "IFRAME"]);
  const all = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (SKIP.has(el.tagName) || el.closest("svg")) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (cs.display === "none" || cs.visibility === "hidden" || rect.width <= 1 || rect.height <= 1) continue;
    const { bg, translucent } = background(el, rect);
    const item = {
      selector: selectorOf(el),
      text: el.textContent.replace(/\s+/g, " ").trim().slice(0, 60),
      color: norm(cs.color),
      background: bg,
      fontFamily: cs.fontFamily.split(",")[0].replace(/["']/g, "").trim(),
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      x: r(rect.left), y: r(rect.top + sy), w: r(rect.width), h: r(rect.height),
    };
    if (translucent) item.translucentLayer = translucent;
    if (withRoles) { item.role = roleOf(el); item.tag = el.tagName.toLowerCase(); item.parentFontSize = getComputedStyle(el.parentElement).fontSize; }
    all.push(item);
  }
  // Vertical gap from the previous text element in document order (can be negative for items on one row).
  all.forEach((t, i) => { t.gapAbove = i === 0 ? null : t.y - (all[i - 1].y + all[i - 1].h); });
  const textElements = withRoles ? all : [...all].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, maxText);
  // Page blocks: the header, each direct child of <main>, the footer. The spec's section spacing lives here.
  const blockEls = [document.querySelector("body > header"), ...(document.querySelector("main")?.children || []), document.querySelector("body > footer")]
    .filter((e) => e && e.getBoundingClientRect().height > 1);
  let prevBottom = null;
  const blocks = blockEls.map((e) => {
    const cs = getComputedStyle(e); const rect = e.getBoundingClientRect();
    const rawTop = rect.top + sy, top = r(rawTop);
    // Gaps from unrounded positions, rounded once.
    const b = { selector: selectorOf(e), top, height: r(rect.height), gapAbove: prevBottom === null ? null : r(rawTop - prevBottom),
      paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: cs.marginTop, marginBottom: cs.marginBottom, position: cs.position };
    if (cs.position !== "fixed") prevBottom = rawTop + rect.height;
    return b;
  });
  const iframes = [...document.querySelectorAll("iframe")].map((f) => {
    const rect = f.getBoundingClientRect();
    return { selector: selectorOf(f), src: f.getAttribute("src"), x: r(rect.left), y: r(rect.top + sy), w: r(rect.width), h: r(rect.height) };
  });
  return {
    pageHeight: document.documentElement.scrollHeight,
    theme: document.documentElement.dataset.theme || "light",
    totalTextElements: all.length,
    textElements, blocks, iframes,
  };
}

// Opens the page as screenshot_page does and measures it; shared with compare_to_spec (no image there).
export async function openAndMeasure({ url, viewport = "desktop", theme = "light" }, { shot = true, withRoles = false } = {}) {
  const chk = checkUrl(url);
  if (!chk.ok) throw new RefusedError(`URL refused: ${chk.reason}`);
  if (!VIEWPORTS[viewport]) throw new Error(`viewport must be desktop or mobile, got ${viewport}`);
  if (!["light", "dark"].includes(theme)) throw new Error(`theme must be light or dark, got ${theme}`);
  const browser = await getBrowser();
  const vp = VIEWPORTS[viewport];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor });
  const blocked = [];
  try {
    // The site's own theme mechanism (sample-site/assets/js/theme.js reads localStorage "theme" before paint).
    await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    // Second guardrail layer: the page itself may not reach any other host.
    await context.route("**/*", (route) => {
      const u = route.request().url();
      if (u.startsWith("data:") || u.startsWith("blob:") || checkUrl(u).ok) return route.continue();
      blocked.push(u); return route.abort();
    });
    const page = await context.newPage();
    const res = await page.goto(url, { waitUntil: "load", timeout: 20000 });
    if (!res || !res.ok()) throw new Error(`page returned HTTP ${res ? res.status() : "no response"}`);
    await page.evaluate(() => document.fonts.ready);
    // Scroll once to the bottom so scroll reveals run, then back to the top.
    // Small steps, then a second pass that scrolls to anything still fully transparent (a fast pass can skip
    // short sections: seen with the About page's Recognition and Education at the 1280/1440 device scale).
    await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const step = innerHeight * 0.4;
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) { scrollTo(0, y); await wait(150); }
      let n = 0;
      for (const el of document.querySelectorAll("main *")) {
        if (n >= 30) break;
        if (getComputedStyle(el).opacity === "0" && el.getBoundingClientRect().height > 1) { n++; el.scrollIntoView({ block: "center" }); await wait(150); }
      }
      scrollTo(0, 0); await wait(200);
    });
    // Wait for entrance / reveal animations that have an end (at most 3 s), then a short settle.
    await page.evaluate(() => Promise.race([
      Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))),
      new Promise((r) => setTimeout(r, 3000)),
    ]));
    await page.waitForTimeout(400);
    const m = await page.evaluate(measurePage, { maxText: withRoles ? 100000 : MAX_TEXT_ELEMENTS, withRoles });
    if (!shot) return { m, vp, blocked };
    const shotHeight = Math.min(m.pageHeight, MAX_SHOT_CSS_HEIGHT);
    const buf = await page.screenshot({ type: "jpeg", quality: 70, fullPage: true, clip: { x: 0, y: 0, width: vp.width, height: shotHeight } });
    return {
      data: {
        url, viewport: `${viewport} ${vp.width}px`, theme: m.theme,
        page: { cssWidth: vp.width, cssHeight: m.pageHeight, screenshotCssHeight: shotHeight, screenshotCut: m.pageHeight > shotHeight,
          screenshotPixelWidth: Math.round(vp.width * vp.deviceScaleFactor) },
        totalTextElements: m.totalTextElements, textElementsReturned: m.textElements.length,
        textElements: m.textElements, blocks: m.blocks, iframes: m.iframes,
        notes: "Colours are computed styles. background = first opaque background found walking up the parents; translucentLayer = a semi-transparent background that was skipped. Iframe contents are not read. x/y/w/h and gaps are CSS px from the top of the page.",
        blockedRequests: blocked.length ? blocked.slice(0, 5) : undefined,
      },
      image: { mimeType: "image/jpeg", base64: buf.toString("base64") },
    };
  } finally {
    await context.close();
  }
}

const screenshotPage = (args) => openAndMeasure(args);

// ---------------- Contrast (WCAG 2) ----------------
export function parseColor(c) {
  const s = String(c).trim();
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) { let h = m[1]; if (h.length === 3) h = [...h].map((x) => x + x).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (m) return [m[1], m[2], m[3]].map(Number);
  throw new Error(`cannot read colour "${c}" (use #RRGGBB or rgb(r, g, b))`);
}
const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const toHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
export function contrast({ fg, bg, fontSizePx, fontWeight }) {
  const a = parseColor(fg), b = parseColor(bg);
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  const ratio = Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
  const size = fontSizePx == null ? null : parseFloat(fontSizePx);
  const weight = fontWeight == null ? 400 : parseFloat(fontWeight);
  // WCAG large text: at least 18pt (24px), or 14pt (18.66px) and bold (700+).
  const large = size == null ? null : size >= 24 || (size >= 18.66 && weight >= 700);
  const required = large ? 3 : 4.5;
  return { fg: toHex(a), bg: toHex(b), ratio, largeText: large, aaRequired: required, passesAA: ratio >= required,
    note: size == null ? "font size not given: judged as normal text (4.5:1)" : undefined };
}

// ---------------- Design spec ----------------
let specCache = null;
export function loadSpec() {
  if (specCache) return specCache;
  const lines = readFileSync(SPEC_FILE, "utf8").replace(/\r\n/g, "\n").split("\n");
  const level = (l) => { const m = /^(#{1,6}) /.exec(l); return m ? m[1].length : 0; };
  // Sections: every ## and ### heading outside code fences. A ## section runs to the next ##; a ### to the next ## or ###.
  const heads = [];
  let fence = false, parent = null;
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) fence = !fence;
    const lv = fence ? 0 : level(l);
    if (lv !== 2 && lv !== 3) return;
    const title = l.replace(/^#+\s*/, "");
    const num = /^(\d+[\w.]*?)\.?\s/.exec(title)?.[1];
    if (lv === 2) parent = num || title;
    heads.push({ line: i, level: lv, heading: l, id: num || (lv === 3 && parent ? `${parent} > ${title.split(" (")[0]}` : title.split(" (")[0]) });
  });
  heads.forEach((h, k) => {
    let end = lines.length;
    for (let j = k + 1; j < heads.length; j++) if (heads[j].level <= h.level) { end = heads[j].line; break; }
    h.text = lines.slice(h.line, end).join("\n").trim();
    h.lines = lines.slice(h.line, end).map((text, k) => ({ line: h.line + k + 1, text })); // not sent to the model
  });
  specCache = heads;
  return heads;
}
function readSpec({ section } = {}) {
  const heads = loadSpec();
  const toc = heads.map((h) => ({ id: h.id, heading: h.heading.replace(/^#+\s*/, ""), level: h.level }));
  if (section == null || String(section).trim() === "") {
    return { data: { document: "Sample portfolio site: design system", howTo: "Call again with section = an id below (e.g. \"2\", \"3\", \"7.9\") to get that section's full text. A level-2 section includes its subsections.", sections: toc } };
  }
  const q = String(section).trim().replace(/^§\s*/, "").toLowerCase();
  let hit = heads.find((h) => h.id.toLowerCase() === q) || heads.find((h) => h.heading.toLowerCase().includes(q));
  if (!hit) throw new Error(`no section matches "${section}". Call read_design_spec without a section to see the ids.`);
  return { data: { id: hit.id, heading: hit.heading.replace(/^#+\s*/, ""), text: hit.text } };
}

// v5: a dismiss quotes the spec; code finds the quote in the sections read this run and turns it
// into spec line numbers. Normalisation: full-width to half-width, markdown marks
// (backticks, asterisks) removed, spaces collapsed, case ignored; every other character must be the same.
export const normQuote = (t) => String(t ?? "").normalize("NFKC").replace(/[`*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const MIN_QUOTE_CHARS = 15;
export function findSpecQuote(quote, sectionsRead) {
  const q = normQuote(quote);
  if (q.length < MIN_QUOTE_CHARS) return { ok: false, lines: [], reason: `quote shorter than ${MIN_QUOTE_CHARS} characters` };
  const heads = loadSpec();
  const byLine = new Map();
  for (const id of sectionsRead) {
    const h = heads.find((x) => x.id === id);
    for (const l of h?.lines || []) byLine.set(l.line, l.text);
  }
  // One string of the read lines (in file order), remembering where each line starts, so a quote may cross lines.
  let text = "";
  const spans = [];
  for (const [line, raw] of [...byLine.entries()].sort((a, b) => a[0] - b[0])) {
    const n = normQuote(raw);
    if (!n) continue;
    if (text) text += " ";
    spans.push({ line, start: text.length, end: text.length + n.length });
    text += n;
  }
  const hits = [];
  for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + 1)) hits.push(at);
  if (!hits.length) return { ok: false, lines: [], reason: "quote not found in the sections read this run" };
  const lines = [...new Set(hits.flatMap((at) => spans.filter((s) => s.start < at + q.length && s.end > at).map((s) => s.line)))].sort((a, b) => a - b);
  return { ok: true, lines, multipleMatch: hits.length > 1 };
}

// ---------------- save_report (the only write; needs a person's yes) ----------------
// ctx.approve(summaryText) must return true only when a person said yes. Without it, nothing is written.
async function saveReport(args, ctx = {}) {
  const issues = Array.isArray(args.issues) ? args.issues : [];
  const needsHuman = Array.isArray(args.needs_human) ? args.needs_human : [];
  // The summary is written by the agent loop from the tool log (ctx.summary), not by the model (v3.1).
  const rowActions = Array.isArray(args.rows) ? args.rows : null; // v5 only
  const count = (a) => rowActions.filter((r) => r?.action === a).length;
  const preview = (rowActions ? `rows: ${count("report")} report, ${count("dismiss")} dismiss, ${count("ask_human")} ask_human; ` : "")
    + `${issues.length} issue(s), ${needsHuman.length} item(s) for a human` + (ctx.summary ? `
${ctx.summary}` : "");
  const ok = ctx.approve ? await ctx.approve(preview) : false;
  if (!ok) return { data: { saved: false, reason: "the person did not approve writing the report" } };
  const dir = ctx.reportDir || join(TASK_DIR, "reports");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), ...(rowActions ? { rows: rowActions } : {}), issues, needs_human: needsHuman, summary: ctx.summary ?? null }, null, 2));
  return { data: { saved: true, path: file } };
}

// ---------------- Declarations ----------------
// Parameters are generated from the Zod schemas in lib/schemas.mjs; the JSON is identical to the
// hand-written declarations used in v1b-v5 (offline test).
export const ISSUE_SCHEMA = toGemini(ISSUE);

export const TOOLS = [
  {
    name: "screenshot_page",
    description: "Open a page of the local site in a browser and return a screenshot plus the measured text elements (computed text colour, background colour, font family, size, weight, position), the page blocks (header, sections, footer with their gaps and padding) and iframes. Only http://localhost and http://127.0.0.1 are allowed.",
    parameters: toGemini(PARAMS.screenshot_page), zod: PARAMS.screenshot_page,
    run: (args) => screenshotPage(args),
  },
  {
    name: "check_contrast",
    description: "WCAG 2 contrast ratio between a text colour and a background colour, and whether it passes AA (4.5:1 normal text, 3:1 large text).",
    parameters: toGemini(PARAMS.check_contrast), zod: PARAMS.check_contrast,
    run: async (args) => ({ data: contrast(args) }),
  },
  {
    name: "compare_to_spec",
    description: "Measure the page in all four modes (desktop/mobile x light/dark) and compare every text element and page block with the design system's rule table (spec-rules.json). Returns one row per difference: rule id, spec section and line, property, measured value, value the rule expects, how many elements, their selectors and the modes. Contrast is computed from the measured colours. The table leaves out the design system's exceptions and waivers: a row can still be allowed by one.",
    parameters: toGemini(PARAMS.compare_to_spec), zod: PARAMS.compare_to_spec,
    run: async ({ url }) => {
      const chk = checkUrl(url);
      if (!chk.ok) throw new RefusedError(`URL refused: ${chk.reason}`);
      const { merged, modes } = await compareAllModes(url, openAndMeasure);
      // row_id lets the v5 report point at a row; the row's fields are copied into the report by code.
      return { data: { url, rows: merged.map((r, i) => ({ row_id: `R${i + 1}`, ...r })), rowCount: merged.length, unmappedElements: modes.reduce((s, o) => s + o.unmapped.count, 0),
        rulesNotChecked: modes[0].rulesNotChecked, note: "rule, section and line point into the design system; 'page' marks a rule from a page section." } };
    },
  },
  {
    name: "read_design_spec",
    description: "Read the site's design system. Without a section: the table of contents (section ids and headings). With a section id: that section's full text.",
    parameters: toGemini(PARAMS.read_design_spec), zod: PARAMS.read_design_spec,
    run: async (args) => readSpec(args),
  },
  {
    name: "save_report",
    description: "Finish the check: submit the final list of issues and save it as a report file. A person is asked to approve before anything is written. Call this once, at the end.",
    parameters: toGemini(PARAMS.save_report), zod: PARAMS.save_report,
    run: (args, ctx) => saveReport(args, ctx),
  },
];
// The final answer's shape, also used as the response schema of the wrap-up call (v3.1).
export const REPORT_SCHEMA = toGemini(REPORT);
export const TOOL_BY_NAME = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

// v5 report: one action per compare_to_spec row. The row's element, property, values and section are
// not fields here: code copies them from the row by row_id, so the model cannot change them.
export const ROW_ACTION_SCHEMA = toGemini(ROW_ACTION);
export const REPORT_SCHEMA_V5 = toGemini(REPORT_V5);
const SAVE_REPORT_V5 = {
  ...TOOL_BY_NAME.save_report,
  description: "Finish the check: give an action for every compare_to_spec row, plus any other issues, and save the report. A person is asked to approve before anything is written. Call this once, at the end.",
  parameters: toGemini(PARAMS.save_report_v5), zod: PARAMS.save_report_v5,
};
// The tool list for a report format: "v4" (default, unchanged) or "v5" (save_report with row actions).
export const toolsFor = (format) => (format === "v5" ? TOOLS.map((t) => (t.name === "save_report" ? SAVE_REPORT_V5 : t)) : TOOLS);

// measured arrives as [{property, value}] (Gemini schemas need fixed keys); the record keeps {property: value}.
// A repeated property gets a number ("color", "color 2") so no value is lost.
export function measuredToObject(ev) {
  if (!Array.isArray(ev)) return ev && typeof ev === "object" ? ev : {};
  const out = {};
  for (const e of ev) {
    const base = String(e?.property ?? e?.key ?? "value");
    let k = base, n = 1;
    while (k in out) k = `${base} ${++n}`;
    out[k] = String(e?.value ?? "");
  }
  return out;
}
