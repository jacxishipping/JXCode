/**
 * v1.0b Agents: this studio tab (or the desktop app) is an MCP server for the open project. Agents reach it through
 * your JXCode Connect server (web + desktop) or, in the desktop app, straight on this computer (127.0.0.1).
 * Edits run first (errors go back to the agent), then land as one undo step with a toast + an activity entry.
 */
import { sendPushNow } from "../integrations/push.ts";
import { studioUi } from "../agent/ui-control.ts";
import { studioActions, studioCommit } from "../agent/studio-actions.ts";
import { create } from "zustand";
import { screenshot } from "./screenshot.ts";
import { McpSession, type Id, type Message, type ServerDef } from "../../../../packages/mcp/src/protocol.ts";
import { wrenServer, type ProjectHost } from "../../../../packages/mcp/src/wren.ts";
import { relayToken, startRelay, type RelayAsk, type RelayGrant } from "../../../../packages/mcp/src/relay.ts";
import { compileReact } from "../../../../packages/compiler-react/src/index.ts";
import type { Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";
import { markupRoots } from "../panels/V09bParity.tsx";
import { setToolsChangedListener, withPluginTools } from "../plugins/plugins.ts";

export type Where = "connect" | "local";
export type AgentStatus = "off" | "starting" | "live" | "reconnecting" | "stopped" | "error";
export interface Activity { at: number; who: string; kind: "read" | "edit" | "export" | "connect" | "leave" | "error"; text: string }
export interface AgentConn { conn: string; name: string; version?: string; since: number }
export interface ShareCfg { tabToken: string; agentToken: string; on: boolean; edit: boolean; export: boolean; where: Where; /** v2.5c how agents get in through Connect: sign in (OAuth, default) or a key in the config. */ auth?: "signin" | "key" }
export interface ConnectServer { url: string; relayKey: string }
interface NativeMcp {
  start(): Promise<{ url: string; token: string; exe?: string }>;
  stop(): Promise<void>;
  send(conn: string, msg: Message, related?: Id): void;
  drop(conn: string): Promise<void>;
  onEvent(cb: (e: { type: string; conn?: string; msg?: Message; agent?: string }) => void): () => void;
}
export const nativeMcp = (): NativeMcp | undefined => (globalThis as { wrenNative?: { mcp?: NativeMcp } }).wrenNative?.mcp;

const SERVER_KEY = "nb.connectServer";
const shareKey = (pid: string) => `nb.mcp.${pid}`;

export function loadServer(): ConnectServer {
  try { return { url: "", relayKey: "", ...(JSON.parse(localStorage.getItem(SERVER_KEY) ?? "{}") as Partial<ConnectServer>) }; } catch { return { url: "", relayKey: "" }; }
}
export function loadShare(pid: string): ShareCfg {
  let saved: Partial<ShareCfg> = {};
  try { saved = JSON.parse(localStorage.getItem(shareKey(pid)) ?? "{}") as Partial<ShareCfg>; } catch { /* fresh */ }
  const cfg: ShareCfg = { tabToken: relayToken(), agentToken: relayToken(), on: false, edit: true, export: true, where: nativeMcp() && !loadServer().url ? "local" : "connect", ...saved };
  if (!saved.tabToken) localStorage.setItem(shareKey(pid), JSON.stringify(cfg));
  return cfg;
}
const saveShare = (pid: string, cfg: ShareCfg) => localStorage.setItem(shareKey(pid), JSON.stringify(cfg));

export interface AgentsState {
  server: ConnectServer;
  projectId: string | null;
  cfg: ShareCfg | null;
  status: AgentStatus;
  error?: string;
  mcpUrl?: string;
  mcpUrlWithKey?: string;
  token?: string;
  exe?: string;
  conns: AgentConn[];
  activity: Activity[];
  /** v2.5c agents waiting for a one-tap Allow (OAuth sign-in), and the ones signed in. */
  asks: RelayAsk[];
  grants: RelayGrant[];
}
export const useAgents = create<AgentsState>(() => ({ server: loadServer(), projectId: null, cfg: null, status: "off", conns: [], activity: [], asks: [], grants: [] }));
const patch = (p: Partial<AgentsState>) => useAgents.setState(p);

/** Friendly names for the agents people use. */
export function agentName(raw: string | undefined): string {
  const n = (raw ?? "").trim();
  if (/claude[- ]?code/i.test(n)) return "Claude Code";
  if (/claude/i.test(n)) return "Claude";
  if (/cursor/i.test(n)) return "Cursor";
  if (/visual studio code|vscode|vs code/i.test(n)) return "VS Code";
  if (/windsurf|codeium/i.test(n)) return "Windsurf";
  if (/zed/i.test(n)) return "Zed";
  if (/mcp-remote/i.test(n)) return "Agent (mcp-remote)";
  return n || "Agent";
}
const who = (s: McpSession) => agentName(s.client.title ?? s.client.name);

/* ---------------------------------------------------------------- activity + toasts */

function note(s: McpSession | null, kind: Activity["kind"], text: string) {
  const a: Activity = { at: Date.now(), who: s ? who(s) : "JXCode", kind, text };
  patch({ activity: [a, ...useAgents.getState().activity].slice(0, 200) });
  if (kind === "edit") toastEdit(a.who, text);
}
let toastAt = 0, toastCount = 0, toastTimer: ReturnType<typeof setTimeout> | undefined;
function toastEdit(name: string, text: string) {
  const now = Date.now();
  if (now - toastAt > 1500) { toastAt = now; toastCount = 0; useStudio.getState().flash(`${name}: ${text}`); return; }
  toastCount += 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { useStudio.getState().flash(`${name} made ${toastCount + 1} changes`); toastAt = Date.now(); toastCount = 0; }, 600);
}
export const clearActivity = () => patch({ activity: [] });

/* ---------------------------------------------------------------- the host */

function host(name: string): ProjectHost {
  const current = (): Project => {
    const p = useStudio.getState().project;
    if (!p || p.id !== useAgents.getState().projectId) throw new Error("This project isn't open in JXCode right now.");
    return p;
  };
  return {
    name,
    project: current,
    edit(label, fn, s) {
      const next = fn(current()); // problems go back to the agent before anything changes
      if (!useStudio.getState().commit(() => next)) throw new Error("JXCode couldn't apply that change.");
      note(s, "edit", label);
      return useStudio.getState().project!;
    },
    allowed: (_s, scope) => {
      const c = useAgents.getState().cfg;
      return scope === "read" || (scope === "edit" ? !!c?.edit : !!c?.export);
    },
    compile: (p) => compileReact(p),
    parseHtml: (html) => markupRoots(html).roots,
    undo() { const st = useStudio.getState(); const n = st.past.length; st.undo(); return useStudio.getState().past.length !== n; },
    redo() { const st = useStudio.getState(); const n = st.future.length; st.redo(); return useStudio.getState().future.length !== n; },
    screenshot: (o) => { current(); return screenshot(o); },
    sendPush: (m) => sendPushNow(current(), m),
    ui: studioUi(),
    extraTools: [studioActions(current, studioCommit)],
    onReady(s) { note(s, "connect", "Connected"); useStudio.getState().flash(`${who(s)} connected`); refreshConns(); },
  };
}

/** Reads + exports land in the activity log too; tool errors are logged. */
function withActivity(def: ServerDef): ServerDef {
  return {
    ...def,
    tools: (s) => def.tools(s).map((t) => ({
      ...t,
      run: async (a, ctx) => {
        const r = await t.run(a, ctx);
        const title = t.title ?? t.name;
        if (r.isError) note(s, "error", `${title}: ${r.content.find((c) => c.type === "text")?.text?.split("\n")[0] ?? "failed"}`);
        else if (t.scope !== "edit") note(s, t.scope === "export" ? "export" : "read", title);
        return r;
      },
    })),
  };
}

/* ---------------------------------------------------------------- transports */

interface Link { sessions: Map<string, McpSession>; stop(): Promise<void>; drop(conn: string): Promise<void>; answer?(request: string, allow: boolean): Promise<boolean>; grants?(): Promise<RelayGrant[]>; revoke?(id: string): Promise<boolean> }
let link: Link | null = null;
/** Plugins turned on/off: tell connected agents their tool list changed. */
setToolsChangedListener(() => { for (const s of link?.sessions.values() ?? []) s.listChanged("tools"); });
const since = new Map<string, number>();

function refreshConns() {
  if (!link) { patch({ conns: [] }); return; }
  patch({ conns: [...link.sessions.entries()].map(([conn, s]) => ({ conn, name: s.ready ? who(s) : "Connecting…", ...(s.ready ? { version: s.client.version } : {}), since: since.get(conn) ?? Date.now() })) });
}

async function openLink(p: Project, cfg: ShareCfg) {
  await closeLink();
  const def = withActivity(withPluginTools(wrenServer(host(p.name))));
  patch({ status: "starting", error: undefined, mcpUrl: undefined, mcpUrlWithKey: undefined, token: undefined, exe: undefined, conns: [] });
  if (cfg.where === "local") {
    const nat = nativeMcp();
    if (!nat) { patch({ status: "error", error: "Sharing on this computer needs the JXCode desktop app." }); return; }
    const sessions = new Map<string, McpSession>();
    const off = nat.onEvent((e) => {
      if (e.type === "open" && e.conn) { sessions.set(e.conn, new McpSession(def, (m, related) => nat.send(e.conn!, m, related))); since.set(e.conn, Date.now()); refreshConns(); }
      else if (e.type === "msg" && e.conn && e.msg) { const s = sessions.get(e.conn); if (s) void s.receive(e.msg).then(refreshConns); }
      else if (e.type === "close" && e.conn) { const s = sessions.get(e.conn); if (s) { if (s.ready) note(s, "leave", "Disconnected"); s.close(); sessions.delete(e.conn); refreshConns(); } }
    });
    link = { sessions, async stop() { off(); for (const s of sessions.values()) s.close(); sessions.clear(); await nat.stop(); }, async drop(conn) { const s = sessions.get(conn); s?.close(); sessions.delete(conn); await nat.drop(conn); refreshConns(); } };
    try {
      const info = await nat.start();
      patch({ status: "live", mcpUrl: info.url, token: info.token, mcpUrlWithKey: `${info.url}/${info.token}`, ...(info.exe ? { exe: info.exe } : {}) });
    } catch (e) { patch({ status: "error", error: (e as Error).message }); }
    return;
  }
  const server = useAgents.getState().server;
  if (!server.url.trim()) { patch({ status: "error", error: "Add your JXCode Connect server first." }); return; }
  const r = startRelay({
    server: server.url.trim(), tabToken: cfg.tabToken, agentToken: cfg.agentToken, name: p.name, def,
    ...(server.relayKey.trim() ? { relayKey: server.relayKey.trim() } : {}),
    onChange: (st) => patch({ status: st.status, error: st.error, ...(st.mcpUrl ? { mcpUrl: st.mcpUrl, token: cfg.agentToken } : {}), ...(st.mcpUrlWithKey ? { mcpUrlWithKey: st.mcpUrlWithKey } : {}) }),
    onOpen: (conn) => { since.set(conn, Date.now()); refreshConns(); void refreshGrants(); },
    onClose: (conn, s) => { since.delete(conn); if (s.ready && link) note(s, "leave", "Disconnected"); refreshConns(); },
    onAsk: (ask) => { const now = useAgents.getState().asks.filter((x) => x.request !== ask.request && x.expires > Date.now()); patch({ asks: [...now, ask] }); },
  });
  link = { sessions: r.sessions, stop: () => r.stop(), drop: (c) => r.drop(c), answer: (q, ok) => r.answer(q, ok), grants: () => r.grants(), revoke: (id) => r.revoke(id) };
  void r.ready.then(() => refreshGrants());
}

async function closeLink() {
  const l = link;
  link = null;
  if (l) await l.stop().catch(() => {});
  since.clear();
}

/* ---------------------------------------------------------------- public controls */

export function setServer(v: ConnectServer) {
  localStorage.setItem(SERVER_KEY, JSON.stringify(v));
  patch({ server: v });
}
export function updateShare(fn: (c: ShareCfg) => ShareCfg) {
  const { projectId, cfg } = useAgents.getState();
  if (!projectId || !cfg) return;
  const next = fn(cfg);
  saveShare(projectId, next);
  patch({ cfg: next });
  // Scope changes reach connected agents as a new tool list
  if (link && (next.edit !== cfg.edit || next.export !== cfg.export)) for (const s of link.sessions.values()) s.listChanged("tools");
}
export async function startSharing() {
  const p = useStudio.getState().project;
  if (!p) return;
  const cfg = { ...loadShare(p.id), on: true };
  saveShare(p.id, cfg);
  patch({ projectId: p.id, cfg });
  await openLink(p, cfg);
}
export async function stopSharing() {
  updateShare((c) => ({ ...c, on: false }));
  await closeLink();
  patch({ status: "off", conns: [], error: undefined });
}
/** New tokens: every agent config made before stops working. */
export async function newLink() {
  const live = !!link;
  updateShare((c) => ({ ...c, tabToken: relayToken(), agentToken: relayToken() }));
  if (live) await startSharing();
}
export async function setWhere(where: Where) {
  const live = !!link;
  updateShare((c) => ({ ...c, where }));
  if (live) await startSharing();
}
export async function dropAgent(conn: string) { await link?.drop(conn); }
/** v2.5c the person's answer to an agent signing in. */
export async function answerAsk(request: string, allow: boolean): Promise<boolean> {
  patch({ asks: useAgents.getState().asks.filter((x) => x.request !== request) });
  const ok = (await link?.answer?.(request, allow)) ?? false;
  if (allow) setTimeout(() => void refreshGrants(), 4000);
  return ok;
}
export async function refreshGrants() { patch({ grants: (await link?.grants?.().catch(() => [])) ?? [] }); }
export async function revokeGrant(id: string) { await link?.revoke?.(id); for (const c of [...(link?.sessions.keys() ?? [])]) void link?.drop(c); await refreshGrants(); }
export async function checkServer(url: string): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await fetch(`${url.trim().replace(/\/+$/, "")}/health`);
    const j = (await r.json()) as { name?: string; version?: string; oauth?: string[] };
    if (j.name !== "jxcode-connect") return { ok: false, text: "That address answers, but it isn't a compatible JXCode Connect server." };
    return { ok: true, text: `JXCode Connect ${j.version ?? ""} is reachable${j.oauth?.length ? ` · ${j.oauth.length} sign-in provider${j.oauth.length === 1 ? "" : "s"}` : ""}` };
  } catch { return { ok: false, text: "Couldn't reach that address. Check it's https and the server is running." }; }
}

/** Ready-to-paste configs for the agents people use. */
export function agentConfigs(o: { url: string; token: string; urlWithKey?: string; exe?: string; signIn?: boolean }) {
  const auth = `Bearer ${o.token}`;
  // v2.5c through a Connect server agents can sign in instead (OAuth: JXCode asks you to Allow, no key in the config).
  if (o.signIn && !o.exe) return {
    claude: o.url,
    claudeDesktop: JSON.stringify({ mcpServers: { wren: { command: "npx", args: ["-y", "mcp-remote", o.url] } } }, null, 2),
    claudeCode: `claude mcp add --transport http wren ${o.url}`,
    cursor: JSON.stringify({ mcpServers: { wren: { url: o.url } } }, null, 2),
    vscode: JSON.stringify({ servers: { wren: { type: "http", url: o.url } } }, null, 2),
    other: `URL: ${o.url}\nSign-in: OAuth 2.1 (the agent opens a page, you tap Allow in JXCode). No key needed.\nClients without sign-in: Authorization: ${auth}`,
  };
  return {
    claude: o.urlWithKey ?? o.url,
    claudeDesktop: JSON.stringify({ mcpServers: { wren: o.exe ? { command: o.exe, args: ["--mcp-stdio"] } : { command: "npx", args: ["-y", "mcp-remote", o.url, "--header", "Authorization:${WREN_AUTH}"], env: { WREN_AUTH: auth } } } }, null, 2),
    claudeCode: `claude mcp add --transport http wren ${o.url} --header "Authorization: ${auth}"`,
    cursor: JSON.stringify({ mcpServers: { wren: { url: o.url, headers: { Authorization: auth } } } }, null, 2),
    vscode: JSON.stringify({ servers: { wren: { type: "http", url: o.url, headers: { Authorization: auth } } } }, null, 2),
    other: `URL: ${o.url}\nHeader: Authorization: ${auth}`,
  };
}

/* ---------------------------------------------------------------- follow the open project */

let lastProject: Project | null = null;
let lastId: string | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | undefined;
useStudio.subscribe((s) => {
  const p = s.project;
  const id = p?.id ?? null;
  if (id !== lastId) {
    lastId = id;
    if (link) void closeLink();
    if (!id) { patch({ projectId: null, cfg: null, status: "off", conns: [], activity: [], asks: [], grants: [] }); }
    else {
      const cfg = loadShare(id);
      patch({ projectId: id, cfg, status: "off", conns: [], activity: [], asks: [], grants: [], error: undefined });
      if (cfg.on) void openLink(p!, cfg); // keep sharing across reloads: agent configs keep working
    }
  }
  if (p !== lastProject) {
    lastProject = p;
    if (link && p) {
      clearTimeout(notifyTimer);
      notifyTimer = setTimeout(() => {
        for (const sess of link?.sessions.values() ?? []) {
          for (const u of ["wren://project", "wren://project/tree", "wren://issues", ...p.pages.map((pg) => `wren://pages/${pg.id}`)]) sess.resourceUpdated(u);
        }
      }, 250);
    }
  }
});

/** When the studio itself is served by a Connect server, use it. */
export async function detectHostedServer() {
  if (useAgents.getState().server.url || !/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch(`${location.origin}/health`);
    const j = (await r.json()) as { name?: string };
    if (j.name === "jxcode-connect") setServer({ url: location.origin, relayKey: "" });
  } catch { /* not hosted by Connect */ }
}
