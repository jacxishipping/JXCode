/**
 * v1.2d: small stand-ins for the routing + class-name libraries imported apps lean on, so their original code runs in the
 * studio (code components on the canvas, the import verifier): react-router(-dom), next/link, next/image, next/navigation,
 * next/router, next/head, clsx, classnames. One shared location: the canvas points it at Preview's page, the verifier at
 * the page it is checking. The exported app keeps the real packages (npm install).
 */
type R = typeof import("react");
import { LIB_SHIMS, libShim } from "./libs.ts";
import { RADIX_SPECS, radixShim } from "./libs-radix.ts";
import { UI_SPECS, uiShim } from "./libs-ui.ts";
import { DATA_SPECS, dataShim } from "./libs-data.ts";
const libCache = new WeakMap<object, Map<string, unknown>>();
type Params = Record<string, string>;

interface Host { path: string; search: string; params: Params; go: ((to: string) => void) | null }
const host: Host = { path: "/", search: "", params: {}, go: null };
const subs = new Set<() => void>();
let version = 0;

/** Point the shared location at a page (and say who handles navigation; null = the shim moves by itself). */
export function setShimRoute(path: string, go: ((to: string) => void) | null = null, params: Params = {}): void {
  const [p, q] = path.split("?");
  const changed = host.path !== (p || "/") || host.search !== (q ? `?${q}` : "") || JSON.stringify(host.params) !== JSON.stringify(params);
  host.path = p || "/"; host.search = q ? `?${q}` : ""; host.params = params; host.go = go;
  if (changed) { version++; for (const f of subs) f(); }
}
export const shimRoute = () => `${host.path}${host.search}`;
export function shimNavigate(to: string): void {
  if (!to) return;
  const abs = to.startsWith("/") ? to : joinPath(host.path, to);
  if (host.go) host.go(abs); else setShimRoute(abs, null);
}
const joinPath = (base: string, rel: string) => {
  const parts = base.split("/").filter(Boolean);
  for (const seg of rel.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); }
  return `/${parts.join("/")}`;
};

/** /blog/:slug against /blog/hello → { slug: "hello" }; "*" takes the rest. null = no match. */
export function matchRoute(pattern: string, path: string, prefix = false): Params | null {
  const a = pattern.split("/").filter(Boolean), b = path.split("?")[0]!.split("/").filter(Boolean);
  const out: Params = {};
  for (let i = 0; i < a.length; i++) {
    const s = a[i]!;
    if (s === "*") { out["*"] = b.slice(i).join("/"); return out; }
    if (i >= b.length) return s.endsWith("?") ? out : null;
    if (s.startsWith(":")) out[s.slice(1).replace(/\?$/, "")] = decodeURIComponent(b[i]!);
    else if (s.toLowerCase() !== b[i]!.toLowerCase()) return null;
  }
  return a.length === b.length || prefix ? out : null;
}

const cache = new WeakMap<object, Map<string, unknown>>();
/** The stand-in for an npm package, or null when Wren has none. */
export function shimFor(spec: string, React: unknown): unknown {
  const key = spec.replace(/\/+$/, "");
  // v1.2g: icons, CSS-in-JS, motion, data fetching + stores (code/libs.ts).
  // v1.2h: Radix + shadcn helpers, MUI + Chakra, forms / Redux / charts (code/libs-radix.ts, libs-ui.ts, libs-data.ts).
  const round2 = RADIX_SPECS.test(key) ? radixShim : UI_SPECS.test(key) ? uiShim : DATA_SPECS.test(key) ? dataShim : null;
  if (LIB_SHIMS.includes(key) || key.startsWith("react-icons/") || round2) {
    let lm = libCache.get(React as object); if (!lm) { lm = new Map(); libCache.set(React as object, lm); }
    if (!lm.has(key)) lm.set(key, (round2 ?? libShim)(key, React as R));
    return lm.get(key);
  }
  const names = ["react-router-dom", "react-router", "react-router/dom", "next/link", "next/image", "next/navigation", "next/router", "next/head", "clsx", "classnames"];
  if (!names.includes(key)) return null;
  let m = cache.get(React as object);
  if (!m) { m = new Map(); cache.set(React as object, m); }
  if (!m.has(key)) m.set(key, build(key, React as R));
  return m.get(key);
}

function cx(...args: unknown[]): string {
  const out: string[] = [];
  for (const a of args) {
    if (!a) continue;
    if (typeof a === "string" || typeof a === "number") out.push(String(a));
    else if (Array.isArray(a)) { const s = cx(...a); if (s) out.push(s); }
    else if (typeof a === "object") for (const [k, v] of Object.entries(a)) if (v) out.push(k);
  }
  return out.join(" ");
}

const routers = new WeakMap<object, ReturnType<typeof routerKit>>();
function kit(React: R) { let k = routers.get(React); if (!k) { k = routerKit(React); routers.set(React, k); } return k; }

function routerKit(React: R) {
  const h = React.createElement;
  const ParamsCtx = React.createContext<Params>({});
  const OutletCtx = React.createContext<unknown>(null);
  const useLoc = () => { React.useSyncExternalStore((f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => version); return host; };
  type RouteObj = { path?: string; index?: boolean; element?: unknown; Component?: unknown; component?: unknown; children?: RouteObj[] };
  const elOf = (r: RouteObj) => r.element ?? (r.Component ? h(r.Component as never) : r.component ? h(r.component as never) : null);
  const pick = (routes: RouteObj[], base: string, path: string): { el: unknown; params: Params } | null => {
    for (const r of routes) {
      const full = r.index ? base : r.path === undefined ? base : r.path.startsWith("/") ? r.path : `${base.replace(/\/$/, "")}/${r.path}`;
      if (r.children?.length) {
        const inner = pick(r.children, full, path);
        if (inner) { const own = elOf(r); return { el: own ? h(OutletCtx.Provider, { value: inner.el }, own as never) : inner.el, params: inner.params }; }
        if (r.path === undefined && !r.index) continue;
      }
      const m = matchRoute(full || "/", path);
      if (m) return { el: elOf(r), params: m };
    }
    return null;
  };
  const toObjects = (children: unknown): RouteObj[] => {
    const out: RouteObj[] = [];
    React.Children.forEach(children as never, (raw: unknown) => {
      if (!React.isValidElement(raw)) return;
      const c = raw as { type: unknown; props: unknown };
      const p = c.props as Record<string, unknown>;
      if (c.type === React.Fragment) { out.push(...toObjects(p.children)); return; }
      out.push({ path: p.path as string | undefined, index: !!p.index, element: p.element, Component: p.Component, component: p.component, children: p.children ? toObjects(p.children) : undefined });
    });
    return out;
  };
  const show = (routes: RouteObj[]) => {
    const loc = useLoc();
    const hit = pick(routes, "", loc.path);
    return hit ? h(ParamsCtx.Provider, { value: hit.params }, hit.el as never) : null;
  };
  function Routes({ children }: { children?: unknown }) { return show(toObjects(children)); }
  function useRoutes(routes: RouteObj[]) { return show(routes); }
  function Route() { return null; }
  function Outlet() { return React.useContext(OutletCtx) as never; }
  function Pass({ children }: { children?: unknown }) { return h(React.Fragment, null, children as never); }
  const active = (to: string, end?: boolean) => { const p = host.path.replace(/\/$/, "") || "/"; const t = to.replace(/\/$/, "") || "/"; return end || t === "/" ? p === t : p === t || p.startsWith(`${t}/`); };
  const link = (nav: boolean) => function Link(props: Record<string, unknown>) {
    useLoc();
    const { to, href, children, className, style, end, replace: _r, state: _s, prefetch: _p, reloadDocument, scroll: _sc, shallow: _sh, legacyBehavior: _l, passHref: _ph, ...rest } = props;
    const raw = to ?? href; const dest = raw && typeof raw === "object" ? String((raw as { pathname?: string }).pathname ?? "/") : String(raw ?? "/");
    const on = nav && active(dest, !!end);
    const cls = typeof className === "function" ? (className as (a: { isActive: boolean }) => string)({ isActive: on }) : className;
    const st = typeof style === "function" ? (style as (a: { isActive: boolean }) => unknown)({ isActive: on }) : style;
    const kids = typeof children === "function" ? (children as (a: { isActive: boolean }) => unknown)({ isActive: on }) : children;
    return h("a", { ...rest, href: dest, className: (cls as string) || undefined, style: st, ...(on ? { "aria-current": "page" } : {}), onClick: (e: { preventDefault: () => void; defaultPrevented?: boolean }) => { (rest.onClick as ((e: unknown) => void) | undefined)?.(e); if (e.defaultPrevented || reloadDocument || /^[a-z]+:|^\/\//i.test(dest)) return; e.preventDefault(); shimNavigate(dest); } }, kids as never);
  };
  function useNavigate() { return (to: string | number) => { if (typeof to === "number") return; shimNavigate(String(to)); }; }
  function Navigate({ to }: { to: string }) { React.useEffect(() => { shimNavigate(to); }, [to]); return null; }
  function useParams() { const own = React.useContext(ParamsCtx); return { ...host.params, ...own }; }
  function useLocation() { const l = useLoc(); return { pathname: l.path, search: l.search, hash: "", state: null, key: "default" }; }
  function useSearchParams() { const l = useLoc(); return [new URLSearchParams(l.search), (next: string | Record<string, string>) => shimNavigate(`${l.path}?${new URLSearchParams(next as never).toString()}`)] as const; }
  const createBrowserRouter = (routes: RouteObj[]) => ({ routes });
  function RouterProvider({ router }: { router: { routes: RouteObj[] } }) { return show(router.routes); }
  return { Routes, Route, Outlet, Link: link(false), NavLink: link(true), useNavigate, Navigate, useParams, useLocation, useSearchParams, useRoutes, createBrowserRouter, createHashRouter: createBrowserRouter, createMemoryRouter: createBrowserRouter, RouterProvider, BrowserRouter: Pass, HashRouter: Pass, MemoryRouter: Pass, Router: Pass, StaticRouter: Pass, Switch: Routes, useLoc, ParamsCtx, active };
}

function build(spec: string, React: R): unknown {
  if (spec === "clsx" || spec === "classnames") return Object.assign(cx, { default: cx, clsx: cx, __esModule: false });
  const k = kit(React);
  if (spec.startsWith("react-router")) {
    const { useLoc: _u, ParamsCtx: _c, active: _a, ...pub } = k;
    return pub;
  }
  const h = React.createElement;
  if (spec === "next/link") return { default: k.Link };
  if (spec === "next/image") {
    return { default: function Image(p: Record<string, unknown>) {
      const { src, priority: _p, fill, quality: _q, placeholder: _ph, blurDataURL: _b, loader: _l, unoptimized: _u, style, ...rest } = p;
      const s = typeof src === "object" && src ? (src as { src?: string }).src : src;
      return h("img", { ...rest, src: s as string, style: fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...(style as object) } : style, loading: "lazy" });
    } };
  }
  if (spec === "next/head") return { default: () => null };
  const router = () => ({ push: (to: string) => shimNavigate(to), replace: (to: string) => shimNavigate(to), back: () => {}, forward: () => {}, refresh: () => {}, prefetch: async () => {} });
  if (spec === "next/navigation") {
    return {
      useRouter: () => { k.useLoc(); return router(); },
      usePathname: () => k.useLoc().path,
      useParams: () => ({ ...k.useLoc().params }),
      useSearchParams: () => new URLSearchParams(k.useLoc().search),
      redirect: (to: string) => shimNavigate(to), notFound: () => { throw new Error("Not found"); },
    };
  }
  if (spec === "next/router") {
    return { default: router(), useRouter: () => { const l = k.useLoc(); return { ...router(), pathname: l.path, asPath: `${l.path}${l.search}`, query: { ...Object.fromEntries(new URLSearchParams(l.search)), ...l.params }, isReady: true }; } };
  }
  return null;
}
