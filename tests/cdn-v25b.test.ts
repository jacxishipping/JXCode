import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { cacheControl, isCloudflare, memoryCache, negotiate, precompress, purger, rangeOf, visitorIp } from "../apps/connect/src/cdn.ts";
import { createHosting } from "../apps/connect/src/hosting.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { addPage, createProject } from "../packages/core/src/index.ts";

const TOOLCHAIN = "/opt/sd-artifact/node_modules";
function get(port: number, host: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((ok, bad) => {
    const r = http.request({ host: "127.0.0.1", port, path, headers: { Host: host, ...headers } }, (res) => { const b: Buffer[] = []; res.on("data", (c) => b.push(c)); res.on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(b) })); });
    r.on("error", bad); r.end();
  });
}

test("precompress, negotiate, ranges, cache rules, memory cache", () => {
  const d = mkdtempSync(join(tmpdir(), "cdn-"));
  writeFileSync(join(d, "a.js"), "console.log('hello wren');\n".repeat(200));
  writeFileSync(join(d, "tiny.css"), "a{}");
  writeFileSync(join(d, "p.png"), Buffer.alloc(5000, 1));
  assert.equal(precompress(d), 2);
  assert.ok(existsSync(join(d, "a.js.br")) && existsSync(join(d, "a.js.gz")) && !existsSync(join(d, "tiny.css.br")) && !existsSync(join(d, "p.png.br")));
  assert.equal(negotiate(join(d, "a.js"), "gzip, deflate, br").encoding, "br");
  assert.equal(negotiate(join(d, "a.js"), "gzip").encoding, "gzip");
  assert.equal(negotiate(join(d, "a.js"), "").encoding, "");
  assert.equal(negotiate(join(d, "p.png"), "br").encoding, "");
  assert.deepEqual(rangeOf("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(rangeOf("bytes=900-", 1000), { start: 900, end: 999 });
  assert.deepEqual(rangeOf("bytes=-100", 1000), { start: 900, end: 999 });
  assert.equal(rangeOf("bytes=2000-", 1000), "bad");
  assert.equal(rangeOf(undefined, 1000), null);
  assert.match(cacheControl({ immutable: true, html: false, private: false, preview: false, status: 200 })["Cache-Control"]!, /immutable/);
  const page = cacheControl({ immutable: false, html: true, private: false, preview: false, status: 200 });
  assert.match(page["Cache-Control"]!, /max-age=0/); assert.match(page["CDN-Cache-Control"]!, /s-maxage=600/);
  assert.match(cacheControl({ immutable: true, html: false, private: true, preview: false, status: 200 })["Cache-Control"]!, /private/);
  assert.equal(cacheControl({ immutable: false, html: true, private: false, preview: true, status: 200 })["CDN-Cache-Control"], "no-store");
  const mc = memoryCache(10_000, 8000);
  const a = mc.read(join(d, "a.js"), 1, 1); assert.equal(mc.read(join(d, "a.js"), 1, 1), a, "second read comes from memory");
  mc.read(join(d, "p.png"), 1, 1); assert.ok(mc.size <= 10_000, "stays under its budget");
});

test("purge: Cloudflare hosts, page fallback, webhook, none", async () => {
  const calls: { url: string; body: any }[] = [];
  let hostsOk = true;
  const f = async (url: string, init: { body: string }) => { const body = JSON.parse(init.body); calls.push({ url, body }); return { ok: body.hosts ? hostsOk : true, status: 200, json: async () => ({}) }; };
  const cf = purger({ WREN_CDN: "cloudflare", CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ZONE_ID: "z" }, f)!;
  assert.deepEqual(await cf(["a.sites.test", "shop.com"], ["/", "/about"]), { ok: true, purged: 2, via: "cloudflare" });
  assert.deepEqual(calls[0]!.body, { hosts: ["a.sites.test", "shop.com"] });
  assert.match(calls[0]!.url, /zones\/z\/purge_cache/);
  hostsOk = false; calls.length = 0;
  const r = await cf(["a.sites.test"], ["/", "/about", "/blog/:slug"]);
  assert.equal(r.ok, true); assert.equal(r.purged, 2, "dynamic patterns can't be purged as pages");
  assert.deepEqual(calls[1]!.body.files, ["https://a.sites.test/", "https://a.sites.test/about"]);
  const wh = purger({ WREN_CDN_PURGE_URL: "https://cdn.example/purge" }, f)!;
  assert.equal((await wh(["a"], ["/"])).via, "webhook");
  assert.equal(purger({}), null);
});

test("visitor address behind Cloudflare only when trusted", () => {
  assert.ok(isCloudflare("172.67.1.2")); assert.ok(isCloudflare("::ffff:104.16.0.9")); assert.ok(isCloudflare("2606:4700:10::1"));
  assert.ok(!isCloudflare("8.8.8.8")); assert.ok(!isCloudflare("2001:db8::1"));
  const h = { "cf-connecting-ip": "203.0.113.7" };
  assert.equal(visitorIp("172.67.1.2", h, { WREN_TRUST_CDN: "cloudflare" }), "203.0.113.7");
  assert.equal(visitorIp("8.8.8.8", h, { WREN_TRUST_CDN: "cloudflare" }), "8.8.8.8", "a spoofed header from anyone else is ignored");
  assert.equal(visitorIp("172.67.1.2", h, {}), "172.67.1.2");
});

test("Wren Hosting serves brotli, ranges, 304s and purges on publish/rollback/unpublish", async () => {
  const purges: { hosts: string[]; paths: string[] }[] = [];
  let t = 1_700_000_000_000;
  const h = await createHosting({ dir: mkdtempSync(join(tmpdir(), "hostcdn-")), domain: "sites.test", toolchain: TOOLCHAIN, now: () => (t += 1000), purge: async (hosts, paths) => { purges.push({ hosts, paths }); return { ok: true, purged: hosts.length, via: "test" }; } });
  const srv = http.createServer((req, res) => { void h.serve(req, res).then((done) => { if (!done) { res.writeHead(418); res.end(); } }); }).listen(0);
  const port = (srv.address() as { port: number }).port;
  try {
    let p = createProject("Kiln"); p = addPage(p, "About", "/about");
    const zip = () => zipSync(Object.fromEntries(Object.entries(compileReact(p).files).map(([k, v]) => [`kiln/${k}`, strToU8(v)])));
    const site = h.create("u1", { project: "p1", name: "Kiln" });
    const d1 = h.deploy("u1", site.id, zip(), { production: true }); await h.idle();
    const r1 = h.deployOf("u1", site.id, d1.id);
    assert.equal(r1.status, "ready", r1.log);
    assert.match(r1.log, /Compressed \d+ copies/);
    assert.ok(!/\.br|\.gz/.test(String(r1.files)) && r1.files < 40, "compressed copies aren't counted as files");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(purges.length, 1); assert.deepEqual(purges[0]!.hosts, ["kiln.sites.test"]); assert.ok(purges[0]!.paths.includes("/about"));

    const home = await get(port, "kiln.sites.test", "/", { "Accept-Encoding": "gzip, br" });
    assert.equal(home.status, 200); assert.equal(home.headers["content-encoding"], "br"); assert.equal(home.headers.vary, "Accept-Encoding");
    assert.match(brotliDecompressSync(home.body).toString(), /<title>/);
    assert.match(String(home.headers["cdn-cache-control"]), /s-maxage/);
    const js = /src="(\/assets\/[^"]+\.js)"/.exec(brotliDecompressSync(home.body).toString())![1]!;
    const gz = await get(port, "kiln.sites.test", js, { "Accept-Encoding": "gzip" });
    assert.equal(gz.headers["content-encoding"], "gzip"); assert.ok(gunzipSync(gz.body).length > gz.body.length * 2);
    const plain = await get(port, "kiln.sites.test", js);
    assert.equal(plain.headers["content-encoding"], undefined); assert.equal(plain.headers["accept-ranges"], "bytes");
    const part = await get(port, "kiln.sites.test", js, { Range: "bytes=10-19" });
    assert.equal(part.status, 206); assert.equal(part.body.length, 10); assert.equal(part.body.toString(), plain.body.subarray(10, 20).toString());
    assert.match(String(part.headers["content-range"]), new RegExp(`^bytes 10-19/${plain.body.length}$`));
    assert.equal((await get(port, "kiln.sites.test", js, { Range: "bytes=99999999-" })).status, 416);
    const again = await get(port, "kiln.sites.test", js, { "If-None-Match": String(plain.headers.etag) });
    assert.equal(again.status, 304);
    assert.notEqual(home.headers.etag, (await get(port, "kiln.sites.test", "/")).headers.etag, "each encoding has its own tag");

    const d2 = h.deploy("u1", site.id, zip(), { production: false }); await h.idle();
    assert.equal(purges.length, 1, "a preview doesn't purge the live site");
    h.promote("u1", site.id, d2.id); assert.equal(purges.length, 2);
    h.update("u1", site.id, { password: "secret12" }); assert.ok(purges.length >= 3, "locking a site drops cached pages");
    assert.equal((await get(port, "kiln.sites.test", "/")).status, 401);
    h.update("u1", site.id, { password: "" });
    const n = purges.length;
    h.unpublish("u1", site.id); assert.equal(purges.length, n + 1);
  } finally { srv.close(); }
});
