import { BRAND } from "../../core/src/brand.ts";

const HEADER_TEXT = (what: string) => `// ${what}\n// ${BRAND.generated}\n`;

/** The exported app's router: /blog/:slug params, aria-current on links, and (for multilingual sites) /fr/… locale prefixes + a language switcher. */
export function routerSource(locales: { code: string; name: string; dir: "ltr" | "rtl" }[], opts: { transition?: boolean; reduce?: boolean } = {}): string {
  const tr = !!opts.transition;
  return `${HEADER_TEXT("Tiny dependency-free router (supports /blog/:slug and /fr/… languages)")}import { createContext, useCallback, useContext, useEffect, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";${tr ? `\nimport { flushSync } from "react-dom";` : ""}

/** Languages: the first is the default and has no URL prefix. Empty = single-language site. */
const LOCALES: { code: string; name: string; dir: "ltr" | "rtl" }[] = ${JSON.stringify(locales)};
const DEFAULT_LOCALE = LOCALES[0]?.code ?? "";

interface RouterValue { path: string; navigate: (to: string, opts?: { raw?: boolean }) => void }

const RouterContext = createContext<RouterValue>({ path: "/", navigate: () => {} });
const ParamsContext = createContext<Record<string, string>>({});

/** "/fr/about" → { locale: "fr", path: "/about" } */
export function splitLocale(path: string): { locale: string; path: string } {
  const seg = path.split("/")[1] ?? "";
  const hit = LOCALES.find((l) => l.code === seg && l.code !== DEFAULT_LOCALE);
  return hit ? { locale: hit.code, path: path.slice(seg.length + 1) || "/" } : { locale: DEFAULT_LOCALE, path };
}

/** "/about" while reading French → "/fr/about". External links and explicit prefixes stay as they are. */
export function localize(to: string, locale: string): string {
  if (!to.startsWith("/") || !locale || locale === DEFAULT_LOCALE || splitLocale(to).locale !== DEFAULT_LOCALE) return to;
  return \`/\${locale}\${to === "/" ? "" : to}\`;
}

${tr ? `/** Page transition: View Transitions where supported, a CSS entrance (.nb-page-enter) elsewhere. */
function withTransition(change: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  ${opts.reduce !== false ? `if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change();\n  ` : ""}if (doc.startViewTransition) { doc.startViewTransition(() => flushSync(change)); return; }
  change();
  const root = document.getElementById("root");
  if (!root) return;
  root.classList.remove("nb-page-enter");
  void root.offsetWidth;
  root.classList.add("nb-page-enter");
  window.setTimeout(() => root.classList.remove("nb-page-enter"), 1500);
}

` : ""}export function RouterProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => ${tr ? "withTransition(() => setPath(window.location.pathname))" : "setPath(window.location.pathname)"};
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = useCallback((to: string, opts?: { raw?: boolean }) => {
    const target = opts?.raw ? to : localize(to, splitLocale(window.location.pathname).locale);
    if (target !== window.location.pathname) {
      ${tr ? "withTransition(() => {\n        window.history.pushState({}, \"\", target);\n        setPath(target);\n        window.scrollTo(0, 0);\n      });" : `window.history.pushState({}, "", target);
      setPath(target);
      window.scrollTo(0, 0);`}
    }
  }, []);
  return <RouterContext.Provider value={{ path, navigate }}>{children}</RouterContext.Provider>;
}

export const useRouter = () => useContext(RouterContext);
export const useParams = () => useContext(ParamsContext);
/** The language being read ("" on single-language sites). */
export const useLocale = () => splitLocale(useRouter().path).locale;

type LinkProps = { to: string; className?: string; children?: ReactNode; [attr: \`data-\${string}\`]: string | undefined };

const same = (a: string, b: string) => (a.replace(/\\/$/, "") || "/") === (b.replace(/\\/$/, "") || "/");

export function Link({ to, className, children, ...rest }: LinkProps) {
  const { path, navigate } = useRouter();
  const href = localize(to, splitLocale(path).locale);
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    navigate(href, { raw: true });
  };
  return <a href={href} className={className} aria-current={same(href, path) ? "page" : undefined} onClick={onClick} {...rest}>{children}</a>;
}

export interface RouteDef { component: ComponentType }

export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(":")) params[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function Routes({ routes, fallback }: { routes: Record<string, RouteDef>; fallback: RouteDef }) {
  const { path } = useRouter();
  const { locale, path: bare } = splitLocale(path);
  useEffect(() => {
    if (!LOCALES.length) return;
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALES.find((l) => l.code === locale)?.dir ?? "ltr";
  }, [locale]);
  const clean = bare.replace(/\\/$/, "") || "/";
  let route = routes[clean];
  let params: Record<string, string> = {};
  if (!route) {
    for (const [pattern, def] of Object.entries(routes)) {
      const m = pattern.includes(":") ? matchRoute(pattern, clean) : null;
      if (m) { route = def; params = m; break; }
    }
  }
  const active = route ?? fallback;
  const Page = active.component;
  return <ParamsContext.Provider value={params}><Page /></ParamsContext.Provider>;
}

/** Same page in another language. Dropdown or a row of links. */
export function LocaleSwitcher({ variant = "dropdown", codes = false, className, ...rest }: { variant?: "dropdown" | "inline"; codes?: boolean; className?: string; [attr: \`data-\${string}\`]: string | undefined }) {
  const { path, navigate } = useRouter();
  const { locale, path: bare } = splitLocale(path);
  if (LOCALES.length < 2) return null;
  const hrefOf = (code: string) => (code === DEFAULT_LOCALE ? bare : \`/\${code}\${bare === "/" ? "" : bare}\`);
  const label = (l: { code: string; name: string }) => (codes ? l.code.toUpperCase() : l.name);
  if (variant === "inline") {
    return (
      <nav className={["locale-switch", className].filter(Boolean).join(" ")} aria-label="Language" {...rest}>
        {LOCALES.map((l) => (
          <a key={l.code} href={hrefOf(l.code)} lang={l.code} aria-current={l.code === locale ? "true" : undefined} onClick={(e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); navigate(hrefOf(l.code), { raw: true }); }}>{label(l)}</a>
        ))}
      </nav>
    );
  }
  return (
    <select className={["locale-select", className].filter(Boolean).join(" ")} aria-label="Language" value={locale} onChange={(e: { currentTarget: { value: string } }) => navigate(hrefOf(e.currentTarget.value), { raw: true })} {...rest}>
      {LOCALES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{label(l)}</option>)}
    </select>
  );
}
`;
}
