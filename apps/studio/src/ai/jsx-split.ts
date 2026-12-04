/**
 * v2.0d: cut React code into sections for Wren AI without a full parser: find the JSX a component returns, and
 * the top-level elements inside it. Strings, {expressions} and comments are skipped properly, so `a < b` or
 * "<tag>" inside them never counts as markup.
 */
function skipString(s: string, i: number): number {
  const q = s[i]!;
  for (i++; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (q === "`" && s[i] === "$" && s[i + 1] === "{") { i = skipBraces(s, i + 1); continue; }
    if (s[i] === q) return i + 1;
  }
  return s.length;
}
/** From an opening "{" to just past its "}". */
function skipBraces(s: string, i: number): number {
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i]!;
    if (c === '"' || c === "'" || c === "`") { i = skipString(s, i) - 1; continue; }
    if (c === "/" && s[i + 1] === "/") { const n = s.indexOf("\n", i); i = n < 0 ? s.length : n; continue; }
    if (c === "/" && s[i + 1] === "*") { const n = s.indexOf("*/", i + 2); i = n < 0 ? s.length : n + 1; continue; }
    if (c === "<" && /[A-Za-z>]/.test(s[i + 1] ?? "") && /[(\s,?:&|=>{}[]$/.test(s.slice(0, i).trimEnd().slice(-1) || "(")) { i = skipElement(s, i) - 1; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (!depth) return i + 1; }
  }
  return s.length;
}
/** From "<" of an element (or fragment) to just past its end. */
export function skipElement(s: string, i: number): number {
  i++;
  if (s[i] === ">") { i++; } // fragment <>
  else {
    while (i < s.length && /[\w.:\-]/.test(s[i]!)) i++;
    for (; i < s.length; i++) {
      const c = s[i]!;
      if (c === '"' || c === "'") { i = skipString(s, i) - 1; continue; }
      if (c === "{") { i = skipBraces(s, i) - 1; continue; }
      if (c === "/" && s[i + 1] === ">") return i + 2;
      if (c === ">") { i++; break; }
    }
  }
  // children until the matching close tag
  while (i < s.length) {
    const c = s[i]!;
    if (c === "<" && s[i + 1] === "/") { const e = s.indexOf(">", i); return e < 0 ? s.length : e + 1; }
    if (c === "<") { i = skipElement(s, i); continue; }
    if (c === "{") { i = skipBraces(s, i); continue; }
    i++;
  }
  return s.length;
}
/** The elements at the top level of a JSX string, as [start, end) ranges. */
export function topElements(s: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < s.length;) {
    const c = s[i]!;
    if (c === "<" && /[A-Za-z>]/.test(s[i + 1] ?? "")) { const e = skipElement(s, i); out.push([i, e]); i = e; continue; }
    if (c === "{") { i = skipBraces(s, i); continue; }
    i++;
  }
  return out;
}
/** The JSX a pasted file shows: the default export's (or else the last component's) `return (...)`, or the paste itself. */
export function jsxOf(code: string): string {
  const t = code.trim();
  if (t.startsWith("<")) return t;
  const from = Math.max(0, t.search(/export\s+default\s+function|export\s+default\s+\(|export\s+default\s+[A-Z]/));
  const ret = /return\s*\(/g;
  ret.lastIndex = from;
  let m = ret.exec(t);
  if (!m) { ret.lastIndex = 0; let last: RegExpExecArray | null = null; while ((m = ret.exec(t))) last = m; m = last; }
  if (!m) { const r2 = /return\s*</.exec(t.slice(from)); if (!r2) return ""; const st = from + r2.index + r2[0].length - 1; return t.slice(st, skipElement(t, st)).trim(); }
  const st = t.indexOf("<", m.index);
  return st < 0 ? "" : t.slice(st, skipElement(t, st)).trim();
}
/** Sections to send: the whole thing when it's small, else the root's children, grouped up to `max` characters. */
export function sectionsOf(jsx: string, max = 9000): string[] {
  const top = topElements(jsx);
  if (!top.length) return [];
  if (jsx.length <= max && top.length === 1) return [jsx.trim()];
  let parts = top.map(([a, b]) => jsx.slice(a, b));
  // One big wrapper (<main>, <div className="page">): go one level in, as many times as it takes.
  while (parts.length === 1 && parts[0]!.length > max) {
    const el = parts[0]!;
    const open = el.indexOf(">", 0);
    const inner = el.slice(skipOpenTag(el) , el.lastIndexOf("</"));
    const kids = topElements(inner).map(([a, b]) => inner.slice(a, b));
    if (kids.length <= 1 || open < 0) break;
    parts = kids;
  }
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length > max) { out.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${p}` : p;
  }
  if (cur) out.push(cur);
  // Several elements in one chunk: wrap them so the model always gets one root.
  return out.map((c) => (topElements(c).length > 1 ? `<div>\n${c}\n</div>` : c));
}
function skipOpenTag(el: string): number {
  let i = 1;
  while (i < el.length && /[\w.:\-]/.test(el[i]!)) i++;
  for (; i < el.length; i++) {
    const c = el[i]!;
    if (c === '"' || c === "'") { i = skipString(el, i) - 1; continue; }
    if (c === "{") { i = skipBraces(el, i) - 1; continue; }
    if (c === ">") return i + 1;
  }
  return el.length;
}
