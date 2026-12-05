import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { concreteRoutes, defaultLocale, localeDir, localesOf, localizedPath, translateProject, withReferences, liveRows, type Page, type Project } from "../../../../packages/core/src/index.ts";
import { ItemCtx, RenderNode, RuntimeProvider, type RuntimeCtx } from "../runtime/Renderer.tsx";
import { AuthProvider } from "../../../../packages/compiler-react/runtime/auth.tsx";
import { demoAdapter } from "../../../../packages/compiler-react/runtime/auth-core.ts";

/**
 * v1.1n plain HTML export, part 1: every page (every CMS item, every language) drawn once with the same renderer
 * the canvas + Preview use, as static markup. jxcode.js then brings the motion, widgets, forms + logic back.
 */
export interface StaticRoute { path: string; page: Page; item: Record<string, unknown> | null; lang: string; dir: "ltr" | "rtl"; html: string; ids?: string[]; rows?: Record<string, unknown[]> }

const noop = () => undefined;

export function renderPageMarkup(project: Project, page: Page, item: Record<string, unknown> | null, path: string, locale: string): string {
  const state = Object.fromEntries(project.logic.state.map((s) => [s.key, structuredClone(s.initial)]));
  const col = page.collection ? project.data.collections.find((c) => c.id === page.collection) : undefined;
  const record = item ? withReferences(project, col, item) : null;
  const rt: RuntimeCtx = {
    project, editing: false, state, run: noop, go: noop, ui: { modals: [], variants: {} }, closeModal: noop,
    device: "desktop", path, locale, screen: { width: 1440, height: 900, device: "desktop" },
  };
  const tree = (
    <RuntimeProvider value={rt}>
      <AuthProvider adapter={demoAdapter({ users: [], defaultRole: project.auth?.defaultRole ?? "member" })} inert>
        <ItemCtx.Provider value={record}><RenderNode node={page.root} /></ItemCtx.Provider>
      </AuthProvider>
    </RuntimeProvider>
  );
  let html = "";
  // Drawn into a detached element (no extra renderer in the studio bundle), read back, then thrown away.
  const host = document.createElement("div");
  const root = createRoot(host);
  try { flushSync(() => root.render(tree)); html = host.innerHTML; } catch (e) { html = `<!-- Wren couldn't draw this page: ${String((e as Error).message).replace(/--/g, "- -")} -->`; }
  finally { root.unmount(); }
  return html;
}

/** v1.1u: one copy of a component drawn alone with stand-in values (the framework template is made from it). */
export function renderComponentMarkup(project: Project, componentId: string, values: Record<string, string>, locale: string): string {
  const root = { id: "__wren_tpl", type: "component.instance", props: { component: componentId, values } } as Page["root"];
  return renderPageMarkup(project, { id: "__wren_tpl_page", name: "", route: "/", root } as unknown as Page, null, "/", locale);
}

/** Every address the site has, drawn. Drafts + scheduled CMS items stay out (like the published site). */
export function renderSite(project: Project): StaticRoute[] {
  const out: StaticRoute[] = [];
  const langs = localesOf(project).length > 1 ? localesOf(project).map((l) => l.code) : [defaultLocale(project)];
  langs.forEach((lang, i) => {
    const p = i === 0 ? project : translateProject(project, lang);
    for (const r of concreteRoutes(p)) {
      if (r.item && !liveRows([r.item]).length) continue;
      const path = i === 0 ? r.path : localizedPath(project, r.path, lang);
      const stat = (globalThis as { __wrenStatic?: { ids: Set<string>; rows?: Record<string, unknown[]> } }).__wrenStatic;
      stat?.ids.clear();
      if (stat?.rows) stat.rows = {};
      const html = renderPageMarkup(p, r.page, r.item, path, lang);
      out.push({ path, page: r.page, item: r.item, lang, dir: localeDir(project, lang) as "ltr" | "rtl", html, ...(stat ? { ids: [...stat.ids], rows: { ...(stat.rows ?? {}) } } : {}) });
    }
  });
  return out;
}

if (typeof window !== "undefined") (window as unknown as { __wrenStaticPages?: (p: Project) => { path: string; html: string }[] }).__wrenStaticPages = (p) => renderSite(p).map((r) => ({ path: r.path, html: r.html }));
