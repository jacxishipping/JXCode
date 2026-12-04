import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * v1.3b live multiplayer. One room per cloud project (owner + id). Each open studio tab streams events from the room
 * (Server-Sent Events over a fetch with the Wren session in the Authorization header) and posts its edits as small
 * JSON patches; Connect relays them to everyone else in the room, in order. Presence (who's here, which page, what
 * they selected) rides the same channel. Viewers can watch; only editors and up may send edits. Nothing is stored:
 * Wren Cloud saves stay the source of truth, rooms vanish when the last tab leaves.
 */
export interface Peer { client: string; uid: string; email: string; name: string; picture: string; color: string; role: string; page: string; selected: string | null; since: number }
interface Conn extends Peer { res: ServerResponse; ping: ReturnType<typeof setInterval> }
interface Room { key: string; conns: Map<string, Conn>; seq: number }
const COLORS = ["#FF375F", "#FF9F0A", "#30D158", "#64D2FF", "#BF5AF2", "#FFD60A", "#5E5CE6", "#FF6482", "#00C7BE", "#AC8E68"];
const CLIENT = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_PEERS = 50, MAX_ROOMS = 2000;

export function createCollab(o: { log?: (...a: unknown[]) => void } = {}) {
  const rooms = new Map<string, Room>();
  const roomOf = (key: string) => { let r = rooms.get(key); if (!r) { if (rooms.size >= MAX_ROOMS) return null; r = { key, conns: new Map(), seq: 0 }; rooms.set(key, r); } return r; };
  const peerOf = (c: Conn): Peer => ({ client: c.client, uid: c.uid, email: c.email, name: c.name, picture: c.picture, color: c.color, role: c.role, page: c.page, selected: c.selected, since: c.since });
  const send = (c: Conn, evt: Record<string, unknown>) => { try { c.res.write(`data: ${JSON.stringify(evt)}\n\n`); } catch { /* gone */ } };
  const broadcast = (r: Room, evt: Record<string, unknown>, except?: string, only?: string) => {
    r.seq += 1;
    for (const c of r.conns.values()) if (c.client !== except && (!only || c.client === only)) send(c, { ...evt, seq: r.seq });
  };
  const leave = (r: Room, client: string) => {
    const c = r.conns.get(client);
    if (!c) return;
    clearInterval(c.ping);
    r.conns.delete(client);
    broadcast(r, { type: "leave", client });
    if (!r.conns.size) rooms.delete(r.key);
  };
  return {
    /** Open the event stream for one tab. `who` is already checked (signed in + has access). */
    join(req: IncomingMessage, res: ServerResponse, key: string, who: { uid: string; email: string; name: string; picture: string; role: string }, client: string, page: string) {
      if (!CLIENT.test(client)) { res.writeHead(400, { "Content-Type": "application/json" }); return res.end('{"error":"client"}'); }
      const r = roomOf(key);
      if (!r || (r.conns.size >= MAX_PEERS && !r.conns.has(client))) { res.writeHead(503, { "Content-Type": "application/json" }); return res.end('{"error":"full","message":"Too many people in this project right now"}'); }
      if (r.conns.has(client)) leave(r, client);
      const used = new Set([...r.conns.values()].map((c) => c.color));
      const color = COLORS.find((x) => !used.has(x)) ?? COLORS[r.conns.size % COLORS.length]!;
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("retry: 2000\n\n");
      const c: Conn = { client, ...who, color, page: page.slice(0, 80), selected: null, since: Date.now(), res, ping: setInterval(() => { try { res.write(": ping\n\n"); } catch { /* gone */ } }, 15_000) };
      const others = [...r.conns.values()].map(peerOf);
      r.conns.set(client, c);
      send(c, { type: "hello", you: peerOf(c), peers: others, seq: r.seq });
      broadcast(r, { type: "join", peer: peerOf(c) }, client);
      // Someone who was already here sends the joiner the live state (their unsaved edits included).
      const host = others.find((p) => p.role !== "viewer") ?? others[0];
      if (host) broadcast(r, { type: "need-state", for: client }, undefined, host.client);
      req.on("close", () => { if (r.conns.get(client) === c) leave(r, client); });
      o.log?.("collab join", key, r.conns.size);
    },
    /** A tab's message: edits (ops), presence, or the full state for one joiner. */
    post(key: string, uid: string, body: Record<string, unknown>): { status: number; body: Record<string, unknown> } {
      const r = rooms.get(key);
      const client = String(body.client ?? "");
      const c = r?.conns.get(client);
      if (!r || !c || c.uid !== uid) return { status: 409, body: { error: "not_joined", message: "Reconnecting to the project…" } };
      if (body.type === "presence") {
        if (typeof body.page === "string") c.page = body.page.slice(0, 80);
        if (body.selected === null || typeof body.selected === "string") c.selected = body.selected === null ? null : String(body.selected).slice(0, 80);
        broadcast(r, { type: "presence", peer: peerOf(c) }, client);
        return { status: 200, body: { ok: true } };
      }
      if (body.type === "ops" || body.type === "state") {
        // v1.3c: viewers may only send comment edits.
        if (c.role === "viewer" && !(body.type === "ops" && Array.isArray(body.ops) && body.ops.every((op) => Array.isArray((op as { p?: unknown }).p) && (op as { p: unknown[] }).p[0] === "comments"))) return { status: 403, body: { error: "forbidden", message: "You can view this project, not edit it" } };
        if (body.type === "ops" && !Array.isArray(body.ops)) return { status: 400, body: { error: "ops" } };
        const to = typeof body.to === "string" ? body.to : undefined;
        if (body.type === "state" && !to) return { status: 400, body: { error: "to" } };
        broadcast(r, body.type === "ops" ? { type: "ops", from: client, ops: body.ops } : { type: "state", from: client, project: body.project }, client, to);
        return { status: 200, body: { ok: true, seq: r.seq } };
      }
      return { status: 400, body: { error: "type" } };
    },
    peers: (key: string) => [...(rooms.get(key)?.conns.values() ?? [])].map(peerOf),
    /** Access was taken away (unshared): drop that account's tabs from the room. */
    /** v2.5d account deleted: its rooms close and it leaves everyone else's. */
    dropUser(uid: string, email: string) { for (const [key, r] of [...rooms]) for (const c of [...r.conns.values()]) if (key.startsWith(`${uid}/`) || c.uid === uid || (email && c.email.toLowerCase() === email)) { send(c, { type: "removed" }); try { c.res.end(); } catch { /* gone */ } leave(r, c.client); } },
    kick(key: string, email: string) { const r = rooms.get(key); if (r) for (const c of [...r.conns.values()]) if (c.email.toLowerCase() === email.toLowerCase()) { send(c, { type: "removed" }); try { c.res.end(); } catch { /* gone */ } leave(r, c.client); } },
    count: () => rooms.size,
  };
}
