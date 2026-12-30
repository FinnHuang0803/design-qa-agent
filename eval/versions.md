# Agent versions on the test page

> The original evaluation log, unedited except that one place name is masked. It was written on 2026-12-08, with rules and predictions before each run.
> The runs used the original test page, a copy of the author's About page, and its private design system: section and line numbers refer to that document, not to the sample in this repo.
> "decisions.md" is the full private log of 51 decisions; ten of them are in [DECISIONS.md](../DECISIONS.md). "Planning chat" is a conversation between Finn, the author, and Claude.
> Score files and needs-review lists named here are in `eval/original-scores/`, run records and tool logs in `eval/results/`.

Test page: `test-site/about-test.html` (10 planted issues P1–P10, 3 decoys A–C, see `test-set.json`). 3 runs per version, desktop 1440 asked; the agent decides whether to check dark mode. Scoring: `eval/score.mjs` (decisions.md 10–12).

## v1: VOID, not used as the baseline (planning chat, 2026-12-08)

Kept for the record. Reasons: (1) the first test page left out the intro and closing buttons and the analytics note and added a Lab block that §7 does not list, so the page broke §7 in ways not on the list and the agent's reports about them may be right; (2) decoy B (Liquid Glass card in a Lab block on About) was not a clean decoy, because nothing in the spec allows a Lab block on About; (3) the scorer's free-text matching counted two mentions of 中文履歷 in "missing buttons" evidence as decoy C hits. The baseline is v1b (rebuilt test page, fixed report fields, scoring on element + section + measured value).

### v1 (void): prompts/agent-v1.md, gemini-3.5-flash-lite, thinking = model default

### Prediction (written 2026-12-08, before any real run)
- Found per run: 4–6 of 10. Most likely: P1 (contrast), P3 (Inter title), P4 (14px), P8 (footer text). P2 needs the rule "--accent is never text", so maybe 1–2 runs. P5, P6, P7 need the typography table read closely: 0–2 runs each.
- P9 (dark mode only): found in at most 1 of 3 runs, because the task only asks for desktop and the agent has to choose dark mode itself.
- P10 (section gap 64px): 0–1 runs; it is in the blocks list, not in the text elements.
- Decoys: A (accent section labels) reported in at least 1 run; B (glass card) in 0–1; C (weight 480) in 0–1.
- Steps: 6–10 tool calls; at least one run ends early (answers in text or calls save_report after a single screenshot).
- Unsupported: at least 1 issue over 3 runs with a value not in the tool data.

### Result (2026-12-08, Finn ran 3 rounds; scored by eval/score.mjs, raw: results/v1.json, runs: results/runs-v1/)

| Run | Found (/10) | Reported | Decoy hits | needs_review | Unsupported | Tool calls | Tokens | Screenshots | Spec sections read | Stop |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 0 | 4 | B ×2, C ×1 | 1 | 0 | 5 | 38,149 | desktop light | contents, 2, 7 | save_report |
| 2 | 0 | 1 | C ×1 | 0 | 0 | 5 | 37,876 | desktop light | contents, 2, 7 | save_report |
| 3 | 0 | 2 | B ×1 | 1 | 0 | 5 | 37,994 | desktop light | contents, 2, 7 | save_report |

- Found rate 0/10 in all 3 runs; every planted issue found in 0 of 3 runs. Precision 0 in every run.
- Decoy hits by the scorer: A 0, B 3, C 2. Unsupported 0. needs_review 2 (`eval/needs-review-v1.md`).
- All 3 runs took the identical path: contents → §2 → one desktop light screenshot → §7 → save_report. Never check_contrast, never dark mode or mobile. Thinking tokens 0 on every call. No run was unfinished; no retries.

### Prediction vs result
- Found 4–6: **wrong** (0). Predicted easy ones P1, P3, P4, P8: none found.
- P9 at most 1 run: right (0), but because dark mode was never opened, not because it was hard.
- Decoy A at least 1 run: wrong (0). B 0–1: wrong (3 hits by the scorer). C 0–1: wrong (2 hits by the scorer; see below).
- 6–10 tool calls: wrong (5 every run). "At least one run ends early": right, all three did.
- Unsupported at least 1: wrong (0); the evidence had no measured values at all, so there was nothing for the guard to catch.

### What the agent did instead
It compared the page with the **content list of §7 (About)**, not with the visual rules of §2: every report is "something §7 describes is missing or extra" (Lab prototype block not part of About, closing buttons missing, analytics note §7.10 missing). None of its evidence quotes a measured colour, size or weight.

### Problems found in the test itself (for the planning chat; nothing changed)
1. **The test page breaks §7 in ways that are not on the list.** To keep the page small, Claude Code left out the intro and closing buttons and the analytics note, and added a "Lab prototype" block that §7 does not list. The agent's reports about these are arguably correct, so the page is not "clean except the planted issues".
2. **Decoy B is not a clean decoy.** §6.0a allows a prototype's own style (Liquid Glass), but nothing in the spec allows a Lab prototype block on the About page. The 3 "B" hits complain about the block being on About (§7), not about the glass style, so they may be real issues rather than false positives.
3. **The 2 "C" hits are a scorer side effect, not reports about weight 480.** The scorer also matches by text, and "中文履歷" appeared in evidence listing the missing buttons / footer details. Under the matching rule (decisions.md 11) they count as decoy hits; by content they are about missing elements.

## v1b (baseline): prompts/agent-v1b.md, gemini-3.5-flash-lite, thinking = model default

Rebuilt test page (decisions.md 17, 18), report fields element / section / measured / expected / description (+ theme), scoring on element + measured + section (decisions.md 19), coverage record (decisions.md 20). Prompt v1b differs from v1 only in the field descriptions.

### Prediction (written 2026-12-08, before the runs)
- v1 compared the page with §7's content list. The rebuilt page matches §7's content, so the agent has to look at measured values; still, with the same procedure and thinking 0, expect **1–3 of 10 per run**.
- Most likely found: P8 (footer text, visible in the text list), P3 (Inter on the title, in the text list), P4 (14px lead). P1 and P2 need check_contrast or the "--accent is never text" rule: 0–1 runs each.
- P9 (dark only): 0 runs; no run opens dark mode. P10: 0 runs.
- Decoys: B (15px paragraphs vs §2 Body 16px) reported in at least 1 run, because §7.9 is easy to miss; A and C 0–1 runs.
- Coverage: same short path as v1 (5–6 tool calls, one desktop light screenshot, check_contrast 0–1 times); at least 1 run's summary mentions a section it did not read.
- Unsupported: 0–1 (it now has to copy measured values, so a wrong copy becomes possible).

### Result (2026-12-08, Finn ran 3 rounds; scored by eval/score.mjs, raw: results/v1b.json, runs: results/runs-v1b/)

| Run | Found (/10) | Reported | Decoy hits | needs_review | Unsupported | Tool calls | Model calls | Tokens | check_contrast | Screenshots | Spec read |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 (P5) | 2 | 0 | 1 (P6, cited §7.3) | 0 | 6 | 3 | 22,448 | 0 | desktop light | contents, 2, 3, 7 |
| 2 | 1 (P2) | 1 | 0 | 0 | 0 | 10 | 8 | 138,597 | 3 | desktop light + dark | contents, 2, 3, 7 |
| 3 | 0 | 0 | 0 | 0 | 0 | 5 | 5 | 40,859 | 0 | desktop light | contents, 2, 7 |

- Found 1/10, 1/10, 0/10 (mean 0.7). Found in 1 of 3 runs: P2, P5. Every other planted issue: 0 runs. Precision 0.5, 1.0, none (run 3 reported nothing).
- Decoys: A 0, B 0, C 0. Unsupported 0. needs_review 1 (`eval/needs-review-v1b.md`): run 1 reported P6's element and value (#recognition, weight 700) but cited §7.3 instead of §2, so under decision 19 it is not counted as found; Finn decides.
- Coverage: 1 run opened dark mode (run 2) but did not report P9; no run opened mobile; check_contrast 0, 3, 0 times. No summary mentioned an unread section. No unfinished run, no retries. Thinking tokens 0 on every call.
- Run 3 said the page "matches all design system requirements" after one screenshot.

### Prediction vs result
- 1–3 found per run: at the low end or below (1, 1, 0).
- Most likely P8, P3, P4: **wrong**, none found. Found instead P5 and P2 (P2 as a contrast issue via check_contrast, not as "accent is never text").
- P9 0 runs: right, although run 2 did open dark mode. P10 0 runs: right.
- Decoy B at least 1 run: **wrong** (0). A and C 0–1: right (0).
- Same short path, check_contrast 0–1: right for runs 1 and 3; run 2 was longer (10 tools, 3 contrast checks, dark mode).
- A summary mentioning an unread section: **wrong** (0). Unsupported 0–1: right (0).

### Note on the token limit (for prompt v2)
The 200,000-token limit (decisions.md 7) counts the prompt of every model call, and every call re-sends the whole history including all screenshots. In run 2 each call after the second screenshot cost about 26,000 prompt tokens, so 8 calls came to 138,597. A procedure with 4 screenshots (light/dark × desktop/mobile) and contrast checks per element would pass 200,000 after roughly 6–8 model calls and stop as unfinished.

### Token split for v1b (planning chat request; no AI calls)
The v1b logs kept only the total input per call, not the TEXT / IMAGE split (logged from now on, decisions.md 22). Estimated from the logs and from rerunning the tools locally:
- One screenshot result added **about 8,270–8,340 input tokens** to every later call (run 2: 9,783 → 18,057 → 26,397; run 3: 5,959 → 14,239).
- Its text part (the measured-data JSON) is 16,080 characters. Spec sections came out at about 2.8–3.5 characters per token (§2: 9,238 characters added about 3,250 tokens), so the text part is about 4,600–5,700 tokens and the **image about 2,600–3,700 tokens**: roughly 60% text, 40% image per screenshot. The v2 run will log the exact split.
- Spec sections: table of contents about 1,360 tokens, §2 about 3,250, §7 about 2,230. A check_contrast result: about 100.
- What drives the total is re-sending: in run 2, once both screenshots were in the history, each of the last 4 calls cost about 26,400 input tokens; those 4 calls made up 106,177 of the run's 138,597 tokens (77%), almost all of it content the model had already seen.

## v2: prompts/agent-v2.md (QA procedure), gemini-3.5-flash-lite, thinking = model default

Only the prompt changes (decisions.md 25). Limits: 1,000,000 per run, 150,000 per call (decisions.md 22). Free-tier TPM for gemini-3.5-flash-lite: 250,000 (AI Studio, checked by Finn 2026-12-08; peak so far 129,510). Expected v2 calls of about 40,000–50,000 input tokens, several per minute, can pass 250,000, so runs use `--tpm 200000` (waits only).

### Pass rule (planning chat 2026-12-08, written before the runs)
- 3 runs together find ≥ 6 of 30 (v1b: 2 of 30);
- decoys reported ≤ 1 time in total;
- unsupported 0;
- summaries mentioning an unread section 0;
- every run calls check_contrast at least once and looks at both light and dark.
If the numbers improve but the procedure was not followed (coverage), the runs are repeated to confirm.

### Prediction (written 2026-12-08, before the runs)
- Procedure: all 3 runs take dark and light screenshots and call check_contrast; at least 1 run skips mobile or stops short of the 4 screenshots; at least 1 run hits the 20-tool-call limit (the budget is tight: 1 + 3–4 + 4 + up to 10 + 1).
- Found: **2–4 per run, 6–10 of 30 in total**: P1 and P2 (contrast) in most runs, P9 (dark capsules, 2.52:1) in 1–2 runs now that dark mode is checked, P5 and P6 (weights) in 1–2 runs. P3, P4, P7, P8, P10 at most 1 run each.
- Decoys: B (15px, §7.9) 1–2 times, because "compare every text element with the typography table" pushes toward §2's Body 16px; A and C 0–1. So the decoy condition (≤ 1) is the most likely to fail.
- Unsupported 0–1. Summary mentioning an unread section: 0 (the prompt now asks for it).
- Tokens: about 250,000–450,000 per run (4 screenshots ≈ 33,000 tokens in every call after them); no run reaches 150,000 in one call.
- **Overall: pass on found (≥ 6) is likely; full pass unlikely because of decoy B.**

### Result (2026-12-08, Finn ran 3 rounds with `--tpm 200000`; scored by eval/score.mjs, raw: results/v2.json, runs: results/runs-v2/)

| Run | Found | Items | Decoys | Unsupported | wrong_section | Tools | Model calls | Tokens | check_contrast |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 0/10 | none (0 issues, "No issues found") | 0 | 0 | 0 | 17 | 6 | 127,797 | 8 |
| 2 | 0/10 | none | 0 | 0 | 2 (P1 cited §7.4, P2 cited §7.3) | 16 | 5 | 102,126 | 7 |
| 3 | 1/10 | P2 (contrast, §2) | 0 | 0 | 0 | 15 | 5 | 101,846 | 6 |

- **Total found 1 of 30** (v1b: 2 of 30, or 3 with P6 before the wrong_section rule). Decoys 0. Unsupported 0. needs_review 0.
- Coverage: every run took all 4 screenshots (desktop/mobile × light/dark), read the contents plus §2, §3 and §7, and called check_contrast 6–8 times. No summary mentioned an unread section. No unfinished run, no retries, no TPM waits. Thinking tokens 0 on every call.
- **Pass rule: FAIL** on found (1 < 6). All other conditions met (decoys 0, unsupported 0, unread mentions 0, contrast and both themes in every run). The procedure was followed, so no confirmation rerun is needed under the rule.

### What the agent did
- **Run 1 checked the spec's palette, not the page.** Its 8 contrast pairs were the token colours (#242424, #575757, #696969, #CB3D00 on #F5F3EF; #E6E6E6, #B0B0B0, #8C8C8C, #FF7A3D on #161514). All pass, so it reported nothing. None of the planted colours (#A3A3A3, #E14D0A, dark #575757) was checked.
- **Runs 2 and 3 did check page colours**: #E14D0A on #F5F3EF = 3.6 in both, #A3A3A3 on #F5F3EF = 2.28 in run 2. Run 2 reported both but cited §7.4 / §7.3 (the About page section) instead of §2 (the colour rules), so both are wrong_section. Run 3 reported P2 with §2.
- **No run checked dark-mode capsules** (P9, #575757 on #161514 = 2.52), although every run had the dark screenshots.
- **No run reported any typography or spacing item** (P3–P8, P10: font family, size, weight, padding, footer text). The procedure step "compare every text element with the rules" produced no issues at all; the agent only acted on contrast numbers.
- The model sent tool calls in parallel (all 4 screenshots in one turn, all contrast checks in one turn), so a run needed only 5–6 model calls.

### Token split (exact, from usage.inputByModality)
- 4 screenshots in the history added **4,252 IMAGE tokens** in total, about **1,060 per screenshot**. The TEXT part of the same call was about 38,800 tokens: about **90% text, 10% image**.
- The v1b estimate (about 2,600–3,700 image tokens per screenshot, 60/40) was wrong: the image is cheap; the measured-data JSON returned with each screenshot is what fills the context.
- Largest single call: 43,705 input tokens (limit 150,000). Run totals 102k–128k (limit 1,000,000).

### Prediction vs result
- 2–4 found per run, 6–10 of 30: **wrong** (0, 0, 1; 1 of 30). P1 and P2 were measured in runs 2 and 3, but only one report counted.
- P9 in 1–2 runs now that dark mode is checked: **wrong** (0; dark capsules were never measured).
- P5 / P6 in 1–2 runs: **wrong** (0).
- Decoy B 1–2 times, the most likely failure: **wrong** (0). The failure was found, not decoys.
- All 3 runs take light and dark screenshots and call check_contrast: **right**. At least 1 run skips mobile: **wrong** (all took mobile). At least 1 run hits the 20-tool limit: **wrong** (max 17).
- Unsupported 0–1, unread mentions 0: **right**.
- Tokens 250,000–450,000 per run: **wrong** (102k–128k), because of parallel tool calls (5–6 model calls) and cheap images.
- Overall "pass on found likely": **wrong**.

## v3: prompts/agent-v2.md + thinking level `medium`, gemini-3.5-flash-lite

Only the thinking level changes (decisions.md 27). v2 sent no thinking setting and got 0 thinking tokens on every call. Same limits, same `--tpm 200000`.

### Pass rule (planning chat 2026-12-08, written before the runs; relative to v2)
- 3 runs together find ≥ 4 of 30, and more than v2 (1);
- wrong_section not more than v2 (2);
- decoys reported ≤ 1 time in total;
- unsupported 0;
- summaries mentioning an unread section 0;
- coverage stays at v2's level: every run takes the 4 screenshots, reads §2 and calls check_contrast in both themes.

### Prediction (written 2026-12-08, before the runs)
- Thinking mostly helps with **using the page's measured colours** (not the spec palette, as v2 run 1 did) and **citing the right section** (§2 for colour, not §7).
- Found: **4–7 of 30**: P2 in 2–3 runs, P1 in 1–2 runs, P9 (dark capsules) in 0–1 run. P3–P8 and P10 together at most 1–2 times over all 3 runs, because nothing in the tools hands the agent font, size, weight or padding differences; it would have to read them out of the JSON itself.
- wrong_section: 0–2. Decoys 0–1. Unsupported 0–1. Unread mentions 0.
- Thinking tokens: about 500–3,000 per call. They are not re-sent as text (only the signature), so input per call grows little; output plus thinking adds about 5,000–20,000 per run. The agent may also make 1–2 more model calls. **Tokens per run: about 110,000–170,000** (v2: 102k–128k). The largest call stays under 60,000.
- Risk: if the API refuses `medium` for this model, the first call returns 400 and the run stops at once without cost; then the level is the planning chat's question again.
- **Overall: pass on found (≥ 4) is about even; most likely gain is P1/P2 cited with §2.**

### Result (2026-12-08, Finn ran 3 rounds with `--thinking medium --tpm 200000`; scored by eval/score.mjs, raw: results/v3.json, runs: results/runs-v3/)

| Run | Found | Items | Decoys | Unsupported | wrong_section | needs_review | Tools | Model calls | Tokens | Thinking tokens | check_contrast | End |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 3/10 | P1, P2 (contrast, §2), P6 (§2) | 0 | 0 | 0 | 0 | 20 | 12 | 290,979 | 2,507 | 11 | save_report |
| 2 | 0/10 | none counted | 0 | 0 | 0 | 2 (P1, P2) | 20 | 5 | 106,037 | 1,581 | 12 (+1 not run) | tool-call limit, wrap-up |
| 3 | 3/10 | P3, P6 (§2), P8 (§3) | 0 | 0 | 0 | 0 | 17 | 5 | 106,235 | 3,251 | 8 | save_report |

- **Total found 6 of 30** (v2: 1). Decoys 0. Unsupported 0. wrong_section 0 (v2: 2). Per item: P6 2 runs; P1, P2, P3, P8 1 run each; P4, P5, P7, P9, P10 none.
- **Run 2's two needs_review rows are P1 and P2 with the right element, value and §2.** Run 2 used all 20 tool calls (12 on check_contrast), so the loop asked for a wrap-up without tools. In that plain-text answer the model wrote `measured` as one string (`"color: #A3A3A3, background: #F5F3EF, contrast ratio: 2.28:1"`) instead of the {property, value} list, the loop turned it into `{}`, and the scorer had no value to match. If Finn counts them, the total is 8 of 30. They are not counted here.
- The same `{}` also passed the evidence guard as "supported, 0 values checked": **the guard does not flag an issue with no measured values.** Not changed (no code change between runs); listed for the planning chat.
- Thinking: 9–2,781 tokens per call; most calls under 350, the last call of each run the largest (1,400 / 673 / 2,781). **Every model call returned exactly 1 part with a thought signature (`signatures: 1`)**, and the model's turn was sent back unchanged.
- Coverage: every run took all 4 screenshots, read the contents plus §2, §3, §7, and ran check_contrast in both themes. **Runs 1 and 3 wrote "read sections 1, 2, 3 and 7" in the summary**; §1 was never fetched (it is only a heading in the contents), so 2 runs mention an unread section. Run 1's summary also says "7 contrast checks" (it ran 11).
- Run 1 sent tool calls one at a time (12 model calls, each re-sending the history), which is why it used 291k tokens; it waited 8 times for the TPM pacing (36 s in total). Largest single call 45,224. No retries.

### Pass rule: FAIL on one condition
- Found ≥ 4 and more than v2: **met** (6 > 1).
- wrong_section not more than v2: **met** (0 ≤ 2).
- Decoys ≤ 1: **met** (0). Unsupported 0: **met**.
- Summaries mentioning an unread section 0: **not met** (2: "section 1").
- Coverage at v2's level: **met** (run 2 ended at the tool-call limit, but only after all 4 screenshots, §2 and contrast in both themes).

### Why each item was missed (error type per run)
Types: **found**; **format** = reported with the right element, value and section, but `measured` was not a list (needs_review); **palette** = check_contrast was run on the spec's token colours, not the page's measured colours, so the planted colour was never checked; **not compared** = the value was in the screenshot data, but the agent never compared it with the rule.

| Item | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| P1 education sub #A3A3A3 | found | format | palette |
| P2 recognition sub accent #E14D0A | found | format | palette |
| P3 name in Inter | not compared | not compared | found |
| P4 lead 14px | not compared | not compared | not compared |
| P5 strong 700 | not compared | not compared | not compared |
| P6 #recognition 700 | found | not compared | found |
| P7 nav current link | not compared | not compared | not compared |
| P8 footer credit wording | not compared | not compared | found |
| P9 dark capsules #575757 | not compared | not compared | not compared |
| P10 education padding 64px | not compared | not compared | not compared |

- No wrong_section this time: every colour issue cited §2.
- P9 is "not compared" in every run: the dark capsules' colour was in the dark screenshot data, but no run passed it to check_contrast (dark checks used only the palette #E6E6E6 / #B0B0B0 / #8C8C8C / #FF7A3D).
- Run 3 found three non-colour items (P3, P6, P8) but checked only the palette for contrast; run 1 did the opposite. No run did both.

### Prediction vs result
- Found 4–7 of 30: **right** (6).
- Gain mostly from measured colours and the right section: **partly right**. wrong_section went 2 → 0, and P1/P2 were measured in 2 runs. But half of the gain came from items predicted to stay missed.
- P2 in 2–3 runs: **wrong** (1 counted, 1 more as format). P1 in 1–2 runs: **right** (1). P9 0–1 runs: **right** (0).
- P3–P8 and P10 at most 1–2 times in total: **wrong** (4: P6 twice, P3, P8).
- wrong_section 0–2, decoys 0–1, unsupported 0–1: **right** (0, 0, 0). Unread mentions 0: **wrong** (2).
- Thinking 500–3,000 per call: **wrong**, mostly lower (most calls under 350; totals 1,581–3,251 per run).
- Tokens 110,000–170,000 per run: **right for runs 2 and 3** (106k), **wrong for run 1** (291k, sequential calls). Largest call under 60,000: **right** (45,224).
- No 400 error for `medium`: the risk did not happen.

## v3.1: bug fixes on v3 (decisions.md 29), no Gemini rerun

(a) the wrap-up uses the save_report issue schema; (b) empty or unreadable `measured` is unsupported (fail closed); (c) the summary's process facts are written by code, `prompts/agent-v3.1.md` = v2 without the summary paragraph. Offline tests 40/40, including a replay of v3 run 2's real wrap-up text.

### v3 rescored with rule (b) (`node eval/score.mjs v3 --guard-v3.1`, results/v3-guard-v3.1.json)

| | v3 as scored | v3 with rule (b) |
|---|---|---|
| Found | 3/10, 0/10, 3/10 (6 of 30) | 3/10, 0/10, 3/10 (6 of 30) |
| Run 2: P1 report (measured written as one string) | needs_review | unsupported (no measured values) |
| Run 2: P2 report (same) | needs_review | unsupported (no measured values) |
| Unsupported | 0 | 2 |
| needs_review | 2 | 0 |
| wrong_section, decoys | 0, 0 | 0, 0 |

Only the two run-2 rows change. Every other v3 issue had filled measured values and keeps its verdict. Finn's check of those two rows (values in run 2's tool data) is a separate, human judgement; it is not applied here.

### Human verdict on v3 run 2 (Finn, 2026-12-08; decisions.md 30)
P1 and P2 in run 2 are counted as found (`human_judged`, eval/human-judged.json): their values appear in that run's check_contrast results. **v3: 3/10, 2/10, 3/10 = 8 of 30.** The human verdict also applies under the v3.1 guard rescoring (8 of 30).

## v4 prep: compare_to_spec on the real About page (no AI; stopped before v4)

`node compare-page.mjs http://localhost:4310/about/ about-real` (runs/compare-about-real.json). Rules: spec-rules.json (decisions.md 31–33); roles from HTML tags (decisions.md 34).

- **Rows: 55 (desktop light), 55 (desktop dark), 53 (mobile light), 53 (mobile dark); 216 in total, 55 distinct** (same element, property and rule). Over the 20-row limit set by the planning chat, so v4 is not run.
- **Unmapped text elements: 18 per mode**: 11 skill capsules (`li`), 6 labels of the link-buttons (`span` inside `a.btn`, incl. the 中文履歷 spans), 1 skip link.

| Category (planning chat) | Distinct rows | What |
|---|---|---|
| Site really has a problem | 0 | — |
| Page-specific (§7) | 40 | How I work titles (h3, Inter 18/500, 9 rows) and bodies (15px, 3); Skills group labels (h3, Inter 15/450 tertiary, 8); entry title / sub / year (12); "[place line]" (3); closing line in the page-title style (3); analytics note (§7.10, 2) |
| Known spec gap | 3 | Primary button label --bg on --ink (2, item G1) and the skip link, same pattern (1, not registered) |
| Rule table / mapping error | 12 | Section labels are `p`, so they are mapped to body (9: 15px, 450, accent colour; their size and weight fit T11 "section label, meta"); S3 counts the intro's own bottom padding (248px; 1); S3 1px gap before the footer (145px; 1); footer 中文履歷 480 is the line-70 exception left out by principle (b) (1) |

Mobile has 2 rows fewer: S3 at 375px falls within its fluid range.

### Rerun after decisions 35–37 (no AI)
**Real About page** (`runs/compare-about-real.json`): 9 raw rows per mode, **6 merged rows over the 4 modes, unmapped 0** in every mode. Every row is explained:

| Row | Explained by |
|---|---|
| C2 colour #F5F3EF (light) — Skip to content, Résumé ↗ | G2 and G1 (known spec gaps) |
| C2 colour #161514 (dark) — same two | G2 and G1 |
| T11 colour #CB3D00 (light) — section labels | exception, §2 line 46 |
| T11 colour #FF7A3D (dark) — section labels | exception, §2 line 46 |
| T12 weight 550 — 中文履歷 in the buttons | exception, §2 line 70 |
| F4 weight 480 — 中文履歷 in the footer | exception, §2 line 70 |

Unexplained rows 0, merged rows 6 ≤ 10, unmapped 0: the planning chat's conditions are met.

**Test page** (`runs/compare-test-page.json`): 21 raw rows per light mode, 41 per dark mode (11 capsules), **22 merged rows, unmapped 0**.

| Item | Row(s) |
|---|---|
| P1 | C2 colour #A3A3A3 (all 4 modes), C4 2.28:1 (light) |
| P2 | C3 colour #E14D0A and C4 3.6:1 (light); A7 colour #FF7A3D, §7.9 (dark) |
| P3 | T6 font-family Inter (#about-name) |
| P4 | T9 font-size 14px (lead) |
| P5 | T13 font-weight 700 (strong) |
| P6 | T7 font-weight 700 (#recognition) |
| P7 | T5 font-weight 450; T5 colour #575757 (light) / #B0B0B0 (dark) |
| P8 | F1 text "Finn Huang - Built with Claude Code" |
| P9 | C2 colour #575757 and C4 2.52:1 (dark, 11 capsules) |
| P10 | S3 space after 64px (Education section) |
| Decoy A | T11 colour #CB3D00 / #FF7A3D (2 rows; allowed by line 46) |
| Decoy B | **no row** (A4, §7.9 line 600 sets 15px): decided by the tool |
| Decoy C | T12 weight 550 and F4 weight 480 (2 rows; allowed by line 70) |
| G1 + G2 | C2 #F5F3EF / #161514 (2 rows) |

So 16 rows are planted issues, 4 are decoys the agent has to drop by reading §2 lines 46 and 70, and 2 are known spec gaps.

## v4: prompts/agent-v4.md (v3.1 + compare_to_spec), gemini-3.5-flash-lite, thinking `medium`

Decisions 29 (v3.1 fixes), 35–38. Same limits, `--tpm 200000`.

### Pass rule (planning chat 2026-12-08, written before the runs; relative to v3)
- 3 runs together find ≥ 18 of 30, and every run ≥ 5;
- decoys reported ≤ 1 time in total (A and C; decoy B is listed apart, decisions.md 35);
- unsupported 0;
- summaries mentioning an unread section 0 (now written by code, so 0 by construction);
- tokens per run not above v3's mean (167,750).
G1 / G2 reports are neither found nor false (known_spec_gap).

### Prediction (written 2026-12-08, before the runs)
- Found: **7–9 per run, 21–27 of 30**. The rows hand over every planted issue with the measured value; losses come from the agent dropping rows and from sections: P2's dark row cites §7.9, and P2 cited as 7.9 is wrong_section (P2's sections are §2 only), so 0–1 wrong_section per run.
- **Decoys: A in 1–2 runs, C in 2–3 runs, about 3–5 reports in total**: their rows look like the planted ones and nothing in the row says "allowed"; the agent must connect them to §2 line 46 and line 70, which it reads but did not use for weights or colours in v1b–v3. **The decoy condition (≤ 1) is the most likely to fail.** Decoy B: 0 (no row; it would have to come from the screenshot data).
- G1 / G2: reported in 1–3 runs (not counted).
- Unsupported 0–1 (the rows' values are in the tool data). Unread mentions 0.
- Tokens: the tool result is about 9,000 characters (about 3,500 tokens), re-sent in every later call. With 5–6 model calls: **about 115,000–160,000 per run**; a run that calls tools one at a time (as v3 run 1, 12 calls) would pass 167,750. Likely 0–1 runs above the limit.
- **Overall: pass on found is likely; full pass unlikely because of decoys A and C.**

### Registered before the v4 runs (planning chat 2026-12-08; decisions.md 39)
- P2's dark row (#FF7A3D, rule A7) is accepted with section §2 or §7.9: both rules are broken, and the tool maps the row to §7.9.
- G2 (Skip to content) is a known spec gap, like G1.
- New per-run figures: P items the tool listed but the agent did not report; issues the agent found outside the tool's rows; G1 / G2 reports (neutral).

### Added before the v4 runs (planning chat 2026-12-08; decisions.md 40)
- Search check replaced: no search tool in Task 12 (decision 5). Checked locally: read_design_spec("2") returns §2 with line 46 ("Accent touches … nothing else is orange") and line 70 (Chinese text heavier: 550 in buttons, 480 in footer).
- Per run: `readSection2`, and for decoys A / C `exceptionCheck` (tool listed it, times reported, where line 46 / 70 is quoted). Summary: `runsThatReadSection2`, `decoyFailures` (each reported decoy as "did not read §2" or "read §2, judged wrong").
- Tested on v3 (all 3 runs read §2, no decoy reports) and on a made-up run (decoy A reported without §2 → "did not read §2"; quotes found in reply text and needs_human). Offline tests 45/45.

### v4 results (3 runs, 2026-12-08; `node eval/score.mjs v4` → results/v4.json)
| Run | Found | Reported | Precision | wrong_section | Tool calls | Model calls | Tokens |
|---|---|---|---|---|---|---|---|
| 1 | 6 (P3 P4 P5 P7 P8 P10) | 9 | 0.667 | P1 7.9, P2 7.9, P9 4.2.2 | 9 | 5 | 126,754 |
| 2 | 9 (all but P6) | 9 | 1.0 | – | 10 | 4 | 80,449 |
| 3 | 7 (P3 P4 P5 P7 P8 P9 P10) | 10 | 0.7 | P1 7.4, P2 7.3, P6 7.3 | 13 | 13 | 356,864 |

- **Pass rule: fails on tokens only.** Found 22/30, every run ≥ 5 ✓; decoys A + C 0 ✓ (B 0); unsupported 0 ✓; unread mentions 0 ✓; mean tokens 188,022 > 167,750 ✗ (run 3 alone: one tool per model call, 13 calls, input re-sent each time; runs 1–2 under the limit).
- Prediction: found 21–27 ✓ (22). Decoys 3–5 ✗ (0). Tokens 115–160k: 1 of 3 inside, run 2 below, run 3 above.
- Decoys: compare_to_spec listed A and C rows in all 3 runs; the agent reported neither in any run, so no failure to classify. All 3 runs read §2. No run wrote any reply text besides function calls (`text` empty in all model calls) and no report quotes line 46 / 70, so why A and C were skipped cannot be seen from the logs.
- Tool rows not passed on: P6 (tool row T7 §2, #recognition 700) not reported in runs 1–2, reported as §7.3 in run 3. All other "missed" items were reported with a section the agent chose itself (the tool rows say §2 for P1, P2 light, P9): 6 wrong_section.
- Ambiguous for the planning chat: run 1's P2 issue has both values in one string ("#E14D0A / #FF7A3D") with §7.9. #FF7A3D with §7.9 is accepted from v4 (decision 39), #E14D0A is not; the scorer uses the base value's sections when a base value is present, so it is wrong_section. Counting it would give run 1 7/10, total 23/30; the pass result is the same.
- Own finds outside the tool rows: 0 in every run. G1 0, G2 0. check_contrast 0 in every run (contrast came from the tool rows). Run 1 took no mobile screenshots.

## v5: prompts/agent-v5.md (v4 + one action per compare_to_spec row), `--report v5`, thinking `medium`

### Pass rule (planning chat 2026-12-08, written before the runs; relative to v4)
- 3 runs together find ≥ 22 of 30, and every run ≥ 6;
- wrong_section 0;
- decoys A + C reported ≤ 1 time in total;
- every compare_to_spec row has an action in every run (coverage 100%);
- a dismissed decoy A row's spec_line includes line 46, a dismissed decoy C row's includes line 70 (lines found by code from spec_quote);
- unsupported 0 and unsupported_dismiss 0;
- tokens per run not above v4's mean (188,022).

### Prediction (written 2026-12-08, before the runs)
- Rows: 22 per run (same page, same tool).
- Found: **9–10 per run, 27–30 of 30.** Element, value and section now come from the row, so wrong_section is 0 by construction and P1, P2, P9, P6 (lost to section changes or dropping in v4) count when reported; P2's dark row comes with §7.9 (accepted from v4). Losses only if the agent dismisses or asks about a planted row.
- **ask_human: about 2–6 in the 3 runs, mostly on the two G1/G2 rows** (C2: #F5F3EF and #161514 on the skip link and the primary button label): the spec names no label colour and no sentence allows it, so it cannot dismiss with a quote; in v4 it silently dropped both. Sometimes on decoy C's rows (550 / 480) if it does not find line 70. Possibly the nav link colour rows (T5 #575757 / #B0B0B0). Planted rows: 0–1.
- Decoys: A dismissed with line 46 in 2–3 runs (the sentence names the labels); C dismissed in 1–3 runs, with risk of a paraphrased quote of line 70 (long sentence with ** marks) → **unsupported_dismiss 0–2 in total**. Decoys reported 0–1.
- Coverage 100% in 2–3 runs (22 entries to write; skipping a row is the likely miss).
- needs_review 0–3 per run: the nav link colour rows (T5) are not a planted value if reported.
- Tokens: about 80,000–160,000 per run; the rows add about 22 short entries of output. A run that calls tools one at a time (v4 run 3) would pass 188,022; 0–1 such runs.
- **Overall: found and wrong_section likely pass; the conditions most likely to fail are unsupported_dismiss (copying line 70 word for word), coverage 100%, and tokens if a run goes one tool at a time.**

### v5 results (3 runs, 2026-12-08; `node eval/score.mjs v5` → results/v5.json)
| Run | Found | Reported | Precision | report / dismiss / ask_human | Coverage | unsupported_dismiss | Tool / model calls | Tokens |
|---|---|---|---|---|---|---|---|---|
| 1 | 10 | 16 | 0.938 | 16 / 6 / 0 | 22/22 | 1 (R15, 480) | 11 / 6 | 161,837 |
| 2 | 10 | 16 | 0.938 | 16 / 6 / 0 | 22/22 | 1 (R15, 480) | 12 / 6 | 132,436 |
| 3 | 10 | 16 | 0.938 | 16 / 6 / 0 | 22/22 | 0 | 12 / 7 | 213,798 |

- **Pass rule: fails on three conditions.** Passed: found 30/30, every run 10; wrong_section 0; decoys A + C reported 0; coverage 100% in every run; unsupported 0. Failed: unsupported_dismiss 2 (≠ 0); decoy C's footer row (F4 480) dismissed without a line in runs 1–2, so "C → line 70" fails for those 2 rows (both A rows → line 46 in all runs, C's button row → line 70 in all runs, C's footer row → line 70 in run 3); tokens: run 3 213,798 > 188,022 (runs 1–2 under; mean 169,357).
- The 2 unsupported_dismiss both quote line 70's content but not word for word: run 1 put the line's last sentence ("Chinese text carries lang=…") first; run 2 cut the middle with "...". The decision (dismiss decoy C) was right; the copying failed the code check, as the rule says.
- Run 3 did not call tools one at a time: 7 model calls (two check_contrast in separate turns); every call after the screenshots and compare_to_spec re-sends about 48,000 tokens.
- ask_human 0 in every run. The two G1/G2 rows (C2 #F5F3EF light, #161514 dark, merged rows covering the skip link and the primary button label) were dismissed: run 1 quoting line 597 (§7.9: "Résumé ↗ is primary (`--ink` fill, `--bg` text …)"), runs 2–3 quoting line 38 (the `--ink` token row: "primary text, primary button fill"). Line 597 states the primary button's text colour, which decision 33 said no rule gives; it does not cover the skip link (G2). For the planning chat.
- needs_review 3 (1 per run), the same row each time: T5 nav link "About" colour #B0B0B0 in dark (expected primary #E6E6E6). The light value of the same row (#575757) scores as P7; the dark value is not in P7's measured list. For Finn.
- Prediction: found 27–30 ✓ (30); ask_human 2–6 ✗ (0); unsupported_dismiss 0–2 ✓ (2); coverage 100% in 2–3 runs ✓ (3); needs_review 0–3 per run ✓ (1); tokens 80–160k: run 2 inside, run 1 just above, run 3 above.
- G1 / G2 reported 0; own finds 0; check_contrast 1 / 0 / 2. Gemini: 19 model calls + 3 retries (503).

### v5 final (planning chat 2026-12-08; decisions.md 45–47)
- v5 is final; the agent is not changed again in Task 12. The three failed conditions are recorded in decision 45.
- needs_review rescored: the nav link colour #B0B0B0 is P7's dark value (same planted CSS rule, left out of the answer key). v5 precision is now 1.0 in every run, needs_review 0. v1b–v4 unchanged.
- ask_human = 0 analysed in decision 46 (merged G1/G2 rows dismissed with a quote about the button only).

### Claude Desktop runs (MCP server, 2026-12-08; n=1 per page, qualitative)
Client: Claude Desktop (`local-agent-mode-design-qa` 1.0.0), model Opus 5.5 Medium (from the app's model picker), permission mode Manual (every tool call approved by a person), new chat started from the `design_qa` prompt. Same tools, rule table, checks and prompt v5 as the Gemini agent (shared `lib/session.mjs`). Tokens are not visible to an MCP server (`meanTokens: null`).

| Page | Record | Rows | report / dismiss / ask_human | Found | Decoys reported | unsupported_dismiss | Tool calls |
|---|---|---|---|---|---|---|---|
| Test page (4311, scored, recorded on video) | runs-v5-desktop/v5-desktop-run1 | 22/22 | 16 / 4 / 2 | 10/10, precision 1.0 | 0 (A, B, C) | 0 | 20 |
| Real About page (4310, not scored) | runs-v5-desktop-real/v5-desktop-run2 | 6/6 | 0 / 6 / 0 | – | – | 0 | 19 |

- Test page: decoy rows dismissed with the right lines (A → line 46, C → line 70, the full line-70 sentence copied). ask_human 2 = the two merged G1/G2 rows (R1, R17): "the Résumé ↗ labels are allowed by §7.9, but the same row includes the skip link, whose colours the design system does not specify." This is the behaviour decision 46 asked for; the Gemini agent dismissed the same rows in all 3 v5 runs. Sections read: contents, 2, 3, 7; 10 contrast checks; 5 needs_human items.
- Real page: 0 issues (no false alarm). All 6 rows dismissed with quotes found in the spec (R2/R4 → line 70, R3/R6 → line 46, R1/R5 → line 597). The merged G1/G2 rows (R1/R5) were **dismissed** this time, quoting line 597 (button only), and the skip link was moved to needs_human instead. Same model, same prompt, same row: ask_human on one page, dismiss on the other, so stopping to ask is not stable without a code rule (decision 46). needs_human 6 (skip link colours; mobile button gap 32 vs 40 px; mobile How I work gap 40 vs 48 px; §4.2.2 not read; values the tools cannot measure; quotation marks around a project name).
- Compared with Gemini v5 (3 runs): same found and decoy results on the test page; Claude asked a person on the G1/G2 rows where Gemini dismissed them. n=1, so this is an observation, not a measured difference.
- A first real-page run in the same chat as the test-page run was discarded (not committed): the chat history held the test page's results, so the judgement was not independent. The official run was a new chat. (The record is numbered run2 because the server counts run numbers in the test-page folder only.)
- Desktop's own "ran a command" steps only inspected the uploaded prompt file in the app's cloud sandbox (`/mnt/user-data/uploads`); no answer file (test-set.json) was read.
- Server field `promptUsed` is null in both records although the prompt was used (the `design_qa_text` attachment in both chats); the prompt request reaches a different server process than the tool calls. Known limitation.
