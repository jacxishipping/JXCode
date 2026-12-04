import { Parser, type Node as AcornNode } from "acorn";
import jsx from "acorn-jsx";

/**
 * v0.9b code components (moved to core in v2.6d so phone compilers can run them too): JSX (JavaScript) compiled in the browser. acorn + acorn-jsx parse it; JSX becomes
 * __R.createElement calls (React is passed in as __R), imports of "react" become destructures, exports land on
 * __exports. The source itself ships unchanged in the exported app (src/code/<Name>.tsx).
 */

const JSXParser = Parser.extend(jsx());
type N = AcornNode & Record<string, any>;

export type CompileResult = { ok: true; code: string; props: DetectedProp[] } | { ok: false; error: string; line?: number; column?: number };
export interface DetectedProp { key: string; type: "string" | "number" | "boolean"; default?: unknown }

const ALLOWED = new Set(["react"]);

/** Every outermost JSX node under `node` (JSX inside JSX is handled while generating the outer one). */
function jsxRoots(node: N, out: N[]): void {
  if (!node || typeof node.type !== "string") return;
  if (node.type === "JSXElement" || node.type === "JSXFragment") { out.push(node); return; }
  for (const key in node) {
    if (key === "loc" || key === "start" || key === "end" || key === "range") continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === "string") jsxRoots(c, out); }
    else if (v && typeof v === "object" && typeof v.type === "string") jsxRoots(v, out);
  }
}

/** JSX text whitespace, the way React's compilers trim it. */
function cleanText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  let last = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i; });
  let out = "";
  lines.forEach((line, i) => {
    let l = line.replace(/\t/g, " ");
    if (i !== 0) l = l.replace(/^[ ]+/, "");
    if (i !== lines.length - 1) l = l.replace(/[ ]+$/, "");
    if (l) { if (i !== last) l += " "; out += l; }
  });
  return out;
}

/** v1.2a module mode: imports go through __require (local files, react), nothing has to be the default export. */
export interface ModuleOpts { module: true }

export function compileJsx(src: string, mode?: ModuleOpts): CompileResult {
  let ast: N;
  try { ast = JSXParser.parse(src, { ecmaVersion: "latest", sourceType: "module", locations: true }) as N; }
  catch (e) {
    const err = e as Error & { loc?: { line: number; column: number } };
    return { ok: false, error: err.message.replace(/\s*\(\d+:\d+\)$/, ""), line: err.loc?.line, column: err.loc?.column };
  }

  const emit = (node: N): string => {
    if (node.type === "JSXElement" || node.type === "JSXFragment") return gen(node);
    const roots: N[] = [];
    jsxRoots(node, roots);
    let out = "", pos = node.start;
    for (const r of roots.sort((a, b) => a.start - b.start)) { out += src.slice(pos, r.start) + gen(r); pos = r.end; }
    return out + src.slice(pos, node.end);
  };
  const tagName = (n: N): string => {
    if (n.type === "JSXIdentifier") return /^[a-z]/.test(n.name) || n.name.includes("-") ? JSON.stringify(n.name) : n.name;
    if (n.type === "JSXMemberExpression") return `${tagName(n.object).replace(/^"|"$/g, "")}.${n.property.name}`;
    if (n.type === "JSXNamespacedName") return JSON.stringify(`${n.namespace.name}:${n.name.name}`);
    throw new Error("Unsupported tag");
  };
  const attrValue = (v: N | null): string => {
    if (!v) return "true";
    if (v.type === "Literal") return JSON.stringify(v.value);
    if (v.type === "JSXExpressionContainer") return v.expression.type === "JSXEmptyExpression" ? "true" : emit(v.expression);
    return gen(v);
  };
  const children = (list: N[]): string => {
    const parts: string[] = [];
    for (const c of list) {
      if (c.type === "JSXText") { const t = cleanText(c.value); if (t) parts.push(JSON.stringify(t)); }
      else if (c.type === "JSXExpressionContainer") { if (c.expression.type !== "JSXEmptyExpression") parts.push(emit(c.expression)); }
      else if (c.type === "JSXSpreadChild") parts.push(`...${emit(c.expression)}`);
      else parts.push(gen(c));
    }
    return parts.length ? `, ${parts.join(", ")}` : "";
  };
  const gen = (n: N): string => {
    if (n.type === "JSXFragment") return `__R.createElement(__R.Fragment, null${children(n.children)})`;
    const open = n.openingElement as N;
    const attrs = (open.attributes as N[]).map((a) => {
      if (a.type === "JSXSpreadAttribute") return `...${emit(a.argument)}`;
      const name = a.name.type === "JSXNamespacedName" ? `${a.name.namespace.name}:${a.name.name.name}` : a.name.name;
      return `${JSON.stringify(name)}: ${attrValue(a.value)}`;
    });
    return `__R.createElement(${tagName(open.name)}, ${attrs.length ? `{ ${attrs.join(", ")} }` : "null"}${children(n.children)})`;
  };

  const body: string[] = [];
  let hasDefault = false;
  let defaultFn: N | null = null;
  // v1.2h: export const { a, b: c, ...rest } = x / export const [a, b] = y export every bound name.
  const patNames = (p: N | null): string[] => !p ? [] : p.type === "Identifier" ? [p.name] : p.type === "ObjectPattern" ? (p.properties as N[]).flatMap((pr) => patNames(pr.type === "RestElement" ? pr.argument : pr.value)) : p.type === "ArrayPattern" ? (p.elements as (N | null)[]).flatMap(patNames) : p.type === "AssignmentPattern" ? patNames(p.left) : p.type === "RestElement" ? patNames(p.argument) : [];
  const exportNames = (decl: N): string[] => decl.type === "VariableDeclaration" ? decl.declarations.flatMap((d: N) => patNames(d.id)) : decl.id ? [decl.id.name] : [];
  try {
    for (const st of ast.body as N[]) {
      if (st.type === "ImportDeclaration" && mode?.module) {
        if (st.importKind === "type") continue;
        const from = String(st.source.value);
        const v = `__m${body.length}`;
        body.push(`const ${v} = __require(${JSON.stringify(from)});`);
        for (const sp of st.specifiers as N[]) {
          if (sp.type === "ImportNamespaceSpecifier") body.push(`const ${sp.local.name} = ${v};`);
          else if (sp.type === "ImportDefaultSpecifier") body.push(`const ${sp.local.name} = ${v} && ${v}.__esModule === false ? ${v} : (${v} && "default" in ${v} ? ${v}.default : ${v});`);
          else body.push(`const ${sp.local.name} = ${v}[${JSON.stringify(sp.imported.name ?? sp.imported.value)}];`);
        }
        continue;
      }
      if (mode?.module && (st.type === "ExportAllDeclaration" || (st.type === "ExportNamedDeclaration" && st.source))) {
        const v = `__m${body.length}`;
        body.push(`const ${v} = __require(${JSON.stringify(String(st.source.value))});`);
        if (st.type === "ExportAllDeclaration") body.push(st.exported ? `__exports[${JSON.stringify(st.exported.name)}] = ${v};` : `for (const k in ${v}) if (k !== "default") __exports[k] = ${v}[k];`);
        else for (const sp of st.specifiers as N[]) body.push(`__exports[${JSON.stringify(sp.exported.name ?? sp.exported.value)}] = ${v}[${JSON.stringify(sp.local.name ?? sp.local.value)}];`);
        continue;
      }
      if (st.type === "ImportDeclaration") {
        const from = String(st.source.value);
        if (!ALLOWED.has(from)) return { ok: false, error: `Code components can import "react" (more packages come with integrations): "${from}" isn't available yet`, line: st.loc?.start.line };
        for (const s of st.specifiers as N[]) {
          if (s.type === "ImportDefaultSpecifier" || s.type === "ImportNamespaceSpecifier") body.push(`const ${s.local.name} = __R;`);
          else body.push(`const ${s.local.name} = __R[${JSON.stringify(s.imported.name ?? s.imported.value)}];`);
        }
        continue;
      }
      if (st.type === "ExportDefaultDeclaration") {
        hasDefault = true;
        const d = st.declaration as N;
        if ((d.type === "FunctionDeclaration" || d.type === "ClassDeclaration") && d.id) { body.push(emit(d)); body.push(`__exports.default = ${d.id.name};`); }
        else body.push(`__exports.default = (${emit(d)});`);
        if (d.type === "FunctionDeclaration" || d.type === "ArrowFunctionExpression" || d.type === "FunctionExpression") defaultFn = d;
        continue;
      }
      if (st.type === "ExportNamedDeclaration") {
        if (st.declaration) { body.push(emit(st.declaration)); for (const name of exportNames(st.declaration)) body.push(`__exports[${JSON.stringify(name)}] = ${name};`); }
        else for (const s of st.specifiers as N[]) body.push(`__exports[${JSON.stringify(s.exported.name ?? s.exported.value)}] = ${s.local.name};`);
        continue;
      }
      if (st.type === "ExportAllDeclaration") return { ok: false, error: "export * isn't supported in code components", line: st.loc?.start.line };
      body.push(emit(st));
    }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  if (!hasDefault && !mode?.module) return { ok: false, error: "Export your component as the default: export default function MyThing(props) { … }" };
  return { ok: true, code: `"use strict";\n${body.join("\n")}`, props: detectProps(defaultFn) };
}

/** Props from the default export's destructured parameter: ({ label = "Hi", count = 0, on = false }). */
function detectProps(fn: N | null): DetectedProp[] {
  const p = fn?.params?.[0] as N | undefined;
  if (!p || p.type !== "ObjectPattern") return [];
  const out: DetectedProp[] = [];
  for (const prop of p.properties as N[]) {
    if (prop.type !== "Property" || prop.key.type !== "Identifier" || prop.key.name === "children" || prop.key.name === "className") continue;
    const v = prop.value as N;
    const def = v.type === "AssignmentPattern" ? v.right as N : null;
    const lit = def?.type === "Literal" ? def.value : def?.type === "UnaryExpression" && def.operator === "-" && def.argument.type === "Literal" ? -Number(def.argument.value) : undefined;
    const type = typeof lit === "number" ? "number" : typeof lit === "boolean" ? "boolean" : "string";
    out.push({ key: prop.key.name, type, ...(lit !== undefined && lit !== null ? { default: lit } : {}) });
  }
  return out;
}

