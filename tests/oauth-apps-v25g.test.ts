import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configFromEnv, createConnect } from "../apps/connect/src/server.ts";
import { createAccounts } from "../apps/connect/src/accounts.ts";

async function boot(dataDir: string) {
  const srv = http.createServer().listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
  const port = (srv.address() as { port: number }).port, base = `http://127.0.0.1:${port}`;
  const c = createConnect(configFromEnv({ PUBLIC_URL: base, PORT: String(port), DATA_DIR: dataDir, WREN_ENV_FILE: "/nonexistent", WREN_OAUTH_SLACK_CLIENT_ID: "env-slack", WREN_OAUTH_SLACK_CLIENT_SECRET: "env-secret" }));
  srv.on("request", (q, s) => void c.handle(q, s));
  return { base, stop: () => { c.close(); srv.close(); } };
}

test("Sign-in apps: admins only, live at once, kept across restarts, .env wins, nothing readable on disk", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "apps-"));
  const acc = await createAccounts({ dir: join(dataDir, "accounts") });
  const admin = acc.signIn("google", "sub-admin", { email: "boss@wren.test", name: "Boss" }).session;
  const other = acc.signIn("google", "sub-other", { email: "someone@else.test", name: "Other" }).session;
  process.env.WREN_OAUTH_SLACK_CLIENT_ID = "env-slack"; process.env.WREN_OAUTH_SLACK_CLIENT_SECRET = "env-secret";
  delete process.env.WREN_ADMIN_EMAILS;
  let s = await boot(dataDir);
  const call = (m: string, p: string, tok?: string, body?: unknown) => fetch(`${s.base}/admin/apps${p}`, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  try {
    assert.match(await (await call("GET", "")).text(), /Sign-in apps/, "the page itself is public (it uses your Wren sign-in)");
    assert.equal((await call("GET", "/list")).status, 401);
    const none = await call("GET", "/list", admin);
    assert.equal(none.status, 403); assert.match(((await none.json()) as { message: string }).message, /WREN_ADMIN_EMAILS=boss@wren\.test/, "tells you the one line to add");
    process.env.WREN_ADMIN_EMAILS = "Boss@Wren.test";
    assert.equal((await call("GET", "/list", other)).status, 403, "not an admin");
    const list = (await (await call("GET", "/list", admin)).json()) as { redirectUri: string; apps: { id: string; source: string | null }[] };
    assert.equal(list.redirectUri, `${s.base}/oauth/callback`);
    assert.equal(list.apps.find((a) => a.id === "slack")?.source, "env");
    assert.ok(list.apps.length >= 50);
    assert.equal((await call("PUT", "/notion", admin, { clientId: "bad id with spaces", clientSecret: "x" })).status, 400);
    assert.equal((await call("PUT", "/slack", admin, { clientId: "a", clientSecret: "b" })).status, 409, ".env wins");
    assert.equal((await call("PUT", "/nope", admin, { clientId: "a", clientSecret: "b" })).status, 404);
    const put = await call("PUT", "/notion", admin, { clientId: "notion-client-123", clientSecret: "secret_TOPSECRET_456" });
    assert.equal(put.status, 200); assert.equal(((await put.json()) as { live: boolean }).live, true);
    const prov = (await (await fetch(`${s.base}/oauth/providers`)).json()) as { providers: { id: string }[] };
    assert.ok(prov.providers.some((p) => p.id === "notion"), "live without a restart");
    const sealed = readFileSync(join(dataDir, "oauth-apps", "oauth-apps.sealed"), "utf8");
    assert.ok(!sealed.includes("TOPSECRET") && !sealed.includes("notion-client-123"), "sealed on disk");
    s.stop(); s = await boot(dataDir);
    const again = (await (await fetch(`${s.base}/oauth/providers`)).json()) as { providers: { id: string }[] };
    assert.ok(again.providers.some((p) => p.id === "notion"), "still there after a restart");
    assert.equal((await call("DELETE", "/notion", admin)).status, 200);
    const gone = (await (await fetch(`${s.base}/oauth/providers`)).json()) as { providers: { id: string }[] };
    assert.ok(!gone.providers.some((p) => p.id === "notion") && gone.providers.some((p) => p.id === "slack"), "removed; .env one untouched");
  } finally { s.stop(); delete process.env.WREN_OAUTH_SLACK_CLIENT_ID; delete process.env.WREN_OAUTH_SLACK_CLIENT_SECRET; delete process.env.WREN_ADMIN_EMAILS; }
});
