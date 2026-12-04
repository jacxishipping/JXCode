import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Token vault for one-click integrations. When someone signs in through Wren's OAuth app, Connect keeps the
 * tokens here and hands back an app key ("wk_<id>.<secret>"). The studio and every published app send that key
 * to /vault/token and get a fresh access token; the refresh token never leaves this server, so providers that
 * rotate refresh tokens (Airtable, X, Atlassian…) can't fall out of sync. Entries are encrypted (AES-256-GCM,
 * key in VAULT_KEY or data/vault.key), the key's secret part is stored only as a hash, and the file is written
 * atomically. Tokens without a refresh token (Notion, Slack, GitHub OAuth apps, Mailchimp) are stored as they are.
 */

export interface VaultTokens { access_token: string; refresh_token?: string; expires_in?: number }
export type Refresher = (provider: string, refreshToken: string, meta?: Record<string, string>) => Promise<VaultTokens>;
interface Entry { provider: string; hash: string; iv: string; data: string; created: number; used: number; label?: string; meta?: Record<string, string> }
interface Plain { refresh?: string; access?: string; until?: number }

const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const enc = new TextEncoder(), dec = new TextDecoder();
async function sha(s: string) { return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))); }
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const KEY_RE = /^wk_([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{32,64})$/;

export function createVault(o: { dir: string; keyB64?: string; refresh: Refresher; max?: number; now?: () => number; idleDays?: number }) {
  const now = o.now ?? Date.now;
  const file = join(o.dir, "vault.json");
  let entries: Record<string, Entry> = {};
  let key: CryptoKey | null = null;
  const inflight = new Map<string, Promise<{ access_token: string; expires_in: number }>>();

  function load() {
    if (!existsSync(file)) return;
    try { entries = JSON.parse(readFileSync(file, "utf8")) as Record<string, Entry>; } catch { entries = {}; }
  }
  function save() {
    mkdirSync(o.dir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(entries), { mode: 0o600 });
    renameSync(tmp, file);
  }
  async function cryptoKey(): Promise<CryptoKey> {
    if (key) return key;
    let raw: Uint8Array;
    if (o.keyB64) raw = unb64(o.keyB64);
    else {
      const kf = join(o.dir, "vault.key");
      if (existsSync(kf)) raw = unb64(readFileSync(kf, "utf8").trim());
      else { mkdirSync(o.dir, { recursive: true }); raw = crypto.getRandomValues(new Uint8Array(32)); writeFileSync(kf, b64(raw), { mode: 0o600 }); }
    }
    if (raw.length !== 32) throw new Error("VAULT_KEY must be 32 bytes (base64url)");
    key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    return key;
  }
  async function seal(id: string, p: Plain) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(id) }, await cryptoKey(), enc.encode(JSON.stringify(p))));
    return { iv: b64(iv), data: b64(ct) };
  }
  async function open(id: string, e: Entry): Promise<Plain> {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(e.iv), additionalData: enc.encode(id) }, await cryptoKey(), unb64(e.data));
    return JSON.parse(dec.decode(pt)) as Plain;
  }
  async function find(appKey: string): Promise<{ id: string; e: Entry } | null> {
    const m = KEY_RE.exec(appKey.trim());
    if (!m) return null;
    const e = entries[m[1]!];
    if (!e || !same(e.hash, await sha(m[2]!))) return null;
    return { id: m[1]!, e };
  }
  load();
  // Connections nobody has used for a long time are deleted (default 180 days; VAULT_IDLE_DAYS).
  const idleMs = Math.max(1, Number(o.idleDays ?? 180)) * 86_400_000;
  const sweep = () => { let n = 0; for (const [id, e] of Object.entries(entries)) if (now() - (e.used || e.created) > idleMs) { delete entries[id]; n++; } if (n) save(); };
  sweep();

  const api = {
    /** Drop idle connections (run daily by the server). */
    sweep,
    size: () => Object.keys(entries).length,
    /** Keep freshly issued tokens, hand out the app key. */
    async store(provider: string, t: VaultTokens, label?: string, meta?: Record<string, string>): Promise<{ key: string; access_token: string; expires_in?: number }> {
      if (Object.keys(entries).length >= (o.max ?? 50_000)) throw Object.assign(new Error("The vault is full"), { status: 503 });
      if (!t.access_token && !t.refresh_token) throw Object.assign(new Error("No tokens to keep"), { status: 400 });
      const id = b64(crypto.getRandomValues(new Uint8Array(12)));
      const secret = b64(crypto.getRandomValues(new Uint8Array(32)));
      const life = Number(t.expires_in);
      const until = Number.isFinite(life) && life > 0 ? now() + Math.max(0, life - 60) * 1000 : undefined;
      const sealed = await seal(id, { ...(t.refresh_token ? { refresh: t.refresh_token } : {}), ...(t.access_token ? { access: t.access_token } : {}), ...(until ? { until } : {}) });
      entries[id] = { provider, hash: await sha(secret), ...sealed, created: now(), used: now(), ...(label ? { label: label.slice(0, 80) } : {}), ...(meta && Object.keys(meta).length ? { meta } : {}) };
      save();
      return { key: `wk_${id}.${secret}`, access_token: t.access_token, ...(until ? { expires_in: Math.floor((until - now()) / 1000) } : {}) };
    },
    /** Hand over a refresh token from elsewhere (checked with a first refresh). */
    async link(provider: string, refreshToken: string, label?: string) {
      const t = await o.refresh(provider, refreshToken);
      return api.store(provider, { ...t, refresh_token: t.refresh_token ?? refreshToken }, label);
    },
    /** A fresh access token for a published app (cached until a minute before it expires). */
    async token(appKey: string, force = false): Promise<{ access_token: string; expires_in: number; provider: string }> {
      const hit = await find(appKey);
      if (!hit) throw Object.assign(new Error("Unknown app key: connect again in Wren"), { status: 401 });
      const { id, e } = hit;
      const p = await open(id, e);
      if (p.access && (!p.until || p.until > now()) && !(force && p.refresh)) { e.used = now(); return { access_token: p.access, expires_in: p.until ? Math.floor((p.until - now()) / 1000) : 86_400, provider: e.provider }; }
      const refresh = p.refresh;
      if (!refresh) throw Object.assign(new Error("This sign-in expired: connect again in Wren"), { status: 401 });
      let job = inflight.get(id);
      if (!job) {
        job = (async () => {
          let t: Awaited<ReturnType<typeof o.refresh>>;
          try { t = await o.refresh(e.provider, refresh, e.meta); } catch (err) {
            // The person revoked access (or the provider expired it): forget the tokens for good.
            if (/invalid_grant|revoked|unauthorized_client|invalid_token/i.test(`${(err as Error)?.message ?? err} ${JSON.stringify((err as { detail?: unknown })?.detail ?? "")}`)) { delete entries[id]; save(); }
            throw err;
          }
          const expires = Math.max(60, Number(t.expires_in ?? 3600));
          Object.assign(e, await seal(id, { refresh: t.refresh_token ?? refresh, access: t.access_token, until: now() + (expires - 60) * 1000 }), { used: now() });
          save();
          return { access_token: t.access_token, expires_in: expires - 60 };
        })().finally(() => inflight.delete(id));
        inflight.set(id, job);
      }
      return { ...(await job), provider: e.provider };
    },
    /** Who a key belongs to, without touching the tokens. */
    async info(appKey: string): Promise<{ provider: string; created: number; used: number; label?: string; meta?: Record<string, string> } | null> {
      const hit = await find(appKey);
      return hit ? { provider: hit.e.provider, created: hit.e.created, used: hit.e.used, ...(hit.e.label ? { label: hit.e.label } : {}), ...(hit.e.meta ? { meta: hit.e.meta } : {}) } : null;
    },
    /** Add public routing values to an entry (webhook address, account id). Never tokens. */
    async setMeta(appKey: string, patch: Record<string, string | undefined>): Promise<boolean> {
      const hit = await find(appKey);
      if (!hit) return false;
      const meta = { ...(hit.e.meta ?? {}) };
      for (const [k, v] of Object.entries(patch)) { if (v) meta[k] = v; else delete meta[k]; }
      hit.e.meta = meta;
      save();
      return true;
    },
    /** Entries of a provider whose meta[k] is v (webhook routing: which apps belong to this Stripe account?). */
    byMeta(provider: string, k: string, v: string): { id: string; meta: Record<string, string> }[] {
      const out: { id: string; meta: Record<string, string> }[] = [];
      for (const [id, e] of Object.entries(entries)) if (e.provider === provider && e.meta?.[k] === v) { out.push({ id, meta: e.meta }); e.used = now(); }
      return out;
    },
    async revoke(appKey: string): Promise<boolean> {
      const hit = await find(appKey);
      if (!hit) return false;
      delete entries[hit.id];
      save();
      return true;
    },
  };
  return api;
}
export type Vault = ReturnType<typeof createVault>;
