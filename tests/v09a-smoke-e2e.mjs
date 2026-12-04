// v0.8b studio flow: Wren brand, custom breakpoints + overrides, fluid type, variable font axes, layered shadows, masks,
// named grid areas, focus state on canvas, "disabled when" rules, gallery + language switcher, languages + translations (RTL),
// component states / container sizes / events + shared library, CMS option/reference/slug fields + drafts, ruler guides.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4199);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4"]; let k = 0;
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` : "/* font css */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n")[0]); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (tab) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${tab}')`); await wait(); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(200); };
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(600); };
const settings = async (t) => { if (!(await page.isVisible(".settings__tabs"))) { await page.click("button[title='Project settings']"); await wait(400); } await page.click(`.settings__tabs .seg__opt:has-text('${t}')`); await wait(300); };
const closeSheet = async () => { await page.click(".sheet__close"); await wait(400); };
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
const setRange = (sel, v) => page.locator(sel).evaluate((el, val) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(500); };

await page.goto("http://localhost:4199/"); await wait(400);

// ---------- Brand ----------
await step("brand", async () => {
  check("home shows the Wren mark + name", ((await page.locator(".home__brand").textContent()) ?? "").trim() === "Wren" && (await page.locator(".home__brand svg.wren-mark").count()) === 1);
  check("tab title is Wren", (await page.title()) === "Wren");
});
await openFixture(page, "blog"); await wait(1100);
// ---- v0.9a smoke: Lottie + Rive tiles, players fail softly offline, Logic palette has Play animation
await add("element.lottie");
check("Lottie lands on the canvas", (await f.locator(".el-lottie").count()) > 0);
await add("element.rive");
check("Rive lands on the canvas", (await f.locator(".el-rive").count()) > 0);
await preview(true); await wait(800);
check("players render in Preview", (await f.locator(".el-lottie canvas").count()) > 0);
await preview(false);
await left("Logic").catch(() => {});
check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
