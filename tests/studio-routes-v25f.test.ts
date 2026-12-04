import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configFromEnv, createConnect } from "../apps/connect/src/server.ts";
import { formatRoute, parseRoute } from "../apps/studio/src/nav-route.ts";

test("Wren Connect serves the studio for its own screens, and nothing else", async () => {
  const studio = mkdtempSync(join(tmpdir(), "studio-"));
  writeFileSync(join(studio, "index.html"), "<!doctype html><title>Wren</title>");
  const srv = http.createServer().listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
  const port = (srv.address() as { port: number }).port, base = `http://127.0.0.1:${port}`;
  const c = createConnect(configFromEnv({ PUBLIC_URL: base, PORT: String(port), DATA_DIR: mkdtempSync(join(tmpdir(), "d-")), STUDIO_DIR: studio, WREN_ENV_FILE: "/nonexistent" }));
  srv.on("request", (q, s) => void c.handle(q, s));
  try {
    for (const p of ["/", "/p/prj_abc123", "/p/prj_abc123/", "/p/prj_abc123/integrations", "/p/prj_abc123/data?item=collection:col_1", "/profile"]) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.match(await r.text(), /<title>Wren<\/title>/, p);
    }
    for (const p of ["/p/a/b/c/d", "/p/../../etc/passwd", "/nope.js"]) assert.notEqual((await fetch(base + p)).status, 200, p);
    assert.equal((await (await fetch(`${base}/health`)).json() as { ok: boolean }).ok, true, "API routes untouched");
  } finally { c.close(); srv.close(); }
});

test("addresses: parse ↔ format round trip, junk ignored", () => {
  const r = { project: "prj_x", workspace: "integrations" as const, page: "pg_2", sheet: "theme", item: "add", left: "layers", right: "theme", tab: "seo" };
  assert.deepEqual(parseRoute(...(formatRoute(r).split("?") as [string, string]).map((x, i) => (i ? `?${x}` : `/${x}`)) as [string, string]), r);
  assert.deepEqual(parseRoute("/p/prj_x/nonsense", "?sheet=hack&left=evil&preview=1"), { project: "prj_x", preview: true });
  assert.deepEqual(parseRoute("/profile", ""), { view: "profile" });
  assert.deepEqual(parseRoute("/", ""), {});
  assert.equal(formatRoute({ project: "prj_x", workspace: "design" }), "p/prj_x");
});
