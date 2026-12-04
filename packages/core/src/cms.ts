import type { Collection, Node, Project } from "./types.ts";
import { walkNode } from "./walk.ts";

/** CMS helpers shared by the canvas, the validator and (as emitted source) the exported app. */

export type Row = Record<string, unknown> & { id: string };

export function rowsOf(c: Collection | undefined): Row[] {
  return (c?.seed ?? []).map((r, i) => ({ ...r, id: String(r.id ?? `${c!.id}_${i + 1}`) }));
}

export interface ListQuery { sortBy?: string; dir?: "asc" | "desc"; filterField?: string; filterOp?: "is" | "isNot" | "contains" | "gt" | "lt"; filterValue?: string; limit?: number }

export function queryRows<T extends Record<string, unknown>>(rows: T[], q: ListQuery): T[] {
  let out = rows;
  if (q.filterField) {
    const f = q.filterField, v = q.filterValue ?? "";
    const num = (x: unknown) => (typeof x === "number" ? x : Number(x));
    out = out.filter((r) => {
      const x = r[f];
      switch (q.filterOp ?? "is") {
        case "is": return String(x ?? "") === v;
        case "isNot": return String(x ?? "") !== v;
        case "contains": return String(x ?? "").toLowerCase().includes(v.toLowerCase());
        case "gt": return num(x) > num(v);
        case "lt": return num(x) < num(v);
      }
    });
  }
  if (q.sortBy) {
    const k = q.sortBy, d = q.dir === "desc" ? -1 : 1;
    out = [...out].sort((a, b) => {
      const x = a[k], y = b[k];
      if (typeof x === "number" && typeof y === "number") return (x - y) * d;
      return String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true }) * d;
    });
  }
  if (q.limit && q.limit > 0) out = out.slice(0, q.limit);
  return out;
}

export function listQueryOf(n: Node): ListQuery {
  const p = n.props;
  return {
    sortBy: (p.sortBy as string) || undefined,
    dir: (p.sortDir as "asc" | "desc") || "asc",
    filterField: (p.filterField as string) || undefined,
    filterOp: (p.filterOp as ListQuery["filterOp"]) || "is",
    filterValue: String(p.filterValue ?? ""),
    limit: Number(p.limit ?? 0) || undefined,
  };
}

export const routeParams = (route: string) => route.split("/").filter((s) => s.startsWith(":")).map((s) => s.slice(1));
export const isParamRoute = (route: string) => route.includes("/:");

export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean), b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(":")) params[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

/** "/blog/:slug" + item -> "/blog/hello-world" */
export function fillRoute(route: string, item: Record<string, unknown> | null | undefined): string {
  if (!item) return route;
  return route.split("/").map((s) => (s.startsWith(":") ? encodeURIComponent(String(item[s.slice(1)] ?? "")) : s)).join("/");
}

export function findPageForPath(p: Project, path: string): { page: Project["pages"][number]; params: Record<string, string> } | null {
  const clean = path.replace(/\/$/, "") || "/";
  const exact = p.pages.find((pg) => pg.route === clean);
  if (exact) return { page: exact, params: {} };
  for (const pg of p.pages) { const m = matchRoute(pg.route, clean); if (m) return { page: pg, params: m }; }
  return null;
}

/** The record a CMS page shows for the given params (first record if no params, e.g. while editing). */
export function recordForPage(p: Project, pageId: string, params: Record<string, string> | null, previewId?: string): Row | null {
  const pg = p.pages.find((x) => x.id === pageId);
  if (!pg?.collection) return null;
  const rows = rowsOf(p.data.collections.find((c) => c.id === pg.collection));
  if (params) {
    const key = routeParams(pg.route)[0];
    if (key) return rows.find((r) => String(r[key] ?? "") === params[key]) ?? null;
  }
  return rows.find((r) => r.id === previewId) ?? rows[0] ?? null;
}

/**
 * Which collection "item.*" bindings resolve against for every node:
 * the nearest Collection list ancestor, otherwise the CMS page's collection.
 * Component masters have no item context (bind on the instance instead).
 */
export function itemContexts(p: Project): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  const visit = (n: Node, ctx: string | undefined) => {
    out.set(n.id, ctx);
    // Repeaters over a list variable give "repeat:<key>"; over a collection, the collection.
    const src = n.type === "layout.repeat" ? n.bind?.source ?? "" : "";
    const inner = n.type === "layout.collectionList" ? (n.props.collection as string | undefined)
      : n.type === "layout.repeat" ? (src.startsWith("state.") ? `repeat:${src.slice(6)}` : src.startsWith("data.") ? src.slice(5) : ctx) : ctx;
    for (const c of n.children ?? []) visit(c, inner);
  };
  for (const pg of p.pages) visit(pg.root, pg.collection);
  for (const c of p.components ?? []) for (const v of walkNode(c.root, `cmp:${c.id}`, "")) out.set(v.node.id, undefined);
  return out;
}

export function itemCollectionFor(p: Project, nodeId: string): Collection | undefined {
  const id = itemContexts(p).get(nodeId);
  return id ? p.data.collections.find((c) => c.id === id) : undefined;
}
