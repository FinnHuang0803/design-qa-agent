// Runs compare_to_spec on one page in 4 modes (desktop/mobile x light/dark) and merges the rows. No AI.
// Usage: node compare-page.mjs http://localhost:4320/about.html clean   (writes runs/compare-<tag>.json)
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openAndMeasure, closeBrowser, TASK_DIR } from "./lib/tools.mjs";
import { compareAllModes } from "./lib/compare.mjs";

const [url, tag = "page"] = process.argv.slice(2);
let merged, modes;
try { ({ merged, modes } = await compareAllModes(url, openAndMeasure)); } finally { await closeBrowser(); }
mkdirSync(join(TASK_DIR, "runs"), { recursive: true });
writeFileSync(join(TASK_DIR, "runs", `compare-${tag}.json`), JSON.stringify({ url, at: new Date().toISOString(), merged, modes }, null, 2));
for (const o of modes) console.log(`${o.viewport}/${o.theme}: ${o.rawRows} raw rows, ${o.rows.length} merged, ${o.textElementsChecked} text elements, unmapped ${o.unmapped.count}${o.unmapped.count ? ": " + o.unmapped.elements.join("; ") : ""}`);
console.log(`\nMerged over the 4 modes: ${merged.length} rows`);
for (const r of merged) console.log(`  ${r.rule} §${r.section} L${r.line}${r.page ? " (" + r.page + ")" : ""} | ${r.property}: ${r.actual} -> ${r.expected} | x${r.count} [${r.modes.join(", ")}] | ${r.texts.slice(0, 4).join(" / ")} | ${r.selectors.slice(0, 2).map((s) => s.slice(-50)).join(" ; ")}`);
