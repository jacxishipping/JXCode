import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { createHosting } from "../apps/connect/src/hosting.ts";
import { parseEnv, seal, unseal } from "../apps/connect/src/functions.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createProject } from "../packages/core/src/index.ts";

const TOOLCHAIN = "/opt/sd-artifact/node_modules";
const FILES: Record<string, string> = {
  "api/_helper.ts": `export const greet = (n: string) => "hi " + n;`,
  "api/hello.ts": `import { greet } from "./_helper";\nexport async function GET(request: Request): Promise<Response> {\n  const u = new URL(request.url);\n  return Response.json({ msg: greet(u.searchParams.get("n") ?? "you"), secret: process.env.SECRET_X ?? null, extra: process.env.EXTRA ?? null, site: process.env.WREN_SITE_URL, connect: process.env.RELAY_KEY ?? null });\n}`,
  "api/hooks/echo.ts": `export async function POST(request: Request): Promise<Response> {\n  const body = await request.text();\n  return new Response(body.toUpperCase(), { status: 201, headers: { "x-sig": request.headers.get("stripe-signature") ?? "", "content-type": "text/plain" } });\n}`,
  "api/stream.ts": `export async function GET(): Promise<Response> {\n  const s = new ReadableStream({ async start(c) { for (const w of ["a", "b", "c"]) { c.enqueue(new TextEncoder().encode("data: " + w + "\\n\\n")); await new Promise((r) => setTimeout(r, 20)); } c.close(); } });\n  return new Response(s, { headers: { "content-type": "text/event-stream" } });\n}`,
  "api/sneaky.ts": `import { readFileSync } from "node:fs";\nimport { execSync } from "node:child_process";\nexport async function GET(): Promise<Response> {\n  const out: Record<string, string> = {};\n  try { readFileSync("/etc/hostname"); out.fs = "read"; } catch (e) { out.fs = (e as { code?: string }).code ?? "blocked"; }\n  try { execSync("id"); out.cp = "ran"; } catch (e) { out.cp = (e as { code?: string }).code ?? "blocked"; }\n  return Response.json(out);\n}`,
  "api/boom.ts": `export async function GET(): Promise<Response> { throw new Error("kaboom"); }`,
  "api/slow.ts": `export async function GET(): Promise<Response> { await new Promise((r) => setTimeout(r, 5000)); return new Response("late"); }`,
  ".env.local": `SECRET_X="from-export"\nVITE_PUBLIC=ok\n`,
  ".env.example": `SECRET_X=\nNEEDED_Y=\nVITE_PUBLIC=\n`,
};
function exportZip() {
  const files = { ...compileReact(createProject("Fn Site")).files, ...FILES };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
function req(port: number, host: string, path: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((ok, bad) => {
    const r = http.request({ host: "127.0.0.1", port, path, method: o.method ?? "GET", headers: { Host: host, ...(o.headers ?? {}) } }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: b })); });
    r.on("error", bad); if (o.body) r.write(o.body); r.end();
  });
}

test("env parsing + sealing", () => {
  assert.deepEqual(parseEnv(`A=1\n# c\nexport B="x y"\nC='z' \nD=v # note\nbad line`), { A: "1", B: "x y", C: "z", D: "v" });
  const box = seal("s3cret", { K: "v" });
  assert.ok(!box.includes("v\""));
  assert.deepEqual(unseal("s3cret", box), { K: "v" });
  assert.equal(unseal("other", box), null);
});

test("server functions, env, custom domains", async () => {
  process.env.RELAY_KEY = "connect-secret-must-not-leak";
  const records: Record<string, { cname?: string[]; txt?: string[][]; a?: string[] }> = { "fn-site.sites.test": { a: ["203.0.113.7"] } };
  const dns = {
    resolveCname: async (h: string) => records[h]?.cname ?? Promise.reject(new Error("ENODATA")),
    resolveTxt: async (h: string) => records[h]?.txt ?? Promise.reject(new Error("ENODATA")),
    resolve4: async (h: string) => records[h]?.a ?? Promise.reject(new Error("ENODATA")),
  };
  const dir = mkdtempSync(join(tmpdir(), "fn-"));
  const h = await createHosting({ dir, domain: "sites.test", toolchain: TOOLCHAIN, dns, functions: { timeoutMs: 1500, idleMs: 60_000 } });
  const srv = http.createServer((q, s) => { void h.serve(q, s).then((done) => { if (!done) { s.writeHead(418); s.end(); } }); }).listen(0);
  const port = (srv.address() as { port: number }).port;
  const H = "fn-site.sites.test";
  try {
    const site = h.create("u1", { project: "p", name: "Fn Site" });
    const d = h.deploy("u1", site.id, exportZip(), { production: true });
    await h.idle();
    const dep = h.deployOf("u1", site.id, d.id);
    assert.equal(dep.status, "ready", dep.log);
    assert.deepEqual([...dep.functions].sort(), ["boom", "hello", "hooks/echo", "slow", "sneaky", "stream"]);
    assert.deepEqual(dep.needs, ["SECRET_X", "NEEDED_Y"]);
    assert.deepEqual(dep.provided, ["SECRET_X"]);
    const stored = readdirSync(join(dir, "sites", site.id, d.id));
    assert.ok(stored.includes(".fn") && stored.includes(".fn-env"));
    assert.ok(!readFileSync(join(dir, "sites", site.id, d.id, ".fn-env"), "utf8").includes("from-export"), "env sealed at rest");
    assert.equal((await req(port, H, "/.fn-env")).status, 404);
    assert.equal((await req(port, H, "/.fn/hello.mjs")).status, 404);

    const r = await req(port, H, "/api/hello?n=Kiln");
    assert.equal(r.status, 200, r.body);
    const j = JSON.parse(r.body);
    assert.equal(j.msg, "hi Kiln");
    assert.equal(j.secret, "from-export", "env from the export's .env.local");
    assert.equal(j.site, "https://fn-site.sites.test");
    assert.equal(j.connect, null, "Connect's own env never reaches functions");
    assert.deepEqual(h.env("u1", site.id).missing, ["NEEDED_Y"]);
    const e2 = h.setEnv("u1", site.id, { EXTRA: "set-in-wren", SECRET_X: "overridden" });
    assert.deepEqual(e2.missing, ["NEEDED_Y"]);
    assert.deepEqual(e2.keys.map((k) => k.key), ["EXTRA", "SECRET_X"]);
    assert.throws(() => h.setEnv("u1", site.id, { NODE_OPTIONS: "--x" }), /can't be set/);
    const j2 = JSON.parse((await req(port, H, "/api/hello")).body);
    assert.equal(j2.extra, "set-in-wren");
    assert.equal(j2.secret, "overridden", "site settings win over the export");

    const echo = await req(port, H, "/api/hooks/echo", { method: "POST", body: "raw body", headers: { "stripe-signature": "t=1,v1=abc", "content-type": "text/plain" } });
    assert.equal(echo.status, 201);
    assert.equal(echo.body, "RAW BODY");
    assert.equal(echo.headers["x-sig"], "t=1,v1=abc", "webhook signatures get through");
    const st = await req(port, H, "/api/stream");
    assert.equal(st.body, "data: a\n\ndata: b\n\ndata: c\n\n");
    const sneaky = JSON.parse((await req(port, H, "/api/sneaky")).body);
    assert.equal(sneaky.fs, "ERR_ACCESS_DENIED");
    assert.equal(sneaky.cp, "ERR_ACCESS_DENIED");
    const boom = await req(port, H, "/api/boom");
    assert.equal(boom.status, 504);
    assert.match(boom.body, /kaboom/);
    const slow = await req(port, H, "/api/slow");
    assert.equal(slow.status, 504);
    assert.match(slow.body, /too long/);
    assert.equal((await req(port, H, "/api/nope")).status, 404);
    assert.equal((await req(port, H, "/api/hello", { method: "DELETE" })).status, 405);
    assert.ok(h.logs("u1", site.id).some((l) => /kaboom/.test(l)), "function errors in the site log");
    assert.ok(h.logs("u1", site.id).some((l) => /GET \/api\/hello 200/.test(l)));

    // password protection doesn't block functions (webhooks)
    h.update("u1", site.id, { password: "letmein1" });
    assert.equal((await req(port, H, "/")).status, 401);
    assert.equal((await req(port, H, "/api/hello")).status, 200);
    h.update("u1", site.id, { password: "" });

    // custom domains
    await assert.rejects(h.addDomain("u1", site.id, "not a domain"), /doesn't look like a domain/);
    await assert.rejects(h.addDomain("u1", site.id, "x.sites.test"), /site's address/);
    const www = await h.addDomain("u1", site.id, "https://WWW.Kiln.Cafe/menu");
    assert.equal(www.domain, "www.kiln.cafe");
    assert.equal(www.verified, false);
    assert.deepEqual(www.records.map((x) => `${x.type} ${x.name} ${x.type === "TXT" ? "" : x.value}`.trim()), ["CNAME www.kiln.cafe fn-site.sites.test", "TXT _wren-verify.www.kiln.cafe"]);
    assert.equal((await req(port, "www.kiln.cafe", "/")).status, 418, "not served until verified");
    assert.ok(!h.ask("www.kiln.cafe"));
    records["www.kiln.cafe"] = { cname: ["fn-site.sites.test."] };
    assert.equal((await h.checkDomain("u1", site.id, "www.kiln.cafe")).verified, true);
    assert.ok(h.ask("www.kiln.cafe"));
    const apex = await h.addDomain("u1", site.id, "kiln.cafe");
    assert.deepEqual(apex.records[0], { type: "A", name: "kiln.cafe", value: "203.0.113.7" });
    records["_wren-verify.kiln.cafe"] = { txt: [[apex.records[1]!.value]] };
    assert.equal((await h.checkDomain("u1", site.id, "kiln.cafe")).verified, true, "TXT verification works too");
    // v1.2k: the verified list for nginx servers (the wren-domains timer reads it)
    assert.equal(readFileSync(join(dir, "tls-domains.txt"), "utf8"), "kiln.cafe\nwww.kiln.cafe\n");
    await assert.rejects(h.addDomain("u2", h.create("u2", { project: "q", name: "Other" }).id, "kiln.cafe"), /another site/);
    const cust = await req(port, "www.kiln.cafe", "/");
    assert.equal(cust.status, 200);
    assert.match(cust.body, /Fn Site/);
    assert.equal(JSON.parse((await req(port, "www.kiln.cafe", "/api/hello")).body).site, "https://www.kiln.cafe");
    const fwd = await req(port, H, "/about?x=1");
    assert.equal(fwd.status, 301, "the Wren address forwards to the primary domain");
    assert.equal(fwd.headers.location, "https://www.kiln.cafe/about?x=1");
    assert.equal(h.list("u1")[0]!.url, "https://www.kiln.cafe");
    h.setPrimary("u1", site.id, null);
    assert.equal((await req(port, H, "/")).status, 200);
    h.removeDomain("u1", site.id, "www.kiln.cafe");
    assert.equal(readFileSync(join(dir, "tls-domains.txt"), "utf8"), "kiln.cafe\n", "removed domains leave the list");
    assert.equal((await req(port, "www.kiln.cafe", "/")).status, 418);
    assert.ok(h.functionCount() >= 1);
    h.remove("u1", site.id);
    assert.equal(readFileSync(join(dir, "tls-domains.txt"), "utf8"), "", "a removed site takes its domains with it");
    assert.equal(h.functionCount(), 0, "removing the site stops its functions");
  } finally { srv.close(); h.close(); delete process.env.RELAY_KEY; }
});
