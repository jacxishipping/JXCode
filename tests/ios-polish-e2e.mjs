// v2.7 iOS polish: large titles tuck into the bar on scroll, edge swipe goes back, friendly layer names,
// library filter as capsules, touch targets, Reduce Motion. Phone + desktop.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]); const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
let pass = 0, fail = 0; const check = (n, ok, d = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? ` :: ${d}` : ""}`); };
const step = async (n, f) => { try { await f(); } catch (e) { check(`${n} (step crashed)`, false, String(e.message).split("\n")[0]); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4533);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const open = async (vp, extra = {}) => {
  const ctx = await browser.newContext({ viewport: vp, ...extra });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto("http://localhost:4533/"); await pg.waitForTimeout(600);
  return { ctx, pg };
};
await step("phone", async () => {
  const { ctx, pg } = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await pg.click(".tpl--meridian"); await pg.waitForTimeout(1200);
  await pg.evaluate(() => window.__nbStudio.getState().setWorkspace("integrations")); await pg.waitForTimeout(600);
  const nav = pg.locator(".wpage__pane > .wpage__nav").first();
  check("large title shows, bar is clear at the top", (await nav.getAttribute("data-scrolled")) !== "1");
  await pg.evaluate(() => { const p = document.querySelector(".wpage__pane"); p.scrollTop = 400; p.dispatchEvent(new Event("scroll")); }); await pg.waitForTimeout(350);
  check("scrolled: the title moves into the bar", (await nav.getAttribute("data-scrolled")) === "1" && (await nav.getAttribute("data-title")) === "Integrations", `${await nav.getAttribute("data-scrolled")} ${await nav.getAttribute("data-title")}`);
  const after = await nav.evaluate((el) => getComputedStyle(el, "::after").opacity);
  check("small title is visible in the bar", Number(after) > 0.5, after);
  await pg.screenshot({ path: `${shots}/phone-title.png` });
  // edge swipe from the left edge → back to Design
  await pg.evaluate(async () => {
    const pane = document.querySelector(".wpage__pane");
    const mk = (x) => new Touch({ identifier: 1, target: pane, clientX: x, clientY: 400 });
    pane.dispatchEvent(new TouchEvent("touchstart", { touches: [mk(6)], changedTouches: [mk(6)], bubbles: true }));
    for (const x of [30, 80, 140, 200]) pane.dispatchEvent(new TouchEvent("touchmove", { touches: [mk(x)], changedTouches: [mk(x)], bubbles: true }));
    pane.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [mk(220)], bubbles: true }));
  });
  await pg.waitForTimeout(700);
  check("edge swipe goes back to Design", await pg.evaluate(() => window.__nbStudio.getState().workspace) === "design");
  // short swipe springs back
  await pg.evaluate(() => window.__nbStudio.getState().setWorkspace("data")); await pg.waitForTimeout(500);
  await pg.evaluate(async () => {
    const pane = document.querySelector(".wpage__pane");
    const mk = (x) => new Touch({ identifier: 2, target: pane, clientX: x, clientY: 400 });
    pane.dispatchEvent(new TouchEvent("touchstart", { touches: [mk(5)], changedTouches: [mk(5)], bubbles: true }));
    pane.dispatchEvent(new TouchEvent("touchmove", { touches: [mk(40)], changedTouches: [mk(40)], bubbles: true }));
    pane.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [mk(45)], bubbles: true }));
  });
  await pg.waitForTimeout(500);
  check("a short swipe springs back and stays", await pg.evaluate(() => window.__nbStudio.getState().workspace) === "data");
  // a swipe that doesn't start at the edge does nothing
  await pg.evaluate(async () => {
    const pane = document.querySelector(".wpage__pane");
    const mk = (x) => new Touch({ identifier: 3, target: pane, clientX: x, clientY: 400 });
    pane.dispatchEvent(new TouchEvent("touchstart", { touches: [mk(120)], changedTouches: [mk(120)], bubbles: true }));
    pane.dispatchEvent(new TouchEvent("touchmove", { touches: [mk(330)], changedTouches: [mk(330)], bubbles: true }));
    pane.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [mk(340)], bubbles: true }));
  });
  await pg.waitForTimeout(500);
  check("mid-screen swipes are left alone", await pg.evaluate(() => window.__nbStudio.getState().workspace) === "data");
  const close = await pg.evaluate(() => { window.__nbStudio.getState().setWorkspace("design"); window.__nbStudio.getState().setSheet("settings"); return new Promise((r) => setTimeout(() => { const b = document.querySelector(".sheet__close").getBoundingClientRect(); r(Math.round(b.width)); }, 500)); });
  check("sheet close button is finger-sized on touch", close >= 36, String(close));
  await ctx.close();
});
await step("desktop", async () => {
  const { ctx, pg } = await open({ width: 1440, height: 900 });
  await pg.click(".tpl--meridian"); await pg.waitForTimeout(1200);
  const chip = await pg.locator(".library > .seg--sm .seg__opt.is-on").first().evaluate((el) => ({ r: getComputedStyle(el).borderRadius, c: getComputedStyle(el).color }));
  check("library filter is capsule chips", parseFloat(chip.r) > 100 && chip.c === "rgb(255, 255, 255)", JSON.stringify(chip));
  await pg.evaluate(() => window.__nbStudio.getState().setLeftTab("layers")); await pg.waitForTimeout(400);
  const names = await pg.locator(".sidebar--left .layer__name").allTextContents();
  check("imported HTML layers read like words", names.some((n) => /^(Box|Text|Paragraph|Heading \d)/.test(n)) && !names.some((n) => /^<(div|span|p)>/.test(n)), names.slice(0, 12).join(" | "));
  const tip = await pg.locator(".sidebar--left .layer__name", { hasText: /^Text/ }).first().getAttribute("title");
  check("the raw tag is one hover away", /^<span>/.test(tip ?? ""), tip ?? "");
  await pg.evaluate(() => window.__nbStudio.getState().goHome()); await pg.waitForTimeout(500);
  const blank = await pg.locator(".tpl__blank").first().evaluate((el) => getComputedStyle(el).backgroundImage);
  check("blank template is a soft tint, not stripes", /radial-gradient/.test(blank) && !/repeating/.test(blank), blank.slice(0, 60));
  await pg.screenshot({ path: `${shots}/desktop-home.png` });
  await ctx.close();
});
await step("reduce motion", async () => {
  const { ctx, pg } = await open({ width: 1024, height: 768 }, { reducedMotion: "reduce" });
  const d = await pg.locator(".btn-ui").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  check("Reduce Motion turns transitions off", d.split(",").every((x) => parseFloat(x) < 0.01), d);
  await ctx.close();
});
check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${pass}/${pass + fail} passed`);
await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
