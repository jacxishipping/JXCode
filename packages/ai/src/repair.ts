import { hasIcon, ICON_NAMES } from "../../core/src/icons.ts";
import type { Node } from "../../core/src/index.ts";

/**
 * v2.5e after the model answers, fix what the code already says plainly:
 *  - links: <Link to> / <a href> destinations, matched by label (then by order), since round one never saw them
 *  - icons: near-miss names ("dashboard", "LayoutDashboard") snap to Wren's set ("layout-dashboard")
 */
export interface LinkTarget { label: string; to?: string; href?: string }
const clean = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\{\s*["'`]([^"'`]*)["'`]\s*\}/g, "$1").replace(/\{[^}]*\}/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const attr = (attrs: string, name: string) => {
  const m = new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)'|\\{\\s*["'\`]([^"'\`]*)["'\`]\\s*\\})`).exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : undefined;
};
export function linkTargets(jsx: string): LinkTarget[] {
  const out: LinkTarget[] = [];
  for (const m of jsx.matchAll(/<(a|Link|NavLink)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const attrs = m[2] ?? "", dest = attr(attrs, "to") ?? attr(attrs, "href");
    if (dest === undefined || dest === "") continue;
    const label = clean(m[3] ?? "") || (attr(attrs, "aria-label") ?? "").toLowerCase();
    out.push(/^(https?:|mailto:|tel:|\/\/)/i.test(dest) ? { label, href: dest } : { label, to: dest.startsWith("/") || dest.startsWith("#") ? dest : `/${dest}` });
  }
  return out;
}

const kebab = (s: string) => s.replace(/Icon$/, "").replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[\s_]+/g, "-").toLowerCase();
export function snapIcon(name: string): string | null {
  if (hasIcon(name)) return name;
  const k = kebab(name);
  if (hasIcon(k)) return k;
  const hits = ICON_NAMES.filter((n) => n.endsWith(`-${k}`) || n.startsWith(`${k}-`) || n.split("-").includes(k));
  return hits.length ? hits.sort((a, b) => a.length - b.length || a.localeCompare(b))[0]! : null;
}

/** The model leaves a link's destination out (or at the "/" default) when it isn't sure: the code may know better. */
const unstated = (p: Record<string, unknown>) => p.href === undefined && (p.to === undefined || p.to === "/");
export function repairNodes(roots: Node[], jsx: string): { nodes: Node[]; links: number; icons: number } {
  const targets = linkTargets(jsx);
  const used = new Set<number>();
  let links = 0, icons = 0;
  const bare: Node[] = [];
  const fixedIds = new Set<Node>();
  const walk = (n: Node): Node => {
    let props = n.props, matched = false;
    if (n.type === "element.link" && unstated(props)) {
      const lab = String(props.label ?? "").trim().toLowerCase();
      const i = targets.findIndex((t, j) => !used.has(j) && t.label === lab);
      if (i >= 0) { used.add(i); const t = targets[i]!; if (t.href ? t.href !== props.href : t.to !== (props.to ?? "/")) links++; props = { ...props, ...(t.href ? { href: t.href } : { to: t.to }) }; matched = true; }
    }
    for (const [k, v] of Object.entries(props)) if (/icon$/i.test(k) && typeof v === "string" && v && !hasIcon(v)) { const s = snapIcon(v); if (s) { props = { ...props, [k]: s }; icons++; } }
    const out: Node = { ...n, props, ...(n.children ? { children: n.children.map(walk) } : {}) };
    if (matched) fixedIds.add(out);
    if (out.type === "element.link" && unstated(out.props) && !fixedIds.has(out)) bare.push(out);
    return out;
  };
  const nodes = roots.map(walk);
  // Labels didn't match (renamed text): when the counts line up, the order does it.
  const left = targets.filter((_, j) => !used.has(j));
  if (bare.length && bare.length === left.length) bare.forEach((n, i) => { const t = left[i]!; if (t.href || t.to !== (n.props.to ?? "/")) links++; n.props = { ...n.props, ...(t.href ? { href: t.href } : { to: t.to }) }; });
  return { nodes, links, icons };
}
