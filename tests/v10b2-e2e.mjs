// v1.0b-2 studio flow: Wren as an MCP client + exported apps as MCP servers. A Tracker MCP server (token) and a
// Notes MCP server (OAuth with discovery + dynamic registration) are reached through a real Wren Connect /proxy.
// Load tools, try one, use it in an action, run it in Preview; find + run the server's own sign-in; set up
// "This app for agents"; the proxy refuses calls without the relay key.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { McpSession } from "../packages/mcp/src/protocol.ts";
import { streamableHttp } from "../packages/mcp/node/http.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4209, CONNECT = 7843, TRACKER = 7844, NOTES = 7845;
const BASE = `http://127.0.0.1:${CONNECT}`;
const KEY = "relay-key-for-e2e-0123456789abcdef";

// ---- mock MCP servers
const log = [];
const tracker = {
  info: { name: "tracker", version: "2.1" },
  tools: () => [
    { name: "create_issue", title: "Create issue", description: "File an issue in the tracker", scope: "read", inputSchema: { type: "object", properties: { title: { type: "string", description: "Short summary" }, priority: { type: "integer" } }, required: ["title"] },
      run: async (a) => { log.push(["create_issue", a]); return { content: [{ type: "text", text: `Created ISS-${log.length}` }], structuredContent: { id: `ISS-${log.length}`, title: a.title } }; } },
    { name: "search_issues", description: "Find issues", scope: "read", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } } },
      run: async (a) => ({ content: [{ type: "text", text: JSON.stringify({ issues: [{ title: `${a.query} is stale` }, { title: `${a.query} ran out` }] }) }] }) },
    { name: "delete_all", description: "Delete every issue", scope: "read", annotations: { destructiveHint: true }, inputSchema: { type: "object", properties: {} }, run: async () => ({ content: [{ type: "text", text: "gone" }] }) },
  ],
  resources: () => [], templates: () => [], prompts: () => [], allowed: () => true,
};
const notes = {
  info: { name: "notes", version: "0.3" },
  tools: () => [{ name: "list_notes", description: "Your notes", scope: "read", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} }, run: async () => ({ content: [{ type: "text", text: '[{"title":"Buy flour"}]' }] }) }],
  resources: () => [], templates: () => [], prompts: () => [], allowed: () => true,
};
const mcpServer = (def, token, extra) => {
  const handle = streamableHttp({ open: (_s, send) => { const s = new McpSession(def, send); return { receive: (m) => s.receive(m), close: () => s.close() }; }, auth: (t) => t === token });
  return http.createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (extra && (await extra(req, res, u))) return;
    if (u.pathname === "/mcp") return void handle(req, res);
    res.writeHead(404); res.end();
  });
};
const trackerSrv = mcpServer(tracker, "trk-token").listen(TRACKER, "127.0.0.1");
const regs = [];
const codes = new Map();
const json = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const notesSrv = mcpServer(notes, "oauth-access", async (req, res, u) => {
  const O = `http://127.0.0.1:${NOTES}`;
  if (req.method === "OPTIONS") { json(res, 204, {}); return true; }
  if (u.pathname === "/.well-known/oauth-protected-resource/mcp" || u.pathname === "/.well-known/oauth-protected-resource") { json(res, 200, { resource: `${O}/mcp`, authorization_servers: [`${O}/auth`], scopes_supported: ["notes.read"] }); return true; }
  if (u.pathname === "/.well-known/oauth-authorization-server/auth") { json(res, 200, { issuer: `${O}/auth`, authorization_endpoint: `${O}/auth/authorize`, token_endpoint: `${O}/auth/token`, registration_endpoint: `${O}/auth/register`, code_challenge_methods_supported: ["S256"] }); return true; }
  if (u.pathname === "/auth/register") { const b = JSON.parse(await readBody(req)); regs.push(b); json(res, 201, { client_id: "dyn-client-1", redirect_uris: b.redirect_uris }); return true; }
  if (u.pathname === "/auth/authorize") {
    const code = `c${codes.size + 1}`; codes.set(code, u.searchParams.get("client_id"));
    const to = new URL(u.searchParams.get("redirect_uri")); to.searchParams.set("code", code); to.searchParams.set("state", u.searchParams.get("state") ?? "");
    res.writeHead(302, { Location: to.toString() }); res.end(); return true;
  }
  if (u.pathname === "/auth/token") { const f = new URLSearchParams(await readBody(req)); const ok = codes.get(f.get("code")) === "dyn-client-1" && f.get("client_id") === "dyn-client-1" && !!f.get("code_verifier"); json(res, ok ? 200 : 400, ok ? { access_token: "oauth-access", refresh_token: "r-1", expires_in: 3600, token_type: "Bearer" } : { error: "invalid_grant" }); return true; }
  return false;
}).listen(NOTES, "127.0.0.1");

const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", RELAY_KEY: KEY, PROXY_ALLOW_PRIVATE: "1" },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(900); };
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate(([url, relayKey]) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey })), [BASE, KEY]);
await page.click(".tpl--blank"); await wait(1200);

await step("proxy guards", async () => {
  const no = await fetch(`${BASE}/proxy`, { method: "POST", headers: { "X-Wren-Target": `http://127.0.0.1:${TRACKER}/mcp` }, body: "{}" });
  check("proxy refuses calls without the relay key", no.status === 401, String(no.status));
  const bad = await fetch(`${BASE}/proxy`, { method: "POST", headers: { "X-Wren-Key": KEY, "X-Wren-Target": "file:///etc/passwd" }, body: "{}" });
  check("…and anything that isn't http(s)", bad.status === 403, String(bad.status));
});

await step("MCP server in the catalog", async () => {
  await ws("integrations"); await wait(300);
  check("'This app for agents' sits on top of the list", (await page.locator(".int-list .nav-row").first().getAttribute("data-conn")) === "app-mcp");
  await page.click(".int-list button:has-text('Add integration')"); await wait(300);
  check("MCP server card", await page.isVisible(".int-card[data-provider='mcp']"));
  await page.click(".int-card[data-provider='mcp'] button"); await wait(400);
  check("named MCP server", (await page.inputValue("input[aria-label='Connection name']")) === "MCP server");
  await page.fill("input[aria-label='Connection name']", "Tracker");
  await page.fill("input[aria-label='MCP server URL']", `http://127.0.0.1:${TRACKER}/mcp`); await wait(250);
  check("says calls go through Connect", ((await page.locator(".int-detail").textContent()) ?? "").includes("through your Connect server"));
});

await step("token sign-in + tools", async () => {
  await page.locator(".int-detail .seg__opt", { hasText: /^Token$/ }).click(); await wait(250);
  await page.fill("input[aria-label='Tracker Token']", "wrong"); await wait(400);
  await page.click("button:has-text('Load tools')"); await wait(1200);
  check("a wrong token is explained", ((await page.locator(".int-detail .int-err").first().textContent()) ?? "").includes("refused"), await page.locator(".int-detail .int-err").first().textContent().catch(() => ""));
  await page.fill("input[aria-label='Tracker Token']", "trk-token"); await wait(400);
  await page.click(".int-detail button:has-text('Load tools')"); await wait(1500);
  const names = await page.locator(".mcp-tool").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool")));
  check("tools load through the proxy", names.join("|") === "create_issue|search_issues|delete_all", names.join("|"));
  check("reads / changes / deletes badges", (await page.locator(".mcp-tool[data-tool='delete_all'] .mcp-badge--bad").count()) === 1 && (await page.locator(".mcp-tool[data-tool='search_issues'] .int-badge").textContent()) === "Reads" && (await page.locator(".mcp-tool[data-tool='create_issue'] .mcp-badge--write").count()) === 1);
  const p = await proj();
  const c = p.integrations.find((x) => x.name === "Tracker");
  check("tools + params saved in the project", c.mcp.tools[0].params[0].key === "title" && c.mcp.tools[0].params[0].required && c.mcp.server.name === "tracker");
  check("the token is not in the project", !JSON.stringify(p).includes("trk-token"));
  check("row status counts tools", ((await page.locator(`.nav-row[data-conn='${c.id}'] .nav-row__sub`).textContent()) ?? "").startsWith("3 tools"));
  await page.click(".mcp-tool[data-tool='create_issue']"); await wait(300);
  check("Run waits for required inputs", await page.isDisabled("button:has-text('Run tool')"));
  await page.fill("input[aria-label='Tool input title']", "Oven too hot");
  await page.fill("input[aria-label='Tool input priority']", "2"); await wait(150);
  await page.click("button:has-text('Run tool')"); await wait(1200);
  check("tool runs for real", ((await page.locator(".int-json").last().textContent()) ?? "").includes('"id": "ISS-1"'), await page.locator(".int-json").last().textContent().catch(() => ""));
  check("inputs typed by the schema", log[0]?.[1]?.priority === 2 && log[0]?.[1]?.title === "Oven too hot", JSON.stringify(log[0]));
  await page.screenshot({ path: join(shots, "mcp-tracker.png") });
});

await step("Use MCP tool step + Preview", async () => {
  const p = await proj();
  const c = p.integrations.find((x) => x.name === "Tracker");
  await page.evaluate(({ conn }) => {
    const st = window.__nbStudio.getState();
    st.commit((p) => {
      const state = [...p.logic.state, { key: "issueId", type: "string", initial: "" }, { key: "found", type: "list", initial: [], item: "object", fields: [{ key: "title", type: "string" }] }];
      const file = { id: "act_file", name: "File issue", steps: [{ kind: "mcpTool", connection: conn, tool: "create_issue", args: [{ key: "title", value: "'Bread is stale'" }], map: [{ path: "id", key: "issueId" }] }] };
      const find = { id: "act_find", name: "Find", steps: [{ kind: "mcpTool", connection: conn, tool: "search_issues", args: [{ key: "query", value: "'flour'" }], map: [{ path: "issues", key: "found" }] }] };
      const root = p.pages[0].root;
      const kids = [
        { id: "file_btn", type: "element.button", props: { label: "File issue", onClick: "act_file" } },
        { id: "issue_txt", type: "element.text", props: { text: "" }, bind: { text: "state.issueId" } },
        { id: "find_btn", type: "element.button", props: { label: "Find issues", onClick: "act_find" } },
        { id: "found_list", type: "layout.repeat", props: {}, bind: { source: "state.found" }, children: [{ id: "found_t", type: "element.text", props: { text: "" }, bind: { text: "item.title" } }] },
      ];
      return { ...p, logic: { ...p.logic, state, actions: [...p.logic.actions, file, find] }, pages: [{ ...p.pages[0], root: { ...root, children: [...(root.children ?? []), ...kids] } }, ...p.pages.slice(1)] };
    });
  }, { conn: c.id });
  await ws("logic"); await wait(300);
  await page.evaluate(() => window.__nbStudio.getState().setLogicSel("act_file")); await wait(400);
  check("step shows server + tool", (await page.inputValue("select[aria-label='MCP server']")) === c.id && (await page.inputValue("select[aria-label='MCP tool']")) === "create_issue");
  check("inputs from the tool's schema", (await page.inputValue("input[aria-label='Tool input title']")) === "'Bread is stale'" && (await page.locator("input[aria-label='Tool input priority']").count()) === 1);
  check("result mapping row", (await page.inputValue("input[aria-label='Result path 1']")) === "id");
  await page.screenshot({ path: join(shots, "mcp-step.png") });
  await ws("design"); await wait(300);
  await preview(true);
  await f.locator("button", { hasText: "File issue" }).click(); await wait(1200);
  check("Preview runs the tool + saves the id", (await f.locator("text=/^ISS-\\d+$/").count()) === 1);
  await f.locator("button", { hasText: "Find issues" }).click(); await wait(1200);
  check("text results parsed as JSON into a list", (await f.locator("text=flour is stale").count()) === 1 && (await f.locator("text=flour ran out").count()) === 1);
  await preview(false);
  const issues = await page.evaluate(() => window.__nbStudio.getState().issues?.map?.((i) => i.message) ?? []);
  check("no issues for valid steps", !issues.some((m) => /MCP|tool/.test(m)), issues.join("|"));
});

await step("OAuth: find the server's sign-in, register, connect", async () => {
  await ws("integrations"); await wait(300);
  await page.click(".int-list button:has-text('Add integration')"); await wait(300);
  await page.click(".int-card[data-provider='mcp'] button"); await wait(400);
  await page.fill("input[aria-label='Connection name']", "Notes");
  await page.fill("input[aria-label='MCP server URL']", `http://127.0.0.1:${NOTES}/mcp`); await wait(250);
  await page.locator(".int-detail .seg__opt", { hasText: /^OAuth$/ }).click(); await wait(250);
  await page.click("button:has-text('Find sign-in')"); await wait(1500);
  check("discovery fills the OAuth app", (await page.inputValue("input[aria-label='Client ID']")) === "dyn-client-1" && (await page.inputValue("input[aria-label='Token URL']")).endsWith("/auth/token") && (await page.inputValue("input[aria-label='Scopes']")) === "notes.read", await page.inputValue("input[aria-label='Client ID']"));
  check("Wren registered as a public PKCE client", regs[0]?.client_name === "Wren" && regs[0]?.token_endpoint_auth_method === "none" && regs[0]?.redirect_uris?.includes(`http://localhost:${STUDIO}/`), JSON.stringify(regs[0]));
  const btn = page.locator(".int-detail button:has-text('Connect')").first();
  const [popup] = await Promise.all([page.waitForEvent("popup"), btn.click()]);
  await popup.waitForEvent("close", { timeout: 8000 }).catch(() => {});
  check("signed in through the popup", await until(async () => (await page.locator(".int-ok").count()) > 0));
  await page.click(".int-detail button:has-text('Load tools')"); await wait(1500);
  check("OAuth server's tools load", (await page.locator(".mcp-tool[data-tool='list_notes']").count()) === 1, await page.locator(".int-detail .int-err").first().textContent().catch(() => ""));
  const p = await proj();
  check("access token not in the project", !JSON.stringify(p).includes("oauth-access"));
});

await step("This app for agents", async () => {
  await page.click(".nav-row[data-conn='app-mcp']"); await wait(300);
  check("off by default", ((await page.locator(".nav-row[data-conn='app-mcp'] .nav-row__sub").textContent()) ?? "") === "Off");
  await page.click("button[role=switch][aria-label='MCP server on']"); await wait(300);
  check("pages shared by default → list_pages", (await page.locator(".mcp-chip", { hasText: "list_pages" }).count()) === 1);
  check("token on by default", await page.locator(".int-detail .seg button[role=tab]", { hasText: "Token" }).getAttribute("aria-selected") === "true");
  const cfg = JSON.parse((await page.locator(".int-detail pre.int-json").textContent()) ?? "{}");
  const entry = Object.values(cfg.mcpServers ?? {})[0];
  check("agent config with /api/mcp + bearer", entry?.url === "https://<your-domain>/api/mcp" && entry?.headers?.Authorization === "Bearer <MCP_TOKEN>", JSON.stringify(cfg));
  await page.click(".int-detail .seg button[role=tab]:has-text('Anyone')"); await wait(200);
  check("token off drops the header", !((await page.locator(".int-detail pre.int-json").textContent()) ?? "").includes("Authorization"));
  await page.click(".int-detail .seg button[role=tab]:has-text('Token')"); await wait(200);
  check("status shows the tool count", ((await page.locator(".nav-row[data-conn='app-mcp'] .nav-row__sub").textContent()) ?? "").startsWith("MCP server · 1 tool"));
  const p = await proj();
  check("saved in the project", p.appMcp?.enabled === true && p.appMcp.pages === true);
  await page.screenshot({ path: join(shots, "app-mcp.png") });
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); trackerSrv.close(); notesSrv.close(); connect.kill();
process.exit(failed ? 1 : 0);
