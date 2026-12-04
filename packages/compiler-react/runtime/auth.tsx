import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PROVIDER_LABEL, absoluteUrl, authError, demoAdapter, initialsOf, rememberNext, takeNext, type AuthAdapter, type AuthMethods, type AuthUser, type DemoAdapter, type ProviderId } from "./auth-core";

/** Sign-in UI + session context. Shared by the builder canvas and exported apps; the backend comes in as an adapter. */

type Rest = { className?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export interface AuthSettings {
  providers?: ProviderId[];
  methods?: Partial<AuthMethods>;
  allowSignUp?: boolean;
  roles?: string[];
  signInRoute?: string;
  afterSignIn?: string;
  afterSignOut?: string;
  resetRoute?: string;
}

export interface AuthValue {
  user: AuthUser | null;
  ready: boolean;
  /** Builder canvas: show the UI but never sign anyone in. */
  inert: boolean;
  demo: boolean;
  adapter: AuthAdapter;
  providers: ProviderId[];
  methods: AuthMethods;
  allowSignUp: boolean;
  roles: string[];
  signInRoute: string;
  afterSignIn: string;
  afterSignOut: string;
  resetRoute: string;
  /** Latest user, even inside a running action. */
  getUser: () => AuthUser | null;
  go: (to: string) => void;
  /** Where signing in lands: the page someone tried to open, else "after sign-in". */
  peekLanding: () => string;
  /** Send someone to the sign-in page and bring them back here afterwards. */
  requireSignIn: (from?: string) => void;
  signInWith: (p: ProviderId) => Promise<void>;
  /** A panel finished signing someone in: store them and move on. */
  signedIn: (u: AuthUser) => void;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthValue | null>(null);
let fallback: AuthValue | null = null;

/** Session + helpers. Outside an AuthProvider (e.g. library thumbnails) it's signed out and inert. */
export function useAuth(): AuthValue {
  const v = useContext(AuthCtx);
  if (v) return v;
  if (!fallback) {
    const adapter = demoAdapter({ users: [], defaultRole: "member" });
    const noop = async () => {};
    fallback = { user: null, ready: true, inert: true, demo: true, adapter, providers: [], methods: { password: false, magicLink: false, emailCode: false, phone: false }, allowSignUp: false, roles: [], signInRoute: "/sign-in", afterSignIn: "/", afterSignOut: "/", resetRoute: "", getUser: () => null, go: () => {}, peekLanding: () => "/", requireSignIn: () => {}, signInWith: noop, signedIn: () => {}, signOut: noop };
  }
  return fallback;
}

export function AuthProvider({ adapter, settings = {}, navigate, inert = false, children }: { adapter: AuthAdapter; settings?: AuthSettings; navigate?: (to: string) => void; inert?: boolean; children?: ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(() => adapter.peek?.() ?? null);
  const [ready, setReady] = useState(!!adapter.peek);
  const ref = useRef(user);
  const setUser = useCallback((u: AuthUser | null) => { ref.current = u; setUserState(u); }, []);
  useEffect(() => {
    let live = true;
    if (adapter.peek) setUser(adapter.peek());
    adapter.current().then((u) => { if (live) { setUser(u); setReady(true); } }, () => { if (live) setReady(true); });
    const off = adapter.onChange((u) => { if (live) setUser(u); });
    return () => { live = false; off(); };
  }, [adapter, setUser]);

  const nav = useRef(navigate);
  nav.current = navigate;
  const next = useRef<string | null>(null);
  const [choosing, setChoosing] = useState<{ provider: ProviderId; done: (u: AuthUser | null) => void } | null>(null);
  const signInRoute = settings.signInRoute ?? "/sign-in";
  const afterSignIn = settings.afterSignIn ?? "/";
  const afterSignOut = settings.afterSignOut ?? "/";

  const go = useCallback((to: string) => { if (nav.current) nav.current(to); else if (typeof window !== "undefined") window.location.assign(to); }, []);
  const peekLanding = useCallback(() => next.current ?? afterSignIn, [afterSignIn]);
  const requireSignIn = useCallback((from?: string) => { next.current = from ?? null; rememberNext(from ?? null); go(signInRoute); }, [go, signInRoute]);
  const signedIn = useCallback((u: AuthUser) => {
    setUser(u);
    const n = next.current ?? takeNext();
    next.current = null;
    go(n && n !== signInRoute ? n : afterSignIn);
  }, [go, setUser, signInRoute, afterSignIn]);
  const signInWith = useCallback(async (p: ProviderId) => {
    if (inert) return;
    if (adapter.kind === "demo") {
      const picked = await new Promise<AuthUser | null>((done) => setChoosing({ provider: p, done }));
      setChoosing(null);
      if (picked) signedIn(await (adapter as DemoAdapter).signInAs({ ...picked, provider: p }));
      return;
    }
    await adapter.signInWithProvider(p, absoluteUrl(next.current ?? afterSignIn));
  }, [adapter, inert, signedIn, afterSignIn]);
  const signOut = useCallback(async () => {
    if (inert) return;
    await adapter.signOut();
    setUser(null);
    go(afterSignOut);
  }, [adapter, inert, go, afterSignOut, setUser]);

  const m = settings.methods ?? {};
  const can = adapter.can;
  const value = useMemo<AuthValue>(() => ({
    user, ready, inert, demo: adapter.kind === "demo", adapter,
    providers: settings.providers ?? [],
    methods: { password: !!m.password && can.password, magicLink: !!m.magicLink && can.magicLink, emailCode: !!m.emailCode && can.emailCode, phone: !!m.phone && can.phone },
    allowSignUp: settings.allowSignUp !== false,
    roles: settings.roles ?? [],
    signInRoute, afterSignIn, afterSignOut, resetRoute: settings.resetRoute ?? "",
    getUser: () => ref.current, go, peekLanding, requireSignIn, signInWith, signedIn, signOut,
  }), [user, ready, inert, adapter, settings, m.password, m.magicLink, m.emailCode, m.phone, can, signInRoute, afterSignIn, afterSignOut, go, peekLanding, requireSignIn, signInWith, signedIn, signOut]);

  return (
    <AuthCtx.Provider value={value}>
      {children}
      {choosing && <DemoChooser provider={choosing.provider} users={(adapter as DemoAdapter).users()} onPick={choosing.done} />}
    </AuthCtx.Provider>
  );
}

/** Demo backend stand-in for the provider's account picker. */
function DemoChooser({ provider, users, onPick }: { provider: ProviderId; users: AuthUser[]; onPick: (u: AuthUser | null) => void }) {
  const [email, setEmail] = useState("");
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") onPick(null); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onPick]);
  return (
    <div className="auth-demo" role="dialog" aria-modal="true" aria-label={`Continue with ${PROVIDER_LABEL[provider]}`} onClick={(e: { target: unknown; currentTarget: unknown }) => { if (e.target === e.currentTarget) onPick(null); }}>
      <div className="auth-demo__card">
        <div className="auth-demo__head">
          <ProviderIcon id={provider} size={30} />
          <div><strong>Continue with {PROVIDER_LABEL[provider]}</strong><span>Demo sign-in: pick an account. Connect Supabase or Firebase for real {PROVIDER_LABEL[provider]} accounts.</span></div>
        </div>
        <div className="auth-demo__list">
          {users.map((u) => (
            <button key={u.id} type="button" className="auth-demo__user" onClick={() => onPick(u)}>
              <Avatar user={u} size={38} />
              <span><strong>{u.name}</strong><em>{u.email} · {u.role}</em></span>
            </button>
          ))}
        </div>
        <form className="auth-demo__new" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); if (isEmail(email)) onPick({ id: "", email: email.trim(), name: email.split("@")[0]!, role: "" }); }}>
          <input type="email" aria-label="Use another email" placeholder="Or use another email" value={email} onChange={(e: { target: { value: string } }) => setEmail(e.target.value)} />
          <button type="submit" className="btn btn--secondary btn--sm" disabled={!isEmail(email)}>Continue</button>
        </form>
        <button type="button" className="auth-demo__cancel" onClick={() => onPick(null)}>Cancel</button>
      </div>
    </div>
  );
}

// ---------------- pieces ----------------

export function Avatar({ user, size = 40 }: { user: Pick<AuthUser, "name" | "avatar">; size?: number }) {
  return user.avatar
    ? <img className="auth-avatar" src={user.avatar} alt="" style={{ width: size, height: size }} />
    : <span className="auth-avatar auth-avatar--initials" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>{initialsOf(user.name)}</span>;
}

/** Brand marks for the sign-in buttons. */
export function ProviderIcon({ id, size = 20 }: { id: ProviderId; size?: number }) {
  const s = { width: size, height: size };
  switch (id) {
    case "google": return (
      <svg viewBox="0 0 48 48" style={s} aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
      </svg>);
    case "apple": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.1-2.01-3.77-2.04-1.6-.16-3.13.95-3.94.95-.82 0-2.07-.93-3.4-.9-1.75.03-3.36 1.02-4.26 2.58-1.82 3.15-.47 7.8 1.3 10.36.87 1.25 1.9 2.65 3.25 2.6 1.31-.05 1.8-.84 3.38-.84 1.57 0 2.02.84 3.4.82 1.4-.03 2.29-1.28 3.15-2.53.99-1.45 1.4-2.86 1.42-2.93-.03-.01-2.72-1.05-2.75-4.16zM13.8 4.96c.72-.87 1.2-2.08 1.07-3.29-1.03.04-2.29.69-3.03 1.56-.66.77-1.25 2-1.09 3.18 1.15.09 2.33-.58 3.05-1.45z" /></svg>);
    case "github": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="currentColor" d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3" /></svg>);
    case "microsoft": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="#F25022" d="M2 2h9.5v9.5H2z" /><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00A4EF" d="M2 12.5h9.5V22H2z" /><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" /></svg>);
    case "facebook": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1877F2" /><path fill="#fff" d="M13.4 22.9v-7.7h2.6l.4-3.1h-3V10.2c0-.9.3-1.5 1.5-1.5h1.6V6a21 21 0 0 0-2.3-.1c-2.3 0-3.9 1.4-3.9 4v2.3H7.7v3.1h2.6V23z" /></svg>);
    case "x": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="currentColor" d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5L9.1 13 0 1.2h7.6l5.2 6.9zm-1.3 19.5h2L6.5 3.2H4.3z" /></svg>);
    case "discord": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="#5865F2" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.2a18.3 18.3 0 0 0-5.5 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a13 13 0 0 1-2-.9l.5-.4a14.2 14.2 0 0 0 12.1 0l.5.4c-.6.4-1.3.7-1.9.9l1.2 2a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.5-13.7zM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z" /></svg>);
    case "linkedin": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0A66C2" /><circle cx="6.6" cy="6.6" r="1.8" fill="#fff" /><path fill="#fff" d="M5 9.6h3.2V19H5zM10.2 9.6h3v1.3c.5-.9 1.6-1.6 3.1-1.6 3.2 0 3.8 2.1 3.8 4.8V19h-3.2v-4.3c0-1.1 0-2.4-1.5-2.4s-1.8 1.2-1.8 2.4V19h-3.2z" /></svg>);
    case "slack": return (
      <svg viewBox="0 0 256 256" style={s} aria-hidden="true"><path fill="#E01E5A" d="M53.8 161.3a26.8 26.8 0 1 1-26.8-26.8h26.8zm13.5 0a26.8 26.8 0 0 1 53.6 0v67.1a26.8 26.8 0 1 1-53.6 0z" /><path fill="#36C5F0" d="M94.1 53.6a26.8 26.8 0 1 1 26.8-26.8v26.8zm0 13.6a26.8 26.8 0 0 1 0 53.7H26.8a26.8 26.8 0 0 1 0-53.7z" /><path fill="#2EB67D" d="M201.5 94.1a26.8 26.8 0 1 1 26.9 26.8h-26.9zm-13.4 0a26.8 26.8 0 0 1-53.6 0V26.8a26.8 26.8 0 1 1 53.6 0z" /><path fill="#ECB22E" d="M161.3 201.5a26.8 26.8 0 1 1-26.8 26.9v-26.9zm0-13.4a26.8 26.8 0 0 1 0-53.6h67.3a26.8 26.8 0 0 1 0 53.6z" /></svg>);
    case "gitlab": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="#E24329" d="m12 21.4 3.6-11.1H8.4z" /><path fill="#FC6D26" d="M12 21.4 8.4 10.3H3.3zM12 21.4l3.6-11.1h5.1z" /><path fill="#FCA326" d="m3.3 10.3-1.1 3.4a.8.8 0 0 0 .3.9L12 21.4zM20.7 10.3l1.1 3.4a.8.8 0 0 1-.3.9L12 21.4z" /><path fill="#E24329" d="M3.3 10.3h5.1L6.2 3.6a.4.4 0 0 0-.7 0zM20.7 10.3h-5.1l2.2-6.7a.4.4 0 0 1 .7 0z" /></svg>);
    case "spotify": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1DB954" /><path fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="1.9" d="M6.3 9.2c3.8-1.1 8.1-.8 11.4 1.1M7 12.6c3.2-.9 6.6-.6 9.4 1M7.7 15.8c2.6-.7 5.2-.5 7.4.8" /></svg>);
    case "twitch": return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true"><path fill="#9146FF" d="M4.3 1 2 5.2V20h5v3h2.8l3-3h4.1L22 14.8V1zm15.6 12.7-3.1 3.2H12l-3 2.9v-2.9H5.2V3.1h14.7z" /><path fill="#9146FF" d="M15.3 6.6h2.1v5.6h-2.1zM10.4 6.6h2.1v5.6h-2.1z" /></svg>);
  }
}

function Input({ label, value, onChange, type = "text", autoComplete, placeholder, inert, inputMode }: { label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string; placeholder?: string; inert?: boolean; inputMode?: "numeric" | "tel" | "email" }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <input type={type} value={value} onChange={(e: { target: { value: string } }) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} readOnly={inert} tabIndex={inert ? -1 : undefined} inputMode={inputMode} />
    </label>
  );
}

const Mail = () => <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M3 6h18v12H3z M3 7l9 6 9-6" /></svg>;
const Lock = () => <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>;

function usePanel() {
  const a = useAuth();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const run = async (key: string, fn: () => Promise<void>) => {
    if (a.inert || busy) return;
    setBusy(key); setError("");
    try { await fn(); } catch (e) { setError(authError(e)); } finally { setBusy(""); }
  };
  return { a, busy, error, setError, run };
}

// ---------------- sign in ----------------

type EmailMethod = "password" | "magicLink" | "emailCode";
const METHOD_LABEL: Record<EmailMethod, string> = { password: "Password", magicLink: "Email link", emailCode: "Email code" };

export interface SignInProps {
  title?: string;
  subtitle?: string;
  signUpTitle?: string;
  start?: "signIn" | "signUp";
  showSignUp?: boolean;
  terms?: string;
  layout?: "card" | "plain";
}

export function SignInPanel({ title = "Welcome back", subtitle = "", signUpTitle = "Create your account", start = "signIn", showSignUp = true, terms = "", layout = "card", className, ...rest }: SignInProps & Rest) {
  const { a, busy, error, setError, run } = usePanel();
  const emailMethods = (["password", "magicLink", "emailCode"] as EmailMethod[]).filter((m) => a.methods[m]);
  const [mode, setMode] = useState<"signIn" | "signUp">(start);
  useEffect(() => setMode(start), [start]);
  const [picked, setMethod] = useState<EmailMethod>("password");
  const method = emailMethods.includes(picked) ? picked : emailMethods[0];
  const [view, setView] = useState<"main" | "code" | "link" | "phone" | "phoneCode" | "confirm">("main");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [hint, setHint] = useState("");
  const canSignUp = showSignUp && a.allowSignUp && method === "password";
  const signUp = mode === "signUp" && canSignUp;
  const demoCode = () => (a.demo ? (a.adapter as DemoAdapter).lastCode() : "");
  const box = cx("auth", layout === "card" && "auth--card", className);

  if (a.user && !a.inert) {
    return (
      <div className={box} {...rest}>
        <div className="auth__me"><Avatar user={a.user} size={56} /><strong>{a.user.name}</strong><span>{a.user.email}</span></div>
        <button type="button" className="btn btn--primary btn--md auth__submit" onClick={() => a.go(a.peekLanding())}>Continue</button>
        <button type="button" className="auth__alt" onClick={() => void a.signOut()}>Not you? Sign out</button>
      </div>
    );
  }

  const submitEmail = (e: { preventDefault(): void }) => {
    e.preventDefault();
    void run("email", async () => {
      if (!isEmail(email)) throw new Error("Enter a valid email address");
      if (method === "password") {
        if (signUp) { const r = await a.adapter.signUp(email.trim(), password, name); if (r === "confirm") setView("confirm"); else a.signedIn(r); }
        else a.signedIn(await a.adapter.signInWithPassword(email.trim(), password));
      } else if (method === "magicLink") {
        await a.adapter.sendMagicLink(email.trim(), absoluteUrl(a.peekLanding()));
        setView("link");
      } else {
        await a.adapter.sendEmailCode(email.trim());
        setHint(demoCode()); setCode(""); setView("code");
      }
    });
  };
  const verify = (e: { preventDefault(): void }) => {
    e.preventDefault();
    void run("code", async () => a.signedIn(view === "code" ? await a.adapter.verifyEmailCode(email.trim(), code) : await a.adapter.verifyPhoneCode(phone, code)));
  };
  const back = (to: "main" | "phone" = "main") => { setView(to); setError(""); setCode(""); };
  const ti = a.inert ? -1 : undefined;

  let body: ReactNode;
  if (view === "code" || view === "phoneCode") {
    body = (
      <form className="auth__form" onSubmit={verify} noValidate>
        <p className="auth__note">We sent a 6-digit code to <strong>{view === "code" ? email : phone}</strong>.</p>
        <Input label="Code" value={code} onChange={setCode} autoComplete="one-time-code" inputMode="numeric" placeholder="123456" />
        {hint && <p className="auth__demo">Demo code: <b>{hint}</b></p>}
        <button type="submit" className="btn btn--primary btn--md auth__submit">{busy === "code" ? "Checking…" : "Verify"}</button>
        <button type="button" className="auth__alt" onClick={() => back(view === "code" ? "main" : "phone")}>Use a different {view === "code" ? "email" : "number"}</button>
      </form>
    );
  } else if (view === "link") {
    body = (
      <div className="auth__sent">
        <span className="auth__sent-icon"><Mail /></span>
        <p>Check your inbox. We sent a sign-in link to <strong>{email}</strong>.</p>
        {a.demo && <button type="button" className="btn btn--secondary btn--md" onClick={() => void run("link", async () => a.signedIn(await (a.adapter as DemoAdapter).signInAs({ email: email.trim(), name: email.split("@")[0]!, provider: "email" })))}>Open the link (demo)</button>}
        <button type="button" className="auth__alt" onClick={() => back()}>Use a different email</button>
      </div>
    );
  } else if (view === "phone") {
    body = (
      <form className="auth__form" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); void run("phone", async () => { await a.adapter.sendPhoneCode(phone); setHint(demoCode()); setCode(""); setView("phoneCode"); }); }} noValidate>
        <Input label="Phone number" type="tel" value={phone} onChange={setPhone} autoComplete="tel" inputMode="tel" placeholder="+1 555 123 4567" />
        <button type="submit" className="btn btn--primary btn--md auth__submit">{busy === "phone" ? "Sending…" : "Text me a code"}</button>
        <button type="button" className="auth__alt" onClick={() => back()}>Back</button>
      </form>
    );
  } else if (view === "confirm") {
    body = (
      <div className="auth__sent">
        <span className="auth__sent-icon"><Mail /></span>
        <p>Almost there. Open the link we sent to <strong>{email}</strong> to confirm your account.</p>
        <button type="button" className="auth__alt" onClick={() => { back(); setMode("signIn"); }}>Back to sign in</button>
      </div>
    );
  } else {
    body = (
      <>
        {a.providers.length > 0 && (
          <div className="auth__providers">
            {a.providers.map((p) => (
              <button key={p} type="button" tabIndex={ti} className={`auth-btn auth-btn--${p}`} onClick={() => void run(`p:${p}`, () => a.signInWith(p))}>
                <ProviderIcon id={p} /><span>{busy === `p:${p}` ? "Opening…" : `Continue with ${PROVIDER_LABEL[p]}`}</span>
              </button>
            ))}
          </div>
        )}
        {a.providers.length > 0 && (emailMethods.length > 0 || a.methods.phone) && <div className="auth__or" role="separator"><span>or</span></div>}
        {method && (
          <form className="auth__form" onSubmit={submitEmail} noValidate>
            {emailMethods.length > 1 && (
              <div className="auth__methods" role="tablist" aria-label="Sign-in method">
                {emailMethods.map((m) => <button key={m} type="button" role="tab" tabIndex={ti} aria-selected={method === m} className={cx("auth__method", method === m && "is-on")} onClick={() => { if (!a.inert) { setMethod(m); setError(""); } }}>{METHOD_LABEL[m]}</button>)}
              </div>
            )}
            {signUp && <Input label="Name" value={name} onChange={setName} autoComplete="name" inert={a.inert} />}
            <Input label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" inert={a.inert} />
            {method === "password" && <Input label="Password" type="password" value={password} onChange={setPassword} autoComplete={signUp ? "new-password" : "current-password"} placeholder={signUp ? "At least 8 characters" : ""} inert={a.inert} />}
            {method === "password" && !signUp && !!a.resetRoute && <button type="button" tabIndex={ti} className="auth__forgot" onClick={() => { if (!a.inert) a.go(a.resetRoute); }}>Forgot password?</button>}
            <button type="submit" tabIndex={ti} className="btn btn--primary btn--md auth__submit">
              {busy === "email" ? "One sec…" : method === "password" ? (signUp ? "Create account" : "Sign in") : method === "magicLink" ? "Email me a link" : "Email me a code"}
            </button>
          </form>
        )}
        {a.methods.phone && <button type="button" tabIndex={ti} className="auth__alt" onClick={() => { if (!a.inert) back("phone"); }}>Use your phone number</button>}
        {!a.providers.length && !method && !a.methods.phone && <p className="auth__note">Pick how people sign in (Users).</p>}
        {canSignUp && (
          <p className="auth__switch">{signUp ? "Have an account?" : "New here?"} <button type="button" tabIndex={ti} onClick={() => { if (!a.inert) { setMode(signUp ? "signIn" : "signUp"); setError(""); } }}>{signUp ? "Sign in" : "Create an account"}</button></p>
        )}
      </>
    );
  }

  return (
    <div className={box} {...rest}>
      <h2 className="auth__title">{signUp ? signUpTitle : title}</h2>
      {!!subtitle && view === "main" && <p className="auth__sub">{subtitle}</p>}
      {body}
      {error && <p className="auth__error" role="alert">{error}</p>}
      {!!terms && view === "main" && <p className="auth__terms">{terms}</p>}
      <div id="nb-recaptcha" />
    </div>
  );
}

// ---------------- account ----------------

export interface AccountProps { title?: string; showRole?: boolean; allowName?: boolean; allowPassword?: boolean; allowDelete?: boolean }

const SAMPLE: AuthUser = { id: "sample", name: "Ada Lovelace", email: "ada@example.com", role: "member", provider: "google" };
const how = (p?: string) => (!p || p === "demo" ? "" : PROVIDER_LABEL[p as ProviderId] ?? (p === "password" ? "email + password" : p === "email" ? "an email link or code" : p === "phone" ? "a phone code" : p));

export function AccountPanel({ title = "Your account", showRole = true, allowName = true, allowPassword = true, allowDelete = false, className, ...rest }: AccountProps & Rest) {
  const { a, busy, error, run } = usePanel();
  const u = a.user ?? (a.inert ? { ...SAMPLE, role: a.roles[0] ?? "member" } : null);
  const [name, setName] = useState(u?.name ?? "");
  const [pw, setPw] = useState("");
  const [done, setDone] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => { setName(u?.name ?? ""); }, [u?.id, u?.name]);
  const box = cx("auth auth--card auth-account", className);
  if (!u) {
    return (
      <div className={box} {...rest}>
        <h2 className="auth__title">{title}</h2>
        <p className="auth__sub">You're signed out.</p>
        <button type="button" className="btn btn--primary btn--md auth__submit" onClick={() => a.requireSignIn()}>Sign in</button>
      </div>
    );
  }
  const ti = a.inert ? -1 : undefined;
  const via = how(u.provider);
  return (
    <div className={box} {...rest}>
      <h2 className="auth__title">{title}</h2>
      <div className="auth-account__who">
        <Avatar user={u} size={64} />
        <div><strong>{u.name}</strong><span>{u.email}</span>{showRole && <em className="auth-role">{u.role}</em>}</div>
      </div>
      {!!via && <p className="auth__note">Signed in with {via}</p>}
      {allowName && (
        <form className="auth-account__row" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); void run("name", async () => { await a.adapter.updateProfile({ name }); setDone("Name saved"); }); }}>
          <Input label="Display name" value={name} onChange={setName} autoComplete="name" inert={a.inert} />
          <button type="submit" tabIndex={ti} className="btn btn--secondary btn--sm">{busy === "name" ? "Saving…" : "Save"}</button>
        </form>
      )}
      {allowPassword && a.methods.password && (
        <form className="auth-account__row" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); void run("pw", async () => { await a.adapter.updatePassword(pw); setPw(""); setDone("Password updated"); }); }}>
          <Input label="New password" type="password" value={pw} onChange={setPw} autoComplete="new-password" placeholder="At least 8 characters" inert={a.inert} />
          <button type="submit" tabIndex={ti} className="btn btn--secondary btn--sm">{busy === "pw" ? "Saving…" : "Update"}</button>
        </form>
      )}
      {done && !error && <p className="auth__ok" role="status">{done}</p>}
      {error && <p className="auth__error" role="alert">{error}</p>}
      <div className="auth-account__actions">
        <button type="button" tabIndex={ti} className="btn btn--outline btn--md" onClick={() => void a.signOut()}>Sign out</button>
        {allowDelete && (sure
          ? <button type="button" className="auth__danger is-sure" onClick={() => void run("del", async () => { await a.adapter.deleteAccount(); a.go(a.afterSignOut); })}>{busy === "del" ? "Deleting…" : "Delete for good"}</button>
          : <button type="button" tabIndex={ti} className="auth__danger" onClick={() => { if (!a.inert) setSure(true); }}>Delete account</button>)}
      </div>
    </div>
  );
}

// ---------------- reset password ----------------

export function ResetPanel({ title = "Reset your password", text = "", className, ...rest }: { title?: string; text?: string } & Rest) {
  const { a, busy, error, setError, run } = usePanel();
  const [stage, setStage] = useState<"ask" | "sent" | "set" | "done">(() => (a.adapter.isRecovery() ? "set" : "ask"));
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  useEffect(() => { if (a.adapter.isRecovery()) setStage("set"); }, [a.adapter, a.user]);
  const ti = a.inert ? -1 : undefined;
  let body: ReactNode;
  if (stage === "ask") {
    body = (
      <form className="auth__form" noValidate onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); void run("send", async () => { if (!isEmail(email)) throw new Error("Enter a valid email address"); await a.adapter.sendPasswordReset(email.trim(), absoluteUrl(a.resetRoute || (typeof window !== "undefined" ? window.location.pathname : "/"))); setStage("sent"); }); }}>
        {!!text && <p className="auth__sub">{text}</p>}
        <Input label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" inert={a.inert} />
        <button type="submit" tabIndex={ti} className="btn btn--primary btn--md auth__submit">{busy === "send" ? "Sending…" : "Send reset link"}</button>
        <button type="button" tabIndex={ti} className="auth__alt" onClick={() => { if (!a.inert) a.go(a.signInRoute); }}>Back to sign in</button>
      </form>
    );
  } else if (stage === "sent") {
    body = (
      <div className="auth__sent">
        <span className="auth__sent-icon"><Mail /></span>
        <p>If there's an account for <strong>{email}</strong>, a reset link is on its way.</p>
        {a.demo && <button type="button" className="btn btn--secondary btn--md" onClick={() => { (a.adapter as DemoAdapter).openRecovery(email.trim()); setStage("set"); }}>Open the reset link (demo)</button>}
        <button type="button" className="auth__alt" onClick={() => setStage("ask")}>Use a different email</button>
      </div>
    );
  } else if (stage === "set") {
    body = (
      <form className="auth__form" noValidate onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); if (pw !== pw2) { setError("Those passwords don't match."); return; } void run("set", async () => { await a.adapter.completePasswordReset(pw); setStage("done"); }); }}>
        <Input label="New password" type="password" value={pw} onChange={setPw} autoComplete="new-password" placeholder="At least 8 characters" />
        <Input label="Repeat it" type="password" value={pw2} onChange={setPw2} autoComplete="new-password" />
        <button type="submit" className="btn btn--primary btn--md auth__submit">{busy === "set" ? "Saving…" : "Set new password"}</button>
      </form>
    );
  } else {
    body = (
      <div className="auth__sent">
        <span className="auth__sent-icon auth__sent-icon--ok"><Lock /></span>
        <p>Password updated. You're good to go.</p>
        <button type="button" className="btn btn--primary btn--md auth__submit" onClick={() => a.go(a.user ? a.afterSignIn : a.signInRoute)}>{a.user ? "Continue" : "Sign in"}</button>
      </div>
    );
  }
  return (
    <div className={cx("auth auth--card", className)} {...rest}>
      <h2 className="auth__title">{stage === "set" ? "Choose a new password" : title}</h2>
      {body}
      {error && <p className="auth__error" role="alert">{error}</p>}
    </div>
  );
}

// ---------------- user menu ----------------

export function UserMenu({ signInLabel = "Sign in", showName = false, accountRoute = "/account", className, ...rest }: { signInLabel?: string; showName?: boolean; accountRoute?: string } & Rest) {
  const a = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const doc = box.current?.ownerDocument ?? document;
    const on = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    doc.addEventListener("mousedown", on);
    doc.addEventListener("keydown", key);
    return () => { doc.removeEventListener("mousedown", on); doc.removeEventListener("keydown", key); };
  }, [open]);
  if (!a.user) {
    return <button type="button" className={cx("btn btn--primary btn--sm user-menu__signin", className)} {...rest} onClick={() => { if (!a.inert) a.requireSignIn(); }}>{signInLabel}</button>;
  }
  return (
    <div ref={box} className={cx("user-menu", open && "is-open", className)} {...rest}>
      <button type="button" className="user-menu__btn" aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${a.user.name}`} onClick={() => { if (!a.inert) setOpen(!open); }}>
        <Avatar user={a.user} size={34} />{showName && <span className="user-menu__name">{a.user.name}</span>}
      </button>
      {open && (
        <div className="user-menu__pop" role="menu">
          <div className="user-menu__who"><strong>{a.user.name}</strong><span>{a.user.email}</span></div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); a.go(accountRoute); }}>Account</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); void a.signOut(); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}

// ---------------- gates ----------------

/** Members-only content: signed-out people go to the sign-in page (and come back), other roles see "Members only". */
export function RequireAuth({ roles, from, children }: { roles?: string[]; from?: string; children?: ReactNode }) {
  const a = useAuth();
  const here = from ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const blocked = a.ready && !a.user && !a.inert;
  const { requireSignIn } = a;
  // Next tick: lets whoever rendered us finish their own route updates first.
  useEffect(() => { if (!blocked) return; const t = setTimeout(() => requireSignIn(here), 0); return () => clearTimeout(t); }, [blocked, here, requireSignIn]);
  if (a.inert) return <>{children}</>;
  if (!a.ready) return <div className="auth-wait" aria-busy="true"><span className="auth-spin" /></div>;
  if (!a.user) return null;
  if (roles?.length && !roles.includes(a.user.role)) return <NoAccess roles={roles} />;
  return <>{children}</>;
}

export function NoAccess({ roles }: { roles: string[] }) {
  const a = useAuth();
  return (
    <div className="auth-noaccess">
      <div className="auth auth--card">
        <span className="auth__sent-icon"><Lock /></span>
        <h2 className="auth__title">Members only</h2>
        <p className="auth__sub">This page is for {roles.join(" or ")} accounts. You're signed in as {a.user?.email} ({a.user?.role}).</p>
        <button type="button" className="btn btn--primary btn--md auth__submit" onClick={() => a.go(a.afterSignIn)}>Go back</button>
        <button type="button" className="auth__alt" onClick={() => void a.signOut()}>Use another account</button>
      </div>
    </div>
  );
}
