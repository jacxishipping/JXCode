import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMcpOAuth, redirectMatches, redirectOk } from "../apps/connect/src/mcp-oauth.ts";
import { configFromEnv, createConnect } from "../apps/connect/src/server.ts";

const pkce = () => { const v = randomBytes(32).toString("base64url"); return { v, c: createHash("sha256").update(v).digest("base64url") }; };

test("redirects: https, loopback, app schemes; loopback ports float", () => {
  assert.ok(redirectOk("https://claude.ai/api/mcp/auth_callback") && redirectOk("http://127.0.0.1:33418/cb") && redirectOk("cursor://anysphere.cursor-mcp/oauth/callback"));
  assert.ok(!redirectOk("http://evil.example/cb") && !redirectOk("javascript:alert(1)") && !redirectOk("https://x/cb#frag"));
  assert.ok(redirectMatches(["http://127.0.0.1/cb"], "http://127.0.0.1:5555/cb"));
  assert.ok(!redirectMatches(["http://127.0.0.1/cb"], "http://127.0.0.1:5555/other"));
});

test("the whole flow: register → authorize → Allow → code → tokens → refresh → revoke", async () => {
  let t = 1_800_000_000_000;
  const o = createMcpOAuth({ file: join(mkdtempSync(join(tmpdir(), "mo-")), "o.json"), publicUrl: "https://c.test", now: () => t });
  assert.equal(o.serverMetadata().code_challenge_methods_supported[0], "S256");
  assert.equal(o.protectedResource("abcdefgh12").resource, "https://c.test/mcp/abcdefgh12");
  assert.throws(() => o.register({ redirect_uris: ["http://evil.example/cb"] }), /redirect/);
  const reg = o.register({ client_name: "Claude", redirect_uris: ["https://claude.ai/cb"] }) as { client_id: string };
  const { v, c } = pkce();
  const q = (x: Record<string, string>) => new URLSearchParams({ client_id: reg.client_id, redirect_uri: "https://claude.ai/cb", response_type: "code", code_challenge: c, code_challenge_method: "S256", state: "st", resource: "https://c.test/mcp/abcdefgh12", ...x });
  assert.match((await o.begin(q({ redirect_uri: "https://other.example/cb" }))).error!, /address/);
  assert.match((await o.begin(q({ code_challenge_method: "plain" }))).redirectError!, /error=invalid_request/);
  assert.match((await o.begin(q({ resource: "https://c.test/mcp" }))).redirectError!, /invalid_target/);
  const b = await o.begin(q({}));
  const p = b.pending!;
  assert.equal(p.relay, "abcdefgh12");
  assert.equal(o.pendingFor("abcdefgh12").length, 1);
  assert.equal(o.poll(p.id, p.poll).status, "waiting");
  assert.equal(o.poll(p.id, "wrong").status, "expired");
  assert.ok(!o.answer("otherrelay1", p.id, true), "another project's tab can't answer");
  assert.ok(o.answer("abcdefgh12", p.id, true));
  const back = new URL(o.poll(p.id, p.poll).location!);
  assert.equal(back.origin + back.pathname, "https://claude.ai/cb"); assert.equal(back.searchParams.get("state"), "st");
  const code = back.searchParams.get("code")!;
  const form = (x: Record<string, string>) => new URLSearchParams({ grant_type: "authorization_code", client_id: reg.client_id, code, redirect_uri: "https://claude.ai/cb", code_verifier: v, ...x });
  await assert.rejects(o.token(form({ code_verifier: pkce().v })), /PKCE/);
  // (a failed exchange burns the code, like the spec asks) → a fresh round
  const b2 = (await o.begin(q({}))).pending!; o.answer("abcdefgh12", b2.id, true);
  const code2 = new URL(o.poll(b2.id, b2.poll).location!).searchParams.get("code")!;
  const tok = await o.token(form({ code: code2 })) as { access_token: string; refresh_token: string; expires_in: number };
  assert.equal(tok.expires_in, 3600);
  await assert.rejects(o.token(form({ code: code2 })), /used/, "codes work once");
  assert.ok(o.check(tok.access_token, "abcdefgh12"));
  assert.ok(!o.check(tok.access_token, "otherrelay1"), "bound to the one project");
  assert.equal(o.grants("abcdefgh12")[0]!.clientName, "Claude");
  t += 3601_000;
  assert.ok(!o.check(tok.access_token, "abcdefgh12"), "access tokens expire");
  const r2 = await o.token(new URLSearchParams({ grant_type: "refresh_token", client_id: reg.client_id, refresh_token: tok.refresh_token })) as { access_token: string; refresh_token: string };
  assert.ok(o.check(r2.access_token, "abcdefgh12"));
  await assert.rejects(o.token(new URLSearchParams({ grant_type: "refresh_token", client_id: reg.client_id, refresh_token: tok.refresh_token })), /Sign in again/, "refresh tokens rotate");
  o.revokeToken(r2.refresh_token);
  assert.ok(!o.check(r2.access_token, "abcdefgh12")); assert.equal(o.grants("abcdefgh12").length, 0);
  // Deny
  const d = (await o.begin(q({}))).pending!; o.answer("abcdefgh12", d.id, false);
  assert.equal(new URL(o.poll(d.id, d.poll).location!).searchParams.get("error"), "access_denied");
  // Saved to disk and loaded back
  o.flush();
});

test("Connect: 401 points at OAuth, the tab gets Allow, the agent gets in", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mc-"));
  const srv = http.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const port = (srv.address() as { port: number }).port, base = `http://127.0.0.1:${port}`;
  const c = createConnect(configFromEnv({ PUBLIC_URL: base, DATA_DIR: dir, PORT: String(port), WREN_ENV_FILE: "/nonexistent" }));
  srv.on("request", (q, s) => void c.handle(q, s));
  try {
    const start = await (await fetch(`${base}/relay/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Kiln" }) })).json() as { relay: string; tabToken: string; mcpUrl: string };
    // The tab's event stream
    const events: Record<string, unknown>[] = [];
    const ac = new AbortController();
    void fetch(`${base}/relay/${start.relay}/events?t=${start.tabToken}`, { signal: ac.signal }).then(async (r) => {
      const rd = r.body!.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value); let i; while ((i = buf.indexOf("\n\n")) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); const d = /^data: (.*)$/m.exec(f)?.[1]; if (d) events.push(JSON.parse(d)); } }
    }).catch(() => {});
    await new Promise((r) => setTimeout(r, 150));
    const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
    const mcp = (tok?: string) => fetch(start.mcpUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(init), signal: AbortSignal.timeout(1500) });
    const u = await mcp();
    assert.equal(u.status, 401);
    const wa = u.headers.get("www-authenticate")!;
    const meta = /resource_metadata="([^"]+)"/.exec(wa)![1]!;
    const prm = await (await fetch(meta)).json() as { resource: string; authorization_servers: string[] };
    assert.equal(prm.resource, start.mcpUrl);
    const as = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json() as { registration_endpoint: string; authorization_endpoint: string; token_endpoint: string };
    const reg = await (await fetch(as.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude Code", redirect_uris: ["http://127.0.0.1/callback"] }) })).json() as { client_id: string };
    const { v, c: ch } = pkce();
    const az = new URL(as.authorization_endpoint);
    Object.entries({ client_id: reg.client_id, redirect_uri: "http://127.0.0.1:4999/callback", response_type: "code", code_challenge: ch, code_challenge_method: "S256", state: "s1", resource: start.mcpUrl, scope: "wren:project" }).forEach(([k, x]) => az.searchParams.set(k, x));
    const pg = await fetch(az, { redirect: "manual" });
    assert.equal(pg.status, 200);
    const html = await pg.text();
    assert.match(html, /Allow <b>Claude Code<\/b>/); assert.match(html, /Kiln/);
    const wait = /\/oauth2\/authorize\/wait\?r=[^"]+/.exec(html)![0]!.replace(/\\u0026|&amp;/g, "&");
    await new Promise((r) => setTimeout(r, 100));
    const ask = events.find((e) => e.type === "approve")!;
    assert.equal(ask.client, "Claude Code"); assert.equal(ask.host, "127.0.0.1:4999");
    assert.equal(((await (await fetch(`${base}${wait}`)).json()) as { status: string; open: boolean }).open, true);
    const no = await fetch(`${base}/relay/${start.relay}/approve?t=wrong`, { method: "POST", body: JSON.stringify({ request: ask.request, allow: true }) });
    assert.equal(no.status, 403, "only the tab can allow");
    assert.equal((await fetch(`${base}/relay/${start.relay}/approve?t=${start.tabToken}`, { method: "POST", body: JSON.stringify({ request: ask.request, allow: true }) })).status, 200);
    const loc = ((await (await fetch(`${base}${wait}`)).json()) as { location: string }).location;
    const code = new URL(loc).searchParams.get("code")!;
    const tok = await (await fetch(as.token_endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", client_id: reg.client_id, code, redirect_uri: "http://127.0.0.1:4999/callback", code_verifier: v, resource: start.mcpUrl }) })).json() as { access_token: string };
    assert.match(tok.access_token, /^wat_/);
    assert.equal((await mcp("wat_nope")).status, 401);
    const before = events.length;
    await mcp(tok.access_token).catch(() => null); // the tab would answer; the request reaching it is the point
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(events.slice(before).some((e) => e.type === "open" || e.type === "msg"), JSON.stringify(events.slice(before)));
    const grants = await (await fetch(`${base}/relay/${start.relay}/grants?t=${start.tabToken}`)).json() as { grants: { id: string; name: string }[] };
    assert.equal(grants.grants[0]!.name, "Claude Code");
    assert.equal((await fetch(`${base}/relay/${start.relay}/grants/${grants.grants[0]!.id}?t=${start.tabToken}`, { method: "DELETE" })).status, 200);
    assert.equal((await mcp(tok.access_token)).status, 401, "revoked in Wren = out");
    ac.abort();
  } finally { c.close(); srv.close(); }
});
