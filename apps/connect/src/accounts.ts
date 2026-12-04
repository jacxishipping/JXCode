import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";

/**
 * Wren's own accounts + cloud (v1.0g). People sign in to Wren with Google (the same Google project as the one-click
 * integrations); their projects and uploaded files live in Wren's own database on this server. SQLite (built into
 * Node 22) holds users, sessions, projects and file records; file bytes sit on disk next to it. Session tokens are
 * random and stored only as hashes. Every row is scoped to its owner, so one account can never read another's.
 */

/** What people tell Wren on their first sign-in (the welcome survey) and can edit on their profile page. */
export interface Profile {
  /** Data URL (JPEG / PNG / WebP, already shrunk by the studio), "" = use the Google picture. */
  photo: string;
  role: string;
  goals: string[];
  experience: string;
  country: string;
  bio: string;
}
export interface User { id: string; email: string; name: string; picture: string; created: number; username: string; onboarded: boolean; profile: Profile }

export const ROLES = ["student", "creator", "freelancer", "startup", "business", "agency", "developer", "other"] as const;
export const GOALS = ["website", "mobile-app", "store", "portfolio", "blog", "landing-page", "internal-tool", "community"] as const;
export const EXPERIENCE = ["new", "some", "pro"] as const;
const USERNAME = /^[a-z0-9][a-z0-9_.]{1,22}[a-z0-9]$/;
const RESERVED = new Set(["admin", "wren", "support", "help", "api", "about", "privacy", "terms", "account", "settings", "login", "signin", "signup", "root", "osian"]);
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
export interface ProjectMeta { id: string; name: string; rev: number; updated: number; size: number }
/** v1.3a sharing: who else works on a project, and what they may do. The owner is always "owner". */
export const SHARE_ROLES = ["viewer", "editor", "admin"] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];
export interface Member { email: string; role: ShareRole; name: string; picture: string; joined: boolean; invited: number }
export interface SharedMeta extends ProjectMeta { owner: string; ownerName: string; ownerEmail: string; role: ShareRole }
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const RANK: Record<string, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] };
}

const PID = /^[A-Za-z0-9_-]{4,80}$/;
const BID = /^[A-Za-z0-9_.-]{4,120}$/;
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
const err = (status: number, message: string) => Object.assign(new Error(message), { status });

export interface AccountsOptions {
  dir: string;
  /** Limits per account (bytes / count). */
  maxProjects?: number;
  maxProjectBytes?: number;
  maxFileBytes?: number;
  maxTotalBytes?: number;
  sessionDays?: number;
  now?: () => number;
}

export async function createAccounts(o: AccountsOptions) {
  const now = o.now ?? Date.now;
  const lim = { projects: o.maxProjects ?? 500, project: o.maxProjectBytes ?? 8_000_000, file: o.maxFileBytes ?? 15_000_000, total: o.maxTotalBytes ?? 1_000_000_000 };
  const sessionMs = (o.sessionDays ?? 60) * 86_400_000;
  mkdirSync(o.dir, { recursive: true });
  let mod: { DatabaseSync: new (path: string) => Db };
  try {
    // Quiet Node's "experimental" notice for the built-in SQLite module.
    const emit = process.emitWarning;
    process.emitWarning = ((w: unknown, ...rest: unknown[]) => { if (String((w as { message?: string })?.message ?? w).includes("SQLite")) return; return (emit as (...a: unknown[]) => void).call(process, w, ...rest); }) as typeof process.emitWarning;
    mod = (await import("node:sqlite")) as unknown as typeof mod;
    process.emitWarning = emit;
  } catch { throw new Error("Wren accounts need Node 22.5 or newer (built-in SQLite)"); }
  const db = new mod.DatabaseSync(join(o.dir, "wren.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, provider TEXT NOT NULL, subject TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', picture TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, seen INTEGER NOT NULL, UNIQUE (provider, subject));
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL, expires INTEGER NOT NULL, agent TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS projects (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL, size INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, id));
    CREATE TABLE IF NOT EXISTS files (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (user_id, id));
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  `);
  // v1.0i: profiles (added to existing databases in place).
  const cols = new Set(db.prepare("PRAGMA table_info(users)").all().map((r) => String(r.name)));
  if (!cols.has("username")) db.exec("ALTER TABLE users ADD COLUMN username TEXT");
  if (!cols.has("profile")) db.exec("ALTER TABLE users ADD COLUMN profile TEXT NOT NULL DEFAULT '{}'");
  if (!cols.has("onboarded")) db.exec("ALTER TABLE users ADD COLUMN onboarded INTEGER NOT NULL DEFAULT 0");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username) WHERE username IS NOT NULL");
  // v1.3a: project members, by email (people who haven't signed in yet see the project once they do).
  db.exec(`
    CREATE TABLE IF NOT EXISTS members (owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, project TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, invited INTEGER NOT NULL, by TEXT NOT NULL DEFAULT '', PRIMARY KEY (owner, project, email));
    CREATE INDEX IF NOT EXISTS members_email ON members(email);
  `);
  const filesDir = join(o.dir, "files");
  const fileAt = (uid: string, id: string) => join(filesDir, uid, id);
  const toUser = (r: Record<string, unknown>): User => {
    let pr: Partial<Profile> = {};
    try { pr = JSON.parse(String(r.profile ?? "{}")) as Partial<Profile>; } catch { pr = {}; }
    return {
      id: String(r.id), email: String(r.email), name: String(r.name), picture: String(r.picture), created: Number(r.created),
      username: r.username ? String(r.username) : "", onboarded: Number(r.onboarded ?? 0) === 1,
      profile: { photo: pr.photo ?? "", role: pr.role ?? "", goals: Array.isArray(pr.goals) ? pr.goals : [], experience: pr.experience ?? "", country: pr.country ?? "", bio: pr.bio ?? "" },
    };
  };
  const usernameError = (u: string): string | null => {
    if (!USERNAME.test(u)) return "Usernames are 3–24 letters, numbers, dots or underscores";
    if (RESERVED.has(u)) return "That username is taken";
    return null;
  };

  const api = {
    /** v2.8a: the database itself, for the email sign-in + invites module (same file, same connection). */
    db,
    /** After a verified sign-in: find or make the account, start a session. */
    signIn(provider: string, subject: string, profile: { email: string; name?: string; picture?: string }, agent = ""): { session: string; user: User } {
      if (!subject || !profile.email) throw err(400, "The sign-in didn't say who you are");
      const t = now();
      let row = db.prepare("SELECT * FROM users WHERE provider = ? AND subject = ?").get(provider, subject);
      if (!row) {
        const id = `u_${randomBytes(12).toString("base64url")}`;
        db.prepare("INSERT INTO users (id, provider, subject, email, name, picture, created, seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, provider, subject, profile.email, profile.name ?? "", profile.picture ?? "", t, t);
        row = db.prepare("SELECT * FROM users WHERE id = ?").get(id)!;
      } else db.prepare("UPDATE users SET email = ?, name = CASE WHEN onboarded = 1 THEN name ELSE ? END, picture = ?, seen = ? WHERE id = ?").run(profile.email, profile.name ?? String(row.name), profile.picture ?? String(row.picture), t, row.id);
      const session = `ws_${randomBytes(32).toString("base64url")}`;
      db.prepare("INSERT INTO sessions (hash, user_id, created, expires, agent) VALUES (?, ?, ?, ?, ?)").run(sha(session), row.id, t, t + sessionMs, agent.slice(0, 200));
      db.prepare("DELETE FROM sessions WHERE expires < ?").run(t);
      return { session, user: toUser(db.prepare("SELECT * FROM users WHERE id = ?").get(row.id)!) };
    },
    /** Who a session token belongs to (sliding expiry). */
    user(session: string): User | null {
      if (!/^ws_[A-Za-z0-9_-]{40,60}$/.test(session)) return null;
      const s = db.prepare("SELECT * FROM sessions WHERE hash = ?").get(sha(session));
      if (!s || Number(s.expires) < now()) return null;
      if (Number(s.expires) - now() < sessionMs / 2) db.prepare("UPDATE sessions SET expires = ? WHERE hash = ?").run(now() + sessionMs, s.hash);
      const u = db.prepare("SELECT * FROM users WHERE id = ?").get(s.user_id);
      return u ? toUser(u) : null;
    },
    signOut(session: string, everywhere = false): void {
      const s = db.prepare("SELECT user_id FROM sessions WHERE hash = ?").get(sha(session));
      if (!s) return;
      if (everywhere) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(s.user_id);
      else db.prepare("DELETE FROM sessions WHERE hash = ?").run(sha(session));
    },
    list(uid: string): ProjectMeta[] {
      return db.prepare("SELECT id, name, rev, updated, size FROM projects WHERE user_id = ? AND deleted = 0 ORDER BY updated DESC").all(uid).map((r) => ({ id: String(r.id), name: String(r.name), rev: Number(r.rev), updated: Number(r.updated), size: Number(r.size) }));
    },
    get(uid: string, id: string): (ProjectMeta & { data: unknown }) | null {
      if (!PID.test(id)) return null;
      const r = db.prepare("SELECT * FROM projects WHERE user_id = ? AND id = ? AND deleted = 0").get(uid, id);
      return r ? { id, name: String(r.name), rev: Number(r.rev), updated: Number(r.updated), size: Number(r.size), data: JSON.parse(String(r.data)) } : null;
    },
    /** Save a project. `base` is the rev this copy started from: a newer rev on the server is a conflict (409) unless forced. */
    put(uid: string, id: string, name: string, data: unknown, base: number | null, force = false): ProjectMeta {
      if (!PID.test(id)) throw err(400, "Bad project id");
      const text = JSON.stringify(data);
      if (text.length > lim.project) throw err(413, `Projects can be up to ${Math.round(lim.project / 1e6)} MB`);
      const cur = db.prepare("SELECT rev, deleted FROM projects WHERE user_id = ? AND id = ?").get(uid, id);
      if (!cur) {
        const n = Number(db.prepare("SELECT COUNT(*) AS n FROM projects WHERE user_id = ? AND deleted = 0").get(uid)!.n);
        if (n >= lim.projects) throw err(507, `You can keep ${lim.projects} projects in Wren Cloud`);
      } else if (!force && !Number(cur.deleted) && base !== null && Number(cur.rev) > base) throw err(409, "Changed on another device");
      const rev = (cur ? Number(cur.rev) : 0) + 1, t = now();
      db.prepare("INSERT INTO projects (user_id, id, name, data, rev, updated, size, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0) ON CONFLICT (user_id, id) DO UPDATE SET name = excluded.name, data = excluded.data, rev = excluded.rev, updated = excluded.updated, size = excluded.size, deleted = 0")
        .run(uid, id, name.slice(0, 200) || "Untitled", text, rev, t, text.length);
      return { id, name, rev, updated: t, size: text.length };
    },
    remove(uid: string, id: string): boolean {
      if (!PID.test(id)) return false;
      db.prepare("DELETE FROM members WHERE owner = ? AND project = ?").run(uid, id);
      return Number(db.prepare("UPDATE projects SET deleted = 1, data = '{}', updated = ? WHERE user_id = ? AND id = ? AND deleted = 0").run(now(), uid, id).changes) > 0;
    },
    /* ---------- v1.3a sharing */
    /** The caller's role on someone's project: "owner", a share role, or null (no access). */
    roleOf(uid: string, owner: string, id: string): "owner" | ShareRole | null {
      if (!PID.test(id)) return null;
      if (uid === owner) return db.prepare("SELECT 1 AS x FROM projects WHERE user_id = ? AND id = ? AND deleted = 0").get(owner, id) ? "owner" : null;
      const me = db.prepare("SELECT email FROM users WHERE id = ?").get(uid);
      if (!me) return null;
      const r = db.prepare("SELECT m.role FROM members m JOIN projects p ON p.user_id = m.owner AND p.id = m.project AND p.deleted = 0 WHERE m.owner = ? AND m.project = ? AND m.email = ?").get(owner, id, String(me.email).toLowerCase());
      return r ? (String(r.role) as ShareRole) : null;
    },
    members(uid: string, owner: string, id: string): { owner: { email: string; name: string; picture: string }; members: Member[]; role: string } {
      const role = api.roleOf(uid, owner, id);
      if (!role) throw err(404, "Not found");
      const o = db.prepare("SELECT email, name, picture FROM users WHERE id = ?").get(owner)!;
      const list = db.prepare("SELECT m.email, m.role, m.invited, u.name, u.picture, u.id AS uid FROM members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.owner = ? AND m.project = ? ORDER BY m.invited").all(owner, id)
        .map((r) => ({ email: String(r.email), role: String(r.role) as ShareRole, name: String(r.name ?? ""), picture: String(r.picture ?? ""), joined: !!r.uid, invited: Number(r.invited) }));
      return { owner: { email: String(o.email), name: String(o.name), picture: String(o.picture) }, members: list, role };
    },
    /** Add or change a member. Owners and admins manage people; admins can't make admins or touch other admins. */
    share(uid: string, owner: string, id: string, rawEmail: string, role: string): Member[] {
      const mine = api.roleOf(uid, owner, id);
      if (!mine) throw err(404, "Not found");
      if (RANK[mine]! < 3) throw err(403, "Only the owner or an admin can share this project");
      const email = rawEmail.trim().toLowerCase();
      if (!EMAIL.test(email)) throw err(400, "That doesn't look like an email address");
      if (!(SHARE_ROLES as readonly string[]).includes(role)) throw err(400, "Pick viewer, editor or admin");
      const ownerEmail = String(db.prepare("SELECT email FROM users WHERE id = ?").get(owner)!.email).toLowerCase();
      if (email === ownerEmail) throw err(400, "That's the owner");
      const cur = db.prepare("SELECT role FROM members WHERE owner = ? AND project = ? AND email = ?").get(owner, id, email);
      if (mine === "admin" && (role === "admin" || String(cur?.role ?? "") === "admin")) throw err(403, "Only the owner can manage admins");
      const n = Number(db.prepare("SELECT COUNT(*) AS n FROM members WHERE owner = ? AND project = ?").get(owner, id)!.n);
      if (!cur && n >= 50) throw err(507, "A project can have up to 50 people");
      db.prepare("INSERT INTO members (owner, project, email, role, invited, by) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner, project, email) DO UPDATE SET role = excluded.role").run(owner, id, email, role, now(), uid);
      return api.members(uid, owner, id).members;
    },
    /** Remove someone (owner / admin), or leave (anyone removing themselves). */
    unshare(uid: string, owner: string, id: string, rawEmail: string): Member[] | null {
      const mine = api.roleOf(uid, owner, id);
      if (!mine) throw err(404, "Not found");
      const email = rawEmail.trim().toLowerCase();
      const me = String(db.prepare("SELECT email FROM users WHERE id = ?").get(uid)!.email).toLowerCase();
      const cur = db.prepare("SELECT role FROM members WHERE owner = ? AND project = ? AND email = ?").get(owner, id, email);
      if (!cur) throw err(404, "They aren't on this project");
      if (email !== me) {
        if (RANK[mine]! < 3) throw err(403, "Only the owner or an admin can remove people");
        if (mine === "admin" && String(cur.role) === "admin") throw err(403, "Only the owner can remove admins");
      }
      db.prepare("DELETE FROM members WHERE owner = ? AND project = ? AND email = ?").run(owner, id, email);
      return email === me ? null : api.members(uid, owner, id).members;
    },
    /** Projects other people shared with this account. */
    sharedWith(uid: string): SharedMeta[] {
      const me = db.prepare("SELECT email FROM users WHERE id = ?").get(uid);
      if (!me) return [];
      return db.prepare("SELECT p.id, p.name, p.rev, p.updated, p.size, p.user_id AS owner, u.name AS oname, u.email AS oemail, m.role FROM members m JOIN projects p ON p.user_id = m.owner AND p.id = m.project AND p.deleted = 0 JOIN users u ON u.id = p.user_id WHERE m.email = ? AND p.user_id <> ? ORDER BY p.updated DESC").all(String(me.email).toLowerCase(), uid)
        .map((r) => ({ id: String(r.id), name: String(r.name), rev: Number(r.rev), updated: Number(r.updated), size: Number(r.size), owner: String(r.owner), ownerName: String(r.oname), ownerEmail: String(r.oemail), role: String(r.role) as ShareRole }));
    },
    /** Read a project as its owner or a member. */
    getShared(uid: string, owner: string, id: string): (ProjectMeta & { data: unknown; role: string }) | null {
      const role = api.roleOf(uid, owner, id);
      if (!role) return null;
      const p = api.get(owner, id);
      return p ? { ...p, role } : null;
    },
    /** Save as an editor / admin: same rev check as the owner's own saves. Members can't create or rename projects away. */
    putShared(uid: string, owner: string, id: string, name: string, data: unknown, base: number | null, force = false): ProjectMeta {
      const role = api.roleOf(uid, owner, id);
      if (!role) throw err(404, "Not found");
      if (RANK[role]! < 2) {
        // v1.3c: viewers may save their comments, as long as nothing else in the project changed.
        const cur = api.get(owner, id);
        const strip = (d: unknown) => JSON.stringify({ ...(d as Record<string, unknown>), comments: undefined });
        if (!cur || strip(cur.data) !== strip(data)) throw err(403, "You can view this project, not edit it");
        return api.put(owner, id, cur.name, data, null, true);
      }
      return api.put(owner, id, name, data, base, force);
    },
    /** Files of a shared project live in the owner's storage (and count against it). */
    canFiles(uid: string, owner: string, id: string, write: boolean): boolean {
      const role = api.roleOf(uid, owner, id);
      return !!role && RANK[role]! >= (write ? 2 : 1);
    },
    /** Uploaded images / fonts / files for a project (content-addressed ids from the studio). */
    hasFiles(uid: string, ids: string[]): string[] {
      const out: string[] = [];
      for (const id of ids.slice(0, 2000)) if (BID.test(id) && db.prepare("SELECT 1 AS x FROM files WHERE user_id = ? AND id = ?").get(uid, id)) out.push(id);
      return out;
    },
    putFile(uid: string, id: string, type: string, bytes: Uint8Array): void {
      if (!BID.test(id)) throw err(400, "Bad file id");
      if (bytes.length > lim.file) throw err(413, `Files can be up to ${Math.round(lim.file / 1e6)} MB`);
      const used = Number(db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE user_id = ?").get(uid)!.n);
      if (used + bytes.length > lim.total) throw err(507, "Your Wren Cloud storage is full");
      mkdirSync(join(filesDir, uid), { recursive: true });
      const tmp = `${fileAt(uid, id)}.tmp`;
      writeFileSync(tmp, bytes);
      renameSync(tmp, fileAt(uid, id));
      db.prepare("INSERT INTO files (user_id, id, type, size, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, id) DO UPDATE SET type = excluded.type, size = excluded.size").run(uid, id, type.slice(0, 100) || "application/octet-stream", bytes.length, now());
    },
    getFile(uid: string, id: string): { type: string; bytes: Uint8Array } | null {
      if (!BID.test(id)) return null;
      const r = db.prepare("SELECT type FROM files WHERE user_id = ? AND id = ?").get(uid, id);
      if (!r || !existsSync(fileAt(uid, id))) return null;
      return { type: String(r.type), bytes: readFileSync(fileAt(uid, id)) };
    },
    usage(uid: string): { projects: number; bytes: number; limit: number } {
      const p = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS s FROM projects WHERE user_id = ? AND deleted = 0").get(uid)!;
      const f = Number(db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE user_id = ?").get(uid)!.n);
      return { projects: Number(p.n), bytes: Number(p.s) + f, limit: lim.total };
    },
    /** Delete the account and everything in it (Google Limited Use: on request, all data goes). v2.5d: also its places
     * in other people's projects, and the one-click connection keys its projects held (returned so they're revoked). */
    deleteAccount(uid: string): { email: string; projects: string[]; vaultKeys: string[] } {
      const email = String(db.prepare("SELECT email FROM users WHERE id = ?").get(uid)?.email ?? "").toLowerCase();
      const keys = new Set<string>();
      const projects: string[] = [];
      for (const r of db.prepare("SELECT id, data FROM projects WHERE user_id = ?").all(uid)) { projects.push(String(r.id)); for (const m of String(r.data ?? "").matchAll(/\bwk_[A-Za-z0-9_-]{16,128}/g)) keys.add(m[0]); }
      db.exec("BEGIN");
      try {
        for (const t of ["sessions", "projects", "files", "members"]) db.prepare(`DELETE FROM ${t} WHERE ${t === "members" ? "owner" : "user_id"} = ?`).run(uid);
        if (email) db.prepare("DELETE FROM members WHERE email = ?").run(email);
        db.prepare("DELETE FROM users WHERE id = ?").run(uid);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      const d = join(filesDir, uid);
      if (existsSync(d) && statSync(d)?.isDirectory()) rmSync(d, { recursive: true, force: true });
      return { email, projects, vaultKeys: [...keys] };
    },
    count: () => Number(db.prepare("SELECT COUNT(*) AS n FROM users").get()!.n),
    /** Free for this account (or already theirs)? */
    usernameFree(uid: string, raw: string): { ok: boolean; message?: string } {
      const u = raw.trim().toLowerCase().replace(/^@/, "");
      const bad = usernameError(u);
      if (bad) return { ok: false, message: bad };
      const r = db.prepare("SELECT id FROM users WHERE username = ?").get(u);
      return r && String(r.id) !== uid ? { ok: false, message: "That username is taken" } : { ok: true };
    },
    /** Save the welcome survey / profile edits. Name, username, role + at least one goal are required. */
    saveProfile(uid: string, b: Record<string, unknown>): User {
      const name = String(b.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
      if (name.length < 2) throw err(400, "Add your name");
      const username = String(b.username ?? "").trim().toLowerCase().replace(/^@/, "");
      const free = api.usernameFree(uid, username);
      if (!free.ok) throw err(free.message === "That username is taken" ? 409 : 400, free.message!);
      const role = String(b.role ?? "");
      if (!(ROLES as readonly string[]).includes(role)) throw err(400, "Pick what describes you");
      const goals = (Array.isArray(b.goals) ? b.goals.map(String) : []).filter((g) => (GOALS as readonly string[]).includes(g));
      if (!goals.length) throw err(400, "Pick at least one thing you want to build");
      const experience = (EXPERIENCE as readonly string[]).includes(String(b.experience ?? "")) ? String(b.experience) : "new";
      const country = /^[A-Z]{2}$/.test(String(b.country ?? "")) ? String(b.country) : "";
      const bio = String(b.bio ?? "").trim().slice(0, 280);
      const photo = String(b.photo ?? "");
      if (photo && (!PHOTO.test(photo) || photo.length > 400_000)) throw err(400, "Use a JPEG, PNG or WebP photo under 300 KB");
      const profile: Profile = { photo, role, goals: [...new Set(goals)], experience, country, bio };
      try {
        db.prepare("UPDATE users SET name = ?, username = ?, profile = ?, onboarded = 1 WHERE id = ?").run(name, username, JSON.stringify(profile), uid);
      } catch { throw err(409, "That username is taken"); }
      return toUser(db.prepare("SELECT * FROM users WHERE id = ?").get(uid)!);
    },
  };
  return api;
}
export type Accounts = Awaited<ReturnType<typeof createAccounts>>;
