import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { createHosting, matchRedirect, parseRedirects, routeMatches, seoRoutes, slugProblem, slugify } from "../apps/connect/src/hosting.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { addPage, createProject } from "../packages/core/src/index.ts";

const TOOLCHAIN = "/opt/sd-artifact/node_modules";
function exportZip(name = "Kiln Cafe", extra: Record<string, string> = {}) {
  let p = createProject(name);
  p = addPage(p, "About", "/about");
  const files = { ...compileReact(p).files, ...extra };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`kiln-cafe/${k}`, strToU8(v)])));
}
function get(port: number, host: string, path: string, headers: Record<string, string> = {}, method = "GET", body?: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((ok, bad) => {
    const r = http.request({ host: "127.0.0.1", port, path, method, headers: { Host: host, ...headers } }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: b })); });
    r.on("error", bad); if (body) r.write(body); r.end();
  });
}

test("slugs, routes, redirects", () => {
  assert.equal(slugify("Kiln Café & Bakery!"), "kiln-cafe-bakery");
  assert.equal(slugProblem("api"), '"api" is reserved');
  assert.ok(slugProblem("a--b"));
  assert.ok(slugProblem("-x"));
  assert.equal(slugProblem("kiln"), null);
  assert.ok(routeMatches("/blog/:slug", "/blog/hello"));
  assert.ok(!routeMatches("/blog/:slug", "/blog"));
  assert.ok(routeMatches("/", "/"));
  const rules = parseRedirects("# x\n/old /new 301\n/docs/* /help/:splat 302\n/spa /index.html 200");
  assert.equal(matchRedirect(rules, "/old")?.to, "/new");
  assert.equal(matchRedirect(rules, "/docs/a/b")?.to, "/help/a/b");
  assert.equal(matchRedirect(rules, "/spa"), null);
  assert.equal(seoRoutes('const ROUTES = [\n  {"path": "/", "head": "x"}\n];\nconst NOT_FOUND = "nf";')?.routes[0]?.path, "/");
});

test("publish → build → serve, previews, rollback, password", async () => {
  let t = 1_700_000_000_000;
  const h = await createHosting({ dir: mkdtempSync(join(tmpdir(), "host-")), domain: "sites.test", toolchain: TOOLCHAIN, now: () => (t += 1000) });
  const srv = http.createServer((req, res) => { void h.serve(req, res).then((done) => { if (!done) { res.writeHead(418); res.end(); } }); }).listen(0);
  const port = (srv.address() as { port: number }).port;
  try {
    const site = h.create("u1", { project: "p1", name: "Kiln Café" });
    assert.equal(site.slug, "kiln-cafe");
    assert.equal(site.url, "https://kiln-cafe.sites.test");
    assert.equal(h.create("u2", { project: "p9", name: "Kiln Café" }).slug, "kiln-cafe-2", "names that collide get a number");
    assert.throws(() => h.create("u2", { project: "p9", name: "x", slug: "kiln-cafe" }), /taken/);
    assert.equal((await get(port, "kiln-cafe.sites.test", "/")).status, 404, "nothing published yet");
    assert.equal((await get(port, "other.example.com", "/")).status, 418, "other hosts pass through");

    const d1 = h.deploy("u1", site.id, exportZip(), { production: true, message: "first" });
    assert.equal(d1.status, "building");
    assert.throws(() => h.deploy("u1", site.id, exportZip(), { production: true }), /already building/);
    await h.idle();
    const r1 = h.deployOf("u1", site.id, d1.id);
    assert.equal(r1.status, "ready", r1.log);
    assert.ok(r1.files >= 4, String(r1.files));
    const home = await get(port, "kiln-cafe.sites.test", "/");
    assert.equal(home.status, 200);
    assert.match(home.body, /<script type="module" crossorigin src="\/assets\/main-[A-Z0-9]+\.js">/);
    assert.match(home.body, /<link rel="stylesheet" crossorigin href="\/assets\/main-[A-Z0-9]+\.css">/);
    assert.doesNotMatch(home.body, /src\/main\.tsx/);
    const js = /src="(\/assets\/[^"]+\.js)"/.exec(home.body)![1]!;
    const jsr = await get(port, "kiln-cafe.sites.test", js);
    assert.equal(jsr.status, 200);
    assert.match(String(jsr.headers["cache-control"]), /immutable/);
    assert.ok(jsr.body.length > 50_000, "react is bundled in");
    assert.match(String(jsr.headers["content-type"]), /javascript/);
    const about = await get(port, "kiln-cafe.sites.test", "/about");
    assert.equal(about.status, 200);
    assert.match(about.body, /<title>About/);
    const nf = await get(port, "kiln-cafe.sites.test", "/nope");
    assert.equal(nf.status, 404);
    assert.match(nf.body, /Not found/);
    assert.equal((await get(port, "kiln-cafe.sites.test", "/robots.txt")).status, 200);
    assert.equal((await get(port, "kiln-cafe.sites.test", "/.wren-routes.json")).status, 404, "internal files hidden");
    assert.equal((await get(port, "kiln-cafe.sites.test", "/../../etc/passwd")).status, 404);
    const etag = String(jsr.headers.etag);
    assert.equal((await get(port, "kiln-cafe.sites.test", js, { "If-None-Match": etag })).status, 304);

    // a preview doesn't touch the live site
    const zip2 = exportZip("Kiln Two", { "public/_redirects": "/menu /about 301\n" });
    const d2 = h.deploy("u1", site.id, zip2, { production: false });
    await h.idle();
    const p2 = h.deployOf("u1", site.id, d2.id);
    assert.equal(p2.status, "ready", p2.log);
    assert.match(p2.url, /^https:\/\/kiln-cafe--[a-z0-9]{8}\.sites\.test$/);
    const previewHost = new URL(p2.url).host;
    const pv = await get(port, previewHost, "/");
    assert.match(pv.body, /Kiln Two/);
    assert.equal(pv.headers["x-robots-tag"], "noindex");
    assert.equal((await get(port, previewHost, "/menu")).headers.location, "/about", "redirects from _redirects");
    assert.match((await get(port, "kiln-cafe.sites.test", "/")).body, /Kiln Cafe/, "live site unchanged");
    h.promote("u1", site.id, d2.id);
    assert.match((await get(port, "kiln-cafe.sites.test", "/")).body, /Kiln Two/, "preview made live");
    h.promote("u1", site.id, d1.id);
    assert.match((await get(port, "kiln-cafe.sites.test", "/")).body, /Kiln Cafe/, "rolled back");
    assert.throws(() => h.promote("u2", site.id, d1.id), /No such site/);

    // build errors are reported, live site keeps working
    const broken = exportZip("Broken", { "src/main.tsx": "import x from './nope';\nconsole.log(x);" });
    const d3 = h.deploy("u1", site.id, broken, { production: true });
    await h.idle();
    const f3 = h.deployOf("u1", site.id, d3.id);
    assert.equal(f3.status, "failed");
    assert.match(f3.log, /Build failed[\s\S]*nope/);
    assert.match((await get(port, "kiln-cafe.sites.test", "/")).body, /Kiln Cafe/);
    assert.throws(() => h.deploy("u1", site.id, strToU8("not a zip at all, honestly"), { production: true }), /\.zip/);
    await h.idle();

    // password
    h.update("u1", site.id, { password: "open sesame" });
    const locked = await get(port, "kiln-cafe.sites.test", "/");
    assert.equal(locked.status, 401);
    assert.match(locked.body, /This site is private/);
    assert.equal((await get(port, "kiln-cafe.sites.test", "/__wren/unlock", { "Content-Type": "application/x-www-form-urlencoded" }, "POST", "password=wrong")).status, 401);
    const ok = await get(port, "kiln-cafe.sites.test", "/__wren/unlock", { "Content-Type": "application/x-www-form-urlencoded" }, "POST", "password=open+sesame");
    assert.equal(ok.status, 303);
    const cookie = String(ok.headers["set-cookie"]).split(";")[0]!;
    assert.equal((await get(port, "kiln-cafe.sites.test", "/", { Cookie: cookie })).status, 200);
    h.update("u1", site.id, { password: "" });
    assert.equal((await get(port, "kiln-cafe.sites.test", "/")).status, 200);

    // Caddy ask + unpublish + delete
    assert.ok(h.ask("kiln-cafe.sites.test"));
    assert.ok(!h.ask("evil.sites.test"));
    assert.ok(!h.ask("kiln-cafe.other.test"));
    h.unpublish("u1", site.id);
    assert.equal((await get(port, "kiln-cafe.sites.test", "/")).status, 404);
    h.remove("u1", site.id);
    assert.ok(!h.ask("kiln-cafe.sites.test"));
  } finally { srv.close(); h.close(); }
});
