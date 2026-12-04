export function pascal(s: string): string {
  const out = s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
  return /^[0-9]/.test(out) ? `P${out}` : out || "Untitled";
}
export function camel(s: string): string {
  const p = pascal(s);
  return p[0]!.toLowerCase() + p.slice(1);
}
export function kebab(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase().replace(/^-|-$/g, "");
}
/** JSX child text: raw when safe, otherwise a string expression. */
export function jsxText(s: string): string {
  return /^[^{}<>&\n"'`]*$/.test(s) && s.trim() === s && s.length > 0 ? s : `{${JSON.stringify(s)}}`;
}
/** JSX attribute: attr="x" for plain strings, attr={...} otherwise. */
export function jsxAttr(name: string, v: unknown): string {
  if (typeof v === "string" && /^[^"\\{}<>&\n]*$/.test(v)) return `${name}="${v}"`;
  return `${name}={${JSON.stringify(v)}}`;
}
export function indent(s: string, n: number): string {
  const pad = " ".repeat(n);
  return s.split("\n").map((l) => (l ? pad + l : l)).join("\n");
}
export function isIdent(s: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
}
