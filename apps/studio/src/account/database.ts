/**
 * v2.4d JXCode Database from the studio: set it up, send the collections + rules, copy records in, see counts.
 * The owner's JXCode session does the admin calls; the studio preview reads + writes as the owner too.
 */
import { dbConfigOf, dbSlugs, dbTarget, liveCollections, seedFor, setDatabase, type Project } from "../../../../packages/core/src/index.ts";
import { dbCall, type DbOp, type DbTarget } from "../../../../packages/compiler-react/runtime/db.ts";
import { collabAuth, signInToJxcode } from "./cloud.ts";

async function owner<T>(base: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const a = collabAuth();
  if (!a) throw new Error("Sign in to JXCode to use JXCode Database");
  const r = await fetch(`${base.replace(/\/+$/, "")}/db${path}`, { method: init.method ?? "GET", headers: { Authorization: `Bearer ${a.session}`, Accept: "application/json", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) })
    .catch(() => { throw new Error("Couldn't reach JXCode Connect: check your connection"); });
  const j = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (!r.ok) throw new Error(j.message || `JXCode Database answered ${r.status}`);
  return j;
}

export interface DbInfo { id: string; name: string; counts: Record<string, number> }

/** Set up (or reconnect) this project's database, send its collections + rules, and copy the records in where it's empty. */
export async function setupDatabase(p: Project, ensureSignIn = true): Promise<{ project: Project; info: DbInfo; copied: number }> {
  if (!collabAuth() && ensureSignIn) await signInToJxcode();
  const a = collabAuth();
  if (!a) throw new Error("Sign in to JXCode to use JXCode Database");
  let q = p;
  if (!q.data.database?.id) {
    const made = await owner<{ id: string }>(a.base, "/create", { method: "POST", body: { project: p.id, name: p.name } });
    q = setDatabase(q, { id: made.id, base: a.base });
  }
  const r = await syncDatabase(q);
  return { project: q, ...r };
}

/** Send the collections + rules (after changing them); copy the project's own records into empty collections. */
export async function syncDatabase(p: Project): Promise<{ info: DbInfo; copied: number }> {
  const db = p.data.database;
  if (!db?.id) throw new Error("Set up JXCode Database first");
  await owner(db.base, `/${encodeURIComponent(db.id)}/config`, { method: "PUT", body: dbConfigOf(p) });
  let info = await owner<DbInfo>(db.base, `/${encodeURIComponent(db.id)}/info`);
  const slugs = dbSlugs(p);
  let copied = 0;
  for (const c of liveCollections(p)) {
    const slug = slugs[c.id]!, rows = seedFor(c);
    if (!rows.length || (info.counts?.[slug] ?? 0) > 0) continue;
    const r = await owner<{ imported: number }>(db.base, `/${encodeURIComponent(db.id)}/admin/${encodeURIComponent(slug)}/import`, { method: "POST", body: { rows } });
    copied += r.imported;
  }
  if (copied) info = await owner<DbInfo>(db.base, `/${encodeURIComponent(db.id)}/info`);
  return { info, copied };
}

export async function databaseInfo(p: Project): Promise<DbInfo | null> {
  const db = p.data.database;
  if (!db?.id || !collabAuth()) return null;
  return owner<DbInfo>(db.base, `/${encodeURIComponent(db.id)}/info`);
}

/** Replace a collection's records in the database with the project's own copy. */
export async function replaceRecords(p: Project, collectionId: string): Promise<number> {
  const db = p.data.database, c = p.data.collections.find((x) => x.id === collectionId);
  if (!db?.id || !c) throw new Error("Set up JXCode Database first");
  const slug = dbSlugs(p)[c.id]!;
  const r = await owner<{ imported: number }>(db.base, `/${encodeURIComponent(db.id)}/admin/${encodeURIComponent(slug)}/import`, { method: "POST", body: { rows: seedFor(c), replace: true } });
  return r.imported;
}

/** The studio preview: the owner reads + writes everything (people's own rules apply in the published app). */
export function previewTarget(p: Project): DbTarget | null {
  const t = dbTarget(p), a = collabAuth();
  return t && a ? { ...t, admin: true } : null;
}
export async function previewDb(p: Project, o: DbOp): Promise<unknown> {
  const t = previewTarget(p);
  if (!t) throw new Error(dbTarget(p) ? "Sign in to JXCode to use the database in preview" : "Set up JXCode Database first (Data)");
  return dbCall(t, o, collabAuth()!.session);
}
