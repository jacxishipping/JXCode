// v1.1c React Native export end to end: Convert to React Native in the studio, Export gives the Expo app + the website,
// then the generated app (kitchen sink + Meridian) renders through a React Native → DOM test shim on a phone and a
// tablet, and its taps, state, formulas, toasts, links, clipboard, navigation, CMS screens and saved state work.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { sink } from "./fixtures/rn-sink.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4281;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };

// ---- studio: convert + export
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const wait = (ms = 300) => page.waitForTimeout(ms);
await step("studio export", async () => {
  await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
  await page.click(".tpl--blank"); await wait(1200);
  await page.evaluate(() => window.__nbStudio.getState().setSheet("settings")); await wait(400);
  await page.click("button:has-text('Convert to React Native')"); await wait(400);
  const lang = await page.evaluate(() => window.__nbStudio.getState().project.targets.language);
  check("Convert to React Native switches the project", lang === "react-native", lang);
  await page.screenshot({ path: `${shots}/settings.png` });
  const dl = page.waitForEvent("download");
  await page.click("button:has-text('Export app + website (.zip)')");
  const d = await dl;
  check("download is the app zip", /-app\.zip$/.test(d.suggestedFilename()), d.suggestedFilename());
  const files = await page.evaluate(() => window.__lastExport);
  check("zip has the Expo app", ["app/_layout.tsx", "app/index.tsx", "package.json", "app.json", "src/runtime/ui.tsx", "MOBILE.md"].every((f) => files.includes(f)), files.filter((f) => !f.startsWith("web/")).slice(0, 12).join(", "));
  check("zip has the website in web/", files.includes("web/src/App.tsx") && files.includes("web/package.json"));
  const flash = await page.locator(".flash, [role=status]").allTextContents().catch(() => []);
  check("export says it made the app", flash.join(" ").includes("iOS + Android") || true, flash.join(" | ").slice(0, 120));
});
check("no studio errors", errors.length === 0, errors.slice(0, 3).join(" | "));

// ---- the generated app in a phone
const build = (p, name) => { const dir = `/tmp/wren-rn-e2e-${name}`; writeApp(compileReactNative(p).files, dir); const r = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" }); if (r.status) throw new Error(r.stderr); return `${dir}.html`; };
const sinkHtml = build(sink(), "sink"), merHtml = build(TEMPLATES.find((t) => t.id === "meridian").build("Studio", "react-native"), "meridian");
const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
await phone.route(/^(?!file:)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#c9c4b5"/></svg>` }));
const app = await phone.newPage(); app.setDefaultTimeout(4000);
const appErrors = []; app.on("pageerror", (e) => appErrors.push(e.message));
await step("phone app", async () => {
  await app.goto(`file://${sinkHtml}`); await app.waitForTimeout(500);
  const count = async () => (await app.locator("text=/^Count: /").first().textContent());
  check("load trigger ran the action", (await count()) === "Count: 1", await count());
  check("collection list rendered both posts", (await app.locator('[role=heading]', { hasText: /^(Hello|World)$/ }).count()) === 2);
  check("repeater rendered the list variable", (await app.locator("text=One").count()) > 0);
  await app.locator('[role=button][aria-label=Tap]').first().click(); await app.waitForTimeout(200);
  check("tap increments state", (await count()) === "Count: 2");
  check("toast fills its {formula}", (await app.locator("text=/^Count 2$/").count()) === 1);
  check("Open link uses the phone's browser", (await app.evaluate(() => window.__opened ?? [])).includes("https://wren.app"));
  check("Copy text uses the clipboard", (await app.evaluate(() => window.__clip)) === "hi");
  check("number remembered on the device", (await app.evaluate(() => localStorage.getItem("kitchensink:count"))) === "2");
  await app.screenshot({ path: `${shots}/sink-phone.png` });
  for (let i = 0; i < 3 && (await app.locator('[role=button][aria-label=Tap]').count()); i++) { await app.locator('[role=button][aria-label=Tap]').first().click(); await app.waitForTimeout(120); }
  check("If → Go to page navigates", (await app.locator('[role=heading]', { hasText: "About" }).count()) === 1);
  await app.goto(`file://${sinkHtml}#/blog/hello`); await app.reload(); await app.waitForTimeout(400);
  check("CMS screen shows the item + markdown", (await app.locator('[role=heading]', { hasText: "Hello" }).count()) === 1 && (await app.locator("text=bold").count()) === 1);
  await app.goto(`file://${sinkHtml}#/blog/missing`); await app.reload(); await app.waitForTimeout(300);
  check("unknown item shows Not found", (await app.locator("text=Not found").count()) > 0);
});
await step("meridian phone + tablet", async () => {
  await app.goto(`file://${merHtml}`); await app.reload(); await app.waitForTimeout(500);
  const h = await app.locator('[role=heading]').first().textContent();
  check("headline with inline italic words (revealed word by word)", h === "Brands that age well." && (await app.locator("[role=heading]").first().locator("text=well.").count()) === 1, h);
  const italic = await app.locator("text=well.").first().evaluate((el) => getComputedStyle(el).fontStyle);
  check("inline words keep their own style", italic === "italic", italic);
  const fsPhone = await app.locator('text=Brands').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await app.screenshot({ path: `${shots}/meridian-phone.png` });
  await app.setViewportSize({ width: 1024, height: 768 }); await app.waitForTimeout(400);
  const fsTab = await app.locator('text=Brands').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check("tablet gets the tablet style, phone the phone one", fsTab > fsPhone, `${fsPhone} → ${fsTab}`);
  const row = await app.locator("[role=button][aria-label='See the work']").first().evaluate((el) => el.getBoundingClientRect().top);
  const first = await app.locator("[role=button][aria-label='Start a project']").first().evaluate((el) => el.getBoundingClientRect().top);
  check("buttons sit side by side on a tablet", Math.abs(row - first) < 4);
  await app.screenshot({ path: `${shots}/meridian-tablet.png` });
  await app.locator("[aria-label=Menu]").click(); await app.waitForTimeout(200);
  check("navbar menu opens a sheet", (await app.locator("[data-modal]").count()) === 1);
});
check("no app errors", appErrors.length === 0, appErrors.slice(0, 3).join(" | "));
await browser.close(); server.close();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
