/**
 * v2.8a: who gets into Wren. Email + password accounts (only the allowed mail domains, qq.com + gmail.com by
 * default), a 6-digit code to prove the address, password reset by code, invite-only mode, a cap on the number of
 * accounts, and Google sign-in limited to the admins while the invite batches run.
 *
 * Invites: admins make links (any number of uses, optional expiry); everyone who joined through an invite gets
 * `perUserInvites` (1) links of their own to pass on. Every account remembers who invited it.
 */
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import type { Accounts, User } from "./accounts.ts";
import type { SendMail } from "./mailer.ts";

export interface AccessSettings {
  /** New accounts need an invite. */
  inviteOnly: boolean;
  /** Most accounts this server will hold (0 = no limit). */
  maxUsers: number;
  /** Links every invited person gets to pass on. */
  perUserInvites: number;
  /** Who may use Sign in with Google. */
  google: "admins" | "everyone";
  /** Email sign-up switched on at all. */
  emailSignup: boolean;
  /** Mail domains that can sign up with a password. */
  domains: string[];
  /** Sign in with LINUX DO (needs the LINUX DO Connect app in .env or on the Sign-in apps page). */
  linuxdo: boolean;
  /** Lowest LINUX DO trust level (0-4) that can make an account. */
  linuxdoMinTrust: number;
  /** LINUX DO members skip the invite (the account limit still applies). */
  linuxdoNoInvite: boolean;
}
export interface Invite { code: string; by: string; byEmail: string; maxUses: number; uses: number; expires: number; note: string; created: number; disabled: boolean }
export class AccessError extends Error { status: number; code: string; constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; } }

const DEFAULTS: AccessSettings = { inviteOnly: true, maxUsers: 200, perUserInvites: 1, google: "admins", emailSignup: true, domains: ["qq.com", "gmail.com"], linuxdo: true, linuxdoMinTrust: 0, linuxdoNoInvite: false };
const CODE_TTL = 15 * 60_000, RESEND_MS = 60_000, MAX_TRIES = 5, LOCK_AFTER = 5, LOCK_MS = 15 * 60_000;
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
const scrypt = (pw: string, salt: Buffer) => new Promise<Buffer>((res, rej) => scryptCb(pw.normalize("NFKC"), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
export async function hashPassword(pw: string): Promise<string> { const salt = randomBytes(16); return `s1$${salt.toString("base64url")}$${(await scrypt(pw, salt)).toString("base64url")}`; }
export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [v, salt, hash] = stored.split("$");
  if (v !== "s1" || !salt || !hash) return false;
  const got = await scrypt(pw, Buffer.from(salt, "base64url")), want = Buffer.from(hash, "base64url");
  return got.length === want.length && timingSafeEqual(got, want);
}

const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
/** One address = one account: Gmail ignores dots and +tags, QQ ignores +tags. */
export function canonicalEmail(raw: string): { email: string; canon: string; domain: string } | null {
  const email = String(raw ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return null;
  let [local, domain] = email.split("@") as [string, string];
  if (domain === "googlemail.com") domain = "gmail.com";
  local = local.replace(/\+.*$/, "");
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  if (!local) return null;
  return { email, canon: `${local}@${domain}`, domain };
}
export function passwordProblem(pw: string, email = ""): string | null {
  if (typeof pw !== "string" || pw.length < 8) return "Use at least 8 characters for your password";
  if (pw.length > 128) return "That password is too long (128 characters at most)";
  if (/^(.)\1+$/.test(pw) || /^(?:12345678|123456789|1234567890|password|qwerty123|11111111|88888888|abc12345)$/i.test(pw)) return "That password is too easy to guess";
  if (email && pw.toLowerCase() === email.toLowerCase()) return "Don't use your email as the password";
  return null;
}
const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const inviteCode = () => `WREN-${Array.from({ length: 4 }, () => ALPH[randomInt(ALPH.length)]).join("")}-${Array.from({ length: 4 }, () => ALPH[randomInt(ALPH.length)]).join("")}`;
export const normalizeInvite = (s: unknown) => String(s ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

export interface AccessOptions { accounts: Accounts; publicUrl: string; send: SendMail | null; admins: () => string[]; log?: (...a: unknown[]) => void; now?: () => number; linuxdoReady?: () => boolean }
export interface LinuxDoUser { id?: unknown; username?: unknown; name?: unknown; avatar_template?: unknown; active?: unknown; trust_level?: unknown; silenced?: unknown }

export function createAccess(o: AccessOptions) {
  const db = o.accounts.db, now = o.now ?? Date.now, log = o.log ?? (() => {});
  db.exec(`
    CREATE TABLE IF NOT EXISTS access_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS passwords (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, hash TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS email_codes (canon TEXT NOT NULL, purpose TEXT NOT NULL, email TEXT NOT NULL, code TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL, PRIMARY KEY (canon, purpose));
    CREATE TABLE IF NOT EXISTS login_fails (canon TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, by TEXT NOT NULL, max_uses INTEGER NOT NULL, uses INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, disabled INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS invites_by ON invites(by);
    CREATE TABLE IF NOT EXISTS invited (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);
  `);
  const settings = (): AccessSettings => {
    const out: Record<string, unknown> = { ...DEFAULTS };
    for (const r of db.prepare("SELECT k, v FROM access_settings").all()) { try { out[String(r.k)] = JSON.parse(String(r.v)); } catch { /* keep default */ } }
    return out as unknown as AccessSettings;
  };
  const isAdmin = (email: string) => o.admins().includes(email.trim().toLowerCase());
  const userCount = () => Number(db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n ?? 0);
  const full = () => { const m = settings().maxUsers; return m > 0 && userCount() >= m; };
  const emailUser = (canon: string) => db.prepare("SELECT * FROM users WHERE provider = 'email' AND subject = ?").get(canon);
  const inviteRow = (code: string) => db.prepare("SELECT * FROM invites WHERE code = ?").get(code);
  const toInvite = (r: Record<string, unknown>): Invite => {
    const by = String(r.by);
    const byEmail = by === "admin" ? "admin" : String(db.prepare("SELECT email FROM users WHERE id = ?").get(by)?.email ?? "");
    return { code: String(r.code), by, byEmail, maxUses: Number(r.max_uses), uses: Number(r.uses), expires: Number(r.expires), note: String(r.note), created: Number(r.created), disabled: Number(r.disabled) === 1 };
  };
  const link = (code: string) => `${o.publicUrl.replace(/\/+$/, "")}/?invite=${encodeURIComponent(code)}`;
  /** Is this invite usable right now? (Throws the reason if not.) */
  const checkInvite = (raw: unknown): string => {
    const code = normalizeInvite(raw);
    if (!code) throw new AccessError(403, "invite_needed", "JXCode is invite-only. Enter an invite code to continue.");
    const r = inviteRow(code);
    if (!r || Number(r.disabled) === 1) throw new AccessError(403, "invite_bad", "That invite code doesn't work. Check it, or ask for a new one.");
    if (Number(r.expires) && Number(r.expires) < now()) throw new AccessError(403, "invite_expired", "That invite has expired. Ask for a new one.");
    if (Number(r.uses) >= Number(r.max_uses)) throw new AccessError(403, "invite_used", "That invite has already been used.");
    return code;
  };
  const mail = async (to: string, subject: string, lines: string[], code: string) => {
    if (!o.send) {
      if (process.env.WREN_MAIL_DEV === "1") { log("mail (dev)", to, subject, code); return; }
      throw new AccessError(503, "mail_off", "Email is not configured on this JXCode server, so codes cannot be sent.");
    }
    const html = `<div style="font:16px/1.5 -apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1c1c1e">${lines.map((l) => `<p style="margin:0 0 12px">${l.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`).join("")}<p style="font-size:34px;font-weight:800;letter-spacing:8px;margin:16px 0;font-family:ui-monospace,Menlo,monospace">${code}</p><p style="color:#6e6e73;font-size:13px">This code works for 15 minutes. 验证码 15 分钟内有效。</p></div>`;
    try { await o.send({ to, subject, text: `${lines.join("\n\n")}\n\n${code}\n\nThis code works for 15 minutes. 验证码 15 分钟内有效。`, html }); }
    catch (e) { log("mail failed", (e as Error).message); throw new AccessError(502, "mail_failed", "Couldn't send the email just now. Try again in a minute."); }
  };
  const putCode = async (canon: string, purpose: "signup" | "reset", email: string, data: Record<string, unknown>, subject: string, lines: string[]) => {
    const t = now(), old = db.prepare("SELECT sent FROM email_codes WHERE canon = ? AND purpose = ?").get(canon, purpose);
    if (old && t - Number(old.sent) < RESEND_MS) throw new AccessError(429, "wait", "We just sent a code. Wait a minute before asking for another.");
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    db.prepare("INSERT OR REPLACE INTO email_codes (canon, purpose, email, code, data, expires, tries, sent) VALUES (?, ?, ?, ?, ?, ?, 0, ?)").run(canon, purpose, email, sha(`${canon}:${purpose}:${code}`), JSON.stringify(data), t + CODE_TTL, t);
    try { await mail(email, subject, lines, code); } catch (e) { db.prepare("DELETE FROM email_codes WHERE canon = ? AND purpose = ?").run(canon, purpose); throw e; }
  };
  const takeCode = (canon: string, purpose: "signup" | "reset", code: unknown): Record<string, unknown> & { email: string } => {
    const r = db.prepare("SELECT * FROM email_codes WHERE canon = ? AND purpose = ?").get(canon, purpose);
    if (!r || Number(r.expires) < now()) throw new AccessError(400, "code_expired", "That code has expired. Ask for a new one.");
    if (Number(r.tries) >= MAX_TRIES) throw new AccessError(429, "code_locked", "Too many wrong codes. Ask for a new one.");
    const c = String(code ?? "").replace(/\D/g, "");
    if (c.length !== 6 || sha(`${canon}:${purpose}:${c}`) !== String(r.code)) {
      db.prepare("UPDATE email_codes SET tries = tries + 1 WHERE canon = ? AND purpose = ?").run(canon, purpose);
      throw new AccessError(400, "code_wrong", "That code isn't right. Check the email and try again.");
    }
    db.prepare("DELETE FROM email_codes WHERE canon = ? AND purpose = ?").run(canon, purpose);
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(String(r.data)) as Record<string, unknown>; } catch { data = {}; }
    return { ...data, email: String(r.email) };
  };
  const addr = (raw: unknown, forSignup: boolean) => {
    const a = canonicalEmail(String(raw ?? ""));
    if (!a) throw new AccessError(400, "bad_email", "That doesn't look like an email address");
    if (forSignup) {
      const d = settings().domains.map((x) => x.toLowerCase());
      if (d.length && !d.includes(a.domain)) throw new AccessError(400, "domain", `Sign up with a ${d.map((x) => `@${x}`).join(" or ")} address for now.`);
    }
    return a;
  };
  const giveInvites = (uid: string, n: number) => { for (let i = 0; i < n; i++) db.prepare("INSERT INTO invites (code, by, max_uses, created) VALUES (?, ?, 1, ?)").run(inviteCode(), uid, now()); };

  const api = {
    settings,
    setSettings(p: Partial<AccessSettings>): AccessSettings {
      const cur = settings(), next: AccessSettings = { ...cur };
      if (p.inviteOnly !== undefined) next.inviteOnly = !!p.inviteOnly;
      if (p.emailSignup !== undefined) next.emailSignup = !!p.emailSignup;
      if (p.maxUsers !== undefined) next.maxUsers = Math.max(0, Math.min(10_000_000, Math.floor(Number(p.maxUsers) || 0)));
      if (p.perUserInvites !== undefined) next.perUserInvites = Math.max(0, Math.min(50, Math.floor(Number(p.perUserInvites) || 0)));
      if (p.google !== undefined) next.google = p.google === "everyone" ? "everyone" : "admins";
      if (p.linuxdo !== undefined) next.linuxdo = !!p.linuxdo;
      if (p.linuxdoNoInvite !== undefined) next.linuxdoNoInvite = !!p.linuxdoNoInvite;
      if (p.linuxdoMinTrust !== undefined) next.linuxdoMinTrust = Math.max(0, Math.min(4, Math.floor(Number(p.linuxdoMinTrust) || 0)));
      if (p.domains !== undefined) {
        const d = (Array.isArray(p.domains) ? p.domains : String(p.domains).split(/[\s,]+/)).map((x) => String(x).trim().toLowerCase().replace(/^@/, "")).filter((x) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x));
        if (!d.length) throw new AccessError(400, "domains", "Keep at least one mail domain");
        next.domains = [...new Set(d)].slice(0, 30);
      }
      for (const [k, v] of Object.entries(next)) db.prepare("INSERT OR REPLACE INTO access_settings (k, v) VALUES (?, ?)").run(k, JSON.stringify(v));
      return next;
    },
    /** What the sign-in screen needs to know (public). */
    config() {
      const s = settings();
      return { email: s.emailSignup, inviteOnly: s.inviteOnly, domains: s.domains, google: o.admins().length ? s.google : "everyone", full: full(), mail: !!o.send || process.env.WREN_MAIL_DEV === "1", linuxdo: s.linuxdo && !!o.linuxdoReady?.(), linuxdoNoInvite: s.linuxdoNoInvite };
    },
    /** Sign in with LINUX DO: members who already have a Wren account come straight in; new ones follow the rules. */
    linuxdoSignIn(who: LinuxDoUser, rawInvite: unknown, agent = ""): { session: string; user: User } {
      const s = settings(), id = String(who.id ?? "").trim(), username = String(who.username ?? "").trim();
      if (!id || !/^[A-Za-z0-9_.-]{1,60}$/.test(username)) throw new AccessError(502, "profile", "LINUX DO didn't say who you are");
      if (!s.linuxdo) throw new AccessError(403, "linuxdo_off", "Sign in with LINUX DO is switched off for now.");
      if (who.active === false) throw new AccessError(403, "linuxdo_inactive", "Your LINUX DO account isn't active yet.");
      let tpl = String(who.avatar_template ?? "");
      if (tpl.startsWith("/")) tpl = `https://linux.do${tpl}`;
      const picture = /^https:\/\//.test(tpl) ? tpl.replace("{size}", "144") : "";
      const profile = { email: `${username.toLowerCase()}@linux.do`, name: String(who.name ?? "").trim().slice(0, 80) || username, ...(picture ? { picture } : {}) };
      if (db.prepare("SELECT 1 FROM users WHERE provider = 'linuxdo' AND subject = ?").get(id)) return o.accounts.signIn("linuxdo", id, profile, agent);
      if (Number(who.trust_level ?? 0) < s.linuxdoMinTrust) throw new AccessError(403, "linuxdo_trust", `JXCode requires LINUX DO trust level ${s.linuxdoMinTrust} or higher for new accounts.`);
      if (full()) throw new AccessError(403, "full", "JXCode has reached its account limit. Try again later.");
      const needInvite = s.inviteOnly && !s.linuxdoNoInvite;
      const code = needInvite ? checkInvite(rawInvite) : "";
      const inv = code ? inviteRow(code) : undefined;
      if (inv && Number(db.prepare("UPDATE invites SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND disabled = 0").run(code).changes) !== 1) throw new AccessError(403, "invite_used", "That invite has just been used up.");
      const out = o.accounts.signIn("linuxdo", id, profile, agent);
      if (inv) { db.prepare("INSERT OR REPLACE INTO invited (user_id, code, by, at) VALUES (?, ?, ?, ?)").run(out.user.id, code, String(inv.by), now()); giveInvites(out.user.id, s.perUserInvites); }
      log("account made (linuxdo)", inv ? "with invite" : "");
      return out;
    },
    /** May this Google account sign in? "Admins only" needs WREN_ADMIN_EMAILS; until that's set Google stays as it was. */
    googleAllowed(email: string, subject: string): void {
      const s = settings();
      const known = !!db.prepare("SELECT 1 FROM users WHERE provider = 'google' AND subject = ?").get(subject);
      if (isAdmin(email)) return;
      if (s.google === "everyone" || !o.admins().length) { if (!known && full()) throw new AccessError(403, "full", "JXCode has reached its account limit. Try again later."); return; }
      throw new AccessError(403, "google_paused", "Google sign-in is paused on JXCode. Use your email and password instead.");
    },
    /** Step 1 of sign-up: check everything, email a code. */
    async signupStart(b: { email?: unknown; password?: unknown; name?: unknown; invite?: unknown }): Promise<{ sent: true; email: string }> {
      const s = settings();
      if (!s.emailSignup) throw new AccessError(403, "signup_off", "New sign-ups are paused for now.");
      const a = addr(b.email, true);
      if (emailUser(a.canon)) throw new AccessError(409, "exists", "There's already a JXCode account for that email. Sign in instead.");
      const pw = String(b.password ?? ""), bad = passwordProblem(pw, a.email);
      if (bad) throw new AccessError(400, "weak_password", bad);
      if (full()) throw new AccessError(403, "full", "JXCode has reached its account limit. Try again later.");
      const invite = s.inviteOnly ? checkInvite(b.invite) : normalizeInvite(b.invite);
      const name = String(b.name ?? "").trim().slice(0, 80);
      await putCode(a.canon, "signup", a.email, { hash: await hashPassword(pw), name, invite }, "Your JXCode sign-up code · JXCode 注册验证码", ["Enter this code to finish creating your JXCode account.", "输入下面的验证码完成 JXCode 注册。"]);
      log("signup code sent");
      return { sent: true, email: a.email };
    },
    /** Step 2: the code from the email makes the account (and spends the invite). */
    signupVerify(b: { email?: unknown; code?: unknown }, agent = ""): { session: string; user: User } {
      const a = addr(b.email, true);
      if (emailUser(a.canon)) throw new AccessError(409, "exists", "There's already a JXCode account for that email. Sign in instead.");
      const d = takeCode(a.canon, "signup", b.code);
      const s = settings();
      if (full()) throw new AccessError(403, "full", "JXCode reached its account limit while you were signing up. Try again later.");
      let code = String(d.invite ?? "");
      if (s.inviteOnly) code = checkInvite(code);
      const inv = code ? inviteRow(code) : undefined;
      if (inv && s.inviteOnly) {
        const r = db.prepare("UPDATE invites SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND disabled = 0").run(code);
        if (Number(r.changes) !== 1) throw new AccessError(403, "invite_used", "That invite has just been used up.");
      }
      const out = o.accounts.signIn("email", a.canon, { email: d.email, ...(d.name ? { name: String(d.name) } : {}) }, agent);
      db.prepare("INSERT OR REPLACE INTO passwords (user_id, hash, updated) VALUES (?, ?, ?)").run(out.user.id, String(d.hash), now());
      if (inv && s.inviteOnly) {
        db.prepare("INSERT OR REPLACE INTO invited (user_id, code, by, at) VALUES (?, ?, ?, ?)").run(out.user.id, code, String(inv.by), now());
        giveInvites(out.user.id, s.perUserInvites);
      }
      log("account made (email)", inv ? "with invite" : "");
      return out;
    },
    async signIn(b: { email?: unknown; password?: unknown }, agent = ""): Promise<{ session: string; user: User }> {
      const a = addr(b.email, false), t = now();
      const lock = db.prepare("SELECT * FROM login_fails WHERE canon = ?").get(a.canon);
      if (lock && Number(lock.until) > t) throw new AccessError(429, "locked", "Too many wrong passwords. Wait 15 minutes or reset your password.");
      const u = emailUser(a.canon), pw = u ? db.prepare("SELECT hash FROM passwords WHERE user_id = ?").get(String(u.id)) : undefined;
      const ok = !!pw && (await checkPassword(String(b.password ?? ""), String(pw.hash)));
      if (!ok) {
        const n = (lock && Number(lock.until) <= t && Number(lock.until) > 0 ? 0 : Number(lock?.n ?? 0)) + 1;
        db.prepare("INSERT OR REPLACE INTO login_fails (canon, n, until) VALUES (?, ?, ?)").run(a.canon, n >= LOCK_AFTER ? 0 : n, n >= LOCK_AFTER ? t + LOCK_MS : 0);
        throw new AccessError(401, "wrong_password", "That email and password don't match a JXCode account.");
      }
      db.prepare("DELETE FROM login_fails WHERE canon = ?").run(a.canon);
      return o.accounts.signIn("email", a.canon, { email: String(u!.email) }, agent);
    },
    /** Always answers the same, so nobody can test which emails have accounts. */
    async forgot(b: { email?: unknown }): Promise<{ sent: true }> {
      const a = addr(b.email, false), u = emailUser(a.canon);
      if (u) await putCode(a.canon, "reset", String(u.email), {}, "Reset your JXCode password · 重置 JXCode 密码", ["Enter this code to reset your JXCode password. If you did not request this, ignore this email.", "输入下面的验证码设置 JXCode 新密码；如果不是你本人操作，请忽略此邮件。"]).catch((e) => { if ((e as AccessError).code !== "wait") throw e; });
      return { sent: true };
    },
    async reset(b: { email?: unknown; code?: unknown; password?: unknown }, agent = ""): Promise<{ session: string; user: User }> {
      const a = addr(b.email, false), u = emailUser(a.canon);
      if (!u) throw new AccessError(400, "code_expired", "That code has expired. Ask for a new one.");
      const pw = String(b.password ?? ""), bad = passwordProblem(pw, String(u.email));
      if (bad) throw new AccessError(400, "weak_password", bad);
      takeCode(a.canon, "reset", b.code);
      db.prepare("INSERT OR REPLACE INTO passwords (user_id, hash, updated) VALUES (?, ?, ?)").run(String(u.id), await hashPassword(pw), now());
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(String(u.id));
      db.prepare("DELETE FROM login_fails WHERE canon = ?").run(a.canon);
      log("password reset");
      return o.accounts.signIn("email", a.canon, { email: String(u.email) }, agent);
    },
    async changePassword(user: User, b: { current?: unknown; password?: unknown }): Promise<{ ok: true }> {
      const pw = db.prepare("SELECT hash FROM passwords WHERE user_id = ?").get(user.id);
      if (!pw) throw new AccessError(400, "no_password", "This account signs in with Google, so it has no JXCode password.");
      if (!(await checkPassword(String(b.current ?? ""), String(pw.hash)))) throw new AccessError(401, "wrong_password", "Your current password isn't right.");
      const bad = passwordProblem(String(b.password ?? ""), user.email);
      if (bad) throw new AccessError(400, "weak_password", bad);
      db.prepare("UPDATE passwords SET hash = ?, updated = ? WHERE user_id = ?").run(await hashPassword(String(b.password)), now(), user.id);
      return { ok: true };
    },
    /** The signed-in person's own invite links. */
    myInvites(user: User) {
      const rows = db.prepare("SELECT * FROM invites WHERE by = ? ORDER BY created").all(user.id).map(toInvite);
      return { invites: rows.map((i) => ({ code: i.code, link: link(i.code), uses: i.uses, maxUses: i.maxUses, used: i.uses >= i.maxUses })), inviteOnly: settings().inviteOnly, hasPassword: !!db.prepare("SELECT 1 FROM passwords WHERE user_id = ?").get(user.id) };
    },
    /* ------------------------------------------------------------ admin */
    isAdmin,
    adminState() {
      const users = db.prepare("SELECT u.id, u.email, u.name, u.provider, u.created, u.seen, i.by AS invited_by, i.code AS invite FROM users u LEFT JOIN invited i ON i.user_id = u.id ORDER BY u.created DESC LIMIT 300").all();
      const byId = new Map(users.map((u) => [String(u.id), String(u.email)]));
      const extra = (id: string) => byId.get(id) ?? String(db.prepare("SELECT email FROM users WHERE id = ?").get(id)?.email ?? "");
      return {
        settings: settings(), users: userCount(), mail: !!o.send || process.env.WREN_MAIL_DEV === "1",
        invites: db.prepare("SELECT * FROM invites WHERE by = 'admin' ORDER BY created DESC LIMIT 300").all().map(toInvite).map((i) => ({ ...i, link: link(i.code) })),
        userInvites: Number(db.prepare("SELECT COUNT(*) AS n FROM invites WHERE by != 'admin'").get()?.n ?? 0),
        recent: users.map((u) => ({ id: String(u.id), email: String(u.email), name: String(u.name), provider: String(u.provider), created: Number(u.created), seen: Number(u.seen), invitedBy: u.invited_by ? (String(u.invited_by) === "admin" ? "admin" : extra(String(u.invited_by))) : "", invite: u.invite ? String(u.invite) : "" })),
      };
    },
    createInvites(b: { uses?: unknown; days?: unknown; note?: unknown; count?: unknown }) {
      const uses = Math.max(1, Math.min(100_000, Math.floor(Number(b.uses) || 1))), days = Math.max(0, Math.min(3650, Number(b.days) || 0));
      const count = Math.max(1, Math.min(200, Math.floor(Number(b.count) || 1))), note = String(b.note ?? "").trim().slice(0, 120), t = now();
      const out: { code: string; link: string }[] = [];
      for (let i = 0; i < count; i++) { const code = inviteCode(); db.prepare("INSERT INTO invites (code, by, max_uses, expires, note, created) VALUES (?, 'admin', ?, ?, ?, ?)").run(code, uses, days ? t + days * 86_400_000 : 0, note, t); out.push({ code, link: link(code) }); }
      return { invites: out };
    },
    disableInvite(code: string): boolean { return Number(db.prepare("UPDATE invites SET disabled = 1 WHERE code = ?").run(normalizeInvite(code)).changes) === 1; },
    /** Give someone more links to pass on. */
    grantInvites(userId: string, n: number): number { if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(userId)) throw new AccessError(404, "no_user", "No such account"); const k = Math.max(1, Math.min(50, Math.floor(n) || 1)); giveInvites(userId, k); return k; },
    /** Check an invite before showing the sign-up form (public: says only whether it works). */
    peekInvite(raw: unknown): { ok: boolean; message?: string } { try { checkInvite(raw); return { ok: true }; } catch (e) { return { ok: false, message: (e as Error).message }; } },
  };
  return api;
}
export type Access = ReturnType<typeof createAccess>;
