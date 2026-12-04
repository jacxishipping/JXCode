/**
 * v2.5h: a small JSX reader/writer for the dataset transforms. Enough for the JSX Wren's compiler writes (elements,
 * string / {expr} / bare attributes, text, {expr} children, fragments) and for printing it back after tags and
 * attributes were rewritten. Not a general parser.
 */
export interface JAttr { name: string; raw?: string } // raw: `"text"` or `{expr}`; undefined = bare (true)
export interface JEl { kind: "el"; name: string; attrs: JAttr[]; children: JNode[]; self: boolean }
export interface JText { kind: "text"; raw: string }
export interface JExpr { kind: "expr"; raw: string }
export type JNode = JEl | JText | JExpr;

/** Index just past the balanced {...} that starts at s[i]. Strings and template literals are skipped. */
function balanced(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j]!;
    if (c === '"' || c === "'" || c === "`") {
      const q = c;
      for (j++; j < s.length && s[j] !== q; j++) {
        if (s[j] === "\\") j++;
        else if (q === "`" && s[j] === "$" && s[j + 1] === "{") j = balanced(s, j + 1) - 1;
      }
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j + 1;
  }
  throw new Error("unbalanced braces");
}

export function parseJsx(src: string): JNode[] {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i]!)) i++; };
  function nodes(until?: string): JNode[] {
    const out: JNode[] = [];
    while (i < src.length) {
      if (src.startsWith("</", i)) {
        const end = src.indexOf(">", i);
        const name = src.slice(i + 2, end).trim();
        if (until === undefined || name !== until) throw new Error(`unexpected </${name}>`);
        i = end + 1;
        return out;
      }
      const c = src[i]!;
      if (c === "<") { out.push(element()); continue; }
      if (c === "{") { const e = balanced(src, i); out.push({ kind: "expr", raw: src.slice(i, e) }); i = e; continue; }
      let j = i;
      while (j < src.length && src[j] !== "<" && src[j] !== "{") j++;
      out.push({ kind: "text", raw: src.slice(i, j) });
      i = j;
    }
    if (until !== undefined) throw new Error(`missing </${until}>`);
    return out;
  }
  function element(): JEl {
    i++; // <
    let j = i;
    while (j < src.length && /[\w.:-]/.test(src[j]!)) j++;
    const name = src.slice(i, j);
    i = j;
    const attrs: JAttr[] = [];
    for (;;) {
      ws();
      if (src.startsWith("/>", i)) { i += 2; return { kind: "el", name, attrs, children: [], self: true }; }
      if (src[i] === ">") { i++; break; }
      if (src[i] === "{") { const e = balanced(src, i); attrs.push({ name: "", raw: src.slice(i, e) }); i = e; continue; } // {...spread}
      let k = i;
      while (k < src.length && !/[\s=/>]/.test(src[k]!)) k++;
      const an = src.slice(i, k);
      if (!an) throw new Error(`bad attribute at ${i}`);
      i = k;
      ws();
      if (src[i] !== "=") { attrs.push({ name: an }); continue; }
      i++; ws();
      const q = src[i]!;
      if (q === '"' || q === "'") { const e = src.indexOf(q, i + 1); attrs.push({ name: an, raw: src.slice(i, e + 1) }); i = e + 1; }
      else if (q === "{") { const e = balanced(src, i); attrs.push({ name: an, raw: src.slice(i, e) }); i = e; }
      else throw new Error(`bad attribute value at ${i}`);
    }
    return { kind: "el", name, attrs, children: nodes(name), self: false };
  }
  return nodes();
}

const attrText = (a: JAttr) => (a.name === "" ? a.raw! : a.raw === undefined ? a.name : `${a.name}=${a.raw}`);
export function printJsx(ns: JNode[]): string {
  return ns.map((n) => {
    if (n.kind !== "el") return n.raw;
    const head = [n.name, ...n.attrs.map(attrText)].join(" ");
    return n.self ? `<${head} />` : `<${head}>${printJsx(n.children)}</${n.name}>`;
  }).join("");
}
export const getAttr = (e: JEl, name: string) => e.attrs.find((a) => a.name === name);
export const strVal = (a: JAttr | undefined) => (a?.raw && /^["']/.test(a.raw) ? a.raw.slice(1, -1) : undefined);
export function setAttr(e: JEl, name: string, raw: string | undefined, first = false) {
  const at = e.attrs.findIndex((a) => a.name === name);
  if (at >= 0) e.attrs[at] = { name, raw };
  else if (first) e.attrs.unshift({ name, raw });
  else e.attrs.push({ name, raw });
}
export const dropAttr = (e: JEl, ...names: string[]) => { e.attrs = e.attrs.filter((a) => !names.includes(a.name)); };
export function walk(ns: JNode[], fn: (e: JEl, parent: JEl | null) => void, parent: JEl | null = null) {
  for (const n of ns) if (n.kind === "el") { fn(n, parent); walk(n.children, fn, n); }
}
