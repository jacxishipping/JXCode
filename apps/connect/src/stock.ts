import { guarded } from "./netguard.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { targetOk } from "./proxy.ts";

/**
 * v1.0k Stock photos, one click: the studio searches Unsplash, Pexels and Openverse through Connect, so nobody
 * pastes an API key. Wren's own keys (WREN_UNSPLASH_KEY, WREN_PEXELS_KEY) stay on the server; Openverse needs none,
 * so search works out of the box. Only photos that allow commercial use come back.
 *   GET  /stock/sources              which sources are on
 *   GET  /stock/search?q=&page=&source=all|unsplash|pexels|openverse
 *   POST /stock/track  {url}         Unsplash download ping (their API rules), Unsplash download links only
 *   GET  /stock/file?u=              the image bytes, so a photo can be saved into the project's assets
 */

export type StockSource = "unsplash" | "pexels" | "openverse";
export interface StockPhoto {
  id: string;
  source: StockSource;
  title: string;
  /** Small preview (grid), regular size (pages), largest sensible size. */
  thumb: string;
  src: string;
  full: string;
  width: number;
  height: number;
  author: string;
  authorUrl?: string;
  /** The photo's page on its site. */
  link: string;
  license: string;
  licenseUrl?: string;
  /** Unsplash: use the image from their servers (their rule), and ping `track` when it's used. */
  hotlink?: boolean;
  track?: string;
}
type Fetch = typeof fetch;
const UTM = "utm_source=wren&utm_medium=referral";
const withUtm = (u: string | undefined) => (u ? `${u}${u.includes("?") ? "&" : "?"}${UTM}` : undefined);

export function stockSources(env: Record<string, string | undefined>): StockSource[] {
  return [...(env.WREN_UNSPLASH_KEY?.trim() ? ["unsplash" as const] : []), ...(env.WREN_PEXELS_KEY?.trim() ? ["pexels" as const] : []), ...(env.STOCK_OPENVERSE === "0" ? [] : ["openverse" as const])];
}

const API = {
  unsplash: () => process.env.WREN_STOCK_UNSPLASH_API || "https://api.unsplash.com",
  pexels: () => process.env.WREN_STOCK_PEXELS_API || "https://api.pexels.com",
  openverse: () => process.env.WREN_STOCK_OPENVERSE_API || "https://api.openverse.org",
};

async function getJson(f: Fetch, url: string, headers: Record<string, string> = {}): Promise<any> {
  const r = await f(url, { headers: { Accept: "application/json", "User-Agent": "Wren/1.0 (+https://wren.osian.tech)", ...headers }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${r.status}`), { status: 502 });
  return r.json();
}

async function unsplash(f: Fetch, key: string, q: string, page: number, per: number): Promise<StockPhoto[]> {
  const j = await getJson(f, `${API.unsplash()}/search/photos?query=${encodeURIComponent(q)}&page=${page}&per_page=${per}&content_filter=high`, { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" });
  return (j.results ?? []).map((p: any): StockPhoto => ({
    id: `unsplash:${p.id}`, source: "unsplash", title: p.alt_description || p.description || "Photo",
    thumb: p.urls?.small ?? p.urls?.thumb, src: p.urls?.regular, full: `${p.urls?.raw}${String(p.urls?.raw).includes("?") ? "&" : "?"}w=2400&q=85&fm=jpg`,
    width: p.width, height: p.height, author: p.user?.name ?? "Unsplash", authorUrl: withUtm(p.user?.links?.html), link: withUtm(p.links?.html) ?? "https://unsplash.com",
    license: "Unsplash License", licenseUrl: "https://unsplash.com/license", hotlink: true, track: p.links?.download_location,
  }));
}
async function pexels(f: Fetch, key: string, q: string, page: number, per: number): Promise<StockPhoto[]> {
  const j = await getJson(f, `${API.pexels()}/v1/search?query=${encodeURIComponent(q)}&page=${page}&per_page=${per}`, { Authorization: key });
  return (j.photos ?? []).map((p: any): StockPhoto => ({
    id: `pexels:${p.id}`, source: "pexels", title: p.alt || "Photo", thumb: p.src?.medium, src: p.src?.large, full: p.src?.large2x ?? p.src?.original,
    width: p.width, height: p.height, author: p.photographer ?? "Pexels", authorUrl: p.photographer_url, link: p.url ?? "https://www.pexels.com",
    license: "Pexels License", licenseUrl: "https://www.pexels.com/license/",
  }));
}
async function openverse(f: Fetch, q: string, page: number, per: number): Promise<StockPhoto[]> {
  const j = await getJson(f, `${API.openverse()}/v1/images/?q=${encodeURIComponent(q)}&page=${page}&page_size=${per}&license_type=commercial&mature=false`);
  return (j.results ?? []).filter((p: any) => p.url && (/^https:\/\//.test(p.url) || (process.env.WREN_STOCK_TEST_HTTP === "1" && /^http:\/\//.test(p.url)))).map((p: any): StockPhoto => ({
    id: `openverse:${p.id}`, source: "openverse", title: p.title || "Photo", thumb: p.thumbnail || p.url, src: p.url, full: p.url,
    width: Number(p.width) || 0, height: Number(p.height) || 0, author: p.creator || "Unknown", ...(p.creator_url ? { authorUrl: p.creator_url } : {}),
    link: p.foreign_landing_url || p.url, license: `CC ${String(p.license ?? "").toUpperCase()}${p.license_version ? ` ${p.license_version}` : ""}`.trim(), ...(p.license_url ? { licenseUrl: p.license_url } : {}),
  }));
}

/** Search one source or all of them (taking turns, so every source shows near the top). */
export async function searchStock(env: Record<string, string | undefined>, f: Fetch, q: string, page = 1, source = "all"): Promise<{ results: StockPhoto[]; sources: StockSource[]; errors: string[] }> {
  const on = stockSources(env);
  const pick = (source === "all" ? on : on.filter((s) => s === source)) as StockSource[];
  const per = source === "all" ? 12 : 24;
  const errors: string[] = [];
  const lists = await Promise.all(pick.map(async (s) => {
    try {
      return s === "unsplash" ? await unsplash(f, env.WREN_UNSPLASH_KEY!.trim(), q, page, per) : s === "pexels" ? await pexels(f, env.WREN_PEXELS_KEY!.trim(), q, page, per) : await openverse(f, q, page, per);
    } catch (e) { errors.push(`${s}: ${(e as Error).message}`); return []; }
  }));
  const results: StockPhoto[] = [];
  for (let i = 0; lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]?.thumb && l[i]?.src) results.push(l[i]!);
  return { results, sources: on, errors };
}

const MAX_FILE = 15 * 1024 * 1024;
const TRACK = /^https:\/\/api\.unsplash\.com\/photos\/[A-Za-z0-9_-]+\/download(\?[A-Za-z0-9_=&%.-]*)?$/;

export interface StockOpts { env: Record<string, string | undefined>; fetch?: Fetch; limit(): boolean; allowPrivate: boolean; json(res: ServerResponse, status: number, body: unknown): void; readBody(req: IncomingMessage, max: number): Promise<string | null> }

export async function stockRoute(req: IncomingMessage, res: ServerResponse, url: URL, action: string, o: StockOpts): Promise<void> {
  const f = o.fetch ?? fetch;
  if (!o.limit()) return o.json(res, 429, { error: "slow_down", message: "Too many searches, wait a minute" });
  if (action === "sources" && req.method === "GET") return o.json(res, 200, { sources: stockSources(o.env) });
  if (action === "search" && req.method === "GET") {
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
    if (!q) return o.json(res, 400, { error: "bad_request", message: "Type what you're looking for" });
    const page = Math.min(50, Math.max(1, Number(url.searchParams.get("page")) || 1));
    return o.json(res, 200, await searchStock(o.env, f, q, page, url.searchParams.get("source") ?? "all"));
  }
  if (action === "track" && req.method === "POST") {
    const key = o.env.WREN_UNSPLASH_KEY?.trim();
    let body: { url?: string } = {};
    try { body = JSON.parse((await o.readBody(req, 4000)) ?? "{}"); } catch { /* empty */ }
    const t = String(body.url ?? "").replace(API.unsplash(), "https://api.unsplash.com");
    if (!key || !TRACK.test(t)) return o.json(res, 400, { error: "bad_request" });
    await f(t.replace("https://api.unsplash.com", API.unsplash()), { headers: { Authorization: `Client-ID ${key}` }, signal: AbortSignal.timeout(8000) }).catch(() => undefined);
    return o.json(res, 200, { ok: true });
  }
  if (action === "file" && req.method === "GET") {
    let target: URL;
    try { target = new URL(url.searchParams.get("u") ?? ""); } catch { return o.json(res, 400, { error: "bad_request", message: "Bad image address" }); }
    if (target.protocol !== "https:" && !(o.allowPrivate && target.protocol === "http:")) return o.json(res, 400, { error: "bad_request", message: "Only https images" });
    const why = await targetOk(target, o.allowPrivate);
    if (why) return o.json(res, 400, { error: "bad_request", message: why });
    // Follow redirects by hand: every hop is checked again, and the guard checks the address actually connected to.
    let r: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      const at = target;
      r = await guarded(() => f(at, { headers: { "User-Agent": "Wren/1.0 (+https://wren.osian.tech)", Accept: "image/*" }, redirect: "manual", signal: AbortSignal.timeout(20_000) }), o.allowPrivate).catch(() => null);
      if (!r) return o.json(res, 502, { error: "not_an_image", message: "Couldn't fetch that image" });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!loc) break;
      try { target = new URL(loc, target); } catch { return o.json(res, 400, { error: "bad_request", message: "Bad redirect" }); }
      if (target.protocol !== "https:" && !(o.allowPrivate && target.protocol === "http:")) return o.json(res, 400, { error: "bad_request", message: "Only https images" });
      const bad = await targetOk(target, o.allowPrivate);
      if (bad) return o.json(res, 400, { error: "bad_request", message: bad });
      r = null;
    }
    if (!r) return o.json(res, 502, { error: "not_an_image", message: "Too many redirects" });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(jpeg|png|webp|gif|avif)/.test(type)) return o.json(res, 502, { error: "not_an_image", message: `That address didn't send an image (${r.status})` });
    if (Number(r.headers.get("content-length") ?? 0) > MAX_FILE) return o.json(res, 413, { error: "too_big", message: "The image is over 15 MB" });
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX_FILE) return o.json(res, 413, { error: "too_big", message: "The image is over 15 MB" });
    res.writeHead(200, { "Content-Type": type.split(";")[0]!, "Content-Length": String(buf.length), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    return void res.end(buf);
  }
  return o.json(res, 404, { error: "not_found" });
}
