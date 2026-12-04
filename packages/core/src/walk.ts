import type { Node, Project } from "./types.ts";

export interface NodeVisit { node: Node; parent: Node | null; pageId: string; path: string; index: number }

export function* walkNode(node: Node, pageId: string, path: string, parent: Node | null = null, index = 0): Generator<NodeVisit> {
  yield { node, parent, pageId, path, index };
  for (const [i, c] of (node.children ?? []).entries()) yield* walkNode(c, pageId, `${path}.children[${i}]`, node, i);
}

/** Pages first, then component masters (pageId "cmp:<id>"). */
export function* walkProject(p: Project): Generator<NodeVisit> {
  for (const [i, page] of p.pages.entries()) yield* walkNode(page.root, page.id, `pages[${i}].root`);
  for (const [i, c] of (p.components ?? []).entries()) yield* walkNode(c.root, `cmp:${c.id}`, `components[${i}].root`);
}

export function findNode(p: Project, id: string): NodeVisit | undefined {
  for (const v of walkProject(p)) if (v.node.id === id) return v;
  return undefined;
}

let counter = 0;
export function newId(prefix = "n"): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
