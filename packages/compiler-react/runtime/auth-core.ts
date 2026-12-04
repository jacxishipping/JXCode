/** Sign-in runtime core: the adapter contract every backend implements, plus the demo backend. No React, no SDKs. */

export type ProviderId = "google" | "apple" | "github" | "microsoft" | "facebook" | "x" | "discord" | "linkedin" | "slack" | "gitlab" | "spotify" | "twitch";

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  google: "Google", apple: "Apple", github: "GitHub", microsoft: "Microsoft", facebook: "Facebook", x: "X",
  discord: "Discord", linkedin: "LinkedIn", slack: "Slack", gitlab: "GitLab", spotify: "Spotify", twitch: "Twitch",
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  avatar?: string;
  phone?: string;
  /** "google", "password", "email", "phone"… */
  provider?: string;
}

export interface AuthMethods { password: boolean; magicLink: boolean; emailCode: boolean; phone: boolean }

export interface AuthAdapter {
  kind: string;
  /** Fallback methods this backend can do. */
  can: AuthMethods;
  /** Synchronous first guess (demo only) so the first paint already knows who's signed in. */
  peek?(): AuthUser | null;
  current(): Promise<AuthUser | null>;
  /** The signed-in user's access token (Supabase): lets row-level security show them their own data. */
  token?(): Promise<string | null>;
  onChange(cb: (u: AuthUser | null) => void): () => void;
  /** OAuth: redirects to the provider and back to `redirectTo`. */
  signInWithProvider(p: ProviderId, redirectTo: string): Promise<void>;
  signInWithPassword(email: string, password: string): Promise<AuthUser>;
  /** "confirm" = the backend emailed a confirmation link first. */
  signUp(email: string, password: string, name: string): Promise<AuthUser | "confirm">;
  sendMagicLink(email: string, redirectTo: string): Promise<void>;
  sendEmailCode(email: string): Promise<void>;
  verifyEmailCode(email: string, code: string): Promise<AuthUser>;
  sendPhoneCode(phone: string): Promise<void>;
  verifyPhoneCode(phone: string, code: string): Promise<AuthUser>;
  sendPasswordReset(email: string, redirectTo: string): Promise<void>;
  /** Opened from a password-reset link? */
  isRecovery(): boolean;
  completePasswordReset(password: string): Promise<void>;
  updateProfile(patch: { name?: string }): Promise<AuthUser>;
  updatePassword(password: string): Promise<void>;
  deleteAccount(): Promise<void>;
  signOut(): Promise<void>;
}

/**
 * Wren Sign-in (v1.0g-2): Google / Microsoft / GitHub through Wren Connect, no provider setup. The popup signs the
 * visitor in with Wren's app and posts the result back to this page's origin only.
 */
export interface BrokerResult {
  provider: ProviderId;
  /** The provider's ID token (Google, Microsoft), carrying `nonceHash`. */
  id_token?: string;
  /** Wren's identity token (5 minutes, aud = this origin) for the app's own server. */
  identity: string;
  /** The raw nonce (backends hash it and compare). */
  nonce: string;
  user: { email: string; name?: string; picture?: string };
}
export interface BrokerOptions {
  connectUrl: string;
  /** Which buttons go through Wren, and how ("idtoken" or "server"). */
  routes: Partial<Record<ProviderId, "idtoken" | "server">>;
  /** The app's server function that swaps Wren's identity token for a session ("server" routes). */
  exchange?: string;
}
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Call straight from the click: the window opens first (pop-up blockers), then goes to Wren Connect. */
export async function brokerSignIn(connectUrl: string, provider: ProviderId): Promise<BrokerResult> {
  const base = connectUrl.replace(/\/+$/, "");
  const popup = window.open("about:blank", "wren-signin", "width=480,height=680");
  if (!popup) throw new Error("The sign-in window was blocked: allow pop-ups and try again.");
  const nonce = rand(24), state = rand(16);
  const start = new URL(`${base}/signin/start`);
  start.searchParams.set("provider", provider);
  start.searchParams.set("state", state);
  start.searchParams.set("nonce", await sha256hex(nonce));
  start.searchParams.set("origin", window.location.origin);
  popup.location.href = start.toString();
  const from = new URL(base).origin;
  return new Promise<BrokerResult>((resolve, reject) => {
    const done = (fn: () => void) => { window.removeEventListener("message", onMsg); clearInterval(poll); fn(); };
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; state?: string; error?: string } & Partial<BrokerResult>;
      if (e.origin !== from || d?.type !== "wren-signin" || d.state !== state) return;
      if (d.error) return done(() => reject(new Error(d.error === "not_configured" ? "This sign-in isn't switched on yet." : d.error)));
      done(() => resolve({ provider, identity: String(d.identity ?? ""), nonce, user: d.user ?? { email: "" }, ...(d.id_token ? { id_token: d.id_token } : {}) }));
    };
    window.addEventListener("message", onMsg);
    const poll = setInterval(() => { if (popup.closed) done(() => reject(new Error("Sign-in was cancelled."))); }, 600);
  });
}

/** Human message for a failed call. */
export function authError(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? e ?? "");
  if (/invalid login|wrong-password|invalid-credential|invalid password|user-not-found/i.test(m)) return "That email and password don't match.";
  if (/already (registered|exists)|email-already-in-use/i.test(m)) return "There's already an account with that email. Sign in instead.";
  if (/weak|at least 6|password should/i.test(m)) return "Use a longer password (at least 8 characters).";
  if (/expired|invalid.*(code|otp|token)|code-expired/i.test(m)) return "That code didn't work. Check it, or send a new one.";
  if (/rate|too many/i.test(m)) return "Too many tries. Wait a minute and try again.";
  if (/popup|cancel/i.test(m)) return "Sign-in was cancelled.";
  if (/network|fetch/i.test(m)) return "Can't reach the server. Check your connection.";
  return m || "Something went wrong. Please try again.";
}

export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const absoluteUrl = (route: string) => (typeof window === "undefined" ? route : new URL(route, window.location.origin).toString());

const NEXT_KEY = "nb.auth.next";
/** Remember where to go after signing in (survives OAuth round trips in the same tab). */
export function rememberNext(path: string | null) {
  try { if (path) sessionStorage.setItem(NEXT_KEY, path); else sessionStorage.removeItem(NEXT_KEY); } catch { /* private mode */ }
}
export function takeNext(): string | null {
  try { const v = sessionStorage.getItem(NEXT_KEY); sessionStorage.removeItem(NEXT_KEY); return v; } catch { return null; }
}

// ---------------- demo backend ----------------

export interface DemoUser extends AuthUser { password?: string }

export interface DemoOptions {
  /** Seed accounts (the builder's test accounts). Any password works for them. */
  users: DemoUser[];
  defaultRole: string;
  /** Who's signed in at the start (user id). */
  start?: string | null;
  /** Persist accounts + session (exported demo apps). Omit for in-memory (builder preview). */
  storage?: Storage | null;
  key?: string;
  /** Methods to offer. */
  can?: Partial<AuthMethods>;
}

export interface DemoAdapter extends AuthAdapter {
  users(): DemoUser[];
  /** Sign in as an account (creates it when new). Used by the demo provider chooser. */
  signInAs(u: Pick<AuthUser, "email" | "name"> & Partial<AuthUser>): Promise<AuthUser>;
  /** The last code "sent" (the demo shows it on screen instead of emailing it). */
  lastCode(): string;
  /** Pretend the reset link (sent to this email) was opened. */
  openRecovery(email?: string): void;
}

const clean = (u: DemoUser): AuthUser => { const c: DemoUser = { ...u }; delete c.password; return c; };
const code6 = () => String(Math.floor(100000 + Math.random() * 900000));

/** Fake backend: accounts in memory (or localStorage), codes shown on screen. Exported apps use it until Supabase or Firebase is connected. */
export function demoAdapter(o: DemoOptions): DemoAdapter {
  const key = o.key ?? "nb.auth.demo";
  let saved: { users: DemoUser[]; session: string | null } | null = null;
  try { const raw = o.storage?.getItem(key); saved = raw ? JSON.parse(raw) : null; } catch { saved = null; }
  const users: DemoUser[] = saved?.users?.length ? saved.users : o.users.map((u) => ({ ...u }));
  for (const u of o.users) if (!users.some((x) => x.id === u.id)) users.push({ ...u });
  let session: string | null = saved ? saved.session : o.start ?? null;
  let recovery = false;
  let recoveryEmail = "";
  let code = "";
  const subs = new Set<(u: AuthUser | null) => void>();
  const me = () => users.find((u) => u.id === session) ?? null;
  const persist = () => { try { o.storage?.setItem(key, JSON.stringify({ users, session })); } catch { /* full */ } };
  const emit = () => { persist(); const u = me(); for (const cb of subs) cb(u ? clean(u) : null); };
  const tick = () => new Promise<void>((r) => setTimeout(r, 250));
  const byEmail = (email: string) => users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  const create = (patch: Partial<DemoUser> & { email: string }): DemoUser => {
    const u: DemoUser = { id: `demo-${Math.random().toString(36).slice(2, 9)}`, name: patch.name || patch.email.split("@")[0]!, role: o.defaultRole, ...patch };
    users.push(u);
    return u;
  };
  const start = (u: DemoUser, provider: string) => { session = u.id; u.provider = provider; emit(); return clean(u); };
  const need = (email: string) => { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error("Enter a valid email address"); };

  return {
    kind: "demo",
    can: { password: true, magicLink: true, emailCode: true, phone: true, ...o.can },
    peek: () => { const u = me(); return u ? clean(u) : null; },
    current: async () => { const u = me(); return u ? clean(u) : null; },
    onChange: (cb) => { subs.add(cb); return () => { subs.delete(cb); }; },
    users: () => users.map((u) => ({ ...u })),
    lastCode: () => code,
    openRecovery: (email) => { recovery = true; recoveryEmail = email ?? ""; },
    async signInAs(p) { await tick(); const u = byEmail(p.email) ?? create({ email: p.email, name: p.name, ...(p.avatar ? { avatar: p.avatar } : {}) }); return start(u, p.provider ?? "demo"); },
    async signInWithProvider() { throw new Error("Demo sign-in picks an account on screen"); },
    async signInWithPassword(email, password) {
      await tick(); need(email);
      const u = byEmail(email);
      if (!u || (u.password !== undefined && u.password !== password) || !password) throw new Error("Invalid login credentials");
      return start(u, "password");
    },
    async signUp(email, password, name) {
      await tick(); need(email);
      if (byEmail(email)) throw new Error("User already registered");
      if (password.length < 8) throw new Error("Password should be at least 8 characters");
      return start(create({ email: email.trim(), name: name.trim(), password }), "password");
    },
    async sendMagicLink(email) { await tick(); need(email); code = code6(); },
    async sendEmailCode(email) { await tick(); need(email); code = code6(); },
    async verifyEmailCode(email, c) {
      await tick();
      if (!code || c.replace(/\s/g, "") !== code) throw new Error("Invalid code");
      code = "";
      return start(byEmail(email) ?? create({ email: email.trim() }), "email");
    },
    async sendPhoneCode(phone) { await tick(); if (phone.replace(/\D/g, "").length < 6) throw new Error("Enter a valid phone number"); code = code6(); },
    async verifyPhoneCode(phone, c) {
      await tick();
      if (!code || c.replace(/\s/g, "") !== code) throw new Error("Invalid code");
      code = "";
      const digits = phone.replace(/\D/g, "");
      const u = users.find((x) => x.phone?.replace(/\D/g, "") === digits) ?? create({ email: `${digits}@phone.example`, name: phone, phone });
      return start(u, "phone");
    },
    async sendPasswordReset(email) { await tick(); need(email); },
    isRecovery: () => recovery,
    async completePasswordReset(password) {
      await tick();
      if (password.length < 8) throw new Error("Password should be at least 8 characters");
      recovery = false;
      const u = me() ?? byEmail(recoveryEmail);
      if (u) { u.password = password; persist(); }
    },
    async updateProfile(patch) { await tick(); const u = me(); if (!u) throw new Error("Not signed in"); if (patch.name !== undefined) u.name = patch.name.trim() || u.name; emit(); return clean(u); },
    async updatePassword(password) { await tick(); if (password.length < 8) throw new Error("Password should be at least 8 characters"); const u = me(); if (u) { u.password = password; persist(); } },
    async deleteAccount() { await tick(); const i = users.findIndex((u) => u.id === session); if (i >= 0) users.splice(i, 1); session = null; emit(); },
    async signOut() { await tick(); session = null; emit(); },
  };
}
