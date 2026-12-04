import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { McpClient, httpTransport } from "../packages/mcp/src/client.ts";
import { startRelay, relayToken, type RelayLink } from "../packages/mcp/src/relay.ts";
import { wrenServer, type ProjectHost } from "../packages/mcp/src/wren.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createProject, type Project } from "../packages/core/src/index.ts";

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7821, MOCK = 7822, KEYED = 7823;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");

/* ---------- a stand-in OAuth provider ---------- */
const seen: { challenge?: string; tokenCalls: { auth?: string; type?: string; body: string }[] } = { tokenCalls: [] };
let mock: Server;
function startMock() {
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${MOCK}`);
    if (url.pathname === "/authorize") {
      seen.challenge = url.searchParams.get("code_challenge") ?? undefined;
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", "good-code");
      back.searchParams.set("state", url.searchParams.get("state")!);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    let body = "";
    for await (const ch of req) body += ch;
    seen.tokenCalls.push({ auth: req.headers.authorization, type: req.headers["content-type"], body });
    const basic = url.pathname === "/token-basic";
    const f: Record<string, string> = basic ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
    const credsOk = url.pathname === "/refresh-own" ? true : basic ? req.headers.authorization === `Basic ${Buffer.from("basic-id:basic-secret").toString("base64")}` && !f.client_secret : f.client_id === "mock-id" && f.client_secret === "mock-secret";
    const out = (status: number, j: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (!credsOk) return out(401, { error: "invalid_client" });
    if (f.grant_type === "authorization_code") {
      if (f.code !== "good-code" || f.redirect_uri !== `${BASE}/oauth/callback`) return out(400, { error: "invalid_grant" });
      if (!basic && (!f.code_verifier || b64url(f.code_verifier) !== seen.challenge)) return out(400, { error: "invalid_grant", error_description: "pkce" });
      if (basic && f.code_verifier) return out(400, { error: "unexpected_verifier" });
      return out(200, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, token_type: "bearer", scope: "read write", workspace_name: "Ada's" });
    }
    if (url.pathname === "/refresh-own") {
      // Figma style: its own refresh endpoint, Basic auth, the body is just refresh_token.
      if (req.headers.authorization !== `Basic ${Buffer.from("mock-id:mock-secret").toString("base64")}` || f.grant_type || f.refresh_token !== "rt-1") return out(400, { error: "bad_refresh_call" });
      return out(200, { access_token: "at-own", expires_in: 3600, token_type: "bearer" });
    }
    if (f.grant_type === "refresh_token" && f.refresh_token === "rt-1") return out(200, { access_token: "at-2", expires_in: 3600, token_type: "bearer" });
    return out(400, { error: "invalid_grant" });
  }).listen(MOCK, "127.0.0.1");
}

/* ---------- the Connect server (the real bundle) ---------- */
const studioDir = "/tmp/wren-connect-studio";
const env = (port: number, extra: Record<string, string> = {}) => ({
  PATH: process.env.PATH ?? "", PORT: String(port), HOST: "127.0.0.1", PUBLIC_URL: `http://127.0.0.1:${port}`, WREN_ENV_FILE: "/nonexistent/.env",
  ALLOWED_ORIGINS: "https://studio.example", RELAY_OFFLINE_MS: "2500", STUDIO_DIR: studioDir,
  WREN_OAUTH_MOCK_CLIENT_ID: "mock-id", WREN_OAUTH_MOCK_CLIENT_SECRET: "mock-secret", WREN_OAUTH_MOCK_NAME: "Mock Drive",
  WREN_OAUTH_MOCK_AUTHORIZE_URL: `http://127.0.0.1:${MOCK}/authorize`, WREN_OAUTH_MOCK_TOKEN_URL: `http://127.0.0.1:${MOCK}/token`, WREN_OAUTH_MOCK_PKCE: "1", WREN_OAUTH_MOCK_SCOPES: "read write",
  WREN_OAUTH_BASIC_MOCK_CLIENT_ID: "basic-id", WREN_OAUTH_BASIC_MOCK_CLIENT_SECRET: "basic-secret",
  WREN_OAUTH_BASIC_MOCK_AUTHORIZE_URL: `http://127.0.0.1:${MOCK}/authorize?team=1`, WREN_OAUTH_BASIC_MOCK_TOKEN_URL: `http://127.0.0.1:${MOCK}/token-basic`, WREN_OAUTH_BASIC_MOCK_TOKEN_AUTH: "basic", WREN_OAUTH_BASIC_MOCK_TOKEN_FORMAT: "json", WREN_OAUTH_BASIC_MOCK_EXTRA: "owner=user",
  ...extra,
});
const procs: ChildProcess[] = [];
async function boot(port: number, extra: Record<string, string> = {}): Promise<ChildProcess> {
  const p = spawn(process.execPath, [BUNDLE], { env: env(port, extra), cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"] });
  procs.push(p);
  let log = "";
  p.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return p; } catch { /* booting */ }
    await sleep(50);
  }
  throw new Error(`Connect server didn't start:\n${log}`);
}
async function kill(p: ChildProcess) { if (p.exitCode !== null) return; const gone = new Promise((r) => p.once("exit", r)); p.kill("SIGTERM"); await gone; }

before(async () => {
  mkdirSync(`${studioDir}/assets`, { recursive: true });
  writeFileSync(`${studioDir}/index.html`, "<!doctype html><title>Wren</title><p>studio</p>");
  writeFileSync(`${studioDir}/assets/app.js`, "console.log('wren')");
  writeFileSync("/tmp/wren-connect-secret.txt", "top secret");
  startMock();
  await boot(PORT);
});
after(async () => { for (const p of procs) await kill(p); mock.close(); });

/* ---------- a studio tab ---------- */
function studioTab(name = "Bakery", tokens = { tab: relayToken(), agent: relayToken() }, fetchImpl?: typeof fetch) {
  let project: Project = createProject(name);
  const labels: string[] = [];
  const host: ProjectHost = {
    name,
    project: () => project,
    edit: (label, fn) => { project = fn(project); labels.push(label); return project; },
    allowed: () => true,
    compile: (p) => compileReact(p, undefined, { today: "2026-11-06" }),
  };
  const link = startRelay({ server: BASE, tabToken: tokens.tab, agentToken: tokens.agent, name, def: wrenServer(host), ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return { link, labels, tokens, get project() { return project; } };
}
function agent(url: string, token?: string, opts: { elicit?: boolean } = {}) {
  const tr = httpTransport(url, token ? { token } : {});
  const client = new McpClient((m) => tr.send(m), { name: "claude-test", version: "1.0", capabilities: opts.elicit ? { elicitation: {} } : {}, onRequest: async () => ({ action: "accept", content: { confirm: true } }) });
  tr.onMessage((m) => void client.receive(m));
  return { tr, client };
}
async function until(fn: () => boolean, ms = 6000) { for (let t = 0; t < ms && !fn(); t += 25) await sleep(25); assert.ok(fn(), "timed out waiting"); }

test("health, landing page, the hosted web studio (no path traversal)", async () => {
  const h = await (await fetch(`${BASE}/health`)).json();
  assert.equal(h.name, "wren-connect");
  assert.deepEqual(h.oauth.sort(), ["basic-mock", "mock"]);
  assert.equal(h.studio, true);
  const home = await fetch(`${BASE}/`);
  assert.match(await home.text(), /studio/, "the web studio is served at /");
  const js = await fetch(`${BASE}/assets/app.js`);
  assert.match(js.headers.get("content-type")!, /javascript/);
  for (const bad of ["/../wren-connect-secret.txt", "/%2e%2e/wren-connect-secret.txt", "/assets/..%2f..%2fwren-connect-secret.txt"]) {
    const r = await fetch(`${BASE}${bad}`);
    assert.ok(!(await r.text()).includes("top secret"), bad);
  }
});

test("relay: an agent edits a project that lives in a studio tab", async () => {
  const tab = studioTab();
  const st = await tab.link.ready;
  assert.equal(st.status, "live", st.error);
  assert.match(st.mcpUrl!, new RegExp(`^${BASE}/mcp/[A-Za-z0-9_-]{22}$`));
  const a = agent(st.mcpUrl!, tab.tokens.agent, { elicit: true });
  const init = await a.client.initialize();
  assert.equal(init.serverInfo?.name, "wren");
  await until(() => tab.link.state().conns.some((c) => c.client?.name === "claude-test"));
  const page = await a.client.callTool("add_page", { name: "Menu" });
  assert.ok(!page.isError, page.content[0]?.text);
  assert.ok(tab.project.pages.some((p) => p.route === "/menu"), "the tab's project changed");
  assert.ok(tab.labels.some((l) => /Menu/.test(l)), tab.labels.join(" | "));
  const rm = await a.client.callTool("remove_page", { page: "/menu" });
  assert.match(rm.content[0]!.text!, /Removed/, "elicitation went agent <- tab -> agent through the relay");
  assert.ok(!tab.project.pages.some((p) => p.route === "/menu"));
  // The key-in-URL form (for clients that can't set headers)
  const b = agent(st.mcpUrlWithKey!);
  await b.client.initialize();
  assert.ok((await b.client.listTools()).length > 10);
  await until(() => tab.link.state().conns.length === 2);
  // Ending a session closes it on the tab too
  await b.tr.close();
  await until(() => tab.link.state().conns.length === 1);
  await tab.link.stop();
  await assert.rejects(a.client.callTool("get_project"), /404/, "stopped sharing: the address is gone");
});

test("relay: tokens are checked", async () => {
  const tab = studioTab("Guarded");
  const st = await tab.link.ready;
  const post = (url: string, headers: Record<string, string> = {}) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } }) });
  assert.equal((await post(st.mcpUrl!)).status, 401, "no token");
  assert.equal((await post(st.mcpUrl!, { Authorization: `Bearer ${relayToken()}` })).status, 401, "wrong token");
  assert.equal((await post(`${st.mcpUrl}/${relayToken()}`)).status, 401, "wrong key in the URL");
  assert.equal((await post(`${BASE}/mcp/nope`)).status, 404, "unknown relay");
  assert.equal((await post(st.mcpUrl!, { Authorization: `Bearer ${tab.tokens.agent}`, Origin: "https://evil.example" })).status, 403, "foreign browser origins");
  assert.equal((await fetch(`${BASE}/relay/${st.relay}/events?t=${relayToken()}`)).status, 403, "someone else's tab token");
  assert.equal((await fetch(`${BASE}/relay/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tabToken: "short" }) })).status, 400);
  await tab.link.stop();
});

test("relay: a closed tab queues work briefly, then agents get a clear error", async () => {
  let offline = false;
  const streams: AbortController[] = [];
  const flaky: typeof fetch = (input, init) => {
    const u = String(input);
    if (u.includes("/events")) {
      if (offline) return Promise.reject(new Error("offline"));
      const ac = new AbortController();
      streams.push(ac);
      init?.signal?.addEventListener("abort", () => ac.abort());
      return fetch(input, { ...init, signal: ac.signal });
    }
    return fetch(input, init);
  };
  const tab = studioTab("Flaky", undefined, flaky);
  const st = await tab.link.ready;
  const a = agent(st.mcpUrl!, tab.tokens.agent);
  await a.client.initialize();
  // Tab drops for a moment: the request waits in the backlog and is answered once the tab is back
  offline = true;
  for (const s of streams) s.abort();
  await sleep(100);
  const pending = a.client.callTool("add_page", { name: "Later" });
  await sleep(150);
  offline = false;
  const r = await pending;
  assert.ok(!r.isError, r.content[0]?.text);
  assert.ok(tab.project.pages.some((p) => p.route === "/later"));
  // Tab stays away: the agent hears why instead of hanging
  await until(() => tab.link.state().status === "live");
  offline = true;
  for (const s of streams) s.abort();
  await sleep(100);
  const t0 = Date.now();
  await assert.rejects(a.client.callTool("add_page", { name: "Never" }), (e: Error & { code?: number }) => /isn't open/.test(e.message) && e.code === -32000);
  assert.ok(Date.now() - t0 >= 2000, "waited for the tab first");
  assert.ok(!tab.project.pages.some((p) => p.route === "/never"), "a timed-out request never runs later");
  offline = false;
  await until(() => tab.link.state().status === "live", 15000);
  await sleep(200);
  assert.ok(!tab.project.pages.some((p) => p.route === "/never"), "still not run after the tab returns");
  await tab.link.stop();
});

test("relay: a reloaded tab keeps the same address; old sessions start fresh; survives a server restart", async () => {
  const tokens = { tab: relayToken(), agent: relayToken() };
  const first = studioTab("Reload", tokens);
  const st = await first.link.ready;
  const a = agent(st.mcpUrl!, tokens.agent);
  await a.client.initialize();
  // "Reload": a new tab with the same tokens takes over; the old one is told it was replaced
  const second = studioTab("Reload", tokens);
  const st2 = await second.link.ready;
  assert.equal(st2.mcpUrl, st.mcpUrl, "same MCP address after a reload");
  await until(() => first.link.state().status === "stopped");
  await assert.rejects(a.client.callTool("get_project"), /404/, "the old session is gone, so the agent re-initializes");
  const b = agent(st.mcpUrl!, tokens.agent);
  await b.client.initialize();
  assert.ok(!(await b.client.callTool("add_page", { name: "Again" })).isError);
  assert.ok(second.project.pages.some((p) => p.route === "/again"));
  // Restart the Connect server: the tab recreates the same relay, and the same agent config works again
  await kill(procs[0]!);
  procs.splice(0, 1);
  await sleep(300);
  await boot(PORT);
  await until(() => second.link.state().status === "live" && (second.link.state().conns.length === 0), 20000);
  const c = agent(st.mcpUrl!, tokens.agent);
  await c.client.initialize();
  assert.ok(!(await c.client.callTool("add_page", { name: "After restart" })).isError);
  assert.ok(second.project.pages.some((p) => p.route === "/after-restart"));
  await second.link.stop();
});

test("relay key guards who can start sharing", async () => {
  await boot(KEYED, { RELAY_KEY: "k3y-k3y-k3y" });
  const start = (h: Record<string, string> = {}) => fetch(`http://127.0.0.1:${KEYED}/relay/start`, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: "{}" });
  assert.equal((await start()).status, 401);
  assert.equal((await start({ Authorization: "Bearer nope" })).status, 401);
  const ok = await start({ Authorization: "Bearer k3y-k3y-k3y" });
  assert.equal(ok.status, 200);
  const j = await ok.json();
  assert.match(j.tabToken, /^[A-Za-z0-9_-]{32}$/, "the server mints tokens when the tab sends none");
});

test("oauth: one-click sign-in with the secret on the server (PKCE checked by Connect)", async () => {
  const list = await (await fetch(`${BASE}/oauth/providers`)).json();
  assert.deepEqual(list.providers.map((p: { id: string }) => p.id).sort(), ["basic-mock", "mock"]);
  assert.ok(!JSON.stringify(list).includes("mock-secret"), "secrets never leave the server");
  assert.equal(list.redirectUri, `${BASE}/oauth/callback`);

  const verifier = "v".repeat(20) + relayToken();
  const challenge = b64url(verifier);
  const state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=mock&state=${state}&challenge=${challenge}`, { redirect: "manual" });
  assert.equal(start.status, 302);
  const auth = new URL(start.headers.get("location")!);
  assert.equal(auth.origin + auth.pathname, `http://127.0.0.1:${MOCK}/authorize`);
  assert.equal(auth.searchParams.get("client_id"), "mock-id");
  assert.equal(auth.searchParams.get("scope"), "read write");
  assert.equal(auth.searchParams.get("code_challenge"), challenge);
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  assert.ok(!auth.toString().includes("mock-secret"));
  // Provider -> callback page that hands the code to the studio window
  const toCallback = await fetch(auth, { redirect: "manual" });
  const cb = await fetch(toCallback.headers.get("location")!, { redirect: "manual" });
  const html = await cb.text();
  assert.equal(cb.status, 200);
  assert.match(cb.headers.get("content-security-policy")!, /default-src 'none'/);
  assert.match(html, /postMessage\(d,"https:\/\/studio.example"\)/);
  assert.ok(!html.includes('postMessage(d,"*")'));
  assert.equal((await fetch(`${BASE}/oauth/start?provider=mock&state=${relayToken()}&challenge=${challenge}`, { redirect: "manual" })).status, 400);
  assert.equal((await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fevil.example&provider=mock&state=${relayToken()}&challenge=${challenge}`, { redirect: "manual" })).status, 400);
  assert.match(html, /"type":"wren-oauth"/);
  assert.match(html, /"code":"good-code"/);
  // Swap the code: a wrong verifier fails, the right one gets tokens, and a state works once
  const swap = (body: Record<string, unknown>, origin?: string) => fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
  assert.equal((await swap({ provider: "mock", state, code: "good-code", verifier: "w".repeat(43) })).status, 400);
  assert.equal((await swap({ provider: "mock", state: relayToken(), code: "good-code", verifier })).status, 400);
  assert.equal((await swap({ provider: "mock", state, code: "good-code", verifier }, "https://evil.example")).status, 403, "only trusted studio origins swap codes");
  const tok = await swap({ provider: "mock", state, code: "good-code", verifier }, "https://studio.example");
  assert.equal(tok.status, 200);
  assert.equal(tok.headers.get("access-control-allow-origin"), "https://studio.example");
  const t = await tok.json();
  assert.equal(t.access_token, "at-1");
  assert.equal(t.refresh_token, "rt-1");
  assert.ok(t.expires_at > Date.now());
  assert.equal(t.raw.workspace_name, "Ada's", "provider extras come along (workspace, instance url)");
  assert.equal((await swap({ provider: "mock", state, code: "good-code", verifier })).status, 400, "a state is single use");
  // Refresh
  const ref = await (await fetch(`${BASE}/oauth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "mock", refresh_token: "rt-1" }) })).json();
  assert.equal(ref.access_token, "at-2");
  assert.equal(ref.refresh_token, "rt-1", "keeps the refresh token when the provider doesn't rotate it");
  assert.equal((await fetch(`${BASE}/oauth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "mock", refresh_token: "bad" }) })).status, 502);
  // A provider with its own refresh endpoint (Figma) gets just the refresh token there.
  const own = await boot(PORT + 20, { WREN_OAUTH_MOCK_REFRESH_URL: `http://127.0.0.1:${MOCK}/refresh-own`, WREN_OAUTH_MOCK_TOKEN_AUTH: "basic" });
  const ownRef = await (await fetch(`http://127.0.0.1:${PORT + 20}/oauth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "mock", refresh_token: "rt-1" }) })).json();
  assert.equal(ownRef.access_token, "at-own", JSON.stringify(ownRef));
  assert.equal(ownRef.refresh_token, "rt-1");
  await kill(own);
  // CORS preflight
  const pre = await fetch(`${BASE}/oauth/token`, { method: "OPTIONS", headers: { Origin: "https://studio.example", "Access-Control-Request-Method": "POST" } });
  assert.equal(pre.status, 204);
  assert.equal((await fetch(`${BASE}/oauth/token`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } })).status, 403);
});

test("oauth: basic-auth + JSON token endpoints, desktop loopback returns, bad input", async () => {
  const verifier = relayToken() + relayToken();
  const state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=basic-mock&state=${state}&challenge=${b64url(verifier)}&return=${encodeURIComponent("http://127.0.0.1:53999/cb")}`, { redirect: "manual" });
  const auth = new URL(start.headers.get("location")!);
  assert.equal(auth.searchParams.get("team"), "1", "keeps the provider's own query");
  assert.equal(auth.searchParams.get("owner"), "user", "extra params");
  assert.equal(auth.searchParams.get("code_challenge"), null, "no PKCE sent to providers without it");
  const toCallback = await fetch(auth, { redirect: "manual" });
  const cb = await fetch(toCallback.headers.get("location")!, { redirect: "manual" });
  assert.equal(cb.status, 302, "desktop: back to the app's loopback address");
  const back = new URL(cb.headers.get("location")!);
  assert.equal(back.origin, "http://127.0.0.1:53999");
  assert.equal(back.searchParams.get("code"), "good-code");
  const tok = await (await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "basic-mock", state, code: "good-code", verifier }) })).json();
  assert.equal(tok.access_token, "at-1");
  const call = seen.tokenCalls.at(-1)!;
  assert.match(call.auth!, /^Basic /);
  assert.match(call.type!, /json/);
  assert.ok(!call.body.includes("basic-secret"), "secret only in the Basic header");
  // Bad input
  const bad = async (q: string) => (await fetch(`${BASE}/oauth/start?${q}`, { redirect: "manual" })).status;
  assert.equal(await bad(`provider=nope&state=${relayToken()}&challenge=${b64url("x")}`), 404);
  assert.equal(await bad(`provider=mock&state=short&challenge=${b64url("x")}`), 400);
  assert.equal(await bad(`provider=mock&state=${relayToken()}&challenge=abc`), 400);
  assert.equal(await bad(`provider=mock&state=${relayToken()}&challenge=${b64url("x")}&return=${encodeURIComponent("https://evil.example/cb")}`), 400, "returns only to this computer");
  const err = await fetch(`${BASE}/oauth/callback?state=${relayToken()}&error=access_denied&error_description=${encodeURIComponent("<script>alert(1)</script>")}`);
  const html = await err.text();
  assert.equal(err.status, 400);
  assert.ok(!html.includes("<script>alert(1)"), "provider text is escaped");
});
