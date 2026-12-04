import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { lintSwift, signatures } from "./swift-lint.ts";
import { membersProject } from "./fixtures/members.ts";

/* v1.1f-2: native sign-in in the shared engine (no SDKs): demo, Supabase + Firebase over HTTPS, Wren Sign-in. */
type Call = { m: string; u: string; h: Record<string, string>; b: string | null };
function boot(auth: object, net: (c: Call) => [number, unknown], back = "") {
  const went: string[] = [], toasts: string[] = [], calls: Call[] = [], opened: string[] = [], saved: Record<string, string> = {};
  const host = {
    go: (r: string) => went.push(r), back: () => {}, toast: (m: string) => toasts.push(m), openUrl: () => {}, copy: () => {},
    fetch: (m: string, u: string, h: string, b: string | null, done: (s: number, t: string) => void) => { const c = { m, u, h: JSON.parse(h), b }; calls.push(c); const [s, d] = net(c); Promise.resolve().then(() => done(s, JSON.stringify(d))); },
    timer: (_ms: number, done: () => void) => Promise.resolve().then(done), save: (k: string, v: string) => { saved[k] = v; }, load: (k: string) => saved[k] ?? null, changed: () => {}, modal: () => {}, log: () => {},
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"), random: (n: number) => randomBytes(n).toString("hex"),
    checkout: (url: string, _s: string, done: (u: string) => void) => { opened.push(url); Promise.resolve().then(() => done(typeof back === "function" ? (back as (u: string) => string)(url) : back)); },
  };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(WREN_LOGIC_JS, ctx);
  const bundle = { state: [], actions: [{ id: "out", name: "Out", steps: [{ kind: "signOut" }] }], data: {}, apiUrl: "https://site.test", open: {}, persistKey: "m:state", scheme: "myapp", auth };
  const e = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { auth(op: string, a: string, done: (e: string, r: string) => void): void; userJson(): string; authInfo(): string; remember(r: string): void; run(id: string): Promise<void>; formula(s: string): string };
  const call = (op: string, ...args: string[]) => new Promise<[string, string]>((r) => e.auth(op, JSON.stringify(args), (er, res) => r([er, res])));
  return { e, call, went, toasts, calls, opened, saved, user: () => JSON.parse(e.userJson()) };
}
const base = { users: [{ id: "u1", name: "Ada Lovelace", email: "ada@test.dev", role: "admin" }], defaultRole: "member", providers: ["google", "github"], methods: { password: true, magicLink: true, emailCode: true, phone: false }, allowSignUp: true, signInRoute: "/sign-in", afterSignIn: "/dashboard", afterSignOut: "/", resetRoute: "/reset" };

test("demo: test accounts sign in, sign up, codes show on screen, sign out lands home", async () => {
  const s = boot({ ...base, backend: "demo", config: {} }, () => [404, {}]);
  assert.deepEqual(await s.call("password", "nobody@test.dev", "x"), ["That email and password don't match.", ""]);
  assert.deepEqual(await s.call("password", "ada@test.dev", "anything"), ["", ""]);
  assert.equal(s.user().role, "admin");
  assert.deepEqual(s.went, ["/dashboard"]);
  assert.equal(s.e.formula("user.name"), JSON.stringify("Ada Lovelace"), "formulas see the member");
  await s.e.run("out");
  assert.equal(s.user(), null);
  const [, msg] = await s.call("sendCode", "new@test.dev");
  const code = /Demo code: (\d{6})/.exec(msg)![1]!;
  assert.deepEqual(await s.call("verifyCode", "new@test.dev", code), ["", ""]);
  assert.equal(s.user().email, "new@test.dev");
  assert.equal(JSON.parse(s.e.authInfo()).demo, true);
});

test("Supabase: password sign-in, kept session, sign-up needing confirmation, reset + recovery link", async () => {
  const sb = { ...base, backend: "supabase", config: { url: "https://abc.supabase.co", anonKey: "anon" } };
  const userRow = { id: "sb1", email: "ada@test.dev", user_metadata: { name: "Ada" }, app_metadata: { role: "editor", provider: "email" } };
  const net = (c: Call): [number, unknown] => {
    if (c.u.includes("grant_type=password")) return JSON.parse(c.b!).password === "right" ? [200, { access_token: "AT", refresh_token: "RT", expires_in: 3600, user: userRow }] : [400, { error_description: "Invalid login credentials" }];
    if (c.u.includes("/auth/v1/signup")) return [200, { id: "new" }];
    if (c.u.includes("/auth/v1/recover")) return [200, {}];
    if (c.u.endsWith("/auth/v1/user") && c.m === "GET") return [200, userRow];
    if (c.u.endsWith("/auth/v1/user") && c.m === "PUT") return [200, { ...userRow, user_metadata: { name: JSON.parse(c.b!).data?.name ?? "Ada" } }];
    if (c.u.includes("/auth/v1/logout")) return [204, {}];
    return [404, {}];
  };
  const s = boot(sb, net);
  assert.deepEqual(await s.call("password", "ada@test.dev", "wrong"), ["That email and password don't match.", ""]);
  assert.deepEqual(await s.call("password", "ada@test.dev", "right"), ["", ""]);
  const pw = s.calls.find((c) => c.u.includes("grant_type=password"))!;
  assert.equal(pw.u, "https://abc.supabase.co/auth/v1/token?grant_type=password");
  assert.equal(pw.h.apikey, "anon");
  assert.equal(s.user().role, "editor", "role from app_metadata");
  assert.ok(Object.keys(s.saved).some((k) => k.endsWith(":auth") && s.saved[k]!.includes("RT")), "session kept on the device");
  assert.deepEqual(await s.call("updateName", "Ada L."), ["", ""]);
  assert.equal(s.calls.at(-1)!.h.Authorization, "Bearer AT");
  assert.equal(s.user().name, "Ada L.");
  await s.e.run("out");
  assert.ok(s.calls.some((c) => c.u.endsWith("/auth/v1/logout")));
  assert.deepEqual(await s.call("signUp", "new@test.dev", "secret1", "New"), ["", "confirm"]);
  assert.match(s.calls.find((c) => c.u.includes("/signup"))!.u, /redirect_to=myapp%3A%2F%2Fauth/);
  const [, sent] = await s.call("reset", "ada@test.dev");
  assert.match(sent, /reset link is on its way/);
  const [err, how] = await s.call("openUrl", "myapp://auth#access_token=AT2&refresh_token=RT2&expires_in=3600&type=recovery");
  assert.equal(err, "");
  assert.equal(how, "recovery");
  assert.ok(s.went.includes("/reset"), "recovery opens the reset page");
  assert.equal(JSON.parse(s.e.authInfo()).recovery, true);
});

test("Supabase OAuth: PKCE in the secure browser, code swapped for a session", async () => {
  const sb = { ...base, providers: ["github"], backend: "supabase", config: { url: "https://abc.supabase.co", anonKey: "anon" } };
  const s = boot(sb, (c) => (c.u.includes("grant_type=pkce") ? [200, { access_token: "AT", refresh_token: "RT", expires_in: 3600, user: { id: "g", email: "g@test.dev", user_metadata: { full_name: "Grace" }, app_metadata: { provider: "github" } } }] : [404, {}]), "myapp://auth?code=CODE123");
  assert.deepEqual(await s.call("provider", "github"), ["", ""]);
  const url = new URL(s.opened[0]!);
  assert.equal(url.pathname, "/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "github");
  assert.equal(url.searchParams.get("code_challenge_method"), "s256");
  const ex = JSON.parse(s.calls.find((c) => c.u.includes("grant_type=pkce"))!.b!);
  assert.equal(ex.auth_code, "CODE123");
  const challenge = createHash("sha256").update(ex.code_verifier).digest("base64url");
  assert.equal(url.searchParams.get("code_challenge"), challenge, "S256 challenge matches the verifier");
  assert.equal(s.user().name, "Grace");
  assert.deepEqual(s.went, ["/dashboard"]);
});

test("Wren Sign-in (Google → Supabase id_token) with state + nonce checks", async () => {
  const sb = { ...base, backend: "supabase", config: { url: "https://abc.supabase.co", anonKey: "anon" }, broker: { connectUrl: "https://wren.osian.tech", routes: { google: "idtoken" } } };
  let st = "";
  const s = boot(sb, (c) => (c.u.includes("grant_type=id_token") ? [200, { access_token: "AT", refresh_token: "RT", expires_in: 3600, user: { id: "w", email: "w@test.dev", user_metadata: { name: "W" }, app_metadata: {} } }] : [404, {}]),
    ((u: string) => { st = new URL(u).searchParams.get("state")!; return `myapp://wren-signin#state=${st}&id_token=IDT&identity=ID&email=w@test.dev`; }) as unknown as string);
  assert.deepEqual(await s.call("provider", "google"), ["", ""]);
  const start = new URL(s.opened[0]!);
  assert.equal(start.origin + start.pathname, "https://wren.osian.tech/signin/start");
  assert.equal(start.searchParams.get("app"), "myapp");
  assert.equal(start.searchParams.get("origin"), "https://site.test");
  const body = JSON.parse(s.calls.find((c) => c.u.includes("grant_type=id_token"))!.b!);
  assert.equal(body.id_token, "IDT");
  assert.equal(createHash("sha256").update(body.nonce).digest("hex"), start.searchParams.get("nonce"), "raw nonce stays on the phone, hash went out");
  assert.equal(s.user().email, "w@test.dev");
});

test("Firebase: password sign-in reads the role claim; members-only gate remembers to stay", async () => {
  const claims = Buffer.from(JSON.stringify({ user_id: "f1", email: "ada@test.dev", role: "admin" })).toString("base64url");
  const fbr = { ...base, backend: "firebase", config: { apiKey: "KEY" } };
  const s = boot(fbr, (c) => (c.u.includes("accounts:signInWithPassword") ? [200, { idToken: `h.${claims}.s`, refreshToken: "R", expiresIn: "3600", localId: "f1", email: "ada@test.dev", displayName: "Ada" }] : [404, {}]));
  s.e.remember(".");
  assert.deepEqual(await s.call("password", "ada@test.dev", "pw"), ["", ""]);
  assert.match(s.calls[0]!.u, /identitytoolkit\.googleapis\.com\/v1\/accounts:signInWithPassword\?key=KEY/);
  assert.equal(s.user().role, "admin");
  assert.deepEqual(s.went, [], "stayed on the members-only screen");
});

test("iOS output: sign-in screens are native, gated pages use WGate, the URL scheme is registered", () => {
  const p = membersProject();
  const r = compileSwiftUI(p, undefined, { apiUrl: "https://site.test" });
  const all = Object.entries(r.files).filter(([k]) => k.startsWith("App/Screens/")).map(([, v]) => v).join("\n");
  assert.match(all, /WSignIn\(title: /);
  assert.doesNotMatch(all, /WFallback\(what: "(Sign in|Account|Reset password|User menu)"/);
  if (p.pages.some((pg) => pg.access)) assert.match(r.files["App/Router.swift"]!, /WGate\(roles: \[/);
  assert.match(r.files["Info.plist"]!, /<key>CFBundleURLSchemes<\/key>/);
  assert.match(Object.entries(r.files).find(([k]) => k.endsWith("project.pbxproj"))![1], /INFOPLIST_FILE = Info\.plist;/);
  assert.match(Object.entries(r.files).find(([k]) => /App\/\w+App\.swift$/.test(k))![1], /\.onOpenURL \{ app\.openURL\(\$0\) \}/);
  const bundle = JSON.parse(r.files["App/wren-bundle.json"]!);
  assert.ok(bundle.auth, "auth settings shipped");
  assert.ok(!JSON.stringify(bundle.auth).includes("service_role"), "no secrets");
  assert.deepEqual(lintSwift(r.files, signatures(SWIFT_RUNTIME)), []);
});
