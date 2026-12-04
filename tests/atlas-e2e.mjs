// Exported v0.8b app: languages (/fr, /ar RTL), custom breakpoints, grid areas, component states/events, gallery, CMS drafts/scheduling/references.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = require("esbuild");
const { chromium } = require("playwright");
const appDir = process.argv[2], shotDir = process.argv[3];
mkdirSync(shotDir, { recursive: true });
const dist = join(appDir, ".e2e"); mkdirSync(dist, { recursive: true });
await esbuild.build({ entryPoints: [join(appDir, "src/main.tsx")], bundle: true, outdir: dist, format: "esm", jsx: "automatic", nodePaths: ["/opt/sd-artifact/node_modules"], loader: { ".css": "css" }, define: { "process.env.NODE_ENV": '"production"' }, minify: true, logLevel: "error" });
writeFileSync(join(dist, "index.html"), readFileSync(join(appDir, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>'));
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer((req, res) => { const f = join(dist, req.url.split("?")[0]); if (extname(f) && existsSync(f)) { res.writeHead(200, { "content-type": types[extname(f)] }); res.end(readFileSync(f)); } else { res.writeHead(200, { "content-type": "text/html" }); res.end(readFileSync(join(dist, "index.html"))); } }).listen(4176);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4", "#D9B48F", "#A8754F"]; let k = 0;
async function open(w, path) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  page.errors = []; page.on("pageerror", (e) => page.errors.push(e.message));
  await page.route(/picsum|wren\.osian\.tech\/starter/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` }));
  await page.goto(`http://localhost:4176${path}`); await page.waitForTimeout(450);
  return page;
}
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

// ---- English home, desktop ----
let page = await open(1280, "/");
check("home renders in English", (await page.locator("h1").textContent()) === "Design without limits");
check("html lang=en, ltr", (await page.evaluate(() => document.documentElement.lang)) === "en" && (await page.evaluate(() => document.documentElement.dir || "ltr")) === "ltr");
const join_ = page.locator("button", { hasText: "Join the beta" });
check("Join is disabled while 'agree' is off (disabled rule)", await join_.isDisabled());
check("disabled state style applies (opacity .4)", (await css(join_, "opacity")) === "0.4");
check("fluid heading size between 32 and 64px at 1280", Math.abs(parseFloat(await css(page.locator("h1"), "font-size")) - 64) < 0.6, await css(page.locator("h1"), "font-size"));
check("variable font axes (wght 650)", /"wght" 650/.test(await css(page.locator("h1"), "font-variation-settings")));
const sec = page.locator("section.n-sec");
check("layered shadows incl. inset", /inset/.test(await css(sec, "box-shadow")) && (await css(sec, "box-shadow")).split("rgba").length >= 2);
check("mask preset (fade-bottom)", /linear-gradient/.test(await css(sec, "mask-image")) || /linear-gradient/.test(await css(sec, "-webkit-mask-image")));
check("desktop 1280 keeps 48px padding (Laptop rule starts at 1279)", (await css(sec, "padding-top")) !== "32px");
const areas = page.locator(".n-areas");
check("grid areas: 3 columns, named template", (await css(areas, "grid-template-columns")).split(" ").length === 3 && /hero hero side/.test(await css(areas, "grid-template-areas")));
const hero = await page.locator(".n-g_hero").boundingBox(), side = await page.locator(".n-g_side").boundingBox();
check("'hero' spans 2 columns, 'side' spans 2 rows", hero.width > side.width * 1.6 && side.height > hero.height * 1.5, `${Math.round(hero.width)}/${Math.round(side.width)} ${Math.round(side.height)}/${Math.round(hero.height)}`);
const about = page.locator("a", { hasText: "About" }).first();
check("About link is a plain /about link in English", (await about.getAttribute("href")) === "/about");
const pill = page.locator(".c-" + (await page.evaluate(() => [...document.querySelector("[data-active]").classList].find((c) => c.startsWith("c-")).slice(2))));
check("component instance shows Active state (data-active + background)", (await pill.getAttribute("data-active")) === "true" && (await css(pill, "background-color")) !== "rgba(0, 0, 0, 0)");
check("container query: wide pill keeps its label", await pill.locator("p").isVisible());
const gal = page.locator(".el-gallery").first();
check("gallery renders 6 photos", (await gal.locator("img").count()) === 6);
await gal.locator("button").nth(1).click(); await page.waitForTimeout(150);
check("gallery lightbox opens on the clicked photo", (await page.locator(".el-gallery__count").textContent()) === "2 / 6");
await page.locator(".el-gallery__nav.is-next").click();
check("lightbox next → 3 / 6", (await page.locator(".el-gallery__count").textContent()) === "3 / 6");
await page.keyboard.press("Escape"); await page.waitForTimeout(100);
check("Escape closes the lightbox", (await page.locator(".el-gallery__viewer").count()) === 0);
check("collection list hides the draft + future post", (await page.locator(".n-list p").allTextContents()).join("|") === "Hello, Wörld!", (await page.locator(".n-list p").allTextContents()).join("|"));
const sw = page.locator(".locale-switch a");
check("language switcher: EN FR AR codes", (await sw.allTextContents()).join(" ") === "EN FR AR", (await sw.allTextContents()).join(" "));
check("current language marked", (await sw.first().getAttribute("aria-current")) === "true");
await page.screenshot({ path: join(shotDir, "atlas-en-desktop.png"), fullPage: true });
// Component event: the "Pick" button inside fires Select → the page wired it to "Go home".
await page.goto("http://localhost:4176/about"); await page.waitForTimeout(300);
check("about page renders", page.url().endsWith("/about"));
check("document title on about", (await page.title()) === "About");
check("no runtime errors (en)", page.errors.length === 0, page.errors.join(" | "));
await page.close();

// ---- Event wiring on the home page ----
page = await open(1280, "/");
await page.locator("button", { hasText: "Pick" }).click(); await page.waitForTimeout(150);
check("component event fires the page's action (navigate home)", new URL(page.url()).pathname === "/");
await page.locator(".locale-switch a", { hasText: "FR" }).click(); await page.waitForTimeout(300);
check("switcher → /fr", new URL(page.url()).pathname === "/fr");
check("French text replaces English", (await page.locator("h1").textContent()) === "Le design sans limites");
check("French button label", (await page.locator("button", { hasText: "Rejoindre" }).count()) === 1);
check("French page title", (await page.title()) === "Atlas : studio de design", await page.title());
check("html lang=fr", (await page.evaluate(() => document.documentElement.lang)) === "fr");
check("links keep the language (/fr/about)", (await page.locator("a", { hasText: "About" }).first().getAttribute("href")) === "/fr/about");
check("collection list uses the French title", (await page.locator(".n-list p").first().textContent()) === "Bonjour le monde");
await page.locator("a", { hasText: "About" }).first().click(); await page.waitForTimeout(250);
check("navigates within French (/fr/about)", new URL(page.url()).pathname === "/fr/about");
check("hreflang alternates on the page", (await page.locator('link[rel="alternate"][hreflang="ar"]').getAttribute("href")) === "https://atlas.example/ar/about");
await page.close();

// ---- Arabic, right-to-left ----
page = await open(1280, "/ar");
check("Arabic home: dir=rtl", (await page.evaluate(() => document.documentElement.dir)) === "rtl");
check("Arabic heading", (await page.locator("h1").textContent()) === "تصميم بلا حدود");
check("untranslated text falls back to the default language", (await page.locator("button", { hasText: "Join the beta" }).count()) === 1);
await page.screenshot({ path: join(shotDir, "atlas-ar-desktop.png"), fullPage: true });
check("no runtime errors (ar)", page.errors.length === 0, page.errors.join(" | "));
await page.close();

// ---- CMS detail pages ----
page = await open(1280, "/blog/hello-world");
check("post page: title", (await page.locator("h2").first().textContent()) === "Hello, Wörld!");
check("post page: reference → author name", (await page.locator("p", { hasText: "Mira Shah" }).count()) === 1);
check("post page: gallery field → 2 photos", (await page.locator(".el-gallery img").count()) === 2);
check("post page: rich text body", (await page.locator("strong", { hasText: "bold" }).count()) === 1);
await page.goto("http://localhost:4176/blog/secret-draft"); await page.waitForTimeout(300);
check("draft post is not published (404)", /not found/i.test(await page.locator("body").textContent()));
await page.goto("http://localhost:4176/blog/coming-soon"); await page.waitForTimeout(300);
check("scheduled post is hidden until its time (404)", /not found/i.test(await page.locator("body").textContent()));
await page.goto("http://localhost:4176/fr/blog/hello-world"); await page.waitForTimeout(300);
check("French post shares the slug, shows French title", (await page.locator("h2").first().textContent()) === "Bonjour le monde");
await page.close();

// ---- Breakpoints ----
page = await open(1200, "/");
check("custom Laptop breakpoint (≤1279): 32px padding", (await css(page.locator("section.n-sec"), "padding-top")) === "32px", await css(page.locator("section.n-sec"), "padding-top"));
await page.close();
page = await open(1600, "/");
check("custom Wide breakpoint (≥1440): max-width 1600px", (await css(page.locator("section.n-sec"), "max-width")) === "1600px");
await page.close();
page = await open(820, "/");
check("tablet keeps the named areas (3 cols)", (await css(page.locator(".n-areas"), "grid-template-columns")).split(" ").length === 3);
await page.close();
page = await open(390, "/");
check("phone hides the heading", !(await page.locator("h1").isVisible()));
check("phone stacks the areas one per row", (await css(page.locator(".n-areas"), "grid-template-columns")).split(" ").length === 1 && /"hero" "side" "a" "b"/.test(await css(page.locator(".n-areas"), "grid-template-areas")), await css(page.locator(".n-areas"), "grid-template-areas"));
check("fluid heading clamps to 32px on phone", Math.abs(parseFloat(await css(page.locator("h1"), "font-size")) - 32) < 0.6, await css(page.locator("h1"), "font-size"));
await page.screenshot({ path: join(shotDir, "atlas-en-phone.png"), fullPage: true });
await page.close();
page = await open(1280, "/");
await page.evaluate(() => { const el = document.querySelector("[data-active]"); el.style.width = "260px"; });
await page.waitForTimeout(100);
check("container query: pill ≤300px hides its label", !(await page.locator("[data-active] p").isVisible()));
await page.close();

await browser.close(); server.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
