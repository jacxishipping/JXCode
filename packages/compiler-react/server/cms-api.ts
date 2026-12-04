/**
 * v2.3a CMS API: read-only JSON for collections you switched on (GET /api/cms/<collection>), plus /api/cms with
 * the list of collections + their fields. Zero imports: the same code runs on Vercel, Netlify and Wren Hosting.
 *
 *   ?q=word          search every text field
 *   ?field=value     equals (several = AND); field[gt]=, field[lt]=, field[contains]=, field[ne]=
 *   ?sort=field      ascending, sort=-field descending
 *   ?limit=20&offset=0   (limit at most 100)
 *   ?fields=a,b      only these fields (id always comes along)
 *   /api/cms/<collection>?id=<id> or ?slug=<slug>  one item
 */
export interface CmsField { key: string; label: string; type: string }
export interface CmsCollection { slug: string; name: string; fields: CmsField[]; rows: Record<string, unknown>[] }
export interface CmsPage { items: Record<string, unknown>[]; total: number; limit: number; offset: number }

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
const isNum = (v: unknown) => v !== "" && v !== null && v !== undefined && !Number.isNaN(num(v));
const text = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
function cmp(a: unknown, b: unknown): number {
  if (isNum(a) && isNum(b)) return num(a) - num(b);
  return text(a).localeCompare(text(b), undefined, { numeric: true, sensitivity: "base" });
}

/** Drafts + rows scheduled for later stay out; keys starting with _ are Wren's own. */
export function publicRows(rows: Record<string, unknown>[], now = Date.now()): Record<string, unknown>[] {
  return rows.filter((r) => r._status !== "draft" && !(typeof r._publishAt === "string" && Date.parse(r._publishAt) > now))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("_"))));
}

export function cmsQuery(c: CmsCollection, params: URLSearchParams, now = Date.now()): CmsPage | { error: string; status: number } | Record<string, unknown> {
  const keys = new Set(["id", ...c.fields.map((f) => f.key)]);
  let rows = publicRows(c.rows, now);
  const one = params.get("id") ?? params.get("slug");
  if (one !== null) {
    const by = params.has("id") ? "id" : "slug";
    const hit = rows.find((r) => text(r[by]) === one);
    return hit ?? { error: `No item with ${by} ${one}`, status: 404 };
  }
  const q = (params.get("q") ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((r) => Object.values(r).some((v) => typeof v === "string" && v.toLowerCase().includes(q)));
  for (const [raw, value] of params) {
    if (["q", "sort", "limit", "offset", "fields", "id", "slug"].includes(raw)) continue;
    const m = /^([\w-]+)(?:\[(gt|lt|gte|lte|ne|contains)\])?$/.exec(raw);
    if (!m) return { error: `Can't filter by ${raw}`, status: 400 };
    const [, key, op = "eq"] = m;
    if (!keys.has(key!)) return { error: `No field ${key}. Fields: ${[...keys].join(", ")}`, status: 400 };
    rows = rows.filter((r) => {
      const v = r[key!];
      switch (op) {
        case "gt": return cmp(v, value) > 0;
        case "lt": return cmp(v, value) < 0;
        case "gte": return cmp(v, value) >= 0;
        case "lte": return cmp(v, value) <= 0;
        case "ne": return text(v) !== value;
        case "contains": return Array.isArray(v) ? v.map(text).includes(value) : text(v).toLowerCase().includes(value.toLowerCase());
        default: return Array.isArray(v) ? v.map(text).includes(value) : typeof v === "boolean" ? String(v) === value : text(v) === value;
      }
    });
  }
  const sort = params.get("sort");
  if (sort) {
    const desc = sort.startsWith("-"); const key = sort.replace(/^-/, "");
    if (!keys.has(key)) return { error: `Can't sort by ${key}`, status: 400 };
    rows = [...rows].sort((a, b) => (desc ? -1 : 1) * cmp(a[key], b[key]));
  }
  const limit = Math.max(1, Math.min(100, Math.floor(num(params.get("limit") ?? 20)) || 20));
  const offset = Math.max(0, Math.floor(num(params.get("offset") ?? 0)) || 0);
  const pick = (params.get("fields") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const unknown = pick.filter((k) => !keys.has(k));
  if (unknown.length) return { error: `No field ${unknown.join(", ")}`, status: 400 };
  const items = rows.slice(offset, offset + limit).map((r) => (pick.length ? Object.fromEntries(["id", ...pick].filter((k) => k in r).map((k) => [k, r[k]])) : r));
  return { items, total: rows.length, limit, offset };
}

const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "public, max-age=60, s-maxage=300" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS });

/** GET /api/cms/<slug>. */
export function handleCms(request: Request, c: CmsCollection | undefined): Response {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== "GET" && request.method !== "HEAD") return json(405, { error: "Read only: use GET" });
  if (!c) return json(404, { error: "No such collection" });
  const r = cmsQuery(c, new URL(request.url).searchParams);
  if ("error" in r && "status" in r && typeof r.status === "number") return json(r.status, { error: r.error });
  return json(200, r);
}
/** GET /api/cms: what's here. */
export function handleCmsIndex(request: Request, all: CmsCollection[]): Response {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
  const base = new URL(request.url); base.search = "";
  return json(200, { collections: all.map((c) => ({ slug: c.slug, name: c.name, url: `${base.origin}/api/cms/${c.slug}`, fields: c.fields, items: publicRows(c.rows).length })) });
}
