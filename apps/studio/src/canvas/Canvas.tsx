import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { coreRegistry, findNode, type Node, type Project, type Step } from "../../../../packages/core/src/index.ts";
import { BASE_CSS, BLOCK_TEMPLATES } from "../../../../packages/compiler-react/src/blocks.ts";
import { themeCss } from "../../../../packages/compiler-react/src/style.ts";
import { projectNodeCss } from "../../../../packages/compiler-react/src/css.ts";
import { replayAppear } from "../runtime/effects.ts";
import { startFx } from "../../../../packages/compiler-react/runtime/fx.ts";
import { ItemCtx, RenderNode, RuntimeProvider, ScopeCtx, runSteps, type RuntimeCtx, type StepApi } from "../runtime/Renderer.tsx";
import { AuthProvider, RequireAuth, useAuth, type AuthSettings, type AuthValue } from "../../../../packages/compiler-react/runtime/auth.tsx";
import { demoAdapter } from "../../../../packages/compiler-react/runtime/auth-core.ts";
import { AUTH_CSS } from "../../../../packages/compiler-react/src/css-v07b.ts";
import { backendInfo, htmlLabel, htmlLeaf } from "../../../../packages/core/src/index.ts";

/** Hands the canvas session to code outside the provider (actions). */
function AuthBridge({ into }: { into: { current: AuthValue | null } }) {
  into.current = useAuth();
  return null;
}
import { asType, tryFormula, useTriggers } from "../../../../packages/compiler-react/runtime/logic.tsx";
import type { Trigger } from "../../../../packages/core/src/index.ts";

/** Preview: page load / timer / scroll triggers (same hook as exported apps, bound to the canvas window). */
function PageTriggers({ triggers, run, win, state }: { triggers: Trigger[]; run: RuntimeCtx["run"]; win: Window; state: Record<string, unknown> }) {
  useTriggers(triggers.map((t) => ({ kind: t.kind, ms: t.ms, repeat: t.repeat, percent: t.percent, value: t.kind === "change" ? tryFormula(String(t.watch ?? "").trim() || "null", { state }) : undefined, run: () => { void run(t.action); } })), win);
  return null;
}
import { useCollab } from "../account/collab.ts";
import { openComments } from "../panels/Comments.tsx";
import { currentPage, deviceHeight, deviceWidth, editingComponent, setFitScale, useStudio, type Device } from "../state.ts";
import { defaultLocale, deviceFamily, fillSlugs, liveRows, localeDir, translateProject, withReferences, breakpointLabel } from "../../../../packages/core/src/index.ts";
import { useCustomFontCss, useResolvedProject } from "../assets.ts";
import { useFontLinks } from "../panels/FontPicker.tsx";
import { googleFontUrls, DEVICE_PRESETS, pointsPerInch, appNavPlan, mobileGate } from "../../../../packages/core/src/index.ts";
import { AppChrome, tabBarPt } from "./AppChrome.tsx";
import { ForceCtx, SelectionCtx } from "../runtime/Renderer.tsx";
import { installGuides, placePageGuides } from "./guides.ts";
import { TRANSFORM_CSS, alignSelection, installTransform, nudgeSelection, placeGridOverlay, placeHandles, placeRulers } from "./transform.ts";
import { componentClass, fillRoute, findPageForPath, recordForPage, variantClass } from "../../../../packages/core/src/index.ts";
import { getDrag, setDrag } from "./dnd.ts";
import { board as boardBridge } from "./board-bridge.ts";
import { BOARD_VIEWPORT, freezeViewport } from "./board-math.ts";
import { handleShortcut } from "../shortcuts.ts";

const ALL_BLOCK_CSS = Object.values(BLOCK_TEMPLATES).map((t) => t.css).join("\n");
const EDIT_CSS = `
.field input, .field textarea, .field select, .field button, .field canvas { pointer-events: none; }
.l-form__dots button { pointer-events: auto; }
.l-form__step[hidden] { display: none !important; }

[data-nid] { cursor: default; }
.nb-hover { outline: 1.5px solid rgba(10,132,255,.55) !important; outline-offset: -1.5px; }
.nb-selected { outline: 2px solid #0A84FF !important; outline-offset: -2px; }
.nb-peer { outline: 2px solid var(--nb-peer) !important; outline-offset: -2px; }
.nb-cpin { position: absolute; z-index: 2147483001; transform: translate(-60%, -60%); min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px 11px 11px 2px; background: #FF9F0A; color: #fff; font: 700 11px/22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; text-align: center; box-shadow: 0 2px 8px rgba(0,0,0,.25); cursor: pointer; border: 0; }
.nb-cpin:hover { filter: brightness(1.08); }
.nb-peer-tag { position: absolute; z-index: 2147483000; pointer-events: none; font: 600 10.5px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #fff; padding: 3px 6px; border-radius: 4px 4px 4px 0; transform: translateY(-100%); white-space: nowrap; }
[data-slot] { outline: 1.5px dashed rgba(94,92,230,.55); outline-offset: -1.5px; min-height: 40px; }
.nb-empty { border: 1.5px dashed rgba(10,132,255,.45); border-radius: 12px; padding: 28px; text-align: center; color: rgba(10,132,255,.9); font: 600 13px -apple-system, system-ui, sans-serif; background: rgba(10,132,255,.04); width: 100%; }
.nb-spacer { background: repeating-linear-gradient(45deg, rgba(10,132,255,.06), rgba(10,132,255,.06) 6px, transparent 6px, transparent 12px); }
.nb-placeholder { padding: 24px; border-radius: 12px; background: rgba(120,120,128,.12); color: rgba(60,60,67,.7); font: 600 13px -apple-system, system-ui, sans-serif; text-align: center; }
#nb-label { position: absolute; z-index: 9999; pointer-events: none; background: #0A84FF; color: #fff; font: 600 11px -apple-system, system-ui, sans-serif; padding: 3px 8px; border-radius: 6px; transform: translateY(-100%); white-space: nowrap; box-shadow: 0 2px 8px rgba(10,132,255,.35); display: none; }
#nb-drop { position: absolute; z-index: 9999; pointer-events: none; background: #0A84FF; border-radius: 3px; display: none; box-shadow: 0 0 0 3px rgba(10,132,255,.2); }
#nb-drop.inside { background: rgba(10,132,255,.08); border: 2px dashed #0A84FF; box-shadow: none; border-radius: 10px; }
[data-prop] { cursor: text; }
.l-ticker--static .l-ticker__track { animation: none; }
.el-embed iframe, .el-map iframe, iframe.el-html-frame { pointer-events: none; }
.nb-embed-tag { position: absolute; left: 10px; top: 10px; z-index: 2; background: rgba(0,0,0,.6); color: #fff; font: 600 11px -apple-system, system-ui, sans-serif; padding: 4px 8px; border-radius: 6px; backdrop-filter: blur(8px); pointer-events: none; }
.nb-editing { outline: 2px solid #0A84FF !important; outline-offset: 3px; border-radius: 4px; cursor: text; caret-color: #0A84FF; -webkit-user-modify: read-write-plaintext-only; }
.nb-editing:focus { outline: 2px solid #0A84FF !important; }
html { scrollbar-width: thin; }
/* Code components: one click selects the whole component (it still renders live). */
.code-comp{position:relative}.code-comp::after{content:"";position:absolute;inset:0;z-index:3}
`;
const STAGE_CSS = `
.nb-stage { min-height: 100vh; display: flex; align-items: flex-start; justify-content: center; padding: 64px 24px; box-sizing: border-box;
  background-color: color-mix(in srgb, var(--color-background) 88%, #8E8E93); background-image: radial-gradient(color-mix(in srgb, var(--color-text) 14%, transparent) 1px, transparent 1px); background-size: 18px 18px; }
.nb-stage > * { width: min(100%, 420px); }
.nb-stage--wide { padding: 48px 0; }
.nb-stage--wide > * { width: 100%; }
.code-err{font:500 12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:#B3261E;background:#FDECEA;border:1px solid #F5C2BD;border-radius:10px;padding:10px 12px;white-space:pre-wrap}
`;

/** Board frames never scroll (the board pans), so no scrollbars inside them. */
const BOARD_FRAME_CSS = `
html, body { overflow: hidden !important; scrollbar-width: none; }
html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }
`;

const SRC_DOC = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style id="nb-css"></style></head><body><div id="nb-root"></div><div id="nb-label"></div><div id="nb-drop"></div></body></html>`;

interface Drop { parentId: string; index: number; rect: { x: number; y: number; w: number; h: number }; inside: boolean }

function computeDrop(doc: Document, project: Project, target: EventTarget | null, x: number, y: number, rootId: string, dragType: string | null): Drop | null {
  const win = doc.defaultView!;
  const sx = win.scrollX, sy = win.scrollY;
  let el = (target as Element | null)?.closest?.("[data-nid]") as HTMLElement | null;
  const isBlock = dragType?.startsWith("block.");
  // Blocks only drop at the page level.
  if (isBlock) {
    while (el && findNode(project, el.dataset.nid!)?.parent?.id !== rootId) el = el.parentElement?.closest("[data-nid]") as HTMLElement | null;
  }
  if (!el) {
    const rootKids = [...doc.querySelectorAll<HTMLElement>(`[data-nid]`)].filter((e) => findNode(project, e.dataset.nid!)?.parent?.id === rootId);
    const last = rootKids.at(-1);
    const r = last?.getBoundingClientRect();
    return { parentId: rootId, index: rootKids.length, rect: r ? { x: r.left + sx, y: r.bottom + sy - 2, w: r.width, h: 4 } : { x: 0, y: 8, w: win.innerWidth, h: 4 }, inside: false };
  }
  const hit = findNode(project, el.dataset.nid!);
  if (!hit) return null;
  const def = coreRegistry.get(hit.node.type);
  const r = el.getBoundingClientRect();
  const edge = Math.min(14, r.height / 4);
  const nearEdge = y - r.top < edge || r.bottom - y < edge;
  const isSlot = hit.node.type === "component.slot";
  const rowLike = (e: Element | null) => { if (!e) return false; const cs = win.getComputedStyle(e); return cs.display.includes("grid") || (cs.display.includes("flex") && cs.flexDirection.startsWith("row")); };
  if (def?.acceptsChildren && !htmlLeaf(hit.node) && !isBlock && hit.parent && (isSlot || !(nearEdge && hit.node.children?.length))) {
    const kids = (hit.node.children ?? []).map((c) => doc.querySelector<HTMLElement>(`[data-nid="${c.id}"]`)).filter(Boolean) as HTMLElement[];
    if (!kids.length) return { parentId: hit.node.id, index: 0, rect: { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height }, inside: true };
    const row = isSlot ? rowLike(el) : hit.node.style?.direction === "row" || hit.node.type === "layout.grid";
    let idx = kids.length;
    for (let i = 0; i < kids.length; i++) {
      const kr = kids[i]!.getBoundingClientRect();
      if (row ? (y < kr.bottom && x < kr.left + kr.width / 2) || y < kr.top : y < kr.top + kr.height / 2) { idx = i; break; }
    }
    const ref = kids[Math.min(idx, kids.length - 1)]!.getBoundingClientRect();
    const atEnd = idx >= kids.length;
    return row
      ? { parentId: hit.node.id, index: idx, rect: { x: (atEnd ? ref.right : ref.left) + sx - 2, y: ref.top + sy, w: 4, h: ref.height }, inside: false }
      : { parentId: hit.node.id, index: idx, rect: { x: ref.left + sx, y: (atEnd ? ref.bottom : ref.top) + sy - 2, w: ref.width, h: 4 }, inside: false };
  }
  if (!hit.parent || isSlot) return null;
  const parentRow = hit.parent.type === "component.slot" ? rowLike(el.parentElement?.closest("[data-nid]") ?? null) : hit.parent.style?.direction === "row" || hit.parent.type === "layout.grid";
  const after = parentRow ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
  return parentRow
    ? { parentId: hit.parent.id, index: hit.index + (after ? 1 : 0), rect: { x: (after ? r.right : r.left) + sx - 2, y: r.top + sy, w: 4, h: r.height }, inside: false }
    : { parentId: hit.parent.id, index: hit.index + (after ? 1 : 0), rect: { x: r.left + sx, y: (after ? r.bottom : r.top) + sy - 2, w: r.width, h: 4 }, inside: false };
}

/** Double-click text on the canvas to edit it in place (Enter saves, Esc cancels, Shift+Enter = new line). */
function startInlineEdit(doc: Document, el: HTMLElement, nodeId: string, path: string) {
  if (el.isContentEditable) return;
  const original = el.innerText;
  el.setAttribute("contenteditable", "plaintext-only");
  if (!el.isContentEditable) el.setAttribute("contenteditable", "true");
  el.classList.add("nb-editing");
  el.focus();
  const sel = doc.getSelection();
  sel?.selectAllChildren(el);
  let cancelled = false;
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); el.blur(); }
    if (e.key === "Escape") { cancelled = true; el.innerText = original; el.blur(); }
  };
  const finish = () => {
    el.removeEventListener("keydown", onKey);
    el.removeEventListener("blur", finish);
    el.removeAttribute("contenteditable");
    el.classList.remove("nb-editing");
    const text = el.innerText.replace(/\n+$/, "");
    if (!cancelled && text !== original) useStudio.getState().setPath(nodeId, path, text);
  };
  el.addEventListener("keydown", onKey);
  el.addEventListener("blur", finish);
}

/** A canvas living in a Board frame: renders its own page at full height, at 100% (the board zooms). */
export interface BoardFrameProps { pageId: string; active: boolean; initialH: number; onHeight(h: number): void }

export function Canvas({ compact, device: forced, mini, board, player }: { compact: boolean; device?: Device; mini?: boolean; board?: BoardFrameProps; player?: boolean }) {
  // Uploaded files: the canvas sees "asset:<id>" as object URLs.
  const resolved = useResolvedProject(useStudio((s) => s.project))!;
  // The language being edited: texts + localized CMS fields swapped in (ids stay the same, so editing still works).
  const editLocale = useStudio((s) => s.editLocale);
  useStudio((s) => s.viewports); // re-render when the device size changes
  const project = useMemo(() => {
    const t = editLocale ? translateProject(resolved, editLocale) : resolved;
    return { ...t, data: { ...t.data, collections: t.data.collections.map(fillSlugs) } };
  }, [resolved, editLocale]);
  const forceState = useStudio((s) => s.forceState);
  const storePageId = useStudio((s) => s.pageId);
  const isBoard = !!board;
  const pageId = board ? board.pageId : storePageId;
  const boardRef = useRef(board);
  boardRef.current = board;
  const page = currentPage({ project, pageId })!;
  const selectedId = useStudio((s) => s.selectedId);
  const peers = useCollab((s) => s.peers);
  const extra = useStudio((s) => s.extra);
  const storeZoom = useStudio((s) => s.zoom);
  const viewports = useStudio((s) => s.viewports);
  const realScale = useStudio((s) => s.realScale);
  const storeDevice = useStudio((s) => s.device);
  const device = forced ?? storeDevice;
  const zoom = mini || board ? 0 : storeZoom;
  /** In the side-by-side view (and on the board) only the canvas being edited answers align/nudge requests. */
  const active = board ? board.active : !mini || storeDevice === device;
  const activeRef = useRef(active);
  activeRef.current = active;
  const forcedRef = useRef(forced);
  forcedRef.current = forced;
  const mode = useStudio((s) => s.mode);
  const select = useStudio((s) => s.select);
  const editing = mode === "edit";
  const rulers = useStudio((s) => s.rulers);

  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  const [box, setBox] = useState({ w: 1000, h: 700 });

  // Preview runtime
  const initial = useMemo(() => Object.fromEntries(project.logic.state.map((s) => [s.key, structuredClone(s.initial)])), [project.logic.state]);
  const [rtState, setRtState] = useState<Record<string, unknown>>(initial);
  // Live state for running actions: later steps read what earlier steps wrote.
  const live = useRef<Record<string, unknown>>(initial);
  // Remembered variables (v0.9b): Preview keeps them between runs, like the published app keeps them between visits.
  const remembered = useMemo(() => project.logic.state.filter((s) => s.persist), [project.logic.state]);
  const memKey = (k: string) => `wren-preview:${project.id}:${k}`;
  const memStore = (where?: string) => (where === "session" ? window.sessionStorage : window.localStorage);
  const rememberedRef = useRef(remembered);
  rememberedRef.current = remembered;
  const setLive = useCallback((fn: (s: Record<string, unknown>) => Record<string, unknown>) => {
    live.current = fn(live.current);
    setRtState(live.current);
    for (const v of rememberedRef.current) { try { memStore(v.persist).setItem(memKey(v.key), JSON.stringify(live.current[v.key])); } catch { /* storage blocked */ } }
  }, []); // eslint-disable-line
  const [ui, setUi] = useState<{ modals: string[]; variants: Record<string, string> }>({ modals: [], variants: {} });
  const types = useMemo(() => Object.fromEntries(project.logic.state.map((s) => [s.key, s.type])), [project.logic.state]);
  const comp = editingComponent({ project, pageId });
  const variantId = useStudio((s) => s.variantId);
  const previewItems = useStudio((s) => s.previewItems);
  const editRecord = page.collection ? recordForPage(project, page.id, null, previewItems[page.id]) : null;
  const startRoute = page.collection ? fillRoute(page.route, editRecord) : page.route;
  const [route, setRoute] = useState(startRoute);
  const [toasts, setToasts] = useState<{ id: number; m: string }[]>([]);
  useEffect(() => {
    const start = { ...initial };
    if (mode !== "edit") for (const v of remembered) { try { const raw = memStore(v.persist).getItem(memKey(v.key)); if (raw !== null) start[v.key] = JSON.parse(raw); } catch { /* keep the starting value */ } }
    live.current = start; setRtState(start); setUi({ modals: [], variants: {} }); setRoute(startRoute);
  }, [mode, initial, startRoute]); // eslint-disable-line

  const match = editing || comp ? null : findPageForPath(project, route);
  const shownPage = editing || comp ? page : match?.page;
  const rawRecord = shownPage?.collection ? (editing ? editRecord : recordForPage(project, shownPage.id, match?.params ?? null)) : null;
  const pageCol = shownPage?.collection ? project.data.collections.find((c) => c.id === shownPage.collection) : undefined;
  // Drafts + scheduled items don't open in Preview (like the published site); references are joined in.
  const isLive = !rawRecord || editing || liveRows([rawRecord]).length > 0;
  const record = rawRecord && isLive ? withReferences(project, pageCol, rawRecord) : null;
  const missingItem = !!shownPage?.collection && !editing && !record;

  // Page transitions in Preview: View Transitions inside the canvas, a CSS entrance where they're missing.
  const ptPreset = project.motion?.pageTransition?.preset ?? "none";
  const go = useCallback((to: string) => {
    const change = () => { setRoute(to); doc?.defaultView?.scrollTo(0, 0); };
    if (editing || ptPreset === "none" || !doc) return change();
    const vt = (doc as Document & { startViewTransition?: (cb: () => void) => unknown }).startViewTransition;
    if (typeof vt === "function") { vt.call(doc, () => flushSync(change)); return; }
    change();
    const root = doc.getElementById("nb-root");
    if (!root) return;
    root.classList.remove("nb-page-enter"); void root.offsetWidth; root.classList.add("nb-page-enter");
    setTimeout(() => root.classList.remove("nb-page-enter"), 1500);
  }, [doc, editing, ptPreset]);

  // Sign-in: a demo backend seeded with the test accounts; "Preview as" picks who's signed in.
  const previewUser = useStudio((s) => s.previewUser);
  const authCfg = project.auth?.enabled ? project.auth : undefined;
  const authRef = useRef<AuthValue | null>(null);
  const adapter = useMemo(() => demoAdapter({
    users: (authCfg?.testUsers ?? []).map((u) => ({ ...u, provider: "demo" })),
    defaultRole: authCfg?.defaultRole ?? "member",
    start: authCfg?.testUsers.some((u) => u.id === previewUser) ? previewUser : null,
    can: authCfg ? backendInfo(authCfg.backend).supports : undefined,
  }), [authCfg?.testUsers, authCfg?.defaultRole, authCfg?.backend, previewUser, mode]); // eslint-disable-line
  const authSettings = useMemo<AuthSettings>(() => authCfg ? {
    providers: authCfg.providers, methods: authCfg.fallback, allowSignUp: authCfg.allowSignUp, roles: authCfg.roles,
    signInRoute: authCfg.signInRoute, afterSignIn: authCfg.afterSignIn, afterSignOut: authCfg.afterSignOut, resetRoute: authCfg.resetRoute,
  } : { providers: [], methods: {} }, [authCfg]);
  const toast = useCallback((m: string) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, m }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2400);
  }, []);
  const closeModal = useCallback((id?: string) => setUi((u) => ({ ...u, modals: id ? u.modals.filter((m) => m !== id) : u.modals.slice(0, -1) })), []);
  const family = deviceFamily(project, device);
  const deviceW = deviceWidth(project, device);
  const deviceH = deviceHeight(project, device);
  /** Board frames pin vh units to the breakpoint's design viewport (the frame itself is as tall as the page). */
  const refH = deviceH || BOARD_VIEWPORT[family];
  /** screen.width / screen.height / screen.device for formulas + rules: this frame, not the studio window. */
  const screenOf = useMemo(() => ({ width: deviceW, height: deviceH, device: deviceW < 600 ? "phone" : deviceW < 1024 ? "tablet" : "desktop" }), [deviceW, deviceH]);
  const rt: RuntimeCtx = useMemo(() => ({
    project, editing, state: editing ? initial : rtState, go, device: family,
    path: editing ? startRoute : route,
    screen: screenOf,
    locale: editLocale || defaultLocale(project),
    setLocale: (code: string) => useStudio.getState().setEditLocale(code === defaultLocale(project) ? "" : code),
    ui: editing ? { modals: [], variants: {} } : ui,
    closeModal,
    setVar: (key: string, value: unknown) => { if (!editing) setLive((st) => ({ ...st, [key]: asType(value, types[key] ?? "string") })); },
    submit: (form, values) => {
      const n = useStudio.getState().recordSubmission(form, values, shownPage?.name);
      if (n) toast(`Preview: ${n} email${n === 1 ? "" : "s"} queued (Data → ${form})`);
    },
    run: (actionId, event, at) => {
      if (editing) return;
      // Built-in blocks (the buy box) run inline steps: { steps: [...] }.
      const inline = actionId && typeof actionId === "object" && Array.isArray((actionId as { steps?: unknown }).steps) ? (actionId as { steps: Step[] }) : null;
      if (!inline && typeof actionId !== "string") return;
      const act = inline ?? project.logic.actions.find((a) => a.id === actionId);
      if (!act) return;
      let depth = 0;
      const api: StepApi = {
        runAction: async (id, ev, at2) => {
          const other = project.logic.actions.find((a) => a.id === id);
          if (!other || depth > 16) return;
          depth++;
          try { await runSteps(other.steps, ev, api, at2); } finally { depth--; }
        },
        getState: () => live.current, setState: setLive, initial, types, go, toast, doc: doc ?? undefined, project,
        auth: authCfg && authRef.current ? { signInWith: authRef.current.signInWith, requireSignIn: () => authRef.current?.requireSignIn(route), signOut: authRef.current.signOut, getUser: () => authRef.current?.getUser() ?? null } : undefined,
        openModal: (id) => setUi((u) => ({ ...u, modals: [...u.modals.filter((m) => m !== id), id] })),
        closeModal,
        setVariant: (instance, variant) => setUi((u) => ({ ...u, variants: { ...u.variants, [instance]: variant } })),
      };
      return runSteps(act.steps, event, api, at).catch((e) => toast(`Action failed: ${(e as Error).message}`));
    },
  }), [project, editing, rtState, initial, go, toast, ui, closeModal, setLive, types, doc, shownPage?.name, authCfg, route, family, startRoute, editLocale, screenOf]);

  // v1.2c: Preview: plain HTML links to the site's own pages (imported <a href="/pricing">) open the page here.
  useEffect(() => {
    if (!doc || editing) return;
    const on = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href") ?? "";
      if (!a || !href.startsWith("/") || href.startsWith("//") || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      e.preventDefault();
      go(href.split("#")[0]!.replace(/\?.*$/, "") || "/");
    };
    doc.addEventListener("click", on);
    return () => doc.removeEventListener("click", on);
  }, [doc, editing, go]);

  // Right-to-left languages flip the whole page (like the published site).
  useEffect(() => {
    if (!doc) return;
    const code = editLocale || defaultLocale(project);
    doc.documentElement.lang = code;
    doc.documentElement.dir = localeDir(project, code);
  }, [doc, editLocale, project]);

  // Measure available space
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Iframe CSS
  useEffect(() => {
    if (!doc) return;
    const css = themeCss(project.theme) + BASE_CSS + AUTH_CSS + ALL_BLOCK_CSS + (editing ? EDIT_CSS + TRANSFORM_CSS : "") + STAGE_CSS + `#nb-label,#nb-drop{position:absolute}`;
    doc.getElementById("nb-css")!.textContent = isBoard ? freezeViewport(css, refH, deviceW) + BOARD_FRAME_CSS : css;
  }, [doc, project.theme, editing, isBoard, refH, deviceW]);
  // Board frames: tell the transform layer (wheel → board camera, Space → hand tool, no rulers).
  useEffect(() => {
    if (!doc) return;
    if (isBoard) doc.documentElement.dataset.board = "1";
    else delete doc.documentElement.dataset.board;
  }, [doc, isBoard]);
  // Fonts: Google stylesheets + uploaded font files inside the canvas document.
  const fontUrls = useMemo(() => googleFontUrls(project), [project.theme.typography, project.pages, project.styles, project.components, project.fonts]); // eslint-disable-line
  useFontLinks(fontUrls, useCustomFontCss(project), doc);
  // The canvas always animates (even with Reduce Motion on), so effects can be designed and checked.
  const nodeCss = useMemo(() => projectNodeCss(project, { editing, motion: "ignore" }), [project, editing]);
  useEffect(() => {
    if (!doc) return;
    let el = doc.getElementById("nb-node-css");
    if (!el) { el = doc.createElement("style"); el.id = "nb-node-css"; doc.head.appendChild(el); }
    el.textContent = isBoard ? freezeViewport(nodeCss, refH, deviceW) : nodeCss;
  }, [doc, nodeCss, isBoard, refH, deviceW]);
  // v0.9b: the site stylesheet (Project settings → Code) loads last, so it can restyle anything (like the export).
  const siteCss = (project.site?.css ?? "").trim();
  useEffect(() => {
    if (!doc) return;
    let el = doc.getElementById("nb-site-css");
    if (!el) { el = doc.createElement("style"); el.id = "nb-site-css"; }
    if (el !== doc.head.lastElementChild) doc.head.appendChild(el);
    el.textContent = isBoard ? freezeViewport(siteCss, refH, deviceW) : siteCss;
  }, [doc, siteCss, nodeCss, isBoard, refH, deviceW]);
  // Board frames are as tall as their page (never shorter than the design viewport).
  const [contentH, setContentH] = useState(() => board?.initialH ?? 0);
  useEffect(() => {
    if (!doc || !isBoard) return;
    const root = doc.getElementById("nb-root");
    if (!root) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const h = Math.min(40000, Math.max(refH, Math.ceil(root.getBoundingClientRect().height)));
      setContentH((old) => (Math.abs(old - h) > 1 ? h : old));
    };
    const ro = new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(measure); });
    ro.observe(root);
    measure();
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [doc, isBoard, refH]);
  useEffect(() => { if (contentH && boardRef.current) boardRef.current.onHeight(contentH); }, [contentH]);
  // Motion runtime in Preview: appear, parallax, scroll effects + scenes, pointer, drag and the custom cursor.
  const cursorKey = JSON.stringify(project.motion?.cursor ?? null);
  useEffect(() => {
    if (!doc || editing) return;
    return startFx(doc, { cursor: JSON.parse(cursorKey), reducedMotion: "ignore" });
  }, [doc, editing, cursorKey]);
  // Replay requests from the inspector
  useEffect(() => {
    if (!doc) return;
    const on = (e: Event) => { const d = (e as CustomEvent<{ id: string; ms: number; split?: "words" | "letters" | "lines"; stagger?: number }>).detail; replayAppear(doc, d.id, d.ms, d.split, d.stagger); };
    window.addEventListener("nb-replay", on);
    return () => window.removeEventListener("nb-replay", on);
  }, [doc]);

  // Selection outline + label
  const paintSelection = useCallback(() => {
    if (!doc) return;
    doc.querySelectorAll(".nb-selected, .nb-multi").forEach((e) => e.classList.remove("nb-selected", "nb-multi"));
    // v1.3c: open comment threads pinned to layers on this page.
    doc.querySelectorAll(".nb-cpin").forEach((e) => e.remove());
    if (editing) {
      const byNode = new Map<string, string[]>();
      for (const t of project.comments ?? []) if (!t.resolved && t.node && t.page === useStudio.getState().pageId) byNode.set(t.node, [...(byNode.get(t.node) ?? []), t.id]);
      for (const [nid, ids] of byNode) {
        const pel = doc.querySelector<HTMLElement>(`[data-nid="${nid}"]`);
        if (!pel) continue;
        const r1 = pel.getBoundingClientRect(), w1 = doc.defaultView!;
        const pin = doc.createElement("button");
        pin.type = "button"; pin.className = "nb-cpin"; pin.dataset.pin = nid; pin.textContent = String(ids.length); pin.title = `${ids.length} comment${ids.length === 1 ? "" : "s"}`;
        pin.style.left = `${r1.right + w1.scrollX}px`; pin.style.top = `${r1.top + w1.scrollY}px`;
        pin.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); openComments(ids[ids.length - 1]!); });
        pin.addEventListener("mousedown", (e) => e.stopPropagation());
        pin.addEventListener("pointerdown", (e) => e.stopPropagation());
        doc.body.appendChild(pin);
      }
    }
    // v1.3b: what other people in the project have selected on this page (their colour + name).
    doc.querySelectorAll(".nb-peer").forEach((e) => { e.classList.remove("nb-peer"); (e as HTMLElement).style.removeProperty("--nb-peer"); });
    doc.querySelectorAll(".nb-peer-tag").forEach((e) => e.remove());
    if (editing) for (const pe of useCollab.getState().peers) {
      if (!pe.selected || pe.page !== useStudio.getState().pageId) continue;
      const pel = doc.querySelector<HTMLElement>(`[data-nid="${pe.selected}"]`);
      if (!pel) continue;
      pel.classList.add("nb-peer"); pel.style.setProperty("--nb-peer", pe.color);
      const r0 = pel.getBoundingClientRect(), w0 = doc.defaultView!;
      const tag = doc.createElement("div"); tag.className = "nb-peer-tag"; tag.textContent = pe.name.split(" ")[0] || pe.email; tag.style.background = pe.color;
      tag.style.left = `${r0.left + w0.scrollX}px`; tag.style.top = `${Math.max(r0.top + w0.scrollY, 14)}px`;
      doc.body.appendChild(tag);
    }
    const label = doc.getElementById("nb-label")!;
    const el = selectedId && editing ? doc.querySelector<HTMLElement>(`[data-nid="${selectedId}"]`) : null;
    if (editing) for (const x of extra) doc.querySelector(`[data-nid="${x}"]`)?.classList.add("nb-multi");
    // Board: every frame of the page shows the outline, only the one being edited gets handles + label.
    const showChrome = !isBoard || active;
    placeHandles(doc, el, editing && !extra.length && !!el && showChrome);
    placeRulers(doc, editing ? el : null, editing && useStudio.getState().rulers);
    placePageGuides(doc, editing && useStudio.getState().rulers && !useStudio.getState().pageId.startsWith("cmp:") && !isBoard);
    const selType = selectedId ? findNode(project, selectedId)?.node.type : "";
    placeGridOverlay(doc, editing && el && (selType === "layout.grid" || selType === "layout.collectionList") ? el : null);
    if (!el) { label.style.display = "none"; return; }
    el.classList.add("nb-selected");
    if (!showChrome) { label.style.display = "none"; return; }
    const r = el.getBoundingClientRect();
    const win = doc.defaultView!;
    const hit = findNode(project, selectedId!);
    // HTML layers are named by their tag (<section>#promo), everything else by its kind.
    const kind = hit && (hit.node.type === "html.element" || hit.node.type === "html.svg") ? htmlLabel(hit.node.type === "html.svg" ? "svg" : String(hit.node.props.tag ?? "div"), hit.node.props.attrs as Record<string, string> | undefined) : coreRegistry.get(hit?.node.type ?? "")?.label ?? "";
    label.textContent = extra.length ? `${extra.length + 1} layers` : hit?.node.locked ? `🔒 ${kind}` : kind;
    label.style.display = "block";
    label.style.left = `${Math.max(r.left + win.scrollX, 0)}px`;
    label.style.top = `${Math.max(r.top + win.scrollY, 18)}px`;
  }, [doc, selectedId, editing, project, extra, isBoard, active, peers]); // eslint-disable-line react-hooks/exhaustive-deps
  const paintRef = useRef(paintSelection);
  paintRef.current = paintSelection;
  useLayoutEffect(() => { paintSelection(); });
  // Direct manipulation (resize, snap-move, Alt measuring, wheel zoom) + align/nudge requests
  useEffect(() => {
    if (!doc) return;
    const off = installTransform(doc, () => paintRef.current());
    const offGuides = installGuides(doc, () => paintRef.current());
    const onAlign = (e: Event) => { if (activeRef.current) alignSelection(doc, (e as CustomEvent<{ edge: Parameters<typeof alignSelection>[1] }>).detail.edge); };
    const onNudge = (e: Event) => { if (!activeRef.current) return; const d = (e as CustomEvent<{ dx: number; dy: number }>).detail; nudgeSelection(doc, d.dx, d.dy); };
    // Pointer down in a side-by-side canvas makes its breakpoint the one being edited.
    const onFocus = () => { const st = useStudio.getState(); if (forcedRef.current && st.device !== forcedRef.current) st.setDevice(forcedRef.current); };
    doc.addEventListener("pointerdown", onFocus, true);
    window.addEventListener("nb-align", onAlign);
    window.addEventListener("nb-nudge", onNudge);
    return () => { off(); offGuides(); doc.removeEventListener("pointerdown", onFocus, true); window.removeEventListener("nb-align", onAlign); window.removeEventListener("nb-nudge", onNudge); };
  }, [doc]);
  useEffect(() => {
    if (!doc) return;
    const ro = new ResizeObserver(() => paintSelection());
    ro.observe(doc.body);
    return () => ro.disconnect();
  }, [doc, paintSelection]);

  // Scroll selection into view when picked from layers
  useEffect(() => {
    if (!doc || !selectedId) return;
    const el = doc.querySelector<HTMLElement>(`[data-nid="${selectedId}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    // On the board the frame doesn't scroll: the board pans to it instead.
    if (boardRef.current) { if (activeRef.current && frameRef.current) boardBridge.reveal(frameRef.current, { x: r.left, y: r.top, w: r.width, h: r.height }); return; }
    const vh = doc.defaultView!.innerHeight;
    // Scroll only the canvas page: scrollIntoView would also scroll the studio's device frame around it.
    if (r.bottom < 0 || r.top > vh) doc.defaultView!.scrollBy({ top: r.top + r.height / 2 - vh / 2, behavior: "smooth" });
  }, [selectedId, doc]);

  // Edit-mode events inside the iframe
  useEffect(() => {
    if (!doc) return;
    let hovered: Element | null = null;
    const clearHover = () => { hovered?.classList.remove("nb-hover"); hovered = null; };
    const onClick = (e: MouseEvent) => {
      if (useStudio.getState().mode !== "edit") return;
      // v1.3c: a comment pin opens its thread (it isn't a layer).
      const pin = (e.target as Element).closest?.(".nb-cpin") as HTMLElement | null;
      if (pin) { e.preventDefault(); e.stopPropagation(); const ids = (useStudio.getState().project?.comments ?? []).filter((t) => !t.resolved && t.node === pin.dataset.pin); openComments(ids[ids.length - 1]?.id ?? null); return; }
      e.preventDefault();
      // Form step buttons still flip steps while editing (they never submit).
      if (!(e.target as Element).closest?.(".l-form__actions button, .l-form__dots button")) e.stopPropagation();
      let el = (e.target as Element).closest?.("[data-nid]") as HTMLElement | null;
      const st = useStudio.getState();
      const root = st.pageId.startsWith("cmp:") ? null : currentPage(st)!.root.id;
      // Locked layers pass clicks through to their nearest unlocked parent.
      while (el && st.project && findNode(st.project, el.dataset.nid!)?.node.locked) el = el.parentElement?.closest("[data-nid]") as HTMLElement | null;
      const id = el && el.dataset.nid !== root ? el.dataset.nid! : null;
      if (e.shiftKey && id) st.toggleSelect(id);
      else select(id);
    };
    const onOver = (e: MouseEvent) => {
      if (useStudio.getState().mode !== "edit") return clearHover();
      const el = (e.target as Element).closest?.("[data-nid]");
      if (el === hovered) return;
      clearHover();
      if (el && !el.classList.contains("nb-selected")) { el.classList.add("nb-hover"); hovered = el; }
    };
    const onSubmit = (e: Event) => { if (useStudio.getState().mode === "edit") e.preventDefault(); };
    const onDbl = (e: MouseEvent) => {
      if (useStudio.getState().mode !== "edit") return;
      const el = (e.target as Element).closest?.("[data-prop]") as HTMLElement | null;
      const host = el?.closest("[data-nid]") as HTMLElement | null;
      if (!el || !host) {
        // Double-click a component instance to edit its master.
        const box = (e.target as Element).closest?.("[data-nid]") as HTMLElement | null;
        const st = useStudio.getState();
        const n = box && st.project ? findNode(st.project, box.dataset.nid!)?.node : undefined;
        if (n?.type === "component.instance") { e.preventDefault(); st.editComponent(String(n.props.component), String(n.props.variant ?? "")); }
        return;
      }
      e.preventDefault();
      startInlineEdit(doc, el, host.dataset.nid!, el.dataset.prop!);
    };
    const onCtx = (e: MouseEvent) => {
      if (useStudio.getState().mode !== "edit") return;
      const el = (e.target as Element).closest?.("[data-nid]") as HTMLElement | null;
      const st = useStudio.getState();
      const root = st.pageId.startsWith("cmp:") ? null : currentPage(st)!.root.id;
      if (!el || el.dataset.nid === root) return;
      e.preventDefault();
      const frame = frameRef.current!.getBoundingClientRect();
      const sc = frame.width / (doc.defaultView!.innerWidth || 1);
      st.select(el.dataset.nid!);
      st.setCtxMenu({ x: frame.left + e.clientX * sc, y: frame.top + e.clientY * sc, nodeId: el.dataset.nid! });
    };
    const onKey = (e: KeyboardEvent) => handleShortcut(e);
    const drop = doc.getElementById("nb-drop")!;
    let current: Drop | null = null;
    const hideDrop = () => { drop.style.display = "none"; current = null; };
    const onDragOver = (e: DragEvent) => {
      const payload = getDrag();
      if (!payload || useStudio.getState().mode !== "edit") return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = payload.kind === "new" ? "copy" : "move";
      const st = useStudio.getState();
      const pg = currentPage(st)!;
      const dragType = payload.kind === "new" ? payload.type : findNode(st.project!, payload.id)?.node.type ?? null;
      current = computeDrop(doc, st.project!, e.target, e.clientX, e.clientY, pg.root.id, dragType);
      if (payload.kind === "move" && current) {
        // can't drop into itself
        const moving = findNode(st.project!, payload.id)?.node;
        const inside = (n: Node | undefined): boolean => !!n && (n.id === current!.parentId || (n.children ?? []).some(inside));
        if (inside(moving)) current = null;
      }
      if (!current) return hideDrop();
      const { x, y, w, h } = current.rect;
      Object.assign(drop.style, { display: "block", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      drop.className = current.inside ? "inside" : "";
    };
    const onDrop = (e: DragEvent) => {
      const payload = getDrag();
      e.preventDefault();
      const target = current;
      hideDrop();
      setDrag(null);
      if (!payload || !target) return;
      const st = useStudio.getState();
      if (payload.kind === "new") st.addBlock(payload.type, { parentId: target.parentId, index: target.index });
      else st.moveTo(payload.id, target.parentId, target.index);
    };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) hideDrop(); };
    doc.addEventListener("click", onClick, true);
    doc.addEventListener("dblclick", onDbl, true);
    doc.addEventListener("contextmenu", onCtx);
    doc.addEventListener("mouseover", onOver);
    doc.addEventListener("mouseleave", clearHover);
    doc.addEventListener("submit", onSubmit, true);
    doc.addEventListener("keydown", onKey);
    doc.addEventListener("dragover", onDragOver);
    doc.addEventListener("drop", onDrop);
    doc.addEventListener("dragleave", onLeave);
    return () => {
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("dblclick", onDbl, true);
      doc.removeEventListener("contextmenu", onCtx);
      doc.removeEventListener("mouseover", onOver);
      doc.removeEventListener("mouseleave", clearHover);
      doc.removeEventListener("submit", onSubmit, true);
      doc.removeEventListener("keydown", onKey);
      doc.removeEventListener("dragover", onDragOver);
      doc.removeEventListener("drop", onDrop);
      doc.removeEventListener("dragleave", onLeave);
    };
  }, [doc, select]);

  // Actions read screen.* through the shared fallback: the active frame owns it.
  useEffect(() => { if (active) (globalThis as { __wrenScreen?: object }).__wrenScreen = { width: screenOf.width, height: screenOf.height }; }, [active, screenOf]);
  const bezel = !compact && !mini && !isBoard && family !== "desktop";
  const chrome = !compact && !mini && family === "desktop" ? 40 : 0;
  const pad = player ? 0 : compact ? 8 : mini ? 10 : 28;
  const builtin = device === "desktop" || device === "tablet" || device === "phone";
  // The real device behind the frame (custom sizes + custom breakpoints get their family's usual look).
  const spec = builtin ? DEVICE_PRESETS.find((d) => d.id === viewports[family].preset && d.family === family) : undefined;
  const os = spec?.os ?? (family === "tablet" ? "ipados" : family === "phone" ? "ios" : "mac");
  const cutout = family === "phone" ? spec?.cutout ?? (deviceH / deviceW > 1.9 ? "island" : "home") : undefined;
  const home = cutout === "home";
  const bez = bezel ? (family === "phone" ? 12 : 14) : 0;
  // iPhone SE-style phones: forehead + chin around the screen, with the home button.
  const chin = bezel && home ? Math.round(64 * Math.min(1, (box.h - 60) / 900)) : 0;
  const availH = Math.max(200, box.h - pad * 2 - bez * 2 - chin * 2 - chrome - (mini ? 30 : 0));
  const wFit = (box.w - pad * 2 - bez * 2) / deviceW;
  const handheld = family !== "desktop" && !compact;
  const fit = Math.max(0.1, Math.min(1, wFit, handheld ? availH / deviceH : Infinity));
  // Real-world scale: one screen-pixels-per-inch for every device, so a 6.3" phone sits next to an 11" iPad and a
  // 14" laptop at their true sizes. It's the largest that still fits the phone + tablet (+ a laptop up to 16") here.
  const ppi = builtin ? pointsPerInch(family, viewports[family].preset) : pointsPerInch(family);
  const realK = (() => {
    if (!realScale || compact || mini || isBoard) return 0;
    const ks: number[] = [];
    for (const f of ["phone", "tablet", "desktop"] as const) {
      const v = viewports[f], fp = pointsPerInch(f, v.preset);
      const pre = DEVICE_PRESETS.find((d) => d.id === v.preset && d.family === f);
      if (f === "desktop") { if ((pre?.inch ?? 14) <= 16) ks.push(((box.w - pad * 2) / v.w) * fp); continue; }
      const b = f === "phone" ? 12 : 14;
      ks.push(Math.min((box.w - pad * 2 - b * 2) / v.w, (box.h - pad * 2 - b * 2 - (pre?.cutout === "home" ? 128 : 0)) / v.h) * fp);
    }
    return Math.min(...ks);
  })();
  const fitted = realK ? Math.max(0.1, Math.min(fit, realK / ppi)) : fit;
  useEffect(() => { if (!mini && !isBoard) setFitScale(fitted); }, [fitted, mini, isBoard]);
  const scale = zoom || fitted;
  const zoomed = scale > fitted + 0.001;
  // Status bar, cutout + corners follow the real device (iPhone 17: 62pt bar + corners, Dynamic Island; Pixel: punch-hole; iPad: 24pt bar, 18pt corners).
  const statusPt = family === "phone" ? spec?.status ?? (home ? 20 : 47) : family === "tablet" ? spec?.status ?? 24 : 0;
  const statusH = bezel ? Math.round(statusPt * scale) : 0;
  const frameH = compact ? availH : handheld ? Math.round(deviceH * scale) : zoomed ? availH : Math.min(availH, Math.round(deviceH * scale));
  const screenR = bezel ? Math.round((spec?.radius ?? (family === "phone" ? (home ? 0 : 55) : 18)) * scale) : undefined;
  const outerR = bezel ? (home ? Math.round(56 * scale) + bez : (screenR ?? 0) + bez) : undefined;
  const android = os === "android";
  // Native app projects: the frame shows the app's own tab bar / side menu (the website's navbar stays editable).
  // (A real phone in live preview gets them too.)
  const appPlan = useMemo(() => ((bezel || player) && !comp && mobileGate(project).allowed ? appNavPlan(project) : null), [bezel, player, comp, project]);
  const tabH = appPlan?.style === "tabs" ? Math.round(tabBarPt(os, family, home) * scale) : 0;
  // The app's tab bar / side menu replaces the website's navbar + footer on phones + tablets (desktop keeps them to edit).
  const hideSite = !!appPlan?.hideSiteNav;
  useEffect(() => {
    if (!doc) return;
    let el = doc.getElementById("nb-appnav") as HTMLStyleElement | null;
    if (!el) { el = doc.createElement("style"); el.id = "nb-appnav"; doc.head.appendChild(el); }
    el.textContent = hideSite ? ".b-navbar, .b-footer, [data-type='block.navbar'], [data-type='block.footer'] { display: none !important; }" : "";
  }, [doc, hideSite]);
  const mount = doc?.getElementById("nb-root");

  const portal = mount && createPortal(
        <SelectionCtx.Provider value={editing ? selectedId : null}><ForceCtx.Provider value={editing ? forceState : null}><RuntimeProvider value={rt}><AuthProvider adapter={adapter} settings={authSettings} navigate={go} inert={editing}><AuthBridge into={authRef} />
          {comp ? (
            <div className={`nb-stage${comp.root.type.startsWith("block.") || comp.root.type === "layout.section" ? " nb-stage--wide" : ""}`}>
              <ScopeCtx.Provider value={{ rootId: comp.root.id, rootCls: [componentClass(comp.id), ...(variantId ? [variantClass(comp.id, variantId)] : [])], selectable: true }}>
                <RenderNode key={comp.id} node={comp.root} />
              </ScopeCtx.Provider>
            </div>
          ) : shownPage && !missingItem ? (
            <ItemCtx.Provider value={record}>
              {authCfg && shownPage.access && !editing
                ? <RequireAuth key={`${shownPage.id}:${route}`} roles={shownPage.access.roles} from={route}><RenderNode key={shownPage.id} node={shownPage.root} /></RequireAuth>
                : <RenderNode key={shownPage.id} node={shownPage.root} />}
              {!editing && !!shownPage.triggers?.length && doc?.defaultView && <PageTriggers key={`${shownPage.id}:${route}`} triggers={shownPage.triggers} run={rt.run} win={doc.defaultView} state={rtState} />}
            </ItemCtx.Provider>
          ) : (
            <div className="not-found"><h1 className="el-heading el-h1">Page not found</h1><p className="el-text tone-muted">{route}</p></div>
          )}
          <div className="toasts">{toasts.map((t) => <div key={t.id} className="toast">{t.m}</div>)}</div>
        </AuthProvider></RuntimeProvider></ForceCtx.Provider></SelectionCtx.Provider>,
        mount,
      );
  if (isBoard) return (
    <div ref={wrapRef} className={`canvas canvas--board canvas--${family}`}>
      <div className={`device device--board device--${family}`} data-breakpoint={device} style={{ width: deviceW, height: contentH || refH }}>
        <div className="device__screen" style={{ width: deviceW, height: contentH || refH, background: project.theme.colors.background }}>
          <iframe
            ref={frameRef}
            title="Canvas"
            data-active={active ? "1" : undefined}
            srcDoc={SRC_DOC}
            onLoad={() => setDoc(frameRef.current!.contentDocument)}
            style={{ width: deviceW, height: contentH || refH }}
          />
        </div>
      </div>
      {portal}
    </div>
  );

  return (
    <div ref={wrapRef} className={`canvas canvas--${family}${compact ? " canvas--compact" : ""}${player ? " canvas--player" : ""}${zoomed ? " canvas--zoomed" : ""}${mini ? ` canvas--mini${active ? " is-active" : ""}` : ""}`} onClick={(e) => { if (e.target === e.currentTarget) select(null); }}>
      {mini && <button type="button" className="mini-label" onClick={() => useStudio.getState().setDevice(device)}>{device === "desktop" ? "Desktop" : device === "tablet" ? "Tablet" : device === "phone" ? "Phone" : breakpointLabel(project, device)}<span>{deviceW}px{active ? " · editing" : ""}</span></button>}
      <div className={`device device--${family}${bezel ? ` device--bezel device--${os}` : ""}${home ? " device--home" : ""}${realK && !zoomed ? " device--real" : ""}`} data-breakpoint={device} data-size={`${deviceW}x${deviceH}`} data-device={spec?.id ?? "custom"} data-scale={scale.toFixed(3)}
        title={realK && !zoomed && spec ? `${spec.name}: ${spec.inch}" screen, shown at real-world scale` : undefined}
        style={{ width: deviceW * scale + bez * 2, height: frameH + bez * 2 + chin * 2 + chrome, ...(outerR !== undefined ? { borderRadius: outerR } : {}), ...(chin ? { paddingTop: bez + chin, paddingBottom: bez + chin } : {}) }}>
        {chrome > 0 && (
          <div className="device__chrome">
            <span className="dot r" /><span className="dot y" /><span className="dot g" />
            <div className="device__url">{comp ? `Component: ${comp.name}` : `${(project.name || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.app${editing ? startRoute : route}`}</div>
          </div>
        )}
        {bezel && cutout === "island" && <div className="device__island" style={{ top: bez + Math.round(11 * scale), width: Math.round(125 * scale), height: Math.round(37 * scale), borderRadius: Math.round(19 * scale) }} />}
        {bezel && cutout === "notch" && <div className="device__notch" style={{ top: bez, width: Math.round(162 * scale), height: Math.round(32 * scale), borderRadius: `0 0 ${Math.round(20 * scale)}px ${Math.round(20 * scale)}px` }} />}
        {bezel && cutout === "punch" && <div className="device__punch" style={{ top: bez + Math.round(statusPt * scale / 2 - 6 * scale), width: Math.round(12 * scale), height: Math.round(12 * scale) }} />}
        {bezel && home && <><div className="device__speaker" style={{ top: bez + Math.round(chin / 2 - 3), width: Math.round(46 * scale), height: 5 }} /><div className="device__home" style={{ bottom: bez + Math.round(chin / 2 - chin * 0.32), width: Math.round(chin * 0.64), height: Math.round(chin * 0.64) }} /></>}
        <div className="device__screen" style={{ width: deviceW * scale, height: frameH, background: project.theme.colors.background, ...(screenR !== undefined ? { borderRadius: screenR } : {}) }}>
          {statusH > 0 && (
            <div className={`device__status${android ? " device__status--android" : ""}`} style={{ height: statusH, color: project.theme.colors.text, background: project.theme.colors.surface, fontSize: Math.max(8, Math.round((family === "phone" ? (android ? 14 : 17) : 13) * scale)), padding: `0 ${Math.round((family === "phone" ? (android ? 22 : home ? 8 : 34) : 20) * scale)}px` }}>
              <span>{android ? "12:30" : "9:41"}</span>
              <span className="device__status-r"><i className="sig" /><i className="wifi" /><i className="bat" /></span>
            </div>
          )}
          <iframe
            ref={frameRef}
            title="Canvas"
            srcDoc={SRC_DOC}
            onLoad={() => setDoc(frameRef.current!.contentDocument)}
            style={{ width: deviceW, height: (frameH - statusH - tabH) / scale, transform: `scale(${scale})` }}
          />
          {appPlan && appPlan.style !== "stack" && <AppChrome plan={appPlan} route={editing ? startRoute : route} scale={scale} os={os} family={family} home={home} statusH={statusH} width={deviceW}
            colors={{ primary: project.theme.colors.primary, muted: project.theme.colors.muted, surface: project.theme.colors.surface, text: project.theme.colors.text }} go={go} />}
        </div>
      </div>
      {portal}
    </div>
  );
}
