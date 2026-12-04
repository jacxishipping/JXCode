// v1.1m live preview: the QR encoder (decoded by OpenCV), Connect's live sessions, and the /live HTTP routes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { qrMatrix, qrSvg } from "../apps/studio/src/live/qr.ts";
import { createLive } from "../apps/connect/src/live.ts";

function decode(text: string): string {
  const m = qrMatrix(text), q = 4, k = 6, n = (m.length + q * 2) * k;
  const px = Buffer.alloc(n * n, 255);
  m.forEach((row, y) => row.forEach((on, x) => { if (!on) return; for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) px[((y + q) * k + dy) * n + (x + q) * k + dx] = 0; }));
  const file = `/tmp/qr-v11m-${m.length}.pgm`;
  writeFileSync(file, Buffer.concat([Buffer.from(`P5\n${n} ${n}\n255\n`), px]));
  const r = spawnSync("python3", ["-c", `import cv2,sys\nim=cv2.imread(sys.argv[1],0)\nprint(cv2.QRCodeDetector().detectAndDecode(im)[0],end="")`, file], { encoding: "utf8" });
  return r.stdout;
}

test("QR codes for live links decode back exactly", () => {
  for (const t of ["https://wren.osian.tech/live/Ab3_x-9QkLmZ", "http://192.168.1.20:7800/live/zzzzzzzzzzzz", "https://connect.example-company.co.in/live/0123456789ab?x=1"]) assert.equal(decode(t), t);
  const svg = qrSvg("https://wren.osian.tech/live/Ab3_x-9QkLmZ", { dark: "#111", light: "#fff" });
  assert.match(svg, /^<svg[^>]+viewBox/); assert.ok(svg.includes("#111"));
});

test("live sessions: key, versions, files, phones, stop + idle end", async () => {
  let t = 1000;
  const live = createLive({ now: () => t, idleMs: 60_000, maxBytes: 100 });
  const { id, key } = await live.start();
  assert.match(id, /^[A-Za-z0-9_-]{12}$/); assert.ok(key.length >= 40);
  await assert.rejects(live.put(id, "nope", { project: { a: 1 } }), /Wrong key/);
  assert.equal(await live.put(id, key, { project: { name: "A" }, page: "home" }), 0);
  assert.deepEqual(live.project(id), { rev: 1, page: "home", project: JSON.stringify({ name: "A" }) });
  await live.putAsset(id, key, "img_1", "image/png", new Uint8Array(60));
  assert.equal(live.asset(id, "img_1")?.type, "image/png");
  await assert.rejects(live.putAsset(id, key, "img_2", "image/png", new Uint8Array(60)), /too big/);
  await live.putAsset(id, key, "img_1", "text/html; evil", new Uint8Array(90)); // replacing counts once
  assert.equal(live.asset(id, "img_1")?.type, "application/octet-stream");
  await assert.rejects(live.putAsset(id, key, "../x", "image/png", new Uint8Array(1)), /Bad file id/);
  assert.equal(await live.watching(id, key), 0);
  t += 61_000; await live.start(); // a sweep happens on start
  assert.equal(live.exists(id), false);
  const b = await live.start();
  await live.stop(b.id, b.key); assert.equal(live.exists(b.id), false);
  live.close();
});

/* ---------- the routes on a real Connect server ---------- */
const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7841, BASE = `http://127.0.0.1:${PORT}`;
let proc: ChildProcess;
before(async () => {
  rmSync("/tmp/wren-v11m-unit", { recursive: true, force: true }); mkdirSync("/tmp/wren-v11m-unit/studio", { recursive: true });
  writeFileSync("/tmp/wren-v11m-unit/studio/index.html", "<!doctype html><title>Wren studio</title>");
  proc = spawn(process.execPath, [BUNDLE], { cwd: "/tmp", stdio: "ignore", env: { PATH: process.env.PATH, PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v11m-unit/data", STUDIO_DIR: "/tmp/wren-v11m-unit/studio" } });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }
});
after(() => { proc?.kill(); });

test("/live routes: start from trusted pages, PUT edits, phones follow over SSE, stop ends them", async () => {
  assert.equal((await fetch(`${BASE}/live/start`, { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
  const pre = await fetch(`${BASE}/live/start`, { method: "OPTIONS", headers: { Origin: "http://localhost:4200", "Access-Control-Request-Method": "PUT" } });
  assert.equal(pre.status, 204); assert.match(pre.headers.get("access-control-allow-methods") ?? "", /PUT/);
  const s = await (await fetch(`${BASE}/live/start`, { method: "POST", headers: { Origin: "http://localhost:4200" } })).json() as { id: string; key: string };
  const auth = { Authorization: `Bearer ${s.key}`, Origin: "http://localhost:4200" };
  assert.equal((await fetch(`${BASE}/live/${s.id}`, { method: "PUT", headers: { ...auth, Authorization: "Bearer wrong", "Content-Type": "application/json" }, body: "{}" })).status, 401);
  // The phone page is the studio itself.
  assert.match(await (await fetch(`${BASE}/live/${s.id}`)).text(), /Wren studio/);
  assert.equal((await fetch(`${BASE}/live/${s.id}/project`)).status, 404); // nothing sent yet
  // A phone listens.
  const ctl = new AbortController();
  const ev = await fetch(`${BASE}/live/${s.id}/events`, { signal: ctl.signal });
  assert.equal(ev.headers.get("content-type"), "text/event-stream");
  const reader = ev.body!.getReader(); let got = "";
  const until = async (re: RegExp) => { const end = Date.now() + 3000; while (!re.test(got) && Date.now() < end) { const { value, done } = await reader.read(); if (done) break; got += new TextDecoder().decode(value); } return re.test(got); };
  assert.ok(await until(/event: hello/));
  assert.equal((await (await fetch(`${BASE}/live/${s.id}/phones`, { headers: auth })).json() as { phones: number }).phones, 1);
  const put = await (await fetch(`${BASE}/live/${s.id}`, { method: "PUT", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ rev: 1, page: "p1", project: { name: "Meridian" } }) })).json() as { phones: number };
  assert.equal(put.phones, 1);
  assert.ok(await until(/event: project\ndata: \{"rev":1,"page":"p1"\}/));
  const p = await (await fetch(`${BASE}/live/${s.id}/project`)).json() as { project: string };
  assert.equal(JSON.parse(p.project).name, "Meridian");
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  assert.equal((await fetch(`${BASE}/live/${s.id}/asset/img_a`, { method: "PUT", headers: { ...auth, "Content-Type": "image/png" }, body: png })).status, 200);
  const a = await fetch(`${BASE}/live/${s.id}/asset/img_a`);
  assert.equal(a.headers.get("content-type"), "image/png"); assert.deepEqual(new Uint8Array(await a.arrayBuffer()), png);
  assert.equal((await (await fetch(`${BASE}/health`)).json() as { live: number }).live >= 1, true);
  assert.equal((await fetch(`${BASE}/live/${s.id}`, { method: "DELETE", headers: auth })).status, 200);
  assert.ok(await until(/event: ended/));
  ctl.abort();
  assert.equal((await fetch(`${BASE}/live/${s.id}`)).status, 404);
  assert.equal((await fetch(`${BASE}/live/${s.id}/phones`, { headers: auth })).status, 404);
});
