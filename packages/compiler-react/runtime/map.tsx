import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";

/**
 * v2.3c Wren Map: a small slippy map with no API key and no library. Raster tiles (OpenStreetMap data, CARTO styles),
 * pins with titles, drag / pinch / buttons / double-tap to move, scroll-zoom when asked. Tiles are drawn in render, so
 * a prerendered page already shows the map before any script runs.
 */
export type MapStyle = "streets" | "light" | "dark";
export interface MapPin { lat: number; lng: number; title?: string }
export interface MapViewProps { lat?: number; lng?: number; zoom?: number; style?: MapStyle; pins?: MapPin[]; scrollZoom?: boolean; className?: string; title?: string; static?: boolean }

const TILE = 256;
const STYLE_URL: Record<MapStyle, string> = {
  streets: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
  light: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
  dark: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
};
export const MAP_ATTRIBUTION = "© OpenStreetMap contributors © CARTO";
const clampLat = (lat: number) => Math.max(-85.05112878, Math.min(85.05112878, lat));
/** World pixel at a zoom level (Web Mercator). */
export function project(lat: number, lng: number, z: number): { x: number; y: number } {
  const s = TILE * 2 ** z, r = (clampLat(lat) * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * s, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * s };
}
export function unproject(x: number, y: number, z: number): { lat: number; lng: number } {
  const s = TILE * 2 ** z, n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng: (x / s) * 360 - 180 };
}
/** Centre + zoom that shows every pin (with some room) in a w × h box. */
export function fitPins(pins: MapPin[], w: number, h: number, maxZoom = 16): { lat: number; lng: number; zoom: number } {
  const ok = pins.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (!ok.length) return { lat: 20, lng: 0, zoom: 2 };
  if (ok.length === 1) return { lat: ok[0]!.lat, lng: ok[0]!.lng, zoom: Math.min(14, maxZoom) };
  for (let z = maxZoom; z >= 1; z--) {
    const pts = ok.map((p) => project(p.lat, p.lng, z));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) <= w * 0.8 && Math.max(...ys) - Math.min(...ys) <= h * 0.75) {
      const c = unproject((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z);
      return { ...c, zoom: z };
    }
  }
  return { lat: 20, lng: 0, zoom: 1 };
}
/** Tiles covering a w × h view centred at lat/lng. */
export function tilesFor(lat: number, lng: number, z: number, w: number, h: number) {
  const c = project(lat, lng, z), n = 2 ** z;
  const x0 = Math.floor((c.x - w / 2) / TILE), x1 = Math.floor((c.x + w / 2) / TILE);
  const y0 = Math.max(0, Math.floor((c.y - h / 2) / TILE)), y1 = Math.min(n - 1, Math.floor((c.y + h / 2) / TILE));
  const out: { key: string; url: (s: string) => string; left: number; top: number; x: number; y: number }[] = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const wx = ((tx % n) + n) % n;
    out.push({ key: `${z}/${tx}/${ty}`, x: wx, y: ty, left: Math.round(tx * TILE - c.x + w / 2), top: Math.round(ty * TILE - c.y + h / 2), url: (tpl) => tpl.replace("{s}", "abcd"[(wx + ty) % 4]!).replace("{z}", String(z)).replace("{x}", String(wx)).replace("{y}", String(ty)) });
  }
  return out;
}

export function MapView({ lat, lng, zoom, style = "streets", pins = [], scrollZoom = false, className, title, static: still }: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 320 });
  const hasCentre = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const start = useMemo(() => (hasCentre ? { lat: lat!, lng: lng!, zoom: Math.round(zoom ?? 14) } : { ...fitPins(pins, size.w, size.h), ...(zoom && pins.length <= 1 ? { zoom: Math.round(zoom) } : {}) }), [lat, lng, zoom, JSON.stringify(pins), size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState(start);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setView(start), [start]);
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const z = Math.max(1, Math.min(19, view.zoom));
  const zoomBy = (d: number, at?: { x: number; y: number }) => setView((v) => {
    const nz = Math.max(1, Math.min(19, v.zoom + d)); if (nz === v.zoom) return v;
    if (!at) return { ...v, zoom: nz };
    const c = project(v.lat, v.lng, v.zoom), px = c.x + at.x - size.w / 2, py = c.y + at.y - size.h / 2;
    const f = 2 ** (nz - v.zoom), nc = { x: px * f - (at.x - size.w / 2), y: py * f - (at.y - size.h / 2) };
    return { ...unproject(nc.x, nc.y, nz), zoom: nz };
  });
  // Drag + pinch with pointer events (mouse, touch, pen).
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const down = (e: RPointerEvent<HTMLDivElement>) => { if (still || (e.target as HTMLElement).closest("button")) return; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const was = pts.current.get(e.pointerId); if (!was) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch.current && Math.abs(Math.log2(d / pinch.current)) >= 0.6) { zoomBy(d > pinch.current ? 1 : -1); pinch.current = d; } else if (!pinch.current) pinch.current = d;
      return;
    }
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    setView((v) => { const c = project(v.lat, v.lng, v.zoom); return { ...unproject(c.x - dx, c.y - dy, v.zoom), zoom: v.zoom }; });
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null; };
  useEffect(() => {
    const el = box.current; if (!el || still) return;
    const wheel = (e: WheelEvent) => {
      if (!scrollZoom && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); const r = el.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1 : -1, { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const tpl = STYLE_URL[style] ?? STYLE_URL.streets;
  const c = project(view.lat, view.lng, z);
  return (
    <div ref={box} className={`wren-map wren-map--${style}${className ? ` ${className}` : ""}`} role="region" aria-label={title ?? "Map"}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDoubleClick={(e) => { if (still) return; const r = e.currentTarget.getBoundingClientRect(); zoomBy(1, { x: e.clientX - r.left, y: e.clientY - r.top }); }}
      style={{ position: "relative", overflow: "hidden", touchAction: still ? "auto" : "none", background: style === "dark" ? "#262626" : "#e8e4dc", userSelect: "none", height: "100%", minHeight: 120 }}>
      {tilesFor(view.lat, view.lng, z, size.w, size.h).map((t) => (
        <img key={t.key} src={t.url(tpl)} alt="" draggable={false} loading="lazy" style={{ position: "absolute", left: t.left, top: t.top, width: TILE, height: TILE, maxWidth: "none", pointerEvents: "none" }} />
      ))}
      {pins.map((p, i) => {
        if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
        const q = project(p.lat, p.lng, z); const left = q.x - c.x + size.w / 2, top = q.y - c.y + size.h / 2;
        if (left < -40 || top < -40 || left > size.w + 40 || top > size.h + 40) return null;
        return (
          <span key={i} style={{ position: "absolute", left, top, transform: "translate(-50%, -100%)", zIndex: open === i ? 3 : 2 }}>
            {open === i && p.title && <span className="wren-map__tip" style={{ position: "absolute", bottom: "100%", left: "50%", transform: "translate(-50%, -6px)", background: "#fff", color: "#111", font: "600 13px/1.3 system-ui, sans-serif", padding: "6px 10px", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,.2)", whiteSpace: "nowrap" }}>{p.title}</span>}
            <button type="button" aria-label={p.title ? `Pin: ${p.title}` : "Pin"} onClick={() => setOpen(open === i ? null : i)} className="wren-map__pin"
              style={{ display: "block", width: 28, height: 36, padding: 0, border: 0, background: "none", cursor: "pointer" }}>
              <svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true"><path d="M14 35s11-11.6 11-20.5A11 11 0 0 0 3 14.5C3 23.4 14 35 14 35z" fill="var(--map-pin, #E5484D)" stroke="#fff" strokeWidth="2" /><circle cx="14" cy="14.5" r="4.2" fill="#fff" /></svg>
            </button>
          </span>
        );
      })}
      {!still && (
        <span style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", borderRadius: 10, overflow: "hidden", boxShadow: "0 2px 10px rgba(0,0,0,.18)", zIndex: 4 }}>
          {[["+", 1, "Zoom in"], ["−", -1, "Zoom out"]].map(([t, d, l]) => (
            <button key={String(l)} type="button" aria-label={String(l)} onClick={() => zoomBy(Number(d))} style={{ width: 34, height: 34, border: 0, background: "#fff", color: "#111", font: "600 18px/1 system-ui, sans-serif", cursor: "pointer", borderBottom: d === 1 ? "1px solid #e5e5e5" : 0 }}>{String(t)}</button>
          ))}
        </span>
      )}
      <span style={{ position: "absolute", right: 0, bottom: 0, background: "rgba(255,255,255,.8)", color: "#333", font: "10px/1.4 system-ui, sans-serif", padding: "1px 6px", borderTopLeftRadius: 6, zIndex: 4 }}>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" style={{ color: "inherit" }}>{MAP_ATTRIBUTION}</a>
      </span>
    </div>
  );
}

/** Free address search (OpenStreetMap Nominatim), for the studio: one result, or null. */
export async function geocode(q: string, f: typeof fetch = fetch): Promise<{ lat: number; lng: number; label: string } | null> {
  if (!q.trim()) return null;
  const r = await f(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q.trim())}`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`Address search answered ${r.status}`);
  const j = (await r.json()) as { lat: string; lon: string; display_name: string }[];
  return j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon), label: j[0].display_name } : null;
}
