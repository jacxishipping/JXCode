import { compileJsx } from "../../../../packages/core/src/jsx.ts";
export { compileJsx } from "../../../../packages/core/src/jsx.ts";
export type { CompileResult, DetectedProp, ModuleOpts } from "../../../../packages/core/src/jsx.ts";

const cache = new Map<string, { ok: true; Component: unknown } | { ok: false; error: string; line?: number }>();

/** Compile + run once per source; returns the default export (a component) or the error to show. */
export function loadCodeComponent(src: string, React: unknown): { ok: true; Component: unknown } | { ok: false; error: string; line?: number } {
  const hit = cache.get(src);
  if (hit) return hit;
  const c = compileJsx(src);
  let res: { ok: true; Component: unknown } | { ok: false; error: string; line?: number };
  if (!c.ok) res = { ok: false, error: c.error, line: c.line };
  else {
    try {
      const exportsObj: Record<string, unknown> = {};
      // eslint-disable-next-line no-new-func
      new Function("__R", "__exports", c.code)(React, exportsObj);
      const Comp = exportsObj.default;
      res = typeof Comp === "function" || (typeof Comp === "object" && Comp !== null) ? { ok: true, Component: Comp } : { ok: false, error: "The default export isn't a component" };
    } catch (e) { res = { ok: false, error: (e as Error).message }; }
  }
  if (cache.size > 200) cache.clear();
  cache.set(src, res);
  return res;
}

/* ------------------------------------------------------------------ v1.2a imported modules */
import { stripTypes } from "../../../../packages/compiler-react/src/strip-types.ts";
import { shimFor } from "./shims.ts";

const EXT = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
function normalize(parts: string): string {
  const out: string[] = [];
  for (const seg of parts.split("/")) { if (!seg || seg === ".") continue; if (seg === "..") out.pop(); else out.push(seg); }
  return out.join("/");
}
/** "./Card" from "src/pages/Home.tsx" → "src/pages/Card.tsx"; "@/lib/x" + "~/x" → under src/. */
export function resolveModule(files: Record<string, string>, from: string, spec: string, extra: Record<string, string> = {}): string | null {
  let base: string | null = null;
  if (spec.startsWith("./") || spec.startsWith("../")) base = normalize(`${dirOf(from)}/${spec}`);
  else if (spec.startsWith("@/") || spec.startsWith("~/")) base = normalize(`src/${spec.slice(2)}`);
  else if (spec.startsWith("/")) base = normalize(spec);
  if (base === null) return null;
  for (const e of EXT) if (files[base + e] !== undefined || extra[base + e] !== undefined) return base + e;
  return base;
}
/** v1.2b CSS modules: ".card" in src/Card.module.css becomes ".m_Card_card" everywhere (layers, code, stylesheet). */
export const scopedClass = (path: string, cls: string) => `m_${path.split("/").pop()!.replace(/\.module\.\w+$/, "").replace(/[^A-Za-z0-9]/g, "_")}_${cls}`;
export function cssModuleClasses(css: string): string[] {
  const out = new Set<string>();
  for (const sel of css.replace(/\/\*[\s\S]*?\*\//g, "").split(/\{[^{}]*\}/)) for (const m of sel.matchAll(/\.(-?[_A-Za-z][\w-]*)/g)) out.add(m[1]!);
  return [...out];
}
/** The module's CSS with its classes scoped (selectors only; declarations, @keyframes names + urls untouched). */
export function scopeCssModule(path: string, css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/([^{}]+)(\{)/g, (_m, sel: string, b: string) => (/^\s*@/.test(sel) || /^\s*(from|to|\d+%)/.test(sel) ? sel : sel.replace(/\.(-?[_A-Za-z][\w-]*)/g, (_x, c: string) => `.${scopedClass(path, c)}`)) + b);
}
export function cssModuleMap(path: string, css: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const c of cssModuleClasses(css)) { map[c] = scopedClass(path, c); map[c.replace(/-([a-z])/g, (_m, l: string) => l.toUpperCase())] = scopedClass(path, c); }
  return map;
}
export const isStyleFile = (p: string) => /\.(css|scss|sass|less|styl)$/i.test(p);
export const isAssetFile = (p: string) => /\.(png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mp3|wav|woff2?|ttf|otf)$/i.test(p);

type Loaded = { ok: true; Component: unknown } | { ok: false; error: string; line?: number };
const modCache = new Map<string, { key: string; exports: Record<string, unknown> }>();

/**
 * Run an imported component on the canvas: its module + the local files it imports, compiled here (types stripped,
 * JSX turned into React calls). react works; style + image imports are taken care of (styles are in the site
 * stylesheet, images are project files); npm packages show which one is missing.
 */
export function loadModuleComponent(files: Record<string, string>, entry: string, exportName: string, React: unknown, assetUrl: (path: string) => string = (p) => p, own?: string): Loaded {
  const textOf = (p: string) => (p === entry && own ? own : files[p]);
  const key = (p: string) => `${p}|${textOf(p)?.length}|${textOf(p)?.slice(0, 64)}|${(textOf(p) ?? "").slice(-64)}`;
  const stack: string[] = [];
  const req = (from: string) => (spec: string): unknown => {
    if (spec === "react" || spec === "react/jsx-runtime") return React;
    const path = resolveModule(files, from, spec);
    // v1.2d: routing + class-name libraries have stand-ins (code/shims.ts); the export keeps the real packages.
    if (path === null) { const sh = shimFor(spec, React); if (sh) return sh; }
    if (path === null) throw new Error(`needs the npm package "${spec}": it runs in the exported app (npm install), on the canvas once library adapters land`);
    if (/\.module\.(css|scss|sass|less)$/.test(path)) return { default: cssModuleMap(path, files[path] ?? "") };
    if (isStyleFile(path)) return {};
    if (isAssetFile(path)) return { default: assetUrl(path) };
    return load(path);
  };
  const load = (path: string): Record<string, unknown> => {
    const text = textOf(path);
    if (text === undefined) throw new Error(`imports ${path}, which wasn't in the import`);
    const k = key(path);
    const hit = modCache.get(path);
    if (hit && hit.key === k) return hit.exports;
    if (stack.includes(path)) return modCache.get(path)?.exports ?? {};
    stack.push(path);
    const exportsObj: Record<string, unknown> = {};
    modCache.set(path, { key: k, exports: exportsObj });
    try {
      let js = text;
      if (/\.(tsx?|mts|cts)$/.test(path)) js = stripTypes(text, { jsx: path.endsWith("x") });
      if (/\.json$/.test(path)) { Object.assign(exportsObj, { default: JSON.parse(text) }); return exportsObj; }
      const c = compileJsx(js, { module: true });
      if (!c.ok) throw Object.assign(new Error(`${path}: ${c.error}`), { line: c.line });
      // eslint-disable-next-line no-new-func
      new Function("__R", "__exports", "__require", c.code)(React, exportsObj, req(path));
      return exportsObj;
    } catch (e) { modCache.delete(path); throw e; }
    finally { stack.pop(); }
  };
  try {
    const ex = load(entry);
    const Comp = ex[exportName] ?? (exportName === "default" ? undefined : undefined);
    return typeof Comp === "function" || (typeof Comp === "object" && Comp !== null) ? { ok: true, Component: Comp } : { ok: false, error: `${entry} has no ${exportName === "default" ? "default export" : `export called ${exportName}`}` };
  } catch (e) { return { ok: false, error: (e as Error).message, line: (e as { line?: number }).line }; }
}
