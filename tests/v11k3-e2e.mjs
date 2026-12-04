// v1.1k-3 push on React Native (through the RN → DOM shim): Enable push asks, gets the Expo token and registers it
// with the website's api/push (topics included); relaunches re-register quietly; tapping a push opens its page;
// Turn off push unregisters. "Ask on first open" apps without an EAS project register the raw APNs token.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { pushProject } from "./fixtures/v11k.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const build = (name, project) => {
  const dir = `/tmp/wren-rn-${name}`;
  writeApp(compileReactNative(project, undefined, { apiUrl: "https://api.test" }).files, dir);
  const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" });
  if (b.status) throw new Error(b.stderr);
  return `${dir}.html`;
};
const stepApp = build("v11k3", pushProject("react-native"));
const launchApp = build("v11k3b", pushProject("react-native", { launch: true }));

async function open(file, init) {
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 } });
  const posts = [];
  await ctx.route(/^https:\/\/api\.test\//, async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type, authorization" } });
    posts.push({ url: r.request().url(), body: JSON.parse(r.request().postData() || "{}") });
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true }) });
  });
  await ctx.route(/^(?!file:|https:\/\/api\.test)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg'/>" }));
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); page.setDefaultTimeout(4000); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`file://${file}#/`); await page.waitForTimeout(700);
  return { ctx, page, posts, device: () => page.evaluate(() => window.__device ?? []) };
}
const tap = async (page, l) => { await page.locator(`[role=button][aria-label="${l}"]`).first().click(); await page.waitForTimeout(500); };

await step("enable push from a button", async () => {
  const { ctx, page, posts, device } = await open(stepApp, () => { window.__easProject = "eas-123"; });
  check("asks nothing on open (Ask: with a step)", !(await device()).includes("ask:notifications") && posts.length === 0, JSON.stringify(await device()));
  await tap(page, "Get alerts");
  const d = await device();
  check("tap: asks, then gets the Expo token for the EAS project", d.includes("ask:notifications") && d.includes("expoToken:eas-123"), JSON.stringify(d));
  const reg = posts.find((p) => p.url === "https://api.test/api/push/register");
  check("…and registers it with the site's api/push", reg && reg.body.kind === "expo" && reg.body.token === "ExponentPushToken[shim-1]" && JSON.stringify(reg.body.topics) === '["deals"]', JSON.stringify(reg));
  check("…then the next step runs", (await page.locator("text=Alerts on").count()) >= 1);
  await page.screenshot({ path: `${shots}/push-on.png` });
  // Relaunch: already allowed, so it registers again without asking.
  posts.length = 0;
  await page.evaluate(() => { window.__device = []; });
  await page.reload(); await page.waitForTimeout(800);
  check("relaunch: registers again quietly (same topics)", posts.some((p) => p.url.endsWith("/api/push/register") && JSON.stringify(p.body.topics) === '["deals"]') && !(await device()).includes("ask:notifications"), JSON.stringify(posts) + JSON.stringify(await device()));
  // Tapping a notification opens its page.
  await page.evaluate(() => window.__tapPush({ url: "/news" }));
  await page.waitForTimeout(300);
  check("tapping a push opens its page", (await page.evaluate(() => window.__pushes ?? [])).includes("/news"), JSON.stringify(await page.evaluate(() => window.__pushes)));
  await page.evaluate(() => window.__router.push("/")); await page.waitForTimeout(300);
  posts.length = 0;
  await tap(page, "Stop alerts");
  check("Turn off push unregisters this phone", posts.some((p) => p.url.endsWith("/api/push/unregister") && p.body.token === "ExponentPushToken[shim-1]"), JSON.stringify(posts));
  check("…and the next step runs", (await page.locator("text=Alerts off").count()) >= 1);
  posts.length = 0;
  await page.reload(); await page.waitForTimeout(700);
  check("after turning off: relaunch doesn't register", posts.length === 0, JSON.stringify(posts));
  await ctx.close();
});

await step("permission said no", async () => {
  const { ctx, page, posts } = await open(stepApp, () => { window.__deny = true; window.__easProject = "eas-123"; });
  await tap(page, "Get alerts");
  check("denied: tells them how to turn it on, registers nothing", (await page.locator("text=Turn them on in Settings").count()) >= 1 && posts.length === 0, JSON.stringify(posts));
  check("…and the next step doesn't run", (await page.locator("text=Alerts on").count()) === 0);
  await ctx.close();
});

await step("ask on first open, no EAS project", async () => {
  const { ctx, posts, device } = await open(launchApp);
  const d = await device();
  check("first open: asks straight away", d.includes("ask:notifications"), JSON.stringify(d));
  const reg = posts.find((p) => p.url.endsWith("/api/push/register"));
  check("no EAS project: registers the raw APNs token + the auto topic", reg && reg.body.kind === "apns" && /^[0-9a-f]{32}$/.test(reg.body.token) && JSON.stringify(reg.body.topics) === '["news"]', JSON.stringify(reg));
  await ctx.close();
});

check("no app errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
