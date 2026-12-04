// v2.5c an agent signs in to a shared project with OAuth 2.1 (like Claude Code does): 401 → discovery → registration →
// the sign-in page → Wren asks "Allow?" in the studio → one tap → code → token → the agent builds; Revoke ends it.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const CONNECT = 7861, STUDIO = 4761, CB = 4762;
const BASE = `http://127.0.0.1:${CONNECT}`;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
let gotCallback = null;
const cb = http.createServer((q, r) => { gotCallback = new URL(q.url, `http://127.0.0.1:${CB}`); r.writeHead(200, { "content-type": "text/html" }); r.end("<p>Signed in. You can close this.</p>"); }).listen(CB);
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", DATA_DIR: mkdtempSync(join(tmpdir(), "mcpauth-")) },
});
let clog = ""; connect.stderr.on("data", (d) => { clog += d; });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };
await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.click(".tpl--blank"); await wait(1200);
let mcpUrl = "", token = "";

await step("share through Connect: sign-in configs", async () => {
  await page.click(".seg__opt[title^='Agents']"); await wait(400);
  await page.fill("input[aria-label='Connect server address']", BASE);
  await page.click(".agents-check button"); await wait(500);
  await page.click("button[role=switch][aria-label='Share with agents']");
  check("live", await until(async () => (await page.getAttribute("[data-status]", "data-status")) === "live"));
  await page.locator(".agents-tabs .seg__opt", { hasText: /^Claude Code$/ }).click(); await wait(150);
  const cc = (await page.textContent(".agents-snippet")) ?? "";
  mcpUrl = /(http\S+\/mcp\/\S+)/.exec(cc)?.[1] ?? "";
  check("Claude Code command has no key", /^claude mcp add --transport http wren http\S+$/.test(cc), cc);
  check("Signed-in agents section shows", await page.isVisible("text=Signed-in agents"));
});

const pk = (() => { const v = randomBytes(32).toString("base64url"); return { v, c: createHash("sha256").update(v).digest("base64url") }; })();
let authorizeUrl = "", reg = null, as = null;
await step("the agent discovers Wren's sign-in", async () => {
  const r = await fetch(mcpUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "2" } } }) });
  check("401 without a token", r.status === 401);
  const meta = /resource_metadata="([^"]+)"/.exec(r.headers.get("www-authenticate") ?? "")?.[1];
  const prm = await (await fetch(meta)).json();
  check("protected resource names this project + the server", prm.resource === mcpUrl && prm.authorization_servers[0] === BASE, JSON.stringify(prm));
  as = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
  check("server metadata: PKCE S256 + registration", as.code_challenge_methods_supported.includes("S256") && !!as.registration_endpoint);
  reg = await (await fetch(as.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude Code", redirect_uris: [`http://127.0.0.1/callback`], token_endpoint_auth_method: "none" }) })).json();
  check("registered", /^wc_/.test(reg.client_id), JSON.stringify(reg));
  const u = new URL(as.authorization_endpoint);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: `http://127.0.0.1:${CB}/callback`, code_challenge: pk.c, code_challenge_method: "S256", state: "xyz", resource: mcpUrl, scope: "wren:project" })) u.searchParams.set(k, v);
  authorizeUrl = u.toString();
});

await step("Wren asks, you tap Allow, the agent gets a token", async () => {
  const signin = await ctx.newPage();
  await signin.goto(authorizeUrl); await signin.waitForTimeout(300);
  check("sign-in page says to allow in Wren", /Allow Claude Code\?/.test((await signin.textContent("h1")) ?? "") && /tap Allow there/.test((await signin.textContent("#msg")) ?? ""), await signin.textContent("main"));
  await signin.screenshot({ path: `${shots}/signin-page.png` });
  check("the studio shows the alert", await until(async () => (await page.locator(".ask-alert").count()) === 1), "no alert");
  check("alert names the agent + project", /Allow “Claude Code” to work on/.test((await page.textContent(".ask-alert__title")) ?? ""), await page.textContent(".ask-alert__title"));
  await page.screenshot({ path: `${shots}/ask-alert.png` });
  await page.click(".ask-alert__btn--main");
  check("alert closes", await until(async () => (await page.locator(".ask-alert").count()) === 0));
  for (let i = 0; i < 60 && !gotCallback; i++) await signin.waitForTimeout(100);
  check("the sign-in page went back to the agent with a code", gotCallback?.searchParams.get("state") === "xyz" && /^wco_/.test(gotCallback?.searchParams.get("code") ?? ""), gotCallback?.toString());
  const t = await (await fetch(as.token_endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: gotCallback.searchParams.get("code"), client_id: reg.client_id, redirect_uri: `http://127.0.0.1:${CB}/callback`, code_verifier: pk.v, resource: mcpUrl }) })).json();
  token = t.access_token;
  check("access + refresh tokens", /^wat_/.test(t.access_token) && /^wrt_/.test(t.refresh_token), JSON.stringify(t).slice(0, 120));
  await signin.close();
});

await step("the signed-in agent builds", async () => {
  const tr = httpTransport(mcpUrl, { token });
  const client = new McpClient((m) => tr.send(m), { name: "claude-code", version: "2", capabilities: {} });
  tr.onMessage((m) => void client.receive(m));
  const init = await client.initialize();
  check("reaches the studio's MCP server", init.serverInfo?.name === "wren");
  const r = await client.callTool("add_page", { name: "Signed In" });
  check("add_page works", !r.isError, r.content?.[0]?.text);
  check("the project has it", (await page.evaluate(() => window.__nbStudio.getState().project.pages.map((p) => p.route))).includes("/signed-in"));
  check("listed under Signed-in agents", await until(async () => ((await page.textContent(".agents")) ?? "").includes("Claude Code") && (await page.locator("button", { hasText: /^Revoke$/ }).count()) === 1, 6000));
  await page.locator("button", { hasText: /^Revoke$/ }).click(); await wait(600);
  const after = await fetch(mcpUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }) });
  check("Revoke ends it (401)", after.status === 401, String(after.status));
});

await step("Don't Allow sends it back with access_denied", async () => {
  gotCallback = null;
  const u = new URL(authorizeUrl); u.searchParams.set("state", "no");
  const signin = await ctx.newPage(); await signin.goto(u.toString());
  check("asked again", await until(async () => (await page.locator(".ask-alert").count()) === 1));
  await page.click(".ask-alert__btn:not(.ask-alert__btn--main)");
  for (let i = 0; i < 60 && !gotCallback; i++) await signin.waitForTimeout(100);
  check("access_denied", gotCallback?.searchParams.get("error") === "access_denied" && gotCallback?.searchParams.get("state") === "no", gotCallback?.toString());
  await signin.close();
});

await step("phone: the alert fits", async () => {
  await page.setViewportSize({ width: 360, height: 740 }); await wait(300);
  gotCallback = null;
  const signin = await ctx.newPage(); await signin.goto(authorizeUrl);
  await until(async () => (await page.locator(".ask-alert").count()) === 1);
  const box = await page.locator(".ask-alert").boundingBox();
  check("inside the screen", box && box.x >= 0 && box.x + box.width <= 360 && box.height < 400, JSON.stringify(box));
  await page.screenshot({ path: `${shots}/ask-phone.png` });
  await page.click(".ask-alert__btn:not(.ask-alert__btn--main)"); await signin.close();
});

check("no page errors", !errors.length, errors.join(" | "));
await browser.close(); server.close(); cb.close(); connect.kill();
const pass = results.filter(Boolean).length;
console.log(`${pass}/${results.length} passed`);
if (pass !== results.length) console.log(clog.slice(-800));
process.exit(pass === results.length ? 0 : 1);
