// Studio: components (instances, props, variants, master editing) + CMS (collection lists, CMS pages).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4185);
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4", "#D9B48F", "#A8754F", "#E3C9A8"]; let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage(); const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` }));
await page.goto("http://localhost:4185/"); await page.waitForTimeout(300);
await openFixture(page, "blog"); await page.waitForTimeout(1000);
const f = page.frameLocator("iframe[title=Canvas]");
const list = f.locator(".l-collection").first();
check("collection list repeats the card for 6 posts", (await list.locator("a.l-card").count()) === 6);
check("cards show item data", (await list.locator("h3").first().textContent()) === "Designing for thumbs first");
check("no issues on the template", (await page.locator(".icon-btn__badge").count()) === 0);
await page.screenshot({ path: join(shots, "cms-01-home.png") });

// select an instance
await list.locator("a.l-card").nth(1).click(); await page.waitForTimeout(250);
check("click selects the instance", /Instance of Post card/.test(await page.locator(".insp-head p").textContent()));
check("instance props are bound to item fields", (await page.locator(".row:has-text('Title') select").first().inputValue()) === "item.title");
await page.screenshot({ path: join(shots, "cms-02-instance.png") });

// editor's pick uses Featured
const pick = f.locator(".l-collection").nth(1).locator("a.l-card");
check("Featured variant renders as a row", (await pick.evaluate((el) => getComputedStyle(el).flexDirection)) === "row");
await pick.click(); await page.waitForTimeout(200);
await page.locator(".row:has-text('Look') .seg__opt:has-text('Default')").click(); await page.waitForTimeout(250);
check("switching the instance variant", (await pick.evaluate((el) => getComputedStyle(el).flexDirection)) === "column");
await page.keyboard.press("Control+z"); await page.waitForTimeout(250);
check("undo variant switch", (await pick.evaluate((el) => getComputedStyle(el).flexDirection)) === "row");

// edit the master
await list.locator("a.l-card").first().dblclick(); await page.waitForTimeout(500);
check("double-click opens the component", await page.isVisible(".stage-bar:has-text('Post card')") && (await f.locator(".nb-stage").count()) === 1);
await page.click(".vchip:has-text('Featured')"); await page.waitForTimeout(300);
check("variant chip previews Featured on the master", (await f.locator(".nb-stage a.l-card, .nb-stage .l-card").first().evaluate((el) => getComputedStyle(el).flexDirection)) === "row");
await page.click(".vchip:has-text('Default')"); await page.waitForTimeout(200);
await f.locator(".nb-stage h3").click(); await page.waitForTimeout(200);
await page.screenshot({ path: join(shots, "cms-03-master.png") });
check("master layers are editable (heading selected)", (await page.locator(".insp-name").inputValue()) === "Heading");
check("◆ exposed prop shows on the heading", await page.isVisible(".expose--on:has-text('Title')"));
await page.locator(".row:has-text('Text') textarea, .row:has-text('Text') input").first().fill("Master title"); await page.waitForTimeout(200);
await page.click(".vchip--add"); await page.waitForTimeout(250);
check("add variant", await page.isVisible(".vchip.is-on:has-text('Variant')"));
await page.click(".insp-tabs .seg__opt:has-text('Style')"); await page.waitForTimeout(150);
check("style tab edits the variant", await page.isVisible(".bp-bar--variant"));
await page.click(".stage-bar__done"); await page.waitForTimeout(400);
check("Done returns to the page", !(await page.isVisible(".stage-bar:has-text('Post card')")) && (await list.locator("a.l-card").count()) === 6);
check("bound instances keep item titles over the master default", (await list.locator("h3").first().textContent()) === "Designing for thumbs first");

// create a component from a selection
await f.locator("h2:has-text('Latest posts')").click(); await page.waitForTimeout(150);
await page.keyboard.press("Control+Alt+k"); await page.waitForTimeout(300);
check("Ctrl+Alt+K turns a layer into a component", /Instance of/.test(await page.locator(".insp-head p").textContent()));
await page.click(".sidebar--left .seg__opt:has-text('Add')"); await page.waitForTimeout(150);
check("library lists your components", (await page.locator(".lib-tile--cmp").count()) === 2);

// collection list settings
await page.click(".sidebar--left .seg__opt:has-text('Layers')"); await page.waitForTimeout(150);
await page.locator(".layer", { hasText: "Collection list" }).first().click(); await page.waitForTimeout(200);
await page.click(".insp-tabs .seg__opt:has-text('Content')").catch(() => {});
await page.locator(".row:has-text('Order') .seg__opt:has-text('Asc')").click(); await page.waitForTimeout(250);
check("sort order applies live", (await list.locator("h3").first().textContent()) === "Export the code, keep your options");
await page.keyboard.press("Control+z"); await page.waitForTimeout(200);

// CMS page
await page.selectOption(".topbar__center .page-pill select", { label: "Post (CMS)" }); await page.waitForTimeout(500);
check("CMS page shows the first item", (await f.locator("h1").textContent()) === "Designing for thumbs first");
const opts = await page.locator(".stage-bar--cms select option").allTextContents();
await page.selectOption(".stage-bar--cms select", { label: opts[2] }); await page.waitForTimeout(300);
check("preview picker switches the item", (await f.locator("h1").textContent()) === opts[2], opts[2]);
check("URL bar shows the item route", /\/blog\/motion-that-earns/.test(await page.locator(".device__url").textContent()));
await page.screenshot({ path: join(shots, "cms-04-post.png") });

// preview: card click opens its item page
await page.selectOption(".topbar__center .page-pill select", { label: "Home" }); await page.waitForTimeout(400);
await page.click(".topbar__right .seg__opt[title^=Preview]"); await page.waitForTimeout(500);
await f.locator(".l-collection").first().locator("a.l-card").nth(3).click(); await page.waitForTimeout(400);
check("preview: card opens the right CMS page", (await f.locator("h1").textContent()) === "Components without the ceremony");
await page.click(".topbar__right .seg__opt[title^=Edit]"); await page.waitForTimeout(300);

// pages panel
await page.click(".sidebar--left .seg__opt:has-text('Pages')"); await page.waitForTimeout(150);
check("pages panel shows CMS + components", (await page.locator(".cms-chip").count()) === 1 && (await page.locator(".page-row__icon--cmp").count()) === 2);
await page.screenshot({ path: join(shots, "cms-05-pages.png") });

// export
await page.click("button[title='Project settings']"); await page.waitForTimeout(400);
const [dl] = await Promise.all([page.waitForEvent("download"), page.click(".settings button:has-text('Export code')")]);
const files = await page.evaluate(() => window.__lastExport);
check("export has components + CMS runtime", files.includes("src/components/user/PostCard.tsx") && files.includes("src/runtime/query.tsx") && files.includes("src/pages/PostPage.tsx"), dl.suggestedFilename());
check("no runtime errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
