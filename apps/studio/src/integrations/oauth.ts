/**
 * OAuth 2 sign-in for connections, authorization code + PKCE. Three ways back from the provider:
 * the Wren desktop app (loopback redirect in the main process), or a popup that returns to this studio's own
 * web address. A studio opened as a plain file can't receive redirects: it says so instead of failing silently.
 */

export interface OAuthApp { authorizeUrl: string; tokenUrl: string; clientId: string; scopes: string; pkce: boolean; clientSecret?: string; userInfoUrl?: string; accountPath?: string }
export interface OAuthTokens { ACCESS_TOKEN: string; REFRESH_TOKEN?: string; EXPIRES_AT?: string; SCOPE?: string }
interface Native { oauth?: (o: OAuthApp & { state: string; verifier: string; challenge: string }) => Promise<Record<string, unknown>>; fetch?: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; statusText: string; headers: Record<string, string>; text: string }> }
export const native = (): Native | undefined => (globalThis as { wrenNative?: Native }).wrenNative;

const PENDING = "wren.oauth.pending";
const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}
// v2.5f the studio root, not the screen you were on (providers only accept the registered address).
export const redirectUri = () => `${location.origin}${location.pathname.replace(/\/(p\/[^/]+.*|profile\/?)$/, "/")}`;
export function oauthMode(): "desktop" | "popup" | null {
  if (native()?.oauth) return "desktop";
  return location.protocol === "http:" || location.protocol === "https:" ? "popup" : null;
}

/** In the sign-in popup: hand the code to the studio window (opener or a same-origin channel) and close. */
export function handleOAuthCallback(): boolean {
  const q = new URLSearchParams(location.search);
  const state = q.get("state");
  if (!state || !(q.get("code") || q.get("error")) || localStorage.getItem(PENDING) !== state) return false;
  const msg = { type: "wren-oauth", state, code: q.get("code"), error: q.get("error"), detail: q.get("error_description") };
  try { (window.opener as Window | null)?.postMessage(msg, location.origin); } catch { /* opener gone */ }
  try { const bc = new BroadcastChannel("wren-oauth"); bc.postMessage(msg); bc.close(); } catch { /* old browser */ }
  document.title = "Connected";
  document.body.innerHTML = '<p style="font:600 16px system-ui;margin:40px;text-align:center">Signed in. You can close this window.</p>';
  setTimeout(() => window.close(), 150);
  return true;
}

function tokensFrom(body: Record<string, unknown>): OAuthTokens {
  const access = String(body.access_token ?? "");
  if (!access) throw new Error(String(body.error_description ?? body.error ?? "No access token came back"));
  return {
    ACCESS_TOKEN: access,
    ...(body.refresh_token ? { REFRESH_TOKEN: String(body.refresh_token) } : {}),
    ...(body.expires_in ? { EXPIRES_AT: String(Date.now() + Number(body.expires_in) * 1000) } : {}),
    ...(body.scope ? { SCOPE: String(body.scope) } : {}),
  };
}

async function tokenCall(app: OAuthApp, form: URLSearchParams): Promise<OAuthTokens> {
  if (app.clientSecret) form.set("client_secret", app.clientSecret);
  const init = { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString() };
  const n = native();
  if (n?.fetch) { const r = await n.fetch(app.tokenUrl, init); return tokensFrom(JSON.parse(r.text || "{}") as Record<string, unknown>); }
  const res = await fetch(app.tokenUrl, init);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error_description ?? body.error ?? `Token exchange failed (${res.status})`));
  return tokensFrom(body);
}

/** Who you signed in as, for the status line (best effort). */
export async function accountLabel(app: OAuthApp, access: string): Promise<string | undefined> {
  if (!app.userInfoUrl) return undefined;
  try {
    const res = await fetch(app.userInfoUrl, { headers: { Authorization: `Bearer ${access}`, Accept: "application/json" } });
    const body = (await res.json()) as Record<string, unknown>;
    let v: unknown = body;
    for (const k of (app.accountPath || "email").split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    return v == null ? undefined : String(v);
  } catch { return undefined; }
}

let cancelWait: (() => void) | null = null;
export const cancelOAuth = () => cancelWait?.();

export async function runOAuth(app: OAuthApp): Promise<OAuthTokens & { account?: string }> {
  const mode = oauthMode();
  if (!mode) throw new Error("Signing in needs the Wren desktop app, or the studio opened from a web address: a file can't receive the sign-in redirect.");
  const { verifier, challenge } = await pkcePair();
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  if (mode === "desktop") {
    const t = tokensFrom(await native()!.oauth!({ ...app, state, verifier, challenge }));
    return { ...t, account: await accountLabel(app, t.ACCESS_TOKEN) };
  }
  const redirect = redirectUri();
  const url = new URL(app.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", app.clientId);
  url.searchParams.set("redirect_uri", redirect);
  if (app.scopes.trim()) url.searchParams.set("scope", app.scopes.trim());
  url.searchParams.set("state", state);
  if (app.pkce) { url.searchParams.set("code_challenge", challenge); url.searchParams.set("code_challenge_method", "S256"); }
  localStorage.setItem(PENDING, state);
  const popup = window.open(url.toString(), "wren-oauth", "width=520,height=700");
  if (!popup) { localStorage.removeItem(PENDING); throw new Error("The sign-in window was blocked: allow pop-ups for Wren and try again."); }
  const code = await new Promise<string>((resolve, reject) => {
    const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("wren-oauth") : null;
    const timer = setTimeout(() => done(new Error("Sign-in timed out")), 5 * 60_000);
    const onMsg = (d: { type?: string; state?: string; code?: string | null; error?: string | null; detail?: string | null }) => {
      if (d?.type !== "wren-oauth" || d.state !== state) return;
      if (d.error) done(new Error(d.detail || d.error)); else done(null, d.code ?? "");
    };
    const onWin = (e: MessageEvent) => { if (e.origin === location.origin) onMsg(e.data as Parameters<typeof onMsg>[0]); };
    function done(err: Error | null, value?: string) {
      clearTimeout(timer); window.removeEventListener("message", onWin); bc?.close(); cancelWait = null; localStorage.removeItem(PENDING);
      if (err) reject(err); else resolve(value!);
    }
    cancelWait = () => done(new Error("Cancelled"));
    window.addEventListener("message", onWin);
    if (bc) bc.onmessage = (e) => onMsg(e.data as Parameters<typeof onMsg>[0]);
  });
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: app.clientId });
  if (app.pkce) form.set("code_verifier", verifier);
  const t = await tokenCall(app, form);
  return { ...t, account: await accountLabel(app, t.ACCESS_TOKEN) };
}

export async function refreshOAuth(app: OAuthApp, refresh: string): Promise<OAuthTokens> {
  const t = await tokenCall(app, new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: app.clientId }));
  return { REFRESH_TOKEN: refresh, ...t };
}
