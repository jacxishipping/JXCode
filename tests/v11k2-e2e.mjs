// v1.1k-2 offline mode end to end on React Native (through the RN → DOM shim): a read falls back to its last good
// reply with the network cut, a form send waits in the outbox, and goes out on the next launch once it's back.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { offlineProject } from "./fixtures/v11k.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const dir = "/tmp/wren-rn-v11k2";
writeApp(compileReactNative(offlineProject()).files, dir);
const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" });
if (b.status) throw new Error(b.stderr);

const ctx = await browser.newContext({ viewport: { width: 402, height: 874 } });
let online = true;
const posts = [];
await ctx.route(/^https:\/\/(api|hooks)\.test\//, async (r) => {
  if (!online) return r.abort("internetdisconnected");
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type" } });
  if (r.request().method() === "POST") posts.push(`${r.request().url()} ${r.request().postData()}`);
  return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ dish: "Thali" }) });
});
await ctx.route(/^(?!file:|https:\/\/(api|hooks)\.test)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg'/>" }));
const page = await ctx.newPage(); page.setDefaultTimeout(4000); page.on("pageerror", (e) => errors.push(e.message));
const tap = async (l) => { await page.locator(`[role=button][aria-label="${l}"]`).first().click(); await page.waitForTimeout(400); };
const text = () => page.evaluate(() => [...document.querySelectorAll("span")].map((s) => s.textContent).find((t) => /^Dish:/.test(t ?? "")) ?? "");
const launch = async () => { await page.goto(`file://${dir}.html#/`); await page.reload(); await page.waitForTimeout(600); };

await step("remembered replies", async () => {
  await launch();
  await tap("Load");
  check("online: the reply fills the screen", (await text()).startsWith("Dish: Thali"), await text());
  online = false;
  await launch();
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (!/wren\.(offline|outbox)/.test(k)) localStorage.removeItem(k); });
  await launch();
  check("relaunched offline with fresh variables: starts empty", !(await text()).includes("Thali"), await text());
  await tap("Load");
  check("offline: the last good reply stands in (no error steps)", (await text()) === "Dish: Thali ", JSON.stringify(await text()));
  await tap("Order");
  check("offline writes still fail honestly", (await text()).includes("order failed"), await text());
});

await step("form outbox", async () => {
  await page.locator("input[aria-label=Message]").fill("Loved the thali");
  await tap("Send feedback"); await page.waitForTimeout(400);
  check("offline: the form says thanks (sent later)", (await page.locator("text=Thanks!").count()) >= 1);
  const box = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /wren\.outbox/.test(k)).map(([, v]) => v).join(""));
  check("…and waits in the outbox", /hooks\.test\/feedback/.test(box) && /Loved the thali/.test(box), box.slice(0, 160));
  await page.screenshot({ path: `${shots}/offline-thanks.png` });
  online = true;
  await launch(); await page.waitForTimeout(1800);
  check("back online: next launch sends it", posts.some((p) => p.startsWith("https://hooks.test/feedback") && p.includes("Loved the thali")), posts.join(" | "));
  const left = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /wren\.outbox/.test(k)).map(([, v]) => v).join(""));
  check("…and the outbox is empty", left === "[]" || left === "", left);
});

check("no app errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
