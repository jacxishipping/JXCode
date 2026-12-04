/**
 * Wren Database client (v2.4d). One request shape for the website, the phone apps (React Native, and the iOS +
 * Android logic engine) and the studio preview: each brings its own network call + sign-in token.
 * Records live on Wren Connect; the rules (who may read, add, change, delete) are checked there, not here.
 */
export interface DbTarget {
  /** Wren Connect server, e.g. https://wren.osian.tech */
  base: string;
  /** The project's database id. */
  id: string;
  /** Collection id → its table name on the server. */
  slugs: Record<string, string>;
  /** Which sign-in the token comes from (the server checks it with that service). */
  kind?: "supabase" | "firebase" | "wren" | "";
  /** The studio: the owner's Wren session reads + writes everything (admin routes). */
  admin?: boolean;
}
export interface DbQuery { mine?: boolean; where?: Record<string, string>; sort?: string; dir?: "asc" | "desc"; limit?: number; offset?: number; q?: string }
export type DbOp =
  | { op: "load"; collection: string; query?: DbQuery }
  | { op: "add"; collection: string; data: Record<string, unknown> }
  | { op: "update"; collection: string; id: string; data: Record<string, unknown> }
  | { op: "delete"; collection: string; id: string };
export interface DbHttp { method: string; url: string; headers: Record<string, string>; body: string | null }

const enc = encodeURIComponent;
export function dbHttp(t: DbTarget, o: DbOp, token: string | null | undefined): DbHttp {
  const slug = t.slugs[o.collection] ?? o.collection;
  const root = `${t.base.replace(/\/+$/, "")}/db/${enc(t.id)}/${t.admin ? "admin/" : ""}${enc(slug)}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) { headers.Authorization = `Bearer ${token}`; if (t.kind && !t.admin) headers["X-Wren-Auth"] = t.kind; }
  if (o.op === "load") {
    const q = o.query ?? {}, ps: string[] = [];
    for (const [k, v] of Object.entries(q.where ?? {})) if (k && v !== undefined && v !== null && String(v) !== "") ps.push(`where.${enc(k)}=${enc(String(v))}`);
    if (q.q) ps.push(`q=${enc(q.q)}`);
    if (q.sort) ps.push(`sort=${enc(q.sort)}`);
    if (q.dir) ps.push(`dir=${q.dir}`);
    if (q.limit) ps.push(`limit=${Math.max(1, Math.min(500, Math.floor(q.limit)))}`);
    if (q.offset) ps.push(`offset=${Math.max(0, Math.floor(q.offset))}`);
    if (q.mine) ps.push("mine=1");
    return { method: "GET", url: ps.length ? `${root}?${ps.join("&")}` : root, headers, body: null };
  }
  if (o.op === "add") return { method: "POST", url: root, headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ data: o.data }) };
  if (o.op === "update") return { method: "PATCH", url: `${root}/${enc(o.id)}`, headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ data: o.data }) };
  return { method: "DELETE", url: `${root}/${enc(o.id)}`, headers, body: null };
}

/** The reply, or a readable error: load → the records, add/update → the record, delete → true. */
export function dbResult(o: DbOp, status: number, text: string): unknown {
  let j: unknown = null;
  try { j = text ? JSON.parse(text) : null; } catch { j = null; }
  if (status >= 400 || status === 0) {
    const m = j && typeof j === "object" && "message" in j ? String((j as { message: unknown }).message) : "";
    throw new Error(m || (status === 401 ? "Sign in first" : status === 403 ? "You can't do that here" : status === 0 ? "No connection" : `The database answered ${status}`));
  }
  if (o.op === "load") return (j as { items?: unknown[] } | null)?.items ?? [];
  if (o.op === "delete") return true;
  return j;
}

/** One call with any fetch (the website + preview use the browser's; phones pass theirs). */
export async function dbCall(t: DbTarget, o: DbOp, token: string | null | undefined, f: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; text(): Promise<string> }> = (u, i) => fetch(u, i)): Promise<unknown> {
  const h = dbHttp(t, o, token);
  const r = await f(h.url, { method: h.method, headers: h.headers, ...(h.body !== null ? { body: h.body } : {}) }).catch(() => ({ status: 0, text: async () => "" }));
  return dbResult(o, r.status, await r.text());
}

/* ------------------------------------------------- live collection lists (website + React Native) */

type Row = { id: string } & Record<string, unknown>;
const sources = new Map<string, { t: DbTarget; apply: (rows: Row[]) => void; loaded: boolean }>();
let tick = 0;
const subs = new Set<() => void>();
const bump = () => { tick++; subs.forEach((f) => f()); };
let tokenSource: () => Promise<string | null | undefined> = async () => null;
export const dbTick = () => tick;
export const dbSubscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** The app's sign-in hands over its token getter (so lists that only show your own records work). */
export function setTokenSource(f: () => Promise<string | null | undefined>) { if (tokenSource === f) return; tokenSource = f; for (const [c, s] of sources) if (s.loaded) void reload(c); }

/** A live collection's data file registers here: it starts with the records built into the app, then swaps in the database's. */
export function liveSource(t: DbTarget, collection: string, apply: (rows: Row[]) => void) { sources.set(collection, { t, apply, loaded: false }); }
/** A page showing live collections: load each one once (later only after a write). */
export function startLive(collections?: string[]) { for (const [c, s] of sources) if (!s.loaded && (!collections || collections.includes(c))) void reload(c); }
export async function reload(collection: string): Promise<void> {
  const s = sources.get(collection);
  if (!s) return;
  s.loaded = true;
  try {
    const rows = (await dbCall(s.t, { op: "load", collection, query: { limit: 500 } }, await tokenSource().catch(() => null))) as Row[];
    s.apply(rows); bump();
  } catch { /* keep what's showing */ }
}
/** After this app adds, changes or deletes a record: refresh that collection's lists. */
export function touched(_t: DbTarget, collection: string, token?: () => Promise<string | null | undefined>): void { if (token) setTokenSource(token); if (sources.get(collection)?.loaded) void reload(collection); }
