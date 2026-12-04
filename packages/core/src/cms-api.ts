import type { Collection, Project } from "./types.ts";
import { rowsOf } from "./cms.ts";

/** v2.3a: CSV out (the same shape CSV import reads back), and the public CMS API switch. */
const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
const cell = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Header = field labels (import matches labels or keys), then one line per row; drafts included, with a Status column when any exist. */
export function collectionCsv(p: Project, collectionId: string): string {
  const c = p.data.collections.find((x) => x.id === collectionId);
  if (!c) return "";
  const rows = rowsOf(c);
  const status = rows.some((r) => r._status === "draft" || r._publishAt);
  const head = [...c.fields.map((f) => f.label || f.key), ...(status ? ["Status", "Publish at"] : [])];
  const lines = rows.map((r) => [...c.fields.map((f) => cell(r[f.key])), ...(status ? [cell(r._status ?? "published"), cell(r._publishAt ?? "")] : [])].join(","));
  return [head.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}
export const cmsSlug = (c: Pick<Collection, "name" | "id">) => c.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || c.id;
export function setCollectionApi(p: Project, collectionId: string, on: boolean): Project {
  if (!p.data.collections.some((c) => c.id === collectionId)) return p;
  return bump({ ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === collectionId ? (on ? { ...c, api: true } : (({ api: _a, ...rest }) => rest)(c)) : c)) } });
}
/** Collections served at /api/cms/<slug>, with unique slugs. */
export function apiCollections(p: Project): { collection: Collection; slug: string }[] {
  const used = new Set<string>();
  return p.data.collections.filter((c) => c.api).map((c) => {
    let slug = cmsSlug(c), n = 2; while (used.has(slug)) slug = `${cmsSlug(c)}-${n++}`; used.add(slug);
    return { collection: c, slug };
  });
}
