// Fake @supabase/supabase-js for the phone tests: records calls, OAuth hands back a code, sessions in memory.
const w = window as any;
type U = { id: string; email: string; user_metadata: Record<string, unknown>; app_metadata: Record<string, unknown> };
export function createClient(url: string, key: string, options: any) {
  w.__sb = { url, key, options, calls: [] as unknown[] };
  let session: { user: U; access_token: string } | null = null;
  const subs = new Set<(e: string, s: unknown) => void>();
  const set = (u: U | null, ev = "SIGNED_IN") => { session = u ? { user: u, access_token: "at-" + u.id } : null; subs.forEach((f) => f(u ? ev : "SIGNED_OUT", session)); return { data: { user: u, session }, error: null }; };
  const user = (email: string, name: string, role = "member"): U => ({ id: "u-" + email, email, user_metadata: { full_name: name }, app_metadata: { role, provider: "email" } });
  const log = (k: string, a: unknown) => w.__sb.calls.push([k, a]);
  return {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      onAuthStateChange(f: (e: string, s: unknown) => void) { subs.add(f); return { data: { subscription: { unsubscribe: () => subs.delete(f) } } }; },
      async signInWithOAuth(a: any) { log("oauth", a); return { data: { url: `${url}/auth/v1/authorize?provider=${a.provider}&redirect_to=${encodeURIComponent(a.options.redirectTo)}` }, error: null }; },
      async exchangeCodeForSession(code: string) { log("exchange", code); return code === "good-code" ? set(user("oauth@club.test", "Oda Auth", "admin")) : { data: {}, error: { message: "invalid code" } }; },
      async setSession(s: any) { log("setSession", s); return set(user("link@club.test", "Lin K")); },
      async signInWithIdToken(a: any) { log("idtoken", a); return set(user("g@club.test", "Gee")); },
      async signInWithPassword(a: any) { log("password", a.email); return a.password === "right-pass" ? set(user(a.email, "Pat Word")) : { data: {}, error: { message: "Invalid login credentials" } }; },
      async signUp(a: any) { log("signUp", a); return { data: { user: null, session: null }, error: null }; },
      async signInWithOtp(a: any) { log("otp", a); return { data: {}, error: null }; },
      async verifyOtp(a: any) { log("verify", a); return set(user(a.email ?? "x@club.test", "Otto")); },
      async resetPasswordForEmail(email: string, o: any) { log("reset", { email, ...o }); return { data: {}, error: null }; },
      async updateUser(a: any) { log("update", a); if (session) session.user.user_metadata.full_name = a.data?.full_name ?? session.user.user_metadata.full_name; return { data: { user: session?.user }, error: null }; },
      async signOut() { log("signOut", null); set(null); return { error: null }; },
    },
    async rpc() { return { error: null }; },
  };
}
