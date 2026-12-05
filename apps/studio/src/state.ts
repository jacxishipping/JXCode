import { create } from "zustand";
import { canPublish, cloudSignedIn, onLibraryItems, publishItem, pullFiles, syncLibraries, targetLib, unpublishItem, useLibs } from "./account/libraries.ts";
import { AB } from "../../../packages/compiler-react/runtime/logic.tsx";
import { maybeAutoVersion, snapshotOnOpen } from "./versions.ts";
import { projectRecovery } from "./project-recovery.ts";
import { trySaveProjects } from "./project-storage.ts";
import { codeComponentById, htmlLeaf, isSvgRoot, randomStarter, starterPhoto } from "../../../packages/core/src/index.ts";
import { formNames, addSubmission, removeSubmissions, addOutbox, clearOutbox as clearMail, emailsForForm, addAuthPages, authLayers, setComponentTransition, swapInstance, updateStyle, classFromNode, applyClass, removeClass, renameStyleClass, deleteStyleClass, addStarterTextStyles, addSwatch, updateSwatch, deleteSwatch, updateStyleClass, sectionById,
  createNode, duplicateNode, findNode, insertNode, moveNode, removeNode, updateProps, addPage, removePage,
  coreRegistry, setBreakpointStyle, setBreakpointEffects, setEffects as setFx, setPropPath, renameNode, wrapInStack, unwrapNode, cloneNode, effectiveStyle,
  createComponent, detachInstance, addVariant, setVariantStyle, addComponentProp, setInstanceValue as setInstVal, setBinding, insertableInstance,
  pruneComponents, componentOf, rowsOf, toKey, setLocked, wrapManyInStack, removeMany, pasteStyle,
  previewWidth, deviceFamily, DEVICE_PRESETS, DEVICE_PREVIEW, PRESET_ALIASES, defaultPreset, clampViewport, setTranslation, isTranslatablePath, translatingTo, packComponent, unpackComponent, masterHash, setVariantMaxWidth, breakpointById,
  type Node, type Page, type Project, type StyleTokens, type Effects, type ComponentPropType, type LibraryItem, type VariantDef,
} from "../../../packages/core/src/index.ts";

/** Breakpoint id: "desktop" | "tablet" | "phone" or a custom one (project.breakpoints). */
export type Device = string;
export type Sheet = null | "add" | "layers" | "inspect" | "pages" | "theme" | "settings" | "issues" | "more" | "assets" | "page" | "breakpoints" | "translations" | "motion" | "html" | "code" | "import" | "verify" | "share" | "comments" | "branches" | "aipaste";
/** v1.3a: set by the cloud module: projects this account may only view (shared as viewer). */
export const viewOnly = { check: (_id: string): boolean => false };
/** Interactive state forced on the canvas so you can style it. */
export type ForcedState = { id: string; state: "focus" | "disabled" | "current" } | null;
export type Appearance = "light" | "dark" | "system";
export type Workspace = "design" | "data" | "logic" | "users" | "store" | "integrations" | "agents" | "analytics" | "plugins";
export type DataSel = { kind: "collection" | "state" | "form" | "sources"; id: string } | null;

export const DEVICE_WIDTH: Record<string, number> = { ...DEVICE_PREVIEW };
/** The screen size each built-in device previews at: a real device preset or a custom w × h. */
export type Family = "desktop" | "tablet" | "phone";
export interface Viewport { preset: string; w: number; h: number }
export type Viewports = Record<Family, Viewport>;
const isFamily = (d: string): d is Family => d === "desktop" || d === "tablet" || d === "phone";
export function defaultViewports(): Viewports {
  const v = (f: Family) => { const d = defaultPreset(f); return { preset: d.id, w: d.w, h: d.h }; };
  return { desktop: v("desktop"), tablet: v("tablet"), phone: v("phone") };
}
function cleanViewports(raw: unknown): Viewports {
  const out = defaultViewports();
  if (raw && typeof raw === "object") for (const f of ["desktop", "tablet", "phone"] as Family[]) {
    const r = (raw as Record<string, Partial<Viewport>>)[f];
    if (!r) continue;
    const id = r.preset ? (PRESET_ALIASES[r.preset] ?? r.preset) : r.preset;
    const preset = DEVICE_PRESETS.find((d) => d.id === id && d.family === f);
    out[f] = preset ? { preset: preset.id, w: preset.w, h: preset.h } : { preset: "custom", ...clampViewport(f, Number(r.w), Number(r.h)) };
  }
  return out;
}
/** Canvas width for a breakpoint (built-in devices use the chosen size; custom breakpoints preview at their own width). */
export const deviceWidth = (p: Project | null | undefined, d: Device) => (isFamily(d) ? useStudio.getState().viewports[d].w : previewWidth(p, d));
/** Screen height the canvas shows a breakpoint at (custom breakpoints use their family's height). */
export const deviceHeight = (p: Project | null | undefined, d: Device) => useStudio.getState().viewports[isFamily(d) ? d : deviceFamily(p, d)].h;


// ---- v2.5f shared library (JXCode Cloud when signed in) ----
function insertItem(item: LibraryItem) {
  const st = useStudio.getState();
  if (!st.project) return;
  const had = (st.project.components ?? []).some((c) => c.library?.id === item.id);
  let cid = "";
  if (st.commit((p) => { const r = unpackComponent(p, item); cid = r.componentId; return r.project; })) {
    if (had) st.flash(`Updated "${item.name}" to v${item.version}: every copy follows`);
    else st.addBlock(`component.instance:${cid}`);
  }
}
function removeLocal(itemId: string) {
  const next = loadLibrary().filter((x) => x.id !== itemId);
  saveLibrary(next);
  useStudio.setState({ library: next });
  useStudio.getState().flash("Removed from your library (projects keep their copies)");
}
async function cloudPublish(cid: string, force: boolean) {
  const st = useStudio.getState();
  const project = st.project;
  const def = project && componentOf(project, cid);
  if (!project || !def) return;
  const prev = def.library?.id ? loadLibrary().find((x) => x.id === def.library!.id) : undefined;
  const lib = def.library?.lib ?? prev?.lib ?? targetLib()?.id;
  if (!lib) { st.flash("Your libraries are still loading: try again in a moment"); void syncLibraries(); return; }
  if (!canPublish(lib)) { st.flash("You can use this library but not publish to it"); return; }
  let item: LibraryItem;
  try { item = packComponent(project, cid, prev); } catch (e) { st.flash((e as Error).message); return; }
  try {
    const got = await publishItem({ ...item, lib }, lib, def.library?.version ?? prev?.version ?? 0, force);
    const hash = masterHash(def); // the library link isn't part of it, so this is what was just published
    useStudio.getState().commit((p) => ({ ...p, version: p.version + 1, components: (p.components ?? []).map((c) => (c.id === cid ? { ...c, library: { id: got.id, version: got.version, lib, hash } } : c)) }));
    const name = useLibs.getState().libs.find((l) => l.id === lib)?.name ?? "your library";
    useStudio.getState().flash(got.version > 1 ? `Published "${item.name}" v${got.version} to ${name}` : `"${item.name}" is in ${name}: insert it in any project${name === "Personal" ? ", on any device" : ""}`);
  } catch (e) {
    const err = e as Error & { status?: number };
    if (err.status === 409) {
      // The choice (Update first / Publish anyway) lives on the component: open it so it's right there.
      useStudio.setState({ libConflict: { cid, message: err.message } });
      if (useStudio.getState().pageId !== `cmp:${cid}`) useStudio.getState().editComponent(cid);
      useStudio.setState({ sheet: typeof innerWidth === "number" && innerWidth < 800 ? "inspect" : null, rightTab: "inspect" });
      useStudio.getState().flash(err.message);
    }
    else useStudio.getState().flash(err.message);
  }
}
onLibraryItems((items) => useStudio.setState({ library: items }));

// ---- Shared component library (lives on this device, shared by every project) ----
const LS_LIBRARY = "nb.library.v1";
export function loadLibrary(): LibraryItem[] {
  try { return JSON.parse(localStorage.getItem(LS_LIBRARY) || "[]"); } catch { return []; }
}
function saveLibrary(list: LibraryItem[]) {
  try { localStorage.setItem(LS_LIBRARY, JSON.stringify(list)); } catch { /* storage full */ }
}

interface SavedProject { id: string; name: string; updated: number; project: Project }

const LS_PROJECTS = "nb.projects.v1";
const LS_PREFS = "nb.prefs.v1";

export function loadProjects(): SavedProject[] {
  try { return JSON.parse(localStorage.getItem(LS_PROJECTS) || "[]"); } catch { return []; }
}
function saveProjects(list: SavedProject[]) {
  try { return trySaveProjects(localStorage, LS_PROJECTS, list); } catch { return false; }
}
function loadPrefs(): { appearance: Appearance; viewports: Viewports; realScale: boolean } {
  try { const r = { appearance: "system" as Appearance, ...JSON.parse(localStorage.getItem(LS_PREFS) || "{}") }; return { appearance: r.appearance, viewports: cleanViewports(r.viewports), realScale: r.realScale !== false }; } catch { return { appearance: "system", viewports: defaultViewports(), realScale: true }; }
}
function savePrefs(patch: Partial<{ appearance: Appearance; viewports: Viewports; realScale: boolean }>) {
  try { localStorage.setItem(LS_PREFS, JSON.stringify({ ...loadPrefs(), ...patch })); } catch { /* storage full */ }
}

export interface StudioState {
  screen: "home" | "editor";
  projects: SavedProject[];
  project: Project | null;
  past: Project[];
  future: Project[];
  pageId: string;
  selectedId: string | null;
  device: Device;
  mode: "edit" | "preview";
  sheet: Sheet;
  leftTab: "add" | "layers" | "pages" | "assets";
  /** Page whose SEO + settings sheet is open. */
  pageSettings: string | null;
  openPageSettings(id: string | null): void;
  /** Settings sheet tab. */
  settingsTab: "general" | "seo" | "code" | "versions" | "languages" | "git";
  setSettingsTab(t: StudioState["settingsTab"]): void;
  /** Motion sheet: tab + the animation being edited. */
  motionTab: "animations" | "pages" | "cursor";
  setMotionTab(t: StudioState["motionTab"]): void;
  motionAnim: string | null;
  setMotionAnim(id: string | null): void;
  openMotion(tab?: StudioState["motionTab"], animId?: string): void;
  /** Language being edited ("" = the default). Text edits in another language become translations. */
  editLocale: string;
  setEditLocale(code: string): void;
  forceState: ForcedState;
  setForceState(f: ForcedState): void;
  library: LibraryItem[];
  publishComponent(cid: string): void;
  insertFromLibrary(itemId: string): void;
  removeFromLibrary(itemId: string): void;
  /** v2.5f someone published a newer version since you started: update first, or publish anyway */
  libConflict: { cid: string; message: string } | null;
  publishAnyway(cid: string): void;
  /** v2.5f keep this project's edited copy; no update nudges until the next version */
  keepMine(cid: string): void;
  setContainerWidth(vid: string, width: number): void;
  rightTab: "inspect" | "theme";
  appearance: Appearance;
  /** Screen size per built-in device (a studio preference, not part of the project). */
  viewports: Viewports;
  /** Pick a device preset, or "custom" with a width + height (kept inside the device's breakpoint band). */
  setViewport(family: Family, v: { preset: string; w?: number; h?: number }): void;
  /** Real-world scale: phones, tablets + laptops keep their true sizes next to each other (off = fill the canvas). */
  realScale: boolean;
  setRealScale(on: boolean): void;
  toast: string | null;
  workspace: Workspace;
  dataSel: DataSel;
  logicSel: string | null;
  setWorkspace(w: Workspace): void;
  setDataSel(s: DataSel): void;
  setLogicSel(id: string | null): void;
  /** v1.0l: which A/B variant Preview shows per test key (unset = the original, or the winner once done). */
  abPreview: Record<string, string>;
  setAbPreview(key: string, variant: string | null): void;
  ctxMenu: { x: number; y: number; nodeId: string } | null;
  palette: boolean | string;
  setCtxMenu(m: { x: number; y: number; nodeId: string } | null): void;
  setPalette(open: boolean | string): void;
  setFx(id: string, patch: Partial<Effects>): void;
  setPath(id: string, path: string, value: unknown): void;
  rename(id: string, name: string): void;
  wrap(id: string): void;
  unwrap(id: string): void;
  copy(id: string): void;
  cut(id: string): void;
  paste(): void;
  toggleHidden(id: string): void;
  selectParent(): void;
  // multi-select, zoom, lock, style clipboard
  extra: string[];
  zoom: number;
  allDevices: boolean;
  /** Board view: every page × breakpoint on one infinite canvas. */
  board: boolean;
  /** v1.1v: the code view next to the canvas. */
  codeView: boolean;
  findOpen: boolean;
  /** Style class being edited from the Style tab (null = edit the layer itself). */
  styleTarget: string | null;
  setStyleTarget(id: string | null): void;
  rulers: boolean;
  toggleRulers(): void;
  /** Preview form entries (kept out of undo history). */
  /** Records the entry (and the emails it would send). Returns how many emails. */
  recordSubmission(form: string, values: Record<string, unknown>, page?: string): number;
  /** Preview checkout: keep the test order (survives undo/redo like submissions). */
  recordOrder(order: import("../../../packages/core/src/types.ts").PreviewOrder): void;
  clearOutbox(form?: string): void;
  /** "Preview as": test account id, null = signed out. */
  previewUser: string | null;
  setPreviewUser(id: string | null): void;
  deleteSubmissions(ids: string[] | "all", form?: string): void;
  classFromSelection(name: string, kind?: "text" | "style"): void;
  applyClassTo(nodeId: string, clsId: string, exclusiveKind?: "text"): void;
  removeClassFrom(nodeId: string, clsId: string): void;
  renameClass(id: string, name: string): void;
  deleteClass(id: string): void;
  addTextStyles(): void;
  newSwatch(name: string, value: string): void;
  editSwatch(id: string, patch: { name?: string; value?: string }): void;
  removeSwatch(id: string): void;
  setAllDevices(on: boolean): void;
  setBoard(on: boolean): void;
  setCodeView(on: boolean): void;
  setFindOpen(on: boolean): void;
  toggleSelect(id: string): void;
  selectMany(ids: string[]): void;
  selectSiblings(): void;
  setZoom(z: number): void;
  zoomBy(f: number): void;
  lock(ids: string[], locked: boolean): void;
  copyStyle(id: string): void;
  pasteStyleTo(ids: string[]): void;
  removeSelection(): void;
  duplicateSelection(): void;
  groupSelection(): void;
  // components + CMS
  variantId: string;
  returnPageId: string | null;
  previewItems: Record<string, string>;
  makeComponent(id: string): void;
  editComponent(cid: string, variantId?: string): void;
  exitComponent(): void;
  detach(id: string): void;
  newVariant(state?: VariantDef["state"], opts?: { maxWidth?: number }): void;
  setTransition(ms: number): void;
  swap(id: string, cid: string): void;
  exposeColor(nodeId: string, path: "background" | "color" | "borderColor"): void;
  setVariantId(vid: string): void;
  exposeProp(nodeId: string, path: string, label: string, type: ComponentPropType, options?: string[]): void;
  setInstanceValue(id: string, key: string, value: unknown): void;
  setInstanceBind(id: string, key: string, path: string | null): void;
  newCmsPage(collectionId: string): void;
  setPreviewItem(pageId: string, recordId: string): void;
  open(p: Project): void;
  goHome(): void;
  deleteProject(id: string): void;
  commit(fn: (p: Project) => Project, opts?: { select?: string | null; coalesce?: string }): boolean;
  undo(): void;
  redo(): void;
  select(id: string | null): void;
  setPage(id: string): void;
  setDevice(d: Device): void;
  setMode(m: "edit" | "preview"): void;
  setSheet(s: Sheet): void;
  setLeftTab(t: StudioState["leftTab"]): void;
  setRightTab(t: StudioState["rightTab"]): void;
  setAppearance(a: Appearance): void;
  flash(msg: string): void;
  // high level edits
  addBlock(type: string, target?: { parentId: string; index: number }): void;
  /** Insert a ready-made layer next to the selection (or into the selected layout). */
  addNode(node: Node): void;
  /** Insert several layers in a row (pasted HTML). */
  addNodes(nodes: Node[]): void;
  moveTo(id: string, parentId: string, index: number): void;
  remove(id: string): void;
  duplicate(id: string): void;
  setProps(id: string, patch: Record<string, unknown>): void;
  setStyle(id: string, patch: StyleTokens): void;
  setBind(id: string, prop: string, path: string | null): void;
  nudge(id: string, dir: -1 | 1): void;
  newPage(name: string, route: string): void;
  deletePage(id: string): void;
  updateProject(patch: Partial<Project>): void;
}

let lastCoalesce: { key: string; at: number } | null = null;
let clipboard: Node | null = null;
let styleClipboard: Pick<Node, "style" | "responsive" | "effects" | "responsiveEffects"> | null = null;
let multiChange = false;
let fitScale = 1;
/** Canvas reports its fit-to-width scale so zoom steps start from what you see. */
export const setFitScale = (s: number) => { fitScale = s; };
let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** Canvas color of a layer as a theme token when it matches one, else hex. */
function guessColor(project: Project, nodeId: string, path: "background" | "color" | "borderColor"): string | undefined {
  // On the board several canvases are mounted: prefer the one being edited, else any that shows the layer.
  const frames = [...document.querySelectorAll<HTMLIFrameElement>("iframe[title=Canvas]")].sort((a, b) => Number(!!b.dataset.active) - Number(!!a.dataset.active));
  const doc = frames.map((f) => f.contentDocument).find((d) => d?.querySelector(`[data-nid="${nodeId}"]`));
  const el = doc?.querySelector(`[data-nid="${nodeId}"]`);
  if (!el || !doc?.defaultView) return undefined;
  const cs = doc.defaultView.getComputedStyle(el);
  const raw = path === "background" ? cs.backgroundColor : path === "color" ? cs.color : cs.borderTopColor;
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(raw);
  if (!m) return undefined;
  if (m[4] !== undefined && Number(m[4]) === 0) return "transparent";
  const hex = "#" + [m[1], m[2], m[3]].map((x) => Math.round(Number(x)).toString(16).padStart(2, "0")).join("");
  for (const [k, v] of Object.entries(project.theme.colors)) if (v.toLowerCase() === hex) return `color.${k}`;
  for (const sw of project.theme.swatches ?? []) if (sw.value.toLowerCase() === hex) return `color.${sw.id}`;
  return hex.toUpperCase();
}

export const useStudio = create<StudioState>((set, get) => ({
  screen: "home",
  projects: loadProjects(),
  project: null,
  past: [],
  future: [],
  pageId: "",
  selectedId: null,
  device: typeof window !== "undefined" && window.innerWidth < 760 ? "phone" : "desktop",
  mode: "edit",
  sheet: null,
  leftTab: "add",
  pageSettings: null,
  openPageSettings(id) { set({ pageSettings: id, sheet: id ? "page" : null }); },
  settingsTab: "general",
  setSettingsTab(settingsTab) { set({ settingsTab }); },
  motionTab: "animations",
  setMotionTab(motionTab) { set({ motionTab }); },
  motionAnim: null,
  setMotionAnim(motionAnim) { set({ motionAnim }); },
  openMotion(tab, animId) { set({ sheet: "motion", motionTab: tab ?? get().motionTab, ...(animId ? { motionAnim: animId } : {}) }); },
  editLocale: "",
  setEditLocale(code) {
    const p = get().project;
    set({ editLocale: translatingTo(p, code) });
  },
  forceState: null,
  setForceState(forceState) { set({ forceState }); },
  library: typeof localStorage === "undefined" ? [] : loadLibrary(),
  libConflict: null,
  publishAnyway(cid) { set({ libConflict: null }); void cloudPublish(cid, true); },
  keepMine(cid) {
    const { project, library } = get();
    const def = project && componentOf(project, cid);
    const it = def?.library?.id ? library.find((x) => x.id === def.library!.id) : undefined;
    if (!def?.library || !it) return;
    get().commit((p) => ({ ...p, version: p.version + 1, components: (p.components ?? []).map((c) => (c.id === cid ? { ...c, library: { ...c.library!, skip: it.version } } : c)) }));
    get().flash(`Kept your version of "${def.name}": you'll hear about the next update`);
  },
  publishComponent(cid) {
    const { project } = get();
    if (!project) return;
    if (cloudSignedIn()) { void cloudPublish(cid, false); return; }
    const def = componentOf(project, cid);
    if (!def) return;
    const list = loadLibrary();
    const prev = def.library?.id ? list.find((x) => x.id === def.library!.id) : undefined;
    let item: LibraryItem;
    try { item = packComponent(project, cid, prev); } catch (e) { get().flash((e as Error).message); return; }
    const next = [item, ...list.filter((x) => x.id !== item.id)];
    saveLibrary(next);
    set({ library: next });
    // Remember the link so later publishes update the same library item.
    get().commit((p) => ({ ...p, version: p.version + 1, components: (p.components ?? []).map((c) => (c.id === cid ? { ...c, library: { id: item.id, version: item.version } } : c)) }));
    get().flash(prev ? `Updated "${item.name}" in your library (v${item.version})` : `"${item.name}" is in your library: insert it in any project`);
  },
  insertFromLibrary(itemId) {
    const item = loadLibrary().find((x) => x.id === itemId);
    const { project } = get();
    if (!item || !project) return;
    if (item.lib && item.assets.length) { void pullFiles(item).finally(() => insertItem(item)); return; }
    insertItem(item);
  },
  removeFromLibrary(itemId) {
    const item = loadLibrary().find((x) => x.id === itemId);
    if (item?.lib) {
      if (!canPublish(item.lib)) { get().flash("You can use this library but not change it"); return; }
      void unpublishItem(item).then(() => get().flash(`Removed "${item.name}" from the library for everyone (projects keep their copies)`), (e: Error) => get().flash(e.message));
      return;
    }
    removeLocal(itemId);
  },
  setContainerWidth(vid, width) { const { pageId } = get(); if (pageId.startsWith("cmp:")) get().commit((p) => setVariantMaxWidth(p, pageId.slice(4), vid, width), { coalesce: `cqw:${vid}` }); },
  rightTab: "inspect",
  appearance: loadPrefs().appearance,
  viewports: loadPrefs().viewports,
  realScale: loadPrefs().realScale,
  setRealScale(realScale) { set({ realScale, zoom: 0 }); savePrefs({ realScale }); },
  setViewport(family, v) {
    const preset = DEVICE_PRESETS.find((d) => d.id === v.preset && d.family === family);
    const cur = get().viewports[family];
    const next: Viewport = preset ? { preset: preset.id, w: preset.w, h: preset.h } : { preset: "custom", ...clampViewport(family, v.w ?? cur.w, v.h ?? cur.h) };
    const viewports = { ...get().viewports, [family]: next };
    set({ viewports, zoom: 0 });
    savePrefs({ viewports });
  },
  toast: null,
  workspace: "design",
  dataSel: null,
  logicSel: null,
  setWorkspace(workspace) { set({ workspace, sheet: null, mode: "edit" }); },
  setDataSel(dataSel) { set({ dataSel }); },
  setLogicSel(logicSel) { set({ logicSel }); },
  abPreview: {},
  setAbPreview(key, variant) { set((s) => { const next = { ...s.abPreview }; if (variant) next[key] = variant; else delete next[key]; return { abPreview: next }; }); },
  extra: [],
  zoom: 0,
  allDevices: false,
  codeView: (() => { try { return typeof localStorage !== "undefined" && localStorage.getItem("nb.code") === "1"; } catch { return false; } })(),
  board: (() => { try { return typeof localStorage !== "undefined" && localStorage.getItem("nb.board") === "1"; } catch { return false; } })(),
  findOpen: false,
  styleTarget: null,
  setStyleTarget(styleTarget) { set({ styleTarget }); },
  rulers: false,
  toggleRulers() { set({ rulers: !get().rulers }); },
  recordSubmission(form, values, page) {
    const { project, past, future } = get();
    if (!project) return 0;
    const mails = emailsForForm(project, form, values);
    const next = addOutbox(addSubmission(project, { form, values, page }), mails);
    const subs = next.data.submissions;
    const outbox = next.data.outbox;
    const keep = (q: Project) => ({ ...q, data: { ...q.data, submissions: subs, outbox } });
    set({ project: next, past: past.map(keep), future: future.map(keep) });
    persist(next);
    return mails.length;
  },
  recordOrder(order) {
    const { project, past, future } = get();
    if (!project) return;
    const orders = [order, ...(project.data.orders ?? [])].slice(0, 200);
    const keep = (q: Project) => ({ ...q, data: { ...q.data, orders } });
    const next = { ...keep(project), version: project.version + 1 };
    set({ project: next, past: past.map(keep), future: future.map(keep) });
    persist(next);
  },
  clearOutbox(form) {
    const { project, past, future } = get();
    if (!project) return;
    const next = clearMail(project, form);
    const keep = (q: Project) => ({ ...q, data: { ...q.data, outbox: next.data.outbox } });
    set({ project: next, past: past.map(keep), future: future.map(keep) });
    persist(next);
  },
  previewUser: null,
  setPreviewUser(previewUser) { set({ previewUser }); },
  deleteSubmissions(ids, form) {
    const { project, past, future } = get();
    if (!project) return;
    const next = removeSubmissions(project, ids, form);
    const subs = next.data.submissions;
    const keep = (q: Project) => ({ ...q, data: { ...q.data, submissions: subs } });
    set({ project: next, past: past.map(keep), future: future.map(keep) });
    persist(next);
  },
  classFromSelection(name, kind = "style") {
    const { selectedId } = get();
    if (!selectedId) return;
    let id = "";
    if (get().commit((p) => { const r = classFromNode(p, selectedId, name, kind); id = r.id; return r.project; })) {
      set({ styleTarget: kind === "text" ? null : id });
      get().flash(kind === "text" ? `Text style "${name}" created` : `Class "${name}" created. Edits now update every layer using it.`);
    }
  },
  applyClassTo(nodeId, clsId, exclusiveKind) { get().commit((p) => applyClass(p, nodeId, clsId, exclusiveKind ? { exclusiveKind } : {})); },
  removeClassFrom(nodeId, clsId) { if (get().styleTarget === clsId) set({ styleTarget: null }); get().commit((p) => removeClass(p, nodeId, clsId)); },
  renameClass(id, name) { get().commit((p) => renameStyleClass(p, id, name), { coalesce: `rncls:${id}` }); },
  deleteClass(id) { if (get().styleTarget === id) set({ styleTarget: null }); if (get().commit((p) => deleteStyleClass(p, id))) get().flash("Class deleted"); },
  addTextStyles() { if (get().commit((p) => addStarterTextStyles(p))) get().flash("Added 6 text styles"); },
  newSwatch(name, value) { get().commit((p) => addSwatch(p, name, value).project); },
  editSwatch(id, patch) { get().commit((p) => updateSwatch(p, id, patch), { coalesce: `sw:${id}:${Object.keys(patch).join()}` }); },
  removeSwatch(id) { if (get().commit((p) => deleteSwatch(p, id))) get().flash("Color style deleted (layers keep the color)"); },
  setAllDevices(allDevices) { set(allDevices ? { allDevices, board: false } : { allDevices }); },
  setCodeView(codeView) {
    set({ codeView });
    try { localStorage.setItem("nb.code", codeView ? "1" : "0"); } catch { /* */ }
  },
  setBoard(board) {
    set(board ? { board, allDevices: false } : { board });
    try { localStorage.setItem("nb.board", board ? "1" : "0"); } catch { /* */ }
  },
  setFindOpen(findOpen) { set({ findOpen, palette: false }); },
  toggleSelect(id) {
    const { selectedId, extra } = get();
    const all = selectedId ? [...extra, selectedId] : [];
    const next = all.includes(id) ? all.filter((x) => x !== id) : [...all, id];
    multiChange = true;
    set({ selectedId: next.at(-1) ?? null, extra: next.slice(0, -1) });
    multiChange = false;
  },
  selectMany(ids) { multiChange = true; set({ selectedId: ids.at(-1) ?? null, extra: ids.slice(0, -1) }); multiChange = false; },
  selectSiblings() {
    const { project, selectedId } = get();
    const page = currentPage(get());
    const hit = project && selectedId ? findNode(project, selectedId) : undefined;
    const kids = (hit?.parent ?? page?.root)?.children ?? [];
    get().selectMany(kids.filter((k) => !k.locked).map((k) => k.id));
  },
  setZoom(zoom) { set({ zoom: zoom ? Math.min(4, Math.max(0.1, zoom)) : 0 }); },
  zoomBy(f) { const z = get().zoom || fitScale; get().setZoom(Math.round(z * f * 100) / 100); },
  lock(ids, locked) { if (get().commit((p) => setLocked(p, ids, locked))) get().flash(locked ? "Locked: pick it from Layers to edit" : "Unlocked"); },
  copyStyle(id) {
    const hit = findNode(get().project!, id);
    if (!hit) return;
    styleClipboard = structuredClone({ style: hit.node.style, responsive: hit.node.responsive, effects: hit.node.effects, responsiveEffects: hit.node.responsiveEffects });
    get().flash("Style copied");
  },
  pasteStyleTo(ids) {
    if (!styleClipboard) { get().flash("Copy a style first (Ctrl+Alt+C)"); return; }
    const look = styleClipboard;
    if (get().commit((p) => pasteStyle(p, ids, look))) get().flash(`Style pasted on ${ids.length} layer${ids.length > 1 ? "s" : ""}`);
  },
  removeSelection() {
    const ids = selectionOf(get());
    if (ids.length <= 1) { if (ids[0]) get().remove(ids[0]); return; }
    if (get().commit((p) => removeMany(p, ids), { select: null })) get().flash(`Deleted ${ids.length} layers`);
  },
  duplicateSelection() {
    const ids = selectionOf(get());
    if (ids.length <= 1) { if (ids[0]) get().duplicate(ids[0]); return; }
    const before = new Set(ids);
    if (get().commit((p) => ids.reduce((q, id) => duplicateNode(q, id), p))) {
      const copies: string[] = [];
      for (const id of ids) { const h = findNode(get().project!, id); const c = h?.parent?.children?.[h.index + 1]; if (c && !before.has(c.id)) copies.push(c.id); }
      get().selectMany(copies);
      get().flash(`Duplicated ${ids.length} layers`);
    }
  },
  groupSelection() {
    const ids = selectionOf(get());
    if (ids.length <= 1) { if (ids[0]) get().wrap(ids[0]); return; }
    let stackId = "";
    if (get().commit((p) => { const r = wrapManyInStack(p, ids); stackId = r.stackId; return r.project; }, { select: null })) { set({ selectedId: stackId, extra: [] }); get().flash(`Grouped ${ids.length} layers in a stack`); }
  },
  variantId: "",
  returnPageId: null,
  previewItems: {},
  makeComponent(id) {
    let cid = "", inst = "";
    if (get().commit((p) => { const r = createComponent(p, id); cid = r.componentId; inst = r.instanceId; return r.project; }, { select: null })) {
      set({ selectedId: inst });
      get().flash(`Component "${componentOf(get().project!, cid)?.name}" created. Double-click it to edit.`);
    }
  },
  editComponent(cid, variantId = "") {
    const { pageId } = get();
    set({ returnPageId: pageId.startsWith("cmp:") ? get().returnPageId : pageId, pageId: `cmp:${cid}`, selectedId: null, variantId, workspace: "design", mode: "edit", ctxMenu: null });
  },
  exitComponent() {
    const { returnPageId, project } = get();
    set({ pageId: returnPageId && project?.pages.some((p) => p.id === returnPageId) ? returnPageId : project!.pages[0]!.id, selectedId: null, variantId: "", returnPageId: null });
  },
  detach(id) {
    let nid = "";
    if (get().commit((p) => { const r = detachInstance(p, id); nid = r.nodeId; return r.project; })) { set({ selectedId: nid }); get().flash("Detached: it's a normal layer now"); }
  },
  newVariant(state, opts) {
    const { pageId } = get();
    if (!pageId.startsWith("cmp:")) return;
    let vid = "";
    if (get().commit((p) => { const r = addVariant(p, pageId.slice(4), "Variant", state, opts); vid = r.variantId; return r.project; }) || vid) set({ variantId: vid });
    const msg: Record<string, string> = {
      hover: "Hover state: restyle layers, it plays when people hover any copy",
      pressed: "Pressed state: restyle layers, it plays while people press any copy",
      active: "Active state: shows on copies marked Active, or links to the page you're on",
      disabled: "Disabled state: shows on copies marked Disabled",
      container: "Container size: restyle for when a copy is this narrow (works inside any layout)",
    };
    if (state) get().flash(msg[state] ?? "State added");
  },
  setTransition(ms) { const { pageId } = get(); if (pageId.startsWith("cmp:")) get().commit((p) => setComponentTransition(p, pageId.slice(4), ms), { coalesce: `ctrans:${pageId}` }); },
  swap(id, cid) { if (get().commit((p) => swapInstance(p, id, cid))) get().flash("Swapped. Matching props and slot content came along."); },
  exposeColor(nodeId, path) {
    const { pageId, project } = get();
    if (!pageId.startsWith("cmp:") || !project) return;
    const hit = findNode(project, nodeId);
    if (!hit) return;
    const own = (hit.node.style as Record<string, unknown> | undefined)?.[path];
    // No color of its own yet: pin what the canvas shows (as a theme color when it matches) so the prop has a default.
    const base = own === undefined ? guessColor(project, nodeId, path) : undefined;
    const label = path === "background" ? "Fill" : path === "color" ? "Text color" : "Border color";
    let key = "";
    if (get().commit((p) => {
      const q = base !== undefined ? updateStyle(p, nodeId, { [path]: base }) : p;
      const r = addComponentProp(q, pageId.slice(4), { nodeId, kind: "style", path }, label, "color");
      key = r.key; return r.project;
    })) get().flash(`"${label}" is now a component prop (${key})`);
  },
  setVariantId(variantId) { set({ variantId }); },
  exposeProp(nodeId, path, label, type, options) {
    const { pageId } = get();
    if (!pageId.startsWith("cmp:")) return;
    let key = "";
    const kind = type === "boolean" ? "visible" : type === "slot" ? "slot" : type === "color" ? "style" : "prop";
    if (get().commit((p) => { const r = addComponentProp(p, pageId.slice(4), { nodeId, kind, path }, label, type, { options }); key = r.key; return r.project; }))
      get().flash(type === "slot" ? `"${label}" is a slot: each copy can drop its own layers in` : `"${label}" is now a component prop (${key})`);
  },
  setInstanceValue(id, key, value) {
    const { project, editLocale } = get();
    const loc = translatingTo(project, editLocale);
    if (loc && (typeof value === "string" || value === undefined)) {
      const own = project && findNode(project, id)?.node.props.values as Record<string, unknown> | undefined;
      if (typeof own?.[key] === "string") { get().commit((p) => setTranslation(p, loc, `${id}.values.${key}`, String(value ?? "")), { coalesce: `tr:${loc}:${id}:${key}` }); return; }
    }
    get().commit((p) => setInstVal(p, id, key, value), { coalesce: `inst:${id}:${key}` });
  },
  setInstanceBind(id, key, path) { get().commit((p) => setBinding(p, id, `values.${key}`, path)); },
  newCmsPage(collectionId) {
    const { project } = get();
    const col = project?.data.collections.find((c) => c.id === collectionId);
    if (!project || !col) return;
    const slug = col.fields.find((f) => f.key === "slug") ? "slug" : "id";
    const base = toKey(col.name, "items").replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    let route = `/${base}/:${slug}`;
    let i = 2;
    while (project.pages.some((p) => p.route === route)) route = `/${base}-${i++}/:${slug}`;
    const single = col.name.replace(/ies$/, "y").replace(/s$/, "") || col.name;
    const pick = (types: string[]) => col.fields.find((f) => types.includes(f.type))?.key;
    const title = col.fields.find((f) => f.type === "text")?.key ?? "id";
    const image = pick(["image"]);
    const long = pick(["longText"]);
    const nav = project.pages.flatMap((pg) => pg.root.children ?? []).find((n) => n.type === "block.navbar");
    const foot = project.pages.flatMap((pg) => pg.root.children ?? []).find((n) => n.type === "block.footer");
    const body = createNode("layout.section", { children: [createNode("layout.container", { style: { maxWidth: 760, gap: "space.4" }, children: [
      createNode("element.link", { props: { label: "← Back", to: "/" } }),
      createNode("element.heading", { props: { level: "1" }, bind: { text: `item.${title}` } }),
      ...(image ? [createNode("element.image", { props: { height: 420, alt: "" }, bind: { src: `item.${image}` } })] : []),
      ...(long ? [createNode("element.text", { props: { size: "lg" }, bind: { text: `item.${long}` } })] : []),
    ] })] });
    let pageId = "";
    const ok = get().commit((p) => {
      let q = addPage(p, single, route);
      const pg = q.pages.at(-1)!;
      pageId = pg.id;
      q = { ...q, pages: q.pages.map((x) => (x.id === pg.id ? { ...x, collection: col.id } : x)) };
      for (const n of [nav && cloneNode(nav), body, foot && cloneNode(foot)].filter(Boolean) as Node[]) q = insertNode(q, pg.root.id, n);
      return q;
    });
    if (ok) { set({ pageId, selectedId: null }); get().flash(`${single} page added: one page per ${single.toLowerCase()}`); }
  },
  setPreviewItem(pageId, recordId) { set({ previewItems: { ...get().previewItems, [pageId]: recordId } }); },
  ctxMenu: null,
  palette: false,
  setCtxMenu(ctxMenu) { set({ ctxMenu }); },
  setPalette(palette) { set({ palette, ctxMenu: null }); },
  setFx(id, patch) {
    const { selectedId, extra } = get();
    const ids = id === selectedId && extra.length ? [id, ...extra] : [id];
    const bp = get().device;
    // v1.0e: on tablet / phone, effects edits become that breakpoint's override.
    get().commit((p) => ids.reduce((q, x) => (bp === "desktop" ? setFx(q, x, patch) : setBreakpointEffects(q, x, bp, patch)), p), { coalesce: `fx:${bp}:${ids.join()}:${Object.keys(patch).join()}` });
  },
  setPath(id, path, value) {
    const { project, editLocale } = get();
    const loc = translatingTo(project, editLocale);
    const hit = loc && project ? findNode(project, id) : undefined;
    if (hit && typeof value === "string" && isTranslatablePath(hit.node, path)) { get().commit((p) => setTranslation(p, loc, `${id}.${path}`, value)); return; }
    get().commit((p) => setPropPath(p, id, path, value));
  },
  rename(id, name) { get().commit((p) => renameNode(p, id, name), { coalesce: `name:${id}` }); },
  wrap(id) {
    let stackId = "";
    if (get().commit((p) => { const r = wrapInStack(p, id); stackId = r.stackId; return r.project; })) { set({ selectedId: stackId }); get().flash("Wrapped in a stack"); }
  },
  unwrap(id) {
    const hit = findNode(get().project!, id);
    const first = hit?.node.children?.[0]?.id ?? null;
    if (get().commit((p) => unwrapNode(p, id))) { set({ selectedId: first }); get().flash("Unwrapped"); }
  },
  copy(id) {
    const hit = findNode(get().project!, id);
    if (!hit) return;
    clipboard = structuredClone(hit.node);
    try { void navigator.clipboard?.writeText(JSON.stringify({ jxcode: 1, node: hit.node })); } catch { /* clipboard blocked */ }
    get().flash(`Copied ${coreRegistry.get(hit.node.type)?.label ?? "layer"}`);
  },
  cut(id) { get().copy(id); get().remove(id); },
  paste() {
    if (!clipboard) { get().flash("Nothing to paste"); return; }
    const { project, pageId, selectedId } = get();
    if (!project) return;
    const page = currentPage(get())!;
    const node = cloneNode(clipboard);
    let parentId = page.root.id;
    let index: number | undefined;
    const hit = selectedId ? findNode(project, selectedId) : undefined;
    if (hit && hit.pageId === pageId && !node.type.startsWith("block.")) {
      if (coreRegistry.get(hit.node.type)?.acceptsChildren && !htmlLeaf(hit.node) && hit.parent) parentId = hit.node.id;
      else if (hit.parent) { parentId = hit.parent.id; index = hit.index + 1; }
    } else if (hit && hit.pageId === pageId) {
      let cur = hit;
      while (cur.parent && cur.parent.id !== page.root.id) cur = findNode(project, cur.parent.id)!;
      index = cur.index + 1;
    }
    if (get().commit((p) => insertNode(p, parentId, node, index), { select: node.id })) get().flash("Pasted");
  },
  toggleHidden(id) {
    const { project, device } = get();
    const hit = project && findNode(project, id);
    if (!hit) return;
    const { pageId, variantId } = get();
    if (pageId.startsWith("cmp:") && variantId && hit.pageId === pageId) {
      const def = componentOf(project, pageId.slice(4));
      const hiddenNow = def?.variants.find((v) => v.id === variantId)?.styles[id]?.hidden === true;
      get().setStyle(id, { hidden: hiddenNow ? undefined : true });
      get().flash(hiddenNow ? "Showing in this variant" : "Hidden in this variant");
      return;
    }
    const now = effectiveStyle(hit.node, device, project).hidden === true;
    get().commit((p) => setBreakpointStyle(p, id, device, { hidden: now ? (device === "desktop" ? undefined : false) : true }));
    const name = device === "desktop" || device === "tablet" || device === "phone" ? device : breakpointById(project, device)?.name ?? device;
    get().flash(now ? `Showing on ${name}` : `Hidden on ${name}`);
  },
  selectParent() {
    const { project, selectedId, pageId } = get();
    const hit = project && selectedId ? findNode(project, selectedId) : undefined;
    const root = currentPage({ project, pageId })?.root.id;
    // Component masters: the root is a real layer (style the card itself), so Escape can climb to it.
    set({ selectedId: hit?.parent && (pageId.startsWith("cmp:") || hit.parent.id !== root) ? hit.parent.id : null });
  },

  open(p) {
    flushSave();
    set({ screen: "editor", project: p, past: [], future: [], pageId: p.pages[0]!.id, selectedId: null, mode: "edit", sheet: null, workspace: "design", dataSel: null, logicSel: null, variantId: "", returnPageId: null, settingsTab: "general", pageSettings: null, editLocale: "", forceState: null,
      device: get().device === "desktop" || get().device === "tablet" || get().device === "phone" ? get().device : "desktop" });
    persist(p);
    void snapshotOnOpen(p);
  },
  goHome() { flushSave(); set({ screen: "home", selectedId: null, sheet: null, mode: "edit", projects: loadProjects() }); },
  deleteProject(id) {
    // v2.5d a project's branches go with it (they were left behind, invisible, and still counted).
    const all = loadProjects();
    const gone = new Set([id, ...all.filter((x) => x.project?.branch?.of === id).map((x) => x.id)]);
    const list = all.filter((x) => !gone.has(x.id));
    saveProjects(list);
    set({ projects: list });
    for (const g of gone) onProjectDeleted.forEach((fn) => { try { fn(g); } catch { /* best effort */ } });
  },

  commit(fn, opts) {
    const { project, past } = get();
    if (!project) return false;
    let next: Project;
    try { next = pruneComponents(fn(project)); } catch (e) { get().flash((e as Error).message); return false; }
    // v1.3c: viewers may comment (only the comments change), nothing else.
    if (viewOnly.check(project.id) && JSON.stringify({ ...next, comments: undefined }) !== JSON.stringify({ ...project, comments: undefined })) { get().flash("View only: ask the owner for edit access"); return false; }
    const now = Date.now();
    const coalesce = opts?.coalesce && lastCoalesce?.key === opts.coalesce && now - lastCoalesce.at < 800;
    lastCoalesce = opts?.coalesce ? { key: opts.coalesce, at: now } : null;
    set({
      project: next,
      past: coalesce ? past : [...past.slice(-199), project],
      future: [],
      ...(opts && "select" in opts ? { selectedId: opts.select ?? null, extra: [] } : {}),
    });
    persist(next);
    return true;
  },
  undo() {
    const { past, project, future } = get();
    const prev = past[past.length - 1];
    if (!prev || !project) return;
    lastCoalesce = null;
    set({ project: prev, past: past.slice(0, -1), future: [...future, project] });
    fixSelection();
    persist(prev);
  },
  redo() {
    const { past, project, future } = get();
    const next = future[future.length - 1];
    if (!next || !project) return;
    lastCoalesce = null;
    set({ project: next, future: future.slice(0, -1), past: [...past, project] });
    fixSelection();
    persist(next);
  },
  select(id) { set({ selectedId: id, extra: [], ...(id !== get().selectedId ? { styleTarget: null } : {}) }); },
  setPage(id) { set({ pageId: id, selectedId: null, ...(id.startsWith("cmp:") ? {} : { variantId: "", returnPageId: null }) }); },
  setDevice(device) { set({ device }); },
  setMode(mode) { set({ mode, selectedId: mode === "preview" ? null : get().selectedId, ...(mode === "preview" ? { sheet: null } : {}) }); },
  setSheet(sheet) { set({ sheet }); },
  setLeftTab(leftTab) { set({ leftTab }); },
  setRightTab(rightTab) { set({ rightTab }); },
  setAppearance(appearance) { set({ appearance }); savePrefs({ appearance }); },
  flash(msg) {
    clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 2200);
  },

  addNode(node) { get().addNodes([node]); },
  addNodes(nodes) {
    const { project, pageId, selectedId } = get();
    if (!project || !nodes.length) return;
    const page = currentPage(get())!;
    const { parentId, index } = insertTarget(project, pageId, selectedId, page.root.id);
    get().commit((p) => nodes.reduce((q, n, i) => insertNode(q, parentId, n, index === undefined ? undefined : index + i), p), { select: nodes[0]!.id });
  },
  addBlock(type, target) {
    const { project, pageId, selectedId } = get();
    if (!project) return;
    const page = currentPage(get())!;
    let parentId = page.root.id;
    let index: number | undefined;
    if (target) { parentId = target.parentId; index = target.index; }
    else ({ parentId, index } = insertTarget(project, pageId, selectedId, page.root.id));
    // Blocks + sections are full-width: never nest them inside layouts other than the page root.
    if ((type.startsWith("block.") || type.startsWith("preset:")) && parentId !== page.root.id && !pageId.startsWith("cmp:")) {
      let cur = findNode(project, parentId);
      while (cur?.parent && cur.parent.id !== page.root.id) cur = findNode(project, cur.parent.id);
      if (cur) { index = cur.index + 1; parentId = page.root.id; }
    }
    const cid = type.startsWith("component.instance:") ? type.slice(19) : "";
    if (cid && pageId === `cmp:${cid}`) { get().flash("A component can't contain itself"); return; }
    const preset = type.startsWith("preset:") ? sectionById(type.slice(7)) : undefined;
    if (type.startsWith("preset:") && !preset) return;
    const routes = project.pages.filter((p) => !p.collection).map((p) => ({ label: p.name, to: p.route }));
    const codeId = type.startsWith("code.component:") ? type.slice(15) : "";
    const code = codeId ? codeComponentById(project, codeId) : undefined;
    if (codeId && !code) return;
    const node = preset ? preset.build({ brand: project.name, routes }) : cid ? insertableInstance(cid) : code ? createNode("code.component", { props: { component: code.id, values: {} } }) : seedNode(type, project);
    let turnedOn = false;
    const ok = get().commit((p) => {
      let q = insertNode(p, parentId, node, index);
      // Sign-in blocks switch sign-in on (and add the pages it needs).
      if (!q.auth?.enabled && authLayers(q).length) { q = addAuthPages(q).project; turnedOn = true; }
      return q;
    }, { select: node.id });
    if (ok) get().flash(`Added ${preset ? preset.name : cid ? componentOf(project, cid)?.name ?? "component" : code ? code.name : coreRegistry.get(type)?.label ?? type}${turnedOn ? " · sign-in is on (Users)" : ""}`);
  },
  moveTo(id, parentId, index) {
    const { project } = get();
    if (!project) return;
    const hit = findNode(project, id);
    if (!hit) return;
    // Moving within the same parent: account for the removal shifting indexes.
    let idx = index;
    if (hit.parent?.id === parentId && hit.index < index) idx -= 1;
    if (hit.parent?.id === parentId && hit.index === idx) return;
    get().commit((p) => moveNode(p, id, parentId, idx), { select: id });
  },
  remove(id) {
    const { project } = get();
    const hit = project && findNode(project, id);
    if (!hit?.parent) return;
    get().commit((p) => removeNode(p, id), { select: null });
    get().flash("Deleted");
  },
  duplicate(id) {
    get().commit((p) => duplicateNode(p, id));
    const { project } = get();
    const hit = project && findNode(project, id);
    const copy = hit?.parent?.children?.[hit.index + 1];
    if (copy) set({ selectedId: copy.id });
  },
  setProps(id, patch) {
    const { project, editLocale } = get();
    const loc = translatingTo(project, editLocale);
    const hit = loc && project ? findNode(project, id) : undefined;
    if (hit) {
      const texts = Object.entries(patch).filter(([k, v]) => typeof v === "string" && isTranslatablePath(hit.node, k));
      if (texts.length) {
        const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !texts.some(([t]) => t === k)));
        get().commit((p) => {
          let q = texts.reduce((acc, [k, v]) => setTranslation(acc, loc, `${id}.${k}`, String(v)), p);
          if (Object.keys(rest).length) q = updateProps(q, id, rest);
          return q;
        }, { coalesce: `tr:${loc}:${id}:${Object.keys(patch).join()}` });
        return;
      }
    }
    get().commit((p) => updateProps(p, id, patch), { coalesce: `props:${id}:${Object.keys(patch).join()}` });
  },
  setStyle(id, patch) {
    const { device: bp, pageId, variantId, project, selectedId, extra } = get();
    const many = id === selectedId && extra.length ? [id, ...extra] : null;
    if (pageId.startsWith("cmp:") && variantId && project && findNode(project, id)?.pageId === pageId) {
      get().commit((p) => setVariantStyle(p, pageId.slice(4), variantId, id, patch), { coalesce: `vstyle:${variantId}:${id}:${Object.keys(patch).join()}` });
      return;
    }
    const target = get().styleTarget;
    if (target && project && findNode(project, id)?.node.classes?.includes(target)) {
      get().commit((p) => updateStyleClass(p, target, bp, patch), { coalesce: `cstyle:${bp}:${target}:${Object.keys(patch).join()}` });
      return;
    }
    if (many) { get().commit((p) => many.reduce((q, x) => (findNode(q, x) ? setBreakpointStyle(q, x, bp, patch) : q), p), { coalesce: `style:${bp}:${many.join()}:${Object.keys(patch).join()}` }); return; }
    get().commit((p) => setBreakpointStyle(p, id, bp, patch), { coalesce: `style:${bp}:${id}:${Object.keys(patch).join()}` });
  },
  setBind(id, prop, path) { get().commit((p) => setBinding(p, id, prop, path)); },
  nudge(id, dir) {
    const { project } = get();
    const hit = project && findNode(project, id);
    if (!hit?.parent) return;
    const to = hit.index + dir;
    if (to < 0 || to >= (hit.parent.children?.length ?? 0)) return;
    get().commit((p) => moveNode(p, id, hit.parent!.id, to), { select: id });
  },
  newPage(name, route) {
    if (get().commit((p) => addPage(p, name, route))) {
      const pg = get().project!.pages.at(-1)!;
      set({ pageId: pg.id, selectedId: null });
      get().flash(`Page "${name}" added`);
    }
  },
  deletePage(id) {
    if (get().commit((p) => removePage(p, id))) set({ pageId: get().project!.pages[0]!.id, selectedId: null });
  },
  updateProject(patch) { get().commit((p) => ({ ...p, ...patch, version: p.version + 1 }), { coalesce: `project:${Object.keys(patch).join()}` }); },
}));

function mapNode(n: Node, fn: (n: Node) => Node): Node {
  const m = fn(n);
  return m.children ? { ...m, children: m.children.map((c) => mapNode(c, fn)) } : m;
}

/** Every selected layer, primary last. */
export function selectionOf(s: Pick<StudioState, "selectedId" | "extra">): string[] {
  return s.selectedId ? [...s.extra.filter((x) => x !== s.selectedId), s.selectedId] : [];
}

// A removed breakpoint or language (delete, undo) falls back to desktop / the default language.
useStudio.subscribe((s, prev) => {
  if (!s.project || s.project === prev.project) return;
  const patch: Partial<StudioState> = {};
  if (!["desktop", "tablet", "phone"].includes(s.device) && !breakpointById(s.project, s.device)) patch.device = "desktop";
  if (s.editLocale && !translatingTo(s.project, s.editLocale)) patch.editLocale = "";
  if (Object.keys(patch).length) useStudio.setState(patch);
});

// Any single-select change (from anywhere) drops the extra multi-selection.
useStudio.subscribe((s, prev) => {
  if (!multiChange && s.selectedId !== prev.selectedId && s.extra.length && s.extra === prev.extra) useStudio.setState({ extra: [] });
});

function fixSelection() {
  const { project, selectedId, pageId } = useStudio.getState();
  if (!project) return;
  const patch: Partial<StudioState> = {};
  if (pageId.startsWith("cmp:") ? !componentOf(project, pageId.slice(4)) : !project.pages.some((p) => p.id === pageId)) { patch.pageId = project.pages[0]!.id; patch.variantId = ""; }
  const { variantId } = useStudio.getState();
  if (variantId && pageId.startsWith("cmp:") && !componentOf(project, pageId.slice(4))?.variants.some((v) => v.id === variantId)) patch.variantId = "";
  if (selectedId && !findNode(project, selectedId)) patch.selectedId = null;
  const { extra } = useStudio.getState();
  if (extra.some((x) => !findNode(project, x))) patch.extra = extra.filter((x) => findNode(project, x));
  const { dataSel, logicSel } = useStudio.getState();
  if (dataSel && !(dataSel.kind === "collection" ? project.data.collections.some((c) => c.id === dataSel.id) : dataSel.kind === "form" ? formNames(project).includes(dataSel.id) : project.logic.state.some((s) => s.key === dataSel.id))) patch.dataSel = null;
  if (logicSel && !project.logic.actions.some((a) => a.id === logicSel)) patch.logicSel = null;
  if (Object.keys(patch).length) useStudio.setState(patch);
}

function uniqueFormName(p: Project): string {
  const taken = new Set(formNames(p));
  if (!taken.has("Contact")) return "Contact";
  let i = 2;
  while (taken.has(`Form ${i}`)) i++;
  return `Form ${i}`;
}

/** New nodes get sensible starter content so they look good the moment they land. */
/** New layers go inside the selection when it's a layout, a slot, or an HTML element that already holds layers (or is empty). */
function holdsLayers(n: Node): boolean {
  if (!coreRegistry.get(n.type)?.acceptsChildren) return false;
  if (n.type.startsWith("layout.") || n.type === "component.slot") return true;
  if (n.type === "html.element") return !htmlLeaf(n) && (!!n.children?.length || !String(n.props.text ?? "").trim());
  return false;
}

/** Where library adds + pastes land: inside a container selection, else right after it, and never inside a drawing. */
function insertTarget(project: Project, pageId: string, selectedId: string | null, rootId: string): { parentId: string; index?: number } {
  const hit = selectedId ? findNode(project, selectedId) : undefined;
  if (!hit || hit.pageId !== pageId) return { parentId: rootId };
  let svgTop: typeof hit | undefined;
  for (let cur: typeof hit | undefined = hit; cur; cur = cur.parent ? findNode(project, cur.parent.id) : undefined) if (isSvgRoot(cur.node)) svgTop = cur;
  if (svgTop) return svgTop.parent ? { parentId: svgTop.parent.id, index: svgTop.index + 1 } : { parentId: rootId };
  if (holdsLayers(hit.node) && hit.parent) return { parentId: hit.node.id };
  return hit.parent ? { parentId: hit.parent.id, index: hit.index + 1 } : { parentId: rootId };
}

function seedNode(type: string, project: Project): Node {
  const routes = project.pages.map((p) => ({ label: p.name, to: p.route })).filter((l) => l.to !== "/").slice(0, 4);
  const firstAction = project.logic.actions[0]?.id;
  const firstCollection = project.data.collections[0]?.id;
  switch (type) {
    case "layout.form": {
      const n = createNode(type, { props: { name: uniqueFormName(project), submitLabel: "Send", successText: "Thanks! We got your message.", honeypot: true } });
      n.children = [
        createNode("element.input", { props: { name: "name", label: "Name", required: true, placeholder: "Your name" } }),
        createNode("element.input", { props: { name: "email", label: "Email", inputType: "email", required: true, placeholder: "you@example.com" } }),
        createNode("element.textarea", { props: { name: "message", label: "Message", rows: 4, placeholder: "" } }),
      ];
      return n;
    }
    case "layout.modal": {
      const n = createNode(type, { props: { name: "Modal", dismissable: true, width: 520 } });
      n.children = [
        createNode("element.heading", { props: { text: "Hello there", level: "3" } }),
        createNode("element.text", { props: { text: "Put anything in here: text, a form, a video. Open it with an Open modal step.", tone: "muted" } }),
      ];
      return n;
    }
    case "layout.repeat": {
      // Repeat the first list variable (records show their first text field, plain lists the item).
      const sv = project.logic.state.find((v) => v.type === "list");
      const f = sv && (sv.item ?? "object") === "object" ? (sv.fields ?? []).find((x) => x.type === "string") ?? sv.fields?.[0] : undefined;
      const n = createNode(type, sv ? { bind: { source: `state.${sv.key}` } } : {});
      n.children = [createNode("element.text", { props: { text: "Item" }, ...(sv ? { bind: { text: f ? `item.${f.key}` : (sv.item ?? "object") === "object" ? "index" : "item" } } : {}) })];
      return n;
    }
    case "html.element": return createNode(type, { props: { tag: "div", attrs: {}, text: "HTML element" } });
    case "html.svg": return createNode(type, { children: [
      createNode("html.element", { props: { tag: "defs", attrs: {}, text: "" }, children: [createNode("html.element", { props: { tag: "linearGradient", attrs: { id: "jxcode-g", x1: "0", y1: "0", x2: "1", y2: "1" }, text: "" }, children: [
        createNode("html.element", { props: { tag: "stop", attrs: { offset: "0", "stop-color": "#0A84FF" }, text: "" } }),
        createNode("html.element", { props: { tag: "stop", attrs: { offset: "1", "stop-color": "#AF52DE" }, text: "" } }),
      ] })] }),
      createNode("html.element", { props: { tag: "circle", attrs: { cx: "60", cy: "60", r: "52", fill: "url(#jxcode-g)" }, text: "" } }),
    ] });
    case "block.navbar": return createNode(type, { props: { brand: project.name, links: routes } });
    case "block.footer": return createNode(type, { props: { brand: project.name, text: "Made with JXCode", links: routes } });
    case "block.hero": return createNode(type, { props: { eyebrow: "New", title: "Make something people love", subtitle: "Describe what you do in one clear sentence. Keep it short and bold.", ctaLabel: "Get started", image: starterPhoto("herosplit") } });
    case "block.features": return createNode(type, { props: { title: "Why it works", columns: 3, items: [
      { icon: "⚡", title: "Fast", text: "Loads instantly on every device." },
      { icon: "🎯", title: "Focused", text: "Only the things your users need." },
      { icon: "🔒", title: "Secure", text: "Best practices, built in." },
    ] } });
    case "block.pricing": return createNode(type, { props: { title: "Simple pricing", plans: [
      { name: "Starter", price: "$0", period: "/mo", features: "1 project\nCommunity support" },
      { name: "Pro", price: "$12", period: "/mo", features: "Unlimited projects\nCustom domain\nPriority support", highlighted: true },
      { name: "Team", price: "$49", period: "/mo", features: "Everything in Pro\n10 seats\nSSO" },
    ] } });
    case "block.testimonials": return createNode(type, { props: { items: [
      { quote: "This changed how our team ships.", name: "Priya S.", role: "Product lead" },
      { quote: "I built our whole site in an afternoon.", name: "Marco L.", role: "Founder" },
      { quote: "Clean, fast and honestly fun to use.", name: "Aisha K.", role: "Designer" },
    ] } });
    case "block.faq": return createNode(type, { props: { items: [
      { q: "How does it work?", a: "Pick blocks, edit text, publish. That's it." },
      { q: "Can I export the code?", a: "Yes, anytime, in the language you choose." },
    ] } });
    case "block.cta": return createNode(type, { props: { text: "Join thousands of happy builders.", ...(firstAction ? {} : {}) } });
    case "block.productGrid":
    case "block.cart": {
      const n = createNode(type, {});
      if (type === "block.productGrid" && firstCollection) n.bind = { items: `data.${firstCollection}` };
      if (type === "block.cart") { const list = project.logic.state.find((s) => s.type === "list"); if (list) n.bind = { items: `state.${list.key}` }; }
      return n;
    }
    case "layout.section": return createNode(type, { children: [createNode("element.heading", { props: { text: "New section", level: "2" } }), createNode("element.text", { props: { text: "Add anything here: text, images, buttons or more layouts.", tone: "muted" } })] });
    case "layout.grid": return createNode(type, { children: [1, 2, 3].map((i) => createNode("layout.card", { children: [createNode("element.heading", { props: { text: `Card ${i}`, level: "3" } }), createNode("element.text", { props: { text: "Short supporting text.", tone: "muted", size: "sm" } })] })) });
    case "layout.card": return createNode(type, { children: [createNode("element.heading", { props: { text: "Card title", level: "3" } }), createNode("element.text", { props: { text: "Card text goes here.", tone: "muted" } })] });
    case "layout.stack": return createNode(type, { style: { direction: "column", gap: "space.4", padding: "space.5" } });
    case "layout.ticker": return createNode(type, { children: ["Northwind", "Globex", "Initech", "Umbrella", "Hooli", "Stark"].map((w) => createNode("element.heading", { props: { text: w, level: "3" }, style: { color: "color.muted", fontWeight: 800 } })) });
    case "layout.accordion": return createNode(type, { children: [createNode("element.text", { props: { text: "Write the answer here. You can drop images, buttons or lists in too.", tone: "muted" } })] });
    case "layout.tabs": return createNode(type, { children: ["Overview", "Features", "Pricing"].map((t) => createNode("layout.stack", { style: { direction: "column", gap: "space.3" }, children: [createNode("element.heading", { props: { text: t, level: "3" } }), createNode("element.text", { props: { text: `Everything about ${t.toLowerCase()} goes in this tab.`, tone: "muted" } })] })) });
    case "layout.carousel": return createNode(type, { children: [1, 2, 3].map((i) => createNode("element.image", { props: { src: starterPhoto(["studio", "lobby", "coast"][i - 1]!), height: 380, alt: `Slide ${i}` } })) });
    case "layout.collectionList": {
      const col = project.data.collections[0];
      const page = project.pages.find((p) => p.collection === col?.id);
      const text = col?.fields.find((f) => f.type === "text")?.key;
      const long = col?.fields.find((f) => f.type === "longText")?.key;
      const img = col?.fields.find((f) => f.type === "image")?.key;
      const num = col?.fields.find((f) => f.type === "currency" || f.type === "number")?.key;
      const card = createNode("layout.card", {
        props: page ? { to: page.route } : {},
        style: { padding: img ? 0 : "space.5", gap: 0, overflow: "hidden" },
        children: [
          ...(img ? [createNode("element.image", { props: { height: 200, alt: "" }, bind: { src: `item.${img}` } })] : []),
          createNode("layout.stack", { style: { padding: img ? "space.5" : 0, gap: "space.2" }, children: [
            createNode("element.heading", { props: { level: "3", text: "Title" }, ...(text ? { bind: { text: `item.${text}` } } : {}) }),
            ...(long ? [createNode("element.text", { props: { tone: "muted", size: "sm" }, bind: { text: `item.${long}` } })] : []),
            ...(num ? [createNode("element.text", { props: { size: "sm" }, bind: { text: `item.${num}` } })] : []),
          ] }),
        ],
      });
      const n = createNode(type, { props: col ? { collection: col.id } : {}, children: col ? [card] : [] });
      n.responsive = { tablet: { columns: 2 }, phone: { columns: 1 } };
      return n;
    }
    case "element.image": return createNode(type, { props: { src: randomStarter() } });
    default: return createNode(type);
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pending: Project | null = null;
/** JXCode Cloud (v1.0g) listens here: every local save is queued for upload when signed in. */
export const onProjectSaved = new Set<(p: Project) => void>();
export const onProjectDeleted = new Set<(id: string) => void>();
function writeNow(p: Project) {
  const list = loadProjects().filter((x) => x.id !== p.id);
  list.unshift({ id: p.id, name: p.name, updated: Date.now(), project: p });
  if (!saveProjects(list.slice(0, 50))) {
    void projectRecovery.backup(p);
    return;
  }
  void projectRecovery.saved(p);
  onProjectSaved.forEach((fn) => { try { fn(p); } catch { /* cloud is best effort */ } });
}
/** A copy that came down from JXCode Cloud: stored locally without echoing back up. */
export function storeLocalProject(p: Project, updated: number): void {
  const list = loadProjects().filter((x) => x.id !== p.id);
  list.push({ id: p.id, name: p.name, updated, project: p });
  list.sort((a, b) => b.updated - a.updated);
  if (saveProjects(list.slice(0, 200))) void projectRecovery.saved(p);
  else void projectRecovery.backup(p);
}
export function localProjectMeta(): { id: string; name: string; updated: number }[] { return loadProjects().map(({ id, name, updated }) => ({ id, name, updated })); }
export function localProject(id: string): Project | undefined { return loadProjects().find((x) => x.id === id)?.project; }
function flushSave() {
  clearTimeout(saveTimer);
  if (pending) { writeNow(pending); pending = null; }
}
/** v1.3d: write pending edits now (before switching branches). */
export const flushProject = () => flushSave();
/** v1.3b: save a project that changed because of someone else's live edit (no undo step). */
export const persistProject = (p: Project) => persist(p);
function persist(p: Project) {
  clearTimeout(saveTimer);
  pending = p;
  projectRecovery.pending(p.id);
  saveTimer = setTimeout(flushSave, 300);
  maybeAutoVersion(p);
}
if (typeof window !== "undefined") window.addEventListener("beforeunload", (event) => {
  flushSave();
  if (Object.values(projectRecovery.state.getState().statuses).some((status) => status === "recovering" || status === "failed")) {
    event.preventDefault();
    event.returnValue = "";
  }
});

const pseudoPages = new WeakMap<object, Page>();

/** The page being edited, or a stand-in page for a component master ("cmp:<id>"). Stable per master (safe in selectors). */
export function currentPage(s: Pick<StudioState, "project" | "pageId">): Page | undefined {
  const p = s.project;
  if (!p) return undefined;
  if (s.pageId.startsWith("cmp:")) {
    const def = componentOf(p, s.pageId.slice(4));
    if (def) {
      let pg = pseudoPages.get(def);
      if (!pg) { pg = { id: s.pageId, name: def.name, route: `/components/${def.id}`, root: def.root }; pseudoPages.set(def, pg); }
      return pg;
    }
  }
  return p.pages.find((x) => x.id === s.pageId) ?? p.pages[0];
}

export const editingComponent = (s: Pick<StudioState, "project" | "pageId">) => (s.project && s.pageId.startsWith("cmp:") ? componentOf(s.project, s.pageId.slice(4)) : undefined);

/** Records a CMS page can preview. */
export const cmsRows = (p: Project, page: Page | undefined) => (page?.collection ? rowsOf(p.data.collections.find((c) => c.id === page.collection)) : []);

// A/B tests in Preview: rules read ab.<key>, so keep the shared assignment table in step with the picks.
function syncAB(p: Project | null, pick: Record<string, string>) {
  for (const k of Object.keys(AB)) delete AB[k];
  for (const e of p?.analytics?.experiments ?? []) AB[e.key] = pick[e.key] && e.variants.some((v) => v.key === pick[e.key]) ? pick[e.key]! : e.status === "done" && e.winner ? e.winner : e.variants[0]?.key ?? "a";
}
useStudio.subscribe((s, prev) => { if (s.project !== prev.project || s.abPreview !== prev.abPreview) syncAB(s.project, s.abPreview); });

// Handy for end-to-end tests and debugging from the console.
if (typeof window !== "undefined") (window as unknown as { __nbStudio?: typeof useStudio }).__nbStudio = useStudio;
