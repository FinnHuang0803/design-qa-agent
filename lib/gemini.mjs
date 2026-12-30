// One Gemini generateContent call for the agent loop, with a simple retry rule:
// HTTP 503 and network errors (timeout, unreachable) wait 15 s then 30 s and try again; anything else,
// including 429 (quota) and 400 (bad request), is returned at once. Returns the raw candidate content,
// so the loop can send the model's turn back unchanged (thought signatures included).
import { createInterface } from "node:readline";

export const MODEL = "gemini-3.5-flash-lite";
export const RETRY_WAITS_MS = [15000, 30000];

async function callOnce(body, { key, model = MODEL, timeoutMs = 90000 }) {
  const started = Date.now();
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ms = Date.now() - started;
    if (!res.ok) {
      let detail = "";
      try { detail = String((await res.json())?.error?.message || "").slice(0, 300); } catch { /* not JSON */ }
      return { ok: false, status: res.status, error: `http_${res.status}`, detail, ms };
    }
    const data = await res.json();
    const u = data.usageMetadata || {};
    const usage = { promptTokens: u.promptTokenCount ?? 0, outputTokens: u.candidatesTokenCount ?? 0, thoughtsTokens: u.thoughtsTokenCount ?? 0 };
    usage.total = usage.promptTokens + usage.outputTokens + usage.thoughtsTokens;
    // Input tokens by kind (TEXT / IMAGE), when the API reports them.
    if (Array.isArray(u.promptTokensDetails)) usage.inputByModality = Object.fromEntries(u.promptTokensDetails.map((d) => [d.modality, d.tokenCount ?? 0]));
    const cand = data?.candidates?.[0];
    if (!cand?.content?.parts?.length) return { ok: false, error: "empty_response", finishReason: cand?.finishReason, usage, ms };
    return { ok: true, content: cand.content, finishReason: cand.finishReason, usage, ms };
  } catch (err) {
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return { ok: false, error: timedOut ? "timeout" : "unreachable", ms: Date.now() - started };
  }
}

export const isRetryable = (c) => !c.ok && (c.status === 503 || (!c.status && ["timeout", "unreachable"].includes(c.error)));
export async function callGemini(body, opts, { waits = RETRY_WAITS_MS, onRetry } = {}) {
  if (!opts?.key) throw new Error("GEMINI_API_KEY is not set");
  const retries = [];
  let call = await callOnce(body, opts);
  for (const wait of waits) {
    if (!isRetryable(call)) break;
    retries.push({ status: call.status ?? null, error: call.error, waitedMs: wait });
    if (onRetry) onRetry(wait, retries.length, call);
    await new Promise((r) => setTimeout(r, wait));
    call = await callOnce(body, opts);
  }
  return { ...call, retries };
}

// Typing is hidden; the key stays in this process's memory only.
export function askHidden(question) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = false;
    rl._writeToOutput = (s) => { if (!rl.stdoutMuted) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write("\n"); done(answer.trim()); });
    rl.stdoutMuted = true;
  });
}
export function ask(question) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); done(answer.trim()); });
  });
}
