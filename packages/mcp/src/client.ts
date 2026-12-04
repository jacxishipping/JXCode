import { META, MODERN_VERSIONS, PROTOCOL_VERSIONS, type Id, type Message, type Req } from "./protocol.ts";

/**
 * A small MCP client: used by Wren's tests, the headless CLI and (v1.0b-2) the studio's MCP connections.
 * Transport-agnostic: give it a `send`, feed it every incoming message with `receive`.
 *
 * Dual-era (v1.0m): connect() tries 2026-07-28 first (server/discover, every request carries _meta, input_required
 * results are answered with onRequest and retried) and falls back to the initialize handshake for older servers.
 */

export interface ClientOpts {
  name: string;
  version: string;
  capabilities?: Record<string, unknown>;
  /** Server → client requests (elicitation/create, sampling/createMessage, roots/list, ping). */
  onRequest?(method: string, params: Record<string, unknown>): Promise<unknown>;
  onNotification?(method: string, params: Record<string, unknown>): void;
}

type SendOpts = { signal?: AbortSignal };
const MAX_ROUNDS = 10;

export class McpClient {
  private seq = 0;
  /** Which protocol this connection speaks (set by connect / initialize). */
  era: "modern" | "legacy" | undefined;
  private waiting = new Map<Id, { resolve: (v: unknown) => void; reject: (e: Error & { code?: number }) => void; onProgress?: (p: { progress: number; total?: number; message?: string }) => void }>();
  server: { protocolVersion?: string; capabilities?: Record<string, unknown>; serverInfo?: { name: string; version: string }; instructions?: string } = {};
  private send: (m: Message, o?: SendOpts) => void | Promise<void>;
  private o: ClientOpts;
  constructor(send: (m: Message, o?: SendOpts) => void | Promise<void>, o: ClientOpts) { this.send = send; this.o = o; }

  async receive(m: Message): Promise<void> {
    if ("method" in m && "id" in m && m.id !== undefined && m.id !== null) {
      const r = m as Req;
      try {
        const result = r.method === "ping" ? {} : this.o.onRequest ? await this.o.onRequest(r.method, r.params ?? {}) : (() => { throw Object.assign(new Error("Not supported"), { code: -32601 }); })();
        await this.send({ jsonrpc: "2.0", id: r.id, result });
      } catch (e) { await this.send({ jsonrpc: "2.0", id: r.id, error: { code: (e as { code?: number }).code ?? -32603, message: (e as Error).message } }); }
      return;
    }
    if ("method" in m) {
      const p = (m.params ?? {}) as Record<string, unknown>;
      if (m.method === "notifications/progress") for (const w of this.waiting.values()) if ((w as { token?: unknown }).token === p.progressToken) w.onProgress?.(p as { progress: number });
      this.o.onNotification?.(m.method, p);
      return;
    }
    const w = m.id !== null ? this.waiting.get(m.id) : undefined;
    if (!w) return;
    this.waiting.delete(m.id!);
    if (m.error) w.reject(Object.assign(new Error(m.error.message), { code: m.error.code })); else w.resolve(m.result);
  }

  request<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, opts: { onProgress?: (p: { progress: number; total?: number; message?: string }) => void; signal?: AbortSignal } = {}): Promise<T> {
    const id = ++this.seq;
    const token = opts.onProgress ? `p${id}` : undefined;
    const modern = this.era === "modern";
    const meta = { ...(token ? { progressToken: token } : {}), ...(modern ? this.modernMeta() : {}) };
    const body: Req = { jsonrpc: "2.0", id, method, ...(params || Object.keys(meta).length ? { params: { ...(params ?? {}), ...(Object.keys(meta).length ? { _meta: meta } : {}) } } : {}) };
    // Modern cancel = close the request's stream (the transport aborts it); legacy sends notifications/cancelled.
    const ctl = modern ? new AbortController() : undefined;
    return new Promise<T>((resolve, reject) => {
      const entry = { resolve: resolve as (v: unknown) => void, reject, ...(opts.onProgress ? { onProgress: opts.onProgress } : {}), token };
      this.waiting.set(id, entry);
      opts.signal?.addEventListener("abort", () => { this.waiting.delete(id); if (ctl) ctl.abort(); else void this.notify("notifications/cancelled", { requestId: id, reason: "Cancelled by the user" }); reject(new Error("Cancelled")); }, { once: true });
      void Promise.resolve(this.send(body, ctl ? { signal: ctl.signal } : undefined)).catch((e: Error) => { this.waiting.delete(id); reject(e); });
    });
  }
  private modernMeta() {
    return { [META.version]: this.server.protocolVersion ?? MODERN_VERSIONS[0], [META.client]: { name: this.o.name, version: this.o.version }, [META.caps]: this.o.capabilities ?? {} };
  }

  /**
   * Connect in the newest era both sides speak: server/discover (2026-07-28), else initialize.
   * A server that predates discover answers with an HTTP 400 / method-not-found / no answer at all.
   */
  async connect(opts: { timeoutMs?: number } = {}) {
    this.era = "modern";
    this.server = { protocolVersion: MODERN_VERSIONS[0] };
    try {
      const d = await withTimeout(this.request<{ supportedVersions?: string[]; capabilities?: Record<string, unknown>; instructions?: string; _meta?: Record<string, unknown> }>("server/discover"), opts.timeoutMs ?? 15_000);
      const both = (d.supportedVersions ?? []).find((v) => MODERN_VERSIONS.includes(v));
      if (!both) throw Object.assign(new Error("no modern version"), { code: -32022, data: { supported: d.supportedVersions ?? [] } });
      this.server = { protocolVersion: both, capabilities: d.capabilities ?? {}, ...(d._meta?.[META.server] ? { serverInfo: d._meta[META.server] as { name: string; version: string } } : {}), ...(d.instructions ? { instructions: d.instructions } : {}) };
      return this.server;
    } catch (e) {
      const err = e as { code?: number; status?: number; data?: { supported?: string[] } };
      if (err.status === 401 || err.status === 403) { this.era = undefined; throw e; }
      // Only modern errors that aren't "I'm older than you" stop us; everything else means: try initialize.
      if (err.code === -32020 || err.code === -32021) { this.era = undefined; throw e; }
      const legacy = err.data?.supported?.find((v) => PROTOCOL_VERSIONS.includes(v));
      return this.initialize(legacy ?? "2025-06-18");
    }
  }

  /**
   * A modern call that may come back "input_required" (MRTR): answer each input request with onRequest
   * (elicitation, sampling, roots) and retry with the answers, up to 10 rounds.
   */
  async withInput<T>(method: string, params: Record<string, unknown>, opts: { onProgress?: (p: { progress: number; total?: number; message?: string }) => void; signal?: AbortSignal } = {}): Promise<T> {
    let p = params;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const r = await this.request<Record<string, unknown>>(method, p, opts);
      if (r.resultType !== "input_required") return r as T;
      const asks = (r.inputRequests ?? {}) as Record<string, { method: string; params?: Record<string, unknown> }>;
      const answers: Record<string, unknown> = { ...((p.inputResponses as Record<string, unknown> | undefined) ?? {}) };
      for (const [k, q] of Object.entries(asks)) {
        if (!this.o.onRequest) throw Object.assign(new Error(`The server needs input (${q.method}) this client can't give`), { code: -32021 });
        answers[k] = await this.o.onRequest(q.method, q.params ?? {});
      }
      p = { ...params, inputResponses: answers, ...(r.requestState !== undefined ? { requestState: r.requestState } : {}) };
    }
    throw new Error("The server kept asking for more input (gave up after 10 rounds)");
  }

  /** Modern push notifications: a long-lived subscriptions/listen request (stop it with the signal). */
  listen(filter: { toolsListChanged?: boolean; promptsListChanged?: boolean; resourcesListChanged?: boolean; resourceSubscriptions?: string[] }, signal?: AbortSignal) {
    const p = this.request("subscriptions/listen", { filter: { ...filter, ...(filter.resourceSubscriptions ? { resourceSubscriptions: filter.resourceSubscriptions.map((uri) => ({ uri })) } : {}) } }, signal ? { signal } : {});
    p.catch(() => {});
    return p;
  }
  notify(method: string, params?: Record<string, unknown>) { return this.send({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }); }

  async initialize(protocolVersion = "2025-06-18") {
    this.era = "legacy";
    this.server = await this.request("initialize", { protocolVersion, capabilities: this.o.capabilities ?? {}, clientInfo: { name: this.o.name, version: this.o.version } });
    await this.notify("notifications/initialized");
    return this.server;
  }
  async listTools() { const out: { name: string; description?: string; inputSchema: Record<string, unknown>; title?: string; annotations?: Record<string, unknown> }[] = []; let cursor: string | undefined; do { const r = await this.request<{ tools: typeof out; nextCursor?: string }>("tools/list", cursor ? { cursor } : {}); out.push(...r.tools); cursor = r.nextCursor; } while (cursor); return out; }
  callTool(name: string, args: Record<string, unknown> = {}, opts?: { onProgress?: (p: { progress: number; total?: number; message?: string }) => void; signal?: AbortSignal }) { return this.withInput<{ content: { type: string; text?: string; data?: string; mimeType?: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean }>("tools/call", { name, arguments: args }, opts); }
  readResource(uri: string) { return this.withInput<{ contents: { uri: string; mimeType?: string; text?: string; blob?: string }[] }>("resources/read", { uri }); }
  getPrompt(name: string, args: Record<string, string> = {}) { return this.withInput<{ description?: string; messages: { role: string; content: { type: string; text?: string } }[] }>("prompts/get", { name, arguments: args }); }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((res, rej) => { const t = setTimeout(() => rej(Object.assign(new Error("No answer"), { code: -32601 })), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); });
}

/** Two in-memory ends wired together (tests). */
export function memoryPair(): { a: (m: Message) => void; b: (m: Message) => void; onA: (f: (m: Message) => void) => void; onB: (f: (m: Message) => void) => void } {
  let toA: (m: Message) => void = () => {}; let toB: (m: Message) => void = () => {};
  return {
    a: (m) => queueMicrotask(() => toB(structuredClone(m))),
    b: (m) => queueMicrotask(() => toA(structuredClone(m))),
    onA: (f) => { toA = f; }, onB: (f) => { toB = f; },
  };
}

/** Streamable HTTP client transport (fetch + SSE parsing), browser or Node. */
export function httpTransport(url: string, opts: { token?: string; fetch?: typeof fetch } = {}) {
  const f = opts.fetch ?? fetch;
  let session: string | undefined;
  let deliver: (m: Message) => void = () => {};
  let getStream: AbortController | null = null;
  let legacyVersion = "2025-06-18";
  const headers = (m?: Message): Record<string, string> => {
    const meta = m && "params" in m ? ((m.params as { _meta?: Record<string, unknown> } | undefined)?._meta) : undefined;
    const modern = typeof meta?.[META.version] === "string" ? String(meta[META.version]) : undefined;
    const p = (m && "params" in m ? m.params : undefined) ?? {};
    const name = m && "method" in m ? (m.method === "resources/read" ? p.uri : m.method === "tools/call" || m.method === "prompts/get" ? p.name : undefined) : undefined;
    if (m && "method" in m && m.method === "initialize" && typeof p.protocolVersion === "string") legacyVersion = p.protocolVersion;
    return {
      "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": modern ?? legacyVersion,
      ...(modern && m && "method" in m ? { "Mcp-Method": m.method, ...(name !== undefined ? { "Mcp-Name": encodeURIComponent(String(name)) } : {}) } : {}),
      ...(session && !modern ? { "Mcp-Session-Id": session } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    };
  };
  async function readSse(res: Response) {
    const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (data) deliver(JSON.parse(data) as Message);
      }
    }
  }
  return {
    onMessage(fn: (m: Message) => void) { deliver = fn; },
    async send(m: Message, o: { signal?: AbortSignal } = {}): Promise<void> {
      const res = await f(url, { method: "POST", headers: headers(m), body: JSON.stringify(m), ...(o.signal ? { signal: o.signal } : {}) });
      const sid = res.headers.get("mcp-session-id");
      if (sid && !session) session = sid;
      if (res.status === 202) return;
      if (!res.ok) {
        const t = await res.text();
        // A JSON-RPC error for this request: hand it over so the request fails with its code (-32022 etc.).
        let body: Partial<Message> | null = null;
        try { body = JSON.parse(t) as Partial<Message>; } catch { /* not JSON */ }
        const e = body && "error" in body ? (body as { error?: { code?: number; message?: string; data?: unknown } }).error : undefined;
        throw Object.assign(new Error(`MCP HTTP ${res.status}: ${(e?.message ?? t).slice(0, 200)}`), { status: res.status, ...(e?.code !== undefined ? { code: e.code } : {}), ...(e?.data !== undefined ? { data: e.data } : {}) });
      }
      if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) void readSse(res).catch(() => {});
      else deliver((await res.json()) as Message);
    },
    /** Open the GET stream for notifications (resource updates, list changes). */
    async listen() {
      getStream = new AbortController();
      if (!session) return; // stateless (2026-07-28): use the client's listen() instead
      const res = await f(url, { method: "GET", headers: { ...headers(), Accept: "text/event-stream" }, signal: getStream.signal });
      if (res.ok) void readSse(res).catch(() => {});
    },
    async close() { getStream?.abort(); if (session) await f(url, { method: "DELETE", headers: headers() }).catch(() => {}); },
    get sessionId() { return session; },
  };
}
