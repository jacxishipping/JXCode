import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash, generateKeyPairSync, sign as rsaSign } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callerOf, cleanConfig, createDatabase } from "../apps/connect/src/database.ts";
import { createSignin } from "../apps/connect/src/signin.ts";
import { relayToken } from "../packages/mcp/src/relay.ts";

/* v2.4a Wren Database: rows on our own server, rules checked per request against a proven sign-in. */
const cfg = {
  roles: ["member", "editor"], defaultRole: "member",
  auth: { supabaseUrl: "https://abcd.supabase.co", supabaseKey: "anon", firebaseProject: "my-app-1" },
  collections: [
    { id: "c1", slug: "posts", name: "Posts", fields: [{ key: "title", type: "text", required: true }, { key: "views", type: "number" }, { key: "live", type: "boolean" }, { key: "kind", type: "option", options: ["news", "blog"] }, { key: "email", type: "email" }],
      rules: { read: { who: "everyone" }, create: { who: "signedIn" }, update: { who: "owner" }, delete: { who: "roles", roles: ["editor"] } } },
    { id: "c2", slug: "notes", name: "Notes", fields: [{ key: "text", type: "longText" }], rules: { read: { who: "owner" }, create: { who: "signedIn" }, update: { who: "owner" }, delete: { who: "owner" } } },
    { id: "c3", slug: "secret", name: "Secret", fields: [{ key: "x", type: "text" }], rules: { read: { who: "nobody" }, create: { who: "nobody" }, update: { who: "nobody" }, delete: { who: "nobody" } } },
  ],
};
const ada = { key: "wren:google|ada", email: "ada@example.com" }, bo = { key: "wren:google|bo", email: "bo@example.com" };

test("rules: everyone / signed-in / owner / roles / nobody, row by row", async () => {
  const d = await createDatabase({ dir: mkdtempSync(join(tmpdir(), "wdb-")) });
  const { id } = d.create("u1", "proj", "Shop"); d.configure("u1", id, cfg);
  assert.equal(d.create("u1", "proj", "Shop").id, id, "one database per project");
  await assert.rejects(async () => d.insert(id, "posts", { title: "x" }, null), /Sign in first/);
  const a = d.insert(id, "posts", { title: "Hello", views: "3", live: "true", kind: "news", junk: "dropped" }, ada);
  assert.deepEqual([a.title, a.views, a.live, a.kind, "junk" in a, a._mine], ["Hello", 3, true, "news", false, true]);
  assert.equal(d.list(id, "posts", null).total, 1, "everyone reads posts");
  assert.equal(d.list(id, "posts", null).items[0]!._mine, false);
  assert.throws(() => d.update(id, "posts", String(a.id), { title: "mine now" }, bo), /only change your own/);
  assert.equal(d.update(id, "posts", String(a.id), { views: 9 }, ada).views, 9);
  assert.throws(() => d.remove_row(id, "posts", String(a.id), ada), /permission to delete/);
  d.setMember("u1", id, "Bo@Example.com", "editor");
  d.remove_row(id, "posts", String(a.id), bo);
  assert.equal(d.list(id, "posts", null).total, 0, "editors may delete");
  // notes: only your own
  d.insert(id, "notes", { text: "ada's" }, ada); d.insert(id, "notes", { text: "bo's" }, bo);
  assert.deepEqual(d.list(id, "notes", ada).items.map((x) => x.text), ["ada's"]);
  await assert.rejects(async () => d.list(id, "notes", null), /Sign in first/);
  assert.equal(d.list(id, "notes", { admin: true, key: "admin" }).total, 2, "the owner sees everything");
  assert.throws(() => d.list(id, "secret", ada), /permission to see/);
  assert.throws(() => d.insert(id, "secret", { x: 1 }, ada), /permission to add/);
});

test("fields are checked; filters, search, sort, pages; import", async () => {
  const d = await createDatabase({ dir: mkdtempSync(join(tmpdir(), "wdb-")) });
  const { id } = d.create("u1", "p", "x"); d.configure("u1", id, cfg);
  assert.throws(() => d.insert(id, "posts", { views: 1 }, ada), /"title" is required/);
  assert.throws(() => d.insert(id, "posts", { title: "a", views: "lots" }, ada), /must be a number/);
  assert.throws(() => d.insert(id, "posts", { title: "a", kind: "poem" }, ada), /one of: news, blog/);
  assert.throws(() => d.insert(id, "posts", { title: "a", email: "nope" }, ada), /email address/);
  assert.throws(() => d.insert(id, "posts", { title: "x".repeat(70_000) }, ada), /too long/);
  assert.equal(d.importRows("u1", id, "posts", [{ title: "B", views: 2, kind: "blog" }, { title: "A", views: 5, kind: "news" }, { title: "C", views: 1, kind: "news" }]), 3);
  assert.deepEqual(d.list(id, "posts", null, { where: { kind: "news" }, sort: "views", dir: "desc" }).items.map((x) => x.title), ["A", "C"]);
  assert.deepEqual(d.list(id, "posts", null, { q: "B" }).items.map((x) => x.title), ["B"]);
  const page = d.list(id, "posts", null, { sort: "title", limit: 2, offset: 2 });
  assert.deepEqual([page.total, page.items.map((x) => x.title)], [3, ["C"]]);
  assert.throws(() => d.info("someone-else", id), /No such database/);
  assert.equal(d.info("u1", id).counts.posts, 3);
  assert.equal(cleanConfig({ collections: [{ slug: "Bad Slug!" }, { slug: "ok", rules: { read: { who: "hackers" } } }] }).collections.map((c) => [c.slug, c.rules.read.who]).join(), "ok,everyone");
});

test("proving who's asking: Wren sessions, Wren Sign-in tokens, Supabase + Firebase tokens", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wdb-"));
  const d = await createDatabase({ dir });
  const { id } = d.create("u1", "p", "x"); d.configure("u1", id, cfg);
  const s = d.session(id, { sub: "google|ada", email: "ada@example.com" });
  assert.deepEqual(await callerOf(d, id, `Bearer ${s}`, ""), { key: "wren:google|ada", email: "ada@example.com" });
  await assert.rejects(() => callerOf(d, id, `Bearer ${s.slice(0, -2)}xx`, ""), /expired/);
  const other = d.create("u1", "p2", "y").id;
  await assert.rejects(() => callerOf(d, other, `Bearer ${s}`, ""), /expired/, "a session works for its own database only");
  assert.equal(await callerOf(d, id, "", ""), null);
  // Wren Sign-in identity tokens: this server checks its own signature.
  const si = await createSignin({ dir, issuer: "https://wren.example" });
  const tok = await si.issue({ provider: "google", id: "ada", email: "ada@example.com", email_verified: true }, "https://shop.example", "n");
  assert.equal((await si.verify(tok))?.sub, "google|ada");
  assert.equal(await si.verify(tok.slice(0, -4) + "AAAA"), null);
  // Supabase: asks the project.
  const sbFetch = (async (url: string, init: { headers: Record<string, string> }) => new Response(init.headers.Authorization === "Bearer good" && url === "https://abcd.supabase.co/auth/v1/user" ? JSON.stringify({ id: "u-9", email: "Bo@Example.com" }) : "{}", { status: init.headers.Authorization === "Bearer good" ? 200 : 401 })) as unknown as typeof fetch;
  assert.deepEqual(await callerOf(d, id, "Bearer good", "supabase", sbFetch), { key: "supabase:u-9", email: "bo@example.com" });
  await assert.rejects(() => callerOf(d, id, "Bearer bad", "supabase", sbFetch), /expired/);
  // Firebase: RS256 against Google's keys.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const fbFetch = (async () => new Response(JSON.stringify({ k1: pem }), { headers: { "cache-control": "max-age=60" } })) as unknown as typeof fetch;
  const now = Math.floor(Date.now() / 1000);
  const jwt = (claims: Record<string, unknown>) => { const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url"), p = Buffer.from(JSON.stringify(claims)).toString("base64url"); return `${h}.${p}.${rsaSign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url")}`; };
  const good = jwt({ aud: "my-app-1", iss: "https://securetoken.google.com/my-app-1", sub: "fb-1", email: "cy@example.com", exp: now + 600, iat: now });
  assert.deepEqual(await callerOf(d, id, `Bearer ${good}`, "firebase", fbFetch), { key: "firebase:fb-1", email: "cy@example.com" });
  await assert.rejects(() => callerOf(d, id, `Bearer ${jwt({ aud: "other", iss: "https://securetoken.google.com/other", sub: "x", exp: now + 600, iat: now })}`, "firebase", fbFetch), /expired/);
  await assert.rejects(() => callerOf(d, id, `Bearer ${jwt({ aud: "my-app-1", iss: "https://securetoken.google.com/my-app-1", sub: "x", exp: now - 10, iat: now - 999 })}`, "firebase", fbFetch), /expired/);
});

/* ---------- the real server ---------- */
const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7941, MOCK = 7942, BASE = `http://127.0.0.1:${PORT}`, M = `http://127.0.0.1:${MOCK}`, DATA = "/tmp/wren-db-v24a";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let mock: Server, proc: ChildProcess;
before(async () => {
  rmSync(DATA, { recursive: true, force: true });
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", M); let body = ""; for await (const ch of req) body += ch;
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (url.pathname === "/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", "ada"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/token") return out(200, { access_token: "at-ada", expires_in: 3600, id_token: "x" });
    if (url.pathname === "/userinfo") return out(200, { sub: "g-ada", email: "ada@example.com", name: "Ada", email_verified: true });
    out(404, {});
  }).listen(MOCK, "127.0.0.1");
  proc = spawn(process.execPath, [BUNDLE], { cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"], env: { PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: DATA, ALLOWED_ORIGINS: "https://studio.example",
    WREN_OAUTH_GOOGLE_CLIENT_ID: "g", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "s", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/userinfo` } });
  let log = ""; proc.stderr!.on("data", (x) => { log += x; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
});
after(async () => { if (proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill("SIGTERM"); await gone; } mock.close(); });

test("over HTTP: the owner sets it up from the studio, apps read + write under the rules", async () => {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=google&state=${state}&challenge=${createHash("sha256").update(verifier).digest("base64url")}&scope=openid`, { redirect: "manual" });
  const cb = await fetch(start.headers.get("location")!, { redirect: "manual" });
  const code = /"code":"([^"]+)"/.exec(await (await fetch(cb.headers.get("location")!)).text())![1]!;
  const { session } = await (await fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://studio.example" }, body: JSON.stringify({ provider: "google", state, code, verifier }) })).json();
  const own = (path: string, method = "GET", body?: unknown, origin = "https://studio.example") => fetch(`${BASE}/db${path}`, { method, headers: { Authorization: `Bearer ${session}`, Origin: origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await own("/create", "POST", { project: "p1", name: "Shop" }, "https://evil.example")).status, 403, "owner calls only from Wren studios");
  const { id } = await (await own("/create", "POST", { project: "p1", name: "Shop" })).json();
  assert.match(id, /^db_/);
  assert.equal((await own(`/${id}/config`, "PUT", cfg)).status, 200);
  assert.equal((await (await own(`/${id}/admin/posts/import`, "POST", { rows: [{ title: "Seeded" }] })).json()).imported, 1);
  // A visitor's app, from any site:
  const app = (path: string, method = "GET", body?: unknown, auth = "") => fetch(`${BASE}/db/${id}${path}`, { method, headers: { Origin: "https://shop.example", "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const list = await app("/posts");
  assert.equal(list.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual((await list.json()).items.map((x: { title: string }) => x.title), ["Seeded"]);
  assert.equal((await app("/posts", "POST", { data: { title: "anon" } })).status, 401);
  assert.equal((await app("/notes")).status, 401);
  assert.equal((await app("/session", "POST", { identity: "forged.token.here" })).status, 401);
  const info = await (await own(`/${id}/info`)).json();
  assert.equal(info.counts.posts, 1);
  assert.equal((await fetch(`${BASE}/db/${id}/info`, { headers: { Origin: "https://studio.example" } })).status, 401, "info needs the owner");
});
