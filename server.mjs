// Tiny read-only static server for the sample site (no packages). Only GET and HEAD are answered, only on this
// computer (127.0.0.1), and paths may not leave the served folder.
//   http://localhost:4320/about.html       the clean page
//   http://localhost:4320/about-test.html  the same page with 10 planted issues
// Usage: node server.mjs
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { join, normalize, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 4320;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "sample-site");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

function resolveFile(urlPath) {
  try {
    const full = normalize(join(ROOT, decodeURIComponent(urlPath.split("?")[0])));
    return full.startsWith(ROOT + sep) && statSync(full).isFile() ? full : null;
  } catch { return null; }
}

createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { allow: "GET, HEAD" }); return res.end(); }
  const file = resolveFile(req.url);
  if (!file) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
  res.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`Sample site: http://localhost:${PORT}/about.html and /about-test.html  (Ctrl+C to stop)`));
