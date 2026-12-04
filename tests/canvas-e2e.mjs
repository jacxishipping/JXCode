// v0.5 canvas power: multi-select, group, resize handles, absolute drag + snapping, nudge, align, Alt measure, zoom, lock, search, style copy/paste.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4186);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#8E7CF0"/></svg>` }));
await page.goto("http://localhost:4186/"); await page.waitForTimeout(300);
await page.click(".tpl--blank"); await page.waitForTimeout(700);
if (await page.isVisible("text=Create project")) { await page.click("text=Create project"); await page.waitForTimeout(700); }
const f = page.frameLocator("iframe[title=Canvas]");
await page.click(".lib-tile[data-type='layout.section']"); await page.waitForTimeout(300);
const heading = f.locator(".l-section .el-heading").first();
const text = f.locator(".l-section .el-text").first();
await heading.click(); await page.waitForTimeout(100);
await text.click({ modifiers: ["Shift"] }); await page.waitForTimeout(200);
check("shift-click multi-selects", await page.isVisible(".multi-bar:has-text('2 layers selected')") && (await f.locator(".nb-multi").count()) === 1);
await page.keyboard.press("Control+g"); await page.waitForTimeout(250);
check("Ctrl+G groups the selection", (await page.locator(".insp-name").inputValue()) === "Stack" && (await f.locator(".l-section .l-stack .el-heading").count()) === 1);
await page.keyboard.press("Control+z"); await page.waitForTimeout(250);
// image + resize handles
await heading.click(); await page.waitForTimeout(100);
await page.click(".lib-tile[data-type='element.image']"); await page.waitForTimeout(400);
const img = f.locator(".l-section .el-image").first();
check("handles show on the selection", (await f.locator("#nb-handles").evaluate((el) => getComputedStyle(el).display)) === "block");
const w0 = await img.evaluate((el) => el.getBoundingClientRect().width);
const h0 = await img.evaluate((el) => el.getBoundingClientRect().height);
const se = await f.locator("#nb-handles .h[data-d=se]").boundingBox();
await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
await page.mouse.down();
await page.mouse.move(se.x - 120, se.y - 40, { steps: 6 });
const badge = await f.locator("#nb-size").textContent();
await page.mouse.up(); await page.waitForTimeout(300);
const w1 = await img.evaluate((el) => el.getBoundingClientRect().width);
const h1 = await img.evaluate((el) => el.getBoundingClientRect().height);
check("corner handle resizes width + height", w1 < w0 - 20 && h1 < h0 - 10, `${Math.round(w0)}x${Math.round(h0)} -> ${Math.round(w1)}x${Math.round(h1)} (badge ${badge})`);
check("resize writes a fixed width in the inspector", await page.isVisible(".row:has(.srow-label:has-text('Width')) .seg__opt.is-on:has-text('Fixed'), .row:has(.srow-label:has-text('Width')) [aria-checked=true]:has-text('Fixed')") || /width:\d+px/.test(await f.locator("#nb-node-css").evaluate((el) => el.textContent)));
await page.screenshot({ path: join(shots, "canvas-01-resize.png") });
// absolute + drag + snapping
await text.click(); await page.waitForTimeout(150);
await page.click(".insp-tabs .seg__opt:has-text('Style')"); await page.waitForTimeout(150);
await page.locator(".row:has(.srow-label:has-text('Type')) .seg__opt:has-text('Absolute')").first().click(); await page.waitForTimeout(300);
const tb = await text.boundingBox();
await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
await page.mouse.down();
await page.mouse.move(tb.x + tb.width / 2 + 90, tb.y + tb.height / 2 + 30, { steps: 8 });
await page.mouse.up(); await page.waitForTimeout(300);
const css1 = await f.locator("#nb-node-css").evaluate((el) => el.textContent);
check("dragging an absolute layer sets left/top", /position:absolute[^}]*top:\d+px[^}]*left:\d+px|left:\d+px[^}]*top:\d+px/.test(css1));
const left1 = await text.evaluate((el) => el.offsetLeft);
// drag back towards the parent's left edge: should snap to 0
const tb2 = await text.boundingBox();
const scale = await page.evaluate(() => { const fr = document.querySelector("iframe[title=Canvas]"); return fr.getBoundingClientRect().width / fr.contentWindow.innerWidth; });
await page.mouse.move(tb2.x + 5, tb2.y + 5);
await page.mouse.down();
await page.mouse.move(tb2.x + 5 - (left1 - 3) * scale, tb2.y + 5, { steps: 8 });
const guides = await f.locator("#nb-guides i").count();
await page.mouse.up(); await page.waitForTimeout(300);
check("snaps to the parent edge with a smart guide", (await text.evaluate((el) => el.offsetLeft)) === 0 && guides > 0, `left=${await text.evaluate((el) => el.offsetLeft)} guides=${guides}`);
await page.keyboard.press("Shift+ArrowRight"); await page.waitForTimeout(250);
check("Shift+Arrow nudges 10px", (await text.evaluate((el) => el.offsetLeft)) === 10);
await page.click(".align-row button[title='Align center']"); await page.waitForTimeout(300);
const centered = await text.evaluate((el) => Math.abs(el.offsetLeft - (el.offsetParent.clientWidth - el.offsetWidth) / 2) <= 1);
check("align center in parent", centered);
await page.screenshot({ path: join(shots, "canvas-02-absolute.png") });
// Alt measure
await page.keyboard.down("Alt");
const hb = await heading.boundingBox();
await page.mouse.move(hb.x + 10, hb.y + hb.height / 2);
await page.mouse.move(hb.x + 20, hb.y + hb.height / 2);
await page.waitForTimeout(150);
check("Alt + hover measures distances", (await f.locator("#nb-measure b").count()) > 0);
await page.screenshot({ path: join(shots, "canvas-03-measure.png") });
await page.keyboard.up("Alt");
// style copy/paste
await page.keyboard.press("Control+Alt+c"); await page.waitForTimeout(150);
await heading.click(); await page.waitForTimeout(150);
await page.keyboard.press("Control+Alt+v"); await page.waitForTimeout(250);
check("paste style copies the look", (await heading.evaluate((el) => getComputedStyle(el).position)) === "absolute");
await page.keyboard.press("Control+z"); await page.waitForTimeout(250);
// lock
await heading.click(); await page.waitForTimeout(100);
await page.keyboard.press("Control+Shift+l"); await page.waitForTimeout(250);
await heading.click(); await page.waitForTimeout(200);
check("locked layer clicks through to its parent", (await page.locator(".insp-name").inputValue()) === "Section");
// zoom
await page.click(".zoom-pill button[aria-label='Zoom in']"); await page.waitForTimeout(400);
const lvl = await page.locator(".zoom-pill__level").textContent();
check("zoom in", /%$/.test(lvl) && (await page.locator(".canvas--zoomed").count()) === 1, lvl);
await page.screenshot({ path: join(shots, "canvas-04-zoom.png") });
await page.click(".zoom-pill__level"); await page.waitForTimeout(300);
check("tap level returns to fit", (await page.locator(".zoom-pill__level").textContent()) === "Fit");
// layer search
await page.click(".sidebar--left .seg__opt:has-text('Layers')"); await page.waitForTimeout(150);
await page.fill("input[aria-label='Find layers']", "image"); await page.waitForTimeout(150);
check("layer search finds layers", (await page.locator(".layers .layer").count()) === 1);
await page.fill("input[aria-label='Find layers']", ""); await page.waitForTimeout(100);
check("lock shows in layers", (await page.locator(".layer.is-locked").count()) === 1);
// slash + select all + bulk delete
await f.locator(".el-image").click(); await page.waitForTimeout(100);
await page.keyboard.press("/"); await page.waitForTimeout(250);
check("/ opens quick insert", (await page.locator("input[aria-label='Search commands']").inputValue()) === "add ");
await page.keyboard.press("Escape"); await page.waitForTimeout(150);
await f.locator(".el-image").click(); await page.waitForTimeout(100);
await page.keyboard.press("Control+a"); await page.waitForTimeout(200);
const n = Number((await page.locator(".multi-bar__head strong").textContent()).split(" ")[0]);
check("Ctrl+A selects all siblings (skips locked)", n === 2, String(n));
await page.keyboard.press("Delete"); await page.waitForTimeout(250);
check("bulk delete", (await f.locator(".l-section .el-image, .l-section .el-text").count()) === 0 && (await f.locator(".l-section .el-heading").count()) === 1);
// find + replace
await page.keyboard.press("Control+Shift+f"); await page.waitForTimeout(300);
await page.fill("input[aria-label='Find text']", "new section"); await page.waitForTimeout(200);
check("find lists matches across pages", (await page.locator(".find__hit").count()) === 1);
await page.fill("input[aria-label='Replace with']", "Hello world"); await page.click(".find button:has-text('Replace in')"); await page.waitForTimeout(300);
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
check("replace updates the canvas", (await f.locator(".el-heading").first().textContent()) === "Hello world");
// breakpoints side by side
await page.click(".topbar__center .seg__opt[title='All breakpoints side by side']"); await page.waitForTimeout(800);
check("side-by-side shows 3 breakpoints", (await page.locator("iframe[title=Canvas]").count()) === 3);
await page.screenshot({ path: join(shots, "canvas-05-breakpoints.png") });
const phoneFrame = page.frameLocator(".canvas-col--phone iframe[title=Canvas]");
await phoneFrame.locator(".el-heading").first().click(); await page.waitForTimeout(250);
await page.click(".insp-tabs .seg__opt:has-text('Style')").catch(() => {});
check("clicking a breakpoint edits that breakpoint", await page.isVisible(".bp-bar--phone") && await page.isVisible(".canvas-col--phone .canvas--mini.is-active"));
await page.click(".topbar__center .seg__opt[title=Desktop]"); await page.waitForTimeout(400);
check("back to one canvas", (await page.locator("iframe[title=Canvas]").count()) === 1);
check("no runtime errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
