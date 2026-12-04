// v1.0b studio flow: the Agents workspace shares the open project through a real Wren Connect server; a Node MCP
// agent builds with it (pages, sections, text), the studio shows each change (toast, activity, connected list),
// undo works on agent edits, scopes reach the agent live, Disconnect / New link / reload / stop all behave.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const CONNECT = 7841;
const BASE = `http://127.0.0.1:${CONNECT}`;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4208);
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", RELAY_OFFLINE_MS: "3000" },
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
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };
const status = () => page.getAttribute("[data-status]", "data-status");
async function snippet(tab) {
  await page.locator(".agents-tabs .seg__opt", { hasText: new RegExp(`^${tab}$`) }).click(); await wait(150);
  return (await page.textContent(".agents-snippet")) ?? "";
}
async function readLink() {
  const other = await snippet("Other");
  return { url: /URL: (\S+)/.exec(other)?.[1], token: /Bearer (\S+)/.exec(other)?.[1] };
}
function agent(url, token, name = "claude-ai") {
  const tr = httpTransport(url, { token });
  const notes = [];
  const client = new McpClient((m) => tr.send(m), { name, version: "0.9", capabilities: {}, onNotification: (m) => notes.push(m) });
  tr.onMessage((m) => void client.receive(m));
  return { tr, client, notes };
}

await page.goto("http://localhost:4208/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);
let link = {}; let a;

await step("Agents workspace + Connect server", async () => {
  check("Agents in the workspace switcher", (await page.locator(".seg__opt[title^='Agents']").count()) === 1);
  await page.click(".seg__opt[title^='Agents']"); await wait(400);
  check("share pane opens", await page.isVisible("text=Share this project with agents"));
  check("off until you share", (await status()) === "off");
  await page.fill("input[aria-label='Connect server address']", BASE);
  await page.click(".agents-check button"); await wait(600);
  check("Check finds the server", /Wren Connect 1\.0\.0 is reachable/.test((await page.textContent(".agents-check__msg")) ?? ""), await page.textContent(".agents-check__msg"));
  await page.click("button[role=switch][aria-label='Share with agents']");
  check("goes live through the relay", await until(async () => (await status()) === "live"), await status());
  link = await readLink();
  check("an MCP address on the Connect server + a token", link.url?.startsWith(`${BASE}/mcp/`) && link.token?.length === 32, JSON.stringify(link));
  // v2.5c sign-in (OAuth) is the default: configs carry no key; "With a key" brings the old ones back.
  check("sign-in configs have no key", (await snippet("Claude")) === link.url && !(await snippet("Cursor")).includes("Bearer") && (await snippet("Claude Code")) === `claude mcp add --transport http wren ${link.url}`);
  await page.locator(".agents-auth .seg__opt", { hasText: "With a key" }).click(); await wait(200);
  const claude = await snippet("Claude");
  check("Claude connector URL carries the key", claude === `${link.url}/${link.token}`, claude);
  const cursor = JSON.parse(await snippet("Cursor"));
  check("Cursor config", cursor.mcpServers.wren.url === link.url && cursor.mcpServers.wren.headers.Authorization === `Bearer ${link.token}`);
  const desk = JSON.parse(await snippet("Claude Desktop"));
  check("Claude Desktop config via mcp-remote", desk.mcpServers.wren.command === "npx" && desk.mcpServers.wren.args.includes(link.url) && desk.mcpServers.wren.env.WREN_AUTH === `Bearer ${link.token}`);
  check("Claude Code command", (await snippet("Claude Code")) === `claude mcp add --transport http wren ${link.url} --header "Authorization: Bearer ${link.token}"`);
  check("VS Code config", JSON.parse(await snippet("VS Code")).servers.wren.type === "http");
});

await step("an agent builds in the open tab", async () => {
  a = agent(link.url, link.token);
  const init = await a.client.initialize();
  await a.tr.listen(); // server notifications (list changes, resource updates) come on the GET stream
  check("agent reaches the studio's MCP server", init.serverInfo?.name === "wren" && /Wren/.test(init.serverInfo?.title ?? ""), JSON.stringify(init.serverInfo));
  check("connected list names it", await until(async () => ((await page.textContent(".agents")) ?? "").includes("Claude 0.9")));
  const tools = (await a.client.listTools()).map((t) => t.name);
  check("edit + export tools offered", ["add_page", "add_section", "update_layer", "export_code", "undo", "insert_html"].every((n) => tools.includes(n)), tools.join(","));
  const r = await a.client.callTool("add_page", { name: "Menu" });
  check("add_page works", !r.isError, r.content[0]?.text);
  const p = await proj();
  check("the studio's project has the page", p.pages.some((pg) => pg.route === "/menu"));
  check("toast says who did what", /Claude: Add page Menu/.test((await page.textContent(".hud").catch(() => "")) ?? ""), await page.textContent(".hud").catch(() => "none"));
  const sec = await a.client.callTool("add_section", { page: "/menu", section: "hero-centered" });
  check("adds a designed section", !sec.isError, sec.content[0]?.text);
  const h = await a.client.callTool("find_layers", { type: "element.heading" });
  const head = h.structuredContent.layers.find((l) => l.page === "/menu");
  await a.client.callTool("update_layer", { id: head.id, text: "Bread, warm from the oven" });
  check("text edit lands in the tree", JSON.stringify((await proj()).pages.find((pg) => pg.route === "/menu")).includes("Bread, warm from the oven"));
  const html = await a.client.callTool("insert_html", { parent: "/menu", html: "<section><h2>Hours</h2><p>7am to 3pm</p><script>alert(1)</script></section>" });
  check("insert_html uses the studio's parser", !html.isError && html.structuredContent.skipped.includes("<script>"), JSON.stringify(html.structuredContent));
  const exp = await a.client.callTool("export_code", {});
  check("export lists the React app's files", exp.structuredContent.files.some((f) => f.path === "package.json"));
});

await step("undo + activity", async () => {
  const before = (await proj()).pages.find((pg) => pg.route === "/menu").root.children.length;
  await page.evaluate(() => window.__nbStudio.getState().undo()); await wait(300);
  const after = (await proj()).pages.find((pg) => pg.route === "/menu").root.children.length;
  check("undo takes back the agent's last change", after === before - 1, `${before} -> ${after}`);
  const res = await a.client.readResource("wren://project");
  check("agent reads the undone state", JSON.parse(res.contents[0].text).pages.find((pg) => pg.route === "/menu").layers > 0);
  await page.click("[data-agents-pane=activity]"); await wait(300);
  const log = (await page.textContent(".agents-log")) ?? "";
  check("activity lists edits + reads", log.includes("Add page Menu") && log.includes("Find layers") && log.includes("Export React code"), log.slice(0, 300));
  await page.screenshot({ path: join(shots, "v10b-01-activity.png") });
  await page.click("[data-agents-pane=share]"); await wait(300);
});

await step("scopes reach the agent live", async () => {
  await page.click("button[role=switch][aria-label='Agents may edit']"); await wait(400);
  check("agent hears the tool list changed", a.notes.includes("notifications/tools/list_changed"), a.notes.join(","));
  const tools = (await a.client.listTools()).map((t) => t.name);
  check("edit tools gone, reads stay", !tools.includes("add_page") && tools.includes("get_project"), tools.join(","));
  const no = await a.client.callTool("add_page", { name: "Sneaky" });
  check("edits refused", no.isError && /edit access/.test(no.content[0].text));
  await page.click("button[role=switch][aria-label='Agents may edit']"); await wait(300);
  check("edit back on", !(await a.client.callTool("add_page", { name: "Contact" })).isError);
  await page.screenshot({ path: join(shots, "v10b-02-share.png"), fullPage: true });
});

await step("disconnect, reload, new link, stop", async () => {
  await page.click(".agents button:has-text('Disconnect')"); await wait(500);
  let gone = false; try { await a.client.callTool("get_project"); } catch (e) { gone = /404/.test(e.message); }
  check("Disconnect ends that agent's session", gone);
  // Reload the tab: the project reopens and sharing resumes at the same address
  await page.reload(); await wait(1500);
  // v2.5f the address keeps you in the project (on the Agents workspace) after a refresh: no trip through Home.
  check("refresh stays in the project", (await page.evaluate(() => window.__nbStudio.getState().screen)) === "editor");
  if ((await page.evaluate(() => window.__nbStudio.getState().screen)) !== "editor") { await page.click(".proj__open"); await wait(1000); }
  await page.evaluate(() => window.__nbStudio.getState().setWorkspace("agents")); await wait(300);
  check("sharing resumes after a reload", await until(async () => (await status()) === "live"), await status());
  const again = await readLink();
  check("same address + token after the reload", again.url === link.url && again.token === link.token);
  const b = agent(link.url, link.token, "cursor-vscode");
  await b.client.initialize();
  check("an agent picks up where it left off", (await b.client.callTool("get_project")).structuredContent.pages.some((pg) => pg.route === "/contact"));
  check("Cursor named", await until(async () => ((await page.textContent(".agents")) ?? "").includes("Cursor")));
  // New link: old configs stop working
  await page.click(".agents button:has-text('New link')"); await wait(150);
  await page.click(".agents button:has-text('Make a new link')");
  check("live again with the new link", await until(async () => (await status()) === "live" && (await readLink()).token !== link.token));
  const fresh = await readLink();
  const old = await fetch(link.url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${link.token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } }) });
  check("the old token is refused", old.status === 401 || old.status === 404, String(old.status));
  const c = agent(fresh.url, fresh.token);
  await c.client.initialize();
  check("the new link works", !(await c.client.callTool("get_project")).isError);
  // Stop sharing
  await page.click("button[role=switch][aria-label='Share with agents']");
  check("off", await until(async () => (await status()) === "off"));
  let off = false; try { await c.client.callTool("get_project"); } catch (e) { off = /404/.test(e.message); }
  check("stopping turns the address off", off);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
