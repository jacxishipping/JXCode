/** v2.5f the studio's addresses, parsed and written (no studio state here, so it's testable on its own). */
import type { Workspace } from "./state.ts";

export const WORKSPACES: Workspace[] = ["design", "data", "logic", "users", "store", "integrations", "agents", "analytics", "plugins"];
export const SHEETS = ["add", "layers", "inspect", "pages", "theme", "settings", "issues", "more", "assets", "page", "breakpoints", "translations", "motion", "html", "code", "import", "verify", "share", "comments", "branches", "aipaste"];

export interface Route { project?: string; workspace?: Workspace; page?: string; sheet?: string; sel?: string; item?: string; preview?: boolean; view?: "profile"; left?: string; right?: string; tab?: string }
export const LEFT_DEFAULT = "add", LEFT = ["add", "layers", "pages", "assets"], SETTINGS_TABS = ["general", "seo", "code", "versions", "languages", "git"], MOTION_TABS = ["animations", "pages", "cursor"];

export function parseRoute(path: string, search: string): Route {
  const r: Route = {};
  const parts = path.split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const at = parts.indexOf("p");
  if (at >= 0 && parts[at + 1]) {
    r.project = parts[at + 1];
    const ws = parts[at + 2] as Workspace | undefined;
    if (ws && WORKSPACES.includes(ws)) r.workspace = ws;
  } else if (parts[parts.length - 1] === "profile") r.view = "profile";
  const q = new URLSearchParams(search);
  const take = (k: string) => { const v = q.get(k); return v && v.length < 200 ? v : undefined; };
  const page = take("page"), sheet = take("sheet"), sel = take("sel"), item = take("item"), left = take("left"), right = take("right"), tab = take("tab");
  if (left && LEFT.includes(left)) r.left = left;
  if (right === "theme") r.right = right;
  if (tab && (SETTINGS_TABS.includes(tab) || MOTION_TABS.includes(tab))) r.tab = tab;
  if (page) r.page = page;
  if (sheet && SHEETS.includes(sheet)) r.sheet = sheet;
  if (sel) r.sel = sel;
  if (item) r.item = item;
  if (q.get("preview") === "1") r.preview = true;
  return r;
}

export function formatRoute(r: Route): string {
  let path = r.project ? `p/${encodeURIComponent(r.project)}${r.workspace && r.workspace !== "design" ? `/${r.workspace}` : ""}` : r.view === "profile" ? "profile" : "";
  const q = new URLSearchParams();
  if (r.project) {
    if (r.page) q.set("page", r.page);
    if (r.sheet) q.set("sheet", r.sheet);
    if (r.sel) q.set("sel", r.sel);
    if (r.item) q.set("item", r.item);
    if (r.preview) q.set("preview", "1");
    if (r.left) q.set("left", r.left);
    if (r.right) q.set("right", r.right);
    if (r.tab) q.set("tab", r.tab);
  }
  const qs = q.toString();
  return `${path}${qs ? `?${qs}` : ""}`;
}

