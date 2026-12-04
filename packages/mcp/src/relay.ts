/**
 * The tab side of the Wren Connect relay: a studio tab (or the desktop renderer) shares its project, and every agent
 * that connects to /mcp/<relay> on the Connect server gets its own McpSession here. Works in browsers and Node
 * (fetch-based SSE, no EventSource). Tokens are minted by the tab and kept with the project, so the relay id and the
 * agent's MCP URL stay the same across reloads and Connect server restarts.
 */
import { McpSession, type ClientInfo, type Id, type Message, type ServerDef } from "./protocol.ts";

export interface RelayConn { conn: string; agent: string; since: number; client?: ClientInfo }
export interface RelayState {
  status: "starting" | "live" | "reconnecting" | "stopped" | "error";
  error?: string | undefined;
  relay?: string | undefined;
  mcpUrl?: string | undefined;
  mcpUrlWithKey?: string | undefined;
  conns: RelayConn[];
}
export interface RelayOpts {
  server: string;
  tabToken: string;
  agentToken: string;
  name: string;
  relayKey?: string;
  def: ServerDef;
  fetch?: typeof fetch;
  onChange?(s: RelayState): void;
  onOpen?(conn: string, session: McpSession): void;
  onClose?(conn: string, session: McpSession): void;
  onAsk?(a: RelayAsk): void;
}
/** v2.5c an agent signing in with OAuth: the person allows it here, with one tap. */
export interface RelayAsk { request: string; client: string; host: string; uri?: string; expires: number }
export interface RelayGrant { id: string; name: string; created: number; lastUsed: number }
export interface RelayLink {
  state(): RelayState;
  sessions: Map<string, McpSession>;
  drop(conn: string): Promise<void>;
  stop(): Promise<void>;
  ready: Promise<RelayState>;
  /** Answer an agent's sign-in (Allow / Don't allow). */
  answer(request: string, allow: boolean): Promise<boolean>;
  /** Agents signed in with OAuth to this project, and Revoke. */
  grants(): Promise<RelayGrant[]>;
  revoke(id: string): Promise<boolean>;
}

/** 32 url-safe random characters (Web Crypto). */
export function relayToken(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function startRelay(o: RelayOpts): RelayLink {
  const f = o.fetch ?? fetch;
  const base = o.server.replace(/\/+$/, "");
  const sessions = new Map<string, McpSession>();
  const conns = new Map<string, RelayConn>();
  let st: RelayState = { status: "starting", conns: [] };
  let stopped = false;
  let stream: AbortController | null = null;
  let relayId = "";
  let firstReady: (s: RelayState) => void = () => {};
  const ready = new Promise<RelayState>((res) => { firstReady = res; });
  let backoff = 500;
  const set = (patch: Partial<RelayState>) => {
    st = { ...st, ...patch, conns: [...conns.values()] };
    if (st.status === "live") backoff = 500;
    if (st.status === "live" || st.status === "error" || st.status === "stopped") firstReady(st);
    o.onChange?.(st);
  };
  const q = (path: string) => `${base}/relay/${relayId}/${path}?t=${encodeURIComponent(o.tabToken)}`;

  let outbox: { conn: string; msg: Message; related?: Id }[] = [];
  let flushing = false;
  async function flush() {
    if (flushing || !outbox.length) return;
    flushing = true;
    while (outbox.length && !stopped) {
      const batch = outbox; outbox = [];
      try {
        const r = await f(q("send"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch) });
        if (r.ok) { const j = (await r.json()) as { missing?: string[] }; for (const c of j.missing ?? []) closeConn(c); }
      } catch { /* the stream reconnect logic reports trouble */ }
    }
    flushing = false;
  }
  const send = (conn: string, msg: Message, related?: Id) => { outbox.push({ conn, msg, ...(related !== undefined ? { related } : {}) }); queueMicrotask(() => void flush()); };

  function openConn(conn: string, agent: string, since: number) {
    if (sessions.has(conn)) return;
    const s = new McpSession(o.def, (m, related) => send(conn, m, related));
    sessions.set(conn, s);
    conns.set(conn, { conn, agent, since });
    o.onOpen?.(conn, s);
    set({});
  }
  function closeConn(conn: string) {
    const s = sessions.get(conn);
    if (!s) return;
    s.close();
    sessions.delete(conn);
    conns.delete(conn);
    o.onClose?.(conn, s);
    set({});
  }
  async function dropRemote(conn: string) {
    await f(q("drop"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conn }) }).catch(() => {});
  }

  async function start(): Promise<boolean> {
    const r = await f(`${base}/relay/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(o.relayKey ? { Authorization: `Bearer ${o.relayKey}` } : {}) },
      body: JSON.stringify({ tabToken: o.tabToken, agentToken: o.agentToken, name: o.name }),
    });
    const j = (await r.json().catch(() => ({}))) as { relay?: string; mcpUrl?: string; mcpUrlWithKey?: string; message?: string; error?: string };
    if (!r.ok || !j.relay) { set({ status: "error", error: j.message ?? `Connect server answered ${r.status}` }); return false; }
    relayId = j.relay;
    set({ relay: j.relay, ...(j.mcpUrl ? { mcpUrl: j.mcpUrl } : {}), ...(j.mcpUrlWithKey ? { mcpUrlWithKey: j.mcpUrlWithKey } : {}) });
    return true;
  }

  function onEvent(e: { type: string; conn?: string; msg?: Message; agent?: string; conns?: { conn: string; agent: string; since: number }[]; request?: string; client?: string; host?: string; uri?: string; expires?: number }) {
    if (e.type === "approve" && e.request) { o.onAsk?.({ request: e.request, client: e.client ?? "An AI agent", host: e.host ?? "", ...(e.uri ? { uri: e.uri } : {}), expires: e.expires ?? Date.now() + 600_000 }); return; }
    if (e.type === "hello") {
      const live = new Set((e.conns ?? []).map((c) => c.conn));
      for (const c of e.conns ?? []) if (!sessions.has(c.conn)) void dropRemote(c.conn); // sessions from before a reload: agents start fresh
      for (const c of [...sessions.keys()]) if (!live.has(c)) closeConn(c); // the server forgot them (it restarted)
      set({ status: "live", error: undefined });
    } else if (e.type === "open" && e.conn) openConn(e.conn, e.agent ?? "", Date.now());
    else if (e.type === "msg" && e.conn && e.msg) {
      const s = sessions.get(e.conn);
      if (!s) { void dropRemote(e.conn); return; }
      void s.receive(e.msg).then(() => {
        const ci = s.client;
        const c = conns.get(e.conn!);
        if (c && s.ready && c.client?.name !== ci.name) { conns.set(e.conn!, { ...c, client: ci }); set({}); }
      });
    } else if (e.type === "close" && e.conn) closeConn(e.conn);
    else if (e.type === "replaced") { stopped = true; for (const c of [...sessions.keys()]) closeConn(c); set({ status: "stopped", error: "Sharing moved to another Wren window." }); }
    else if (e.type === "stopped") { stopped = true; for (const c of [...sessions.keys()]) closeConn(c); set({ status: "stopped" }); }
  }

  async function listen(): Promise<number> {
    stream = new AbortController();
    const r = await f(q("events"), { headers: { Accept: "text/event-stream" }, signal: stream.signal });
    if (!r.ok || !r.body) return r.status;
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (!data) continue;
        try { onEvent(JSON.parse(data) as Parameters<typeof onEvent>[0]); } catch { /* ignore a bad frame */ }
      }
    }
    return 0;
  }

  void (async () => {
    let needStart = true;
    while (!stopped) {
      try {
        if (needStart) {
          if (!(await start())) { if (stopped) break; await sleep(backoff = Math.min(backoff * 2, 15_000)); continue; }
          needStart = false;
        }
        const code = await listen();
        if (stopped) break;
        if (code === 404) needStart = true; // the Connect server restarted: recreate the same relay (same id + URL)
        else if (code === 403) { set({ status: "error", error: "This tab's sharing link was replaced." }); break; }
        set({ status: "reconnecting" });
        await sleep(backoff = Math.min(backoff * 2, 10_000));
      } catch (e) {
        if (stopped) break;
        set({ status: "reconnecting", error: (e as Error).message });
        await sleep(backoff = Math.min(backoff * 2, 10_000));
      }
    }
  })();

  return {
    state: () => st,
    sessions,
    ready,
    async drop(conn) { closeConn(conn); await dropRemote(conn); },
    async answer(request, allow) { if (!relayId) return false; const r = await f(q("approve"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request, allow }) }).catch(() => null); return !!r?.ok; },
    async grants() { if (!relayId) return []; const r = await f(q("grants")).catch(() => null); if (!r?.ok) return []; return ((await r.json()) as { grants?: RelayGrant[] }).grants ?? []; },
    async revoke(id) { if (!relayId) return false; const r = await f(`${base}/relay/${relayId}/grants/${encodeURIComponent(id)}?t=${encodeURIComponent(o.tabToken)}`, { method: "DELETE" }).catch(() => null); return !!r?.ok; },
    async stop() {
      stopped = true;
      for (const c of [...sessions.keys()]) closeConn(c);
      if (relayId) await f(q("stop"), { method: "POST" }).catch(() => {});
      stream?.abort();
      set({ status: "stopped" });
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
