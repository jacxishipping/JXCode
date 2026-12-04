import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * v1.1k-3 push token store for apps without a database of their own. Each published app gets a push key
 * ("wp_<id>.<secret>", minted by the studio for a signed-in Wren account, kept in the app's server env). Only that
 * app's server uses it: to save a device, forget devices, and look devices up by topic / user / email. The secret
 * is stored only as a hash. Sending happens on the app's own server, so no push credentials ever live here.
 */

export interface StoredDevice { token: string; kind: "expo" | "apns" | "fcm" | "web"; platform: string; user?: string; email?: string; topics: string[]; sandbox?: boolean; sub?: { endpoint: string; keys: { p256dh: string; auth: string } }; updated?: string }
interface KeyEntry { hash: string; owner: string; project: string; created: number; used: number }

const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");
const enc = new TextEncoder();
async function sha(s: string) { return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))); }
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const KEY_RE = /^wp_([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{32,64})$/;
const KINDS = new Set(["expo", "apns", "fcm", "web"]);

export function createPushStore(o: { dir: string; now?: () => number; maxDevices?: number; maxKeysPerOwner?: number }) {
  const now = o.now ?? Date.now;
  const maxDevices = o.maxDevices ?? 50_000;
  const indexFile = join(o.dir, "keys.json");
  let keys: Record<string, KeyEntry> = {};
  const cache = new Map<string, Map<string, StoredDevice>>();
  const write = (file: string, data: unknown) => { mkdirSync(o.dir, { recursive: true }); const tmp = `${file}.tmp`; writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 }); renameSync(tmp, file); };
  if (existsSync(indexFile)) { try { keys = JSON.parse(readFileSync(indexFile, "utf8")) as Record<string, KeyEntry>; } catch { keys = {}; } }

  function devices(id: string): Map<string, StoredDevice> {
    let m = cache.get(id);
    if (m) return m;
    m = new Map();
    const f = join(o.dir, `${id}.json`);
    if (existsSync(f)) { try { for (const d of JSON.parse(readFileSync(f, "utf8")) as StoredDevice[]) m.set(d.token, d); } catch { /* broken file: start again */ } }
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    cache.set(id, m);
    return m;
  }
  const persist = (id: string) => write(join(o.dir, `${id}.json`), [...devices(id).values()]);

  async function check(key: string): Promise<string | null> {
    const m = KEY_RE.exec(key.trim());
    if (!m) return null;
    const e = keys[m[1]!];
    if (!e || !same(e.hash, await sha(m[2]!))) return null;
    if (now() - e.used > 86_400_000) { e.used = now(); write(indexFile, keys); }
    return m[1]!;
  }
  function clean(d: Partial<StoredDevice>): StoredDevice | null {
    const token = String(d.token ?? "").trim();
    if (!token || token.length > 1024 || !KINDS.has(String(d.kind))) return null;
    const topics = Array.isArray(d.topics) ? [...new Set(d.topics.map(String).filter((t) => /^[a-z0-9-]{1,40}$/.test(t)))].slice(0, 30) : [];
    return {
      token, kind: d.kind as StoredDevice["kind"], platform: String(d.platform ?? "").slice(0, 20), topics, updated: new Date(now()).toISOString(),
      ...(d.user ? { user: String(d.user).slice(0, 128) } : {}), ...(d.email ? { email: String(d.email).toLowerCase().slice(0, 254) } : {}), ...(d.sandbox ? { sandbox: true } : {}),
      ...(d.kind === "web" && d.sub?.endpoint ? { sub: { endpoint: String(d.sub.endpoint), keys: { p256dh: String(d.sub.keys?.p256dh ?? ""), auth: String(d.sub.keys?.auth ?? "") } } } : {}),
    };
  }

  return {
    /** v2.5d account deleted: its apps' push keys and saved devices go. */
    deleteOwner(owner: string): number {
      let n = 0;
      for (const [id, e] of Object.entries(keys)) if (e.owner === owner) { delete keys[id]; cache.delete(id); rmSync(join(o.dir, `${id}.json`), { force: true }); n++; }
      if (n) write(indexFile, keys);
      return n;
    },
    /** A new key for one of this account's projects (an earlier key for the same project stops working). */
    async mint(owner: string, project: string): Promise<string> {
      const mine = Object.entries(keys).filter(([, e]) => e.owner === owner);
      for (const [id, e] of mine) if (e.project === project) { delete keys[id]; cache.delete(id); rmSync(join(o.dir, `${id}.json`), { force: true }); }
      if (mine.length >= (o.maxKeysPerOwner ?? 200)) throw Object.assign(new Error("Too many apps with push on this account"), { status: 429 });
      const id = b64(crypto.getRandomValues(new Uint8Array(12)));
      const secret = b64(crypto.getRandomValues(new Uint8Array(32)));
      keys[id] = { hash: await sha(secret), owner, project, created: now(), used: now() };
      write(indexFile, keys);
      return `wp_${id}.${secret}`;
    },
    async put(key: string, d: Partial<StoredDevice>): Promise<void> {
      const id = await check(key);
      if (!id) throw Object.assign(new Error("Unknown push key"), { status: 401 });
      const dev = clean(d);
      if (!dev) throw Object.assign(new Error("Bad device"), { status: 400 });
      const m = devices(id);
      if (!m.has(dev.token) && m.size >= maxDevices) throw Object.assign(new Error(`This app has ${maxDevices} devices: move push tokens to your own database (Supabase)`), { status: 507 });
      m.set(dev.token, dev);
      persist(id);
    },
    async remove(key: string, tokens: string[]): Promise<number> {
      const id = await check(key);
      if (!id) throw Object.assign(new Error("Unknown push key"), { status: 401 });
      const m = devices(id);
      let n = 0;
      for (const t of tokens.slice(0, 5000)) if (m.delete(String(t))) n++;
      if (n) persist(id);
      return n;
    },
    async find(key: string, q: { topic?: string; user?: string; email?: string }): Promise<StoredDevice[]> {
      const id = await check(key);
      if (!id) throw Object.assign(new Error("Unknown push key"), { status: 401 });
      const all = [...devices(id).values()];
      if (q.user) return all.filter((d) => d.user === q.user);
      if (q.email) return all.filter((d) => d.email === String(q.email).toLowerCase());
      if (q.topic) return all.filter((d) => d.topics.includes(q.topic!));
      return all;
    },
    size: () => Object.keys(keys).length,
  };
}
export type PushStore = ReturnType<typeof createPushStore>;
