import { classDecls, parseCss, printCss, type CssRule } from "./css.ts";
import { dropAttr, getAttr, parseJsx, printJsx, setAttr, strVal, walk, type JAttr, type JEl, type JNode } from "./jsxtree.ts";

/**
 * v2.5h round two: the same section the way people write it with component libraries: styled-components,
 * MUI (sx), Chakra (style props), shadcn/ui (Tailwind + Button/Card/Input/Label/Badge/Select, lucide icons).
 * The layers (the answer) don't change; only how the React says it does.
 */
export type LibStyle = "styled" | "mui" | "chakra" | "shadcn";
export const LIB_STYLES: LibStyle[] = ["styled", "mui", "chakra", "shadcn"];
interface CodeIn { jsx: string; css: string; appCss: string; themeCss: string }
type Rng = () => number;
type Decls = Map<string, string>;
interface Extra { media?: string; sel: string; decls: [string, string][] }

const camel = (p: string) => (p.startsWith("--") ? p : p.replace(/^-webkit-/, "Webkit-").replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()));
const pascal = (s: string) => s.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
const IDENT = /^[A-Za-z_$][\w$]*$/;
/** A JS object literal the way people type it: bare keys, double-quoted strings. */
function objLit(o: Record<string, unknown>, ind = ""): string {
  const parts = Object.entries(o).map(([k, v]) => `${IDENT.test(k) ? k : JSON.stringify(k)}: ${v && typeof v === "object" ? objLit(v as Record<string, unknown>, ind) : JSON.stringify(v)}`);
  return `{ ${parts.join(", ")} }`;
}
const BTN_CLS = /^btn(--[\w-]+)?$/;

/** Per element: the CSS it ends up with (framework classes, then its own), and its hover / media / child rules. */
function styleIndex(code: CodeIn) {
  const app = classDecls(parseCss(code.appCss));
  const rules = parseCss(code.css);
  const base = new Map<string, [string, string][]>(), extras = new Map<string, Extra[]>(), global: CssRule[] = [];
  for (const r of rules) {
    const m = /^\.(n-[\w-]+)(.*)$/.exec(r.selector);
    if (m && !r.raw && !m[2] && !r.media) { base.set(m[1]!, [...(base.get(m[1]!) ?? []), ...r.decls]); continue; }
    if (m && !r.raw && !/\.n-/.test(m[2]!) && !m[2]!.includes(",")) { extras.set(m[1]!, [...(extras.get(m[1]!) ?? []), { media: r.media, sel: `&${m[2]}`, decls: r.decls }]); continue; }
    global.push(r);
  }
  const keep = new Set(global.flatMap((r) => [...r.selector.matchAll(/\.(n-[\w-]+)/g)].map((x) => x[1]!)));
  return { app, base, extras, global, keep };
}
type Index = ReturnType<typeof styleIndex>;
function declsFor(classes: string[], ix: Index, skipFramework: (c: string) => boolean): Decls {
  const d: Decls = new Map();
  for (const c of classes) if (!/^n-/.test(c) && ix.app.has(c) && !skipFramework(c)) for (const [k, v] of ix.app.get(c)!) d.set(k, v);
  for (const c of classes) for (const [k, v] of ix.base.get(c) ?? []) { d.delete(k); d.set(k, v); }
  return d;
}
const toObj = (d: Iterable<[string, string]>) => Object.fromEntries([...d].map(([k, v]) => [camel(k), v]));
function nested(ex: Extra[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const e of ex) {
    const inner = toObj(e.decls);
    if (e.media) { const m = (o[e.media] ??= {}) as Record<string, unknown>; if (e.sel === "&") Object.assign(m, inner); else m[e.sel] = { ...(m[e.sel] as object), ...inner }; }
    else o[e.sel] = { ...(o[e.sel] as object), ...inner };
  }
  return o;
}
const cssBlock = (d: Iterable<[string, string]>, ind: string) => [...d].map(([k, v]) => `${ind}${k}: ${v};`).join("\n");

/** Wren's <Icon name="arrow-right" size={18} stroke={2} …/> → lucide-react's <ArrowRight size={18} strokeWidth={2} />. */
function lucide(e: JEl, used: Set<string>) {
  if (e.name !== "Icon") return;
  const name = strVal(getAttr(e, "name"));
  if (!name || !/^[a-z0-9-]+$/.test(name)) return;
  e.name = pascal(name); used.add(e.name);
  const stroke = getAttr(e, "stroke");
  dropAttr(e, "name", "stroke");
  if (stroke) setAttr(e, "strokeWidth", stroke.raw);
}
const isText = (t: string) => /^(p|span|h[1-6]|li|strong|em|small|label|blockquote|figcaption|summary|td|th)$/.test(t);
const classesOf = (e: JEl) => (strVal(getAttr(e, "className")) ?? "").split(/\s+/).filter(Boolean);
function variantOf(cls: string[]): { variant: string; size: string } {
  const mods = cls.filter((c) => c.startsWith("btn--")).map((c) => c.slice(5));
  return { variant: mods.find((m) => /primary|secondary|ghost|outline|link|soft|dark|light/.test(m)) ?? "primary", size: mods.find((m) => /^(sm|md|lg|xl)$/.test(m)) ?? "md" };
}
/** Keeps only the classes a leftover global rule still needs (renamed), or drops className. */
function keepClasses(e: JEl, cls: string[], ix: Index, rn: (c: string) => string) {
  const k = cls.filter((c) => ix.keep.has(c)).map(rn);
  if (k.length) setAttr(e, "className", JSON.stringify(k.join(" "))); else dropAttr(e, "className");
}
function renamer(prefix: string) {
  const seen = new Map<string, number>(), map = new Map<string, string>();
  return (cls: string) => {
    if (!/^n-/.test(cls)) return cls;
    const hit = map.get(cls); if (hit) return hit;
    const kind = cls.slice(2).split("_")[0]!.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const n = (seen.get(kind) ?? 0) + 1; seen.set(kind, n);
    const name = `${prefix}-${kind}${n > 1 ? `-${n}` : ""}`;
    map.set(cls, name); return name;
  };
}
const WORDS = ["hero", "intro", "promo", "feature", "pricing", "about", "cta", "story", "team", "faq", "footer", "header", "showcase", "gallery"];
const pick = <T,>(r: Rng, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
function styleAttrObj(e: JEl): Record<string, unknown> {
  const a = getAttr(e, "style");
  if (!a?.raw) return {};
  try { return JSON.parse(a.raw.slice(1, -1)) as Record<string, unknown>; } catch { return {}; }
}
const jsonArr = (a: JAttr | undefined): string[] | null => { if (!a?.raw?.startsWith("{")) return null; try { const v = JSON.parse(a.raw.slice(1, -1)); return Array.isArray(v) ? v.map(String) : null; } catch { return null; } };
const el = (name: string, attrs: JAttr[], children: JNode[] = [], self = false): JEl => ({ kind: "el", name, attrs, children, self });
const txt = (raw: string): JNode => ({ kind: "text", raw });

// ---------------------------------------------------------------- styled-components
function styled(code: CodeIn, rng: Rng): { jsx: string; css: string; imports: string[]; defs: string } {
  const ix = styleIndex(code);
  const tree = parseJsx(code.jsx);
  const prefix = pascal(pick(rng, WORDS));
  const rn = renamer(prefix.toLowerCase());
  const used = new Set<string>(), names = new Map<string, number>(), defs: string[] = [], icons = new Set<string>();
  const iconize = rng() < 0.6;
  walk(tree, (e) => {
    if (iconize) lucide(e, icons);
    const cls = classesOf(e);
    if (!cls.length) return;
    const d = declsFor(cls, ix, () => false);
    for (const [k, v] of Object.entries(styleAttrObj(e))) d.set(k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), String(v));
    const ex = cls.flatMap((c) => ix.extras.get(c) ?? []);
    if (!d.size && !ex.length) { keepClasses(e, cls, ix, rn); return; }
    const own = cls.find((c) => c.startsWith("n-"));
    const kind = own ? pascal(own.slice(2).split("_")[0]!) : pascal(e.name);
    const n = (names.get(kind) ?? 0) + 1; names.set(kind, n);
    const comp = `${prefix}${kind}${n > 1 ? n : ""}`;
    const body: string[] = [cssBlock(d, "  ")];
    for (const x of ex) {
      const inner = cssBlock(x.decls, x.media ? "      " : "    ");
      if (x.media) body.push(x.sel === "&" ? `  ${x.media} {\n${inner.replace(/^ {2}/gm, "")}\n  }` : `  ${x.media} {\n    ${x.sel} {\n${inner}\n    }\n  }`);
      else body.push(`  ${x.sel} {\n${inner}\n  }`);
    }
    const target = /^[a-z]/.test(e.name) ? `styled.${e.name}` : `styled(${e.name})`;
    defs.push(`const ${comp} = ${target}\`\n${body.filter(Boolean).join("\n")}\n\`;`);
    used.add(comp);
    e.name = comp;
    dropAttr(e, "style");
    keepClasses(e, cls, ix, rn);
  });
  const css = printCss(ix.global.map((r) => ({ ...r, selector: r.selector.replace(/\.(n-[\w-]+)/g, (_, c: string) => `.${rn(c)}`) })), true);
  const imports = ['import styled from "styled-components";'];
  if (icons.size) imports.push(`import { ${[...icons].sort().join(", ")} } from "lucide-react";`);
  return { jsx: printJsx(tree), css, imports, defs: defs.join("\n\n") };
}

// ---------------------------------------------------------------- MUI
function mui(code: CodeIn, rng: Rng): { jsx: string; css: string; imports: string[] } {
  const ix = styleIndex(code);
  const tree = parseJsx(code.jsx);
  const rn = renamer(pick(rng, WORDS));
  const used = new Set<string>(), icons = new Set<string>();
  const iconize = rng() < 0.5, stacks = rng() < 0.5;
  const fix = (e: JEl, parent: JEl | null) => {
    void parent;
    if (iconize) lucide(e, icons);
    const cls = classesOf(e);
    const btn = cls.includes("btn");
    const d = declsFor(cls, ix, (c) => btn && BTN_CLS.test(c));
    const sx: Record<string, unknown> = { ...toObj(d), ...styleAttrObj(e), ...nested(cls.flatMap((c) => ix.extras.get(c) ?? [])) };
    const tag = e.name;
    if (tag === "TextField") {
      used.add("TextField"); setAttr(e, "fullWidth", undefined);
      const rows = getAttr(e, "rows"); if (rows) { setAttr(e, "multiline", undefined); }
    } else if (tag === "SelectField") {
      const opts = jsonArr(getAttr(e, "options"));
      e.name = "TextField"; used.add("TextField"); setAttr(e, "select", undefined, true); setAttr(e, "fullWidth", undefined);
      if (opts) {
        dropAttr(e, "options"); e.self = false; used.add("MenuItem");
        e.children = opts.flatMap((o) => [txt("\n"), el("MenuItem", [{ name: "value", raw: JSON.stringify(o) }], [txt(o)])]).concat(txt("\n"));
      }
    } else if (btn || tag === "button") {
      const { variant, size } = variantOf(cls);
      e.name = "Button"; used.add("Button");
      setAttr(e, "variant", JSON.stringify(/outline/.test(variant) ? "outlined" : /ghost|link/.test(variant) ? "text" : "contained"), true);
      if (/secondary/.test(variant)) setAttr(e, "color", '"secondary"');
      if (size !== "md") setAttr(e, "size", JSON.stringify(size === "sm" ? "small" : "large"));
      if (tag === "Link" || tag === "a") setAttr(e, "component", tag === "Link" ? "{RouterLink}" : '"a"');
      dropAttr(e, "type");
    } else if (/^h[1-6]$/.test(tag)) { e.name = "Typography"; used.add("Typography"); setAttr(e, "variant", JSON.stringify(tag), true); }
    else if (tag === "p") { e.name = "Typography"; used.add("Typography"); setAttr(e, "variant", JSON.stringify(cls.some((c) => /--(sm|xs)$/.test(c)) ? "body2" : "body1"), true); }
    else if (tag === "Link" || tag === "a") { const router = tag === "Link"; e.name = "Link"; used.add("Link"); if (router) setAttr(e, "component", "{RouterLink}", true); }
    else if (tag === "img") { e.name = "Box"; used.add("Box"); setAttr(e, "component", '"img"', true); }
    else if (/^(div|section|figure|ul|ol|li|header|footer|nav|main|article|aside|span|blockquote|details|summary)$/.test(tag) && (Object.keys(sx).length || tag !== "span")) {
      const flex = sx.display === "flex";
      if (stacks && flex && tag === "div") {
        e.name = "Stack"; used.add("Stack");
        const dir = sx.flexDirection === "column" ? "column" : "row";
        if (dir !== "column") setAttr(e, "direction", '"row"', true);
        delete sx.display; delete sx.flexDirection;
        if (typeof sx.gap === "string") { setAttr(e, "spacing", JSON.stringify(sx.gap)); delete sx.gap; }
      } else {
        e.name = "Box"; used.add("Box");
        if (tag !== "div") setAttr(e, "component", JSON.stringify(tag), true);
      }
    } else if (!Object.keys(sx).length) { keepClasses(e, cls, ix, rn); return; }
    dropAttr(e, "style");
    if (Object.keys(sx).length) setAttr(e, "sx", `{${objLit(sx)}}`);
    keepClasses(e, cls, ix, rn);
  };
  walk(tree, fix);
  const imports = [`import { ${[...used].sort().join(", ")} } from "@mui/material";`];
  if (/component=\{RouterLink\}/.test(printJsx(tree))) imports.push('import { Link as RouterLink } from "react-router-dom";');
  if (icons.size) imports.push(`import { ${[...icons].sort().join(", ")} } from "lucide-react";`);
  const css = printCss(ix.global.map((r) => ({ ...r, selector: r.selector.replace(/\.(n-[\w-]+)/g, (_, c: string) => `.${rn(c)}`) })), true);
  return { jsx: printJsx(tree), css, imports };
}

// ---------------------------------------------------------------- Chakra
const SHORT: Record<string, string> = { paddingLeft: "pl", paddingRight: "pr", paddingTop: "pt", paddingBottom: "pb", padding: "p", marginLeft: "ml", marginRight: "mr", marginTop: "mt", marginBottom: "mb", margin: "m", background: "bg", backgroundColor: "bg", width: "w", height: "h", maxWidth: "maxW", minHeight: "minH", borderRadius: "rounded" };
function chakra(code: CodeIn, rng: Rng): { jsx: string; css: string; imports: string[] } {
  const ix = styleIndex(code);
  const tree = parseJsx(code.jsx);
  const rn = renamer(pick(rng, WORDS));
  const used = new Set<string>(), icons = new Set<string>();
  const short = rng() < 0.6, iconize = rng() < 0.6;
  const props = (e: JEl, o: Record<string, unknown>) => {
    for (const [k0, v] of Object.entries(o)) {
      if (v && typeof v === "object") continue;
      const k = short && SHORT[k0] ? SHORT[k0]! : k0;
      if (!IDENT.test(k)) continue;
      setAttr(e, k, typeof v === "string" && !/["\n]/.test(v) ? JSON.stringify(v) : `{${JSON.stringify(v)}}`);
    }
  };
  walk(tree, (e) => {
    if (iconize) lucide(e, icons);
    const cls = classesOf(e);
    const btn = cls.includes("btn");
    const d = declsFor(cls, ix, (c) => btn && BTN_CLS.test(c));
    const o: Record<string, unknown> = { ...toObj(d), ...styleAttrObj(e) };
    const ex = nested(cls.flatMap((c) => ix.extras.get(c) ?? []));
    const tag = e.name;
    if (tag === "TextField" || tag === "SelectField") {
      const label = strVal(getAttr(e, "label")) ?? "", req = !!getAttr(e, "required");
      const opts = tag === "SelectField" ? jsonArr(getAttr(e, "options")) : null;
      const field = tag === "SelectField" ? "Select" : getAttr(e, "rows") ? "Textarea" : "Input";
      const inner = el(field, e.attrs.filter((a) => !["label", "required", "options", "className"].includes(a.name)), opts ? opts.flatMap((x) => [txt("\n"), el("option", [{ name: "value", raw: JSON.stringify(x) }], [txt(x)])]).concat(txt("\n")) : [], !opts);
      used.add("FormControl"); used.add("FormLabel"); used.add(field);
      e.name = "FormControl"; e.self = false;
      e.attrs = req ? [{ name: "isRequired" }] : [];
      e.children = [txt("\n"), el("FormLabel", [], [txt(label)]), txt("\n"), inner, txt("\n")];
      return;
    }
    if (btn || tag === "button") {
      const { variant, size } = variantOf(cls);
      if (tag === "Link") { setAttr(e, "as", "{RouterLink}", true); }
      e.name = "Button"; used.add("Button");
      setAttr(e, "variant", JSON.stringify(/outline/.test(variant) ? "outline" : /ghost/.test(variant) ? "ghost" : /link/.test(variant) ? "link" : "solid"), true);
      if (/secondary/.test(variant)) setAttr(e, "colorScheme", '"gray"');
      if (size !== "md") setAttr(e, "size", JSON.stringify(size));
      dropAttr(e, "type");
    } else if (/^h[1-6]$/.test(tag)) { e.name = "Heading"; used.add("Heading"); setAttr(e, "as", JSON.stringify(tag), true); }
    else if (tag === "p") { e.name = "Text"; used.add("Text"); }
    else if (tag === "span" && Object.keys(o).length) { e.name = "Text"; used.add("Text"); setAttr(e, "as", '"span"', true); }
    else if (tag === "Link" || tag === "a") { const router = tag === "Link"; e.name = "Link"; used.add("Link"); if (router) setAttr(e, "as", "{RouterLink}", true); }
    else if (tag === "img") { e.name = "Image"; used.add("Image"); }
    else if (/^(div|section|figure|ul|ol|li|header|footer|nav|main|article|aside|blockquote)$/.test(tag)) {
      if (o.display === "flex" && tag === "div") { e.name = "Flex"; used.add("Flex"); delete o.display; if (o.flexDirection) { setAttr(e, "direction", JSON.stringify(o.flexDirection), true); delete o.flexDirection; } }
      else { e.name = "Box"; used.add("Box"); if (tag !== "div") setAttr(e, "as", JSON.stringify(tag), true); }
    } else if (!Object.keys(o).length && !Object.keys(ex).length) { keepClasses(e, cls, ix, rn); return; }
    dropAttr(e, "style");
    props(e, o);
    const hover = ex["&:hover"] as Record<string, unknown> | undefined;
    if (hover) { setAttr(e, "_hover", `{${objLit(hover)}}`); delete ex["&:hover"]; }
    if (Object.keys(ex).length) setAttr(e, "sx", `{${objLit(ex)}}`);
    keepClasses(e, cls, ix, rn);
  });
  const imports = [`import { ${[...used].sort().join(", ")} } from "@chakra-ui/react";`];
  if (/as=\{RouterLink\}/.test(printJsx(tree))) imports.push('import { Link as RouterLink } from "react-router-dom";');
  if (icons.size) imports.push(`import { ${[...icons].sort().join(", ")} } from "lucide-react";`);
  const css = printCss(ix.global.map((r) => ({ ...r, selector: r.selector.replace(/\.(n-[\w-]+)/g, (_, c: string) => `.${rn(c)}`) })), true);
  return { jsx: printJsx(tree), css, imports };
}

// ---------------------------------------------------------------- shadcn/ui (Tailwind underneath)
/** Rewrites the tree into shadcn components first; the caller then turns className lists into Tailwind. */
export function shadcnTree(jsx: string, rng: Rng): { jsx: string; imports: string[] } {
  const tree = parseJsx(jsx);
  const ui = new Map<string, Set<string>>(), icons = new Set<string>();
  const need = (file: string, ...names: string[]) => { const s = ui.get(file) ?? new Set(); names.forEach((n) => s.add(n)); ui.set(file, s); };
  const strip = (e: JEl, re: RegExp) => { const c = classesOf(e).filter((x) => !re.test(x)); if (c.length) setAttr(e, "className", JSON.stringify(c.join(" "))); else dropAttr(e, "className"); };
  walk(tree, (e) => {
    lucide(e, icons);
    const cls = classesOf(e);
    if (cls.includes("btn") || e.name === "button") {
      const { variant, size } = variantOf(cls);
      if (e.name === "Link" || e.name === "a") { // <Button asChild><Link …/></Button>
        const inner: JEl = { ...e, attrs: e.attrs.filter((a) => a.name !== "className") };
        e.children = [inner]; e.name = "Button"; e.attrs = e.attrs.filter((a) => a.name === "className"); setAttr(e, "asChild", undefined, true);
      } else { e.name = "Button"; dropAttr(e, "type"); }
      need("button", "Button");
      const v = /outline/.test(variant) ? "outline" : /ghost/.test(variant) ? "ghost" : /link/.test(variant) ? "link" : /secondary/.test(variant) ? "secondary" : "";
      if (v) setAttr(e, "variant", JSON.stringify(v));
      if (size !== "md") setAttr(e, "size", JSON.stringify(size === "xl" ? "lg" : size));
      strip(e, BTN_CLS);
    } else if (cls.includes("l-card") && rng() < 0.8) { e.name = "Card"; need("card", "Card"); strip(e, /^l-card$/); }
    else if (cls.includes("el-badge")) { e.name = "Badge"; need("badge", "Badge"); setAttr(e, "variant", '"secondary"'); strip(e, /^el-badge/); }
    else if (e.name === "TextField") {
      const name = strVal(getAttr(e, "name")) ?? "field", label = strVal(getAttr(e, "label")) ?? "";
      const area = !!getAttr(e, "rows"), field = area ? "Textarea" : "Input";
      need(area ? "textarea" : "input", field); need("label", "Label");
      const input = el(field, [{ name: "id", raw: JSON.stringify(name) }, ...e.attrs.filter((a) => !["label", "className"].includes(a.name))], [], true);
      const cn = getAttr(e, "className");
      e.name = "div"; e.self = false; e.attrs = cn ? [cn] : []; setAttr(e, "data-field", undefined);
      e.children = [txt("\n"), el("Label", [{ name: "htmlFor", raw: JSON.stringify(name) }], [txt(label)]), txt("\n"), input, txt("\n")];
    } else if (e.name === "SelectField") {
      const name = strVal(getAttr(e, "name")) ?? "field", label = strVal(getAttr(e, "label")) ?? "", opts = jsonArr(getAttr(e, "options")) ?? [];
      need("select", "Select", "SelectContent", "SelectItem", "SelectTrigger", "SelectValue"); need("label", "Label");
      const items = opts.flatMap((o) => [txt("\n"), el("SelectItem", [{ name: "value", raw: JSON.stringify(o) }], [txt(o)])]).concat(txt("\n"));
      const sel = el("Select", [{ name: "name", raw: JSON.stringify(name) }, ...(getAttr(e, "required") ? [{ name: "required" }] : [])], [txt("\n"), el("SelectTrigger", [{ name: "id", raw: JSON.stringify(name) }], [el("SelectValue", [{ name: "placeholder", raw: JSON.stringify(strVal(getAttr(e, "placeholder")) ?? "Choose…") }], [], true)]), txt("\n"), el("SelectContent", [], items), txt("\n")]);
      const cn = getAttr(e, "className");
      e.name = "div"; e.self = false; e.attrs = cn ? [cn] : []; setAttr(e, "data-field", undefined);
      e.children = [txt("\n"), el("Label", [{ name: "htmlFor", raw: JSON.stringify(name) }], [txt(label)]), txt("\n"), sel, txt("\n")];
    }
  });
  const imports = [...ui].map(([f, s]) => `import { ${[...s].sort().join(", ")} } from "@/components/ui/${f}";`);
  if (icons.size) imports.push(`import { ${[...icons].sort().join(", ")} } from "lucide-react";`);
  if (/<Link /.test(printJsx(tree))) imports.push('import { Link } from "react-router-dom";');
  return { jsx: printJsx(tree), imports };
}

export interface LibOut { jsx: string; css: string; imports: string[]; defs?: string }
export function libStyle(code: CodeIn, style: LibStyle, rng: Rng, tailwind: (c: CodeIn) => { jsx: string; css: string }): LibOut {
  if (style === "styled") return styled(code, rng);
  if (style === "mui") return mui(code, rng);
  if (style === "chakra") return chakra(code, rng);
  const s = shadcnTree(code.jsx, rng);
  const t = tailwind({ ...code, jsx: s.jsx });
  return { jsx: t.jsx, css: t.css, imports: s.imports };
}

// ---------------------------------------------------------------- whole files
const HOOKS = [
  "  const [open, setOpen] = useState(false);",
  "  const [email, setEmail] = useState(\"\");",
  "  const [active, setActive] = useState(0);",
  "  const navigate = useNavigate();",
];
/** Wrap a snippet the way it sits in a real file: imports, (styled defs), a named component, maybe some hooks. */
export function asFile(jsx: string, imports: string[], rng: Rng, name: string, defs = ""): string {
  const hooks = rng() < 0.35 ? HOOKS.filter(() => rng() < 0.4) : [];
  const react = hooks.some((h) => h.includes("useState")) ? ['import { useState } from "react";'] : [];
  const nav = hooks.some((h) => h.includes("useNavigate")) ? ['import { useNavigate } from "react-router-dom";'] : [];
  const body = jsx.split("\n").map((l) => (l ? `    ${l}` : l)).join("\n");
  const multi = parseJsx(jsx).filter((n) => n.kind === "el").length > 1;
  const ret = multi ? `    <>\n${body.replace(/^/gm, "  ")}\n    </>` : body;
  const fn = rng() < 0.5 ? `export default function ${name}() {` : `export function ${name}() {`;
  return [...react, ...nav, ...imports].join("\n") + "\n\n" + (defs ? `${defs}\n\n` : "") + `${fn}\n${hooks.length ? `${hooks.join("\n")}\n\n` : ""}  return (\n${ret}\n  );\n}\n`;
}
