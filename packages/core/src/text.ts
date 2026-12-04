import { coreRegistry, type Registry } from "./registry.ts";
import { mapAll } from "./ops.ts";
import type { Node, Project } from "./types.ts";
import { walkProject } from "./walk.ts";

/** Find + replace across every page and component master (text props and list items only). */

export interface TextHit { nodeId: string; pageId: string; path: string; value: string }
export interface TextQuery { find: string; matchCase?: boolean; wholeWord?: boolean }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function textPattern(q: TextQuery): RegExp | null {
  if (!q.find) return null;
  const body = q.wholeWord ? `\\b${esc(q.find)}\\b` : esc(q.find);
  return new RegExp(body, q.matchCase ? "g" : "gi");
}

function textPaths(n: Node, registry: Registry): { path: string; value: string }[] {
  const def = registry.get(n.type);
  if (!def) return [];
  const out: { path: string; value: string }[] = [];
  for (const [k, spec] of Object.entries(def.props)) {
    if (n.bind?.[k]) continue;
    const v = n.props[k];
    if ((spec.type === "string" || spec.type === "text") && typeof v === "string") out.push({ path: k, value: v });
    if (spec.type === "list" && Array.isArray(v) && spec.item) {
      v.forEach((it, i) => {
        for (const [ik, ispec] of Object.entries(spec.item!)) {
          const x = (it as Record<string, unknown>)?.[ik];
          if ((ispec.type === "string" || ispec.type === "text") && typeof x === "string") out.push({ path: `${k}.${i}.${ik}`, value: x });
        }
      });
    }
  }
  // Inline text values on component instances
  if (n.type === "component.instance") for (const [k, v] of Object.entries((n.props.values ?? {}) as Record<string, unknown>)) if (typeof v === "string" && !v.startsWith("/") && !/^https?:/.test(v)) out.push({ path: `values.${k}`, value: v });
  return out;
}

export function findText(p: Project, q: TextQuery, registry: Registry = coreRegistry): TextHit[] {
  const re = textPattern(q);
  if (!re) return [];
  const hits: TextHit[] = [];
  for (const { node, pageId } of walkProject(p)) for (const t of textPaths(node, registry)) { re.lastIndex = 0; if (re.test(t.value)) hits.push({ nodeId: node.id, pageId, path: t.path, value: t.value }); }
  return hits;
}

export function replaceText(p: Project, q: TextQuery, replacement: string, registry: Registry = coreRegistry): { project: Project; count: number } {
  const re = textPattern(q);
  if (!re) return { project: p, count: 0 };
  let count = 0;
  const setIn = (obj: unknown, ks: string[], value: unknown): unknown => {
    const [k, ...rest] = ks as [string, ...string[]];
    if (Array.isArray(obj)) { const a = [...obj]; a[Number(k)] = rest.length ? setIn(a[Number(k)], rest, value) : value; return a; }
    const o = { ...((obj as Record<string, unknown>) ?? {}) };
    o[k] = rest.length ? setIn(o[k], rest, value) : value;
    return o;
  };
  const project = mapAll(p, (n) => {
    const paths = textPaths(n, registry);
    if (!paths.length) return n;
    let props = n.props;
    for (const t of paths) {
      const m = t.value.match(re);
      if (!m) continue;
      count += m.length;
      props = setIn(props, t.path.split("."), t.value.replace(re, replacement)) as Record<string, unknown>;
    }
    return props === n.props ? n : { ...n, props };
  });
  return { project, count };
}
