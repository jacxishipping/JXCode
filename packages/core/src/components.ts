import { coreRegistry } from "./registry.ts";
import { cloneNode, createNode, mapAll, mapTree } from "./ops.ts";
import { toKey, uniqueKey } from "./model.ts";
import type { ComponentDef, ComponentProp, ComponentPropType, Easing, Node, Project, PropTarget, StyleTokens, VariantDef, VariantTransition } from "./types.ts";
import { findNode, newId, walkNode, walkProject, type NodeVisit } from "./walk.ts";

/** Reusable components: masters live in project.components, instances are "component.instance" nodes. */

export const componentOf = (p: Project, id: string | undefined) => (p.components ?? []).find((c) => c.id === id);
export const variantClass = (cid: string, vid: string) => `c-${cid}--${vid}`.replace(/[^A-Za-z0-9_-]/g, "");
/** Every instance root carries this class (state styles, color variables and transitions hang off it). */
export const componentClass = (cid: string) => `c-${cid}`.replace(/[^A-Za-z0-9_-]/g, "");
/** CSS variable a color prop writes to; master rules read it with the master's color as the fallback. */
export const cpVar = (cid: string, key: string) => `--cp-${cid.replace(/[^A-Za-z0-9_-]/g, "")}-${key}`;
/** Enum props that only switch classes / block attributes, so they're safe to expose as "option" props in every export. */
export const OPTION_PROPS: Record<string, string[]> = {
  "element.text": ["size", "tone"],
  "element.button": ["variant", "size"],
  "element.icon": ["tone"],
  "element.list": ["iconColor"],
  "element.socialLinks": ["shape"],
  "layout.ticker": ["direction"],
  "block.hero": ["align"],
};
/** Style keys a "color" prop can drive. */
export const COLOR_PROP_PATHS = ["background", "color", "borderColor"] as const;
export const slotPropsOf = (def: ComponentDef) => def.props.filter((x) => x.type === "slot");
/** Variants an instance can pick (interactive states are automatic). */
export const pickableVariants = (def: ComponentDef) => def.variants.filter((v) => !v.state);
export const stateVariant = (def: ComponentDef, state: "hover" | "pressed") => def.variants.find((v) => v.state === state);

function mapComponent(p: Project, cid: string, fn: (c: ComponentDef) => ComponentDef): Project {
  if (!componentOf(p, cid)) throw new Error(`Component not found: ${cid}`);
  return { ...p, version: p.version + 1, components: (p.components ?? []).map((c) => (c.id === cid ? fn(c) : c)) };
}

const setIn = (obj: unknown, ks: string[], value: unknown): unknown => {
  const [k, ...rest] = ks as [string, ...string[]];
  if (Array.isArray(obj)) { const arr = [...obj]; arr[Number(k)] = rest.length ? setIn(arr[Number(k)], rest, value) : value; return arr; }
  const o = { ...((obj as Record<string, unknown>) ?? {}) };
  o[k] = rest.length ? setIn(o[k], rest, value) : value;
  return o;
};
const getIn = (obj: unknown, ks: string[]): unknown => ks.reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);

export function instancesOf(p: Project, cid: string): NodeVisit[] {
  return [...walkProject(p)].filter((v) => v.node.type === "component.instance" && v.node.props.component === cid);
}

/** The value an instance shows for a prop when it doesn't override it. */
export function propDefault(def: ComponentDef, prop: ComponentProp): unknown {
  if (prop.type === "boolean") return prop.default ?? true;
  if (prop.type === "slot") return undefined;
  const t = prop.targets[0];
  if (!t) return undefined;
  for (const v of walkNode(def.root, "", "")) {
    if (v.node.id !== t.nodeId) continue;
    if (t.kind === "style") return (v.node.style as Record<string, unknown> | undefined)?.[t.path];
    const val = getIn(v.node.props, t.path.split("."));
    return val !== undefined ? val : coreRegistry.get(v.node.type)?.props[t.path]?.default;
  }
  return undefined;
}

/** Master tree with instance values applied (ids stay the master's ids, so shared CSS classes keep working). */
export function resolveInstance(def: ComponentDef, values: Record<string, unknown>, opts: { variantId?: string; bakeVariant?: boolean } = {}): Node {
  const sets = new Map<string, { path: string; value: unknown }[]>();
  const styles = new Map<string, StyleTokens>();
  const hide = new Set<string>();
  for (const prop of def.props) {
    const v = values[prop.key];
    for (const t of prop.targets) {
      if (t.kind === "visible") { if ((v ?? prop.default ?? true) === false) hide.add(t.nodeId); continue; }
      if (t.kind === "slot") continue;
      // Colors normally flow through CSS variables; detaching bakes them into the layer.
      if (t.kind === "style") { if (opts.bakeVariant && typeof v === "string" && v) styles.set(t.nodeId, { ...(styles.get(t.nodeId) ?? {}), [t.path]: v }); continue; }
      if (v === undefined) continue;
      const list = sets.get(t.nodeId) ?? [];
      list.push({ path: t.path, value: v });
      sets.set(t.nodeId, list);
    }
  }
  const variant = opts.bakeVariant ? def.variants.find((x) => x.id === opts.variantId) : undefined;
  const walk = (n: Node): Node | null => {
    if (hide.has(n.id) && n.id !== def.root.id) return null;
    let out: Node = { ...n };
    for (const s of sets.get(n.id) ?? []) out.props = setIn(out.props, s.path.split("."), s.value) as Record<string, unknown>;
    const vs = variant?.styles[n.id];
    if (vs) out.style = { ...(out.style ?? {}), ...vs };
    const cs = styles.get(n.id);
    if (cs) { out.style = { ...(out.style ?? {}), ...cs }; if (cs.background !== undefined) delete out.style.gradient; }
    if (n.children) out.children = n.children.map(walk).filter((x): x is Node => !!x);
    return out;
  };
  return walk(def.root)!;
}

/** Turn a layer into a component; the layer is replaced by an instance in place. */
export function createComponent(p: Project, nodeId: string, name?: string): { project: Project; componentId: string; instanceId: string } {
  const hit = findNode(p, nodeId);
  if (!hit?.parent) throw new Error("Pick a layer inside the page to make a component");
  if (hit.node.type === "component.instance") throw new Error("That's already a component");
  const componentId = newId("cmp");
  const label = name?.trim() || hit.node.name || coreRegistry.get(hit.node.type)?.label || "Component";
  const taken = new Set((p.components ?? []).map((c) => c.name));
  let finalName = label; let i = 2;
  while (taken.has(finalName)) finalName = `${label} ${i++}`;
  const def: ComponentDef = { id: componentId, name: finalName, root: hit.node, props: [], variants: [] };
  const instance = createNode("component.instance", { props: { component: componentId, variant: "", values: {} } });
  const swapped = mapAll(p, (n) => (n.id === hit.parent!.id ? { ...n, children: n.children!.map((c) => (c.id === nodeId ? instance : c)) } : n));
  return { project: { ...swapped, components: [...(swapped.components ?? []), def] }, componentId, instanceId: instance.id };
}

/** Replace an instance with a plain copy of its (resolved) master. */
export function detachInstance(p: Project, instanceId: string): { project: Project; nodeId: string } {
  const hit = findNode(p, instanceId);
  if (!hit?.parent || hit.node.type !== "component.instance") throw new Error("Not a component instance");
  const def = componentOf(p, hit.node.props.component as string);
  if (!def) throw new Error("Component not found");
  const resolved = resolveInstance(def, (hit.node.props.values as Record<string, unknown>) ?? {}, { variantId: hit.node.props.variant as string, bakeVariant: true });
  const copy = cloneNode(resolved);
  const inst = hit.node;
  if (inst.style) copy.style = { ...(copy.style ?? {}), ...inst.style };
  if (inst.responsive) {
    const keys = new Set([...Object.keys(copy.responsive ?? {}), ...Object.keys(inst.responsive)]);
    copy.responsive = Object.fromEntries([...keys].map((k) => [k, { ...(copy.responsive?.[k] ?? {}), ...(inst.responsive![k] ?? {}) }]));
  }
  if (inst.effects) copy.effects = { ...(copy.effects ?? {}), ...inst.effects };
  // Instance bindings (values.x -> item.y) move onto the targets.
  const binds = Object.entries(inst.bind ?? {}).filter(([k]) => k.startsWith("values."));
  const idMap = new Map<string, string>();
  const a = [...walkNode(resolved, "", "")], b = [...walkNode(copy, "", "")];
  a.forEach((v, i) => idMap.set(v.node.id, b[i]!.node.id));
  // Slot content moves into the copied slot layers.
  const fills = new Map((inst.children ?? []).filter((c) => c.type === "component.slot").map((c) => [String(c.props.slot), c]));
  let placed: Node = copy;
  for (const prop of slotPropsOf(def)) {
    const fill = fills.get(prop.key);
    if (!fill?.children?.length) continue;
    for (const t of prop.targets) {
      const target = idMap.get(t.nodeId);
      if (target) placed = mapTree(placed, (n) => (n.id === target ? { ...n, children: fill.children } : n));
    }
  }
  let out = mapAll(p, (n) => (n.id === hit.parent!.id ? { ...n, children: n.children!.map((c) => (c.id === instanceId ? placed : c)) } : n));
  for (const [k, path] of binds) {
    const prop = def.props.find((x) => x.key === k.slice(7));
    for (const t of prop?.targets ?? []) {
      const target = idMap.get(t.nodeId);
      if (!target || t.kind !== "prop") continue;
      out = mapAll(out, (n) => (n.id === target ? { ...n, bind: { ...(n.bind ?? {}), [t.path]: path } } : n));
    }
  }
  return { project: out, nodeId: placed.id };
}

/** Does component `cid` contain (directly or through other components) an instance of `target`? */
export function componentContains(p: Project, cid: string, target: string, seen = new Set<string>()): boolean {
  if (cid === target) return true;
  if (seen.has(cid)) return false;
  seen.add(cid);
  const def = componentOf(p, cid);
  if (!def) return false;
  for (const v of walkNode(def.root, "", "")) if (v.node.type === "component.instance" && componentContains(p, String(v.node.props.component), target, seen)) return true;
  return false;
}

/** Point an instance at another component. Values, bindings, slot content and the variant (by name) carry over where they still fit. */
export function swapInstance(p: Project, instanceId: string, cid: string): Project {
  const hit = findNode(p, instanceId);
  if (!hit || hit.node.type !== "component.instance") throw new Error("Not a component instance");
  const from = componentOf(p, hit.node.props.component as string);
  const to = componentOf(p, cid);
  if (!to) throw new Error("Component not found");
  if (from?.id === to.id) return p;
  if (hit.pageId.startsWith("cmp:") && componentContains(p, to.id, hit.pageId.slice(4))) throw new Error(`${to.name} can't go inside itself`);
  const fits = (key: string) => {
    const a = from?.props.find((x) => x.key === key);
    return to.props.some((x) => x.key === key && (!a || a.type === x.type));
  };
  const values = Object.fromEntries(Object.entries((hit.node.props.values as Record<string, unknown>) ?? {}).filter(([k]) => fits(k)));
  const bind = Object.fromEntries(Object.entries(hit.node.bind ?? {}).filter(([k]) => !k.startsWith("values.") || fits(k.slice(7))));
  const vname = from?.variants.find((v) => v.id === hit.node.props.variant)?.name;
  const variant = pickableVariants(to).find((v) => v.name === vname)?.id ?? "";
  const slots = new Set(slotPropsOf(to).map((x) => x.key));
  const children = (hit.node.children ?? []).filter((c) => c.type === "component.slot" && slots.has(String(c.props.slot)));
  return syncSlots(mapAll(p, (n) => {
    if (n.id !== instanceId) return n;
    const r: Node = { ...n, props: { ...n.props, component: to.id, variant, values }, bind };
    if (!Object.keys(bind).length) delete r.bind;
    if (children.length) r.children = children; else delete r.children;
    return r;
  }));
}

export function renameComponent(p: Project, cid: string, name: string): Project {
  return mapComponent(p, cid, (c) => ({ ...c, name: name.trim() || c.name }));
}

/** Delete a component; its instances become plain layers first. */
export function deleteComponent(p: Project, cid: string): Project {
  let out = p;
  for (const v of instancesOf(p, cid)) if (v.parent) out = detachInstance(out, v.node.id).project;
  return { ...out, version: out.version + 1, components: (out.components ?? []).filter((c) => c.id !== cid) };
}

export function insertableInstance(cid: string): Node {
  return createNode("component.instance", { props: { component: cid, variant: "", values: {} } });
}

// ---- variants ----

const STATE_LABEL: Record<NonNullable<VariantDef["state"]>, (o: { maxWidth?: number }) => string> = {
  hover: () => "Hover", pressed: () => "Pressed", active: () => "Active", disabled: () => "Disabled", container: (o) => `Up to ${o.maxWidth ?? 480}px`,
};

/** A pickable variant, or an interactive state (hover, pressed, active, disabled) or a container size (several allowed). */
export function addVariant(p: Project, cid: string, name: string, state?: VariantDef["state"], opts: { maxWidth?: number } = {}): { project: Project; variantId: string } {
  const def = componentOf(p, cid);
  const existing = state && state !== "container" && def ? def.variants.find((v) => v.state === state) : undefined;
  if (existing) return { project: p, variantId: existing.id };
  const variantId = newId(state ?? "v");
  const label = state ? STATE_LABEL[state](opts) : name.trim() || "Variant";
  const project = mapComponent(p, cid, (c) => {
    const taken = new Set(c.variants.map((v) => v.name));
    let n = label; let i = 2;
    while (taken.has(n) || n === "Default") n = `${label} ${i++}`;
    const v: VariantDef = { id: variantId, name: n, styles: {}, ...(state ? { state } : {}), ...(state === "container" ? { maxWidth: Math.max(80, Math.round(opts.maxWidth ?? 480)) } : {}) };
    // States sit after the regular variants.
    const plain = c.variants.filter((x) => !x.state), states = c.variants.filter((x) => x.state);
    return { ...c, variants: state ? [...plain, ...states, v] : [...plain, v, ...states] };
  });
  return { project, variantId };
}

/** Container size: change the width it switches at. */
export function setVariantMaxWidth(p: Project, cid: string, vid: string, maxWidth: number): Project {
  return mapComponent(p, cid, (c) => ({ ...c, variants: c.variants.map((v) => (v.id === vid && v.state === "container" ? { ...v, maxWidth: Math.max(80, Math.round(maxWidth)), name: `Up to ${Math.max(80, Math.round(maxWidth))}px` } : v)) }));
}

export function setComponentTransition(p: Project, cid: string, ms: number): Project {
  return mapComponent(p, cid, (c) => ({ ...c, transition: Math.max(0, Math.min(2000, Math.round(ms))) }));
}

/** Variant + state animation: easing, snapping instead of animating, gliding layers. null / false clears a setting. */
export function setComponentMotion(p: Project, cid: string, patch: { easing?: Easing | null; variantMotion?: "off" | null; layoutMotion?: boolean | null }): Project {
  return mapComponent(p, cid, (c) => {
    const next: Record<string, unknown> = { ...c };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === false) delete next[k];
      else next[k] = v;
    }
    return next as unknown as ComponentDef;
  });
}

/** How copies animate into one variant; null goes back to the component's own transition. */
export function setVariantTransition(p: Project, cid: string, vid: string, t: VariantTransition | null): Project {
  return mapComponent(p, cid, (c) => ({
    ...c,
    variants: c.variants.map((v) => {
      if (v.id !== vid) return v;
      const { transition: _old, ...rest } = v;
      if (!t) return rest;
      const clean: VariantTransition = {
        ...(t.duration != null && Number.isFinite(t.duration) ? { duration: Math.max(0, Math.min(3000, Math.round(t.duration))) } : {}),
        ...(t.easing ? { easing: t.easing } : {}),
      };
      return { ...rest, transition: clean };
    }),
  }));
}

export function renameVariant(p: Project, cid: string, vid: string, name: string): Project {
  return mapComponent(p, cid, (c) => ({ ...c, variants: c.variants.map((v) => (v.id === vid ? { ...v, name: name.trim() || v.name } : v)) }));
}

export function removeVariant(p: Project, cid: string, vid: string): Project {
  const out = mapComponent(p, cid, (c) => ({ ...c, variants: c.variants.filter((v) => v.id !== vid) }));
  return mapAll(out, (n) => (n.type === "component.instance" && n.props.component === cid && n.props.variant === vid ? { ...n, props: { ...n.props, variant: "" } } : n));
}

export function setVariantStyle(p: Project, cid: string, vid: string, nodeId: string, patch: StyleTokens): Project {
  return mapComponent(p, cid, (c) => ({
    ...c,
    variants: c.variants.map((v): VariantDef => {
      if (v.id !== vid) return v;
      const cur = Object.fromEntries(Object.entries({ ...(v.styles[nodeId] ?? {}), ...patch }).filter(([, x]) => x !== undefined)) as StyleTokens;
      const styles = { ...v.styles, [nodeId]: cur };
      if (!Object.keys(cur).length) delete styles[nodeId];
      return { ...v, styles };
    }),
  }));
}

// ---- props ----

const RESERVED = new Set(["variant", "className", "key", "ref", "children", "style", "id", "item", "props", "state", "actions", "rest"]);

export function addComponentProp(p: Project, cid: string, target: PropTarget, label: string, type: ComponentPropType, opts: { options?: string[] } = {}): { project: Project; key: string } {
  const def = componentOf(p, cid);
  if (!def) throw new Error("Component not found");
  if (![...walkNode(def.root, "", "")].some((v) => v.node.id === target.nodeId)) throw new Error("Target isn't inside this component");
  const existing = def.props.find((x) => x.targets.some((t) => t.nodeId === target.nodeId && t.path === target.path && t.kind === target.kind));
  if (existing) return { project: p, key: existing.key };
  let base = toKey(label, "prop");
  if (RESERVED.has(base)) base = `${base}Value`;
  const key = uniqueKey(base, def.props.map((x) => x.key));
  if (type === "slot") {
    const n = [...walkNode(def.root, "", "")].find((v) => v.node.id === target.nodeId)?.node;
    if (!n || n.id === def.root.id || !coreRegistry.get(n.type)?.acceptsChildren || n.type === "component.instance") throw new Error("Slots go on a stack, grid or other container inside the component");
  }
  if (type === "color" && !(COLOR_PROP_PATHS as readonly string[]).includes(target.path)) throw new Error("Colors can drive fill, text or border color");
  const prop: ComponentProp = { key, label: label.trim() || key, type, targets: [target], ...(type === "boolean" ? { default: true } : {}), ...(type === "option" && opts.options?.length ? { options: [...opts.options] } : {}) };
  return { project: syncSlots(mapComponent(p, cid, (c) => ({ ...c, props: [...c.props, prop] }))), key };
}

export function updateComponentProp(p: Project, cid: string, key: string, patch: Partial<Pick<ComponentProp, "label" | "default">>): Project {
  return mapComponent(p, cid, (c) => ({ ...c, props: c.props.map((x) => (x.key === key ? { ...x, ...patch } : x)) }));
}

export function removeComponentProp(p: Project, cid: string, key: string): Project {
  const out = mapComponent(p, cid, (c) => ({ ...c, props: c.props.filter((x) => x.key !== key) }));
  return mapAll(out, (n) => {
    if (n.type !== "component.instance" || n.props.component !== cid) return n;
    const values = { ...((n.props.values as Record<string, unknown>) ?? {}) };
    delete values[key];
    const bind = { ...(n.bind ?? {}) };
    delete bind[`values.${key}`];
    const r: Node = { ...n, props: { ...n.props, values }, bind };
    if (!Object.keys(bind).length) delete r.bind;
    return r;
  });
}

export function setInstanceValue(p: Project, instanceId: string, key: string, value: unknown): Project {
  return mapAll(p, (n) => {
    if (n.id !== instanceId) return n;
    const values = { ...((n.props.values as Record<string, unknown>) ?? {}) };
    if (value === undefined) delete values[key]; else values[key] = value;
    return { ...n, props: { ...n.props, values } };
  });
}

/** Every instance holds exactly one "component.slot" child per slot of its component (in slot order). */
export function syncSlots(p: Project): Project {
  const defs = new Map((p.components ?? []).map((c) => [c.id, c]));
  let changed = false;
  const out = mapAll(p, (n) => {
    if (n.type !== "component.instance") return n;
    const def = defs.get(String(n.props.component));
    const slots = def ? slotPropsOf(def) : [];
    const kids = n.children ?? [];
    const seen = new Set<string>();
    const keep = kids.filter((c) => {
      const k = String(c.props.slot ?? "");
      if (c.type !== "component.slot" || seen.has(k) || !slots.some((x) => x.key === k)) return false;
      seen.add(k); return true;
    });
    const missing = slots.filter((x) => !seen.has(x.key));
    const order = (c: Node) => slots.findIndex((x) => x.key === c.props.slot);
    const inOrder = keep.every((c, i) => i === 0 || order(keep[i - 1]!) < order(c));
    if (keep.length === kids.length && !missing.length && inOrder && (kids.length > 0 || n.children === undefined)) return n;
    changed = true;
    const next = [...keep, ...missing.map((x) => createNode("component.slot", { props: { slot: x.key } }))].sort((a, b) => order(a) - order(b));
    const r: Node = { ...n, children: next };
    if (!next.length) delete r.children;
    return r;
  });
  return changed ? out : p;
}

/** Removes nodes that were deleted from a master from prop targets + variant styles. */
export function pruneComponents(p: Project): Project {
  if (!p.components?.length) return p;
  let changed = false;
  const components = p.components.map((c) => {
    const ids = new Set([...walkNode(c.root, "", "")].map((v) => v.node.id));
    const props = c.props.map((x) => ({ ...x, targets: x.targets.filter((t) => ids.has(t.nodeId)) })).filter((x) => x.targets.length);
    const variants = c.variants.map((v) => ({ ...v, styles: Object.fromEntries(Object.entries(v.styles).filter(([id]) => ids.has(id))) }));
    if (props.length !== c.props.length || props.some((x, i) => x.targets.length !== c.props[i]!.targets.length) || variants.some((v, i) => Object.keys(v.styles).length !== Object.keys(c.variants[i]!.styles).length)) changed = true;
    return { ...c, props, variants };
  });
  return syncSlots(changed ? { ...p, components } : p);
}


