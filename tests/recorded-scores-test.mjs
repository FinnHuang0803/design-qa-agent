// Scores the recorded runs again and compares the result with the table in README.md. No AI, no browser, no server.
// Usage: node tests/recorded-scores-test.mjs
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const run = promisify(execFile);
// version: found per run, reports on decoys, wrong_section, mean tokens (null: an MCP server does not see tokens)
const EXPECTED = {
  v1b: [[1, 1, 0], 0, 1, 67301],
  v2: [[0, 0, 1], 0, 2, 110590],
  v3: [[3, 2, 3], 0, 0, 167750],
  v4: [[6, 9, 7], 0, 6, 188022],
  v5: [[10, 10, 10], 0, 0, 169357],
  "v5-desktop": [[10], 0, 0, null],
};
let fail = 0;
await Promise.all(Object.entries(EXPECTED).map(async ([v, want]) => {
  const s = JSON.parse((await run(process.execPath, [join(ROOT, "eval", "score.mjs"), v])).stdout);
  const got = [s.foundRate.map((f) => Number(f.split("/")[0])), Object.values(s.decoyHits).reduce((a, b) => a + b, 0), s.wrongSection, s.meanTokens];
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${v}: found ${got[0].join(" + ")} = ${got[0].reduce((a, b) => a + b, 0)}/${got[0].length * 10}, decoys ${got[1]}, wrong section ${got[2]}, mean tokens ${got[3]}${ok ? "" : `  expected ${JSON.stringify(want)}`}`);
}));
process.exit(fail ? 1 : 0);
