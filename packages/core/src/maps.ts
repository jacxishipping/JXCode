import type { Node, Project } from "./types.ts";
import { rowsOf } from "./cms.ts";

/** v2.3c built-in maps: the pins a Map layer shows (its own list + rows of a collection), and whether it's built in. */
export interface Pin { lat: number; lng: number; title?: string }
const n = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
export function mapPins(p: Project, node: Node): Pin[] {
  const out: Pin[] = [];
  for (const x of (Array.isArray(node.props.pins) ? node.props.pins : []) as Record<string, unknown>[]) {
    const pin = { lat: n(x.lat), lng: n(x.lng), ...(x.title ? { title: String(x.title) } : {}) };
    if (Number.isFinite(pin.lat) && Number.isFinite(pin.lng) && !(pin.lat === 0 && pin.lng === 0)) out.push(pin);
  }
  const c = p.data.collections.find((x) => x.id === node.props.pinsFrom);
  const lf = String(node.props.latField ?? ""), gf = String(node.props.lngField ?? ""), tf = String(node.props.titleField ?? "");
  if (c && lf && gf) for (const r of rowsOf(c)) {
    if (r._status === "draft") continue;
    const pin = { lat: n(r[lf]), lng: n(r[gf]), ...(tf && r[tf] ? { title: String(r[tf]) } : {}) };
    if (Number.isFinite(pin.lat) && Number.isFinite(pin.lng)) out.push(pin);
  }
  return out.slice(0, 500);
}
/** Built in (tiles + pins) once it has a position or pins; older maps with only an address stay the Google embed. */
export function mapBuiltIn(p: Project, node: Node): boolean {
  const lat = n(node.props.lat), lng = n(node.props.lng);
  return (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) || mapPins(p, node).length > 0;
}
export function mapCentre(node: Node): { lat: number; lng: number } | null {
  const lat = n(node.props.lat), lng = n(node.props.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? { lat, lng } : null;
}

/** Where a native map opens: its centre, or the middle of its pins with a zoom that shows them all (phone width). */
export function mapView(p: Project, node: Node, width = 360, height = Number(node.props.height) || 320): { lat: number; lng: number; zoom: number; latDelta: number } {
  const z0 = Math.max(1, Math.min(19, Math.round(n(node.props.zoom) || 14)));
  const c = mapCentre(node); const pins = mapPins(p, node);
  let lat: number, lng: number, zoom = z0;
  if (c) ({ lat, lng } = c);
  else if (pins.length) {
    const la = pins.map((x) => x.lat), lo = pins.map((x) => x.lng);
    lat = (Math.max(...la) + Math.min(...la)) / 2; lng = (Math.max(...lo) + Math.min(...lo)) / 2;
    if (pins.length > 1) {
      const span = Math.max(Math.max(...lo) - Math.min(...lo), (Math.max(...la) - Math.min(...la)) * 1.4, 0.0005);
      zoom = Math.max(1, Math.min(16, Math.floor(Math.log2((360 * width * 0.8) / (256 * span)))));
    }
  } else { lat = 20; lng = 0; zoom = 2; }
  const latDelta = Math.min(170, (height / 256) * (360 / 2 ** zoom) * Math.cos((lat * Math.PI) / 180));
  return { lat, lng, zoom, latDelta: Math.round(latDelta * 1e6) / 1e6 };
}
