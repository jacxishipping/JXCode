import { create } from "zustand";
import { useStudio, localProject, type Workspace, type Sheet, type DataSel, type StudioState } from "./state.ts";
import { LEFT_DEFAULT, MOTION_TABS, SETTINGS_TABS, formatRoute, parseRoute, type Route } from "./nav-route.ts";
export { formatRoute, parseRoute, type Route };

/**
 * v2.5f Every screen has its own address, so refresh, Back / Forward and shared links land where you were:
 *   /                                   Home
 *   /profile                            your JXCode profile
 *   /p/<project>[/<workspace>]?page=&sheet=&sel=&item=&preview=1
 * Web uses real paths (JXCode Connect serves the studio for them); the desktop app and file:// use #/p/...
 * Workspaces keep their open item (a connection, a collection, a tab) in useNav.item, mirrored to ?item=.
 */

/** Each workspace's open item ("stripe", "collection:col_x", "orders"), per project. */
export const useNav = create<{ item: Record<string, string> }>(() => ({ item: {} }));
export function useNavItem(ws: Workspace): [string | null, (v: string | null) => void] {
  const v = useNav((s) => s.item[ws] ?? null);
  return [v, (next) => setNavItem(ws, next)];
}
export function setNavItem(ws: Workspace, v: string | null) {
  const item = { ...useNav.getState().item };
  if (v) item[ws] = v; else delete item[ws];
  useNav.setState({ item });
}
export const navItem = (ws: Workspace) => useNav.getState().item[ws] ?? null;

const hashMode = () => typeof location === "undefined" || !/^https?:$/.test(location.protocol) || !!(globalThis as { jxcodeNative?: unknown }).jxcodeNative;
/** Where the studio itself lives (/ on jxcode.osian.tech; a sub-folder when hosted under one). */
let base = "/";
export const studioBase = () => base;
/** The studio's own address without any screen in it (OAuth callbacks, share links). */
export const studioUrl = () => (typeof location === "undefined" ? "" : `${location.origin}${hashMode() ? location.pathname : base}`);

const dataItem = (d: DataSel) => (d ? `${d.kind}:${d.id}` : undefined);
const parseDataItem = (s: string | undefined): DataSel => {
  const m = /^(collection|state|form|sources):(.+)$/.exec(s ?? "");
  return m ? { kind: m[1] as NonNullable<DataSel>["kind"], id: m[2]! } : null;
};

/** The current screen as a route. `view` comes from the account store (registered by startNav). */
let viewOf: () => "" | "profile" = () => "";
export function currentRoute(): Route {
  const s = useStudio.getState();
  if (s.screen !== "editor" || !s.project) return viewOf() === "profile" ? { view: "profile" } : {};
  const ws = s.workspace;
  const item = ws === "data" ? dataItem(s.dataSel) : ws === "logic" ? s.logicSel ?? undefined : navItem(ws) ?? undefined;
  return {
    project: s.project.id, workspace: ws,
    ...(s.pageId && s.pageId !== s.project.pages[0]?.id ? { page: s.pageId } : {}),
    ...(s.sheet ? { sheet: s.sheet } : {}),
    ...(s.selectedId && ws === "design" ? { sel: s.selectedId } : {}),
    ...(item ? { item } : {}),
    ...(s.mode === "preview" ? { preview: true } : {}),
    ...(ws === "design" && s.leftTab !== LEFT_DEFAULT ? { left: s.leftTab } : {}),
    ...(ws === "design" && s.rightTab === "theme" ? { right: "theme" } : {}),
    ...(s.sheet === "settings" && s.settingsTab !== "general" ? { tab: s.settingsTab } : s.sheet === "motion" && s.motionTab !== "animations" ? { tab: s.motionTab } : {}),
  };
}

let applying = false;
/** Take the studio to a route (boot, Back / Forward). Opens the project when it's on this device or in JXCode Cloud. */
export async function applyRoute(r: Route, opts: { openCloud?: (id: string) => Promise<boolean>; setView?: (v: "" | "profile") => void } = {}): Promise<boolean> {
  applying = true;
  try {
    const st = useStudio.getState();
    if (!r.project) {
      if (st.screen === "editor") st.goHome();
      opts.setView?.(r.view ?? "");
      return true;
    }
    opts.setView?.("");
    if (st.project?.id !== r.project || st.screen !== "editor") {
      const p = localProject(r.project);
      if (p) useStudio.getState().open(p);
      else if (!(opts.openCloud && (await opts.openCloud(r.project)))) return false;
    }
    const s = useStudio.getState();
    if (!s.project || s.project.id !== r.project) return false;
    const ws = r.workspace ?? "design";
    if (s.workspace !== ws) s.setWorkspace(ws);
    if (r.page && s.project.pages.some((pg) => pg.id === r.page) && useStudio.getState().pageId !== r.page) useStudio.getState().setPage(r.page);
    if (ws === "data") useStudio.setState({ dataSel: parseDataItem(r.item) });
    else if (ws === "logic") useStudio.setState({ logicSel: r.item ?? null });
    else setNavItem(ws, r.item ?? null);
    if (r.sel !== undefined || useStudio.getState().selectedId) useStudio.getState().select(r.sel ?? null);
    useStudio.setState({ mode: r.preview ? "preview" : "edit", ...(ws === "design" ? { leftTab: (r.left ?? LEFT_DEFAULT) as StudioState["leftTab"], rightTab: r.right === "theme" ? "theme" : "inspect" } : {}) });
    if (r.tab && r.sheet === "settings" && SETTINGS_TABS.includes(r.tab)) useStudio.setState({ settingsTab: r.tab as StudioState["settingsTab"] });
    if (r.tab && r.sheet === "motion" && MOTION_TABS.includes(r.tab)) useStudio.setState({ motionTab: r.tab as StudioState["motionTab"] });
    useStudio.getState().setSheet((r.sheet ?? null) as Sheet);
    return true;
  } finally { queueMicrotask(() => { applying = false; }); }
}

const readLocation = (): Route => {
  if (hashMode()) { const h = location.hash.replace(/^#/, ""); const [p, q = ""] = h.split("?"); return parseRoute(p ?? "", q ? `?${q}` : ""); }
  return parseRoute(location.pathname.slice(base.length - 1), location.search);
};
const hrefOf = (r: Route) => (hashMode() ? `${location.pathname}${location.search}#/${formatRoute(r)}` : `${base}${formatRoute(r)}`);
const key = (r: Route) => `${r.project ?? ""}|${r.workspace ?? ""}|${r.view ?? ""}|${r.page ?? ""}`;

let started = false;
/** Keep the address bar and the studio in step. Call once at boot, after projects are loaded. */
export function startNav(opts: { openCloud?: (id: string) => Promise<boolean>; view?: () => "" | "profile"; setView?: (v: "" | "profile") => void; subscribeView?: (fn: () => void) => void } = {}): void {
  if (started || typeof window === "undefined") return;
  started = true;
  if (opts.view) viewOf = opts.view;
  if (!hashMode()) { const m = /^(.*?\/)(p\/[^/]+.*|profile\/?)$/.exec(location.pathname); base = m ? m[1]! : location.pathname.replace(/[^/]*$/, ""); }
  let last = readLocation();
  // Boot: the address wins (a refresh lands where you were).
  if (last.project || last.view) void applyRoute(last, opts).then((ok) => { if (!ok) { last = {}; history.replaceState(history.state, "", hrefOf({})); } });
  let pending = false;
  const sync = () => {
    if (applying || pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (applying) return;
      const r = currentRoute();
      const href = hrefOf(r);
      const now = hashMode() ? `${location.pathname}${location.search}${location.hash}` : `${location.pathname}${location.search}`;
      if (href === now) return;
      if (key(r) !== key(last)) history.pushState({ jxcode: 1 }, "", href); else history.replaceState({ jxcode: 1 }, "", href);
      last = r;
    });
  };
  useStudio.subscribe(sync);
  useNav.subscribe(sync);
  opts.subscribeView?.(sync);
  window.addEventListener("popstate", () => { last = readLocation(); void applyRoute(last, opts); });
}
