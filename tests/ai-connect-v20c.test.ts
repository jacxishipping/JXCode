import { test } from "node:test";
import assert from "node:assert/strict";
import { AiError, aiConfig, createAi } from "../apps/connect/src/ai.ts";

const cfg = { url: "http://model", model: "wren-coder", parallel: 1, queue: 2, perHour: 3, timeoutMs: 10_000 };
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { headers: { "Content-Type": "application/json" } });

test("off without WREN_AI_URL; on with it", () => {
  assert.equal(aiConfig({}), null);
  assert.equal(aiConfig({ WREN_AI_URL: "http://127.0.0.1:8090/v1/" })?.url, "http://127.0.0.1:8090/v1");
});

test("converts, and a reply that doesn't parse gets one repair round", async () => {
  const sent: any[] = [];
  const answers = ["stack\n      heading", '```wrenml\nsection\n  heading text="Hi"\n```'];
  const ai = createAi(cfg, { fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return reply(answers.shift()!); }) as never });
  const out = await ai.convert("u1", { jsx: "<section><h1>Hi</h1></section>", css: "" });
  assert.equal(out.tries, 2);
  assert.equal(out.wrenml, 'section\n  heading text="Hi"');
  assert.equal(sent[0].messages[0].role, "system");
  assert.match(sent[0].messages[1].content, /```tsx\n<section>/);
  assert.match(sent[1].messages.at(-1).content, /doesn't parse: line 2/);
  assert.equal(sent[0].temperature, 0);
});

test("gives up after the repair round; hourly share; queue", async () => {
  const bad = createAi(cfg, { fetch: (async () => reply("stack\n      x")) as never });
  await assert.rejects(bad.convert("u2", { jsx: "<div/>" }), (e: AiError) => e.status === 422);
  const ok = createAi({ ...cfg, perHour: 2 }, { fetch: (async () => reply("stack")) as never });
  await ok.convert("u3", { jsx: "<div/>" }); await ok.convert("u3", { jsx: "<div/>" });
  await assert.rejects(ok.convert("u3", { jsx: "<div/>" }), (e: AiError) => e.status === 429);
  await ok.convert("u4", { jsx: "<div/>" }); // others still fine
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow = createAi({ ...cfg, queue: 1, perHour: 99 }, { fetch: (async () => { await gate; return reply("stack"); }) as never });
  const a = slow.convert("x", { jsx: "<a/>" }), b = slow.convert("y", { jsx: "<b/>" });
  await assert.rejects(slow.convert("z", { jsx: "<c/>" }), (e: AiError) => e.status === 503 && e.code === "busy");
  assert.equal(slow.status().queued, 1);
  release(); await Promise.all([a, b]);
  await assert.rejects(slow.convert("x", { jsx: "" }), (e: AiError) => e.status === 400);
  const down = createAi(cfg, { fetch: (async () => { throw new TypeError("fetch failed"); }) as never });
  await assert.rejects(down.convert("q", { jsx: "<a/>" }), (e: AiError) => e.status === 502 && /not running/.test(e.message));
});
