import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { addCollection, addField, addRecord, apiCollections, collectionCsv, createProject, importCsv, rowsOf, setCollectionApi, setRowStatus } from "../packages/core/src/index.ts";
import { cmsQuery, publicRows, type CmsCollection } from "../packages/compiler-react/server/cms-api.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createHosting } from "../apps/connect/src/hosting.ts";

function shop() {
  let p = createProject("CMS Site");
  const c = addCollection(p, "Blog Posts"); p = c.project;
  p = addField(p, c.id, "Views", "number").project;
  p = addField(p, c.id, "Tags", "text").project;
  for (const [name, views, tags] of [["Alpha", 10, "news"], ["Beta, the sequel", 250, "guides"], ["Gamma", 40, "news"], ["Delta", 5, "news"]] as const) p = addRecord(p, c.id, { name, views, tags });
  const rows = rowsOf(p.data.collections.find((x) => x.id === c.id));
  p = setRowStatus(p, c.id, rows[3]!.id, "draft");
  return { p, id: c.id };
}

test("CSV out round-trips through CSV in; the API switch", () => {
  const { p, id } = shop();
  const csv = collectionCsv(p, id);
  assert.match(csv.split("\r\n")[0]!, /^Name,Views,Tags,Status,Publish at$/);
  assert.ok(csv.includes('"Beta, the sequel"'));
  const r = importCsv({ ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === id ? { ...c, seed: [] } : c)) } }, id, csv);
  assert.equal(r.added, 4);
  assert.equal(rowsOf(r.project.data.collections.find((c) => c.id === id))[1]!.name, "Beta, the sequel");
  assert.deepEqual(apiCollections(p), []);
  const on = setCollectionApi(p, id, true);
  assert.deepEqual(apiCollections(on).map((x) => x.slug), ["blog-posts"]);
  assert.deepEqual(apiCollections(setCollectionApi(on, id, false)), []);
});

test("query: search, filters, sort, pages, one item; drafts + Wren keys hidden", () => {
  const { p, id } = shop();
  const c = p.data.collections.find((x) => x.id === id)!;
  const col: CmsCollection = { slug: "blog-posts", name: c.name, fields: c.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })), rows: rowsOf(c) };
  const Q = (s: string) => cmsQuery(col, new URLSearchParams(s)) as any;
  assert.equal(Q("").total, 3, "draft hidden");
  assert.ok(Q("").items.every((r: any) => !("_status" in r)));
  assert.deepEqual(Q("tags=news").items.map((r: any) => r.name), ["Alpha", "Gamma"]);
  assert.deepEqual(Q("views[gt]=20&sort=-views").items.map((r: any) => r.name), ["Beta, the sequel", "Gamma"]);
  assert.deepEqual(Q("q=sequel").items.map((r: any) => r.name), ["Beta, the sequel"]);
  assert.deepEqual(Q("sort=views&limit=1&offset=1").items.map((r: any) => r.views), [40]);
  assert.deepEqual(Object.keys(Q("fields=views&limit=1").items[0]).sort(), ["id", "views"]);
  assert.equal(Q(`id=${col.rows[0]!.id}`).name, "Alpha");
  assert.equal(Q("nope=1").status, 400);
  assert.equal(Q("id=missing").status, 404);
  assert.equal(publicRows([{ a: 1, _publishAt: "2999-01-01T00:00:00Z" }]).length, 0);
});

test("export + Wren Hosting: /api/cms and /api/cms/<collection> answer for real", async () => {
  const { p, id } = shop();
  const files = compileReact(setCollectionApi(p, id, true)).files;
  for (const f of ["api/_cms-api.ts", "api/_cms-data.ts", "api/cms.ts", "api/cms/blog-posts.ts", "netlify/functions/cms-blog-posts.ts"]) assert.ok(files[f], f);
  assert.match(files["README.md"]!, /## CMS API/);
  assert.ok(!compileReact(p).files["api/cms.ts"], "off by default");
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  const dir = mkdtempSync(join(tmpdir(), "cms-"));
  const h = await createHosting({ dir, domain: "sites.test", toolchain: "/opt/sd-artifact/node_modules", cron: false, functions: { timeoutMs: 8000, idleMs: 60_000 } });
  const srv = http.createServer((q, s) => { void h.serve(q, s).then((done) => { if (!done) { s.writeHead(418); s.end(); } }); }).listen(0);
  const port = (srv.address() as { port: number }).port;
  const get = (path: string) => new Promise<{ status: number; body: any; headers: http.IncomingHttpHeaders }>((ok, bad) => { const q = http.request({ host: "127.0.0.1", port, path, headers: { Host: "cms-site.sites.test" } }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => ok({ status: res.statusCode!, body: JSON.parse(b || "null"), headers: res.headers })); }); q.on("error", bad); q.end(); });
  try {
    const site = h.create("u1", { project: "p", name: "CMS Site" });
    h.deploy("u1", site.id, zip, { production: true });
    await h.idle();
    const idx = await get("/api/cms");
    assert.equal(idx.status, 200, JSON.stringify(idx.body));
    assert.deepEqual(idx.body.collections.map((c: any) => [c.slug, c.items]), [["blog-posts", 3]]);
    const list = await get("/api/cms/blog-posts?tags=news&sort=-views");
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.items.map((r: any) => r.name), ["Gamma", "Alpha"]);
    assert.equal(list.headers["access-control-allow-origin"], "*");
    assert.equal((await get("/api/cms/blog-posts?bad[zz]=1")).status, 400);
  } finally { h.close(); srv.close(); }
});
