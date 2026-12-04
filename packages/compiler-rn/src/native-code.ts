/**
 * v2.6c imported code components, native in the React Native app. A component whose code only needs React (hooks,
 * state, effects, fetch) plus its own local files runs as written, with JSX made of HTML tags drawn by the DOM
 * adapter (src/dom). Anything that reaches for the browser (document, window, storage, portals, raw HTML) or for an
 * npm package other than React keeps the web view, and the export notes say which and why.
 */
import type { CodeComponent, Project } from "../../core/src/types.ts";
import { codeComponentsOf } from "../../core/src/index.ts";
import { mediaMatches, parseSheet, NATIVE_WIDTHS } from "../../core/src/css-native.ts";

export interface NativeCode { id: string; name: string; files: Record<string, string> }
export interface NativeCodePlan { native: Map<string, NativeCode>; web: { name: string; why: string }[] }

const PURE = new Set(["react", "clsx", "classnames"]);
const BROWSER = /\b(document|window|localStorage|sessionStorage|navigator|HTMLElement|HTMLInputElement|getComputedStyle|IntersectionObserver|ResizeObserver|MutationObserver|createPortal|ReactDOM|dangerouslySetInnerHTML|createElement)\b/;
const SPEC = /(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;
const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
/** Comments + string contents out, so "window" in a sentence doesn't count. */
const codeOnly = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');

function join(dir: string, rel: string): string {
  const out = dir ? dir.split("/") : [];
  for (const part of rel.split("/")) { if (part === "..") out.pop(); else if (part && part !== ".") out.push(part); }
  return out.join("/");
}
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
const up = (file: string) => "../".repeat(file.split("/").length - 2) || "./";

/** The import pragma that sends a file's JSX through the DOM adapter, relative to where the file lands. */
const pragma = (file: string) => `/** @jsxImportSource ${up(file)}dom */\n// @ts-nocheck\n`;

export function planNativeCode(p: Project): NativeCodePlan {
  const native = new Map<string, NativeCode>(), web: { name: string; why: string }[] = [];
  const files = p.codeFiles ?? {};
  for (const c of codeComponentsOf(p)) {
    const r = check(p, c, files);
    if (typeof r === "string") web.push({ name: c.name, why: r }); else native.set(c.id, { id: c.id, name: c.name, files: r });
  }
  return { native, web };
}

function check(p: Project, c: CodeComponent, files: Record<string, string>): Record<string, string> | string {
  const out: Record<string, string> = {};
  const seen = new Set<string>();
  const visit = (path: string | null, text: string): string | null => {
    const body = codeOnly(text);
    const b = BROWSER.exec(body);
    if (b) return `uses ${b[1]}, which only exists in a browser`;
    for (const m of text.matchAll(SPEC)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
      if (PURE.has(spec) || spec.startsWith("react/")) continue;
      if (/\.(css|scss|sass|less)$/.test(spec)) continue; // its classes are in the site stylesheet already
      if (!spec.startsWith(".")) return `uses ${spec}`;
      if (!path) return `imports ${spec}`;
      const base = join(dirOf(path), spec);
      const hit = EXTS.map((e) => base + e).find((f) => f in files);
      if (!hit) return /\.(png|jpe?g|gif|svg|webp|avif|mp4|woff2?)$/.test(spec) ? `imports a file (${spec})` : `imports ${spec}, which didn't come along`;
      if (seen.has(hit)) continue;
      seen.add(hit);
      const own = codeComponentsOf(p).find((x) => x.module === hit);
      const why = visit(hit, own?.source || files[hit]!);
      if (why) return why;
    }
    return null;
  };
  if (c.module) {
    seen.add(c.module);
    const why = visit(c.module, c.source || files[c.module] || "");
    if (why) return why;
    for (const f of seen) {
      const own = codeComponentsOf(p).find((x) => x.module === f);
      const dest = `src/imported/${f}`;
      out[dest] = pragma(dest) + (own?.source || files[f] || "");
    }
    const from = `../imported/${c.module.replace(/\.(tsx?|jsx?|mjs)$/, "")}`;
    out[`src/code/${c.name}.tsx`] = `// Code component "${c.name}" (imported from ${c.module}), native: its HTML draws as native views.\n${(c.exportName ?? "default") === "default" ? `export { default } from "${from}";` : `export { ${c.exportName} as default } from "${from}";`}\n`;
    return out;
  }
  const why = visit(null, c.source);
  if (why) return why;
  out[`src/code/${c.name}.tsx`] = `${pragma(`src/code/${c.name}.tsx`)}// Code component "${c.name}", written in Wren, native: its HTML draws as native views.\n${c.source.replace(/\s*$/, "\n")}`;
  return out;
}

/** Single-class rules of the site stylesheet (".card { … }"), desktop + phone, for the DOM adapter. */
export function classStyles(p: Project): Record<string, { wide: Record<string, string>; phone: Record<string, string> }> {
  const out: Record<string, { wide: Record<string, string>; phone: Record<string, string> }> = {};
  let n = 0;
  for (const r of parseSheet(String(p.site?.css ?? ""))) {
    const wide = r.media.every((q) => mediaMatches(q, NATIVE_WIDTHS.desktop)), phone = r.media.every((q) => mediaMatches(q, NATIVE_WIDTHS.phone));
    if (!wide && !phone) continue;
    for (const sel of r.selector.split(",").map((s) => s.trim())) {
      const m = /^\.([A-Za-z_][\w-]*)$/.exec(sel);
      if (!m || ++n > 4000) continue;
      const e = (out[m[1]!] ??= { wide: {}, phone: {} });
      for (const d of r.decls) { if (wide) e.wide[d.prop] = d.value; else e.phone[d.prop] = d.value; }
    }
  }
  return out;
}
