import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const only = process.argv[4];
const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(html); }).listen(4180);
const palette = ["#C9A27E", "#8E7CF0", "#E3C9A8", "#5B6B8C", "#D9B48F", "#A8754F", "#7FB7A4"];
let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
async function newPage(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, hasTouch: !!opts.touch, isMobile: !!opts.mobile, colorScheme: opts.dark ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  await ctx.route(/picsum|wren\.osian\.tech\/starter/, (route) => { const c = palette[k++ % palette.length]; route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#00000033"/></linearGradient></defs><rect width="100%" height="100%" fill="${c}"/><rect width="100%" height="100%" fill="url(#g)"/><circle cx="560" cy="200" r="120" fill="#ffffff2a"/></svg>` }); });
  await page.goto("http://localhost:4180/");
  await page.waitForTimeout(400);
  return { page, errors, ctx };
}
const frame = (page) => page.frameLocator("iframe[title=Canvas]");

if (!only || only === "desktop") {
  const { page, errors, ctx } = await newPage({ width: 1440, height: 900 });
  await page.screenshot({ path: join(shots, "01-home-desktop.png") });
  await openFixture(page, "bakery");
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(shots, "02-editor-desktop.png") });
  const f = frame(page);
  check("canvas renders hero", await f.locator(".b-hero__title").isVisible());
  await f.locator(".b-hero__title").click();
  await page.waitForTimeout(300);
  check("click selects hero in inspector", (await page.locator(".insp-name").first().inputValue()) === "Hero");
  const title = page.locator(".inspector textarea, .inspector input").first();
  await page.locator(".row", { hasText: "Title" }).locator("input").fill("Bread worth the alarm clock.");
  await page.waitForTimeout(250);
  check("editing title updates canvas live", (await f.locator(".b-hero__title").textContent()) === "Bread worth the alarm clock.");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(200);
  const afterUndo = await f.locator(".b-hero__title").textContent();
  check("undo reverts edit", afterUndo === "Bread worth waking up for.", afterUndo);
  await page.keyboard.press("Control+Shift+z");
  await page.waitForTimeout(200);
  check("redo re-applies edit", (await f.locator(".b-hero__title").textContent()) === "Bread worth the alarm clock.");
  await page.screenshot({ path: join(shots, "03-selected-desktop.png") });
  // add a block via tap
  const before = await f.locator("[data-nid]").count();
  await page.click(".lib-tile[data-type='block.pricing']");
  await page.waitForTimeout(500);
  check("tap-to-add inserts block", (await f.locator(".b-pricing").count()) === 1 && (await f.locator("[data-nid]").count()) > before);
  check("new block auto-selected", (await page.locator(".insp-name").first().inputValue()) === "Pricing table");
  // drag a block from library onto canvas
  const tile = page.locator(".lib-tile[data-type='block.faq']");
  const iframeBox = await page.locator("iframe[title=Canvas]").boundingBox();
  await tile.hover();
  await page.mouse.down();
  await page.mouse.move(iframeBox.x + 300, iframeBox.y + 200, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const faqs = await f.locator(".b-faq").count();
  check("drag from library onto canvas (desktop DnD)", faqs >= 1, `faq count ${faqs}`);
  // layers
  await page.click(".sidebar--left .seg__opt:has-text('Layers')");
  await page.waitForTimeout(300);
  check("layers list shows nodes", (await page.locator(".layer").count()) >= 7);
  await page.screenshot({ path: join(shots, "04-layers-desktop.png") });
  // delete selected via keyboard
  const priceCount = await f.locator(".b-pricing").count();
  await page.locator(".layer", { hasText: "Pricing table" }).first().click();
  await page.keyboard.press("Delete");
  await page.waitForTimeout(300);
  check("delete key removes block", (await f.locator(".b-pricing").count()) === priceCount - 1);
  // theme
  await page.click(".sidebar--right .seg__opt:has-text('Theme')");
  await page.waitForTimeout(250);
  await page.locator(".preset", { hasText: "Midnight" }).click();
  await page.waitForTimeout(350);
  const bg = await f.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
  check("theme preset re-skins canvas", bg === "rgb(11, 16, 32)", bg);
  await page.screenshot({ path: join(shots, "05-theme-desktop.png") });
  await page.locator(".preset", { hasText: "Warm matte" }).click();
  // device toggle
  await page.click(".topbar__center .seg__opt[title=Phone]");
  await page.waitForTimeout(600);
  const iw = await page.locator("iframe[title=Canvas]").evaluate((e) => e.clientWidth);
  check("phone device = 402px canvas (iPhone 17)", iw === 402, String(iw));
  await page.screenshot({ path: join(shots, "06-phone-device-desktop.png") });
  await page.click(".topbar__center .seg__opt[title=Tablet]");
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "06b-tablet-device-desktop.png") });
  await page.click(".topbar__center .seg__opt[title=Desktop]");
  await page.waitForTimeout(400);
  // preview mode: cart works
  await page.click(".topbar__right .seg__opt[title^=Preview]");
  await page.waitForTimeout(400);
  await f.locator("button:has-text('Add to cart')").nth(0).click();
  await f.locator("button:has-text('Add to cart')").nth(1).click();
  await page.waitForTimeout(200);
  check("preview: add to cart updates badge", (await f.locator(".b-navbar__count").first().textContent()) === "2");
  await f.locator(".b-navbar__cart").first().click();
  await page.waitForTimeout(300);
  check("preview: navbar navigates to cart", await f.locator(".b-cart__total").isVisible());
  await page.screenshot({ path: join(shots, "07-preview-cart.png") });
  await page.click(".topbar__right .seg__opt[title^=Edit]");
  // pages
  await page.click(".sidebar--left .seg__opt:has-text('Pages')");
  await page.fill("input[aria-label='New page name']", "About us");
  await page.click(".new-page button");
  await page.waitForTimeout(300);
  check("add page", (await page.locator(".page-row").count()) === 6 && (await page.locator(".page-pill__label").textContent()) === "About us");
  // settings: language + mobile gate
  await page.click("button[title='Project settings']");
  await page.waitForTimeout(500);
  check("mobile locked for React web", await page.isVisible("text=Mobile is locked"));
  await page.screenshot({ path: join(shots, "08-settings-locked.png") });
  // export
  const [download] = await Promise.all([page.waitForEvent("download"), page.click(".settings button:has-text('Export code')")]);
  const files = await page.evaluate(() => window.__lastExport);
  check("export produces zip with app files", download.suggestedFilename().endsWith("-react.zip") && files.includes("src/App.tsx") && files.includes("src/pages/AboutUsPage.tsx"), download.suggestedFilename());
  await page.click(".settings button:has-text('Convert to React Native')");
  await page.waitForTimeout(400);
  check("convert to RN unlocks iOS + Android", await page.isVisible("text=Unlocked: iOS + Android"));
  await page.screenshot({ path: join(shots, "09-settings-unlocked.png") });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  // persistence: go home, project listed
  await page.click(".back");
  await page.waitForTimeout(900);
  check("project saved to home", (await page.locator(".proj").count()) >= 1);
  await page.screenshot({ path: join(shots, "10-home-with-project.png") });
  await page.reload(); await page.waitForTimeout(500);
  check("project survives reload", (await page.locator(".proj__name").first().textContent()) === "Bakery shop");
  check("no runtime errors (desktop)", errors.length === 0, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

if (!only || only === "dark") {
  const { page, errors, ctx } = await newPage({ width: 1440, height: 900 }, { dark: true });
  await openFixture(page, "saas");
  await page.waitForTimeout(900);
  await frame(page).locator(".b-features__item").first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, "11-editor-dark.png") });
  await page.click(".back"); await page.waitForTimeout(800);
  await page.screenshot({ path: join(shots, "12-home-dark.png") });
  check("no runtime errors (dark)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

if (!only || only === "tablet") {
  const { page, errors, ctx } = await newPage({ width: 1024, height: 768 }, { touch: true });
  await openFixture(page, "portfolio");
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(shots, "13-editor-tablet.png") });
  await frame(page).locator(".el-heading").first().click();
  await page.waitForTimeout(600);
  check("tablet: selecting opens inspector drawer", await page.isVisible(".drawer .insp-head"));
  await page.screenshot({ path: join(shots, "14-tablet-drawer.png") });
  check("no runtime errors (tablet)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

if (!only || only === "phone") {
  const { page, errors, ctx } = await newPage({ width: 390, height: 844 }, { touch: true, mobile: true, dpr: 2 });
  await page.screenshot({ path: join(shots, "15-home-phone.png") });
  await openFixture(page, "bakery");
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(shots, "16-editor-phone.png") });
  await frame(page).locator(".b-hero__title").tap();
  await page.waitForTimeout(500);
  check("phone: tap selects + shows action pill", await page.isVisible(".sel-pill"));
  await page.screenshot({ path: join(shots, "17-phone-selected.png") });
  await page.tap(".sel-pill__edit");
  await page.waitForTimeout(600);
  check("phone: edit sheet opens", await page.isVisible(".sheet .insp-head"));
  await page.screenshot({ path: join(shots, "18-phone-inspector-sheet.png") });
  await page.tap(".sheet__close"); await page.waitForTimeout(500);
  await page.tap(".tab:has-text('Add')");
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "19-phone-add-sheet.png") });
  await page.tap(".sheet .lib-tile[data-type='block.testimonials']");
  await page.waitForTimeout(600);
  check("phone: add from sheet inserts + closes sheet", !(await page.isVisible(".sheet")) && (await frame(page).locator(".b-testimonials").count()) === 2);
  await page.tap(".tab:has-text('Theme')"); await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "20-phone-theme-sheet.png") });
  await page.tap(".sheet__close"); await page.waitForTimeout(500);
  await page.tap(".tab:has-text('Layers')"); await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "21-phone-layers-sheet.png") });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check("phone: no horizontal overflow", !overflow);
  check("no runtime errors (phone)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
