import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createProject, type Project } from "../packages/core/src/index.ts";
import { McpSession } from "../packages/mcp/src/protocol.ts";
import { wrenServer, type ProjectHost } from "../packages/mcp/src/wren.ts";
import { PROVIDERS, callModel, explainError, fromAnthropic, fromOpenAI, listModels, openRouterKey, providerById, toAnthropic, toOpenAI, type ModelCfg, type ModelReply, type Msg } from "../apps/studio/src/agent/llm.ts";
import { compact, runAgent, systemPrompt, type AgentEvent, type AgentTool } from "../apps/studio/src/agent/loop.ts";

const cfgOf = (id: string, extra: Partial<ModelCfg> = {}): ModelCfg => { const p = providerById(id)!; return { provider: p, base: p.base, model: "m", key: "k", vision: !!p.vision, ...extra }; };
const convo: Msg[] = [
  { role: "user", text: "make a page" },
  { role: "assistant", text: "", calls: [{ id: "a1", name: "add_page", args: { name: "Pricing" } }, { id: "a2", name: "preview_screenshot", args: {} }] },
  { role: "tool", callId: "a1", name: "add_page", text: "Added Pricing" },
  { role: "tool", callId: "a2", name: "preview_screenshot", text: "Screenshot", images: [{ data: "AAAA", mime: "image/png" }] },
];
const tools = [{ name: "add_page", description: "Add a page", schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } }];

test("providers: every one has a name, a format and a way in; OpenRouter signs in, local ones need nothing", () => {
  for (const p of PROVIDERS) { assert.ok(p.name && p.note, p.id); assert.ok(p.kind === "openai" || p.kind === "anthropic"); assert.ok(p.base || p.id === "custom", p.id); }
  assert.equal(providerById("openrouter")!.auth, "oauth");
  assert.equal(providerById("ollama")!.auth, "none");
  assert.equal(providerById("anthropic")!.kind, "anthropic");
});

test("OpenAI format: tool calls, tool results, screenshots as a follow-up user turn (vision only)", () => {
  const body = toOpenAI("sys", convo, tools, cfgOf("openai")) as { messages: Record<string, unknown>[]; tools: unknown[] };
  assert.equal(body.messages[0]!.role, "system");
  const asst = body.messages[2] as { tool_calls: { id: string; function: { name: string; arguments: string } }[]; content: unknown };
  assert.deepEqual(asst.tool_calls.map((c) => [c.id, c.function.name, JSON.parse(c.function.arguments)]), [["a1", "add_page", { name: "Pricing" }], ["a2", "preview_screenshot", {}]]);
  assert.equal(asst.content, null);
  assert.deepEqual(body.messages.slice(3, 5).map((m) => [m.role, m.tool_call_id]), [["tool", "a1"], ["tool", "a2"]]);
  assert.match(JSON.stringify(body.messages[5]), /data:image\/png;base64,AAAA/, "the picture follows the tool results");
  const blind = toOpenAI("sys", convo, tools, cfgOf("groq")) as { messages: unknown[] };
  assert.ok(!JSON.stringify(blind).includes("AAAA"), "no pictures to models that can't see");
  const r = fromOpenAI({ choices: [{ message: { content: "<think>hmm</think>Done!", tool_calls: [{ id: "x", function: { name: "get_project", arguments: "" } }, { id: "y", function: { name: "add_page", arguments: "{bad" } }] }, finish_reason: "tool_calls" }], usage: { prompt_tokens: 10, completion_tokens: 3 } });
  assert.equal(r.text, "Done!", "reasoning is stripped");
  assert.deepEqual(r.calls.map((c) => [c.name, c.args]), [["get_project", {}], ["add_page", { _raw: "{bad" }]]);
  assert.deepEqual(r.usage, { input: 10, output: 3 });
});

test("Anthropic format: tool_use + grouped tool_results with images, browser header", () => {
  const body = toAnthropic("sys", convo, tools, cfgOf("anthropic")) as { system: string; messages: { role: string; content: { type: string; tool_use_id?: string; content?: unknown[] }[] }[]; tools: { input_schema: unknown }[] };
  assert.equal((body.system as unknown as { text: string }[])[0]!.text, "sys", "system is cached as a block");
  assert.deepEqual(body.messages.map((m) => m.role), ["user", "assistant", "user"], "both tool results share one user turn");
  assert.deepEqual(body.messages[1]!.content.map((c) => c.type), ["tool_use", "tool_use"]);
  assert.deepEqual(body.messages[2]!.content.map((c) => c.tool_use_id), ["a1", "a2"]);
  assert.match(JSON.stringify(body.messages[2]!.content[1]!.content), /"type":"image"/);
  assert.ok(body.tools[0]!.input_schema);
  const r = fromAnthropic({ content: [{ type: "text", text: "Ok" }, { type: "tool_use", id: "t1", name: "get_page", input: { page: "/" } }], usage: { input_tokens: 5, output_tokens: 2 }, stop_reason: "tool_use" });
  assert.deepEqual(r.calls, [{ id: "t1", name: "get_page", args: { page: "/" } }]);
});

test("callModel + listModels against a stand-in API: paths, keys, readable errors", async () => {
  const seen: { url: string; auth?: string; body?: Record<string, unknown> }[] = [];
  const srv = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    seen.push({ url: req.url!, auth: req.headers.authorization, ...(raw ? { body: JSON.parse(raw) } : {}) });
    if (req.url === "/v1/models") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ data: [{ id: "b-model" }, { id: "a-model" }] })); }
    if (req.headers.authorization !== "Bearer good") { res.writeHead(401); return res.end(JSON.stringify({ error: { message: "bad key" } })); }
    if ((JSON.parse(raw) as { model: string }).model === "busy") { res.writeHead(429); return res.end("{}"); }
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: { content: "hi" } }] }));
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}/v1`;
  const f = (u: string, i: { method: string; headers: Record<string, string>; body?: string }) => fetch(u, i);
  const cfg = { ...cfgOf("custom"), base, key: "good" };
  assert.equal((await callModel(cfg, "s", [{ role: "user", text: "x" }], tools, f)).text, "hi");
  assert.equal(seen.at(-1)!.url, "/v1/chat/completions");
  assert.equal((seen.at(-1)!.body!.tools as unknown[]).length, 1);
  await assert.rejects(callModel({ ...cfg, key: "nope" }, "s", [{ role: "user", text: "x" }], [], f), /didn't accept the key/);
  await assert.rejects(callModel({ ...cfg, model: "busy" }, "s", [{ role: "user", text: "x" }], [], f), /rate-limiting/);
  assert.deepEqual(await listModels(cfg, f), ["a-model", "b-model"]);
  srv.close();
  assert.match(explainError(400, '{"error":{"message":"tools are not supported"}}', cfg), /doesn't seem to support tools/);
  // OpenRouter's PKCE key exchange.
  const k = await openRouterKey("code1", "ver", async (_u, i) => { const b = JSON.parse(i.body) as Record<string, string>; return new Response(JSON.stringify(b.code === "code1" && b.code_verifier === "ver" ? { key: "sk-or-1" } : {}), { status: 200 }); });
  assert.equal(k, "sk-or-1");
});

/* ---------- the loop, driving Wren's real tools on a real project ---------- */
function studioTools(): { tools: AgentTool[]; project: () => Project; edits: string[] } {
  let p = createProject("Agent test");
  const edits: string[] = [];
  const host: ProjectHost = { name: p.name, project: () => p, edit: (label, fn) => { p = fn(p); edits.push(label); return p; }, allowed: () => true };
  const def = wrenServer(host);
  const s = new McpSession(def, () => {});
  const tools = def.tools(s).map((t): AgentTool => ({
    name: t.name, description: t.description, schema: t.inputSchema, edits: t.scope === "edit",
    async run(args, signal) {
      const r = await t.run(args, { session: s, signal, client: { name: "t", version: "1" }, canElicit: false, canSample: false, progress() {}, log() {}, elicit: async () => ({ action: "decline" }), sample: async () => ({ text: "" }) });
      return { text: r.content.map((c) => ("text" in c ? c.text : "")).join("\n"), ...(r.isError ? { error: true } : {}) };
    },
  }));
  return { tools, project: () => p, edits };
}

test("loop: the model reads, builds with real tools, recovers from a bad call, then answers", async () => {
  const { tools, project, edits } = studioTools();
  const script: ((msgs: Msg[]) => ModelReply)[] = [
    () => ({ text: "", calls: [{ id: "1", name: "get_project", args: {} }] }),
    () => ({ text: "", calls: [{ id: "2", name: "add_page", args: { name: "Pricing", route: "/pricing" } }, { id: "3", name: "no_such_tool", args: {} }] }),
    (msgs) => {
      const last = msgs.filter((m) => m.role === "tool");
      assert.match((last.at(-1) as { text: string }).text, /no tool called no_such_tool/, "errors go back to the model");
      assert.match((last.at(-2) as { text: string }).text, /Added Pricing/);
      return { text: "", calls: [{ id: "4", name: "add_section", args: { section: "pricing-cards", page: "/pricing" } }] };
    },
    () => ({ text: "Added a Pricing page.", calls: [] }),
  ];
  const events: AgentEvent[] = [];
  const hist: Msg[] = [{ role: "user", text: "Add a pricing page" }];
  let turn = 0;
  await runAgent(hist, { system: systemPrompt({ projectName: "Agent test", vision: false }), tools, signal: new AbortController().signal, onEvent: (e) => events.push(e), model: async (_s, msgs) => script[turn++]!(msgs) });
  const done = events.find((e) => e.type === "done") as Extract<AgentEvent, { type: "done" }>;
  assert.equal(done.reason, "answered");
  assert.ok(project().pages.some((pg) => pg.route === "/pricing"), "the page exists");
  assert.equal(edits.length, 2, edits.join(", "));
  assert.ok(JSON.stringify(project().pages.find((pg) => pg.route === "/pricing")!.root).length > 500, "the section landed on it");
  assert.deepEqual(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text), ["Added a Pricing page."]);
  const results = events.filter((e) => e.type === "result") as Extract<AgentEvent, { type: "result" }>[];
  assert.equal(results.find((r) => r.call.name === "no_such_tool")!.ok, false);
  assert.equal(hist.at(-1)!.role, "assistant");
});

test("loop: stop, turn budget, model errors; old tool output is trimmed", async () => {
  const { tools } = studioTools();
  const ctl = new AbortController();
  const ev: AgentEvent[] = [];
  await runAgent([{ role: "user", text: "go" }], { system: "s", tools, signal: ctl.signal, onEvent: (e) => ev.push(e), model: async () => { ctl.abort(); return { text: "", calls: [{ id: "1", name: "get_project", args: {} }] }; } });
  assert.equal((ev.at(-1) as { reason: string }).reason, "stopped");
  const ev2: AgentEvent[] = [];
  await runAgent([{ role: "user", text: "go" }], { system: "s", tools, maxTurns: 3, signal: new AbortController().signal, onEvent: (e) => ev2.push(e), model: async () => ({ text: "", calls: [{ id: String(Math.random()), name: "get_project", args: {} }] }) });
  assert.equal((ev2.at(-1) as { reason: string; turns: number }).reason, "budget");
  const ev3: AgentEvent[] = [];
  await runAgent([{ role: "user", text: "go" }], { system: "s", tools, signal: new AbortController().signal, onEvent: (e) => ev3.push(e), model: async () => { throw new Error("OpenRouter is rate-limiting you"); } });
  assert.match((ev3.at(-1) as { error: string }).error, /rate-limiting/);
  const long: Msg[] = Array.from({ length: 12 }, (_, i) => ({ role: "tool" as const, callId: String(i), name: "x", text: "y".repeat(5000), images: [{ data: "A", mime: "image/png" }] }));
  const c = compact(long);
  assert.ok((c[0] as { text: string }).text.length < 1600 && !(c[0] as { images?: unknown }).images, "old ones shrink");
  assert.equal((c[11] as { text: string }).text.length, 5000, "recent ones stay");
  assert.match(systemPrompt({ projectName: "P", vision: true, extra: "British English" }), /preview_screenshot[\s\S]*British English/);
});
