/**
 * v2.5b Wren Hosting, CDN-ready. Works with no CDN at all (precompressed files, ETags, byte ranges, a small memory
 * cache) and gets faster with one in front (Cloudflare or any pull CDN): edge-cacheable headers, and a purge as soon as
 * a site is published, rolled back or unpublished, so visitors never wait on stale pages.
 *
 * Env: WREN_CDN=cloudflare + CLOUDFLARE_API_TOKEN (Zone → Cache Purge) + CLOUDFLARE_ZONE_ID, or WREN_CDN_PURGE_URL
 * (any CDN: we POST { hosts, paths }). WREN_TRUST_CDN=cloudflare uses CF-Connecting-IP for visitors' addresses.
 */
import { brotliCompressSync, constants as Z, gzipSync } from "node:zlib";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const TEXT = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".xml", ".txt", ".map", ".webmanifest", ".ico", ".wasm"]);

/** Write .br + .gz next to text files (only when they're really smaller). Returns how many were made. */
export function precompress(dir: string): number {
  let n = 0;
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      if (f.startsWith(".fn") || f.endsWith(".br") || f.endsWith(".gz")) continue;
      const p = join(d, f), st = statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      if (!TEXT.has(extname(f).toLowerCase()) || st.size < 512 || st.size > 12_000_000) continue;
      const raw = readFileSync(p);
      const br = brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: st.size > 2_000_000 ? 9 : 11, [Z.BROTLI_PARAM_SIZE_HINT]: st.size } });
      if (br.length < raw.length * 0.95) { writeFileSync(`${p}.br`, br); n++; }
      const gz = gzipSync(raw, { level: 9 });
      if (gz.length < raw.length * 0.95) { writeFileSync(`${p}.gz`, gz); n++; }
    }
  };
  walk(dir);
  return n;
}
/** Precompressed copies aren't files of the site. */
export const isCompressedCopy = (name: string, dir: string) => (name.endsWith(".br") || name.endsWith(".gz")) && existsSync(join(dir, name.slice(0, -3)));

/** The best file for this visitor: brotli, then gzip, then the original. */
export function negotiate(file: string, acceptEncoding: string): { path: string; encoding: "" | "br" | "gzip" } {
  const ae = acceptEncoding.toLowerCase();
  if (!TEXT.has(extname(file).toLowerCase())) return { path: file, encoding: "" };
  if (/\bbr\b/.test(ae) && existsSync(`${file}.br`)) return { path: `${file}.br`, encoding: "br" };
  if (/\bgzip\b/.test(ae) && existsSync(`${file}.gz`)) return { path: `${file}.gz`, encoding: "gzip" };
  return { path: file, encoding: "" };
}
export const compressible = (file: string) => TEXT.has(extname(file).toLowerCase());

/** "bytes=0-99" → the slice (null = whole file, "bad" = can't satisfy). One range only, like most CDNs ask for. */
export function rangeOf(header: string | undefined, size: number): { start: number; end: number } | null | "bad" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number, end: number;
  if (!m[1]) { const n = Number(m[2]); if (!n) return "bad"; start = Math.max(0, size - n); end = size - 1; }
  else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  if (start > end || start >= size) return "bad";
  return { start, end };
}

/** Cache rules: hashed assets forever, pages briefly at the edge (purged on publish), private things never. */
export function cacheControl(o: { immutable: boolean; html: boolean; private: boolean; preview: boolean; status: number }): Record<string, string> {
  if (o.private) return { "Cache-Control": "private, no-store" };
  if (o.preview) return { "Cache-Control": "no-cache", "CDN-Cache-Control": "no-store" };
  if (o.status === 404) return { "Cache-Control": "public, max-age=0, s-maxage=60" };
  if (o.immutable) return { "Cache-Control": "public, max-age=31536000, immutable" };
  if (o.html) return { "Cache-Control": "public, max-age=0, must-revalidate", "CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400", "Surrogate-Control": "max-age=600, stale-while-revalidate=86400" };
  return { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" };
}

/** A small in-memory cache of hot files (keyed by path + size + time, so a new deploy never serves an old copy). */
export function memoryCache(maxBytes = 64_000_000, maxFile = 2_000_000) {
  const m = new Map<string, Buffer>();
  let total = 0;
  return {
    read(path: string, size: number, mtime: number): Buffer {
      const k = `${path}|${size}|${mtime}`;
      const hit = m.get(k);
      if (hit) { m.delete(k); m.set(k, hit); return hit; }
      const b = readFileSync(path);
      if (b.length <= maxFile) {
        m.set(k, b); total += b.length;
        while (total > maxBytes && m.size) { const [ok, ov] = m.entries().next().value as [string, Buffer]; m.delete(ok); total -= ov.length; }
      }
      return b;
    },
    get size() { return total; },
  };
}

export type Purge = (hosts: string[], paths: string[]) => Promise<{ ok: boolean; purged: number; via: string; error?: string }>;
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The purge for this server's CDN (null when there's none). Pages only: assets are content-hashed. */
export function purger(env: Record<string, string | undefined>, f: Fetch = fetch as unknown as Fetch): Purge | null {
  if (env.WREN_CDN === "cloudflare" && env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ZONE_ID) {
    return async (hosts, paths) => {
      const call = (body: unknown) => f(`https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID}/purge_cache`, { method: "POST", headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
      // Whole hostnames first (every page, dynamic ones too; all plans have it now), single pages if that's refused.
      if (hosts.length && hosts.length <= 30) { const r = await call({ hosts }); if (r?.ok) return { ok: true, purged: hosts.length, via: "cloudflare" }; }
      paths = paths.filter((p) => !/[:*[]/.test(p));
      const urls = [...new Set(hosts.flatMap((h) => paths.map((p) => `https://${h}${p.startsWith("/") ? p : `/${p}`}`)))].slice(0, 3000);
      let purged = 0;
      for (let i = 0; i < urls.length; i += 30) {
        const r = await call({ files: urls.slice(i, i + 30) });
        if (!r || !r.ok) return { ok: false, purged, via: "cloudflare", error: r ? `Cloudflare answered ${r.status}` : "Couldn't reach Cloudflare" };
        purged += Math.min(30, urls.length - i);
      }
      return { ok: true, purged, via: "cloudflare" };
    };
  }
  if (env.WREN_CDN_PURGE_URL) {
    return async (hosts, paths) => {
      const r = await f(env.WREN_CDN_PURGE_URL!, { method: "POST", headers: { "Content-Type": "application/json", ...(env.WREN_CDN_PURGE_KEY ? { Authorization: `Bearer ${env.WREN_CDN_PURGE_KEY}` } : {}) }, body: JSON.stringify({ hosts, paths }) }).catch(() => null);
      return r?.ok ? { ok: true, purged: hosts.length * paths.length, via: "webhook" } : { ok: false, purged: 0, via: "webhook", error: r ? `The purge address answered ${r.status}` : "Couldn't reach the purge address" };
    };
  }
  return null;
}

/** Cloudflare's edge addresses (https://www.cloudflare.com/ips): only they may tell us the visitor's address. */
const CF4 = ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22"];
const CF6 = ["2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32"];
const v4 = (ip: string) => ip.split(".").reduce((a, x) => (a << 8) + Number(x), 0) >>> 0;
export function isCloudflare(ip: string): boolean {
  const a = ip.replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) return CF4.some((c) => { const [net, bits] = c.split("/") as [string, string]; const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0; return (v4(a) & mask) === (v4(net) & mask); });
  const low = a.toLowerCase();
  return CF6.some((c) => { const [net, bits] = c.split("/") as [string, string]; const groups = Math.floor(Number(bits) / 16); const pre = net.split(":").slice(0, groups).map((g) => g.padStart(4, "0")).join(":"); return low.split(":").slice(0, groups).map((g) => g.padStart(4, "0")).join(":") === pre; });
}
/** The visitor's address behind Cloudflare (when trusted), else what we had. */
export function visitorIp(hop: string, headers: Record<string, string | string[] | undefined>, env: Record<string, string | undefined>): string {
  if (env.WREN_TRUST_CDN === "cloudflare" && isCloudflare(hop)) { const cf = String(headers["cf-connecting-ip"] ?? "").trim(); if (cf) return cf; }
  return hop;
}
