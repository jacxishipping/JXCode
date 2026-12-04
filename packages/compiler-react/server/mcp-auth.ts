/**
 * v2.6a Agents sign in to this app as one of its members (the MCP authorization spec: OAuth 2.1 + PKCE).
 *
 * An agent pointed at https://<site>/api/mcp gets a 401 naming /.well-known/oauth-protected-resource, registers
 * itself (dynamic client registration), and sends the member to /api/mcp-auth/authorize. That hands over to the
 * app's own page /mcp/authorize, where the member signs in with the app's normal sign-in and taps Allow. The agent
 * then swaps the code for tokens (access 1 hour, refresh 30 days) tied to that member and their role.
 *
 * Stateless on purpose (serverless hosts keep nothing between calls): clients, requests, codes and tokens are
 * signed with MCP_AUTH_SECRET (HMAC-SHA256). Change that secret to sign every agent out at once.
 */
export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

export interface MemberAuth {
  backend: "supabase" | "firebase";
  /** Public settings only: Supabase project URL + anon key, or the Firebase web API key. */
  url?: string;
  anonKey?: string;
  apiKey?: string;
  /** Only these roles may connect agents (empty = any signed-in member). */
  roles: string[];
  defaultRole: string;
}
export interface Member { id: string; email: string; name: string; role: string }

export const ACCESS_TTL = 3600, REFRESH_TTL = 30 * 86400, CODE_TTL = 300, REQUEST_TTL = 600;
export const SCOPE = "app";
const enc = new TextEncoder();
const b64u = (b: Uint8Array | string) => { const bytes = typeof b === "string" ? enc.encode(b) : b; let s = ""; for (const x of bytes) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s: string) => { const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };
const now = () => Math.floor(Date.now() / 1000);

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data))));
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** "<kind>.<payload>.<signature>": the kind is signed too, so a code can never pass as a token. */
export async function sign(secret: string, kind: string, payload: Record<string, unknown>): Promise<string> {
  const body = b64u(JSON.stringify(payload));
  return `${kind}.${body}.${await hmac(secret, `${kind}.${body}`)}`;
}
export async function open<T extends Record<string, unknown>>(secret: string, kind: string, value: string): Promise<T | null> {
  const [k, body, sig] = String(value ?? "").split(".");
  if (k !== kind || !body || !sig) return null;
  if (!sameText(sig, await hmac(secret, `${k}.${body}`))) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(unb64u(body))) as T & { exp?: number };
    if (typeof p.exp === "number" && p.exp < now()) return null;
    return p;
  } catch { return null; }
}
async function s256(verifier: string): Promise<string> {
  return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
}

/** Loopback http, https, or an app's own scheme (cursor://, vscode://…); never javascript:/data:/file:. */
export function redirectOk(u: string): boolean {
  let x: URL; try { x = new URL(u); } catch { return false; }
  if (x.hash) return false;
  if (x.protocol === "https:") return true;
  if (x.protocol === "http:") return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(x.protocol) && !/^(javascript|data|file|blob|vbscript|about|ftp|ws|wss):$/.test(x.protocol);
}
/** RFC 8252: loopback redirects match whatever port the app picked. */
export function redirectMatches(registered: string[], given: string): boolean {
  if (registered.includes(given)) return true;
  let g: URL; try { g = new URL(given); } catch { return false; }
  if (g.protocol !== "http:" || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(g.hostname)) return false;
  return registered.some((r) => { try { const x = new URL(r); return x.protocol === "http:" && x.hostname === g.hostname && x.pathname === g.pathname && x.search === g.search; } catch { return false; } });
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (status: number, body: unknown, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
const oauthErr = (status: number, error: string, description: string) => json(status, { error, error_description: description });

/** The site's own address (MCP_PUBLIC_URL wins, else the address the call came in on). */
export function siteOf(req: Request, env: Env): string {
  const set = (env.MCP_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");
  if (set) return set;
  const u = new URL(req.url);
  return `${u.protocol}//${u.host}`;
}
export const resourceOf = (site: string) => `${site}/api/mcp`;
const secretOf = (env: Env) => (env.MCP_AUTH_SECRET ?? "").trim();
const NO_SECRET = "Set MCP_AUTH_SECRET in this app's server env vars (long + random) so members can connect agents";

export function protectedResource(site: string) {
  return { resource: resourceOf(site), authorization_servers: [site], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "This app's MCP server" };
}
export function authServer(site: string) {
  return {
    issuer: site,
    authorization_endpoint: `${site}/api/mcp-auth/authorize`,
    token_endpoint: `${site}/api/mcp-auth/token`,
    registration_endpoint: `${site}/api/mcp-auth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: false,
  };
}
/** What a 401 from api/mcp says, so agents find the sign-in. */
export const challenge = (site: string) => `Bearer resource_metadata="${site}/.well-known/oauth-protected-resource", scope="${SCOPE}"`;

/** /.well-known/oauth-protected-resource[/api/mcp] and /.well-known/oauth-authorization-server (or openid-configuration). */
export function handleMetadata(req: Request, env: Env): Response {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const site = siteOf(req, env), u = new URL(req.url), path = u.pathname, doc = u.searchParams.get("doc");
  if (doc === "resource" || path.startsWith("/.well-known/oauth-protected-resource")) return json(200, protectedResource(site), { "Cache-Control": "public, max-age=300" });
  if (doc === "server" || path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration")) return json(200, authServer(site), { "Cache-Control": "public, max-age=300" });
  // Called by its own name (api/mcp-auth/metadata): both documents.
  return json(200, { resource: protectedResource(site), server: authServer(site) });
}

async function readForm(req: Request): Promise<Record<string, string>> {
  const raw = await req.text();
  if (raw.length > 20_000) return {};
  if ((req.headers.get("content-type") ?? "").includes("application/json")) { try { const j = JSON.parse(raw) as Record<string, unknown>; return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
}

/** POST /api/mcp-auth/register: dynamic client registration. The client ID is the signed registration itself. */
export async function handleRegister(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return oauthErr(405, "invalid_request", "Use POST");
  const secret = secretOf(env);
  if (!secret) return oauthErr(503, "temporarily_unavailable", NO_SECRET);
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(await req.text()) as Record<string, unknown>; } catch { return oauthErr(400, "invalid_client_metadata", "Send JSON"); }
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String).slice(0, 10) : [];
  if (!uris.length || !uris.every(redirectOk)) return oauthErr(400, "invalid_redirect_uri", "redirect_uris must be https, loopback http, or an app's own scheme");
  const name = String(body.client_name ?? "An agent").replace(/[\u0000-\u001f<>]/g, "").slice(0, 80) || "An agent";
  const iat = now();
  const client_id = await sign(secret, "mc", { n: name, r: uris, iat });
  return json(201, { client_id, client_id_issued_at: iat, client_name: name, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPE });
}

/** GET /api/mcp-auth/authorize: checks the request, then hands over to the app's Allow page. */
export async function handleAuthorize(req: Request, env: Env, page = "/mcp/authorize"): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const secret = secretOf(env);
  const q = new URL(req.url).searchParams;
  const plain = (status: number, msg: string) => new Response(`<!doctype html><meta charset="utf-8"><title>Can't connect</title><p style="font:16px system-ui;margin:40px">${msg.replace(/[&<>]/g, "")}</p>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  if (!secret) return plain(503, NO_SECRET);
  const client = await open<{ n: string; r: string[] }>(secret, "mc", q.get("client_id") ?? "");
  const redirect = q.get("redirect_uri") ?? "";
  if (!client) return plain(400, "This agent isn't registered with the app. Remove it and add it again.");
  if (!redirect || !redirectMatches(client.r, redirect)) return plain(400, "This agent's return address doesn't match what it registered.");
  const back = (error: string, description: string) => { const u = new URL(redirect); u.searchParams.set("error", error); u.searchParams.set("error_description", description); if (q.get("state")) u.searchParams.set("state", q.get("state")!); return new Response(null, { status: 302, headers: { Location: u.toString(), "Cache-Control": "no-store" } }); };
  if (q.get("response_type") !== "code") return back("unsupported_response_type", "Only response_type=code");
  const ch = q.get("code_challenge") ?? "";
  if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(ch)) return back("invalid_request", "PKCE with S256 is required");
  const site = siteOf(req, env);
  const resource = q.get("resource") || resourceOf(site);
  if (resource.replace(/\/+$/, "") !== resourceOf(site)) return back("invalid_target", "This sign-in is for this app's MCP server only");
  const r = await sign(secret, "mr", { cid: q.get("client_id"), cn: client.n, ru: redirect, st: q.get("state") ?? "", cc: ch, res: resourceOf(site), exp: now() + REQUEST_TTL });
  return new Response(null, { status: 302, headers: { Location: `${site}${page}?req=${encodeURIComponent(r)}`, "Cache-Control": "no-store" } });
}

/** The member behind a session token from the app's own sign-in (checked with Supabase / Firebase). */
export async function memberFromSession(auth: MemberAuth, token: string, env: Env, f: Fetch = fetch): Promise<Member | null> {
  if (!token) return null;
  if (auth.backend === "supabase") {
    const url = (env.VITE_SUPABASE_URL || auth.url || "").replace(/\/+$/, ""), key = env.VITE_SUPABASE_ANON_KEY || auth.anonKey || "";
    if (!url || !key) return null;
    const r = await f(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string; email?: string; app_metadata?: { role?: unknown }; user_metadata?: { full_name?: unknown; name?: unknown } };
    if (!u.id) return null;
    const role = typeof u.app_metadata?.role === "string" && u.app_metadata.role ? u.app_metadata.role : auth.defaultRole;
    return { id: u.id, email: u.email ?? "", name: String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? u.email ?? ""), role };
  }
  const key = env.VITE_FIREBASE_API_KEY || auth.apiKey || "";
  if (!key) return null;
  const r = await f(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok) return null;
  const u = ((await r.json()) as { users?: { localId?: string; email?: string; displayName?: string; customAttributes?: string }[] }).users?.[0];
  if (!u?.localId) return null;
  let role = auth.defaultRole;
  try { const c = JSON.parse(u.customAttributes ?? "{}") as { role?: unknown }; if (typeof c.role === "string" && c.role) role = c.role; } catch { /* no claims */ }
  return { id: u.localId, email: u.email ?? "", name: u.displayName ?? u.email ?? "", role };
}
const roleOk = (auth: MemberAuth, role: string) => !auth.roles.length || auth.roles.includes(role);

/** GET ?req= : what the Allow page shows (the agent's name). POST {req, token, allow}: the member's answer. */
export async function handleApprove(req: Request, auth: MemberAuth, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const secret = secretOf(env);
  if (!secret) return json(503, { error: NO_SECRET });
  if (req.method === "GET") {
    const r = await open<{ cn: string }>(secret, "mr", new URL(req.url).searchParams.get("req") ?? "");
    return r ? json(200, { client: r.cn, roles: auth.roles }) : json(400, { error: "This request expired. Start again from the agent." });
  }
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  let b: { req?: unknown; token?: unknown; allow?: unknown } = {};
  try { b = JSON.parse(await req.text()) as typeof b; } catch { return json(400, { error: "Send JSON" }); }
  const r = await open<{ cid: string; cn: string; ru: string; st: string; cc: string; res: string }>(secret, "mr", String(b.req ?? ""));
  if (!r) return json(400, { error: "This request expired. Start again from the agent." });
  const back = new URL(r.ru);
  if (r.st) back.searchParams.set("state", r.st);
  if (b.allow !== true) { back.searchParams.set("error", "access_denied"); back.searchParams.set("error_description", "The member said no"); return json(200, { redirect: back.toString() }); }
  const m = await memberFromSession(auth, String(b.token ?? ""), env, f);
  if (!m) return json(401, { error: "Sign in to the app first" });
  if (!roleOk(auth, m.role)) return json(403, { error: `Your role (${m.role}) can't connect agents to this app` });
  back.searchParams.set("code", await sign(secret, "mk", { cid: r.cid, ru: r.ru, cc: r.cc, res: r.res, u: m, exp: now() + CODE_TTL }));
  return json(200, { redirect: back.toString() });
}

async function tokensFor(secret: string, cid: string, res: string, u: Member) {
  const exp = now() + ACCESS_TTL;
  return {
    access_token: await sign(secret, "ma", { cid, res, u, exp }),
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    refresh_token: await sign(secret, "mf", { cid, res, u, exp: now() + REFRESH_TTL, n: crypto.randomUUID() }),
    scope: SCOPE,
  };
}

/** POST /api/mcp-auth/token: authorization_code (+ PKCE) or refresh_token. */
export async function handleToken(req: Request, auth: MemberAuth, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return oauthErr(405, "invalid_request", "Use POST");
  const secret = secretOf(env);
  if (!secret) return oauthErr(503, "temporarily_unavailable", NO_SECRET);
  const p = await readForm(req);
  if (p.grant_type === "authorization_code") {
    const c = await open<{ cid: string; ru: string; cc: string; res: string; u: Member }>(secret, "mk", p.code ?? "");
    if (!c) return oauthErr(400, "invalid_grant", "The code is wrong or expired");
    if (p.client_id && p.client_id !== c.cid) return oauthErr(400, "invalid_grant", "The code belongs to another agent");
    if (p.redirect_uri && p.redirect_uri !== c.ru) return oauthErr(400, "invalid_grant", "redirect_uri doesn't match");
    if (!p.code_verifier || !sameText(await s256(p.code_verifier), c.cc)) return oauthErr(400, "invalid_grant", "PKCE check failed");
    if (!roleOk(auth, c.u.role)) return oauthErr(400, "invalid_grant", "That role can't connect agents any more");
    return json(200, await tokensFor(secret, c.cid, c.res, c.u));
  }
  if (p.grant_type === "refresh_token") {
    const t = await open<{ cid: string; res: string; u: Member }>(secret, "mf", p.refresh_token ?? "");
    if (!t) return oauthErr(400, "invalid_grant", "Sign in again");
    if (p.client_id && p.client_id !== t.cid) return oauthErr(400, "invalid_grant", "The token belongs to another agent");
    if (!roleOk(auth, t.u.role)) return oauthErr(400, "invalid_grant", "That role can't connect agents any more");
    return json(200, await tokensFor(secret, t.cid, t.res, t.u));
  }
  return oauthErr(400, "unsupported_grant_type", "Use authorization_code or refresh_token");
}

/** api/mcp: the member behind an access token (null = not one of ours / expired / wrong role). */
export async function memberFromAccess(token: string, site: string, auth: MemberAuth, env: Env): Promise<Member | null> {
  const secret = secretOf(env);
  if (!secret || !token) return null;
  const t = await open<{ res: string; u: Member }>(secret, "ma", token);
  if (!t || t.res !== resourceOf(site) || !roleOk(auth, t.u.role)) return null;
  return t.u;
}
