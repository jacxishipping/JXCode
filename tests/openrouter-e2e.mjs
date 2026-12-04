// v2.3b Wren Agent's OpenRouter sign-in through Wren Connect: OpenRouter → <connect>/agent/openrouter/<ticket>?code=…
// → the studio picks the code up (once) and swaps it for a key. OpenRouter itself is stood in for.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4491, CONNECT = 7931, BASE = `http://127.0.0.1:${CONNECT}`;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
rmSync("/tmp/wren-or-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], { cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"], env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-or-e2e" } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }
// Connect alone: code held once, bad tickets refused
{
  const t = "abcdefghijklmnop1234";
  const page = await fetch(`${BASE}/agent/openrouter/${t}?code=or_code_1`); const body = await page.text();
  check("Connect shows a done page", page.ok && body.includes("Signed in to OpenRouter"));
  const a = await fetch(`${BASE}/agent/openrouter/${t}/code`); const b = await fetch(`${BASE}/agent/openrouter/${t}/code`);
  check("code handed out once", a.ok && (await a.json()).code === "or_code_1" && b.status === 404);
  check("bad ticket ignored", (await fetch(`${BASE}/agent/openrouter/x/code`)).status !== 200);
}
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
let exchanged = null;
await ctx.route(/picsum|fonts\.googleapis|fonts\.gstatic|wren\.osian\.tech/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
await ctx.route(/openrouter\.ai\/auth\?/, (r) => { const u = new URL(r.request().url()); const cb = u.searchParams.get("callback_url"); check("callback has no query (OpenRouter adds ?code=)", !cb.includes("?") && cb.startsWith(`${BASE}/agent/openrouter/`), cb); return r.fulfill({ status: 302, headers: { location: `${cb}?code=granted_42` } }); });
await ctx.route(/openrouter\.ai\/api\/v1\/auth\/keys/, async (r) => { exchanged = JSON.parse(r.request().postData() || "{}"); return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ key: "sk-or-v1-test" }) }); });
await ctx.route(/openrouter\.ai\/api\/v1\/models/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ data: [{ id: "openrouter/auto" }] }) }));
const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(400);
await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
await page.reload(); await page.waitForTimeout(500);
await page.click(".tpl--meridian"); await page.waitForTimeout(1400);
await page.click(".tb-agent"); await page.waitForTimeout(500);
const pane = page.locator("[data-agent]");
const [popup] = await Promise.all([page.waitForEvent("popup"), pane.getByRole("button", { name: /Sign in with OpenRouter/ }).click()]);
await popup.waitForLoadState().catch(() => {});
const ok = await page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem("wren.agent") || "{}").provider; } catch { return false; } }, null, { timeout: 15000 }).then(() => true, () => false);
await page.waitForTimeout(800);
check("studio swapped the code for a key (with its PKCE verifier)", exchanged?.code === "granted_42" && typeof exchanged?.code_verifier === "string" && exchanged.code_verifier.length >= 43, JSON.stringify(exchanged));
const has = await page.evaluate(() => window.__wrenAgent?.getState?.().hasKey?.openrouter ?? null);
check("signed in: OpenRouter key saved", ok && has !== false, String(has));
await page.screenshot({ path: `${shots}/after.png` });
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
