import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { rmSync } from "node:fs";
import { addAuthPages, addConnection, brokered, createProject, providerBlocked, setAuthConfigValue, toggleProvider, updateAuth, updateConnection, validateProject, type Project } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { handleWrenSignin, verifyIdentity } from "../packages/compiler-react/server/signin.ts";

/* v1.0g-2 Wren Sign-in: Google / Microsoft / GitHub for apps built on Supabase or Firebase, through Wren Connect,
   no provider setup. Apple is out. Microsoft can't work on Firebase, so it's blocked there. */

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7941, MOCK = 7942;
const BASE = `http://127.0.0.1:${PORT}`, M = `http://127.0.0.1:${MOCK}`;
const APP = "https://kiln.cafe";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const nonces = new Map<string, string>();
let wrongNonce = false;
let mock: Server;
let proc: ChildProcess;

before(async () => {
  rmSync("/tmp/wren-signin-v10g2", { recursive: true, force: true });
  mock = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", M);
    let body = ""; for await (const ch of req) body += ch;
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (u.pathname.endsWith("/authorize")) {
      const code = `${u.pathname.split("/")[1]}-${Math.random().toString(36).slice(2)}`;
      nonces.set(code, u.searchParams.get("nonce") ?? "");
      const b = new URL(u.searchParams.get("redirect_uri")!); b.searchParams.set("code", code); b.searchParams.set("state", u.searchParams.get("state")!);
      res.writeHead(302, { Location: b.toString() }); return res.end();
    }
    if (u.pathname === "/google/token") {
      const code = new URLSearchParams(body).get("code")!;
      const idt = `${b64u({ alg: "RS256" })}.${b64u({ iss: "https://accounts.google.com", aud: "g-id", sub: "g-42", email: "visitor@gmail.com", email_verified: true, name: "Vee Sitor", nonce: wrongNonce ? "nope" : nonces.get(code) })}.sig`;
      return out(200, { access_token: "ya29.X", id_token: idt, expires_in: 3600 });
    }
    if (u.pathname === "/github/token") return out(200, { access_token: "gho_X", token_type: "bearer" });
    if (u.pathname === "/gh/user") return out(200, { id: 7, login: "octo", name: "Octo Cat", avatar_url: "https://avatars/7" });
    if (u.pathname === "/gh/user/emails") return out(200, [{ email: "old@x.dev", primary: false, verified: true }, { email: "octo@x.dev", primary: true, verified: true }]);
    out(404, {});
  }).listen(MOCK, "127.0.0.1");
  proc = spawn(process.execPath, [BUNDLE], {
    cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
    env: { PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-signin-v10g2",
      WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`,
      WREN_OAUTH_GITHUB_CLIENT_ID: "gh-id", WREN_OAUTH_GITHUB_CLIENT_SECRET: "gh-secret", WREN_OAUTH_GITHUB_AUTHORIZE_URL: `${M}/github/authorize`, WREN_OAUTH_GITHUB_TOKEN_URL: `${M}/github/token`, WREN_SIGNIN_GITHUB_API: `${M}/gh` },
  });
  let log = ""; proc.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
});
after(async () => { if (proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill("SIGTERM"); await gone; } mock.close(); });

/** Run the popup's trip: start → provider → callback page; returns what the page posts and where to. */
async function popup(provider: string, origin = APP) {
  const state = "st" + Math.random().toString(36).slice(2).padEnd(18, "x");
  const start = await fetch(`${BASE}/signin/start?provider=${provider}&state=${state}&nonce=${"n".repeat(40)}&origin=${encodeURIComponent(origin)}`, { redirect: "manual" });
  if (start.status !== 302) return { status: start.status, html: await start.text() };
  const loc = new URL(start.headers.get("location")!);
  const back = await fetch(loc, { redirect: "manual" });
  const html = await (await fetch(back.headers.get("location")!)).text();
  const m = /var d=(\{.*?\});var m=/.exec(html);
  const target = /postMessage\(d,("[^"]*")\)/.exec(html)?.[1];
  return { status: 200, loc, state, data: m ? JSON.parse(m[1]!) : null, target: target ? JSON.parse(target) : null, html };
}

test("Connect: public client ids, no Apple, bad origins refused", async () => {
  const c = await (await fetch(`${BASE}/signin/clients`)).json();
  assert.deepEqual(c.clients, { google: "g-id", github: "gh-id" });
  assert.equal((await popup("apple")).status, 404, "Apple isn't a Wren Sign-in provider");
  assert.equal((await popup("google", "http://evil.example")).status, 400, "plain http only on this computer");
  assert.equal((await popup("google", "https://kiln.cafe/path")).status, 400, "an origin, not a page");
});

test("Google: ID token with the app's nonce goes only to the app's origin, plus a Wren identity token", async () => {
  const r = await popup("google");
  assert.equal(r.loc!.searchParams.get("nonce"), "n".repeat(40));
  assert.equal(r.loc!.searchParams.get("scope"), "openid email profile");
  assert.equal(r.target, APP, "postMessage targets the app's origin, not *");
  assert.equal(r.data.type, "wren-signin");
  assert.equal(r.data.state, r.state);
  assert.ok(r.data.id_token, "ID token for Supabase / Firebase");
  assert.equal(r.data.user.email, "visitor@gmail.com");
  const claims = await verifyIdentity(r.data.identity, { connectUrl: BASE, audience: APP });
  assert.equal(claims.sub, "google|g-42");
  assert.equal(claims.nonce, "n".repeat(40));
  await assert.rejects(verifyIdentity(r.data.identity, { connectUrl: BASE, audience: "https://other.site" }), /Not for this site/);
  await assert.rejects(verifyIdentity(r.data.identity, { connectUrl: BASE, audience: APP, now: Date.now() + 600_000 }), /expired/);
  const forged = r.data.identity.split(".").slice(0, 2).join(".") + ".AAAA";
  await assert.rejects(verifyIdentity(forged, { connectUrl: BASE, audience: APP }), /signature|Bad/);
  assert.ok(!r.html.includes("ya29.X"), "Google's access token never leaves Connect");
});

test("a token for another window (nonce mismatch) is refused", async () => {
  wrongNonce = true;
  const r = await popup("google");
  wrongNonce = false;
  assert.ok(r.data.error, JSON.stringify(r.data));
  assert.ok(!r.data.identity);
});

test("GitHub: verified primary email, no GitHub token handed out; Supabase server swap", async () => {
  const r = await popup("github");
  assert.ok(!r.data.id_token && !r.html.includes("gho_X"));
  const claims = await verifyIdentity(r.data.identity, { connectUrl: BASE, audience: APP });
  assert.equal(claims.email, "octo@x.dev");
  const calls: { url: string; body: string }[] = [];
  const f = async (url: string, init?: { body?: string }) => {
    if (url.startsWith(BASE)) return fetch(url);
    calls.push({ url, body: init?.body ?? "" });
    return new Response(JSON.stringify({ hashed_token: "hash123" }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const env = { SUPABASE_URL: "https://abcd.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", SITE_URL: APP };
  const ok = await handleWrenSignin(new Request(`${APP}/api/wren-signin`, { method: "POST", body: JSON.stringify({ identity: r.data.identity }) }), { connectUrl: BASE }, env, f);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).token_hash, "hash123");
  assert.equal(calls[0]!.url, "https://abcd.supabase.co/auth/v1/admin/generate_link");
  assert.equal(JSON.parse(calls[0]!.body).email, "octo@x.dev");
  const bad = await handleWrenSignin(new Request(`${APP}/api/wren-signin`, { method: "POST", body: JSON.stringify({ identity: r.data.identity }) }), { connectUrl: BASE }, { ...env, SITE_URL: "https://elsewhere.app" }, f);
  assert.equal(bad.status, 401, "a token for another site can't sign in here");
});

function app(backend: "supabase" | "firebase"): Project {
  let p = addAuthPages(createProject("Kiln Cafe")).project;
  const r = addConnection(p, backend);
  p = updateConnection(r.project, r.id, { config: { connectUrl: "https://wren.osian.tech", projectRef: "kilnproj1234" } });
  p = updateAuth(p, { backend });
  const vals: Record<string, string> = backend === "supabase" ? { url: "https://kilnproj1234.supabase.co", anonKey: "eyJ.anon" } : { apiKey: "AIza1", authDomain: "kiln.firebaseapp.com", projectId: "kiln", appId: "1:2:web:3" };
  for (const [k, v] of Object.entries({ ...vals, connectUrl: "https://wren.osian.tech" })) p = setAuthConfigValue(p, k, v);
  return p;
}

test("core: Apple off by default, Microsoft blocked on Firebase", () => {
  let p = app("supabase");
  assert.ok(!p.auth!.providers.includes("apple"));
  assert.deepEqual(brokered(p), ["google", "github", "microsoft"]);
  p = updateAuth(p, { backend: "firebase" });
  assert.ok(!p.auth!.providers.includes("microsoft"), "switching to Firebase drops Microsoft");
  assert.equal(toggleProvider(p, "microsoft", true).auth!.providers.includes("microsoft"), false, "can't switch it back on");
  assert.ok(providerBlocked("firebase", "microsoft"));
  assert.equal(providerBlocked("supabase", "microsoft"), null);
  assert.deepEqual(brokered(p), ["google"], "only Google is one-click on Firebase");
  const forced = { ...p, auth: { ...p.auth!, providers: [...p.auth!.providers, "microsoft" as const] } };
  assert.ok(validateProject(forced).some((i) => i.level === "error" && /Microsoft/.test(i.message)));
  assert.deepEqual(brokered(setAuthConfigValue(app("supabase"), "wrenSignin", "github")), ["github"], "only what the backend accepted");
});

test("export: broker routes in the adapter; GitHub swap function only for Supabase", () => {
  const sb = compileReact(app("supabase"), undefined, { today: "2026-11-09" }).files;
  const be = sb["src/auth/backend.ts"]!;
  assert.match(be, /broker: \{ connectUrl: import\.meta\.env\.VITE_WREN_CONNECT_URL \|\| "https:\/\/wren\.osian\.tech"/);
  assert.match(be, /"google":"idtoken"/);
  assert.match(be, /"github":"server"/);
  assert.ok(sb["api/wren-signin.ts"] && sb["api/_signin.ts"], "GitHub swap emitted");
  assert.match(sb["README.md"]!, /One-click sign-in/);
  const fb = compileReact(app("firebase"), undefined, { today: "2026-11-09" }).files;
  assert.match(fb["src/auth/backend.ts"]!, /"google":"idtoken"/);
  assert.ok(!/microsoft/.test(fb["src/auth/backend.ts"]!));
  assert.ok(!fb["api/wren-signin.ts"]);
});

test("v1.0h own Google login: Google leaves Wren Sign-in, the rest stay", async () => {
  const { ownGoogle } = await import("../packages/core/src/index.ts");
  let p = app("supabase");
  assert.equal(ownGoogle(p), null);
  p = setAuthConfigValue(setAuthConfigValue(p, "ownGoogle", "kiln-cafe-login-ab12"), "ownGoogleClient", "own-1.apps.googleusercontent.com");
  assert.deepEqual(ownGoogle(p), { project: "kiln-cafe-login-ab12", client: "own-1.apps.googleusercontent.com" });
  assert.deepEqual(brokered(p), ["github", "microsoft"]);
  const f = compileReact(p, undefined, { today: "2026-11-09" }).files;
  assert.ok(!/"google":"idtoken"/.test(f["src/auth/backend.ts"]!), "Google signs in natively");
  assert.match(f["README.md"]!, /your own Google login \(Google Cloud project `kiln-cafe-login-ab12`\)/);
});

/* v1.1e phone apps: same trip, but the result comes back through the app's own scheme, in the URL fragment. */
async function phoneTrip(provider: string, app: string) {
  const state = "st" + Math.random().toString(36).slice(2).padEnd(18, "x");
  const start = await fetch(`${BASE}/signin/start?provider=${provider}&state=${state}&nonce=${"n".repeat(40)}&origin=${encodeURIComponent(APP)}&app=${encodeURIComponent(app)}`, { redirect: "manual" });
  if (start.status !== 302) return { status: start.status, state };
  const loc = start.headers.get("location")!;
  if (!loc.startsWith("http")) return { status: 302, state, loc };
  const back = await fetch(loc, { redirect: "manual" });
  const done = await fetch(back.headers.get("location")!, { redirect: "manual" });
  return { status: done.status, state, loc: done.headers.get("location") ?? "" };
}

test("phone apps: Wren Sign-in hands back through the app's scheme (fragment), web schemes refused", async () => {
  const r = await phoneTrip("google", "kilnco");
  assert.equal(r.status, 302);
  assert.ok(r.loc!.startsWith("kilnco://wren-signin#"), r.loc);
  const q = new URLSearchParams(r.loc!.split("#")[1]);
  assert.equal(q.get("state"), r.state);
  assert.ok(q.get("id_token"));
  assert.equal(q.get("email"), "visitor@gmail.com");
  const claims = await verifyIdentity(q.get("identity")!, { connectUrl: BASE, audience: APP });
  assert.equal(claims.nonce, "n".repeat(40), "the identity is for the website, bound to the phone's nonce");
  for (const bad of ["https", "javascript", "Kiln", "a"]) assert.equal((await phoneTrip("google", bad)).status, 400, bad);
  const gh = await phoneTrip("github", "kilnco");
  assert.ok(gh.loc!.startsWith("kilnco://wren-signin#") && !gh.loc!.includes("gho_X") && !gh.loc!.includes("id_token"));
  const off = await phoneTrip("microsoft", "kilnco");
  assert.ok(off.loc?.startsWith(`kilnco://wren-signin#state=${off.state}&error=not_configured`), off.loc);
});
