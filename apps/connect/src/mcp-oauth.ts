/**
 * v2.5c Agents sign in to Wren with OAuth 2.1 (the MCP authorization spec): an agent pointed at
 * https://<connect>/mcp/<relay> gets a 401 naming this server, registers itself (dynamic client registration, or a
 * client ID metadata document), sends the person to /oauth2/authorize with PKCE (S256), and the Wren tab sharing that
 * project asks "Allow <agent>?" with one tap. No key to copy. Tokens are bound to that one shared project (resource
 * indicators), access tokens last an hour, refresh tokens rotate, and a new share link or Revoke ends them.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface OAuthClient { client_id: string; client_name: string; redirect_uris: string[]; created: number; secret?: string; uri?: string; logo?: string }
export interface Grant { id: string; relay: string; client: string; clientName: string; created: number; lastUsed: number; scope: string }
interface Code { hash: string; client: string; redirect: string; challenge: string; relay: string; resource: string; scope: string; exp: number }
interface Token { hash: string; grant: string; kind: "access" | "refresh"; exp: number }
export interface Pending { id: string; poll: string; relay: string; client: OAuthClient; redirect: string; state: string; challenge: string; resource: string; scope: string; exp: number; status: "waiting" | "allowed" | "denied"; code?: string }
interface Store { clients: Record<string, OAuthClient>; grants: Record<string, Grant>; tokens: Record<string, Token>; codes: Record<string, Code> }

const h = (s: string) => createHash("sha256").update(s).digest("base64url");
const rnd = (n = 32) => randomBytes(n).toString("base64url");
const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
export const ACCESS_TTL = 3600_000, REFRESH_TTL = 30 * 86400_000, CODE_TTL = 5 * 60_000, PENDING_TTL = 10 * 60_000;
export const SCOPE = "wren:project";

export class OAuthError extends Error { code: string; status: number; constructor(code: string, message: string, status = 400) { super(message); this.code = code; this.status = status; } }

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

export function createMcpOAuth(o: { file: string; publicUrl: string; now?: () => number; fetchDoc?: (url: string) => Promise<unknown> }) {
  const now = o.now ?? Date.now;
  const base = o.publicUrl.replace(/\/+$/, "");
  let s: Store = { clients: {}, grants: {}, tokens: {}, codes: {} };
  if (existsSync(o.file)) { try { s = { ...s, ...(JSON.parse(readFileSync(o.file, "utf8")) as Store) }; } catch { /* start fresh */ } }
  let dirty = false;
  const save = () => {
    if (!dirty) return; dirty = false;
    const t = now();
    for (const [k, v] of Object.entries(s.tokens)) if (v.exp < t) delete s.tokens[k];
    for (const [k, v] of Object.entries(s.codes)) if (v.exp < t) delete s.codes[k];
    mkdirSync(dirname(o.file), { recursive: true });
    writeFileSync(`${o.file}.tmp`, JSON.stringify(s), { mode: 0o600 }); renameSync(`${o.file}.tmp`, o.file);
  };
  const touch = () => { dirty = true; queueMicrotask(save); };
  const pending = new Map<string, Pending>();
  const relayOfResource = (resource: string): string | null => {
    const m = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/mcp/([A-Za-z0-9_-]{8,64})/?$`).exec(resource.trim());
    return m ? m[1]! : null;
  };

  async function clientOf(id: string): Promise<OAuthClient | null> {
    if (s.clients[id]) return s.clients[id]!;
    // Client ID metadata documents: the client_id is an https address serving the client's own description.
    if (/^https:\/\/[^/]+\/.+/.test(id) && o.fetchDoc) {
      const d = (await o.fetchDoc(id).catch(() => null)) as Record<string, unknown> | null;
      if (!d || d.client_id !== id || !Array.isArray(d.redirect_uris)) return null;
      const uris = (d.redirect_uris as unknown[]).map(String).filter(redirectOk).slice(0, 10);
      if (!uris.length) return null;
      return { client_id: id, client_name: String(d.client_name ?? new URL(id).hostname).slice(0, 80), redirect_uris: uris, created: now(), ...(typeof d.logo_uri === "string" && /^https:/.test(d.logo_uri) ? { logo: d.logo_uri } : {}), uri: id };
    }
    return null;
  }
  function issue(grant: Grant): Record<string, unknown> {
    const access = `wat_${rnd()}`, refresh = `wrt_${rnd()}`;
    s.tokens[h(access)] = { hash: h(access), grant: grant.id, kind: "access", exp: now() + ACCESS_TTL };
    s.tokens[h(refresh)] = { hash: h(refresh), grant: grant.id, kind: "refresh", exp: now() + REFRESH_TTL };
    touch();
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: grant.scope };
  }
  const endGrant = (gid: string) => { delete s.grants[gid]; for (const [k, t] of Object.entries(s.tokens)) if (t.grant === gid) delete s.tokens[k]; touch(); };

  return {
    /** RFC 9728: what an agent fetches after the 401. */
    protectedResource(relay: string | null) {
      return { resource: relay ? `${base}/mcp/${relay}` : `${base}/mcp`, authorization_servers: [base], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "Wren project", resource_documentation: "https://wren.osian.tech" };
    },
    /** RFC 8414 (also served as openid-configuration for clients that only look there). */
    serverMetadata() {
      return {
        issuer: base, authorization_endpoint: `${base}/oauth2/authorize`, token_endpoint: `${base}/oauth2/token`, registration_endpoint: `${base}/oauth2/register`, revocation_endpoint: `${base}/oauth2/revoke`,
        response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"], scopes_supported: [SCOPE], client_id_metadata_document_supported: true,
      };
    },
    /** The 401's header: where to start. */
    challenge: (relay: string) => `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp/${relay}", scope="${SCOPE}"`,
    /** RFC 7591 dynamic client registration. */
    register(body: Record<string, unknown>): Record<string, unknown> {
      const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
      if (!uris.length || uris.length > 10 || !uris.every(redirectOk)) throw new OAuthError("invalid_redirect_uri", "Give 1–10 redirect addresses: https, loopback http, or your app's own scheme");
      const method = String(body.token_endpoint_auth_method ?? "none");
      if (!["none", "client_secret_post", "client_secret_basic"].includes(method)) throw new OAuthError("invalid_client_metadata", "Unsupported token_endpoint_auth_method");
      if (Object.keys(s.clients).length > 20000) throw new OAuthError("temporarily_unavailable", "Too many registered agents", 503);
      const c: OAuthClient = { client_id: `wc_${rnd(16)}`, client_name: String(body.client_name ?? "An AI agent").replace(/[-\u001f]/g, "").slice(0, 80) || "An AI agent", redirect_uris: uris, created: now() };
      let secret: string | undefined;
      if (method !== "none") { secret = `wcs_${rnd()}`; c.secret = h(secret); }
      if (typeof body.logo_uri === "string" && /^https:\/\//.test(body.logo_uri)) c.logo = body.logo_uri.slice(0, 500);
      if (typeof body.client_uri === "string" && /^https:\/\//.test(body.client_uri)) c.uri = body.client_uri.slice(0, 500);
      s.clients[c.client_id] = c; touch();
      return { client_id: c.client_id, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}), client_id_issued_at: Math.floor(c.created / 1000), client_name: c.client_name, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: method };
    },
    /** /oauth2/authorize: check everything, then wait for the Wren tab's one-tap answer. Errors before the redirect is trusted are shown, not redirected. */
    async begin(q: URLSearchParams): Promise<{ pending?: Pending; redirectError?: string; error?: string }> {
      const client = await clientOf(q.get("client_id") ?? "");
      if (!client) return { error: "This agent isn't registered with Wren. Add Wren to it again and retry." };
      const redirect = q.get("redirect_uri") ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0]! : "");
      if (!redirect || !redirectMatches(client.redirect_uris, redirect)) return { error: "The agent sent an address Wren doesn't know for it." };
      const state = q.get("state") ?? "";
      const back = (code: string, desc: string) => { const u = new URL(redirect); u.searchParams.set("error", code); u.searchParams.set("error_description", desc); if (state) u.searchParams.set("state", state); u.searchParams.set("iss", base); return { redirectError: u.toString() }; };
      if (q.get("response_type") !== "code") return back("unsupported_response_type", "Only response_type=code");
      const challenge = q.get("code_challenge") ?? "";
      if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return back("invalid_request", "PKCE with S256 is required");
      const resource = q.get("resource") ?? "";
      const relay = relayOfResource(resource);
      if (!relay) return back("invalid_target", "Point the agent at the project's own address (…/mcp/<id>) from Wren → Agents");
      const scope = (q.get("scope") ?? SCOPE).split(/\s+/).filter((x) => x === SCOPE).join(" ") || SCOPE;
      const p: Pending = { id: rnd(12), poll: rnd(18), relay, client, redirect, state, challenge, resource, scope, exp: now() + PENDING_TTL, status: "waiting" };
      for (const [k, v] of pending) if (v.exp < now()) pending.delete(k);
      if (pending.size > 5000) return back("temporarily_unavailable", "Too many sign-ins waiting");
      pending.set(p.id, p);
      return { pending: p };
    },
    relayOfPending: (id: string) => pending.get(id)?.relay ?? null,
    pendingFor: (relay: string) => [...pending.values()].filter((p) => p.relay === relay && p.status === "waiting" && p.exp > now()),
    /** The tab's answer (the caller already checked the tab token for this relay). */
    answer(relay: string, id: string, allow: boolean): boolean {
      const p = pending.get(id);
      if (!p || p.relay !== relay || p.status !== "waiting" || p.exp < now()) return false;
      if (!allow) { p.status = "denied"; return true; }
      if (s.clients[p.client.client_id] === undefined && p.client.uri === p.client.client_id) s.clients[p.client.client_id] = p.client; // metadata-document clients are remembered once allowed
      const code = `wco_${rnd()}`;
      s.codes[h(code)] = { hash: h(code), client: p.client.client_id, redirect: p.redirect, challenge: p.challenge, relay: p.relay, resource: p.resource, scope: p.scope, exp: now() + CODE_TTL };
      p.status = "allowed"; p.code = code; touch();
      return true;
    },
    /** The waiting page polls this: once answered, where the browser goes next. */
    poll(id: string, secret: string): { status: Pending["status"] | "expired"; location?: string } {
      const p = pending.get(id);
      if (!p || !safeEq(p.poll, secret)) return { status: "expired" };
      if (p.exp < now()) { pending.delete(id); return { status: "expired" }; }
      if (p.status === "waiting") return { status: "waiting" };
      const u = new URL(p.redirect);
      if (p.status === "allowed") u.searchParams.set("code", p.code!); else { u.searchParams.set("error", "access_denied"); u.searchParams.set("error_description", "Not allowed in Wren"); }
      if (p.state) u.searchParams.set("state", p.state);
      u.searchParams.set("iss", base);
      pending.delete(id);
      return { status: p.status, location: u.toString() };
    },
    /** /oauth2/token: authorization_code (with the PKCE verifier) or refresh_token (rotated). */
    async token(f: URLSearchParams, basic?: { id: string; secret: string }): Promise<Record<string, unknown>> {
      const clientId = basic?.id ?? f.get("client_id") ?? "";
      const client = s.clients[clientId] ?? (await clientOf(clientId));
      if (!client) throw new OAuthError("invalid_client", "Unknown client", 401);
      if (client.secret) { const sec = basic?.secret ?? f.get("client_secret") ?? ""; if (!sec || !safeEq(h(sec), client.secret)) throw new OAuthError("invalid_client", "Wrong client secret", 401); }
      const gt = f.get("grant_type");
      if (gt === "authorization_code") {
        const raw = f.get("code") ?? "";
        const c = s.codes[h(raw)];
        if (c) delete s.codes[h(raw)];
        if (!c || c.exp < now() || c.client !== clientId) throw new OAuthError("invalid_grant", "That sign-in code is used, expired or not yours");
        if ((f.get("redirect_uri") ?? c.redirect) !== c.redirect) throw new OAuthError("invalid_grant", "redirect_uri doesn't match");
        const verifier = f.get("code_verifier") ?? "";
        if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || h(verifier) !== c.challenge) throw new OAuthError("invalid_grant", "PKCE check failed");
        const res = f.get("resource"); if (res && res !== c.resource) throw new OAuthError("invalid_target", "Different resource than the one allowed");
        const g: Grant = { id: `wg_${rnd(10)}`, relay: c.relay, client: clientId, clientName: client.client_name, created: now(), lastUsed: now(), scope: c.scope };
        s.grants[g.id] = g;
        return issue(g);
      }
      if (gt === "refresh_token") {
        const raw = f.get("refresh_token") ?? "";
        const t = s.tokens[h(raw)];
        const g = t ? s.grants[t.grant] : undefined;
        if (!t || t.kind !== "refresh" || t.exp < now() || !g || g.client !== clientId) throw new OAuthError("invalid_grant", "Sign in again");
        delete s.tokens[h(raw)];
        return issue(g);
      }
      throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token");
    },
    /** RFC 7009: always "ok"; a refresh token ends the whole grant. */
    revokeToken(raw: string) { const t = s.tokens[h(raw)]; if (!t) return; if (t.kind === "refresh") endGrant(t.grant); else { delete s.tokens[h(raw)]; touch(); } },
    /** Does this bearer token open this shared project? */
    check(raw: string | undefined, relay: string): boolean {
      if (!raw || !raw.startsWith("wat_")) return false;
      const t = s.tokens[h(raw)];
      const g = t ? s.grants[t.grant] : undefined;
      if (!t || t.kind !== "access" || t.exp < now() || !g || g.relay !== relay) return false;
      if (now() - g.lastUsed > 60_000) { g.lastUsed = now(); touch(); }
      return true;
    },
    grants: (relay: string) => Object.values(s.grants).filter((g) => g.relay === relay).sort((a, b) => b.created - a.created),
    revokeGrant(relay: string, id: string): boolean { const g = s.grants[id]; if (!g || g.relay !== relay) return false; endGrant(id); return true; },
    revokeRelay(relay: string) { for (const g of Object.values(s.grants)) if (g.relay === relay) endGrant(g.id); },
    flush: () => { dirty = true; save(); },
  };
}
export type McpOAuth = ReturnType<typeof createMcpOAuth>;

const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The page the person sees while Wren asks them: polls, then goes back to the agent. */
export function waitingPage(p: { id: string; poll: string; client: string; host: string; project: string; open: boolean }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Allow ${esc(p.client)} in Wren</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f2f2f7;color:#1c1c1e}main{background:#fff;padding:30px;border-radius:22px;box-shadow:0 10px 40px rgba(0,0,0,.08);width:min(380px,88vw);display:grid;gap:12px;text-align:center}h1{font-size:20px;margin:0}p{margin:0;color:#6e6e73;font-size:15px}.dot{width:44px;height:44px;margin:4px auto;border-radius:50%;border:4px solid rgba(10,132,255,.2);border-top-color:#0a84ff;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}.bad{color:#ff3b30}b{color:#1c1c1e}@media (prefers-color-scheme:dark){body{background:#000;color:#fff}main{background:#1c1c1e}b{color:#fff}p{color:#98989d}}</style></head>
<body><main><div class="dot" id="dot"></div><h1>Allow <b>${esc(p.client)}</b>?</h1><p id="msg">${p.open ? `Wren is asking you in the <b>${esc(p.project)}</b> window: tap <b>Allow</b> there.` : `Open <b>${esc(p.project)}</b> in Wren and turn on <b>Agents → Share with agents</b>: Wren will ask you there.`}</p><p style="font-size:13px">It will be able to work on this one project${p.host ? `, then send you back to ${esc(p.host)}` : ""}.</p></main>
<script>(function(){var u=${JSON.stringify(`/oauth2/authorize/wait?r=${encodeURIComponent(p.id)}&s=${encodeURIComponent(p.poll)}`)};function t(){fetch(u,{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){if(j.location){location.replace(j.location);return}if(j.status==="expired"){document.getElementById("dot").style.display="none";var m=document.getElementById("msg");m.className="bad";m.textContent="This sign-in timed out. Start again from the agent.";return}if(j.open!==undefined){document.getElementById("msg").innerHTML=j.open?${JSON.stringify(`Wren is asking you in the <b>${esc(p.project)}</b> window: tap <b>Allow</b> there.`)}:${JSON.stringify(`Open <b>${esc(p.project)}</b> in Wren and turn on <b>Agents → Share with agents</b>: Wren will ask you there.`)}}setTimeout(t,1200)},function(){setTimeout(t,2500)})}t()})();</script></body></html>`;
}
export const errorPage = (msg: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wren sign-in</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 -apple-system,system-ui,sans-serif;background:#f2f2f7}main{background:#fff;padding:28px;border-radius:20px;width:min(360px,88vw)}h1{font-size:19px;margin:0 0 8px}</style></head><body><main><h1>Couldn't sign the agent in</h1><p>${esc(msg)}</p></main></body></html>`;
