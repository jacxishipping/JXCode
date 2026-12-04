// v1.1j native navigation on React Native: tab bar (each tab remembers where you were), side menu, sheets, title bars,
// website navbar hidden in the app. Runs the generated Expo app through the React Native → DOM test shim.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { setAppNavStyle, updateAppNav, removeNavItem, setPagePresent, appNavOf, updateAuth, addAuthPages } from "../packages/core/src/index.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const build = (p, name) => { const dir = `/tmp/wren-rn-v11j-${name}`; const r = compileReactNative(p, undefined, { apiUrl: "https://meridian.sites.test" }); writeApp(r.files, dir); const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" }); if (b.status) throw new Error(b.stderr); return { html: `${dir}.html`, files: r.files, notes: r.notes }; };

const meridian = () => {
  let p = TEMPLATES.find((t) => t.id === "meridian").build("Meridian", "react-native");
  p = { ...p, pages: [...p.pages, { id: "pg_team", name: "Team", route: "/studio/team", root: { id: "team_root", type: "layout.stack", props: {}, children: [{ id: "team_h", type: "element.heading", props: { text: "Our team", level: 1 } }] } }] };
  return p;
};
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const ctx = await browser.newContext({ viewport: { width: 402, height: 874 } });
await ctx.route(/^(?!file:)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c9c4b5"/></svg>` }));
const page = await ctx.newPage(); page.setDefaultTimeout(4000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const go = async (html, path = "/") => { await page.goto(`file://${html}#${path}`); await page.evaluate((p) => { window.__path = p; }, path); await page.reload(); await page.waitForTimeout(400); };
const path = () => page.evaluate(() => window.__path ?? "/");
const roles = () => page.evaluate(() => [...document.querySelectorAll("[role=tab],[role=menuitem]")].map((e) => `${e.getAttribute("role")}:${e.getAttribute("aria-label")}:${e.getAttribute("aria-selected")}`).join(","));
const tab = (label) => page.locator(`[role=tab][aria-label="${label}"]`).first();

await step("tab bar", async () => {
  let p = setAppNavStyle(meridian(), "tabs");
  const cfg = appNavOf(p);
  check("tabs fill themselves from the main pages", cfg.items.map((i) => i.label).join(",") === "Home,Work,Studio,Contact" && cfg.items[0].icon === "house", cfg.items.map((i) => `${i.label}:${i.icon}`).join(","));
  p = removeNavItem(p, cfg.items[3].id);
  p = setPagePresent(p, p.pages.find((x) => x.route === "/contact").id, "sheet");
  const app = build(p, "tabs");
  check("layout wraps the stack in the app chrome", app.files["app/_layout.tsx"].includes("<AppChrome><Stack"));
  check("contact opens as a native sheet", /<Stack\.Screen name="contact" options=\{\{ presentation: "formSheet", sheetAllowedDetents: \[0\.6, 1\]/.test(app.files["app/_layout.tsx"]), app.files["app/_layout.tsx"].slice(0, 0));
  check("website navbar + footer left out of the app", !/Navbar|SiteFooter|<Footer/.test(app.files["app/index.tsx"]), (app.files["app/index.tsx"].match(/<(Navbar|Footer)[^>]*/g) || []).join(" "));
  check("notes say what the tab bar holds", [...app.notes].some((n) => /Tab bar: Home, Work, Studio/.test(typeof n === "string" ? n : JSON.stringify(n))), JSON.stringify(app.notes).slice(0, 200));
  await go(app.html, "/");
  check("3 tabs with labels", (await page.locator("[role=tab][aria-label]").count()) === 3 && (await tab("Home").getAttribute("aria-selected")) === "true", await roles());
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.screenshot({ path: `${shots}/tabs-home.png` });
  await tab("Studio").click(); await page.waitForTimeout(300);
  check("tap a tab → its screen", (await path()) === "/studio" && (await tab("Studio").getAttribute("aria-selected")) === "true", await path());
  await page.evaluate(() => window.__router.push("/studio/team")); await page.waitForTimeout(300);
  check("a deeper screen stays under its tab", (await tab("Studio").getAttribute("aria-selected")) === "true");
  await tab("Home").click(); await page.waitForTimeout(300);
  await tab("Studio").click(); await page.waitForTimeout(300);
  check("each tab remembers where you were", (await path()) === "/studio/team", await path());
  await tab("Studio").click(); await page.waitForTimeout(300);
  check("tapping the tab you're on pops to its first screen", (await path()) === "/studio", await path());
  await page.evaluate(() => window.__router.push("/contact")); await page.waitForTimeout(300);
  check("sheet screens hide the tab bar", (await page.locator("[role=tab][aria-label]").count()) === 0);
});

await step("side menu + title bars", async () => {
  let p = setAppNavStyle(meridian(), "drawer");
  const app = build(p, "drawer");
  await go(app.html, "/");
  check("floating menu button", (await page.locator('[role=button][aria-label="Open menu"]').count()) === 1);
  await page.locator('[role=button][aria-label="Open menu"]').click(); await page.waitForTimeout(400);
  check("menu lists the main screens", (await page.locator('[role=menuitem]').count()) === 4, await roles());
  await page.screenshot({ path: `${shots}/drawer-open.png` });
  await page.locator('[role=menuitem][aria-label="Work"]').click(); await page.waitForTimeout(400);
  check("menu item → that screen", (await path()) === "/work", await path());
  p = updateAppNav(p, { header: true });
  const h = build(p, "drawer-header");
  check("title bars on: native header with the theme's colors", /headerShown: true, contentStyle: \{ backgroundColor: theme\.colors\.background \}, headerTintColor: theme\.colors\.primary/.test(h.files["app/_layout.tsx"]));
  check("…and the menu button sits in the title bar of each main screen", /<Stack\.Screen name="work" options=\{\{ headerLeft: \(\) => <MenuButton \/> \}\} \/>/.test(h.files["app/_layout.tsx"]));
  await go(h.html, "/");
  check("no floating button when the title bar has it", (await page.locator('[role=button][aria-label="Open menu"]').count()) === 0);
});

await step("members-only tabs + plain apps unchanged", async () => {
  let p = setAppNavStyle(addAuthPages(updateAuth(meridian(), { enabled: true })).project, "tabs");
  const id = appNavOf(p).items[3].id;
  p = { ...p, appNav: { ...appNavOf(p), items: appNavOf(p).items.map((i) => (i.id === id ? { ...i, members: true } : i)) } };
  const app = build(p, "members");
  check("signed-in chrome when members are on", app.files["app/_layout.tsx"].includes("<SignedInChrome><Stack"));
  await go(app.html, "/");
  check("members-only tab hidden while signed out", (await page.locator("[role=tab][aria-label]").count()) === 3, await roles());
  const plain = build(meridian(), "plain");
  check("stack apps: no chrome, navbar kept", !plain.files["app/_layout.tsx"].includes("AppChrome") && !plain.files["src/runtime/nav.tsx"]);
});

check("no app errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
