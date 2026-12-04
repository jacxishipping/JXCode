import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { rmSync, readdirSync } from "node:fs";
import { relayToken } from "../packages/mcp/src/relay.ts";

/* v1.0g: Wren's own accounts (Sign in with Google, same Google project) + Wren Cloud (projects + files in our database). */

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7921, MOCK = 7922;
const BASE = `http://127.0.0.1:${PORT}`, M = `http://127.0.0.1:${MOCK}`;
const DATA = "/tmp/wren-accounts-v10g";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");
const people: Record<string, { sub: string; email: string; name: string; email_verified?: boolean }> = {
  ada: { sub: "g-ada", email: "ada@example.com", name: "Ada" }, bo: { sub: "g-bo", email: "bo@example.com", name: "Bo" }, eve: { sub: "g-eve", email: "eve@example.com", name: "Eve", email_verified: false },
};
let mock: Server;
let proc: ChildProcess;
before(async () => {
  rmSync(DATA, { recursive: true, force: true });
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", M);
    let body = ""; for await (const ch of req) body += ch;
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (url.pathname === "/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", url.searchParams.get("login_hint") ?? "ada"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/token") { const f = new URLSearchParams(body); return out(200, { access_token: `at-${f.get("code")}`, expires_in: 3600, id_token: "x" }); }
    if (url.pathname === "/userinfo") { const who = String(req.headers.authorization ?? "").replace("Bearer at-", ""); return people[who] ? out(200, people[who]) : out(401, {}); }
    out(404, {});
  }).listen(MOCK, "127.0.0.1");
  proc = spawn(process.execPath, [BUNDLE], {
    cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
    env: { PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: DATA, ALLOWED_ORIGINS: "https://studio.example",
      WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/userinfo` },
  });
  let log = ""; proc.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
});
after(async () => { if (proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill("SIGTERM"); await gone; } mock.close(); });

async function signIn(who: string, origin = "https://studio.example") {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=google&state=${state}&challenge=${b64url(verifier)}&scope=${encodeURIComponent("openid email profile")}`, { redirect: "manual" });
  const u = new URL(start.headers.get("location")!); u.searchParams.set("login_hint", who);
  const toCb = await fetch(u, { redirect: "manual" });
  const html = await (await fetch(toCb.headers.get("location")!)).text();
  const code = /"code":"([^"]+)"/.exec(html)![1]!;
  return fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ provider: "google", state, code, verifier }) });
}
const api = (path: string, token: string, init: { method?: string; body?: unknown; raw?: Uint8Array; type?: string } = {}) =>
  fetch(`${BASE}/account${path}`, { method: init.method ?? "GET", headers: { Authorization: `Bearer ${token}`, Origin: "https://studio.example", ...(init.raw ? { "Content-Type": init.type ?? "application/octet-stream" } : init.body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(init.raw ? { body: init.raw } : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });

test("sign in with Google → a Wren account + session; profile; sign-out", async () => {
  assert.equal((await signIn("ada", "https://evil.example")).status, 403, "only Wren studios");
  const r = await signIn("ada");
  assert.equal(r.status, 200);
  const { session, user } = await r.json();
  assert.match(session, /^ws_/);
  assert.equal(user.email, "ada@example.com");
  const again = await (await signIn("ada")).json();
  assert.equal(again.user.id, user.id, "same Google account → same Wren account");
  const me = await (await api("/me", session)).json();
  assert.equal(me.user.name, "Ada");
  assert.equal(me.usage.projects, 0);
  assert.equal((await api("/me", "ws_" + "x".repeat(43))).status, 401);
  assert.equal((await signIn("eve")).status, 403, "unverified Google emails can't sign in");
  await api("/signout", again.session, { method: "POST", body: {} });
  assert.equal((await api("/me", again.session)).status, 401);
  assert.equal((await api("/me", session)).status, 200, "other sessions stay signed in");
});

test("projects: save, list, load, conflicts across devices, delete, owners only", async () => {
  const ada = (await (await signIn("ada")).json()).session;
  const bo = (await (await signIn("bo")).json()).session;
  const p1 = await (await api("/projects/proj_bakery1", ada, { method: "PUT", body: { name: "Bakery", data: { id: "proj_bakery1", pages: [1] }, base: 0 } })).json();
  assert.equal(p1.rev, 1);
  const p2 = await (await api("/projects/proj_bakery1", ada, { method: "PUT", body: { name: "Bakery", data: { id: "proj_bakery1", pages: [1, 2] }, base: 1 } })).json();
  assert.equal(p2.rev, 2);
  const stale = await api("/projects/proj_bakery1", ada, { method: "PUT", body: { name: "Bakery", data: { pages: [9] }, base: 1 } });
  assert.equal(stale.status, 409, "another device saved since");
  assert.equal((await stale.json()).server.rev, 2);
  assert.equal((await (await api("/projects/proj_bakery1", ada, { method: "PUT", body: { name: "Bakery", data: { pages: [9] }, base: 1, force: true } })).json()).rev, 3);
  const list = await (await api("/projects", ada)).json();
  assert.deepEqual(list.projects.map((p: { id: string }) => p.id), ["proj_bakery1"]);
  assert.deepEqual((await (await api("/projects/proj_bakery1", ada)).json()).data, { pages: [9] });
  assert.equal((await api("/projects/proj_bakery1", bo)).status, 404, "Bo can't see Ada's project");
  assert.equal((await (await api("/projects", bo)).json()).projects.length, 0);
  assert.equal((await api("/projects/..%2Fx", ada, { method: "PUT", body: { data: {} } })).status, 400);
  assert.equal((await (await api("/projects/proj_bakery1", ada, { method: "DELETE" })).json()).deleted, true);
  assert.equal((await api("/projects/proj_bakery1", ada)).status, 404);
});

test("files: upload once, check, download, owners only; delete account removes everything", async () => {
  const ada = (await (await signIn("ada")).json()).session;
  const bo = (await (await signIn("bo")).json()).session;
  const bytes = new TextEncoder().encode("PNG-bytes-here");
  assert.equal((await api("/files/asset_logo1.png", ada, { method: "PUT", raw: bytes, type: "image/png" })).status, 200);
  assert.deepEqual((await (await api("/files/check", ada, { method: "POST", body: { ids: ["asset_logo1.png", "asset_missing1"] } })).json()).have, ["asset_logo1.png"]);
  const got = await api("/files/asset_logo1.png", ada);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.equal(new TextDecoder().decode(new Uint8Array(await got.arrayBuffer())), "PNG-bytes-here");
  assert.equal((await api("/files/asset_logo1.png", bo)).status, 404);
  assert.equal((await api("/files/..%2F..%2Fwren.db", ada)).status, 404);
  await api("/projects/proj_keep001", ada, { method: "PUT", body: { name: "Keep", data: { a: 1 }, base: 0 } });
  assert.equal((await api("/delete", ada, { method: "POST", body: { confirm: "nope" } })).status, 400);
  assert.equal((await (await api("/delete", ada, { method: "POST", body: { confirm: "ada@example.com" } })).json()).deleted, true);
  assert.equal((await api("/me", ada)).status, 401, "sessions go with the account");
  const fresh = (await (await signIn("ada")).json()).session;
  assert.equal((await (await api("/projects", fresh)).json()).projects.length, 0, "a new sign-in starts empty");
  assert.ok(!readdirSync(`${DATA}/accounts/files`).some((d) => d.length && readdirSync(`${DATA}/accounts/files/${d}`).includes("asset_logo1.png")), "file bytes deleted");
});

test("v1.0i: Wren's own sign-in asks Google for the basics only", async () => {
  const r = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=google&state=${relayToken()}&challenge=${b64url("v".repeat(50))}&scope=${encodeURIComponent("openid email profile https://www.googleapis.com/auth/spreadsheets")}&purpose=account`, { redirect: "manual" });
  const u = new URL(r.headers.get("location")!);
  assert.equal(u.searchParams.get("scope"), "openid email profile");
  assert.equal(u.searchParams.get("prompt"), "select_account");
  assert.equal(u.searchParams.get("access_type"), null, "nothing kept for later");
  assert.equal(u.searchParams.get("include_granted_scopes"), null, "earlier permissions aren't bundled in");
  const i = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=google&state=${relayToken()}&challenge=${b64url("w".repeat(50))}&scope=${encodeURIComponent("openid email https://www.googleapis.com/auth/spreadsheets")}`, { redirect: "manual" });
  const iu = new URL(i.headers.get("location")!);
  assert.equal(iu.searchParams.get("include_granted_scopes"), null, "integrations ask only for their own permission too");
});

test("v1.0i profiles: welcome survey, unique usernames, photo as text", async () => {
  const s = (await (await signIn("bo")).json()).session;
  const me0 = (await (await api("/me", s)).json()).user;
  assert.equal(me0.onboarded, false, "first sign-in → survey");
  const good = { name: "Bo Builder", username: "bo.builds", role: "freelancer", goals: ["website", "store"], experience: "some", country: "IN", bio: "I make sites.", photo: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" };
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, name: "B" } })).status, 400, "name needed");
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, goals: [] } })).status, 400, "a goal needed");
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, username: "admin" } })).status, 409, "reserved");
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, username: "x" } })).status, 400, "too short");
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, photo: "data:image/svg+xml;base64,PHN2Zz4=" } })).status, 400, "no SVG (scripts)");
  assert.equal((await api("/profile", s, { method: "PUT", body: { ...good, photo: "data:image/jpeg;base64," + "A".repeat(400_001) } })).status, 400, "photo size cap");
  const ok = await (await api("/profile", s, { method: "PUT", body: good })).json();
  assert.equal(ok.user.onboarded, true);
  assert.equal(ok.user.username, "bo.builds");
  assert.deepEqual(ok.user.profile.goals, ["website", "store"]);
  assert.equal(ok.user.profile.photo, good.photo);
  const eve = (await (await signIn("ada")).json()).session;
  assert.equal((await (await api("/username?u=Bo.Builds", eve)).json()).ok, false, "case-insensitive");
  assert.equal((await api("/profile", eve, { method: "PUT", body: { ...good, username: "bo.builds" } })).status, 409, "taken");
  assert.equal((await (await api("/username?u=bo.builds", s)).json()).ok, true, "your own is fine");
  const again = (await (await signIn("bo")).json()).user;
  assert.equal(again.name, "Bo Builder", "signing in again keeps the name you chose");
  assert.equal(again.onboarded, true, "no survey the second time");
});

test("public About page + privacy policy (Google's homepage requirement)", async () => {
  const r = await fetch(`${BASE}/about`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.ok(t.includes("About JXCode") && t.includes("Limited Use") && t.includes('href="/privacy"') && t.includes('href="/terms"'));
  const pv = await (await fetch(`${BASE}/privacy`)).text();
  assert.ok(pv.includes("cloud-platform") && pv.includes("username"), "policy covers the Google Cloud permission + profile answers");
});
