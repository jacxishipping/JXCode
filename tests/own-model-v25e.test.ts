import { test } from "node:test";
import assert from "node:assert/strict";

// A tiny localStorage for the studio module.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

const { checkOwn, ownConvert, setOwn, useOwn } = await import("../apps/studio/src/ai/own-model.ts");

test("My model: remembered, checked against /models, asks exactly like training, retries once on a bad answer", async () => {
  const seen: { url: string; body?: Record<string, unknown>; auth?: string }[] = [];
  let answers = ["Sure! Here it is:\n```\nstack\n  heading text=Hi\nstack\n```", "```\nstack\n  heading text=Hi\n```"];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    seen.push({ url, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}), ...(h.Authorization ? { auth: h.Authorization } : {}) });
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "wren-import:latest" }, { id: "llama3" }] }));
    return new Response(JSON.stringify({ choices: [{ message: { content: answers.shift() } }] }));
  }) as typeof fetch;

  setOwn({ on: true, base: "http://localhost:11434/v1/", model: "wren-import", key: "k1" });
  assert.equal(JSON.parse(store.get("wren.ai.own")!).base, "http://localhost:11434/v1/", "remembered on this device");
  assert.equal(await checkOwn(), true, "wren-import:latest counts as wren-import");
  assert.equal(useOwn.getState().status, "ok");

  const out = await ownConvert("<h1>Hi</h1>", "");
  assert.equal(out, "stack\n  heading text=Hi");
  const first = seen.find((s) => s.url.endsWith("/chat/completions"))!;
  assert.equal(first.url, "http://localhost:11434/v1/chat/completions");
  assert.equal(first.auth, "Bearer k1");
  assert.equal(first.body!.model, "wren-import");
  assert.equal(first.body!.temperature, 0);
  const msgs = first.body!.messages as { role: string; content: string }[];
  assert.match(msgs[0]!.content, /^You convert React/);
  assert.equal(msgs[1]!.content, "```tsx\n<h1>Hi</h1>\n```");
  assert.equal(seen.filter((s) => s.url.endsWith("/chat/completions")).length, 2, "two roots → one retry");

  setOwn({ model: "missing" });
  assert.equal(await checkOwn(), false);
  assert.match(useOwn.getState().message, /No model called missing/);

  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  setOwn({ model: "wren-import" });
  await assert.rejects(ownConvert("<p/>", ""), /Couldn't reach/);
});
