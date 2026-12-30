# MCP server: spec

Edited for publication: paths and ports match this repo, and section 6 describes the original evaluation.

Draft 2026-12-08; decided by the planning chat and Finn the same day (DECISIONS.md 49) and built as `mcp/server.ts`. Step 3 of the project: the same tools, used by Claude Desktop instead of the Gemini loop.

## 1. SDK and runtime
- **TypeScript SDK v2**: `@modelcontextprotocol/server` 2.4.0 (npm `latest`; the README calls v2 "the stable release line", spec 2026-07-28; v1 `@modelcontextprotocol/sdk` 1.32.2 gets fixes only). This replaces decision 15 (written when v2 was still beta).
- Stdio: `import { serveStdio } from "@modelcontextprotocol/server/stdio"`; `serveStdio(() => { const server = new McpServer({ name: "design-qa", version: "1.0.0" }); server.registerTool(...); return server; })`.
- Tool input schemas are written once in Zod (`lib/schemas.mjs`). The MCP server uses them directly; the Gemini declarations are generated with `z.toJSONSchema()` (`$schema` removed). The generated JSON is identical to the hand-written declarations used in v1b–v5 (offline test against `tests/fixtures/gemini-declarations-v5.json`), so Gemini receives exactly what it already accepted and no extra Gemini call was needed to check it.
- One file `mcp/server.ts` that imports the shared `lib/tools.mjs` and `lib/session.mjs` (no copy). Runs with Node's built-in TypeScript type stripping (Node 26), no build step.
- Needs the local site server (`node server.mjs`, port 4320) running, as for the Gemini runs.

## 2. Connecting to Claude Desktop
- First: `%APPDATA%\Claude\claude_desktop_config.json`, entry under `mcpServers`, for example:
  ```json
  { "mcpServers": { "design-qa": { "command": "node", "args": ["C:\\path\\to\\design-qa-agent\\mcp\\server.ts"] } } }
  ```
  Backslashes in Windows paths are doubled inside JSON. Finn edits this file himself (it is his app config); the server needs no API key.
- `.mcpb` packaging: later.

## 3. Tools exposed
| Tool | Annotations | Notes |
|---|---|---|
| `read_design_spec` | readOnlyHint true | same as the loop |
| `screenshot_page` | readOnlyHint true | returns `{type:"image", data, mimeType:"image/jpeg"}` + the measured data as text |
| `check_contrast` | readOnlyHint true | |
| `compare_to_spec` | readOnlyHint true | rows with `row_id` (v5) |
| `save_report` | readOnlyHint false, destructiveHint false, idempotentHint false | v5 shape: `rows` (one action per row), `issues`, `needs_human`. The only tool that writes. |

- Annotations are hints: the SDK does not enforce them; Claude Desktop uses them to decide what to ask the person. save_report is marked as writing so Desktop asks before it runs. Desktop's own prompt replaces the terminal "y/n" (decision 6) as the person's yes; the server itself does not ask again.
- The tool descriptions are the ones in lib/tools.mjs (v5 save_report). The QA procedure (prompt v5) becomes an MCP prompt `design_qa` that Finn picks in Desktop, so Claude gets the same instructions as Gemini.

## 4. Report JSON = v5 format, scorable as is
- The server keeps per-connection state (one stdio process per Desktop connection): sections read, the latest compare_to_spec rows, the tool data seen (evidence corpus), screenshots, contrast calls.
- save_report runs the same code as the loop on that state: `applyRowActions` (fields copied from rows by row_id, coverage, spec_quote → spec_lines / unsupported_dismiss), `checkEvidence` on `issues`, `processSummary`, `buildCoverage`. These move from `lib/agent.mjs` to a shared module so both brains call one copy.
- It writes `eval/results/runs-<tag>/<name>.json` with the v5 fields (`reportFormat`, `rowActions`, `rowCoverage`, `issues`, `needs_human`, `coverage`, `toolSequence`, `toolCalls`) and a `<name>.log.jsonl` tool log with the compare_to_spec rows, so `node eval/score.mjs <tag>` scores it unchanged. Fields only the Gemini loop knows (`model`, `tokens`, `modelCalls`, `retries`, `thinkingLevel`) are `null`; `model` is set to "claude-desktop". The tag comes from a start argument (default `v5-local`); it must contain `v5` because the scorer picks its version rules from the tag. Desktop keeps one server running across many conversations, so a check runs from the server start (or the last save_report) to the next save_report; each saved report starts a fresh check (`<tag>-run1`, `-run2`, …).

## 5. Where each guardrail lives
The server enforces only protections for a single call: localhost only, a time limit (120 s), an output size limit (100,000 characters of tool data), and a person's yes before the one write. Step and cost budgets belong to the client. Reason: an MCP server does not see the model's loop (it never sees Claude's tokens or turns), and Claude Desktop keeps one server running across many conversations, so a per-run count of steps or failures has no clear start or end.

| Guardrail | Tool layer (both brains) | Gemini loop only |
|---|---|---|
| URL only localhost / 127.0.0.1; browser blocks other hosts | ✓ (`checkUrl`, request blocking in the browser) | |
| Colours measured by the browser; contrast by the WCAG formula; roles fixed by class | ✓ | |
| Time limit per call (120 s), output size limit per call (100,000 characters) | ✓ (MCP server) | |
| save_report is the only write; a person says yes first | ✓ (Desktop asks, from the annotation) | terminal y/n |
| v5 row actions: fields copied by code, coverage, spec_quote check | ✓ (shared `lib/session.mjs`) | ✓ (same module) |
| Evidence guard (measured values must come from this check's tool data) | ✓ (shared module) | ✓ |
| Process summary and coverage written by code | ✓ (shared module) | ✓ |
| Tool-call log (JSONL) | ✓ (server writes it) | ✓ |
| At most 20 tool calls; 2 tool failures in a row stop the run | client's job (not in the server) | ✓ |
| Token limits (1,000,000 per run, 150,000 per call), TPM pacing | client's job (the server never sees tokens) | ✓ |
| 503 retry, wrap-up with the report schema after a limit | not applicable | ✓ |

Note: Desktop's "always allow" for save_report would skip the person's yes; the README tells the user to keep asking for that tool.

## 6. Demo page
The real About page (a local copy at a fixed commit: 6 rows, all G1/G2 or the line 46/70 exceptions), not the Lab page named in the task list: the rule table has page rules only for About, and the Lab page carries many exceptions for its prototype styles (§6.0a). The test page is used for scoring.

## 7. Tests before any Desktop run (no AI)
- `node tests/offline-loop-test.mjs`: the Gemini loop, the v5 checks, and the Zod-generated declarations equal to the v1b–v5 ones.
- A replay of every recorded run through the shared module (not in this repo: it needs the private logs).
- `node mcp/test-client.mjs`: starts the server over stdio like Desktop, lists tools and the prompt, calls every tool once, checks a refused URL and a bad argument, saves a scripted v5 report and scores it with `eval/score.mjs` (then deletes the test files).
