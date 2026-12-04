import { guarded } from "./netguard.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * /proxy: lets the web studio reach MCP servers (and their OAuth endpoints) that don't allow browser calls.
 * Only for studios that hold this server's relay key, never to private addresses, no redirects followed.
 * The target goes in X-Wren-Target, extra headers in X-Wren-Headers (JSON); the reply streams back as is.
 */

const PASS_REQ = ["content-type", "accept", "authorization", "mcp-session-id", "mcp-protocol-version", "mcp-method", "mcp-name", "last-event-id"];
const PASS_RES = ["content-type", "mcp-session-id", "www-authenticate", "cache-control", "location"];
const MAX_BODY = 2_000_000;

export function privateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (isIP(v) === 6) return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
  return true;
}

export async function targetOk(u: URL, allowPrivate: boolean): Promise<string | null> {
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Only http(s) addresses";
  if (u.username || u.password) return "No credentials in the address";
  if (allowPrivate) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) return "Private addresses can't be reached through Connect";
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((x) => x.address);
  if (!ips.length) return "That address doesn't resolve";
  if (ips.some(privateAddress)) return "Private addresses can't be reached through Connect";
  return null;
}

function readBody(req: IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const parts: Uint8Array[] = []; let n = 0;
    const r = req as unknown as { on(ev: string, f: (x?: unknown) => void): void; destroy(): void };
    r.on("data", (c) => { const u = c as Uint8Array; n += u.length; if (n > MAX_BODY) { reject(Object.assign(new Error("Too big"), { status: 413 })); r.destroy(); } else parts.push(u); });
    r.on("end", () => { const out = new Uint8Array(n); let i = 0; for (const x of parts) { out.set(x, i); i += x.length; } resolve(out); });
    r.on("error", (e) => reject(e as Error));
  });
}

export interface ProxyOpts { relayKey?: string; allowPrivate: boolean; safeEq(a: string, b: string): boolean; limit(): boolean; fetch?: typeof fetch }

export async function proxyRoute(req: IncomingMessage, res: ServerResponse, o: ProxyOpts): Promise<void> {
  const fail = (status: number, error: string, message: string) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error, message })); };
  if (!o.relayKey) return fail(403, "proxy_off", "Set RELAY_KEY on the Connect server to use it for MCP + API calls.");
  if (!o.safeEq(String(req.headers["x-wren-key"] ?? ""), o.relayKey)) return fail(401, "relay_key", "This Connect server needs its relay key (Settings → Connect server).");
  if (!o.limit()) return fail(429, "slow_down", "Too many calls, try again in a minute.");
  const method = String(req.method ?? "GET").toUpperCase();
  if (!["GET", "POST", "DELETE", "PUT", "PATCH"].includes(method)) return fail(405, "method", "Not supported");
  let target: URL;
  try { target = new URL(String(req.headers["x-wren-target"] ?? "")); } catch { return fail(400, "target", "Send the address in X-Wren-Target"); }
  const why = await targetOk(target, o.allowPrivate);
  if (why) return fail(403, "target", why);
  const headers: Record<string, string> = {};
  for (const h of PASS_REQ) { const v = req.headers[h]; if (typeof v === "string") headers[h] = v; }
  const extra = req.headers["x-wren-headers"];
  if (typeof extra === "string" && extra) {
    try { for (const [k, v] of Object.entries(JSON.parse(extra) as Record<string, unknown>)) if (/^[A-Za-z0-9-]{1,64}$/.test(k) && !/^(host|cookie|connection|content-length|transfer-encoding)$/i.test(k)) headers[k] = String(v); }
    catch { return fail(400, "headers", "X-Wren-Headers must be JSON"); }
  }
  const body = method === "GET" || method === "DELETE" ? undefined : await readBody(req);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), method === "GET" ? 6 * 3600_000 : 10 * 60_000);
  res.on("close", () => { clearTimeout(timer); ac.abort(); });
  let up: Response;
  try {
    up = await guarded(() => (o.fetch ?? fetch)(target.toString(), { method, headers, ...(body ? { body: body as unknown as BodyInit } : {}), redirect: "manual", signal: ac.signal }), o.allowPrivate);
  } catch (e) { clearTimeout(timer); return fail(502, "upstream", `Couldn't reach it: ${(e as Error).message}`); }
  const out: Record<string, string> = { "X-Accel-Buffering": "no" };
  for (const h of PASS_RES) { const v = up.headers.get(h); if (v) out[h] = v; }
  res.writeHead(up.status, out);
  if (!up.body) { clearTimeout(timer); res.end(); return; }
  const reader = up.body.getReader();
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; (res as unknown as { write(c: Uint8Array): void }).write(value); }
  } catch { /* client or server went away */ }
  clearTimeout(timer);
  res.end();
}
