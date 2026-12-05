import type { UiControl } from "../../../../packages/mcp/src/power.ts";
import { findNode } from "../../../../packages/core/src/index.ts";
import { useStudio, type Sheet, type Workspace } from "../state.ts";

/** v2.2b: the studio's view as a tool (JXCode Agent + connected agents): workspace, page, selection, device, panels. */
const WORKSPACES: Workspace[] = ["design", "data", "logic", "users", "store", "integrations", "agents", "analytics", "plugins"];
const SHEETS = ["add", "layers", "inspect", "pages", "theme", "settings", "issues", "more", "assets", "page", "breakpoints", "translations", "motion", "html", "code", "import", "verify", "share", "comments", "branches", "aipaste"];
const SETTINGS_TABS = ["general", "seo", "code", "versions", "languages", "git"];

export function studioUi(): UiControl {
  return {
    state() {
      const s = useStudio.getState(); const p = s.project;
      const pg = p?.pages.find((x) => x.id === s.pageId);
      const sel = p && s.selectedId ? findNode(p, s.selectedId) : null;
      return {
        workspace: s.workspace, page: pg ? { id: pg.id, name: pg.name, route: pg.route } : null,
        selected: sel ? { id: sel.node.id, type: sel.node.type } : null,
        device: s.device, mode: s.mode, panel: s.sheet, zoom: s.zoom || "fit", board: s.board, codeView: s.codeView,
        settingsTab: s.settingsTab, logic: s.logicSel, data: s.dataSel,
        workspaces: WORKSPACES, panels: SHEETS,
      };
    },
    set(a) {
      const s = useStudio.getState(); const p = s.project; const did: string[] = [];
      if (!p) throw new Error("No project is open");
      if (a.workspace !== undefined) {
        const w = String(a.workspace).toLowerCase() as Workspace;
        if (!WORKSPACES.includes(w)) throw new Error(`Workspaces: ${WORKSPACES.join(", ")}`);
        s.setWorkspace(w); did.push(`Opened ${w}`);
      }
      if (a.page !== undefined) {
        const r = String(a.page); const pg = p.pages.find((x) => x.id === r || x.route === r || x.name.toLowerCase() === r.toLowerCase());
        if (!pg) throw new Error(`No page ${r}`);
        useStudio.getState().setPage(pg.id); did.push(`Page ${pg.name}`);
      }
      if (a.select !== undefined) {
        const id = String(a.select);
        if (id === "none" || !id) useStudio.getState().select(null);
        else {
          const hit = p.pages.find((pg) => findNode({ ...p, pages: [pg] }, id));
          if (!hit) throw new Error(`No layer ${id}`);
          if (useStudio.getState().pageId !== hit.id) useStudio.getState().setPage(hit.id);
          useStudio.getState().select(id);
        }
        did.push(id === "none" ? "Cleared the selection" : `Selected ${id}`);
      }
      if (a.device !== undefined) { useStudio.getState().setDevice(String(a.device)); did.push(`Device ${String(a.device)}`); }
      if (a.mode !== undefined) {
        const m = String(a.mode); if (m !== "edit" && m !== "preview") throw new Error("mode is edit or preview");
        useStudio.getState().setMode(m); did.push(m === "preview" ? "Preview" : "Edit mode");
      }
      if (a.settingsTab !== undefined) {
        const t = String(a.settingsTab); if (!SETTINGS_TABS.includes(t)) throw new Error(`Settings tabs: ${SETTINGS_TABS.join(", ")}`);
        useStudio.getState().setSettingsTab(t as never); if (a.panel === undefined) { useStudio.getState().setSheet("settings"); did.push("Settings"); }
      }
      if (a.panel !== undefined) {
        const v = String(a.panel);
        if (v !== "none" && !SHEETS.includes(v)) throw new Error(`Panels: ${SHEETS.join(", ")}`);
        useStudio.getState().setSheet((v === "none" ? null : v) as Sheet); did.push(v === "none" ? "Closed the panel" : `Opened ${v}`);
      }
      if (a.zoom !== undefined) { useStudio.getState().setZoom(Number(a.zoom)); did.push(`Zoom ${Number(a.zoom) || "fit"}`); }
      if (a.board !== undefined) { useStudio.getState().setBoard(!!a.board); did.push(a.board ? "Board on" : "Board off"); }
      if (a.codeView !== undefined) { useStudio.getState().setCodeView(!!a.codeView); did.push(a.codeView ? "Code view on" : "Code view off"); }
      if (a.logic !== undefined) { useStudio.getState().setWorkspace("logic"); useStudio.getState().setLogicSel(String(a.logic) || null); did.push("Opened in Logic"); }
      if (a.data !== undefined) {
        const id = String(a.data); const c = p.data.collections.find((x) => x.id === id || x.name.toLowerCase() === id.toLowerCase());
        if (!c) throw new Error(`No collection ${id}`);
        useStudio.getState().setWorkspace("data"); useStudio.getState().setDataSel({ kind: "collection", id: c.id }); did.push(`Opened ${c.name}`);
      }
      return did;
    },
  };
}
