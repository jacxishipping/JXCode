import { askFor, SYSTEM } from "../../../packages/ai/src/prompt.ts";
import { parseNodes } from "../../../packages/ai/src/wrenml.ts";
import { extractWrenML } from "../../../packages/ai/src/extract.ts";

/**
 * v2.0c Wren AI on the server: React section → WrenML through our own model (Wren Coder), served by llama.cpp /
 * vLLM / anything OpenAI-compatible at WREN_AI_URL. One section per call (the studio cuts pages up). If the reply
 * doesn't parse, the model gets the error back once and fixes it. A CPU box does one at a time, so calls queue,
 * and each account gets a fair hourly share.
 */
export interface AiConfig { url: string; model: string; key?: string; parallel: number; queue: number; perHour: number; timeoutMs: number; context?: number; wakeTries?: number; wakeWaitMs?: number }
export function aiConfig(env = process.env): AiConfig | null {
  const url = (env.WREN_AI_URL ?? "").trim().replace(/\/+$/, "");
  if (!url) return null;
  return { url, model: env.WREN_AI_MODEL || "wren-coder", key: env.WREN_AI_KEY || undefined, parallel: Math.max(1, Number(env.WREN_AI_PARALLEL) || 1), queue: Math.max(1, Number(env.WREN_AI_QUEUE) || 8), perHour: Math.max(1, Number(env.WREN_AI_PER_HOUR) || 120), timeoutMs: Math.max(10_000, Number(env.WREN_AI_TIMEOUT_MS) || 300_000), context: Math.max(2048, Number(env.WREN_AI_CONTEXT) || 8192), wakeTries: Math.max(1, Number(env.WREN_AI_WAKE_TRIES) || 5), wakeWaitMs: Math.max(1000, Number(env.WREN_AI_WAKE_WAIT_MS) || 20_000) };
}
export class AiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, msg: string) { super(msg); this.status = status; this.code = code; }
}
type Msg = { role: "system" | "user" | "assistant"; content: string };

export function createAi(cfg: AiConfig, deps: { fetch?: typeof fetch; log?: (m: string) => void; sleep?: (ms: number) => Promise<void> } = {}) {
  const f = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const tries = cfg.wakeTries ?? 5, wait = cfg.wakeWaitMs ?? 20_000, ctx = cfg.context ?? 8192;
  let running = 0;
  const waiting: (() => void)[] = [];
  const used = new Map<string, { n: number; reset: number }>();
  const slot = async () => {
    if (running < cfg.parallel) { running++; return; }
    if (waiting.length >= cfg.queue) throw new AiError(503, "busy", "Wren AI is busy. Try again in a minute.");
    await new Promise<void>((r) => waiting.push(r));
    running++;
  };
  const free = () => { running--; waiting.shift()?.(); };
  /** Serverless hosts (Vast) sleep when idle: the first call after a quiet spell can come back as a timeout or 5xx
   *  while a worker wakes. Those get retried with a growing wait; real answers and real errors don't. */
  const wakeish = (status: number, body: string) => [408, 425, 429, 502, 503, 504].includes(status) || /timed? ?out|timeout_error|no workers|not ready|loading|cold/i.test(body);
  async function once(messages: Msg[], maxTokens: number): Promise<{ text?: string; retry?: string; fail?: AiError }> {
    let r: Response;
    try {
      r = await f(`${cfg.url}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}) },
        body: JSON.stringify({ model: cfg.model, messages, temperature: 0, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (e) {
      // nothing answered at all (local server off, wrong URL): say so now rather than waiting minutes
      return { fail: new AiError(502, "model_down", `Couldn't reach the model (${(e as Error).name === "TimeoutError" ? "took too long" : "not running"})`) };
    }
    const raw = await r.text().catch(() => "");
    let j: { choices?: { message?: { content?: string } }[]; error?: { message?: string } | string } = {};
    try { j = JSON.parse(raw); } catch { /* not JSON */ }
    const errMsg = typeof j.error === "string" ? j.error : j.error?.message ?? "";
    if (r.ok && !j.error && j.choices) return { text: String(j.choices[0]?.message?.content ?? "") };
    if (wakeish(r.status, errMsg || raw.slice(0, 300))) return { retry: errMsg || `status ${r.status}` };
    return { fail: new AiError(502, "model_error", `The model said ${r.status}${errMsg ? `: ${errMsg.slice(0, 160)}` : ""}`) };
  }
  async function chat(messages: Msg[], maxTokens: number): Promise<string> {
    // keep prompt + answer inside the server's context window (≈3.5 chars a token, plus headroom)
    const promptTokens = Math.ceil(messages.reduce((n, m) => n + m.content.length, 0) / 3.5) + 64;
    const room = ctx - promptTokens;
    if (room < 256) throw new AiError(413, "too_big", "That section is too big for the model. Split it up.");
    const max = Math.min(maxTokens, room);
    for (let i = 1; ; i++) {
      const out = await once(messages, max);
      if (out.text !== undefined) return out.text;
      if (out.fail) throw out.fail;
      if (i >= tries) throw new AiError(503, "waking", "Wren AI is waking up. Try again in a minute.");
      deps.log?.(`ai waking (${out.retry}); retry ${i}/${tries - 1}`);
      await sleep(wait * i);
    }
  }
  return {
    status: () => ({ on: true, model: cfg.model, busy: running >= cfg.parallel, queued: waiting.length }),
    /** One section: { jsx, css } → WrenML (parsed once here, so the studio only ever gets something that loads). */
    async convert(user: string, input: { jsx: string; css?: string }): Promise<{ wrenml: string; tries: number; ms: number }> {
      const jsx = String(input.jsx ?? ""), css = String(input.css ?? "");
      if (!jsx.trim()) throw new AiError(400, "empty", "No code to convert");
      if (jsx.length + css.length > 40_000) throw new AiError(413, "too_big", "That section is too big. Split it up.");
      const now = Date.now(), u = used.get(user);
      if (!u || u.reset < now) used.set(user, { n: 1, reset: now + 3_600_000 });
      else if (++u.n > cfg.perHour) throw new AiError(429, "hourly", "That's the hourly Wren AI share for your account. It frees up within the hour.");
      await slot();
      const t0 = Date.now();
      try {
        const ask = askFor(jsx, css);
        const msgs: Msg[] = [{ role: "system", content: SYSTEM }, { role: "user", content: ask }];
        const max = Math.min(8192, Math.max(1024, Math.round((jsx.length + css.length) / 2.5)));
        let reply = await chat(msgs, max);
        for (let tries = 1; ; tries++) {
          const text = extractWrenML(reply);
          try {
            const roots = parseNodes(text);
            if (roots.length !== 1) throw new Error(`expected one root layer, found ${roots.length}`);
            deps.log?.(`ai convert ok (${tries} ${tries === 1 ? "try" : "tries"}, ${Date.now() - t0} ms)`);
            return { wrenml: text, tries, ms: Date.now() - t0 };
          } catch (e) {
            if (tries >= 2) throw new AiError(422, "unparsed", `The model's answer didn't load (${(e as Error).message})`);
            reply = await chat([...msgs, { role: "assistant", content: reply }, { role: "user", content: `That doesn't parse: ${(e as Error).message}. Reply with the corrected WrenML only.` }], max);
          }
        }
      } finally { free(); }
    },
  };
}
export type Ai = ReturnType<typeof createAi>;
