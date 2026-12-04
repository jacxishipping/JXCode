// v0.8a studio flow: Assets (upload, kinds, search, folders, alt text, insert, per-device images, delete + undo), SVG colors, HTML embed,
// Google + uploaded fonts, page SEO + share card + structured data, site SEO + redirects + favicon, custom code, version history, export (assets,
// WebP copies, icons, prerender), Android share sheet, phone layout.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const { unzipSync, strFromU8 } = require("fflate");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const FIX = new URL("./fixtures/v08/", import.meta.url).pathname;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4195);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#9DB4C0"/></svg>` : "/* font css */" }));
await page.goto("http://localhost:4195/"); await page.waitForTimeout(300);
await page.click(".tpl--blank"); await page.waitForTimeout(800);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (tab) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${tab}')`); await page.waitForTimeout(300); };
const right = async (tab) => { await page.click(`.sidebar--right .sidebar__tabs .seg__opt:has-text('${tab}')`); await page.waitForTimeout(300); };
const settings = async (tab) => { if (!(await page.isVisible(".settings__tabs"))) { await page.click("button[title='Project settings']"); await page.waitForTimeout(400); } await page.click(`.settings__tabs .seg__opt:has-text('${tab}')`); await page.waitForTimeout(300); };
const closeSheet = async () => { await page.click(".sheet__close"); await page.waitForTimeout(400); };
const pick = async (fieldLabel, file) => { await page.click(`.asset-field:has(input[aria-label='${fieldLabel}']) .link-btn`); await page.waitForTimeout(300); await page.click(`.asset-picker .asset-tile[title='${file}']`); await page.waitForTimeout(400); };

// ---------- Assets ----------
await left("Assets");
check("Assets tab: empty state", await page.isVisible(".sidebar--left .assets__empty:has-text('Drop files here')"));
await page.setInputFiles(".sidebar--left input[aria-label='Upload files']", ["hero.jpg", "phone.jpg", "logo.svg", "BrandSans-Bold.woff2", "Menu 2026.pdf"].map((x) => FIX + x));
await page.waitForTimeout(1500);
check("5 files uploaded", (await page.locator(".sidebar--left .asset-tile").count()) === 5, String(await page.locator(".sidebar--left .asset-tile").count()));
check("kind chips with counts", (await page.locator(".assets__kinds .chip").allTextContents()).join(",") === "All 5,Images 2,SVGs 1,Fonts 1,Files 1", (await page.locator(".assets__kinds .chip").allTextContents()).join(","));
check("image size read on upload", await page.isVisible(".asset-tile[title='hero.jpg'] .asset-tile__meta:has-text('2400×1600')"));
check("font became a family", await page.isVisible(".asset-tile[title='BrandSans-Bold.woff2'] .asset-thumb--font"));
await page.fill(".sidebar--left input[aria-label='Search assets']", "hero"); await page.waitForTimeout(200);
check("search", (await page.locator(".sidebar--left .asset-tile").count()) === 1);
await page.fill(".sidebar--left input[aria-label='Search assets']", ""); await page.waitForTimeout(200);
await page.click(".sidebar--left .chip--add"); await page.fill("input[aria-label='Folder name']", "Photos"); await page.press("input[aria-label='Folder name']", "Enter"); await page.waitForTimeout(300);
check("new folder opens empty", await page.isVisible(".sidebar--left .assets__empty:has-text('Nothing matches')"));
await page.click(".assets__folders .chip:has-text('All files')"); await page.waitForTimeout(200);
await page.click(".sidebar--left .asset-tile[title='hero.jpg']"); await page.waitForTimeout(300);
await page.selectOption(".asset-details select[aria-label=Folder]", { label: "Photos" }); await page.waitForTimeout(200);
check("moved into the folder", (await page.locator(".assets__folders .chip:has-text('Photos') em").textContent()) === "1");
await page.fill(".asset-details input[aria-label='Alt text']", "Sunset kitchen"); await page.waitForTimeout(200);
await page.screenshot({ path: join(shots, "v08-01-assets.png") });
await page.click(".asset-details button:has-text('Add to page')"); await page.waitForTimeout(600);
const heroSrc = await f.locator("img.el-image").first().getAttribute("src");
check("image on the canvas from the device store", heroSrc?.startsWith("blob:"), heroSrc ?? "");
check("alt text came along", (await f.locator("img.el-image").first().getAttribute("alt")) === "Sunset kitchen");
check("inspector shows the file, not asset:…", (await page.locator(".sidebar--right .asset-chip__name").first().textContent()) === "hero.jpg");
await page.click(".asset-field:has(input[aria-label='Phone image']) .link-btn"); await page.waitForTimeout(300);
check("picker lists images + SVGs only", (await page.locator(".asset-picker .asset-tile").count()) === 3);
await page.click(".asset-picker .asset-tile[title='phone.jpg']"); await page.waitForTimeout(400);
await page.click(".topbar .seg__opt[title=Phone]"); await page.waitForTimeout(700);
const phoneSrc = await f.locator("img.el-image").first().getAttribute("src");
check("phone shows its own picture", phoneSrc?.startsWith("blob:") && phoneSrc !== heroSrc);
await page.click(".topbar .seg__opt[title=Desktop]"); await page.waitForTimeout(600);
await page.click("button[role=switch][aria-label='Load first (top of the page)']"); await page.waitForTimeout(200);
check("load-first switch", (await page.getAttribute("button[role=switch][aria-label='Load first (top of the page)']", "aria-checked")) === "true");

// ---------- SVG + HTML embed ----------
await page.click(".sidebar--left .asset-tile[title='logo.svg']"); await page.waitForTimeout(300);
await page.click(".asset-details button:has-text('Add to page')"); await page.waitForTimeout(600);
check("SVG element inline on the canvas", (await f.locator("span.el-svg svg").count()) === 1);
check("SVG colors listed", (await page.locator(".svg-colors .swatches").count()) === 2);
await page.click(".svg-colors .swatches >> nth=0 >> .swatch[title=primary]"); await page.waitForTimeout(400);
const rectFill = await f.locator("span.el-svg svg rect").getAttribute("fill");
check("recolored with the theme primary", rectFill && rectFill.toUpperCase() !== "#FF6B00", rectFill ?? "");
await page.click("button[role=switch][aria-label='Paint with the text color']"); await page.waitForTimeout(400);
check("paint with text color", (await f.locator("span.el-svg").innerHTML()).includes("currentColor"));
await left("Add");
if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await page.waitForTimeout(250); }
await page.click(".lib-tile[data-type='element.html']"); await page.waitForTimeout(600);
check("HTML embed runs isolated on the canvas", (await f.locator("iframe.el-html-frame").count()) === 1 && (await f.locator("iframe.el-html-frame").getAttribute("srcdoc")).includes("Hello from custom code"));
check("code editor in the inspector", await page.isVisible(".sidebar--right textarea[aria-label=Code]"));

// ---------- Fonts ----------
await right("Theme");
await page.click("button[aria-label^='Heading font:']"); await page.waitForTimeout(200);
await page.fill("input[aria-label='Search heading font']", "Playfair"); await page.waitForTimeout(200);
await page.click(".font-row:has-text('Playfair Display')"); await page.waitForTimeout(600);
check("Google font loads in the canvas", (await f.locator("head link[data-nb-font][href*='Playfair+Display']").count()) === 1);
await page.click("button[aria-label^='Body font:']"); await page.waitForTimeout(200);
await page.click(".font-picker__panel .chip:has-text('Uploaded')"); await page.waitForTimeout(200);
await page.click(".font-row:has-text('Brand Sans')"); await page.waitForTimeout(600);
check("uploaded font registered with @font-face", ((await f.locator("#nb-font-faces").textContent()) ?? "").includes("font-family: 'Brand Sans'"));
check("picker shows the current font", (await page.locator("button[aria-label^='Body font:']").getAttribute("aria-label")).includes("Brand Sans"));
await page.screenshot({ path: join(shots, "v08-02-fonts.png") });
await right("Inspect");

// ---------- Page SEO ----------
await left("Pages");
await page.click(".page-row__gear[aria-label='Home settings']"); await page.waitForTimeout(500);
await page.fill("input[aria-label='Page title']", "Sunset Kitchen"); await page.waitForTimeout(200);
check("search preview follows the title", (await page.locator(".serp__title").textContent()) === "Sunset Kitchen");
await page.fill("textarea[aria-label='Page description']", "Slow food over charcoal, by the sea."); await page.waitForTimeout(200);
check("description counter", (await page.locator(".page-settings .counter").nth(1).textContent()) === "36/160");
await pick("Share image", "hero.jpg");
check("share card shows the image", (await page.getAttribute(".share-card img", "src"))?.startsWith("blob:"));
await page.selectOption("select[aria-label='Structured data starter']", "organization"); await page.waitForTimeout(300);
check("structured data starter is valid JSON", await page.isVisible(".schema-status.is-ok"));
await page.fill("textarea[aria-label='Structured data JSON']", "{ oops"); await page.waitForTimeout(200);
check("invalid JSON flagged", await page.isVisible(".schema-status:not(.is-ok)"));
await page.selectOption("select[aria-label='Structured data starter']", "website"); await page.waitForTimeout(300);
await page.screenshot({ path: join(shots, "v08-03-page-seo.png") });
await closeSheet();

// ---------- Site SEO + code ----------
await settings("SEO");
await page.fill("input[aria-label='Site URL']", "https://sunset.example"); await page.fill("input[aria-label='Title template']", "%s · Sunset"); await page.waitForTimeout(200);
await pick("Favicon", "logo.svg");
check("favicon picked", (await page.locator(".settings .asset-chip__name").allTextContents()).includes("logo.svg"));
await page.click(".settings button:has-text('Add redirect')"); await page.waitForTimeout(200);
await page.fill("input[aria-label='Redirect 1 from']", "/old-home"); await page.waitForTimeout(200);
check("redirect row", (await page.locator(".redirect-row").count()) === 1);
await page.screenshot({ path: join(shots, "v08-04-site-seo.png") });
await settings("Code");
await page.fill("textarea[aria-label='Head code']", `<meta name="verify" content="e2e" />`); await page.waitForTimeout(200);

// ---------- Versions ----------
await settings("Versions");
await page.waitForTimeout(500);
await page.fill("input[aria-label='Version name']", "Before rename"); await page.click(".settings button:has-text('Save')"); await page.waitForTimeout(700);
check("named version saved", await page.waitForSelector(".version-row:not(.is-auto) input[aria-label='Rename version'] >> visible=true", { timeout: 5000 }).then(() => true, () => false));
if (!results.at(-1)) console.log("DIAG1", await page.locator(".settings").count(), await page.locator(".version-row").count(), await page.locator(".version-row:not(.is-auto)").count());
await settings("General");
await page.fill("input[aria-label='Project name']", "Totally Renamed"); await page.waitForTimeout(500);
await settings("Versions"); await page.waitForTimeout(500);
await page.click("button[aria-label^='Restore Before rename']"); await page.waitForTimeout(200);
await page.click(".version-row button:has-text('Restore')"); await page.waitForTimeout(800);
await settings("General");
check("restore brings the old version back", (await page.inputValue("input[aria-label='Project name']")) !== "Totally Renamed", await page.inputValue("input[aria-label='Project name']"));
await settings("Versions"); await page.waitForTimeout(400);
check("a safety snapshot was taken before restoring", await page.waitForSelector(".version-row__name:has-text('Before restoring') >> visible=true", { timeout: 5000 }).then(() => true, () => false));
if (!results.at(-1)) console.log("DIAG2", await page.locator(".settings").count(), JSON.stringify(await page.locator(".version-row__name").evaluateAll((els) => els.map((e) => e.textContent || e.value))));
await page.screenshot({ path: join(shots, "v08-05-versions.png") });

// ---------- Export ----------
await settings("General");
const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.click(".settings button:has-text('Export code')")]);
const files = await page.evaluate(() => window.__lastExport);
for (const fl of ["public/assets/hero.jpg", "public/assets/hero-480w.webp", "public/assets/hero-960w.webp", "public/assets/hero-1600w.webp", "public/assets/fonts/brandsans-bold.woff2", "public/assets/menu-2026.pdf", "public/icons/icon-180.png", "public/icons/icon-512.png", "scripts/seo.mjs", "public/sitemap.xml", "vercel.json", "public/_redirects", "public/manifest.webmanifest"])
  check(`export has ${fl}`, files.includes(fl));
const zip = unzipSync(readFileSync(await dl.path()));
const root = Object.keys(zip)[0].split("/")[0];
const zf = (p) => strFromU8(zip[`${root}/${p}`] ?? new Uint8Array());
check("original photo bytes intact", zip[`${root}/public/assets/hero.jpg`]?.length === statSync(FIX + "hero.jpg").size);
const idx = zf("index.html");
check("index.html: title, icons, fonts, head code", idx.includes("<title>Sunset Kitchen</title>") && idx.includes(`rel="apple-touch-icon"`) && idx.includes("Playfair+Display") && idx.includes(`<meta name="verify" content="e2e" />`), idx.slice(0, 400));
check("srcset uses the WebP copies", zf("src/pages/HomePage.tsx").includes("/assets/hero-480w.webp 480w"));
check("theme.css ships the uploaded font", zf("src/styles/theme.css").includes("@font-face { font-family: 'Brand Sans'"));
check("redirect exported", zf("public/_redirects").startsWith("/old-home"));

// ---------- Android: share sheet instead of a download ----------
await page.evaluate(() => {
  window.__shares = [];
  window.Capacitor = { isNativePlatform: () => true, Plugins: {
    Filesystem: { writeFile: async (o) => { window.__shares.push({ step: "write", path: o.path, dir: o.directory, b64: o.data.length > 1000 }); return { uri: `file:///data/cache/${o.path}` }; } },
    Share: { share: async (o) => { window.__shares.push({ step: "share", file: o.files[0] }); return {}; } },
  } };
});
await page.click(".settings button:has-text('Export code')"); await page.waitForTimeout(2500);
const shares = await page.evaluate(() => window.__shares);
check("Android: zip saved to cache then shared", shares.length === 2 && shares[0].step === "write" && shares[0].dir === "CACHE" && shares[0].b64 && shares[1].file.endsWith("-react.zip"), JSON.stringify(shares));
await page.evaluate(() => { delete window.Capacitor; });
await closeSheet();

// ---------- Delete + undo ----------
await left("Assets");
await page.click(".sidebar--left .asset-tile[title='Menu 2026.pdf']"); await page.waitForTimeout(200);
await page.click("button[aria-label='Delete Menu 2026.pdf']"); await page.click(".asset-details button:has-text('Delete')"); await page.waitForTimeout(300);
check("unused file deleted", (await page.locator(".sidebar--left .asset-tile").count()) === 4);
await page.click(".sidebar--left .asset-tile[title='hero.jpg']"); await page.waitForTimeout(200);
await page.click("button[aria-label='Delete hero.jpg']"); await page.waitForTimeout(200);
check("deleting a used file warns", ((await page.locator(".asset-details button:has-text('Delete (used')").textContent()) ?? "").includes("used"));
await page.click(".asset-details button:has-text('Delete (used')"); await page.waitForTimeout(500);
check("issues flag the missing file", await page.isVisible("button[title*='issue']"));
await page.keyboard.press("Control+z"); await page.waitForTimeout(600);
check("undo brings it back (bytes kept)", (await page.locator(".sidebar--left .asset-tile[title='hero.jpg']").count()) === 1 && (await f.locator("img.el-image").first().getAttribute("src"))?.startsWith("blob:"));

// ---------- Phone ----------
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(700);
await page.click(".tabbar .tab:has-text('More')"); await page.waitForTimeout(400);
await page.click(".nav-row:has-text('Assets')"); await page.waitForTimeout(500);
check("phone: Assets sheet", (await page.locator(".sheet .asset-tile").count()) === 4);
await page.screenshot({ path: join(shots, "v08-06-phone-assets.png") });

check("no runtime errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
