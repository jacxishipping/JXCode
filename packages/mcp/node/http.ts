import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { ERR, isReq, modernMeta, META, type Id, type Message, type Req } from "../src/protocol.ts";

/**
 * MCP Streamable HTTP (2025-06-18) for node:http. POST carries one client message; requests are answered as an
 * SSE stream (progress, elicitation + sampling travel on it) or plain JSON when the client doesn't take SSE.
 * GET opens the session's stream for notifications. DELETE ends the session. Origins are checked (DNS rebinding)
 * and an optional bearer token guards the endpoint.
 *
 * 2026-07-28 (stateless): a request with no Mcp-Session-Id whose _meta names a protocol version goes to one shared
 * "modern" backend session. Its ids are renamed so two clients can both send id 1; the answer gets the client's id
 * back. MCP-Protocol-Version / Mcp-Method / Mcp-Name headers must agree with the body (-32020). Closing the response
 * early cancels the request (or ends a subscriptions/listen stream).
 */

export interface Backend { receive(msg: Message): void | Promise<void>; close(): void }
export interface EndpointOpts {
  /** Make the backend for a new session; `send` delivers server messages (related = the request they belong to). */
  open(sessionId: string, send: (msg: Message, related?: Id) => void, req: IncomingMessage): Backend;
  /** Allowed browser origins (non-browser clients send none). Default: localhost only. */
  origins?: (origin: string) => boolean;
  /** Bearer token check (return false to answer 401). */
  auth?: (token: string | undefined, req: IncomingMessage) => boolean;
  /** v2.5c the WWW-Authenticate value on a 401 (OAuth discovery: Bearer resource_metadata="…"). */
  challenge?: () => string;
  onClose?(sessionId: string): void;
}

interface Stream { res: ServerResponse; open: boolean }
/** The request handler, plus session control for hosts (the Connect relay drops sessions a reloaded tab no longer knows). */
export type Endpoint = ((req: IncomingMessage, res: ServerResponse) => Promise<void>) & { drop(sessionId: string): boolean; dropAll(): void; ids(): string[] };
interface Session { backend: Backend; get?: Stream; perRequest: Map<Id, { stream?: Stream; json?: (m: Message) => void; orig?: Id }>; queue: Message[]; modern?: boolean }

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const sse = (s: Stream, m: Message) => { if (s.open) s.res.write(`event: message\ndata: ${JSON.stringify(m)}\n\n`); };

/** 2026-07-28 header checks: the routing headers must say what the body says. */
function headerProblem(req: IncomingMessage, msg: Req, meta: Record<string, unknown>): string | null {
  const v = req.headers["mcp-protocol-version"];
  if (v !== undefined && String(v) !== String(meta[META.version])) return `MCP-Protocol-Version header (${String(v)}) doesn't match _meta (${String(meta[META.version])})`;
  const m = req.headers["mcp-method"];
  if (m !== undefined && String(m) !== msg.method) return `Mcp-Method header (${String(m)}) doesn't match the method (${msg.method})`;
  const n = req.headers["mcp-name"];
  const p = msg.params ?? {};
  const want = msg.method === "resources/read" ? p.uri : msg.method === "tools/call" || msg.method === "prompts/get" ? p.name : undefined;
  if (n !== undefined && want !== undefined && decodeURIComponent(String(n)) !== String(want)) return `Mcp-Name header doesn't match the request`;
  return null;
}

export function streamableHttp(o: EndpointOpts) {
  const sessions = new Map<string, Session>();
  let modernId: string | undefined;
  let mseq = 0;
  const okOrigin = o.origins ?? ((x: string) => LOCAL.test(x));
  const reply = (res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers });
    res.end(body !== undefined ? JSON.stringify(body) : undefined);
  };
  const rpcErr = (code: number, message: string) => ({ jsonrpc: "2.0", id: null, error: { code, message } });

  function deliver(s: Session, m: Message, related?: Id) {
    const owner = related !== undefined ? s.perRequest.get(related) : undefined;
    const final = "id" in m && !("method" in m) && m.id === related;
    if (owner) {
      const out = final && owner.orig !== undefined ? { ...m, id: owner.orig } as Message : m;
      if (owner.stream?.open) { sse(owner.stream, out); if (final) { owner.stream.open = false; owner.stream.res.end(); s.perRequest.delete(related!); } return; }
      if (owner.json && final) { owner.json(out); s.perRequest.delete(related!); return; }
      if (owner.orig !== undefined) return; // a modern JSON request: its notifications have nowhere to go
    }
    if (s.modern) return; // stateless: no GET stream, nothing to queue for
    if (s.get?.open) sse(s.get, m); else s.queue.push(m);
  }

  function drop(sid: string): boolean {
    const s = sessions.get(sid);
    if (!s) return false;
    sessions.delete(sid);
    if (sid === modernId) modernId = undefined;
    if (s.get?.open) { s.get.open = false; s.get.res.end(); }
    for (const r of s.perRequest.values()) if (r.stream?.open) { r.stream.open = false; r.stream.res.end(); }
    s.perRequest.clear();
    s.backend.close();
    o.onClose?.(sid);
    return true;
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const origin = req.headers.origin;
    if (origin && !okOrigin(String(origin))) return reply(res, 403, rpcErr(ERR.invalidRequest, "Origin not allowed"));
    const token = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ""))?.[1];
    if (o.auth && !o.auth(token, req)) return reply(res, 401, rpcErr(ERR.invalidRequest, "Unauthorized"), { "WWW-Authenticate": o.challenge?.() ?? "Bearer" });
    const sid = req.headers["mcp-session-id"] as string | undefined;
    const s = sid ? sessions.get(sid) : undefined;
    if (sid && !s) return reply(res, 404, rpcErr(ERR.invalidRequest, "Session not found: initialize again"));

    if (req.method === "GET") {
      if (!s) return reply(res, 400, rpcErr(ERR.invalidRequest, "Mcp-Session-Id required"));
      if (!String(req.headers.accept ?? "").includes("text/event-stream")) return reply(res, 406);
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write(": wren\n\n");
      const st: Stream = { res, open: true };
      s.get = st;
      for (const m of s.queue.splice(0)) sse(st, m);
      const ping = setInterval(() => { if (st.open) res.write(": ping\n\n"); }, 15_000);
      req.on("close", () => { st.open = false; clearInterval(ping); });
      return;
    }
    if (req.method === "DELETE") {
      if (!s || !sid) return reply(res, 404);
      drop(sid);
      return reply(res, 204);
    }
    if (req.method !== "POST") return reply(res, 405, undefined, { Allow: "GET, POST, DELETE" });
    let raw = "";
    for await (const ch of req) { raw += ch; if (raw.length > 4_000_000) return reply(res, 413); }
    let msg: Message;
    try { msg = JSON.parse(raw) as Message; } catch { return reply(res, 400, rpcErr(ERR.parse, "Invalid JSON")); }
    if (Array.isArray(msg)) return reply(res, 400, rpcErr(ERR.invalidRequest, "Send one message per request"));
    let session = s;
    let newId: string | undefined;
    const meta = !s && isReq(msg) ? modernMeta(msg.params) : null;
    if (meta) {
      const bad = headerProblem(req, msg as Req, meta);
      if (bad) return reply(res, 400, { jsonrpc: "2.0", id: (msg as Req).id, error: { code: ERR.headerMismatch, message: bad } });
      if (!modernId || !sessions.has(modernId)) {
        const id = `modern-${randomUUID()}`;
        const holder: Session = { backend: undefined as unknown as Backend, perRequest: new Map(), queue: [], modern: true };
        holder.backend = o.open(id, (m, related) => deliver(holder, m, related), req);
        sessions.set(id, holder);
        modernId = id;
      }
      const ms = sessions.get(modernId)!;
      const r = msg as Req;
      const inner = `m${++mseq}`;
      const st: Stream | undefined = String(req.headers.accept ?? "").includes("text/event-stream") ? { res, open: true } : undefined;
      if (r.method === "subscriptions/listen" && !st) return reply(res, 406, { jsonrpc: "2.0", id: r.id, error: { code: ERR.invalidRequest, message: "subscriptions/listen needs Accept: text/event-stream" } });
      let done = false;
      if (st) {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
        ms.perRequest.set(inner, { stream: st, orig: r.id });
      } else ms.perRequest.set(inner, { orig: r.id, json: (m) => { done = true; reply(res, 200, m); } });
      // The client hung up first: cancel (a listen stream just ends).
      res.on("close", () => {
        if (st) st.open = false;
        if (!ms.perRequest.has(inner) || done) return;
        ms.perRequest.delete(inner);
        void ms.backend.receive({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: inner, reason: "Client closed the request" } });
      });
      await ms.backend.receive({ ...r, id: inner });
      return;
    }
    if (!session) {
      if (!(isReq(msg) && msg.method === "initialize")) return reply(res, 400, rpcErr(ERR.invalidRequest, "Mcp-Session-Id required (initialize first)"));
      newId = randomUUID();
      const holder: Session = { backend: undefined as unknown as Backend, perRequest: new Map(), queue: [] };
      holder.backend = o.open(newId, (m, related) => deliver(holder, m, related), req);
      sessions.set(newId, holder);
      session = holder;
    }
    const headers: Record<string, string> = newId ? { "Mcp-Session-Id": newId } : {};
    if (!isReq(msg)) { void session.backend.receive(msg); return reply(res, 202, undefined, headers); }
    const wantsSse = String(req.headers.accept ?? "").includes("text/event-stream");
    if (wantsSse) {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no", ...headers });
      const st: Stream = { res, open: true };
      session.perRequest.set(msg.id, { stream: st });
      req.on("close", () => { st.open = false; });
    } else {
      const sess = session;
      sess.perRequest.set(msg.id, { json: (m) => reply(res, 200, m, headers) });
    }
    await session.backend.receive(msg);
  }
  return Object.assign(handle, { drop, dropAll: () => { for (const id of [...sessions.keys()]) drop(id); }, ids: () => [...sessions.keys()] }) as Endpoint;
}
