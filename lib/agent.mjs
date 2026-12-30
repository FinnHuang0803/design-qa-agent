// Design QA Agent: agent loop (DECISIONS.md 6, 7): Gemini decides which tool to call next; this code runs the
// tool, enforces the guardrails and records everything. Guardrails live here, not in the prompt.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { toolsFor, REPORT_SCHEMA, REPORT_SCHEMA_V5, closeBrowser } from "./tools.mjs";
import { callGemini, MODEL } from "./gemini.mjs";
import { QaSession } from "./session.mjs";
// Moved to lib/session.mjs (DECISIONS.md 49); re-exported so existing imports keep working.
export { sectionsMentioned, buildCoverage, processSummary, applyRowActions } from "./session.mjs";

// maxTokens: input + output + thinking summed over all model calls of a run (raised from 200,000).
// maxCallInputTokens: input tokens of one model call.
export const LIMITS = { maxToolCalls: 20, maxTokens: 1000000, maxCallInputTokens: 150000, maxConsecutiveToolFailures: 2 };
// Conservative estimates for the next call's size (checked against usageMetadata after every call).
const EST_CHARS_PER_TOKEN = 2.5, EST_IMAGE_TOKENS = 3000;


// The final answer when the model replies in text instead of calling save_report, or after a limit.
function parseFindings(text) {
  const s = String(text || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}
const summarise = (data) => {
  const s = JSON.stringify(data);
  return s.length > 300 ? s.slice(0, 300) + "…" : s;
};

/**
 * Runs one check. Options:
 *  key, prompt (system text), task (user text), logFile (JSONL), approve(preview) -> Promise<boolean>,
 *  thinkingLevel (undefined = model default), say(msg) for progress lines.
 * Returns the run record (findings, guard results, steps, tokens, stop reason).
 */
export async function runAgent({ key, prompt, task, logFile, approve, thinkingLevel, tpm = null, tpmWindowMs = 60000, say = () => {}, reportFormat = "v4" }) {
  const tools = toolsFor(reportFormat);
  const toolByName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const declarations = tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
  mkdirSync(dirname(logFile), { recursive: true });
  const log = (o) => appendFileSync(logFile, JSON.stringify({ time: new Date().toISOString(), ...o }) + "\n");
  const session = new QaSession(); // tool results of this run (lib/session.mjs)
  const history = [{ role: "user", parts: [{ text: task }] }];
  const tokens = { prompt: 0, output: 0, thoughts: 0, total: 0 };
  const retries = [];
  let toolCalls = 0, modelCalls = 0, failuresInRow = 0;
  let findings = null, savedBy = null, stopReason = null, unfinished = false, reportSaved = null, finalText = null;

  const generationConfig = thinkingLevel ? { thinkingConfig: { thinkingLevel } } : undefined;
  const request = (extra = {}) => ({
    systemInstruction: { parts: [{ text: prompt }] },
    contents: history,
    tools: [{ functionDeclarations: declarations }],
    ...(generationConfig ? { generationConfig } : {}),
    ...extra,
  });
  // Size of the next request, estimated before sending it: the last call's real input tokens plus
  // what was added since (the model's own turn, the tool results as text, the screenshots).
  let lastPromptTokens = 0, addedSinceLastCall = 1500;
  const estimateParts = (parts) => parts.reduce((s, p) => s + (p.inlineData ? EST_IMAGE_TOKENS : Math.ceil(JSON.stringify(p).length / EST_CHARS_PER_TOKEN)), 0);
  const estimateNext = () => lastPromptTokens + addedSinceLastCall;
  // Free-tier tokens-per-minute pacing: waits only, never changes what the agent does.
  const sent = []; // [{ at, tokens }]
  async function paceForTpm(est) {
    if (!tpm) return;
    for (;;) {
      const now = Date.now();
      while (sent.length && now - sent[0].at >= tpmWindowMs) sent.shift();
      const used = sent.reduce((s, x) => s + x.tokens, 0);
      if (used + est <= tpm || !sent.length) return;
      const waitMs = tpmWindowMs - (now - sent[0].at) + 50;
      log({ type: "wait", reason: "tpm", usedInWindow: used, nextEstimate: est, tpm, waitMs });
      say(`  waiting ${Math.ceil(waitMs / 1000)}s for the tokens-per-minute limit (${used} + ~${est} > ${tpm})`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  async function model(extra) {
    const est = estimateNext();
    await paceForTpm(est);
    const call = await callGemini(request(extra), { key }, { onRetry: (w, n, c) => say(`  model ${c.error || c.status}: waiting ${w / 1000}s, retry ${n}`) });
    modelCalls++;
    if (call.usage) for (const k of ["prompt", "output", "thoughts"]) tokens[k] += call.usage[`${k}Tokens`];
    if (call.usage) tokens.total += call.usage.total;
    if (call.usage) { lastPromptTokens = call.usage.promptTokens; addedSinceLastCall = call.usage.outputTokens + call.usage.thoughtsTokens; sent.push({ at: Date.now(), tokens: call.usage.promptTokens }); }
    if (call.retries?.length) retries.push(...call.retries);
    log({ type: "model", call: modelCalls, ok: call.ok, status: call.status ?? null, error: call.error ?? null, detail: call.detail, finishReason: call.finishReason, usage: call.usage, signatures: call.content?.parts?.filter((p) => p.thoughtSignature).length ?? 0, text: call.content?.parts?.filter((p) => p.text && !p.thought).map((p) => p.text).join("") || undefined, estimatedInput: est, ms: call.ms, retries: call.retries });
    return call;
  }

  try {
    for (;;) {
      if (tokens.total >= LIMITS.maxTokens) { stopReason = "token_limit"; unfinished = true; break; }
      if (estimateNext() > LIMITS.maxCallInputTokens) { stopReason = "call_input_limit"; unfinished = true; log({ type: "limit", reason: "call_input_limit", estimate: estimateNext() }); break; }
      const call = await model();
      if (!call.ok) { stopReason = `model_error_${call.error}`; unfinished = true; break; }
      if (call.usage.promptTokens > LIMITS.maxCallInputTokens) { stopReason = "call_input_limit"; unfinished = true; log({ type: "limit", reason: "call_input_limit", actual: call.usage.promptTokens }); break; }
      history.push(call.content); // the model's turn, unchanged (thought signatures kept)
      const calls = call.content.parts.filter((p) => p.functionCall);
      if (!calls.length) {
        finalText = call.content.parts.map((p) => p.text || "").join("");
        findings = parseFindings(finalText);
        savedBy = "text";
        stopReason = findings ? "answered_without_save_report" : "ended_without_findings";
        break;
      }
      const responses = [], images = [];
      let stopAfterTurn = null;
      for (const p of calls) {
        const { name, args = {}, id } = p.functionCall;
        const respond = (response) => responses.push({ functionResponse: { name, ...(id ? { id } : {}), response } });
        if (stopAfterTurn || toolCalls >= LIMITS.maxToolCalls) {
          if (!stopAfterTurn) stopAfterTurn = "tool_call_limit";
          respond({ error: "Not run: a limit was reached." });
          log({ type: "tool", step: null, tool: name, input: args, ok: false, result: "not run: limit reached" });
          continue;
        }
        toolCalls++;
        session.start(name);
        const tool = toolByName[name];
        const t0 = Date.now();
        let ok = true, data, summary;
        try {
          if (!tool) throw new Error(`unknown tool ${name}`);
          const out = await tool.run(args, { approve, summary: name === "save_report" ? session.summary() : undefined });
          data = out.data;
          if (out.image) images.push({ inlineData: { mimeType: out.image.mimeType, data: out.image.base64 } });
          summary = summarise(name === "screenshot_page" ? { url: data.url, theme: data.theme, viewport: data.viewport, textElementsReturned: data.textElementsReturned, blocks: data.blocks.length } : data);
          respond(data);
          failuresInRow = 0;
          session.record(name, args, data);
        } catch (err) {
          ok = false;
          summary = (err.refused ? "REFUSED: " : "ERROR: ") + err.message;
          respond({ error: err.message });
          failuresInRow++;
        }
        log({ type: "tool", step: toolCalls, tool: name, input: name === "save_report" ? { issues: args.issues?.length, needs_human: args.needs_human?.length, ...(Array.isArray(args.rows) ? { rows: args.rows.length } : {}) } : args, ok, result: summary, ...(name === "compare_to_spec" && ok ? { rows: data.rows } : {}), ms: Date.now() - t0, tokensSoFar: tokens.total });
        say(`  step ${toolCalls}: ${name} ${name === "screenshot_page" ? `${args.viewport || "desktop"} ${args.theme || "light"}` : name === "read_design_spec" ? (args.section ?? "(contents)") : ""} ${ok ? "" : "-> " + summary}`);
        if (name === "save_report" && ok) {
          findings = { issues: args.issues || [], needs_human: args.needs_human || [], ...(reportFormat === "v5" ? { rows: args.rows || [] } : {}) }; // a summary from the model is ignored (v3.1)
          savedBy = "save_report";
          reportSaved = data;
          stopAfterTurn = stopAfterTurn || "save_report";
        }
        if (failuresInRow >= LIMITS.maxConsecutiveToolFailures && !stopAfterTurn) stopAfterTurn = "two_tool_failures_in_a_row";
      }
      history.push({ role: "user", parts: [...responses, ...images] });
      addedSinceLastCall += estimateParts([...responses, ...images]);
      if (stopAfterTurn) { stopReason = stopAfterTurn; unfinished = stopAfterTurn !== "save_report"; break; }
    }

    // A limit stopped the run before save_report: one last model call without tools for what it has so far.
    if (unfinished && !findings && ["tool_call_limit", "two_tool_failures_in_a_row"].includes(stopReason) && tokens.total < LIMITS.maxTokens) {
      history.push({ role: "user", parts: [{ text: `A limit was reached (${stopReason}). Do not call tools. Reply with what you found so far, in the same format as save_report.` }] });
      // Same schema as save_report (v3.1): in v3 run 2 the free-text wrap-up wrote measured as one string.
      const call = await model({ toolConfig: { functionCallingConfig: { mode: "NONE" } },
        generationConfig: { ...(generationConfig || {}), responseMimeType: "application/json", responseSchema: reportFormat === "v5" ? REPORT_SCHEMA_V5 : REPORT_SCHEMA } });
      if (call.ok) {
        finalText = call.content.parts.map((p) => p.text || "").join("");
        findings = parseFindings(finalText);
        savedBy = "wrap_up_after_limit";
      }
    }
  } finally {
    await closeBrowser();
  }

  const out = session.finish(findings, reportFormat);
  return {
    model: MODEL, thinkingLevel: thinkingLevel || "default", limits: LIMITS, tpm,
    reportFormat, ...(out.rowActions ? { rowActions: out.rowActions, rowCoverage: out.rowCoverage } : {}),
    issues: out.issues, needs_human: out.needs_human, summary: out.summary, unfinished,
    stopReason, findingsFrom: savedBy, reportSaved, finalText: savedBy === "save_report" ? undefined : finalText,
    toolCalls, modelCalls, tokens, retries, toolSequence: session.toolSequence, coverage: out.coverage,
  };
}

export const readPrompt = (file) => readFileSync(file, "utf8");
