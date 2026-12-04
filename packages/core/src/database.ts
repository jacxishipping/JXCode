import type { Collection, DbRule, DbRules, Project } from "./types.ts";
import type { Issue } from "./validate.ts";
import { cmsSlug } from "./cms-api.ts";
import { rowsOf } from "./cms.ts";
import { walkProject } from "./walk.ts";
import { listQueryOf } from "./cms.ts";

/**
 * v2.4a Wren Database, project side: which collections live in the database, their rules, and the config the studio
 * sends to the server (slugs, field types, roles, which sign-ins to believe). Records of a live collection are on the
 * server, not in the project; the project's own records are only a starting copy.
 */
export const DB_DEFAULT_RULES: DbRules = { read: { who: "everyone" }, create: { who: "signedIn" }, update: { who: "owner" }, delete: { who: "owner" } };
export const DB_WHO_LABEL: Record<DbRule["who"], string> = { everyone: "Everyone", signedIn: "Signed-in people", owner: "Only who added it", roles: "Chosen roles", nobody: "Only you (in JXCode)" };
export const isLive = (c: Collection | undefined): boolean => c?.storage === "wren";
export const liveCollections = (p: Project) => p.data.collections.filter(isLive);
export const rulesOf = (c: Collection): DbRules => ({ ...DB_DEFAULT_RULES, ...(c.rules ?? {}) });

/** Unique, URL-safe names for every collection (the database's table names). */
export function dbSlugs(p: Project): Record<string, string> {
  const out: Record<string, string> = {}, used = new Set<string>();
  for (const c of p.data.collections) {
    let s = (cmsSlug(c).replace(/[^a-z0-9-]/g, "").slice(0, 50) || "c").replace(/^-+/, "") || "c";
    if (!/^[a-z0-9]/.test(s)) s = `c${s}`;
    let x = s, i = 2; while (used.has(x)) x = `${s}-${i++}`;
    used.add(x); out[c.id] = x;
  }
  return out;
}
export const dbSlugOf = (p: Project, collectionId: string) => dbSlugs(p)[collectionId] ?? collectionId;

const editData = (p: Project, id: string, fn: (c: Collection) => Collection): Project => ({ ...p, version: p.version + 1, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === id ? fn(c) : c)) } });
export function setCollectionStorage(p: Project, id: string, live: boolean): Project {
  return editData(p, id, (c) => { const { storage: _s, ...rest } = c; return live ? { ...rest, storage: "wren", rules: c.rules ?? DB_DEFAULT_RULES } : rest; });
}
export function setCollectionRule(p: Project, id: string, action: keyof DbRules, rule: DbRule): Project {
  return editData(p, id, (c) => ({ ...c, rules: { ...rulesOf(c), [action]: rule.who === "roles" ? { who: "roles", roles: rule.roles ?? [] } : { who: rule.who } } }));
}
export const setDatabase = (p: Project, db: { id: string; base: string } | null): Project => {
  const { database: _d, ...rest } = p.data;
  return { ...p, version: p.version + 1, data: db ? { ...rest, database: db } : rest };
};

/** What the server gets (PUT /db/<id>/config). */
export function dbConfigOf(p: Project) {
  const slugs = dbSlugs(p);
  const a = p.auth;
  return {
    collections: liveCollections(p).map((c) => ({ id: c.id, slug: slugs[c.id]!, name: c.name, rules: rulesOf(c),
      fields: c.fields.map((f) => ({ key: f.key, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options?.length ? { options: f.options } : {}) })) })),
    roles: a?.roles?.length ? a.roles : ["member"],
    defaultRole: a?.defaultRole || a?.roles?.[0] || "member",
    auth: a?.enabled ? (a.backend === "supabase" ? { supabaseUrl: a.config.url ?? "", supabaseKey: a.config.anonKey ?? "" } : { firebaseProject: a.config.projectId ?? "" }) : {},
  };
}
/** The project's own records, ready to copy into the database. */
export const seedFor = (c: Collection) => rowsOf(c).filter((r) => r._status !== "draft").map(({ id: _id, _status: _st, _publishAt: _pa, ...rest }) => rest);

export function databaseIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const live = liveCollections(p);
  if (live.length && !p.data.database?.id) out.push({ level: "warning", path: "data.database", message: "Some collections use JXCode Database, which is not configured. Open Data and choose Set up database." });
  for (const c of live) {
    const r = rulesOf(c);
    const needsSignIn = (["create", "update", "delete", "read"] as const).some((k) => ["signedIn", "owner", "roles"].includes(r[k].who));
    if (needsSignIn && !p.auth?.enabled) out.push({ level: "warning", path: `data.collections.${c.id}.rules`, message: `"${c.name}" lets signed-in people in, but sign-in is off: turn on Members so people can sign in` });
    for (const k of ["read", "create", "update", "delete"] as const) if (r[k].who === "roles" && !r[k].roles?.length) out.push({ level: "warning", path: `data.collections.${c.id}.rules.${k}`, message: `"${c.name}": pick at least one role` });
  }
  return out;
}

/** What apps need to reach the database (null = not set up or nothing live). kind = which sign-in tokens they send. */
export function dbTarget(p: Project): { base: string; id: string; slugs: Record<string, string>; kind: "supabase" | "firebase" | "" } | null {
  const db = p.data.database;
  if (!db?.id || !liveCollections(p).length) return null;
  const all = dbSlugs(p), slugs: Record<string, string> = {};
  for (const c of liveCollections(p)) slugs[c.id] = all[c.id]!;
  return { base: db.base.replace(/\/+$/, ""), id: db.id, slugs, kind: p.auth?.enabled ? (p.auth.backend === "firebase" ? "firebase" : "supabase") : "" };
}

/** v2.4g phones: collection lists on live collections (list key → collection + its sort / filter / limit). The iOS + Android engine loads them when the app opens. */
export function liveListsOf(p: Project): Record<string, { collection: string; query: ReturnType<typeof listQueryOf> }> | undefined {
  const t = dbTarget(p);
  if (!t) return undefined;
  const out: Record<string, { collection: string; query: ReturnType<typeof listQueryOf> }> = {};
  for (const { node } of walkProject(p)) {
    if (node.type !== "layout.collectionList") continue;
    const cid = String(node.props.collection ?? "");
    if (t.slugs[cid]) out[`list_${node.id.replace(/\W/g, "_")}`] = { collection: cid, query: listQueryOf(node) };
  }
  return Object.keys(out).length ? out : undefined;
}
