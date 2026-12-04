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
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4196);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4"]; let k = 0;
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` : "/* font css */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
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

await page.goto("http://localhost:4196/"); await wait(400);

// ---------- Brand ----------
await step("brand", async () => {
  check("home shows the Wren mark + name", ((await page.locator(".home__brand").textContent()) ?? "").trim() === "Wren" && (await page.locator(".home__brand svg.wren-mark").count()) === 1);
  check("tab title is Wren", (await page.title()) === "Wren");
});
await openFixture(page, "blog"); await wait(1100);
const h2 = f.locator("h2:has-text('Latest posts')").first();
const list = f.locator(".l-collection").first();

// ---------- Breakpoints ----------
await step("breakpoints", async () => {
  await page.click(".topbar button[title='Breakpoints']"); await wait(400);
  check("breakpoints sheet: desktop + tablet + phone", (await page.locator(".bp-list .bp-item").count()) === 3);
  await page.click(".bp-manager .chip:has-text('Laptop')"); await wait(400);
  await page.click(".bp-manager .chip:has-text('Wide')"); await wait(400);
  check("two custom breakpoints added", (await page.locator(".bp-list .bp-item").count()) === 5);
  await page.screenshot({ path: join(shots, "v08b-01-breakpoints.png") });
  await closeSheet();
  check("top bar lists Laptop + Wide", (await page.locator(".topbar .device-pick .seg__opt[title='Laptop']").count()) === 1 && (await page.locator(".topbar .device-pick .seg__opt[title='Wide']").count()) === 1);
  await device("Laptop");
  check("Laptop canvas is 1279px wide", (await f.locator("html").evaluate(() => innerWidth)) === 1279, String(await f.locator("html").evaluate(() => innerWidth)));
  await h2.click(); await wait(200); await tab("Style");
  check("inspector chips include the custom breakpoints", (await page.locator(".bp-chips .bp-chip:has-text('Laptop')").count()) === 1 && (await page.locator(".bp-chips .bp-chip:has-text('Wide')").count()) === 1);
  check("note explains what Laptop affects", ((await page.locator(".bp-bar p").textContent()) ?? "").includes("1279px and narrower"));
  await page.click("button[role=switch][aria-label='Show on Laptop']"); await wait(400);
  check("hidden on Laptop (dimmed in the editor)", Number(await css(h2, "opacity")) < 0.5);
  await device("Desktop");
  check("still shown on Desktop", Number(await css(h2, "opacity")) === 1);
  await device("Wide");
  check("Wide canvas is 1440px", (await f.locator("html").evaluate(() => innerWidth)) === 1440);
  check("Wide inherits desktop (shown)", Number(await css(h2, "opacity")) === 1);
  await device("Desktop");
});

// ---------- Typography: fluid size + variable axes ----------
await step("typography", async () => {
  await h2.click(); await wait(200); await tab("Style");
  await page.click(".fluid .seg__opt:has-text('Fluid')"); await wait(400);
  const desk = parseFloat(await css(h2, "fontSize"));
  await device("Phone"); const phone = parseFloat(await css(h2, "fontSize")); await device("Desktop");
  check("fluid size grows with the screen", phone > 0 && desk > phone + 6, `${phone} → ${desk}`);
  await page.click(".sidebar--right .sidebar__tabs .seg__opt:has-text('Theme')"); await wait(300);
  await page.click("button[aria-label^='Heading font:']"); await wait(200);
  await page.fill("input[aria-label='Search heading font']", "Inter"); await wait(200);
  await page.locator(".font-row").filter({ hasText: /^Inter/ }).first().click(); await wait(500);
  await page.click(".sidebar--right .sidebar__tabs .seg__opt:has-text('Inspect')"); await wait(300);
  await h2.click(); await wait(200); await tab("Style");
  check("variable axes for Inter", await page.isVisible(".axes:has-text('Inter is variable')"));
  await setRange("input[aria-label='Weight axis']", 720); await wait(400);
  check("weight axis applies on the canvas", ((await css(h2, "fontVariationSettings")) ?? "").includes("720"), await css(h2, "fontVariationSettings"));
});

// ---------- Shadows + mask ----------
await step("shadows-mask", async () => {
  await page.click(".shadow-layers button:has-text('Layered shadow')"); await wait(300);
  await page.click(".shadow-layers button:has-text('Add layer')"); await wait(400);
  const bs = await css(h2, "boxShadow");
  check("two shadow layers render", (bs.match(/rgba?\(/g) ?? []).length === 2, bs);
  await page.selectOption("select[aria-label='Mask']", "fade-bottom"); await wait(400);
  const mask = (await css(h2, "maskImage")) || (await css(h2, "webkitMaskImage"));
  check("fade mask renders", String(mask).includes("linear-gradient"), mask);
  await page.screenshot({ path: join(shots, "v08b-02-style.png") });
});

// ---------- Grid areas ----------
await step("grid", async () => {
  await add("layout.grid");
  await tab("Style");
  await page.click(".areas .chip:has-text('Hero + 2')"); await wait(400);
  check("areas preview shows 3 named cells", (await page.locator(".areas__preview span").count()) === 3);
  const grid = f.locator(".l-grid").last();
  check("grid uses the named areas", ((await css(grid, "gridTemplateAreas")) ?? "").includes("hero"), await css(grid, "gridTemplateAreas"));
  const kids = grid.locator(":scope > [data-nid]");
  if ((await kids.count()) === 0) { await add("element.text"); }
  await grid.locator(":scope > [data-nid]").first().click(); await wait(250); await tab("Style");
  await page.selectOption("select[aria-label='Grid area']", "hero"); await wait(400);
  check("child fills the hero area", (await css(grid.locator(":scope > [data-nid]").first(), "gridRowStart")) === "hero");
});

// ---------- Button: focus state + disabled when ----------
await step("button", async () => {
  await add("element.button");
  await tab("Effects");
  await page.click(".seg__opt:has-text('Focus')"); await wait(200);
  await page.click("button[role=switch][aria-label='Show state on canvas']"); await wait(400);
  check("focus state shown on the canvas", (await f.locator(".nb-state-focus").count()) === 1);
  await page.click("button[role=switch][aria-label='Show state on canvas']"); await wait(200);
  await tab("Content");
  const grp = page.locator(".group:has(.group__title:has-text('Disabled when'))");
  await grp.locator(".rules__add").click(); await wait(250);
  const src = grp.locator("select[aria-label='Rule source']");
  if (await src.count()) await src.selectOption("__formula").catch(() => {});
  await wait(200);
  await grp.locator("input[aria-label='Rule formula']").fill("1 > 0"); await wait(300);
  await preview(true);
  check("button disabled in Preview by its rule", (await f.locator("button.btn[disabled]").count()) >= 1);
  await preview(false);
  check("still clickable while editing", (await f.locator("button.btn[disabled]").count()) === 0);
});

// ---------- Gallery + language switcher ----------
await step("gallery", async () => {
  await add("element.gallery");
  check("gallery shows its 6 images", (await f.locator(".el-gallery img").count()) >= 6);
  await add("element.localeSwitcher");
  check("language switcher placeholder before languages", (await f.locator(".nb-placeholder:has-text('Language switcher')").count()) === 1);
});

// ---------- Languages ----------
await step("languages", async () => {
  await settings("Languages");
  await page.selectOption("select[aria-label='Add language']", "fr"); await page.locator(".settings__langs .add-row button:has-text('Add')").first().click(); await wait(300);
  await page.selectOption("select[aria-label='Add language']", "ar"); await page.locator(".settings__langs .add-row button:has-text('Add')").first().click(); await wait(300);
  check("three languages listed", (await page.locator(".lang-row").count()) === 3);
  check("Arabic is right-to-left", (await page.getAttribute("button[role=switch][aria-label='العربية right-to-left']", "aria-checked")) === "true");
  await page.screenshot({ path: join(shots, "v08b-03-languages.png") });
  await closeSheet();
  check("switcher now lists 3 languages", (await f.locator(".locale-select option").count()) === 3);
  await page.selectOption("select[aria-label='Editing language']", "fr"); await wait(600);
  check("translate bar shows", await page.isVisible(".stage-bar--lang:has-text('Editing Français')"));
  check("canvas is lang=fr", (await f.locator("html").getAttribute("lang")) === "fr");
  await h2.click(); await wait(250); await tab("Content");
  check("inspector says you're translating", await page.isVisible(".insp-lang"));
  await page.locator(".row:has-text('Text') textarea, .row:has-text('Text') input").first().fill("Derniers articles"); await wait(400);
  check("French text on the canvas", ((await f.locator("h2").filter({ hasText: "Derniers articles" }).count()) === 1));
  await page.selectOption("select[aria-label='Editing language']", "en"); await wait(600);
  check("English text unchanged", (await f.locator("h2:has-text('Latest posts')").count()) === 1);
  await page.selectOption("select[aria-label='Editing language']", "ar"); await wait(600);
  check("Arabic canvas is right-to-left", (await f.locator("html").getAttribute("dir")) === "rtl");
  await page.click(".stage-bar--lang button:has-text('Translations')"); await wait(500);
  check("translations sheet lists texts", (await page.locator(".tr-row").count()) > 5, String(await page.locator(".tr-row").count()));
  await page.locator(".tr-row").filter({ has: page.locator(".tr-row__src", { hasText: /^Latest posts$/ }) }).locator("textarea").fill("أحدث المقالات"); await wait(300);
  await page.screenshot({ path: join(shots, "v08b-04-translations.png") });
  await closeSheet();
  check("Arabic translation on the canvas", (await f.locator("h2").filter({ hasText: "أحدث المقالات" }).count()) === 1);
  await page.click(".stage-bar--lang button:has-text('Back to')"); await wait(600);
  check("back to the default language", (await f.locator("html").getAttribute("lang")) === "en" && !(await page.isVisible(".stage-bar--lang")));
});

// ---------- Components: states, container sizes, events, library ----------
await step("components", async () => {
  await list.locator("a.l-card").first().dblclick(); await wait(600);
  for (let i = 0; i < 3 && !(await page.isVisible(".group__title:has-text('More states')")); i++) { await page.keyboard.press("Escape"); await wait(250); }
  check("component settings open", await page.isVisible(".group__title:has-text('More states')"));
  await page.click("button:has-text('Active state')"); await wait(300);
  check("Active state variant", (await page.locator(".vchip:has-text('Active')").count()) === 1);
  await page.click("button:has-text('Add container size')"); await wait(300);
  check("container size row", (await page.locator(".cprop:has-text('Up to')").count()) === 1);
  await page.fill("input[aria-label='New event name']", "Selected");
  await page.locator(".group:has(.group__title:has-text('Events')) button:has-text('Add')").click(); await wait(300);
  check("event added", (await page.locator("input[aria-label='Event name']").inputValue()) === "Selected");
  await page.click("button:has-text('Publish to library')"); await wait(400);
  check("published to the shared library (next publish is v2)", await page.isVisible("button:has-text('Publish v2')"));
  await page.screenshot({ path: join(shots, "v08b-05-component.png") });
  await page.click(".stage-bar__done:has-text('Done')"); await wait(500);
  const card = list.locator("a.l-card").nth(1);
  await card.click(); await wait(300);
  await page.click("button[role=switch][aria-label='Active']"); await wait(400);
  check("instance switched to Active", (await card.getAttribute("data-active")) === "true");
  check("instance can wire the Selected event", (await page.locator("select[aria-label='On Selected'] option").allTextContents()).includes("+ New action…"));
  await left("Add");
  check("shared library shelf in Add", await page.isVisible(".shelf__item:has-text('Post card')"));
});

// ---------- CMS: option, reference, slug + drafts ----------
await step("cms", async () => {
  await page.click(".topbar .seg__opt[title=Data]"); await wait(500);
  await page.click(".nav-row:has-text('Authors')").catch(async () => {
    await page.fill("input[aria-label='New collection name']", "Authors");
    await page.locator(".group:has(.group__title:has-text('Collections')) button:has-text('Add')").click();
  });
  await wait(400);
  await page.click("button:has-text('Add record')"); await wait(300);
  await page.fill("input[aria-label='Name row 1']", "Mira Okafor"); await wait(300);
  await page.click(".nav-row:has-text('Posts')"); await wait(400);
  const addField = async (name, type) => { await page.fill("input[aria-label='New field name']", name); await page.selectOption("select[aria-label='New field type']", type); await page.click("button:has-text('Add field')"); await wait(300); };
  await addField("Topic", "option");
  await page.fill("input[aria-label='Topic choices']", "News, Guide"); await wait(300);
  check("option field lists its choices", (await page.locator("select[aria-label='Topic row 1'] option").count()) === 3);
  await page.selectOption("select[aria-label='Topic row 1']", "Guide"); await wait(200);
  await addField("Author", "reference");
  await page.selectOption("select[aria-label='Author collection']", { label: "Authors" }); await wait(300);
  check("reference picks a record from Authors", (await page.locator("select[aria-label='Author row 1'] option").allTextContents()).includes("Mira Okafor"));
  await addField("Permalink", "slug");
  check("slug field can be made from a text field", (await page.locator("select[aria-label='Permalink source'] option").count()) > 1);
  await page.selectOption("select[aria-label='Status row 1']", "draft"); await wait(300);
  check("record marked Draft", (await page.locator(".rstatus--draft").count()) === 1);
  await page.selectOption("select[aria-label='Status row 2']", "scheduled"); await wait(300);
  check("record scheduled with a time", await page.isVisible("input[aria-label='Status row 2 publish time']"));
  await page.screenshot({ path: join(shots, "v08b-06-cms.png") });
  await page.click(".topbar .seg__opt[title=Design]"); await wait(600);
  const editing = await list.locator("a.l-card").count();
  await preview(true);
  const live = await list.locator("a.l-card").count();
  check("draft + scheduled hidden in Preview", editing === 6 && live === 4, `${editing} → ${live}`);
  await preview(false);
});

// ---------- Ruler guides ----------
await step("guides", async () => {
  await page.click("button[aria-label='Rulers']"); await wait(400);
  check("rulers on", await f.locator("#nb-ruler-x").isVisible());
  const box = await page.locator("iframe[title=Canvas]").boundingBox();
  const bar = await page.locator(".topbar").boundingBox();
  const vis = Math.max(box.y, bar.y + bar.height);                    // the ruler stays pinned under the top bar
  const x = box.x + box.width * 0.5, y0 = vis + 5, y1 = vis + 240;
  await page.mouse.move(x, y0); await page.mouse.down(); await page.mouse.move(x, y0 + 40, { steps: 4 }); await page.mouse.move(x, y1, { steps: 8 }); await page.mouse.up(); await wait(400);
  check("drag from the top ruler makes a guide", (await f.locator("#nb-page-guides i.h").count()) === 1);
  const gx = box.x + 5, gy = vis + 300, gx1 = box.x + 300;
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx + 40, gy, { steps: 4 }); await page.mouse.move(gx1, gy, { steps: 8 }); await page.mouse.up(); await wait(400);
  check("drag from the left ruler makes a vertical guide", (await f.locator("#nb-page-guides i.v").count()) === 1);
  await page.screenshot({ path: join(shots, "v08b-07-guides.png") });
  await page.mouse.move(x, y1); await page.mouse.down(); await page.mouse.move(x, y1 - 40, { steps: 4 }); await page.mouse.move(x, y0, { steps: 8 }); await page.mouse.up(); await wait(400);
  check("drag back onto the ruler removes it", (await f.locator("#nb-page-guides i.h").count()) === 0);
  await page.keyboard.press("Control+z"); await wait(400);
  check("undo brings the guide back", (await f.locator("#nb-page-guides i.h").count()) === 1);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
