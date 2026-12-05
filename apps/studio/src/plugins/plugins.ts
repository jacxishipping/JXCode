import { create } from "zustand";
import {
  addedPermissions, compareVersions, coreRegistry, ensurePluginBlock, findNode, hostAllowed, insertNode, createNode, networkHosts, parsePlugin, pluginToolName,
  type PluginManifest, type PluginScope, type Project,
} from "../../../../packages/core/src/index.ts";
import { wrenServer, type ProjectHost } from "../../../../packages/mcp/src/wren.ts";
import type { McpSession, ToolCtx, ToolDef, ToolResult, ServerDef } from "../../../../packages/mcp/src/protocol.ts";
import { compileReact } from "../../../../packages/compiler-react/src/index.ts";
import { currentPage, selectionOf, useStudio } from "../state.ts";
import { pluginDoc, SANDBOX } from "./sdk.ts";
import { zipSync, strToU8 } from "fflate";
import { saveFile } from "../export.ts";

/**
 * v1.0o plugin host. Installed plugins live on this device (not in projects). Each enabled plugin gets one hidden
 * sandboxed "worker" frame for commands, agent tools and exporters; each open panel is its own sandboxed frame.
 * Every call from a frame is checked against the permissions the user granted.
 */

export type PluginSource = "gallery" | "file" | "url" | "dev" | "market";
export interface Installed { manifest: PluginManifest; enabled: boolean; granted: string[]; source: PluginSource; installedAt: number; url?: string }
export interface LogLine { at: number; plugin: string; level: "info" | "warn" | "error"; text: string }

const KEY = "jxcode.plugins.v1";
const DATA = (id: string) => `wren.plugin.data.${id}`;
const MAX_STORE = 1_000_000;

function load(): Installed[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Installed[]; return Array.isArray(v) ? v.filter((x) => !parsePlugin(JSON.stringify(x.manifest)).problems.length) : []; } catch { return []; }
}
function save(list: Installed[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { useStudio.getState().flash("Couldn't save plugins: this device's storage is full"); } }

export interface PluginsState {
  installed: Installed[];
  logs: LogLine[];
  /** The plugin + panel shown in the Plugins workspace. */
  open: { plugin: string | null; panel: string | null; pane: "installed" | "gallery" | "make" };
  /** v1.0p: newer marketplace versions (id → version). */
  updates: Record<string, string>;
}
export const usePlugins = create<PluginsState>(() => ({ installed: load(), logs: [], open: { plugin: null, panel: null, pane: "installed" }, updates: {} }));
const patch = (p: Partial<PluginsState>) => usePlugins.setState(p);
const setList = (fn: (l: Installed[]) => Installed[]) => { const next = fn(usePlugins.getState().installed); save(next); patch({ installed: next }); syncWorkers(); toolsChanged(); };

export const installedById = (id: string) => usePlugins.getState().installed.find((x) => x.manifest.id === id);
export const enabledPlugins = () => usePlugins.getState().installed.filter((x) => x.enabled);
export const openPlugin = (plugin: string | null, panel: string | null = null) => {
  const m = plugin ? installedById(plugin)?.manifest : undefined;
  patch({ open: { pane: "installed", plugin, panel: panel ?? m?.contributes?.panels?.[0]?.id ?? null } });
};
export const setPane = (pane: PluginsState["open"]["pane"]) => patch({ open: { ...usePlugins.getState().open, pane } });

export function log(plugin: string, level: LogLine["level"], text: string) {
  const logs = [...usePlugins.getState().logs, { at: Date.now(), plugin, level, text }].slice(-300);
  patch({ logs });
}
export const clearLogs = (plugin?: string) => patch({ logs: plugin ? usePlugins.getState().logs.filter((l) => l.plugin !== plugin) : [] });

/** What installing (or updating) would change, for the permission dialog. */
export function installPlan(m: PluginManifest): { kind: "new" | "update" | "same" | "older"; added: string[]; from?: string } {
  const have = installedById(m.id);
  if (!have) return { kind: "new", added: m.permissions };
  const c = compareVersions(m.version, have.manifest.version);
  return { kind: c > 0 ? "update" : c === 0 ? "same" : "older", added: addedPermissions(have.granted, m.permissions), from: have.manifest.version };
}

/** Install or replace (the user already saw the permissions). */
export function install(m: PluginManifest, source: PluginSource, url?: string) {
  const problems = parsePlugin(JSON.stringify(m)).problems;
  if (problems.length) throw new Error(problems[0]);
  setList((l) => {
    const have = l.find((x) => x.manifest.id === m.id);
    const next: Installed = { manifest: m, enabled: have?.enabled ?? true, granted: [...m.permissions], source, installedAt: have?.installedAt ?? Date.now(), ...(url ? { url } : {}) };
    return have ? l.map((x) => (x.manifest.id === m.id ? next : x)) : [...l, next];
  });
  restart(m.id);
  const { [m.id]: _done, ...rest } = usePlugins.getState().updates; void _done;
  patch({ updates: rest });
}
export function uninstall(id: string, keepData = false) {
  stopWorker(id);
  setList((l) => l.filter((x) => x.manifest.id !== id));
  if (!keepData) try { localStorage.removeItem(DATA(id)); } catch { /* fine */ }
  if (usePlugins.getState().open.plugin === id) patch({ open: { ...usePlugins.getState().open, plugin: null, panel: null } });
}
export function setEnabled(id: string, on: boolean) { setList((l) => l.map((x) => (x.manifest.id === id ? { ...x, enabled: on } : x))); }

/** Fetch a .wrenplugin from an https address. */
export async function fetchPlugin(url: string): Promise<{ manifest?: PluginManifest; problems: string[] }> {
  if (!/^https:\/\//i.test(url.trim())) return { problems: ["Use an https:// address"] };
  try {
    const r = await fetch(url.trim(), { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) return { problems: [`The address answered ${r.status}`] };
    const text = await r.text();
    if (text.length > 1_500_000) return { problems: ["That plugin is over 1.5 MB"] };
    return parsePlugin(text);
  } catch (e) { return { problems: [`Couldn't download it: ${(e as Error).message}`] }; }
}

export function downloadPlugin(m: PluginManifest) {
  void saveFile(`${m.id}-${m.version}.wrenplugin`, strToU8(JSON.stringify(m, null, 2)), "application/json");
}

/* ---------------------------------------------------------------- frames */

interface Frame { plugin: string; mode: string; el: HTMLIFrameElement; ready: boolean; queue: (() => void)[] }
const frames: Frame[] = [];
const invokes = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
let invokeSeq = 0;
let hostEl: HTMLDivElement | null = null;
const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function hostDiv() {
  if (hostEl && hostEl.isConnected) return hostEl;
  hostEl = document.createElement("div");
  hostEl.id = "jxcode-plugin-workers";
  hostEl.setAttribute("aria-hidden", "true");
  hostEl.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;left:-9999px;top:0";
  document.body.appendChild(hostEl);
  return hostEl;
}

/** Make a sandboxed frame element (the panel component mounts it; workers live off-screen). */
export function makeFrame(plugin: string, mode: string): HTMLIFrameElement {
  const ins = installedById(plugin);
  const el = document.createElement("iframe");
  el.setAttribute("sandbox", SANDBOX);
  el.setAttribute("referrerpolicy", "no-referrer");
  el.setAttribute("allow", "");
  el.title = `${ins?.manifest.name ?? plugin}${mode === "worker" ? "" : " panel"}`;
  el.dataset.plugin = plugin;
  el.dataset.mode = mode;
  el.className = "plugin-frame";
  el.srcdoc = pluginDoc(ins?.manifest.main ?? "", mode, theme());
  frames.push({ plugin, mode, el, ready: false, queue: [] });
  return el;
}
export function dropFrame(el: HTMLIFrameElement) {
  const i = frames.findIndex((f) => f.el === el);
  if (i >= 0) frames.splice(i, 1);
  el.remove();
}
const worker = (plugin: string) => frames.find((f) => f.plugin === plugin && f.mode === "worker");

function startWorker(plugin: string) {
  if (worker(plugin)) return;
  const ins = installedById(plugin);
  if (!ins?.enabled || !ins.manifest.main) return;
  hostDiv().appendChild(makeFrame(plugin, "worker"));
}
function stopWorker(plugin: string) {
  for (const f of frames.filter((x) => x.plugin === plugin && x.mode === "worker")) dropFrame(f.el);
  for (const [k, v] of invokes) if (k.startsWith(`${plugin}#`)) { clearTimeout(v.timer); v.reject(new Error("The plugin stopped")); invokes.delete(k); }
}
/** Reload a plugin's worker + panels (after an update or a dev "Run"). */
export function restart(plugin: string) {
  stopWorker(plugin);
  startWorker(plugin);
  window.dispatchEvent(new CustomEvent("jxcode-plugin-reload", { detail: plugin }));
}
export function syncWorkers() {
  if (typeof document === "undefined") return;
  const on = new Set(enabledPlugins().map((x) => x.manifest.id));
  for (const f of [...frames]) if (f.mode === "worker" && !on.has(f.plugin)) stopWorker(f.plugin);
  for (const id of on) startWorker(id);
}

/** Ask the plugin's worker to run a command / tool / exporter. */
export function invoke(plugin: string, what: "commands" | "tools" | "exporters", key: string, args: unknown, timeoutMs = 30_000): Promise<unknown> {
  startWorker(plugin);
  const f = worker(plugin);
  if (!f) return Promise.reject(new Error(installedById(plugin) ? "Turn the plugin on first" : "That plugin isn't installed"));
  return new Promise((resolve, reject) => {
    const id = `${plugin}#${++invokeSeq}`;
    const timer = setTimeout(() => { invokes.delete(id); reject(new Error(`${installedById(plugin)?.manifest.name ?? plugin} didn't answer in ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
    invokes.set(id, { resolve, reject, timer });
    const send = () => f.el.contentWindow?.postMessage({ wrenPlugin: 1, kind: "invoke", id, what, key, args }, "*");
    if (f.ready) send(); else f.queue.push(send);
  });
}

function broadcast(name: string, data: unknown, needs?: PluginScope) {
  for (const f of frames) {
    if (!f.ready) continue;
    const g = installedById(f.plugin)?.granted ?? [];
    if (needs && !g.includes(needs)) continue;
    f.el.contentWindow?.postMessage({ wrenPlugin: 1, kind: "event", name, data }, "*");
  }
}

/* ---------------------------------------------------------------- the API */

const fakeSession = (m: PluginManifest) => ({ canSample: false, ready: true, client: { name: `plugin:${m.id}`, version: m.version, title: m.name } }) as unknown as McpSession;

function hostFor(m: PluginManifest): ProjectHost {
  const project = () => { const p = useStudio.getState().project; if (!p) throw new Error("Open a project first"); return p; };
  return {
    name: m.name,
    project,
    edit(label, fn) {
      const next = fn(project());
      if (!useStudio.getState().commit(() => next)) throw new Error("Wren couldn't apply that change.");
      log(m.id, "info", `Edit: ${label}`);
      return useStudio.getState().project!;
    },
    allowed: (_s, scope) => granted(m.id, scope),
    compile: (p) => compileReact(p),
    undo() { const st = useStudio.getState(); const n = st.past.length; st.undo(); return useStudio.getState().past.length !== n; },
    redo() { const st = useStudio.getState(); const n = st.future.length; st.redo(); return useStudio.getState().future.length !== n; },
  };
}
const granted = (plugin: string, scope: string) => !!installedById(plugin)?.granted.includes(scope);
function need(plugin: string, scope: PluginScope) {
  if (!granted(plugin, scope)) throw new Error(`This plugin wasn't given "${scope}" permission`);
}

const servers = new Map<string, { version: string; def: ServerDef }>();
function serverFor(m: PluginManifest) {
  const have = servers.get(m.id);
  if (have && have.version === m.version) return have.def;
  const def = wrenServer(hostFor(m));
  servers.set(m.id, { version: m.version, def });
  return def;
}
async function runTool(m: PluginManifest, name: string, args: Record<string, unknown>): Promise<unknown> {
  const s = fakeSession(m);
  const tool = serverFor(m).tools(s).find((t) => t.name === name);
  if (!tool) throw new Error(`Wren has no tool "${name}"`);
  need(m.id, tool.scope);
  const ctx = { session: s, signal: new AbortController().signal, client: { name: m.id, version: m.version }, canElicit: false, canSample: false, progress() {}, log() {},
    elicit: async () => ({ action: "decline" as const }), sample: async () => { throw new Error("Plugins can't use a model"); } } satisfies ToolCtx;
  const r = await tool.run(args, ctx);
  const text = r.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n");
  if (r.isError) throw new Error(text || `${name} failed`);
  return r.structuredContent ?? { text };
}

function storeOf(id: string): Record<string, unknown> { try { return JSON.parse(localStorage.getItem(DATA(id)) ?? "{}") as Record<string, unknown>; } catch { return {}; } }
function storeSet(id: string, data: Record<string, unknown>) {
  const s = JSON.stringify(data);
  if (s.length > MAX_STORE) throw new Error("Plugin storage is full (1 MB)");
  localStorage.setItem(DATA(id), s);
}

function insertBlock(m: PluginManifest, block: string, values: Record<string, unknown>) {
  const st = useStudio.getState();
  const project = st.project; if (!project) throw new Error("Open a project first");
  const page = currentPage(st); if (!page) throw new Error("Open a page first");
  let parent = page.root.id, index: number | undefined;
  if (st.selectedId) {
    const hit = findNode(project, st.selectedId);
    if (hit && coreRegistry.get(hit.node.type)?.acceptsChildren) parent = hit.node.id;
    else if (hit?.parent) { parent = hit.parent.id; index = hit.index + 1; }
  }
  let nodeId = "";
  const ok = st.commit((p) => {
    const { project: q, id } = ensurePluginBlock(p, m, block);
    const node = createNode("code.component", { props: { component: id, values } });
    nodeId = node.id;
    return insertNode(q, parent, node, index);
  }, { select: null });
  if (!ok) throw new Error("Wren couldn't add that block");
  useStudio.getState().select(nodeId);
  const name = m.contributes?.blocks?.find((b) => b.id === block)?.name ?? block;
  st.flash(`Added ${name}`);
  return { id: nodeId };
}

/** Exposed for the Library + tests. */
export const placePluginBlock = (plugin: string, block: string) => { const m = installedById(plugin)?.manifest; if (!m) throw new Error("That plugin isn't installed"); return insertBlockAsUser(m, block); };
function insertBlockAsUser(m: PluginManifest, block: string) {
  const b = m.contributes?.blocks?.find((x) => x.id === block);
  const values = Object.fromEntries((b?.props ?? []).filter((p) => p.default !== undefined).map((p) => [p.key, p.default]));
  return insertBlock(m, block, values);
}

async function api(m: PluginManifest, method: string, a: Record<string, unknown>): Promise<unknown> {
  const st = useStudio.getState();
  switch (method) {
    case "project.summary": need(m.id, "read"); return runTool(m, "get_project", {});
    case "project.get": need(m.id, "read"); if (!st.project) throw new Error("Open a project first"); return st.project;
    case "selection.get": { need(m.id, "read"); return { page: currentPage(st)?.id ?? null, ids: selectionOf(st) }; }
    case "selection.set": { need(m.id, "read"); const ids = (Array.isArray(a.ids) ? a.ids : []).map(String).filter((id) => st.project && findNode(st.project, id)); st.selectMany(ids); return { ids }; }
    case "layers.get": return runTool(m, "get_layer", { id: a.id });
    case "layers.find": return runTool(m, "find_layers", { ...(a.text ? { query: a.text } : a.query ? { query: a.query } : {}), ...(a.type ? { type: a.type } : {}) });
    case "layers.update": return runTool(m, "update_layer", { ...((a.change ?? {}) as Record<string, unknown>), id: a.id });
    case "layers.add": return runTool(m, "add_layer", { ...((a.layer ?? {}) as Record<string, unknown>), parent: a.parent });
    case "layers.remove": return runTool(m, "remove_layer", { id: a.id });
    case "blocks.insert": need(m.id, "edit"); return insertBlock(m, String(a.block), (a.values ?? {}) as Record<string, unknown>);
    case "call": return runTool(m, String(a.tool), (a.args ?? {}) as Record<string, unknown>);
    case "export.files": { need(m.id, "export"); if (!st.project) throw new Error("Open a project first"); return compileReact(st.project).files; }
    case "net.fetch": return netFetch(m, String(a.url), (a.init ?? {}) as Record<string, unknown>);
    case "storage.get": return storeOf(m.id)[String(a.key)] ?? null;
    case "storage.keys": return Object.keys(storeOf(m.id));
    case "storage.set": { const d = storeOf(m.id); d[String(a.key)] = a.value; storeSet(m.id, d); return true; }
    case "storage.remove": { const d = storeOf(m.id); delete d[String(a.key)]; storeSet(m.id, d); return true; }
    case "ui.notify": st.flash(`${m.name}: ${String(a.text).slice(0, 160)}`); return true;
    case "ui.openPanel": { const id = String(a.id); if (!m.contributes?.panels?.some((p) => p.id === id)) throw new Error(`No panel "${id}"`); st.setWorkspace("plugins"); openPlugin(m.id, id); return true; }
    case "commands.run": { const id = String(a.id); if (!m.contributes?.commands?.some((c) => c.id === id)) throw new Error(`No command "${id}"`); return invoke(m.id, "commands", id, {}); }
    default: throw new Error(`Unknown plugin call "${method}"`);
  }
}

async function netFetch(m: PluginManifest, url: string, init: Record<string, unknown>) {
  const hosts = networkHosts(installedById(m.id)?.granted ?? []);
  if (!hostAllowed(hosts, url)) throw new Error(hosts.length ? `This plugin may only reach ${hosts.join(", ")} (over https)` : "This plugin wasn't given network access");
  const method = String(init.method ?? "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(method)) throw new Error(`Method ${method} isn't allowed`);
  const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, unknown>).filter(([k]) => !/^(cookie|host|origin|referer)$/i.test(k)).map(([k, v]) => [k, String(v)]));
  const body = init.body === undefined || init.body === null ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body);
  const r = await fetch(url, { method, headers, ...(body !== undefined && method !== "GET" && method !== "HEAD" ? { body } : {}), credentials: "omit", referrerPolicy: "no-referrer", redirect: "follow" });
  if (!hostAllowed(hosts, r.url || url)) throw new Error("It redirected somewhere the plugin may not reach");
  const out: Record<string, unknown> = { ok: r.ok, status: r.status, headers: Object.fromEntries(r.headers.entries()), url: r.url || url };
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 8_000_000) throw new Error("The response is over 8 MB");
  if (init.as === "dataUrl") {
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    out.dataUrl = `data:${r.headers.get("content-type") ?? "application/octet-stream"};base64,${btoa(bin)}`;
  } else {
    out.text = new TextDecoder().decode(buf);
    if (init.as === "json" || /json/.test(r.headers.get("content-type") ?? "")) try { out.json = JSON.parse(out.text as string); } catch { /* not json */ }
  }
  return out;
}

function onMessage(e: MessageEvent) {
  const f = frames.find((x) => x.el.contentWindow === e.source);
  if (!f) return;
  const msg = e.data as { wrenPlugin?: number; kind?: string; id?: number | string; method?: string; params?: Record<string, unknown> | null; level?: LogLine["level"]; text?: string; result?: unknown; error?: string };
  if (!msg || msg.wrenPlugin !== 1) return;
  const ins = installedById(f.plugin);
  if (!ins) return;
  const reply = (body: Record<string, unknown>) => f.el.contentWindow?.postMessage({ wrenPlugin: 1, kind: "reply", id: msg.id, ...body }, "*");
  if (msg.kind === "ready") { f.ready = true; for (const q of f.queue.splice(0)) q(); return; }
  if (msg.kind === "log") { log(f.plugin, msg.level === "warn" || msg.level === "error" ? msg.level : "info", String(msg.text ?? "")); return; }
  if (msg.kind === "result") {
    const p = invokes.get(String(msg.id)); if (!p) return;
    invokes.delete(String(msg.id)); clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
    return;
  }
  if (msg.kind === "call") {
    if (!ins.enabled) { reply({ error: "The plugin is turned off" }); return; }
    api(ins.manifest, String(msg.method), (msg.params ?? {}) as Record<string, unknown>).then(
      (result) => { try { reply({ result: JSON.parse(JSON.stringify(result ?? null)) }); } catch { reply({ result: null }); } },
      (err: Error) => { log(f.plugin, "warn", `${msg.method}: ${err.message}`); reply({ error: err.message }); },
    );
  }
}

/* ---------------------------------------------------------------- commands, exporters, agent tools */

export function pluginCommands(): { id: string; label: string; run: () => void }[] {
  const out: { id: string; label: string; run: () => void }[] = [];
  for (const ins of enabledPlugins()) {
    const m = ins.manifest;
    for (const c of m.contributes?.commands ?? []) out.push({ id: `plugin-${m.id}-${c.id}`, label: c.title.startsWith(m.name) ? c.title : `${m.name}: ${c.title}`, run: () => void runCommand(m.id, c.id) });
    for (const p of m.contributes?.panels ?? []) out.push({ id: `plugin-${m.id}-panel-${p.id}`, label: `Open ${m.name}${(m.contributes?.panels?.length ?? 0) > 1 ? `: ${p.title}` : ""}`, run: () => { useStudio.getState().setWorkspace("plugins"); openPlugin(m.id, p.id); } });
    for (const x of m.contributes?.exporters ?? []) out.push({ id: `plugin-${m.id}-export-${x.id}`, label: `Export: ${x.title} (${m.name})`, run: () => void runExporter(m.id, x.id) });
    for (const b of m.contributes?.blocks ?? []) out.push({ id: `plugin-${m.id}-block-${b.id}`, label: `Add ${b.name} (${m.name})`, run: () => { useStudio.getState().setWorkspace("design"); try { insertBlockAsUser(m, b.id); } catch (e) { useStudio.getState().flash((e as Error).message); } } });
  }
  return out;
}

export async function runCommand(plugin: string, id: string) {
  try { await invoke(plugin, "commands", id, {}); } catch (e) { useStudio.getState().flash((e as Error).message); log(plugin, "error", `Command ${id}: ${(e as Error).message}`); }
}

export async function runExporter(plugin: string, id: string): Promise<string[] | undefined> {
  const ins = installedById(plugin); const st = useStudio.getState();
  if (!ins || !st.project) return;
  try {
    if (!ins.granted.includes("export")) throw new Error(`${ins.manifest.name} needs "export" permission to make exports`);
    const files = compileReact(st.project).files;
    const r = (await invoke(plugin, "exporters", id, { files, project: ins.granted.includes("read") ? st.project : null }, 120_000)) as { files?: Record<string, string>; name?: string } | null;
    const out = r?.files;
    if (!out || typeof out !== "object" || !Object.keys(out).length) throw new Error("The exporter returned no files");
    const zip = zipSync(Object.fromEntries(Object.entries(out).map(([k, v]) => [k.replace(/^\/+/, "").replace(/\.\.\//g, ""), strToU8(String(v))])));
    const slug = st.project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
    const name = `${slug}-${String(r?.name ?? id).replace(/[^a-z0-9-]+/gi, "-")}.zip`;
    (window as unknown as { __lastPluginExport?: { name: string; files: string[] } }).__lastPluginExport = { name, files: Object.keys(out) };
    await saveFile(name, zip, "application/zip");
    st.flash(`Exported ${Object.keys(out).length} file${Object.keys(out).length === 1 ? "" : "s"} with ${ins.manifest.name}`);
    return Object.keys(out);
  } catch (e) { st.flash((e as Error).message); log(plugin, "error", `Exporter ${id}: ${(e as Error).message}`); return undefined; }
}

let onToolsChanged: (() => void) | null = null;
export const setToolsChangedListener = (fn: () => void) => { onToolsChanged = fn; };
function toolsChanged() { onToolsChanged?.(); }

/** Plugin tools for Wren's MCP server (agents), named "<plugin>__<tool>". */
export function pluginAgentTools(): ToolDef[] {
  const out: ToolDef[] = [];
  for (const ins of enabledPlugins()) {
    const m = ins.manifest;
    for (const t of m.contributes?.tools ?? []) {
      out.push({
        name: pluginToolName(m.id, t.name), title: `${t.title ?? t.name} (${m.name})`, scope: t.edits ? "edit" : "read",
        description: `${t.description} [from the ${m.name} plugin]`,
        inputSchema: t.inputSchema ?? { type: "object", properties: {} },
        ...(t.edits ? {} : { annotations: { readOnlyHint: true } }),
        run: async (args) => {
          try {
            const r = (await invoke(m.id, "tools", t.name, args)) as { text?: string; data?: Record<string, unknown> } | string | null;
            const text = typeof r === "string" ? r : r?.text ?? (r?.data ? JSON.stringify(r.data) : "Done");
            const data = typeof r === "object" && r?.data && typeof r.data === "object" && !Array.isArray(r.data) ? r.data : undefined;
            return { content: [{ type: "text", text }], ...(data ? { structuredContent: data } : {}) } satisfies ToolResult;
          } catch (e) { return { content: [{ type: "text", text: (e as Error).message }], isError: true } satisfies ToolResult; }
        },
      });
    }
  }
  return out;
}
export function withPluginTools(def: ServerDef): ServerDef {
  return { ...def, tools: (s) => [...def.tools(s), ...pluginAgentTools()] };
}

/* ---------------------------------------------------------------- boot */

let booted = false;
export function bootPlugins() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  window.addEventListener("message", onMessage);
  syncWorkers();
  let sel = "", ver = -1, pid = "", t: ReturnType<typeof setTimeout> | null = null;
  useStudio.subscribe((s) => {
    const nowSel = `${s.pageId}|${selectionOf(s).join(",")}`;
    if (nowSel !== sel) { sel = nowSel; broadcast("selection", { page: s.pageId || null, ids: selectionOf(s) }, "read"); }
    const v = s.project?.version ?? -1;
    if (v !== ver || (s.project?.id ?? "") !== pid) {
      ver = v; pid = s.project?.id ?? "";
      if (t) clearTimeout(t);
      t = setTimeout(() => broadcast("project", { id: pid || null, version: ver }, "read"), 150);
    }
  });
  new MutationObserver(() => broadcast("theme", theme())).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Test hooks
  Object.assign(window as unknown as Record<string, unknown>, {
    __wrenPlugins: { install, uninstall, setEnabled, invoke, runExporter, runCommand, pluginAgentTools: () => pluginAgentTools().map((t) => t.name), placePluginBlock, frames: () => frames.map((f) => ({ plugin: f.plugin, mode: f.mode, ready: f.ready })), callTool: async (name: string, args: Record<string, unknown>) => { const t = pluginAgentTools().find((x) => x.name === name); if (!t) throw new Error("no tool"); return t.run(args, {} as ToolCtx); } },
  });
}
