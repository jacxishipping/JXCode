// v1.0d gallery: the home screen shows Blank + Meridian Studio only; Meridian opens with its 4 pages, renders
// on desktop / tablet / phone, plays its motion in Preview (word reveals, scene, page transition) without errors.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4211);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#8a8a86"/></svg>` : "/* font css */" }));
await page.goto("http://localhost:4211/"); await page.waitForTimeout(500);
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");

await step("gallery", async () => {
  check("gallery has exactly 2 tiles", (await page.locator(".templates .tpl").count()) === 2);
  check("Blank + Meridian tiles", await page.locator(".tpl--blank").isVisible() && await page.locator(".tpl--meridian").isVisible());
  check("no category chips with one template", (await page.locator(".cat-chips--home").count()) === 0);
  await page.screenshot({ path: join(shots, "m01-home.png") });
});

await step("open", async () => {
  await page.click(".tpl--meridian"); await wait(1200);
  check("canvas shows the hero headline", await f.locator("h1:has-text('age well')").first().isVisible());
  check("navbar has Work / Studio / Contact", (await f.locator("text=Studio").count()) > 0 && (await f.locator("text=Contact").count()) > 0);
  await page.screenshot({ path: join(shots, "m02-editor.png") });
});

await step("preview motion", async () => {
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(1400);
  check("headline split into words", (await f.locator("h1 .nb-w").count()) >= 3);
  await f.locator("body").evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2)); await wait(900);
  await page.screenshot({ path: join(shots, "m03-preview-mid.png") });
  await f.locator("text=See the work").first().click(); await wait(900);
  check("CTA navigates to Work", await f.locator("h1:has-text('Selected projects')").first().isVisible());
  await page.screenshot({ path: join(shots, "m04-preview-work.png") });
});

for (const [dev, w] of [["tablet", 820], ["phone", 390]]) await step(dev, async () => {
  await page.setViewportSize({ width: Math.max(w + 400, 900), height: 900 }); await wait(400);
  await page.screenshot({ path: join(shots, `m05-${dev}.png`) });
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
