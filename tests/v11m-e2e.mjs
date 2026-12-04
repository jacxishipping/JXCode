// v1.1m live preview on a real phone: the studio starts a session on a real Wren Connect, shows a QR code (decoded
// from a screenshot by OpenCV), a phone (second browser context, iPhone 17 size) opens the link and sees the project
// full screen, then follows text edits, page changes and a freshly uploaded image; Stop ends it on the phone.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const htmlPath = resolve(process.argv[2]);
const html = readFileSync(htmlPath);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4296, CONNECT = 7851, BASE = `http://127.0.0.1:${CONNECT}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v11m-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v11m-e2e", STUDIO_DIR: dirname(htmlPath) },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const errors = [];
const stub = (ctx) => ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));

const sctx = await browser.newContext({ viewport: { width: 1920, height: 900 } }); await stub(sctx);
await sctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://localhost:${STUDIO}` });
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
const pctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await stub(pctx);
const phone = await pctx.newPage(); phone.setDefaultTimeout(6000); phone.on("pageerror", (e) => errors.push(`phone: ${e.message}`));
const wait = (p, ms = 300) => p.waitForTimeout(ms);
const st = (fn, a) => studio.evaluate(fn, a);
const frameText = async () => phone.frameLocator(".live-player iframe").locator("body").innerText().catch(() => "");
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(phone, 150); } return false; };

await studio.goto(`http://localhost:${STUDIO}/`); await wait(studio, 400);
await studio.evaluate((url) => { localStorage.removeItem("nb.prefs.v1"); localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })); }, BASE);
await studio.reload(); await wait(studio, 500);
await studio.click(".tpl--meridian"); await wait(studio, 1400);

let url = "";
await step("studio starts a session", async () => {
  await studio.click(".live-btn"); await wait(studio, 900);
  check("sheet with a QR code", (await studio.locator(".live-qr svg").count()) === 1);
  const l = await st(() => window.__wrenLive.getState());
  url = l.url;
  check("session is on, link points at Connect", l.status === "on" && url.startsWith(`${BASE}/live/`) && /\/live\/[A-Za-z0-9_-]{12}$/.test(url), url);
  check("top bar button shows it's live", (await studio.locator(".live-btn[aria-pressed='true']").count()) === 1);
  await studio.locator(".live-qr").screenshot({ path: `${shots}/qr.png` });
  const r = spawnSync("python3", ["-c", "import cv2,sys\nim=cv2.imread(sys.argv[1],0)\nprint(cv2.QRCodeDetector().detectAndDecode(im)[0],end='')", `${shots}/qr.png`], { encoding: "utf8" });
  check("the QR on screen scans to the live link", r.stdout === url, r.stdout || r.stderr.slice(0, 200));
  check("no phones yet", (await studio.locator(".live-count[data-phones='0']").count()) === 1);
  await studio.click(".live-link button"); await wait(studio, 200);
  check("copy link", (await studio.evaluate(() => navigator.clipboard.readText())) === url);
});

await step("phone opens the link", async () => {
  await phone.goto(url); 
  check("player shows the project full screen", await until(async () => (await phone.locator("[data-live-player='on'] iframe").count()) === 1));
  const box = await phone.locator(".live-player .device__screen").boundingBox();
  check("fills the phone screen (no frame)", box && Math.round(box.x) === 0 && Math.round(box.y) === 0 && Math.round(box.width) === 402 && Math.round(box.height) === 874, JSON.stringify(box));
  check("same content as the studio", await until(async () => /Meridian/i.test(await frameText())));
  check("studio counts the phone", await until(async () => (await studio.locator(".live-count[data-phones='1']").count()) === 1, 5000));
  check("nothing saved on the phone", await phone.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("nb.projects"))));
  await phone.screenshot({ path: `${shots}/phone.png` });
});

await step("edits follow", async () => {
  const id = await st(() => {
    const s = window.__nbStudio.getState(); const page = s.project.pages.find((p) => p.id === s.pageId);
    const find = (n) => (n.type === "element.heading" ? n : (n.children ?? []).map(find).find(Boolean));
    return find(page.root)?.id;
  });
  await st((nid) => window.__nbStudio.getState().commit((p) => ({ ...p, pages: p.pages.map((pg) => { const walk = (n) => (n.id === nid ? { ...n, props: { ...n.props, text: "Live from the studio" } } : { ...n, children: n.children?.map(walk) }); return { ...pg, root: walk(pg.root) }; }) })), id);
  check("text edit shows on the phone", await until(async () => (await frameText()).includes("Live from the studio")), id);
  const other = await st(() => { const s = window.__nbStudio.getState(); const o = s.project.pages.find((p) => p.id !== s.pageId && !p.collection); s.setPage(o.id); return o.name; });
  check("page change follows", await until(async () => { const t = await frameText(); return !t.includes("Live from the studio") && t.length > 20; }), other);
  await st(() => { const s = window.__nbStudio.getState(); s.setPage(s.project.pages[0].id); });
  check("…and back", await until(async () => (await frameText()).includes("Live from the studio")));
});

await step("uploaded image reaches the phone", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await wait(studio, 300);
  await st(() => window.__nbStudio.getState().setSheet("assets")); await wait(studio, 500);
  await studio.locator("input[aria-label='Upload files']").setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG }); await wait(studio, 800);
  const aid = await st(() => window.__nbStudio.getState().project.assets?.at(-1)?.id);
  check("asset uploaded in the studio", !!aid, aid);
  await st((a) => window.__nbStudio.getState().commit((p) => { let done = false; const walk = (n) => { if (!done && n.type === "element.image") { done = true; return { ...n, props: { ...n.props, src: `asset:${a}` } }; } return { ...n, children: n.children?.map(walk) }; }; return { ...p, pages: p.pages.map((pg, i) => (i === 0 ? { ...pg, root: walk(pg.root) } : pg)) }; }), aid);
  const src = `${url}/asset/${aid}`;
  check("phone shows it from the live session", await until(async () => (await phone.frameLocator(".live-player iframe").locator(`img[src='${src}']`).count()) > 0), src);
  const r = await fetch(src);
  check("file served with its type", r.ok && r.headers.get("content-type") === "image/png");
});

await step("stop", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await wait(studio, 300);
  // The phone sheet stayed open the whole time (it's its own sheet): Stop is right there.
  await studio.click(".live-actions button"); await wait(studio, 400);
  check("studio session off", (await st(() => window.__wrenLive.getState().status)) === "off");
  check("phone says it ended", await until(async () => (await phone.locator("[data-live-player='ended']").count()) === 1));
  check("link is dead", (await fetch(url)).status === 404);
  await phone.screenshot({ path: `${shots}/ended.png` });
  await studio.locator(".sheet").last().screenshot({ path: `${shots}/sheet-off.png` });
});

const closeLive = async () => { const c = studio.locator(".sheet[aria-label='Preview on your phone'] .sheet__close"); if (await c.count()) { await c.click(); await wait(studio, 500); } };
await step("leaving the project ends it", async () => {
  check("off sheet offers Start again", (await studio.locator(".live-sheet[data-live='off'] button:has-text('Start')").count()) === 1);
  await closeLive();
  await studio.click(".live-btn"); await wait(studio, 900);
  const u2 = await st(() => window.__wrenLive.getState().url);
  check("new session, new link", u2 && u2 !== url);
  await closeLive();
  await st(() => window.__nbStudio.getState().goHome()); await wait(studio, 600);
  check("closing the project stops it", (await st(() => window.__wrenLive.getState().status)) === "off" && (await fetch(u2)).status === 404);
});

await step("Connect down: clear message", async () => {
  await studio.evaluate(() => localStorage.setItem("nb.connectServer", JSON.stringify({ url: "http://127.0.0.1:1", relayKey: "" })));
  await studio.click(".tpl--meridian"); await wait(studio, 1200);
  await studio.click(".live-btn"); await wait(studio, 1200);
  check("explains it couldn't reach Connect", (await studio.locator(".live-sheet[data-live='error'] .live-error").innerText()).includes("Couldn't reach Wren Connect"));
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); server.close(); connect.kill();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log(connectErr.slice(-600));
process.exit(failed ? 1 : 0);
