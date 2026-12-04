import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { relayToken } from "../packages/mcp/src/relay.ts";
import { createVault } from "../apps/connect/src/vault.ts";

/* One-click OAuth: Connect keeps the tokens in its vault and hands the studio + published apps an app key. */

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7891, MOCK = 7892;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = "/tmp/wren-vault-test";
const RELAY_KEY = "relay-key-for-tests-0123456789abcdef";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");

let mock: Server;
const issued = { refresh: 0, live: "rt-1" };
const live = { access: "at-0" };
function startMock() {
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${MOCK}`);
    if (url.pathname === "/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", url.searchParams.get("scope") === "forever" ? "forever-code" : "good-code");
      back.searchParams.set("state", url.searchParams.get("state")!);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    let body = ""; for await (const ch of req) body += ch;
    if (url.pathname === "/api/me") {
      const tok = String(req.headers.authorization ?? "").replace("Bearer ", "");
      res.writeHead(tok === live.access ? 200 : 401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(tok === live.access ? { me: "ada", got: body, x: req.headers["x-test"] ?? null } : { error: "expired" }));
    }
    const f = Object.fromEntries(new URLSearchParams(body));
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (f.client_id !== "mock-id" || f.client_secret !== "mock-secret") return out(401, { error: "invalid_client" });
    if (f.grant_type === "authorization_code" && f.code === "good-code") return out(200, { access_token: "at-0", refresh_token: "rt-1", expires_in: 61, token_type: "bearer", team: { name: "Ada's bakery" } });
    if (f.grant_type === "authorization_code" && f.code === "forever-code") return out(200, { access_token: "forever-at", token_type: "bearer", workspace_name: "Ada" });
    if (f.grant_type === "refresh_token") {
      // Rotates: each refresh token works once (like Airtable / X / Atlassian).
      if (f.refresh_token !== issued.live) return out(400, { error: "invalid_grant" });
      issued.refresh += 1; issued.live = `rt-${issued.refresh + 1}`; live.access = `at-${issued.refresh}`;
      return out(200, { access_token: `at-${issued.refresh}`, refresh_token: issued.live, expires_in: 61 });
    }
    return out(400, { error: "invalid_grant" });
  }).listen(MOCK, "127.0.0.1");
}

let proc: ChildProcess;
async function boot(): Promise<ChildProcess> {
  const p = spawn(process.execPath, [BUNDLE], {
    cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
    env: {
      PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0",
      ALLOWED_ORIGINS: "https://studio.example", RELAY_KEY, DATA_DIR: DATA, PROXY_ALLOW_PRIVATE: "1", WREN_OAUTH_MOCK_API_HOSTS: "127.0.0.1",
      WREN_OAUTH_MOCK_CLIENT_ID: "mock-id", WREN_OAUTH_MOCK_CLIENT_SECRET: "mock-secret", WREN_OAUTH_MOCK_PKCE: "1",
      WREN_OAUTH_MOCK_AUTHORIZE_URL: `http://127.0.0.1:${MOCK}/authorize`, WREN_OAUTH_MOCK_TOKEN_URL: `http://127.0.0.1:${MOCK}/token`,
    },
  });
  let log = ""; p.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return p; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
}
async function kill(p: ChildProcess) { if (p.exitCode !== null) return; const gone = new Promise((r) => p.once("exit", r)); p.kill("SIGTERM"); await gone; }

before(async () => { rmSync(DATA, { recursive: true, force: true }); startMock(); proc = await boot(); });
after(async () => { await kill(proc); mock.close(); });

async function signIn(scope?: string) {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=mock&state=${state}&challenge=${b64url(verifier)}${scope ? `&scope=${scope}` : ""}`, { redirect: "manual" });
  const toCb = await fetch(start.headers.get("location")!, { redirect: "manual" });
  const html = await (await fetch(toCb.headers.get("location")!)).text();
  const code = /"code":"([^"]+)"/.exec(html)![1]!;
  return { state, verifier, code };
}
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

test("vault: sign in once, the refresh token stays on Connect, everyone gets fresh access tokens with the app key", async () => {
  const s = await signIn();
  const body = { provider: "mock", ...s, vault: true, label: "Bakery · Google Sheets" };
  assert.equal((await post("/oauth/token", body, { Origin: "https://evil.example" })).status, 403, "only trusted studios swap codes");
  const s2 = await signIn();
  // No relay key needed: a real sign-in at the provider (with PKCE) is the proof. Anyone using Wren can connect.
  const r = await post("/oauth/token", { ...body, ...s2 }, { Origin: "https://studio.example" });
  assert.equal(r.status, 200);
  const t = await r.json();
  assert.match(t.key, /^wk_[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(t.access_token, "at-0");
  assert.equal(t.refresh_token, undefined, "the refresh token never leaves the server");
  assert.equal(t.raw.team.name, "Ada's bakery", "provider extras still come along");
  assert.ok(!JSON.stringify(t.raw).includes("rt-1"));
  // On disk: encrypted, no tokens, the app key's secret isn't stored either
  const disk = readFileSync(`${DATA}/vault.json`, "utf8");
  assert.ok(!disk.includes("rt-1") && !disk.includes("at-0") && !disk.includes(t.key.split(".")[1]));
  assert.ok(existsSync(`${DATA}/vault.key`));
  // A published app's server (no Origin): cached token first
  const a = await (await post("/vault/token", {}, { Authorization: `Bearer ${t.key}` })).json();
  assert.equal(a.access_token, "at-0");
  assert.equal(a.provider, "mock");
  // Wrong keys
  assert.equal((await post("/vault/token", { key: t.key.slice(0, -2) + "xx" })).status, 401);
  assert.equal((await post("/vault/token", { key: "nope" })).status, 401);
  assert.equal((await post("/vault/token", { key: t.key }, { Origin: "https://evil.example" })).status, 403, "browsers only from trusted studios");
  const info = await (await post("/vault/info", { key: t.key })).json();
  assert.equal(info.label, "Bakery · Google Sheets");
  const h = await (await fetch(`${BASE}/health`)).json();
  assert.equal(h.vault, 1);
});

test("vault: rotating refresh tokens + parallel calls + restart + revoke", async () => {
  // Drive the vault module directly with a fake clock to cross the expiry.
  let clock = 1_000_000, calls = 0, live = "r1";
  const dir = `${DATA}-unit`; rmSync(dir, { recursive: true, force: true });
  const refresh = async (_p: string, rt: string) => { calls += 1; await sleep(20); if (rt !== live) throw new Error("invalid_grant"); live = `r${calls + 1}`; return { access_token: `a${calls}`, refresh_token: live, expires_in: 3600 }; };
  const v = createVault({ dir, refresh, now: () => clock });
  const { key } = await v.store("google", { access_token: "a0", refresh_token: "r1", expires_in: 3600 });
  assert.equal((await v.token(key)).access_token, "a0");
  clock += 3_600_000;
  const both = await Promise.all([v.token(key), v.token(key), v.token(key)]);
  assert.deepEqual(both.map((x) => x.access_token), ["a1", "a1", "a1"], "one refresh for parallel callers");
  assert.equal(calls, 1);
  clock += 3_600_000;
  assert.equal((await v.token(key)).access_token, "a2", "the rotated refresh token was kept");
  // A new process with the same data dir reads it back
  const v2 = createVault({ dir, refresh, now: () => clock });
  clock += 3_600_000;
  assert.equal((await v2.token(key)).access_token, "a3");
  // Access-only tokens (Notion, Slack, GitHub apps) don't expire
  const k2 = (await v2.store("notion", { access_token: "forever" })).key;
  clock += 400 * 86_400_000;
  assert.equal((await v2.token(k2)).access_token, "forever");
  assert.equal(await v2.revoke(key), true);
  await assert.rejects(v2.token(key), /Unknown app key/);
  // A wrong vault key can't read entries
  const v3 = createVault({ dir, keyB64: Buffer.alloc(32, 7).toString("base64url"), refresh });
  await assert.rejects(v3.token(k2));
});

test("vault: through the server, expiry refreshes with the provider; access-only sign-ins; revoke", async () => {
  issued.live = "rt-1"; issued.refresh = 0; // the mock rotates refresh tokens: start fresh, whatever ran before
  const s = await signIn();
  const t = await (await post("/oauth/token", { provider: "mock", ...s, vault: true })).json();
  // expires_in 61 → cached for ~1s; wait it out
  await sleep(1300);
  const a = await (await post("/vault/token", { key: t.key })).json();
  assert.equal(a.access_token, "at-1", "refreshed with the provider");
  const f = await signIn("forever");
  const ft = await (await post("/oauth/token", { provider: "mock", ...f, vault: true })).json();
  assert.equal(ft.access_token, "forever-at");
  assert.equal((await (await post("/vault/token", { key: ft.key })).json()).access_token, "forever-at");
  assert.equal((await (await post("/vault/revoke", { key: ft.key })).json()).revoked, true);
  assert.equal((await post("/vault/token", { key: ft.key })).status, 401);
  // Old flow (no vault) still works for the desktop app's own sign-ins
  const o = await signIn();
  const ot = await (await post("/oauth/token", { provider: "mock", ...o }, { Origin: "https://studio.example" })).json();
  assert.ok(ot.access_token, "plain swap still answers");
});

test("vault/call: the web studio runs one-click requests through Connect (provider hosts only, refresh on 401)", async () => {
  live.access = "at-0";
  issued.live = "rt-1"; issued.refresh = 0;
  const s = await signIn();
  const t = await (await post("/oauth/token", { provider: "mock", ...s, vault: true }, { Origin: "https://studio.example" })).json();
  const call = (b: Record<string, unknown>, origin = "https://studio.example") => post("/vault/call", { key: t.key, ...b }, { Origin: origin });
  const ok = await call({ url: `http://127.0.0.1:${MOCK}/api/me`, method: "POST", body: "hi", headers: { "X-Test": "1", Authorization: "Bearer stolen" } });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { me: "ada", got: "hi", x: "1" }, "Connect adds the token (a sent Authorization header is ignored)");
  // The provider rotates the access token behind our back: Connect refreshes once and retries
  live.access = "rotated";
  issued.live = "rt-1";
  const again = await call({ url: `http://127.0.0.1:${MOCK}/api/me` });
  assert.equal(again.status, 200);
  assert.equal(live.access, "at-1");
  // Other hosts never get the token
  const other = await call({ url: "https://evil.example/steal" });
  assert.equal(other.status, 403);
  assert.equal(other.headers.get("x-wren-vault"), "1");
  assert.equal((await call({ url: `http://127.0.0.1:${MOCK}/api/me` }, "https://evil.example")).status, 403);
  assert.equal((await post("/vault/call", { key: "wk_nope", url: `http://127.0.0.1:${MOCK}/api/me` })).status, 401);
});
