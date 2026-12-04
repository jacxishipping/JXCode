import type { CodeComponent, CodeProp, Node, Project } from "./types.ts";
import { codeImports, codeName, codeComponentsOf } from "./code.ts";
import { newId } from "./walk.ts";

/**
 * v1.0o plugins. A plugin is one JSON file (".wrenplugin"): a manifest plus the JavaScript it runs.
 * The studio runs that code in a locked-down sandbox (no studio storage, cookies or network of its own) and
 * hands it the Wren plugin API, which only does what the user allowed when installing.
 *
 * What a plugin can add:
 * - panels: its own UI in the Plugins workspace (and the design sidebar)
 * - commands: entries in the command palette (Ctrl/Cmd K)
 * - blocks: React components you place like any layer (copied into the project as code components)
 * - tools: extra tools AI agents get over MCP while the plugin is on
 * - exporters: extra export formats (it gets the exported files and returns its own)
 */

export const PLUGIN_FORMAT = 1;

export type PluginScope = "read" | "edit" | "export";
/** "read" | "edit" | "export" | "network:<host>" ("network:*.example.com" covers sub-domains). */
export type PluginPermission = PluginScope | `network:${string}`;

export interface PluginPanel { id: string; title: string; description?: string }
export interface PluginCommand { id: string; title: string; description?: string }
export interface PluginBlock { id: string; name: string; description?: string; source: string; props?: CodeProp[] }
export interface PluginTool { name: string; title?: string; description: string; inputSchema?: Record<string, unknown>; edits?: boolean }
export interface PluginExporter { id: string; title: string; description?: string }

export interface PluginManifest {
  wren: number;
  /** Lower-case, dot or dash separated: "acme.contrast-checker". */
  id: string;
  name: string;
  /** Semver: 1.2.0 */
  version: string;
  description?: string;
  author?: string;
  homepage?: string;
  /** SVG markup or a data:image URL (shown on a 40×40 tile). */
  icon?: string;
  /** Tile color behind the icon. */
  color?: string;
  permissions: PluginPermission[];
  contributes?: { panels?: PluginPanel[]; commands?: PluginCommand[]; blocks?: PluginBlock[]; tools?: PluginTool[]; exporters?: PluginExporter[] };
  /** The JavaScript the sandbox runs. It gets a global `wren` (see PLUGIN_API_DOC). */
  main?: string;
}

const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const KEY = /^[a-z][a-z0-9-]*$/;
const TOOL = /^[a-z][a-z0-9_]{0,40}$/;
const HOST = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$|^localhost(:\d+)?$/;
const MAX_MAIN = 400_000;

export const isNetworkPerm = (p: string): p is `network:${string}` => p.startsWith("network:");
export const networkHosts = (perms: readonly string[]) => perms.filter(isNetworkPerm).map((p) => p.slice(8));

/** Does a granted host list allow this URL? Only https (and http://localhost) are ever allowed. */
export function hostAllowed(hosts: readonly string[], url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return false;
  const h = u.hostname.toLowerCase();
  const withPort = u.port ? `${h}:${u.port}` : h;
  return hosts.some((g) => g === "*" ? false : g.startsWith("*.") ? h.endsWith(g.slice(1)) && h !== g.slice(2) || h === g.slice(2) : g === h || g === withPort);
}

/** Plain-language lines for the install dialog. */
export function describePermissions(perms: readonly string[]): { perm: string; text: string; risky: boolean }[] {
  return perms.map((perm) => {
    if (perm === "read") return { perm, text: "See this project: pages, layers, data, logic and what you select", risky: false };
    if (perm === "edit") return { perm, text: "Change this project (every change is one undo step)", risky: true };
    if (perm === "export") return { perm, text: "Read the exported code", risky: false };
    if (isNetworkPerm(perm)) return { perm, text: `Send and receive data from ${perm.slice(8)}`, risky: true };
    return { perm, text: perm, risky: true };
  });
}

/** Everything wrong with a manifest, all at once (empty = fine). */
export function pluginProblems(m: unknown): string[] {
  const out: string[] = [];
  if (!m || typeof m !== "object" || Array.isArray(m)) return ["A plugin file is a JSON object"];
  const p = m as Partial<PluginManifest> & Record<string, unknown>;
  if (p.wren !== PLUGIN_FORMAT) out.push(`"wren" must be ${PLUGIN_FORMAT} (the plugin format version)`);
  if (typeof p.id !== "string" || !ID.test(p.id) || p.id.length > 80) out.push(`"id" must be lower-case words joined by dots or dashes, like "acme.contrast-checker"`);
  if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 60) out.push(`"name" is required (up to 60 characters)`);
  if (typeof p.version !== "string" || !SEMVER.test(p.version)) out.push(`"version" must look like 1.0.0`);
  if (p.description !== undefined && (typeof p.description !== "string" || p.description.length > 400)) out.push(`"description" must be text (up to 400 characters)`);
  if (p.icon !== undefined && (typeof p.icon !== "string" || !(p.icon.trim().startsWith("<svg") || p.icon.startsWith("data:image/")) || p.icon.length > 60_000)) out.push(`"icon" must be SVG markup or a data:image URL (under 60 KB)`);
  if (p.color !== undefined && (typeof p.color !== "string" || !/^#[0-9a-f]{6}$/i.test(p.color))) out.push(`"color" must be a hex color like #3B6E8F`);
  if (p.homepage !== undefined && (typeof p.homepage !== "string" || !/^https:\/\//.test(p.homepage))) out.push(`"homepage" must be an https:// address`);
  if (!Array.isArray(p.permissions)) out.push(`"permissions" must be a list (it can be empty)`);
  else for (const perm of p.permissions) {
    if (perm === "read" || perm === "edit" || perm === "export") continue;
    if (typeof perm === "string" && isNetworkPerm(perm) && HOST.test(perm.slice(8))) continue;
    out.push(`Unknown permission "${String(perm)}" (use read, edit, export or network:api.example.com)`);
  }
  const perms = Array.isArray(p.permissions) ? p.permissions : [];
  if (perms.includes("edit") && !perms.includes("read")) out.push(`"edit" needs "read" too`);
  if (p.main !== undefined && (typeof p.main !== "string" || p.main.length > MAX_MAIN)) out.push(`"main" must be JavaScript (under 400 KB)`);
  const c = (p.contributes ?? {}) as NonNullable<PluginManifest["contributes"]>;
  if (typeof c !== "object" || Array.isArray(c)) { out.push(`"contributes" must be an object`); return out; }
  const uniq = (list: unknown, what: string, key: "id" | "name", re: RegExp) => {
    if (list === undefined) return [] as Record<string, unknown>[];
    if (!Array.isArray(list)) { out.push(`contributes.${what} must be a list`); return []; }
    const seen = new Set<string>();
    for (const [i, it] of list.entries()) {
      const v = (it as Record<string, unknown>)?.[key];
      if (typeof v !== "string" || !re.test(v)) out.push(`contributes.${what}[${i}].${key} must be ${key === "name" ? "snake_case" : "lower-case-with-dashes"}`);
      else if (seen.has(v)) out.push(`contributes.${what}: "${v}" is listed twice`);
      else seen.add(v);
    }
    return list as Record<string, unknown>[];
  };
  for (const [i, x] of uniq(c.panels, "panels", "id", KEY).entries()) if (typeof x.title !== "string" || !x.title) out.push(`contributes.panels[${i}] needs a title`);
  for (const [i, x] of uniq(c.commands, "commands", "id", KEY).entries()) if (typeof x.title !== "string" || !x.title) out.push(`contributes.commands[${i}] needs a title`);
  for (const [i, x] of uniq(c.exporters, "exporters", "id", KEY).entries()) if (typeof x.title !== "string" || !x.title) out.push(`contributes.exporters[${i}] needs a title`);
  for (const [i, x] of uniq(c.tools, "tools", "name", TOOL).entries()) {
    if (typeof x.description !== "string" || !x.description) out.push(`contributes.tools[${i}] needs a description (agents read it)`);
    if (x.inputSchema !== undefined && (typeof x.inputSchema !== "object" || (x.inputSchema as Record<string, unknown>).type !== "object")) out.push(`contributes.tools[${i}].inputSchema must be a JSON Schema with type "object"`);
    if (x.edits && !perms.includes("edit")) out.push(`contributes.tools[${i}] edits the project, so the plugin needs "edit"`);
  }
  for (const [i, x] of uniq(c.blocks, "blocks", "id", KEY).entries()) {
    if (typeof x.name !== "string" || !x.name.trim()) out.push(`contributes.blocks[${i}] needs a name`);
    if (typeof x.source !== "string" || !/export\s+default\b/.test(x.source)) out.push(`contributes.blocks[${i}].source must be React (JSX) with an export default component`);
    else for (const mod of codeImports(x.source)) if (mod !== "react") out.push(`contributes.blocks[${i}] imports "${mod}": blocks can only import react`);
    if (x.props !== undefined && !Array.isArray(x.props)) out.push(`contributes.blocks[${i}].props must be a list`);
    for (const pr of (Array.isArray(x.props) ? x.props : []) as CodeProp[]) if (!pr || typeof pr.key !== "string" || !/^[A-Za-z_$][\w$]*$/.test(pr.key) || !["string", "number", "boolean", "color", "enum"].includes(pr.type)) out.push(`contributes.blocks[${i}]: prop "${String(pr?.key)}" needs a valid key and a type (string, number, boolean, color, enum)`);
  }
  const hasAny = (c.panels?.length ?? 0) + (c.commands?.length ?? 0) + (c.tools?.length ?? 0) + (c.exporters?.length ?? 0);
  if (hasAny && !p.main) out.push(`Panels, commands, tools and exporters run code: add "main"`);
  return out;
}

/** Parse a .wrenplugin file's text. */
export function parsePlugin(text: string): { manifest?: PluginManifest; problems: string[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { return { problems: [`That isn't JSON: ${(e as Error).message}`] }; }
  const problems = pluginProblems(raw);
  return problems.length ? { problems } : { manifest: raw as PluginManifest, problems };
}

/** -1 / 0 / 1 for semver (pre-releases sort before the release). */
export function compareVersions(a: string, b: string): number {
  const [ma, pa] = a.split("-", 2) as [string, string | undefined];
  const [mb, pb] = b.split("-", 2) as [string, string | undefined];
  const x = ma.split(".").map(Number), y = mb.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  if (pa === pb) return 0;
  if (pa === undefined) return 1;
  if (pb === undefined) return -1;
  return pa < pb ? -1 : 1;
}

/** New permissions an update asks for (shown before updating). */
export const addedPermissions = (from: readonly string[], to: readonly string[]) => to.filter((p) => !from.includes(p));

/** The agent-facing tool name: "<plugin>__<tool>" with dots/dashes as underscores. */
export const pluginToolName = (pluginId: string, tool: string) => `${pluginId.replace(/[.-]/g, "_")}__${tool}`.slice(0, 64);

/* ---------------------------------------------------------------- blocks in projects */

export const pluginCodeOf = (p: Project, plugin: string, block: string) => codeComponentsOf(p).find((c) => c.from?.plugin === plugin && c.from.block === block);

/**
 * The code component behind a plugin block: reuse the project's copy, refresh it when the plugin has a newer
 * version, or add it. The source lives in the project so the export (and anyone without the plugin) still works.
 */
export function ensurePluginBlock(p: Project, m: PluginManifest, blockId: string): { project: Project; id: string } {
  const b = m.contributes?.blocks?.find((x) => x.id === blockId);
  if (!b) throw new Error(`${m.name} has no block "${blockId}"`);
  const from = { plugin: m.id, block: b.id, version: m.version };
  const have = pluginCodeOf(p, m.id, b.id);
  if (have) {
    if (compareVersions(have.from!.version, m.version) >= 0) return { project: p, id: have.id };
    const next: CodeComponent = { ...have, source: b.source.replace(/export\s+default\s+function\s+[A-Za-z0-9_]+/, `export default function ${have.name}`), props: b.props ?? [], from };
    return { id: have.id, project: { ...p, version: p.version + 1, codeComponents: codeComponentsOf(p).map((c) => (c.id === have.id ? next : c)) } };
  }
  const id = newId("code");
  const name = codeName(p, b.name);
  const source = b.source.replace(/export\s+default\s+function\s+[A-Za-z0-9_]+/, `export default function ${name}`);
  const c: CodeComponent = { id, name, source, props: b.props ?? [], from };
  return { id, project: { ...p, version: p.version + 1, codeComponents: [...codeComponentsOf(p), c] } };
}

/** Plugins whose blocks this project uses (works without them installed). */
export function pluginsUsed(p: Project): { plugin: string; version: string; blocks: string[] }[] {
  const used = new Set<string>();
  const walk = (n: Node) => { if (n.type === "code.component") used.add(String(n.props.component)); n.children?.forEach(walk); };
  p.pages.forEach((pg) => walk(pg.root));
  (p.components ?? []).forEach((c) => walk(c.root));
  const by = new Map<string, { plugin: string; version: string; blocks: string[] }>();
  for (const c of codeComponentsOf(p)) {
    if (!c.from || !used.has(c.id)) continue;
    const e = by.get(c.from.plugin) ?? { plugin: c.from.plugin, version: c.from.version, blocks: [] };
    e.blocks.push(c.from.block);
    if (compareVersions(c.from.version, e.version) > 0) e.version = c.from.version;
    by.set(c.from.plugin, e);
  }
  return [...by.values()];
}

/** A tiny starter plugin for "Make a plugin". */
export const PLUGIN_STARTER: PluginManifest = {
  wren: PLUGIN_FORMAT,
  id: "me.hello-wren",
  name: "Hello Wren",
  version: "0.1.0",
  description: "A starter plugin: a panel, a command and an agent tool.",
  author: "",
  color: "#5E5CE6",
  permissions: ["read", "edit"],
  contributes: {
    panels: [{ id: "main", title: "Hello" }],
    commands: [{ id: "shout", title: "Hello Wren: make the selected text UPPERCASE" }],
    tools: [{ name: "page_count", description: "How many pages the project has.", inputSchema: { type: "object", properties: {} } }],
  },
  main: `// The global \`wren\` is the plugin API. Every call returns a Promise.
wren.ui.panel("main", async (root) => {
  root.innerHTML = \`<h3>Hello from a plugin</h3><p id="info">…</p><button id="go">UPPERCASE the selection</button>\`;
  const show = async () => {
    const p = await wren.project.summary();
    const sel = await wren.selection.get();
    root.querySelector("#info").textContent = \`\${p.name}: \${p.pages.length} pages · \${sel.ids.length} selected\`;
  };
  wren.on("selection", show);
  root.querySelector("#go").onclick = () => wren.commands.run("shout");
  show();
});

wren.commands.handle("shout", async () => {
  const sel = await wren.selection.get();
  if (!sel.ids.length) return wren.ui.notify("Select a text layer first");
  for (const id of sel.ids) {
    const layer = await wren.layers.get(id);
    if (typeof layer.props.text === "string") await wren.layers.update(id, { props: { text: layer.props.text.toUpperCase() } });
  }
  wren.ui.notify("Done");
});

wren.tools.handle("page_count", async () => {
  const p = await wren.project.summary();
  return { text: \`\${p.pages.length} pages\` };
});
`,
};

/** Shown in "Make a plugin" (and the docs). */
export const PLUGIN_API_DOC = `wren.project.summary()           pages, components, data, theme (needs read)
wren.project.get()               the whole project (needs read)
wren.selection.get()             { page, ids } (needs read)
wren.selection.set(ids)          select layers (needs read)
wren.layers.get(id)              one layer in full (needs read)
wren.layers.find({ type, text }) find layers (needs read)
wren.layers.update(id, change)   { props, style, name, hidden } (needs edit)
wren.layers.add(parent, layer)   add a layer (needs edit)
wren.blocks.insert(blockId, props) place one of this plugin's blocks (needs edit)
wren.call(tool, args)            any Wren agent tool: get_page, add_section, set_theme… (read/edit/export)
wren.export.files()              the exported React files (needs export)
wren.net.fetch(url, init)        https only, hosts you listed as network:<host>
wren.storage.get/set/remove/keys this plugin's own storage (1 MB)
wren.ui.notify(text)             a toast in the studio
wren.ui.panel(id, render)        draw a panel: render(rootElement)
wren.ui.openPanel(id)            open one of your panels
wren.commands.handle(id, fn)     run when the command is picked
wren.commands.run(id)            run your own command
wren.tools.handle(name, fn)      answer an agent tool: return { text } or { text, data }
wren.exporters.handle(id, fn)    fn({ files, project }) → { files } (a .zip is made)
wren.on(event, fn)               "selection" | "project"`;
