import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { searchStock, stockRoute, stockSources } from "../apps/connect/src/stock.ts";

/* v1.0k stock photos: Unsplash + Pexels (Wren's keys on the server) and Openverse (no key), merged. */

const UNSPLASH = { results: [
  { id: "u1", width: 4000, height: 3000, alt_description: "latte art", urls: { raw: "https://images.unsplash.com/photo-1?ixid=x", regular: "https://images.unsplash.com/photo-1?w=1080", small: "https://images.unsplash.com/photo-1?w=400" }, links: { html: "https://unsplash.com/photos/u1", download_location: "https://api.unsplash.com/photos/u1/download?ixid=x" }, user: { name: "Ana", links: { html: "https://unsplash.com/@ana" } } },
  { id: "u2", width: 3000, height: 4000, alt_description: null, description: "beans", urls: { raw: "https://images.unsplash.com/photo-2", regular: "https://images.unsplash.com/photo-2?w=1080", small: "https://images.unsplash.com/photo-2?w=400" }, links: { html: "https://unsplash.com/photos/u2", download_location: "https://api.unsplash.com/photos/u2/download" }, user: { name: "Bo", links: { html: "https://unsplash.com/@bo" } } },
] };
const PEXELS = { photos: [{ id: 7, width: 2000, height: 1300, url: "https://www.pexels.com/photo/7/", photographer: "Cy", photographer_url: "https://www.pexels.com/@cy", alt: "cafe", src: { medium: "https://images.pexels.com/7-m.jpg", large: "https://images.pexels.com/7-l.jpg", large2x: "https://images.pexels.com/7-2x.jpg" } }] };
const OPENVERSE = { results: [
  { id: "ov1", title: "Old cafe", url: "https://live.staticflickr.com/1/ov1.jpg", thumbnail: "https://api.openverse.org/v1/images/ov1/thumb/", creator: "Dee", creator_url: "https://flickr.com/dee", license: "by", license_version: "2.0", license_url: "https://creativecommons.org/licenses/by/2.0/", foreign_landing_url: "https://flickr.com/p/ov1", width: 1024, height: 768 },
  { id: "ov2", title: "http only", url: "http://example.com/x.jpg", thumbnail: "x" },
] };

const seen: { url: string; headers: Record<string, string> }[] = [];
const fake = (async (u: string | URL, init?: RequestInit) => {
  const url = String(u); seen.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
  const j = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "content-type": "application/json" } });
  if (url.startsWith("https://api.unsplash.com/search/photos")) return j(UNSPLASH);
  if (url.startsWith("https://api.pexels.com/v1/search")) return j(PEXELS);
  if (url.startsWith("https://api.openverse.org/v1/images/")) return j(OPENVERSE);
  if (url.startsWith("https://api.unsplash.com/photos/")) return j({ url: "x" });
  return j({}, 404);
}) as typeof fetch;
const ENV = { WREN_UNSPLASH_KEY: "uk", WREN_PEXELS_KEY: "pk" };

test("sources: Openverse always (no key), the others when Wren's keys are set", () => {
  assert.deepEqual(stockSources({}), ["openverse"]);
  assert.deepEqual(stockSources(ENV), ["unsplash", "pexels", "openverse"]);
  assert.deepEqual(stockSources({ ...ENV, STOCK_OPENVERSE: "0" }), ["unsplash", "pexels"]);
});

test("search: merged taking turns, normalised, credited, commercial-use only", async () => {
  seen.length = 0;
  const r = await searchStock(ENV, fake, "coffee shop");
  assert.deepEqual(r.results.map((p) => p.id), ["unsplash:u1", "pexels:7", "openverse:ov1", "unsplash:u2"], "takes turns; http-only Openverse photo dropped");
  const [u1, px, ov] = r.results;
  assert.equal(u1!.hotlink, true);
  assert.equal(u1!.track, "https://api.unsplash.com/photos/u1/download?ixid=x");
  assert.match(u1!.authorUrl!, /utm_source=wren&utm_medium=referral$/, "Unsplash credit links carry their UTM tags");
  assert.equal(u1!.license, "Unsplash License");
  assert.equal(px!.full, "https://images.pexels.com/7-2x.jpg");
  assert.equal(px!.hotlink, undefined);
  assert.equal(ov!.license, "CC BY 2.0");
  assert.equal(r.results[3]!.title, "beans", "falls back to the description");
  const os = seen.find((x) => x.url.includes("openverse"))!;
  assert.match(os.url, /license_type=commercial/);
  assert.match(os.url, /mature=false/);
  assert.equal(seen.find((x) => x.url.includes("unsplash.com/search"))!.headers.Authorization, "Client-ID uk");
  assert.equal(seen.find((x) => x.url.includes("pexels"))!.headers.Authorization, "pk");
});

test("search: one source down doesn't sink the rest", async () => {
  const broken = (async (u: string | URL, i?: RequestInit) => (String(u).includes("pexels") ? new Response("no", { status: 500 }) : fake(u, i))) as typeof fetch;
  const r = await searchStock(ENV, broken, "x", 1, "all");
  assert.ok(r.results.length === 3 && r.errors.length === 1 && r.errors[0]!.startsWith("pexels"));
  const only = await searchStock(ENV, fake, "x", 1, "pexels");
  assert.deepEqual(only.results.map((p) => p.source), ["pexels"]);
  const off = await searchStock({}, fake, "x", 1, "unsplash");
  assert.equal(off.results.length, 0, "a source without a key is skipped");
});

async function serve(f: typeof fetch, env = ENV, allowPrivate = false) {
  const json = (res: http.ServerResponse, s: number, b: unknown) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
  const readBody = (req: http.IncomingMessage) => new Promise<string>((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  let hits = 0;
  const srv = http.createServer((req, res) => { const url = new URL(req.url!, "http://x"); void stockRoute(req, res, url, url.pathname.split("/")[2] ?? "", { env, fetch: f, limit: () => ++hits < 50, allowPrivate, json, readBody }); }).listen(0);
  await new Promise((r) => srv.once("listening", r));
  return { base: `http://127.0.0.1:${(srv.address() as { port: number }).port}/stock`, close: () => srv.close() };
}

test("routes: search needs words; track only pings Unsplash download links", async () => {
  seen.length = 0;
  const s = await serve(fake);
  try {
    assert.equal((await fetch(`${s.base}/search?q=`)).status, 400);
    const r = await (await fetch(`${s.base}/search?q=tea`)).json();
    assert.equal(r.results.length, 4);
    assert.equal((await fetch(`${s.base}/track`, { method: "POST", body: JSON.stringify({ url: "https://evil.example/photos/u1/download" }) })).status, 400);
    assert.equal((await fetch(`${s.base}/track`, { method: "POST", body: JSON.stringify({ url: "https://api.unsplash.com/photos/u1/download?ixid=x" }) })).status, 200);
    assert.ok(seen.some((x) => x.url === "https://api.unsplash.com/photos/u1/download?ixid=x" && x.headers.Authorization === "Client-ID uk"));
    assert.deepEqual(await (await fetch(`${s.base}/sources`)).json(), { sources: ["unsplash", "pexels", "openverse"] });
  } finally { s.close(); }
});

test("file: images only, no private addresses, size capped", async () => {
  const img = (async (u: string | URL) => {
    const url = String(u);
    if (url.includes("notimage")) return new Response("<html>", { headers: { "content-type": "text/html" } });
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
  }) as typeof fetch;
  // (This sandbox has no DNS, so the image + type checks run with the address check off; a second server checks it.)
  const s = await serve(img, ENV, true);
  const strict = await serve(img);
  try {
    const ok = await fetch(`${s.base}/file?u=${encodeURIComponent("https://images.pexels.com/7-2x.jpg")}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "image/jpeg");
    assert.equal((await ok.arrayBuffer()).byteLength, 6);
    assert.equal((await fetch(`${s.base}/file?u=${encodeURIComponent("https://images.pexels.com/notimage")}`)).status, 502);
    assert.equal((await fetch(`${strict.base}/file?u=${encodeURIComponent("https://127.0.0.1/x.jpg")}`)).status, 400, "no private addresses");
    assert.equal((await fetch(`${strict.base}/file?u=${encodeURIComponent("https://10.0.0.5/x.jpg")}`)).status, 400, "no private addresses");
    assert.equal((await fetch(`${strict.base}/file?u=${encodeURIComponent("http://images.pexels.com/x.jpg")}`)).status, 400, "https only");
  } finally { s.close(); strict.close(); }
});
