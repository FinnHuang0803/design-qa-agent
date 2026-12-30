// Offline check of the tools (no Gemini): node smoke-tools.mjs <url> <viewport> <theme> [out.jpg]
// Prints a short summary of screenshot_page and saves the screenshot, so a person can see what the agent sees.
import { writeFileSync } from "node:fs";
import { TOOL_BY_NAME, closeBrowser } from "./lib/tools.mjs";

const [url = "http://localhost:4320/about.html", viewport = "desktop", theme = "light", out] = process.argv.slice(2);
try {
  const r = await TOOL_BY_NAME.screenshot_page.run({ url, viewport, theme });
  if (out) writeFileSync(out, Buffer.from(r.image.base64, "base64"));
  const d = r.data;
  console.log(JSON.stringify({ ...d, textElements: undefined, blocks: undefined }, null, 1));
  console.log("blocks:"); for (const b of d.blocks) console.log(" ", b.selector, "top", b.top, "h", b.height, "gap", b.gapAbove, "pad", b.paddingTop, b.paddingBottom);
  console.log("text:"); for (const t of d.textElements) console.log(" ", t.selector, "|", t.text.slice(0, 30), "|", t.color, "on", t.background, t.translucentLayer || "", "|", t.fontFamily, t.fontSize, t.fontWeight, "| gap", t.gapAbove);
  console.log("image KB", Math.round(r.image.base64.length * 0.75 / 1024));
} finally { await closeBrowser(); }
