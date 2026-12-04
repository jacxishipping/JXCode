import {
  SECTIONS, NAV_ICONS, appOf, bundleIdFor, bundleIdProblem, setApp, versionProblem, addPushTopic, pushMessageProblem, pushOf, pushOn, setPush, updatePushTopic, type PushMessage, appNavOf, setAppNavStyle, setPagePresent, updateAppNav, addAction, addCollection, addField, addPage, addRecord, addStateVar, addTrigger, coreRegistry, createNode, duplicateNode, findNode, insertNode, moveNode,
  removeNode, removePage, renameNode, setBinding, setBreakpointStyle, setThemeFont, updateAction, updatePageMeta, updateProps, updateStateVar, updateStyle, validateProject,
  type FieldType, type HtmlTree, type Issue, type Node, type Project, type StateType, type Step, type StyleTokens, type Theme,
} from "../../core/src/index.ts";
import { POWER_HELP, powerTools, type UiControl } from "./power.ts";
import { done, fail, text, type McpSession, type PromptDef, type ResourceDef, type Scope, type ServerDef, type TemplateDef, type ToolDef } from "./protocol.ts";

/**
 * Wren as an MCP server: tools, resources and prompts over the Project Tree. Every edit is one normal tree
 * operation (a labelled undo step in the studio), so agents and people edit the same project the same way.
 */

export interface ProjectHost {
  project(): Project;
  /** Apply an edit as one labelled step (undo-able in the studio). */
  edit(label: string, fn: (p: Project) => Project, s: McpSession): Project;
  allowed(s: McpSession, scope: Scope): boolean;
  compile?(p: Project): { files: Record<string, string>; issues: Issue[] };
  parseHtml?(html: string): (HtmlTree | string)[];
  screenshot?(o: { page?: string; device?: string }): Promise<{ data: string; mimeType: string }>;
  undo?(): boolean;
  redo?(): boolean;
  onReady?(s: McpSession): void;
  name?: string;
  /** v1.1k-3: send a push through the published site (the studio holds its admin token). */
  /** v2.2b: drive the studio's view (workspace, page, selection, device, panels). */
  ui?: UiControl;
  /** v2.2b: host-only tools (studio versions, workflow test runs, downloads…). */
  extraTools?: ToolDef[];
  sendPush?(m: PushMessage): Promise<{ devices: number; sent: number; failed: number; removed: number; errors: string[] }>;
}

const str = (d: string, extra: Record<string, unknown> = {}) => ({ type: "string", description: d, ...extra });
const obj = (properties: Record<string, unknown>, required: string[] = [], description?: string) => ({ type: "object", properties, required, ...(description ? { description } : {}), additionalProperties: true });
const label = (n: Node) => String(n.props.text ?? n.props.label ?? n.props.title ?? n.props.heading ?? n.props.name ?? "").replace(/\s+/g, " ").slice(0, 60);
const HEX = /^#[0-9a-f]{3,8}$/i;

function tree(n: Node, depth: number): Record<string, unknown> {
  const t = label(n);
  return { id: n.id, type: n.type, ...(n.name ? { name: n.name } : {}), ...(t ? { text: t } : {}), ...(n.children?.length ? depth > 0 ? { children: n.children.map((c) => tree(c, depth - 1)) } : { childCount: n.children.length } : {}) };
}
function pageOf(p: Project, ref: unknown) {
  const r = String(ref ?? "");
  return p.pages.find((pg) => pg.id === r || pg.route === r || pg.name.toLowerCase() === r.toLowerCase());
}
function need(p: Project, id: unknown) {
  const v = findNode(p, String(id ?? ""));
  if (!v) throw new Error(`No layer with id "${String(id)}". Use get_page to see layer ids.`);
  return v;
}
/** A parent can be a layer id or a page (id, route or name) = that page's root. */
function parentId(p: Project, ref: unknown): string {
  const pg = pageOf(p, ref);
  if (pg) return pg.root.id;
  const v = need(p, ref);
  const def = coreRegistry.get(v.node.type);
  if (!def?.acceptsChildren) throw new Error(`${def?.label ?? v.node.type} layers can't hold other layers: pick a stack, section or other layout`);
  return v.node.id;
}
/** Text goes into whichever text-ish prop the layer type has. */
function textProp(type: string): string | null {
  const props = coreRegistry.get(type)?.props ?? {};
  return ["text", "label", "title", "heading"].find((k) => k in props) ?? null;
}
export function summary(p: Project) {
  const issues = validateProject(p);
  return {
    name: p.name, version: p.version,
    pages: p.pages.map((pg) => ({ id: pg.id, name: pg.name, route: pg.route, layers: countLayers(pg.root) })),
    components: (p.components ?? []).map((c) => ({ id: c.id, name: c.name })),
    collections: p.data.collections.map((c) => ({ id: c.id, name: c.name, fields: c.fields.map((f) => `${f.key}:${f.type}`), rows: c.seed?.length ?? 0 })),
    variables: p.logic.state.map((v) => ({ key: v.key, type: v.type })),
    actions: p.logic.actions.map((a) => ({ id: a.id, name: a.name, steps: a.steps.length })),
    integrations: p.integrations.map((c) => c.name ?? c.provider ?? c.id),
    theme: { colors: p.theme.colors, headingFont: p.theme.typography.headingFamily, bodyFont: p.theme.typography.fontFamily },
    issues: { errors: issues.filter((i) => i.level === "error").length, warnings: issues.filter((i) => i.level === "warning").length },
  };
}
const countLayers = (n: Node): number => 1 + (n.children ?? []).reduce((s, c) => s + countLayers(c), 0);

export function wrenServer(host: ProjectHost): ServerDef {
  const edit = (s: McpSession, labelText: string, fn: (p: Project) => Project) => host.edit(labelText, fn, s);
  const tools: ToolDef[] = [
    // ---------------- read ----------------
    { name: "get_project", title: "Project overview", scope: "read", annotations: { readOnlyHint: true },
      description: "Pages, components, data collections, variables, actions, integrations, theme colors + fonts and the issue count. Start here.",
      inputSchema: obj({}), run: async () => done("Project overview", summary(host.project())) },
    { name: "get_page", title: "Page layers", scope: "read", annotations: { readOnlyHint: true },
      description: "A page's layer tree: id, type, name and a text preview for every layer. Use the ids with update_layer, add_layer and friends.",
      inputSchema: obj({ page: str("Page id, route (/about) or name"), depth: { type: "integer", description: "How deep to go (default 6)" } }, ["page"]),
      run: async (a) => { const pg = pageOf(host.project(), a.page); if (!pg) return fail(`No page "${String(a.page)}"`); return done(`${pg.name} (${pg.route})`, { id: pg.id, name: pg.name, route: pg.route, root: tree(pg.root, Number(a.depth ?? 6)) }); } },
    { name: "get_layer", title: "One layer in full", scope: "read", annotations: { readOnlyHint: true },
      description: "Everything about one layer: props, style, breakpoint overrides, data bindings, effects, children ids.",
      inputSchema: obj({ id: str("Layer id") }, ["id"]),
      run: async (a) => { const v = need(host.project(), a.id); const { children, ...rest } = v.node; return done(`${coreRegistry.get(v.node.type)?.label ?? v.node.type} ${v.node.id}`, { ...rest, children: (children ?? []).map((c) => c.id), parent: v.parent?.id ?? null }); } },
    { name: "find_layers", title: "Find layers", scope: "read", annotations: { readOnlyHint: true },
      description: "Search layers across pages by text, name or type.",
      inputSchema: obj({ query: str("Words to look for in text or names"), type: str("Layer type, e.g. element.button") }),
      run: async (a) => {
        const p = host.project(); const q = String(a.query ?? "").toLowerCase(); const out: Record<string, unknown>[] = [];
        for (const pg of p.pages) { const st = [pg.root]; while (st.length) { const n = st.pop()!; if ((!a.type || n.type === a.type) && (!q || `${label(n)} ${n.name ?? ""}`.toLowerCase().includes(q))) out.push({ id: n.id, type: n.type, page: pg.route, text: label(n) }); st.push(...(n.children ?? [])); } }
        return done(`${out.length} layer${out.length === 1 ? "" : "s"}`, { layers: out.slice(0, 200) });
      } },
    { name: "list_blocks", title: "Layer types", scope: "read", annotations: { readOnlyHint: true },
      description: "Every layer type you can add (elements, layouts, blocks) with its props. Filter by category or a search word.",
      inputSchema: obj({ category: str("element, layout or block", { enum: ["element", "layout", "block"] }), search: str("Word to match") }),
      run: async (a) => {
        const q = String(a.search ?? "").toLowerCase();
        const defs = coreRegistry.all().filter((d) => !d.hidden && (!a.category || d.category === a.category) && (!q || `${d.type} ${d.label} ${d.description}`.toLowerCase().includes(q)));
        return done(`${defs.length} layer types`, { types: defs.map((d) => ({ type: d.type, label: d.label, category: d.category, description: d.description, holdsLayers: !!d.acceptsChildren, props: Object.fromEntries(Object.entries(d.props).map(([k, s]) => [k, `${s.type}${s.options ? `(${s.options.join("|")})` : ""}`])) })) });
      } },
    { name: "list_sections", title: "Section presets", scope: "read", annotations: { readOnlyHint: true },
      description: "Ready-made sections (heroes, features, pricing, testimonials, footers…) for add_section.",
      inputSchema: obj({}), run: async () => done(`${SECTIONS.length} sections`, { sections: SECTIONS.map((x) => ({ id: x.id, name: x.name, category: x.category, description: x.description })) }) },
    { name: "get_data", title: "Collections + rows", scope: "read", annotations: { readOnlyHint: true },
      description: "Data collections with their fields; pass a collection to get its rows too.",
      inputSchema: obj({ collection: str("Collection id or name"), limit: { type: "integer" } }),
      run: async (a) => {
        const p = host.project();
        const c = p.data.collections.find((x) => x.id === a.collection || x.name.toLowerCase() === String(a.collection ?? "").toLowerCase());
        if (a.collection && !c) return fail(`No collection "${String(a.collection)}"`);
        if (c) return done(`${c.name}: ${c.seed?.length ?? 0} rows`, { id: c.id, name: c.name, fields: c.fields, rows: (c.seed ?? []).slice(0, Number(a.limit ?? 50)) });
        return done(`${p.data.collections.length} collections`, { collections: p.data.collections.map((x) => ({ id: x.id, name: x.name, fields: x.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })), rows: x.seed?.length ?? 0 })) });
      } },
    { name: "get_logic", title: "Variables, actions + triggers", scope: "read", annotations: { readOnlyHint: true },
      description: "App variables, actions with their steps, and page triggers.",
      inputSchema: obj({}),
      run: async () => { const p = host.project(); return done("Logic", { variables: p.logic.state, actions: p.logic.actions, triggers: p.pages.flatMap((pg) => (pg.triggers ?? []).map((t) => ({ page: pg.route, ...t }))) }); } },
    { name: "check_project", title: "Check for issues", scope: "read", annotations: { readOnlyHint: true },
      description: "Validate the project: errors (would break the export) and warnings, each with a path. Run it after a batch of edits.",
      inputSchema: obj({}),
      run: async () => { const is = validateProject(host.project()); return done(is.length ? `${is.filter((i) => i.level === "error").length} errors, ${is.filter((i) => i.level === "warning").length} warnings` : "No issues", { issues: is.slice(0, 200) }); } },
    // ---------------- edit ----------------
    { name: "add_page", title: "Add a page", scope: "edit", annotations: { idempotentHint: false },
      description: "Add a page. Routes start with / (blank = made from the name).",
      inputSchema: obj({ name: str("Page name"), route: str("Route, e.g. /pricing") }, ["name"]),
      run: async (a, ctx) => {
        const name = String(a.name).trim() || "Page";
        const route = String(a.route ?? "").trim() || `/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
        if (!route.startsWith("/")) return fail("Routes start with /");
        if (host.project().pages.some((pg) => pg.route === route)) return fail(`A page already uses ${route}`);
        const p = edit(ctx.session, `Add page ${name}`, (q) => addPage(q, name, route));
        const pg = p.pages.find((x) => x.route === route)!;
        return done(`Added ${name} at ${route}`, { id: pg.id, route, root: pg.root.id });
      } },
    { name: "update_page", title: "Rename a page or set its SEO", scope: "edit",
      description: "Change a page's name, route, title or description.",
      inputSchema: obj({ page: str("Page id, route or name"), name: str("New name"), route: str("New route"), title: str("SEO title"), description: str("SEO description") }, ["page"]),
      run: async (a, ctx) => {
        const pg = pageOf(host.project(), a.page); if (!pg) return fail(`No page "${String(a.page)}"`);
        if (a.route !== undefined && (!String(a.route).startsWith("/") || host.project().pages.some((x) => x.route === a.route && x.id !== pg.id))) return fail("That route is taken or doesn't start with /");
        edit(ctx.session, `Update page ${pg.name}`, (q) => {
          let r = { ...q, pages: q.pages.map((x) => (x.id === pg.id ? { ...x, ...(a.name ? { name: String(a.name) } : {}), ...(a.route ? { route: String(a.route) } : {}) } : x)) };
          if (a.title !== undefined || a.description !== undefined) r = updatePageMeta(r, pg.id, { ...(a.title !== undefined ? { title: String(a.title) } : {}), ...(a.description !== undefined ? { description: String(a.description) } : {}) });
          return r;
        });
        return done(`Updated ${pg.name}`);
      } },
    { name: "remove_page", title: "Remove a page", scope: "edit", annotations: { destructiveHint: true },
      description: "Delete a page and everything on it. Asks you to confirm (or pass confirm: true).",
      inputSchema: obj({ page: str("Page id, route or name"), confirm: { type: "boolean" } }, ["page"]),
      run: async (a, ctx) => {
        const p = host.project(); const pg = pageOf(p, a.page); if (!pg) return fail(`No page "${String(a.page)}"`);
        if (p.pages.length === 1) return fail("A project needs at least one page");
        if (a.confirm !== true) {
          if (!ctx.canElicit) return fail(`Removing ${pg.name} deletes everything on it: call again with confirm: true`);
          const r = await ctx.elicit(`Remove the page "${pg.name}" (${pg.route}) and everything on it?`, { type: "object", properties: { confirm: { type: "boolean", title: "Yes, remove it" } }, required: ["confirm"] });
          if (r.action !== "accept" || r.content?.confirm !== true) return done(`Kept ${pg.name}`);
        }
        edit(ctx.session, `Remove page ${pg.name}`, (q) => removePage(q, pg.id));
        return done(`Removed ${pg.name}`);
      } },
    { name: "add_layer", title: "Add a layer", scope: "edit",
      description: "Add one layer (see list_blocks for types) inside a parent layer or at the top of a page. Optional props, style tokens (e.g. {\"padding\": \"space.5\", \"background\": \"color.surface\"}) and text.",
      inputSchema: obj({ parent: str("Parent layer id, or a page id / route to add at the top level"), type: str("Layer type, e.g. element.heading"), index: { type: "integer", description: "Position among the parent's children (default: last)" }, text: str("Text or label"), props: { type: "object" }, style: { type: "object" } }, ["parent", "type"]),
      run: async (a, ctx) => {
        const type = String(a.type);
        const def = coreRegistry.get(type);
        if (!def || def.hidden) return fail(`Unknown layer type "${type}" (see list_blocks)`);
        const p0 = host.project();
        const par = parentId(p0, a.parent);
        const tp = textProp(type);
        const node = createNode(type, { props: { ...coreRegistry.defaultsFor(type), ...((a.props ?? {}) as Record<string, unknown>), ...(a.text !== undefined && tp ? { [tp]: String(a.text) } : {}) }, ...(a.style ? { style: a.style as StyleTokens } : {}) });
        edit(ctx.session, `Add ${def.label}`, (q) => insertNode(q, par, node, a.index === undefined ? undefined : Number(a.index)));
        return done(`Added ${def.label} ${node.id}`, { id: node.id, parent: par });
      } },
    { name: "add_section", title: "Add a ready-made section", scope: "edit",
      description: "Add a designed section (see list_sections) to a page, then adjust it with update_layer.",
      inputSchema: obj({ page: str("Page id, route or name"), section: str("Section id from list_sections"), index: { type: "integer" } }, ["page", "section"]),
      run: async (a, ctx) => {
        const p = host.project(); const pg = pageOf(p, a.page); if (!pg) return fail(`No page "${String(a.page)}"`);
        const s = SECTIONS.find((x) => x.id === a.section); if (!s) return fail(`No section "${String(a.section)}" (see list_sections)`);
        const node = s.build({ brand: p.name, routes: p.pages.filter((x) => !x.collection).map((x) => ({ label: x.name, to: x.route })) });
        edit(ctx.session, `Add ${s.name}`, (q) => insertNode(q, pg.root.id, node, a.index === undefined ? undefined : Number(a.index)));
        return done(`Added ${s.name} ${node.id}`, { id: node.id, root: tree(node, 3) });
      } },
    { name: "insert_html", title: "Paste HTML or SVG as layers", scope: "edit",
      description: "Turn HTML or SVG into editable layers (scripts and inline event handlers are dropped).",
      inputSchema: obj({ parent: str("Parent layer id or page"), html: str("HTML or SVG markup") }, ["parent", "html"]),
      run: async (a, ctx) => {
        if (!host.parseHtml) return fail("HTML import needs the studio (this server can't parse HTML)");
        const { htmlTreeToNodes } = await import("../../core/src/html.ts");
        const par = parentId(host.project(), a.parent);
        const res = htmlTreeToNodes(host.parseHtml(String(a.html)), (type, props, children) => createNode(type, { props, ...(children ? { children } : {}) }));
        edit(ctx.session, "Paste HTML", (q) => res.nodes.reduce((acc, n) => insertNode(acc, par, n), q));
        return done(`Added ${res.nodes.length} layer${res.nodes.length === 1 ? "" : "s"}`, { ids: res.nodes.map((n) => n.id), skipped: res.skipped });
      } },
    { name: "update_layer", title: "Change a layer", scope: "edit",
      description: "Change a layer's text, props, style (desktop, or one breakpoint: tablet / phone / a custom id), name or data bindings. Style values: tokens (space.4, color.primary, radius.lg) or plain values (24, \"50%\", \"fluid(16,40)\").",
      inputSchema: obj({ id: str("Layer id"), text: str("New text or label"), props: { type: "object" }, style: { type: "object" }, breakpoint: str("tablet, phone or a custom breakpoint id (default: desktop)"), name: str("Layer name"), bind: { type: "object", description: "prop → binding, e.g. {\"text\": \"state.count\"} or a formula \"=concat('Hi ', state.name)\"; null removes" } }, ["id"]),
      run: async (a, ctx) => {
        const v = need(host.project(), a.id);
        const id = v.node.id;
        const tp = textProp(v.node.type);
        if (a.text !== undefined && !tp) return fail(`${v.node.type} has no text`);
        edit(ctx.session, `Edit ${coreRegistry.get(v.node.type)?.label ?? "layer"}`, (q) => {
          let r = q;
          const props = { ...((a.props ?? {}) as Record<string, unknown>), ...(a.text !== undefined && tp ? { [tp]: String(a.text) } : {}) };
          if (Object.keys(props).length) r = updateProps(r, id, props);
          if (a.style) r = a.breakpoint && a.breakpoint !== "desktop" ? setBreakpointStyle(r, id, String(a.breakpoint), a.style as StyleTokens) : updateStyle(r, id, a.style as StyleTokens);
          if (a.name !== undefined) r = renameNode(r, id, String(a.name));
          for (const [k, b] of Object.entries((a.bind ?? {}) as Record<string, unknown>)) r = setBinding(r, id, k, b === null ? null : String(b));
          return r;
        });
        return done(`Updated ${id}`);
      } },
    { name: "move_layer", title: "Move a layer", scope: "edit",
      description: "Move a layer into another parent (layer id or page) and/or to another position.",
      inputSchema: obj({ id: str("Layer id"), parent: str("New parent layer id or page"), index: { type: "integer" } }, ["id", "parent"]),
      run: async (a, ctx) => { const p = host.project(); need(p, a.id); const par = parentId(p, a.parent); edit(ctx.session, "Move layer", (q) => moveNode(q, String(a.id), par, a.index === undefined ? undefined : Number(a.index))); return done(`Moved ${String(a.id)}`); } },
    { name: "duplicate_layer", title: "Duplicate a layer", scope: "edit",
      description: "Copy a layer (with everything inside it) right after itself.",
      inputSchema: obj({ id: str("Layer id") }, ["id"]),
      run: async (a, ctx) => {
        const v = need(host.project(), a.id);
        const before = new Set((v.parent?.children ?? []).map((c) => c.id));
        const p = edit(ctx.session, "Duplicate layer", (q) => duplicateNode(q, v.node.id));
        const copy = (findNode(p, v.parent?.id ?? "")?.node.children ?? []).find((c) => !before.has(c.id));
        return done(`Duplicated ${v.node.id}`, { id: copy?.id ?? null });
      } },
    { name: "remove_layer", title: "Remove a layer", scope: "edit", annotations: { destructiveHint: true },
      description: "Delete a layer and everything inside it (undo-able in the studio).",
      inputSchema: obj({ id: str("Layer id") }, ["id"]),
      run: async (a, ctx) => {
        const p = host.project(); const v = need(p, a.id);
        if (p.pages.some((pg) => pg.root.id === v.node.id)) return fail("That's a page's root: use remove_page");
        edit(ctx.session, `Remove ${coreRegistry.get(v.node.type)?.label ?? "layer"}`, (q) => removeNode(q, v.node.id));
        return done(`Removed ${v.node.id}`);
      } },
    { name: "set_theme", title: "Colors, fonts + corners", scope: "edit",
      description: "Set theme colors (hex), heading/body fonts (CSS font stacks or Google font names) and corner style.",
      inputSchema: obj({ colors: { type: "object", description: "Any of primary, onPrimary, secondary, accent, background, surface, text, muted, border" }, headingFont: str("e.g. 'Playfair Display', Georgia, serif"), bodyFont: str("e.g. Inter, system-ui, sans-serif"), corners: str("sharp, soft or round", { enum: ["sharp", "soft", "round"] }) }),
      run: async (a, ctx) => {
        const colors = (a.colors ?? {}) as Record<string, unknown>;
        const keys = Object.keys(host.project().theme.colors);
        for (const [k, v] of Object.entries(colors)) { if (!keys.includes(k)) return fail(`Unknown color "${k}" (use ${keys.join(", ")})`); if (!HEX.test(String(v))) return fail(`${k} must be a hex color like #1C1E26`); }
        const font = (f: unknown) => (String(f).includes(",") ? String(f) : `'${String(f).replace(/'/g, "")}', system-ui, sans-serif`);
        edit(ctx.session, "Theme", (q) => {
          let r: Project = { ...q, theme: { ...q.theme, colors: { ...q.theme.colors, ...(colors as Partial<Theme["colors"]>) } } };
          if (a.headingFont) r = setThemeFont(r, "heading", font(a.headingFont));
          if (a.bodyFont) r = setThemeFont(r, "body", font(a.bodyFont));
          if (a.corners) r = { ...r, theme: { ...r.theme, radius: a.corners === "sharp" ? { none: 0, sm: 2, md: 4, lg: 6, full: 9999 } : a.corners === "round" ? { none: 0, sm: 8, md: 14, lg: 28, full: 9999 } : { none: 0, sm: 4, md: 8, lg: 16, full: 9999 } } };
          return { ...r, version: r.version + 1 };
        });
        return done("Theme updated");
      } },
    { name: "set_app_navigation", title: "App navigation (tabs, side menu, sheets)", scope: "edit",
      description: "How the iOS + Android apps move between screens: style stack | tabs (bottom tab bar, up to 5, each tab keeps its history) | drawer (side menu). Optional items (routes with label + icon), title bars, hiding the website navbar in the apps, and pages that open as a sheet or full screen.",
      inputSchema: obj({
        style: str("stack, tabs or drawer"),
        items: { type: "array", description: "Main screens in order; omit to fill from the site's main pages", items: obj({ route: str("Page route, e.g. /work"), label: str("Tab label"), icon: str(`One of: ${Object.keys(NAV_ICONS).join(", ")}`), members: { type: "boolean", description: "Only signed-in members see it" } }, ["route"]) },
        header: { type: "boolean", description: "Native title bars with Back" },
        hideSiteNav: { type: "boolean", description: "Hide the website navbar + footer in the apps (default true)" },
        present: { type: "object", description: "route → push | sheet | full" },
      }),
      run: async (a, ctx) => {
        const style = a.style === undefined ? undefined : String(a.style);
        if (style && !["stack", "tabs", "drawer"].includes(style)) return fail("style must be stack, tabs or drawer");
        const q0 = host.project();
        const items = Array.isArray(a.items) ? (a.items as Record<string, unknown>[]) : null;
        if (items) for (const it of items) {
          if (!q0.pages.some((pg) => pg.route === String(it.route))) return fail(`No page at ${String(it.route)}`);
          if (it.icon !== undefined && !NAV_ICONS[String(it.icon)]) return fail(`Unknown icon "${String(it.icon)}"`);
        }
        if (items && (style ?? appNavOf(q0).style) === "tabs" && items.length > 5) return fail("Tab bars hold up to 5 screens: use drawer for more");
        const present = (a.present ?? {}) as Record<string, unknown>;
        for (const [r, h] of Object.entries(present)) { if (!q0.pages.some((pg) => pg.route === r)) return fail(`No page at ${r}`); if (!["push", "sheet", "full"].includes(String(h))) return fail(`${r}: use push, sheet or full`); }
        edit(ctx.session, "App navigation", (q) => {
          let r = style ? setAppNavStyle(q, style as "stack" | "tabs" | "drawer") : q;
          if (items) {
            const cur = appNavOf(r);
            r = { ...r, appNav: { ...cur, items: items.map((it, i) => { const pg = q.pages.find((x) => x.route === String(it.route))!; return { id: `nav_${pg.id}_${i}`, pageId: pg.id, label: String(it.label ?? pg.name), icon: String(it.icon ?? cur.items.find((c) => c.pageId === pg.id)?.icon ?? "layout-grid"), ...(it.members ? { members: true } : {}) }; }) } };
          }
          const patch: { header?: boolean; hideSiteNav?: boolean } = {};
          if (typeof a.header === "boolean") patch.header = a.header;
          if (typeof a.hideSiteNav === "boolean") patch.hideSiteNav = a.hideSiteNav;
          r = updateAppNav(r, patch);
          for (const [route, h] of Object.entries(present)) r = setPagePresent(r, q.pages.find((x) => x.route === route)!.id, String(h) as "push" | "sheet" | "full");
          return { ...r, version: r.version + 1 };
        });
        const n = appNavOf(host.project());
        return done(n.style === "stack" ? "App uses one screen at a time" : `App ${n.style === "tabs" ? "tab bar" : "side menu"}: ${n.items.map((i) => i.label).join(", ")}`);
      } },
    { name: "set_push_settings", title: "Push notifications (settings + topics)", scope: "edit",
      description: "Push notifications from the app's server (Expo, APNs, FCM, Web Push): enabled, askAt (step = only when an Enable push step runs | launch = phones ask on first open), web (Web Push on the website), topics to add [{label, auto}] (auto = every device joins), orders {enabled, title, body} for paid-order pushes ({order}, {total}, {name}).",
      inputSchema: obj({
        enabled: { type: "boolean" }, askAt: str("step or launch"), web: { type: "boolean" },
        topics: { type: "array", items: obj({ label: str("Topic name, e.g. Deals"), auto: { type: "boolean" } }, ["label"]) },
        orders: obj({ enabled: { type: "boolean" }, title: str("Title"), body: str("Text") }),
      }),
      run: async (a, ctx) => {
        if (a.askAt !== undefined && !["step", "launch"].includes(String(a.askAt))) return fail("askAt must be step or launch");
        const topics = Array.isArray(a.topics) ? (a.topics as Record<string, unknown>[]) : [];
        if (topics.some((t) => !String(t.label ?? "").trim())) return fail("Every topic needs a label");
        const o = (a.orders ?? {}) as Record<string, unknown>;
        edit(ctx.session, "Push notifications", (q) => {
          const patch: Record<string, unknown> = {};
          if (typeof a.enabled === "boolean") patch.enabled = a.enabled;
          if (a.askAt !== undefined) patch.askAt = String(a.askAt);
          if (typeof a.web === "boolean") patch.web = a.web;
          if (a.orders) patch.orders = { ...pushOf(q).orders, ...(typeof o.enabled === "boolean" ? { enabled: o.enabled } : {}), ...(o.title !== undefined ? { title: String(o.title) } : {}), ...(o.body !== undefined ? { body: String(o.body) } : {}) };
          let r = setPush(q, patch);
          for (const t of topics) {
            const have = pushOf(r).topics.find((x) => x.label.toLowerCase() === String(t.label).trim().toLowerCase());
            r = have ? updatePushTopic(r, have.id, { auto: !!t.auto }) : addPushTopic(r, String(t.label), !!t.auto);
          }
          return { ...r, version: r.version + 1 };
        });
        const n = host.project(), pc = pushOf(n);
        return done(pushOn(n) ? `Push on (phones ask ${pc.askAt === "launch" ? "on first open" : "with a step"}${pc.web ? ", website too" : ""}). Topics: ${pc.topics.map((t) => `${t.id}${t.auto ? " (auto)" : ""}`).join(", ") || "none"}` : "Push is off", { push: pc });
      } },
    { name: "set_app_identity", title: "App icon, launch screen + store listing", scope: "edit",
      description: "For the iOS + Android apps: icon (asset ref like asset:<id> or an image URL; square, 1024 is best), iconBg (#RRGGBB behind it), iconPad (0-30 %), splash {image, background, dark, size (pt)}, name (home-screen name), version (1.2.3), build (whole number, raise for every store upload), bundleId (com.you.app).",
      inputSchema: obj({ icon: str("Asset ref or URL"), iconBg: str("#RRGGBB"), iconPad: { type: "number" }, splash: obj({ image: str("Asset ref or URL"), background: str("#RRGGBB"), dark: str("#RRGGBB"), size: { type: "number" } }), name: str("Home-screen name"), version: str("e.g. 1.2.0"), build: { type: "number" }, bundleId: str("e.g. com.you.app") }),
      run: async (a, ctx) => {
        const colors = [a.iconBg, (a.splash as Record<string, unknown> | undefined)?.background, (a.splash as Record<string, unknown> | undefined)?.dark].filter((x) => x !== undefined);
        if (colors.some((c) => !/^#[0-9a-fA-F]{6}$/.test(String(c)))) return fail("Colours are #RRGGBB");
        if (a.version !== undefined && versionProblem(String(a.version))) return fail(versionProblem(String(a.version))!);
        if (a.bundleId !== undefined && bundleIdProblem(String(a.bundleId))) return fail(bundleIdProblem(String(a.bundleId))!);
        if (a.build !== undefined && !(Number(a.build) >= 1)) return fail("build is a whole number from 1");
        const sp = (a.splash ?? {}) as Record<string, unknown>;
        edit(ctx.session, "App icon + store listing", (q) => {
          const r = setApp(q, {
            ...(a.icon !== undefined ? { icon: String(a.icon) || undefined } : {}), ...(a.iconBg !== undefined ? { iconBg: String(a.iconBg).toUpperCase() } : {}),
            ...(a.iconPad !== undefined ? { iconPad: Math.max(0, Math.min(30, Number(a.iconPad))) } : {}), ...(a.name !== undefined ? { name: String(a.name) || undefined } : {}),
            ...(a.version !== undefined ? { version: String(a.version) } : {}), ...(a.build !== undefined ? { build: Math.floor(Number(a.build)) } : {}), ...(a.bundleId !== undefined ? { bundleId: String(a.bundleId) || undefined } : {}),
            splash: { ...(sp.image !== undefined ? { image: String(sp.image) || undefined } : {}), ...(sp.background !== undefined ? { background: String(sp.background).toUpperCase() } : {}), ...(sp.dark !== undefined ? { dark: String(sp.dark).toUpperCase() } : {}), ...(sp.size !== undefined ? { size: Math.max(80, Math.min(320, Number(sp.size))) } : {}) },
          });
          return { ...r, version: r.version + 1 };
        });
        const q = host.project(), ap = appOf(q);
        return done(`${ap.name || q.name} ${ap.version} (build ${ap.build}), ${bundleIdFor(q)}`, { app: ap });
      } },
    { name: "send_push", title: "Send a push notification", scope: "export",
      description: "Send a push now through the published site's server: title, body?, url? (a page like /offers or an https link), topic? (a topic id; omit for everyone who said yes). Needs push on and the site published.",
      inputSchema: obj({ title: str("Title (under 120 characters)"), body: str("Message"), url: str("Page or https link to open"), topic: str("Topic id") }, ["title"]),
      run: async (a) => {
        const q = host.project();
        if (!pushOn(q)) return fail("Push is off: turn it on first (set_push_settings)");
        const m: PushMessage = { title: String(a.title ?? "").trim(), ...(a.body ? { body: String(a.body) } : {}), ...(a.url ? { url: String(a.url) } : {}), ...(a.topic ? { topic: String(a.topic) } : {}) };
        const bad = pushMessageProblem(m);
        if (bad) return fail(bad);
        if (m.topic && !pushOf(q).topics.some((t) => t.id === m.topic)) return fail(`No topic "${m.topic}" (topics: ${pushOf(q).topics.map((t) => t.id).join(", ") || "none"})`);
        if (!host.sendPush) return fail("Sending needs the Wren studio (open the project there)");
        try {
          const r = await host.sendPush(m);
          return done(r.devices ? `Sent to ${r.sent} of ${r.devices} device${r.devices === 1 ? "" : "s"}${r.errors.length ? ` (${r.errors[0]})` : ""}` : "Nobody has turned on notifications yet", r);
        } catch (e) { return fail((e as Error).message); }
      } },
    { name: "add_collection", title: "Add a data collection", scope: "edit",
      description: "Add a CMS collection with fields (text, longText, number, currency, boolean, image, date, email, url, richText, option…) and optional rows.",
      inputSchema: obj({ name: str("Collection name, e.g. Products"), fields: { type: "array", items: obj({ label: str("Field label"), type: str("Field type") }, ["label"]) }, rows: { type: "array", items: { type: "object" } } }, ["name", "fields"]),
      run: async (a, ctx) => {
        let id = ""; const keys: string[] = [];
        edit(ctx.session, `Add collection ${String(a.name)}`, (q) => {
          const c = addCollection(q, String(a.name)); id = c.id; let r = c.project;
          for (const f of a.fields as { label: string; type?: string }[]) { const x = addField(r, id, f.label, (f.type ?? "text") as FieldType); keys.push(x.key); r = x.project; }
          for (const row of (a.rows ?? []) as Record<string, unknown>[]) r = addRecord(r, id, row);
          return r;
        });
        return done(`Added ${String(a.name)}`, { id, fieldKeys: keys });
      } },
    { name: "add_rows", title: "Add rows to a collection", scope: "edit",
      description: "Add rows (objects keyed by field key, see get_data).",
      inputSchema: obj({ collection: str("Collection id or name"), rows: { type: "array", items: { type: "object" } } }, ["collection", "rows"]),
      run: async (a, ctx) => {
        const c = host.project().data.collections.find((x) => x.id === a.collection || x.name.toLowerCase() === String(a.collection).toLowerCase());
        if (!c) return fail(`No collection "${String(a.collection)}"`);
        const rows = a.rows as Record<string, unknown>[];
        edit(ctx.session, `Add ${rows.length} rows to ${c.name}`, (q) => rows.reduce((r, row) => addRecord(r, c.id, row), q));
        return done(`Added ${rows.length} rows to ${c.name}`);
      } },
    { name: "add_variable", title: "Add an app variable", scope: "edit",
      description: "Add a variable (string, number, boolean, list or object) with an optional starting value.",
      inputSchema: obj({ name: str("Variable name"), type: str("string, number, boolean, list or object", { enum: ["string", "number", "boolean", "list", "object"] }), initial: { description: "Starting value" } }, ["name", "type"]),
      run: async (a, ctx) => {
        let key = "";
        edit(ctx.session, `Add variable ${String(a.name)}`, (q) => { const v = addStateVar(q, String(a.name), a.type as StateType); key = v.key; return a.initial !== undefined ? updateStateVar(v.project, v.key, { initial: a.initial }) : v.project; });
        return done(`Added variable ${key}`, { key });
      } },
    { name: "add_action", title: "Add an action", scope: "edit",
      description: "Add an action from steps (kinds: navigate, openUrl, showToast, setState, increment, toggleState, apiRequest, if, wait, repeat, openModal, addItem, removeItem, …). Wire it to a button with update_layer props {\"onClick\": \"<action id>\"}. Run check_project after.",
      inputSchema: obj({ name: str("Action name"), steps: { type: "array", items: obj({ kind: str("Step kind") }, ["kind"]) } }, ["name", "steps"]),
      run: async (a, ctx) => {
        let id = "";
        edit(ctx.session, `Add action ${String(a.name)}`, (q) => { const r = addAction(q, String(a.name), a.steps as Step[]); id = r.id; return r.project; });
        return done(`Added action ${id}`, { id });
      } },
    { name: "update_action", title: "Change an action", scope: "edit",
      description: "Rename an action or replace its steps.",
      inputSchema: obj({ id: str("Action id"), name: str("New name"), steps: { type: "array", items: { type: "object" } } }, ["id"]),
      run: async (a, ctx) => {
        if (!host.project().logic.actions.some((x) => x.id === a.id)) return fail(`No action "${String(a.id)}"`);
        edit(ctx.session, "Edit action", (q) => updateAction(q, String(a.id), { ...(a.name ? { name: String(a.name) } : {}), ...(a.steps ? { steps: a.steps as Step[] } : {}) }));
        return done(`Updated ${String(a.id)}`);
      } },
    { name: "add_trigger", title: "Run an action on a page event", scope: "edit",
      description: "Run an action when a page loads, on a timer (ms), at a scroll depth, or when a formula's value changes (watch).",
      inputSchema: obj({ page: str("Page id, route or name"), kind: str("load, timer, scroll or change", { enum: ["load", "timer", "scroll", "change"] }), action: str("Action id"), ms: { type: "integer" }, watch: str("Formula to watch (change)") }, ["page", "kind", "action"]),
      run: async (a, ctx) => {
        const pg = pageOf(host.project(), a.page); if (!pg) return fail(`No page "${String(a.page)}"`);
        let id = "";
        edit(ctx.session, "Add trigger", (q) => { const r = addTrigger(q, pg.id, { kind: a.kind as "load", action: String(a.action), ...(a.ms !== undefined ? { ms: Number(a.ms) } : {}), ...(a.watch ? { watch: String(a.watch) } : {}) }); id = r.id; return r.project; });
        return done(`Added ${String(a.kind)} trigger`, { id });
      } },
    // ---------------- export ----------------
    { name: "export_code", title: "Export React code", scope: "export", annotations: { readOnlyHint: true },
      description: "Compile the project to a React + TypeScript app. Without `files` you get the file list; with `files` (paths) their contents.",
      inputSchema: obj({ files: { type: "array", items: { type: "string" } } }),
      run: async (a, ctx) => {
        if (!host.compile) return fail("Export isn't available here");
        ctx.progress(0, 2, "Compiling");
        await new Promise((r) => setTimeout(r, 0));
        if (ctx.signal.aborted) throw new Error("Cancelled");
        const { files, issues } = host.compile(host.project());
        ctx.progress(1, 2, "Packing files");
        await new Promise((r) => setTimeout(r, 0));
        if (ctx.signal.aborted) throw new Error("Cancelled");
        const want = (a.files ?? []) as string[];
        const out = want.length
          ? { files: want.map((f) => ({ path: f, content: files[f] === undefined ? null : files[f]!.length > 40_000 ? `${files[f]!.slice(0, 40_000)}\n/* …truncated */` : files[f] })) }
          : { files: Object.keys(files).sort().map((f) => ({ path: f, bytes: files[f]!.length })), errors: issues.filter((i) => i.level === "error").length };
        ctx.progress(2, 2, "Done");
        return done(want.length ? `${want.length} file(s)` : `${Object.keys(files).length} files`, out);
      } },
  ];
  // v2.2b: everything else in Wren (every core operation, any path in the project, exact type shapes, the studio view).
  tools.push(...powerTools(() => host.project(), edit, host.ui), ...(host.extraTools ?? []));
  // Host-specific tools
  if (host.undo && host.redo) tools.push(
    { name: "undo", title: "Undo", scope: "edit", description: "Undo the last change in the studio (yours or an agent's).", inputSchema: obj({}), run: async () => (host.undo!() ? done("Undone") : fail("Nothing to undo")) },
    { name: "redo", title: "Redo", scope: "edit", description: "Redo the last undone change.", inputSchema: obj({}), run: async () => (host.redo!() ? done("Redone") : fail("Nothing to redo")) },
  );
  if (host.screenshot) tools.push({ name: "preview_screenshot", title: "Screenshot a page", scope: "read", annotations: { readOnlyHint: true },
    description: "A PNG of a page as visitors see it, on desktop, tablet or phone.",
    inputSchema: obj({ page: str("Page id, route or name"), device: str("desktop, tablet or phone", { enum: ["desktop", "tablet", "phone"] }) }),
    run: async (a) => { const img = await host.screenshot!({ ...(a.page ? { page: String(a.page) } : {}), ...(a.device ? { device: String(a.device) } : {}) }); return { content: [{ type: "image", data: img.data, mimeType: img.mimeType }, text("Screenshot of the page")] }; } });
  // Sampling: the client's own model writes copy straight into a layer.
  const sampling: ToolDef = { name: "write_copy", title: "Write copy with your model", scope: "edit",
    description: "Ask your AI client's model to write text for a layer (heading, paragraph, button) from a short brief, and put it in.",
    inputSchema: obj({ id: str("Layer id"), brief: str("What the text should say, tone, length") }, ["id", "brief"]),
    run: async (a, ctx) => {
      const v = need(host.project(), a.id); const tp = textProp(v.node.type);
      if (!tp) return fail(`${v.node.type} has no text`);
      const r = await ctx.sample([{ role: "user", content: { type: "text", text: `Write the ${coreRegistry.get(v.node.type)?.label ?? "text"} for a website: ${String(a.brief)}. Reply with the text only, no quotes.` } }], { maxTokens: 300 });
      const t = r.text.trim().replace(/^["']|["']$/g, "");
      edit(ctx.session, "Write copy", (q) => updateProps(q, v.node.id, { [tp]: t }));
      return done(`Wrote: ${t.slice(0, 80)}`, { text: t });
    } };

  const pageIds = (value: string) => host.project().pages.flatMap((pg) => [pg.id, pg.route]).filter((x) => x.toLowerCase().startsWith(value.toLowerCase()));
  const resources: ResourceDef[] = [
    { uri: "wren://project", name: "project", title: "Project overview", mimeType: "application/json", read: async () => JSON.stringify(summary(host.project()), null, 2) },
    { uri: "wren://project/tree", name: "project-tree", title: "The full Project Tree", description: "Everything: pages, layers, styles, data, logic (big)", mimeType: "application/json", read: async () => JSON.stringify(host.project()) },
    { uri: "wren://issues", name: "issues", title: "Issues", mimeType: "application/json", read: async () => JSON.stringify(validateProject(host.project()), null, 2) },
  ];
  const templates: TemplateDef[] = [
    { uriTemplate: "wren://pages/{page}", name: "page", title: "A page's layers", mimeType: "application/json",
      match: (u) => { const m = /^wren:\/\/pages\/(.+)$/.exec(u); return m ? { page: decodeURIComponent(m[1]!) } : null; },
      read: async ({ page }) => { const pg = pageOf(host.project(), page); if (!pg) throw new Error(`No page ${page}`); return JSON.stringify(tree(pg.root, 12), null, 2); },
      complete: (arg, value) => (arg === "page" ? pageIds(value) : []) },
    { uriTemplate: "wren://export/{+path}", name: "export-file", title: "An exported file", mimeType: "text/plain", scope: "export",
      match: (u) => { const m = /^wren:\/\/export\/(.+)$/.exec(u); return m ? { path: m[1]! } : null; },
      read: async ({ path }) => { const f = host.compile?.(host.project()).files[path!]; if (f === undefined) throw new Error(`No exported file ${path}`); return f; },
      complete: (arg, value) => (arg === "path" && host.compile ? Object.keys(host.compile(host.project()).files).filter((f) => f.startsWith(value)) : []) },
  ];
  const prompts: PromptDef[] = [
    { name: "build_page", title: "Build a page", description: "Plan and build a full page with Wren's tools.",
      arguments: [{ name: "goal", description: "What the page is for", required: true }, { name: "style", description: "Look + feel" }],
      get: async ({ goal, style }) => ({ messages: [{ role: "user", content: { type: "text", text: `Build a page in my Wren project for: ${goal}.${style ? ` Style: ${style}.` : ""}\n\n1. get_project, then list_sections.\n2. add_page (or use an existing page), then add_section for each part, in order.\n3. update_layer to rewrite the copy for this goal; use theme tokens (color.primary, space.6) for styles.\n4. Check phone layouts: update_layer with breakpoint "phone" where needed.\n5. check_project and fix every error.` } }] }),
      complete: () => [] },
    { name: "polish_responsive", title: "Polish phone + tablet", description: "Walk a page's layers and fix the phone + tablet layouts.",
      arguments: [{ name: "page", description: "Page id or route", required: true }],
      get: async ({ page }) => ({ messages: [{ role: "user", content: { type: "text", text: `Make ${page} look great on phones and tablets. Read it with get_page, then use update_layer with breakpoint "phone" / "tablet": stack rows vertically, shrink big text (fluid values like "fluid(32,64)" work), reduce padding, hide decorative layers. Finish with check_project.` } }] }),
      complete: (arg, value) => (arg === "page" ? pageIds(value) : []) },
    { name: "fix_issues", title: "Fix every issue", description: "Go through the project's issues and fix them.",
      get: async () => { const is = validateProject(host.project()); return { messages: [{ role: "user", content: { type: "text", text: is.length ? `Fix these Wren issues one by one with the edit tools, then run check_project again:\n${is.map((i) => `- [${i.level}] ${i.path}: ${i.message}`).join("\n")}` : "The project has no issues. Suggest three improvements instead." } }] }; } },
  ];
  return {
    info: { name: "wren", title: `Wren${host.name ? ` · ${host.name}` : ""}`, version: "1.0.0" },
    instructions: "Wren builds websites + apps from a Project Tree: pages hold layers (types from list_blocks), styles use theme tokens (space.N, color.X, radius.X) or plain values. Start with get_project, prefer add_section for whole sections, then refine with update_layer. Edits show up live in the studio as undo steps. Run check_project after edits. " + POWER_HELP,
    tools: (s) => (s.canSample ? [...tools, sampling] : tools),
    resources: () => resources,
    templates: () => templates,
    prompts: () => prompts,
    allowed: (s, scope) => host.allowed(s, scope),
    ...(host.onReady ? { onReady: host.onReady } : {}),
  };
}
