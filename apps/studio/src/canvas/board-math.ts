/**
 * Board (infinite canvas) geometry. Pure: no DOM, no React, so it's unit-tested directly.
 *
 * The board is a plane of frames: one row per page, one column per breakpoint. The camera
 * maps a plane point P to the stage point (x + P.x * z, y + P.y * z).
 */

export interface Cam { x: number; y: number; z: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }
export interface BoardFrame extends Rect { key: string; pageId: string; device: string; row: number; col: number }
export interface BoardRow { pageId: string; y: number; h: number }
export interface BoardLayout { frames: BoardFrame[]; rows: BoardRow[]; bounds: Rect; ghost: Rect }

export const BOARD_GAP = { x: 96, y: 180 };
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 4;
/** Viewport height each breakpoint family is designed at: vh units resolve against it on the board. */
export const BOARD_VIEWPORT = { desktop: 900, tablet: 1180, phone: 874 } as const;
export const GHOST_H = 240;

export const frameKey = (pageId: string, device: string) => `${pageId}@${device}`;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Rows of pages, columns of breakpoints; a row is as tall as its tallest frame. The "new page" ghost sits under the last row. */
export function boardLayout(pages: string[], devices: { id: string; w: number }[], heightOf: (pageId: string, device: string) => number, gap = BOARD_GAP): BoardLayout {
  const cols: number[] = [];
  let x = 0;
  for (const d of devices) { cols.push(x); x += d.w + gap.x; }
  const width = Math.max(0, x - gap.x);
  const frames: BoardFrame[] = [];
  const rows: BoardRow[] = [];
  let y = 0;
  pages.forEach((pageId, r) => {
    let rowH = 0;
    devices.forEach((d, c) => {
      const h = Math.max(1, Math.round(heightOf(pageId, d.id)));
      rowH = Math.max(rowH, h);
      frames.push({ key: frameKey(pageId, d.id), pageId, device: d.id, x: cols[c]!, y, w: d.w, h, row: r, col: c });
    });
    rows.push({ pageId, y, h: rowH });
    y += rowH + gap.y;
  });
  const ghost = { x: 0, y, w: devices[0]?.w ?? 1200, h: GHOST_H };
  return { frames, rows, ghost, bounds: { x: 0, y: 0, w: Math.max(width, ghost.w), h: y + GHOST_H } };
}

/** Zoom by `f` keeping the stage point (sx, sy) still. */
export function zoomAt(c: Cam, sx: number, sy: number, f: number): Cam {
  const z = clampZoom(c.z * f);
  const k = z / c.z;
  return { x: sx - (sx - c.x) * k, y: sy - (sy - c.y) * k, z };
}

/** Camera that shows `r` inside `view`. `top` fits the width only and lines the rect up under the top edge (tall pages). */
export function fitRect(r: Rect, view: Size, opts: { pad?: number; max?: number; top?: boolean } = {}): Cam {
  const pad = opts.pad ?? 64;
  const max = opts.max ?? 1;
  const zw = (view.w - pad * 2) / Math.max(1, r.w);
  const zh = opts.top ? Infinity : (view.h - pad * 2) / Math.max(1, r.h);
  const z = clampZoom(Math.min(max, zw, zh));
  return {
    x: view.w / 2 - (r.x + r.w / 2) * z,
    y: opts.top ? pad - r.y * z : view.h / 2 - (r.y + r.h / 2) * z,
    z,
  };
}

/** The part of the plane the stage shows. */
export function viewRect(c: Cam, view: Size): Rect {
  return { x: -c.x / c.z, y: -c.y / c.z, w: view.w / c.z, h: view.h / c.z };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function grow(r: Rect, fx: number): Rect {
  return { x: r.x - r.w * fx, y: r.y - r.h * fx, w: r.w * (1 + fx * 2), h: r.h * (1 + fx * 2) };
}

/** Pan so `r` (plane coords) is centered, keeping the zoom. */
export function centerOn(c: Cam, r: Rect, view: Size): Cam {
  return { z: c.z, x: view.w / 2 - (r.x + r.w / 2) * c.z, y: view.h / 2 - (r.y + r.h / 2) * c.z };
}

/**
 * Which frames render live (a real canvas) instead of a placeholder: the ones near the view, closest
 * to its center first, capped at `max`. Frames already live stay live a bit further out (no flicker
 * at the edge), and the frame being edited is always live.
 */
export function liveFrames(frames: BoardFrame[], c: Cam, view: Size, opts: { max?: number; margin?: number; keepMargin?: number; keep?: Set<string>; active?: string } = {}): Set<string> {
  const max = opts.max ?? 10;
  const vr = viewRect(c, view);
  const near = grow(vr, opts.margin ?? 0.35);
  const far = grow(vr, opts.keepMargin ?? 0.9);
  const cx = vr.x + vr.w / 2, cy = vr.y + vr.h / 2;
  const dist = (f: BoardFrame) => {
    const dx = Math.max(f.x - cx, 0, cx - (f.x + f.w));
    const dy = Math.max(f.y - cy, 0, cy - (f.y + f.h));
    return dx * dx + dy * dy;
  };
  const pick = frames.filter((f) => intersects(f, near) || (opts.keep?.has(f.key) && intersects(f, far)));
  pick.sort((a, b) => dist(a) - dist(b));
  const out = new Set(pick.slice(0, max).map((f) => f.key));
  if (opts.active && frames.some((f) => f.key === opts.active)) out.add(opts.active);
  return out;
}

/** Board grid dots: the pattern zooms with the camera but stays between 10 and 40 screen px apart. */
export function dotStep(z: number, base = 18): number {
  let s = base * z;
  if (!(s > 0)) return base;
  while (s < 10) s *= 2;
  while (s > 40) s /= 2;
  return s;
}

/** Wheel → camera: Ctrl/Cmd (and trackpad pinch) zooms around the pointer, everything else pans. */
export function wheelCam(c: Cam, e: { deltaX: number; deltaY: number; deltaMode?: number; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }, sx: number, sy: number, pageH = 800): Cam {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pageH : 1;
  let dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.ctrlKey || e.metaKey) {
    // Mouse wheels send big notches; trackpad pinches send a stream of small deltas.
    const f = Math.abs(dy) >= 50 ? (dy > 0 ? 1 / 1.2 : 1.2) : Math.exp(-dy * 0.01);
    return zoomAt(c, sx, sy, f);
  }
  if (e.shiftKey && !dx) { dx = dy; dy = 0; }
  return { ...c, x: c.x - dx, y: c.y - dy };
}

/**
 * Board frames are as tall as their page, so viewport units would feed back into the frame's own
 * height (a 100vh hero grows the frame, which grows the hero...). Pin them to the breakpoint's
 * design viewport instead. url(...) parts are left alone.
 */
export function freezeViewport(css: string, vh: number, vw: number): string {
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  return css.split(/(url\((?:[^)(]|\([^)]*\))*\))/g).map((part, i) => i % 2 ? part : part.replace(/(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+))(d|s|l)?(vh|vmin|vmax|vb)\b/g, (_m, num: string, _p: string, unit: string) => {
    const n = parseFloat(num);
    const base = unit === "vh" || unit === "vb" ? vh : unit === "vmin" ? Math.min(vh, vw) : Math.max(vh, vw);
    return px((n * base) / 100);
  })).join("");
}
