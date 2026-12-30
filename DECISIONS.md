# Decisions (excerpt: 10 of 51)

Ten of the 51 entries in the project's decision log, chosen because they show the trade-offs best. **The entries are copied word for word**, with their original numbers, as recorded on 2026-12-08. No reason or result was changed for publication, including what turned out wrong.

To read them:

- Section and line numbers (§7.9, line 70) refer to the original, private design system, not to the sample in this repo. Numbers of other decisions refer to the full log, which is not published.
- "Planning chat" is a conversation between Finn, the author, and Claude. P1–P10 are the planted issues, A–C the decoys, G1 and G2 two known gaps; see [test-set.json](test-set.json).
- Two values changed later: the token limit in entry 7 was raised to 1,000,000 per run, and entry 10's guard was made stricter in v3.1. Both are described in [eval/versions.md](eval/versions.md).

## 3

**Colours are measured, not guessed.** Playwright reads each text element's computed style (text colour, background = first opaque background found walking up the parents); contrast is computed by code with the WCAG 2 formula. The screenshot is given to the model only to see the layout. Reason: a model reading colours from a JPEG is unreliable; code is exact and the values can be checked afterwards.

## 6

**`save_report` is the only write, and a person approves it.** The loop asks Finn "y/n" in the terminal before writing; anything but "y" writes nothing. It also ends the run, so its arguments are the agent's final answer. Reason: demonstrates "ask a human before any change"; the findings are recorded in the run log either way.

## 7

**Guardrails are in code, not in the prompt:** at most 20 tool calls; at most 200,000 tokens per run (prompt + output + thinking, summed over all model calls); URLs only http://localhost or http://127.0.0.1 (others refused and logged), and the browser also blocks any request to another host; 2 tool failures in a row stop the run; every tool call is logged as one JSONL line (time, tool, input, result summary, tokens). When a limit is hit, the run returns what it has, marked `unfinished`. Reason: a prompt can be ignored by the model; code cannot.

## 10

**Evidence guard:** every colour code, px value and font weight in an issue's evidence must appear in data returned by a tool in the same run; otherwise the issue is `unsupported` and does not count as found. Reason: stops the agent from inventing measurements.

## 12

**Pass rule for later versions (fixed before seeing numbers):** found rate higher than the previous version; no planted issue found in fewer runs; false positives (incl. decoys) not increased; at most 2 improved versions; 3 runs per version. Reason: rules set in advance prevent moving the goalposts.

## 35

**Rule table principle (a) changed to (a') (planning chat 2026-12-08):** site-wide rules (§2, §3, §4.2.2) **plus the explicit rules in the page sections that apply to this page (§7.x for About)**, each marked with the page it applies to. Principle (b) is unchanged: sentences written as exceptions are not included (lines 46, 70, 109 stay out). Reason: the dry run of compare_to_spec on the real About page (no AI) gave 55 distinct rows, 40 of them page-specific: noise from the table, not from scoring the test page; v4 has not run. Consequence: §7.9 line 600 ("body Inter 15") is now in the table, so **decoy B is decided by the tool and no longer tests the agent's judgement**; it is listed separately in scoring.

## 42

**v4 fails the pass rule as written but is the base for v5 (planning chat 2026-12-08).** Every other condition passed (found 22/30, every run ≥ 5, decoys A + C 0, unsupported 0, unread mentions 0). The token condition failed (mean 188,022 > 167,750) only because of run 3, which called one tool per model call (13 model calls, the whole history re-sent each time; 356,864 tokens); runs 1 and 2 called tools in parallel and used 126,754 and 80,449. That is the model's random choice between parallel and one-at-a-time calls, not compare_to_spec. The per-run guardrail (1,000,000 tokens, 150,000 per call) was never hit (no limit line in any v4 log; all 3 runs ended with save_report). Recorded as a known limitation; context management is outside Task 12.

## 45

**v5 is final; the agent is not changed again in Task 12 (planning chat 2026-12-08).** v5 found 30/30 with wrong_section 0, decoys 0, coverage 100% and unsupported 0, and failed three conditions, recorded as they are: (1) the two unsupported_dismiss and the failed "decoy C → line 70" check are one cause: decoy C's footer row (480) was judged correctly, but the quote of line 70 was not copied word for word (run 1 moved the line's last sentence to the front, run 2 cut the middle with "..."), and code blocked it by the rule; (2) run 3's tokens (213,798 > 188,022): every model call after the screenshots and compare_to_spec re-sends about 48,000 tokens, and run 3 made 7 model calls instead of 6. The per-run guardrail (1,000,000 tokens) was never hit. Context management is outside Task 12.

## 46

**ask_human = 0, analysed (planning chat 2026-12-08):** the G1 and G2 elements (primary button label and Skip to content) have the same rule and value, so compare_to_spec merged them into one row per theme; the agent dismissed each row quoting a sentence about the primary button only (line 597 or line 38), which also let the skip link through. The quote is true but does not support the conclusion for every element in the row (the same failure as Task 11 Q13); the guard checks only that the quote exists. Finding: when to stop and ask a person has to be enforced by code (for example, force ask_human when the reason does not name the role of every element in the row). Not implemented in Task 12; goes into the README as a finding and next step.

## 49

**MCP server plan (planning chat + Finn, 2026-12-08):** (1) TypeScript SDK v2, `@modelcontextprotocol/server` 2.4.0 with `serveStdio`, replacing decision 15: npm `latest` is 2.4.0 and the SDK's README calls v2 the stable line (v1 gets fixes only). (2) The v5 checks (row actions, evidence guard, process summary, coverage) move from lib/agent.mjs to one shared module; checked by the 59 offline tests and by replaying the v1b–v5 logs through it (no AI) with scores equal to the recorded ones. (3) Tool parameters are written once in Zod; the Gemini declarations are generated with `z.toJSONSchema()`. (4) The server enforces only per-call protections: localhost only, a time limit, an output size limit, and a person's yes before writing. Step and cost budgets (20 tool calls, two failures in a row, tokens) belong to the client: an MCP server does not see the model's loop, and Claude Desktop keeps one server running across many conversations, so a per-run count has no clear start or end. (5) Demo page: the real About page, not the Lab page named in the task list: the rule table has page rules only for About, and the Lab page carries many exceptions for its prototype styles (§6.0a).
