/**
 * Sign-in for the native apps (SwiftUI + Compose), with no SDKs: Supabase (GoTrue) and Firebase (Identity Toolkit)
 * over plain HTTPS through the host, Wren Sign-in through Wren Connect in the system's secure browser, and the demo
 * backend (test accounts) until a real one is connected. Sessions stay on the device (host.save) and refresh themselves.
 */
export type ProviderId = "google" | "apple" | "github" | "microsoft" | "facebook" | "x" | "discord" | "linkedin" | "slack" | "gitlab" | "spotify" | "twitch";
export interface AuthUser { id: string; email: string; name: string; role: string; avatar?: string; provider?: string }
export interface AuthBundle {
  backend: "demo" | "supabase" | "firebase";
  /** Public client settings: Supabase url + anonKey, Firebase apiKey. */
  config: Record<string, string>;
  users: AuthUser[];
  defaultRole: string;
  providers: ProviderId[];
  methods: { password: boolean; magicLink: boolean; emailCode: boolean; phone: boolean };
  allowSignUp: boolean;
  /** Buttons that go through Wren (and how). */
  broker?: { connectUrl: string; routes: Partial<Record<ProviderId, "idtoken" | "server">> };
  signInRoute: string; afterSignIn: string; afterSignOut: string; resetRoute: string;
}
export interface AuthHost {
  fetch(method: string, url: string, headers: string, body: string | null, done: (status: number, text: string) => void): void;
  save(key: string, json: string): void;
  load(key: string): string | null;
  sha256(text: string): string;
  random(bytes: number): string;
  /** Secure browser session; resolves with the URL it came back on ("" = cancelled). */
  checkout(url: string, scheme: string, done: (returnUrl: string) => void): void;
}
interface Session { access: string; refresh: string; expires: number; user: AuthUser }

const enc = encodeURIComponent;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64urlFromHex(hex: string): string {
  const bytes = (hex.match(/../g) ?? []).map((h) => parseInt(h, 16));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < bytes.length ? B64[(n >> 6) & 63]! : "") + (i + 2 < bytes.length ? B64[n & 63]! : "");
  }
  return out.replace(/\+/g, "-").replace(/\//g, "_");
}
/** A JWT's payload (no verification: the backend already checked it, we only read claims). */
export function jwtClaims(t: string): Record<string, unknown> {
  const part = (t.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
  let bits = 0, val = 0, s = "";
  for (const ch of part) { const i = B64.indexOf(ch); if (i < 0) continue; val = (val << 6) | i; bits += 6; if (bits >= 8) { bits -= 8; s += String.fromCharCode((val >> bits) & 255); } }
  try { return JSON.parse(decodeURIComponent(s.split("").map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""))) as Record<string, unknown>; } catch { return {}; }
}
export function parseQ(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of url.replace(/^[^?#]*/, "").replace(/^[?#]/, "").split(/[&#?]/)) {
    if (!part) continue;
    const i = part.indexOf("=");
    out[decodeURIComponent((i < 0 ? part : part.slice(0, i)).replace(/\+/g, " "))] = i < 0 ? "" : decodeURIComponent(part.slice(i + 1).replace(/\+/g, " "));
  }
  return out;
}
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

const SUPA_PROVIDER: Record<ProviderId, string> = { google: "google", apple: "apple", github: "github", microsoft: "azure", facebook: "facebook", x: "twitter", discord: "discord", linkedin: "linkedin_oidc", slack: "slack_oidc", gitlab: "gitlab", spotify: "spotify", twitch: "twitch" };

/** Friendly text for backend errors. */
function friendly(raw: string): string {
  const m = raw.toLowerCase();
  if (/invalid login|invalid_password|invalid_login_credentials|email_not_found|invalid credentials/.test(m)) return "That email and password don't match.";
  if (/already registered|email_exists|already been registered/.test(m)) return "There's already an account with that email. Sign in instead.";
  if (/weak_password|at least 6|password should be/.test(m)) return "Use a longer password (at least 6 characters).";
  if (/rate limit|too_many_attempts|too many/.test(m)) return "Too many tries. Wait a minute and try again.";
  if (/email not confirmed/.test(m)) return "Confirm your email first (check your inbox).";
  if (/expired|invalid.*(token|code|otp)/.test(m)) return "That code has expired or isn't right. Ask for a new one.";
  return raw || "Something went wrong. Please try again.";
}

export function createAuth(a: AuthBundle, host: AuthHost, o: { scheme: string; apiUrl: string; key: string; onUser: (u: AuthUser | null) => void }) {
  const back = `${o.scheme}://auth`;
  let session: Session | null = null;
  let recovery = false;
  const http = (method: string, url: string, headers: Record<string, string>, body?: unknown) => new Promise<{ status: number; data: Record<string, unknown> }>((r) =>
    host.fetch(method, url, JSON.stringify({ "Content-Type": typeof body === "string" ? "application/x-www-form-urlencoded" : "application/json", ...headers }), body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), (status, text) => {
      let data: Record<string, unknown> = {};
      try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* not JSON */ }
      r({ status, data });
    }));
  const fail = (d: Record<string, unknown>, status: number): never => {
    const e = d.error as { message?: string } | string | undefined;
    throw new Error(friendly(String(d.msg ?? d.error_description ?? d.message ?? (typeof e === "object" ? e?.message : e) ?? `Error ${status}`)));
  };
  const keep = (s: Session | null) => { session = s; host.save(o.key, s ? JSON.stringify(s) : ""); o.onUser(s?.user ?? null); };
  try { const raw = host.load(o.key); if (raw) session = JSON.parse(raw) as Session; } catch { session = null; }

  // ---------------- Supabase (GoTrue REST) ----------------
  const sbUrl = (a.config.url ?? "").replace(/\/+$/, "");
  const sbH = (token?: string) => ({ apikey: a.config.anonKey ?? "", ...(token ? { Authorization: `Bearer ${token}` } : {}) });
  const sbUser = (u: Record<string, unknown>): AuthUser => {
    const meta = (u.user_metadata ?? {}) as Record<string, string>, app = (u.app_metadata ?? {}) as Record<string, string>;
    return { id: String(u.id ?? ""), email: String(u.email ?? ""), name: meta.name ?? meta.full_name ?? String(u.email ?? "").split("@")[0] ?? "", role: app.role ?? a.defaultRole, ...(meta.avatar_url ? { avatar: meta.avatar_url } : {}), ...(app.provider ? { provider: app.provider } : {}) };
  };
  const sbSession = (d: Record<string, unknown>): Session => ({ access: String(d.access_token), refresh: String(d.refresh_token ?? ""), expires: Date.now() + (Number(d.expires_in) || 3600) * 1000, user: sbUser((d.user ?? {}) as Record<string, unknown>) });
  async function sbToken(grant: string, body: Record<string, unknown>): Promise<Session> {
    const r = await http("POST", `${sbUrl}/auth/v1/token?grant_type=${grant}`, sbH(), body);
    if (r.status >= 400 || !r.data.access_token) fail(r.data, r.status);
    return sbSession(r.data);
  }
  async function sbFromTokens(access: string, refresh: string, expiresIn: number): Promise<Session> {
    const r = await http("GET", `${sbUrl}/auth/v1/user`, sbH(access));
    if (r.status >= 400) fail(r.data, r.status);
    return { access, refresh, expires: Date.now() + expiresIn * 1000, user: sbUser(r.data) };
  }

  // ---------------- Firebase (Identity Toolkit REST) ----------------
  const fbKey = a.config.apiKey ?? "";
  const fb = (op: string, body: Record<string, unknown>) => http("POST", `https://identitytoolkit.googleapis.com/v1/accounts:${op}?key=${enc(fbKey)}`, {}, body);
  const fbSession = (d: Record<string, unknown>, extra: Partial<AuthUser> = {}): Session => {
    const c = jwtClaims(String(d.idToken ?? d.id_token ?? ""));
    return {
      access: String(d.idToken ?? d.id_token), refresh: String(d.refreshToken ?? d.refresh_token ?? ""), expires: Date.now() + (Number(d.expiresIn ?? d.expires_in) || 3600) * 1000,
      user: { id: String(d.localId ?? d.user_id ?? c.user_id ?? ""), email: String(d.email ?? c.email ?? ""), name: String(d.displayName ?? c.name ?? String(d.email ?? c.email ?? "").split("@")[0]), role: String(c.role ?? a.defaultRole), ...(d.photoUrl ?? c.picture ? { avatar: String(d.photoUrl ?? c.picture) } : {}), ...extra },
    };
  };
  async function fbCall(op: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const r = await fb(op, body);
    if (r.status >= 400) fail(r.data, r.status);
    return r.data;
  }

  // ---------------- demo ----------------
  const demoUsers = (): (AuthUser & { password?: string })[] => { try { return [...a.users, ...(JSON.parse(host.load(`${o.key}:demo`) ?? "[]") as AuthUser[])]; } catch { return [...a.users]; } };
  const demoSession = (u: AuthUser): Session => ({ access: "demo", refresh: "", expires: Date.now() + 365 * 864e5, user: { id: u.id, email: u.email, name: u.name, role: u.role || a.defaultRole, ...(u.avatar ? { avatar: u.avatar } : {}), ...(u.provider ? { provider: u.provider } : {}) } });
  let demoCode = "";

  /** A fresh token (refreshes a few minutes early). */
  async function token(): Promise<string | null> {
    if (!session) return null;
    if (a.backend === "demo" || session.expires - Date.now() > 120_000 || !session.refresh) return session.access;
    try {
      if (a.backend === "supabase") keep(await sbToken("refresh_token", { refresh_token: session.refresh }));
      else {
        const r = await http("POST", `https://securetoken.googleapis.com/v1/token?key=${enc(fbKey)}`, {}, `grant_type=refresh_token&refresh_token=${enc(session.refresh)}`);
        if (r.status >= 400) throw new Error("expired");
        keep(fbSession(r.data, { name: session.user.name }));
      }
    } catch { keep(null); }
    return session ? (session as Session).access : null;
  }

  /** Wren Sign-in: Wren Connect in the secure browser, back through <scheme>://wren-signin. */
  async function broker(p: ProviderId): Promise<Session> {
    const b = a.broker!;
    const origin = /^https?:\/\/[^/]+/.exec(o.apiUrl)?.[0];
    if (!origin) throw new Error("Sign-in needs the website's address: publish the site, then export again.");
    const nonce = host.random(24), state = host.random(16);
    const start = `${b.connectUrl.replace(/\/+$/, "")}/signin/start?provider=${enc(p)}&state=${state}&nonce=${host.sha256(nonce)}&origin=${enc(origin)}&app=${enc(o.scheme)}`;
    const url = await new Promise<string>((r) => host.checkout(start, o.scheme, r));
    if (!url) throw new Error("Sign-in was cancelled.");
    const q = parseQ(url);
    if (q.state !== state) throw new Error("That sign-in doesn't belong to this app. Try again.");
    if (q.error) throw new Error(q.error === "not_configured" ? "This sign-in isn't switched on yet." : q.error);
    if (b.routes[p] === "server") {
      // GitHub for Supabase: the website's server swaps Wren's identity for a one-time Supabase login.
      const r = await http("POST", `${o.apiUrl.replace(/\/+$/, "")}/api/wren-signin`, {}, { identity: q.identity });
      if (r.status >= 400 || !r.data.token_hash) fail(r.data, r.status);
      const v = await http("POST", `${sbUrl}/auth/v1/verify`, sbH(), { type: "magiclink", token_hash: r.data.token_hash });
      if (v.status >= 400 || !v.data.access_token) fail(v.data, v.status);
      return sbSession(v.data);
    }
    if (!q.id_token) throw new Error("Sign-in didn't finish. Try again.");
    if (a.backend === "supabase") return sbToken("id_token", { provider: p === "microsoft" ? "azure" : p, id_token: q.id_token, nonce });
    return fbSession(await fbCall("signInWithIdp", { postBody: `id_token=${enc(q.id_token)}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true, returnIdpCredential: true }));
  }

  const need = (on: boolean, what: string) => { if (!on) throw new Error(`${what} isn't switched on for this app.`); };

  const api = {
    user: (): AuthUser | null => session?.user ?? null,
    token,
    isRecovery: () => recovery,
    /** On launch: refresh a kept session (or drop it). */
    async start(): Promise<void> { if (session) { await token(); o.onUser(session ? (session as Session).user : null); } },

    async password(email: string, password: string): Promise<void> {
      need(a.methods.password, "Email + password");
      if (!isEmail(email)) throw new Error("Enter a valid email.");
      if (a.backend === "demo") { const u = demoUsers().find((x) => x.email.toLowerCase() === email.trim().toLowerCase()); if (!u || (u.password && u.password !== password)) throw new Error("That email and password don't match."); keep(demoSession(u)); return; }
      if (a.backend === "supabase") keep(await sbToken("password", { email: email.trim(), password }));
      else keep(fbSession(await fbCall("signInWithPassword", { email: email.trim(), password, returnSecureToken: true })));
    },
    /** "confirm" = the backend emailed a confirmation link first. */
    async signUp(email: string, password: string, name: string): Promise<"ok" | "confirm"> {
      if (!a.allowSignUp) throw new Error("New accounts aren't open right now.");
      if (!isEmail(email)) throw new Error("Enter a valid email.");
      if (password.length < 6) throw new Error("Use a longer password (at least 6 characters).");
      if (a.backend === "demo") {
        if (demoUsers().some((x) => x.email.toLowerCase() === email.trim().toLowerCase())) throw new Error("There's already an account with that email. Sign in instead.");
        const u = { id: `demo_${host.random(6)}`, email: email.trim(), name: name.trim() || email.split("@")[0]!, role: a.defaultRole, password };
        const mine = demoUsers().filter((x) => !a.users.some((t) => t.id === x.id));
        host.save(`${o.key}:demo`, JSON.stringify([...mine, u]));
        keep(demoSession(u)); return "ok";
      }
      if (a.backend === "supabase") {
        const r = await http("POST", `${sbUrl}/auth/v1/signup?redirect_to=${enc(back)}`, sbH(), { email: email.trim(), password, data: { name: name.trim() } });
        if (r.status >= 400) fail(r.data, r.status);
        if (!r.data.access_token) return "confirm";
        keep(sbSession(r.data)); return "ok";
      }
      const d = await fbCall("signUp", { email: email.trim(), password, returnSecureToken: true });
      const s = fbSession(d);
      if (name.trim()) { await fbCall("update", { idToken: s.access, displayName: name.trim(), returnSecureToken: false }); s.user.name = name.trim(); }
      keep(s); return "ok";
    },
    async magicLink(email: string): Promise<string> {
      need(a.methods.magicLink, "Email links");
      if (!isEmail(email)) throw new Error("Enter a valid email.");
      if (a.backend === "demo") { const u = demoUsers().find((x) => x.email.toLowerCase() === email.trim().toLowerCase()) ?? demoUsers()[0]; if (u) keep(demoSession(u)); return "Demo: signed you straight in."; }
      if (a.backend === "firebase") {
        // Firebase only links to web addresses: the published website's /__wren/app-link.html page hands the link to the app.
        const site = /^https?:\/\/[^/]+/.exec(o.apiUrl)?.[0];
        if (!site) throw new Error("Email links need the website's address: publish the site, then export again.");
        await fbCall("sendOobCode", { requestType: "EMAIL_SIGNIN", email: email.trim(), continueUrl: `${site}/__wren/app-link.html?app=${enc(o.scheme)}`, canHandleCodeInApp: true });
        host.save(`${o.key}:linkEmail`, email.trim());
        return `Check ${email.trim()} for a sign-in link.`;
      }
      const r = await http("POST", `${sbUrl}/auth/v1/otp?redirect_to=${enc(back)}`, sbH(), { email: email.trim(), create_user: a.allowSignUp });
      if (r.status >= 400) fail(r.data, r.status);
      return `Check ${email.trim()} for a sign-in link.`;
    },
    async sendCode(email: string): Promise<string> {
      need(a.methods.emailCode, "Email codes");
      if (!isEmail(email)) throw new Error("Enter a valid email.");
      if (a.backend === "demo") { demoCode = String(100000 + (parseInt(host.random(3), 16) % 900000)); return `Demo code: ${demoCode}`; }
      if (a.backend === "firebase") throw new Error("Email codes need Supabase. Use email + password.");
      const r = await http("POST", `${sbUrl}/auth/v1/otp`, sbH(), { email: email.trim(), create_user: a.allowSignUp });
      if (r.status >= 400) fail(r.data, r.status);
      return `We emailed a code to ${email.trim()}.`;
    },
    async verifyCode(email: string, code: string): Promise<void> {
      if (a.backend === "demo") { if (code.trim() !== demoCode) throw new Error("That code has expired or isn't right. Ask for a new one."); const u = demoUsers().find((x) => x.email.toLowerCase() === email.trim().toLowerCase()) ?? { id: `demo_${host.random(6)}`, email: email.trim(), name: email.split("@")[0]!, role: a.defaultRole }; keep(demoSession(u)); return; }
      const r = await http("POST", `${sbUrl}/auth/v1/verify`, sbH(), { type: "email", email: email.trim(), token: code.trim() });
      if (r.status >= 400 || !r.data.access_token) fail(r.data, r.status);
      keep(sbSession(r.data));
    },
    /** Phone codes (SMS): Supabase texts a 6-digit code; demo shows it on screen. */
    async sendPhoneCode(phone: string): Promise<string> {
      need(a.methods.phone, "Phone codes");
      const ph = phone.replace(/[\s()-]/g, "");
      if (!/^\+?\d{7,15}$/.test(ph)) throw new Error("Enter your phone number with its country code (like +91 98765 43210).");
      if (a.backend === "demo") { demoCode = String(100000 + (parseInt(host.random(3), 16) % 900000)); return `Demo code: ${demoCode}`; }
      if (a.backend === "firebase") throw new Error("Phone codes need Supabase on phones. Use email + password.");
      const r = await http("POST", `${sbUrl}/auth/v1/otp`, sbH(), { phone: ph, create_user: a.allowSignUp });
      if (r.status >= 400) fail(r.data, r.status);
      return `We texted a code to ${ph}.`;
    },
    async verifyPhoneCode(phone: string, code: string): Promise<void> {
      const ph = phone.replace(/[\s()-]/g, "");
      if (a.backend === "demo") {
        if (code.trim() !== demoCode) throw new Error("That code has expired or isn't right. Ask for a new one.");
        keep(demoSession(demoUsers()[0] ?? { id: `demo_${host.random(6)}`, email: "", name: ph, role: a.defaultRole }));
        return;
      }
      const r = await http("POST", `${sbUrl}/auth/v1/verify`, sbH(), { type: "sms", phone: ph, token: code.trim() });
      if (r.status >= 400 || !r.data.access_token) fail(r.data, r.status);
      keep(sbSession(r.data));
    },
    async reset(email: string): Promise<string> {
      if (!isEmail(email)) throw new Error("Enter a valid email.");
      if (a.backend === "demo") return "Demo: no email is sent. Any password works for test accounts.";
      if (a.backend === "supabase") { const r = await http("POST", `${sbUrl}/auth/v1/recover?redirect_to=${enc(back)}`, sbH(), { email: email.trim() }); if (r.status >= 400) fail(r.data, r.status); }
      else await fbCall("sendOobCode", { requestType: "PASSWORD_RESET", email: email.trim() });
      return `If there's an account for ${email.trim()}, a reset link is on its way.`;
    },
    /** A link from an email opened the app (<scheme>://auth#access_token=…&type=recovery|magiclink|signup). */
    async openUrl(url: string): Promise<"recovery" | "signedIn" | "none"> {
      if (!url.startsWith(back)) return "none";
      if (a.backend === "firebase") {
        // Firebase email link, bounced here by the website: the oobCode may sit inside a nested link / continueUrl.
        const all = [url, ...Object.values(parseQ(url)).filter((v) => /oobCode=/.test(v))];
        const oob = all.map((u) => parseQ(u).oobCode).find(Boolean);
        if (!oob) return "none";
        const email = host.load(`${o.key}:linkEmail`) ?? "";
        if (!email) throw new Error("Open the link on the phone you asked for it on, or ask for a new one.");
        keep(fbSession(await fbCall("signInWithEmailLink", { email, oobCode: oob })));
        host.save(`${o.key}:linkEmail`, "");
        return "signedIn";
      }
      if (a.backend !== "supabase") return "none";
      const q = parseQ(url);
      if (q.error_description || q.error) throw new Error(friendly(q.error_description ?? q.error ?? ""));
      if (q.code) { const verifier = host.load(`${o.key}:pkce`) ?? ""; keep(await sbToken("pkce", { auth_code: q.code, code_verifier: verifier })); }
      else if (q.access_token) keep(await sbFromTokens(q.access_token, q.refresh_token ?? "", Number(q.expires_in) || 3600));
      else return "none";
      recovery = q.type === "recovery";
      return recovery ? "recovery" : "signedIn";
    },
    async completeReset(password: string): Promise<void> { await api.updatePassword(password); recovery = false; },
    async provider(p: ProviderId): Promise<void> {
      if (a.backend === "demo") { const u = demoUsers()[0]; if (!u) throw new Error("Add a test user (Users) to try sign-in."); keep(demoSession({ ...u, provider: p })); return; }
      if (a.broker?.routes[p]) { keep(await broker(p)); return; }
      if (a.backend === "firebase") throw new Error("This sign-in needs Wren Sign-in on phones. Use email + password.");
      // Supabase's own OAuth (PKCE) in the secure browser.
      const verifier = host.random(32);
      host.save(`${o.key}:pkce`, verifier);
      const url = `${sbUrl}/auth/v1/authorize?provider=${enc(SUPA_PROVIDER[p] ?? p)}&redirect_to=${enc(back)}&code_challenge=${b64urlFromHex(host.sha256(verifier).replace(/[^0-9a-f]/g, "")).replace(/=+$/, "")}&code_challenge_method=s256`;
      const ret = await new Promise<string>((r) => host.checkout(url, o.scheme, r));
      if (!ret) throw new Error("Sign-in was cancelled.");
      const how = await api.openUrl(ret);
      if (how === "none") throw new Error("Sign-in didn't finish. Try again.");
    },
    async updateName(name: string): Promise<void> {
      const t = await token(); if (!t || !session) throw new Error("Sign in first.");
      const s = session as Session;
      if (a.backend === "demo") { keep({ ...s, user: { ...s.user, name } }); return; }
      if (a.backend === "supabase") { const r = await http("PUT", `${sbUrl}/auth/v1/user`, sbH(t), { data: { name } }); if (r.status >= 400) fail(r.data, r.status); keep({ ...s, user: sbUser(r.data) }); return; }
      await fbCall("update", { idToken: t, displayName: name, returnSecureToken: false });
      keep({ ...s, user: { ...s.user, name } });
    },
    async updatePassword(password: string): Promise<void> {
      if (password.length < 6) throw new Error("Use a longer password (at least 6 characters).");
      const t = await token(); if (!t) throw new Error("Open the reset link again, then set your new password.");
      if (a.backend === "demo") return;
      if (a.backend === "supabase") { const r = await http("PUT", `${sbUrl}/auth/v1/user`, sbH(t), { password }); if (r.status >= 400) fail(r.data, r.status); return; }
      keep(fbSession(await fbCall("update", { idToken: t, password, returnSecureToken: true }), { name: session!.user.name }));
    },
    async deleteAccount(): Promise<void> {
      const t = await token(); if (!t) throw new Error("Sign in first.");
      if (a.backend === "supabase") throw new Error("To delete your account, contact us and we'll remove it.");
      if (a.backend === "firebase") await fbCall("delete", { idToken: t });
      keep(null);
    },
    async signOut(): Promise<void> {
      const t = session?.access;
      if (a.backend === "supabase" && t) await http("POST", `${sbUrl}/auth/v1/logout`, sbH(t)).catch(() => undefined);
      recovery = false;
      keep(null);
    },
  };
  return api;
}
export type NativeAuth = ReturnType<typeof createAuth>;
