/**
 * Wren Connect: the small always-on server (Dhyanam's Hostinger KVM). No dependencies, one file once bundled.
 *  - MCP relay: a studio tab (web or desktop) shares its project; agents reach it at /mcp/<relay>.
 *      POST /relay/start            {tabToken?, agentToken?, name?} -> {relay, tabToken, agentToken, mcpUrl, mcpUrlWithKey}
 *      GET  /relay/<id>/events?t=   the tab's SSE stream: hello | open | msg | close | replaced
 *      POST /relay/<id>/send?t=     tab -> agents: {conn, msg, related?} or a list of them
 *      POST /relay/<id>/drop?t=     {conn}: end one agent session    POST /relay/<id>/stop?t=  stop sharing
 *      /mcp/<id>  (Bearer agentToken)  or  /mcp/<id>/<agentToken>   MCP Streamable HTTP for agents
 *  - OAuth: holds Wren's client secrets so integrations connect in one click.
 *      GET /oauth/providers   GET /oauth/start   GET /oauth/callback   POST /oauth/token   POST /oauth/refresh
 *  - Wren Sign-in for apps built with Wren: GET /signin/start  /signin/clients  /signin/jwks (see signin.ts).
 *  - Optional: serves the web studio from STUDIO_DIR, so it gets a real https origin.
 *  - GET /health
 */
import { createLibraries, LibError, type Libraries } from "./libraries.ts";
import { purger, visitorIp } from "./cdn.ts";
import { createOAuthApps } from "./oauth-apps.ts";
import { ADMIN_APPS_HTML } from "./admin-apps-page.ts";
import { guarded } from "./netguard.ts";
import { createMcpOAuth, errorPage, OAuthError, waitingPage } from "./mcp-oauth.ts";
import { createPushStore } from "./push.ts";
import { AiError, aiConfig, createAi } from "./ai.ts";
import { createCollab } from "./collab.ts";
import { LIVE_ID, createLive } from "./live.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { aboutHtml, legalFromEnv, privacyHtml, termsHtml } from "./legal.ts";
import { WREN_FAVICON, WREN_MARK_SVG } from "./brand-mark.ts";
import { BRAND } from "../../../packages/core/src/brand.ts";
import { randomBytes, createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync, existsSync } from "node:fs";
import { resolve, extname, sep, join } from "node:path";
import { streamableHttp, type Endpoint } from "../../../packages/mcp/node/http.ts";
import { isReq, isRes, type Id, type Message } from "../../../packages/mcp/src/protocol.ts";
import { hostAllowed, providersFromEnv, type Provider } from "./providers.ts";
import { proxyRoute, targetOk } from "./proxy.ts";
import { stockRoute, stockSources } from "./stock.ts";
import { STARTER_PHOTOS } from "./starter-photos.ts";
import { createAnalytics, type Analytics } from "./analytics.ts";
import { callerOf, createDatabase, type WrenDatabase } from "./database.ts";
import { createVault } from "./vault.ts";
import { createAccounts, type Accounts } from "./accounts.ts";
import { AccessError, createAccess, type Access } from "./access.ts";
import { createMailer, smtpConfig } from "./mailer.ts";
import { ADMIN_ACCESS_HTML } from "./admin-access-page.ts";
import { createRegistry, MAX_PLUGIN_BYTES, type Registry } from "./plugins.ts";
import { createHosting, MAX_UPLOAD, type Hosting } from "./hosting.ts";
import { SIGNIN_AUTH, appOrigin, createSignin, identityOf, isSigninProvider, jwtPayload, type Signin } from "./signin.ts";

export const VERSION = "1.0.0";
declare const __WREN_BUILD__: number | undefined;
/** Release build number (YYYYMMDDHHMM), stamped by build.mjs; the auto-updater compares it with the feed. */
export const BUILD: number = typeof __WREN_BUILD__ === "number" ? __WREN_BUILD__ : 0;

export interface ConnectConfig {
  /** Public base URL, e.g. https://connect.example.com (agents + OAuth redirects use it). */
  publicUrl: string;
  /** Browser origins allowed to swap OAuth codes and talk to /mcp from a page. The public URL's origin is always allowed. */
  origins: string[];
  /** Accept Origin "null" (Wren.html opened from disk, the desktop app). */
  allowFileStudio: boolean;
  /** When set, starting a relay needs `Authorization: Bearer <relayKey>`. */
  relayKey?: string;
  maxRelays: number;
  /** How long an agent's request waits for a closed studio tab before it fails. */
  offlineMs: number;
  /** Relays with no tab and no agents are forgotten after this. */
  relayTtlMs: number;
  studioDir?: string;
  providers: Record<string, Provider>;
  /** Where the token vault lives (data/vault.json + vault.key). */
  dataDir: string;
  /** 32-byte base64url key for the vault; generated into dataDir when unset. */
  vaultKey?: string;
  log: boolean;
}

export function configFromEnv(env: Record<string, string | undefined>): ConnectConfig {
  const port = Number(env.PORT ?? 8787);
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    publicUrl: (env.PUBLIC_URL?.trim() || `http://localhost:${port}`).replace(/\/+$/, ""),
    origins: (env.ALLOWED_ORIGINS ?? "").split(",").map((x) => x.trim().replace(/\/+$/, "")).filter(Boolean),
    allowFileStudio: /^(1|true|yes)$/i.test(env.ALLOW_FILE_STUDIO ?? ""),
    ...(env.RELAY_KEY?.trim() ? { relayKey: env.RELAY_KEY.trim() } : {}),
    maxRelays: num(env.MAX_RELAYS, 200),
    offlineMs: num(env.RELAY_OFFLINE_MS, 15_000),
    relayTtlMs: num(env.RELAY_TTL_HOURS, 24) * 3_600_000,
    ...(env.STUDIO_DIR?.trim() ? { studioDir: resolve(env.STUDIO_DIR.trim()) } : {}),
    providers: providersFromEnv(env),
    dataDir: resolve(env.DATA_DIR?.trim() || "data"),
    ...(env.VAULT_KEY?.trim() ? { vaultKey: env.VAULT_KEY.trim() } : {}),
    log: /^(1|true|yes)$/i.test(env.LOG ?? ""),
  };
}

/* ---------------------------------------------------------------- helpers */

/**
 * Has the provider approved Wren's app for sensitive scopes? Google needs app verification before strangers can grant
 * Sheets / Gmail / Drive / Analytics, so those stay "Coming soon" in the studio until WREN_OAUTH_GOOGLE_VERIFIED=1.
 * Other providers count as verified unless WREN_OAUTH_<ID>_VERIFIED=0.
 */
export const providerVerified = (id: string, env: Record<string, string | undefined> = process.env) => {
  const v = env[`WREN_OAUTH_${id.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_VERIFIED`]?.trim();
  return v ? /^(1|true|yes)$/i.test(v) : id !== "google";
};

const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");
const newToken = () => randomBytes(24).toString("base64url");
export const relayIdFor = (tabToken: string) => b64url(`wren-relay:${tabToken}`).slice(0, 22);
function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage, limit: number): Promise<string | null> {
  const dec = new TextDecoder();
  let raw = "";
  for await (const ch of req) { raw += typeof ch === "string" ? ch : dec.decode(ch, { stream: true }); if (raw.length > limit) return null; }
  return raw + dec.decode();
}
async function readJson(req: IncomingMessage, limit = 1_000_000): Promise<unknown> {
  const raw = await readBody(req, limit);
  if (raw === null) throw Object.assign(new Error("Body too large"), { status: 413 });
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error("Invalid JSON"), { status: 400 }); }
}
const htmlEsc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** JSON that is safe inside an inline <script>. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** Fixed-window limiter per client address. */
function limiter(perMinute: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string) => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + 60_000 }); if (hits.size > 10_000) hits.clear(); return true; }
    h.n += 1;
    return h.n <= perMinute;
  };
}

/* ---------------------------------------------------------------- relay */

interface TabStream { res: ServerResponse; open: boolean }
interface Pending { conn: string; id: Id; timer?: ReturnType<typeof setTimeout> }
interface Relay {
  id: string;
  name: string;
  tabToken: string;
  agentToken: string;
  created: number;
  lastSeen: number;
  tab?: TabStream;
  backlog: { conn: string; msg: Message }[];
  conns: Map<string, { send: (m: Message, related?: Id) => void; agent: string; since: number }>;
  pending: Map<string, Pending>;
  endpoint: Endpoint;
}
const pkey = (conn: string, id: Id) => `${conn}\u0000${typeof id}:${id}`;

export function createConnect(cfg: ConnectConfig) {
  const relays = new Map<string, Relay>();
  const publicOrigin = (() => { try { return new URL(cfg.publicUrl).origin; } catch { return ""; } })();
  const originOk = (o: string) => o === publicOrigin || cfg.origins.includes(o) || (o === "null" && cfg.allowFileStudio) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  const startLimit = limiter(30), oauthLimit = limiter(60), vaultLimit = limiter(600), stockLimit = limiter(240), collectLimit = limiter(900), statsLimit = limiter(240);
  const log = (...a: unknown[]) => { if (cfg.log) console.log(new Date().toISOString(), ...a); };

  // v2.5c agents sign in with OAuth 2.1; the Wren tab answers with one tap.
  const oauth = createMcpOAuth({
    file: join(cfg.dataDir, "mcp-oauth.json"), publicUrl: cfg.publicUrl,
    fetchDoc: (u) => guarded(async () => { const r = await fetch(u, { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(String(r.status)); const t = await r.text(); if (t.length > 20_000) throw new Error("too big"); return JSON.parse(t) as unknown; }),
  });
  const emit = (r: Relay, evt: Record<string, unknown>) => { if (r.tab?.open) r.tab.res.write(`data: ${JSON.stringify(evt)}\n\n`); };

  function failPending(r: Relay, key: string, message: string) {
    const p = r.pending.get(key);
    if (!p) return;
    r.pending.delete(key);
    if (p.timer) clearTimeout(p.timer);
    r.backlog = r.backlog.filter((b) => !(b.conn === p.conn && isReq(b.msg) && b.msg.id === p.id));
    r.conns.get(p.conn)?.send({ jsonrpc: "2.0", id: p.id, error: { code: -32000, message } }, p.id);
  }
  const OFFLINE = "JXCode isn't open for this project right now. Open it in JXCode (Agents → Share with agents) and try again.";
  const armOffline = (r: Relay, key: string) => {
    const p = r.pending.get(key);
    if (p && !p.timer) p.timer = setTimeout(() => failPending(r, key, OFFLINE), cfg.offlineMs);
  };

  function toTab(r: Relay, conn: string, msg: Message) {
    if (isReq(msg)) r.pending.set(pkey(conn, msg.id), { conn, id: msg.id });
    if (r.tab?.open) { emit(r, { type: "msg", conn, msg }); return; }
    if (r.backlog.length >= 1000) { if (isReq(msg)) failPending(r, pkey(conn, msg.id), "Too many queued requests for a closed Wren tab."); return; }
    r.backlog.push({ conn, msg });
    if (isReq(msg)) armOffline(r, pkey(conn, msg.id));
  }

  const approveEvt = (p: { id: string; client: { client_name: string; uri?: string; logo?: string }; redirect: string; exp: number }) => {
    let host = ""; try { const u = new URL(p.redirect); host = u.protocol === "http:" || u.protocol === "https:" ? u.host : u.protocol.replace(/:$/, ""); } catch { /* none */ }
    return { type: "approve", request: p.id, client: p.client.client_name, host, ...(p.client.uri ? { uri: p.client.uri } : {}), expires: p.exp };
  };
  /** /.well-known + /oauth2: the MCP authorization flow. */
  async function mcpAuthRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]): Promise<void> {
    corsFor(req, res, "any");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, MCP-Protocol-Version");
    if (req.method === "OPTIONS") { res.writeHead(204); return void res.end(); }
    const top = parts[0], sub = parts[1] ?? "";
    if (top === ".well-known") {
      if (sub === "oauth-protected-resource") { const rel = parts[2] === "mcp" && parts[3] ? parts[3] : null; return json(res, 200, oauth.protectedResource(rel), { "Cache-Control": "public, max-age=300" }); }
      if (sub === "oauth-authorization-server" || sub === "openid-configuration") return json(res, 200, oauth.serverMetadata(), { "Cache-Control": "public, max-age=300" });
      return json(res, 404, { error: "not_found" });
    }
    const fail = (e: unknown) => { const x = e instanceof OAuthError ? e : null; return json(res, x?.status ?? 400, { error: x?.code ?? "invalid_request", error_description: x?.message ?? (e as Error).message }); };
    if (!(sub === "authorize" && parts[2] === "wait") && !oauthLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    if (sub === "register" && req.method === "POST") { try { return json(res, 201, oauth.register((await readJson(req, 20_000)) as Record<string, unknown>)); } catch (e) { return fail(e); } }
    if (sub === "token" && req.method === "POST") {
      try {
        const raw = (await readBody(req, 20_000)) ?? "";
        const form = String(req.headers["content-type"] ?? "").includes("json") ? new URLSearchParams(Object.entries(JSON.parse(raw || "{}") as Record<string, string>).map(([k, v]) => [k, String(v)])) : new URLSearchParams(raw);
        const bm = /^Basic\s+(.+)$/i.exec(String(req.headers.authorization ?? ""));
        let basic: { id: string; secret: string } | undefined;
        if (bm) { const [i, ...rest] = Buffer.from(bm[1]!, "base64").toString().split(":"); basic = { id: decodeURIComponent(i ?? ""), secret: decodeURIComponent(rest.join(":")) }; }
        return json(res, 200, await oauth.token(form, basic), { Pragma: "no-cache" });
      } catch (e) { return fail(e); }
    }
    if (sub === "revoke" && req.method === "POST") { const f = new URLSearchParams((await readBody(req, 8000)) ?? ""); oauth.revokeToken(f.get("token") ?? ""); return json(res, 200, {}); }
    if (sub === "authorize" && parts[2] === "wait" && req.method === "GET") {
      const id = url.searchParams.get("r") ?? "";
      const rel = oauth.relayOfPending(id);
      const out = oauth.poll(id, url.searchParams.get("s") ?? "");
      return json(res, 200, { ...out, ...(out.status === "waiting" ? { open: !!(rel && relays.get(rel)?.tab?.open) } : {}) });
    }
    if (sub === "authorize" && req.method === "GET") {
      const page = (status: number, body: string) => { res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" }); res.end(body); };
      const out = await oauth.begin(url.searchParams);
      if (out.error) return page(400, errorPage(out.error));
      if (out.redirectError) { res.writeHead(302, { Location: out.redirectError, "Cache-Control": "no-store" }); return void res.end(); }
      const p = out.pending!;
      const r = relays.get(p.relay);
      if (r) emit(r, approveEvt(p));
      log("oauth ask", p.relay, p.client.client_name);
      let host = ""; try { host = new URL(p.redirect).host; } catch { /* custom scheme */ }
      return page(200, waitingPage({ id: p.id, poll: p.poll, client: p.client.client_name, host, project: r?.name ?? "your project", open: !!r?.tab?.open }));
    }
    return json(res, 404, { error: "not_found" });
  }

  function makeRelay(tabToken: string, agentToken: string, name: string): Relay {
    const r: Relay = {
      id: relayIdFor(tabToken), name, tabToken, agentToken, created: Date.now(), lastSeen: Date.now(),
      backlog: [], conns: new Map(), pending: new Map(), endpoint: undefined as unknown as Endpoint,
    };
    r.endpoint = streamableHttp({
      open: (conn, send, req) => {
        const agent = String(req.headers["user-agent"] ?? "").slice(0, 120);
        r.conns.set(conn, { send, agent, since: Date.now() });
        emit(r, { type: "open", conn, agent });
        log("agent open", r.id, conn, agent);
        return {
          receive: (m: Message) => toTab(r, conn, m),
          close: () => {
            for (const [k, p] of [...r.pending]) if (p.conn === conn) { if (p.timer) clearTimeout(p.timer); r.pending.delete(k); }
            r.backlog = r.backlog.filter((b) => b.conn !== conn);
            r.conns.delete(conn);
            emit(r, { type: "close", conn });
            log("agent close", r.id, conn);
          },
        };
      },
      origins: originOk,
      auth: (t) => !!t && (safeEq(t, r.agentToken) || oauth.check(t, r.id)),
      challenge: () => oauth.challenge(r.id),
    });
    return r;
  }

  /** "stopped": the tab asked (it won't reconnect). "shutdown": the server is going down (tabs reconnect + recreate). */
  function stopRelay(r: Relay, why: "stopped" | "expired" | "shutdown" = "stopped") {
    const msg = why === "shutdown" ? "The Connect server is restarting. Try again in a moment." : "Sharing was stopped in Wren.";
    for (const k of [...r.pending.keys()]) failPending(r, k, msg);
    r.endpoint.dropAll();
    if (r.tab?.open) { if (why !== "shutdown") emit(r, { type: "stopped" }); r.tab.open = false; r.tab.res.end(); }
    relays.delete(r.id);
  }

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const r of [...relays.values()]) if (!r.tab?.open && now - r.lastSeen > cfg.relayTtlMs) stopRelay(r, "expired");
  }, 60_000);
  (sweeper as unknown as { unref?: () => void }).unref?.();

  const relayFor = (id: string, t: string | null) => {
    const r = relays.get(id);
    if (!r) return { error: 404 as const };
    if (!t || !safeEq(t, r.tabToken)) return { error: 403 as const };
    return { r };
  };

  async function relayRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) {
    if (parts[1] === "start" && parts.length === 2) {
      if (req.method !== "POST") return json(res, 405, { error: "POST only" });
      if (cfg.relayKey) {
        const t = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
        if (!safeEq(t, cfg.relayKey)) return json(res, 401, { error: "relay_key", message: "This Connect server needs its relay key (Settings → Connect server)." });
      }
      if (!startLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
      const body = (await readJson(req)) as { tabToken?: unknown; agentToken?: unknown; name?: unknown };
      const tabToken = typeof body.tabToken === "string" ? body.tabToken : newToken();
      const agentToken = typeof body.agentToken === "string" ? body.agentToken : newToken();
      if (!TOKEN.test(tabToken) || !TOKEN.test(agentToken)) return json(res, 400, { error: "bad_token", message: "Tokens are 32-128 url-safe characters." });
      const name = typeof body.name === "string" ? body.name.slice(0, 80) : "JXCode project";
      const id = relayIdFor(tabToken);
      let r = relays.get(id);
      if (r) { r.name = name; if (!safeEq(r.agentToken, agentToken)) { r.agentToken = agentToken; r.endpoint.dropAll(); oauth.revokeRelay(id); } }
      else {
        if (relays.size >= cfg.maxRelays) return json(res, 503, { error: "full", message: "This Connect server is sharing too many projects right now." });
        r = makeRelay(tabToken, agentToken, name);
        relays.set(id, r);
        log("relay start", id, name);
      }
      return json(res, 200, { relay: id, tabToken, agentToken, mcpUrl: `${cfg.publicUrl}/mcp/${id}`, mcpUrlWithKey: `${cfg.publicUrl}/mcp/${id}/${agentToken}`, version: VERSION });
    }
    const id = parts[1] ?? "", action = parts[2] ?? "";
    const got = relayFor(id, url.searchParams.get("t") ?? (/^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ""))?.[1] ?? null));
    if (got.error || !got.r) return json(res, got.error ?? 404, { error: got.error === 404 ? "no_relay" : "bad_token", message: got.error === 404 ? "Start sharing again (the Connect server restarted or the link expired)." : "Wrong tab token." });
    const r = got.r;
    if (action === "events" && req.method === "GET") {
      if (r.tab?.open) { emit(r, { type: "replaced" }); r.tab.open = false; r.tab.res.end(); }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("retry: 2000\n\n");
      const tab: TabStream = { res, open: true };
      r.tab = tab;
      r.lastSeen = Date.now();
      emit(r, { type: "hello", relay: r.id, name: r.name, conns: [...r.conns.entries()].map(([conn, c]) => ({ conn, agent: c.agent, since: c.since })) });
      for (const p of oauth.pendingFor(r.id)) emit(r, approveEvt(p));
      const queued = r.backlog.splice(0);
      for (const b of queued) {
        if (isReq(b.msg)) { const p = r.pending.get(pkey(b.conn, b.msg.id)); if (p?.timer) { clearTimeout(p.timer); delete p.timer; } }
        emit(r, { type: "msg", conn: b.conn, msg: b.msg });
      }
      const ping = setInterval(() => { if (tab.open) res.write(": ping\n\n"); }, 15_000);
      req.on("close", () => {
        clearInterval(ping);
        if (r.tab !== tab) return;
        tab.open = false; r.tab = undefined; r.lastSeen = Date.now();
        for (const k of r.pending.keys()) armOffline(r, k); // in-flight work fails unless a tab picks the project up again
        log("tab closed", r.id);
      });
      log("tab open", r.id);
      return;
    }
    // v2.5c agents signed in with OAuth: list + revoke, and the tab's Allow / Deny.
    if (action === "grants" && req.method === "GET") return json(res, 200, { grants: oauth.grants(r.id).map((g) => ({ id: g.id, name: g.clientName, created: g.created, lastUsed: g.lastUsed })) });
    if (action === "grants" && req.method === "DELETE" && parts[3]) { const ok = oauth.revokeGrant(r.id, parts[3]); if (ok) r.endpoint.dropAll(); return json(res, ok ? 200 : 404, { ok }); }
    if (req.method !== "POST") return json(res, 405, { error: "POST only" });
    if (action === "approve") {
      const b = (await readJson(req, 4000)) as { request?: unknown; allow?: unknown };
      const ok = oauth.answer(r.id, String(b.request ?? ""), b.allow === true);
      return json(res, ok ? 200 : 404, ok ? { ok: true } : { error: "gone", message: "That sign-in already finished or timed out." });
    }
    if (action === "send") {
      const body = await readJson(req, 16_000_000);
      const items = (Array.isArray(body) ? body : [body]) as { conn?: unknown; msg?: Message; related?: Id }[];
      let delivered = 0;
      const missing: string[] = [];
      for (const it of items) {
        const conn = typeof it.conn === "string" ? it.conn : "";
        const c = r.conns.get(conn);
        if (!c || !it.msg || typeof it.msg !== "object") { if (conn) missing.push(conn); continue; }
        if (isRes(it.msg) && it.msg.id !== null) {
          // Every agent request is tracked, so an untracked answer was already settled (timed out): drop it.
          const k = pkey(conn, it.msg.id);
          const p = r.pending.get(k);
          if (!p) continue;
          if (p.timer) clearTimeout(p.timer);
          r.pending.delete(k);
        }
        c.send(it.msg, it.related);
        delivered += 1;
      }
      return json(res, 200, { delivered, missing: [...new Set(missing)] });
    }
    if (action === "drop") {
      const { conn } = (await readJson(req)) as { conn?: string };
      if (typeof conn === "string") { for (const [k, p] of [...r.pending]) if (p.conn === conn) failPending(r, k, "Wren reloaded: start a new session."); }
      return json(res, 200, { dropped: typeof conn === "string" && r.endpoint.drop(conn) });
    }
    if (action === "stop") { stopRelay(r); return json(res, 200, { stopped: true }); }
    return json(res, 404, { error: "not_found" });
  }

  /* -------------------------------------------------------------- oauth */

  const pendingAuth = new Map<string, { provider: string; challenge: string; created: number; ret?: string; origin?: string; signin?: { origin: string; nonce: string; verifier: string; app?: string } }>();
  const STATE = /^[A-Za-z0-9_-]{16,128}$/, CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
  const loopback = (u: string) => { try { const x = new URL(u); return x.protocol === "http:" && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(x.hostname) ? x.toString() : null; } catch { return null; } };
  const redirectUri = `${cfg.publicUrl}/oauth/callback`;

  function page(res: ServerResponse, status: number, title: string, body: string, script = "") {
    res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'", "Referrer-Policy": "no-referrer" });
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEsc(title)} · ${BRAND.name}</title><link rel="icon" type="image/svg+xml" href="${WREN_FAVICON}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1C1E26;color:#F3EEE8;font:500 16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 8px}.mark{width:56px;height:56px;margin:0 auto 18px}.mark svg{width:56px;height:56px;display:block;border-radius:14px;box-shadow:0 0 0 1px rgba(243,238,232,.12)}p{color:#C9C3BC;margin:0 0 12px}code{display:block;word-break:break-all;background:#2A2D38;border-radius:10px;padding:12px;font-size:13px;color:#F3EEE8;user-select:all}</style>
<main><div class="mark">${WREN_MARK_SVG}</div><h1>${htmlEsc(title)}</h1>${body}</main>${script ? `<script>${script}</script>` : ""}</html>`);
  }

  /** Zoho signs people in on their own data centre (accounts.zoho.in, .eu, .com.au…); the token call must follow. */
  const zohoHost = (v: unknown) => (typeof v === "string" && /^https:\/\/accounts\.zoho\.(com|in|eu|com\.au|jp|ca|sa|com\.cn)$/.test(v) ? v : null);
  /** The refresh request: the provider's own refresh endpoint when it has one (Figma), else the token endpoint. */
  const refreshCall = (p: Provider, refreshToken: string): [Provider, Record<string, string>] =>
    p.refreshUrl ? [{ ...p, tokenUrl: p.refreshUrl, tokenExtra: {} }, { refresh_token: refreshToken }] : [p, { grant_type: "refresh_token", refresh_token: refreshToken }];
  const withTokenUrl = (p: Provider, meta?: Record<string, string>): Provider => {
    const host = zohoHost(meta?.accountsServer);
    return host && p.id === "zoho" ? { ...p, tokenUrl: `${host}/oauth/v2/token` } : p;
  };

  const vault = createVault({
    dir: cfg.dataDir,
    ...(Number(process.env.VAULT_IDLE_DAYS) > 0 ? { idleDays: Number(process.env.VAULT_IDLE_DAYS) } : {}),
    ...(cfg.vaultKey ? { keyB64: cfg.vaultKey } : {}),
    refresh: async (provider, refreshToken, meta) => {
      const p = cfg.providers[provider];
      if (!p) throw Object.assign(new Error(`${provider} sign-in isn't set up on this Connect server any more`), { status: 503 });
      const r = await tokenCall(...refreshCall(withTokenUrl(p, meta), refreshToken));
      if (!r.ok) throw Object.assign(new Error(`${p.name} refused the refresh: connect again in Wren`), { status: 401, detail: r.data });
      return r.tokens;
    },
  });
  /** The relay key (when set) also guards creating vault entries. */
  const keyOk = (req: IncomingMessage) => {
    if (!cfg.relayKey) return true;
    const k = String(req.headers["x-wren-key"] ?? "") || String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    return !!k && safeEq(k, cfg.relayKey);
  };
  /** Provider answers minus the secrets (the studio still wants Slack's team, Zoho's api_domain, Stripe's account id…). */
  const publicRaw = (raw: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) if (!/^(access_token|refresh_token|id_token|authed_user)$/.test(k)) out[k] = v;
    const au = raw.authed_user as Record<string, unknown> | undefined;
    if (au && typeof au === "object") out.authed_user = { id: au.id, scope: au.scope };
    return out;
  };

  /**
   * Run one API request with a vault token added here: the web studio's Test + Preview for one-click services
   * (most of their APIs don't take browser calls). Only the provider's own API hosts, no redirects, 5 MB max.
   */
  /* PayPal partner: Wren's own app token (client credentials), cached; the seller is named per call. */
  const ppTokens = new Map<string, { token: string; until: number }>();
  async function paypalAppToken(p: Provider): Promise<string> {
    const hit = ppTokens.get(p.id);
    if (hit && hit.until > Date.now()) return hit.token;
    const r = await fetch(p.tokenUrl, { method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${p.clientId}:${p.clientSecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials", signal: AbortSignal.timeout(15_000) });
    const b = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!r.ok || !b.access_token) throw Object.assign(new Error(`PayPal refused Wren's app credentials (${r.status})`), { status: 503 });
    ppTokens.set(p.id, { token: b.access_token, until: Date.now() + Math.max(60, Number(b.expires_in ?? 3600) - 120) * 1000 });
    return b.access_token;
  }
  const b64j = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const ppAssertion = (p: Provider, merchant: string) => `${b64j({ alg: "none" })}.${b64j({ iss: p.clientId, payer_id: merchant })}.`;
  const ppBase = (p: Provider) => p.apiBase ?? "https://api-m.paypal.com";

  async function vaultCall(res: ServerResponse, appKey: string, body: Record<string, unknown>) {
    const info = await vault.info(appKey);
    if (!info) return json(res, 401, { error: "reconnect", message: "This sign-in was removed: connect again in Wren" }, { "X-Wren-Vault": "1" });
    const p = cfg.providers[info.provider];
    if (!p) return json(res, 503, { error: "provider_off", message: `${info.provider} sign-in isn't set up on this Connect server` }, { "X-Wren-Vault": "1" });
    let target: URL;
    try { target = new URL(String(body.url ?? "")); } catch { return json(res, 400, { error: "url" }, { "X-Wren-Vault": "1" }); }
    if (target.protocol !== "https:" && !process.env.PROXY_ALLOW_PRIVATE) return json(res, 403, { error: "url", message: "https only" }, { "X-Wren-Vault": "1" });
    if (!hostAllowed(target.hostname, p.apiHosts)) return json(res, 403, { error: "host", message: `${p.name} tokens only go to ${p.apiHosts.join(", ") || "its own API"}` }, { "X-Wren-Vault": "1" });
    const why = await targetOk(target, process.env.PROXY_ALLOW_PRIVATE === "1");
    if (why) return json(res, 403, { error: "url", message: why }, { "X-Wren-Vault": "1" });
    const method = String(body.method ?? "GET").toUpperCase();
    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) return json(res, 405, { error: "method" }, { "X-Wren-Vault": "1" });
    const headers: Record<string, string> = {};
    if (body.headers && typeof body.headers === "object") for (const [k, v] of Object.entries(body.headers as Record<string, unknown>)) if (/^[A-Za-z0-9-]{1,64}$/.test(k) && !/^(host|cookie|connection|content-length|transfer-encoding|authorization)$/i.test(k)) headers[k] = String(v);
    const payload = typeof body.body === "string" && method !== "GET" ? body.body : undefined;
    const send = async (force: boolean) => {
      if (p.kind === "paypal-partner") {
        const merchant = info.meta?.merchant;
        if (!merchant) throw Object.assign(new Error("This PayPal connection has no seller: connect again in Wren"), { status: 401 });
        if (force) ppTokens.delete(p.id);
        const token = await paypalAppToken(p);
        const bn = process.env.WREN_OAUTH_PAYPAL_BN_CODE;
        return guarded(() => fetch(target.toString(), { method, headers: { Accept: "application/json", ...headers, Authorization: `Bearer ${token}`, "PayPal-Auth-Assertion": ppAssertion(p, merchant), ...(bn ? { "PayPal-Partner-Attribution-Id": bn } : {}) }, ...(payload !== undefined ? { body: payload } : {}), redirect: "manual", signal: AbortSignal.timeout(20_000) }));
      }
      const t = await vault.token(appKey, force);
      return guarded(() => fetch(target.toString(), { method, headers: { Accept: "application/json", ...headers, Authorization: `Bearer ${t.access_token}` }, ...(payload !== undefined ? { body: payload } : {}), redirect: "manual", signal: AbortSignal.timeout(20_000) }));
    };
    let up: Response;
    try {
      up = await send(false);
      if (up.status === 401) up = await send(true);
    } catch (e) {
      const st = (e as { status?: number }).status;
      if (st) return json(res, st, { error: st === 401 ? "reconnect" : "vault_error", message: (e as Error).message }, { "X-Wren-Vault": "1" });
      return json(res, 502, { error: "upstream", message: `Couldn't reach ${target.hostname}: ${(e as Error).message}` }, { "X-Wren-Vault": "1" });
    }
    const text = await up.text();
    if (text.length > 5_000_000) return json(res, 502, { error: "too_big", message: "The API sent back more than 5 MB" }, { "X-Wren-Vault": "1" });
    res.writeHead(up.status, { "Content-Type": up.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" });
    res.end(text);
  }

  /* -------------------------------------------------------------- payment webhook relay (v1.0f) */
  // Wren's platform webhooks (Stripe Connect, Razorpay partner, PayPal partner) arrive here for every seller. Connect
  // checks the provider's signature, finds the stores that belong to that seller, and tells each one "event X
  // happened". The store doesn't trust the message: it fetches the event / payment itself through /vault/call.
  const hookLimit = limiter(1200);
  const hmacHex = (secret: string, msg: string) => createHmac("sha256", secret).update(msg).digest("hex");
  async function relay(provider: string, account: string, msg: Record<string, unknown>): Promise<number> {
    const targets = [...new Set(vault.byMeta(provider, "account", account).map((x) => x.meta.hook).filter((x): x is string => !!x))];
    let ok = 0;
    await Promise.all(targets.map(async (url) => {
      const r = await guarded(() => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Wren-Relay": "1", "User-Agent": `wren-connect/${VERSION}` }, body: JSON.stringify({ provider, ...msg }), redirect: "manual", signal: AbortSignal.timeout(10_000) })).catch(() => null);
      if (r && r.status < 300) ok++;
    }));
    log("hook", provider, String(msg.type ?? ""), `${ok}/${targets.length}`);
    return targets.length ? (ok ? 200 : 502) : 200;
  }
  async function hooksRoute(req: IncomingMessage, res: ServerResponse, provider: string) {
    if (req.method !== "POST") return json(res, 405, { error: "POST only" });
    if (!hookLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const raw = await readBody(req, 1_000_000);
    if (raw === null) return json(res, 413, { error: "too_big" });
    let ev: Record<string, any>;
    try { ev = JSON.parse(raw) as Record<string, any>; } catch { return json(res, 400, { error: "json" }); }
    if (provider === "stripe") {
      const secret = process.env.WREN_STRIPE_WEBHOOK_SECRET;
      if (!secret) return json(res, 503, { error: "not_configured" });
      const sig = String(req.headers["stripe-signature"] ?? "");
      const t = /(?:^|,)t=(\d+)/.exec(sig)?.[1];
      const want = t ? hmacHex(secret, `${t}.${raw}`) : "";
      const ok = !!t && Math.abs(Date.now() / 1000 - Number(t)) < 300 && sig.split(",").some((x) => x.startsWith("v1=") && safeEq(x.slice(3), want));
      if (!ok) return json(res, 400, { error: "bad_signature" });
      if (typeof ev.account !== "string" || typeof ev.id !== "string") return json(res, 200, { ignored: true });
      return json(res, await relay("stripe", ev.account, { type: ev.type, id: ev.id }), { received: true });
    }
    if (provider === "razorpay") {
      const secret = process.env.WREN_RAZORPAY_WEBHOOK_SECRET;
      if (!secret) return json(res, 503, { error: "not_configured" });
      if (!safeEq(hmacHex(secret, raw), String(req.headers["x-razorpay-signature"] ?? ""))) return json(res, 400, { error: "bad_signature" });
      const account = ev.account_id;
      const pay = ev.payload?.payment?.entity;
      if (typeof account !== "string" || !pay?.id) return json(res, 200, { ignored: true });
      return json(res, await relay("razorpay", account, { type: ev.event, id: pay.id, ...(ev.payload?.subscription?.entity?.id ? { subscription: ev.payload.subscription.entity.id } : {}) }), { received: true });
    }
    if (provider === "paypal") {
      const p = Object.values(cfg.providers).find((x) => x.kind === "paypal-partner");
      const hookId = process.env.WREN_PAYPAL_WEBHOOK_ID;
      if (!p || !hookId) return json(res, 503, { error: "not_configured" });
      const h = (k: string) => String(req.headers[k] ?? "");
      const v = await fetch(`${ppBase(p)}/v1/notifications/verify-webhook-signature`, { method: "POST", headers: { Authorization: `Bearer ${await paypalAppToken(p)}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15_000), body: JSON.stringify({ auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"), transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"), webhook_id: hookId, webhook_event: ev }) });
      const ok = ((await v.json().catch(() => ({}))) as { verification_status?: string }).verification_status === "SUCCESS";
      if (!ok) return json(res, 400, { error: "bad_signature" });
      const r = ev.resource ?? {};
      const account = r.payee?.merchant_id ?? ev.resource?.merchant_id;
      if (typeof account !== "string" || typeof r.id !== "string") return json(res, 200, { ignored: true });
      return json(res, await relay("paypal", account, { type: ev.event_type, id: r.id, ...(r.billing_agreement_id ? { subscription: r.billing_agreement_id } : {}) }), { received: true });
    }
    return json(res, 404, { error: "not_found" });
  }

  /* -------------------------------------------------------------- Wren accounts + cloud (v1.0g) */
  let accountsP: Promise<Accounts> | null = null;
  /* -------------------------------------------------------------- Wren Database (v2.4a) */
  let databaseP: Promise<WrenDatabase> | null = null;
  let librariesV: Libraries | null = null;
  const libraries = () => (librariesV ??= createLibraries({ dir: join(cfg.dataDir, "libraries") }));
  const database = () => (databaseP ??= createDatabase({ dir: join(cfg.dataDir, "database") }).catch((e) => { databaseP = null; throw e; }));
  const dbLimit = limiter(600), dbAdminLimit = limiter(240);
  /**
   * /db/<id>/<collection>[/<row>]: apps read + write (any origin, bearer sign-in, rules checked here).
   * /db/<id>/session: a Wren Sign-in identity token → a 30-day database session.
   * /db/create, /db/<id>/config|info|members|admin/<collection>[/<row>|/import]: the owner, from the studio.
   */
  async function databaseRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) {
    const id = parts[1] ?? "";
    const owner = id === "create" || ["config", "info", "members", "admin"].includes(parts[2] ?? "") || (req.method === "DELETE" && parts.length === 2);
    if (owner) { if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" }); }
    else corsFor(req, res, "any");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Wren-Auth");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (!(owner ? dbAdminLimit : dbLimit)(clientIp(req))) return json(res, 429, { error: "slow_down", message: "Too many requests: wait a moment" });
    const d = await database();
    try {
      if (owner) {
        const user = (await accounts()).user(String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
        if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode to use JXCode Database" });
        if (id === "create" && req.method === "POST") { const b = (await readJson(req)) as { project?: string; name?: string }; return json(res, 200, d.create(user.id, String(b.project ?? ""), String(b.name ?? ""))); }
        if (parts.length === 2 && req.method === "DELETE") { d.remove(user.id, id); return json(res, 200, { ok: true }); }
        if (parts[2] === "config" && req.method === "PUT") return json(res, 200, { config: d.configure(user.id, id, await readJson(req, 1_000_000)) });
        if (parts[2] === "info" && req.method === "GET") return json(res, 200, d.info(user.id, id));
        if (parts[2] === "members") {
          if (req.method === "GET") return json(res, 200, { members: d.members(user.id, id) });
          if (req.method === "PUT") { const b = (await readJson(req)) as { email?: string; role?: string | null }; d.setMember(user.id, id, String(b.email ?? ""), b.role ? String(b.role) : null); return json(res, 200, { members: d.members(user.id, id) }); }
        }
        if (parts[2] === "admin" && parts[3]) {
          d.info(user.id, id); // owner check
          const admin = { admin: true as const, key: "admin" as const };
          if (parts[4] === "import" && req.method === "POST") { const b = (await readJson(req, 8_000_000)) as { rows?: unknown[]; replace?: boolean }; return json(res, 200, { imported: d.importRows(user.id, id, parts[3], b.rows ?? [], !!b.replace) }); }
          return await rowsRoute(req, res, url, d, id, parts[3], parts[4], admin);
        }
        return json(res, 404, { error: "not_found" });
      }
      if (parts[2] === "session" && req.method === "POST") {
        const b = (await readJson(req)) as { identity?: string };
        const claims = await (await signin()).verify(String(b.identity ?? ""));
        if (!claims?.sub) return json(res, 401, { error: "signed_out", message: "That sign-in didn't check out: sign in again" });
        const who = { sub: String(claims.sub), ...(claims.email ? { email: String(claims.email).toLowerCase() } : {}), ...(claims.name ? { name: String(claims.name) } : {}) };
        return json(res, 200, { token: d.session(id, who), user: { id: `wren:${who.sub}`, email: who.email ?? "", name: who.name ?? "" } });
      }
      if (!parts[2]) return json(res, 404, { error: "not_found" });
      const caller = await callerOf(d, id, String(req.headers.authorization ?? ""), String(req.headers["x-wren-auth"] ?? "").toLowerCase());
      return await rowsRoute(req, res, url, d, id, parts[2], parts[3], caller);
    } catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: "database", message: (e as Error).message }); }
  }
  async function rowsRoute(req: IncomingMessage, res: ServerResponse, url: URL, d: WrenDatabase, id: string, slug: string, row: string | undefined, caller: Parameters<WrenDatabase["list"]>[2]) {
    if (!row && req.method === "GET") {
      const where: Record<string, string> = {};
      for (const [k, v] of url.searchParams) if (k.startsWith("where.")) where[k.slice(6)] = v;
      const dir = url.searchParams.get("dir");
      return json(res, 200, d.list(id, slug, caller, { where, q: url.searchParams.get("q") ?? "", sort: url.searchParams.get("sort") ?? "", ...(dir === "desc" || dir === "asc" ? { dir } : {}), limit: Number(url.searchParams.get("limit")) || 50, offset: Number(url.searchParams.get("offset")) || 0, mine: url.searchParams.get("mine") === "1" }));
    }
    if (!row && req.method === "POST") { const b = (await readJson(req, 200_000)) as { data?: unknown }; return json(res, 201, d.insert(id, slug, b.data ?? b, caller)); }
    if (row && req.method === "GET") return json(res, 200, d.get(id, slug, row, caller));
    if (row && (req.method === "PATCH" || req.method === "PUT")) { const b = (await readJson(req, 200_000)) as { data?: unknown }; return json(res, 200, d.update(id, slug, row, b.data ?? b, caller)); }
    if (row && req.method === "DELETE") { d.remove_row(id, slug, row, caller); return json(res, 200, { ok: true }); }
    return json(res, 405, { error: "method" });
  }

  let analyticsP: Promise<Analytics> | null = null;
  const analytics = () => (analyticsP ??= createAnalytics({ dir: join(cfg.dataDir, "analytics") }).catch((e) => { analyticsP = null; throw e; }));
  /** Wren Analytics (v1.0l): /a/c collects from visitors' browsers; the rest is for the site's owner (Wren account). */
  async function analyticsRoute(req: IncomingMessage, res: ServerResponse, url: URL, action: string) {
    if (action === "c") {
      corsFor(req, res, "any");
      if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
      if (req.method !== "POST") return json(res, 405, { error: "Use POST" });
      const raw = collectLimit(clientIp(req)) ? await readBody(req, 4096).catch(() => null) : null;
      if (raw) (await analytics()).collect(raw, String(req.headers["user-agent"] ?? ""));
      res.writeHead(204); return res.end();
    }
    if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (!statsLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const user = (await accounts()).user(String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode to see analytics" });
    const an = await analytics();
    try {
      if (action === "sites" && req.method === "POST") {
        const b = (await readJson(req)) as { project?: string; name?: string };
        return json(res, 200, an.ensureSite(user.id, String(b.project ?? ""), String(b.name ?? "")));
      }
      const site = url.searchParams.get("site") ?? "";
      if (action === "stats" && req.method === "GET") return json(res, 200, an.stats(user.id, site, Number(url.searchParams.get("days")) || 30));
      if (action === "ab" && req.method === "GET") {
        const [kind, ...rest] = String(url.searchParams.get("goal") ?? "event:").split(":");
        return json(res, 200, { variants: an.experiment(user.id, site, url.searchParams.get("key") ?? "", { kind: kind === "page" ? "page" : "event", value: rest.join(":") }, Number(url.searchParams.get("from")) || 0) });
      }
    } catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: "analytics", message: (e as Error).message }); }
    return json(res, 404, { error: "not_found" });
  }
  const sitesDomain = (process.env.WREN_SITES_DOMAIN ?? "").trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
  let hostingP: Promise<Hosting> | null = null;
  const hosting = () => (hostingP ??= createHosting({ dir: join(cfg.dataDir, "hosting"), domain: sitesDomain, purge: purger(process.env), onPurge: (_sid, r) => { if (!r.ok) console.warn(`[hosting] CDN purge failed (${r.via}): ${r.error}`); }, ...(process.env.WREN_HOSTING_TOOLCHAIN ? { toolchain: process.env.WREN_HOSTING_TOOLCHAIN } : {}) }).catch((e) => { hostingP = null; throw e; }));
  // Scheduled workflows run inside Wren Hosting, so start it with the server (not on the first site visit).
  if (sitesDomain) void hosting().catch(() => {});
  const hostLimit = limiter(120);
  const ownHost = (() => { try { return new URL(cfg.publicUrl).hostname.toLowerCase(); } catch { return ""; } })();
  /** Sites live on <slug>.<sites domain> and on their own verified domains (anything that isn't this server's address). */
  const isSiteHost = (req: IncomingMessage) => { if (!sitesDomain) return false; const h = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, ""); return !!h && h !== ownHost && h !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$|^\[/.test(h); };
  /** v1.1a Wren Hosting API (signed-in owners), plus the Caddy on-demand TLS check. */
  async function hostRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) {
    const [, a = "", b = "", c = "", d = ""] = parts;
    if (a === "ask") {
      const ip = req.socket?.remoteAddress ?? "";
      if (!/^(::1|127\.|::ffff:127\.)/.test(ip)) return json(res, 403, { error: "local_only" });
      const ok = sitesDomain ? (await hosting()).ask(url.searchParams.get("domain") ?? "") : false;
      res.writeHead(ok ? 200 : 404); return res.end();
    }
    if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (a === "config") return json(res, 200, { enabled: !!sitesDomain, domain: sitesDomain });
    if (!hostLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const user = (await accounts()).user(String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode to publish" });
    const h = await hosting();
    if (a === "slug" && req.method === "GET") return json(res, 200, h.slugFree(String(url.searchParams.get("slug") ?? "")));
    if (a !== "sites") return json(res, 404, { error: "not_found" });
    if (!b && req.method === "GET") return json(res, 200, { domain: sitesDomain, sites: h.list(user.id, url.searchParams.get("project") ?? undefined) });
    if (!b && req.method === "POST") return json(res, 201, h.create(user.id, (await readJson(req)) as Record<string, unknown>));
    if (b && !c && req.method === "PATCH") return json(res, 200, h.update(user.id, b, (await readJson(req)) as Record<string, unknown>));
    if (b && !c && req.method === "DELETE") return json(res, 200, h.remove(user.id, b));
    if (b && c === "unpublish" && req.method === "POST") return json(res, 200, h.unpublish(user.id, b));
    if (b && c === "deploys" && !d && req.method === "GET") return json(res, 200, { deploys: h.deploys(user.id, b) });
    if (b && c === "deploys" && !d && req.method === "POST") {
      const chunks: Buffer[] = []; let n = 0;
      for await (const ch of req) { n += (ch as Buffer).length; if (n > MAX_UPLOAD) return json(res, 413, { error: "too_big", message: "The site is over 120 MB" }); chunks.push(ch as Buffer); }
      return json(res, 202, h.deploy(user.id, b, new Uint8Array(Buffer.concat(chunks)), { production: url.searchParams.get("production") !== "0", message: url.searchParams.get("message") ?? "" }));
    }
    if (b && c === "deploys" && d && req.method === "GET") return json(res, 200, h.deployOf(user.id, b, d));
    if (b && c === "deploys" && d && parts[5] === "promote" && req.method === "POST") return json(res, 200, h.promote(user.id, b, d));
    if (b && c === "env" && req.method === "GET") return json(res, 200, h.env(user.id, b));
    if (b && c === "env" && req.method === "PUT") { const body = (await readJson(req, 400_000)) as { vars?: Record<string, unknown> }; return json(res, 200, h.setEnv(user.id, b, body.vars ?? {})); }
    if (b && c === "logs" && req.method === "GET") return json(res, 200, { lines: h.logs(user.id, b) });
    if (b && c === "domains" && !d && req.method === "GET") return json(res, 200, { domains: await h.domains(user.id, b) });
    if (b && c === "domains" && !d && req.method === "POST") { const body = (await readJson(req)) as { domain?: unknown }; return json(res, 201, await h.addDomain(user.id, b, String(body.domain ?? ""))); }
    if (b && c === "domains" && d && parts[5] === "check" && req.method === "POST") return json(res, 200, await h.checkDomain(user.id, b, d));
    if (b && c === "domains" && d && parts[5] === "primary" && req.method === "POST") return json(res, 200, h.setPrimary(user.id, b, d));
    if (b && c === "primary" && req.method === "DELETE") return json(res, 200, h.setPrimary(user.id, b, null));
    if (b && c === "domains" && d && !parts[5] && req.method === "DELETE") return json(res, 200, h.removeDomain(user.id, b, d));
    return json(res, 404, { error: "not_found" });
  }
  let registryP: Promise<Registry> | null = null;
  const registry = () => (registryP ??= createRegistry({ dir: join(cfg.dataDir, "plugins"), admins: (process.env.WREN_ADMIN_EMAILS ?? "").split(",") }).catch((e) => { registryP = null; throw e; }));
  const pluginLimit = limiter(240);
  /** v1.0p plugin marketplace. Reads are public; publishing and owner actions need a Wren account. */
  async function pluginsRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) {
    const write = req.method !== "GET" && req.method !== "HEAD";
    if (!corsFor(req, res, write || parts[1] === "~mine" ? "trusted" : "any")) return json(res, 403, { error: "origin_not_allowed" });
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Expose-Headers", "X-Wren-Sha256, X-Wren-Version");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (!pluginLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const reg = await registry();
    const signedIn = async () => {
      const u = (await accounts()).user(String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
      if (!u) throw Object.assign(new Error("Sign in to JXCode to publish plugins"), { status: 401 });
      return { id: u.id, username: u.username ?? "", email: u.email, name: u.name };
    };
    const [, id = "", sub = ""] = parts;
    if (!id && req.method === "GET") return json(res, 200, reg.list({ search: url.searchParams.get("q") ?? "", sort: url.searchParams.get("sort") ?? "", limit: Number(url.searchParams.get("limit") ?? 40), offset: Number(url.searchParams.get("offset") ?? 0) }), { "Cache-Control": "public, max-age=30" });
    if (!id && req.method === "POST") {
      const user = await signedIn();
      const b = (await readJson(req, MAX_PLUGIN_BYTES * 2 + 10_000)) as { manifest?: unknown; notes?: unknown };
      const text = typeof b.manifest === "string" ? b.manifest : JSON.stringify(b.manifest ?? null);
      return json(res, 201, reg.publish(user, text, String(b.notes ?? "")));
    }
    if (id === "~mine" && req.method === "GET") return json(res, 200, { plugins: reg.mine(await signedIn()) });
    if (id && !sub && req.method === "GET") { const p = reg.get(id); return p ? json(res, 200, p, { "Cache-Control": "public, max-age=30" }) : json(res, 404, { error: "not_found", message: "No plugin with that id" }); }
    if (id && !sub && req.method === "DELETE") return json(res, 200, reg.remove(await signedIn(), id));
    if (id && (sub === "yank" || sub === "unyank") && req.method === "POST") { const b = (await readJson(req)) as { version?: unknown }; return json(res, 200, reg.yank(await signedIn(), id, String(b.version ?? ""), sub === "yank")); }
    if (id && sub === "report" && req.method === "POST") { const b = (await readJson(req)) as { reason?: unknown }; return json(res, 200, reg.report(await signedIn(), id, String(b.reason ?? ""))); }
    if (id && sub && req.method === "GET") {
      const version = sub === "latest" ? "latest" : sub.replace(/\.wrenplugin$/, "");
      const f = reg.file(id, version, url.searchParams.get("check") !== "1");
      if (!f) return json(res, 404, { error: "not_found", message: "No such plugin version" });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Wren-Sha256": f.sha256, "X-Wren-Version": f.version, "X-Content-Type-Options": "nosniff", "Content-Disposition": `inline; filename="${id}-${f.version}.wrenplugin"` });
      return void res.end(f.data);
    }
    return json(res, 404, { error: "not_found" });
  }
  // v1.1m: live preview on a real phone (studio → here → phones, through server-sent events).
  const live = createLive();
  const liveLimit = limiter(1200);
  async function liveRoute(req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) {
    const [, id = "", sub = "", assetId = ""] = parts;
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    // corsFor sets its own method list; live previews also PUT (edits + files).
    const methods = () => res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (req.method === "OPTIONS") { corsFor(req, res, "trusted"); methods(); res.writeHead(204); return res.end(); }
    if (!liveLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const key = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    try {
      if (id === "start" && req.method === "POST") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        return json(res, 201, await live.start());
      }
      if (!LIVE_ID.test(id)) return json(res, 404, { error: "not_found" });
      if (sub === "phones" && req.method === "GET") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        return json(res, 200, { phones: await live.watching(id, key) });
      }
      if (req.method === "PUT" || req.method === "DELETE") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        methods();
        if (req.method === "DELETE") { await live.stop(id, key); return json(res, 200, { ok: true }); }
        if (sub === "asset") { await live.putAsset(id, key, assetId, String(req.headers["content-type"] ?? ""), await readBytes(req, 15_000_000)); return json(res, 200, { ok: true }); }
        if (!sub) return json(res, 200, { phones: await live.put(id, key, (await readJson(req, 8_500_000)) as Record<string, unknown>) });
      }
      if (req.method === "GET" || req.method === "HEAD") {
        corsFor(req, res, "any");
        if (sub === "events") { if (!live.watch(id, res)) return json(res, 404, { error: "ended", message: "This preview has ended" }); return; }
        if (sub === "project") { const p = live.project(id); if (!p) return json(res, 404, { error: "ended", message: "This preview has ended" }); res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return void res.end(JSON.stringify(p)); }
        if (sub === "asset") { const a = live.asset(id, assetId); if (!a) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": a.type, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" }); return void res.end(req.method === "HEAD" ? undefined : a.bytes); }
        if (!sub) {
          // The phone: the studio itself, which sees /live/<id> and opens as a full-screen player.
          const index = cfg.studioDir ? join(cfg.studioDir, "index.html") : "";
          if (!index || !existsSync(index)) return page(res, 503, "Live preview isn't set up here", "<p>This JXCode Connect server doesn't host the studio (STUDIO_DIR).</p>");
          if (!live.exists(id)) return page(res, 404, "This preview has ended", "<p>Open Preview on your phone in JXCode again for a new code.</p>");
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
          return void res.end(req.method === "HEAD" ? undefined : readFileSync(index));
        }
      }
    } catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 404 ? "ended" : "live_error", message: (e as Error).message }); }
    return json(res, 404, { error: "not_found" });
  }

  // v1.1k-3: push token store for published apps without their own database.
  let pushP: ReturnType<typeof createPushStore> | null = null;
  const pushStore = () => (pushP ??= createPushStore({ dir: join(cfg.dataDir, "push"), ...(process.env.PUSH_MAX_DEVICES ? { maxDevices: Number(process.env.PUSH_MAX_DEVICES) } : {}) }));
  const pushLimit = limiter(3000);
  async function pushRoute(req: IncomingMessage, res: ServerResponse, action: string) {
    if (req.method !== "POST") return json(res, 405, { error: "POST only" });
    if (!pushLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const bearer = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const body = (await readJson(req, 200_000)) as Record<string, unknown>;
    const st = pushStore();
    try {
      if (action === "keys") {
        // The studio, for the signed-in Wren account: one key per project (a new one replaces the old).
        const user = (await accounts()).user(bearer);
        if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode to turn on push" });
        const project = String(body.project ?? "").slice(0, 80);
        if (!project) return json(res, 400, { error: "project" });
        return json(res, 201, { key: await st.mint(user.id, project) });
      }
      if (action === "put") { await st.put(bearer, (body.device ?? {}) as Record<string, never>); return json(res, 200, { ok: true }); }
      if (action === "remove") return json(res, 200, { removed: await st.remove(bearer, Array.isArray(body.tokens) ? body.tokens.map(String) : []) });
      if (action === "find") return json(res, 200, { devices: await st.find(bearer, { ...(body.topic ? { topic: String(body.topic) } : {}), ...(body.user ? { user: String(body.user) } : {}), ...(body.email ? { email: String(body.email) } : {}) }) });
    } catch (e) { const status = (e as { status?: number }).status ?? 500; return json(res, status, { error: status === 401 ? "unknown_key" : "push_error", message: (e as Error).message }); }
    return json(res, 404, { error: "not_found" });
  }
  const accounts = () => (accountsP ??= createAccounts({ dir: join(cfg.dataDir, "accounts") }).catch((e) => { accountsP = null; throw e; }));
  // v2.5g sign-in apps saved from the admin page (merged live; .env ones win)
  const oauthApps = createOAuthApps({ dir: join(cfg.dataDir, "oauth-apps"), env: process.env });
  oauthApps.apply(cfg.providers);
  const adminEmails = () => (process.env.WREN_ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  // v2.8a: email + password accounts, invites, the user cap, Google for admins only.
  const smtp = smtpConfig();
  const sendMail = smtp ? createMailer(smtp) : null;
  let accessP: Promise<Access> | null = null;
  const access = () => (accessP ??= accounts().then((a) => createAccess({ accounts: a, publicUrl: cfg.publicUrl, send: sendMail, admins: adminEmails, log, linuxdoReady: () => !!cfg.providers.linuxdo })).catch((e) => { accessP = null; throw e; }));
  const mailLimit = limiter(Number(process.env.WREN_MAIL_PER_MIN) || 20), passLimit = limiter(Number(process.env.WREN_PASS_PER_MIN) || 60);
  const accessErr = (res: ServerResponse, e: unknown) => {
    if (e instanceof AccessError) return json(res, e.status, { error: e.code, message: e.message });
    throw e;
  };
  async function adminAccessRoute(req: IncomingMessage, res: ServerResponse, parts: string[]): Promise<void> {
    if (req.method === "GET" && !parts[2]) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" }); return void res.end(ADMIN_ACCESS_HTML); }
    if (!oauthLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const bearer = /^Bearer\s+(ws_[A-Za-z0-9_-]+)$/i.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
    const user = bearer ? (await accounts()).user(bearer) : null;
    if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode in this browser first." });
    const admins = adminEmails();
    if (!admins.length) return json(res, 403, { error: "no_admins", message: `Add WREN_ADMIN_EMAILS=${user.email} to the server's .env and restart Wren Connect (one time).` });
    if (!admins.includes(user.email.toLowerCase())) return json(res, 403, { error: "not_admin", message: `${user.email} isn't an admin of this Wren Connect.` });
    const ac = await access();
    try {
      if (req.method === "GET" && parts[2] === "state") return json(res, 200, ac.adminState());
      if (req.method === "PUT" && parts[2] === "settings") { const next = ac.setSettings((await readJson(req, 20_000)) as Record<string, never>); log("access settings changed by", user.email); return json(res, 200, { settings: next }); }
      if (req.method === "POST" && parts[2] === "invites") { const out = ac.createInvites((await readJson(req, 20_000)) as Record<string, unknown>); log("invites made", out.invites.length); return json(res, 200, out); }
      if (req.method === "DELETE" && parts[2] === "invites" && parts[3]) return json(res, 200, { ok: ac.disableInvite(decodeURIComponent(parts[3])) });
      if (req.method === "POST" && parts[2] === "users" && parts[3] && parts[4] === "invites") { const b = (await readJson(req, 20_000)) as { n?: unknown }; return json(res, 200, { granted: ac.grantInvites(decodeURIComponent(parts[3]), Number(b.n) || 1) }); }
    } catch (e) { return accessErr(res, e); }
    return json(res, 405, { error: "method" });
  }
  async function adminAppsRoute(req: IncomingMessage, res: ServerResponse, parts: string[]): Promise<void> {
    if (req.method === "GET" && !parts[2]) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" }); return void res.end(ADMIN_APPS_HTML); }
    if (!oauthLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const bearer = /^Bearer\s+(ws_[A-Za-z0-9_-]+)$/i.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
    const user = bearer ? (await accounts()).user(bearer) : null;
    if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode in this browser first." });
    const admins = adminEmails();
    if (!admins.length) return json(res, 403, { error: "no_admins", message: `Add WREN_ADMIN_EMAILS=${user.email} to the server's .env and restart Wren Connect (one time).` });
    if (!admins.includes(user.email.toLowerCase())) return json(res, 403, { error: "not_admin", message: `${user.email} isn't an admin of this Wren Connect.` });
    if (req.method === "GET" && parts[2] === "list") return json(res, 200, { redirectUri, apps: oauthApps.list() });
    const id = parts[2] ?? "";
    if (req.method === "PUT") {
      try { oauthApps.set(id, (await readJson(req, 20_000)) as Record<string, unknown>, user.email); }
      catch (e) { return json(res, (e as { status?: number }).status ?? 400, { error: "bad_request", message: (e as Error).message }); }
      oauthApps.apply(cfg.providers); log("sign-in app saved", id, "by", user.email);
      return json(res, 200, { ok: true, live: !!cfg.providers[id] });
    }
    if (req.method === "DELETE") { const ok = oauthApps.remove(id); oauthApps.apply(cfg.providers); return json(res, ok ? 200 : 404, { ok }); }
    return json(res, 405, { error: "method" });
  }
  const accountLimit = limiter(600), collabLimit = limiter(3000);
  // v2.0c Wren AI (our own model). Off until WREN_AI_URL points at a running model server.
  const aiCfg = aiConfig();
  const ai = aiCfg ? createAi(aiCfg, { log }) : null;
  const collab = createCollab({ log });
  async function readBytes(req: IncomingMessage, limit: number): Promise<Uint8Array> {
    const parts: Uint8Array[] = []; let n = 0;
    for await (const ch of req) {
      const u = typeof ch === "string" ? new TextEncoder().encode(ch) : (ch as Uint8Array);
      n += u.length;
      if (n > limit) throw Object.assign(new Error("Too big"), { status: 413 });
      parts.push(u);
    }
    const out = new Uint8Array(n); let i = 0;
    for (const x of parts) { out.set(x, i); i += x.length; }
    return out;
  }
  /* v2.5f shared component libraries: /account/libraries[/<lib>[/items|members|files[/<id>]]] */
  async function libraryRoute(req: IncomingMessage, res: ServerResponse, parts: string[], url: URL, who: { id: string; email: string; name: string }) {
    const L = libraries();
    const lib = parts[2] ?? "", what = parts[3] ?? "", id = decodeURIComponent(parts[4] ?? "");
    try {
      if (!lib) {
        if (req.method === "GET") return json(res, 200, { libraries: L.list(who) });
        if (req.method === "POST") return json(res, 200, { library: L.create(who, ((await readJson(req)) as { name?: unknown }).name) });
      } else if (!what) {
        if (req.method === "PATCH") return json(res, 200, { library: L.rename(who, lib, ((await readJson(req)) as { name?: unknown }).name) });
        if (req.method === "DELETE") return json(res, 200, L.remove(who, lib));
      } else if (what === "items") {
        if (!id && req.method === "GET") return json(res, 200, L.items(who, lib, Number(url.searchParams.get("since") ?? 0) || 0));
        if (id && req.method === "PUT") return json(res, 200, { item: L.publish(who, lib, id, (await readJson(req, 6_000_000)) as Record<string, unknown>) });
        if (id && req.method === "DELETE") return json(res, 200, { removed: L.unpublish(who, lib, id) });
      } else if (what === "members") {
        if (!id && req.method === "GET") return json(res, 200, { members: L.members(who, lib) });
        if (!id && req.method === "POST") { const b = (await readJson(req)) as { email?: unknown; role?: unknown }; return json(res, 200, { members: L.share(who, lib, b.email, b.role) }); }
        if (id && req.method === "DELETE") return json(res, 200, { members: L.unshare(who, lib, id) });
      } else if (what === "files") {
        if (!id && req.method === "POST") { const b = (await readJson(req)) as { ids?: unknown }; return json(res, 200, { have: L.hasFiles(who, lib, Array.isArray(b.ids) ? b.ids.map(String).slice(0, 500) : []) }); }
        if (id && req.method === "PUT") {
          const chunks: Buffer[] = []; let size = 0;
          for await (const c of req) { size += (c as Buffer).length; if (size > 16_000_000) return json(res, 413, { error: "too_big", message: "That file is too big for the library" }); chunks.push(c as Buffer); }
          L.putFile(who, lib, id, String(req.headers["content-type"] ?? ""), new Uint8Array(Buffer.concat(chunks)));
          return json(res, 200, { ok: true });
        }
        if (id && req.method === "GET") {
          const f = L.getFile(who, lib, id);
          if (!f) return json(res, 404, { error: "no_file" });
          res.writeHead(200, { "Content-Type": f.type, "Content-Length": String(f.bytes.byteLength), "Cache-Control": "private, max-age=31536000, immutable" });
          return void res.end(Buffer.from(f.bytes));
        }
      }
      return json(res, 405, { error: "method" });
    } catch (e) {
      if (e instanceof LibError) return json(res, e.status, { error: e.code, message: e.message, ...((e as { current?: number }).current ? { current: (e as { current?: number }).current } : {}) });
      throw e;
    }
  }

  async function accountRoute(req: IncomingMessage, res: ServerResponse, parts: string[], url: URL) {
    if (!(parts[1] === "collab" ? collabLimit : accountLimit)(clientIp(req))) return json(res, 429, { error: "slow_down" });
    const a = await accounts();
    const action = parts[1] ?? "";
    if (action === "session" && req.method === "POST") {
      // Sign in to Wren with Google: same PKCE checks as one-click sign-ins, then Google says who this is.
      const body = (await readJson(req)) as Record<string, unknown>;
      const which = body.provider === "linuxdo" ? "linuxdo" : "google";
      const p = cfg.providers[which];
      if (!p) return json(res, 503, { error: "not_configured", message: `${which === "linuxdo" ? "LINUX DO" : "Google"} sign-in isn't switched on on this server yet` });
      const state = String(body.state ?? ""), code = String(body.code ?? ""), verifier = String(body.verifier ?? "");
      const pending = pendingAuth.get(state);
      if (!pending || pending.provider !== which) return json(res, 400, { error: "unknown_state", message: "Sign-in expired. Start again." });
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || b64url(verifier) !== pending.challenge) return json(res, 400, { error: "bad_verifier" });
      pendingAuth.delete(state);
      const r = await tokenCall(p, { grant_type: "authorization_code", code, redirect_uri: redirectUri, ...(p.pkce ? { code_verifier: verifier } : {}) });
      if (!r.ok) return json(res, 502, { error: "token_exchange_failed" });
      if (which === "linuxdo") {
        // v2.8b Sign in with LINUX DO (LINUX DO Connect): same invite + limit rules as email sign-ups.
        const info = await fetch(process.env.WREN_LINUXDO_USERINFO_URL || "https://connect.linux.do/api/user", { headers: { Authorization: `Bearer ${r.tokens.access_token}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
        const who = (await info.json().catch(() => ({}))) as Record<string, unknown>;
        if (!info.ok) return json(res, 502, { error: "profile", message: "LINUX DO didn't say who you are" });
        try { const out = (await access()).linuxdoSignIn(who, body.invite, String(req.headers["user-agent"] ?? "")); log("account sign-in (linuxdo)"); return json(res, 200, out); }
        catch (e) { return accessErr(res, e); }
      }
      const info = await fetch(process.env.WREN_ACCOUNT_USERINFO_URL || "https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${r.tokens.access_token}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      const who = (await info.json().catch(() => ({}))) as { sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
      if (!info.ok || !who.sub || !who.email) return json(res, 502, { error: "profile", message: "Google didn't say who you are" });
      if (who.email_verified === false) return json(res, 403, { error: "unverified", message: "Verify your Google email first" });
      try { (await access()).googleAllowed(who.email, who.sub); } catch (e) { return accessErr(res, e); }
      const out = a.signIn("google", who.sub, { email: who.email, ...(who.name ? { name: who.name } : {}), ...(who.picture ? { picture: who.picture } : {}) }, String(req.headers["user-agent"] ?? ""));
      log("account sign-in");
      return json(res, 200, out);
    }
    if (action === "config" && req.method === "GET") return json(res, 200, (await access()).config());
    if (action === "invite" && req.method === "GET") return json(res, 200, (await access()).peekInvite(url.searchParams.get("code")));
    if (action === "email" && req.method === "POST") {
      const ac = await access(), ip = clientIp(req), step = parts[2] ?? "", agent = String(req.headers["user-agent"] ?? "");
      const b = (await readJson(req, 20_000)) as Record<string, unknown>;
      try {
        if (step === "signup" || step === "forgot") { if (!mailLimit(ip)) return json(res, 429, { error: "slow_down", message: "Too many emails from here. Try again in a minute." }); return json(res, 200, step === "signup" ? await ac.signupStart(b) : await ac.forgot(b)); }
        if (!passLimit(ip)) return json(res, 429, { error: "slow_down", message: "Too many tries. Wait a minute." });
        if (step === "verify") return json(res, 200, ac.signupVerify(b, agent));
        if (step === "signin") return json(res, 200, await ac.signIn(b, agent));
        if (step === "reset") return json(res, 200, await ac.reset(b, agent));
      } catch (e) { return accessErr(res, e); }
      return json(res, 404, { error: "unknown" });
    }
    const token = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const user = a.user(token);
    if (!user) return json(res, 401, { error: "signed_out", message: "Sign in to JXCode again" });
    if (action === "invites" && req.method === "GET") return json(res, 200, (await access()).myInvites(user));
    if (action === "password" && req.method === "PUT") { try { return json(res, 200, await (await access()).changePassword(user, (await readJson(req, 20_000)) as Record<string, unknown>)); } catch (e) { return accessErr(res, e); } }
    const uid = user.id;
    if (action === "me" && req.method === "GET") return json(res, 200, { user, usage: a.usage(uid) });
    if (action === "ai") {
      if (parts[2] === "status" && req.method === "GET") return json(res, 200, ai ? ai.status() : { on: false });
      if (parts[2] === "convert" && req.method === "POST") {
        if (!ai) return json(res, 503, { error: "ai_off", message: "JXCode AI isn't configured on this server yet" });
        const b = (await readJson(req, 200_000)) as { jsx?: string; css?: string };
        try { return json(res, 200, await ai.convert(uid, { jsx: String(b.jsx ?? ""), css: String(b.css ?? "") })); }
        catch (e) { if (e instanceof AiError) return json(res, e.status, { error: e.code, message: e.message }); throw e; }
      }
      return json(res, 404, { error: "not_found" });
    }
    if (action === "profile" && req.method === "PUT") {
      const b = (await readJson(req, 500_000)) as Record<string, unknown>;
      try { return json(res, 200, { user: a.saveProfile(uid, b) }); }
      catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 409 ? "taken" : "profile", message: (e as Error).message }); }
    }
    if (action === "username" && req.method === "GET") return json(res, 200, a.usernameFree(uid, url.searchParams.get("u") ?? ""));
    if (action === "signout" && req.method === "POST") { const b = (await readJson(req)) as { everywhere?: boolean }; a.signOut(token, b.everywhere === true); return json(res, 200, { ok: true }); }
    if (action === "delete" && req.method === "POST") {
      const b = (await readJson(req, 200_000)) as { confirm?: string; vaultKeys?: unknown };
      if (b.confirm !== user.email) return json(res, 400, { error: "confirm", message: "Type your email to delete your account" });
      const gone = a.deleteAccount(uid);
      // v2.5d everything goes: connected services (keys from its cloud projects + the ones this device holds), push,
      // live rooms, then sites, databases, analytics and plugins below.
      const keys = new Set([...gone.vaultKeys, ...(Array.isArray(b.vaultKeys) ? b.vaultKeys : []).map(String).filter((k) => /^wk_[A-Za-z0-9_-]{16,128}$/.test(k)).slice(0, 500)]);
      let revoked = 0;
      for (const k of keys) if (await vault.revoke(k).catch(() => false)) revoked++;
      if (existsSync(join(cfg.dataDir, "push"))) pushStore().deleteOwner(uid);
      collab.dropUser(uid, gone.email);
      if (existsSync(join(cfg.dataDir, "analytics", "analytics.db"))) (await analytics()).deleteOwner(uid);
      if (existsSync(join(cfg.dataDir, "database", "database.db"))) (await database()).deleteOwner(uid);
      if (existsSync(join(cfg.dataDir, "plugins", "plugins.db"))) (await registry()).deleteOwner(uid);
      if (existsSync(join(cfg.dataDir, "hosting", "hosting.db"))) (await hosting()).deleteOwner(uid);
      if (existsSync(join(cfg.dataDir, "libraries", "libraries.db"))) libraries().deleteOwner(uid, gone.email);
      log("account deleted", uid, `${gone.projects.length} projects, ${revoked} connections`);
      return json(res, 200, { deleted: true, projects: gone.projects.length, connections: revoked });
    }
    // v1.3a sharing. Own projects: /account/projects/<id>/members…  Someone else's: /account/shared/<owner>/<id>…
    const fail = (e: unknown) => { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 409 ? "conflict" : st === 403 ? "forbidden" : "share", message: (e as Error).message }); };
    const membersRoute = async (owner: string, id: string, email: string | undefined) => {
      try {
        if (req.method === "GET") return json(res, 200, a.members(uid, owner, id));
        if (req.method === "POST") { const b = (await readJson(req)) as { email?: unknown; role?: unknown }; const out = a.share(uid, owner, id, String(b.email ?? ""), String(b.role ?? "")); collab.kick(`${owner}/${id}`, String(b.email ?? "")); return json(res, 200, { members: out }); }
        if (req.method === "DELETE" && email) { const left = a.unshare(uid, owner, id, decodeURIComponent(email)); collab.kick(`${owner}/${id}`, decodeURIComponent(email)); return json(res, 200, left ? { members: left } : { left: true }); }
      } catch (e) { return fail(e); }
      return json(res, 405, { error: "method" });
    };
    if (action === "projects" && parts[2] && parts[3] === "members") return membersRoute(uid, parts[2], parts[4]);
    // v1.3b live multiplayer: /account/collab/<owner>/<id>/events (stream) + POST /account/collab/<owner>/<id> (edits, presence).
    if (action === "collab") {
      const [, , owner = "", id = "", sub = ""] = parts;
      const role = owner && id ? a.roleOf(uid, owner, id) : null;
      if (!role) return json(res, 404, { error: "not_found", message: "Save the project to JXCode Cloud first" });
      const key = `${owner}/${id}`;
      if (sub === "events" && req.method === "GET") return collab.join(req, res, key, { uid, email: user.email, name: user.name || user.email, picture: user.profile.photo || user.picture, role }, url.searchParams.get("client") ?? "", url.searchParams.get("page") ?? "");
      if (!sub && req.method === "POST") { const r = collab.post(key, uid, (await readJson(req, 9_000_000)) as Record<string, unknown>); return json(res, r.status, r.body); }
      return json(res, 404, { error: "not_found" });
    }
    if (action === "shared") {
      const [, , owner = "", id = "", sub = "", x = ""] = parts;
      if (!owner && req.method === "GET") return json(res, 200, { projects: a.sharedWith(uid) });
      if (!owner || !id) return json(res, 404, { error: "not_found" });
      if (sub === "members") return membersRoute(owner, id, x || undefined);
      if (sub === "files") {
        if (x === "check" && req.method === "POST") {
          if (!a.canFiles(uid, owner, id, false)) return json(res, 404, { error: "not_found" });
          const b = (await readJson(req, 200_000)) as { ids?: unknown };
          return json(res, 200, { have: a.hasFiles(owner, Array.isArray(b.ids) ? b.ids.map(String) : []) });
        }
        if (x && req.method === "PUT") {
          if (!a.canFiles(uid, owner, id, true)) return json(res, 403, { error: "forbidden", message: "You can view this project, not edit it" });
          try { a.putFile(owner, x, String(req.headers["content-type"] ?? ""), await readBytes(req, 16_000_000)); return json(res, 200, { ok: true }); }
          catch (e) { return json(res, (e as { status?: number }).status ?? 500, { error: "upload_failed", message: (e as Error).message }); }
        }
        if (x && req.method === "GET") {
          if (!a.canFiles(uid, owner, id, false)) return json(res, 404, { error: "not_found" });
          const f = a.getFile(owner, x);
          if (!f) return json(res, 404, { error: "not_found" });
          res.writeHead(200, { "Content-Type": f.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
          return res.end(f.bytes);
        }
        return json(res, 404, { error: "not_found" });
      }
      if (!sub && req.method === "GET") { const p = a.getShared(uid, owner, id); return p ? json(res, 200, p) : json(res, 404, { error: "not_found" }); }
      if (!sub && req.method === "PUT") {
        const b = (await readJson(req, 9_000_000)) as { name?: unknown; data?: unknown; base?: unknown; force?: unknown };
        if (!b.data || typeof b.data !== "object") return json(res, 400, { error: "data" });
        try { return json(res, 200, a.putShared(uid, owner, id, String(b.name ?? ""), b.data, typeof b.base === "number" ? b.base : null, b.force === true)); }
        catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 409 ? "conflict" : st === 403 ? "forbidden" : "save_failed", message: (e as Error).message }); }
      }
      return json(res, 404, { error: "not_found" });
    }
    if (action === "projects") {
      const id = parts[2];
      if (!id && req.method === "GET") return json(res, 200, { projects: a.list(uid) });
      if (id && req.method === "GET") { const p = a.get(uid, id); return p ? json(res, 200, p) : json(res, 404, { error: "not_found" }); }
      if (id && req.method === "PUT") {
        const b = (await readJson(req, 9_000_000)) as { name?: unknown; data?: unknown; base?: unknown; force?: unknown };
        if (!b.data || typeof b.data !== "object") return json(res, 400, { error: "data" });
        try { return json(res, 200, a.put(uid, id, String(b.name ?? ""), b.data, typeof b.base === "number" ? b.base : null, b.force === true)); }
        catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 409 ? "conflict" : "save_failed", message: (e as Error).message, ...(st === 409 ? { server: a.list(uid).find((x) => x.id === id) } : {}) }); }
      }
      if (id && req.method === "DELETE") return json(res, 200, { deleted: a.remove(uid, id) });
    }
    if (action === "libraries") return libraryRoute(req, res, parts, url, { id: uid, email: user.email, name: user.name });
    if (action === "files") {
      const id = parts[2];
      if (id === "check" && req.method === "POST") { const b = (await readJson(req, 200_000)) as { ids?: unknown }; return json(res, 200, { have: a.hasFiles(uid, Array.isArray(b.ids) ? b.ids.map(String) : []) }); }
      if (id && req.method === "PUT") {
        try { a.putFile(uid, id, String(req.headers["content-type"] ?? ""), await readBytes(req, 16_000_000)); return json(res, 200, { ok: true }); }
        catch (e) { return json(res, (e as { status?: number }).status ?? 500, { error: "upload_failed", message: (e as Error).message }); }
      }
      if (id && req.method === "GET") {
        const f = a.getFile(uid, id);
        if (!f) return json(res, 404, { error: "not_found" });
        res.writeHead(200, { "Content-Type": f.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
        return res.end(f.bytes);
      }
    }
    return json(res, 404, { error: "not_found" });
  }

  async function vaultRoute(req: IncomingMessage, res: ServerResponse, action: string) {
    if (req.method !== "POST") return json(res, 405, { error: "POST only" });
    if (!vaultLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    // v1.1w: calls carry request bodies (Git sync sends trees + blobs), so they may be bigger.
    const body = (await readJson(req, action === "call" ? 12_000_000 : 300_000)) as Record<string, unknown>;
    const bearer = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const appKey = String(body.key ?? "") || (bearer.startsWith("wk_") ? bearer : "");
    if (action === "token") {
      const who = await vault.info(appKey);
      if (who && cfg.providers[who.provider]?.kind === "paypal-partner") return json(res, 403, { error: "call_only", message: "PayPal connections run through /vault/call: Wren's PayPal token is never handed out" });
      try { return json(res, 200, await vault.token(appKey)); }
      catch (e) { const st = (e as { status?: number }).status ?? 500; return json(res, st, { error: st === 401 ? "reconnect" : "vault_error", message: (e as Error).message }); }
    }
    if (action === "call") return vaultCall(res, appKey, body);
    if (action === "hook") {
      // A published store tells Connect where its webhook lives; provider events for its account are relayed there.
      const who = await vault.info(appKey);
      if (!who) return json(res, 401, { error: "reconnect" });
      let to: URL;
      try { to = new URL(String(body.url ?? "")); } catch { return json(res, 400, { error: "url" }); }
      const allowPrivate = process.env.PROXY_ALLOW_PRIVATE === "1";
      if ((to.protocol !== "https:" && !allowPrivate) || (await targetOk(to, allowPrivate))) return json(res, 400, { error: "url", message: "Webhooks go to a public https address" });
      if (who.meta?.hook !== to.toString()) await vault.setMeta(appKey, { hook: to.toString() });
      return json(res, 200, { ok: true, relay: true });
    }
    if (action === "info") { const i = await vault.info(appKey); return i ? json(res, 200, i) : json(res, 404, { error: "unknown_key" }); }
    if (action === "revoke") return json(res, 200, { revoked: await vault.revoke(appKey) });
    if (action === "link") {
      if (!keyOk(req)) return json(res, 401, { error: "relay_key", message: "This Connect server needs its relay key." });
      const p = cfg.providers[String(body.provider ?? "")];
      if (!p) return json(res, 404, { error: "unknown_provider" });
      try { return json(res, 200, { provider: p.id, ...(await vault.link(p.id, String(body.refresh_token ?? ""), typeof body.label === "string" ? body.label : undefined)) }); }
      catch (e) { return json(res, (e as { status?: number }).status ?? 500, { error: "link_failed", message: (e as Error).message }); }
    }
    return json(res, 404, { error: "not_found" });
  }

  async function tokenCall(p: Provider, params: Record<string, string>) {
    const secret = p.clientSecret;
    const fields: Record<string, string> = { ...p.tokenExtra, ...params, client_id: p.clientId, ...(p.tokenAuth === "body" ? { client_secret: secret } : {}) };
    const headers: Record<string, string> = { Accept: "application/json", "User-Agent": `wren-connect/${VERSION}` };
    if (p.tokenAuth === "basic") headers.Authorization = `Basic ${Buffer.from(`${p.clientId}:${secret}`).toString("base64")}`;
    let url = p.tokenUrl, body: string | undefined;
    if (p.tokenFormat === "json") { headers["Content-Type"] = "application/json"; body = JSON.stringify(fields); }
    else if (p.tokenFormat === "query") { const u = new URL(p.tokenUrl); for (const [k, v] of Object.entries(fields)) u.searchParams.set(k, v); url = u.toString(); }
    else { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(fields).toString(); }
    const r = await fetch(url, { method: "POST", headers, ...(body !== undefined ? { body } : {}) });
    const text = await r.text();
    let data: Record<string, unknown>;
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { data = Object.fromEntries(new URLSearchParams(text)); }
    // Some providers answer 200 with an error body (GitHub, Slack).
    if (!r.ok || data.error || data.ok === false) return { ok: false as const, status: r.status, data };
    const access = (data.access_token ?? (data.authed_user as Record<string, unknown> | undefined)?.access_token) as string | undefined;
    if (!access) return { ok: false as const, status: r.status, data: { error: "no_access_token", ...data } };
    const expiresIn = Number(data.expires_in);
    return {
      ok: true as const,
      tokens: {
        access_token: access,
        ...(typeof data.refresh_token === "string" ? { refresh_token: data.refresh_token } : {}),
        ...(Number.isFinite(expiresIn) && expiresIn > 0 ? { expires_in: expiresIn, expires_at: Date.now() + expiresIn * 1000 } : {}),
        token_type: typeof data.token_type === "string" ? data.token_type : "Bearer",
        ...(typeof data.scope === "string" ? { scope: data.scope } : {}),
        ...(typeof data.id_token === "string" ? { id_token: data.id_token } : {}),
      },
      raw: data,
    };
  }

  function corsFor(req: IncomingMessage, res: ServerResponse, mode: "any" | "trusted"): boolean {
    const o = req.headers.origin ? String(req.headers.origin) : "";
    if (!o) return true;
    if (mode === "trusted" && !originOk(o)) return false;
    res.setHeader("Access-Control-Allow-Origin", mode === "any" ? "*" : o);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-ID");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, WWW-Authenticate");
    res.setHeader("Access-Control-Max-Age", "600");
    return true;
  }

  /* -------------------------------------------------------------- Wren Sign-in (apps built with Wren) */

  let signinP: Promise<Signin> | null = null;
  const signin = () => (signinP ??= createSignin({ dir: cfg.dataDir, issuer: cfg.publicUrl }).catch((e) => { signinP = null; throw e; }));
  const signinAllowed = (origin: string) => {
    const list = (process.env.SIGNIN_ORIGINS ?? "").split(/[\s,]+/).filter(Boolean);
    return !list.length || list.some((x) => x === origin || (x.startsWith("*.") && new URL(origin).hostname.endsWith(x.slice(1))));
  };

  async function signinRoute(req: IncomingMessage, res: ServerResponse, url: URL, action: string) {
    corsFor(req, res, "any");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (action === "jwks") { res.setHeader("Cache-Control", "public, max-age=3600"); return json(res, 200, await (await signin()).jwks()); }
    if (action === "clients") {
      // Public client ids, so the studio can tell Supabase / Firebase to accept Wren's ID tokens.
      const out: Record<string, string> = {};
      for (const id of ["google", "microsoft", "github"]) if (cfg.providers[id]) out[id] = cfg.providers[id]!.clientId;
      return json(res, 200, { issuer: cfg.publicUrl, jwks: `${cfg.publicUrl}/signin/jwks`, clients: out });
    }
    if (action === "start") {
      if (!oauthLimit(clientIp(req))) return page(res, 429, "Slow down", "<p>Too many sign-ins from here. Try again in a minute.</p>");
      const id = url.searchParams.get("provider") ?? "";
      const state = url.searchParams.get("state") ?? "";
      const nonce = url.searchParams.get("nonce") ?? "";
      const origin = appOrigin(url.searchParams.get("origin"));
      // Phone apps built with Wren: the result goes back through the app's own URL scheme (never a web scheme).
      const appRaw = url.searchParams.get("app") ?? "";
      const app = /^[a-z][a-z0-9+.-]{1,40}$/.test(appRaw) && !/^(https?|javascript|data|file|blob|about|vbscript|ftp|ws|wss|intent)$/.test(appRaw) ? appRaw : "";
      if (appRaw && !app) return page(res, 400, "Couldn't start sign-in", "<p>Go back to the app and try again.</p>");
      const p = isSigninProvider(id) ? cfg.providers[id] : undefined;
      if (!STATE.test(state) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !origin) return page(res, 400, "Couldn't start sign-in", "<p>Go back to the app and try again.</p>");
      if (!p && app) { res.writeHead(302, { Location: `${app}://wren-signin#state=${state}&error=not_configured`, "Cache-Control": "no-store" }); return res.end(); }
      if (!p) return page(res, 404, "Not switched on yet", "<p>This sign-in isn't configured on the JXCode server yet.</p>", `(function(){try{window.opener&&window.opener.postMessage(${scriptJson({ type: "wren-signin", state, error: "not_configured" })},${scriptJson(origin)})}catch(e){}})();`);
      if (!signinAllowed(origin)) return page(res, 403, "Not allowed", "<p>This site can't use JXCode Sign-in.</p>");
      const now = Date.now();
      for (const [k, v] of pendingAuth) if (now - v.created > 600_000) pendingAuth.delete(k);
      if (pendingAuth.size > 5000) return page(res, 503, "Busy", "<p>Try again in a minute.</p>");
      const verifier = randomBytes(32).toString("base64url");
      pendingAuth.set(state, { provider: p.id, challenge: b64url(verifier), created: now, signin: { origin, nonce, verifier, ...(app ? { app } : {}) } });
      const how = SIGNIN_AUTH[id as keyof typeof SIGNIN_AUTH];
      const a = new URL(p.authorizeUrl);
      a.searchParams.set("client_id", p.clientId);
      a.searchParams.set("redirect_uri", redirectUri);
      a.searchParams.set("response_type", "code");
      a.searchParams.set("state", state);
      a.searchParams.set("scope", how.scopes.join(" "));
      if (id !== "github") a.searchParams.set("nonce", nonce);
      if (p.pkce) { a.searchParams.set("code_challenge", b64url(verifier)); a.searchParams.set("code_challenge_method", "S256"); }
      for (const [k, v] of Object.entries(how.extra)) a.searchParams.set(k, v);
      res.writeHead(302, { Location: a.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      return res.end();
    }
    return json(res, 404, { error: "not_found" });
  }

  /** Back from the provider: swap the code, work out who it is, hand the result to the app's window only. */
  async function signinCallback(res: ServerResponse, state: string, provider: string, sg: { origin: string; nonce: string; verifier: string; app?: string }, code: string | null, err: string | null) {
    pendingAuth.delete(state);
    const send = (d: Record<string, unknown>) => `(function(){var d=${scriptJson(d)};var m=document.getElementById("m");try{if(window.opener&&!window.opener.closed){window.opener.postMessage(d,${scriptJson(sg.origin)});if(m)m.textContent=d.error?m.textContent:"Signed in. You can close this window.";setTimeout(function(){window.close()},d.error?2500:300);return}}catch(e){}if(m)m.textContent="Go back to the app to continue."})();`;
    /** Phone apps get the result in the fragment of their own scheme (fragments never reach a server log). */
    const toApp = (d: Record<string, unknown>) => {
      const u = (d.user ?? {}) as Record<string, string | undefined>;
      const kv: [string, unknown][] = [...Object.entries(d).filter(([k]) => k !== "type" && k !== "user"), ["email", u.email], ["name", u.name], ["picture", u.picture]];
      const frag = kv.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
      res.writeHead(302, { Location: `${sg.app}://wren-signin#${frag}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      res.end();
    };
    const reply = (status: number, title: string, body: string, d: Record<string, unknown>) => (sg.app ? toApp(d) : page(res, status, title, body, send(d)));
    const fail = (msg: string) => reply(400, "Sign-in didn't finish", `<p id="m">${htmlEsc(msg)}</p>`, { type: "wren-signin", state, error: msg });
    const p = cfg.providers[provider];
    if (!p || !isSigninProvider(provider)) return fail("This sign-in isn't switched on any more.");
    if (!code) return fail(err || "No code came back.");
    const r = await tokenCall(p, { grant_type: "authorization_code", code, redirect_uri: redirectUri, ...(p.pkce ? { code_verifier: sg.verifier } : {}) });
    if (!r.ok) return fail(`${p.name} didn't accept the sign-in. Try again.`);
    const idt = r.tokens.id_token;
    if (idt && jwtPayload(idt).nonce !== sg.nonce) return fail("That sign-in doesn't belong to this window. Try again.");
    let who;
    try { who = await identityOf(provider, r.tokens, { ...(process.env.WREN_SIGNIN_GITHUB_API ? { githubApi: process.env.WREN_SIGNIN_GITHUB_API } : {}) }); }
    catch (e) { return fail((e as Error).message); }
    if (!who.email_verified) return fail("Verify your email with " + p.name + " first.");
    const identity = await (await signin()).issue(who, sg.origin, sg.nonce);
    log("signin", provider, sg.app ? "app" : "web");
    return reply(200, "Signed in", `<p id="m">Finishing up…</p>`, {
      type: "wren-signin", state, provider, identity,
      user: { email: who.email, ...(who.name ? { name: who.name } : {}), ...(who.picture ? { picture: who.picture } : {}) },
      ...(idt && provider !== "github" ? { id_token: idt } : {}),
    });
  }

  async function oauthRoute(req: IncomingMessage, res: ServerResponse, url: URL, action: string) {
    if (action === "providers") {
      return json(res, 200, { providers: Object.values(cfg.providers).map((p) => ({ id: p.id, name: p.name, scopes: p.scopes, pkce: p.pkce, verified: providerVerified(p.id) })), redirectUri });
    }
    if (!oauthLimit(clientIp(req))) return json(res, 429, { error: "slow_down" });
    if (action === "start") {
      const p = cfg.providers[url.searchParams.get("provider") ?? ""];
      if (!p) {
        const st = url.searchParams.get("state") ?? "";
        return page(res, 404, "Not set up yet", "<p>This sign-in isn't switched on on this Connect server yet.</p>", STATE.test(st) ? `(function(){try{if(window.opener){window.opener.postMessage(${scriptJson({ type: "wren-oauth", state: st, error: "not_configured" })},"*");setTimeout(function(){window.close()},1500)}}catch(e){}})();` : "");
      }
      const state = url.searchParams.get("state") ?? "", challenge = url.searchParams.get("challenge") ?? "";
      if (!STATE.test(state) || !CHALLENGE.test(challenge)) return page(res, 400, "Couldn't start sign-in", "<p>Start again from JXCode.</p>");
      const retParam = url.searchParams.get("return");
      const ret = retParam ? loopback(retParam) : null;
      if (retParam && !ret) return page(res, 400, "Couldn't start sign-in", "<p>Return address must be on this computer.</p>");
      // The code goes back only to the Wren window that asked (postMessage to that exact origin), so another website
      // can't open this page and catch the code. Desktop sign-ins return through the loopback address instead.
      const origin = (url.searchParams.get("origin") ?? "").replace(/\/+$/, "");
      if (!ret && !(origin && originOk(origin))) return page(res, 400, "Couldn't start sign-in", "<p>Open JXCode and choose Connect to start a sign-in.</p>");
      const now = Date.now();
      for (const [k, v] of pendingAuth) if (now - v.created > 600_000) pendingAuth.delete(k);
      if (pendingAuth.size > 5000) return page(res, 503, "Busy", "<p>Try again in a minute.</p>");
      pendingAuth.set(state, { provider: p.id, challenge, created: now, ...(ret ? { ret } : { origin }) });
      if (p.kind === "paypal-partner") {
        try {
          const token = await paypalAppToken(p);
          const back = `${cfg.publicUrl}/oauth/callback?state=${encodeURIComponent(state)}`;
          const r = await fetch(`${ppBase(p)}/v2/customer/partner-referrals`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(15_000), body: JSON.stringify({
            tracking_id: state,
            operations: [{ operation: "API_INTEGRATION", api_integration_preference: { rest_api_integration: { integration_method: "PAYPAL", integration_type: "THIRD_PARTY", third_party_details: { features: ["PAYMENT", "REFUND"] } } } }],
            products: ["EXPRESS_CHECKOUT"],
            legal_consents: [{ type: "SHARE_DATA_CONSENT", granted: true }],
            partner_config_override: { return_url: back },
          }) });
          const b = (await r.json().catch(() => ({}))) as { links?: { rel: string; href: string }[] };
          const go = b.links?.find((l) => l.rel === "action_url")?.href;
          if (!r.ok || !go) throw new Error(`PayPal answered ${r.status}`);
          res.writeHead(302, { Location: go, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
          return res.end();
        } catch (e) {
          pendingAuth.delete(state);
          return page(res, 502, "PayPal isn't answering", `<p>${htmlEsc((e as Error).message)}. Try again in a minute.</p>`, `(function(){try{window.opener&&window.opener.postMessage(${scriptJson({ type: "wren-oauth", state, error: "provider_error", error_description: "PayPal isn't answering" })},"*")}catch(e){}})();`);
        }
      }
      const want = url.searchParams.get("scope");
      const scopes = want !== null ? want.split(/[\s,]+/).filter(Boolean) : p.scopes;
      const a = new URL(p.authorizeUrl);
      a.searchParams.set("client_id", p.clientId);
      a.searchParams.set("redirect_uri", redirectUri);
      a.searchParams.set("response_type", "code");
      a.searchParams.set("state", state);
      if (scopes.length) a.searchParams.set("scope", scopes.join(p.scopeSep));
      if (p.pkce) { a.searchParams.set("code_challenge", challenge); a.searchParams.set("code_challenge_method", "S256"); }
      // Signing in to Wren itself: name, email and picture only, nothing kept for later, no repeat consent.
      const account = url.searchParams.get("purpose") === "account" && p.id === "google";
      if (account) a.searchParams.set("scope", "openid email profile");
      for (const [k, v] of Object.entries(p.extra)) if (!account) a.searchParams.set(k, v);
      if (account) a.searchParams.set("prompt", "select_account");
      res.writeHead(302, { Location: a.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      return res.end();
    }
    if (action === "callback") {
      const state = url.searchParams.get("state") ?? "";
      let code = url.searchParams.get("code");
      let error = url.searchParams.get("error");
      let why = url.searchParams.get("error_description");
      const acct = zohoHost(url.searchParams.get("accounts-server"));
      const pending = pendingAuth.get(state);
      if (pending?.signin) return signinCallback(res, state, pending.provider, pending.signin, code, error || why);
      if (pending && cfg.providers[pending.provider]?.kind === "paypal-partner" && !code && !error) {
        // PayPal sends sellers back with merchantIdInPayPal + permissionsGranted. The seller id itself is looked up
        // again by tracking id at token time, so a hand-typed one can't be smuggled in.
        const ok = url.searchParams.get("permissionsGranted") === "true" && !!url.searchParams.get("merchantIdInPayPal");
        if (ok) code = "paypal-onboarded"; else { error = "access_denied"; why = "PayPal permissions weren't granted"; }
      }
      if (pending?.ret) {
        const back = new URL(pending.ret);
        back.searchParams.set("state", state);
        if (code) back.searchParams.set("code", code);
        if (error) back.searchParams.set("error", error);
        if (acct) back.searchParams.set("accounts_server", acct);
        res.writeHead(302, { Location: back.toString(), "Cache-Control": "no-store" });
        return res.end();
      }
      const data = { type: "wren-oauth", state, ...(code ? { code } : {}), ...(acct ? { accounts_server: acct } : {}), ...(error ? { error, ...(why ? { error_description: why } : {}) } : {}) };
      const title = code ? "Connected" : "Sign-in didn't finish";
      const body = code
        ? `<p id="m">Finishing up…</p><div id="manual" hidden><p>Paste this code into Wren:</p><code>${htmlEsc(`${state}.${code}`)}</code></div>`
        : `<p>${htmlEsc(why || error || "No code came back.")}</p>`;
      return page(res, code ? 200 : 400, title, body, `(function(){var d=${scriptJson(data)};var m=document.getElementById("m");try{if(window.opener&&!window.opener.closed){window.opener.postMessage(d,${scriptJson(pending?.origin && pending.origin !== "null" ? pending.origin : cfg.allowFileStudio ? "*" : publicOrigin)});if(m)m.textContent="Connected. You can close this window.";setTimeout(function(){window.close()},400);return}}catch(e){}var same=${scriptJson(!pending?.origin || pending.origin === "null" || pending.origin === publicOrigin)};if(same){try{var bc=new BroadcastChannel("wren-oauth");bc.postMessage(d);bc.close()}catch(e){}try{localStorage.setItem("wren-oauth",JSON.stringify(Object.assign({at:Date.now()},d)));localStorage.removeItem("wren-oauth")}catch(e){}if(m)m.textContent=d.code?"Connected. Head back to Wren, you can close this window.":"Sign-in didn't finish.";setTimeout(function(){window.close()},600);return}if(d.code){if(m)m.hidden=true;var x=document.getElementById("manual");if(x)x.hidden=false}})();`);
    }
    if (action === "token" || action === "refresh") {
      if (req.method !== "POST") return json(res, 405, { error: "POST only" });
      const body = (await readJson(req)) as Record<string, unknown>;
      const p = cfg.providers[String(body.provider ?? "")];
      if (!p) return json(res, 404, { error: "unknown_provider" });
      if (action === "token") {
        const state = String(body.state ?? ""), code = String(body.code ?? ""), verifier = String(body.verifier ?? "");
        const pending = pendingAuth.get(state);
        if (!pending || pending.provider !== p.id) return json(res, 400, { error: "unknown_state", message: "Sign-in expired. Start again." });
        const from = String(req.headers.origin ?? "");
        if (from && pending.origin && from !== pending.origin) return json(res, 403, { error: "origin_mismatch", message: "This sign-in belongs to another window." });
        if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || b64url(verifier) !== pending.challenge) return json(res, 400, { error: "bad_verifier" });
        pendingAuth.delete(state);
        if (!code) return json(res, 400, { error: "no_code" });
        if (p.kind === "paypal-partner") {
          if (body.vault !== true) return json(res, 400, { error: "vault_only" });
          try {
            const token = await paypalAppToken(p);
            if (!p.partnerId) throw new Error("Set WREN_OAUTH_PAYPAL_PARTNER_ID (Wren's PayPal merchant id) on the Connect server");
            const r = await fetch(`${ppBase(p)}/v1/customer/partners/${encodeURIComponent(p.partnerId)}/merchant-integrations?tracking_id=${encodeURIComponent(state)}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
            const b = (await r.json().catch(() => ({}))) as { merchant_id?: string; tracking_id?: string };
            if (!r.ok || !b.merchant_id) throw new Error(`PayPal doesn't know this seller yet (${r.status})`);
            const d = await fetch(`${ppBase(p)}/v1/customer/partners/${encodeURIComponent(p.partnerId)}/merchant-integrations/${encodeURIComponent(b.merchant_id)}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
            const m = (await d.json().catch(() => ({}))) as { payments_receivable?: boolean; primary_email_confirmed?: boolean; primary_email?: string; legal_name?: string };
            const v = await vault.store(p.id, { access_token: "paypal-partner" }, typeof body.label === "string" ? body.label : undefined, { merchant: b.merchant_id, account: b.merchant_id });
            log("oauth token", p.id, "(paypal seller)");
            return json(res, 200, { provider: p.id, key: v.key, access_token: "", raw: { merchant_id: b.merchant_id, payments_receivable: m.payments_receivable !== false, email_confirmed: m.primary_email_confirmed !== false, ...(m.primary_email ? { email: m.primary_email } : {}), ...(m.legal_name ? { legal_name: m.legal_name } : {}) } });
          } catch (e) { return json(res, 502, { error: "paypal_onboarding", message: (e as Error).message }); }
        }
        const keep = body.vault === true;
        const meta: Record<string, string> = {};
        const acct = zohoHost(body.accounts_server);
        if (acct) meta.accountsServer = acct;
        const r = await tokenCall(withTokenUrl(p, meta), { grant_type: "authorization_code", code, redirect_uri: redirectUri, ...(p.pkce ? { code_verifier: verifier } : {}) });
        if (!r.ok) return json(res, 502, { error: "token_exchange_failed", status: r.status, detail: r.data });
        log("oauth token", p.id, keep ? "(vault)" : "");
        if (keep) {
          if (p.metaUrl) {
            const m = await fetch(p.metaUrl, { headers: { Authorization: `${p.metaAuth ?? "Bearer"} ${r.tokens.access_token}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
            const meta = m?.ok ? await m.json().catch(() => null) : null;
            if (meta && typeof meta === "object") r.raw.meta = meta;
          }
          const acctId = p.accountField ? r.raw[p.accountField] : undefined;
          if (typeof acctId === "string" && acctId) meta.account = acctId;
          const v = await vault.store(p.id, r.tokens, typeof body.label === "string" ? body.label : undefined, meta);
          return json(res, 200, { provider: p.id, key: v.key, access_token: v.access_token, ...(v.expires_in ? { expires_in: v.expires_in } : {}), ...(r.tokens.scope ? { scope: r.tokens.scope } : {}), raw: publicRaw(r.raw) });
        }
        return json(res, 200, { provider: p.id, ...r.tokens, raw: r.raw });
      }
      const refresh = String(body.refresh_token ?? "");
      if (!refresh) return json(res, 400, { error: "no_refresh_token" });
      const r = await tokenCall(...refreshCall(p, refresh));
      if (!r.ok) return json(res, 502, { error: "refresh_failed", status: r.status, detail: r.data });
      return json(res, 200, { provider: p.id, ...r.tokens, ...(r.tokens.refresh_token ? {} : { refresh_token: refresh }) });
    }
    return json(res, 404, { error: "not_found" });
  }

  /* -------------------------------------------------------------- studio files */

  const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm" };
  function serveStudio(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
    if (!cfg.studioDir || (req.method !== "GET" && req.method !== "HEAD")) return false;
    let rel: string;
    try { rel = decodeURIComponent(url.pathname); } catch { return false; }
    if (rel.includes("\0")) return false;
    if (rel.endsWith("/")) rel += "index.html";
    const root = cfg.studioDir;
    const file = resolve(root, `.${rel}`);
    if (file !== root && !file.startsWith(root + sep)) return false;
    let st = statSync(file, { throwIfNoEntry: false });
    let served = file;
    // v2.5f the studio's own screens (/p/<project>/..., /profile) are the studio: a refresh lands where you were.
    if (!st?.isFile() && /^\/(p\/[^/]+(\/[a-z]+)?|profile)(\/(index\.html)?)?$/.test(rel)) { served = join(root, "index.html"); st = statSync(served, { throwIfNoEntry: false }); }
    if (!st?.isFile()) return false;
    const type = TYPES[extname(served).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": type.startsWith("text/html") ? "no-cache" : "public, max-age=3600", "X-Content-Type-Options": "nosniff" });
    res.end(req.method === "HEAD" ? undefined : readFileSync(served));
    return true;
  }

  const vaultSweep = setInterval(() => vault.sweep(), 86_400_000);
  (vaultSweep as { unref?: () => void }).unref?.();

  /* -------------------------------------------------------------- router */

  const LEGAL_PATHS: Record<string, "privacy" | "terms" | "about"> = { "/about": "about", "/home": "about", "/privacy": "privacy", "/privacy-policy": "privacy", "/privacy.html": "privacy", "/terms": "terms", "/terms-of-service": "terms", "/tos": "terms", "/terms.html": "terms" };

  /**
   * The visitor's address for rate limits. Only the proxy in front (nginx / Caddy on this machine) is believed, and only
   * the hop it added itself: the LAST X-Forwarded-For entry. Anything earlier in the header is whatever the visitor typed.
   */
  const clientIp = (req: IncomingMessage) => {
    const peer = req.socket?.remoteAddress ?? "";
    if (!/^(::1|127\.|::ffff:127\.)/.test(peer)) return peer || "?";
    const real = String(req.headers["x-real-ip"] ?? "").trim();
    const hops = String(req.headers["x-forwarded-for"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const hop = hops[hops.length - 1] || real || peer || "?";
    return visitorIp(hop, req.headers, process.env); // v2.5b behind Cloudflare: the visitor, not the edge
  };

  const orCodes = new Map<string, { code: string; at: number }>();
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://connect.local");
    const parts = url.pathname.split("/").filter(Boolean);
    const top = parts[0] ?? "";
    try {
      if (isSiteHost(req)) {
        if (await (await hosting()).serve(req, res)) return;
        if (String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "").endsWith(`.${sitesDomain}`)) return page(res, 404, "No site here", "<p>There's no Wren site at this address (yet).</p>");
      }
      // v2.3b Wren Agent's OpenRouter sign-in lands here (OpenRouter adds ?code= to a callback that must have no query).
      // The code is useless without the studio's PKCE verifier, so it's held for the studio to pick up (5 min, once).
      if (top === "agent" && parts[1] === "openrouter" && /^[A-Za-z0-9_-]{16,64}$/.test(parts[2] ?? "")) {
        const ticket = parts[2]!;
        for (const [k, v] of orCodes) if (Date.now() - v.at > 300_000) orCodes.delete(k);
        if (parts[3] === "code") {
          corsFor(req, res, "any");
          if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
          const hit = orCodes.get(ticket);
          if (!hit) return json(res, 404, { error: "not_yet" });
          orCodes.delete(ticket);
          return json(res, 200, { code: hit.code });
        }
        const code = url.searchParams.get("code") ?? "";
        if (code && /^[A-Za-z0-9._~-]{4,512}$/.test(code)) { if (orCodes.size > 2000) orCodes.clear(); orCodes.set(ticket, { code, at: Date.now() }); }
        const ok = !!code;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
        return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wren Agent</title><body style="font:16px/1.5 -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#F2F2F7;color:#1c1c1e"><div style="text-align:center;padding:24px"><div style="font-size:40px">${ok ? "✓" : "!"}</div><h2 style="margin:8px 0">${ok ? "Signed in to OpenRouter" : "OpenRouter didn't send a code"}</h2><p style="color:#5b5b60">${ok ? "Go back to Wren: your agent is ready. You can close this window." : "Close this window and try Sign in with OpenRouter again."}</p></div><script>${ok ? `try{window.opener&&window.opener.postMessage({type:"wren-openrouter",ticket:${JSON.stringify(ticket)}},"*")}catch(e){};setTimeout(function(){try{window.close()}catch(e){}},600);` : ""}</script></body>`);
      }
      if (top === "admin" && parts[1] === "apps") return await adminAppsRoute(req, res, parts);
      if (top === "admin" && (parts[1] === "access" || !parts[1])) return await adminAccessRoute(req, res, ["admin", "access", ...parts.slice(2)]);
      if (top === "host") return await hostRoute(req, res, url, parts);
      if (top === "health") { corsFor(req, res, "any"); return json(res, 200, { ok: true, name: "wren-connect", version: VERSION, build: BUILD, relays: relays.size, oauth: Object.keys(cfg.providers), vault: vault.size(), push: pushP?.size() ?? 0, live: live.size(), stock: stockSources(process.env), studio: !!cfg.studioDir && existsSync(join(cfg.studioDir, "index.html")) }); }
      if (top === "relay") {
        corsFor(req, res, "any");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await relayRoute(req, res, url, parts);
      }
      if (top === ".well-known" && (parts[1] === "oauth-protected-resource" || parts[1] === "oauth-authorization-server" || parts[1] === "openid-configuration")) return await mcpAuthRoute(req, res, url, parts);
      if (top === "oauth2") return await mcpAuthRoute(req, res, url, parts);
      if (top === "mcp") {
        const r = relays.get(parts[1] ?? "");
        if (req.method === "OPTIONS") { if (!corsFor(req, res, "trusted")) { res.writeHead(403); return res.end(); } res.writeHead(204); return res.end(); }
        if (!corsFor(req, res, "trusted")) return json(res, 403, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Origin not allowed" } });
        if (!r || parts.length > 3) return json(res, 404, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "No Wren project is shared at this address. In Wren, open Agents → Share with agents." } });
        if (parts[2]) req.headers.authorization = `Bearer ${parts[2]}`;
        return await r.endpoint(req, res);
      }
      if (top === "proxy") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-ID, X-Wren-Key, X-Wren-Target, X-Wren-Headers");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await proxyRoute(req, res, { ...(cfg.relayKey ? { relayKey: cfg.relayKey } : {}), allowPrivate: process.env.PROXY_ALLOW_PRIVATE === "1", safeEq, limit: () => oauthLimit(clientIp(req)) });
      }
      if (top === "hooks") return await hooksRoute(req, res, parts[1] ?? "");
      if (top === "a") return await analyticsRoute(req, res, url, parts[1] ?? "");
      if (top === "db") return await databaseRoute(req, res, url, parts);
      if (top === "plugins") return await pluginsRoute(req, res, url, parts);
      if (top === "live") return await liveRoute(req, res, url, parts);
      if (top === "push") {
        // Studios mint keys (trusted origins); app servers call put / remove / find server-to-server (no Origin).
        if (req.headers.origin && !corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await pushRoute(req, res, parts[1] ?? "");
      }
      // Wren's starter photos (templates, sections, new image layers): public, cached for a year, any origin.
      if (top === "starter" && req.method === "GET") {
        const b64 = STARTER_PHOTOS[(parts[1] ?? "").replace(/\.webp$/, "")];
        if (!b64) return json(res, 404, { error: "No such photo" });
        const bytes = Buffer.from(b64, "base64");
        res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": bytes.length, "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin", "X-Content-Type-Options": "nosniff" });
        return void res.end(bytes);
      }
      if (top === "stock") {
        // Stock photos (v1.0k): Wren's keys stay here; only studios on trusted origins can search.
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await stockRoute(req, res, url, parts[1] ?? "", { env: process.env, limit: () => stockLimit(clientIp(req)), allowPrivate: process.env.PROXY_ALLOW_PRIVATE === "1", json, readBody });
      }
      if (top === "account") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await accountRoute(req, res, parts, url);
      }
      if (top === "vault") {
        if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed" });
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Wren-Key");
        res.setHeader("Access-Control-Expose-Headers", "X-Wren-Vault");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await vaultRoute(req, res, parts[1] ?? "");
      }
      if (top === "signin") return await signinRoute(req, res, url, parts[1] ?? "");
      if (top === "oauth") {
        const action = parts[1] ?? "";
        if (action === "token" || action === "refresh") {
          if (!corsFor(req, res, "trusted")) return json(res, 403, { error: "origin_not_allowed", message: "Add this studio's address to ALLOWED_ORIGINS on the Connect server." });
          res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Wren-Key");
        } else corsFor(req, res, "any");
        if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
        return await oauthRoute(req, res, url, action);
      }
      // Privacy Policy + Terms (Google OAuth verification needs them on this domain).
      const legalPage = LEGAL_PATHS[url.pathname.replace(/\/+$/, "").toLowerCase()];
      if (legalPage && (req.method === "GET" || req.method === "HEAD")) {
        const info = legalFromEnv(process.env, cfg.publicUrl);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
        return void res.end(req.method === "HEAD" ? undefined : legalPage === "privacy" ? privacyHtml(info) : legalPage === "about" ? aboutHtml(info) : termsHtml(info));
      }
      if (serveStudio(req, res, url)) return;
      if (url.pathname === "/") {
        return page(res, 200, "Wren Connect is running", `<p>Version ${VERSION}. ${relays.size} shared project${relays.size === 1 ? "" : "s"}, ${Object.keys(cfg.providers).length} sign-in provider${Object.keys(cfg.providers).length === 1 ? "" : "s"}.</p><p>Put this address in Wren → Agents → Connect server.</p>`);
      }
      return json(res, 404, { error: "not_found" });
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (status === 500) console.error(e);
      return json(res, status, { error: status === 500 ? "server_error" : "bad_request", message: (e as Error).message });
    }
  }

  return {
    handle,
    relays,
    vault,
    /** Agents connected right now (the updater waits for a quiet moment). */
    activeAgents: () => [...relays.values()].reduce((n, r) => n + r.conns.size, 0),
    close() { clearInterval(sweeper); clearInterval(vaultSweep); for (const r of [...relays.values()]) stopRelay(r, "shutdown"); },
  };
}
