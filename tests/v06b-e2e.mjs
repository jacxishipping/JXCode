// v0.6b: style classes, text + color styles, effects, grid editor, rotate, drag-box select, rulers,
// component option/icon/color/slot props, hover state, instance swap, CMS paging + search.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4187);
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4", "#D9B48F"]; let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` }));
await page.goto("http://localhost:4187/"); await page.waitForTimeout(300);
await openFixture(page, "blog"); await page.waitForTimeout(1000);
const f = page.frameLocator("iframe[title=Canvas]");
const cs = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
const styleTab = async () => { await page.click(".insp-tabs .seg__opt:has-text('Style')"); await page.waitForTimeout(150); };
const rightTab = async (name) => { await page.click(`.sidebar--right .seg__opt:has-text('${name}')`); await page.waitForTimeout(200); };
const leftTab = async (name) => { await page.click(`.sidebar--left .seg__opt:has-text('${name}')`); await page.waitForTimeout(150); };
const h2a = f.locator("h2:has-text('Latest posts')");
const h2b = f.locator("h2:has-text(\"Editor's pick\")");

// ---------- style classes ----------
await h2a.click(); await page.waitForTimeout(150); await styleTab();
await page.click(".class-chip--add"); await page.fill("input[aria-label='New class name']", "Section title"); await page.click(".class-menu__create"); await page.waitForTimeout(250);
check("class created from the layer and opened for editing", await page.isVisible(".class-chip.is-on:has-text('Section title')") && await page.isVisible(".class-bar__note"));
await page.locator(".row:has-text('Text shadow') .seg__opt:has-text('Glow')").click(); await page.waitForTimeout(200);
check("editing the class restyles the layer", (await cs(h2a, "textShadow")) !== "none");
await h2b.click(); await page.waitForTimeout(150);
check("selecting another layer leaves class editing", !(await page.isVisible(".class-bar__note")));
await page.click(".class-chip--add"); await page.click(".class-menu__list button:has-text('Section title')"); await page.waitForTimeout(250);
check("applying the class to a second heading", (await cs(h2b, "textShadow")) !== "none" && await page.isVisible(".class-chip:has-text('Section title')"));
await page.click(".class-chip:has-text('Section title') button:first-child"); await page.waitForTimeout(150);
await page.locator(".row:has-text('Text shadow') .seg__opt:has-text('Deep')").click(); await page.waitForTimeout(200);
check("one class edit updates both headings", (await cs(h2a, "textShadow")) === (await cs(h2b, "textShadow")) && /24px/.test(await cs(h2a, "textShadow")));
await page.click(".class-bar__note .link-btn"); await page.waitForTimeout(100);

// ---------- text + color styles ----------
await rightTab("Theme");
await page.click(".add-row:has-text('Add starter text styles')"); await page.waitForTimeout(200);
check("starter text styles appear in the theme", (await page.locator(".ts-row").count()) === 6);
await page.click(".add-row:has-text('Add color style')"); await page.waitForTimeout(200);
check("color style added", (await page.locator("input[aria-label='Color name']").count()) === 1);
await rightTab("Inspect");
const sub = f.locator(".b-hero p, .b-hero__subtitle").first();
await h2a.click(); await page.waitForTimeout(150); await styleTab();
await page.selectOption("select[aria-label='Text style']", { label: "Display" }); await page.waitForTimeout(200);
check("text style applies (Display = 64px)", (await cs(h2a, "fontSize")) === "64px");
await page.locator(".row:has-text('Text color') .swatch--style").first().click(); await page.waitForTimeout(200);
check("color style swatch colors the text", (await cs(h2a, "color")) === "rgb(255, 107, 107)");
await page.screenshot({ path: join(shots, "v06b-01-classes.png") });

// ---------- effects ----------
const gray = page.locator("input[aria-label='Grayscale']");
await gray.focus(); await page.keyboard.press("End"); await page.waitForTimeout(200);
check("grayscale filter", /grayscale/.test(await cs(h2a, "filter")));
await page.selectOption("select[aria-label='Blend mode']", "multiply"); await page.waitForTimeout(150);
check("blend mode", (await cs(h2a, "mixBlendMode")) === "multiply");
await page.fill("textarea[aria-label='Custom CSS']", "letter-spacing: 6px;"); await page.waitForTimeout(200);
check("custom CSS declarations", (await cs(h2a, "letterSpacing")) === "6px");

// ---------- rotate handle ----------
const before = await h2a.boundingBox();
const frameBox = await page.locator("iframe[title=Canvas]").boundingBox();
const rot = f.locator("#nb-handles .h--rot");
const rb = await rot.boundingBox();
await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await page.mouse.down();
await page.mouse.move(rb.x + 160, rb.y + 90, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
const rotated = await cs(h2a, "rotate");
check("rotate handle sets a rotation", rotated !== "none" && rotated !== "0deg", rotated);
await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
check("undo rotation", ["none", "0deg"].includes(await cs(h2a, "rotate")));

// ---------- grid editor ----------
await leftTab("Add");
await page.click(".lib-tile[data-type='layout.grid']"); await page.waitForTimeout(300);
check("grid selected after insert", (await page.locator(".insp-name").inputValue()) === "Grid");
await styleTab();
check("grid overlay shows column tracks", /column/.test(await f.locator("#nb-gridov b").textContent()));
await page.locator(".row:has-text('Columns') .seg__opt:has-text('Auto-fit')").first().click(); await page.waitForTimeout(200);
const gridEl = f.locator(".nb-selected");
check("auto-fit columns", (await cs(gridEl, "gridTemplateColumns")).split(" ").length >= 3);
await page.locator(".row:has-text('Row height') .seg__opt:has-text('Fixed')").click(); await page.waitForTimeout(200);
check("fixed row height", (await cs(gridEl, "gridAutoRows")) === "200px");

// ---------- drag-box select ----------
await page.click(".lib-tile[data-type='layout.section']"); await page.waitForTimeout(350);
const sec = f.locator(".nb-selected");
const sb = await sec.boundingBox();
await page.mouse.move(sb.x + 6, sb.y + 6); await page.mouse.down();
await page.mouse.move(sb.x + sb.width - 6, sb.y + sb.height - 6, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(300);
check("drag-box selects every layer inside", await page.isVisible(".multi-bar:has-text('2 layers selected')"), await page.locator(".multi-bar__head strong").textContent().catch(() => "none"));
await page.keyboard.press("Escape"); await page.waitForTimeout(100);

// ---------- rulers ----------
await page.locator("iframe[title=Canvas]").click({ position: { x: 4, y: 300 } }).catch(() => {});
await page.keyboard.press("Shift+R"); await page.waitForTimeout(200);
check("Shift+R shows rulers", await f.locator("#nb-ruler-x").isVisible() && (await f.locator("#nb-ruler-x span").count()) > 5);
await page.click(".zoom-pill button[aria-label='Rulers']"); await page.waitForTimeout(150);
check("rulers toggle off", !(await f.locator("#nb-ruler-x").isVisible()));
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z"); await page.waitForTimeout(250);

// ---------- components: option, color, slot, hover ----------
const list = f.locator(".l-collection").first();
await list.locator("a.l-card").first().dblclick(); await page.waitForTimeout(500);
check("opened the Post card master", await page.isVisible(".stage-bar:has-text('Post card')"));
await f.locator(".nb-stage p:has-text('A short summary')").click(); await page.waitForTimeout(150);
await page.click(".insp-tabs .seg__opt:has-text('Content')"); await page.waitForTimeout(100);
await page.locator(".row:has-text('Size') .expose").first().click(); await page.waitForTimeout(200);
check("◆ option prop from an enum", await page.isVisible(".expose--on:has-text('Size')"));
await leftTab("Layers");
const masterRoot = async () => { await f.locator(".nb-stage img").first().click(); await page.waitForTimeout(150); await page.keyboard.press("Escape"); await page.waitForTimeout(200); };
await masterRoot(); await styleTab();
check("Escape climbs to the master root", (await page.locator(".insp-name").inputValue().catch(() => "")) === "Post card" && await page.isVisible(".insp-tabs"), await page.locator(".insp-name").inputValue().catch(() => "(no name field)"));
check("layers list the master root", (await page.locator(".sidebar--left .layer__name").first().textContent()) === "Post card", await page.locator(".sidebar--left .layer__name").first().textContent());
const fillGroup = page.locator("section.group:has(.group__title:text-is('Fill'))");
await fillGroup.locator(".expose").first().click(); await page.waitForTimeout(200);
check("◆ color prop from the fill", await page.isVisible(".expose--on:has-text('Fill')"));
await page.locator(".layer", { hasText: "Stack" }).first().click(); await page.waitForTimeout(150);
if (await page.locator(".insp-tabs .seg__opt:has-text('Content')").count()) { await page.click(".insp-tabs .seg__opt:has-text('Content')"); await page.waitForTimeout(120); }
await page.click(".expose:has-text('Make slot')"); await page.waitForTimeout(200);
check("◆ stack becomes a slot", await page.isVisible(".expose--on:has-text('Content')"));
await masterRoot(); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
await page.click("button:has-text('Hover state')"); await page.waitForTimeout(250);
check("hover state added + selected", await page.isVisible(".vchip--state.is-on"));
await masterRoot(); await styleTab();
await page.locator("section.group:has(.group__title:text-is('Fill')) .swatch[title='accent']").first().click(); await page.waitForTimeout(250);
const stageCard = f.locator(".nb-stage .l-card").first();
const accent = await stageCard.evaluate((el) => getComputedStyle(el).backgroundColor);
check("hover state previews on the master", accent !== "rgba(0, 0, 0, 0)" && accent !== "rgb(255, 255, 255)", accent);
await page.click(".stage-bar__done"); await page.waitForTimeout(450);
const card0 = list.locator("a.l-card").first();
const restBg = await cs(card0, "backgroundColor");
await card0.hover(); await page.waitForTimeout(450);
check("hovering a copy plays the hover state", (await cs(card0, "backgroundColor")) === accent, `${restBg} -> ${await cs(card0, "backgroundColor")}`);
await page.mouse.move(5, 5);
await card0.click(); await page.waitForTimeout(250);
check("instance shows option, color and slot props", await page.isVisible(".row:has-text('Size') select[aria-label='Size']") && await page.isVisible(".row:has-text('Fill') .swatch") && await page.isVisible(".slot-row"));
await page.selectOption("select[aria-label='Size']", "lg"); await page.waitForTimeout(250);
check("option prop changes the copy", (await list.locator("a.l-card").first().locator("p.el-text--lg").count()) === 1);
await page.locator(".row:has-text('Fill') .swatch[title='primary']").first().click(); await page.waitForTimeout(250);
const primary = await cs(list.locator("a.l-card").first(), "backgroundColor");
await page.mouse.move(5, 5); await page.waitForTimeout(300);
check("color prop recolors the copy", primary !== restBg && primary !== accent, primary);
await page.click(".slot-row .link-btn:has-text('Select slot')"); await page.waitForTimeout(200);
check("slot inspector", /Slot: Content/.test(await page.locator(".insp-name").inputValue()));
await leftTab("Add");
await page.click(".lib-tile[data-type='element.button']"); await page.waitForTimeout(300);
check("library insert lands in the slot", (await list.locator("a.l-card").first().locator(".btn").count()) === 1 && (await list.locator("a.l-card").first().locator("h3").count()) === 0);
check("slot content stays editable (button selected)", (await page.locator(".insp-name").inputValue()) === "Button");
await page.screenshot({ path: join(shots, "v06b-02-slot.png") });

// ---------- instance swap ----------
await h2b.click(); await page.waitForTimeout(150);
await page.keyboard.press("Control+Alt+k"); await page.waitForTimeout(300);
await list.locator("a.l-card").first().click(); await page.waitForTimeout(250);
const other = await page.locator("select[aria-label='Swap component'] option").evaluateAll((os) => os.map((o) => o.value)[1]).catch(() => undefined);
check("swap menu lists the other component", !!other);
if (other) { await page.selectOption("select[aria-label='Swap component']", other); await page.waitForTimeout(350); }
check("swap replaces the card with the other component", (await list.locator("a.l-card").count()) === 0 && (await list.locator("h2").count()) > 0);
await page.keyboard.press("Control+z"); await page.waitForTimeout(300);
check("undo swap", (await list.locator("a.l-card").count()) === 6);

// ---------- CMS paging + search ----------
await leftTab("Layers");
await page.locator(".layer", { hasText: "Collection list" }).first().click(); await page.waitForTimeout(200);
await page.click(".insp-tabs .seg__opt:has-text('Content')"); await page.waitForTimeout(100);
await page.fill(".row:has-text('Items per page') .stepper input", "2"); await page.waitForTimeout(300);
check("paging: 2 per page + numbered pager", (await list.locator("a.l-card").count()) === 2 && (await list.locator(".l-pager__btn").count()) === 5);
await page.locator(".row:has-text('Search box') [role=switch], .row:has-text('Search box') input[type=checkbox], .row:has-text('Search box') button").first().click(); await page.waitForTimeout(250);
check("search box shows on the canvas", (await list.locator(".l-collection__search input").count()) === 1);
await page.click(".topbar button:has-text('Preview'), button[aria-label='Preview']").catch(() => {});
await page.waitForTimeout(400);
const pl = f.locator(".l-collection").first();
if (await pl.locator(".l-collection__search input").count()) {
  await pl.locator(".l-pager__btn", { hasText: "2" }).click(); await page.waitForTimeout(200);
  check("preview: page 2", (await pl.locator("a.l-card").count()) === 2);
  await pl.locator(".l-collection__search input").fill("motion"); await page.waitForTimeout(250);
  check("preview: search filters the posts", (await pl.locator("a.l-card").count()) === 1);
}
await page.screenshot({ path: join(shots, "v06b-03-paging.png") });

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close(); server.close();
