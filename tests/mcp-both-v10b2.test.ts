import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { appMcpToolNames, argValue, paramsFromSchema, removeConnection, removeStateVar, toolResultValue, toolsFromList, validateProject } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { McpSession, type Message, type ServerDef } from "../packages/mcp/src/protocol.ts";
import { streamableHttp } from "../packages/mcp/node/http.ts";
import { bothWaysProject, TRACKER_TOOLS } from "./fixtures/v10b2.ts";

const issuesOf = (p: ReturnType<typeof bothWaysProject>) => validateProject(p).filter((i) => i.level !== "info").map((i) => i.message);
const steps = (p: ReturnType<typeof bothWaysProject>) => p.logic.actions.flatMap((a) => a.steps);

test("core: tool schemas become params, results become values", () => {
  const t = toolsFromList(TRACKER_TOOLS);
  assert.deepEqual(t.map((x) => x.name), ["create_issue", "search_issues", "delete_all"]);
  assert.deepEqual(t[0]!.params, [{ key: "title", type: "string", required: true, description: "Short summary" }, { key: "priority", type: "integer" }, { key: "labels", type: "array" }]);
  assert.equal(t[1]!.readOnly, true);
  assert.equal(t[2]!.destructive, true);
  assert.deepEqual(paramsFromSchema({ properties: { a: { type: ["null", "number"] }, b: { enum: ["x", "y"] } } }), [{ key: "a", type: "number" }, { key: "b", type: "string", enum: ["x", "y"] }]);
  assert.equal(argValue("3.9", "integer"), 3);
  assert.deepEqual(argValue("a, b", "array"), ["a", "b"]);
  assert.deepEqual(argValue('{"x":1}', "object"), { x: 1 });
  assert.equal(argValue("", "string"), undefined);
  assert.equal(argValue("true", "boolean"), true);
  assert.deepEqual(toolResultValue({ structuredContent: { id: 1 }, content: [] }), { id: 1 });
  assert.deepEqual(toolResultValue({ content: [{ type: "text", text: '[{"a":1}]' }] }), [{ a: 1 }]);
  assert.equal(toolResultValue({ content: [{ type: "text", text: "hello" }] }), "hello");
});

test("core: checks + clean-up when things are removed", () => {
  const p = bothWaysProject();
  assert.deepEqual(issuesOf(p), []);
  const tracker = p.integrations.find((c) => c.provider === "mcp")!.id;
  // A required arg left empty, an unknown tool, a result going nowhere.
  const bad = { ...p, logic: { ...p.logic, actions: p.logic.actions.map((a, i) => i === 0 ? { ...a, steps: [{ kind: "mcpTool" as const, connection: tracker, tool: "create_issue", args: [{ key: "title", value: " " }], map: [{ path: "id", key: "nope" }] }, { kind: "mcpTool" as const, connection: tracker, tool: "gone_tool" }] } : a) } };
  const msgs = issuesOf(bad);
  assert.ok(msgs.some((m) => m.includes('"create_issue" needs title')), msgs.join("|"));
  assert.ok(msgs.some((m) => m.includes('doesn\'t list "gone_tool"')));
  assert.ok(msgs.some((m) => m.includes('"nope", which doesn\'t exist')));
  // Removing the server unhooks its steps (they show up in Issues), state removal prunes result mapping.
  const r = removeConnection(p, tracker);
  assert.ok(steps(r).every((s) => s.kind !== "mcpTool" || (s.connection === "" && s.tool === "")));
  assert.ok(issuesOf(r).some((m) => m.includes("Pick an MCP server")));
  const q = removeStateVar(p, "issueId");
  assert.ok(steps(q).every((s) => s.kind !== "mcpTool" || !(s.map ?? []).some((m) => m.key === "issueId")));
  // Removing the exposed API drops it from the app's MCP server.
  const weather = p.integrations.find((c) => c.name === "Weather")!.id;
  assert.equal(removeConnection(p, weather).appMcp!.endpoints.length, 0);
  assert.deepEqual(appMcpToolNames(p).map((t) => t.name), ["list_pages", "list_menu", "get_menu", "weather_forecast"]);
});

test("export: only used tools can run, nothing secret in the bundle", () => {
  const p = bothWaysProject();
  const { files } = compileReact(p, undefined, { today: "2026-11-06" });
  const servers = files["api/_mcp-servers.ts"]!;
  assert.match(servers, /"create_issue"/);
  assert.match(servers, /"search_issues"/);
  assert.doesNotMatch(servers, /delete_all/);
  assert.match(files["src/logic/actions.ts"]!, /import \{ arg, callMcp \} from "\.\.\/runtime\/mcp";/);
  assert.match(files["src/logic/actions.ts"]!, /toast\("Tracker is down"\)/);
  assert.match(files[".env.example"]!, /^TRACKER_TOKEN=$/m);
  assert.match(files[".env.example"]!, /^MCP_TOKEN=$/m);
  assert.match(files["README.md"]!, /## MCP/);
  assert.match(files["README.md"]!, /"url": "https:\/\/<your-domain>\/api\/mcp"/);
  assert.ok(files["netlify/functions/mcp.ts"] && files["netlify/functions/mcp-call.ts"]);
  const site = files["api/_site.ts"]!;
  assert.match(site, /"Sourdough"/);
  assert.doesNotMatch(site, /API_KEY=/);
  // Turning the app server off removes it; no MCP steps = no mcp-call.
  const off = compileReact({ ...p, appMcp: { ...p.appMcp!, enabled: false }, logic: { ...p.logic, actions: p.logic.actions.map((a) => ({ ...a, steps: [] })) } }, undefined, { today: "2026-11-06" }).files;
  assert.ok(!off["api/mcp.ts"] && !off["api/mcp-call.ts"] && !off["src/runtime/mcp.ts"]);
});

/** Export + bundle the two server functions so the test runs the real exported code. */
let runs = 0;
async function bundled(mcpUrl: string, apiUrl: string) {
  const dir = `/tmp/wren-v10b2-export-${process.pid}-${++runs}`;
  rmSync(dir, { recursive: true, force: true });
  const project = bothWaysProject(mcpUrl, apiUrl);
  const { files } = compileReact(project, undefined, { today: "2026-11-06" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  for (const n of ["mcp", "mcp-call"]) await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", outfile: join(dir, `${n}.mjs`), logLevel: "error" });
  const app = (await import(join(dir, "mcp.mjs"))) as { POST(r: Request): Promise<Response> };
  const call = (await import(join(dir, "mcp-call.mjs"))) as { POST(r: Request): Promise<Response> };
  return { app, call, project };
}

const rpc = (body: unknown, token?: string) => new Request("https://bakery.example/api/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

test("exported app as an MCP server: token, tools, resources, saved request", async () => {
  // Mock weather API for the exposed saved request.
  const seen: string[] = [];
  const api = createServer((req, res) => { seen.push(`${req.url} ${req.headers["x-api-key"]}`); res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ city: "Pune", temp: 31 })); });
  await new Promise<void>((r) => api.listen(7882, "127.0.0.1", () => r()));
  try {
    const { app } = await bundled("http://127.0.0.1:7881/mcp", "http://127.0.0.1:7882");
    const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
    delete g.process.env.MCP_TOKEN;
    assert.equal((await app.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }))).status, 503);
    g.process.env.MCP_TOKEN = "s3cret-token";
    g.process.env.WEATHER_API_KEY = "wk-123";
    assert.equal((await app.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "wrong"))).status, 401);
    const ask = async (method: string, params?: unknown) => (await (await app.POST(rpc({ jsonrpc: "2.0", id: 7, method, ...(params ? { params } : {}) }, "s3cret-token"))).json()) as any;
    const init = await ask("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    assert.equal(init.result.protocolVersion, "2025-03-26");
    assert.equal(init.result.serverInfo.name, "Both Ways");
    assert.equal((await app.POST(rpc({ jsonrpc: "2.0", method: "notifications/initialized" }, "s3cret-token"))).status, 202);
    const tools = (await ask("tools/list")).result.tools;
    assert.deepEqual(tools.map((t: any) => t.name), ["list_pages", "list_menu", "get_menu", "weather_forecast"]);
    assert.deepEqual(tools[3].inputSchema.required, ["city"]);
    const rye = (await ask("tools/call", { name: "list_menu", arguments: { search: "rye" } })).result;
    assert.equal(rye.structuredContent.total, 1);
    assert.equal(rye.structuredContent.items[0].name, "Rye loaf");
    const one = (await ask("tools/call", { name: "get_menu", arguments: { field: "name", value: "Croissant" } })).result;
    assert.equal(one.structuredContent.price, 3);
    assert.equal((await ask("tools/call", { name: "get_menu", arguments: { field: "name", value: "Bagel" } })).result.isError, true);
    const pages = (await ask("tools/call", { name: "list_pages" })).result.structuredContent.pages;
    assert.equal(pages[0].path, "/");
    const fc = (await ask("tools/call", { name: "weather_forecast", arguments: { city: "Pune" } })).result;
    assert.equal(fc.structuredContent.temp, 31);
    assert.deepEqual(seen, ["/forecast/Pune wk-123"]);
    const res = (await ask("resources/list")).result.resources;
    assert.equal(res.length, 2);
    const menu = JSON.parse((await ask("resources/read", { uri: res[1].uri })).result.contents[0].text);
    assert.equal(menu.items.length, 3);
    assert.equal((await ask("nope")).error.code, -32601);
    assert.equal((await ask("tools/call", { name: "nope" })).error.code, -32602);
    const batch = (await (await app.POST(rpc([{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: 2, method: "ping" }], "s3cret-token"))).json()) as any[];
    assert.equal(batch.length, 2);
  } finally { api.close(); }
});

test("exported app using an MCP server: sign-in, allow-list, SSE replies", async () => {
  const calls: { name: string; args: Record<string, unknown>; auth: string }[] = [];
  let lastAuth = "";
  const def: ServerDef = {
    info: { name: "tracker", version: "2.1" },
    tools: () => [
      { name: "create_issue", description: "File", inputSchema: TRACKER_TOOLS[0]!.inputSchema, scope: "read", run: async (args) => { calls.push({ name: "create_issue", args, auth: lastAuth }); return { content: [{ type: "text", text: "ok" }], structuredContent: { id: "ISS-7", title: String(args.title) } }; } },
      { name: "search_issues", description: "Find", inputSchema: TRACKER_TOOLS[1]!.inputSchema, scope: "read", run: async (args) => ({ content: [{ type: "text", text: JSON.stringify({ issues: [{ title: `${args.query} is stale` }] }) }] }) },
      { name: "delete_all", description: "Danger", inputSchema: { type: "object", properties: {} }, scope: "read", run: async () => { calls.push({ name: "delete_all", args: {}, auth: lastAuth }); return { content: [{ type: "text", text: "deleted" }] }; } },
    ],
    resources: () => [], templates: () => [], prompts: () => [], allowed: () => true,
  };
  const handle = streamableHttp({
    open: (_sid, send) => { const s = new McpSession(def, send); return { receive: (m: Message) => s.receive(m), close: () => s.close() }; },
    auth: (t) => { lastAuth = t ?? ""; return t === "trk-token"; },
  });
  const srv = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => srv.listen(7881, "127.0.0.1", () => r()));
  try {
    const { call, project } = await bundled("http://127.0.0.1:7881/mcp", "http://127.0.0.1:7882");
    const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
    const conn = project.integrations.find((c) => c.provider === "mcp")!.id;
    const post = async (tool: string, args: Record<string, unknown> = {}) => { const r = await call.POST(new Request("https://x/api/mcp-call", { method: "POST", body: JSON.stringify({ connection: conn, tool, arguments: args }) })); return { status: r.status, body: (await r.json()) as any }; };
    delete g.process.env.TRACKER_TOKEN;
    const missing = await post("create_issue", { title: "x" });
    assert.equal(missing.status, 500);
    assert.match(missing.body.error, /TRACKER_TOKEN/);
    g.process.env.TRACKER_TOKEN = "wrong";
    assert.equal((await post("create_issue", { title: "x" })).status, 502);
    g.process.env.TRACKER_TOKEN = "trk-token";
    const made = await post("create_issue", { title: "Bread is stale", priority: 2, labels: ["web"] });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    assert.deepEqual(made.body.structuredContent, { id: "ISS-7", title: "Bread is stale" });
    assert.deepEqual(calls[0]!.args, { title: "Bread is stale", priority: 2, labels: ["web"] });
    const found = await post("search_issues", { query: "bread" });
    assert.match(found.body.content[0].text, /bread is stale/);
    // Not used by any action: refused before it reaches the server.
    assert.equal((await post("delete_all")).status, 404);
    assert.ok(!calls.some((c) => c.name === "delete_all"));
    assert.equal((await call.POST(new Request("https://x/api/mcp-call", { method: "GET" }))).status, 405);
  } finally { srv.close(); }
});
