import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Wren Analytics (v1.0l): first-party, cookieless analytics for apps built with Wren, stored on this server.
 * Apps send page views, events and A/B exposures to POST /a/c. Nothing personal is kept: no IP address, no cookie;
 * the browser's anonymous id is hashed with a per-site salt, the referrer keeps only its host, the user agent only
 * becomes phone / tablet / desktop. Only the Wren account that owns a site can read its numbers.
 */

interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] };
}
const err = (status: number, message: string) => Object.assign(new Error(message), { status });
const SITE = /^st_[A-Za-z0-9_-]{16,40}$/;
const NAME = /^[A-Za-z0-9_:.\- ]{1,80}$/;
const VID = /^[A-Za-z0-9]{8,40}$/;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|uptime|curl|wget|python-requests|axios\//i;

export interface AnalyticsOptions { dir: string; now?: () => number; retentionDays?: number }
export interface StatsRange { days: number }

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const deviceOf = (ua: string, w?: number) => (/ipad|tablet/i.test(ua) || (w && w >= 600 && w < 1024 && /mobile|android/i.test(ua)) ? "tablet" : /mobi|iphone|android/i.test(ua) || (w && w < 600) ? "phone" : "desktop");
const hostOf = (r: unknown) => { try { return new URL(String(r)).hostname.replace(/^www\./, "").slice(0, 120); } catch { return ""; } };

export async function createAnalytics(o: AnalyticsOptions) {
  const now = o.now ?? Date.now;
  mkdirSync(o.dir, { recursive: true });
  let mod: { DatabaseSync: new (path: string) => Db };
  try {
    const emit = process.emitWarning;
    process.emitWarning = ((w: unknown, ...rest: unknown[]) => { if (String((w as { message?: string })?.message ?? w).includes("SQLite")) return; return (emit as (...a: unknown[]) => void).call(process, w, ...rest); }) as typeof process.emitWarning;
    mod = (await import("node:sqlite")) as unknown as typeof mod;
    process.emitWarning = emit;
  } catch { throw new Error("Wren Analytics needs Node 22.5 or newer (built-in SQLite)"); }
  const db = new mod.DatabaseSync(join(o.dir, "analytics.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sites (id TEXT PRIMARY KEY, owner TEXT NOT NULL, project TEXT NOT NULL, name TEXT NOT NULL, salt TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE (owner, project));
    CREATE TABLE IF NOT EXISTS events (site TEXT NOT NULL, ts INTEGER NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', device TEXT NOT NULL, visitor TEXT NOT NULL, ab TEXT NOT NULL DEFAULT '{}', props TEXT NOT NULL DEFAULT '{}');
    CREATE INDEX IF NOT EXISTS events_site_day ON events(site, day);
    CREATE INDEX IF NOT EXISTS events_site_kind ON events(site, kind, name);
  `);
  const salts = new Map<string, string>();
  const saltOf = (site: string) => {
    if (!salts.has(site)) { const r = db.prepare("SELECT salt FROM sites WHERE id = ?").get(site); if (!r) return null; salts.set(site, String(r.salt)); }
    return salts.get(site)!;
  };
  let purged = "";
  const purge = () => {
    const d = dayOf(now());
    if (d === purged) return;
    purged = d;
    db.prepare("DELETE FROM events WHERE ts < ?").run(now() - (o.retentionDays ?? 400) * 86_400_000);
  };
  const owned = (owner: string, site: string) => {
    if (!SITE.test(site)) throw err(400, "Bad site");
    const r = db.prepare("SELECT owner FROM sites WHERE id = ?").get(site);
    if (!r || String(r.owner) !== owner) throw err(404, "No such site");
  };
  const since = (days: number) => dayOf(now() - (Math.min(400, Math.max(1, Math.round(days))) - 1) * 86_400_000);

  return {
    /** One site per (Wren account, project): made the first time analytics is switched on. */
    ensureSite(owner: string, project: string, name: string): { site: string } {
      if (!/^[A-Za-z0-9_-]{4,80}$/.test(project)) throw err(400, "Bad project id");
      const have = db.prepare("SELECT id FROM sites WHERE owner = ? AND project = ?").get(owner, project);
      if (have) { db.prepare("UPDATE sites SET name = ? WHERE id = ?").run(name.slice(0, 80), have.id); return { site: String(have.id) }; }
      const id = `st_${randomBytes(15).toString("base64url")}`;
      db.prepare("INSERT INTO sites (id, owner, project, name, salt, created) VALUES (?, ?, ?, ?, ?, ?)").run(id, owner, project, name.slice(0, 80) || "Site", randomBytes(16).toString("base64url"), now());
      return { site: id };
    },

    /** POST /a/c from a visitor's browser. Quietly ignores anything malformed (it's a beacon). */
    collect(raw: string, ua: string): boolean {
      if (BOT.test(ua) || raw.length > 4000) return false;
      let b: Record<string, unknown>;
      try { b = JSON.parse(raw) as Record<string, unknown>; } catch { return false; }
      const site = String(b.s ?? ""), kind = String(b.k ?? ""), name = String(b.n ?? "").trim(), vid = String(b.v ?? "");
      if (!SITE.test(site) || !["pv", "ev", "x"].includes(kind) || !VID.test(vid)) return false;
      const salt = saltOf(site);
      if (!salt) return false;
      const path = String(b.p ?? "/").split("?")[0]!.slice(0, 300) || "/";
      if (kind !== "pv" && !NAME.test(name)) return false;
      const ab: Record<string, string> = {};
      if (b.ab && typeof b.ab === "object") for (const [k, v] of Object.entries(b.ab as Record<string, unknown>).slice(0, 10)) if (/^[A-Za-z0-9_]{1,40}$/.test(k) && /^[A-Za-z0-9_]{1,20}$/.test(String(v))) ab[k] = String(v);
      const props: Record<string, string | number | boolean> = {};
      if (b.props && typeof b.props === "object") for (const [k, v] of Object.entries(b.props as Record<string, unknown>).slice(0, 12)) props[k.slice(0, 40)] = typeof v === "number" || typeof v === "boolean" ? v : String(v).slice(0, 120);
      const t = now();
      const visitor = createHash("sha256").update(`${salt}:${vid}`).digest("base64url").slice(0, 22);
      db.prepare("INSERT INTO events (site, ts, day, kind, name, path, ref, device, visitor, ab, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(site, t, dayOf(t), kind, kind === "pv" ? path : name, path, kind === "pv" ? hostOf(b.r) : "", deviceOf(ua, Number(b.w) || undefined), visitor, JSON.stringify(ab), JSON.stringify(props));
      purge();
      return true;
    },

    /** The Analytics page: totals, a daily series, top pages / sources / events / devices. */
    stats(owner: string, site: string, days = 30) {
      owned(owner, site);
      const from = since(days);
      const one = (sql: string, ...a: unknown[]) => Number(db.prepare(sql).get(site, from, ...a)?.n ?? 0);
      const totals = {
        visitors: one("SELECT COUNT(DISTINCT visitor) n FROM events WHERE site = ? AND day >= ?"),
        pageviews: one("SELECT COUNT(*) n FROM events WHERE site = ? AND day >= ? AND kind = 'pv'"),
        events: one("SELECT COUNT(*) n FROM events WHERE site = ? AND day >= ? AND kind = 'ev'"),
      };
      const byDay = new Map(db.prepare("SELECT day, COUNT(DISTINCT visitor) v, SUM(kind = 'pv') pv FROM events WHERE site = ? AND day >= ? GROUP BY day").all(site, from).map((r) => [String(r.day), { visitors: Number(r.v), pageviews: Number(r.pv) }]));
      const daily: { day: string; visitors: number; pageviews: number }[] = [];
      for (let t = Date.parse(`${from}T00:00:00Z`); dayOf(t) <= dayOf(now()); t += 86_400_000) daily.push({ day: dayOf(t), ...(byDay.get(dayOf(t)) ?? { visitors: 0, pageviews: 0 }) });
      const top = (sql: string) => db.prepare(sql).all(site, from);
      return {
        totals, daily,
        pages: top("SELECT path, COUNT(*) views, COUNT(DISTINCT visitor) visitors FROM events WHERE site = ? AND day >= ? AND kind = 'pv' GROUP BY path ORDER BY views DESC LIMIT 10").map((r) => ({ path: String(r.path), views: Number(r.views), visitors: Number(r.visitors) })),
        sources: top("SELECT ref, COUNT(DISTINCT visitor) visitors FROM events WHERE site = ? AND day >= ? AND kind = 'pv' AND ref != '' GROUP BY ref ORDER BY visitors DESC LIMIT 10").map((r) => ({ host: String(r.ref), visitors: Number(r.visitors) })),
        events: top("SELECT name, COUNT(*) count, COUNT(DISTINCT visitor) visitors FROM events WHERE site = ? AND day >= ? AND kind = 'ev' GROUP BY name ORDER BY count DESC LIMIT 15").map((r) => ({ name: String(r.name), count: Number(r.count), visitors: Number(r.visitors) })),
        devices: top("SELECT device, COUNT(DISTINCT visitor) visitors FROM events WHERE site = ? AND day >= ? GROUP BY device ORDER BY visitors DESC").map((r) => ({ device: String(r.device), visitors: Number(r.visitors) })),
      };
    },

    /** Deleting a Wren account deletes its sites and every event they collected. */
    deleteOwner(owner: string): number {
      const sites = db.prepare("SELECT id FROM sites WHERE owner = ?").all(owner).map((r) => String(r.id));
      for (const id of sites) { db.prepare("DELETE FROM events WHERE site = ?").run(id); salts.delete(id); }
      db.prepare("DELETE FROM sites WHERE owner = ?").run(owner);
      return sites.length;
    },

    /** One experiment: per variant, visitors who were in it and how many of them hit the goal. */
    experiment(owner: string, site: string, key: string, goal: { kind: "event" | "page"; value: string }, fromTs = 0) {
      owned(owner, site);
      if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) throw err(400, "Bad test key");
      const path = `$.${key}`;
      const seen = db.prepare("SELECT json_extract(ab, ?) v, COUNT(DISTINCT visitor) n FROM events WHERE site = ? AND ts >= ? AND json_extract(ab, ?) IS NOT NULL GROUP BY v").all(path, site, fromTs, path);
      const hit = goal.value.trim()
        ? db.prepare(`SELECT json_extract(ab, ?) v, COUNT(DISTINCT visitor) n FROM events WHERE site = ? AND ts >= ? AND json_extract(ab, ?) IS NOT NULL AND ${goal.kind === "page" ? "kind = 'pv' AND path = ?" : "kind = 'ev' AND name = ?"} GROUP BY v`).all(path, site, fromTs, path, goal.value.trim())
        : [];
      const conv = new Map(hit.map((r) => [String(r.v), Number(r.n)]));
      return seen.map((r) => ({ key: String(r.v), visitors: Number(r.n), conversions: conv.get(String(r.v)) ?? 0 }));
    },
  };
}
export type Analytics = Awaited<ReturnType<typeof createAnalytics>>;
