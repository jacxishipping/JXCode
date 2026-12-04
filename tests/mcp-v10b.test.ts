import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { McpSession, type Message } from "../packages/mcp/src/protocol.ts";
import { McpClient, httpTransport, memoryPair } from "../packages/mcp/src/client.ts";
import { wrenServer, type ProjectHost } from "../packages/mcp/src/wren.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createProject, type Project } from "../packages/core/src/index.ts";

/** A studio-like host on an in-memory project. */
function setup(opts: { readOnly?: boolean; caps?: Record<string, unknown>; onRequest?: (m: string, p: Record<string, unknown>) => Promise<unknown>; version?: string; sendPush?: ProjectHost["sendPush"] } = {}) {
  let project: Project = createProject("Bakery");
  const labels: string[] = [];
  const notes: { method: string; params: Record<string, unknown> }[] = [];
  const host: ProjectHost = {
    project: () => project,
    edit: (label, fn) => { project = fn(project); labels.push(label); session.resourceUpdated("wren://project"); return project; },
    allowed: (_s, scope) => scope === "read" || !opts.readOnly,
    compile: (p) => compileReact(p, undefined, { today: "2026-11-06" }),
    ...(opts.sendPush ? { sendPush: opts.sendPush } : {}),
  };
  const pair = memoryPair();
  const session = new McpSession(wrenServer(host), (m) => pair.a(m));
  const client = new McpClient((m) => pair.b(m), { name: "test-agent", version: "1.0", capabilities: opts.caps ?? {}, ...(opts.onRequest ? { onRequest: opts.onRequest } : {}), onNotification: (method, params) => notes.push({ method, params }) });
  pair.onA((m) => void session.receive(m));
  pair.onB((m) => void client.receive(m));
  return { client, session, labels, notes, get project() { return project; } };
}
const data = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, any>;

test("lifecycle: version negotiation, capabilities, server info", async () => {
  for (const [ask, got] of [["2025-06-18", "2025-06-18"], ["2024-11-05", "2024-11-05"], ["2025-11-25", "2025-11-25"], ["2099-01-01", "2025-11-25"]]) {
    const { client } = setup();
    const r = await client.initialize(ask);
    assert.equal(r.protocolVersion, got);
    assert.equal(r.serverInfo?.name, "wren");
    assert.ok((r.capabilities as any).tools && (r.capabilities as any).resources.subscribe && (r.capabilities as any).completions);
    assert.match(String(r.instructions), /Project Tree/);
  }
  const { client } = setup();
  await client.initialize();
  assert.deepEqual(await client.request("ping"), {});
  await assert.rejects(client.request("nope/nope"), (e: any) => e.code === -32601);
});

test("tools: build a page end to end, edits are labelled steps", async () => {
  const t = setup();
  await t.client.initialize();
  const names = (await t.client.listTools()).map((x) => x.name);
  for (const n of ["get_project", "get_page", "add_page", "add_section", "add_layer", "update_layer", "check_project", "export_code"]) assert.ok(names.includes(n), n);
  assert.ok(!names.includes("write_copy"), "sampling tool only for clients that offer sampling");
  const page = await t.client.callTool("add_page", { name: "Menu" });
  assert.equal(data(page).route, "/menu");
  const sections = data(await t.client.callTool("list_sections")).sections;
  const sec = await t.client.callTool("add_section", { page: "/menu", section: sections[0].id });
  assert.ok(!sec.isError, sec.content[0]?.text);
  const h = await t.client.callTool("add_layer", { parent: "/menu", type: "element.heading", text: "Fresh bread daily", style: { color: "color.primary" } });
  const hid = data(h).id;
  await t.client.callTool("update_layer", { id: hid, text: "Bread, daily", style: { fontSize: 28 }, breakpoint: "phone" });
  const layer = data(await t.client.callTool("get_layer", { id: hid }));
  assert.equal(layer.props.text, "Bread, daily");
  assert.equal(layer.responsive.phone.fontSize, 28);
  assert.equal(layer.style.color, "color.primary");
  const tree = data(await t.client.callTool("get_page", { page: "Menu", depth: 1 }));
  assert.equal(tree.root.children.at(-1).text, "Bread, daily");
  const dup = data(await t.client.callTool("duplicate_layer", { id: hid }));
  assert.ok(dup.id && dup.id !== hid);
  await t.client.callTool("remove_layer", { id: dup.id });
  assert.ok((await t.client.callTool("get_layer", { id: dup.id })).isError);
  const col = data(await t.client.callTool("add_collection", { name: "Loaves", fields: [{ label: "Name" }, { label: "Price", type: "currency" }], rows: [{ name: "Sourdough", price: 6 }] }));
  await t.client.callTool("add_rows", { collection: "Loaves", rows: [{ name: "Rye", price: 5 }] });
  assert.equal(data(await t.client.callTool("get_data", { collection: col.id })).rows.length, 2);
  const v = data(await t.client.callTool("add_variable", { name: "Cart count", type: "number", initial: 0 }));
  const act = data(await t.client.callTool("add_action", { name: "Add to cart", steps: [{ kind: "increment", key: v.key, by: 1 }, { kind: "showToast", message: "Added" }] }));
  const btn = data(await t.client.callTool("add_layer", { parent: "/menu", type: "element.button", text: "Add", props: { onClick: act.id } }));
  assert.ok(btn.id);
  await t.client.callTool("add_trigger", { page: "/menu", kind: "load", action: act.id });
  await t.client.callTool("set_theme", { colors: { primary: "#E4714A" }, headingFont: "Fraunces", corners: "round" });
  assert.equal(t.project.theme.colors.primary, "#E4714A");
  assert.match(t.project.theme.typography.headingFamily, /Fraunces/);
  const bad = await t.client.callTool("set_theme", { colors: { primary: "orange" } });
  assert.ok(bad.isError && /hex/.test(bad.content[0]!.text!));
  const issues = data(await t.client.callTool("check_project")).issues;
  assert.ok(!issues.some((i: any) => i.level === "error"), JSON.stringify(issues.filter((i: any) => i.level === "error")));
  assert.ok(t.labels.includes("Add page Menu") && t.labels.some((l) => l.startsWith("Add ")), t.labels.join(" | "));
});

test("tools: bad input is a tool error, unknown tools a protocol error, scopes are enforced", async () => {
  const t = setup();
  await t.client.initialize();
  const r = await t.client.callTool("get_page", {});
  assert.ok(r.isError && /arguments\.page is required/.test(r.content[0]!.text!));
  assert.ok((await t.client.callTool("add_layer", { parent: "/", type: "element.nope" })).isError);
  await assert.rejects(t.client.callTool("no_such_tool"), (e: any) => e.code === -32602);
  const ro = setup({ readOnly: true });
  await ro.client.initialize();
  const names = (await ro.client.listTools()).map((x) => x.name);
  assert.ok(names.includes("get_project") && !names.includes("add_page"));
  const denied = await ro.client.callTool("add_page", { name: "X" });
  assert.ok(denied.isError && /edit access/.test(denied.content[0]!.text!));
});

test("elicitation: removing a page asks first (accept removes, decline keeps); no elicitation needs confirm", async () => {
  let answer: "accept" | "decline" = "accept";
  const asked: string[] = [];
  const t = setup({ caps: { elicitation: {} }, onRequest: async (method, p) => { asked.push(`${method}: ${p.message}`); return answer === "accept" ? { action: "accept", content: { confirm: true } } : { action: "decline" }; } });
  await t.client.initialize();
  await t.client.callTool("add_page", { name: "Old" });
  answer = "decline";
  assert.match((await t.client.callTool("remove_page", { page: "/old" })).content[0]!.text!, /Kept Old/);
  assert.ok(t.project.pages.some((p) => p.route === "/old"));
  answer = "accept";
  await t.client.callTool("remove_page", { page: "/old" });
  assert.ok(!t.project.pages.some((p) => p.route === "/old"));
  assert.match(asked[0]!, /^elicitation\/create: Remove the page "Old"/);
  const plain = setup();
  await plain.client.initialize();
  await plain.client.callTool("add_page", { name: "Old" });
  assert.match((await plain.client.callTool("remove_page", { page: "/old" })).content[0]!.text!, /confirm: true/);
  assert.ok(!(await plain.client.callTool("remove_page", { page: "/old", confirm: true })).isError);
});

test("sampling: write_copy uses the client's model", async () => {
  const t = setup({ caps: { sampling: {} }, onRequest: async (method) => { assert.equal(method, "sampling/createMessage"); return { role: "assistant", content: { type: "text", text: "\"Warm loaves, every morning\"" }, model: "test-llm" }; } });
  await t.client.initialize();
  const id = data(await t.client.callTool("add_layer", { parent: "/", type: "element.heading", text: "x" })).id;
  const r = await t.client.callTool("write_copy", { id, brief: "bakery hero, warm" });
  assert.equal(data(r).text, "Warm loaves, every morning");
  assert.equal(data(await t.client.callTool("get_layer", { id })).props.text, "Warm loaves, every morning");
});

test("resources, templates, subscriptions, prompts, completions, logging", async () => {
  const t = setup();
  await t.client.initialize();
  const list = await t.client.request<{ resources: { uri: string }[] }>("resources/list");
  assert.deepEqual(list.resources.map((r) => r.uri), ["wren://project", "wren://project/tree", "wren://issues"]);
  const tpl = await t.client.request<{ resourceTemplates: { uriTemplate: string }[] }>("resources/templates/list");
  assert.ok(tpl.resourceTemplates.some((x) => x.uriTemplate === "wren://pages/{page}"));
  assert.equal(JSON.parse((await t.client.readResource("wren://project")).contents[0]!.text!).name, "Bakery");
  assert.equal(JSON.parse((await t.client.readResource("wren://pages/%2F")).contents[0]!.text!).type, "layout.stack");
  await assert.rejects(t.client.readResource("wren://nope"), (e: any) => e.code === -32002);
  const exp = await t.client.readResource("wren://export/package.json");
  assert.equal(JSON.parse(exp.contents[0]!.text!).name, "bakery");
  await t.client.request("resources/subscribe", { uri: "wren://project" });
  await t.client.callTool("add_page", { name: "About" });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(t.notes.some((n) => n.method === "notifications/resources/updated" && n.params.uri === "wren://project"));
  const prompts = await t.client.request<{ prompts: { name: string }[] }>("prompts/list");
  assert.deepEqual(prompts.prompts.map((p) => p.name), ["build_page", "polish_responsive", "fix_issues"]);
  const got = await t.client.request<{ messages: { content: { text: string } }[] }>("prompts/get", { name: "build_page", arguments: { goal: "a bakery menu" } });
  assert.match(got.messages[0]!.content.text, /a bakery menu/);
  await assert.rejects(t.client.request("prompts/get", { name: "build_page", arguments: {} }), (e: any) => e.code === -32602);
  const c = await t.client.request<{ completion: { values: string[] } }>("completion/complete", { ref: { type: "ref/prompt", name: "polish_responsive" }, argument: { name: "page", value: "/ab" } });
  assert.deepEqual(c.completion.values, ["/about"]);
  await t.client.request("logging/setLevel", { level: "debug" });
  await assert.rejects(t.client.request("logging/setLevel", { level: "loud" }));
});

test("progress + cancellation", async () => {
  const t = setup();
  await t.client.initialize();
  const steps: number[] = [];
  const r = await t.client.callTool("export_code", { files: ["package.json"] }, { onProgress: (p) => steps.push(p.progress) });
  assert.deepEqual(steps, [0, 1, 2]);
  assert.equal(JSON.parse(data(r).files[0].content).name, "bakery");
  const ctl = new AbortController();
  const pending = t.client.callTool("export_code", {}, { signal: ctl.signal });
  ctl.abort();
  await assert.rejects(pending, /Cancelled/);
});

/** Runs the bundled CLI over stdio: newline-delimited JSON-RPC. */
async function stdioRun(file: string, messages: Message[]): Promise<Message[]> {
  const child = spawn(process.execPath, [new URL("../packages/mcp/dist/wren-mcp.mjs", import.meta.url).pathname, file], { stdio: ["pipe", "pipe", "pipe"] });
  const out: Message[] = [];
  let buf = "";
  child.stdout.on("data", (d: Buffer) => { buf += d.toString(); let i; while ((i = buf.indexOf("\n")) >= 0) { out.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  for (const m of messages) child.stdin.write(`${JSON.stringify(m)}\n`);
  const want = messages.filter((m) => "id" in m).length;
  for (let i = 0; i < 100 && out.length < want; i++) await new Promise((r) => setTimeout(r, 50));
  child.kill();
  return out;
}

test("headless CLI: stdio edits the project file", async () => {
  const file = "/tmp/wren-mcp-cli.json";
  writeFileSync(file, JSON.stringify(createProject("Studio CLI")));
  const out = await stdioRun(file, [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "cli-test", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "add_page", arguments: { name: "Pricing" } } },
  ]);
  assert.equal((out[0] as any).result.serverInfo.name, "wren");
  assert.match((out[1] as any).result.content[0].text, /Added Pricing at \/pricing/);
  assert.ok(JSON.parse(readFileSync(file, "utf8")).pages.some((p: any) => p.route === "/pricing"), "written back to the file");
});

test("headless CLI: Streamable HTTP with a token, sessions, SSE streams, origin checks", async () => {
  const file = "/tmp/wren-mcp-http.json";
  writeFileSync(file, JSON.stringify(createProject("HTTP")));
  const child = spawn(process.execPath, [new URL("../packages/mcp/dist/wren-mcp.mjs", import.meta.url).pathname, file, "--http", "7811", "--token", "tok123"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    await new Promise<void>((r) => child.stderr.on("data", (d: Buffer) => { if (d.toString().includes("Bearer")) r(); }));
    const url = "http://127.0.0.1:7811/mcp";
    assert.equal((await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401, "token required");
    assert.equal((await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tok123", Origin: "https://evil.example" }, body: "{}" })).status, 403, "foreign origins refused");
    const tr = httpTransport(url, { token: "tok123" });
    const notes: string[] = [];
    const client = new McpClient((m) => tr.send(m), { name: "http-test", version: "1", capabilities: { elicitation: {} }, onRequest: async () => ({ action: "accept", content: { confirm: true } }), onNotification: (m, p) => notes.push(`${m} ${p.uri ?? ""}`) });
    tr.onMessage((m) => void client.receive(m));
    await client.initialize();
    assert.ok(tr.sessionId, "session id from initialize");
    await tr.listen();
    await client.request("resources/subscribe", { uri: "wren://project" });
    await client.callTool("add_page", { name: "Docs" });
    for (let i = 0; i < 40 && !notes.length; i++) await new Promise((r) => setTimeout(r, 25));
    assert.ok(notes.some((n) => n.includes("resources/updated wren://project")), notes.join(","));
    const rm = await client.callTool("remove_page", { page: "/docs" });
    assert.match(rm.content[0]!.text!, /Removed Docs/, "elicitation travels over the request's SSE stream");
    await tr.close();
    const after = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tok123", "Mcp-Session-Id": tr.sessionId! }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }) });
    assert.equal(after.status, 404, "closed sessions are gone");
  } finally { child.kill(); }
});

test("set_app_navigation: agents set up tabs, icons, sheets + title bars; bad input is a tool error", async () => {
  const t = setup();
  await t.client.callTool("add_page", { name: "Menu", route: "/menu" });
  await t.client.callTool("add_page", { name: "Visit", route: "/visit" });
  const r = await t.client.callTool("set_app_navigation", { style: "tabs", items: [{ route: "/", label: "Home", icon: "house" }, { route: "/menu", icon: "book-open" }], header: true, present: { "/visit": "sheet" } });
  assert.ok(!r.isError, r.content[0]?.text);
  assert.match(r.content[0]!.text!, /tab bar: Home, Menu/);
  const n = t.project.appNav!;
  assert.equal(n.style, "tabs"); assert.equal(n.header, true);
  assert.deepEqual(n.items.map((i) => i.icon), ["house", "book-open"]);
  assert.equal(n.present[t.project.pages.find((p) => p.route === "/visit")!.id], "sheet");
  assert.ok((await t.client.callTool("set_app_navigation", { style: "dock" })).isError);
  assert.ok((await t.client.callTool("set_app_navigation", { items: [{ route: "/nope" }] })).isError);
  assert.ok((await t.client.callTool("set_app_navigation", { items: [{ route: "/", icon: "rocketship" }] })).isError);
});

test("set_push_settings + send_push: agents turn push on, add topics and send through the site", async () => {
  const sent: unknown[] = [];
  const t = setup({ sendPush: async (m) => { sent.push(m); return { devices: 3, sent: 3, failed: 0, removed: 0, errors: [] }; } });
  assert.ok((await t.client.callTool("send_push", { title: "Hi" })).isError, "push off: can't send");
  const r = await t.client.callTool("set_push_settings", { enabled: true, askAt: "launch", topics: [{ label: "News", auto: true }, { label: "Deals" }], orders: { title: "Paid!" } });
  assert.ok(!r.isError, r.content[0]?.text);
  assert.match(r.content[0]!.text!, /Push on \(phones ask on first open, website too\)\. Topics: news \(auto\), deals/);
  assert.equal(t.project.push!.orders.title, "Paid!");
  assert.ok((await t.client.callTool("set_push_settings", { askAt: "sometimes" })).isError);
  assert.ok((await t.client.callTool("send_push", { title: "Hi", topic: "sports" })).isError);
  assert.ok((await t.client.callTool("send_push", { title: "Hi", url: "ftp://x" })).isError);
  const s = await t.client.callTool("send_push", { title: "Fresh bread", body: "Out of the oven", url: "/menu", topic: "deals" });
  assert.ok(!s.isError, s.content[0]?.text);
  assert.match(s.content[0]!.text!, /Sent to 3 of 3 devices/);
  assert.deepEqual(sent, [{ title: "Fresh bread", body: "Out of the oven", url: "/menu", topic: "deals" }]);
  const ro = setup({ readOnly: true });
  await ro.client.callTool("set_push_settings", { enabled: true }).then((x) => assert.ok(x.isError, "read-only agents can't change settings"));
});

test("set_app_identity: icon, launch screen, version, build + bundle id; bad values are tool errors", async () => {
  const t = setup();
  const r = await t.client.callTool("set_app_identity", { icon: "asset:logo", iconBg: "#f4e9d8", splash: { background: "#ffffff", dark: "#111111" }, name: "Bake", version: "1.2.0", build: 7, bundleId: "com.bakery.app" });
  assert.ok(!r.isError, r.content[0]?.text);
  assert.match(r.content[0]!.text!, /Bake 1\.2\.0 \(build 7\), com\.bakery\.app/);
  assert.equal(t.project.app!.iconBg, "#F4E9D8"); assert.equal(t.project.app!.splash.dark, "#111111");
  for (const bad of [{ iconBg: "red" }, { version: "one" }, { bundleId: "bakery" }, { build: 0 }]) assert.ok((await t.client.callTool("set_app_identity", bad)).isError, JSON.stringify(bad));
});
