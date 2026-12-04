import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FilePlus2, LocateFixed, Map as MapIcon, Minus, Plus, Scan } from "lucide-react";
import { deviceFamily, findNode } from "../../../../packages/core/src/index.ts";
import { deviceHeight, deviceWidth, useStudio } from "../state.ts";
import { deviceName, orderedDevices } from "../panels/V08bStyle.tsx";
import { Canvas, type BoardFrameProps } from "./Canvas.tsx";
import { board as bridge, resetBoardBridge } from "./board-bridge.ts";
import {
  BOARD_GAP, BOARD_VIEWPORT, boardLayout, centerOn, clampZoom, dotStep, fitRect, frameKey, intersects, liveFrames, viewRect, wheelCam, zoomAt,
  type BoardFrame, type BoardLayout, type Cam, type Rect,
} from "./board-math.ts";

/** Cameras + measured frame heights survive leaving and re-entering the board (per project). */
const cams = new Map<string, Cam>();
const heights = new Map<string, number>();
const MAP_W = 188, MAP_H = 150;
const LS_MAP = "nb.boardMap";
const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const typingIn = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName));
};

/**
 * The board: an infinite canvas with every page (rows) at every breakpoint (columns) as live frames.
 * Pan with the wheel/trackpad, Space-drag, middle-drag or by dragging empty space; zoom with
 * Ctrl/Cmd+wheel or a pinch. Click a frame to edit it in place.
 */
export function Board() {
  const project = useStudio((s) => s.project)!;
  useStudio((s) => s.viewports); // frame widths follow the chosen device sizes
  const pageId = useStudio((s) => s.pageId);
  const device = useStudio((s) => s.device);
  const activeKey = frameKey(pageId, device);
  const pid = project.id;

  const rootRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const zoomLabel = useRef<HTMLSpanElement>(null);
  const mapView = useRef<SVGRectElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hv, setHv] = useState(0);
  const [hand, setHand] = useState(false);
  const [panning, setPanning] = useState(false);
  const [showMap, setShowMap] = useState(() => { try { return localStorage.getItem(LS_MAP) !== "0"; } catch { return true; } });

  // ---------- layout ----------
  const devKey = orderedDevices(project).map((d) => `${d}:${deviceWidth(project, d)}`).join(",");
  const devices = useMemo(() => devKey.split(",").map((x) => { const i = x.lastIndexOf(":"); return { id: x.slice(0, i), w: Number(x.slice(i + 1)) }; }), [devKey]);
  const pageKey = project.pages.map((p) => p.id).join(",");
  const families = useMemo(() => Object.fromEntries(devices.map((d) => [d.id, deviceFamily(project, d.id)])), [devices]); // eslint-disable-line
  const layout = useMemo(
    () => boardLayout(pageKey.split(",").filter(Boolean), devices, (pg, d) => heights.get(`${pid}:${pg}:${d}`) ?? deviceHeight(project, d) ?? BOARD_VIEWPORT[families[d] ?? "desktop"]),
    [pageKey, devices, families, hv, pid],
  );

  // ---------- camera ----------
  const cam = useRef<Cam>(cams.get(pid) ?? { x: 0, y: 0, z: 0 });
  const [view, setView] = useState<Cam>(cam.current);
  const sizeRef = useRef(size); sizeRef.current = size;
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const activeRef = useRef(activeKey); activeRef.current = activeKey;
  const mapScale = Math.min(MAP_W / Math.max(1, layout.bounds.w), MAP_H / Math.max(1, layout.bounds.h));
  const mapRef = useRef({ s: mapScale, b: layout.bounds }); mapRef.current = { s: mapScale, b: layout.bounds };

  /** Camera → DOM directly (60fps); React only hears about it a few times a second (culling, minimap frames). */
  const paint = useCallback((c: Cam) => {
    if (!c.z) return;
    const plane = planeRef.current, root = rootRef.current;
    if (plane) { plane.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.z})`; plane.style.setProperty("--z", String(c.z)); }
    if (root) { const s = dotStep(c.z); root.style.backgroundSize = `${s}px ${s}px`; root.style.backgroundPosition = `${c.x}px ${c.y}px`; root.dataset.zoom = String(Math.round(c.z * 1000) / 1000); }
    if (zoomLabel.current) zoomLabel.current.textContent = `${Math.round(c.z * 100)}%`;
    const mv = mapView.current;
    if (mv) {
      const { s, b } = mapRef.current;
      const v = viewRect(c, sizeRef.current);
      mv.setAttribute("x", String((v.x - b.x) * s)); mv.setAttribute("y", String((v.y - b.y) * s));
      mv.setAttribute("width", String(Math.max(3, v.w * s))); mv.setAttribute("height", String(Math.max(3, v.h * s)));
    }
  }, []);
  const commitT = useRef(0);
  const setCam = useCallback((c: Cam, now = false) => {
    if (!(c.z > 0) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
    cam.current = c;
    cams.set(pid, c);
    paint(c);
    if (now) { window.clearTimeout(commitT.current); commitT.current = 0; setView(c); return; }
    if (!commitT.current) commitT.current = window.setTimeout(() => { commitT.current = 0; setView({ ...cam.current }); }, 120);
  }, [paint, pid]);
  useEffect(() => () => window.clearTimeout(commitT.current), []);
  const anim = useRef(0);
  const stopAnim = () => cancelAnimationFrame(anim.current);
  const animateTo = useCallback((to: Cam) => {
    cancelAnimationFrame(anim.current);
    const from = { ...cam.current };
    if (!from.z || reduceMotion()) { setCam(to, true); return; }
    const t0 = performance.now(), dur = 360;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setCam({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z * Math.pow(to.z / from.z, e) }, k === 1);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [setCam]);
  const frameOf = (key: string) => layoutRef.current.frames.find((f) => f.key === key);
  const focusCam = (f: Rect) => fitRect(f, sizeRef.current, { top: true, max: 1, pad: 72 });

  useLayoutEffect(() => {
    const el = rootRef.current!;
    const measure = () => setSize((o) => (o.w === el.clientWidth && o.h === el.clientHeight ? o : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  // First visit: the page you're on, all its breakpoints across, lined up under the top edge.
  const ready = size.w > 0 && size.h > 0;
  useLayoutEffect(() => {
    if (!ready || cam.current.z) return;
    const L = layoutRef.current;
    const row = L.rows.find((r) => r.pageId === pageId) ?? L.rows[0];
    setCam(fitRect(row ? { x: 0, y: row.y, w: L.bounds.w, h: row.h } : L.bounds, sizeRef.current, { top: true, max: 1, pad: 72 }), true);
  }, [ready]); // eslint-disable-line
  useLayoutEffect(() => { paint(cam.current); });

  // Rows above the view change height (content edits, late measurements): keep the top row you're looking at still.
  const prevLayout = useRef<BoardLayout>(layout);
  useLayoutEffect(() => {
    const old = prevLayout.current;
    prevLayout.current = layout;
    if (old === layout || !cam.current.z || !sizeRef.current.h) return;
    const top = viewRect(cam.current, sizeRef.current).y;
    const row = old.rows.find((r) => top < r.y + r.h + BOARD_GAP.y);
    const now = row && layout.rows.find((r) => r.pageId === row.pageId);
    if (!row || !now || now.y === row.y) return;
    setCam({ ...cam.current, y: cam.current.y - (now.y - row.y) * cam.current.z }, true);
  }, [layout, setCam]);

  // The frame being edited changed elsewhere (page list, device picker, new page): bring it on screen.
  useEffect(() => {
    if (!ready || !cam.current.z) return;
    const f = frameOf(activeKey);
    if (f && !intersects(f, viewRect(cam.current, sizeRef.current))) animateTo(focusCam(f));
  }, [activeKey]); // eslint-disable-line

  // ---------- culling ----------
  const liveRef = useRef<Set<string>>(new Set());
  const live = useMemo(() => {
    if (!size.w || !view.z) return new Set([activeKey]);
    const s = liveFrames(layout.frames, view, size, { keep: liveRef.current, active: activeKey, max: 10 });
    liveRef.current = s;
    return s;
  }, [layout, view, size, activeKey]);

  // ---------- measured heights ----------
  const bump = useRef(0);
  const heightCbs = useRef(new Map<string, (h: number) => void>());
  const heightCb = (f: BoardFrame) => {
    let cb = heightCbs.current.get(f.key);
    if (!cb) {
      const k = `${pid}:${f.pageId}:${f.device}`;
      cb = (h: number) => {
        if (heights.get(k) === h) return;
        heights.set(k, h);
        if (!bump.current) bump.current = requestAnimationFrame(() => { bump.current = 0; setHv((v) => v + 1); });
      };
      heightCbs.current.set(f.key, cb);
    }
    return cb;
  };
  useEffect(() => () => cancelAnimationFrame(bump.current), []);

  // ---------- frames ----------
  const activate = useCallback((key: string, at?: { clientX: number; clientY: number }) => {
    const f = layoutRef.current.frames.find((x) => x.key === key);
    if (!f) return;
    const st = useStudio.getState();
    if (st.pageId !== f.pageId) st.setPage(f.pageId);
    if (st.device !== f.device) st.setDevice(f.device);
    if (!at) return;
    // Pick what's under the pointer, like a click on the canvas does.
    const fr = planeRef.current?.querySelector<HTMLIFrameElement>(`[data-frame="${CSS.escape(key)}"] iframe`);
    const doc = fr?.contentDocument;
    if (!fr || !doc) return;
    const r = fr.getBoundingClientRect();
    const k = r.width / Math.max(1, fr.offsetWidth);
    let el = doc.elementFromPoint((at.clientX - r.left) / k, (at.clientY - r.top) / k)?.closest<HTMLElement>("[data-nid]") ?? null;
    const proj = useStudio.getState().project!;
    const root = proj.pages.find((p) => p.id === f.pageId)?.root.id;
    while (el && findNode(proj, el.dataset.nid!)?.node.locked) el = el.parentElement?.closest<HTMLElement>("[data-nid]") ?? null;
    if (el && el.dataset.nid !== root) useStudio.getState().select(el.dataset.nid!);
  }, []);
  const onLabel = useCallback((key: string) => {
    activate(key);
    const f = layoutRef.current.frames.find((x) => x.key === key);
    if (f) animateTo(focusCam(f));
  }, [activate, animateTo]); // eslint-disable-line
  const onDragIn = useCallback((key: string) => activate(key), [activate]);
  const addPage = () => {
    const st = useStudio.getState();
    const p = st.project!;
    let i = p.pages.length + 1;
    while (p.pages.some((x) => x.route === `/page-${i}` || x.name === `Page ${i}`)) i++;
    st.newPage(`Page ${i}`, `/page-${i}`);
  };

  // ---------- input ----------
  const gesture = useRef<null | { id: number; x: number; y: number; moved: boolean; button: number; frame?: string; pan: boolean }>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<null | { d: number; mx: number; my: number; cam: Cam }>(null);
  const local = (e: { clientX: number; clientY: number }) => { const r = rootRef.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  /**
   * Frames render their pages through React portals, so pointer events from inside a frame's document bubble
   * up the React tree to these handlers too. Only events from the board's own DOM count here.
   */
  const own = (e: React.SyntheticEvent) => !!rootRef.current && rootRef.current.contains(e.target as Node);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!own(e)) return;
    const t = e.target as HTMLElement;
    if (t.closest(".board-ui") || (e.button !== 0 && e.button !== 1)) return;
    stopAnim();
    // Clicking the board takes focus off toolbar buttons (Space would press them instead of panning).
    const ae = document.activeElement as HTMLElement | null;
    if (ae && ae !== document.body && !rootRef.current!.contains(ae)) ae.blur?.();
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, local(e));
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
        pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cam: { ...cam.current } };
        gesture.current = null;
      }
    }
    if (!pinch.current) gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, button: e.button, frame: t.closest<HTMLElement>("[data-frame]")?.dataset.frame, pan: hand || e.button === 1 };
    try { rootRef.current!.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (e.button === 1 || hand) e.preventDefault();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!own(e)) return;
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, local(e));
      const p = pinch.current;
      if (p && touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const z = clampZoom((p.cam.z * d) / Math.max(1, p.d));
        const px = (p.mx - p.cam.x) / p.cam.z, py = (p.my - p.cam.y) / p.cam.z;
        setCam({ x: mx - px * z, y: my - py * z, z });
        return;
      }
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    if (!g.moved) { g.moved = true; setPanning(true); }
    g.x = e.clientX; g.y = e.clientY;
    setCam({ ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!own(e)) return;
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (g.moved) { setPanning(false); setCam(cam.current, true); }
    if (g.moved || g.pan || g.button !== 0 || e.type === "pointercancel") return;
    if (g.frame) activate(g.frame, e);
    else useStudio.getState().select(null);
  };

  // A transparent cover over the frames while a wheel gesture runs (see bridge.wheel).
  const coverRef = useRef<HTMLDivElement>(null);
  const coverT = useRef(0);
  const cover = useCallback((on: boolean) => {
    const el = coverRef.current;
    if (!el) return;
    window.clearTimeout(coverT.current);
    el.style.display = on ? "block" : "none";
    if (on) coverT.current = window.setTimeout(() => { el.style.display = "none"; }, 220);
  }, []);
  useEffect(() => () => window.clearTimeout(coverT.current), []);

  // Wheel over the board (frames forward theirs through the bridge).
  useEffect(() => {
    const el = rootRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnim();
      if (coverRef.current?.style.display === "block") cover(true);
      const r = el.getBoundingClientRect();
      setCam(wheelCam(cam.current, e, e.clientX - r.left, e.clientY - r.top, sizeRef.current.h));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setCam, cover]);

  // Space = hand tool.
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code !== "Space" || typingIn(e.target) || useStudio.getState().palette) return; e.preventDefault(); if (!e.repeat) setHand(true); };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setHand(false); };
    const blur = () => setHand(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  // Commands + requests from frames, shortcuts and the command palette.
  useEffect(() => {
    bridge.live = true;
    bridge.wheel = (e, fr) => {
      const root = rootRef.current;
      if (!root) return;
      stopAnim();
      const r = fr.getBoundingClientRect(), s = root.getBoundingClientRect();
      const k = r.width / Math.max(1, fr.offsetWidth);
      setCam(wheelCam(cam.current, e, r.left - s.left + e.clientX * k, r.top - s.top + e.clientY * k, sizeRef.current.h));
      // The frame moves under the pointer from here on (and its coordinates lag behind): cover the board for
      // the rest of the gesture so the next wheel events arrive in studio coordinates.
      cover(true);
    };
    bridge.panFrom = (doc, e) => {
      stopAnim();
      // A frame keeps the pointer while the button is down, and its frame-local coordinates go stale as the
      // frame moves under it: pan by screen deltas instead.
      let last: { x: number; y: number } | null = { x: e.screenX, y: e.screenY };
      setPanning(true);
      const move = (ev: Event) => {
        const p = { x: (ev as PointerEvent).screenX, y: (ev as PointerEvent).screenY };
        if (last) setCam({ ...cam.current, x: cam.current.x + p.x - last.x, y: cam.current.y + p.y - last.y });
        last = p;
      };
      const up = () => {
        for (const t of [doc, window] as EventTarget[]) { t.removeEventListener("pointermove", move); t.removeEventListener("pointerup", up); }
        setPanning(false);
        setCam(cam.current, true);
      };
      for (const t of [doc, window] as EventTarget[]) { t.addEventListener("pointermove", move); t.addEventListener("pointerup", up); }
    };
    bridge.hand = (on) => setHand(on);
    bridge.reveal = (fr, r) => {
      const key = fr.closest<HTMLElement>("[data-frame]")?.dataset.frame;
      const f = key ? frameOf(key) : undefined;
      if (!f || !cam.current.z) return;
      const rect = { x: f.x + r.x, y: f.y + r.y, w: Math.max(1, r.w), h: Math.max(1, r.h) };
      const v = viewRect(cam.current, sizeRef.current);
      if (intersects(rect, v)) return;
      animateTo(centerOn(cam.current, { ...rect, h: Math.min(rect.h, v.h * 0.8) }, sizeRef.current));
    };
    bridge.zoomBy = (f) => { const s = sizeRef.current; animateTo(zoomAt(cam.current, s.w / 2, s.h / 2, f)); };
    bridge.actual = () => { const s = sizeRef.current; if (cam.current.z) animateTo(zoomAt(cam.current, s.w / 2, s.h / 2, 1 / cam.current.z)); };
    bridge.fit = () => animateTo(fitRect(layoutRef.current.bounds, sizeRef.current, { max: 1, pad: 72 }));
    bridge.focus = () => { const f = frameOf(activeRef.current); if (f) animateTo(focusCam(f)); };
    return () => resetBoardBridge();
  }, [setCam, animateTo, cover]); // eslint-disable-line

  const toggleMap = () => setShowMap((v) => { try { localStorage.setItem(LS_MAP, v ? "0" : "1"); } catch { /* */ } return !v; });
  const jump = useCallback((wx: number, wy: number) => {
    const s = sizeRef.current, z = cam.current.z;
    stopAnim();
    setCam({ z, x: s.w / 2 - wx * z, y: s.h / 2 - wy * z });
  }, [setCam]);

  const pagesById = useMemo(() => new Map(project.pages.map((p) => [p.id, p])), [project.pages]);
  const bg = project.theme.colors.background, fg = project.theme.colors.text;

  return (
    <div
      ref={rootRef}
      className={`board${hand ? " is-hand" : ""}${panning ? " is-panning" : ""}`}
      data-testid="board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onMouseDown={(e) => { if (e.button === 1 && own(e)) e.preventDefault(); }}
      onContextMenu={(e) => { if (own(e) && !(e.target as HTMLElement).closest(".board-ui")) e.preventDefault(); }}
    >
      <div ref={planeRef} className="board__plane">
        {layout.frames.map((f) => {
          const pg = pagesById.get(f.pageId);
          if (!pg) return null;
          return (
            <FrameView key={f.key} f={f} name={pg.name} cms={!!pg.collection} route={pg.route} dev={deviceName(project, f.device)}
              live={live.has(f.key)} active={f.key === activeKey} onHeight={heightCb(f)} bg={bg} fg={fg} onLabel={onLabel} onDragIn={onDragIn} />
          );
        })}
        <div className="bghost board-ui" style={{ left: layout.ghost.x, top: layout.ghost.y, width: layout.ghost.w, height: layout.ghost.h }}>
          <button type="button" onClick={addPage} title="Add a page"><FilePlus2 size={44} strokeWidth={2} /><span>New page</span></button>
        </div>
      </div>
      {hand && <div className="board__hand" />}
      <div ref={coverRef} className="board__cover" style={{ display: "none" }} />
      <div className="zoom-pill board-pill glass board-ui" role="group" aria-label="Board zoom">
        <button type="button" aria-label="Zoom out" title="Zoom out (Ctrl −)" onClick={() => bridge.zoomBy(0.8)}><Minus size={14} strokeWidth={2.6} /></button>
        <button type="button" className="zoom-pill__level" title="Zoom to 100% (Ctrl 0)" onClick={() => bridge.actual()}><span ref={zoomLabel}>{Math.round((view.z || 1) * 100)}%</span></button>
        <button type="button" aria-label="Zoom in" title="Zoom in (Ctrl +)" onClick={() => bridge.zoomBy(1.25)}><Plus size={14} strokeWidth={2.6} /></button>
        <span className="zoom-pill__sep" />
        <button type="button" aria-label="Fit everything" title="Fit everything (Shift+1)" onClick={() => bridge.fit()}><Scan size={14} strokeWidth={2.4} /></button>
        <button type="button" aria-label="Focus the frame you're editing" title="Focus the frame you're editing (Shift+2)" onClick={() => bridge.focus()}><LocateFixed size={14} strokeWidth={2.4} /></button>
        <button type="button" aria-label="Overview map" title="Overview map" aria-pressed={showMap} className={showMap ? "is-on" : undefined} onClick={toggleMap}><MapIcon size={14} strokeWidth={2.4} /></button>
      </div>
      {showMap && <Minimap layout={layout} activeKey={activeKey} live={live} s={mapScale} viewRef={mapView} onJump={jump} />}
    </div>
  );
}

const FrameView = memo(function FrameView({ f, name, cms, route, dev, live, active, onHeight, bg, fg, onLabel, onDragIn }: {
  f: BoardFrame; name: string; cms: boolean; route: string; dev: string; live: boolean; active: boolean; onHeight: (h: number) => void;
  bg: string; fg: string; onLabel: (key: string) => void; onDragIn: (key: string) => void;
}) {
  const props = useMemo<BoardFrameProps>(() => ({ pageId: f.pageId, active, initialH: f.h, onHeight }), [f.pageId, active, f.h, onHeight]);
  return (
    <div className={`bframe${active ? " is-active" : ""}${live ? "" : " is-ph"}`} data-frame={f.key} data-page={f.pageId} data-device={f.device} style={{ left: f.x, top: f.y, width: f.w, height: f.h }}>
      <button type="button" className="bframe__label board-ui" style={{ maxWidth: `calc(${f.w}px * var(--z, 1))` }} title={`${name} · ${dev} (${f.w}px)`} onClick={() => onLabel(f.key)}>
        <b>{name}</b>{cms && <i>CMS</i>}<span>{dev} · {f.w}</span>{f.col === 0 && <em>{route}</em>}
      </button>
      <div className="bframe__box">
        {live
          ? <Canvas compact={false} device={f.device} board={props} />
          : <div className="bframe__ph" style={{ background: bg, color: fg }}><b>{name}</b><span>{dev}</span></div>}
        {!active && <div className="bframe__shield" onDragEnter={() => onDragIn(f.key)} />}
      </div>
    </div>
  );
});

function Minimap({ layout, activeKey, live, s, viewRef, onJump }: { layout: BoardLayout; activeKey: string; live: Set<string>; s: number; viewRef: React.RefObject<SVGRectElement | null>; onJump: (x: number, y: number) => void }) {
  const b = layout.bounds;
  const drag = useRef(false);
  const at = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); onJump(b.x + (e.clientX - r.left) / s, b.y + (e.clientY - r.top) / s); };
  return (
    <div className="board-map glass board-ui" aria-label="Board overview">
      <svg width={Math.max(40, Math.round(b.w * s))} height={Math.max(28, Math.round(b.h * s))}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={(e) => { if (drag.current) at(e); }}
        onPointerUp={() => { drag.current = false; }}>
        {layout.frames.map((f) => (
          <rect key={f.key} x={(f.x - b.x) * s} y={(f.y - b.y) * s} width={Math.max(1, f.w * s)} height={Math.max(1, f.h * s)} rx={1}
            className={f.key === activeKey ? "is-active" : live.has(f.key) ? "is-live" : undefined} />
        ))}
        <rect ref={viewRef} className="board-map__view" x={0} y={0} width={0} height={0} rx={2} />
      </svg>
    </div>
  );
}
