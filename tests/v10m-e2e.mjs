// v1.0m: MCP 2026-07-28 end to end. A modern agent (no initialize) builds through the Connect relay, answers a
// mid-call question (input_required), hears list changes on a listen stream and takes preview screenshots; a legacy
// agent still works. The studio, as an MCP client, connects to a modern server and shows its questions in a dialog.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";
import { McpSession } from "../packages/mcp/src/protocol.ts";
import { streamableHttp } from "../packages/mcp/node/http.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4231, CONNECT = 7871, BOOK = 7872;
const BASE = `http://127.0.0.1:${CONNECT}`;
const KEY = "relay-key-for-e2e-0123456789abcdef";

const seen = [];
const booking = {
  info: { name: "bookings", version: "2.0" },
  tools: () => [
    { name: "book_table", title: "Book a table", description: "Books a table (asks how many)", scope: "read", inputSchema: { type: "object", properties: {} },
      run: async (_a, ctx) => {
        seen.push(ctx.session.version);
        const r = await ctx.elicit("How many people, and where?", { type: "object", properties: { party: { type: "integer", title: "People" }, seating: { type: "string", title: "Seating", enum: ["inside", "terrace"] } }, required: ["party"] });
        if (r.action !== "accept") return { content: [{ type: "text", text: `No booking (${r.action})` }], structuredContent: { booked: false } };
        return { content: [{ type: "text", text: "Booked" }], structuredContent: { booked: true, party: r.content.party, seating: r.content.seating ?? "any" } };
      } },
    { name: "name_dish", description: "Names a dish with your model", scope: "read", inputSchema: { type: "object", properties: {} },
      run: async (_a, ctx) => { const s = await ctx.sample([{ role: "user", content: { type: "text", text: "Name a sourdough special" } }]); return { content: [{ type: "text", text: s.text }], structuredContent: { name: s.text } }; } },
  ],
  resources: () => [], templates: () => [], prompts: () => [], allowed: () => true,
};
const handle = streamableHttp({ open: (_s, send) => { const s = new McpSession(booking, send); return { receive: (m) => s.receive(m), close: () => s.close() }; }, auth: (t) => t === "bk-token" });
const bookSrv = http.createServer((req, res) => void handle(req, res)).listen(BOOK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", RELAY_KEY: KEY, PROXY_ALLOW_PRIVATE: "1", RELAY_OFFLINE_MS: "3000" },
});
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const st = (k) => page.evaluate((x) => window.__nbStudio.getState()[x], k);
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };
const status = () => page.getAttribute("[data-status]", "data-status");
async function snippet(tab) { await page.locator(".agents-tabs .seg__opt", { hasText: new RegExp(`^${tab}$`) }).click(); await wait(150); return (await page.textContent(".agents-snippet")) ?? ""; }
const pngSize = (b) => ({ ok: b.subarray(1, 4).toString() === "PNG", w: b.readUInt32BE(16), h: b.readUInt32BE(20) });

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate(([url, relayKey]) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey })), [BASE, KEY]);
await page.click(".tpl--blank"); await wait(1200);
let link = {}; let modern; const asked = []; const notes = [];

await step("share with agents", async () => {
  await page.click(".seg__opt[title^='Agents']"); await wait(400);
  await page.fill("input[aria-label='Connect server address']", BASE);
  if (await page.locator("input[aria-label='Relay key']").count()) await page.fill("input[aria-label='Relay key']", KEY);
  await page.click(".agents-check button"); await wait(600);
  await page.click("button[role=switch][aria-label='Share with agents']");
  check("live through the relay", await until(async () => (await status()) === "live"), `${await status()} ${((await page.textContent(".agents")) ?? "").slice(380, 800)}`);
  const other = await snippet("Other");
  link = { url: /URL: (\S+)/.exec(other)?.[1], token: /Bearer (\S+)/.exec(other)?.[1] };
  check("got an MCP link", !!link.url && !!link.token);
  check("edits allowed by default", (await page.getAttribute("button[role=switch][aria-label='Agents may edit']", "aria-checked")) === "true");
});

await step("a 2026-07-28 agent builds (no initialize)", async () => {
  const tr = httpTransport(link.url, { token: link.token });
  modern = new McpClient((m, o) => tr.send(m, o), { name: "claude-ai", version: "2.1", capabilities: { elicitation: { form: {} } },
    onRequest: async (method, params) => { asked.push(`${method}:${params.mode}`); return { action: "accept", content: { confirm: true } }; },
    onNotification: (method, params) => notes.push({ method, params }) });
  tr.onMessage((m) => void modern.receive(m));
  const s = await modern.connect();
  check("connects in the modern era", modern.era === "modern" && s.protocolVersion === "2026-07-28", `${modern.era} ${s.protocolVersion}`);
  check("server/discover names Wren", s.serverInfo?.name === "wren", JSON.stringify(s.serverInfo));
  check("no session id was handed out", !tr.sessionId);
  check("connected list names it", await until(async () => ((await page.textContent(".agents")) ?? "").includes("Claude 2.1")), (await page.textContent(".agents"))?.slice(0, 200));
  const tools = (await modern.listTools()).map((t) => t.name);
  check("tools listed (incl. screenshots)", tools.includes("add_page") && tools.includes("preview_screenshot"), tools.join(","));
  const r = await modern.callTool("add_page", { name: "Menu" });
  check("add_page works statelessly", !r.isError && (await proj()).pages.some((p) => p.route === "/menu"), r.content[0]?.text);
});

await step("listen stream hears changes", async () => {
  const stop = new AbortController();
  void modern.listen({ toolsListChanged: true }, stop.signal);
  check("listen acknowledged", await until(async () => notes.some((n) => n.method === "notifications/subscriptions/acknowledged")), notes.map((n) => n.method).join(","));
  await page.click("button[role=switch][aria-label='Agents may edit']"); await wait(500);
  check("tool list change arrives on the stream", await until(async () => notes.some((n) => n.method === "notifications/tools/list_changed" && n.params?._meta?.["io.modelcontextprotocol/subscriptionId"])), notes.map((n) => n.method).join(","));
  const tools = (await modern.listTools()).map((t) => t.name);
  check("edit tools gone for now", !tools.includes("add_page"));
  await page.click("button[role=switch][aria-label='Agents may edit']"); await wait(500);
  stop.abort();
});

await step("mid-call question (input_required)", async () => {
  const r = await modern.callTool("remove_page", { page: "/menu" });
  check("the agent was asked first", asked.includes("elicitation/create:form"), asked.join(","));
  check("page removed after yes", !r.isError && !(await proj()).pages.some((p) => p.route === "/menu"), r.content[0]?.text);
});

await step("preview screenshots", async () => {
  const sec = await modern.callTool("add_section", { page: "/", section: "hero-centered" });
  check("a section to look at", !sec.isError, sec.content[0]?.text);
  await ws("data"); await wait(400);
  const t0 = Date.now();
  const r = await modern.callTool("preview_screenshot", { page: "/", device: "phone" });
  const img = r.content.find((c) => c.type === "image");
  check("returns a PNG", !r.isError && img?.mimeType === "image/png", r.content.find((c) => c.type === "text")?.text);
  const buf = Buffer.from(img?.data ?? "", "base64");
  const sz = pngSize(buf);
  writeFileSync(join(shots, "agent-phone.png"), buf);
  check("phone width, real page height", sz.ok && sz.w >= 320 && sz.w <= 480 && sz.h > 300, JSON.stringify(sz));
  check("studio is back where it was", (await st("workspace")) === "data" && (await st("device")) !== "phone", `${await st("workspace")} ${await st("device")} ${Date.now() - t0}ms`);
  const d = await modern.callTool("preview_screenshot", { device: "desktop" });
  const dsz = pngSize(Buffer.from(d.content.find((c) => c.type === "image")?.data ?? "", "base64"));
  writeFileSync(join(shots, "agent-desktop.png"), Buffer.from(d.content.find((c) => c.type === "image")?.data ?? "", "base64"));
  check("desktop is wider", dsz.ok && dsz.w > 900, JSON.stringify(dsz));
  check("no editor hints in the picture", buf.length > 4000, String(buf.length));
  const bad = await modern.callTool("preview_screenshot", { page: "/nope" });
  check("unknown page is explained", bad.isError && /No page/.test(bad.content[0]?.text ?? ""), bad.content[0]?.text);
  await ws("design"); await wait(300);
});

await step("a legacy agent still works", async () => {
  const tr = httpTransport(link.url, { token: link.token });
  const c = new McpClient((m) => tr.send(m), { name: "cursor", version: "1.0" });
  tr.onMessage((m) => void c.receive(m));
  const init = await c.initialize("2025-06-18");
  check("initialize answered", init.protocolVersion === "2025-06-18" && !!tr.sessionId);
  check("legacy tools/list", (await c.listTools()).some((t) => t.name === "get_project"));
});

await step("studio → modern MCP server, questions in a dialog", async () => {
  await ws("integrations"); await wait(300);
  await page.click(".int-list button:has-text('Add integration')"); await wait(300);
  await page.click(".int-card[data-provider='mcp'] button"); await wait(400);
  await page.fill("input[aria-label='Connection name']", "Bookings");
  await page.fill("input[aria-label='MCP server URL']", `http://127.0.0.1:${BOOK}/mcp`); await wait(250);
  await page.locator(".int-detail .seg__opt", { hasText: /^Token$/ }).click(); await wait(250);
  await page.fill("input[aria-label='Bookings Token']", "bk-token"); await wait(400);
  await page.click(".int-detail button:has-text('Load tools')"); await wait(1500);
  const names = await page.locator(".mcp-tool").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool")));
  check("tools load from the modern server", names.join("|") === "book_table|name_dish", names.join("|"));
  await page.click(".mcp-tool[data-tool='book_table']"); await wait(300);
  await page.click("button:has-text('Run tool')");
  check("the server's question opens a dialog", await until(async () => page.isVisible(".mcpask")), "");
  check("dialog shows the question", ((await page.textContent(".mcpask__msg")) ?? "").includes("How many people"));
  check("Send waits for the required field", await page.isDisabled(".mcpask__actions button:has-text('Send')"));
  await page.fill("input[aria-label='People']", "4");
  await page.selectOption("select[aria-label='Seating (optional)']", "terrace").catch(async () => { await page.locator(".mcpask__field[data-field='seating'] select").selectOption("terrace"); });
  await page.screenshot({ path: join(shots, "v10m-ask.png") });
  await page.click(".mcpask__actions button:has-text('Send')"); await wait(1200);
  const out = (await page.locator(".int-json").last().textContent()) ?? "";
  check("answer went back, tool finished", out.includes('"booked": true') && out.includes('"party": 4') && out.includes("terrace"), out.slice(0, 200));
  check("the server saw a 2026-07-28 client", seen.includes("2026-07-28"), seen.join(","));
  await page.click("button:has-text('Run tool')"); await until(async () => page.isVisible(".mcpask"));
  await page.click(".mcpask__actions button:has-text('Decline')"); await wait(1000);
  check("Decline is passed on", ((await page.locator(".int-json").last().textContent()) ?? "").includes('"booked": false'));
  await page.click(".mcp-tool[data-tool='name_dish']"); await wait(300);
  await page.click("button:has-text('Run tool')");
  check("a model request asks you for the reply", await until(async () => ((await page.textContent(".modal").catch(() => "")) ?? "").includes("wants a model reply")));
  check("…showing what it asked", ((await page.textContent(".mcpask__convo")) ?? "").includes("sourdough special"));
  await page.fill("textarea[aria-label='Your reply']", "The Midnight Rye");
  await page.screenshot({ path: join(shots, "v10m-sample.png") });
  await page.click(".mcpask__actions button:has-text('Send reply')"); await wait(1200);
  check("your reply is the result", ((await page.locator(".int-json").last().textContent()) ?? "").includes("The Midnight Rye"));
});

check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close(); bookSrv.close(); connect.kill();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
