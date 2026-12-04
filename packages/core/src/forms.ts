import { mapAll } from "./ops.ts";
import { lines } from "./media.ts";
import { pickableVariants } from "./components.ts";
import type { ComponentDef, Condition, Node, Project } from "./types.ts";

/** v0.7 helpers for the form builder + logic editor. */

export const FIELD_NODE_TYPES = ["element.input", "element.textarea", "element.select", "element.checkbox", "element.radioGroup", "element.toggle", "element.slider", "element.ratingInput", "element.fileUpload", "element.signature"];
export const isFieldType = (t: string) => FIELD_NODE_TYPES.includes(t);

export interface FormField { name: string; label: string; type: string; options?: string[] }

/** Fields inside a subtree (a form), in document order, one per name. */
export function fieldsIn(root: Node): FormField[] {
  const out: FormField[] = [];
  const walk = (x: Node) => {
    if (isFieldType(x.type)) {
      const name = String(x.props.name ?? "");
      if (name && !out.some((f) => f.name === name)) {
        const choice = x.type === "element.select" || x.type === "element.radioGroup";
        out.push({ name, label: String(x.props.label ?? name) || name, type: x.type, ...(choice ? { options: lines(x.props.options) } : {}) });
      }
    }
    if (x === root || x.type !== "layout.form") x.children?.forEach(walk);
  };
  walk(root);
  return out;
}

const roots = (p: Project) => [...p.pages.map((pg) => pg.root), ...(p.components ?? []).map((c) => c.root)];
function pathTo(n: Node, id: string): Node[] | null {
  if (n.id === id) return [n];
  for (const c of n.children ?? []) { const r = pathTo(c, id); if (r) return [n, ...r]; }
  return null;
}
/** Ancestors of a node, root first (empty when not found). */
export function ancestorsOf(p: Project, id: string): Node[] {
  for (const r of roots(p)) { const path = pathTo(r, id); if (path) return path.slice(0, -1); }
  return [];
}
export function enclosingForm(p: Project, id: string): Node | undefined {
  return ancestorsOf(p, id).reverse().find((a) => a.type === "layout.form");
}
/** Every field name used by any form (actions run by a form get these as event.<name>). */
export function allFormFields(p: Project): FormField[] {
  const out: FormField[] = [];
  const stack = roots(p);
  while (stack.length) {
    const n = stack.shift()!;
    if (n.type === "layout.form") { for (const f of fieldsIn(n)) if (!out.some((x) => x.name === f.name)) out.push(f); continue; }
    stack.push(...(n.children ?? []));
  }
  return out;
}

/** Set (or clear) a layer's "Show when" rules. */
/** "Disabled when" rules (buttons): off while the rules pass. */
export function setDisabledRules(p: Project, id: string, rules: Condition[], match: "all" | "any" = "all"): Project {
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const out: Node = { ...n };
    delete out.disabledIf; delete out.disabledMatch;
    if (rules.length) { out.disabledIf = rules; if (match === "any") out.disabledMatch = "any"; }
    return out;
  });
}

export function setVisibility(p: Project, id: string, rules: Condition[], match: "all" | "any" = "all"): Project {
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const out: Node = { ...n };
    delete out.visibleIf; delete out.visibleMatch;
    if (rules.length) { out.visibleIf = rules; if (match === "any") out.visibleMatch = "any"; }
    return out;
  });
}

function* pageNodes(p: Project): Generator<{ node: Node; page: string }> {
  for (const pg of p.pages) {
    const stack = [pg.root];
    while (stack.length) { const n = stack.shift()!; yield { node: n, page: pg.name }; stack.push(...(n.children ?? [])); }
  }
}
export function modalsOf(p: Project): { id: string; name: string; page: string }[] {
  const out: { id: string; name: string; page: string }[] = [];
  for (const { node, page } of pageNodes(p)) if (node.type === "layout.modal") out.push({ id: node.id, name: String(node.props.name ?? "Modal") || "Modal", page });
  return out;
}
/** Section anchors you can scroll to. */
export function anchorsOf(p: Project): { id: string; page: string }[] {
  const out: { id: string; page: string }[] = [];
  for (const { node, page } of pageNodes(p)) { const a = String(node.props.anchor ?? "").trim(); if (a && !out.some((x) => x.id === a)) out.push({ id: a, page }); }
  return out;
}
/** Component copies on pages whose variant an action can switch. */
export function variantTargets(p: Project): { id: string; label: string; def: ComponentDef }[] {
  const out: { id: string; label: string; def: ComponentDef }[] = [];
  for (const { node, page } of pageNodes(p)) {
    if (node.type !== "component.instance") continue;
    const def = (p.components ?? []).find((c) => c.id === node.props.component);
    if (def && pickableVariants(def).length) out.push({ id: node.id, label: `${node.name ?? def.name} on ${page}`, def });
  }
  return out;
}
