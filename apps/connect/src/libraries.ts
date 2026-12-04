import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";

/**
 * v2.5f Shared component libraries in Wren Cloud. Every account has a personal library; team libraries are shared
 * by email (viewer: use · editor: publish, update, remove · admin: members + name). Items are whole packed
 * components (masters + nested ones, styles, swatches, file metadata); the files themselves live with the library so
 * other devices and teammates can open them. Versions are the server's: publishing on top of someone else's newer
 * version is a conflict unless you say "publish anyway".
 */
export const LIB_ROLES = ["viewer", "editor", "admin"] as const;
export type LibRole = (typeof LIB_ROLES)[number] | "owner";
export interface Who { id: string; email: string; name?: string }
export interface LibMeta { id: string; name: string; personal: boolean; role: LibRole; owner: { email: string; name: string }; rev: number; updated: number; items: number }
export interface LibItemRow { id: string; name: string; version: number; updated: number; by: string; deleted: boolean; rev: number; data?: unknown }
export interface LibMember { email: string; role: LibRole; invited: number }

export class LibError extends Error { status: number; code: string; constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; } }
const now = () => Date.now();
const newId = (p: string) => `${p}_${randomBytes(9).toString("base64url")}`;
const RANK: Record<LibRole, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createLibraries(o: { dir: string; maxItemBytes?: number; maxFileBytes?: number; maxLibraries?: number; maxMembers?: number }) {
  mkdirSync(o.dir, { recursive: true });
  const db = new DatabaseSync(join(o.dir, "libraries.db"));
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS libs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, owner_email TEXT NOT NULL, owner_name TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, personal INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS libs_owner ON libs(owner);
    CREATE TABLE IF NOT EXISTS lib_items (lib TEXT NOT NULL REFERENCES libs(id) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, size INTEGER NOT NULL, by TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL, PRIMARY KEY (lib, id));
    CREATE TABLE IF NOT EXISTS lib_members (lib TEXT NOT NULL REFERENCES libs(id) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL, invited INTEGER NOT NULL, PRIMARY KEY (lib, email));
    CREATE INDEX IF NOT EXISTS lib_members_email ON lib_members(email);
    CREATE TABLE IF NOT EXISTS lib_files (lib TEXT NOT NULL REFERENCES libs(id) ON DELETE CASCADE, id TEXT NOT NULL, type TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (lib, id));`);
  const maxItem = o.maxItemBytes ?? 4_000_000, maxFile = o.maxFileBytes ?? 15_000_000, maxLibs = o.maxLibraries ?? 50, maxMembers = o.maxMembers ?? 100;
  const lower = (e: string) => e.trim().toLowerCase();

  function personal(u: Who): string {
    const hit = db.prepare("SELECT id FROM libs WHERE owner = ? AND personal = 1").get(u.id);
    if (hit) return String(hit.id);
    const id = newId("lib");
    db.prepare("INSERT INTO libs (id, owner, owner_email, owner_name, name, personal, created, updated) VALUES (?, ?, ?, ?, ?, 1, ?, ?)").run(id, u.id, lower(u.email), u.name ?? "", "Personal", now(), now());
    return id;
  }
  function roleOf(u: Who, lib: string): LibRole | null {
    const l = db.prepare("SELECT owner FROM libs WHERE id = ?").get(lib);
    if (!l) return null;
    if (l.owner === u.id) return "owner";
    const m = db.prepare("SELECT role FROM lib_members WHERE lib = ? AND email = ?").get(lib, lower(u.email));
    return m ? (String(m.role) as LibRole) : null;
  }
  function need(u: Who, lib: string, at: LibRole): LibRole {
    const r = roleOf(u, lib);
    if (!r) throw new LibError(404, "no_library", "No such library (or it isn't shared with you)");
    if (RANK[r] < RANK[at]) throw new LibError(403, "role", at === "editor" ? "You can use this library but not publish to it" : "Only the library's admins can do that");
    return r;
  }
  const bump = (lib: string) => { db.prepare("UPDATE libs SET rev = rev + 1, updated = ? WHERE id = ?").run(now(), lib); return Number(db.prepare("SELECT rev FROM libs WHERE id = ?").get(lib)!.rev); };
  const meta = (r: Record<string, unknown>, role: LibRole): LibMeta => ({
    id: String(r.id), name: String(r.name), personal: !!r.personal, role, owner: { email: String(r.owner_email), name: String(r.owner_name) }, rev: Number(r.rev), updated: Number(r.updated),
    items: Number(db.prepare("SELECT COUNT(*) AS n FROM lib_items WHERE lib = ? AND deleted = 0").get(String(r.id))!.n),
  });

  return {
    /** Your libraries: personal first, then the team ones you own, then the ones shared with you. */
    list(u: Who): LibMeta[] {
      personal(u);
      const own = db.prepare("SELECT * FROM libs WHERE owner = ? ORDER BY personal DESC, created").all(u.id).map((r) => meta(r, "owner"));
      const shared = db.prepare("SELECT l.*, m.role AS role FROM libs l JOIN lib_members m ON m.lib = l.id WHERE m.email = ? AND l.owner != ? ORDER BY l.created").all(lower(u.email), u.id).map((r) => meta(r, String(r.role) as LibRole));
      return [...own, ...shared];
    },
    create(u: Who, rawName: unknown): LibMeta {
      const name = String(rawName ?? "").trim().slice(0, 80);
      if (!name) throw new LibError(400, "name", "Give the library a name");
      if (Number(db.prepare("SELECT COUNT(*) AS n FROM libs WHERE owner = ?").get(u.id)!.n) >= maxLibs) throw new LibError(409, "too_many", `That's ${maxLibs} libraries: remove one first`);
      const id = newId("lib");
      db.prepare("INSERT INTO libs (id, owner, owner_email, owner_name, name, personal, created, updated) VALUES (?, ?, ?, ?, ?, 0, ?, ?)").run(id, u.id, lower(u.email), u.name ?? "", name, now(), now());
      return meta(db.prepare("SELECT * FROM libs WHERE id = ?").get(id)!, "owner");
    },
    rename(u: Who, lib: string, rawName: unknown): LibMeta {
      const r = need(u, lib, "admin");
      const name = String(rawName ?? "").trim().slice(0, 80);
      if (!name) throw new LibError(400, "name", "Give the library a name");
      db.prepare("UPDATE libs SET name = ?, updated = ? WHERE id = ?").run(name, now(), lib); bump(lib);
      return meta(db.prepare("SELECT * FROM libs WHERE id = ?").get(lib)!, r);
    },
    /** Owner: delete the library for everyone. Member: leave it. */
    remove(u: Who, lib: string): { deleted: boolean; left: boolean } {
      const r = roleOf(u, lib);
      if (!r) throw new LibError(404, "no_library", "No such library");
      if (r === "owner") {
        if (db.prepare("SELECT personal FROM libs WHERE id = ?").get(lib)!.personal) throw new LibError(409, "personal", "Your personal library stays (remove its components instead)");
        db.prepare("DELETE FROM libs WHERE id = ?").run(lib); return { deleted: true, left: false };
      }
      db.prepare("DELETE FROM lib_members WHERE lib = ? AND email = ?").run(lib, lower(u.email)); return { deleted: false, left: true };
    },
    /** Items changed since `since` (0 = everything), removed ones included so devices drop them too. */
    items(u: Who, lib: string, since = 0): { rev: number; items: LibItemRow[] } {
      need(u, lib, "viewer");
      const rev = Number(db.prepare("SELECT rev FROM libs WHERE id = ?").get(lib)!.rev);
      const rows = db.prepare("SELECT * FROM lib_items WHERE lib = ? AND rev > ? ORDER BY rev").all(lib, since);
      return { rev, items: rows.map((r) => ({ id: String(r.id), name: String(r.name), version: Number(r.version), updated: Number(r.updated), by: String(r.by), deleted: !!r.deleted, rev: Number(r.rev), ...(r.deleted ? {} : { data: JSON.parse(String(r.data)) }) })) };
    },
    /** Publish: base = the version you started from (0 for new). Someone else's newer version is a 409 unless force. */
    publish(u: Who, lib: string, id: string, b: { name?: unknown; data?: unknown; base?: unknown; force?: unknown }): LibItemRow {
      need(u, lib, "editor");
      if (!/^[A-Za-z0-9_-]{3,64}$/.test(id)) throw new LibError(400, "id", "Bad component id");
      const data = JSON.stringify(b.data ?? null);
      if (!b.data || typeof b.data !== "object") throw new LibError(400, "data", "Nothing to publish");
      if (data.length > maxItem) throw new LibError(413, "too_big", "That component is too big for the library");
      const cur = db.prepare("SELECT version, deleted, by FROM lib_items WHERE lib = ? AND id = ?").get(lib, id);
      const base = Number(b.base ?? 0);
      if (cur && !cur.deleted && Number(cur.version) !== base && !b.force) throw Object.assign(new LibError(409, "newer", `${String(cur.by)} published v${String(cur.version)} since: update first, or publish anyway`), { current: Number(cur.version) });
      const version = (cur ? Number(cur.version) : 0) + 1;
      const name = String(b.name ?? (b.data as { name?: unknown }).name ?? "Component").slice(0, 120);
      const rev = bump(lib);
      db.prepare("INSERT INTO lib_items (lib, id, name, version, data, size, by, updated, deleted, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?) ON CONFLICT(lib, id) DO UPDATE SET name = excluded.name, version = excluded.version, data = excluded.data, size = excluded.size, by = excluded.by, updated = excluded.updated, deleted = 0, rev = excluded.rev")
        .run(lib, id, name, version, data, data.length, lower(u.email), now(), rev);
      return { id, name, version, updated: now(), by: lower(u.email), deleted: false, rev };
    },
    unpublish(u: Who, lib: string, id: string): boolean {
      need(u, lib, "editor");
      const hit = db.prepare("SELECT 1 FROM lib_items WHERE lib = ? AND id = ? AND deleted = 0").get(lib, id);
      if (!hit) return false;
      const rev = bump(lib);
      db.prepare("UPDATE lib_items SET deleted = 1, data = 'null', size = 0, rev = ?, updated = ?, by = ? WHERE lib = ? AND id = ?").run(rev, now(), lower(u.email), lib, id);
      return true;
    },
    members(u: Who, lib: string): LibMember[] {
      need(u, lib, "viewer");
      const l = db.prepare("SELECT owner_email, created FROM libs WHERE id = ?").get(lib)!;
      return [{ email: String(l.owner_email), role: "owner" as LibRole, invited: Number(l.created) }, ...db.prepare("SELECT email, role, invited FROM lib_members WHERE lib = ? ORDER BY invited").all(lib).map((m) => ({ email: String(m.email), role: String(m.role) as LibRole, invited: Number(m.invited) }))];
    },
    share(u: Who, lib: string, rawEmail: unknown, rawRole: unknown): LibMember[] {
      need(u, lib, "admin");
      if (db.prepare("SELECT personal FROM libs WHERE id = ?").get(lib)!.personal) throw new LibError(409, "personal", "Make a team library to share components");
      const email = lower(String(rawEmail ?? "")), role = String(rawRole ?? "viewer");
      if (!EMAIL.test(email)) throw new LibError(400, "email", "That doesn't look like an email address");
      if (!(LIB_ROLES as readonly string[]).includes(role)) throw new LibError(400, "role", "Role is viewer, editor or admin");
      if (email === String(db.prepare("SELECT owner_email FROM libs WHERE id = ?").get(lib)!.owner_email)) throw new LibError(409, "owner", "That's the library's owner");
      if (Number(db.prepare("SELECT COUNT(*) AS n FROM lib_members WHERE lib = ?").get(lib)!.n) >= maxMembers) throw new LibError(409, "too_many", `That's ${maxMembers} people`);
      db.prepare("INSERT INTO lib_members (lib, email, role, invited) VALUES (?, ?, ?, ?) ON CONFLICT(lib, email) DO UPDATE SET role = excluded.role").run(lib, email, role, now());
      bump(lib);
      return this.members(u, lib);
    },
    unshare(u: Who, lib: string, rawEmail: unknown): LibMember[] {
      const email = lower(String(rawEmail ?? ""));
      if (email !== lower(u.email)) need(u, lib, "admin");
      db.prepare("DELETE FROM lib_members WHERE lib = ? AND email = ?").run(lib, email);
      bump(lib);
      return roleOf(u, lib) ? this.members(u, lib) : [];
    },
    putFile(u: Who, lib: string, id: string, type: string, bytes: Uint8Array): void {
      need(u, lib, "editor");
      if (!/^[A-Za-z0-9_.-]{3,80}$/.test(id)) throw new LibError(400, "id", "Bad file id");
      if (bytes.byteLength > maxFile) throw new LibError(413, "too_big", "That file is too big for the library");
      db.prepare("INSERT INTO lib_files (lib, id, type, bytes) VALUES (?, ?, ?, ?) ON CONFLICT(lib, id) DO UPDATE SET type = excluded.type, bytes = excluded.bytes").run(lib, id, type.slice(0, 100) || "application/octet-stream", bytes);
    },
    hasFiles(u: Who, lib: string, ids: string[]): string[] {
      need(u, lib, "viewer");
      return ids.filter((id) => db.prepare("SELECT 1 FROM lib_files WHERE lib = ? AND id = ?").get(lib, id));
    },
    getFile(u: Who, lib: string, id: string): { type: string; bytes: Uint8Array } | null {
      need(u, lib, "viewer");
      const r = db.prepare("SELECT type, bytes FROM lib_files WHERE lib = ? AND id = ?").get(lib, id);
      return r ? { type: String(r.type), bytes: r.bytes as Uint8Array } : null;
    },
    /** Account deletion: libraries they own go (with everything in them); their places in other people's go too. */
    deleteOwner(uid: string, email: string): number {
      const n = Number(db.prepare("SELECT COUNT(*) AS n FROM libs WHERE owner = ?").get(uid)!.n);
      db.prepare("DELETE FROM libs WHERE owner = ?").run(uid);
      db.prepare("DELETE FROM lib_members WHERE email = ?").run(lower(email));
      return n;
    },
    close() { db.close(); },
  };
}
export type Libraries = ReturnType<typeof createLibraries>;
