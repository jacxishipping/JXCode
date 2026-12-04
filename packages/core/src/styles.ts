import { mapAll } from "./ops.ts";
import { findNode, newId } from "./walk.ts";
import { walkProject } from "./walk.ts";
import type { Breakpoint, Node, Project, ResponsiveStyles, StyleClass, StyleTokens, Swatch } from "./types.ts";
import { cascadeOf } from "./breakpoints.ts";

/** Style classes (reusable styles), text styles and color styles. All pure. */

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export const classOf = (p: Project, id: string) => p.styles?.find((c) => c.id === id);

export function classUsage(p: Project, id: string): number {
  let n = 0;
  for (const { node } of walkProject(p)) if (node.classes?.includes(id)) n++;
  return n;
}

export function addStyleClass(p: Project, name: string, kind: StyleClass["kind"] = "style", style: StyleTokens = {}, responsive?: StyleClass["responsive"]): { project: Project; id: string } {
  const id = newId(kind === "text" ? "ts" : "cls").replace(/[^A-Za-z0-9_]/g, "");
  const cls: StyleClass = { id, name: name.trim() || "Style", kind, style: clean(style), ...(responsive ? { responsive } : {}) };
  return { project: { ...p, version: p.version + 1, styles: [...(p.styles ?? []), cls] }, id };
}

export function updateStyleClass(p: Project, id: string, bp: Breakpoint, patch: StyleTokens): Project {
  return {
    ...p, version: p.version + 1,
    styles: (p.styles ?? []).map((c) => {
      if (c.id !== id) return c;
      if (bp === "desktop") return { ...c, style: clean({ ...c.style, ...patch }) };
      const cur = clean({ ...(c.responsive?.[bp] ?? {}), ...patch });
      const responsive = { ...(c.responsive ?? {}), [bp]: cur };
      if (!Object.keys(cur).length) delete responsive[bp];
      return { ...c, responsive };
    }),
  };
}

export function renameStyleClass(p: Project, id: string, name: string): Project {
  return { ...p, version: p.version + 1, styles: (p.styles ?? []).map((c) => (c.id === id ? { ...c, name: name.trim() || c.name } : c)) };
}

export function deleteStyleClass(p: Project, id: string): Project {
  const q = mapAll(p, (n) => (n.classes?.includes(id) ? withClasses(n, n.classes.filter((x) => x !== id)) : n));
  return { ...q, styles: (q.styles ?? []).filter((c) => c.id !== id) };
}

function withClasses(n: Node, classes: string[]): Node {
  const out: Node = { ...n, classes };
  if (!classes.length) delete out.classes;
  return out;
}

export function applyClass(p: Project, nodeId: string, id: string, opts: { exclusiveKind?: StyleClass["kind"] } = {}): Project {
  if (!findNode(p, nodeId) || !classOf(p, id)) return p;
  return mapAll(p, (n) => {
    if (n.id !== nodeId) return n;
    let cur = n.classes ?? [];
    if (opts.exclusiveKind) cur = cur.filter((c) => (classOf(p, c)?.kind ?? "style") !== opts.exclusiveKind);
    return withClasses(n, cur.includes(id) ? cur : [...cur, id]);
  });
}

export function removeClass(p: Project, nodeId: string, id: string): Project {
  return mapAll(p, (n) => (n.id === nodeId && n.classes?.includes(id) ? withClasses(n, n.classes.filter((x) => x !== id)) : n));
}

const TEXT_KEYS: (keyof StyleTokens)[] = ["fontSize", "fontWeight", "lineHeight", "letterSpacing", "textTransform", "fontStyle", "textDecoration", "color", "textAlign"];

/** Move a layer's own styles into a new class and apply it. Text styles only take typography. */
export function classFromNode(p: Project, nodeId: string, name: string, kind: StyleClass["kind"] = "style"): { project: Project; id: string } {
  const node = findNode(p, nodeId)?.node;
  if (!node) return { project: p, id: "" };
  const pick = (s?: StyleTokens): StyleTokens => {
    if (!s) return {};
    if (kind !== "text") { const { hidden: _h, ...rest } = s; return rest; }
    return Object.fromEntries(Object.entries(s).filter(([k]) => TEXT_KEYS.includes(k as keyof StyleTokens))) as StyleTokens;
  };
  const style = pick(node.style);
  const picked = Object.fromEntries(Object.entries(node.responsive ?? {}).map(([k, v]) => [k, pick(v)]).filter(([, v]) => Object.keys(v as object).length)) as ResponsiveStyles;
  const made = addStyleClass(p, name, kind, style, Object.keys(picked).length ? picked : undefined);
  const moved = new Set([...Object.keys(style), ...Object.values(picked).flatMap((v) => Object.keys(v ?? {}))]);
  const strip = (s?: StyleTokens) => (s ? Object.fromEntries(Object.entries(s).filter(([k]) => !moved.has(k))) as StyleTokens : undefined);
  let q = mapAll(made.project, (n) => {
    if (n.id !== nodeId) return n;
    const out: Node = { ...n, style: strip(n.style) };
    if (!out.style || !Object.keys(out.style).length) delete out.style;
    if (n.responsive) {
      const rr = Object.fromEntries(Object.entries(n.responsive).map(([k, v]) => [k, strip(v)]).filter(([, v]) => v && Object.keys(v).length));
      if (Object.keys(rr).length) out.responsive = rr; else delete out.responsive;
    }
    return out;
  });
  q = applyClass(q, nodeId, made.id, kind === "text" ? { exclusiveKind: "text" } : {});
  return { project: q, id: made.id };
}

/** Effective class styles for a node at a breakpoint (classes in project order, each cascading desktop → … → this breakpoint). */
export function classStyle(p: Project, n: Node, bp: Breakpoint): StyleTokens {
  if (!n.classes?.length) return {};
  let out: StyleTokens = {};
  const chain = cascadeOf(p, bp);
  for (const c of p.styles ?? []) {
    if (!n.classes.includes(c.id)) continue;
    out = { ...out, ...c.style };
    for (const b of chain) out = { ...out, ...(c.responsive?.[b.id] ?? {}) };
  }
  return out;
}

export const STARTER_TEXT_STYLES: { name: string; style: StyleTokens; phone?: StyleTokens }[] = [
  { name: "Display", style: { fontSize: 64, fontWeight: 900, lineHeight: 1.05, letterSpacing: -2 }, phone: { fontSize: 40, letterSpacing: -1 } },
  { name: "Title", style: { fontSize: 40, fontWeight: 850, lineHeight: 1.1, letterSpacing: -1 }, phone: { fontSize: 30 } },
  { name: "Heading", style: { fontSize: 26, fontWeight: 800, lineHeight: 1.2 } },
  { name: "Lead", style: { fontSize: 20, fontWeight: 400, lineHeight: 1.6, color: "color.muted" } },
  { name: "Body", style: { fontSize: 16, fontWeight: 400, lineHeight: 1.65 } },
  { name: "Caption", style: { fontSize: 13, fontWeight: 700, lineHeight: 1.4, letterSpacing: 1.2, textTransform: "uppercase", color: "color.primary" } },
];

export function addStarterTextStyles(p: Project): Project {
  let q = p;
  for (const t of STARTER_TEXT_STYLES) {
    if ((q.styles ?? []).some((c) => c.kind === "text" && c.name === t.name)) continue;
    q = addStyleClass(q, t.name, "text", t.style, t.phone ? { phone: t.phone } : undefined).project;
  }
  return q;
}

// ---------- color styles ----------
export function addSwatch(p: Project, name: string, value: string): { project: Project; id: string } {
  const base = (name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "color").slice(0, 16);
  const taken = new Set([...Object.keys(p.theme.colors), ...(p.theme.swatches ?? []).map((s) => s.id)]);
  let id = base, i = 2;
  while (taken.has(id)) id = `${base}${i++}`;
  const sw: Swatch = { id, name: name.trim() || "Color", value };
  return { project: { ...p, version: p.version + 1, theme: { ...p.theme, swatches: [...(p.theme.swatches ?? []), sw] } }, id };
}

export function updateSwatch(p: Project, id: string, patch: Partial<Omit<Swatch, "id">>): Project {
  return { ...p, version: p.version + 1, theme: { ...p.theme, swatches: (p.theme.swatches ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)) } };
}

/** Deleting a color style bakes its value into every layer that used it. */
export function deleteSwatch(p: Project, id: string): Project {
  const sw = p.theme.swatches?.find((s) => s.id === id);
  if (!sw) return p;
  const token = `color.${id}`;
  const bake = (s?: StyleTokens): StyleTokens | undefined => {
    if (!s) return s;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) out[k] = v === token ? sw.value : k === "gradient" && v && typeof v === "object" ? { ...(v as object), from: (v as { from: unknown }).from === token ? sw.value : (v as { from: unknown }).from, to: (v as { to: unknown }).to === token ? sw.value : (v as { to: unknown }).to } : v;
    return out as StyleTokens;
  };
  const q = mapAll(p, (n) => ({ ...n, ...(n.style ? { style: bake(n.style) } : {}), ...(n.responsive ? { responsive: Object.fromEntries(Object.entries(n.responsive).map(([k, v]) => [k, bake(v)])) as ResponsiveStyles } : {}) }));
  return { ...q, styles: (q.styles ?? []).map((c) => ({ ...c, style: bake(c.style)! })), theme: { ...q.theme, swatches: (q.theme.swatches ?? []).filter((s) => s.id !== id) } };
}
