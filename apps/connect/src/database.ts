import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Wren Database (v2.4a): a real database for apps built with Wren, on this server (SQLite). The owner (a Wren account)
 * turns it on per collection in the studio; visitors' apps read and write rows here directly. Every request is checked
 * against the collection's rules (who may see / add / change / delete), with the caller proven by a verified sign-in:
 * a Wren Database session (from Wren Sign-in), a Supabase access token or a Firebase ID token. Fields are checked
 * against the collection's types; unknown fields are dropped. Nothing about a row's owner is ever sent to others.
 */

interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] };
}
const err = (status: number, message: string) => Object.assign(new Error(message), { status });

export type Who = "everyone" | "signedIn" | "owner" | "roles" | "nobody";
export interface DbRule { who: Who; roles?: string[] }
export interface DbRules { read: DbRule; create: DbRule; update: DbRule; delete: DbRule }
export interface DbField { key: string; type: string; required?: boolean; options?: string[] }
export interface DbCollection { id: string; slug: string; name: string; fields: DbField[]; rules: DbRules }
export interface DbConfig {
  collections: DbCollection[];
  roles: string[];
  defaultRole: string;
  /** Sign-ins this database believes (public settings only). */
  auth: { supabaseUrl?: string; supabaseKey?: string; firebaseProject?: string };
}
/** Who is asking. null = signed out. admin = the owner from the studio (rules don't apply). */
export type Caller = { key: string; email?: string; name?: string; admin?: false } | { admin: true; key: "admin"; email?: undefined } | null;
export interface Query { q?: string; where?: Record<string, string>; sort?: string; dir?: "asc" | "desc"; limit?: number; offset?: number; mine?: boolean }

const DBID = /^db_[A-Za-z0-9_-]{16,40}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const ROWID = /^r_[A-Za-z0-9_-]{8,40}$/;
const FIELD = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const MAX_ROW = 64_000, MAX_ROWS = 50_000, MAX_TEXT = 20_000;
const TEXTY = new Set(["text", "longText", "richText", "email", "url", "image", "file", "slug", "color", "option", "reference", "phone", "markdown"]);
const LISTY = new Set(["multiReference", "gallery", "tags", "list"]);

export const DEFAULT_RULES: DbRules = { read: { who: "everyone" }, create: { who: "signedIn" }, update: { who: "owner" }, delete: { who: "owner" } };

function cleanRule(r: unknown, fallback: DbRule): DbRule {
  const x = (r ?? {}) as { who?: string; roles?: unknown };
  const who = (["everyone", "signedIn", "owner", "roles", "nobody"] as Who[]).includes(x.who as Who) ? (x.who as Who) : fallback.who;
  return who === "roles" ? { who, roles: (Array.isArray(x.roles) ? x.roles : []).map(String).filter((s) => /^[\w -]{1,40}$/.test(s)).slice(0, 20) } : { who };
}
/** The owner's config, made safe (shapes, sizes, names). */
export function cleanConfig(raw: unknown): DbConfig {
  const c = (raw ?? {}) as Partial<DbConfig>;
  const cols: DbCollection[] = [];
  const seen = new Set<string>();
  for (const x of (Array.isArray(c.collections) ? c.collections : []).slice(0, 100)) {
    const slug = String(x?.slug ?? "").toLowerCase();
    if (!SLUG.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    const fields = (Array.isArray(x.fields) ? x.fields : []).filter((f) => FIELD.test(String(f?.key ?? ""))).slice(0, 120)
      .map((f) => ({ key: String(f.key), type: String(f.type ?? "text"), ...(f.required ? { required: true } : {}), ...(Array.isArray(f.options) ? { options: f.options.map(String).slice(0, 200) } : {}) }));
    const r = (x.rules ?? {}) as Partial<DbRules>;
    cols.push({ id: String(x.id ?? slug).slice(0, 80), slug, name: String(x.name ?? slug).slice(0, 120), fields,
      rules: { read: cleanRule(r.read, DEFAULT_RULES.read), create: cleanRule(r.create, DEFAULT_RULES.create), update: cleanRule(r.update, DEFAULT_RULES.update), delete: cleanRule(r.delete, DEFAULT_RULES.delete) } });
  }
  const a = (c.auth ?? {}) as DbConfig["auth"];
  const roles = (Array.isArray(c.roles) ? c.roles : []).map(String).filter((s) => /^[\w -]{1,40}$/.test(s)).slice(0, 30);
  return {
    collections: cols, roles, defaultRole: roles.includes(String(c.defaultRole)) ? String(c.defaultRole) : roles[0] ?? "member",
    auth: {
      ...(a.supabaseUrl && /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(String(a.supabaseUrl).replace(/\/+$/, "")) ? { supabaseUrl: String(a.supabaseUrl).replace(/\/+$/, "") } : {}),
      ...(a.supabaseKey && String(a.supabaseKey).length < 1000 ? { supabaseKey: String(a.supabaseKey) } : {}),
      ...(a.firebaseProject && /^[a-z0-9-]{4,40}$/.test(String(a.firebaseProject)) ? { firebaseProject: String(a.firebaseProject) } : {}),
    },
  };
}

/** One value checked against its field type (throws a 400 with a plain reason). */
function cleanValue(f: DbField, v: unknown): unknown {
  if (v === null || v === undefined || v === "") return f.type === "boolean" ? false : TEXTY.has(f.type) ? "" : null;
  if (TEXTY.has(f.type)) {
    const s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : null;
    if (s === null) throw err(400, `"${f.key}" must be text`);
    if (s.length > MAX_TEXT) throw err(400, `"${f.key}" is too long`);
    if (f.type === "email" && s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw err(400, `"${f.key}" must be an email address`);
    if ((f.type === "url" || f.type === "image" || f.type === "file") && s && !/^(https?:\/\/|\/|data:image\/)/i.test(s)) throw err(400, `"${f.key}" must be a link`);
    if (f.type === "option" && s && f.options?.length && !f.options.includes(s)) throw err(400, `"${f.key}" must be one of: ${f.options.join(", ")}`);
    return s;
  }
  if (f.type === "number" || f.type === "currency" || f.type === "rating") {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (!Number.isFinite(n)) throw err(400, `"${f.key}" must be a number`);
    return n;
  }
  if (f.type === "boolean") return v === true || v === "true" || v === 1 || v === "1" || v === "yes";
  if (f.type === "date") { const t = Date.parse(String(v)); if (!Number.isFinite(t)) throw err(400, `"${f.key}" must be a date`); return new Date(t).toISOString(); }
  if (LISTY.has(f.type)) { if (!Array.isArray(v)) throw err(400, `"${f.key}" must be a list`); return v.slice(0, 200).map((x) => String(x).slice(0, 2000)); }
  // Anything else (json-ish): kept if small.
  const j = JSON.stringify(v); if (j.length > MAX_TEXT) throw err(400, `"${f.key}" is too big`); return JSON.parse(j);
}
export function cleanRow(col: DbCollection, data: unknown, creating: boolean): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw err(400, "Send the record's fields as an object");
  const out: Record<string, unknown> = {};
  for (const f of col.fields) {
    if (Object.prototype.hasOwnProperty.call(data, f.key)) out[f.key] = cleanValue(f, (data as Record<string, unknown>)[f.key]);
    else if (creating && f.required) throw err(400, `"${f.key}" is required`);
  }
  if (creating) for (const f of col.fields) if (f.required && (out[f.key] === "" || out[f.key] === null)) throw err(400, `"${f.key}" is required`);
  if (JSON.stringify(out).length > MAX_ROW) throw err(413, "That record is too big");
  return out;
}

export interface WrenDatabase {
  create(owner: string, project: string, name: string): { id: string; created: boolean };
  configure(owner: string, id: string, cfg: unknown): DbConfig;
  info(owner: string, id: string): { id: string; name: string; config: DbConfig; counts: Record<string, number> };
  remove(owner: string, id: string): void;
  deleteOwner(owner: string): number;
  /** Public settings the request handler needs to check sign-ins (no owner check). */
  publicConfig(id: string): DbConfig | null;
  roleOf(id: string, caller: Caller): string | null;
  setMember(owner: string, id: string, email: string, role: string | null): void;
  members(owner: string, id: string): { email: string; role: string }[];
  list(id: string, slug: string, caller: Caller, q?: Query): { items: Record<string, unknown>[]; total: number };
  get(id: string, slug: string, row: string, caller: Caller): Record<string, unknown>;
  insert(id: string, slug: string, data: unknown, caller: Caller): Record<string, unknown>;
  update(id: string, slug: string, row: string, data: unknown, caller: Caller): Record<string, unknown>;
  remove_row(id: string, slug: string, row: string, caller: Caller): void;
  importRows(owner: string, id: string, slug: string, rows: unknown[], replace?: boolean): number;
  /** Sessions for Wren Sign-in people (30 days, signed by this server). */
  session(id: string, who: { sub: string; email?: string; name?: string }): string;
  checkSession(id: string, token: string): Caller;
}

export async function createDatabase(o: { dir: string; now?: () => number }): Promise<WrenDatabase> {
  const now = o.now ?? Date.now;
  mkdirSync(o.dir, { recursive: true });
  let mod: { DatabaseSync: new (path: string) => Db };
  try {
    const emit = process.emitWarning;
    process.emitWarning = ((w: unknown, ...rest: unknown[]) => { if (String((w as { message?: string })?.message ?? w).includes("SQLite")) return; return (emit as (...a: unknown[]) => void).call(process, w, ...rest); }) as typeof process.emitWarning;
    mod = (await import("node:sqlite")) as unknown as typeof mod;
    process.emitWarning = emit;
  } catch { throw new Error("Wren Database needs Node 22.5 or newer (built-in SQLite)"); }
  const db = new mod.DatabaseSync(join(o.dir, "database.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS dbs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, project TEXT NOT NULL, name TEXT NOT NULL, config TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE (owner, project));
    CREATE TABLE IF NOT EXISTS rows (db TEXT NOT NULL, coll TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (db, coll, id));
    CREATE INDEX IF NOT EXISTS rows_owner ON rows(db, coll, owner);
    CREATE INDEX IF NOT EXISTS rows_created ON rows(db, coll, created);
    CREATE TABLE IF NOT EXISTS members (db TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (db, email));
  `);
  const secretFile = join(o.dir, "session-key");
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString("hex"), { mode: 0o600 });
  const secret = readFileSync(secretFile, "utf8").trim();
  const cfgCache = new Map<string, DbConfig>();
  const cfgOf = (id: string): DbConfig | null => {
    if (!DBID.test(id)) return null;
    if (!cfgCache.has(id)) { const r = db.prepare("SELECT config FROM dbs WHERE id = ?").get(id); if (!r) return null; cfgCache.set(id, cleanConfig(JSON.parse(String(r.config)))); }
    return cfgCache.get(id)!;
  };
  const owned = (owner: string, id: string) => { const r = DBID.test(id) ? db.prepare("SELECT name FROM dbs WHERE id = ? AND owner = ?").get(id, owner) : undefined; if (!r) throw err(404, "No such database"); return r; };
  const colOf = (id: string, slug: string) => {
    const c = cfgOf(id); if (!c) throw err(404, "No such database");
    const col = c.collections.find((x) => x.slug === slug); if (!col) throw err(404, `No collection "${slug}" in this database`);
    return { c, col };
  };
  const roleOf = (id: string, caller: Caller): string | null => {
    if (!caller || caller.admin) return null;
    const c = cfgOf(id);
    const m = caller.email ? db.prepare("SELECT role FROM members WHERE db = ? AND email = ?").get(id, caller.email.toLowerCase()) : undefined;
    return m ? String(m.role) : c?.defaultRole ?? "member";
  };
  /** May this caller do it? "rows" = only their own rows. */
  const allow = (id: string, rule: DbRule, caller: Caller, action: string): "all" | "own" => {
    if (caller?.admin) return "all";
    const signedIn = !!caller;
    switch (rule.who) {
      case "everyone": return "all";
      case "signedIn": if (signedIn) return "all"; break;
      case "owner": if (signedIn) return action === "create" ? "all" : "own"; break;
      case "roles": if (signedIn && (rule.roles ?? []).includes(roleOf(id, caller) ?? "")) return "all"; break;
      case "nobody": break;
    }
    throw err(signedIn ? 403 : 401, signedIn ? `You don't have permission to ${action === "read" ? "see" : action === "create" ? "add" : action === "update" ? "change" : "delete"} these records` : "Sign in first");
  };
  const ownerKey = (caller: Caller) => (caller?.admin ? "admin" : caller ? caller.key : "anon");
  const shape = (r: Record<string, unknown>, caller: Caller) => ({ id: String(r.id), ...(JSON.parse(String(r.data)) as Record<string, unknown>), _created: new Date(Number(r.created)).toISOString(), _updated: new Date(Number(r.updated)).toISOString(), _mine: !!caller && (caller.admin || String(r.owner) === caller.key) });
  const rowOf = (id: string, slug: string, row: string) => { if (!ROWID.test(row)) throw err(404, "No such record"); const r = db.prepare("SELECT * FROM rows WHERE db = ? AND coll = ? AND id = ?").get(id, slug, row); if (!r) throw err(404, "No such record"); return r; };
  const sign = (s: string) => createHmac("sha256", secret).update(s).digest("base64url");

  return {
    create(owner, project, name) {
      const ex = db.prepare("SELECT id FROM dbs WHERE owner = ? AND project = ?").get(owner, String(project).slice(0, 80));
      if (ex) return { id: String(ex.id), created: false };
      if (Number(db.prepare("SELECT COUNT(*) n FROM dbs WHERE owner = ?").get(owner)?.n ?? 0) >= 50) throw err(429, "One account can have 50 databases");
      const id = `db_${randomBytes(15).toString("base64url")}`;
      db.prepare("INSERT INTO dbs VALUES (?, ?, ?, ?, ?, ?)").run(id, owner, String(project).slice(0, 80), String(name || "My app").slice(0, 120), JSON.stringify(cleanConfig({})), now());
      return { id, created: true };
    },
    configure(owner, id, raw) {
      owned(owner, id);
      const c = cleanConfig(raw);
      db.prepare("UPDATE dbs SET config = ? WHERE id = ?").run(JSON.stringify(c), id);
      cfgCache.set(id, c);
      return c;
    },
    info(owner, id) {
      const r = owned(owner, id); const c = cfgOf(id)!;
      const counts: Record<string, number> = {};
      for (const x of db.prepare("SELECT coll, COUNT(*) n FROM rows WHERE db = ? GROUP BY coll").all(id)) counts[String(x.coll)] = Number(x.n);
      return { id, name: String(r.name), config: c, counts };
    },
    remove(owner, id) { owned(owner, id); for (const t of ["rows", "members"]) db.prepare(`DELETE FROM ${t} WHERE db = ?`).run(id); db.prepare("DELETE FROM dbs WHERE id = ?").run(id); cfgCache.delete(id); },
    deleteOwner(owner) { const ids = db.prepare("SELECT id FROM dbs WHERE owner = ?").all(owner).map((r) => String(r.id)); for (const id of ids) this.remove(owner, id); return ids.length; },
    publicConfig: cfgOf,
    roleOf,
    setMember(owner, id, email, role) {
      owned(owner, id); const e = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw err(400, "That isn't an email address");
      if (role === null) { db.prepare("DELETE FROM members WHERE db = ? AND email = ?").run(id, e); return; }
      if (!cfgOf(id)!.roles.includes(role)) throw err(400, `No role "${role}"`);
      db.prepare("INSERT INTO members VALUES (?, ?, ?) ON CONFLICT(db, email) DO UPDATE SET role = excluded.role").run(id, e, role);
    },
    members(owner, id) { owned(owner, id); return db.prepare("SELECT email, role FROM members WHERE db = ? ORDER BY email").all(id).map((r) => ({ email: String(r.email), role: String(r.role) })); },
    list(id, slug, caller, q = {}) {
      const { col } = colOf(id, slug);
      const scope = allow(id, col.rules.read, caller, "read");
      const where = ["db = ?", "coll = ?"], args: unknown[] = [id, slug];
      if (scope === "own" || (q.mine && caller)) { where.push("owner = ?"); args.push(ownerKey(caller)); }
      for (const [k, v] of Object.entries(q.where ?? {}).slice(0, 8)) {
        const f = col.fields.find((x) => x.key === k); if (!f) continue;
        where.push(`CAST(json_extract(data, ?) AS TEXT) = ?`); args.push(`$.${k}`, f.type === "boolean" ? (/^(true|1|yes)$/i.test(v) ? "1" : "0") : String(v));
      }
      if (q.q?.trim()) { where.push("data LIKE ?"); args.push(`%${q.q.trim().replace(/[%_]/g, "").slice(0, 100)}%`); }
      const total = Number(db.prepare(`SELECT COUNT(*) n FROM rows WHERE ${where.join(" AND ")}`).get(...args)?.n ?? 0);
      const sf = q.sort && col.fields.find((x) => x.key === q.sort) ? `json_extract(data, '$.${q.sort}')` : q.sort === "_updated" ? "updated" : "created";
      const limit = Math.max(1, Math.min(100, Math.floor(q.limit ?? 50))), offset = Math.max(0, Math.floor(q.offset ?? 0));
      const rows = db.prepare(`SELECT * FROM rows WHERE ${where.join(" AND ")} ORDER BY ${sf} ${q.dir === "desc" ? "DESC" : "ASC"}, created ASC LIMIT ? OFFSET ?`).all(...args, limit, offset);
      return { items: rows.map((r) => shape(r, caller)), total };
    },
    get(id, slug, row, caller) {
      const { col } = colOf(id, slug);
      const scope = allow(id, col.rules.read, caller, "read");
      const r = rowOf(id, slug, row);
      if (scope === "own" && String(r.owner) !== ownerKey(caller)) throw err(404, "No such record");
      return shape(r, caller);
    },
    insert(id, slug, data, caller) {
      const { col } = colOf(id, slug);
      allow(id, col.rules.create, caller, "create");
      const clean = cleanRow(col, data, true);
      if (Number(db.prepare("SELECT COUNT(*) n FROM rows WHERE db = ? AND coll = ?").get(id, slug)?.n ?? 0) >= MAX_ROWS) throw err(507, "This collection is full (50,000 records)");
      const rid = `r_${randomBytes(12).toString("base64url")}`, t = now();
      db.prepare("INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, slug, rid, ownerKey(caller), JSON.stringify(clean), t, t);
      return shape(rowOf(id, slug, rid), caller);
    },
    update(id, slug, row, data, caller) {
      const { col } = colOf(id, slug);
      const scope = allow(id, col.rules.update, caller, "update");
      const r = rowOf(id, slug, row);
      if (scope === "own" && String(r.owner) !== ownerKey(caller)) throw err(403, "You can only change your own records");
      const merged = { ...(JSON.parse(String(r.data)) as Record<string, unknown>), ...cleanRow(col, data, false) };
      db.prepare("UPDATE rows SET data = ?, updated = ? WHERE db = ? AND coll = ? AND id = ?").run(JSON.stringify(merged), now(), id, slug, row);
      return shape(rowOf(id, slug, row), caller);
    },
    remove_row(id, slug, row, caller) {
      const { col } = colOf(id, slug);
      const scope = allow(id, col.rules.delete, caller, "delete");
      const r = rowOf(id, slug, row);
      if (scope === "own" && String(r.owner) !== ownerKey(caller)) throw err(403, "You can only delete your own records");
      db.prepare("DELETE FROM rows WHERE db = ? AND coll = ? AND id = ?").run(id, slug, row);
    },
    importRows(owner, id, slug, rows, replace) {
      owned(owner, id); const { col } = colOf(id, slug);
      if (!Array.isArray(rows) || rows.length > 5000) throw err(400, "Send up to 5,000 records at a time");
      const clean = rows.map((r) => cleanRow(col, r, false));
      if (replace) db.prepare("DELETE FROM rows WHERE db = ? AND coll = ?").run(id, slug);
      const t = now();
      clean.forEach((c, i) => db.prepare("INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, slug, `r_${randomBytes(12).toString("base64url")}`, "admin", JSON.stringify(c), t + i, t + i));
      return clean.length;
    },
    session(id, who) {
      if (!cfgOf(id)) throw err(404, "No such database");
      const body = Buffer.from(JSON.stringify({ d: id, s: `wren:${who.sub}`, e: who.email ?? "", n: who.name ?? "", x: now() + 30 * 86_400_000 })).toString("base64url");
      return `wdb.${body}.${sign(`${id}.${body}`)}`;
    },
    checkSession(id, token) {
      const [p, body, mac] = token.split(".");
      if (p !== "wdb" || !body || !mac) return null;
      const want = Buffer.from(sign(`${id}.${body}`)), got = Buffer.from(mac);
      if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
      try {
        const j = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { d: string; s: string; e: string; n: string; x: number };
        if (j.d !== id || j.x < now()) return null;
        return { key: j.s, ...(j.e ? { email: j.e } : {}), ...(j.n ? { name: j.n } : {}) };
      } catch { return null; }
    },
  };
}

/* ---------------------------------------------------------------- proving who's asking */

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const seen = new Map<string, { caller: Caller; until: number }>();
let googleCerts: { keys: Record<string, string>; until: number } | null = null;

/** Supabase: ask the project who this access token belongs to (cached 5 minutes). */
async function supabaseCaller(cfg: DbConfig, token: string, f: typeof fetch): Promise<Caller> {
  if (!cfg.auth.supabaseUrl || !cfg.auth.supabaseKey) throw err(401, "This database doesn't take Supabase sign-ins");
  const r = await f(`${cfg.auth.supabaseUrl}/auth/v1/user`, { headers: { apikey: cfg.auth.supabaseKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw err(401, "Your sign-in has expired: sign in again");
  const u = (await r.json()) as { id?: string; email?: string; user_metadata?: { full_name?: string; name?: string } };
  if (!u.id) throw err(401, "Your sign-in has expired: sign in again");
  return { key: `supabase:${u.id}`, ...(u.email ? { email: u.email.toLowerCase() } : {}), ...(u.user_metadata?.full_name || u.user_metadata?.name ? { name: String(u.user_metadata.full_name ?? u.user_metadata.name) } : {}) };
}
/** Firebase: check the ID token's signature against Google's keys, its project and its age. */
async function firebaseCaller(cfg: DbConfig, token: string, f: typeof fetch, nowS: number): Promise<Caller> {
  const project = cfg.auth.firebaseProject;
  if (!project) throw err(401, "This database doesn't take Firebase sign-ins");
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw err(401, "Bad sign-in token");
  const head = JSON.parse(Buffer.from(h, "base64url").toString("utf8")) as { alg?: string; kid?: string };
  const body = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { aud?: string; iss?: string; exp?: number; iat?: number; sub?: string; email?: string; name?: string };
  if (head.alg !== "RS256" || !head.kid) throw err(401, "Bad sign-in token");
  if (!googleCerts || googleCerts.until < Date.now()) {
    const r = await f("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com", { signal: AbortSignal.timeout(8000) });
    const age = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    googleCerts = { keys: (await r.json()) as Record<string, string>, until: Date.now() + age * 1000 };
  }
  const pem = googleCerts.keys[head.kid];
  if (!pem) throw err(401, "Your sign-in has expired: sign in again");
  const { createPublicKey, verify } = await import("node:crypto");
  const ok = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey(pem), Buffer.from(s, "base64url"));
  if (!ok || body.aud !== project || body.iss !== `https://securetoken.google.com/${project}` || !body.sub || (body.exp ?? 0) < nowS || (body.iat ?? 0) > nowS + 300) throw err(401, "Your sign-in has expired: sign in again");
  return { key: `firebase:${body.sub}`, ...(body.email ? { email: body.email.toLowerCase() } : {}), ...(body.name ? { name: body.name } : {}) };
}
/** The caller behind a request's Authorization + X-Wren-Auth headers (null = signed out). */
export async function callerOf(d: WrenDatabase, id: string, authorization: string, kind: string, f: typeof fetch = fetch): Promise<Caller> {
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  if (token.startsWith("wdb.")) { const c = d.checkSession(id, token); if (!c) throw err(401, "Your sign-in has expired: sign in again"); return c; }
  const cfg = d.publicConfig(id); if (!cfg) throw err(404, "No such database");
  const k = hash(`${id}|${kind}|${token}`);
  const hit = seen.get(k); if (hit && hit.until > Date.now()) return hit.caller;
  const caller = kind === "firebase" ? await firebaseCaller(cfg, token, f, Math.floor(Date.now() / 1000)) : kind === "supabase" ? await supabaseCaller(cfg, token, f) : (() => { throw err(401, "Say which sign-in this is (X-Wren-Auth: supabase or firebase)"); })();
  if (seen.size > 20_000) seen.clear();
  seen.set(k, { caller, until: Date.now() + 300_000 });
  return caller;
}
