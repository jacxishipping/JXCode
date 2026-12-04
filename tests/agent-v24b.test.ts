import { test } from "node:test";
import assert from "node:assert/strict";
import { PROVIDERS, callModel, effortSupport, fromAnthropic, fromOpenAI, makesImages, refusedSetting, toAnthropic, toOpenAI, type ModelCfg } from "../apps/studio/src/agent/llm.ts";

/* v2.4b model layer: effort, caching, settings a service refuses, pictures coming back. */
const P = (id: string) => PROVIDERS.find((p) => p.id === id)!;
const cfg = (id: string, model: string, extra: Partial<ModelCfg> = {}): ModelCfg => ({ provider: P(id), base: "https://x/v1", model, key: "k", ...extra });
const convo = [{ role: "user" as const, text: "hi" }];

test("effort goes out the way each service wants it", () => {
  assert.deepEqual((toOpenAI("s", convo, [], cfg("openrouter", "openai/gpt-5", { effort: "high" })) as Record<string, unknown>).reasoning, { effort: "high" });
  const oa = toOpenAI("s", convo, [], cfg("openai", "gpt-5", { effort: "low" })) as Record<string, unknown>;
  assert.equal(oa.reasoning_effort, "low");
  assert.equal(oa.temperature, undefined, "reasoning models get no temperature");
  assert.ok(oa.max_completion_tokens && !oa.max_tokens, "OpenAI's newer token setting");
  const an = toAnthropic("s", convo, [], cfg("anthropic", "claude-sonnet-4-5", { effort: "medium" })) as Record<string, unknown>;
  assert.deepEqual(an.thinking, { type: "enabled", budget_tokens: 8000 });
  assert.equal(an.temperature, undefined);
  assert.ok(Number(an.max_tokens) > 8000);
  assert.equal(effortSupport(P("openai"), "gpt-5-mini"), "yes");
  assert.equal(effortSupport(P("custom"), "some-model"), "unknown");
  assert.equal(effortSupport(P("openrouter"), "mistralai/mistral-small"), "no");
});

test("prompt caching marks: Anthropic system + tools + latest turn; OpenRouter Claude", () => {
  const an = toAnthropic("s", convo, [{ name: "t", description: "d", schema: {} }], cfg("anthropic", "claude-haiku-4-5")) as { system: { cache_control?: unknown }[]; tools: { cache_control?: unknown }[]; messages: { content: { cache_control?: unknown }[] }[] };
  assert.ok(an.system[0]!.cache_control && an.tools[0]!.cache_control && an.messages[0]!.content[0]!.cache_control);
  const or = toOpenAI("s", convo, [], cfg("openrouter", "anthropic/claude-sonnet-4.5")) as { messages: { content: unknown }[] };
  assert.ok(Array.isArray(or.messages[0]!.content) && JSON.stringify(or.messages).includes("cache_control"));
  const plain = toOpenAI("s", convo, [], cfg("openrouter", "openai/gpt-5")) as { messages: { content: unknown }[] };
  assert.equal(typeof plain.messages[0]!.content, "string", "others keep a stable plain prefix (they cache by themselves)");
});

test("a refused setting is dropped, retried and remembered", async () => {
  const sent: Record<string, unknown>[] = [];
  const f = (async (_u: string, i: { body: string }) => {
    const b = JSON.parse(i.body); sent.push(b);
    if ("temperature" in b) return new Response(JSON.stringify({ error: { message: "Unsupported value: 'temperature' does not support 0.3 with this model." } }), { status: 400 });
    if (b.reasoning_effort) return new Response(JSON.stringify({ error: { message: "reasoning_effort is not supported for this model" } }), { status: 400 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  }) as never;
  const r = await callModel(cfg("custom", "my-model", { effort: "high" }), "s", convo, [], f);
  assert.equal(r.text, "ok");
  assert.deepEqual(r.learned?.sort(), ["reasoning", "temperature"]);
  assert.equal(sent.length, 3);
  assert.equal(refusedSetting(400, "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."), "max_tokens");
  assert.equal(refusedSetting(500, "temperature"), null);
});

test("pictures from image models + cached-token counts + thinking blocks kept", () => {
  const r = fromOpenAI({ choices: [{ message: { content: "Here", images: [{ type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } }] } }], usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 80 } } });
  assert.deepEqual(r.images, [{ mime: "image/png", data: "QUJD" }]);
  assert.equal(r.usage?.cached, 80);
  const a = fromAnthropic({ content: [{ type: "thinking", thinking: "hmm", signature: "sig" }, { type: "tool_use", id: "t1", name: "x", input: {} }], usage: { input_tokens: 10, output_tokens: 3, cache_read_input_tokens: 90 } });
  assert.equal(a.raw?.length, 2);
  assert.equal(a.usage?.input, 100); assert.equal(a.usage?.cached, 90);
  const back = toAnthropic("s", [{ role: "user", text: "go" }, { role: "assistant", text: "", calls: a.calls, raw: a.raw }, { role: "tool", callId: "t1", name: "x", text: "done" }], [], cfg("anthropic", "claude-sonnet-4-5", { effort: "low" })) as { messages: { content: { type: string }[] }[] };
  assert.equal(back.messages[1]!.content[0]!.type, "thinking", "thinking goes back first, as Anthropic needs");
  assert.ok(makesImages("google/gemini-2.5-flash-image") && makesImages("gpt-image-1") && !makesImages("gpt-5"));
});
