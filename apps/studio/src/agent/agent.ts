/**
 * v2.2a JXCode Agent in the studio: your own model (OpenRouter sign-in, a key, or a model on this computer) driving
 * JXCode's own tools, the same ones Claude / Cursor use over MCP. Edits land as normal undo steps with a toast.
 * Keys live in this device's vault (AES-GCM, never in the project); settings + skills in localStorage.
 */
import { create } from "zustand";
import { studioUi } from "./ui-control.ts";
import { connectBase } from "../integrations/oneclick.ts";
import { studioActions, studioCommit } from "./studio-actions.ts";
import { McpSession, coerceArgs, fail, type ToolDef } from "../../../../packages/mcp/src/protocol.ts";
import { wrenServer, type ProjectHost } from "../../../../packages/mcp/src/wren.ts";
import { compileReact } from "../../../../packages/compiler-react/src/index.ts";
import type { Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";
import { markupRoots } from "../panels/V09bParity.tsx";
import { withPluginTools } from "../plugins/plugins.ts";
import { screenshot } from "../agents/screenshot.ts";
import { routeFor, wrenFetch } from "../integrations/mcp.ts";
import { vaultGet, vaultSet } from "../integrations/vault.ts";
import { KNOWN_IMAGE_OUT, KNOWN_REASONING, KNOWN_SEES, NO_PICTURES, PROVIDERS, callModel, effortSupport, listModels, makesImages, modelBlind, modelSees, openRouterAuthUrl, openRouterKey, pkcePair, providerById, type Effort, type ModelCfg, type Msg, type Pic } from "./llm.ts";
import { forModel } from "./images.ts";
import { chatsOf, deleteChat, saveChat, titleFrom, type SavedChat } from "./chats.ts";
import { DEFAULT_IMAGE_MODEL, generateImages, picFile, type Shape } from "./imagegen.ts";
import { studioUiTool } from "./ui-driver.ts";
import { uploadAssets } from "../assets.ts";
import { assetRef, updateProps, updateStyle } from "../../../../packages/core/src/index.ts";
import { runAgent, systemPrompt, type AgentEvent, type AgentTool } from "./loop.ts";

/* ---------------------------------------------------------------- settings */

export interface Skill { id: string; name: string; prompt: string }
export interface AgentSettings {
  provider: string; model: string; base: string; instructions: string; skills: Skill[]; maxTurns: number;
  /** v2.3d: pictures: decided per model (auto), or forced. */ vision: "auto" | "on" | "off";
  /** v2.4b: how hard reasoning models think ("auto" = the model's own default). */ effort: "auto" | "off" | Effort;
  /** v2.4b: the picture model: "" = pick one, "none", or "<service>|<model>". */ imageModel: string;
  /** v2.4f: remembered per service: its address (OpenAI-compatible + local), last model, and recent custom addresses. */
  bases?: Record<string, string>; models?: Record<string, string>; recentBases?: string[];
  /** v2.4b: lean context (shorter tool results, fewer old turns): fewer tokens per step. */ lean: boolean;
}
const SETTINGS = "jxcode.agent";
const VAULT = "~agent";
const defaults: AgentSettings = { provider: "openrouter", model: "", base: "", instructions: "", skills: [], maxTurns: 60, vision: "auto", effort: "auto", imageModel: "", lean: true };
/* v2.3d: what we've learned about pictures: model lists (OpenRouter says per model) + models that refused one. */
const SEES_KEY = "jxcode.agent.sees", BLIND_KEY = "jxcode.agent.blind";
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(SEES_KEY) ?? "{}") as Record<string, boolean>)) KNOWN_SEES.set(k, v); } catch { /* fresh */ }
const CAPS_KEY = "jxcode.agent.caps", DROP_KEY = "jxcode.agent.drop";
try { const c = JSON.parse(localStorage.getItem(CAPS_KEY) ?? "{}") as { r?: Record<string, boolean>; i?: Record<string, boolean> }; for (const [k, v] of Object.entries(c.r ?? {})) KNOWN_REASONING.set(k, v); for (const [k, v] of Object.entries(c.i ?? {})) KNOWN_IMAGE_OUT.set(k, v); } catch { /* fresh */ }
const drops: Record<string, string[]> = (() => { try { return JSON.parse(localStorage.getItem(DROP_KEY) ?? "{}") as Record<string, string[]>; } catch { return {}; } })();
function learn(provider: string, model: string, what: string[]) { const k = `${provider}:${model}`; drops[k] = [...new Set([...(drops[k] ?? []), ...what])]; localStorage.setItem(DROP_KEY, JSON.stringify(drops)); }
/** Thinking effort for the chosen model: shown only when the model can think (from its service's list, or by name). */
export function effortFor(s: AgentSettings = useAgent.getState().settings): { support: "yes" | "no" | "unknown"; sent?: Effort; refused?: boolean } {
  const provider = providerById(s.provider) ?? PROVIDERS[0]!;
  const model = s.model || provider.suggest[0] || "";
  const refused = (drops[`${provider.id}:${model}`] ?? []).includes("reasoning");
  const support = refused ? "no" : effortSupport(provider, model);
  return { support, ...(refused ? { refused } : {}), ...(support !== "no" && s.effort !== "auto" && s.effort !== "off" ? { sent: s.effort } : {}) };
}
const blind = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(BLIND_KEY) ?? "[]") as string[]; } catch { return []; } })());
const modelKey = (provider: string, model: string) => `${provider}:${model.trim()}`;
/** Does the chosen model get pictures (screenshots + what you attach)? */
export function seesPictures(s: AgentSettings = useAgent.getState().settings): { on: boolean; auto: boolean; learned?: boolean } {
  const provider = providerById(s.provider) ?? PROVIDERS[0]!;
  const model = s.model || provider.suggest[0] || "";
  if (s.vision === "on") return { on: true, auto: false };
  if (s.vision === "off") return { on: false, auto: false };
  if (blind.has(modelKey(provider.id, model))) return { on: false, auto: true, learned: true };
  // v2.4f: on unless JXCode knows this model can't see (its service's list says so, or it's a text-only family).
  return { on: !modelBlind(provider, model), auto: true };
}
function markBlind(provider: string, model: string) { blind.add(modelKey(provider, model)); localStorage.setItem(BLIND_KEY, JSON.stringify([...blind].slice(-200))); }
function loadSettings(): AgentSettings {
  try {
    const s = { ...defaults, ...(JSON.parse(localStorage.getItem(SETTINGS) ?? "{}") as Partial<AgentSettings>) };
    if (s.base && !s.bases?.[s.provider]) s.bases = { ...(s.bases ?? {}), [s.provider]: s.base };
    if (s.model && !s.models?.[s.provider]) s.models = { ...(s.models ?? {}), [s.provider]: s.model };
    return s;
  } catch { return { ...defaults }; }
}
/** v2.4f: the model list each service gave last time (so the pickers are full without loading again). */
const LISTS_KEY = "jxcode.agent.lists";
export function savedModelList(provider: string): string[] { try { return (JSON.parse(localStorage.getItem(LISTS_KEY) ?? "{}") as Record<string, string[]>)[provider] ?? []; } catch { return []; } }
function saveModelList(provider: string, ids: string[]) { try { const all = JSON.parse(localStorage.getItem(LISTS_KEY) ?? "{}") as Record<string, string[]>; all[provider] = ids.slice(0, 1500); localStorage.setItem(LISTS_KEY, JSON.stringify(all)); } catch { /* full */ } }

/** Built-in quick jobs (people add their own as skills). */
export const QUICK: { id: string; label: string; prompt: string }[] = [
  { id: "page", label: "Build a page", prompt: "Build a new page for: " },
  { id: "mobile", label: "Make it phone-friendly", prompt: "Go through every page and make it look great on phones and tablets: stack columns, size text and spacing for small screens, keep tap targets big. Check with screenshots if you can." },
  { id: "fix", label: "Fix all issues", prompt: "Run check_project and fix every error and as many warnings as make sense. Tell me what you couldn't fix." },
  { id: "copy", label: "Improve the copy", prompt: "Rewrite the headings, paragraphs and buttons on this page so they're clear, specific and persuasive. Keep the layout." },
  { id: "seo", label: "SEO pass", prompt: "Give every page a good title and description (under 60 / 155 characters), sensible headings and alt text on images." },
  { id: "polish", label: "Polish the design", prompt: "Make this page look more polished and consistent: spacing rhythm, type scale, colors from the theme, aligned edges. Don't change the content." },
];

/* ---------------------------------------------------------------- chat state */

export type ChatItem =
  | { id: string; kind: "user"; text: string; images?: string[] }
  | { id: string; kind: "agent"; text: string }
  | { id: string; kind: "tool"; name: string; title: string; edits: boolean; status: "running" | "ok" | "error"; summary?: string }
  | { id: string; kind: "note"; text: string; tone: "info" | "error" }
  /** v2.4b: a picture the agent made (kept in Assets). */
  | { id: string; kind: "image"; src: string; assetId?: string; prompt?: string }
  /** v2.4b: something that reaches people or the live site, waiting for the person's tap. */
  | { id: string; kind: "approve"; text: string; state: "pending" | "yes" | "no" }
  /** v2.4b: tokens used by one request. */
  | { id: string; kind: "usage"; input: number; output: number; cached: number; turns: number };

interface AgentState {
  settings: AgentSettings;
  /** The key for the chosen provider is saved on this device. */
  hasKey: Record<string, boolean>;
  running: boolean;
  chats: Record<string, ChatItem[]>;
  /** v2.4b: saved chats per project (newest first) and which one is open. */
  saved: Record<string, { id: string; title: string; updated: number }[]>;
  current: Record<string, string>;
  edits: number;
  open: boolean;
}
export const useAgent = create<AgentState>(() => ({ settings: loadSettings(), hasKey: {}, running: false, chats: {}, saved: {}, current: {}, edits: 0, open: false }));
export const openAgent = (on = true) => useAgent.setState({ open: on });
export const toggleAgent = () => useAgent.setState((s) => ({ open: !s.open }));
/** Model history per chat id. */
const histories = new Map<string, Msg[]>();
const usageOf = new Map<string, { input: number; output: number; cached: number }>();
const created = new Map<string, number>();
let controller: AbortController | null = null;
let seq = 0;
const nid = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

export function saveSettings(patch: Partial<AgentSettings>) {
  const cur = useAgent.getState().settings;
  const s = { ...cur, ...patch };
  // v2.4f: switching service brings back its address + model; typing an address or model remembers it for that service.
  if (patch.provider && patch.provider !== cur.provider) {
    s.base = patch.base || cur.bases?.[patch.provider] || "";
    s.model = patch.model || cur.models?.[patch.provider] || "";
  }
  if (patch.base !== undefined && !(patch.provider && patch.provider !== cur.provider)) s.bases = { ...(cur.bases ?? {}), [s.provider]: patch.base };
  if (patch.model !== undefined && !(patch.provider && patch.provider !== cur.provider)) s.models = { ...(cur.models ?? {}), [s.provider]: patch.model };
  const b = s.base.trim();
  if (b && /^https?:\/\/[^\s]+$/.test(b) && patch.base !== undefined) s.recentBases = [b, ...(cur.recentBases ?? []).filter((x) => x !== b)].slice(0, 8);
  localStorage.setItem(SETTINGS, JSON.stringify(s));
  useAgent.setState({ settings: s });
}
export async function refreshKeys() {
  const out: Record<string, boolean> = {};
  for (const p of PROVIDERS) out[p.id] = p.auth === "none" || !!(await vaultGet(VAULT, p.id)).KEY;
  useAgent.setState({ hasKey: out });
}
export async function setKey(provider: string, key: string | undefined) { await vaultSet(VAULT, provider, { KEY: key?.trim() || undefined }); await refreshKeys(); }

/** Fetch for model calls: the desktop app (no CORS), the browser, then your Connect server's proxy as a fallback. */
async function agentFetch(url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }): Promise<Response> {
  if (routeFor() === "desktop") return wrenFetch(url, init);
  try { return await fetch(url, init); }
  catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    if (routeFor() === "connect" && !/^http:\/\/(localhost|127\.)/.test(url)) return wrenFetch(url, init);
    throw e;
  }
}

export async function modelCfg(): Promise<ModelCfg> {
  const s = useAgent.getState().settings;
  const provider = providerById(s.provider) ?? PROVIDERS[0]!;
  const key = (await vaultGet(VAULT, provider.id)).KEY;
  if (provider.auth !== "none" && !key) throw new Error(provider.auth === "oauth" ? `Sign in to ${provider.name} first` : `Add your ${provider.name} key first`);
  return { provider, base: provider.id === "custom" || provider.local ? s.base || provider.base : provider.base, model: s.model || provider.suggest[0] || "", ...(key ? { key } : {}), vision: seesPictures(s).on, ...(effortFor(s).sent ? { effort: effortFor(s).sent } : {}), drop: drops[`${provider.id}:${s.model || provider.suggest[0] || ""}`] ?? [] };
}
export async function loadModels(providerId?: string): Promise<string[]> {
  const st = useAgent.getState().settings;
  const pid = providerId ?? st.provider;
  let cfg: ModelCfg;
  if (pid === st.provider) cfg = await modelCfg().catch(async () => { const p = providerById(pid)!; return { provider: p, base: st.base || p.base, model: "" } as ModelCfg; });
  else {
    // v2.4f: another service's list (the picture model can come from any service you've connected).
    const p = providerById(pid); if (!p) throw new Error("Unknown service");
    const key = (await vaultGet(VAULT, p.id)).KEY;
    if (p.auth !== "none" && !key) throw new Error(p.auth === "oauth" ? `Sign in to ${p.name} first` : `Add your ${p.name} key first`);
    cfg = { provider: p, base: p.id === "custom" || p.local ? st.bases?.[p.id] || p.base : p.base, model: "", ...(key ? { key } : {}) } as ModelCfg;
  }
  const ids = await listModels(cfg, (url, init) => agentFetch(url, init));
  saveModelList(cfg.provider.id, ids);
  try {
    localStorage.setItem(SEES_KEY, JSON.stringify(Object.fromEntries([...KNOWN_SEES].slice(-2000))));
    localStorage.setItem(CAPS_KEY, JSON.stringify({ r: Object.fromEntries([...KNOWN_REASONING].slice(-2000)), i: Object.fromEntries([...KNOWN_IMAGE_OUT].slice(-2000)) }));
  } catch { /* full */ }
  useAgent.setState((st) => ({ settings: { ...st.settings } }));
  return ids;
}

/* ---------------------------------------------------------------- OpenRouter one-click sign-in */

const OR_STATE = "jxcode.agent.or";
/**
 * Opens OpenRouter's sign-in. OpenRouter sends the code to JXCode Connect (<connect>/agent/openrouter/<ticket>, a callback
 * with no query, which OpenRouter needs), and the studio picks it up there: by a message from the popup, or by asking
 * Connect (works in the desktop + Android apps too, where the sign-in opens in the system browser).
 */
export async function signInOpenRouter(): Promise<void> {
  const { verifier, challenge } = await pkcePair();
  sessionStorage.setItem(OR_STATE, verifier);
  localStorage.setItem(OR_STATE, verifier);
  const ticket = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
  const base = connectBase();
  const callback = `${base}/agent/openrouter/${ticket}`;
  const w = window.open(openRouterAuthUrl(callback, challenge), "jxcode-openrouter", "width=520,height=720");
  if (!w && /^https?:$/.test(location.protocol)) throw new Error("Allow pop-ups for JXCode, then try again");
  await new Promise<void>((resolve, reject) => {
    let done = false, busy = false, closedAt = 0;
    const started = Date.now();
    const stop = () => { done = true; clearInterval(t); window.removeEventListener("message", on); };
    /** One reader at a time: Connect hands the code out once. */
    const poll = async () => {
      if (done || busy) return; busy = true;
      try {
        const r = await fetch(`${base}/agent/openrouter/${ticket}/code`);
        if (r.ok) { stop(); const code = String(((await r.json()) as { code?: string }).code ?? ""); await finishOpenRouter(code).then(resolve, reject); return; }
      } catch { /* offline or not yet */ } finally { busy = false; }
      if (done) return;
      if (Date.now() - started > 300_000) { stop(); reject(new Error("Sign-in timed out")); return; }
      if (w && w.closed) { closedAt ||= Date.now(); if (Date.now() - closedAt > 4000) { stop(); reject(new Error("Sign-in was closed before it finished")); } }
    };
    const t = setInterval(() => void poll(), 1500);
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: string; ticket?: string; code?: string };
      if (d?.type !== "jxcode-openrouter") return;
      if (d.ticket === ticket) void poll();
      // Older studios on the same address hand the code over directly.
      else if (e.origin === location.origin && d.code && !done) { stop(); void finishOpenRouter(d.code).then(resolve, reject); }
    };
    window.addEventListener("message", on);
  });
}
async function finishOpenRouter(code: string) {
  const verifier = sessionStorage.getItem(OR_STATE) ?? localStorage.getItem(OR_STATE) ?? "";
  sessionStorage.removeItem(OR_STATE); localStorage.removeItem(OR_STATE);
  if (!code || !verifier) throw new Error("OpenRouter sign-in didn't finish");
  const key = await openRouterKey(code, verifier, (u, i) => fetch(u, i));
  await setKey("openrouter", key);
  saveSettings({ provider: "openrouter" });
}
/** Call once at startup: the OpenRouter popup hands its code to the studio that opened it (or finishes here). */
export function handleAgentCallback(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.get("jxcode-agent") !== "openrouter") return false;
  const code = q.get("code") ?? "";
  if (window.opener && window.opener !== window) {
    try { (window.opener as Window).postMessage({ type: "jxcode-openrouter", code }, location.origin); } catch { /* opener gone */ }
    window.close();
  } else void finishOpenRouter(code).finally(() => { const u = new URL(location.href); u.searchParams.delete("code"); history.replaceState(history.state, "", `${u.pathname}${u.search}${u.hash}`); });
  return true;
}

/* ---------------------------------------------------------------- Wren's tools for the agent */

/** v2.4b: nothing is held back; these reach real people, so they wait for the person's approval in the chat. */
const NEEDS_OK: Record<string, (a: Record<string, unknown>) => string> = {
  send_push: (a) => `Send a real push notification${a.title ? `: "${String(a.title).slice(0, 60)}"` : ""}`,
};

function agentHost(p: Project): ProjectHost {
  const current = (): Project => {
    const q = useStudio.getState().project;
    if (!q || q.id !== p.id) throw new Error("The project was closed");
    return q;
  };
  return {
    name: p.name,
    project: current,
    edit(label, fn) {
      const next = fn(current());
      if (!useStudio.getState().commit(() => next)) throw new Error("JXCode couldn't apply that change.");
      useAgent.setState((s) => ({ edits: s.edits + 1 }));
      useStudio.getState().flash(`Agent: ${label}`);
      return useStudio.getState().project!;
    },
    allowed: () => true,
    compile: (q) => compileReact(q),
    parseHtml: (html) => markupRoots(html).roots,
    undo() { const st = useStudio.getState(); const n = st.past.length; st.undo(); return useStudio.getState().past.length !== n; },
    redo() { const st = useStudio.getState(); const n = st.future.length; st.redo(); return useStudio.getState().future.length !== n; },
    screenshot: (o) => { current(); return screenshot(o); },
    ui: studioUi(),
    extraTools: [studioActions(current, studioCommit, approve), studioUiTool(approve), imageTool(current)],
  };
}

export function toolsFor(p: Project, cfg: ModelCfg): AgentTool[] {
  const def = withPluginTools(wrenServer(agentHost(p)));
  const session = new McpSession(def, () => {});
  session.client = { name: "jxcode-agent", title: "JXCode Agent", version: "2.2" };
  const list: ToolDef[] = def.tools(session).filter((t) => !(t.name === "preview_screenshot" && !cfg.vision));
  return list.map((t) => ({
    name: t.name,
    description: t.description,
    schema: t.inputSchema,
    edits: t.scope === "edit" && t.name !== "studio_action",
    async run(args, signal) {
      const ask = NEEDS_OK[t.name];
      if (ask && !(await approve(ask(args)))) return { text: "The person said no. Don't try it another way.", error: true };
      const r = await t.run(coerceArgs(t.inputSchema, args), {
        session, signal, client: session.client, canElicit: false, canSample: true,
        progress: () => {}, log: () => {},
        elicit: async () => ({ action: "decline" }),
        sample: async (messages, opts) => {
          const reply = await callModel(cfg, opts?.systemPrompt ?? "You write website copy. Reply with the text only.", messages.map((m) => (m.role === "user" ? { role: "user" as const, text: m.content.text } : { role: "assistant" as const, text: m.content.text })), [], (u, i) => agentFetch(u, i), signal);
          return { text: reply.text, model: cfg.model };
        },
      });
      return {
        text: r.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n") || (r.isError ? "Failed" : "Done"),
        images: await forModel(r.content.filter((c) => c.type === "image").map((c) => ({ data: (c as { data: string }).data, mime: (c as { mimeType: string }).mimeType }))),
        ...(r.isError ? { error: true } : {}),
      };
    },
  }));
}

/* ---------------------------------------------------------------- one request */

const titleOf = (name: string) => name.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
function push(pid: string, item: ChatItem) { useAgent.setState((s) => ({ chats: { ...s.chats, [pid]: [...(s.chats[pid] ?? []), item] } })); persistSoon(pid); }
function patchItem(pid: string, id: string, patch: Partial<ChatItem>) {
  useAgent.setState((s) => ({ chats: { ...s.chats, [pid]: (s.chats[pid] ?? []).map((x) => (x.id === id ? ({ ...x, ...patch } as ChatItem) : x)) } }));
  persistSoon(pid);
}

/* ---------------------------------------------------------------- saved chats (v2.4b) */

const curKey = (pid: string) => `wren.agent.cur.${pid}`;
const chatIdOf = (pid: string) => { let id = useAgent.getState().current[pid]; if (!id) { id = nid(); useAgent.setState((s) => ({ current: { ...s.current, [pid]: id! } })); } return id; };
const timers = new Map<string, ReturnType<typeof setTimeout>>();
function persistSoon(pid: string) {
  clearTimeout(timers.get(pid));
  timers.set(pid, setTimeout(() => void persist(pid), 500));
}
async function persist(pid: string) {
  const id = useAgent.getState().current[pid]; const items = useAgent.getState().chats[pid] ?? [];
  if (!id || !items.length) return;
  const firstUser = items.find((x) => x.kind === "user") as Extract<ChatItem, { kind: "user" }> | undefined;
  const prev = useAgent.getState().saved[pid]?.find((x) => x.id === id);
  const chat: SavedChat<ChatItem> = { id, projectId: pid, title: prev?.title && prev.title !== "New chat" ? prev.title : titleFrom(firstUser?.text ?? "New chat"), created: created.get(id) ?? Date.now(), updated: Date.now(), items, history: histories.get(id) ?? [], usage: usageOf.get(id) ?? { input: 0, output: 0, cached: 0 } };
  created.set(id, chat.created);
  await saveChat(chat);
  localStorage.setItem(curKey(pid), id);
  useAgent.setState((s) => ({ saved: { ...s.saved, [pid]: [{ id, title: chat.title, updated: chat.updated }, ...(s.saved[pid] ?? []).filter((x) => x.id !== id)] } }));
}
/** Load a project's saved chats and reopen the last one. */
export async function loadChats(pid: string): Promise<void> {
  const all = await chatsOf<ChatItem>(pid);
  useAgent.setState((s) => ({ saved: { ...s.saved, [pid]: all.map((c) => ({ id: c.id, title: c.title, updated: c.updated })) } }));
  if (useAgent.getState().chats[pid]?.length) return;
  const want = localStorage.getItem(curKey(pid));
  const c = all.find((x) => x.id === want) ?? all[0];
  if (c) open(c);
}
function open(c: SavedChat<ChatItem>) {
  histories.set(c.id, c.history); usageOf.set(c.id, c.usage); created.set(c.id, c.created);
  // Approvals can't survive a reload: they show as not answered.
  const items = c.items.map((x) => (x.kind === "approve" && x.state === "pending" ? { ...x, state: "no" as const } : x.kind === "tool" && x.status === "running" ? { ...x, status: "error" as const } : x));
  useAgent.setState((s) => ({ chats: { ...s.chats, [c.projectId]: items }, current: { ...s.current, [c.projectId]: c.id } }));
  localStorage.setItem(curKey(c.projectId), c.id);
}
export async function switchChat(id: string): Promise<void> {
  const p = useStudio.getState().project; if (!p || useAgent.getState().running) return;
  const c = (await chatsOf<ChatItem>(p.id)).find((x) => x.id === id); if (c) open(c);
}
export function newChat() {
  const p = useStudio.getState().project; if (!p || useAgent.getState().running) return;
  const id = nid();
  useAgent.setState((s) => ({ chats: { ...s.chats, [p.id]: [] }, current: { ...s.current, [p.id]: id } }));
  localStorage.removeItem(curKey(p.id));
}
export async function removeChat(id: string): Promise<void> {
  const p = useStudio.getState().project; if (!p) return;
  await deleteChat(id); histories.delete(id);
  useAgent.setState((s) => ({ saved: { ...s.saved, [p.id]: (s.saved[p.id] ?? []).filter((x) => x.id !== id) } }));
  if (useAgent.getState().current[p.id] === id) newChat();
}
export async function renameChat(id: string, title: string) {
  const p = useStudio.getState().project; if (!p) return;
  const c = (await chatsOf<ChatItem>(p.id)).find((x) => x.id === id); if (!c) return;
  await saveChat({ ...c, title: title.trim().slice(0, 80) || c.title });
  useAgent.setState((s) => ({ saved: { ...s.saved, [p.id]: (s.saved[p.id] ?? []).map((x) => (x.id === id ? { ...x, title: title.trim().slice(0, 80) || x.title } : x)) } }));
}
export const chatUsage = (pid: string) => usageOf.get(useAgent.getState().current[pid] ?? "") ?? { input: 0, output: 0, cached: 0 };

/* ---------------------------------------------------------------- approvals (v2.4b) */

const waiting = new Map<string, (ok: boolean) => void>();
/** Ask the person in the chat; their tap (a real click) also lets sign-in popups open. */
export function approve(text: string): Promise<boolean> {
  const p = useStudio.getState().project; if (!p) return Promise.resolve(false);
  const id = nid();
  push(p.id, { id, kind: "approve", text, state: "pending" });
  return new Promise((resolve) => { waiting.set(id, resolve); });
}
export function answer(id: string, ok: boolean) {
  const p = useStudio.getState().project; const r = waiting.get(id);
  if (p) patchItem(p.id, id, { state: ok ? "yes" : "no" } as Partial<ChatItem>);
  waiting.delete(id); r?.(ok);
}

/* ---------------------------------------------------------------- pictures (v2.4b) */

/** The picture model: the person's pick, else the chosen service's own, else OpenRouter's (if signed in). */
export async function imageCfg(): Promise<ModelCfg | null> {
  const s = useAgent.getState().settings;
  if (s.imageModel === "none") return null;
  const mk = async (pid: string, model: string): Promise<ModelCfg | null> => {
    const provider = providerById(pid); if (!provider || !model) return null;
    const key = (await vaultGet(VAULT, provider.id)).KEY;
    if (provider.auth !== "none" && !key) return null;
    const base = provider.id === s.provider ? s.base : s.bases?.[provider.id] ?? "";
    return { provider, base: provider.id === "custom" || provider.local ? base || provider.base : provider.base, model, ...(key ? { key } : {}) };
  };
  if (s.imageModel.includes("|")) { const [pid, model] = s.imageModel.split("|") as [string, string]; return mk(pid, model); }
  // v2.4f: the person picks the picture model; the only exception is a chat model that draws by itself.
  const cur = providerById(s.provider) ?? PROVIDERS[0]!;
  if (s.model && makesImages(s.model)) return mk(cur.id, s.model);
  return null;
}
/** Keep pictures as assets (one undo step), show them in the chat; the asset ids come back. */
async function keepPictures(pics: Pic[], prompt: string): Promise<string[]> {
  const p = useStudio.getState().project; if (!p || !pics.length) return [];
  const files = pics.map((x, i) => picFile(x, `${prompt.slice(0, 30)}${pics.length > 1 ? `-${i + 1}` : ""}`));
  const r = await uploadAssets(files, (fn) => useStudio.getState().commit(fn), { folder: "AI images" });
  r.ids.forEach((id, i) => push(p.id, { id: nid(), kind: "image", src: `data:${pics[i]!.mime};base64,${pics[i]!.data}`, assetId: id, prompt }));
  return r.ids;
}
function imageTool(current: () => Project): ToolDef {
  return {
    name: "generate_image", title: "Make a picture", scope: "edit",
    description: "Make pictures with an AI image model and keep them in the project's Assets (they ship with every export). Optionally put the first one on a layer: an Image layer's picture, or any layer's background. Write a rich prompt: subject, style, light, colours, mood; no text in the picture unless asked.",
    inputSchema: { type: "object", properties: { prompt: { type: "string" }, shape: { type: "string", enum: ["square", "landscape", "portrait"] }, count: { type: "integer", description: "1-4 (default 1)" }, layer: { type: "string", description: "Layer id to put the picture on" }, as: { type: "string", enum: ["image", "background"], description: "How to use it on the layer (default: image for Image layers, else background)" } }, required: ["prompt"], additionalProperties: true },
    async run(a, ctx) {
      const cfg = await imageCfg();
      if (!cfg) return fail(useAgent.getState().settings.imageModel === "none" ? "The person turned pictures off (agent settings → Picture model). Ask if they want one, and say where to switch it on." : "No picture model is chosen yet. Tell the person to open the agent settings (gear) → Picture model, pick a service and a model from its list, then ask again. Don't pick one for them.");
      const prompt = String(a.prompt ?? "");
      try {
        const pics = await generateImages(cfg, prompt, { shape: (["square", "landscape", "portrait"].includes(String(a.shape)) ? a.shape : "square") as Shape, count: Number(a.count ?? 1), ...(ctx.signal ? { signal: ctx.signal } : {}) }, (u, i) => agentFetch(u, i));
        const ids = await keepPictures(pics, prompt);
        let on = "";
        if (a.layer && ids[0]) {
          const id = String(a.layer); const ref = assetRef(ids[0]);
          const find = (n: { id: string; type: string; children?: unknown[] }): { id: string; type: string } | null => n.id === id ? n : ((n.children ?? []) as typeof n[]).map(find).find(Boolean) ?? null;
          const node = current().pages.map((pg) => find(pg.root as never)).find(Boolean);
          if (!node) return fail(`Made the picture (asset ${ids[0]}) but there's no layer ${id}`);
          const asImg = a.as ? a.as === "image" : node.type === "element.image";
          studioCommit("Use AI picture", (q) => asImg ? updateProps(q, id, { src: ref, alt: prompt.slice(0, 120) }) : updateStyle(q, id, { backgroundImage: ref }));
          on = ` and put it on the layer as its ${asImg ? "picture" : "background"}`;
        }
        return { content: [{ type: "text", text: `Made ${ids.length} picture${ids.length === 1 ? "" : "s"} with ${cfg.model}, kept in Assets${on}. Use them anywhere an image goes: ${ids.map((x) => assetRef(x)).join(", ")}` }, ...pics.slice(0, 1).map((x) => ({ type: "image" as const, data: x.data, mimeType: x.mime }))] };
      } catch (e) { return fail((e as Error).message); }
    },
  };
}

/* ---------------------------------------------------------------- one request */

export async function ask(text: string, opts: { images?: { data: string; mime: string }[] } = {}): Promise<void> {
  const p = useStudio.getState().project;
  const pics = opts.images ?? [];
  if (!p || (!text.trim() && !pics.length) || useAgent.getState().running) return;
  if (!text.trim()) text = "Take a look at this picture.";
  const pid = p.id;
  const cid = chatIdOf(pid);
  push(pid, { id: nid(), kind: "user", text: text.trim(), ...(pics.length ? { images: pics.map((i) => `data:${i.mime};base64,${i.data}`) } : {}) });
  let cfg: ModelCfg;
  try { cfg = await modelCfg(); } catch (e) { push(pid, { id: nid(), kind: "note", tone: "error", text: (e as Error).message }); return; }
  if (pics.length && !cfg.vision) push(pid, { id: nid(), kind: "note", tone: "info", text: `${short(cfg.model)} can't see pictures, so it only gets your words. Pick a model that can (Claude, GPT, Gemini, Qwen-VL…) or switch "Can see pictures" on in the model settings.` });
  const hist = histories.get(cid) ?? [];
  histories.set(cid, hist);
  // What they're looking at goes with their message (not the system prompt), so the cached prefix stays the same.
  const st = useStudio.getState();
  const page = p.pages.find((x) => x.id === st.pageId);
  const where = [page ? `page "${page.name}" (${page.route})` : "", st.selectedId ? `selected layer ${String(st.selectedId)}` : "", st.workspace && st.workspace !== "design" ? `${st.workspace} workspace` : ""].filter(Boolean).join(", ");
  hist.push({ role: "user", text: `${text.trim()}${where ? `\n\n[Now: ${where}]` : ""}`, ...(pics.length ? { images: pics } : {}) });
  controller = new AbortController();
  useAgent.setState({ running: true });
  const def = wrenServer(agentHost(p));
  const calls = new Map<string, string>();
  const sum = usageOf.get(cid) ?? { input: 0, output: 0, cached: 0 };
  const req = { input: 0, output: 0, cached: 0 };
  const lean = useAgent.getState().settings.lean !== false;
  await runAgent(hist, {
    system: systemPrompt({ projectName: p.name, ...(def.instructions ? { instructions: def.instructions } : {}), vision: !!cfg.vision, extra: useAgent.getState().settings.instructions.trim() }),
    tools: toolsFor(p, cfg),
    lean,
    model: async (sys, msgs, tools, signal) => {
      const call = async () => {
        try { return await callModel(cfg, sys, msgs, tools, (u, i) => agentFetch(u, i), signal); }
        catch (e) {
          // A model that says no to pictures: remember it, tell the person once, carry on with words only.
          const had = msgs.some((m) => (m.role === "user" || m.role === "tool") && !!m.images?.length);
          if (!cfg.vision || !had || (e as Error).name === "AbortError" || !NO_PICTURES.test((e as Error).message)) throw e;
          if (useAgent.getState().settings.vision === "auto") markBlind(cfg.provider.id, cfg.model);
          cfg = { ...cfg, vision: false };
          push(pid, { id: nid(), kind: "note", tone: "info", text: `${short(cfg.model)} turned down the picture, so I'm carrying on without pictures. For screenshots, pick a model that can see.` });
          return await callModel(cfg, sys, msgs, tools, (u, i) => agentFetch(u, i), signal);
        }
      };
      const reply = await call();
      if (reply.learned?.length) { learn(cfg.provider.id, cfg.model, reply.learned); cfg = { ...cfg, drop: [...(cfg.drop ?? []), ...reply.learned], ...(reply.learned.includes("reasoning") ? { effort: undefined } : {}) }; }
      if (reply.usage) { req.input += reply.usage.input; req.output += reply.usage.output; req.cached += reply.usage.cached ?? 0; }
      // Image models answer with pictures: keep them, and tell the model where they went.
      if (reply.images?.length) {
        const ids = await keepPictures(reply.images, text.trim());
        if (ids.length) reply.text = `${reply.text}\n(Kept ${ids.length} picture${ids.length === 1 ? "" : "s"} in Assets: ${ids.map((x) => assetRef(x)).join(", ")})`.trim();
      }
      return reply;
    },
    signal: controller.signal,
    maxTurns: useAgent.getState().settings.maxTurns,
    onEvent: (e: AgentEvent) => {
      if (e.type === "text") push(pid, { id: nid(), kind: "agent", text: e.text.replace(/\n\(Kept \d+ pictures? in Assets: [^)]*\)$/, "") });
      else if (e.type === "call") { const id = nid(); calls.set(e.call.id, id); push(pid, { id, kind: "tool", name: e.call.name, title: titleOf(e.call.name), edits: !!e.tool?.edits, status: "running" }); }
      else if (e.type === "result") { const id = calls.get(e.call.id); if (id) patchItem(pid, id, { status: e.ok ? "ok" : "error", summary: e.summary }); }
      else if (e.type === "done") {
        if (e.reason === "error") push(pid, { id: nid(), kind: "note", tone: "error", text: e.error ?? "Something went wrong" });
        if (e.reason === "stopped") push(pid, { id: nid(), kind: "note", tone: "info", text: "Stopped. Everything it changed is still in Undo." });
        if (e.reason === "budget") push(pid, { id: nid(), kind: "note", tone: "info", text: `Paused after ${e.turns} steps. Say "continue" to keep going (or raise Steps per request in settings).` });
        if (req.input || req.output) push(pid, { id: nid(), kind: "usage", ...req, turns: e.turns });
      }
    },
  });
  usageOf.set(cid, { input: sum.input + req.input, output: sum.output + req.output, cached: sum.cached + req.cached });
  for (const [id, r] of waiting) { r(false); waiting.delete(id); patchItem(pid, id, { state: "no" } as Partial<ChatItem>); }
  controller = null;
  useAgent.setState({ running: false });
  void persist(pid);
}
export function stop() { controller?.abort(); for (const [id, r] of waiting) { r(false); waiting.delete(id); const p = useStudio.getState().project; if (p) patchItem(p.id, id, { state: "no" } as Partial<ChatItem>); } }
/** Start a new chat (the old one stays saved). */
export function clearChat() { newChat(); }

export function addSkill(name: string, prompt: string) {
  const s = useAgent.getState().settings;
  saveSettings({ skills: [...s.skills, { id: nid(), name: name.trim() || "My skill", prompt }] });
}
export function removeSkill(id: string) { saveSettings({ skills: useAgent.getState().settings.skills.filter((x) => x.id !== id) }); }
const short = (m: string) => (m.includes("/") ? m.split("/").pop()! : m).slice(0, 32) || "This model";
