// v2.3c Built-in maps: tiles + pins on the canvas, Find on map (search mocked), zoom/drag in Preview.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4473;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const errors = []; let searched = "";
const tileZooms = (urls) => [...new Set(urls.map((u) => Number(/\/(\d+)\/\d+\/\d+(@2x)?\.png/.exec(u)?.[1])).filter(Number.isFinite))];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  await ctx.route(/basemaps\.cartocdn\.com/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await ctx.route(/nominatim\.openstreetmap\.org/, (r) => { searched = r.request().url(); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ lat: "48.8583701", lon: "2.2944813", display_name: "Eiffel Tower, Avenue Anatole France, Paris, France" }]) }); });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(500);
  await page.click(".tpl--meridian"); await page.waitForTimeout(1500);
  const id = await page.evaluate(() => { const st = window.__nbStudio.getState(); st.addBlock("element.map"); return window.__nbStudio.getState().selectedId; });
  await page.waitForTimeout(800);
  const node = await page.evaluate((id) => { const find = (n) => n.id === id ? n : (n.children ?? []).map(find).find(Boolean); const st = window.__nbStudio.getState(); return st.project.pages.map((p) => find(p.root)).find(Boolean); }, id);
  check(`${w}: Map block added with a default centre`, node?.type === "element.map" && Number.isFinite(node.props.lat), JSON.stringify(node?.props));
  const canvas = page.frameLocator("iframe[title=Canvas][data-active], iframe[title=Canvas]").first();
  const map = canvas.locator(`[data-nid="${id}"] .wren-map`);
  await map.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(500);
  const tiles = await map.locator("img").evaluateAll((a) => a.map((i) => i.src));
  check(`${w}: canvas map draws free tiles`, tiles.length >= 2 && tiles.every((u) => u.includes("basemaps.cartocdn.com")), tiles.length + " " + tiles[0]);
  check(`${w}: credits OpenStreetMap`, (await map.innerText()).includes("OpenStreetMap"));
  check(`${w}: no zoom buttons while editing`, (await map.locator("button[aria-label='Zoom in']").count()) === 0);
  // Find on map: type an address in the Inspector, then search.
  if (w < 800) await page.evaluate(() => window.__nbStudio.getState().setSheet?.("inspect"));
  await page.evaluate((id) => window.__nbStudio.getState().setProps(id, { address: "Eiffel Tower, Paris" }), id);
  await page.waitForTimeout(400);
  const find = page.locator("[data-map-find]").first();
  const findVisible = await find.isVisible().catch(() => false);
  if (findVisible) { await find.click(); await page.waitForTimeout(800); }
  const after = await page.evaluate((id) => { const f = (n) => n.id === id ? n : (n.children ?? []).map(f).find(Boolean); return window.__nbStudio.getState().project.pages.map((p) => f(p.root)).find(Boolean)?.props; }, id);
  check(`${w}: Find on map shows in the Inspector`, findVisible);
  check(`${w}: Find on map moves the centre + pin`, Math.abs(after.lat - 48.85837) < 1e-3 && Math.abs(after.lng - 2.29448) < 1e-3 && after.pins?.[0]?.title === "Eiffel Tower", JSON.stringify(after) + " " + searched);
  await page.waitForTimeout(400);
  check(`${w}: pin drawn on the canvas`, (await map.locator(".wren-map__pin").count()) === 1);
  await page.screenshot({ path: `${shots}/map-edit-${w}.png` });
  // Preview: zoom buttons + drag work.
  await page.evaluate(() => window.__nbStudio.getState().setMode("preview")); await page.waitForTimeout(1000);
  const frames = page.frames();
  let pm = null; for (const f of frames) { const l = f.locator(".wren-map").first(); if (await l.count()) { pm = l; break; } }
  check(`${w}: map in Preview`, !!pm);
  if (pm) {
    await pm.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(300);
    const z0 = tileZooms(await pm.locator("img").evaluateAll((a) => a.map((i) => i.src)));
    await pm.locator("button[aria-label='Zoom in']").click(); await page.waitForTimeout(300);
    const z1 = tileZooms(await pm.locator("img").evaluateAll((a) => a.map((i) => i.src)));
    check(`${w}: Zoom in loads closer tiles`, z0.length === 1 && z1.length === 1 && z1[0] === z0[0] + 1, `${z0} -> ${z1}`);
    await pm.locator(".wren-map__pin").click(); await page.waitForTimeout(200);
    check(`${w}: tapping the pin shows its title`, (await pm.locator(".wren-map__tip").innerText().catch(() => "")) === "Eiffel Tower");
    const pinAt = async () => (await pm.locator(".wren-map__pin").boundingBox())?.x;
    const x0 = await pinAt(); const b = await pm.boundingBox();
    await page.mouse.move(b.x + 40, b.y + b.height - 40); await page.mouse.down(); await page.mouse.move(b.x + 120, b.y + b.height - 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
    const x1 = await pinAt();
    check(`${w}: dragging pans the map`, x0 != null && x1 != null && Math.abs(x1 - x0 - 80) < 8, `${x0} -> ${x1}`);
    await page.screenshot({ path: `${shots}/map-preview-${w}.png` });
  }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check(`${w}: no sideways scroll`, sw <= w + 1, String(sw));
  await ctx.close();
}
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
