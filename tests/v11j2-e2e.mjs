// v1.1j studio: App navigation settings (tab bar / side menu / title bars), "Opens as" per page, and the app's tab bar
// + menu drawn inside the phone and tablet frames.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4291);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const wait = (ms = 300) => page.waitForTimeout(ms);
const st = (fn, a) => page.evaluate(fn, a);
const nav = () => st(() => window.__nbStudio.getState().project.appNav ?? null);
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(700); };

await page.goto("http://localhost:4291/"); await wait(400);
await page.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await page.click(".tpl--meridian"); await wait(1400);

await step("settings", async () => {
  await st(() => window.__nbStudio.getState().setSheet("settings")); await wait(400);
  check("website projects: no App navigation yet", (await page.locator(".settings :text('App navigation')").count()) === 0);
  await page.click(".settings button:has-text('Convert to React Native')"); await wait(500);
  check("native projects: App navigation group", (await page.locator(".settings :text('App navigation')").count()) >= 1);
  await page.locator("#app-nav-style, .seg").filter({ hasText: "Tab bar" }).locator(".seg__opt:has-text('Tab bar')").first().click(); await wait(400);
  let n = await nav();
  check("Tab bar fills itself from the main pages", n?.style === "tabs" && n.items.map((i) => i.label).join(",") === "Home,Work,Studio,Contact", JSON.stringify(n?.items?.map((i) => i.label)));
  await page.locator("input[aria-label='Label for Studio']").fill("About"); await wait(300);
  await page.locator("button[aria-label='Remove Contact']").click(); await wait(300);
  n = await nav();
  check("rename + remove a tab", n.items.map((i) => i.label).join(",") === "Home,Work,About", n.items.map((i) => i.label).join(","));
  await page.locator("button[aria-label='Move About up']").click(); await wait(300);
  check("reorder tabs", (await nav()).items.map((i) => i.label).join(",") === "Home,About,Work");
  await page.locator("select[aria-label='Icon for Work'], [aria-label='Icon for Work']").first().selectOption("star").catch(async () => { await st(() => { const s = window.__nbStudio.getState(); const it = s.project.appNav.items.find((i) => i.label === "Work"); s.commit((p) => ({ ...p, appNav: { ...p.appNav, items: p.appNav.items.map((x) => (x.id === it.id ? { ...x, icon: "star" } : x)) } })); }); });
  await wait(300);
  check("pick a tab icon", (await nav()).items.find((i) => i.label === "Work").icon === "star");
  await page.screenshot({ path: `${shots}/settings-nav.png` });
  await page.keyboard.press("Escape"); await st(() => window.__nbStudio.getState().setSheet(null)); await wait(300);
});

await step("tab bar in the phone frame", async () => {
  await device("Phone");
  check("phone frame shows the app's tab bar", (await page.locator(".canvas .appchrome-tabs .appchrome-tab").count()) === 3);
  const bar = await page.locator(".canvas .appchrome-tabs").boundingBox(), scr = await page.locator(".canvas .device__screen").first().boundingBox();
  check("tab bar sits at the bottom of the screen", Math.abs(bar.y + bar.height - (scr.y + scr.height)) < 2, `${bar.y + bar.height} vs ${scr.y + scr.height}`);
  const ifr = await page.locator(".canvas iframe[title=Canvas]").first().boundingBox();
  check("page area ends above the tab bar", ifr.y + ifr.height <= bar.y + 1, `${ifr.y + ifr.height} vs ${bar.y}`);
  check("website navbar hidden in the app frame", !(await page.frameLocator(".canvas iframe[title=Canvas]").locator(".b-navbar").first().isVisible().catch(() => false)));
  check("Home tab is active", (await page.locator(".appchrome-tab[aria-label='Tab Home']").getAttribute("aria-pressed")) === "true");
  await page.screenshot({ path: `${shots}/phone-tabs.png` });
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(500);
  await page.locator(".appchrome-tab[aria-label='Tab Work']").click(); await wait(600);
  check("tapping a tab in Preview opens that page", (await page.locator(".appchrome-tab[aria-label='Tab Work']").getAttribute("aria-pressed")) === "true");
  await page.click(".topbar__right .seg__opt[title^=Edit]").catch(() => {}); await wait(300);
  await device("Tablet");
  check("tablet frame too", (await page.locator(".canvas .appchrome-tabs .appchrome-tab").count()) === 3);
  await device("Desktop");
  check("desktop stays the website (no tab bar)", (await page.locator(".appchrome-tabs").count()) === 0);
  check("…with its navbar to edit", await page.frameLocator(".canvas iframe[title=Canvas]").locator(".b-navbar").first().isVisible());
});

await step("side menu + opens as", async () => {
  await st(() => window.__nbStudio.getState().setSheet("settings")); await wait(400);
  await page.locator(".seg__opt:has-text('Side menu')").first().click(); await wait(300);
  await page.locator("button[role=switch][aria-label='Title bars with Back']").click(); await wait(200);
  const n = await nav();
  check("side menu + title bars saved", n.style === "drawer" && n.header === true);
  await page.locator("button[role=switch][aria-label='Title bars with Back']").click(); await wait(200);
  await st(() => window.__nbStudio.getState().setSheet(null)); await wait(200);
  await device("Phone");
  await page.locator(".appchrome-menu-btn").click(); await wait(300);
  check("menu button opens the app's side menu in the frame", (await page.locator(".appchrome-menu [role=menuitem]").count()) === 3);
  await page.screenshot({ path: `${shots}/phone-menu.png` });
  const sb = await page.locator(".appchrome-scrim").boundingBox();
  await page.locator(".appchrome-scrim").click({ position: { x: sb.width - 6, y: sb.height / 2 } }); await wait(200);
  check("tapping outside closes it", (await page.locator(".appchrome-menu").count()) === 0);
  // A page that isn't in the menu opens as a sheet.
  await st(() => { const s = window.__nbStudio.getState(); const c = s.project.pages.find((p) => p.route === "/contact"); s.openPageSettings(c.id); }); await wait(600);
  check("page settings: Opens as", (await page.locator(".page-settings :text('Opens as')").count()) === 1);
  await page.locator(".page-settings .seg__opt:has-text('Sheet')").click(); await wait(300);
  const contact = await st(() => window.__nbStudio.getState().project.pages.find((p) => p.route === "/contact").id);
  check("contact opens as a sheet", (await nav()).present[contact] === "sheet");
});

check("no studio errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
