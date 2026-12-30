# Design QA Agent

An agent that checks a web page against its written design system, and has to justify every rule it lets pass.

In the recorded evaluation, the planted issues it found went from **2 of 30 (v1b) to 30 of 30 (v5)**, with **0 reports on the decoys**. That is one test page, 3 runs per version; see [Known limitations](#known-limitations) before reading much into it.

## The problem

A design system says "section headings are weight 400" or "this orange is never used for text". Checking a page against such a document by hand is slow, and small things slip through: a label that fails contrast only in dark mode, a gap of 64px instead of 144px.

A checker that only compares numbers has the opposite problem. Design systems contain exceptions ("Chinese text is set heavier on purpose"), and a tool that ignores them raises false alarms.

So the work is split:

- **Code measures.** A browser reads the real colours, fonts, sizes and spacing in light and dark mode, on desktop and mobile, and compares them with a rule table.
- **The agent judges.** For every difference it must choose: `report` it, `dismiss` it with a sentence copied word for word from the design system, or `ask_human`.
- **Code checks the judgement.** A quote that is not in the document is marked as unsupported, and a measured value that no tool returned does not count.

## Install

Needs [Node.js](https://nodejs.org) 26 and Microsoft Edge or Google Chrome. Tested only on Windows 11 with Node 26.13 and Edge; other systems and versions are not verified.

```
git clone https://github.com/FinnHuang0803/design-qa-agent.git
cd design-qa-agent
npm install
```

The tools use the browser you already have. For Chrome, set the environment variable `QA_BROWSER` to `chrome` (not verified).

## Demo

**Video:** <https://finnhuang0803.github.io/ai/design-qa/>. The video checks my real website; this repo uses a sample page instead, so what you see here will look different.

**Without AI or an API key.** Start the sample site, and leave it running:

```
npm run serve
```

In a second terminal:

```
npm run demo
```

This measures `http://localhost:4320/about-test.html` in four modes and prints 22 differences. 16 belong to the 10 planted issues, 4 are allowed by an exception in the design system, and 2 are a case the document does not fully cover. Telling these apart is the agent's job.

![The sample page with 10 planted issues](docs/test-page.jpg)

**With the Gemini agent.** This calls the Gemini API with your key. The key is typed hidden (or read from `GEMINI_API_KEY`) and is not saved.

```
node run-agent.mjs --url http://localhost:4320/about-test.html --tag v5-local --outdir eval/results/runs-v5-local --tpm 200000
node eval/score.mjs v5-local
```

**With Claude Desktop (MCP).** Add this to `claude_desktop_config.json`, restart Claude Desktop, and choose the `design_qa` prompt. Keep the approval for `save_report` switched on: it is the only tool that writes.

```json
{ "mcpServers": { "design-qa": { "command": "node", "args": ["C:\\path\\to\\design-qa-agent\\mcp\\server.ts"] } } }
```

**Tests** (no AI; the first two need `npm run serve` running):

```
npm test
npm run test:mcp
npm run test:recorded
```

## Architecture

```mermaid
flowchart LR
  G["Gemini agent loop<br/>lib/agent.mjs"] --> T
  C["Claude Desktop"] -- "MCP over stdio" --> M["mcp/server.ts"] --> T
  subgraph T["Shared tools: lib/tools.mjs"]
    T1["read_design_spec"]
    T2["screenshot_page"]
    T3["compare_to_spec"]
    T4["check_contrast"]
    T5["save_report<br/>a person approves"]
  end
  T2 & T3 --> P["Page on localhost"]
  T5 --> S["lib/session.mjs<br/>quote check, evidence guard,<br/>every row decided"]
  S --> R["Run record"] --> E["eval/score.mjs<br/>against test-set.json"]
```

- **One set of tools, two brains.** The hand-written Gemini loop and the MCP server call the same tools and the same checks. Parameters are written once in Zod.
- **`compare_to_spec`** compares the page with [spec-rules.json](spec-rules.json) and returns numbered rows. The model decides on a row by its number; element, section and value are copied by code, so the model cannot change them.
- **Limits are in code, not in the prompt.** Only localhost can be opened. The Gemini loop stops after 20 tool calls, two failures in a row, or 1,000,000 tokens. An MCP server cannot see the model's loop, so there it only limits single calls ([docs/mcp-server.md](docs/mcp-server.md)).

To check your own site, replace `sample-spec/design-system.md`, `spec-rules.json`, and `roleOf` in `lib/tools.mjs`, which says which element has which role.

## Results, v1b to v5

Model: `gemini-3.5-flash-lite`. Each version ran 3 times on a page with 10 planted issues and 3 decoys (things that look wrong but are allowed). The pass rule and a prediction were written down before each version ran. An issue counts only if element, measured value and section are all right.

| Version | What changed | Found per run | Total | Decoys reported | Mean tokens per run |
|---|---|---|---|---|---|
| v1b | baseline | 1, 1, 0 | 2 / 30 | 0 | 67,301 |
| v2 | a written QA procedure in the prompt | 0, 0, 1 | 1 / 30 | 0 | 110,590 |
| v3 | thinking level `medium` | 3, 2, 3 | 8 / 30 ¹ | 0 | 167,750 |
| v4 | `compare_to_spec`: code measures, the agent judges | 6, 9, 7 | 22 / 30 | 0 | 188,022 |
| v5 | a decision and a checked quote for every row | 10, 10, 10 | **30 / 30** | 0 | 169,357 |

¹ The scorer counted 6. I counted 2 more by hand: the agent had written the right values in the wrong format ([eval/human-judged.json](eval/human-judged.json)).

- An earlier v1 is void: its test page broke rules that were not on the answer key, so page and scoring were rebuilt.
- **v5 did not pass its own rule.** Two dismissals were right but not quoted word for word, so code rejected them; that also failed the check that every decoy dismissal points to its exception. One run used 213,798 tokens, over the target of 188,022.
- With Claude Desktop (Opus 5.5, **one** run), the same tools found 10 of 10 with no decoys reported. One run is an observation, not a comparison of models.

**These results do not come from the sample in this repo.** They were measured on a copy of my own portfolio page with its private design system. The sample has the same structure, planted issues and decoys, but I have not run a model on it: **results on the sample are not verified.** What you can verify is the scoring: `npm run test:recorded` recomputes the table from the recorded runs. The evaluation records are published in full, including the versions that failed:

- [eval/versions.md](eval/versions.md): the original log, with rules, predictions and misses for every version.
- [eval/results/](eval/results/): every run record and tool log, including the void v1. [eval/original-scores/](eval/original-scores/): the score files as first written.
- Masked in these records: local file paths, a place, a school and an award project; in the tool logs, the text of the private design system that `read_design_spec` returned.

Ten of the 51 recorded decisions, copied word for word with their reasons: [DECISIONS.md](DECISIONS.md).

## Known limitations

- **One test page.** The rule table was written when the planted issues were already known, so it may fit that page too well. A page nobody looked at while writing rules is the obvious next test.
- **Most of the gain comes from code.** From v4 on, `compare_to_spec` lists every planted issue. The agent adds the judgement about exceptions.
- **When to ask a person is not reliable.** One row covered a button whose colour is specified and a skip link whose colour is not. Gemini dismissed it in all 3 runs, quoting a sentence about the button only. Claude asked a person on one page and dismissed it on the other. The quote check proves that a sentence exists, not that it covers the whole row.
- **No rule priority.** A page rule does not override a site-wide rule, so an allowed button colour is still listed.
- **Token use varies.** A run that calls tools one at a time sends the whole history again each time: 356,864 tokens in one v4 run, 80,449 in another.
- **Not a drop-in tool.** Another site needs its own rule table and element roles, written by hand. Motion, hover states and letter spacing are not checked.
- **Time saved compared with a manual check: not verified.** I never measured it.

## Who did what

I am a designer, and I built this with Claude. The project log names who did what in many places, but not for every idea.

**Me (Finn Huang)**
- The project and its subject: my own site and its design system.
- The rule table: Claude Code drafted it, I reviewed and confirmed it.
- Decisions about the test: confirmed the planted issues and the decoys, and that the two exceptions in the design system are intended. Chose reading the document section by section over search.
- Ran every Gemini evaluation and the Claude Desktop runs, and set up the MCP server in Claude Desktop.
- Judged the two v3 results that the scorer could not decide.

**Claude, in a planning chat with me**
- Set the method with me: one change per version, pass rules before the runs, what to change next.
- Decided how unclear results count, and reviewed the original documentation.

**Claude Code**
- Wrote the code: tools, agent loop, MCP server, scorer and tests, following the decisions from the planning chat.
- Drafted the rule table, which I then reviewed and confirmed.
- Wrote the predictions, the analysis of each version, and the first drafts of the documentation.
- Prepared this public version: removed private content and wrote the sample site and sample design system.

**Gemini and Claude Desktop** are the models being tested. They wrote none of the code.

## Licence

Code: [MIT](LICENSE), copyright 2026 Finn Huang. The fonts in `sample-site/assets/fonts/` (Cal Sans, Inter, a subset of Noto Sans TC) are not MIT: they are under the SIL Open Font License 1.1, and their licence files are next to them. The npm packages keep their own licences (Apache-2.0, MIT, ISC). Full list: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## 繁體中文摘要

這個 Agent 會對照設計規範檢查網頁。程式負責量測（顏色、字體、間距，深淺色 × 桌機手機），Agent 負責判斷每一項差異：回報、附規範原文排除，或交給人決定；程式再查證它引用的原文是不是真的存在。

- **結果：** 埋了 10 個問題的測試頁，每版跑 3 次，找到數從 v1b 的 2/30 提高到 v5 的 30/30，陷阱誤報 0。v5 仍有 3 項事先訂的條件沒過，照實記錄。
- **數字的來源：** 成績是在我自己的作品集頁面和未公開的規範上測的。這個 repo 附的是虛構的範例網站和範例規範，還沒有用模型跑過，所以範例上的成績「未驗證」。
- **主要限制：** 只有一個測試頁，規則表是在知道埋了哪些問題之後寫的；大部分進步來自程式量測；「什麼時候該問人」還不穩定。
- **分工：** 我決定題目、確認測試內容、執行評測並做人工判定；規則表由 Claude Code 起草，我審核並確認；Claude 在規劃對話中和我一起訂方法；Claude Code 寫程式和文件初稿。
- **示範影片：** 影片檢查的是我的真實網站，這個 repo 用的是範例頁。
- **紀錄：** 評測紀錄完整公開，包含失敗的版本；決策節選自 51 條中的 10 條。
