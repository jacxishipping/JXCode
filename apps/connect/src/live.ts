import type { ServerResponse } from "node:http";

/**
 * v1.1m live preview on a real phone. The studio opens a session (id + secret key), keeps the open project here
 * (every edit, debounced) with its uploaded files, and shows a QR code for <connect>/live/<id>. Phones that open it
 * load the studio in player mode, read the project + files from here and follow edits through server-sent events.
 * Only whoever holds the key can change a session; the id alone lets someone look (it's a preview link).
 * Sessions live in memory and end after 12 idle hours (or when the studio stops them).
 */
interface Asset { type: string; bytes: Uint8Array }
interface Session { hash: string; rev: number; page: string; project: string; assets: Map<string, Asset>; bytes: number; phones: Set<ServerResponse>; used: number; created: number }

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");
async function sha(s: string) { return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))); }
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
export const LIVE_ID = /^[A-Za-z0-9_-]{12}$/;

export function createLive(o: { now?: () => number; maxSessions?: number; maxBytes?: number; idleMs?: number } = {}) {
  const now = o.now ?? Date.now;
  const maxBytes = o.maxBytes ?? 40_000_000, idleMs = o.idleMs ?? 12 * 3600_000;
  const sessions = new Map<string, Session>();
  const send = (res: ServerResponse, event: string, data: unknown) => { try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* gone */ } };
  const sweep = () => { for (const [id, s] of sessions) if (now() - s.used > idleMs) end(id); };
  const end = (id: string) => { const s = sessions.get(id); if (!s) return; for (const r of s.phones) { send(r, "ended", {}); try { r.end(); } catch { /* */ } } sessions.delete(id); };
  const beat = setInterval(() => { for (const s of sessions.values()) for (const r of s.phones) { try { r.write(": keep-alive\n\n"); } catch { /* */ } } sweep(); }, 20_000);
  beat.unref?.();
  async function owned(id: string, key: string): Promise<Session> {
    const s = sessions.get(id);
    if (!s) throw Object.assign(new Error("This preview has ended"), { status: 404 });
    if (!same(s.hash, await sha(key))) throw Object.assign(new Error("Wrong key"), { status: 401 });
    s.used = now();
    return s;
  }
  return {
    async start(): Promise<{ id: string; key: string }> {
      sweep();
      if (sessions.size >= (o.maxSessions ?? 500)) throw Object.assign(new Error("Too many live previews right now"), { status: 503 });
      const id = b64(crypto.getRandomValues(new Uint8Array(9)));
      const key = b64(crypto.getRandomValues(new Uint8Array(32)));
      sessions.set(id, { hash: await sha(key), rev: 0, page: "", project: "", assets: new Map(), bytes: 0, phones: new Set(), used: now(), created: now() });
      return { id, key };
    },
    /** A new version of the project (and the page the studio shows). Returns how many phones are watching. */
    async put(id: string, key: string, body: { rev?: unknown; page?: unknown; project?: unknown }): Promise<number> {
      const s = await owned(id, key);
      const project = typeof body.project === "string" ? body.project : body.project === undefined ? s.project : JSON.stringify(body.project);
      if (project.length > 8_000_000) throw Object.assign(new Error("Project too big for a live preview"), { status: 413 });
      s.project = project; s.rev = Math.max(s.rev + 1, Number(body.rev) || 0); if (typeof body.page === "string") s.page = body.page.slice(0, 80);
      for (const r of s.phones) send(r, "project", { rev: s.rev, page: s.page });
      return s.phones.size;
    },
    async putAsset(id: string, key: string, assetId: string, type: string, bytes: Uint8Array): Promise<void> {
      const s = await owned(id, key);
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(assetId)) throw Object.assign(new Error("Bad file id"), { status: 400 });
      const old = s.assets.get(assetId)?.bytes.length ?? 0;
      if (s.bytes - old + bytes.length > maxBytes) throw Object.assign(new Error("Files too big for a live preview"), { status: 413 });
      s.assets.set(assetId, { type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream", bytes });
      s.bytes += bytes.length - old;
    },
    stop: async (id: string, key: string) => { await owned(id, key); end(id); },
    project: (id: string) => { const s = sessions.get(id); return s && s.project ? { rev: s.rev, page: s.page, project: s.project } : null; },
    asset: (id: string, assetId: string) => sessions.get(id)?.assets.get(assetId) ?? null,
    exists: (id: string) => sessions.has(id),
    phones: (id: string) => sessions.get(id)?.phones.size ?? 0,
    /** How many phones are watching (the studio asks, with its key). */
    watching: async (id: string, key: string) => (await owned(id, key)).phones.size,
    /** A phone listens for edits (server-sent events). */
    watch(id: string, res: ServerResponse): boolean {
      const s = sessions.get(id);
      if (!s) return false;
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no", "Access-Control-Allow-Origin": "*" });
      if (s.phones.size >= 20) { send(res, "full", {}); res.end(); return true; }
      s.phones.add(res);
      send(res, "hello", { rev: s.rev, page: s.page });
      res.on("close", () => s.phones.delete(res));
      return true;
    },
    size: () => sessions.size,
    close: () => clearInterval(beat),
  };
}
export type Live = ReturnType<typeof createLive>;
