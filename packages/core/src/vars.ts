import type { Collection, Node, Project, StateVar, VarField } from "./types.ts";
import { findNode } from "./walk.ts";
import { isRecordList } from "./model.ts";

/**
 * v0.9b: object + list variables (records with fields, or plain text / number / yes-no lists),
 * and the repeater that draws its layers once per item.
 */

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
const mapVar = (p: Project, key: string, fn: (s: StateVar) => StateVar): Project => bump({ ...p, logic: { ...p.logic, state: p.logic.state.map((s) => (s.key === key ? fn(s) : s)) } });

export const varFieldDefault = (t: VarField["type"]): unknown => (t === "number" ? 0 : t === "boolean" ? false : "");
export function coerceField(t: VarField["type"], v: unknown): unknown {
  if (t === "number") { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  if (t === "boolean") return v === true || v === "true" || v === 1 || v === "1" || v === "yes";
  return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
}
const keyOf = (label: string, taken: string[]) => {
  const base = label.trim().replace(/[^A-Za-z0-9 _]/g, "").replace(/\s+(\w)/g, (_m, c: string) => c.toUpperCase()).replace(/^\w/, (c) => c.toLowerCase()).replace(/^[^A-Za-z_]+/, "") || "field";
  let k = base, n = 2;
  while (taken.includes(k)) k = `${base}${n++}`;
  return k;
};

/** Records (object vars, lists of records): which fields they have. */
export const varFields = (sv: StateVar | undefined): VarField[] => (sv && (sv.type === "object" || isRecordList(sv)) ? sv.fields ?? [] : []);

export function addVarField(p: Project, key: string, label: string, type: VarField["type"] = "string"): { project: Project; field: string } {
  const sv = p.logic.state.find((s) => s.key === key);
  const field = keyOf(label, (sv?.fields ?? []).map((f) => f.key));
  const project = mapVar(p, key, (s) => {
    const fields = [...(s.fields ?? []), { key: field, ...(label.trim() && label.trim() !== field ? { label: label.trim() } : {}), type }];
    if (s.type === "object") return { ...s, fields, initial: { ...(s.initial as object ?? {}), [field]: varFieldDefault(type) } };
    return { ...s, fields, initial: (Array.isArray(s.initial) ? s.initial : []).map((r) => (r && typeof r === "object" ? { ...r, [field]: varFieldDefault(type) } : r)) };
  });
  return { project, field };
}

/** Change a field's type (values convert) or label. */
export function updateVarField(p: Project, key: string, field: string, patch: Partial<Omit<VarField, "key">>): Project {
  return mapVar(p, key, (s) => {
    const fields = (s.fields ?? []).map((f) => (f.key === field ? { ...f, ...patch } : f));
    const t = patch.type;
    if (!t) return { ...s, fields };
    const conv = (r: unknown) => (r && typeof r === "object" ? { ...(r as object), [field]: coerceField(t, (r as Record<string, unknown>)[field]) } : r);
    return { ...s, fields, initial: s.type === "object" ? conv(s.initial) : (Array.isArray(s.initial) ? s.initial : []).map(conv) };
  });
}

export function removeVarField(p: Project, key: string, field: string): Project {
  return mapVar(p, key, (s) => {
    const drop = (r: unknown) => { if (!r || typeof r !== "object") return r; const o = { ...(r as Record<string, unknown>) }; delete o[field]; return o; };
    return { ...s, fields: (s.fields ?? []).filter((f) => f.key !== field), initial: s.type === "object" ? drop(s.initial) : (Array.isArray(s.initial) ? s.initial : []).map(drop) };
  });
}

/** Lists: switch between records and plain values (starting items reset). */
export function setListItemKind(p: Project, key: string, item: NonNullable<StateVar["item"]>): Project {
  return mapVar(p, key, (s) => ({ ...s, item, initial: [] }));
}

/** A blank starting item that fits the list. */
export function blankItem(sv: StateVar): unknown {
  if (isRecordList(sv)) return Object.fromEntries((sv.fields ?? []).map((f) => [f.key, varFieldDefault(f.type)]));
  return sv.item === "number" ? 0 : sv.item === "boolean" ? false : "";
}

export function addStartingItem(p: Project, key: string): Project {
  return mapVar(p, key, (s) => ({ ...s, initial: [...(Array.isArray(s.initial) ? s.initial : []), blankItem(s)] }));
}
export function updateStartingItem(p: Project, key: string, index: number, value: unknown, field?: string): Project {
  return mapVar(p, key, (s) => ({ ...s, initial: (Array.isArray(s.initial) ? s.initial : []).map((r, i) => (i !== index ? r : field ? { ...(r as object), [field]: value } : value)) }));
}
export function removeStartingItem(p: Project, key: string, index: number): Project {
  return mapVar(p, key, (s) => ({ ...s, initial: (Array.isArray(s.initial) ? s.initial : []).filter((_r, i) => i !== index) }));
}
export function setObjectStart(p: Project, key: string, field: string, value: unknown): Project {
  return mapVar(p, key, (s) => ({ ...s, initial: { ...((s.initial as object) ?? {}), [field]: value } }));
}

/** What "item" means for a layer: the nearest repeater (a list variable) or collection list around it. */
export type ItemSource = { kind: "var"; sv: StateVar; repeat: Node } | { kind: "collection"; col: Collection; list: Node };
export function itemSourceFor(p: Project, nodeId: string): ItemSource | undefined {
  let hit = findNode(p, nodeId);
  hit = hit?.parent ? findNode(p, hit.parent.id) : undefined;
  while (hit) {
    const n = hit.node;
    if (n.type === "layout.repeat") {
      const b = n.bind?.source ?? "";
      const sv = b.startsWith("state.") ? p.logic.state.find((s) => s.key === b.slice(6)) : undefined;
      if (sv) return sv.type === "list" ? { kind: "var", sv, repeat: n } : undefined;
      const col = b.startsWith("data.") ? p.data.collections.find((c) => c.id === b.slice(5)) : undefined;
      return col ? { kind: "collection", col, list: n } : undefined;
    }
    if (n.type === "layout.collectionList") {
      const col = p.data.collections.find((c) => c.id === n.props.collection);
      return col ? { kind: "collection", col, list: n } : undefined;
    }
    hit = hit.parent ? findNode(p, hit.parent.id) : undefined;
  }
  return undefined;
}

/** Inside a repeater? (actions there get "item" + "index") */
export const insideRepeater = (p: Project, nodeId: string) => itemSourceFor(p, nodeId)?.kind === "var";

/** Style formulas on a layer (an empty record removes the field). */
export function setStyleBind(p: Project, id: string, styleBind: Record<string, string>): Project {
  const mapNode = (n: Node): Node => {
    if (n.id === id) { const out: Node = { ...n, styleBind }; if (!Object.keys(styleBind).length) delete out.styleBind; return out; }
    return n.children ? { ...n, children: n.children.map(mapNode) } : n;
  };
  return bump({ ...p, pages: p.pages.map((pg) => ({ ...pg, root: mapNode(pg.root) })), ...(p.components ? { components: p.components.map((c) => ({ ...c, root: mapNode(c.root) })) } : {}) });
}
