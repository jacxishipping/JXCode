import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4182);
const palette = ["#C9A27E", "#8E7CF0", "#E3C9A8", "#5B6B8C", "#D9B48F", "#A8754F", "#7FB7A4"]; let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = [];
const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
async function open(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: !!opts.touch, isMobile: !!opts.mobile, deviceScaleFactor: opts.dpr ?? 1, colorScheme: opts.dark ? "dark" : "light" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route(/picsum|wren\.osian\.tech\/starter/, (route) => { const c = palette[k++ % palette.length]; route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${c}"/><circle cx="560" cy="200" r="120" fill="#ffffff2a"/></svg>` }); });
  await page.goto("http://localhost:4182/"); await page.waitForTimeout(300);
  return { page, errors, ctx };
}
const f = (p) => p.frameLocator("iframe[title=Canvas]");
{
  const { page, errors, ctx } = await open({ width: 1440, height: 900 });
  await openFixture(page, "bakery"); await page.waitForTimeout(800);
  await page.click(".topbar__center .seg__opt[title=Data]"); await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, "dl-01-data-empty.png") });
  await page.click(".nav-row:has-text('Products')"); await page.waitForTimeout(400);
  check("collection table shows 6 records", (await page.locator(".sheet-table tbody tr").count()) === 6);
  await page.fill("input[aria-label='Price row 1']", "9.75"); await page.waitForTimeout(200);
  await page.fill("input[aria-label='New field name']", "Rating");
  await page.locator(".add-row--wrap select[aria-label='New field type']").selectOption("number");
  await page.click("button:has-text('Add field')"); await page.waitForTimeout(200);
  check("new field becomes a column", (await page.locator(".sheet-table th:has-text('Rating')").count()) === 1);
  await page.click("button:has-text('Add record')"); await page.waitForTimeout(200);
  check("add record", (await page.locator(".sheet-table tbody tr").count()) === 7);
  await page.fill("input[aria-label='Name row 7']", "Babka");
  await page.click("button:has-text('Import CSV')"); await page.waitForTimeout(300);
  await page.fill("textarea[aria-label='CSV data']", "name,price,rating\nKouign-amann,5.5,5\n\"Bun, cinnamon\",3.25,4\n");
  await page.click(".modal button:has-text('Import')"); await page.waitForTimeout(400);
  check("CSV import adds rows", (await page.locator(".sheet-table tbody tr").count()) === 9);
  await page.screenshot({ path: join(shots, "dl-02-collection.png") });
  // variables
  await page.fill("input[aria-label='New variable name']", "Favourites");
  await page.locator("select[aria-label='Variable type']").selectOption("list");
  await page.click(".add-row--wrap:has(input[aria-label='New variable name']) button:has-text('Add')"); await page.waitForTimeout(300);
  check("variable created + opened", (await page.locator(".detail__title").textContent()) === "favourites");
  await page.screenshot({ path: join(shots, "dl-03-variable.png") });
  // logic
  await page.click(".topbar__center .seg__opt[title=Logic]"); await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, "dl-04-logic-list.png") });
  await page.fill("input[aria-label='New action name']", "Save favourite");
  await page.click(".wpage__list .add-row button:has-text('Add')"); await page.waitForTimeout(300);
  await page.click(".flow__add"); await page.waitForTimeout(300);
  await page.click(".step-pick:has-text('Add to list')"); await page.waitForTimeout(300);
  await page.locator(".step").first().locator("select").selectOption("favourites");
  await page.click(".flow__add"); await page.waitForTimeout(300);
  await page.click(".step-pick:has-text('Show message')"); await page.waitForTimeout(300);
  await page.locator(".step").nth(1).locator("input").fill("Saved to favourites ❤");
  await page.click(".flow__add"); await page.waitForTimeout(300);
  await page.click(".step-pick:has-text('Change number')"); await page.waitForTimeout(300);
  check("3 steps in flow", (await page.locator(".step").count()) === 3);
  await page.locator(".step").nth(2).locator("button[aria-label='Move step up']").click(); await page.waitForTimeout(250);
  check("reorder steps", (await page.locator(".step").nth(1).locator(".step__title").textContent()) === "Change number");
  await page.screenshot({ path: join(shots, "dl-05-logic-flow.png") });
  // wire it on canvas
  await page.click(".topbar__center .seg__opt[title=Design]"); await page.waitForTimeout(600);
  await f(page).locator(".b-products").first().click(); await page.waitForTimeout(300);
  const sel = page.locator(".inspector select[aria-label='Add to cart']");
  await sel.selectOption({ label: "Save favourite" }); await page.waitForTimeout(300);
  check("price edit reflected on canvas", (await f(page).locator(".b-products__row strong").first().textContent()) === "₹9.75");
  check("new record on canvas", (await f(page).locator(".b-products__card h3:has-text('Babka')").count()) === 1);
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await page.waitForTimeout(300);
  await f(page).locator("button:has-text('Add to cart')").first().click(); await page.waitForTimeout(300);
  check("preview runs new action (toast)", await f(page).locator(".toast:has-text('Saved to favourites')").isVisible());
  check("increment step bumped cart badge", (await f(page).locator(".b-navbar__count").first().textContent()) === "1");
  await page.screenshot({ path: join(shots, "dl-06-preview.png") });
  await page.click(".topbar__right .seg__opt[title^=Edit]");
  // delete var in use => no broken refs
  await page.click(".topbar__center .seg__opt[title=Data]"); await page.waitForTimeout(300);
  await page.click(".nav-row:has-text('cartCount')"); await page.waitForTimeout(300);
  check("usages listed for cartCount", (await page.locator(".usage").count()) >= 3);
  await page.click(".detail__actions button[title='Delete variable']"); await page.click("button:has-text('Delete for real')"); await page.waitForTimeout(300);
  check("deleting used variable leaves zero issues", (await page.locator(".icon-btn__badge").count()) === 0);
  // inspector "+ New action"
  await page.click(".topbar__center .seg__opt[title=Design]"); await page.waitForTimeout(500);
  await f(page).locator(".b-hero__inner button").first().click(); await page.waitForTimeout(300);
  await page.locator(".inspector select[aria-label='Button action']").selectOption("__new"); await page.waitForTimeout(500);
  check("+ New action jumps to Logic with it open", (await page.locator(".title-input[aria-label='Action name']").inputValue()) === "Hero action");
  check("no runtime errors (desktop)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}
{
  const { page, errors, ctx } = await open({ width: 1440, height: 900 }, { dark: true });
  await openFixture(page, "saas"); await page.waitForTimeout(700);
  await page.click(".topbar__center .seg__opt[title=Logic]"); await page.waitForTimeout(300);
  await page.click(".nav-row:has-text('Say thanks')"); await page.waitForTimeout(300);
  await page.click(".flow__add"); await page.waitForTimeout(300);
  await page.click(".step-pick:has-text('Go to page')"); await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, "dl-07-logic-dark.png") });
  check("no runtime errors (dark)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}
{
  const { page, errors, ctx } = await open({ width: 390, height: 844 }, { touch: true, mobile: true, dpr: 2 });
  await openFixture(page, "bakery"); await page.waitForTimeout(800);
  await page.tap(".tab:has-text('More')"); await page.waitForTimeout(500);
  await page.screenshot({ path: join(shots, "dl-08-phone-more.png") });
  await page.tap(".sheet .nav-row:has-text('Data')"); await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "dl-09-phone-data.png") });
  await page.tap(".nav-row:has-text('Products')"); await page.waitForTimeout(600);
  check("phone: collection detail opens", await page.isVisible(".sheet-table"));
  await page.screenshot({ path: join(shots, "dl-10-phone-collection.png") });
  await page.tap(".wpage__nav .back"); await page.waitForTimeout(600);
  await page.tap(".wpage__nav .back"); await page.waitForTimeout(600);
  check("phone: back to design shows tab bar", await page.isVisible(".tabbar"));
  await page.tap(".tab:has-text('More')"); await page.waitForTimeout(500);
  await page.tap(".sheet .nav-row:has-text('Logic')"); await page.waitForTimeout(600);
  await page.tap(".nav-row:has-text('Add to cart')"); await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "dl-11-phone-logic.png") });
  check("phone: logic flow visible", (await page.locator(".step").count()) === 3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check("phone: no horizontal overflow", !overflow);
  check("no runtime errors (phone)", errors.length === 0, errors.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
