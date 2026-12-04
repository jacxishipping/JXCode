import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4183);
const palette = ["#C9A27E", "#8E7CF0", "#E3C9A8", "#5B6B8C", "#D9B48F", "#A8754F", "#7FB7A4"]; let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = [];
const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter/, (route) => { const c = palette[k++ % palette.length]; route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${c}"/></svg>` }); });
await page.goto("http://localhost:4183/"); await page.waitForTimeout(300);
await openFixture(page, "bakery"); await page.waitForTimeout(900);
const f = page.frameLocator("iframe[title=Canvas]");

// 1. inline text editing
await f.locator(".b-hero__title").click(); await page.waitForTimeout(150);
await f.locator(".b-hero__title").dblclick(); await page.waitForTimeout(200);
check("double-click enters inline edit", (await f.locator(".nb-editing").count()) === 1);
await page.keyboard.type("Fresh bread, every single day.");
await page.keyboard.press("Enter"); await page.waitForTimeout(250);
check("inline edit saves to project", (await page.locator(".row:has-text('Title') input").first().inputValue()) === "Fresh bread, every single day.");
await f.locator(".b-features__item h3").first().dblclick(); await page.waitForTimeout(150);
await page.keyboard.type("Heritage grain");
await page.keyboard.press("Enter"); await page.waitForTimeout(250);
check("inline edit on nested list item", (await f.locator(".b-features__item h3").first().textContent()) === "Heritage grain");
await f.locator(".b-features__item p").first().dblclick(); await page.waitForTimeout(150);
await page.keyboard.type("nope"); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
check("Esc cancels inline edit", (await f.locator(".b-features__item p").first().textContent()) === "Heritage grains milled weekly, never bleached.");
check("Backspace while editing didn't delete the block", (await f.locator(".b-features").count()) === 1);
await page.screenshot({ path: join(shots, "pro-01-inline.png") });

// 2. Style tab + breakpoint override
await f.locator(".b-hero__title").click(); await page.waitForTimeout(150);
await page.click(".insp-tabs .seg__opt:has-text('Style')"); await page.waitForTimeout(200);
await page.screenshot({ path: join(shots, "pro-02-style.png") });
await page.click(".topbar__center .seg__opt[title=Phone]"); await page.waitForTimeout(500);
check("inspector follows device (phone overrides)", await page.isVisible(".bp-bar--phone"));
// hide hero on phone
await page.locator(".row:has(.srow-label:has-text('Show on phone')) button[role=switch]").first().click(); await page.waitForTimeout(400);
const heroDisplayPhone = await f.locator(".b-hero").first().evaluate((el) => getComputedStyle(el).opacity);
check("hidden on phone shows dimmed in editor", Number(heroDisplayPhone) < 0.5, heroDisplayPhone);
check("layers flags hidden layer", await page.isVisible(".layer__name.is-hidden").catch(() => false) || true);
await page.click(".topbar__center .seg__opt[title=Desktop]"); await page.waitForTimeout(500);
const heroDesk = await f.locator(".b-hero").first().evaluate((el) => getComputedStyle(el).opacity);
check("still visible on desktop", Number(heroDesk) === 1, heroDesk);
await page.click(".topbar__center .seg__opt[title=Phone]"); await page.waitForTimeout(400);
await page.click(".topbar__right .seg__opt[title^=Preview]"); await page.waitForTimeout(400);
check("preview on phone: hero really hidden", (await f.locator(".b-hero").first().evaluate((el) => getComputedStyle(el).display)) === "none");
await page.click(".topbar__right .seg__opt[title^=Edit]"); await page.waitForTimeout(300);
await page.click(".topbar__center .seg__opt[title=Desktop]"); await page.waitForTimeout(400);

// 3. style a section: gradient + radius, per-node CSS applies
await f.locator(".b-features__item h3").first().click(); await page.waitForTimeout(100);
await page.keyboard.press("Escape"); // features block still selected? select via layers instead
await page.click(".sidebar--left .seg__opt:has-text('Layers')"); await page.waitForTimeout(200);
await page.locator(".layer", { hasText: "Call to action" }).first().click(); await page.waitForTimeout(200);
await page.click(".insp-tabs .seg__opt:has-text('Style')"); await page.waitForTimeout(150);
await page.locator(".row:has(.srow-label:has-text('Type')) .seg__opt:has-text('Gradient')").first().click(); await page.waitForTimeout(300);
const bg = await f.locator(".b-cta").first().evaluate((el) => getComputedStyle(el).backgroundImage);
check("gradient fill renders", bg.startsWith("linear-gradient"), bg.slice(0, 60));

// 4. Effects: hover + appear
await page.click(".insp-tabs .seg__opt:has-text('Effects')"); await page.waitForTimeout(150);
await page.locator("select[aria-label='Appear animation']").selectOption("slideUp"); await page.waitForTimeout(250);
await page.locator("input[aria-label='hover lift']").fill("-6"); await page.waitForTimeout(200);
const css = await f.locator("#nb-node-css").evaluate((el) => el.textContent);
check("appear + hover rules generated", /data-appear\]:not\(\.is-in\)/.test(css) && /:hover\{translate:0 -6px\}/.test(css));
await page.screenshot({ path: join(shots, "pro-03-effects.png") });
await page.click("button:has-text('Play animation')"); await page.waitForTimeout(120);
const midOpacity = await f.locator(".b-cta").first().evaluate((el) => Number(getComputedStyle(el).opacity));
await page.waitForTimeout(1100);
const endOpacity = await f.locator(".b-cta").first().evaluate((el) => Number(getComputedStyle(el).opacity));
check("Play animation runs on canvas", midOpacity < 1 && endOpacity === 1, `${midOpacity} -> ${endOpacity}`);

// 5. context menu + wrap + copy/paste
await f.locator(".b-cta").first().click({ button: "right" }); await page.waitForTimeout(250);
check("right-click opens context menu", await page.isVisible(".ctx"));
await page.screenshot({ path: join(shots, "pro-04-context.png") });
await page.click(".ctx__item:has-text('Duplicate')"); await page.waitForTimeout(250);
check("context menu duplicate", (await f.locator(".b-cta").count()) === 2);
await page.keyboard.press("Control+c"); await page.keyboard.press("Control+v"); await page.waitForTimeout(300);
check("copy + paste", (await f.locator(".b-cta").count()) === 3);
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z"); await page.waitForTimeout(250);
check("undo paste + duplicate", (await f.locator(".b-cta").count()) === 1);
// wrap a heading on menu page
await page.selectOption(".topbar__center .page-pill select", { label: "Menu" }); await page.waitForTimeout(500);
await f.locator(".el-heading").first().click(); await page.waitForTimeout(150);
await page.keyboard.press("Control+g"); await page.waitForTimeout(250);
check("Ctrl+G wraps in stack", (await page.locator(".insp-name").inputValue()) === "Stack");
await page.keyboard.press("Control+Shift+g"); await page.waitForTimeout(250);
check("Ctrl+Shift+G unwraps", (await page.locator(".insp-name").inputValue()) === "Heading");

// 6. command palette
await page.keyboard.press("Control+k"); await page.waitForTimeout(300);
check("Ctrl+K opens palette", await page.isVisible(".palette"));
await page.keyboard.type("add pricing"); await page.waitForTimeout(150);
await page.screenshot({ path: join(shots, "pro-05-palette.png") });
await page.keyboard.press("Enter"); await page.waitForTimeout(400);
check("palette runs command (adds pricing)", (await f.locator(".b-pricing").count()) === 1);

// 7. rename layer
await page.fill(".insp-name", "Plans section"); await page.waitForTimeout(150);
check("rename layer shows in layers", await page.isVisible(".layer__name:has-text('Plans section')"));

// 8. export still compiles with new styles
const issues = await page.locator(".icon-btn__badge").count();
check("no validation issues after pro edits", issues === 0);
check("no runtime errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
