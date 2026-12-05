import { connectionById, oneClickAccountFrom, oneClickBase, oneClickById, oneClickKeep, digPath, updateApi, updateConnection, type IntegrationRef, type Project } from "../../../../packages/core/src/index.ts";
import { loadServer } from "../agents/agents.ts";
import { native, pkcePair } from "./oauth.ts";
import { vaultGet, vaultSet } from "./vault.ts";

/**
 * v1.0d one-click sign-in. Wren's own OAuth apps live on JXCode Connect (client secrets never leave it). The user
 * presses Connect, approves at Google / Slack / Notion…, and Connect keeps the tokens in its vault. The studio only
 * keeps an app key (wk_…) for the connection: Test + Preview run through Connect's /vault/call, exported apps get
 * fresh tokens from /vault/token with the same key (the export fills it into .env.local).
 */

/** Wren's own Connect server. A self-hosted one (Agents → Connect server) takes over when set. */
export const WREN_CONNECT = "https://wren.osian.tech";
export const connectBase = () => (loadServer().url.trim() || WREN_CONNECT).replace(/\/+$/, "");
const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };

interface NativeConnect { connectOAuth?: (startUrl: string, state: string) => Promise<{ code?: string; error?: string; error_description?: string; accounts_server?: string }> }
const nat = () => native() as (ReturnType<typeof native> & NativeConnect) | undefined;

interface Reply { status: number; ok: boolean; text: string; type: string; vault: boolean }
/** POST JSON to Connect: the desktop app's main process (no CORS), else fetch. */
export async function post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const init = { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body) };
  const n = native();
  if (n?.fetch) {
    const r = await n.fetch(url, init);
    const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return { status: r.status, ok: r.status < 400, text: r.text, type: h["content-type"] ?? "", vault: h["x-wren-vault"] === "1" };
  }
  let res: Response;
  try { res = await fetch(url, init); } catch { throw new Error(`Couldn't reach JXCode Connect at ${hostOf(url)}. Check your connection.`); }
  return { status: res.status, ok: res.ok, text: await res.text(), type: res.headers.get("content-type") ?? "", vault: res.headers.get("x-wren-vault") === "1" };
}
const parse = (t: string): Record<string, unknown> => { try { const v = JSON.parse(t) as unknown; return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { return {}; } };

/** Which sign-ins this Connect server has OAuth apps for, and whether each app is verified (cached for a minute). */
export type ProviderInfo = Map<string, { verified: boolean }>;
let provCache: { base: string; at: number; info: Promise<ProviderInfo | null> } | null = null;
export function connectProviderInfo(base = connectBase()): Promise<ProviderInfo | null> {
  if (provCache && provCache.base === base && Date.now() - provCache.at < 60_000) return provCache.info;
  const info = (async () => {
    try {
      const n = native();
      const text = n?.fetch ? (await n.fetch(`${base}/oauth/providers`, { method: "GET", headers: { Accept: "application/json" } })).text : await (await fetch(`${base}/oauth/providers`)).text();
      const list = parse(text).providers;
      if (!Array.isArray(list)) return null;
      return new Map(list.map((p) => { const x = p as { id?: unknown; verified?: unknown }; return [String(x.id), { verified: x.verified !== false }] as const; }));
    } catch { return null; }
  })();
  provCache = { base, at: Date.now(), info };
  return info;
}
export const connectProviders = (base = connectBase()): Promise<Set<string> | null> => connectProviderInfo(base).then((m) => (m ? new Set(m.keys()) : null));

const BASIC = /^(openid|email|profile)$/;
/**
 * "on" | "soon" for a one-click service (null while unknown or when Connect can't be reached: never block on that).
 * Soon = Wren's OAuth app for it isn't registered yet, or (Google) it needs scopes Google hasn't verified Wren for.
 */
export function serviceStatus(info: ProviderInfo | null, service: string | undefined): "on" | "soon" | null {
  if (!info || !service) return null;
  const t = oneClickById(service);
  const provider = t?.provider ?? service;
  const p = info.get(provider);
  if (!p) return "soon";
  if (!p.verified && (t?.scopes ?? []).some((s) => !BASIC.test(s))) return "soon";
  return "on";
}

const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let cancelWait: (() => void) | null = null;
export const cancelOneClick = () => cancelWait?.();

export interface OneClickResult { key: string; access_token: string; raw: Record<string, unknown>; scope?: string; url: string }

/** The whole sign-in: popup (web) or system browser (desktop) → Connect → provider → back, tokens into the vault. */
/** The sign-in window: popup (web) or system browser (desktop) → Connect → provider → back with a code. Call from a click. */
export async function connectAuthorize(o: { provider: string; scopes: string[]; name: string; purpose?: "account" }): Promise<{ base: string; state: string; verifier: string; code: string; accounts_server?: string }> {
  const base = connectBase();
  const n = nat();
  const desktop = !!n?.connectOAuth;
  // Open the window right away: browsers only allow pop-ups straight from the click.
  const popup = desktop ? null : window.open("about:blank", "wren-oauth", "width=520,height=720");
  if (!desktop && !popup) throw new Error("The sign-in window was blocked: allow pop-ups for Wren and try again.");
  try {
    if (popup) { try { popup.document.title = "Connecting…"; popup.document.body.style.cssText = "margin:0;background:#1C1E26"; } catch { /* cross-origin already */ } }
    const { verifier, challenge } = await pkcePair();
    const state = b64url(crypto.getRandomValues(new Uint8Array(18)));
    const start = new URL(`${base}/oauth/start`);
    start.searchParams.set("provider", o.provider);
    start.searchParams.set("state", state);
    start.searchParams.set("challenge", challenge);
    if (!desktop) start.searchParams.set("origin", location.origin);
    start.searchParams.set("scope", o.scopes.join(" "));
    if (o.purpose) start.searchParams.set("purpose", o.purpose);
    let got: { code?: string | null; error?: string | null; error_description?: string | null; accounts_server?: string | null };
    if (desktop) got = await n!.connectOAuth!(start.toString(), state);
    else {
      popup!.location.href = start.toString();
      const origin = new URL(base).origin;
      got = await new Promise((resolve, reject) => {
        let closedAt = 0;
        const timer = setTimeout(() => done(new Error("Sign-in timed out")), 5 * 60_000);
        const watch = setInterval(() => {
          if (!popup!.closed) return;
          closedAt ||= Date.now();
          // Some providers (Square, …) cut the link to this window, so it looks closed while sign-in carries on:
          // the callback page then hands back over BroadcastChannel / storage instead. Give it time before giving up.
          if (Date.now() - closedAt > 45_000) done(new Error("The sign-in window was closed before it finished"));
        }, 500);
        const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("wren-oauth") : null;
        const take = (d: { type?: string; state?: string } | null) => { if (d?.type === "wren-oauth" && d.state === state) done(null, d as typeof got); };
        if (bc) bc.onmessage = (e) => take(e.data as { type?: string; state?: string } | null);
        const onStore = (e: StorageEvent) => { if (e.key === "wren-oauth" && e.newValue) { try { take(JSON.parse(e.newValue)); } catch { /* not ours */ } } };
        window.addEventListener("storage", onStore);
        const onMsg = (e: MessageEvent) => {
          const d = e.data as { type?: string; state?: string } | null;
          if (e.origin !== origin || d?.type !== "wren-oauth" || d.state !== state) return;
          done(null, e.data as typeof got);
        };
        function done(err: Error | null, v?: typeof got) {
          clearTimeout(timer); clearInterval(watch); window.removeEventListener("message", onMsg); window.removeEventListener("storage", onStore); try { bc?.close(); } catch { /* closed */ } cancelWait = null;
          if (err) reject(err); else resolve(v!);
        }
        cancelWait = () => done(new Error("Cancelled"));
        window.addEventListener("message", onMsg);
      });
    }
    if (got.error === "not_configured") throw new Error(`${o.name} sign-in isn't switched on at ${hostOf(base)} yet`);
    if (got.error) throw new Error(got.error === "access_denied" ? "Sign-in was cancelled" : got.error_description || got.error);
    if (!got.code) throw new Error("No sign-in code came back");
    return { base, state, verifier, code: got.code, ...(got.accounts_server ? { accounts_server: got.accounts_server } : {}) };
  } finally {
    cancelWait = null;
    try { if (popup && !popup.closed) popup.close(); } catch { /* gone */ }
  }
}

export async function oneClickSignIn(o: { provider: string; scopes: string[]; label: string; name: string }): Promise<OneClickResult> {
  const { base, state, verifier, code, accounts_server } = await connectAuthorize(o);
  {
    const relayKey = loadServer().url.trim() ? loadServer().relayKey : "";
    const r = await post(`${base}/oauth/token`, { provider: o.provider, state, code, verifier, vault: true, label: o.label, ...(accounts_server ? { accounts_server } : {}) }, relayKey ? { "X-Wren-Key": relayKey } : {});
    const body = parse(r.text);
    if (r.status === 404 && body.error === "unknown_provider") throw new Error(`${o.name} sign-in isn't switched on at ${hostOf(base)} yet`);
    if (r.status === 403) throw new Error(`${hostOf(base)} doesn't accept sign-ins from this studio address yet`);
    if (!r.ok || typeof body.key !== "string") throw new Error(String(body.message ?? `Sign-in didn't finish (${r.status})`));
    return { key: body.key, access_token: String(body.access_token ?? ""), raw: (body.raw as Record<string, unknown>) ?? {}, ...(typeof body.scope === "string" ? { scope: body.scope } : {}), url: base };
  }
}

/** Run one request with the connection's vault token, through Connect (so browsers' CORS rules don't matter). */
export async function vaultCall(url: string, key: string, req: { url: string; method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; ok: boolean; text: () => Promise<string>; vaultError?: string }> {
  const r = await post(`${url}/vault/call`, { key, url: req.url, method: req.method, headers: req.headers, ...(req.body !== undefined ? { body: req.body } : {}) });
  const vaultError = r.vault ? String(parse(r.text).message ?? `JXCode Connect said ${r.status}`) : undefined;
  return { status: r.status, ok: r.ok, text: async () => r.text, ...(vaultError ? { vaultError } : {}) };
}

/** Sign in for one connection and store everything: app key on this device, account + base URL in the project. */
export async function connectOneClick(project: Project, c: IntegrationRef, commit: (fn: (p: Project) => Project) => void): Promise<string | undefined> {
  const t = oneClickById(c.provider);
  const prov = c.api?.connect?.provider ?? t?.provider;
  if (!prov) throw new Error("This connection doesn't use one-click sign-in");
  const name = t?.name ?? c.name ?? prov;
  const r = await oneClickSignIn({ provider: prov, scopes: c.api?.connect?.scopes ?? t?.scopes ?? [], label: `${project.name} · ${name}`, name });
  const old = await vaultGet(project.id, c.id);
  if (old.WREN_KEY && old.WREN_KEY !== r.key) void post(`${c.config.connectUrl || r.url}/vault/revoke`, { key: old.WREN_KEY }).catch(() => undefined);
  await vaultSet(project.id, c.id, { WREN_KEY: r.key, ACCESS_TOKEN: undefined, REFRESH_TOKEN: undefined, EXPIRES_AT: undefined });
  const base = t ? oneClickBase(t, r.raw) : null;
  const account = t ? oneClickAccountFrom(t, r.raw) : undefined;
  // Save what the sign-in told us right away; the "connected as" lookup below can be slow and is optional.
  commit((p) => {
    const cur = connectionById(p, c.id);
    if (!cur) return p;
    const keep = t ? oneClickKeep(t, r.raw) : {};
    let q = updateConnection(p, c.id, { config: { ...cur.config, ...keep, connectUrl: r.url, connectedAt: new Date().toISOString().slice(0, 10), ...(account ? { account } : {}) } });
    if (base && cur.api && cur.api.baseUrl !== base) q = updateApi(q, c.id, { baseUrl: base });
    return q;
  });
  if (!account && t?.account) {
    const where = t.account;
    void (async () => {
      try {
        const res = await vaultCall(r.url, r.key, { url: where.path, method: "GET", headers: { Accept: "application/json" } });
        if (!res.ok) return;
        const v = digPath(parse(await res.text()), where.field);
        if (typeof v !== "string" && typeof v !== "number") return;
        commit((p) => { const cur = connectionById(p, c.id); return cur ? updateConnection(p, c.id, { config: { ...cur.config, account: String(v) } }) : p; });
      } catch { /* the label is optional */ }
    })();
  }
  return account;
}

/** Disconnect: the key stops working everywhere (studio + published apps), then it's forgotten here. */
export async function disconnectOneClick(project: Project, c: IntegrationRef, commit: (fn: (p: Project) => Project) => void): Promise<void> {
  const v = await vaultGet(project.id, c.id);
  if (v.WREN_KEY) await post(`${c.config.connectUrl || connectBase()}/vault/revoke`, { key: v.WREN_KEY }).catch(() => undefined);
  await vaultSet(project.id, c.id, { WREN_KEY: undefined, ACCESS_TOKEN: undefined, EXPIRES_AT: undefined });
  commit((p) => { const cur = connectionById(p, c.id); return cur ? updateConnection(p, c.id, { config: Object.fromEntries(Object.entries(cur.config).filter(([k]) => k !== "account" && k !== "connectedAt")) }) : p; });
}
