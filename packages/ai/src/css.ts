/** v2.0a: just enough CSS parsing for the dataset transforms (generated CSS: flat rules, @media one level deep). */
export interface CssRule { media?: string; selector: string; decls: [string, string][]; raw?: string }

function stripComments(s: string) { return s.replace(/\/\*[\s\S]*?\*\//g, ""); }
function blocks(s: string): { head: string; body: string }[] {
  const out: { head: string; body: string }[] = [];
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf("{", i);
    if (open < 0) break;
    const head = s.slice(i, open).trim();
    let depth = 1, j = open + 1, inStr: string | null = null;
    for (; j < s.length && depth; j++) {
      const c = s[j]!;
      if (inStr) { if (c === inStr) inStr = null; continue; }
      if (c === '"' || c === "'") inStr = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
    }
    out.push({ head, body: s.slice(open + 1, j - 1) });
    i = j;
  }
  return out;
}
export function parseDecls(body: string): [string, string][] {
  const out: [string, string][] = [];
  let cur = "", inStr: string | null = null, paren = 0;
  const push = () => { const k = cur.indexOf(":"); if (k > 0) out.push([cur.slice(0, k).trim(), cur.slice(k + 1).trim()]); cur = ""; };
  for (const c of body) {
    if (inStr) { cur += c; if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") inStr = c;
    if (c === "(") paren++;
    if (c === ")") paren--;
    if (c === ";" && !paren) { push(); continue; }
    cur += c;
  }
  if (cur.trim()) push();
  return out;
}
export function parseCss(text: string): CssRule[] {
  const out: CssRule[] = [];
  for (const b of blocks(stripComments(text))) {
    if (b.head.startsWith("@media") || b.head.startsWith("@container") || b.head.startsWith("@supports")) {
      for (const inner of blocks(b.body)) out.push({ media: b.head, selector: inner.head, decls: parseDecls(inner.body) });
    } else if (b.head.startsWith("@")) out.push({ selector: b.head, decls: [], raw: `${b.head}{${b.body}}` });
    else out.push({ selector: b.head, decls: parseDecls(b.body) });
  }
  return out;
}
export function printCss(rules: CssRule[], pretty = false): string {
  const decl = (d: [string, string][], ind: string) => (pretty ? d.map(([k, v]) => `${ind}${k}: ${v};`).join("\n") : d.map(([k, v]) => `${k}:${v}`).join(";"));
  return rules.map((r) => {
    if (r.raw) return r.raw;
    const inner = pretty ? `${r.selector} {\n${decl(r.decls, r.media ? "    " : "  ")}\n${r.media ? "  " : ""}}` : `${r.selector}{${decl(r.decls, "")}}`;
    return r.media ? (pretty ? `${r.media} {\n  ${inner}\n}` : `${r.media}{${inner}}`) : inner;
  }).join("\n");
}
/** Declarations a lone class gets from a stylesheet (`.a` or `.a, .b` selectors, no media). */
export function classDecls(rules: CssRule[]): Map<string, [string, string][]> {
  const m = new Map<string, [string, string][]>();
  for (const r of rules) {
    if (r.media || r.raw) continue;
    for (const sel of r.selector.split(",").map((x) => x.trim())) {
      if (!/^\.[\w-]+$/.test(sel)) continue;
      const k = sel.slice(1);
      m.set(k, [...(m.get(k) ?? []), ...r.decls]);
    }
  }
  return m;
}
