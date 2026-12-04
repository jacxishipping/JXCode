// v1.0k stock photos: Assets → Stock photos searches Unsplash + Pexels + Openverse through a real Connect
// (their APIs mocked). Pexels / Openverse photos are saved into Assets with their credit; Unsplash photos stay
// linked (their rule) and ping Unsplash's download link. Image fields pick stock photos too.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4219, CONNECT = 7925, MOCK = 7926;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
// A real 4×3 PNG (so the asset gets a size).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFklEQVR4nGP4TwhoE5LCrIGBgYEBAN+uDvGfx1ifAAAAAElFTkSuQmCC", "base64");

const hits = [];
const img = (n) => `${M}/img/${n}.png`;
const mock = http.createServer((req, res) => {
  const u = new URL(req.url ?? "/", M); hits.push({ path: u.pathname, q: u.search, auth: req.headers.authorization ?? "" });
  const out = (j) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname.startsWith("/img/")) { res.writeHead(200, { "Content-Type": "image/png", "Content-Length": PNG.length }); return res.end(PNG); }
  const q = u.searchParams.get("query") ?? u.searchParams.get("q") ?? "";
  if (u.pathname === "/unsplash/search/photos") return out({ results: [
    { id: "u1", width: 4000, height: 3000, alt_description: `${q} by the window`, urls: { raw: img("u1"), regular: img("u1"), small: img("u1") }, links: { html: "https://unsplash.com/photos/u1", download_location: `${M}/unsplash/photos/u1/download?ixid=1` }, user: { name: "Ana Unsplash", links: { html: "https://unsplash.com/@ana" } } },
  ] });
  if (u.pathname.startsWith("/unsplash/photos/")) return out({ url: img("u1") });
  if (u.pathname === "/pexels/v1/search") return out({ photos: [{ id: 7, width: 2000, height: 1500, url: "https://www.pexels.com/photo/7/", photographer: "Cy Pexels", photographer_url: "https://www.pexels.com/@cy", alt: `${q} on a table`, src: { medium: img("p7"), large: img("p7"), large2x: img("p7") } }] });
  if (u.pathname === "/openverse/v1/images/") return out({ results: [{ id: "ov1", title: `Old ${q}`, url: img("ov1"), thumbnail: img("ov1"), creator: "Dee Openverse", license: "by", license_version: "2.0", license_url: "https://creativecommons.org/licenses/by/2.0/", foreign_landing_url: "https://flickr.com/p/ov1", width: 1024, height: 768 }] });
  res.writeHead(404); res.end();
}).listen(MOCK, "127.0.0.1");
// Openverse photos must be https in real life; the mock serves http, so let it through for the test.
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10k-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10k-e2e", PROXY_ALLOW_PRIVATE: "1",
    WREN_UNSPLASH_KEY: "uk", WREN_PEXELS_KEY: "pk", WREN_STOCK_UNSPLASH_API: `${M}/unsplash`, WREN_STOCK_PEXELS_API: `${M}/pexels`, WREN_STOCK_OPENVERSE_API: `${M}/openverse`, WREN_STOCK_TEST_HTTP: "1" },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const until = async (fn, ms = 12000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(150); } return false; };
const images = async () => { const p = await proj(); const out = []; const walk = (n) => { if (!n) return; if (n.type === "element.image") out.push(n); (n.children ?? []).forEach(walk); }; p.pages.forEach((pg) => walk(pg.root)); return out; };
const S = ".sidebar--left [data-stock]";

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
await page.click(".tpl--blank"); await wait(1000);

await step("Assets → Stock photos", async () => {
  await page.click(".sidebar--left .sidebar__tabs .seg__opt:has-text('Assets')"); await wait(300);
  await page.click(".sidebar--left .assets__tabs .seg__opt:has-text('Stock photos')"); await wait(300);
  check("empty state names the sources", await until(async () => ((await page.locator(`${S} .assets__empty`).textContent()) ?? "").includes("Unsplash, Pexels, Openverse")));
  check("source chips", (await page.locator(`${S} [data-source]`).count()) === 3);
  await page.screenshot({ path: join(shots, "v10k-empty.png") });
  await page.click(`${S} .chip:has-text('coffee shop')`);
  check("results from all three, taking turns", await until(async () => (await page.locator(`${S} [data-photo]`).count()) === 3));
  const ids = await page.locator(`${S} [data-photo]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-photo")));
  check("order", ids.join(",") === "unsplash:u1,pexels:7,openverse:ov1", ids.join(","));
  check("Wren's keys used on the server only", hits.some((h) => h.path === "/unsplash/search/photos" && h.auth === "Client-ID uk") && hits.some((h) => h.path === "/pexels/v1/search" && h.auth === "pk"));
  const p = await proj();
  check("no keys in the project", !JSON.stringify(p).includes("Client-ID"));
  await page.screenshot({ path: join(shots, "v10k-grid.png") });
});

await step("Pexels photo: saved into Assets with credit", async () => {
  await page.click(`${S} [data-photo='pexels:7']`);
  const d = (await page.locator(`${S} [data-stock-detail='pexels:7']`).textContent()) ?? "";
  check("detail: credit + licence", d.includes("Photo by Cy Pexels on Pexels") && d.includes("Pexels License") && d.includes("saved into Assets"), d);
  await page.click(`${S} [data-stock-detail] button:has-text('Add to page')`);
  check("asset saved with credit", await until(async () => (await proj()).assets?.some((a) => a.credit?.author === "Cy Pexels" && a.credit.license === "Pexels License" && a.kind === "image" && a.width === 4 && a.alt === "coffee shop on a table")));
  const a = (await proj()).assets.find((x) => x.credit?.author === "Cy Pexels");
  check("image on the page uses the asset", await until(async () => (await images()).some((n) => n.props.src === `asset:${a.id}` && n.props.alt === "coffee shop on a table")));
  check("bytes came through Connect", hits.some((h) => h.path === "/img/p7.png"));
});

await step("Unsplash photo: linked + download ping", async () => {
  await page.click(`${S} [data-photo='unsplash:u1']`);
  check("detail says it's shown from Unsplash", ((await page.locator(`${S} [data-stock-detail]`).textContent()) ?? "").includes("shown from Unsplash"));
  const before = (await proj()).assets.length;
  await page.click(`${S} [data-stock-detail] button:has-text('Add to page')`);
  check("image links Unsplash's file", await until(async () => (await images()).some((n) => n.props.src === `${M}/img/u1.png`)));
  check("Unsplash download pinged with Wren's key", await until(async () => hits.some((h) => h.path === "/unsplash/photos/u1/download" && h.q === "?ixid=1" && h.auth === "Client-ID uk")));
  check("not copied into Assets", (await proj()).assets.length === before);
});

await step("One source", async () => {
  await page.click(`${S} [data-source='openverse']`);
  check("only Openverse", await until(async () => { const ids = await page.locator(`${S} [data-photo]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-photo"))); return ids.length === 1 && ids[0] === "openverse:ov1"; }));
  await page.click(`${S} [data-photo='openverse:ov1']`);
  check("CC licence shown", ((await page.locator(`${S} [data-stock-detail]`).textContent()) ?? "").includes("CC BY 2.0"));
  await page.fill(`${S} input[aria-label='Search stock photos']`, "mountains");
  await page.click(`${S} button:has-text('Search')`);
  check("new search keeps the source", await until(async () => ((await page.locator(`${S} [data-photo]`).first().getAttribute("title")) ?? "").includes("Dee Openverse") && (await page.locator(`${S} [data-photo]`).count()) === 1));
});

await step("Image field: pick a stock photo", async () => {
  const n = (await images())[0];
  await page.evaluate((id) => window.__nbStudio.getState().select(id), n.id); await wait(400);
  await page.click(".sidebar--right .asset-field >> nth=0 >> .link-btn:has-text('Replace')");
  await wait(500);
  const box = await page.locator(".modal").boundingBox();
  check("picker fully on screen", box && box.x >= 0 && box.x + box.width <= 1440 && box.y >= 0, JSON.stringify(box));
  await page.click(".modal .assets__tabs .seg__opt:has-text('Stock photos')");
  await page.fill(".modal input[aria-label='Search stock photos']", "tea");
  await page.click(".modal [data-stock] button:has-text('Search')");
  await until(async () => (await page.locator(".modal [data-photo='openverse:ov1']").count()) === 1);
  await page.click(".modal [data-photo='openverse:ov1']");
  await page.click(".modal [data-stock-detail] button:has-text('Use this photo')");
  const a = await until(async () => (await proj()).assets.some((x) => x.credit?.author === "Dee Openverse"));
  check("Openverse photo saved with credit", a);
  const ov = (await proj()).assets.find((x) => x.credit?.author === "Dee Openverse");
  check("the field now uses it", await until(async () => (await images()).find((x) => x.id === n.id)?.props.src === `asset:${ov?.id}`));
  check("picker closed", await until(async () => (await page.locator(".modal [data-stock]").count()) === 0));
});

await step("Your files: credit in details", async () => {
  await page.click(".sidebar--left .assets__tabs .seg__opt:has-text('Your files')"); await wait(300);
  await page.click(".sidebar--left .asset-tile >> nth=0"); await wait(200);
  check("credit shown", ((await page.locator(".sidebar--left [data-credit]").textContent()) ?? "").includes("Photo by"));
  await page.screenshot({ path: join(shots, "v10k-files.png") });
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
