import { apply, diff, type Op, type Seg } from "./patch.ts";
import type { Project } from "./types.ts";

/**
 * v1.3d branches: a branch is a full copy of a project (same page + layer ids) that remembers the copy it started
 * from. Merging is three-way: what the branch changed since then is applied onto main; places both sides changed
 * differently are conflicts, and each one is decided (keep the branch's version or main's).
 */
const META = ["id", "name", "branch", "branches", "comments", "git"] as const;
/** What a merge compares: the project minus its identity / branch bookkeeping / comments. */
export function mergeable(p: Project): Record<string, unknown> {
  const out: Record<string, unknown> = { ...p };
  for (const k of META) delete out[k];
  return JSON.parse(JSON.stringify(out)) as Record<string, unknown>;
}
export interface Conflict { key: string; path: Seg[]; label: string; branch: unknown; main: unknown }
export interface MergePlan { changes: Op[]; conflicts: Conflict[]; summary: string[] }

const key = (p: Seg[]) => JSON.stringify(p);
const overlaps = (a: Seg[], b: Seg[]) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (key([a[i]!]) !== key([b[i]!])) return false; return true; };
/** List edits (adds / removes / moves) only clash with edits inside an item the other side deleted. */
function clashes(o: Op, t: Op): boolean {
  if (!overlaps(o.p, t.p)) return false;
  const inside = (list: Op & { ids: string[]; rm: string[] }, other: Op) => { const seg = other.p[list.p.length]; return other.p.length > list.p.length && typeof seg === "object" && list.rm.includes(seg.id); };
  if ("ids" in o && "ids" in t) return false;
  if ("ids" in t) return o.p.length > t.p.length ? inside(t as never, o) : false;
  if ("ids" in o) return t.p.length > o.p.length ? inside(o as never, t) : false;
  return true;
}
function valueAt(doc: unknown, path: Seg[]): unknown {
  let cur: unknown = doc;
  for (const s of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (typeof s === "object") cur = Array.isArray(cur) ? cur.find((x) => (x as { id?: string })?.id === s.id) : undefined;
    else cur = (cur as Record<string | number, unknown>)[s];
  }
  return cur;
}
/** Plain words for where a change is ("Home page › Hero › text", "Theme › colours"). */
export function describe(doc: unknown, path: Seg[]): string {
  const parts: string[] = [];
  let cur: unknown = doc;
  for (const s of path) {
    if (cur === null || typeof cur !== "object") break;
    if (typeof s === "object") {
      cur = Array.isArray(cur) ? cur.find((x) => (x as { id?: string })?.id === s.id) : undefined;
      const c = cur as { name?: string; type?: string; props?: { text?: string } } | undefined;
      const t = c?.props?.text ? String(c.props.text).replace(/<[^>]+>/g, "").slice(0, 24) : "";
      parts.push(c?.name || (t ? `“${t}”` : c?.type?.split(".").pop() ?? s.id));
    } else {
      cur = (cur as Record<string | number, unknown>)[s];
      if (typeof s === "string" && !["root", "children", "props", "pages"].includes(s)) parts.push(s);
    }
  }
  return parts.join(" › ") || "the project";
}
const plain = (v: unknown) => String(v ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const labelOf = (x: unknown, fallback: string) => { const c = x as { name?: string; type?: string; props?: { text?: string } } | undefined; const t = plain(c?.props?.text).slice(0, 28); return c?.name || (t ? `“${t}${plain(c?.props?.text).length > 28 ? "…" : ""}”` : c?.type?.split(".").pop() || fallback); };
const SKIP = new Set(["root", "children", "props", "pages", "style"]);
/** Short words for a place: the page, the nearest layer, and what about it ("Home › “Brands that age well.” › text"). */
export function place(doc: unknown, path: Seg[]): string {
  let cur: unknown = doc, page = "", layer = "", field = "";
  for (let i = 0; i < path.length; i++) {
    const s = path[i]!;
    if (cur === null || typeof cur !== "object") break;
    if (typeof s === "object") {
      cur = Array.isArray(cur) ? cur.find((x) => (x as { id?: string })?.id === s.id) : undefined;
      if (path[i - 1] === "pages") page = (cur as { name?: string })?.name || "a page"; else layer = labelOf(cur, s.id);
      field = "";
    } else {
      cur = (cur as Record<string | number, unknown>)[s];
      if (typeof s === "string" && !SKIP.has(s)) field = field ? `${field} ${s}` : s;
    }
  }
  const root = typeof path[0] === "string" && path[0] !== "pages" ? ({ theme: "Theme", data: "Data", logic: "Logic", integrations: "Integrations", site: "Site settings", targets: "App settings" } as Record<string, string>)[path[0]] ?? String(path[0]) : "";
  return [root, page, layer, field].filter(Boolean).join(" › ") || "the project";
}
/** One line per clean change, in plain words. */
function sayChange(target: unknown, source: unknown, o: Op): string | null {
  if ("ids" in o) {
    const before = valueAt(target, o.p), now = valueAt(source, o.p);
    const have = new Set(Array.isArray(before) ? before.map((x) => (x as { id?: string })?.id) : []);
    const added = (o.ids as string[]).filter((id) => !have.has(id)).map((id) => labelOf(Array.isArray(now) ? now.find((x) => (x as { id?: string })?.id === id) : undefined, id));
    const removed = (o.rm as string[]).map((id) => labelOf(Array.isArray(before) ? before.find((x) => (x as { id?: string })?.id === id) : undefined, id));
    const where = o.p.length === 1 && o.p[0] === "pages" ? "Pages" : place(source, o.p);
    const bits = [added.length ? `added ${added.join(", ")}` : "", removed.length ? `removed ${removed.join(", ")}` : ""].filter(Boolean);
    return `${where}: ${bits.join("; ") || "new order"}`;
  }
  const last = o.p[o.p.length - 1];
  // A whole new item is already said by its list's "added …" line.
  if (typeof last === "object" && valueAt(target, o.p) === undefined) return null;
  return `${place(source, o.p)}${"d" in o ? " removed" : ""}`;
}
/** What a conflict's side holds, short (for the pick buttons). */
export function preview(v: unknown): string {
  if (v === undefined) return "removed";
  if (typeof v === "string") return plain(v).slice(0, 40) || "empty";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "its own edit";
}
/** Work out a merge of `source` into `target`, both grown from `base`. */
export function planMerge(base: unknown, target: Project, source: Project): MergePlan {
  const b = base as Record<string, unknown>, t = mergeable(target), s = mergeable(source);
  const theirs = diff(b, s), ours = diff(b, t);
  const conflicts: Conflict[] = [];
  const changes: Op[] = [];
  for (const op of theirs) {
    const clash = ours.find((o) => clashes(o, op));
    if (clash) {
      const at = op.p.length >= clash.p.length ? clash.p : op.p;
      const bv = valueAt(s, at), mv = valueAt(t, at);
      if (JSON.stringify(bv) === JSON.stringify(mv)) continue; // both made the same change
      if (!conflicts.some((c) => c.key === key(at))) conflicts.push({ key: key(at), path: at, label: place(s, at) !== "the project" ? place(s, at) : place(t, at), branch: bv, main: mv });
      continue;
    }
    changes.push(op);
  }
  const summary = [...new Set(changes.map((o) => sayChange(t, s, o)).filter((x): x is string => !!x))].slice(0, 30);
  return { changes, conflicts, summary };
}
/** Apply a plan: the clean changes, plus each conflict decided ("branch" or "main"). */
export function applyMerge(target: Project, plan: MergePlan, pick: Record<string, "branch" | "main">): Project {
  const ops: Op[] = [...plan.changes];
  for (const c of plan.conflicts) if ((pick[c.key] ?? "branch") === "branch") ops.push(c.branch === undefined ? { p: c.path, d: true } : { p: c.path, v: c.branch });
  return apply(target, ops);
}
/** A new branch of `main` (fresh project id, same pages + layers). */
export function makeBranch(main: Project, name: string, by: string, newId: string): Project {
  const copy = JSON.parse(JSON.stringify(main)) as Project;
  return { ...copy, id: newId, name: `${main.name} · ${name}`, branches: undefined, comments: [], branch: { of: main.id, name, created: Date.now(), by, base: mergeable(main) } };
}
