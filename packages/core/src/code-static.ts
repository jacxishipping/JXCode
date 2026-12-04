/**
 * v2.6d imported code components, native in SwiftUI + Compose. Those apps can't run JavaScript, so Wren draws the
 * component ahead of time: the code runs once at export with a small React stand-in (hooks give their first value),
 * and the HTML it returns becomes html.element layers, which every phone compiler draws natively. Components that
 * react to taps or change over time (handlers, effects, timers, fetch) keep the web view: a picture would look right
 * but not work. React Native doesn't need this (v2.6c runs the code itself).
 */
import type { CodeComponent, Node, Project } from "./types.ts";
import { codeComponentsOf } from "./index.ts";
import { codePropValue } from "./code.ts";
import { compileJsx } from "./jsx.ts";
import { stripTypes } from "../../compiler-react/src/strip-types.ts";
import { htmlTreeToNodes, staticHtml, type HtmlTree } from "./html.ts";
import { planNativeCode } from "../../compiler-rn/src/native-code.ts";

const LIVE = /\b(on[A-Z]\w*)\s*=\s*\{|\b(useEffect|useLayoutEffect|useInsertionEffect|useSyncExternalStore|setInterval|setTimeout|requestAnimationFrame|fetch|EventSource|WebSocket)\b/;
const codeOnly = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.jsx", "/index.js", ".json"];
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
function norm(parts: string): string { const out: string[] = []; for (const seg of parts.split("/")) { if (!seg || seg === ".") continue; if (seg === "..") out.pop(); else out.push(seg); } return out.join("/"); }
/** Same scoping as the studio's CSS modules (code/jsx.ts scopedClass). */
export const scopedClassName = (path: string, cls: string) => `m_${path.split("/").pop()!.replace(/\.module\.\w+$/, "").replace(/[^A-Za-z0-9]/g, "_")}_${cls}`;

export interface StaticCodePlan { draw: Set<string>; web: { name: string; why: string }[]; native: Set<string> }

/** Which code components can be drawn ahead of time, and why the rest can't. */
export function planStaticCode(p: Project): StaticCodePlan {
  const rn = planNativeCode(p);
  const draw = new Set<string>(), web = [...rn.web];
  for (const c of codeComponentsOf(p)) {
    const nc = rn.native.get(c.id);
    if (!nc) continue;
    let why = "";
    for (const text of Object.values(nc.files)) { const m = LIVE.exec(codeOnly(text)); if (m) { why = m[1] ? `reacts to taps (${m[1]})` : `changes over time (${m[2]})`; break; } }
    if (why) web.push({ name: c.name, why: `${why}: SwiftUI + Compose keep it in a web view (React Native runs it natively)` });
    else draw.add(c.id);
  }
  return { draw, web, native: new Set(rn.native.keys()) };
}

type El = { $$el: true; type: unknown; props: Record<string, unknown> };
const isEl = (v: unknown): v is El => !!v && typeof v === "object" && (v as El).$$el === true;
interface Ctx { _wrenCtx: true; _default: unknown; Provider: unknown; Consumer: unknown }

/** The React a drawing needs: elements are plain objects, hooks answer with their first value. */
function makeReact(ctxStack: Map<unknown, unknown[]>) {
  const Fragment = Symbol.for("wren.fragment");
  let ids = 0;
  const flat = (c: unknown): unknown[] => (Array.isArray(c) ? c.flatMap(flat) : c === undefined || c === null || typeof c === "boolean" ? [] : [c]);
  class Component { props: unknown; state: unknown; constructor(props: unknown) { this.props = props; this.state = {}; } setState() {} forceUpdate() {} static isReactComponent = true }
  const R: Record<string, unknown> = {
    Fragment,
    createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): El {
      const pr: Record<string, unknown> = { ...(props ?? {}) };
      if (children.length) pr.children = children.length === 1 ? children[0] : children;
      const d = (type as { defaultProps?: Record<string, unknown> })?.defaultProps;
      if (d) for (const k in d) if (pr[k] === undefined) pr[k] = d[k];
      return { $$el: true, type, props: pr };
    },
    useState: (v: unknown) => [typeof v === "function" ? (v as () => unknown)() : v, () => {}],
    useReducer: (_r: unknown, v: unknown, init?: (x: unknown) => unknown) => [init ? init(v) : v, () => {}],
    useMemo: (f: () => unknown) => f(),
    useCallback: (f: unknown) => f,
    useRef: (v: unknown) => ({ current: v }),
    useEffect: () => {}, useLayoutEffect: () => {}, useInsertionEffect: () => {}, useImperativeHandle: () => {}, useDebugValue: () => {},
    useId: () => `w${++ids}`,
    useTransition: () => [false, (f: () => void) => f()],
    useDeferredValue: (v: unknown) => v,
    useSyncExternalStore: (_s: unknown, get: () => unknown) => get(),
    startTransition: (f: () => void) => f(),
    useContext: (c: Ctx) => { const st = ctxStack.get(c); return st && st.length ? st[st.length - 1] : c?._default; },
    createContext(d: unknown): Ctx { const c = { _wrenCtx: true, _default: d } as Ctx; c.Provider = { $$provider: c }; c.Consumer = { $$consumer: c }; return c; },
    forwardRef: (f: unknown) => ({ $$forward: f }),
    memo: (c: unknown) => c,
    lazy: () => () => null,
    Suspense: (pr: { children?: unknown }) => pr.children,
    StrictMode: (pr: { children?: unknown }) => pr.children,
    isValidElement: isEl,
    cloneElement: (e: El, pr?: Record<string, unknown>, ...ch: unknown[]) => ({ ...e, props: { ...e.props, ...(pr ?? {}), ...(ch.length ? { children: ch.length === 1 ? ch[0] : ch } : {}) } }),
    Children: {
      toArray: flat, count: (c: unknown) => flat(c).length, only: (c: unknown) => flat(c)[0],
      map: (c: unknown, f: (x: unknown, i: number) => unknown) => (c === undefined || c === null ? c : flat(c).map(f)),
      forEach: (c: unknown, f: (x: unknown, i: number) => void) => { flat(c).forEach(f); },
    },
    Component, PureComponent: Component,
  };
  R.default = R;
  return R;
}

const UNITLESS = new Set(["opacity", "zIndex", "fontWeight", "lineHeight", "flex", "flexGrow", "flexShrink", "order", "zoom", "aspectRatio", "gridRow", "gridColumn", "columnCount", "scale"]);
const kebab = (k: string) => (k.startsWith("--") ? k : k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/^ms-/, "-ms-"));
function styleText(s: Record<string, unknown>): string {
  return Object.entries(s).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== "").map(([k, v]) => `${kebab(k)}: ${typeof v === "number" && v !== 0 && !UNITLESS.has(k) ? `${v}px` : String(v)}`).join("; ");
}
const ATTR: Record<string, string> = { className: "class", htmlFor: "for", tabIndex: "tabindex", readOnly: "readonly", maxLength: "maxlength", colSpan: "colspan", rowSpan: "rowspan", srcSet: "srcset", crossOrigin: "crossorigin", autoComplete: "autocomplete", viewBox: "viewBox" };

/** Run the tree once and return it as HTML (tags, attributes, text). Throws when the code throws. */
export function drawElement(root: unknown, R: Record<string, unknown>, ctxStack: Map<unknown, unknown[]>): (HtmlTree | string)[] {
  let n = 0;
  const go = (v: unknown, depth: number): (HtmlTree | string)[] => {
    if (++n > 6000 || depth > 300) throw new Error("too big to draw ahead of time");
    if (v === null || v === undefined || typeof v === "boolean") return [];
    if (typeof v === "string" || typeof v === "number" || typeof v === "bigint") return [String(v)];
    if (Array.isArray(v)) return v.flatMap((x) => go(x, depth + 1));
    if (!isEl(v)) return [];
    const { type, props } = v;
    if (type === R.Fragment) return go(props.children, depth + 1);
    if (typeof type === "string") {
      const attrs: Record<string, string> = {};
      for (const [k, raw] of Object.entries(props)) {
        if (k === "children" || k === "key" || k === "ref" || raw === undefined || raw === null || raw === false || typeof raw === "function") continue;
        if (k === "style" && typeof raw === "object") { const t = styleText(raw as Record<string, unknown>); if (t) attrs.style = t; continue; }
        if (k === "dangerouslySetInnerHTML") continue;
        const name = ATTR[k] ?? (/^(aria|data)[A-Z]/.test(k) ? kebab(k) : k);
        attrs[name] = raw === true ? "" : String(raw);
      }
      return [{ tag: type.toLowerCase() === type ? type : type, attrs, children: go(props.children, depth + 1) }];
    }
    const t = type as Record<string, unknown> & ((p: unknown, r?: unknown) => unknown);
    if (t && typeof (t as unknown) === "object") {
      if (t.$$provider) { const c = t.$$provider; const st = ctxStack.get(c) ?? []; st.push(props.value); ctxStack.set(c, st); try { return go(props.children, depth + 1); } finally { st.pop(); } }
      if (t.$$consumer) { const c = t.$$consumer as Ctx; const st = ctxStack.get(c); const val = st && st.length ? st[st.length - 1] : c._default; return go(typeof props.children === "function" ? (props.children as (x: unknown) => unknown)(val) : null, depth + 1); }
      if (typeof t.$$forward === "function") return go((t.$$forward as (p: unknown, r: unknown) => unknown)(props, null), depth + 1);
      return [];
    }
    if (typeof t === "function") {
      const proto = (t as { prototype?: { render?: () => unknown } }).prototype;
      if (proto && typeof proto.render === "function") { const inst = new (t as unknown as new (p: unknown) => { render: () => unknown; props: unknown })(props); inst.props = props; return go(inst.render(), depth + 1); }
      return go(t(props), depth + 1);
    }
    return [];
  };
  return go(root, 0);
}

const shims: Record<string, unknown> = {};
const cx = (...a: unknown[]): string => a.flatMap((x) => (!x ? [] : typeof x === "string" || typeof x === "number" ? [String(x)] : Array.isArray(x) ? [cx(...x)] : typeof x === "object" ? Object.entries(x as Record<string, unknown>).filter(([, v]) => v).map(([k]) => k) : [])).filter(Boolean).join(" ");
shims.clsx = Object.assign(cx, { default: cx, clsx: cx });
shims.classnames = Object.assign(cx, { default: cx });

/** The component's default (or named) export, loaded with the stand-in React. */
function loadComponent(p: Project, c: CodeComponent, R: Record<string, unknown>): unknown {
  const files = p.codeFiles ?? {};
  if (!c.module) {
    let r = compileJsx(c.source);
    if (!r.ok) { const again = compileJsx(stripTypes(c.source, { jsx: true })); if (again.ok) r = again; }
    if (!r.ok) throw new Error(r.error);
    const ex: Record<string, unknown> = {};
    new Function("__R", "__exports", r.code)(R, ex);
    return ex.default;
  }
  const textOf = (path: string) => (path === c.module && c.source ? c.source : files[path]);
  const cache = new Map<string, Record<string, unknown>>();
  const load = (path: string): Record<string, unknown> => {
    const hit = cache.get(path);
    if (hit) return hit;
    const text = textOf(path);
    if (text === undefined) throw new Error(`imports ${path}, which didn't come along`);
    const ex: Record<string, unknown> = {};
    cache.set(path, ex);
    if (path.endsWith(".json")) { ex.default = JSON.parse(text); return ex; }
    const js = /\.(tsx?|mts|cts)$/.test(path) ? stripTypes(text, { jsx: path.endsWith("x") }) : text;
    const r = compileJsx(js, { module: true });
    if (!r.ok) throw new Error(`${path}: ${r.error}`);
    const req = (spec: string): unknown => {
      if (spec === "react" || spec.startsWith("react/")) return R;
      if (shims[spec]) return shims[spec];
      let base: string | null = null;
      if (spec.startsWith(".")) base = norm(`${dirOf(path)}/${spec}`);
      else if (spec.startsWith("@/") || spec.startsWith("~/")) base = norm(`src/${spec.slice(2)}`);
      if (base === null) throw new Error(`uses ${spec}`);
      if (/\.module\.(css|scss|sass|less)$/.test(base)) {
        const map: Record<string, string> = {};
        for (const m of String(files[base] ?? "").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(-?[_A-Za-z][\w-]*)/g)) { const k = m[1]!; map[k] = map[k.replace(/-([a-z])/g, (_x, l: string) => l.toUpperCase())] = scopedClassName(base, k); }
        return { default: map, ...map };
      }
      if (/\.(css|scss|sass|less|styl)$/.test(base)) return {};
      if (/\.(png|jpe?g|gif|webp|avif|svg|ico)$/.test(base)) return { default: base };
      const hitPath = EXTS.map((e) => base + e).find((f) => textOf(f) !== undefined);
      if (!hitPath) throw new Error(`imports ${spec}, which didn't come along`);
      return load(hitPath);
    };
    new Function("__R", "__exports", "__require", r.code)(R, ex, req);
    return ex;
  };
  const ex = load(c.module);
  return ex[c.exportName ?? "default"];
}

/** One drawing of a code component with these values, as HTML; a string says why it couldn't be drawn. */
export function drawCodeComponent(p: Project, c: CodeComponent, values: Record<string, unknown> = {}): (HtmlTree | string)[] | string {
  try {
    const ctxStack = new Map<unknown, unknown[]>();
    const R = makeReact(ctxStack);
    const Comp = loadComponent(p, c, R);
    if (!Comp) return "has no component to draw";
    const props: Record<string, unknown> = {};
    for (const prop of c.props) { const v = codePropValue(prop, values); if (v !== undefined && v !== null) props[prop.key] = v; }
    const tree = drawElement((R.createElement as (...a: unknown[]) => El)(Comp, props), R, ctxStack);
    if (!tree.length) return "draws nothing";
    return tree;
  } catch (e) {
    return `couldn't be drawn ahead of time (${String((e as Error)?.message ?? e).slice(0, 120)})`;
  }
}

/** Code component layers the phone can draw become html.element layers; the rest stay (web view). */
/** opts.engine: the target runs React-only code itself (iOS / Android code engine), so only other reasons are noted. */
export function withNativeCode(p: Project, note?: (what: string, why: string) => void, opts: { engine?: boolean } = {}): Project {
  if (!codeComponentsOf(p).length) return p;
  const used = new Set<string>();
  const scan = (n: Node) => { if (n.type === "code.component") used.add(String(n.props.component)); n.children?.forEach(scan); };
  p.pages.forEach((pg) => scan(pg.root)); p.components?.forEach((c) => scan(c.root));
  if (!used.size) return p;
  const plan = planStaticCode(p);
  const nameUsed = new Set(codeComponentsOf(p).filter((c) => used.has(c.id)).map((c) => c.name));
  const runs = opts.engine ? new Set(codeComponentsOf(p).filter((c) => plan.native.has(c.id)).map((c) => c.name)) : new Set<string>();
  for (const w of plan.web) if (nameUsed.has(w.name) && !runs.has(w.name)) note?.(w.name, w.why);
  if (!plan.draw.size) return p;
  const byId = new Map(codeComponentsOf(p).map((c) => [c.id, c] as const));
  const failed = new Set<string>();
  let changed = false;
  const walk = (n: Node): Node => {
    if (n.type === "code.component" && plan.draw.has(String(n.props.component))) {
      const c = byId.get(String(n.props.component))!;
      // Props filled from data at run time (collection items, variables) can't be drawn ahead of time.
      if (n.bind && Object.keys(n.bind).length) { if (!failed.has(`${c.id}:bind`)) { failed.add(`${c.id}:bind`); note?.(c.name, "gets its props from data at run time, so that copy keeps the web view"); } return n; }
      const tree = drawCodeComponent(p, c, (n.props.values ?? {}) as Record<string, unknown>);
      if (typeof tree === "string") { if (!failed.has(c.id) && !runs.has(c.name)) { failed.add(c.id); note?.(c.name, tree); } return n; }
      // Same safety rules as plain HTML blocks (no scripts, frames, forms, handlers): round-trip through them.
      const safe = staticHtml(serialize(tree));
      if (!safe) { if (!failed.has(c.id) && !runs.has(c.name)) { failed.add(c.id); note?.(c.name, "draws parts phones can only show in a web view (frames, media or forms)"); } return n; }
      let k = 0;
      const { nodes } = htmlTreeToNodes(safe, (type, props, children) => ({ id: `${n.id}-c${++k}`, type, props, ...(children ? { children } : {}) }) as Node);
      if (!nodes.length) return n;
      changed = true;
      const { component: _c, values: _v, height: _h, ...rest } = n.props;
      return { ...n, type: "html.element", props: { ...rest, tag: "div", attrs: { "data-wren": "code", "data-code": c.name }, text: "" }, children: nodes };
    }
    return n.children ? { ...n, children: n.children.map(walk) } : n;
  };
  const out = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: walk(pg.root) })), ...(p.components ? { components: p.components.map((c) => ({ ...c, root: walk(c.root) })) } : {}) };
  return changed ? out : p;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
export function serialize(t: (HtmlTree | string)[]): string {
  return t.map((x) => (typeof x === "string" ? esc(x) : `<${x.tag}${Object.entries(x.attrs).map(([k, v]) => ` ${k}="${esc(v).replace(/"/g, "&quot;")}"`).join("")}>${VOID.test(x.tag) ? "" : `${serialize(x.children)}</${x.tag}>`}`)).join("");
}
