import { createClient, type Provider, type User } from "@supabase/supabase-js";
import { brokerSignIn, type AuthAdapter, type AuthUser, type BrokerOptions, type ProviderId } from "./auth-core";

/** Supabase backend: OAuth (12 providers), magic links, email + SMS codes, passwords. Roles come from app_metadata.role (set server-side). */

const PROVIDERS: Record<ProviderId, string> = {
  google: "google", apple: "apple", github: "github", microsoft: "azure", facebook: "facebook", x: "twitter",
  discord: "discord", linkedin: "linkedin_oidc", slack: "slack_oidc", gitlab: "gitlab", spotify: "spotify", twitch: "twitch",
};

export function supabaseAdapter(o: { url: string; anonKey: string; defaultRole: string; broker?: BrokerOptions }): AuthAdapter {
  const sb = createClient(o.url, o.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
  let recovery = typeof window !== "undefined" && /type=recovery/.test(window.location.hash);
  const toUser = (u: User | null | undefined): AuthUser | null => {
    if (!u) return null;
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const app = (u.app_metadata ?? {}) as Record<string, unknown>;
    const email = u.email ?? "";
    return {
      id: u.id,
      email,
      name: String(meta.full_name ?? meta.name ?? meta.user_name ?? (email.split("@")[0] || u.phone || "Member")),
      role: typeof app.role === "string" && app.role ? app.role : o.defaultRole,
      ...(typeof (meta.avatar_url ?? meta.picture) === "string" ? { avatar: String(meta.avatar_url ?? meta.picture) } : {}),
      ...(u.phone ? { phone: u.phone } : {}),
      ...(typeof app.provider === "string" ? { provider: app.provider } : {}),
    };
  };
  const must = <R extends { data: unknown; error: { message: string } | null }>(r: R): R["data"] => { if (r.error) throw new Error(r.error.message); return r.data; };
  const signedIn = (u: User | null | undefined) => { const x = toUser(u); if (!x) throw new Error("Couldn't sign in"); return x; };

  return {
    kind: "supabase",
    can: { password: true, magicLink: true, emailCode: true, phone: true },
    async current() { return toUser(must(await sb.auth.getSession()).session?.user); },
    async token() { return must(await sb.auth.getSession()).session?.access_token ?? null; },
    onChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, session) => { if (event === "PASSWORD_RECOVERY") recovery = true; cb(toUser(session?.user)); });
      return () => data.subscription.unsubscribe();
    },
    async signInWithProvider(p, redirectTo) {
      const route = o.broker?.routes[p];
      if (o.broker && route) {
        // Wren Sign-in: no Google / Microsoft / GitHub setup in Supabase.
        const r = await brokerSignIn(o.broker.connectUrl, p);
        if (route === "idtoken" && r.id_token) { must(await sb.auth.signInWithIdToken({ provider: PROVIDERS[p] as "google" | "azure", token: r.id_token, nonce: r.nonce })); return; }
        const res = await fetch(o.broker.exchange ?? "/api/wren-signin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identity: r.identity }) });
        const b = (await res.json().catch(() => ({}))) as { token_hash?: string; error?: string };
        if (!res.ok || !b.token_hash) throw new Error(b.error ?? "Couldn't sign in");
        must(await sb.auth.verifyOtp({ token_hash: b.token_hash, type: "email" }));
        return;
      }
      must(await sb.auth.signInWithOAuth({ provider: PROVIDERS[p] as Provider, options: { redirectTo } }));
    },
    async signInWithPassword(email, password) { return signedIn(must(await sb.auth.signInWithPassword({ email, password })).user); },
    async signUp(email, password, name) {
      const d = must(await sb.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: typeof window === "undefined" ? undefined : window.location.origin } }));
      return d.session ? signedIn(d.user) : "confirm";
    },
    async sendMagicLink(email, redirectTo) { must(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })); },
    async sendEmailCode(email) { must(await sb.auth.signInWithOtp({ email })); },
    async verifyEmailCode(email, token) { return signedIn(must(await sb.auth.verifyOtp({ email, token: token.trim(), type: "email" })).user); },
    async sendPhoneCode(phone) { must(await sb.auth.signInWithOtp({ phone })); },
    async verifyPhoneCode(phone, token) { return signedIn(must(await sb.auth.verifyOtp({ phone, token: token.trim(), type: "sms" })).user); },
    async sendPasswordReset(email, redirectTo) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo })); },
    isRecovery: () => recovery,
    async completePasswordReset(password) { must(await sb.auth.updateUser({ password })); recovery = false; },
    async updateProfile(patch) { return signedIn(must(await sb.auth.updateUser({ data: { full_name: patch.name } })).user); },
    async updatePassword(password) { must(await sb.auth.updateUser({ password })); },
    /** Needs a `delete_user` SQL function (see README). */
    async deleteAccount() { const { error } = await sb.rpc("delete_user"); if (error) throw new Error(error.message); await sb.auth.signOut(); },
    async signOut() { const { error } = await sb.auth.signOut(); if (error) throw new Error(error.message); },
  };
}
