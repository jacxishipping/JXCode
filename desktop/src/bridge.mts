/**
 * Wren desktop: agents on this computer. The main process serves MCP (Streamable HTTP) on 127.0.0.1 and hands every
 * message to the studio window (same open/msg/close protocol as the Connect relay), so the project never leaves the
 * window that has it open. `Wren --mcp-stdio` bridges stdio-only clients (Claude Desktop) to that endpoint.
 */
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { timingSafeEqual } from "node:crypto";
import { streamableHttp } from "../../packages/mcp/node/http.ts";
import { httpTransport } from "../../packages/mcp/src/client.ts";
import type { Id, Message } from "../../packages/mcp/src/protocol.ts";

export interface BridgeEvent { type: "open" | "msg" | "close"; conn: string; msg?: Message; agent?: string }
export interface LocalMcp { url: string; port: number; send(conn: string, msg: Message, related?: Id): void; drop(conn: string): boolean; stop(): Promise<void> }

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
export const DEFAULT_PORTS = [7801, 7802, 7803, 7804, 7805, 7806, 7807, 7808, 7809, 7810];

export async function localMcp(o: { token: string; ports?: number[]; onEvent(e: BridgeEvent): void }): Promise<LocalMcp> {
  const sends = new Map<string, (m: Message, related?: Id) => void>();
  const endpoint = streamableHttp({
    open: (conn, send, req) => {
      sends.set(conn, send);
      o.onEvent({ type: "open", conn, agent: String(req.headers["user-agent"] ?? "") });
      return { receive: (m: Message) => o.onEvent({ type: "msg", conn, msg: m }), close: () => { sends.delete(conn); o.onEvent({ type: "close", conn }); } };
    },
    auth: (t) => !!t && same(t, o.token),
  });
  const server = createServer((req, res) => {
    const m = /^\/mcp(?:\/([A-Za-z0-9_-]+))?\/?$/.exec((req.url ?? "/").split("?")[0]!);
    if (!m) { res.writeHead(404); res.end(); return; }
    if (m[1]) req.headers.authorization = `Bearer ${m[1]}`; // key-in-path form for clients that can't set headers
    void endpoint(req, res);
  });
  for (const port of o.ports ?? DEFAULT_PORTS) {
    const ok = await new Promise<boolean>((resolve) => {
      const fail = () => resolve(false);
      server.once("error", fail);
      server.listen(port, "127.0.0.1", () => { server.off("error", fail); resolve(true); });
    });
    if (!ok) continue;
    return {
      url: `http://127.0.0.1:${port}/mcp`, port,
      send: (conn, msg, related) => sends.get(conn)?.(msg, related),
      drop: (conn) => endpoint.drop(conn),
      stop: () => new Promise<void>((r) => { endpoint.dropAll(); server.close(() => r()); }),
    };
  }
  throw new Error(`Ports ${(o.ports ?? DEFAULT_PORTS).join(", ")} are all taken`);
}

/** stdio ⇄ the local endpoint, one JSON-RPC message per line. Ends when stdin ends. */
export async function stdioBridge(o: { url: string; token: string; input: unknown; write(line: string): void; fetch?: typeof fetch }): Promise<void> {
  const tr = httpTransport(o.url, { token: o.token, ...(o.fetch ? { fetch: o.fetch } : {}) });
  let listening = false;
  const out = (m: unknown) => o.write(`${JSON.stringify(m)}\n`);
  tr.onMessage((m) => {
    out(m);
    if (!listening && "result" in m && (m.result as { protocolVersion?: string } | undefined)?.protocolVersion) { listening = true; void tr.listen().catch(() => {}); }
  });
  const rl = createInterface({ input: o.input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let m: Message;
    try { m = JSON.parse(line) as Message; } catch { out({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } }); continue; }
    try { await tr.send(m); } catch (e) {
      if ("method" in m && "id" in m && m.id !== undefined) out({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message: `Wren isn't sharing on this computer. Open Wren, then Agents → Share with agents → This computer. (${(e as Error).message})` } });
    }
  }
  await tr.close().catch(() => {});
}
