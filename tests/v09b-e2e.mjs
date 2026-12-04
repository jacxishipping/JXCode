// v0.9b studio flow: HTML + SVG layers (tile, tag, attributes, add inside, inline text, paste HTML/SVG),
// layer CSS rules (presets, children, @media, issues, remove), the site stylesheet (canvas + issues).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4201);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#8E7CF0"/></svg>` : "/* font css */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (t) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${t}')`); await wait(); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(200); };
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(700); };
const settings = async (t) => { if (!(await page.isVisible(".settings__tabs"))) { await page.click("button[title='Project settings']"); await wait(400); } await page.click(`.settings__tabs .seg__opt:has-text('${t}')`); await wait(300); };
const closeSheet = async () => { await page.click(".sheet__close"); await page.waitForSelector(".sheet-dim", { state: "detached" }).catch(() => {}); await wait(200); };
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const css = (loc, prop, pseudo) => loc.evaluate((el, [p, ps]) => getComputedStyle(el, ps || null)[p], [prop, pseudo]);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const selected = () => page.evaluate(() => window.__nbStudio.getState().selectedId);
const layer = (re) => page.locator(".sidebar--left .layer__name", { hasText: re }).first();
const rulesGroup = () => page.locator(".group", { has: page.locator(".group__title", { hasText: /^CSS rules$/ }) });

await page.goto("http://localhost:4201/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

// ---------- HTML element tile: tag, attributes, add inside, inline text ----------
await step("html element", async () => {
  await add("html.element");
  const id = await selected();
  check("HTML element lands on the canvas", (await f.locator(`div[data-nid="${id}"]`).textContent()) === "HTML element");
  check("Inspector shows the tag field", await page.isVisible("input[aria-label='Tag']"));
  await page.fill("input[aria-label='Tag']", "section"); await wait(350);
  const sec = f.locator("section[data-nid]");
  check("tag change re-renders as <section>", (await sec.count()) === 1 && (await sec.textContent()) === "HTML element");
  await left("Layers");
  check("layer is named by its tag (friendly name, v2.7)", await layer(/^Section/).isVisible());
  await page.fill("input[aria-label='New attribute']", "data-kind"); await page.keyboard.press("Enter"); await wait(200);
  await page.fill("input[aria-label='Attribute data-kind']", "promo"); await wait(350);
  check("attribute applied on the canvas", (await f.locator("section[data-kind=promo]").count()) === 1);
  await page.fill("input[aria-label='New attribute']", "id"); await page.keyboard.press("Enter"); await wait(200);
  await page.fill("input[aria-label='Attribute id']", "promo"); await wait(350);
  check("id attribute names the layer", await layer(/^Section · promo/).isVisible());
  await page.fill("input[aria-label='New attribute']", "onclick"); await page.keyboard.press("Enter"); await wait(200);
  await page.fill("input[aria-label='Attribute onclick']", "alert(1)"); await wait(350);
  check("onclick is flagged as skipped", await page.isVisible(".attr-row.is-dropped"));
  check("…and never reaches the canvas", (await sec.getAttribute("onclick")) === null);
  await page.click("button[aria-label='Remove onclick']"); await wait(250);
  check("removing an attribute works", !(await page.isVisible("input[aria-label='Attribute onclick']")));
  await page.locator("select[aria-label='Element to add inside']").selectOption("p"); await wait(100);
  await page.locator("select[aria-label='Element to add inside'] + button").click(); await wait(400);
  check("child <p> added inside + selected", (await f.locator("section#promo > p").count()) === 1 && (await page.inputValue("input[aria-label='Tag']")) === "p");
  check("canvas badge names the tag", (await f.locator("#nb-label").textContent()) === "<p>");
  check("parent's own text gives way to the child", !(await sec.evaluate((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()))));
  const p = f.locator("section#promo > p");
  await p.click(); await wait(150); await p.dblclick(); await wait(250);
  check("double-click edits the text in place", (await f.locator(".nb-editing").count()) === 1);
  await page.keyboard.type("Typed right on the canvas"); await page.keyboard.press("Enter"); await wait(300);
  check("inline text saves", (await p.textContent()) === "Typed right on the canvas");
  await page.screenshot({ path: join(shots, "v09b-01-html-element.png") });
});

// ---------- SVG drawing tile ----------
await step("svg tile", async () => {
  await page.keyboard.press("Escape"); await wait(150);
  await add("html.svg");
  const svg = f.locator("svg[data-nid]").last();
  check("SVG drawing lands on the canvas", await svg.isVisible());
  const ns = await f.locator("svg[data-nid] circle").last().evaluate((el) => el.namespaceURI);
  check("shapes are real SVG elements", ns === "http://www.w3.org/2000/svg", ns);
  check("gradient fill resolves", (await css(f.locator("svg[data-nid] circle").last(), "fill")).startsWith("url("));
  check("tag field hidden for the <svg> root", !(await page.isVisible("input[aria-label='Tag']")));
  const opts = await page.locator("select[aria-label='Element to add inside'] option").allTextContents();
  check("inside an <svg> you add shapes", opts.includes("<rect>") && opts.includes("<path>") && !opts.includes("<div>"), opts.slice(0, 5).join(","));
  await page.locator("select[aria-label='Element to add inside']").selectOption("rect"); await page.locator("select[aria-label='Element to add inside'] + button").click(); await wait(400);
  check("<rect> drawn inside the svg", (await f.locator("svg[data-nid] rect").count()) === 1);
  const fillVal = await page.inputValue("input[aria-label='Attribute fill']");
  await page.fill("input[aria-label='Attribute fill']", "#ff0000"); await wait(300);
  check("editing a shape attribute repaints it", (await css(f.locator("svg[data-nid] rect"), "fill")) === "rgb(255, 0, 0)", fillVal);
  const tags = await page.locator("input[aria-label='Tag']").inputValue();
  check("child of svg shows its SVG tag", tags === "rect");
});

// ---------- Paste HTML / SVG ----------
await step("paste html", async () => {
  await page.keyboard.press("Escape"); await wait(150);
  await left("Add");
  await page.click(".lib-group__act:has-text('Paste HTML or SVG')"); await wait(400);
  check("paste sheet opens", await page.isVisible("textarea[aria-label='HTML to import']"));
  await page.fill("textarea[aria-label='HTML to import']", `<ul class="list"><li>One</li><li>Two <b>bold</b>!</li></ul>
<svg viewBox="0 0 10 10" width="40"><circle cx="5" cy="5" r="4" fill="rgb(0, 128, 0)"/></svg>
<button type="button" onclick="steal()">Hi</button><script>alert(1)</script>`);
  await page.click(".html-import__go button"); await wait(150);
  const toast = await page.evaluate(() => window.__nbStudio.getState().toast ?? "");
  await wait(450);
  check("sheet closes after adding", !(await page.isVisible("textarea[aria-label='HTML to import']")));
  const ul = f.locator("ul.list[data-nid]");
  check("list arrives with its class + items", (await ul.count()) === 1 && (await ul.locator("> li").count()) === 2);
  check("mixed text keeps its runs", ((await ul.locator("> li").nth(1).textContent()) ?? "") === "Two bold!" && (await ul.locator("> li b").count()) === 1);
  check("pasted svg is real SVG", (await f.locator("svg[viewBox='0 0 10 10'] circle").evaluate((el) => el.namespaceURI)) === "http://www.w3.org/2000/svg");
  check("button kept, its onclick left out", (await f.locator("button[data-nid]", { hasText: "Hi" }).count()) === 1 && (await f.locator("button[data-nid]", { hasText: "Hi" }).getAttribute("onclick")) === null);
  check("no script came along", (await f.locator("#nb-root script").count()) === 0);
  check("toast says what was skipped", /Added 3 layers from HTML · skipped 2 \(/.test(toast) && toast.includes("<script>") && toast.includes("onclick on <button>"), toast);
  await left("Layers");
  check("layers named by tag + class", await layer(/^List · list/).isVisible());
  await page.screenshot({ path: join(shots, "v09b-02-pasted.png") });
});

// ---------- CSS rules on a layer ----------
await step("css rules", async () => {
  await layer(/^List · list/).click(); await wait(300);
  await tab("Style");
  const grp = rulesGroup();
  await grp.scrollIntoViewIfNeeded();
  check("CSS rules group in Style", await grp.isVisible());
  await grp.locator(".chip", { hasText: /^Children$/ }).click(); await wait(300);
  check("preset adds a & > * rule", (await grp.locator("input[aria-label='Rule selector']").first().inputValue()) === "& > *");
  await grp.locator("textarea[aria-label='Rule declarations']").first().fill("letter-spacing: 3px;"); await wait(400);
  const li = f.locator("ul.list > li").first();
  check("rule styles the children on the canvas", (await css(li, "letterSpacing")) === "3px", await css(li, "letterSpacing"));
  await grp.locator(".chip", { hasText: /^Phone$/ }).click(); await wait(300);
  check("Phone preset fills the @media condition", (await grp.locator("input[aria-label='Rule condition']").nth(1).inputValue()) === "@media (max-width: 599px)");
  await grp.locator("textarea[aria-label='Rule declarations']").nth(1).fill("background-color: rgb(255, 0, 0);"); await wait(400);
  const ul = f.locator("ul.list");
  check("@media rule off at desktop width", (await css(ul, "backgroundColor")) !== "rgb(255, 0, 0)");
  await device("Phone");
  check("@media rule on at phone width", (await css(f.locator("ul.list"), "backgroundColor")) === "rgb(255, 0, 0)", await css(f.locator("ul.list"), "backgroundColor"));
  await device("Desktop");
  await grp.locator(".chip", { hasText: /^::before$/ }).click(); await wait(300);
  await grp.locator("textarea[aria-label='Rule declarations']").nth(2).fill('content: "★"; color: rgb(0, 0, 255);'); await wait(400);
  check("::before rule draws a pseudo-element", (await css(f.locator("ul.list"), "content", "::before")) === '"★"');
  await grp.locator("input[aria-label='Rule selector']").nth(2).fill("&::before {"); await wait(300);
  check("bad selector flags the rule", (await grp.locator(".css-rule.has-issue").count()) === 1 && /can't contain/.test((await grp.locator(".css-rule.has-issue .hint").textContent()) ?? ""));
  await grp.locator("button[aria-label='Remove rule']").nth(2).click(); await wait(300);
  check("removing the rule drops it", (await grp.locator(".css-rule").count()) === 2);
  const find = (n) => (n.props?.attrs?.class === "list" ? n : (n.children ?? []).map(find).find(Boolean));
  const n = find((await proj()).pages[0].root);
  check("pasted layers never land inside a drawing", await f.locator("ul.list").evaluate((el) => !el.closest("svg") && el.namespaceURI === "http://www.w3.org/1999/xhtml"));
  check("rules saved on the layer", n?.rules?.length === 2 && n.rules[1].at === "@media (max-width: 599px)", JSON.stringify(n?.rules ?? null).slice(0, 140));
  await page.keyboard.press("Control+z"); await wait(300);
  check("undo brings the removed rule back", (await grp.locator(".css-rule").count()) === 3);
  await page.screenshot({ path: join(shots, "v09b-03-rules.png") });
});

// ---------- Site stylesheet ----------
await step("site stylesheet", async () => {
  await settings("Code");
  check("Site stylesheet sits in Code settings", await page.isVisible("textarea[aria-label='Site stylesheet']"));
  await page.fill("textarea[aria-label='Site stylesheet']", ".list { border: 3px solid rgb(0, 0, 255); }\n@keyframes float { 50% { translate: 0 -6px; } }"); await wait(500);
  check("stylesheet applies on the canvas", (await css(f.locator("ul.list"), "borderTopColor")) === "rgb(0, 0, 255)");
  check("stylesheet loads after everything else", await f.locator("head").evaluate((h) => h.lastElementChild?.id === "nb-site-css"));
  check("no issues for valid CSS", (await page.locator(".css-issue").count()) === 0);
  await page.fill("textarea[aria-label='Site stylesheet']", ".list { border: 3px solid rgb(0, 0, 255);"); await wait(400);
  check("unclosed block flagged", /isn't closed/.test((await page.locator(".css-issue").first().textContent()) ?? ""));
  await page.fill("textarea[aria-label='Site stylesheet']", ".list { border: 3px solid rgb(0, 0, 255); }"); await wait(300);
  check("saved to the project", (await proj()).site?.css?.includes("rgb(0, 0, 255)"));
  await page.screenshot({ path: join(shots, "v09b-04-stylesheet.png") });
  await closeSheet();
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
