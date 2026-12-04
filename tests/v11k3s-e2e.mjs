// v1.1k-3 studio: Settings → Push notifications (switch, ask, topics), the export's push keys, and Send a push
// through the published site (Wren Hosting + its api/push/send are faked here).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4293);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sends = [], mints = [];
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST, OPTIONS" };
await ctx.route(/^https:\/\/connect\.test\//, async (r) => {
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  const u = new URL(r.request().url());
  if (u.pathname === "/host/sites") return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ sites: [{ url: "https://bake.wren.test", live: "dep1", primary: null }] }) });
  if (u.pathname === "/push/keys") { mints.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({ status: 201, contentType: "application/json", headers: cors, body: JSON.stringify({ key: "wp_AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB" }) }); }
  return r.fulfill({ status: 404, headers: cors, body: "{}" });
});
await ctx.route(/^https:\/\/bake\.wren\.test\//, async (r) => {
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  sends.push({ url: r.request().url(), auth: r.request().headers()["authorization"], body: JSON.parse(r.request().postData() || "{}") });
  return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ ok: true, devices: 4, sent: 3, failed: 0, removed: 1, errors: [] }) });
});
const wait = (ms = 300) => page.waitForTimeout(ms);
const st = (fn, a) => page.evaluate(fn, a);
const push = () => st(() => window.__nbStudio.getState().project.push ?? null);

await page.goto("http://localhost:4293/"); await wait(400);
await page.evaluate(() => { localStorage.removeItem("nb.prefs.v1"); localStorage.setItem("nb.account", JSON.stringify({ session: "sess-1", base: "https://connect.test", user: { id: "u1", email: "d@test", name: "D", picture: "" } })); });
await page.reload(); await wait(500);
await page.click(".tpl--meridian"); await wait(1400);

await step("settings panel", async () => {
  await st(() => window.__nbStudio.getState().setSheet("settings")); await wait(400);
  check("Push notifications group, off by default", (await page.locator(".settings button[role=switch][aria-label='Push notifications']").getAttribute("aria-checked")) === "false");
  check("no topics / Send a push while off", (await page.locator(".settings :text('Send a push')").count()) === 0);
  await page.click(".settings button[role=switch][aria-label='Push notifications']"); await wait(800);
  let p = await push();
  check("switch turns push on", p?.enabled === true);
  check("…and makes the Web Push key (public half in the project)", /^[A-Za-z0-9_-]{80,90}$/.test(p?.webKey ?? ""), p?.webKey);
  await page.locator(".settings .seg__opt:has-text('On first open')").click(); await wait(300);
  check("phones can ask on first open", (await push()).askAt === "launch");
  await page.locator("input[aria-label='New topic']").fill("Weekly deals"); await page.click(".settings button:has-text('Add')"); await wait(300);
  await page.click(".settings button[role=switch][aria-label='Weekly deals: everyone joins']"); await wait(300);
  p = await push();
  check("add a topic + make it automatic", p.topics.length === 1 && p.topics[0].id === "weekly-deals" && p.topics[0].auto === true, JSON.stringify(p.topics));
  await page.screenshot({ path: `${shots}/push-settings.png`, fullPage: false });
});

let admin = "";
await step("export keys", async () => {
  const env = await st(() => window.__wrenBuildExport(window.__nbStudio.getState().project));
  admin = /PUSH_ADMIN_TOKEN=(\S+)/.exec(env)?.[1] ?? "";
  check("export: PUSH_ADMIN_TOKEN in .env.local", admin.length >= 40, env.slice(0, 300));
  check("export: VAPID_PRIVATE_KEY in .env.local", /VAPID_PRIVATE_KEY=[A-Za-z0-9_-]{43}\b/.test(env));
  check("export: push key minted on the account's Connect server", /WREN_PUSH_KEY=wp_A{16}\.B{36}/.test(env) && mints.length === 1 && mints[0].project, JSON.stringify(mints));
  check("export: WREN_CONNECT_URL points at it", /WREN_CONNECT_URL=https:\/\/connect\.test/.test(env));
  const env2 = await st(() => window.__wrenBuildExport(window.__nbStudio.getState().project));
  check("second export: same keys, no new mint", env2.includes(`PUSH_ADMIN_TOKEN=${admin}`) && mints.length === 1);
});

await step("send a push", async () => {
  await page.locator("input[aria-label='Push title']").fill("Fresh bread");
  await page.locator("textarea[aria-label='Push text']").fill("Out of the oven now");
  await page.locator("input[aria-label='Push link']").fill("javascript:alert(1)"); await wait(200);
  check("bad links are caught before sending", (await page.locator(".settings button:has-text('Send push')").isDisabled()) && (await page.locator(".settings :text('Links are a page')").count()) >= 1);
  await page.locator("input[aria-label='Push link']").fill("/work");
  await page.locator("select[aria-label='Send to']").selectOption("weekly-deals");
  await page.click(".settings button:has-text('Send push')"); await wait(800);
  const s = sends[0];
  check("sends to the live site's api/push/send", s?.url === "https://bake.wren.test/api/push/send", JSON.stringify(s));
  check("…with the admin token", s?.auth === `Bearer ${admin}`);
  check("…and the message", JSON.stringify(s?.body) === JSON.stringify({ title: "Fresh bread", body: "Out of the oven now", url: "/work", topic: "weekly-deals" }), JSON.stringify(s?.body));
  check("shows how it went", (await page.locator(".settings [role=status]").textContent())?.includes("Sent to 3 of 4 devices (1 gone, removed)"));
  await page.screenshot({ path: `${shots}/push-sent.png` });
});

await step("logic steps", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await wait(200);
  const ok = await st(() => { const s = window.__nbStudio.getState(); const r = s.commit((p) => ({ ...p, logic: { ...p.logic, actions: [...p.logic.actions, { id: "act_push", name: "Get alerts", steps: [{ kind: "enablePush", topics: "weekly-deals" }] }] } })); return r; });
  check("an Enable push action saves", ok === true);
});

check("no studio errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
