import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addAction, addAuthPages, addOutbox, addPage, addRole, addTestUser, activeFallbacks, accessLabel, authConnected, canOpenPage, clearOutbox, createNode, createProject,
  emailForms, emailsFor, emailsForForm, fillEmail, formEmailSettings, insertNode, removeRole, renameRole, setAuthConfigValue, setAuthEnabled, setFallback, setPageAccess,
  toggleProvider, updateAuth, updateEmail, validateProject, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { buildEmails, fill, handleFormEmail, rfc822, sendMail, type FormEmail, type MailConfig } from "../packages/compiler-react/server/mailer.ts";
import { demoAdapter } from "../packages/compiler-react/runtime/auth-core.ts";
import { membersProject } from "./fixtures/members.ts";

const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error").map((i) => i.message);
const warnings = (p: Project) => validateProject(p).filter((i) => i.level === "warning").map((i) => i.message);

// ---------------- core ----------------

test("turning sign-in on: OAuth-first defaults", () => {
  const p = setAuthEnabled(createProject("A"), true);
  assert.equal(p.auth!.enabled, true);
  assert.deepEqual(p.auth!.providers, ["google", "github", "microsoft"], "Apple is opt-in (it needs your own Apple setup)");
  assert.equal(p.auth!.fallback.magicLink, true);
  assert.equal(p.auth!.fallback.password, false, "passwords are opt-in fallbacks");
  assert.deepEqual(p.auth!.roles, ["member", "admin"]);
  const q = toggleProvider(toggleProvider(p, "discord", true), "google", false);
  assert.deepEqual(q.auth!.providers, ["github", "microsoft", "discord"], "keeps canonical order");
  assert.equal(setAuthEnabled(q, false).auth!.providers.length, 3, "turning off keeps settings");
});

test("fallbacks respect what the backend can do", () => {
  let p = setFallback(setFallback(setAuthEnabled(createProject("A"), true), "emailCode", true), "phone", true);
  assert.deepEqual(activeFallbacks(p.auth!), ["magicLink", "emailCode", "phone"]);
  p = updateAuth(p, { backend: "firebase" });
  assert.deepEqual(activeFallbacks(p.auth!), ["magicLink", "phone"], "Firebase has no email codes");
  assert.ok(warnings(addAuthPages(p).project).some((w) => /Firebase can't do email codes/.test(w)));
});

test("addAuthPages adds sign-in, reset + members-only account pages once", () => {
  const r = addAuthPages(createProject("A"));
  assert.deepEqual(r.added, ["Sign in", "Reset password", "Account"]);
  const a = r.project.auth!;
  assert.equal(a.signInRoute, "/sign-in");
  assert.equal(a.resetRoute, "/reset-password");
  const acct = r.project.pages.find((x) => x.route === "/account")!;
  assert.deepEqual(acct.access, { roles: [] });
  assert.equal(accessLabel(acct), "Signed-in members");
  assert.deepEqual(addAuthPages(r.project).added, [], "idempotent");
  assert.deepEqual(errors(r.project), []);
});

test("roles: slugs, rename cascades, remove falls back", () => {
  let p = membersProject();
  const add = addRole(p, "Content Editor");
  assert.equal(add.role, "content-editor");
  p = add.project;
  assert.equal(addRole(p, "content editor").role, "content-editor2");
  p = renameRole(p, "admin", "Owner");
  assert.ok(p.auth!.roles.includes("owner") && !p.auth!.roles.includes("admin"));
  assert.deepEqual(p.pages.find((x) => x.route === "/admin")!.access!.roles, ["owner"]);
  assert.equal(p.auth!.testUsers.find((u) => u.id === "u-ada")!.role, "owner");
  const rule = p.pages[0]!.root.children!.find((n) => n.id === "adm_only")!.visibleIf![0]!;
  assert.equal(rule.value, "owner", "Show-when rules follow the rename");
  const greet = p.logic.actions.find((a) => a.name === "Greet")!.steps[0]!;
  assert.equal(greet.kind === "if" && greet.rules[0]!.value, "owner", "if-step rules follow too");
  assert.deepEqual(errors(p), []);
  p = removeRole(p, "owner");
  assert.deepEqual(p.pages.find((x) => x.route === "/admin")!.access, { roles: [] }, "page stays members-only");
  assert.equal(p.auth!.testUsers.find((u) => u.id === "u-ada")!.role, "member");
  assert.equal(removeRole(setAuthEnabled(createProject("x"), true), "member").auth!.roles.length >= 1, true);
});

test("page access: who can open", () => {
  const p = membersProject();
  const admin = p.pages.find((x) => x.route === "/admin")!;
  assert.equal(canOpenPage(admin, null), false);
  assert.equal(canOpenPage(admin, { role: "member" }), false);
  assert.equal(canOpenPage(admin, { role: "admin" }), true);
  assert.equal(canOpenPage(p.pages[0]!, null), true);
  assert.equal(accessLabel(admin), "Only admin");
  assert.equal(setPageAccess(p, admin.id, undefined).pages.find((x) => x.id === admin.id)!.access, undefined);
});

test("test accounts + backend settings", () => {
  let p = setAuthEnabled(createProject("A"), true);
  const r = addTestUser(p, { name: "Grace Hopper", role: "admin" });
  p = r.project;
  assert.equal(p.auth!.testUsers.find((u) => u.id === r.id)!.role, "admin");
  assert.equal(authConnected(p).connected, false);
  assert.deepEqual(authConnected(p).missing, ["Project URL", "Anon public key"]);
  p = setAuthConfigValue(setAuthConfigValue(p, "url", " https://abc.supabase.co "), "anonKey", "eyJ");
  assert.equal(p.auth!.config.url, "https://abc.supabase.co");
  assert.equal(authConnected(p).connected, true);
  assert.equal(setAuthConfigValue(p, "url", "").auth!.config.url, undefined);
});

// ---------------- validation ----------------

test("validation: sign-in pieces need sign-in on", () => {
  let p = createProject("A");
  p = insertNode(p, p.pages[0]!.root.id, createNode("block.signIn", { id: "si" }));
  p = addAction(p, "Out", [{ kind: "signOut" }]).project;
  p = insertNode(p, p.pages[0]!.root.id, { ...createNode("element.text", { id: "t" }), visibleIf: [{ source: "user.signedIn", op: "isTrue" }] });
  const e = errors(p);
  assert.ok(e.some((m) => /Sign in needs sign-in turned on/.test(m)), e.join(" | "));
  assert.ok(e.some((m) => /Sign out needs sign-in turned on/.test(m)));
  assert.ok(warnings(p).some((m) => /user.signedIn" rules need sign-in/.test(m)));
  assert.deepEqual(errors(addAuthPages(p).project), [], "turning it on (with pages) clears them");
});

test("validation: auth settings", () => {
  const base = membersProject();
  assert.deepEqual(errors(base), []);
  const w = warnings(base);
  assert.ok(w.some((m) => /isn't connected to Supabase/.test(m)));
  const signIn = base.pages.find((x) => x.route === "/sign-in")!;
  assert.ok(errors(setPageAccess(base, signIn.id, { roles: [] })).some((m) => /sign-in page can't be members-only/.test(m)));
  assert.ok(errors(setPageAccess(base, base.pages[0]!.id, { roles: ["ghost"] })).some((m) => /"ghost", which isn't a role/.test(m)));
  assert.ok(errors(updateAuth(base, { providers: [], fallback: { password: false, magicLink: false, emailCode: false, phone: false } })).some((m) => /at least one way to sign in/.test(m)));
  assert.ok(errors(updateAuth(base, { defaultRole: "vip" })).some((m) => /"vip" role, which doesn't exist/.test(m)));
  assert.ok(errors(updateAuth(base, { afterSignIn: "/nope" })).some((m) => /After sign-in page/.test(m)));
  const fb = updateAuth(toggleProvider(base, "discord", true), { backend: "firebase" });
  assert.ok(warnings(fb).some((m) => /custom OIDC provider \("oidc.discord"/.test(m)));
  const badRule = insertNode(base, base.pages[0]!.root.id, { ...createNode("element.text", { id: "r2" }), visibleIf: [{ source: "user.role", op: "is", value: "wizard" }] });
  assert.ok(warnings(badRule).some((m) => /no "wizard" role/.test(m)));
  const offProvider = addAction(base, "X", [{ kind: "signIn", provider: "twitch" }]).project;
  assert.ok(warnings(offProvider).some((m) => /Twitch isn't switched on/.test(m)));
  const off = setAuthEnabled(base, false);
  assert.ok(errors(off).some((m) => /members-only, but sign-in is off/.test(m)));
  assert.ok(errors(off).some((m) => /navbar's user menu needs sign-in/.test(m)));
});

test("validation: form emails", () => {
  const p = membersProject();
  const form = (q: Project) => q.pages[0]!.root.children!.find((n) => n.id === "contact")!;
  const set = (patch: Record<string, unknown>) => ({ ...p, pages: p.pages.map((pg, i) => (i ? pg : { ...pg, root: { ...pg.root, children: pg.root.children!.map((n) => (n.id === "contact" ? { ...n, props: { ...n.props, ...patch } } : n)) } })) });
  assert.equal(form(p).type, "layout.form");
  assert.ok(errors(set({ notifyTo: "owner@club.example, nope" })).some((m) => /"nope" isn't an email address/.test(m)));
  assert.ok(errors(set({ autoReplyTo: "mail" })).some((m) => /"mail" field, which isn't in form "Contact"/.test(m)));
  assert.ok(warnings(set({ autoReplyTo: "message" })).some((m) => /should be an email input/.test(m)));
  assert.ok(warnings({ ...p, email: undefined }).some((m) => /pick a sender in Project settings/.test(m)));
  assert.ok(errors(updateEmail(p, { from: "not-an-email" })).some((m) => /isn't an email address/.test(m)));
});

// ---------------- email templates + outbox ----------------

test("form email templates", () => {
  const p = membersProject();
  const s = emailForms(p)[0]!;
  assert.equal(s.form, "Contact");
  assert.deepEqual(s.notifyTo, ["owner@club.example", "team@club.example"]);
  assert.deepEqual(s.labels, { name: "Your name", email: "Email", message: "Message" });
  const values = { name: "Ada", email: "ada@example.com", message: "Hi!\nSecond line", company_website: "" };
  assert.equal(fillEmail("Thanks {name}, re: {form}", s, values), "Thanks Ada, re: Contact");
  assert.equal(fillEmail("{fields}", s, values), "Your name: Ada\nEmail: ada@example.com\nMessage: Hi!\nSecond line");
  assert.equal(fillEmail("{field.email} / {missing}", s, values), "ada@example.com / ");
  const mails = emailsFor(s, values, "2026-11-04T10:00:00.000Z");
  assert.equal(mails.length, 3);
  assert.deepEqual(mails.map((m) => [m.kind, m.to]), [["notify", "owner@club.example"], ["notify", "team@club.example"], ["autoReply", "ada@example.com"]]);
  assert.equal(mails[0]!.subject, "New Contact entry");
  assert.equal(mails[2]!.subject, "Thanks Ada!");
  assert.equal(emailsFor(s, { ...values, email: "bad" }).length, 2, "no auto-reply to a bad address");
  assert.equal(emailsForForm(p, "Contact", values).length, 3);
  assert.equal(emailsForForm(p, "Nope", values).length, 0);
});

test("outbox keeps newest first, caps, clears per form", () => {
  let p = createProject("A");
  const mk = (form: string, n: number) => Array.from({ length: n }, (_, i) => ({ at: "", form, kind: "notify" as const, to: `x${i}@a.co`, subject: `s${i}`, body: "" }));
  p = addOutbox(p, mk("A", 2));
  p = addOutbox(p, mk("B", 1));
  assert.deepEqual(p.data.outbox!.map((m) => `${m.form}${m.subject}`), ["Bs0", "As1", "As0"]);
  assert.equal(clearOutbox(p, "A").data.outbox!.length, 1);
  assert.equal(addOutbox(p, mk("C", 400)).data.outbox!.length, 300);
});

// ---------------- server mailer ----------------

const FORM: FormEmail = { notifyTo: ["owner@club.example"], notifySubject: "New {form}\r\nBcc: evil@x.com", notifyBody: "{fields}", autoReply: true, autoReplyTo: "email", autoReplySubject: "Thanks {name}", autoReplyBody: "Hi {name}", labels: { name: "Name", email: "Email" } };
const CFG: MailConfig = { provider: "gmail", from: "hello@club.example", fromName: "Members Club" };

test("mailer builds the same emails as the studio, safely", () => {
  const values = { name: "Ada", email: "ada@example.com" };
  assert.equal(fill("{name} {form} {fields}", "Contact", FORM.labels, values), fillEmail("{name} {form} {fields}", { form: "Contact", labels: FORM.labels }, values));
  const mails = buildEmails("Contact", FORM, values);
  assert.equal(mails.length, 2);
  assert.equal(mails[0]!.subject, "New Contact Bcc: evil@x.com", "no header injection through subjects");
  assert.equal(mails[0]!.replyTo, "ada@example.com", "notifications reply straight to the sender");
  assert.equal(buildEmails("Contact", FORM, { name: "x", email: "a@b.c\r\nBcc: z@z.z" }).length, 1, "no auto-reply to injected addresses");
  const raw = rfc822(CFG, mails[1]!);
  assert.match(raw, /^From: "Members Club" <hello@club.example>\r\nTo: ada@example.com\r\nSubject: =\?UTF-8\?B\?/);
});

function fakeFetch(answers: Record<string, unknown> = {}) {
  const calls: { url: string; init: { method?: string; headers?: Record<string, string>; body?: string } }[] = [];
  const f = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    calls.push({ url, init });
    const hit = Object.entries(answers).find(([k]) => url.includes(k));
    const body = hit ? hit[1] : {};
    const status = typeof body === "number" ? body : 200;
    return { ok: status < 400, status, text: async () => (typeof body === "number" ? "nope" : JSON.stringify(body)), json: async () => body };
  };
  return { f, calls };
}

test("Gmail (OAuth): refreshes a token then sends the raw message", async () => {
  const { f, calls } = fakeFetch({ "oauth2.googleapis.com": { access_token: "tok-g" } });
  await sendMail(CFG, { to: "ada@example.com", subject: "Hello ✓", text: "Body" }, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "sec", GOOGLE_REFRESH_TOKEN: "ref" }, f);
  assert.equal(calls.length, 2);
  assert.match(calls[0]!.init.body!, /grant_type=refresh_token/);
  assert.match(calls[0]!.init.body!, /refresh_token=ref/);
  assert.equal(calls[1]!.url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(calls[1]!.init.headers!.Authorization, "Bearer tok-g");
  const raw = JSON.parse(calls[1]!.init.body!).raw as string;
  const decoded = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  assert.match(decoded, /To: ada@example.com/);
  assert.match(decoded, new RegExp(`Subject: =\\?UTF-8\\?B\\?${Buffer.from("Hello ✓").toString("base64").replace(/[+]/g, "\\+")}`));
});

test("Outlook (OAuth) + API-key fallbacks send the right payloads", async () => {
  const env = { MS_CLIENT_ID: "id", MS_CLIENT_SECRET: "s", MS_REFRESH_TOKEN: "r", RESEND_API_KEY: "re_1", SENDGRID_API_KEY: "SG.1", POSTMARK_SERVER_TOKEN: "pm", MAILGUN_API_KEY: "key-1", MAILGUN_DOMAIN: "mg.club.example", MAILGUN_REGION: "eu" };
  const mail = { to: "ada@example.com", subject: "S", text: "T", replyTo: "r@x.co" };
  const o = fakeFetch({ "login.microsoftonline.com": { access_token: "tok-m" } });
  await sendMail({ ...CFG, provider: "outlook" }, mail, env, o.f);
  assert.equal(o.calls[0]!.url, "https://login.microsoftonline.com/common/oauth2/v2.0/token");
  assert.match(o.calls[0]!.init.body!, /Mail\.Send/);
  const graph = JSON.parse(o.calls[1]!.init.body!);
  assert.equal(graph.message.toRecipients[0].emailAddress.address, "ada@example.com");
  assert.equal(graph.message.replyTo[0].emailAddress.address, "r@x.co");
  const r = fakeFetch();
  await sendMail({ ...CFG, provider: "resend" }, mail, env, r.f);
  assert.equal(r.calls[0]!.init.headers!.Authorization, "Bearer re_1");
  assert.deepEqual(JSON.parse(r.calls[0]!.init.body!).to, ["ada@example.com"]);
  const sg = fakeFetch();
  await sendMail({ ...CFG, provider: "sendgrid" }, mail, env, sg.f);
  assert.equal(JSON.parse(sg.calls[0]!.init.body!).personalizations[0].to[0].email, "ada@example.com");
  const pm = fakeFetch();
  await sendMail({ ...CFG, provider: "postmark" }, mail, env, pm.f);
  assert.equal(pm.calls[0]!.init.headers!["X-Postmark-Server-Token"], "pm");
  const mg = fakeFetch();
  await sendMail({ ...CFG, provider: "mailgun" }, mail, env, mg.f);
  assert.equal(mg.calls[0]!.url, "https://api.eu.mailgun.net/v3/mg.club.example/messages");
  assert.equal(mg.calls[0]!.init.headers!.Authorization, `Basic ${Buffer.from("api:key-1").toString("base64")}`);
  assert.match(mg.calls[0]!.init.body!, /h%3AReply-To=r%40x.co/);
  await assert.rejects(sendMail({ ...CFG, provider: "resend" }, mail, {}, r.f), /Missing env var RESEND_API_KEY/);
});

test("api/form-email handler", async () => {
  const forms = { Contact: FORM };
  const env = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" };
  const req = (body: unknown, method = "POST") => new Request("https://club.example/api/form-email", { method, ...(method === "POST" ? { body: JSON.stringify(body) } : {}) });
  const ok = fakeFetch({ "oauth2.googleapis.com": { access_token: "t" } });
  assert.equal((await handleFormEmail(req(null, "GET"), forms, CFG, env, ok.f)).status, 405);
  assert.equal((await handleFormEmail(req({ form: "Nope", values: {} }), forms, CFG, env, ok.f)).status, 404);
  const trap = await handleFormEmail(req({ form: "Contact", values: { company_website: "spam.biz" } }), forms, CFG, env, ok.f);
  assert.deepEqual(await trap.json(), { ok: true, sent: 0 });
  const res = await handleFormEmail(req({ form: "Contact", values: { name: "Ada", email: "ada@example.com" } }), forms, CFG, env, ok.f);
  assert.deepEqual(await res.json(), { ok: true, sent: 2 });
  const bad = fakeFetch({ "oauth2.googleapis.com": 401 });
  const origErr = console.error; console.error = () => {};
  const failed = await handleFormEmail(req({ form: "Contact", values: { name: "Ada", email: "ada@example.com" } }), forms, CFG, env, bad.f);
  console.error = origErr;
  assert.equal(failed.status, 502);
});

// ---------------- demo sign-in backend ----------------

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage;
}

test("demo backend: accounts, passwords, codes, reset, persistence", async () => {
  const storage = memoryStorage();
  const a = demoAdapter({ users: [{ id: "u-ada", name: "Ada", email: "ada@example.com", role: "admin" }], defaultRole: "member", storage });
  assert.equal(a.peek!(), null);
  const seen: (string | null)[] = [];
  a.onChange((u) => seen.push(u?.email ?? null));
  const ada = await a.signInWithPassword("ada@example.com", "anything");
  assert.equal(ada.role, "admin");
  await a.signOut();
  await assert.rejects(a.signUp("ada@example.com", "longenough", "Ada 2"), /already registered/);
  await assert.rejects(a.signUp("new@example.com", "short", "N"), /at least 8/);
  const n = await a.signUp("new@example.com", "longenough", "Newbie");
  assert.ok(n !== "confirm" && n.role === "member" && n.name === "Newbie");
  await a.signOut();
  await assert.rejects(a.signInWithPassword("new@example.com", "wrong"), /Invalid login/);
  assert.equal((await a.signInWithPassword("new@example.com", "longenough")).email, "new@example.com");
  await a.signOut();
  await a.sendEmailCode("code@example.com");
  await assert.rejects(a.verifyEmailCode("code@example.com", "000000"), /Invalid code/);
  const c = await a.verifyEmailCode("code@example.com", a.lastCode() || "x");
  assert.equal(c.email, "code@example.com");
  assert.equal(c.provider, "email");
  await a.signOut();
  await a.sendPhoneCode("+1 555 123 4567");
  const ph = await a.verifyPhoneCode("+1 555 123 4567", a.lastCode());
  assert.equal(ph.provider, "phone");
  await a.signOut();
  await a.sendPasswordReset("new@example.com", "/reset");
  a.openRecovery("new@example.com");
  assert.equal(a.isRecovery(), true);
  await a.completePasswordReset("brandnewpass");
  assert.equal(a.isRecovery(), false);
  assert.equal((await a.signInWithPassword("new@example.com", "brandnewpass")).name, "Newbie");
  const u = await a.updateProfile({ name: "Renamed" });
  assert.equal(u.name, "Renamed");
  const again = demoAdapter({ users: [], defaultRole: "member", storage });
  assert.equal(again.peek!()?.name, "Renamed", "session + accounts survive a reload");
  await again.deleteAccount();
  assert.equal(again.peek!(), null);
  assert.ok(seen.includes("ada@example.com") && seen.includes(null));
});

// ---------------- compiler ----------------

test("export: demo sign-in, gated routes, member rules, steps, navbar menu", () => {
  const out = compileReact(membersProject());
  const f = out.files;
  const app = f["src/App.tsx"]!;
  assert.match(app, /import \{ AuthProvider, RequireAuth, type AuthSettings \} from "\.\/runtime\/auth";/);
  assert.match(app, /const AccountMembers = \(\) => <RequireAuth><AccountPage \/><\/RequireAuth>;/);
  assert.match(app, /const AdminMembers = \(\) => <RequireAuth roles=\{\["admin"\]\}><AdminPage \/><\/RequireAuth>;/);
  assert.match(app, /"\/admin": \{ component: AdminMembers/);
  assert.match(app, /<AuthProvider adapter=\{adapter\} settings=\{AUTH\} navigate=\{navigate\}>/);
  assert.match(app, /"emailCode": true/);
  assert.match(f["src/auth/backend.ts"]!, /demoAdapter\(\{/);
  assert.match(f["src/auth/backend.ts"]!, /"email": "ada@example.com"/);
  assert.ok(f["src/runtime/auth.tsx"] && f["src/runtime/auth-core.ts"] && f["src/vite-env.d.ts"]);
  assert.equal(f["src/auth/supabase.ts"], undefined);
  const home = Object.entries(f).find(([k, v]) => k.startsWith("src/pages/") && v.includes("Welcome back, member"))![1];
  assert.match(home, /const \{ user \} = useAuth\(\);/);
  assert.match(home, /<When rules=\{\[\{"source":"user.signedIn","op":"isTrue"\}\]\} user=\{user\}>/);
  assert.match(home, /account=\{<UserMenu \/>\}/);
  assert.match(home, /notify="\/api\/form-email"/);
  assert.doesNotMatch(home, /owner@club\.example/, "recipients never reach the browser");
  const acts = f["src/logic/actions.ts"]!;
  assert.match(acts, /import \{ useAuth \} from "\.\.\/runtime\/auth";/);
  assert.match(acts, /const auth = useAuth\(\);/);
  assert.match(acts, /await auth\.signInWith\("google"\);/);
  assert.match(acts, /await auth\.signOut\(\);/);
  assert.match(acts, /auth\.requireSignIn\(\);/);
  assert.match(acts, /user: userScope\(auth\.getUser\(\)\)/);
  const pkg = JSON.parse(f["package.json"]!);
  assert.equal(pkg.dependencies["@supabase/supabase-js"], undefined, "demo needs no SDK");
  assert.equal(pkg.scripts["email:connect"], "node scripts/email-connect.mjs");
  assert.ok(pkg.devDependencies["@types/node"]);
  assert.match(f["src/styles/app.css"]!, /\.auth-btn/);
  assert.match(f[".env.example"]!, /VITE_SUPABASE_URL=/);
  assert.match(f[".env.example"]!, /GOOGLE_REFRESH_TOKEN=/);
  assert.match(f["README.md"]!, /## Sign-in/);
  assert.match(f["README.md"]!, /## Form emails/);
});

test("export: form email function + settings stay server-side", () => {
  const f = compileReact(membersProject()).files;
  assert.match(f["api/form-email.ts"]!, /export async function POST\(request: Request\)/);
  assert.match(f["api/_forms.ts"]!, /"owner@club.example"/);
  assert.match(f["api/_forms.ts"]!, /"provider": "gmail"/);
  assert.match(f["api/_mailer.ts"]!, /export async function handleFormEmail/);
  assert.match(f["netlify/functions/form-email.ts"]!, /path: "\/api\/form-email"/);
  assert.match(f["scripts/email-connect.mjs"]!, /process\.argv\[2\] \|\| "gmail"/);
  const smtp = compileReact(updateEmail(membersProject(), { provider: "smtp" })).files;
  const pkg = JSON.parse(smtp["package.json"]!);
  assert.ok(pkg.dependencies.nodemailer && pkg.devDependencies["@types/nodemailer"]);
  assert.equal(smtp["scripts/email-connect.mjs"], undefined, "no OAuth script for SMTP");
  assert.match(smtp[".env.example"]!, /SMTP_HOST=/);
});

test("export: real backends when connected", () => {
  let p = setAuthConfigValue(setAuthConfigValue(membersProject(), "url", "https://abc.supabase.co"), "anonKey", "eyJpub");
  let f = compileReact(p).files;
  assert.match(f["src/auth/backend.ts"]!, /import \{ supabaseAdapter \} from "\.\/supabase";/);
  assert.match(f["src/auth/backend.ts"]!, /url: import\.meta\.env\.VITE_SUPABASE_URL \|\| "https:\/\/abc\.supabase\.co"/);
  assert.match(f["src/auth/supabase.ts"]!, /from "\.\.\/runtime\/auth-core"/);
  assert.match(f["src/auth/supabase.ts"]!, /microsoft: "azure"/);
  assert.equal(JSON.parse(f["package.json"]!).dependencies["@supabase/supabase-js"], "^2.45.0");
  p = updateAuth(membersProject(), { backend: "firebase", config: { apiKey: "AIza", authDomain: "club.firebaseapp.com", projectId: "club", appId: "1:2:web:3" } });
  f = compileReact(p).files;
  assert.match(f["src/auth/backend.ts"]!, /firebaseAdapter\(\{/);
  assert.match(f["src/auth/firebase.ts"]!, /new OAuthProvider\("apple\.com"\)/);
  assert.equal(JSON.parse(f["package.json"]!).dependencies.firebase, "^11.0.0");
  assert.match(f["src/App.tsx"]!, /"emailCode": false/, "Firebase: email codes switched off");
});

test("export without sign-in is unchanged", () => {
  const f = compileReact(createProject("Plain")).files;
  assert.equal(f["src/runtime/auth.tsx"], undefined);
  assert.equal(f["src/auth/backend.ts"], undefined);
  assert.equal(f[".env.example"], undefined);
  assert.doesNotMatch(f["src/App.tsx"]!, /Auth/);
  assert.doesNotMatch(f["src/styles/app.css"]!, /\.auth-btn/);
});
