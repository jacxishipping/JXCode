import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { PassThrough } from "node:stream";
import { McpSession, type Message } from "../packages/mcp/src/protocol.ts";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";
import { wrenServer, type ProjectHost } from "../packages/mcp/src/wren.ts";
import { createProject, type Project } from "../packages/core/src/index.ts";

// The shipped artifact: the bundled CommonJS bridge the Electron main process requires.
const { localMcp, stdioBridge } = createRequire(import.meta.url)("../desktop/mcp-bridge.js") as typeof import("../desktop/src/bridge.mts");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Stands in for the studio window: one McpSession per agent connection, like agents.ts does over IPC. */
async function desktop(ports: number[]) {
  let project: Project = createProject("Desk");
  const events: string[] = [];
  const sessions = new Map<string, McpSession>();
  const host: ProjectHost = { project: () => project, edit: (_l, fn) => { project = fn(project); for (const s of sessions.values()) s.resourceUpdated("wren://project"); return project; }, allowed: () => true };
  const def = wrenServer(host);
  const bridge = await localMcp({
    token: "desk-token-1234567890abcdefghijkl", ports,
    onEvent: (e) => {
      events.push(e.type);
      if (e.type === "open") sessions.set(e.conn, new McpSession(def, (m, related) => bridge.send(e.conn, m, related)));
      else if (e.type === "msg") void sessions.get(e.conn)?.receive(e.msg!);
      else { sessions.get(e.conn)?.close(); sessions.delete(e.conn); }
    },
  });
  return { bridge, events, sessions, get project() { return project; } };
}

test("this computer: agents reach the window over 127.0.0.1 (port fallback, tokens, origins, drop)", async () => {
  const squatter = createServer().listen(7851, "127.0.0.1");
  await sleep(50);
  const d = await desktop([7851, 7852]);
  try {
    assert.equal(d.bridge.port, 7852, "skips a taken port");
    assert.equal(d.bridge.url, "http://127.0.0.1:7852/mcp");
    const tr = httpTransport(d.bridge.url, { token: "desk-token-1234567890abcdefghijkl" });
    const client = new McpClient((m) => tr.send(m), { name: "cursor-vscode", version: "1" });
    tr.onMessage((m) => void client.receive(m));
    assert.equal((await client.initialize()).serverInfo?.name, "wren");
    assert.ok(!(await client.callTool("add_page", { name: "Local" })).isError);
    assert.ok(d.project.pages.some((p) => p.route === "/local"), "the window's project changed");
    // key-in-path form
    const tr2 = httpTransport(`${d.bridge.url}/desk-token-1234567890abcdefghijkl`);
    const c2 = new McpClient((m) => tr2.send(m), { name: "x", version: "1" });
    tr2.onMessage((m) => void c2.receive(m));
    await c2.initialize();
    const post = (url: string, h: Record<string, string> = {}) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: "{}" });
    assert.equal((await post(d.bridge.url)).status, 401);
    assert.equal((await post(d.bridge.url, { Authorization: "Bearer wrong" })).status, 401);
    assert.equal((await post(d.bridge.url, { Authorization: "Bearer desk-token-1234567890abcdefghijkl", Origin: "https://evil.example" })).status, 403);
    assert.equal((await post("http://127.0.0.1:7852/other")).status, 404);
    // Disconnect from the window
    assert.equal(d.bridge.drop(tr.sessionId!), true);
    await assert.rejects(client.callTool("get_project"), /404/);
    assert.ok(d.events.includes("close"));
    await tr2.close();
  } finally { await d.bridge.stop(); squatter.close(); }
});

test("Wren --mcp-stdio: stdio clients (Claude Desktop) get the full protocol, notifications and questions included", async () => {
  const d = await desktop([7853]);
  const input = new PassThrough();
  const lines: Message[] = [];
  const done = stdioBridge({ url: d.bridge.url, token: "desk-token-1234567890abcdefghijkl", input, write: (l) => { for (const x of l.split("\n").filter(Boolean)) lines.push(JSON.parse(x)); } });
  const send = (m: unknown) => input.write(`${JSON.stringify(m)}\n`);
  const reply = async (id: number) => { for (let i = 0; i < 100; i++) { const r = lines.find((m) => "id" in m && m.id === id && !("method" in m)); if (r) return r as { result?: any; error?: any }; await sleep(20); } throw new Error(`no reply ${id}`); };
  try {
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: { elicitation: {} }, clientInfo: { name: "claude-ai", version: "1" } } });
    assert.equal((await reply(1)).result.serverInfo.name, "wren");
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "resources/subscribe", params: { uri: "wren://project" } });
    await reply(2);
    await sleep(100);
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "add_page", arguments: { name: "Docs" } } });
    assert.match((await reply(3)).result.content[0].text, /Added Docs/);
    for (let i = 0; i < 50 && !lines.some((m) => "method" in m && m.method === "notifications/resources/updated"); i++) await sleep(20);
    assert.ok(lines.some((m) => "method" in m && m.method === "notifications/resources/updated"), "notifications come through stdio");
    // A question from Wren (elicitation) goes out on stdout and the answer comes back on stdin
    send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "remove_page", arguments: { page: "/docs" } } });
    let ask: any;
    for (let i = 0; i < 100 && !ask; i++) { ask = lines.find((m) => "method" in m && m.method === "elicitation/create"); await sleep(20); }
    assert.ok(ask, "elicitation request reached the stdio client");
    send({ jsonrpc: "2.0", id: ask.id, result: { action: "accept", content: { confirm: true } } });
    assert.match((await reply(4)).result.content[0].text, /Removed Docs/);
    assert.ok(!d.project.pages.some((p) => p.route === "/docs"));
  } finally { input.end(); await done; await d.bridge.stop(); }
});

test("Wren --mcp-stdio with Wren closed: a clear error instead of silence", async () => {
  const input = new PassThrough();
  const lines: any[] = [];
  const done = stdioBridge({ url: "http://127.0.0.1:7859/mcp", token: "x", input, write: (l) => lines.push(JSON.parse(l)) });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } } })}\n`);
  for (let i = 0; i < 100 && !lines.length; i++) await sleep(20);
  input.end();
  await done;
  assert.equal(lines[0].id, 1);
  assert.equal(lines[0].error.code, -32000);
  assert.match(lines[0].error.message, /Open Wren, then Agents → Share with agents → This computer/);
});
