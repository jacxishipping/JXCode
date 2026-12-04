import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { McpSession, META, type Message, type ServerDef } from "../packages/mcp/src/protocol.ts";
import { streamableHttp } from "../packages/mcp/node/http.ts";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";

const V = "2026-07-28";
const sessions: McpSession[] = [];
let slowAborted = false;
const def: ServerDef = {
  info: { name: "t", version: "1" },
  instructions: "Be nice",
  tools: () => [
    { name: "echo", description: "Echo", inputSchema: { type: "object", properties: { x: { type: "string" } } }, scope: "read", run: async (a, ctx) => { ctx.log("info", "echoing"); return { content: [{ type: "text", text: String(a.x) }], structuredContent: { x: a.x, client: ctx.client.name } }; } },
    { name: "confirm", description: "Asks", inputSchema: { type: "object", properties: {} }, scope: "edit", run: async (_a, ctx) => {
      const r = await ctx.elicit("Sure?", { type: "object", properties: { ok: { type: "boolean" } } });
      if (r.action !== "accept" || !r.content?.ok) return { content: [{ type: "text", text: "kept" }] };
      const s = await ctx.sample([{ role: "user", content: { type: "text", text: "name it" } }]);
      return { content: [{ type: "text", text: `done:${s.text}` }] };
    } },
    { name: "slow", description: "Slow", inputSchema: { type: "object", properties: {} }, scope: "read", run: (_a, ctx) => new Promise((res) => { const t = setTimeout(() => res({ content: [{ type: "text", text: "late" }] }), 5000); ctx.signal.addEventListener("abort", () => { slowAborted = true; clearTimeout(t); res({ content: [{ type: "text", text: "x" }] }); }); }) },
  ],
  resources: () => [{ uri: "wren://a", name: "a", mimeType: "text/plain", read: async () => "A" }],
  templates: () => [], prompts: () => [], allowed: () => true,
};

async function serve(port: number, legacyOnly = false): Promise<Server> {
  const handle = streamableHttp({ open: (_sid, send) => { const s = new McpSession(def, send); sessions.push(s); return { receive: (m: Message) => legacyOnly && "method" in m && (m.params as any)?._meta?.[META.version] ? s.receive({ ...m, params: { ...(m.params as object), _meta: {} } } as Message) : s.receive(m), close: () => s.close() }; } });
  const srv = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => srv.listen(port, "127.0.0.1", () => r()));
  return srv;
}
const raw = (port: number, body: unknown, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${port}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body) });
const meta = (v = V) => ({ [META.version]: v, [META.client]: { name: "raw", version: "1" }, [META.caps]: {} });

test("modern: discover, stateless calls, resultType + cache hints, header checks, unsupported version", async () => {
  const srv = await serve(7961);
  try {
    const d = await (await raw(7961, { jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: meta() } })).json() as any;
    assert.equal(d.result.resultType, "complete");
    assert.ok(d.result.supportedVersions.includes(V) && d.result.supportedVersions.includes("2025-06-18"));
    assert.equal(d.result.instructions, "Be nice");
    assert.deepEqual(d.result._meta[META.server], { name: "t", version: "1" });
    // Two "clients" both using id 1, no session header anywhere.
    const [a, b] = await Promise.all([1, 2].map((n) => raw(7961, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "echo", arguments: { x: `n${n}` }, _meta: meta() } }).then((r) => { assert.equal(r.headers.get("mcp-session-id"), null); return r.json(); }))) as any[];
    assert.equal(a.id, 1); assert.equal(b.id, 1);
    assert.deepEqual([a.result.structuredContent.x, b.result.structuredContent.x], ["n1", "n2"]);
    assert.equal(a.result.resultType, "complete");
    assert.equal(a.result.structuredContent.client, "raw");
    const l = await (await raw(7961, { jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: meta() } })).json() as any;
    assert.ok(l.result.ttlMs > 0 && l.result.cacheScope);
    // Removed methods, missing resources, versions we don't speak.
    assert.equal(((await (await raw(7961, { jsonrpc: "2.0", id: 3, method: "ping", params: { _meta: meta() } })).json()) as any).error.code, -32601);
    assert.equal(((await (await raw(7961, { jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: "wren://nope", _meta: meta() } })).json()) as any).error.code, -32602);
    const un = (await (await raw(7961, { jsonrpc: "2.0", id: 5, method: "tools/list", params: { _meta: meta("2099-01-01") } })).json()) as any;
    assert.equal(un.error.code, -32022);
    assert.equal(un.error.data.requested, "2099-01-01");
    const hm = await raw(7961, { jsonrpc: "2.0", id: 6, method: "tools/list", params: { _meta: meta() } }, { "MCP-Protocol-Version": "2025-06-18" });
    assert.equal(hm.status, 400);
    assert.equal(((await hm.json()) as any).error.code, -32020);
    const mm = await raw(7961, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "echo", arguments: {}, _meta: meta() } }, { "Mcp-Method": "tools/call", "Mcp-Name": "other" });
    assert.equal(mm.status, 400);
    // Only one backend session was made for all of that.
    assert.equal(sessions.length, 1);
    // Legacy still works on the same endpoint.
    const init = await raw(7961, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } } });
    assert.ok(init.headers.get("mcp-session-id"));
    assert.equal(((await init.json()) as any).result.protocolVersion, "2025-06-18");
  } finally { srv.close(); sessions.length = 0; }
});

test("client: connects modern, answers input_required (elicit + sample), listen gets notifications, cancel aborts", async () => {
  const srv = await serve(7962);
  try {
    const asked: string[] = [];
    const notes: { method: string; params: any }[] = [];
    const tr = httpTransport("http://127.0.0.1:7962/mcp");
    const c = new McpClient((m, o) => tr.send(m, o), {
      name: "wren-test", version: "1", capabilities: { elicitation: { form: {} }, sampling: {} },
      onRequest: async (method, params) => { asked.push(`${method}:${String((params as any).mode ?? "")}`); return method === "elicitation/create" ? { action: "accept", content: { ok: true } } : { role: "assistant", content: { type: "text", text: "Bob" }, model: "m" }; },
      onNotification: (method, params) => notes.push({ method, params }),
    });
    tr.onMessage((m) => void c.receive(m));
    const s = await c.connect();
    assert.equal(c.era, "modern");
    assert.equal(s.protocolVersion, V);
    assert.equal(s.serverInfo?.name, "t");
    const r = await c.callTool("confirm");
    assert.equal(r.content[0]!.text, "done:Bob");
    assert.deepEqual(asked, ["elicitation/create:form", "sampling/createMessage:"]);
    // Declined: no sampling round.
    const ctl = new AbortController();
    void c.listen({ toolsListChanged: true, resourceSubscriptions: ["wren://a"] }, ctl.signal);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(notes.some((n) => n.method === "notifications/subscriptions/acknowledged"));
    sessions[0]!.listChanged("tools");
    sessions[0]!.resourceUpdated("wren://a");
    sessions[0]!.listChanged("prompts"); // not asked for
    await new Promise((r) => setTimeout(r, 150));
    const got = notes.map((n) => n.method);
    assert.ok(got.includes("notifications/tools/list_changed"));
    assert.ok(got.includes("notifications/resources/updated"));
    assert.ok(!got.includes("notifications/prompts/list_changed"));
    assert.ok(notes.find((n) => n.method === "notifications/tools/list_changed")!.params._meta[META.subscription]);
    ctl.abort();
    await new Promise((r) => setTimeout(r, 150));
    sessions[0]!.listChanged("tools");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(notes.filter((n) => n.method === "notifications/tools/list_changed").length, 1, "listen stream ended");
    // Cancel = close the request.
    const stop = new AbortController();
    const p = c.callTool("slow", {}, { signal: stop.signal });
    setTimeout(() => stop.abort(), 100);
    await assert.rejects(p, /Cancelled/);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(slowAborted, "server saw the cancel");
  } finally { srv.close(); sessions.length = 0; }
});

test("client: falls back to initialize for a legacy-only server", async () => {
  // A legacy server = the old transport behaviour: no session → 400.
  const handle = streamableHttp({ open: (_sid, send) => { const s = new McpSession(def, send); return { receive: (m: Message) => s.receive(m), close: () => s.close() }; } });
  // Modern requests are the ones with an Mcp-Method header: an old server just says "initialize first".
  const srv = createServer((req, res) => {
    if (req.headers["mcp-method"]) { req.resume(); res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Mcp-Session-Id required" } })); return; }
    void handle(req, res);
  });
  await new Promise<void>((r) => srv.listen(7963, "127.0.0.1", () => r()));
  try {
    const tr = httpTransport("http://127.0.0.1:7963/mcp");
    const c = new McpClient((m, o) => tr.send(m, o), { name: "x", version: "1" });
    tr.onMessage((m) => void c.receive(m));
    await c.connect();
    assert.equal(c.era, "legacy");
    assert.equal((await c.callTool("echo", { x: "hi" })).content[0]!.text, "hi");
    assert.ok(tr.sessionId);
  } finally { srv.close(); }
});

// ---------------- Exported apps ----------------
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { bothWaysProject } from "./fixtures/v10b2.ts";

async function bundled(mcpUrl: string, apiUrl: string) {
  const dir = `/tmp/wren-v10m-export-${process.pid}-${Math.random().toString(36).slice(2)}`;
  rmSync(dir, { recursive: true, force: true });
  const project = bothWaysProject(mcpUrl, apiUrl);
  const { files } = compileReact(project, undefined, { today: "2026-11-10" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  for (const n of ["mcp", "mcp-call"]) await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", outfile: join(dir, `${n}.mjs`), logLevel: "error" });
  return { app: (await import(join(dir, "mcp.mjs"))) as { POST(r: Request): Promise<Response> }, call: (await import(join(dir, "mcp-call.mjs"))) as { POST(r: Request): Promise<Response> }, project };
}

test("exported app MCP server speaks 2026-07-28 too", async () => {
  const { app } = await bundled("http://127.0.0.1:7964/mcp", "http://127.0.0.1:7965");
  const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
  g.process.env.MCP_TOKEN = "s3cret-token";
  const ask = async (method: string, params: Record<string, unknown> = {}, v = V, headers: Record<string, string> = {}) => {
    const r = await app.POST(new Request("https://bakery.example/api/mcp", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer s3cret-token", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method, params: { ...params, _meta: meta(v) } }) }));
    return { status: r.status, body: (await r.json()) as any };
  };
  const d = (await ask("server/discover")).body.result;
  assert.ok(d.supportedVersions.includes(V) && d.supportedVersions.includes("2025-11-25"));
  assert.equal(d._meta[META.server].name, "Both Ways");
  assert.equal(d.cacheScope, "private");
  const tl = (await ask("tools/list")).body.result;
  assert.equal(tl.resultType, "complete");
  assert.ok(tl.ttlMs > 0);
  assert.ok(tl.tools.some((t: any) => t.name === "list_menu"));
  const rye = (await ask("tools/call", { name: "list_menu", arguments: { search: "rye" } })).body.result;
  assert.equal(rye.structuredContent.total, 1);
  assert.equal(rye.resultType, "complete");
  assert.equal((await ask("resources/read", { uri: "app://nope" })).body.error.code, -32602);
  assert.equal((await ask("ping")).body.error.code, -32601);
  const un = (await ask("tools/list", {}, "2099-01-01")).body.error;
  assert.equal(un.code, -32022);
  assert.ok(un.data.supported.includes("2025-06-18"));
  assert.equal((await ask("tools/list", {}, V, { "MCP-Protocol-Version": "2025-06-18" })).status, 400);
});

test("exported app calling MCP: modern first (questions declined), legacy servers still work", async () => {
  let asked = 0;
  const trackerDef: ServerDef = {
    info: { name: "tracker", version: "3" },
    tools: () => [
      { name: "create_issue", description: "File", inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] }, scope: "read", run: async (a, ctx) => {
        if (ctx.canElicit || ctx.session.version === V) { asked++; const r = ctx.canElicit ? await ctx.elicit("Really?", { type: "object", properties: {} }) : { action: "decline" as const }; if (r.action !== "accept") return { content: [{ type: "text", text: "declined" }], structuredContent: { id: "none" } }; }
        return { content: [{ type: "text", text: "ok" }], structuredContent: { id: "ISS-1", title: String(a.title) } };
      } },
      { name: "search_issues", description: "Find", inputSchema: { type: "object", properties: { query: { type: "string" } } }, scope: "read", run: async () => ({ content: [{ type: "text", text: "[]" }] }) },
    ],
    resources: () => [], templates: () => [], prompts: () => [], allowed: () => true,
  };
  const mk = (port: number, legacy: boolean) => {
    const handle = streamableHttp({ open: (_s, send) => { const s = new McpSession(trackerDef, send); return { receive: (m: Message) => s.receive(m), close: () => s.close() }; }, auth: (t) => t === "trk-token" });
    const srv = createServer((req, res) => { if (legacy && req.headers["mcp-method"]) { req.resume(); res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Mcp-Session-Id required" } })); return; } void handle(req, res); });
    return new Promise<Server>((r) => srv.listen(port, "127.0.0.1", () => r(srv)));
  };
  const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
  g.process.env.TRACKER_TOKEN = "trk-token";
  for (const [port, legacy] of [[7966, false], [7967, true]] as const) {
    const srv = await mk(port, legacy);
    try {
      const { call, project } = await bundled(`http://127.0.0.1:${port}/mcp`, "http://127.0.0.1:7965");
      const conn = project.integrations.find((c) => c.provider === "mcp")!.id;
      const r = await call.POST(new Request("https://x/api/mcp-call", { method: "POST", body: JSON.stringify({ connection: conn, tool: "create_issue", arguments: { title: "Stale" } }) }));
      const body = (await r.json()) as any;
      assert.equal(r.status, 200, JSON.stringify(body));
      if (legacy) assert.equal(body.structuredContent.id, "ISS-1");
      else { assert.equal(body.structuredContent.id, "none", "the question was declined"); assert.equal(body.resultType, "complete"); }
    } finally { srv.close(); }
  }
  assert.equal(asked, 1);
});
