/**
 * v1.2g: stand-ins for the libraries imported apps use most, so their original code runs in the studio (canvas code
 * components, the import check). The exported app keeps the real packages (npm install). Covered:
 * lucide-react + react-icons (Wren's Lucide set; react-icons names matched to it), styled-components + @emotion/styled
 * + @emotion/react (real CSS classes injected into the page), framer-motion / motion (initial → animate as CSS
 * transitions, motion props dropped), @tanstack/react-query + swr (fetching with a shared cache), zustand (stores).
 */
import { ICON_PATHS } from "../../../../packages/core/src/icons.ts";

type R = typeof import("react");
type P = Record<string, unknown>;

/* ---------------------------------------------------------------- icons */
export const kebab = (n: string) => n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Za-z])(\d)/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();
/** Lucide's component name → Wren's icon (ArrowRight / ArrowRightIcon / LucideArrowRight → arrow-right). */
export function lucideName(name: string): string | null {
  const base = name.replace(/^Lucide/, "").replace(/Icon$/, "");
  const k = kebab(base);
  const alias: Record<string, string> = { "bar-chart": "bar-chart-3", "edit": "pencil", "home": "house", "more-horizontal": "ellipsis", "more-vertical": "ellipsis-vertical", "x-circle": "circle-x", "check-circle": "circle-check", "alert-circle": "circle-alert", "alert-triangle": "triangle-alert", "help-circle": "circle-help", "plus-circle": "circle-plus", "play-circle": "circle-play", "user-circle": "circle-user" };
  for (const c of [k, alias[k], k.replace(/-(\d)$/, "$1")]) if (c && ICON_PATHS[c]) return c;
  return null;
}
/** react-icons (FaSearch, MdOutlineEmail, HiOutlineMenu…) → the closest Wren icon by name, else null. */
export function reactIconName(name: string): string | null {
  const strip = name.replace(/^(Fa6|Fa|Md|Io5|Io|Bi|Bs|Fi|Ai|Hi2|Hi|Ri|Ti|Gi|Si|Tb|Lu|Pi|Ci|Go|Vsc|Wi|Sl|Cg|Gr|Im|Di|Fc|Rx|Lia)(?=[A-Z])/, "").replace(/^(Outline|Outlined|Round|Rounded|Sharp|TwoTone|Solid|Fill|Filled|Regular)(?=[A-Z])/, "").replace(/(Outline|Outlined|Fill|Filled|Alt|Sharp|Round|Rounded|Solid|Line|Regular|Bold)$/, "");
  const k = kebab(strip);
  const alias: Record<string, string> = { times: "x", close: "x", bars: "menu", hamburger: "menu", envelope: "mail", email: "mail", trash: "trash-2", "trash-alt": "trash-2", cog: "settings", gear: "settings", "shopping-cart": "shopping-cart", cart: "shopping-cart", "user-alt": "user", person: "user", account: "user", "github": "github", twitter: "twitter", facebook: "facebook", instagram: "instagram", linkedin: "linkedin", youtube: "youtube", home: "house", location: "map-pin", "map-marker": "map-pin", "map-marker-alt": "map-pin", phone: "phone", "check-circle": "circle-check", info: "info", "info-circle": "info", "arrow-forward": "arrow-right", "arrow-back": "arrow-left" };
  for (const c of [alias[k], k, lucideName(strip)]) if (c && ICON_PATHS[c]) return c;
  return null;
}
export function iconKit(React: R, pick: (name: string) => string | null, lib: string) {
  const make = (name: string) => function Icon(props: P) {
    const { size = lib === "react-icons" ? "1em" : 24, color = "currentColor", strokeWidth = 2, absoluteStrokeWidth: _a, title, className, style, ...rest } = props;
    const id = pick(name);
    const inner = id ? ICON_PATHS[id]!.replace(/'/g, '"') : `<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12h8"/>`;
    return React.createElement("svg", { xmlns: "http://www.w3.org/2000/svg", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth, strokeLinecap: "round", strokeLinejoin: "round", className: [lib === "lucide-react" ? `lucide lucide-${kebab(name.replace(/Icon$/, ""))}` : "", className].filter(Boolean).join(" ") || undefined, style, "aria-hidden": title ? undefined : true, ...rest, dangerouslySetInnerHTML: { __html: `${title ? `<title>${String(title)}</title>` : ""}${inner}` }, ...(id ? {} : { "data-wren-icon-missing": name }) });
  };
  const cache = new Map<string, unknown>();
  return new Proxy({}, { get: (_t, k) => { if (typeof k !== "string" || k === "__esModule" || k === "then") return undefined; if (k === "default") return undefined; if (!cache.has(k)) cache.set(k, make(k)); return cache.get(k); }, has: () => true });
}

/* ---------------------------------------------------------------- CSS-in-JS */
let seq = 0;
export const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** styled-components' nesting → plain CSS for one class: & → .cls, top-level declarations in .cls { }, @media wrapped. */
export function scopeCss(cls: string, body: string, sel = `.${cls}`): string {
  const out: string[] = [];
  const own: string[] = [];
  let i = 0;
  const src = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  while (i < src.length) {
    const brace = src.indexOf("{", i), semi = src.indexOf(";", i);
    if (brace < 0 || (semi >= 0 && semi < brace)) { const end = semi < 0 ? src.length : semi; const d = src.slice(i, end).trim(); if (d) own.push(d); i = end + 1; continue; }
    const head = src.slice(i, brace).trim();
    let depth = 1, j = brace + 1;
    while (j < src.length && depth) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; j++; }
    const inner = src.slice(brace + 1, j - 1);
    if (/^@(media|supports|container)/.test(head)) out.push(`${head} { ${scopeCss(cls, inner, sel)} }`);
    else if (/^@keyframes/.test(head)) out.push(`${head} { ${inner} }`);
    else { const s2 = head.split(",").map((h) => (h.includes("&") ? h.replace(/&/g, sel) : `${sel} ${h}`).trim()).join(", "); out.push(scopeCss(cls, inner, s2)); }
    i = j;
  }
  return [own.length ? `${sel} { ${own.join("; ")}; }` : "", ...out].filter(Boolean).join("\n");
}
const injected = new WeakMap<Document, Set<string>>();
/** v1.2g: every rule the CSS-in-JS stand-ins made, so a static export (the HTML site) can ship them in its stylesheet. */
export const STYLED_SHEET = new Map<string, string>();
export function inject(doc: Document | null | undefined, key: string, css: string) {
  STYLED_SHEET.set(key, css);
  if (!doc) return;
  let set = injected.get(doc); if (!set) { set = new Set(); injected.set(doc, set); }
  if (set.has(key)) return;
  set.add(key);
  const el = doc.createElement("style"); el.setAttribute("data-wren-styled", key); el.textContent = css; doc.head.appendChild(el);
}
export const DOM_PROP = /^(on[A-Z]|data-|aria-)|^(id|className|style|title|role|tabIndex|href|target|rel|src|srcSet|sizes|alt|type|name|value|defaultValue|checked|defaultChecked|placeholder|disabled|readOnly|required|htmlFor|action|method|width|height|viewBox|fill|stroke|d|children|dangerouslySetInnerHTML|ref|key|autoFocus|autoComplete|min|max|step|maxLength|minLength|pattern|multiple|accept|download|loading|colSpan|rowSpan|form|lang|dir|hidden|draggable|spellCheck|inputMode|rows|cols|wrap|open|label|selected|poster|controls|autoPlay|loop|muted|playsInline|xmlns|strokeWidth|strokeLinecap|strokeLinejoin|cx|cy|r|x|y|x1|x2|y1|y2|points|transform|opacity)$/;

function cssKit(React: R, emotion: boolean) {
  const ThemeCtx = React.createContext<P>({});
  const flatten = (strings: TemplateStringsArray | string[] | string | P, exprs: unknown[], props: P): string => {
    if (typeof strings === "string") return strings;
    if (!Array.isArray(strings) && typeof strings === "object") return Object.entries(strings as P).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${typeof v === "number" && !/opacity|z-?index|flex|weight|line-?height/i.test(k) ? `${v}px` : v};`).join(" ");
    let s = "";
    (strings as string[]).forEach((part, i) => {
      s += part;
      if (i < exprs.length) s += val(exprs[i], props);
    });
    return s;
  };
  const val = (e: unknown, props: P): string => {
    if (e === null || e === undefined || e === false) return "";
    if (typeof e === "function") { const sc = (e as { styledClass?: string }).styledClass; if (sc) return `.${sc}`; return val((e as (p: P) => unknown)(props), props); }
    if (Array.isArray(e)) return e.map((x) => val(x, props)).join("");
    if (typeof e === "object" && (e as { __css?: true }).__css) { const c = e as unknown as { strings: string[]; exprs: unknown[] }; return flatten(c.strings, c.exprs, props); }
    if (typeof e === "object" && (e as { __keyframes?: string }).__keyframes) return (e as { __keyframes: string }).__keyframes;
    if (typeof e === "object") return flatten(e as P, [], props);
    return String(e);
  };
  const css = (strings: TemplateStringsArray | P, ...exprs: unknown[]) => ({ __css: true, strings: Array.isArray(strings) ? [...(strings as string[])] : [flatten(strings as P, [], {})], exprs, toString() { return flatten(this.strings, this.exprs, {}); } });
  const keyframes = (strings: TemplateStringsArray, ...exprs: unknown[]) => { const body = flatten(strings, exprs, {}); const name = `wk-${hash(body)}`; return { __keyframes: name, body, toString: () => name }; };
  const styledFor = (target: unknown, attrsFns: unknown[] = []) => {
    const make = (strings: TemplateStringsArray | P | ((p: P) => P), ...exprs: unknown[]) => {
      const id = `sc-${(seq++).toString(36)}`;
      const isTag = typeof target === "string";
      const Comp = React.forwardRef(function Styled(raw: P, ref) {
        const theme = React.useContext(ThemeCtx);
        let props: P = { ...raw, theme: raw.theme ?? theme };
        for (const a of attrsFns) props = { ...props, ...(typeof a === "function" ? (a as (p: P) => P)(props) : (a as P)) };
        const text = typeof strings === "function" ? flatten((strings as (p: P) => P)(props), [], props) : flatten(strings as TemplateStringsArray, exprs, props);
        const cls = `${id}-${hash(text)}`;
        const frames = exprs.filter((e) => e && typeof e === "object" && (e as { __keyframes?: string }).__keyframes) as { __keyframes: string; body: string }[];
        const own = React.useRef<Element | null>(null);
        const css = scopeCss(cls, text) + frames.map((f) => `\n@keyframes ${f.__keyframes} { ${f.body} }`).join("");
        React.useLayoutEffect(() => { inject(own.current?.ownerDocument ?? (typeof document !== "undefined" ? document : null), cls, css); });
        const tag = (props.as as unknown) ?? (props.forwardedAs as unknown) ?? target;
        const pass: P = {};
        for (const [k, v] of Object.entries(props)) { if (k === "theme" || k === "as" || k === "forwardedAs" || k.startsWith("$")) continue; if (typeof tag !== "string" || DOM_PROP.test(k)) pass[k] = v; }
        pass.className = [(target as { styledClass?: string }).styledClass ? "" : id, cls, props.className].filter(Boolean).join(" ");
        pass.ref = (el: Element | null) => { own.current = el; if (typeof ref === "function") ref(el); else if (ref) (ref as { current: unknown }).current = el; };
        return React.createElement(tag as never, pass);
      });
      Object.assign(Comp, { styledClass: id, displayName: `styled(${isTag ? target : (target as { displayName?: string; name?: string }).displayName ?? (target as { name?: string }).name ?? "Component"})`, withComponent: (t: unknown) => styledFor(t, attrsFns)(strings as TemplateStringsArray, ...exprs) });
      return Comp;
    };
    return Object.assign(make, { attrs: (a: unknown) => styledFor(target, [...attrsFns, a]) });
  };
  const styled = new Proxy(styledFor as unknown as Record<string, unknown>, { get: (t, k) => (typeof k === "string" && /^[a-z]/.test(k) && !(k in t) ? styledFor(k) : (t as Record<string | symbol, unknown>)[k]), apply: (_t, _this, args) => styledFor(args[0], args[1] ? [args[1]] : []) });
  function ThemeProvider({ theme, children }: { theme: P | ((t: P) => P); children?: unknown }) { const outer = React.useContext(ThemeCtx); return React.createElement(ThemeCtx.Provider, { value: typeof theme === "function" ? theme(outer) : theme }, children as never); }
  const useTheme = () => React.useContext(ThemeCtx);
  const createGlobalStyle = (strings: TemplateStringsArray, ...exprs: unknown[]) => function Global(props: P) {
    const theme = React.useContext(ThemeCtx);
    const text = flatten(strings, exprs, { ...props, theme });
    const probe = React.useRef<HTMLSpanElement | null>(null);
    React.useLayoutEffect(() => { inject(probe.current?.ownerDocument, `g-${hash(text)}`, text); });
    return React.createElement("span", { ref: probe, hidden: true });
  };
  function Global({ styles }: { styles: unknown }) { const probe = React.useRef<HTMLSpanElement | null>(null); const text = val(styles, {}); React.useLayoutEffect(() => { inject(probe.current?.ownerDocument, `g-${hash(text)}`, text); }); return React.createElement("span", { ref: probe, hidden: true }); }
  if (emotion) return { styled, css, keyframes, ThemeProvider, useTheme, Global, jsx: React.createElement, ClassNames: ({ children }: { children: (a: { css: unknown; cx: unknown }) => unknown }) => children({ css: (...a: unknown[]) => { const c = css(...(a as [TemplateStringsArray])); const text = String(c); const cls = `ec-${hash(text)}`; if (typeof document !== "undefined") inject(document, cls, scopeCss(cls, text)); return cls; }, cx: (...x: unknown[]) => x.filter(Boolean).join(" ") }) };
  return { styled, css, keyframes, ThemeProvider, useTheme, createGlobalStyle, ServerStyleSheet: class {}, StyleSheetManager: ({ children }: { children?: unknown }) => children, isStyledComponent: (x: unknown) => !!(x as { styledClass?: string })?.styledClass, withTheme: (C: unknown) => (p: P) => React.createElement(C as never, { ...p, theme: React.useContext(ThemeCtx) }) };
}

/* ---------------------------------------------------------------- motion */
const MOTION_PROPS = new Set(["initial", "animate", "exit", "transition", "variants", "whileHover", "whileTap", "whileFocus", "whileInView", "whileDrag", "viewport", "layout", "layoutId", "layoutScroll", "drag", "dragConstraints", "dragElastic", "dragMomentum", "dragSnapToOrigin", "custom", "onAnimationStart", "onAnimationComplete", "onUpdate", "onHoverStart", "onHoverEnd", "onTap", "onTapStart", "onTapCancel", "onDragStart", "onDragEnd", "onDrag", "onViewportEnter", "onViewportLeave", "inherit", "transformTemplate", "style"]);
function motionStyle(v: unknown, variants: P | undefined): P | null {
  const o = typeof v === "string" ? (variants?.[v] as P | undefined) : v;
  if (!o || typeof o !== "object") return null;
  const st: P = {};
  const tf: string[] = [];
  const px = (x: unknown) => (typeof x === "number" ? `${x}px` : String(x));
  for (const [k, x] of Object.entries(o as P)) {
    if (k === "transition") continue;
    if (k === "x") tf.push(`translateX(${px(x)})`); else if (k === "y") tf.push(`translateY(${px(x)})`);
    else if (k === "scale") tf.push(`scale(${x})`); else if (k === "rotate") tf.push(`rotate(${typeof x === "number" ? `${x}deg` : x})`);
    else if (k === "scaleX" || k === "scaleY") tf.push(`${k}(${x})`);
    else st[k] = Array.isArray(x) ? x[x.length - 1] : x;
  }
  if (tf.length) st.transform = tf.join(" ");
  return st;
}
function motionKit(React: R) {
  const make = (tag: unknown) => React.forwardRef(function Motion(props: P, ref) {
    const variants = props.variants as P | undefined;
    const from = props.initial === false ? null : motionStyle(props.initial, variants);
    const to = motionStyle(props.animate ?? props.whileInView, variants);
    const tr = (props.transition ?? (typeof props.animate === "object" ? (props.animate as P).transition : undefined)) as P | undefined;
    const dur = Number(tr?.duration ?? 0.4), delay = Number(tr?.delay ?? 0);
    const [on, setOn] = React.useState(!from);
    React.useEffect(() => { if (!from) return; const t = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true))); return () => cancelAnimationFrame(t); }, []); // eslint-disable-line
    const pass: P = {};
    for (const [k, v] of Object.entries(props)) if (!MOTION_PROPS.has(k)) pass[k] = v;
    const own = (props.style ?? {}) as P;
    const anim = on ? to : from;
    pass.style = { ...own, ...(anim ?? {}), ...(from && to ? { transition: `all ${dur}s ease ${delay}s` } : {}) };
    if (ref) pass.ref = ref;
    return React.createElement(tag as never, pass);
  });
  const cache = new Map<unknown, unknown>();
  const motion = new Proxy(((c: unknown) => { if (!cache.has(c)) cache.set(c, make(c)); return cache.get(c); }) as unknown as Record<string, unknown>, { get: (t, k) => { if (typeof k !== "string") return undefined; if (!cache.has(k)) cache.set(k, make(k)); return cache.get(k); }, apply: (_t, _this, args) => { if (!cache.has(args[0])) cache.set(args[0], make(args[0])); return cache.get(args[0]); } });
  const mv = (v: unknown) => { let cur = v; const subs = new Set<(x: unknown) => void>(); return { get: () => cur, set: (x: unknown) => { cur = x; subs.forEach((f) => f(x)); }, on: (_e: string, f: (x: unknown) => void) => { subs.add(f); return () => subs.delete(f); }, onChange: (f: (x: unknown) => void) => { subs.add(f); return () => subs.delete(f); } }; };
  return {
    motion, m: motion,
    AnimatePresence: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never),
    LazyMotion: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never),
    MotionConfig: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never),
    LayoutGroup: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never),
    domAnimation: {}, domMax: {},
    useAnimation: () => ({ start: async () => {}, stop: () => {}, set: () => {} }), useAnimationControls: () => ({ start: async () => {}, stop: () => {}, set: () => {} }),
    useMotionValue: (v: unknown) => React.useMemo(() => mv(v), []), // eslint-disable-line
    useTransform: (_v: unknown, _a?: unknown, out?: unknown[]) => mv(Array.isArray(out) ? out[0] : 0),
    useSpring: (v: unknown) => (typeof v === "object" ? v : mv(v)),
    useScroll: () => ({ scrollY: mv(0), scrollX: mv(0), scrollYProgress: mv(0), scrollXProgress: mv(0) }),
    useInView: () => true, useReducedMotion: () => false, useMotionValueEvent: () => {}, useCycle: (...items: unknown[]) => { const [i, setI] = React.useState(0); return [items[i], () => setI((x) => (x + 1) % items.length)]; },
    animate: async () => {}, stagger: () => 0,
  };
}

/* ---------------------------------------------------------------- data fetching */
interface Entry { data?: unknown; error?: unknown; status: "pending" | "success" | "error"; fetching: boolean; at: number; subs: Set<() => void>; run?: () => Promise<void> }
const queries = new Map<string, Entry>();
function entry(key: string): Entry { let e = queries.get(key); if (!e) { e = { status: "pending", fetching: false, at: 0, subs: new Set() }; queries.set(key, e); } return e; }
const ping = (e: Entry) => e.subs.forEach((f) => f());
function useEntry(React: R, key: string, fn: (() => unknown) | null, enabled: boolean, stale = 0): Entry {
  const [, tick] = React.useState(0);
  const e = entry(key);
  e.run = fn ? async () => { e.fetching = true; ping(e); try { e.data = await fn(); e.status = "success"; e.error = undefined; } catch (err) { e.error = err; e.status = "error"; } e.fetching = false; e.at = Date.now(); ping(e); } : e.run;
  React.useEffect(() => { const f = () => tick((n) => n + 1); e.subs.add(f); if (enabled && e.run && !e.fetching && (e.status === "pending" || Date.now() - e.at > stale)) void e.run(); return () => { e.subs.delete(f); }; }, [key, enabled]); // eslint-disable-line
  return e;
}
const defaultFetch = async (u: unknown) => { const r = await fetch(String(u)); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };
function queryKit(React: R) {
  class QueryClient { constructor(_o?: unknown) {} invalidateQueries(o?: { queryKey?: unknown[] } | unknown[]) { const k = Array.isArray(o) ? o : (o as { queryKey?: unknown[] } | undefined)?.queryKey; for (const [key, e] of queries) if (!k || key.startsWith(JSON.stringify(k).slice(0, -1))) void e.run?.(); return Promise.resolve(); } refetchQueries(o?: { queryKey?: unknown[] }) { return this.invalidateQueries(o); } setQueryData(k: unknown[], v: unknown) { const e = entry(JSON.stringify(k)); e.data = typeof v === "function" ? (v as (x: unknown) => unknown)(e.data) : v; e.status = "success"; ping(e); } getQueryData(k: unknown[]) { return queries.get(JSON.stringify(k))?.data; } clear() { queries.clear(); } }
  const client = new QueryClient();
  const view = (e: Entry, select?: (d: unknown) => unknown) => ({ data: e.status === "success" ? (select ? select(e.data) : e.data) : undefined, error: e.error ?? null, status: e.status, isPending: e.status === "pending", isLoading: e.status === "pending" && e.fetching, isFetching: e.fetching, isSuccess: e.status === "success", isError: e.status === "error", refetch: () => e.run?.() });
  function useQuery(o: { queryKey?: unknown[]; queryFn?: (ctx: { queryKey: unknown[]; signal?: AbortSignal }) => unknown; enabled?: boolean; select?: (d: unknown) => unknown; staleTime?: number }) {
    const key = JSON.stringify(o.queryKey ?? []);
    const e = useEntry(React, key, o.queryFn ? () => o.queryFn!({ queryKey: o.queryKey ?? [] }) : null, o.enabled !== false, o.staleTime ?? 0);
    return view(e, o.select);
  }
  function useMutation(o: { mutationFn: (v: unknown) => Promise<unknown>; onSuccess?: (d: unknown, v: unknown) => void; onError?: (e: unknown) => void; onSettled?: () => void }) {
    const [st, set] = React.useState<{ status: string; data?: unknown; error?: unknown }>({ status: "idle" });
    const mutateAsync = async (v: unknown) => { set({ status: "pending" }); try { const d = await o.mutationFn(v); set({ status: "success", data: d }); o.onSuccess?.(d, v); return d; } catch (e) { set({ status: "error", error: e }); o.onError?.(e); throw e; } finally { o.onSettled?.(); } };
    return { ...st, isPending: st.status === "pending", isSuccess: st.status === "success", isError: st.status === "error", mutateAsync, mutate: (v: unknown) => { void mutateAsync(v).catch(() => {}); }, reset: () => set({ status: "idle" }) };
  }
  return { QueryClient, QueryClientProvider: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never), useQuery, useMutation, useQueryClient: () => client, useSuspenseQuery: useQuery, keepPreviousData: (x: unknown) => x };
}
function swrKit(React: R) {
  function useSWR(key: unknown, fetcher?: (...k: unknown[]) => unknown) {
    const k = typeof key === "function" ? (() => { try { return (key as () => unknown)(); } catch { return null; } })() : key;
    const id = JSON.stringify(k);
    const e = useEntry(React, `swr:${id}`, k === null || k === undefined || k === false ? null : () => (fetcher ?? defaultFetch)(...(Array.isArray(k) ? k : [k])), k !== null && k !== undefined && k !== false);
    return { data: e.data, error: e.error, isLoading: e.status === "pending" && e.fetching, isValidating: e.fetching, mutate: () => e.run?.() };
  }
  return { default: useSWR, useSWR, mutate: (k: unknown) => queries.get(`swr:${JSON.stringify(k)}`)?.run?.(), SWRConfig: ({ children }: { children?: unknown }) => React.createElement(React.Fragment, null, children as never) };
}

/* ---------------------------------------------------------------- zustand */
const shallowEq = (a: unknown, b: unknown) => { if (Object.is(a, b)) return true; if (!a || !b || typeof a !== "object" || typeof b !== "object") return false; const ka = Object.keys(a as P), kb = Object.keys(b as P); return ka.length === kb.length && ka.every((k) => Object.is((a as P)[k], (b as P)[k])); };
function zustandKit(React: R) {
  const createStore = (init: (set: unknown, get: unknown, api: unknown) => P) => {
    let state: P = {};
    const subs = new Set<(s: P, prev: P) => void>();
    const setState = (part: unknown, replace?: boolean) => { const next = typeof part === "function" ? (part as (s: P) => P)(state) : part; if (next === state) return; const prev = state; state = replace ? (next as P) : { ...state, ...(next as P) }; subs.forEach((f) => f(state, prev)); };
    const getState = () => state;
    const api = { setState, getState, getInitialState: () => state, subscribe: (f: (s: P, prev: P) => void) => { subs.add(f); return () => subs.delete(f); }, destroy: () => subs.clear() };
    state = init(setState, getState, api);
    return api;
  };
  const bind = (api: ReturnType<typeof createStore>) => {
    // v1.2h: selections are cached per state (and kept when shallow-equal), so selectors that build arrays / objects don't loop.
    const hook = (selector: (s: P) => unknown = (s) => s) => {
      const cache = React.useRef<{ state: unknown; val: unknown } | null>(null);
      const get = () => { const st = api.getState(); if (cache.current && cache.current.state === st) return cache.current.val; const v = selector(st); if (cache.current && shallowEq(cache.current.val, v)) { cache.current = { state: st, val: cache.current.val }; return cache.current.val; } cache.current = { state: st, val: v }; return v; };
      return React.useSyncExternalStore((f: () => void) => api.subscribe(f), get, get);
    };
    return Object.assign(hook, api);
  };
  const create = (init?: (set: unknown, get: unknown, api: unknown) => P) => (init ? bind(createStore(init)) : (i: (set: unknown, get: unknown, api: unknown) => P) => bind(createStore(i)));
  return { create, default: create, createStore, useStore: (api: ReturnType<typeof createStore>, sel: (s: P) => unknown = (s) => s) => React.useSyncExternalStore((f: () => void) => api.subscribe(f), () => sel(api.getState())) };
}

const LIBS = ["lucide-react", "react-icons", "styled-components", "@emotion/styled", "@emotion/react", "framer-motion", "motion/react", "motion", "@tanstack/react-query", "react-query", "swr", "zustand", "zustand/middleware", "zustand/shallow", "zustand/react/shallow"];
export const LIB_SHIMS = LIBS;
/** The stand-in for an npm package (null = none). */
export function libShim(spec: string, React: R): unknown {
  if (spec === "lucide-react") return iconKit(React, lucideName, "lucide-react");
  if (spec === "react-icons" || spec.startsWith("react-icons/")) return iconKit(React, reactIconName, "react-icons");
  if (spec === "styled-components") { const k = cssKit(React, false); return { ...k, default: k.styled }; }
  if (spec === "@emotion/styled") { const k = cssKit(React, true); return { default: k.styled, ...k }; }
  if (spec === "@emotion/react" || spec === "@emotion/css") { const k = cssKit(React, true); return k; }
  if (spec === "framer-motion" || spec === "motion/react" || spec === "motion" || spec === "motion/react-client") return motionKit(React);
  if (spec === "@tanstack/react-query" || spec === "react-query") return queryKit(React);
  if (spec === "swr") return swrKit(React);
  if (spec === "zustand" || spec === "zustand/vanilla") return zustandKit(React);
  if (spec === "zustand/middleware") return { persist: (f: unknown) => f, devtools: (f: unknown) => f, subscribeWithSelector: (f: unknown) => f, immer: (f: unknown) => f, createJSONStorage: () => undefined, combine: (a: P, b: (set: unknown, get: unknown) => P) => (set: unknown, get: unknown) => ({ ...a, ...b(set, get) }) };
  if (spec === "zustand/shallow" || spec === "zustand/react/shallow") return { shallow: (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), useShallow: (f: unknown) => f };
  return null;
}
