// v1.1n plain HTML / CSS export: Meridian exported as static pages + styles.css + wren.js, served by a dumb static
// server (and opened from disk). Checks the markup without JavaScript, then motion, tabs, carousel, counters,
// accordions, actions (buttons navigate through the logic engine), forms, 404 and the studio entry points.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4301, SITE = 4302, HOOK = 4303;
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);

// A form endpoint to send to.
const got = [];
const hook = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { if (q.method === "POST") got.push(JSON.parse(b || "{}")); r.writeHead(q.method === "OPTIONS" ? 204 : 200, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, accept", "content-type": "application/json" }); r.end("{}"); }); }).listen(HOOK);
await studio.evaluate((url) => {
  const s = window.__nbStudio.getState();
  s.commit((p) => { const walk = (n) => n.type === "block.contactForm" ? { ...n, props: { ...n.props, endpoint: url, successText: "Got it, thanks!" } } : { ...n, children: n.children?.map(walk) }; return { ...p, pages: p.pages.map((pg) => ({ ...pg, root: walk(pg.root) })) }; });
}, `http://127.0.0.1:${HOOK}/hook`);

// Variables + formulas + Show when: a click counter on the home page.
await studio.evaluate(() => window.__nbStudio.getState().commit((p) => {
  const home = p.pages.find((x) => x.route === "/");
  const box = { id: "live_box", type: "layout.stack", props: {}, children: [
    { id: "live_btn", type: "element.button", props: { label: "Bump", variant: "primary", size: "md", onClick: "bump" } },
    { id: "live_txt", type: "element.text", props: { text: "Clicks: 0", size: "md" }, bind: { text: "=concat('Clicks: ', state.clicks)" } },
    { id: "live_if", type: "element.text", props: { text: "More than one click!", size: "md" }, visibleIf: [{ source: "state.clicks", op: "gt", value: "1" }] },
  ] };
  return { ...p, logic: { ...p.logic, state: [...p.logic.state, { key: "clicks", type: "number", initial: 0 }], actions: [...p.logic.actions, { id: "bump", name: "Bump", steps: [{ kind: "increment", key: "clicks", by: 1 }] }] },
    pages: p.pages.map((pg) => (pg === home ? { ...pg, root: { ...pg.root, children: [box, ...(pg.root.children ?? [])] } } : pg)) };
}));
const dir = "/tmp/wren-v11n-site";
let files = {};
await step("export", async () => {
  files = await studio.evaluate(() => window.__wrenHtmlSite(window.__nbStudio.getState().project));
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); }
  const keys = Object.keys(files);
  check("a folder per page", ["index.html", "work/index.html", "studio/index.html", "contact/index.html", "404.html"].every((k) => keys.includes(k)), keys.join(" "));
  check("one stylesheet + wren.js + the logic engine", ["styles.css", "wren.js", "wren-logic.js", "README.md", "robots.txt"].every((k) => keys.includes(k)));
  const home = files["index.html"];
  check("real markup in the page (not an empty root)", /<h1[^>]*>[\s\S]*Brands that/.test(home) && home.includes("b-navbar__link"));
  check("per-page SEO head", /<title>Work · Meridian Studio<\/title>/.test(files["work/index.html"]) && files["work/index.html"].includes('og:title'));
  check("relative links + stylesheet", files["work/index.html"].includes('href="../styles.css"') && files["work/index.html"].includes('href="../contact/"') && home.includes('href="./work/"'));
  check("no editor leftovers", !/data-nid|nb-hover|nb-selected/.test(home));
  check("no React, no build step", !/react|type="module"/i.test(home));
});

const T = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".txt": "text/plain" };
const site = http.createServer((q, r) => {
  let f = join(dir, decodeURIComponent(q.url.split("?")[0]));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { r.writeHead(404, { "content-type": "text/html" }); return r.end(readFileSync(join(dir, "404.html"))); }
  r.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream" }); r.end(readFileSync(f));
}).listen(SITE);
const B = `http://localhost:${SITE}`;

await step("without JavaScript", async () => {
  const c = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); await p.goto(`${B}/`);
  check("headline readable with no JS", (await p.locator("h1").innerText()).includes("Brands that"));
  check("styles load (theme background)", (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) !== "rgba(0, 0, 0, 0)");
  await p.click(".b-navbar__link:has-text('Work')"); await p.waitForLoadState();
  check("plain links between pages", new URL(p.url()).pathname === "/work/" && /Work/.test(await p.title()));
  await c.close();
});

const vctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(vctx);
const v = await vctx.newPage(); v.setDefaultTimeout(6000);
v.on("pageerror", (e) => errors.push(`site: ${e.message}`)); v.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`site console: ${m.text()}`); });
const wait = (ms = 300) => v.waitForTimeout(ms);

await step("motion + widgets", async () => {
  await v.goto(`${B}/`); await wait(1800);
  check("wren.js running", (await v.evaluate(() => document.documentElement.classList.contains("wren-js"))));
  check("appear on scroll: the hero came in", (await v.locator("[data-appear].is-in, [data-appeared]").count()) >= 4);
  const tabs = v.locator(".l-tabs").first();
  await tabs.scrollIntoViewIfNeeded(); await wait(400);
  const panes = tabs.locator(":scope > .l-tabs__pane");
  check("every tab is in the page, one shown", (await panes.count()) === 4 && (await tabs.locator(":scope > .l-tabs__pane:not([hidden])").count()) === 1);
  await tabs.locator(".l-tabs__tab").nth(2).click(); await wait(200);
  check("tab click switches the pane", (await panes.nth(2).isVisible()) && !(await panes.nth(0).isVisible()) && (await tabs.locator(".l-tabs__tab").nth(2).getAttribute("aria-selected")) === "true");
  const counter = v.locator(".el-counter").first();
  await counter.scrollIntoViewIfNeeded(); await wait(2200);
  check("counter counts up to its number", (await counter.innerText()).trim() === "16 weeks", await counter.innerText());
  const accIdx = await v.evaluate(() => [...document.querySelectorAll("details.l-accordion")].findIndex((d) => !d.open));
  const acc = v.locator("details.l-accordion").nth(Math.max(0, accIdx));
  if (await acc.count()) { await acc.scrollIntoViewIfNeeded(); await acc.locator("summary").click(); await wait(200); check("accordion opens (plain details)", await acc.evaluate((d) => d.open)); }
  await v.screenshot({ path: `${shots}/home.png` });
});

await step("variables + Show when", async () => {
  await v.goto(`${B}/`); await wait(1200);
  check("hidden layer is in the page, hidden", (await v.locator("wren-if[hidden] >> text=More than one click!").count()) === 1 && !(await v.locator("text=More than one click!").isVisible()));
  await v.click("button:has-text('Bump')"); await wait(200);
  check("bound text follows the variable", (await v.locator("p:has-text('Clicks:')").first().innerText()).trim() === "Clicks: 1", await v.locator("p:has-text('Clicks:')").first().innerText());
  check("still hidden at 1", !(await v.locator("text=More than one click!").isVisible()));
  await v.click("button:has-text('Bump')"); await wait(200);
  check("Show when turns it on at 2", await v.locator("text=More than one click!").isVisible() && (await v.locator("p:has-text('Clicks:')").first().innerText()).trim() === "Clicks: 2");
});

await step("carousel", async () => {
  await v.goto(`${B}/studio/`); await wait(800);
  let c = v.locator(".l-carousel");
  if (!(await c.count())) { await v.goto(`${B}/work/`); await wait(800); c = v.locator(".l-carousel"); }
  if (!(await c.count())) { await v.goto(`${B}/`); await wait(800); c = v.locator(".l-carousel"); }
  check("carousel present", (await c.count()) >= 1);
  await c.first().scrollIntoViewIfNeeded(); await wait(400);
  const left0 = await c.first().locator(".l-carousel__track").evaluate((t) => t.scrollLeft);
  await c.first().locator(".l-carousel__arrow--next").click(); await wait(900);
  const left1 = await c.first().locator(".l-carousel__track").evaluate((t) => t.scrollLeft);
  check("next arrow slides", left1 > left0, `${left0} → ${left1}`);
  check("dots follow", (await c.first().locator(".l-carousel__dots > button.is-on").count()) === 1);
});

await step("actions", async () => {
  await v.goto(`${B}/`); await wait(1500);
  await v.click("button:has-text('Start a project')"); await v.waitForURL(/\/contact\/$/, { timeout: 4000 });
  check("button action navigates (logic engine)", new URL(v.url()).pathname === "/contact/");
});

await step("forms", async () => {
  const f = v.locator(".b-contact__form");
  check("contact form on the page", (await f.count()) === 1);
  await f.locator("input[name=name]").fill("Asha"); await f.locator("input[name=email]").fill("asha@example.com"); await f.locator("textarea[name=message]").fill("Hello");
  await f.locator("button[type=submit]").click(); await wait(800);
  check("sent to the endpoint as JSON", got.length === 1 && got[0].values.email === "asha@example.com", JSON.stringify(got[0] ?? {}));
  check("says thanks", (await v.locator(".b-contact__ok").innerText()).includes("Got it, thanks!"));
});

await step("404 + phone layout", async () => {
  const r = await v.goto(`${B}/nope`);
  check("missing pages get 404.html", r.status() === 404 && (await v.locator("h1").innerText()).length > 0);
  const m = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }); await stub(m);
  const mp = await m.newPage(); await mp.goto(`${B}/`); await mp.waitForTimeout(1500);
  check("phone: menu button instead of links", await mp.locator(".b-navbar__toggle").isVisible() && !(await mp.locator(".b-navbar__links").isVisible()));
  await mp.click(".b-navbar__toggle"); await mp.waitForTimeout(300);
  check("phone menu opens (plain HTML details)", await mp.locator(".b-navbar__sheet-link:has-text('Work')").isVisible());
  check("no sideways scroll on phones", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await mp.screenshot({ path: `${shots}/phone.png` });
  await m.close();
});

await step("opened from disk", async () => {
  const d = await vctx.newPage(); await d.goto(`file://${dir}/work/index.html`); await d.waitForTimeout(800);
  check("styles from disk", (await d.evaluate(() => getComputedStyle(document.querySelector(".b-navbar")).position)) !== "static" || (await d.evaluate(() => getComputedStyle(document.body).backgroundColor)) !== "rgba(0, 0, 0, 0)");
  await d.click(".b-navbar__link:has-text('Contact')"); await d.waitForTimeout(500);
  check("links open the folder's index.html", d.url().endsWith("/contact/index.html"), d.url());
  await d.close();
});

await step("studio entry points", async () => {
  await studio.keyboard.press("Control+k"); await studio.waitForTimeout(300);
  await studio.keyboard.type("plain HTML"); await studio.waitForTimeout(300);
  check("palette: Export as plain HTML", (await studio.locator("text=Export as plain HTML / CSS site").count()) >= 1);
  await studio.keyboard.press("Escape");
  const dl = studio.waitForEvent("download", { timeout: 8000 });
  await studio.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: "html" } })));
  await studio.waitForTimeout(300);
  await studio.click(".topbar button:has-text('Export')");
  const d = await dl;
  check("HTML projects export a -html.zip", d.suggestedFilename().endsWith("-html.zip"), d.suggestedFilename());
  const list = await studio.evaluate(() => window.__lastExport);
  check("zip has pages + assets folder layout", list.includes("index.html") && list.includes("work/index.html") && list.includes("styles.css"), list.slice(0, 8).join(" "));
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close(); site.close(); hook.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
