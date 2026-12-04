import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { compareVersions, parsePlugin, type PluginManifest } from "../../../packages/core/src/plugins.ts";

/**
 * v1.0p plugin marketplace: the registry Wren studios browse, install from and publish to. Anyone signed in to
 * Wren can publish; the first account to publish an id owns it, and only it can publish new versions, yank a
 * version or remove the plugin. Every file is checked like the studio checks it, stored with its SHA-256, and
 * served as-is so studios can verify what they install. "wren." ids are kept for Wren's own plugins.
 */

interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] };
}
const err = (status: number, message: string) => Object.assign(new Error(message), { status });
export const MAX_PLUGIN_BYTES = 1_500_000;
const PER_DAY = 30;

export interface Publisher { id: string; username: string; email: string; name: string }
export interface RegistryOptions { dir: string; now?: () => number; admins?: string[] }

export interface Listing {
  id: string; name: string; description: string; author: string; icon: string; color: string; homepage: string;
  version: string; permissions: string[]; adds: Record<string, number>; downloads: number; created: number; updated: number; official: boolean;
}

const addsOf = (m: PluginManifest) => Object.fromEntries((["panels", "commands", "blocks", "tools", "exporters"] as const).map((k) => [k, m.contributes?.[k]?.length ?? 0]).filter(([, n]) => n));

export async function createRegistry(o: RegistryOptions) {
  const now = o.now ?? Date.now;
  const admins = new Set((o.admins ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));
  mkdirSync(o.dir, { recursive: true });
  let mod: { DatabaseSync: new (path: string) => Db };
  try {
    const emit = process.emitWarning;
    process.emitWarning = ((w: unknown, ...rest: unknown[]) => { if (String((w as { message?: string })?.message ?? w).includes("SQLite")) return; return (emit as (...a: unknown[]) => void).call(process, w, ...rest); }) as typeof process.emitWarning;
    mod = (await import("node:sqlite")) as unknown as typeof mod;
    process.emitWarning = emit;
  } catch { throw new Error("The plugin marketplace needs Node 22.5 or newer (built-in SQLite)"); }
  const db = new mod.DatabaseSync(join(o.dir, "plugins.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS plugins (id TEXT PRIMARY KEY, owner TEXT NOT NULL, latest TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', homepage TEXT NOT NULL DEFAULT '', permissions TEXT NOT NULL DEFAULT '[]', adds TEXT NOT NULL DEFAULT '{}', downloads INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS versions (id TEXT NOT NULL, version TEXT NOT NULL, data TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, notes TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, yanked INTEGER NOT NULL DEFAULT 0, publisher TEXT NOT NULL, PRIMARY KEY (id, version));
    CREATE TABLE IF NOT EXISTS reports (id TEXT NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (id, user_id));
    CREATE INDEX IF NOT EXISTS plugins_owner ON plugins(owner);
    CREATE INDEX IF NOT EXISTS versions_publisher ON versions(publisher, created);
  `);

  const row = (r: Record<string, unknown>): Listing => ({
    id: String(r.id), name: String(r.name), description: String(r.description), author: String(r.author), icon: String(r.icon), color: String(r.color), homepage: String(r.homepage),
    version: String(r.latest), permissions: JSON.parse(String(r.permissions)) as string[], adds: JSON.parse(String(r.adds)) as Record<string, number>,
    downloads: Number(r.downloads), created: Number(r.created), updated: Number(r.updated), official: String(r.id).startsWith("wren."),
  });
  const live = (id: string) => db.prepare("SELECT * FROM plugins WHERE id = ? AND hidden = 0").get(id);
  const liveVersions = (id: string) => db.prepare("SELECT version FROM versions WHERE id = ? AND yanked = 0").all(id).map((r) => String(r.version)).sort(compareVersions);
  /** Point the listing at the newest version that isn't yanked (or hide it when none are left). */
  function refresh(id: string) {
    const vs = liveVersions(id);
    const latest = vs.at(-1);
    if (!latest) { db.prepare("UPDATE plugins SET hidden = 1 WHERE id = ?").run(id); return; }
    const m = JSON.parse(String(db.prepare("SELECT data FROM versions WHERE id = ? AND version = ?").get(id, latest)!.data)) as PluginManifest;
    db.prepare("UPDATE plugins SET latest = ?, name = ?, description = ?, icon = ?, color = ?, homepage = ?, permissions = ?, adds = ?, hidden = 0 WHERE id = ?")
      .run(latest, m.name, m.description ?? "", m.icon ?? "", m.color ?? "", m.homepage ?? "", JSON.stringify(m.permissions), JSON.stringify(addsOf(m)), id);
  }

  return {
    list(q: { search?: string; sort?: string; limit?: number; offset?: number } = {}): { plugins: Listing[]; total: number } {
      const words = String(q.search ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
      const where = ["hidden = 0", ...words.map(() => "(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(author) LIKE ? OR id LIKE ?)")].join(" AND ");
      const args = words.flatMap((w) => { const l = `%${w.replace(/[%_]/g, "")}%`; return [l, l, l, l]; });
      const order = q.sort === "new" ? "created DESC" : q.sort === "updated" ? "updated DESC" : q.sort === "name" ? "lower(name)" : "downloads DESC, updated DESC";
      const limit = Math.max(1, Math.min(100, Number(q.limit) || 40)), offset = Math.max(0, Number(q.offset) || 0);
      const total = Number(db.prepare(`SELECT COUNT(*) AS n FROM plugins WHERE ${where}`).get(...args)!.n);
      return { total, plugins: db.prepare(`SELECT * FROM plugins WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, offset).map(row) };
    },
    get(id: string) {
      const r = live(id);
      if (!r) return null;
      const versions = db.prepare("SELECT version, sha256, size, notes, created, yanked FROM versions WHERE id = ?").all(id)
        .map((v) => ({ version: String(v.version), sha256: String(v.sha256), size: Number(v.size), notes: String(v.notes), created: Number(v.created), yanked: !!v.yanked }))
        .sort((a, b) => compareVersions(b.version, a.version));
      return { ...row(r), versions };
    },
    /** The file for a version ("latest" = newest not yanked). Counts a download for installs. */
    file(id: string, version: string, count = true): { data: string; sha256: string; version: string } | null {
      const r = live(id);
      if (!r) return null;
      const v = version === "latest" ? String(r.latest) : version;
      const f = db.prepare("SELECT data, sha256, yanked FROM versions WHERE id = ? AND version = ?").get(id, v);
      if (!f || (version === "latest" && f.yanked)) return null;
      if (count) db.prepare("UPDATE plugins SET downloads = downloads + 1 WHERE id = ?").run(id);
      return { data: String(f.data), sha256: String(f.sha256), version: v };
    },
    publish(user: Publisher, text: string, notes = ""): { id: string; version: string; sha256: string; created: boolean } {
      if (Buffer.byteLength(text) > MAX_PLUGIN_BYTES) throw err(413, "Plugins can be up to 1.5 MB");
      const { manifest: m, problems } = parsePlugin(text);
      if (!m) throw err(400, problems.slice(0, 5).join(" · "));
      if (!user.username) throw err(400, "Pick a username in your Wren profile first: it's shown as the plugin's author");
      if (m.id.startsWith("wren.") && !admins.has(user.email.toLowerCase())) throw err(403, `"wren." ids are kept for Wren's own plugins: use your own, like "${user.username}.${m.id.slice(5)}"`);
      const day = Number(db.prepare("SELECT COUNT(*) AS n FROM versions WHERE publisher = ? AND created > ?").get(user.id, now() - 86_400_000)!.n);
      if (day >= PER_DAY) throw err(429, "That's a lot of publishing today: try again tomorrow");
      const have = db.prepare("SELECT owner, latest FROM plugins WHERE id = ?").get(m.id);
      if (have && have.owner !== user.id) throw err(403, `"${m.id}" belongs to another Wren account: pick another id`);
      if (db.prepare("SELECT 1 FROM versions WHERE id = ? AND version = ?").get(m.id, m.version)) throw err(409, `${m.version} is already published: bump the version`);
      const newest = have ? db.prepare("SELECT version FROM versions WHERE id = ?").all(m.id).map((r) => String(r.version)).sort(compareVersions).at(-1) : undefined;
      if (newest && compareVersions(m.version, newest) <= 0) throw err(409, `Publish a version newer than ${newest}`);
      // Stored exactly as checked (normalised JSON), so the SHA-256 matches what studios download.
      const data = JSON.stringify({ ...m, author: m.author || user.username });
      const sha256 = createHash("sha256").update(data).digest("hex");
      const t = now();
      db.exec("BEGIN");
      try {
        db.prepare("INSERT INTO versions (id, version, data, sha256, size, notes, created, publisher) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(m.id, m.version, data, sha256, Buffer.byteLength(data), String(notes).slice(0, 2000), t, user.id);
        if (!have) db.prepare("INSERT INTO plugins (id, owner, latest, name, author, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)").run(m.id, user.id, m.version, m.name, user.username, t, t);
        else db.prepare("UPDATE plugins SET updated = ?, author = ? WHERE id = ?").run(t, user.username, m.id);
        refresh(m.id);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return { id: m.id, version: m.version, sha256, created: !have };
    },
    yank(user: Publisher, id: string, version: string, yanked = true) {
      const p = db.prepare("SELECT owner FROM plugins WHERE id = ?").get(id);
      if (!p) throw err(404, "No such plugin");
      if (p.owner !== user.id) throw err(403, "Only its publisher can do that");
      if (!db.prepare("UPDATE versions SET yanked = ? WHERE id = ? AND version = ?").run(yanked ? 1 : 0, id, version).changes) throw err(404, `No version ${version}`);
      refresh(id);
      return { ok: true, latest: live(id) ? String(live(id)!.latest) : null };
    },
    remove(user: Publisher, id: string) {
      const p = db.prepare("SELECT owner FROM plugins WHERE id = ?").get(id);
      if (!p) throw err(404, "No such plugin");
      if (p.owner !== user.id) throw err(403, "Only its publisher can remove it");
      // The id stays reserved for its owner (so nobody can take it over and ship something else to its users).
      db.prepare("UPDATE versions SET yanked = 1 WHERE id = ?").run(id);
      db.prepare("UPDATE plugins SET hidden = 1 WHERE id = ?").run(id);
      return { ok: true };
    },
    mine(user: Publisher) {
      return db.prepare("SELECT * FROM plugins WHERE owner = ? ORDER BY updated DESC").all(user.id).map((r) => ({ ...row(r), hidden: !!r.hidden }));
    },
    report(user: Publisher, id: string, reason: string) {
      if (!live(id)) throw err(404, "No such plugin");
      db.prepare("INSERT OR REPLACE INTO reports (id, user_id, reason, created) VALUES (?, ?, ?, ?)").run(id, user.id, String(reason).slice(0, 1000) || "No reason given", now());
      const n = Number(db.prepare("SELECT COUNT(*) AS n FROM reports WHERE id = ?").get(id)!.n);
      return { ok: true, reports: n };
    },
    /** Account deleted: their plugins come down (ids stay reserved so nobody can impersonate them). */
    deleteOwner(uid: string) {
      db.prepare("UPDATE plugins SET hidden = 1 WHERE owner = ?").run(uid);
      db.prepare("UPDATE versions SET yanked = 1 WHERE id IN (SELECT id FROM plugins WHERE owner = ?)").run(uid);
      db.prepare("DELETE FROM reports WHERE user_id = ?").run(uid);
    },
    close() { (db as unknown as { close?: () => void }).close?.(); },
  };
}
export type Registry = Awaited<ReturnType<typeof createRegistry>>;
