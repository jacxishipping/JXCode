import { test } from "node:test";
import assert from "node:assert/strict";
import { AiError, aiConfig, createAi } from "../apps/connect/src/ai.ts";

const cfg = { url: "http://model", model: "dhyanam/wren-coder-7b-w4a16", parallel: 1, queue: 2, perHour: 99, timeoutMs: 10_000, wakeTries: 4, wakeWaitMs: 1000 };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const reply = (content: string) => json({ choices: [{ message: { content } }] });

test("env: wake tries / wait / context have sane defaults", () => {
  const c = aiConfig({ WREN_AI_URL: "https://openai.vast.ai/wren-coder" })!;
  assert.equal(c.wakeTries, 5); assert.equal(c.wakeWaitMs, 20_000); assert.equal(c.context, 8192);
  assert.equal(aiConfig({ WREN_AI_URL: "x", WREN_AI_WAKE_TRIES: "2", WREN_AI_CONTEXT: "16384" })!.wakeTries, 2);
});

test("Vast cold wake: timeout_error body, then 504, then an answer", async () => {
  const answers = [json({ error: { message: "Request timed out", type: "timeout_error" } }), new Response("gateway", { status: 504 }), reply("stack")];
  const waits: number[] = [], logs: string[] = [];
  const ai = createAi(cfg, { fetch: (async () => answers.shift()!) as never, sleep: async (ms) => { waits.push(ms); }, log: (m) => logs.push(m) });
  const out = await ai.convert("u", { jsx: "<div/>" });
  assert.equal(out.wrenml, "stack");
  assert.deepEqual(waits, [1000, 2000]);
  assert.ok(logs.some((l) => /waking \(Request timed out\)/.test(l)));
});

test("timeout error even with a 200 status still counts as waking", async () => {
  const answers = [json({ error: "Request timed out" }), reply("stack")];
  const ai = createAi(cfg, { fetch: (async () => answers.shift()!) as never, sleep: async () => {} });
  assert.equal((await ai.convert("u", { jsx: "<div/>" })).wrenml, "stack");
});

test("still asleep after every try: 503 waking; nothing answering at all fails at once", async () => {
  let n = 0;
  const ai = createAi(cfg, { fetch: (async () => { n++; return json({ error: { message: "Request timed out", type: "timeout_error" } }, 408); }) as never, sleep: async () => {} });
  await assert.rejects(ai.convert("u", { jsx: "<div/>" }), (e: AiError) => e.status === 503 && e.code === "waking");
  assert.equal(n, 4);
  let m = 0;
  const off = createAi(cfg, { fetch: (async () => { m++; throw new TypeError("fetch failed"); }) as never, sleep: async () => {} });
  await assert.rejects(off.convert("u", { jsx: "<div/>" }), (e: AiError) => e.status === 502 && /not running/.test(e.message));
  assert.equal(m, 1);
});

test("real errors don't retry (bad model name = 404)", async () => {
  let n = 0;
  const ai = createAi(cfg, { fetch: (async () => { n++; return json({ error: { message: "The model `wren-coder` does not exist." } }, 404); }) as never, sleep: async () => {} });
  await assert.rejects(ai.convert("u", { jsx: "<div/>" }), (e: AiError) => e.status === 502 && /does not exist/.test(e.message));
  assert.equal(n, 1);
});

test("max_tokens stays inside the context window", async () => {
  const sent: any[] = [];
  const ai = createAi({ ...cfg, context: 8192 }, { fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return reply("stack"); }) as never, sleep: async () => {} });
  await ai.convert("u", { jsx: "<div>" + "x".repeat(18_000) + "</div>" });
  const promptChars = sent[0].messages.reduce((n: number, m: any) => n + m.content.length, 0);
  assert.ok(sent[0].max_tokens + promptChars / 3.5 <= 8192, `max_tokens ${sent[0].max_tokens} too big`);
  assert.ok(sent[0].max_tokens >= 256);
  await assert.rejects(createAi({ ...cfg, context: 4096 }, { fetch: (async () => reply("stack")) as never }).convert("u", { jsx: "x".repeat(30_000) }), (e: AiError) => e.status === 413);
});
