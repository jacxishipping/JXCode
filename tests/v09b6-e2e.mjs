// v0.9b-6 studio flow: fluid spacing, any CSS unit (vw / svh / rem…), CSS math with a safety check,
// min/max sizes, and the theme's fluid scale (spacing + type grow between two screen widths).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4206);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (t) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${t}')`); await wait(); };
const right = async (t) => { await page.click(`.sidebar--right .sidebar__tabs .seg__opt:has-text('${t}')`); await wait(); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(200); };
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(700); };
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const selId = () => page.evaluate(() => window.__nbStudio.getState().selectedId);
const styleOf = async (id) => { const p = await proj(); const find = (n) => (n.id === id ? n : (n.children ?? []).map(find).find(Boolean)); return find(p.pages[0].root)?.style ?? {}; };
const box = (id) => f.locator(`[data-nid='${id}']`);
const cs = (id, prop) => box(id).evaluate((el, p) => parseFloat(getComputedStyle(el)[p]), prop);
const win = (prop) => f.locator("body").evaluate((b, p) => b.ownerDocument.defaultView[p], prop);
/** Width a CSS length resolves to inside the canvas right now. */
const probe = (len) => f.locator("body").evaluate((b, l) => { const d = b.ownerDocument.createElement("div"); d.style.cssText = `position:absolute;visibility:hidden;width:${l}`; b.append(d); const w = d.getBoundingClientRect().width; d.remove(); return w; }, len);

await page.goto("http://localhost:4206/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);
await add("layout.stack");
const id = await selId();
await page.evaluate((x) => window.__nbStudio.getState().select(x), id); await wait(300);
await right("Inspect").catch(() => {});
await tab("Style");

await step("fluid padding", async () => {
  const tokenBefore = (await styleOf(id)).padding;
  const pxBefore = await cs(id, "paddingTop");
  await page.click("button[aria-label='Padding: custom size']"); await wait(250);
  const now = (await styleOf(id)).padding;
  check("custom keeps the size it had (token → px)", typeof now === "number" && Math.abs(now - pxBefore) < 0.6, `${JSON.stringify(tokenBefore)} → ${JSON.stringify(now)} (${pxBefore}px)`);
  await page.selectOption("select[aria-label='Padding unit']", "fluid"); await wait(250);
  await page.fill("input[aria-label='Padding on phones']", "12"); await wait(150);
  await page.fill("input[aria-label='Padding on desktop']", "48"); await wait(300);
  check("fluid padding saved", (await styleOf(id)).padding === "fluid(12,48)", JSON.stringify((await styleOf(id)).padding));
  const desk = await cs(id, "paddingTop");
  const hint = (await page.locator(".size-in__now").first().textContent()) ?? "";
  check("canvas matches the 'now' hint", Math.abs(desk - parseFloat(hint)) < 0.6, `${desk} vs ${hint}`);
  await device("Phone");
  const phone = await cs(id, "paddingTop");
  check("phones get the small end", Math.abs(phone - 12) < 0.6, String(phone));
  check("desktop gets more", desk > phone + 20, `${phone} → ${desk}`);
  await device("Desktop");
});

await step("units + css math", async () => {
  await page.click(`#${id}-wm .seg__opt:has-text('Fixed'), [id='${id}-wm'] .seg__opt:has-text('Fixed')`).catch(async () => { await page.locator(".seg__opt", { hasText: /^Fixed$/ }).first().click(); });
  await wait(250);
  await page.selectOption("select[aria-label='Width unit']", "vw"); await wait(200);
  await page.fill("input[aria-label='Width']", "50"); await wait(300);
  check("width in vw", (await styleOf(id)).width === "50vw", JSON.stringify((await styleOf(id)).width));
  const iw = await win("innerWidth");
  check("50vw is half the screen", Math.abs((await cs(id, "width")) - iw / 2) < 1, `${await cs(id, "width")} of ${iw}`);
  const units = await page.locator("select[aria-label='Width unit'] option").allTextContents();
  check("every CSS unit on offer", ["svh", "dvh", "lvh", "vmin", "rem", "ch", "cqw", "fluid", "calc"].every((u) => units.includes(u)), units.join(","));
  await page.locator(".row", { has: page.locator("select[aria-label='Height unit'], .seg__opt:has-text('Screen')") }).first().locator(".seg__opt", { hasText: /^Fixed$/ }).click(); await wait(250);
  await page.selectOption("select[aria-label='Height unit']", "css"); await wait(250);
  await page.fill("input[aria-label='Height CSS']", "100vh - 100px"); await wait(300);
  check("typed math wraps in calc()", (await styleOf(id)).height === "calc(100vh - 100px)", JSON.stringify((await styleOf(id)).height));
  const ih = await win("innerHeight");
  check("calc() height renders", Math.abs((await cs(id, "height")) - (ih - 100)) < 1, `${await cs(id, "height")} vs ${ih - 100}`);
  await page.fill("input[aria-label='Height CSS']", "100px; background: red"); await wait(300);
  check("unsafe CSS is refused", await page.isVisible(".size-in__err") && (await styleOf(id)).height === "calc(100vh - 100px)");
  await page.fill("input[aria-label='Height CSS']", "min(100% - 2rem, 300px)"); await wait(300);
  check("min()/max() work too", (await styleOf(id)).height === "min(100% - 2rem, 300px)", JSON.stringify((await styleOf(id)).height));
  await page.locator("input[aria-label='Height CSS']").blur();
  await page.screenshot({ path: join(shots, "v09b6-01-size.png") });
});

await step("min + max sizes", async () => {
  check("min width + max height rows", await page.isVisible("input[aria-label='Min width']") && await page.isVisible("input[aria-label='Max height']"));
  await page.fill("input[aria-label='Max height']", "40"); await wait(150);
  await page.selectOption("select[aria-label='Max height unit']", "svh"); await wait(300);
  check("max height in svh", (await styleOf(id)).maxHeight === "40svh", JSON.stringify((await styleOf(id)).maxHeight));
  check("aspect ratio on any layer", await page.isVisible("select[aria-label='Aspect ratio']"));
});

await step("theme fluid scale", async () => {
  await right("Theme");
  const big = (await proj()).theme.spacing.length - 1;
  const before = await probe(`var(--space-${big})`);
  await page.click("button[role=switch][aria-label='Fluid spacing']"); await wait(400);
  check("fluid spacing on", (await proj()).theme.fluid?.space === 0.6);
  const deskSpace = await probe(`var(--space-${big})`);
  await device("Phone");
  const phoneSpace = await probe(`var(--space-${big})`);
  check("big spacing tokens shrink on phones", phoneSpace < deskSpace - 10 && Math.abs(deskSpace - before) < 1, `${before} / ${deskSpace} → ${phoneSpace}`);
  const small = await probe("var(--space-1)");
  check("small steps stay put", small === (await proj()).theme.spacing[1], String(small));
  await device("Desktop");
  await page.click("button[role=switch][aria-label='Fluid text']"); await wait(400);
  const dDisp = await probe("var(--font-display)");
  await device("Phone");
  const pDisp = await probe("var(--font-display)");
  const pBody = await probe("var(--font-md)");
  check("headlines shrink, body text doesn't", pDisp < dDisp - 8 && pBody === (await proj()).theme.typography.scale.md, `${dDisp} → ${pDisp}, body ${pBody}`);
  await device("Desktop");
  const stepper = page.locator(".row", { hasText: "Phone width" }).locator("input");
  await stepper.fill("360"); await wait(300);
  check("phone width of the fluid range", (await proj()).theme.fluid?.from === 360);
  check("spacing sample shows the shrink", /→ \d+px/.test((await page.locator(".fluid-sample").first().textContent()) ?? ""));
  await page.screenshot({ path: join(shots, "v09b6-02-theme.png") });
});

await step("undo", async () => {
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z"); await wait(300);
  check("fluid range change undoes", (await proj()).theme.fluid?.from !== 360);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
