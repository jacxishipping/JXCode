import { coreRegistry, type Registry } from "./registry.ts";
import type { Breakpoint, Effects, Node, Page, Project, StyleTokens } from "./types.ts";
import { findNode, newId } from "./walk.ts";
import { cascadeStyle, columnsAt } from "./breakpoints.ts";

/** All edits are pure: they return a new project and never mutate the input. */

export function createNode(type: string, overrides: Partial<Omit<Node, "type">> = {}, registry: Registry = coreRegistry): Node {
  const def = registry.get(type);
  if (!def) throw new Error(`Unknown block type: ${type}`);
  // Everything else (effects, classes, responsive, rules...) passes straight through.
  const { id, props, style, bind, children, ...rest } = overrides;
  return {
    ...rest,
    id: id ?? newId(type.split(".")[1]),
    type,
    props: { ...registry.defaultsFor(type), ...(props ?? {}) },
    ...(def.defaultStyle || style ? { style: { ...def.defaultStyle, ...style } } : {}),
    ...(bind ? { bind } : {}),
    ...(def.acceptsChildren ? { children: children ?? [] } : {}),
  };
}

function mapTree(node: Node, fn: (n: Node) => Node): Node {
  const mapped = fn(node);
  if (!mapped.children) return mapped;
  return { ...mapped, children: mapped.children.map((c) => mapTree(c, fn)) };
}

export function mapAll(p: Project, fn: (n: Node) => Node): Project {
  return {
    ...p, version: p.version + 1,
    pages: p.pages.map((pg) => ({ ...pg, root: mapTree(pg.root, fn) })),
    ...(p.components ? { components: p.components.map((c) => ({ ...c, root: mapTree(c.root, fn) })) } : {}),
  };
}

export { mapTree };

/** Bind a prop to data/state/item ("data.x" | "state.x" | "item.x"); null removes the binding. */
export function setBinding(p: Project, id: string, prop: string, path: string | null): Project {
  if (!findNode(p, id)) throw new Error(`Node not found: ${id}`);
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const bind = { ...(n.bind ?? {}) };
    if (path) bind[prop] = path; else delete bind[prop];
    const out: Node = { ...n, bind };
    if (!Object.keys(bind).length) delete out.bind;
    return out;
  });
}

export function insertNode(p: Project, parentId: string, node: Node, index?: number, registry: Registry = coreRegistry): Project {
  const parent = findNode(p, parentId);
  if (!parent) throw new Error(`Parent not found: ${parentId}`);
  if (!registry.get(parent.node.type)?.acceptsChildren) throw new Error(`${parent.node.type} can't contain children`);
  if (findNode(p, node.id)) throw new Error(`Node id already exists: ${node.id}`);
  return mapAll(p, (n) => {
    if (n.id !== parentId) return n;
    const kids = [...(n.children ?? [])];
    kids.splice(index ?? kids.length, 0, node);
    return { ...n, children: kids };
  });
}

export function removeNode(p: Project, id: string): Project {
  const hit = findNode(p, id);
  if (!hit) throw new Error(`Node not found: ${id}`);
  if (!hit.parent) throw new Error("Can't remove a page root");
  return mapAll(p, (n) => (n.children?.some((c) => c.id === id) ? { ...n, children: n.children.filter((c) => c.id !== id) } : n));
}

export function moveNode(p: Project, id: string, newParentId: string, index?: number, registry: Registry = coreRegistry): Project {
  const hit = findNode(p, id);
  if (!hit) throw new Error(`Node not found: ${id}`);
  if (hit.node.type === "component.slot") throw new Error("Slots stay inside their instance");
  // Don't allow moving a node into its own subtree.
  const stack = [hit.node];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.id === newParentId) throw new Error("Can't move a node inside itself");
    stack.push(...(n.children ?? []));
  }
  return insertNode(removeNode(p, id), newParentId, hit.node, index, registry);
}

export function updateProps(p: Project, id: string, patch: Record<string, unknown>): Project {
  if (!findNode(p, id)) throw new Error(`Node not found: ${id}`);
  return mapAll(p, (n) => (n.id === id ? { ...n, props: { ...n.props, ...patch } } : n));
}

export function updateStyle(p: Project, id: string, patch: StyleTokens): Project {
  if (!findNode(p, id)) throw new Error(`Node not found: ${id}`);
  return mapAll(p, (n) => (n.id === id ? { ...n, style: { ...n.style, ...patch } } : n));
}

export function duplicateNode(p: Project, id: string): Project {
  const hit = findNode(p, id);
  if (!hit?.parent) throw new Error(`Can't duplicate ${id}`);
  if (hit.node.type === "component.slot") throw new Error("Duplicate the instance instead");
  const clone = mapTree(structuredClone(hit.node), (n) => ({ ...n, id: newId(n.type.split(".")[1]) }));
  return insertNode(p, hit.parent.id, clone, hit.index + 1);
}

export function addPage(p: Project, name: string, route: string): Project {
  if (p.pages.some((pg) => pg.route === route)) throw new Error(`Route already used: ${route}`);
  const page: Page = { id: newId("pg"), name, route, root: createNode("layout.stack", { style: { gap: 0 } }), meta: { title: name } };
  return { ...p, version: p.version + 1, pages: [...p.pages, page] };
}

export function removePage(p: Project, pageId: string): Project {
  if (p.pages.length <= 1) throw new Error("A project needs at least one page");
  return { ...p, version: p.version + 1, pages: p.pages.filter((pg) => pg.id !== pageId) };
}

/** Undo/redo via immutable snapshots (cheap thanks to structural sharing). */
export class History {
  private past: Project[] = [];
  private future: Project[] = [];
  current: Project;
  private limit: number;
  constructor(current: Project, limit = 200) {
    this.current = current;
    this.limit = limit;
  }
  apply(fn: (p: Project) => Project): Project {
    const next = fn(this.current);
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.current = next;
    return next;
  }
  undo(): Project {
    const prev = this.past.pop();
    if (prev) { this.future.push(this.current); this.current = prev; }
    return this.current;
  }
  redo(): Project {
    const next = this.future.pop();
    if (next) { this.past.push(this.current); this.current = next; }
    return this.current;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

/** Deep copy with fresh ids (copy/paste, duplicate, templates). */
export function cloneNode(node: Node): Node {
  return mapTree(structuredClone(node), (n) => ({ ...n, id: newId(n.type.split(".")[1]) }));
}

function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Style edit for a breakpoint. undefined values remove the key (reset to inherited). */
export function setBreakpointStyle(p: Project, id: string, bp: Breakpoint, patch: StyleTokens): Project {
  if (!findNode(p, id)) throw new Error(`Node not found: ${id}`);
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    if (bp === "desktop") {
      const style = clean({ ...n.style, ...patch });
      const out: Node = { ...n, style };
      if (!Object.keys(style).length) delete out.style;
      return out;
    }
    const cur = clean({ ...(n.responsive?.[bp] ?? {}), ...patch });
    const responsive = { ...(n.responsive ?? {}), [bp]: cur };
    if (!Object.keys(cur).length) delete responsive[bp];
    const out: Node = { ...n, responsive };
    if (!Object.keys(responsive).length) delete out.responsive;
    return out;
  });
}

/** Effective style on a breakpoint (desktop → wider → narrower cascade; pass the project for custom breakpoints). */
export function effectiveStyle(n: Node, bp: Breakpoint, p?: Pick<Project, "breakpoints"> | null): StyleTokens {
  return cascadeStyle(n, bp, p);
}

/** Grid columns per breakpoint. Unless set per device: tablet shows at most 2, phone shows 1 (auto-fit grids keep fitting). */
export function autoColumns(n: Node, bp: Breakpoint, p?: Pick<Project, "breakpoints"> | null): number | undefined {
  return columnsAt(n, bp, p);
}

export function setEffects(p: Project, id: string, patch: Partial<Effects>): Project {
  if (!findNode(p, id)) throw new Error(`Node not found: ${id}`);
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const effects = clean({ ...(n.effects ?? {}), ...patch });
    const out: Node = { ...n, effects };
    if (!Object.keys(effects).length) delete out.effects;
    return out;
  });
}

export function renameNode(p: Project, id: string, name: string): Project {
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const out: Node = { ...n, name: name.trim() || undefined };
    if (!out.name) delete out.name;
    return out;
  });
}

/** Set a nested prop by dotted path, e.g. "items.0.title". */
export function setPropPath(p: Project, id: string, path: string, value: unknown): Project {
  const keys = path.split(".");
  const setIn = (obj: unknown, ks: string[]): unknown => {
    const [k, ...rest] = ks as [string, ...string[]];
    if (Array.isArray(obj)) { const arr = [...obj]; arr[Number(k)] = rest.length ? setIn(arr[Number(k)], rest) : value; return arr; }
    const o = { ...((obj as Record<string, unknown>) ?? {}) };
    o[k] = rest.length ? setIn(o[k], rest) : value;
    return o;
  };
  return mapAll(p, (n) => (n.id === id ? { ...n, props: setIn(n.props, keys) as Record<string, unknown> } : n));
}

/** Wrap a node in a new stack at the same position. */
export function wrapInStack(p: Project, id: string, registry: Registry = coreRegistry): { project: Project; stackId: string } {
  const hit = findNode(p, id);
  if (!hit?.parent) throw new Error("Can't wrap the page root");
  if (hit.node.type === "component.slot") throw new Error("Slots stay inside their instance");
  const stack = createNode("layout.stack", { style: { direction: "column", gap: "space.4" } }, registry);
  const project = mapAll(p, (n) => {
    if (n.id !== hit.parent!.id) return n;
    const kids = [...(n.children ?? [])];
    kids[hit.index] = { ...stack, children: [hit.node] };
    return { ...n, children: kids };
  });
  return { project, stackId: stack.id };
}

/** Replace a layout with its children. */
export function unwrapNode(p: Project, id: string): Project {
  const hit = findNode(p, id);
  if (!hit?.parent) throw new Error("Can't unwrap the page root");
  if (!hit.node.type.startsWith("layout.")) throw new Error("Only layouts can be unwrapped");
  return mapAll(p, (n) => {
    if (n.id !== hit.parent!.id) return n;
    const kids = [...(n.children ?? [])];
    kids.splice(hit.index, 1, ...(hit.node.children ?? []));
    return { ...n, children: kids };
  });
}

export function setLocked(p: Project, ids: string[], locked: boolean): Project {
  const set = new Set(ids);
  return mapAll(p, (n) => {
    if (!set.has(n.id)) return n;
    const out: Node = { ...n, locked };
    if (!locked) delete out.locked;
    return out;
  });
}

/** Siblings only: wraps them (in document order) in one stack at the first one's position. */
export function wrapManyInStack(p: Project, ids: string[], registry: Registry = coreRegistry): { project: Project; stackId: string } {
  const hits = ids.map((id) => findNode(p, id));
  if (hits.some((h) => !h?.parent)) throw new Error("Pick layers inside the page");
  if (hits.some((h) => h!.node.type === "component.slot")) throw new Error("Slots stay inside their instance");
  const parentId = hits[0]!.parent!.id;
  if (hits.some((h) => h!.parent!.id !== parentId)) throw new Error("Grouping needs layers that share a parent");
  const order = hits.map((h) => h!).sort((a, b) => a.index - b.index);
  const stack = { ...createNode("layout.stack", { style: { direction: "column", gap: "space.4" } }, registry), children: order.map((h) => h.node) };
  const pick = new Set(ids);
  const project = mapAll(p, (n) => {
    if (n.id !== parentId) return n;
    const kids: Node[] = [];
    for (const c of n.children ?? []) {
      if (c.id === order[0]!.node.id) kids.push(stack);
      else if (!pick.has(c.id)) kids.push(c);
    }
    return { ...n, children: kids };
  });
  return { project, stackId: stack.id };
}

export function removeMany(p: Project, ids: string[]): Project {
  let out = p;
  for (const id of ids) if (findNode(out, id)?.parent) out = removeNode(out, id);
  return out;
}

/** Copy look from one layer to others (style, breakpoints, effects). */
export function pasteStyle(p: Project, ids: string[], look: Pick<Node, "style" | "responsive" | "effects">): Project {
  const set = new Set(ids);
  return mapAll(p, (n) => {
    if (!set.has(n.id)) return n;
    const out: Node = { ...n, style: structuredClone(look.style), responsive: structuredClone(look.responsive), effects: structuredClone(look.effects) };
    for (const k of ["style", "responsive", "effects"] as const) if (out[k] === undefined) delete out[k];
    return out;
  });
}
