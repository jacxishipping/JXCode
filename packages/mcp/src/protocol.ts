/**
 * Wren's MCP engine (Model Context Protocol, JSON-RPC 2.0), no dependencies. One McpSession per connected client:
 * lifecycle + version negotiation, tools (with structured output), resources (+ templates, subscriptions),
 * prompts, completions, logging, progress, cancellation, and server-to-client requests (elicitation, sampling).
 * Transports (stdio, Streamable HTTP, the Connect relay, the desktop bridge) only move messages.
 */

export type Id = string | number;
export interface Req { jsonrpc: "2.0"; id: Id; method: string; params?: Record<string, unknown> }
export interface Note { jsonrpc: "2.0"; method: string; params?: Record<string, unknown> }
export interface Res { jsonrpc: "2.0"; id: Id | null; result?: unknown; error?: { code: number; message: string; data?: unknown } }
export type Message = Req | Note | Res;
export const isReq = (m: Message): m is Req => "method" in m && "id" in m && m.id !== undefined && m.id !== null;
export const isNote = (m: Message): m is Note => "method" in m && !("id" in m && m.id !== undefined && m.id !== null);
export const isRes = (m: Message): m is Res => !("method" in m) && "id" in m;

/**
 * Dual-era (v1.0m). Modern = 2026-07-28: stateless, no initialize; every request carries its version + client
 * capabilities in _meta, servers answer server/discover, results carry resultType, lists carry cache hints, and a
 * server that needs input mid-call answers "input_required" (Multi Round-Trip Requests) instead of calling the
 * client. Legacy = the initialize handshake (2025-11-25 and earlier), still served for older clients.
 */
export const MODERN_VERSIONS = ["2026-07-28"];
/** Legacy, newest first: we answer initialize with the client's version when we speak it, else our newest. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SUPPORTED_VERSIONS = [...MODERN_VERSIONS, ...PROTOCOL_VERSIONS];
export const META = { version: "io.modelcontextprotocol/protocolVersion", client: "io.modelcontextprotocol/clientInfo", caps: "io.modelcontextprotocol/clientCapabilities", logLevel: "io.modelcontextprotocol/logLevel", server: "io.modelcontextprotocol/serverInfo", subscription: "io.modelcontextprotocol/subscriptionId" } as const;
export const ERR = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603, resourceNotFound: -32002, headerMismatch: -32020, missingCapability: -32021, unsupportedVersion: -32022 } as const;
/** Modern request? (its _meta names a protocol version) */
export const modernMeta = (params: unknown): Record<string, unknown> | null => {
  const m = (params as { _meta?: Record<string, unknown> } | undefined)?._meta;
  return m && typeof m[META.version] === "string" ? m : null;
};
/** Thrown inside a tool on a modern request when it needs the client's input: becomes an input_required result. */
export class InputRequired extends Error {
  inputRequests: Record<string, { method: string; params: Record<string, unknown> }>;
  constructor(inputRequests: Record<string, { method: string; params: Record<string, unknown> }>) { super("input_required"); this.inputRequests = inputRequests; }
}

export type Content =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource_link"; uri: string; name: string; mimeType?: string; description?: string };
export interface ToolResult { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean }
export type Scope = "read" | "edit" | "export";
export interface ClientInfo { name: string; version: string; title?: string }
export interface ElicitResult { action: "accept" | "decline" | "cancel"; content?: Record<string, unknown> }
export interface SampleMessage { role: "user" | "assistant"; content: { type: "text"; text: string } }

export interface ToolCtx {
  session: McpSession;
  signal: AbortSignal;
  client: ClientInfo;
  canElicit: boolean;
  canSample: boolean;
  progress(done: number, total?: number, message?: string): void;
  log(level: LogLevel, data: unknown): void;
  elicit(message: string, requestedSchema: Record<string, unknown>): Promise<ElicitResult>;
  sample(messages: SampleMessage[], opts?: { maxTokens?: number; systemPrompt?: string }): Promise<{ text: string; model?: string }>;
}
export interface ToolDef {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  scope: Scope;
  run(args: Record<string, unknown>, ctx: ToolCtx): Promise<ToolResult>;
}
export interface ResourceDef { uri: string; name: string; title?: string; description?: string; mimeType: string; scope?: Scope; read(): Promise<string> }
export interface TemplateDef {
  uriTemplate: string; name: string; title?: string; description?: string; mimeType: string; scope?: Scope;
  match(uri: string): Record<string, string> | null;
  read(vars: Record<string, string>): Promise<string>;
  complete?(arg: string, value: string): string[];
}
export interface PromptDef {
  name: string; title?: string; description?: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
  get(args: Record<string, string>): Promise<{ description?: string; messages: SampleMessage[] }>;
  complete?(arg: string, value: string): string[];
}
export interface ServerDef {
  info: { name: string; title?: string; version: string };
  instructions?: string;
  tools(s: McpSession): ToolDef[];
  resources(s: McpSession): ResourceDef[];
  templates(s: McpSession): TemplateDef[];
  prompts(s: McpSession): PromptDef[];
  /** Scopes this client may use (read / edit / export). */
  allowed(s: McpSession, scope: Scope): boolean;
  /** Called after initialize (approval prompts, activity log). */
  onReady?(s: McpSession): void;
}

export type LogLevel = "debug" | "info" | "notice" | "warning" | "error" | "critical" | "alert" | "emergency";
const LEVELS: LogLevel[] = ["debug", "info", "notice", "warning", "error", "critical", "alert", "emergency"];
const PAGE = 50;

const LISTENING = Symbol("listening");
class RpcError extends Error {
  code: number;
  data?: unknown;
  constructor(code: number, message: string, data?: unknown) { super(message); this.code = code; this.data = data; }
}

/** Light JSON Schema check for tool arguments (required keys, types, enums, nested objects + arrays). */
export function checkArgs(schema: Record<string, unknown>, v: unknown, at = "arguments"): string | null {
  const t = schema.type as string | undefined;
  if (schema.enum && !(schema.enum as unknown[]).includes(v)) return `${at} must be one of ${(schema.enum as unknown[]).map((x) => JSON.stringify(x)).join(", ")}`;
  if (t === "object") {
    if (!v || typeof v !== "object" || Array.isArray(v)) return `${at} must be an object`;
    const o = v as Record<string, unknown>;
    for (const r of (schema.required as string[] | undefined) ?? []) if (o[r] === undefined) return `${at}.${r} is required`;
    const props = (schema.properties as Record<string, Record<string, unknown>> | undefined) ?? {};
    for (const [k, sub] of Object.entries(props)) if (o[k] !== undefined) { const e = checkArgs(sub, o[k], `${at}.${k}`); if (e) return e; }
    return null;
  }
  if (t === "array") {
    if (!Array.isArray(v)) return `${at} must be an array`;
    const it = schema.items as Record<string, unknown> | undefined;
    if (it) for (let i = 0; i < v.length; i++) { const e = checkArgs(it, v[i], `${at}[${i}]`); if (e) return e; }
    return null;
  }
  if (t === "string" && typeof v !== "string") return `${at} must be text`;
  if ((t === "number" || t === "integer") && (typeof v !== "number" || !Number.isFinite(v) || (t === "integer" && !Number.isInteger(v)))) return `${at} must be a${t === "integer" ? " whole" : ""} number`;
  if (t === "boolean" && typeof v !== "boolean") return `${at} must be true or false`;
  return null;
}

export type Send = (msg: Message, related?: Id) => void;

export class McpSession {
  client: ClientInfo = { name: "unknown", version: "0" };
  clientCaps: Record<string, unknown> = {};
  version = PROTOCOL_VERSIONS[0]!;
  ready = false;
  closed = false;
  /** Free-form per-session data for hosts (approval state, labels). */
  meta: Record<string, unknown> = {};
  private seq = 0;
  private waiting = new Map<Id, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private running = new Map<Id, AbortController>();
  private subs = new Set<string>();
  private level: LogLevel = "info";
  /** Modern subscriptions/listen streams: request id → what it opted into. */
  private listens = new Map<Id, { tools: boolean; prompts: boolean; resources: boolean; uris: Set<string> }>();
  /** Set while a modern request is being handled (request-scoped caps, log level). */
  private cur: { modern: boolean; caps: Record<string, unknown>; level?: LogLevel } = { modern: false, caps: {} };

  private def: ServerDef;
  private out: Send;
  constructor(def: ServerDef, out: Send) { this.def = def; this.out = out; }

  get canElicit() { return !!(this.cur.modern ? this.cur.caps : this.clientCaps).elicitation; }
  get canSample() { return !!(this.cur.modern ? this.cur.caps : this.clientCaps).sampling; }

  /** Feed one message from the client. Resolves when a request has been answered. */
  async receive(msg: Message): Promise<void> {
    if (this.closed) return;
    if (isRes(msg)) {
      const w = msg.id !== null ? this.waiting.get(msg.id) : undefined;
      if (!w) return;
      this.waiting.delete(msg.id!);
      if (msg.error) w.reject(new Error(msg.error.message)); else w.resolve(msg.result);
      return;
    }
    if (isNote(msg)) {
      if (msg.method === "notifications/initialized") { this.ready = true; this.def.onReady?.(this); }
      else if (msg.method === "notifications/cancelled") { const rid = (msg.params?.requestId ?? "") as Id; this.listens.delete(rid); this.running.get(rid)?.abort(String(msg.params?.reason ?? "Cancelled")); }
      return;
    }
    const req = msg as Req;
    const meta = modernMeta(req.params);
    try {
      const result = meta ? await this.handleModern(req, meta) : await this.handle(req);
      if (result === LISTENING) return;
      this.out({ jsonrpc: "2.0", id: req.id, result }, req.id);
    } catch (e) {
      // A cancelled request gets no response (the client stopped waiting).
      if (this.running.get(req.id)?.signal.aborted && !(e instanceof RpcError)) return;
      const err = e instanceof RpcError ? e : new RpcError(ERR.internal, e instanceof Error ? e.message : String(e));
      this.out({ jsonrpc: "2.0", id: req.id, error: { code: err.code, message: err.message, ...(err.data !== undefined ? { data: err.data } : {}) } }, req.id);
    } finally { this.running.delete(req.id); }
  }

  /** A 2026-07-28 request: stateless, everything it needs is in its own _meta. */
  private async handleModern(req: Req, meta: Record<string, unknown>): Promise<unknown> {
    const v = String(meta[META.version]);
    if (!MODERN_VERSIONS.includes(v)) throw new RpcError(ERR.unsupportedVersion, "Unsupported protocol version", { supported: SUPPORTED_VERSIONS, requested: v });
    const ci = (meta[META.client] ?? {}) as Partial<ClientInfo>;
    if (ci.name) this.client = { name: String(ci.name), version: String(ci.version ?? "0"), ...(ci.title ? { title: String(ci.title) } : {}) };
    const lv = meta[META.logLevel] as LogLevel | undefined;
    // First modern request: the host's "ready" hook (approval, activity log) runs once, like after initialize.
    if (!this.ready) { this.ready = true; this.version = v; this.def.onReady?.(this); }
    const prev = this.cur;
    this.cur = { modern: true, caps: (meta[META.caps] ?? {}) as Record<string, unknown>, ...(lv && LEVELS.includes(lv) ? { level: lv } : {}) };
    const stamp = (r: Record<string, unknown>, cache = false) => ({ resultType: "complete", ...r, ...(cache ? { ttlMs: 30_000, cacheScope: "private" } : {}), _meta: { ...((r._meta as object) ?? {}), [META.server]: this.def.info } });
    try {
      switch (req.method) {
        case "server/discover":
          return { resultType: "complete", supportedVersions: SUPPORTED_VERSIONS, capabilities: { tools: { listChanged: true }, resources: { subscribe: true, listChanged: true }, prompts: { listChanged: true }, completions: {}, logging: {} }, ...(this.def.instructions ? { instructions: this.def.instructions } : {}), ttlMs: 300_000, cacheScope: "private", _meta: { [META.server]: this.def.info } };
        case "subscriptions/listen": {
          const f = ((req.params ?? {}).filter ?? (req.params ?? {})) as Record<string, unknown>;
          const rs = (f.resourceSubscriptions ?? []) as unknown;
          this.listens.set(req.id, { tools: !!f.toolsListChanged, prompts: !!f.promptsListChanged, resources: !!f.resourcesListChanged, uris: new Set(Array.isArray(rs) ? rs.map((x) => String((x as { uri?: string })?.uri ?? x)) : []) });
          this.notify("notifications/subscriptions/acknowledged", { _meta: { [META.subscription]: String(req.id) } }, req.id);
          return LISTENING;
        }
        case "initialize": case "ping": case "logging/setLevel": case "resources/subscribe": case "resources/unsubscribe":
          throw new RpcError(ERR.methodNotFound, `${req.method} isn't part of protocol ${v}`);
        case "tools/list": case "resources/list": case "resources/templates/list": case "prompts/list":
          return stamp((await this.handle(req)) as Record<string, unknown>, true);
        case "resources/read":
          try { return stamp((await this.handle(req)) as Record<string, unknown>, true); }
          catch (e) { if (e instanceof RpcError && e.code === ERR.resourceNotFound) throw new RpcError(ERR.invalidParams, e.message, e.data); throw e; }
        default: {
          try { return stamp((await this.handle(req)) as Record<string, unknown>); }
          catch (e) { if (e instanceof InputRequired) return { resultType: "input_required", inputRequests: e.inputRequests, _meta: { [META.server]: this.def.info } }; throw e; }
        }
      }
    } finally { this.cur = prev; }
  }

  /** Server → client request (elicitation, sampling), sent on the stream of the request that caused it. */
  request(method: string, params: Record<string, unknown>, related?: Id): Promise<unknown> {
    const id = `s${++this.seq}`;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.out({ jsonrpc: "2.0", id, method, params }, related);
    });
  }
  notify(method: string, params?: Record<string, unknown>, related?: Id) { if (!this.closed) this.out({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }, related); }
  log(level: LogLevel, data: unknown, related?: Id) {
    // Modern: only for requests that opted in with a log level.
    const min = this.cur.modern ? this.cur.level : this.level;
    if (min && LEVELS.indexOf(level) >= LEVELS.indexOf(min)) this.notify("notifications/message", { level, logger: "wren", data }, related);
  }
  /** The host changed something: tell subscribers (legacy subscriptions + modern listen streams). */
  resourceUpdated(uri: string) {
    if (this.ready && this.subs.has(uri)) this.notify("notifications/resources/updated", { uri });
    for (const [id, l] of this.listens) if (l.uris.has(uri)) this.notify("notifications/resources/updated", { uri, _meta: { [META.subscription]: String(id) } }, id);
  }
  listChanged(kind: "tools" | "resources" | "prompts") {
    if (this.ready && !this.listens.size) this.notify(`notifications/${kind}/list_changed`);
    for (const [id, l] of this.listens) if (l[kind]) this.notify(`notifications/${kind}/list_changed`, { _meta: { [META.subscription]: String(id) } }, id);
  }
  /** A modern listen stream closed (the HTTP response ended). */
  unlisten(id: Id) { this.listens.delete(id); }
  close() { this.closed = true; for (const c of this.running.values()) c.abort("Session closed"); for (const w of this.waiting.values()) w.reject(new Error("Session closed")); this.waiting.clear(); }

  private page<T>(items: T[], cursor: unknown): { items: T[]; nextCursor?: string } {
    const start = cursor ? Number(cursor) || 0 : 0;
    const slice = items.slice(start, start + PAGE);
    return { items: slice, ...(start + PAGE < items.length ? { nextCursor: String(start + PAGE) } : {}) };
  }
  private visible<T extends { scope?: Scope }>(xs: T[]) { return xs.filter((x) => this.def.allowed(this, x.scope ?? "read")); }

  private async handle(req: Req): Promise<unknown> {
    const p = req.params ?? {};
    if (req.method === "initialize") {
      const want = String(p.protocolVersion ?? "");
      this.version = PROTOCOL_VERSIONS.includes(want) ? want : PROTOCOL_VERSIONS[0]!;
      const ci = (p.clientInfo ?? {}) as Partial<ClientInfo>;
      this.client = { name: String(ci.name ?? "unknown"), version: String(ci.version ?? "0"), ...(ci.title ? { title: String(ci.title) } : {}) };
      this.clientCaps = (p.capabilities ?? {}) as Record<string, unknown>;
      return {
        protocolVersion: this.version,
        capabilities: { tools: { listChanged: true }, resources: { subscribe: true, listChanged: true }, prompts: { listChanged: true }, logging: {}, completions: {} },
        serverInfo: this.def.info,
        ...(this.def.instructions ? { instructions: this.def.instructions } : {}),
      };
    }
    if (req.method === "ping") return {};
    switch (req.method) {
      case "tools/list": {
        const { items, nextCursor } = this.page(this.visible(this.def.tools(this)), p.cursor);
        return { tools: items.map((t) => ({ name: t.name, ...(t.title ? { title: t.title } : {}), description: t.description, inputSchema: t.inputSchema, ...(t.outputSchema ? { outputSchema: t.outputSchema } : {}), ...(t.annotations ? { annotations: t.annotations } : {}) })), ...(nextCursor ? { nextCursor } : {}) };
      }
      case "tools/call": {
        const tool = this.def.tools(this).find((t) => t.name === p.name);
        if (!tool) throw new RpcError(ERR.invalidParams, `Unknown tool: ${String(p.name)}`);
        if (!this.def.allowed(this, tool.scope)) return { content: [{ type: "text", text: `Not allowed: this connection doesn't have ${tool.scope} access. Turn it on in Wren → Agents.` }], isError: true };
        const args = (p.arguments ?? {}) as Record<string, unknown>;
        const bad = checkArgs(tool.inputSchema, args);
        if (bad) return { content: [{ type: "text", text: `Invalid input: ${bad}` }], isError: true };
        const ctl = new AbortController();
        this.running.set(req.id, ctl);
        const token = (p._meta as { progressToken?: Id } | undefined)?.progressToken;
        // Modern (MRTR): each question is keyed by its order; answers come back on the retried call.
        const modern = this.cur.modern;
        const lvl = this.cur.level;
        const answers = (p.inputResponses ?? {}) as Record<string, unknown>;
        let asked = 0;
        const ask = (method: string, params: Record<string, unknown>) => {
          const key = `q${++asked}`;
          if (key in answers) return answers[key];
          throw new InputRequired({ [key]: { method, params } });
        };
        const ctx: ToolCtx = {
          session: this, signal: ctl.signal, client: this.client, canElicit: this.canElicit, canSample: this.canSample,
          progress: (done, total, message) => { if (token !== undefined) this.notify("notifications/progress", { progressToken: token, progress: done, ...(total !== undefined ? { total } : {}), ...(message ? { message } : {}) }, req.id); },
          log: (level, data) => { const min = modern ? lvl : this.level; if (min && LEVELS.indexOf(level) >= LEVELS.indexOf(min)) this.notify("notifications/message", { level, logger: "wren", data }, req.id); },
          elicit: async (message, requestedSchema) => {
            if (!this.canElicit) throw new Error("This client can't ask you questions (no elicitation support)");
            const params = { mode: "form", message, requestedSchema };
            return (modern ? ask("elicitation/create", params) : await this.request("elicitation/create", { message, requestedSchema }, req.id)) as ElicitResult;
          },
          sample: async (messages, opts) => {
            if (!this.canSample) throw new Error("This client doesn't offer its model (no sampling support)");
            const params = { messages, maxTokens: opts?.maxTokens ?? 400, ...(opts?.systemPrompt ? { systemPrompt: opts.systemPrompt } : {}) };
            const r = (modern ? ask("sampling/createMessage", params) : await this.request("sampling/createMessage", params, req.id)) as { content?: { type?: string; text?: string }; model?: string };
            return { text: String(r.content?.text ?? ""), ...(r.model ? { model: r.model } : {}) };
          },
        };
        try {
          const out = await tool.run(coerceArgs(tool.inputSchema, args), ctx);
          if (ctl.signal.aborted) throw new Error("Cancelled");
          return out;
        } catch (e) {
          if (ctl.signal.aborted || e instanceof InputRequired) throw e;
          return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true } satisfies ToolResult;
        }
      }
      case "resources/list": {
        const { items, nextCursor } = this.page(this.visible(this.def.resources(this)), p.cursor);
        return { resources: items.map((r) => ({ uri: r.uri, name: r.name, ...(r.title ? { title: r.title } : {}), ...(r.description ? { description: r.description } : {}), mimeType: r.mimeType })), ...(nextCursor ? { nextCursor } : {}) };
      }
      case "resources/templates/list": {
        const { items, nextCursor } = this.page(this.visible(this.def.templates(this)), p.cursor);
        return { resourceTemplates: items.map((t) => ({ uriTemplate: t.uriTemplate, name: t.name, ...(t.title ? { title: t.title } : {}), ...(t.description ? { description: t.description } : {}), mimeType: t.mimeType })), ...(nextCursor ? { nextCursor } : {}) };
      }
      case "resources/read": {
        const uri = String(p.uri ?? "");
        const r = this.visible(this.def.resources(this)).find((x) => x.uri === uri);
        if (r) return { contents: [{ uri, mimeType: r.mimeType, text: await r.read() }] };
        for (const t of this.visible(this.def.templates(this))) {
          const vars = t.match(uri);
          if (vars) return { contents: [{ uri, mimeType: t.mimeType, text: await t.read(vars) }] };
        }
        throw new RpcError(ERR.resourceNotFound, `Resource not found: ${uri}`, { uri });
      }
      case "resources/subscribe": this.subs.add(String(p.uri ?? "")); return {};
      case "resources/unsubscribe": this.subs.delete(String(p.uri ?? "")); return {};
      case "prompts/list": {
        const { items, nextCursor } = this.page(this.def.prompts(this), p.cursor);
        return { prompts: items.map((x) => ({ name: x.name, ...(x.title ? { title: x.title } : {}), ...(x.description ? { description: x.description } : {}), ...(x.arguments ? { arguments: x.arguments } : {}) })), ...(nextCursor ? { nextCursor } : {}) };
      }
      case "prompts/get": {
        const pr = this.def.prompts(this).find((x) => x.name === p.name);
        if (!pr) throw new RpcError(ERR.invalidParams, `Unknown prompt: ${String(p.name)}`);
        const args = (p.arguments ?? {}) as Record<string, string>;
        for (const a of pr.arguments ?? []) if (a.required && !args[a.name]) throw new RpcError(ERR.invalidParams, `Prompt ${pr.name} needs "${a.name}"`);
        return pr.get(args);
      }
      case "completion/complete": {
        const ref = (p.ref ?? {}) as { type?: string; name?: string; uri?: string };
        const arg = (p.argument ?? {}) as { name?: string; value?: string };
        let values: string[] = [];
        if (ref.type === "ref/prompt") values = this.def.prompts(this).find((x) => x.name === ref.name)?.complete?.(String(arg.name), String(arg.value ?? "")) ?? [];
        if (ref.type === "ref/resource") values = this.def.templates(this).find((x) => x.uriTemplate === ref.uri)?.complete?.(String(arg.name), String(arg.value ?? "")) ?? [];
        return { completion: { values: values.slice(0, 100), total: values.length, hasMore: values.length > 100 } };
      }
      case "logging/setLevel": {
        const lv = String(p.level ?? "") as LogLevel;
        if (!LEVELS.includes(lv)) throw new RpcError(ERR.invalidParams, `Unknown log level ${lv}`);
        this.level = lv;
        return {};
      }
    }
    throw new RpcError(ERR.methodNotFound, `Method not found: ${req.method}`);
  }
}

export const text = (t: string): Content => ({ type: "text", text: t });
/** A result with both a readable summary and structured data. */
export const done = (summary: string, data?: Record<string, unknown>): ToolResult => ({ content: [text(data ? `${summary}\n${JSON.stringify(data)}` : summary)], ...(data ? { structuredContent: data } : {}) });
export const fail = (message: string): ToolResult => ({ content: [text(message)], isError: true });


/**
 * v2.3e: models often send objects and lists as JSON text ("{\"color\":\"#111\"}") or numbers as "24". Tools would
 * then store a string where an object belongs (or spread it letter by letter). Arguments are brought back to the
 * shape the tool's schema asks for; anything that doesn't parse stays as it was, so the tool can explain.
 */
export function coerceArgs(schema: unknown, args: unknown): Record<string, unknown> {
  let a = args;
  if (typeof a === "string") { try { a = JSON.parse(a); } catch { a = {}; } }
  if (!a || typeof a !== "object" || Array.isArray(a)) return {};
  const props = ((schema ?? {}) as { properties?: Record<string, { type?: string | string[] }> }).properties ?? {};
  const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const [k, v] of Object.entries(out)) {
    const t = props[k]?.type; const types = Array.isArray(t) ? t : t ? [t] : [];
    if (typeof v === "string") {
      const s = v.trim();
      const wantsJson = !types.length || types.includes("object") || types.includes("array");
      if (wantsJson && !types.includes("string") && /^[[{]/.test(s)) { try { out[k] = JSON.parse(s); continue; } catch { /* leave it */ } }
      if ((types.includes("number") || types.includes("integer")) && !types.includes("string") && s !== "" && Number.isFinite(Number(s))) out[k] = Number(s);
      else if (types.includes("boolean") && !types.includes("string") && /^(true|false)$/i.test(s)) out[k] = /^true$/i.test(s);
    }
  }
  return out;
}
