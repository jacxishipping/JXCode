/**
 * v2.6e imported code components that react to taps or time, native on iOS + Android. The apps already run Wren's
 * logic in JavaScriptCore / QuickJS; the component's own files go into the same engine (App/wren-code.js,
 * assets/wren-code.js) with a small React (packages/native-logic/code/wren-code.js), and each render comes back as a
 * tree of native parts (boxes, text runs, images, inputs, toggles, pickers) that WCode draws.
 */
import type { CodeComponent, Node, Project } from "./types.ts";
import { codeComponentsOf } from "./index.ts";
import { codePropValue } from "./code.ts";
import { compileJsx } from "./jsx.ts";
import { stripTypes } from "../../compiler-react/src/strip-types.ts";
import { mediaMatches, parseSheet, NATIVE_WIDTHS } from "./css-native.ts";
import { planNativeCode } from "../../compiler-rn/src/native-code.ts";
import { scopedClassName } from "./code-static.ts";
import { WREN_CODE_JS } from "../../native-logic/src/code-bundle.ts";

const SPEC = /(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;
const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".json", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
function norm(parts: string): string { const out: string[] = []; for (const seg of parts.split("/")) { if (!seg || seg === ".") continue; if (seg === "..") out.pop(); else out.push(seg); } return out.join("/"); }

export interface CodeEngine { ids: Set<string>; js: string; problems: { name: string; why: string }[] }

/** Code components left on the page (not drawn ahead of time) that only need React: they run in the phone's engine. */
export function codeEngine(p: Project, apiUrl = ""): CodeEngine {
  const used = new Set<string>();
  const scan = (n: Node) => { if (n.type === "code.component") used.add(String(n.props.component)); n.children?.forEach(scan); };
  p.pages.forEach((pg) => scan(pg.root)); p.components?.forEach((c) => scan(c.root));
  const ids = new Set<string>(), problems: { name: string; why: string }[] = [];
  if (!used.size) return { ids, js: "", problems };
  const native = planNativeCode(p).native;
  const files = p.codeFiles ?? {};
  const defs = new Map<string, string>();
  const lines: string[] = [];
  for (const c of codeComponentsOf(p)) {
    if (!used.has(c.id) || !native.has(c.id)) continue;
    try {
      if (c.module) {
        addModule(p, c, files, defs);
        lines.push(`WrenCode.component(${JSON.stringify(c.name)}, ${JSON.stringify(c.module)}, ${JSON.stringify(c.exportName ?? "default")});`);
      } else {
        let r = compileJsx(c.source);
        if (!r.ok) { const again = compileJsx(stripTypes(c.source, { jsx: true })); if (again.ok) r = again; }
        if (!r.ok) throw new Error(r.error);
        defs.set(`wren:${c.name}`, `WrenCode.define(${JSON.stringify(`wren:${c.name}`)}, function (__R, __exports, __require) {\n${r.code}\n});`);
        lines.push(`WrenCode.component(${JSON.stringify(c.name)}, ${JSON.stringify(`wren:${c.name}`)}, "default");`);
      }
      ids.add(c.id);
    } catch (e) { problems.push({ name: c.name, why: `couldn't be prepared for the phone (${String((e as Error).message).slice(0, 120)})` }); }
  }
  if (!ids.size) return { ids, js: "", problems };
  const { classes, vars } = phoneClasses(p);
  const head = [
    `WrenCode.api = ${JSON.stringify(apiUrl.replace(/\/+$/, ""))};`,
    `WrenCode.theme = ${JSON.stringify({ primary: p.theme.colors.primary, text: p.theme.colors.text })};`,
    `WrenCode.classes = ${JSON.stringify(classes)};`,
    `WrenCode.vars = ${JSON.stringify(vars)};`,
  ];
  const js = `${WREN_CODE_JS}\n// ---- this app's code components (from the project's imported files)\n${head.join("\n")}\n${[...defs.values()].join("\n")}\n${lines.join("\n")}\n`;
  return { ids, js, problems };
}

function addModule(p: Project, c: CodeComponent, files: Record<string, string>, defs: Map<string, string>) {
  const textOf = (path: string) => (path === c.module && c.source ? c.source : files[path]);
  const visit = (path: string) => {
    if (defs.has(path)) return;
    const text = textOf(path);
    if (text === undefined) throw new Error(`imports ${path}, which didn't come along`);
    if (path.endsWith(".json")) { defs.set(path, `WrenCode.define(${JSON.stringify(path)}, ${JSON.stringify(JSON.parse(text))});`); return; }
    if (/\.module\.(css|scss|sass|less)$/.test(path)) {
      const map: Record<string, string> = {};
      for (const m of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(-?[_A-Za-z][\w-]*)/g)) { const k = m[1]!; map[k] = map[k.replace(/-([a-z])/g, (_x, l: string) => l.toUpperCase())] = scopedClassName(path, k); }
      defs.set(path, `WrenCode.define(${JSON.stringify(path)}, ${JSON.stringify(map)});`);
      return;
    }
    defs.set(path, "");
    const js = /\.(tsx?|mts|cts)$/.test(path) ? stripTypes(text, { jsx: path.endsWith("x") }) : text;
    const r = compileJsx(js, { module: true });
    if (!r.ok) throw new Error(`${path}: ${r.error}`);
    defs.set(path, `WrenCode.define(${JSON.stringify(path)}, function (__R, __exports, __require) {\n${r.code}\n});`);
    for (const m of text.matchAll(SPEC)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
      let base: string | null = null;
      if (spec.startsWith(".")) base = norm(`${dirOf(path)}/${spec}`);
      else if (spec.startsWith("@/") || spec.startsWith("~/")) base = norm(`src/${spec.slice(2)}`);
      if (base === null) continue;
      if (/\.module\.(css|scss|sass|less)$/.test(base) && files[base] !== undefined) { visit(base); continue; }
      if (/\.(css|scss|sass|less|styl|png|jpe?g|gif|webp|avif|svg|ico)$/.test(base)) continue;
      const hit = EXTS.map((e) => base + e).find((f) => textOf(f) !== undefined);
      if (hit) visit(hit);
    }
  };
  visit(c.module!);
}

/** The site stylesheet's single-class rules as a phone sees them (phone-width media queries applied), plus :root variables. */
export function phoneClasses(p: Project): { classes: Record<string, Record<string, string>>; vars: Record<string, string> } {
  const classes: Record<string, Record<string, string>> = {}, vars: Record<string, string> = {};
  let n = 0;
  for (const r of parseSheet(String(p.site?.css ?? ""))) {
    if (!r.media.every((q) => mediaMatches(q, NATIVE_WIDTHS.phone))) continue;
    for (const sel of r.selector.split(",").map((s) => s.trim())) {
      if (sel === ":root" || sel === "html" || sel === "body") { for (const d of r.decls) if (d.prop.startsWith("--")) vars[d.prop] = d.value; continue; }
      const m = /^\.([A-Za-z_][\w-]*)$/.exec(sel);
      if (!m || ++n > 4000) continue;
      const e = (classes[m[1]!] ??= {});
      for (const d of r.decls) e[d.prop] = d.value;
    }
  }
  return { classes, vars };
}

/** The props a code component layer passes (Wren values, else each prop's default), as JSON. */
export function codeProps(c: CodeComponent, values: Record<string, unknown> = {}): string {
  const props: Record<string, unknown> = {};
  for (const prop of c.props) { const v = codePropValue(prop, values); if (v !== undefined && v !== null && v !== "") props[prop.key] = v; }
  return JSON.stringify(props);
}
