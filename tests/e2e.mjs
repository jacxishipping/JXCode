// Bundles a generated app with esbuild, serves it, and drives it with Playwright.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = require("esbuild");
const { chromium } = require("playwright");

const appDir = process.argv[2];
const shotDir = process.argv[3];
mkdirSync(shotDir, { recursive: true });
const dist = join(appDir, ".e2e");
mkdirSync(dist, { recursive: true });
await esbuild.build({
  entryPoints: [join(appDir, "src/main.tsx")], bundle: true, outdir: dist, format: "esm", jsx: "automatic",
  nodePaths: ["/opt/sd-artifact/node_modules"], loader: { ".css": "css" }, define: { "process.env.NODE_ENV": '"production"' }, minify: true, logLevel: "error",
});
const html = readFileSync(join(appDir, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>');
writeFileSync(join(dist, "index.html"), html);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer((req, res) => {
  const f = join(dist, req.url.split("?")[0]);
  if (extname(f) && existsSync(f)) { res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f)); }
  else { res.writeHead(200, { "content-type": "text/html" }); res.end(readFileSync(join(dist, "index.html"))); }
}).listen(4173);

const palette = ["#C9A27E", "#B07D56", "#E3C9A8", "#8C5A3C", "#D9B48F", "#A8754F"];
let k = 0;
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
async function run(viewport, label) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route(/picsum|wren\.osian\.tech\/starter|googletagmanager/, (route) => {
    const c = palette[k++ % palette.length];
    route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${c}"/><circle cx="400" cy="300" r="120" fill="#ffffff22"/></svg>` });
  });
  for (const [route, name] of [["/", "home"], ["/menu", "menu"], ["/subscribe", "subscribe"], ["/contact", "contact"], ["/cart", "cart-empty"], ["/nope", "404"]]) {
    await page.goto(`http://localhost:4173${route}`);
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(shotDir, `${label}-${name}.png`), fullPage: true });
  }
  if (label === "desktop") {
    await page.goto("http://localhost:4173/");
    check("home title", (await page.title()) === "Crumb & Co Bakery", await page.title());
    await page.click("text=See the menu");
    check("hero CTA navigates to /menu", new URL(page.url()).pathname === "/menu");
    const adds = page.locator("button:has-text('Add to cart')");
    await adds.nth(0).click(); await adds.nth(1).click(); await adds.nth(0).click();
    check("cart badge counts adds", (await page.textContent("[data-testid=cart-count]")) === "3");
    check("toast shows", await page.isVisible("text=Added to cart"));
    await page.click(".b-navbar__cart");
    check("cart link navigates (no reload)", new URL(page.url()).pathname === "/cart" && (await page.textContent("[data-testid=cart-count]")) === "3");
    const total = await page.textContent("[data-testid=cart-total]");
    check("cart total = 8.5*2 + 4.25", total === "₹21.25", total);
    check("cart groups quantities", await page.isVisible("text=x2"));
    await page.screenshot({ path: join(shotDir, `desktop-cart-full.png`), fullPage: true });
    await page.click("text=Checkout");
    check("checkout clears + goes home", new URL(page.url()).pathname === "/" && (await page.textContent("[data-testid=cart-count]")) === "0");
    await page.goBack();
    check("browser back works", new URL(page.url()).pathname === "/cart");
    await page.goto("http://localhost:4173/menu");
    await page.click("text=What time can I pick up?");
    check("FAQ toggles", await page.isVisible("text=From 7am to 11am"));
    await page.goto("http://localhost:4173/subscribe");
    await page.click("text=Choose Breakfast Club");
    check("pricing CTA -> contact", new URL(page.url()).pathname === "/contact");
    await page.fill("input[name=name]", "Dhyanam"); await page.fill("input[name=email]", "d@example.com"); await page.fill("textarea[name=message]", "Croissants for 20?");
    await page.click("text=Send message");
    check("contact form success", await page.isVisible("text=We'll get back to you"));
    await page.goto("http://localhost:4173/nope");
    check("404 page", await page.isVisible("text=Page not found"));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check("no horizontal overflow (desktop)", !overflow);
  } else {
    await page.goto("http://localhost:4173/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check("no horizontal overflow (mobile web)", !overflow);
  }
  check(`no runtime errors (${label})`, errors.length === 0, errors.join(" | "));
  await page.close();
}
await run({ width: 1280, height: 800 }, "desktop");
await run({ width: 390, height: 844 }, "mobile");
await browser.close(); server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
