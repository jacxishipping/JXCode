// v2.5h: providers that send Cross-Origin-Opener-Policy (Square, …) cut the popup's link to Wren.
// The callback page must still hand the code back (BroadcastChannel + storage) on Wren's own origin,
// and only show the paste-the-code fallback for studios on another origin.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const CONNECT = 7951, MOCK = 7952;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://localhost:${MOCK}`;
const mock = http.createServer((req, res) => {
  const u = new URL(req.url ?? "/", M);
  if (u.pathname === "/sq/authorize") { // COOP page, then on to the callback (like Square's consent screen)
    const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "sq0cgp-test"); b.searchParams.set("state", u.searchParams.get("state"));
    res.writeHead(200, { "Content-Type": "text/html", "Cross-Origin-Opener-Policy": "same-origin" });
    return res.end(`<a id="ok" href="${b}">Allow</a>`);
  }
  res.writeHead(404); res.end();
}).listen(MOCK, "127.0.0.1");
rmSync("/tmp/wren-coop-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-coop-e2e",
    WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/sq/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/sq/token` },
});
let err = ""; connect.stderr.on("data", (d) => (err += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 50)); }
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext();
const wren = await ctx.newPage();
await wren.goto(`${BASE}/privacy`);
await wren.evaluate(() => { window.got = []; const bc = new BroadcastChannel("wren-oauth"); bc.onmessage = (e) => window.got.push(["bc", e.data]); addEventListener("storage", (e) => { if (e.key === "wren-oauth" && e.newValue) window.got.push(["ls", JSON.parse(e.newValue)]); }); });
const run = async (origin, state) => {
  const [pop] = await Promise.all([wren.waitForEvent("popup"), wren.evaluate(([u]) => { window.pop = window.open(u, "_blank", "width=520,height=700"); }, [`${BASE}/oauth/start?provider=google&state=${state}&challenge=${"c".repeat(43)}&origin=${encodeURIComponent(origin)}&scope=openid`])]);
  await pop.waitForLoadState("load"); if (!(await pop.locator("#ok").count())) console.log("POPUP", pop.url(), (await pop.content()).slice(0, 400));
  await pop.waitForSelector("#ok", { timeout: 5000 }); await pop.click("#ok"); await pop.waitForLoadState("load"); await pop.waitForTimeout(300);
  const text = pop.isClosed() ? "(closed)" : await pop.locator("body").innerText().catch(() => "(closed)");
  return { pop, text, severed: await wren.evaluate(() => window.pop.closed) };
};
const a = await run(BASE, "s".repeat(24));
check("COOP page cut the popup off from Wren (looks closed)", a.severed);
await wren.waitForTimeout(400);
const got = await wren.evaluate(() => window.got);
check("same origin: code came back over BroadcastChannel", got.some(([k, d]) => k === "bc" && d.state === "s".repeat(24) && d.code === "sq0cgp-test"), JSON.stringify(got));
check("same origin: code came back over storage too", got.some(([k, d]) => k === "ls" && d.code === "sq0cgp-test"));
check("same origin: no paste-the-code box", !/Paste this code/.test(a.text), a.text);
if (!a.pop.isClosed()) await a.pop.close();
const b = await run("http://localhost:5173", "t".repeat(24));
check("other origin: falls back to paste-the-code", /Paste this code/.test(b.text) && b.text.includes("t".repeat(24) + ".sq0cgp-test"), b.text);
await browser.close(); connect.kill(); mock.close();
const ok = results.every(Boolean); console.log(`${results.filter(Boolean).length}/${results.length} passed`); if (!ok && err) console.log(err.slice(-800)); process.exit(ok ? 0 : 1);
