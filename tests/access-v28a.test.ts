import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createServer as netServer, type Server as NetServer } from "node:net";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { relayToken } from "../packages/mcp/src/relay.ts";
import { canonicalEmail, passwordProblem, hashPassword, checkPassword } from "../apps/connect/src/access.ts";
import { buildMessage } from "../apps/connect/src/mailer.ts";

/* v2.8a: email + password accounts (qq.com / gmail.com), codes by email, invites, the account cap, Google for admins. */

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7951, MOCK = 7952, SMTP = 7953;
const BASE = `http://127.0.0.1:${PORT}`, M = `http://127.0.0.1:${MOCK}`, O = "https://studio.example";
const DATA = "/tmp/wren-access-v28a";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");
const people: Record<string, { sub: string; email: string; name: string }> = { boss: { sub: "g-boss", email: "boss@gmail.com", name: "Boss" }, rando: { sub: "g-rando", email: "rando@gmail.com", name: "Rando" } };
const inbox: { to: string; subject: string; text: string; auth: string }[] = [];
let mock: Server, smtp: NetServer, proc: ChildProcess;

function decodeMail(data: string): { subject: string; text: string } {
  const subj = /^Subject: (.*)$/m.exec(data)?.[1] ?? "";
  const subject = subj.replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (_, b) => Buffer.from(b, "base64").toString("utf8"));
  const part = /Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/.exec(data)?.[1] ?? "";
  return { subject, text: Buffer.from(part.replace(/\s+/g, ""), "base64").toString("utf8") };
}
const codeFor = (to: string) => { const m = [...inbox].reverse().find((x) => x.to === to); return /\b(\d{6})\b/.exec(m?.text ?? "")?.[1] ?? ""; };

before(async () => {
  rmSync(DATA, { recursive: true, force: true });
  smtp = netServer((sock) => {
    let buf = "", inData = false, data = "", to = "", auth = "";
    sock.write("220 fake smtp\r\n");
    sock.on("data", (d) => {
      buf += d.toString("utf8");
      for (;;) {
        if (inData) { const end = buf.indexOf("\r\n.\r\n"); if (end < 0) return; data = buf.slice(0, end); buf = buf.slice(end + 5); inData = false; const m = decodeMail(data); inbox.push({ to, ...m, auth }); sock.write("250 queued\r\n"); continue; }
        const i = buf.indexOf("\r\n"); if (i < 0) return;
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^EHLO/i.test(line)) sock.write("250-fake\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) { auth = Buffer.from(line.slice(11), "base64").toString("utf8"); sock.write("235 ok\r\n"); }
        else if (/^MAIL FROM/i.test(line)) sock.write("250 ok\r\n");
        else if (/^RCPT TO:<([^>]+)>/i.test(line)) { to = /<([^>]+)>/.exec(line)![1]!; sock.write("250 ok\r\n"); }
        else if (/^DATA/i.test(line)) { inData = true; sock.write("354 go\r\n"); }
        else if (/^QUIT/i.test(line)) { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("250 ok\r\n");
      }
    });
  }).listen(SMTP, "127.0.0.1");
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", M);
    let body = ""; for await (const ch of req) body += ch;
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (url.pathname === "/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", url.searchParams.get("login_hint") ?? "boss"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/token") { const f = new URLSearchParams(body); return out(200, { access_token: `at-${f.get("code")}`, expires_in: 3600, id_token: "x" }); }
    if (url.pathname === "/ld/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", url.searchParams.get("login_hint") ?? "ldnew"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/ld/token") { if (!String(req.headers.authorization ?? "").startsWith("Basic ")) return out(401, {}); const f = new URLSearchParams(body); return out(200, { access_token: `ld-${f.get("code")}`, expires_in: 3600, token_type: "bearer" }); }
    if (url.pathname === "/ld/user") { const who = String(req.headers.authorization ?? "").replace("Bearer ld-", ""); const L: Record<string, unknown> = { ldnew: { id: 1189, username: "neo_fan", name: "Neo Fan", avatar_template: "/user_avatar/linux.do/neo_fan/{size}/1.png", active: true, trust_level: 1 }, ldlow: { id: 77, username: "fresh", name: "", active: true, trust_level: 0 } }; return L[who] ? out(200, L[who]) : out(401, {}); }
    if (url.pathname === "/userinfo") { const who = String(req.headers.authorization ?? "").replace("Bearer at-", ""); return people[who] ? out(200, people[who]) : out(401, {}); }
    out(404, {});
  }).listen(MOCK, "127.0.0.1");
  proc = spawn(process.execPath, [BUNDLE], {
    cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
    env: { PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: DATA, ALLOWED_ORIGINS: O,
      WREN_ADMIN_EMAILS: "boss@gmail.com", WREN_SMTP_HOST: "127.0.0.1", WREN_SMTP_PORT: String(SMTP), WREN_SMTP_SECURE: "plain", WREN_SMTP_USER: "wren@gmail.com", WREN_SMTP_PASS: "app-pass", WREN_MAIL_FROM: "Wren <wren@gmail.com>", WREN_MAIL_PER_MIN: "1000", WREN_PASS_PER_MIN: "1000",
      WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/userinfo`,
      WREN_OAUTH_LINUXDO_CLIENT_ID: "ld-id", WREN_OAUTH_LINUXDO_CLIENT_SECRET: "ld-secret", WREN_OAUTH_LINUXDO_AUTHORIZE_URL: `${M}/ld/authorize`, WREN_OAUTH_LINUXDO_TOKEN_URL: `${M}/ld/token`, WREN_LINUXDO_USERINFO_URL: `${M}/ld/user` },
  });
  let log = ""; proc.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
});
after(async () => { if (proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill("SIGTERM"); await gone; } mock.close(); smtp.close(); });

async function linuxdo(who: string, invite = "") {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=${encodeURIComponent(O)}&provider=linuxdo&state=${state}&challenge=${b64url(verifier)}&scope=&purpose=account`, { redirect: "manual" });
  const u = new URL(start.headers.get("location")!); u.searchParams.set("login_hint", who);
  const toCb = await fetch(u, { redirect: "manual" });
  const html = await (await fetch(toCb.headers.get("location")!)).text();
  const code = /"code":"([^"]+)"/.exec(html)![1]!;
  return fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json", Origin: O }, body: JSON.stringify({ provider: "linuxdo", state, code, verifier, ...(invite ? { invite } : {}) }) });
}
async function google(who: string) {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const start = await fetch(`${BASE}/oauth/start?origin=${encodeURIComponent(O)}&provider=google&state=${state}&challenge=${b64url(verifier)}&scope=${encodeURIComponent("openid email profile")}`, { redirect: "manual" });
  const u = new URL(start.headers.get("location")!); u.searchParams.set("login_hint", who);
  const toCb = await fetch(u, { redirect: "manual" });
  const html = await (await fetch(toCb.headers.get("location")!)).text();
  const code = /"code":"([^"]+)"/.exec(html)![1]!;
  return fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json", Origin: O }, body: JSON.stringify({ provider: "google", state, code, verifier }) });
}
const post = (path: string, body: unknown, token = "") => fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: O, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path: string, token = "") => fetch(`${BASE}${path}`, { headers: { Origin: O, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
const admin = (m: string, path: string, token: string, body?: unknown) => fetch(`${BASE}/admin/access${path}`, { method: m, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
async function signup(email: string, invite: string, password = "correct horse 1") {
  const r = await post("/account/email/signup", { email, password, name: email.split("@")[0], invite });
  if (r.status !== 200) return r;
  await sleep(80);
  return post("/account/email/verify", { email, code: codeFor(email) });
}
let bossTok = "";

test("helpers: one address = one account, password rules, scrypt round trip, MIME message", async () => {
  assert.equal(canonicalEmail("A.d.A+wren@GoogleMail.com")!.canon, "ada@gmail.com");
  assert.equal(canonicalEmail("12345+x@qq.com")!.canon, "12345@qq.com");
  assert.equal(canonicalEmail("not an email"), null);
  assert.match(passwordProblem("short")!, /8 characters/);
  assert.match(passwordProblem("12345678")!, /easy/);
  assert.equal(passwordProblem("a fine password"), null);
  const h = await hashPassword("pässword 1");
  assert.ok(await checkPassword("pässword 1", h));
  assert.ok(!(await checkPassword("password 1", h)));
  const msg = buildMessage("Wren <w@gmail.com>", { to: "x@qq.com", subject: "注册验证码", text: "123456", html: "<b>123456</b>" });
  assert.match(msg, /Subject: =\?UTF-8\?B\?/);
  assert.equal(decodeMail(msg).subject, "注册验证码");
});

test("public config: invite-only, qq.com + gmail.com, Google for admins, mail on", async () => {
  const c = await (await get("/account/config")).json();
  assert.deepEqual({ ...c }, { email: true, inviteOnly: true, domains: ["qq.com", "gmail.com"], google: "admins", full: false, mail: true, linuxdo: true, linuxdoNoInvite: false });
});

test("Google: the admin gets in, everyone else is told to use email", async () => {
  const r = await google("boss");
  assert.equal(r.status, 200);
  bossTok = (await r.json()).session;
  const no = await google("rando");
  assert.equal(no.status, 403);
  assert.equal((await no.json()).error, "google_paused");
});

test("invite-only sign-up: needs a working invite, a code by email, then the invite is spent and passes one on", async () => {
  assert.equal((await post("/account/email/signup", { email: "a@outlook.com", password: "correct horse 1", invite: "x" })).status, 400, "only qq.com / gmail.com");
  const noInv = await post("/account/email/signup", { email: "ann@gmail.com", password: "correct horse 1" });
  assert.equal((await noInv.json()).error, "invite_needed");
  assert.equal((await (await admin("POST", "/invites", "ws_" + "x".repeat(43), { count: 1 })).status), 401);
  const made = await (await admin("POST", "/invites", bossTok, { count: 2, uses: 1, note: "LINUX DO batch 1" })).json();
  assert.equal(made.invites.length, 2);
  assert.match(made.invites[0].link, /\?invite=WREN-/);
  const [inv1, inv2] = made.invites.map((i: { code: string }) => i.code);
  assert.deepEqual(await (await get(`/account/invite?code=${inv1}`)).json(), { ok: true });
  // weak password, then the real thing
  assert.equal((await (await post("/account/email/signup", { email: "ann@gmail.com", password: "12345678", invite: inv1 })).json()).error, "weak_password");
  const start = await post("/account/email/signup", { email: "Ann@gmail.com", password: "correct horse 1", name: "Ann", invite: inv1.toLowerCase() });
  assert.equal(start.status, 200);
  await sleep(80);
  const mail = inbox.at(-1)!;
  assert.equal(mail.to, "ann@gmail.com");
  assert.match(mail.subject, /JXCode/);
  assert.equal(mail.auth, "\0wren@gmail.com\0app-pass", "logged in to SMTP");
  assert.equal((await (await post("/account/email/signup", { email: "ann@gmail.com", password: "correct horse 1", invite: inv1 })).json()).error, "wait", "one code a minute");
  assert.equal((await (await post("/account/email/verify", { email: "ann@gmail.com", code: "000000" })).json()).error, "code_wrong");
  const v = await post("/account/email/verify", { email: "ann@gmail.com", code: codeFor("ann@gmail.com") });
  assert.equal(v.status, 200);
  const ann = await v.json();
  assert.equal(ann.user.email, "ann@gmail.com");
  assert.equal(ann.user.name, "Ann");
  // the invite is spent; Ann has exactly one of her own
  assert.equal((await (await get(`/account/invite?code=${inv1}`)).json()).ok, false);
  const mine = await (await get("/account/invites", ann.session)).json();
  assert.equal(mine.invites.length, 1);
  assert.equal(mine.hasPassword, true);
  // a dotted / tagged copy of the same Gmail is the same account
  assert.equal((await (await post("/account/email/signup", { email: "a.n.n+2@gmail.com", password: "correct horse 1", invite: inv2 })).json()).error, "exists");
  // Ann's link brings in Bea (QQ), whose link in turn works once
  const bea = await (await signup("998877@qq.com", mine.invites[0].code)).json();
  assert.ok(bea.session, JSON.stringify(bea));
  assert.equal((await (await get("/account/invites", ann.session)).json()).invites[0].used, true);
  const again = await signup("1122@qq.com", mine.invites[0].code);
  assert.equal((await again.json()).error, "invite_used");
  const st = await (await admin("GET", "/state", bossTok)).json();
  const beaRow = st.recent.find((u: { email: string }) => u.email === "998877@qq.com");
  assert.equal(beaRow.invitedBy, "ann@gmail.com");
  assert.equal(st.recent.find((u: { email: string }) => u.email === "ann@gmail.com").invitedBy, "admin");
});

test("Sign in with LINUX DO: needs an invite when new, then comes straight back; trust level + skip-invite rules", async () => {
  const no = await linuxdo("ldnew");
  assert.equal(no.status, 403);
  assert.equal((await no.json()).error, "invite_needed");
  const inv = (await (await admin("POST", "/invites", bossTok, { count: 1 })).json()).invites[0].code;
  const ok = await linuxdo("ldnew", inv);
  assert.equal(ok.status, 200);
  const neo = await ok.json();
  assert.equal(neo.user.name, "Neo Fan");
  assert.equal(neo.user.email, "neo_fan@linux.do");
  assert.equal(neo.user.picture, "https://linux.do/user_avatar/linux.do/neo_fan/144/1.png");
  assert.equal((await (await get("/account/invites", neo.session)).json()).invites.length, 1, "passes one on too");
  const back = await linuxdo("ldnew");
  assert.equal(back.status, 200, "existing members need no invite");
  assert.equal((await back.json()).user.id, neo.user.id);
  await admin("PUT", "/settings", bossTok, { linuxdoNoInvite: true, linuxdoMinTrust: 1 });
  assert.equal((await (await linuxdo("ldlow")).json()).error, "linuxdo_trust");
  await admin("PUT", "/settings", bossTok, { linuxdoMinTrust: 0 });
  assert.equal((await linuxdo("ldlow")).status, 200, "skip-invite on: straight in");
  await admin("PUT", "/settings", bossTok, { linuxdoNoInvite: false });
  const st = await (await admin("GET", "/state", bossTok)).json();
  assert.equal(st.recent.find((u: { email: string }) => u.email === "neo_fan@linux.do").provider, "linuxdo");
});

test("sign in with password, lockout after 5 misses, forgot → code → new password signs out everywhere", async () => {
  const ok = await post("/account/email/signin", { email: "ANN@gmail.com", password: "correct horse 1" });
  assert.equal(ok.status, 200);
  const old = (await ok.json()).session;
  assert.equal((await post("/account/email/signin", { email: "ann@gmail.com", password: "nope nope 1" })).status, 401);
  assert.equal((await post("/account/email/signin", { email: "nobody@gmail.com", password: "nope nope 1" })).status, 401, "same answer for unknown emails");
  // forgot: same answer for unknown emails, real code for Ann
  assert.equal((await post("/account/email/forgot", { email: "nobody@gmail.com" })).status, 200);
  const before = inbox.length;
  assert.equal((await post("/account/email/forgot", { email: "ann@gmail.com" })).status, 200);
  await sleep(80);
  assert.equal(inbox.length, before + 1);
  assert.match(inbox.at(-1)!.subject, /Reset/);
  assert.equal((await (await post("/account/email/reset", { email: "ann@gmail.com", code: codeFor("ann@gmail.com"), password: "short" })).json()).error, "weak_password");
  const r = await post("/account/email/reset", { email: "ann@gmail.com", code: codeFor("ann@gmail.com"), password: "a brand new pass" });
  assert.equal(r.status, 200);
  assert.equal((await get("/account/me", old)).status, 401, "old sessions are gone");
  assert.equal((await post("/account/email/signin", { email: "ann@gmail.com", password: "correct horse 1" })).status, 401);
  assert.equal((await post("/account/email/signin", { email: "ann@gmail.com", password: "a brand new pass" })).status, 200);
  // change password while signed in
  const s = (await (await post("/account/email/signin", { email: "ann@gmail.com", password: "a brand new pass" })).json()).session;
  const ch = await fetch(`${BASE}/account/password`, { method: "PUT", headers: { "Content-Type": "application/json", Origin: O, Authorization: `Bearer ${s}` }, body: JSON.stringify({ current: "a brand new pass", password: "third pass here" }) });
  assert.equal(ch.status, 200);
  // lockout
  for (let i = 0; i < 5; i++) await post("/account/email/signin", { email: "998877@qq.com", password: "wrong wrong " + i });
  assert.equal((await (await post("/account/email/signin", { email: "998877@qq.com", password: "correct horse 1" })).json()).error, "locked");
});

test("admin: account limit stops sign-ups, settings save, invites turn off, +1 invite", async () => {
  const st = await (await admin("GET", "/state", bossTok)).json();
  const users = st.users;
  const s = await (await admin("PUT", "/settings", bossTok, { maxUsers: users, perUserInvites: 2 })).json();
  assert.equal(s.settings.maxUsers, users);
  assert.equal((await (await get("/account/config")).json()).full, true);
  const inv = (await (await admin("POST", "/invites", bossTok, { count: 1, uses: 5, days: 7 })).json()).invites[0].code;
  assert.equal((await (await post("/account/email/signup", { email: "carl@gmail.com", password: "correct horse 1", invite: inv })).json()).error, "full");
  await admin("PUT", "/settings", bossTok, { maxUsers: 0 });
  assert.equal((await (await admin("DELETE", `/invites/${inv}`, bossTok)).json()).ok, true);
  assert.equal((await (await post("/account/email/signup", { email: "carl@gmail.com", password: "correct horse 1", invite: inv })).json()).error, "invite_bad");
  const ann = st.recent.find((u: { email: string }) => u.email === "ann@gmail.com");
  assert.equal((await (await admin("POST", `/users/${ann.id}/invites`, bossTok, { n: 1 })).json()).granted, 1);
  // a non-admin can't use the admin API; the page itself loads
  const annTok = (await (await post("/account/email/signin", { email: "ann@gmail.com", password: "third pass here" })).json()).session;
  assert.equal((await admin("GET", "/state", annTok)).status, 403);
  const page = await fetch(`${BASE}/admin`);
  assert.match(await page.text(), /<title>Access · JXCode admin<\/title>/);
  // Google for everyone, invite-only off: open sign-ups
  await admin("PUT", "/settings", bossTok, { google: "everyone", inviteOnly: false });
  assert.equal((await google("rando")).status, 200);
  const open = await signup("dee@gmail.com", "");
  assert.equal(open.status, 200);
  assert.equal((await (await admin("PUT", "/settings", bossTok, { domains: "" })).json()).error, "domains");
});
