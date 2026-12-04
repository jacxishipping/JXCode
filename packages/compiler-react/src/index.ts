import { coreRegistry, type Registry } from "../../core/src/registry.ts";
import { offlineOf } from "../../core/src/device.ts";
import { PUSH_SQL, autoTopics, pushAsksAtLaunch, pushOf, pushOn, type PushServerConfig } from "../../core/src/push.ts";
import { hasErrors, validateProject, type Issue } from "../../core/src/validate.ts";
import type { Collection, IntegrationRef, ComponentDef, ComponentProp, Field, Node, Page, Project, StateVar, Step } from "../../core/src/types.ts";
import { isParamRoute, listQueryOf, routeParams } from "../../core/src/cms.ts";
import { componentClass, cpVar, pickableVariants, propDefault, slotPropsOf, variantClass } from "../../core/src/components.ts";
import { BASE_CSS, BLOCK_TEMPLATES } from "./blocks.ts";
import { RUNTIME_SOURCES, SERVER_SOURCES } from "./runtime-sources.ts";
import { AUTH_CSS } from "./css-v07b.ts";
import { activeFallbacks, authConnected, backendInfo, brokerRoute, brokered, ownGoogle } from "../../core/src/auth.ts";
import { EMAIL_PROVIDERS, emailForms, formEmailSettings, mailConnection, sendsEmail } from "../../core/src/email.ts";
import { ASPECT_CLASS, SOCIAL_LABEL, embedUrl, iconInner, initials, lines, mapUrl, tableRows } from "../../core/src/index.ts";
import { VOID_TAGS, tagInfo, toReactAttrs, codeComponentById, codeComponentsOf, codePropValue } from "../../core/src/index.ts";
import { themeCss } from "./style.ts";
import { SCENE_TYPES, SPLIT_TYPES, classNames, colorValue, effectAttrs, motionTargets, needsClass, nodeClass, projectNodeCss } from "./css.ts";
import { animationById, easingCss, motionOf, motionUsage, playableAnimation } from "../../core/src/motion.ts";
import { effectsUnion } from "../../core/src/fx-responsive.ts";
import { camel, indent, isIdent, jsxAttr, jsxText, pascal } from "./util.ts";
import { isMultilingual, localeDir, localesOf, translateProject, svgMarkupFor, resolveToken, siteOf, PUBLISH_KEY, STATUS_KEY, fillSlugs, resolveReference, rowLabel, rowStatus, rowsOf, type Row } from "../../core/src/index.ts";
import { routerSource } from "./router.ts";
import { flowById, flowCrons, flowKeyEnv, flowPath, flowSlug, liveFlows } from "../../core/src/flows.ts";
import { dbTarget } from "../../core/src/database.ts";
import { apiCollections } from "../../core/src/cms-api.ts";
import { mapBuiltIn, mapCentre, mapPins } from "../../core/src/maps.ts";
import { walkSteps as walkStepTree } from "../../core/src/model.ts";

/** The browser half of backend workflows (the Run workflow step), appended to runtime/flows.ts in exports. */
const FLOW_CALL = `
/** Run workflow (the page's side): POST { input } to the app's own server; throws when it fails. */
export async function callFlow(path: string, input?: unknown): Promise<unknown> {
  const base = (typeof import.meta !== "undefined" && (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL) || "";
  const r = await fetch(\`\${base.replace(/\\/+$/, "")}/api/flows/\${path}\`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: input ?? null }) });
  const text = await r.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* plain text */ }
  if (!r.ok) throw new Error(body && typeof body === "object" && "message" in body ? String((body as { message: unknown }).message) : \`The workflow answered \${r.status}\`);
  return body;
}
`;
import { BRAND } from "../../core/src/brand.ts";
import { connSpec, connectionById, connectionName, endpointById, envPrefix, envVarsOf } from "../../core/src/integrations.ts";
import { appForms, appMcpOf, appMcpToolNames, slugTool, usesMembers, usesToken } from "../../core/src/mcp.ts";
import { PAYMENT_INFO, appScheme, catalogOf, storeEnv, storeGateways, storeSql, storeSupabase } from "../../core/src/commerce.ts";
import { setCompileLocale, fontFaceCss, indexHtml, pageHeadData, prepareAssets, readmeSeo, seoFiles, sizesOf, srcSetOf, type CompileOptions } from "./v08.ts";

export type { CompileOptions } from "./v08.ts";

export interface CompileResult {
  files: Record<string, string>;
  issues: Issue[];
}

export class CompileError extends Error {
  issues: Issue[];
  constructor(issues: Issue[]) {
    super(`Project has ${issues.filter((i) => i.level === "error").length} error(s):\n` + issues.filter((i) => i.level === "error").map((i) => `  - ${i.path}: ${i.message}`).join("\n"));
    this.issues = issues;
  }
}

interface CompCtx {
  def: ComponentDef;
  rootId: string;
  /** nodeId -> prop path -> variable name */
  over: Map<string, Map<string, string>>;
  /** nodeId -> visibility expression */
  visible: Map<string, string>;
  /** nodeId -> prop path -> variable, for option + icon props (swapped in through sentinels, see emitNode). */
  opt: Map<string, Map<string, string>>;
  /** Master node id -> slot variable (instances pass their own layers). */
  slots: Map<string, string>;
  /** Component class on the root (states, color variables). */
  base: string;
  /** ` style={...}` on the root carrying color-prop CSS variables ("" when none). */
  rootStyle: string;
  /** Events the master fires (actions get `{ emit }`). */
  events: boolean;
  /** Extra root attributes for active / disabled states. */
  rootFlags: string;
  /** Layers glide between variants: the root carries the FLIP ref. */
  flip?: boolean;
  emitUsed?: boolean;
  withEmitUsed?: boolean;
}

interface PageCtx {
  project: Project;
  /** Emitting inside an <svg> (so <a>, <title>, <image> are the SVG ones). */
  inSvg?: boolean;
  /** Code components used (ids). */
  codeComps?: Set<string>;
  blocks: Set<string>;
  collections: Set<string>;
  components: Set<string>;
  compNames: Map<string, string>;
  usesActions: boolean;
  usesState: boolean;
  usesLink: boolean;
  usesQuery: boolean;
  /** Uses the language switcher (router runtime). */
  usesSwitcher?: boolean;
  /** Runtime widget files used (file -> exported names) and icons used. */
  runtime: Map<string, Set<string>>;
  icons: Set<string>;
  /** Extra names read from useStore() (ui, closeModal, …). */
  store: Set<string>;
  /** Reads the signed-in member (rules with user.*). */
  usesUser: boolean;
  warnings: Issue[];
  item?: { v: string; collection: string };
  /** Inside a repeater: the current row's index variable. */
  index?: string;
  depth: number;
  comp?: CompCtx;
}

const HEADER = (what: string) => `// ${what}\n// ${BRAND.generated}\n`;

/** Resolve a binding path to a TS expression. */
function bindingExpr(b: string, ctx: PageCtx): string {
  // "=…" is a formula: concat(item.first, ' ', item.last), count * 2, item.done ? 'Done' : 'Open'.
  if (b.startsWith("=")) { use(ctx, "logic.tsx", "formula"); return `formula(${JSON.stringify(b.slice(1))}, ${pageScope(ctx)})`; }
  const [ns, key] = b.split(".") as [string, string];
  if (b === "index") return ctx.index ?? "0";
  if (ns === "data") { ctx.collections.add(key); return camel(key); }
  if (b === "item") return ctx.item?.v ?? "item";
  if (ns === "item") return `${ctx.item?.v ?? "item"}.${b.split(".").slice(1).join("?.")}`;
  ctx.usesState = true;
  // state.user.name: a field of an object variable.
  return `state.${b.split(".").slice(1).join("?.")}`;
}

/** What formulas on a page can read: state, plus the current item + row inside repeaters / collection lists. */
function pageScope(ctx: PageCtx): string {
  ctx.usesState = true;
  const parts = ["state", ...(ctx.item ? [`item: ${ctx.item.v}`] : []), ...(ctx.index ? [`index: ${ctx.index}`] : [])];
  return `{ ${parts.join(", ")} }`;
}

/** The second argument actions get inside repeaters + collection lists: the current item (+ its index). */
function atArg(ctx: PageCtx): string {
  if (!ctx.item) return "";
  return ctx.index ? `{ item: ${ctx.item.v}, index: ${ctx.index} }` : `{ item: ${ctx.item.v} }`;
}

/** Item fields are optional in the generated types; coerce them for typed props. */
function coerce(expr: string, b: string, type: string | undefined): string {
  // Item fields + object fields may be loosely typed; index is a number.
  if (b === "index") return type === "number" ? expr : `String(${expr})`;
  if (b.startsWith("=") && type === "boolean") return `Boolean(${expr})`;
  if (!(b.startsWith("=") || b.startsWith("item.") || b === "item" || (b.startsWith("state.") && b.split(".").length > 2))) return expr;
  if (type === "number") return `Number(${expr} ?? 0)`;
  if (["string", "text", "image", "url", "route", "link"].includes(type ?? "")) return `String(${expr} ?? "")`;
  return expr;
}

/** "/blog/:slug" inside an item context -> `/blog/${...item.slug}` */
function routeValueExpr(route: string, ctx: PageCtx): string | null {
  if (!isParamRoute(route) || !ctx.item) return null;
  const v = ctx.item.v;
  const parts = route.split("/").map((seg) => (seg.startsWith(":") ? "${encodeURIComponent(String(" + v + "." + seg.slice(1) + ' ?? ""))}' : seg));
  return "`" + parts.join("/") + "`";
}

function overVar(node: Node, path: string, ctx: PageCtx): string | undefined {
  return ctx.comp?.over.get(node.id)?.get(path);
}

function routeAttr(name: string, node: Node, ctx: PageCtx): string {
  const ov = overVar(node, name, ctx);
  if (ov) return `${name}={${ov}}`;
  const route = String(node.props[name] ?? "/");
  const rx = routeValueExpr(route, ctx);
  return rx ? `${name}={${rx}}` : jsxAttr(name, route);
}

function propExpr(name: string, node: Node, ctx: PageCtx, registry: Registry): string | null {
  const def = registry.get(node.type)!;
  const spec = def.props[name];
  const ov = overVar(node, name, ctx);
  if (ov) return `${name}={${ov}}`;
  const bound = node.bind?.[name];
  if (bound) return `${name}={${coerce(bindingExpr(bound, ctx), bound, spec?.type)}}`;
  const v = node.props[name];
  if (v === undefined || v === null || v === "") return null;
  if (spec?.type === "action") {
    if (typeof v !== "string") return null;
    ctx.usesActions = true;
    const at = atArg(ctx);
    if (ctx.comp?.events) { ctx.comp.withEmitUsed = true; return `${name}={(e?: unknown) => actions.${v}(withEmit(e)${at ? `, ${at}` : ""})}`; }
    return at ? `${name}={(e?: unknown) => actions.${v}(e, ${at})}` : `${name}={actions.${v}}`;
  }
  if (spec?.type === "route" && typeof v === "string") return routeAttr(name, node, ctx);
  if (typeof v === "boolean") return v ? name : `${name}={false}`;
  if (typeof v === "number") return `${name}={${v}}`;
  return jsxAttr(name, v);
}

/** Yes/no values render as nothing in React: text bindings to them show "true" / "false" (like the canvas). */
function boolBinding(b: string, ctx: PageCtx): boolean {
  const field = (key: string, f: string) => ctx.project.logic.state.find((s) => s.key === key)?.fields?.find((x) => x.key === f)?.type === "boolean";
  if (b.startsWith("state.")) { const [k, f] = b.slice(6).split(".") as [string, string?]; return f ? field(k, f) : ctx.project.logic.state.find((s) => s.key === k)?.type === "boolean"; }
  const c = ctx.item?.collection ?? "";
  if (b === "item") return c.startsWith("repeat:") && ctx.project.logic.state.find((s) => s.key === c.slice(7))?.item === "boolean";
  if (!b.startsWith("item.")) return false;
  const f = b.slice(5).split(".")[0]!;
  return c.startsWith("repeat:") ? field(c.slice(7), f) : ctx.project.data.collections.find((x) => x.id === c)?.fields.find((x) => x.key === f)?.type === "boolean";
}

function contentExpr(propName: string, node: Node, ctx: PageCtx): string {
  const ov = overVar(node, propName, ctx);
  if (ov) return `{${ov}}`;
  const b = node.bind?.[propName];
  if (b?.startsWith("=")) return `{String(${bindingExpr(b, ctx)} ?? "")}`;
  if (b && boolBinding(b, ctx)) return `{String(${bindingExpr(b, ctx)})}`;
  if (b) return `{${bindingExpr(b, ctx)}}`;
  return jsxText(String(node.props[propName] ?? ""));
}

/** className="base n-xyz" plus effect data-attributes. Component roots merge variant + instance classes. */
/** Style formulas on a layer → `dynStyle({...}, scope)` (merged into any style the element already has). */
function dynStyleExpr(node: Node, ctx: PageCtx): string {
  const spec = Object.fromEntries(Object.entries(node.styleBind ?? {}).filter(([, v]) => String(v ?? "").trim()));
  if (!Object.keys(spec).length) return "";
  use(ctx, "logic.tsx", "dynStyle");
  return `dynStyle(${JSON.stringify(spec)}, ${pageScope(ctx)})`;
}

function cls(ctx: PageCtx, node: Node, base: string, opts: { ownStyle?: boolean } = {}): string {
  const isRoot = !!ctx.comp && node.id === ctx.comp.rootId;
  const c = [base, ...classNames(node), needsClass(node) || ctx.comp ? nodeClass(node) : "", isRoot ? ctx.comp!.base : ""].filter(Boolean).join(" ");
  const fx = Object.entries(effectAttrs(node, motionTargets(ctx.project), ctx.project)).map(([k, v]) => ` ${k}="${v}"`).join("");
  const dyn = opts.ownStyle ? "" : dynStyleExpr(node, ctx);
  if (isRoot) {
    const rs = ctx.comp!.rootStyle;
    const style = dyn ? (rs ? rs.replace(/^ style=\{\{ (.*) \} as CSSProperties\}$/, (_m, inner: string) => ` style={{ ${inner}, ...${dyn} } as CSSProperties}`) : ` style={${dyn}}`) : rs;
    return ` className={cx(${JSON.stringify(c)}, VARIANTS[variant], className)}${fx}${ctx.comp!.rootFlags}${ctx.comp!.flip ? " ref={flip}" : ""} {...rest}${style}`;
  }
  return `${c ? ` className="${c}"` : ""}${fx}${dyn ? ` style={${dyn}}` : ""}`;
}

function emitChildren(node: Node, ctx: PageCtx, registry: Registry): string {
  const inner = (node.children ?? []).map((c) => {
    const out = emitNode(c, ctx, registry);
    const vis = ctx.comp?.visible.get(c.id);
    return vis ? `{${vis} && (\n${indent(out, 2)}\n)}` : out;
  }).join("\n");
  // Slot: the instance's layers replace the master's own children (which stay as the default).
  const slot = ctx.comp?.slots.get(node.id);
  if (slot) return inner ? `{${slot} ?? (\n  <>\n${indent(inner, 4)}\n  </>\n)}` : `{${slot}}`;
  // Scroll scene: the children stay pinned while the section scrolls by.
  if (effectsUnion(node).scene && inner && SCENE_TYPES.has(node.type)) return `<div className="nb-pin">\n${indent(inner, 2)}\n</div>`;
  return inner;
}

/** Text content; split into words / letters / lines when it reveals piece by piece. */
function textContent(node: Node, ctx: PageCtx): string {
  const a = effectsUnion(node).appear;
  if (!a?.split || !SPLIT_TYPES.has(node.type)) return contentExpr("text", node, ctx);
  use(ctx, "motion.tsx", "SplitText");
  const dyn = dynText(node, "text", ctx);
  const text = dyn ? `{String(${dyn} ?? "")}` : `{${JSON.stringify(String(node.props.text ?? ""))}}`;
  return `<SplitText text=${text}${a.split !== "words" ? ` by="${a.split}"` : ""}${a.staggerFrom && a.staggerFrom !== "start" ? ` from="${a.staggerFrom}"` : ""} />`;
}

// ---- option + icon props: emit with sentinels, then turn them into expressions ----
const SENTINEL = (key: string) => `@@opt_${key}@@`;
const SENTINEL_ONLY = /^@@opt_([A-Za-z0-9_]+)@@$/;
function sentinelTemplate(val: string, jsonEscaped: boolean): string {
  const whole = SENTINEL_ONLY.exec(val);
  if (whole) return whole[1]!;
  const parts = val.split(/@@opt_([A-Za-z0-9_]+)@@/);
  const esc = (t: string) => (jsonEscaped ? t : t.replace(/\\/g, "\\\\")).replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  return "`" + parts.map((x, i) => (i % 2 ? "${" + x + "}" : esc(x))).join("") + "`";
}
function substituteSentinels(src: string): string {
  return src
    .replace(/(\s[A-Za-z_][\w:-]*)="([^"\n]*@@opt_[A-Za-z0-9_]+@@[^"\n]*)"/g, (_m, attr: string, val: string) => `${attr}={${sentinelTemplate(val, false)}}`)
    .replace(/"((?:[^"\\\n]|\\.)*@@opt_[A-Za-z0-9_]+@@(?:[^"\\\n]|\\.)*)"/g, (_m, val: string) => sentinelTemplate(val, true));
}
function emitWithOptions(node: Node, opt: Map<string, string>, ctx: PageCtx, registry: Registry): string {
  const def = registry.get(node.type);
  const props = { ...node.props };
  for (const [path, key] of opt) props[path] = SENTINEL(key);
  const out = emitNodeRaw({ ...node, props }, ctx, registry);
  for (const i of [...ctx.icons]) if (i.includes("@@opt_")) ctx.icons.delete(i);
  // The master's own icon still renders when an instance doesn't override it.
  for (const [path] of opt) if (def?.props[path]?.type === "icon") ctx.icons.add(String(node.props[path] ?? def.props[path]?.default ?? "sparkles"));
  const res = substituteSentinels(out);
  const lost = [...opt.values()].filter((k) => !out.includes(SENTINEL(k)));
  if (lost.length || res.includes("@@opt_")) {
    ctx.warnings.push({ level: "warning", path: `components.${ctx.comp?.def.id ?? ""}`, message: `Prop${lost.length > 1 ? "s" : ""} ${(lost.length ? lost : [...opt.values()]).join(", ")} can't change ${def?.label ?? node.type} in the React export yet; the master value is used` });
    return emitNodeRaw(node, ctx, registry);
  }
  return res;
}

function wrap(open: string, inner: string, close: string): string {
  return inner ? `${open}\n${indent(inner, 2)}\n${close}` : `${open}${close}`;
}


const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
function use(ctx: PageCtx, file: string, name: string) {
  const set = ctx.runtime.get(file) ?? new Set<string>();
  set.add(name);
  ctx.runtime.set(file, set);
}
/** Expression for a text prop that comes from a component prop or a data binding (null when it's a literal). */
function dynText(node: Node, name: string, ctx: PageCtx): string | null {
  const ov = overVar(node, name, ctx);
  if (ov) return ov;
  const b = node.bind?.[name];
  // Formulas can return anything: text content shows it as text.
  if (b?.startsWith("=")) return `String(${bindingExpr(b, ctx)} ?? "")`;
  if (b && boolBinding(b, ctx)) return `String(${bindingExpr(b, ctx)})`;
  return b ? bindingExpr(b, ctx) : null;
}
function iconRuntime(names: Set<string>): string {
  const paths = [...names].sort().map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(iconInner(n))},`).join("\n");
  return `${HEADER("Icons used by this app (Lucide, ISC license)")}type Rest = { className?: string } & { [attr: \`data-\${string}\`]: string | undefined };

const PATHS: Record<string, string> = {
${paths}
};

export function Icon({ name, size = 24, stroke = 2, className, ...rest }: { name: string; size?: number; stroke?: number } & Rest) {
  return (
    <span className={["el-icon", className].filter(Boolean).join(" ")} {...rest}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS[name] ?? "" }} />
    </span>
  );
}
`;
}

export function emitNode(node: Node, ctx: PageCtx, registry: Registry = coreRegistry): string {
  const opt = ctx.comp?.opt.get(node.id);
  let out = opt?.size ? emitWithOptions(node, opt, ctx, registry) : emitNodeRaw(node, ctx, registry);
  if (node.type === "element.button" && node.disabledIf?.length) out = wrapCheck(node, out, ctx);
  return node.visibleIf?.length ? wrapWhen(node, out, ctx) : out;
}

/** "Disabled when" rules → <Check rules={…}>{(off) => <button disabled={off}>…}</Check> */
function wrapCheck(node: Node, out: string, ctx: PageCtx): string {
  use(ctx, "logic.tsx", "Check");
  const rules = node.disabledIf!;
  const wantsState = rules.some((r) => r.source.startsWith("state.") || r.op === "formula");
  const wantsItem = !!ctx.item && rules.some((r) => r.source.startsWith("item.") || r.op === "formula");
  const wantsUser = !!ctx.project.auth?.enabled && rules.some((r) => r.source.startsWith("user.") || (r.op === "formula" && /\buser\./.test(r.value ?? "")));
  if (wantsState) ctx.usesState = true;
  if (wantsUser) { ctx.usesUser = true; use(ctx, "auth.tsx", "useAuth"); }
  const attrs = [`rules={${JSON.stringify(rules)}}`, node.disabledMatch === "any" ? `match="any"` : "", wantsState ? "state={state}" : "", wantsItem ? `item={${ctx.item!.v}}` : "", wantsUser ? "user={user}" : ""].filter(Boolean);
  return `<Check ${attrs.join(" ")}>\n  {(off) => (\n${indent(out, 4)}\n  )}\n</Check>`;
}

/** Visibility rules -> <When rules={…}>…</When> (form fields come from the nearest <Form>). */
function wrapWhen(node: Node, out: string, ctx: PageCtx): string {
  use(ctx, "logic.tsx", "When");
  const rules = node.visibleIf!;
  const wantsState = rules.some((r) => r.source.startsWith("state.") || r.op === "formula");
  const wantsItem = !!ctx.item && rules.some((r) => r.source.startsWith("item.") || r.op === "formula");
  const wantsUser = !!ctx.project.auth?.enabled && rules.some((r) => r.source.startsWith("user.") || (r.op === "formula" && /\buser\./.test(r.value ?? "")));
  if (wantsState) ctx.usesState = true;
  if (wantsUser) { ctx.usesUser = true; use(ctx, "auth.tsx", "useAuth"); }
  const attrs = [`rules={${JSON.stringify(rules)}}`, node.visibleMatch === "any" ? `match="any"` : "", wantsState ? "state={state}" : "", wantsItem ? `item={${ctx.item!.v}}` : "", wantsUser ? "user={user}" : ""].filter(Boolean);
  return `<When ${attrs.join(" ")}>\n${indent(out, 2)}\n</When>`;
}

/** label="x" / label={prop} / label={item.x}: literal, component prop or data binding. */
function textAttr(node: Node, ctx: PageCtx, prop: string, name = prop): string {
  const ov = overVar(node, prop, ctx);
  if (ov) return `${name}={${ov}}`;
  const b = node.bind?.[prop];
  if (b) return `${name}={${coerce(bindingExpr(b, ctx), b, "string")}}`;
  const v = node.props[prop];
  return v === undefined || v === "" ? "" : jsxAttr(name, v);
}
function fieldAttrs(node: Node, ctx: PageCtx): string[] {
  const p = node.props;
  return [jsxAttr("name", p.name ?? "field"), textAttr(node, ctx, "label"), textAttr(node, ctx, "help"), p.errorText ? jsxAttr("errorText", p.errorText) : "", p.required ? "required" : ""];
}
function tag(name: string, attrs: string[], tail: string): string {
  const a = attrs.filter(Boolean);
  const one = `<${name}${a.length ? " " + a.join(" ") : ""}${tail} />`;
  return one.length <= 110 ? one : `<${name}\n${a.map((x) => "  " + x).join("\n")}${tail ? "\n " + tail : ""}\n/>`;
}

const DOC_TAGS = new Set(["html", "head", "body"]);
/** Text that keeps its exact spacing + characters in JSX. */
const exactText = (t: string) => (/^[^{}<>&\n\r]*$/.test(t) && t.trim() === t && t !== "" ? t : `{${JSON.stringify(t)}}`);

/** Any HTML / SVG element: plain JSX when React's types know every attribute, else <El tag=…> (still type-safe). */
const HTML_BOOL_ATTR = new Set(["disabled", "checked", "hidden", "readonly", "required", "selected", "open", "multiple"]);
const HTML_REACT_ATTR: Record<string, string> = { for: "htmlFor", readonly: "readOnly", tabindex: "tabIndex", maxlength: "maxLength", colspan: "colSpan", rowspan: "rowSpan", srcset: "srcSet", crossorigin: "crossOrigin", autocomplete: "autoComplete" };
function emitHtml(node: Node, ctx: PageCtx, registry: Registry): string {
  const p = node.props;
  const info = tagInfo(node.type === "html.svg" ? "svg" : String(p.tag || "div"), !!ctx.inSvg);
  const dyn = dynText(node, "text", ctx);
  const text = typeof p.text === "string" ? p.text : "";
  if (info.kind === "text") return dyn ? `{${dyn}}` : text ? `{${JSON.stringify(text)}}` : "";
  if (info.kind === "invalid") return `{/* <${String(p.tag).replace(/[^\w-]/g, "")}> skipped: not a valid tag (${node.id}) */}`;
  const tag = DOC_TAGS.has(info.tag) ? "div" : info.tag;
  const { props, className, typed } = toReactAttrs(info.tag, info.kind, (p.attrs ?? {}) as Record<string, string>);
  if (DOC_TAGS.has(info.tag)) props["data-tag"] = info.tag;
  const style = props.style as Record<string, string> | undefined;
  const plain = typed && info.kind !== "custom" && !Object.keys(style ?? {}).some((k) => k.startsWith("--"));
  // On click → an action (with the repeater row when there is one).
  const act = typeof p.onClick === "string" && ctx.project.logic.actions.some((a) => a.id === p.onClick) ? String(p.onClick) : "";
  if (act) ctx.usesActions = true;
  const at = atArg(ctx);
  const clickAttr = act ? ` onClick={() => void actions.${act}(${at ? `undefined, ${at}` : ""})}` : "";
  // Style formulas merge with the element's own style attribute.
  const dynSt = dynStyleExpr(node, ctx);
  if (dynSt && plain) { const own = props.style; delete props.style; props.__dyn = own ? `{ ...${JSON.stringify(own)}, ...${dynSt} }` : dynSt; }
  else if (dynSt) props.__dynEl = dynSt;
  // v1.2c: attributes from variables / the row, inputs that save to a variable (two-way).
  const bindAttrs: string[] = [];
  for (const [bk, b] of Object.entries(node.bind ?? {})) {
    if (!b || !bk.startsWith("attr.")) continue;
    const name = bk.slice(5);
    const rk = HTML_REACT_ATTR[name] ?? name;
    if (!/^[A-Za-z][\w:-]*$/.test(rk)) continue;
    const ex = bindingExpr(b, ctx);
    if (name === "class") { bindAttrs.push(`data-wren-class={String(${ex} ?? "")}`); continue; }
    delete props[rk];
    bindAttrs.push(HTML_BOOL_ATTR.has(name) ? `${rk}={!!(${ex}) && (${ex}) !== "false"}` : `${rk}={String(${ex} ?? "")}`);
  }
  const two = node.bind?.value ?? node.bind?.checked;
  if (two && two.startsWith("state.") && (tag === "input" || tag === "textarea" || tag === "select")) {
    const key = two.slice(6).split(".")[0]!;
    const ex = bindingExpr(two, ctx);
    ctx.store.add("update");
    const t = String((p.attrs as Record<string, string> | undefined)?.type ?? "");
    if (node.bind?.checked) { delete props.defaultChecked; bindAttrs.push(`checked={!!${ex}}`, `onChange={(e: { target: { checked: boolean } }) => update((s) => ({ ...s, ${JSON.stringify(key)}: e.target.checked }))}`); }
    else { delete props.defaultValue; bindAttrs.push(`value={String(${ex} ?? "")}`, `onChange={(e: { target: { value: string } }) => update((s) => ({ ...s, ${JSON.stringify(key)}: ${t === "number" || t === "range" ? "Number(e.target.value)" : "e.target.value"} }))}`); }
  }
  let classAttr = cls(ctx, node, className, { ownStyle: true }) + clickAttr + (bindAttrs.length ? " " + bindAttrs.join(" ") : "");
  // A class from a value joins the layer's own classes.
  const dynCls = bindAttrs.find((x) => x.startsWith("data-wren-class="));
  if (dynCls) {
    const ex = dynCls.slice("data-wren-class={".length, -1);
    classAttr = classAttr.replace(" " + dynCls, "");
    const m = /className="([^"]*)"/.exec(classAttr);
    classAttr = m ? classAttr.replace(m[0], `className={${JSON.stringify(m[1])} + " " + ${ex}}`) : classAttr.includes("className={cx(") ? classAttr.replace("VARIANTS[variant], className)}", `VARIANTS[variant], className, ${ex})}`) : `${classAttr} className={${ex}}`;
  }
  let open: string, close: string;
  if (plain) {
    const attrs = Object.entries(props).map(([k, v]) => (k === "__dyn" ? `style={${v}}` : k === "style" ? `style={${JSON.stringify(v)}}` : typeof v === "boolean" ? (v ? k : `${k}={false}`) : typeof v === "number" ? `${k}={${v}}` : jsxAttr(k, v)));
    open = `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}${classAttr}`;
    close = `</${tag}>`;
  } else {
    use(ctx, "html.tsx", "El");
    const dynEl = props.__dynEl as string | undefined;
    delete props.__dynEl;
    const ownStyle = props.style;
    if (dynEl) delete props.style;
    open = `<El tag=${JSON.stringify(tag)}${Object.keys(props).length ? ` attrs={${JSON.stringify(props)}}` : ""}${dynEl ? ` style={${ownStyle ? `{ ...${JSON.stringify(ownStyle)}, ...${dynEl} }` : dynEl}}` : ""}${classAttr}`;
    close = "</El>";
  }
  if (VOID_TAGS.has(tag)) return `${open} />`;
  const was = ctx.inSvg;
  ctx.inSvg = tag === "svg" ? true : tag === "foreignObject" ? false : was;
  const split = !node.children?.length && tag !== "style" && info.kind !== "custom" && !!effectsUnion(node).appear?.split && !!(dyn || text);
  const kidsOut = node.children?.length ? emitChildren(node, ctx, registry) : "";
  const inner = node.children?.length ? (effectsUnion(node).scene ? `<div className="nb-pin">\n${indent(kidsOut, 2)}\n</div>` : kidsOut)
    : split ? textContent(node, ctx)
    : dyn ? `{${dyn}}` : text ? (tag === "style" ? `{${JSON.stringify(text)}}` : exactText(text)) : "";
  ctx.inSvg = was;
  if (!inner) return `${open} />`;
  return inner.includes("\n") || inner.length > 60 ? `${open}>\n${indent(inner, 2)}\n${close}` : `${open}>${inner}${close}`;
}

function emitNodeRaw(node: Node, ctx: PageCtx, registry: Registry = coreRegistry): string {
  if (node.visibleOn && !node.visibleOn.includes("web")) return `{/* ${node.type} (${node.id}) hidden on web */}`;
  const p = node.props;
  switch (node.type) {
    case "html.element":
    case "html.svg":
      return emitHtml(node, ctx, registry);
    case "code.component": {
      const def = codeComponentById(ctx.project, p.component);
      if (!def) return `{/* code component (${node.id}) was deleted */}`;
      (ctx.codeComps ??= new Set()).add(def.id);
      const values = (p.values ?? {}) as Record<string, unknown>;
      const attrs: string[] = [];
      for (const prop of def.props) {
        if (!isIdent(prop.key)) continue;
        const b = node.bind?.[`values.${prop.key}`];
        if (b) { attrs.push(`${prop.key}={${coerce(bindingExpr(b, ctx), b, prop.type === "number" ? "number" : prop.type === "boolean" ? "boolean" : "string")}}`); continue; }
        const v = codePropValue(prop, values);
        if (v === undefined || v === null || v === "") continue;
        attrs.push(typeof v === "string" ? jsxAttr(prop.key, v) : typeof v === "boolean" ? (v ? prop.key : `${prop.key}={false}`) : `${prop.key}={${JSON.stringify(v)}}`);
      }
      return `<div${cls(ctx, node, "code-comp")}>\n  <Code${def.name}${attrs.length ? " " + attrs.join(" ") : ""} />\n</div>`;
    }
    case "element.text":
      return `<p${cls(ctx, node, `el-text el-text--${p.size ?? "md"}${p.tone && p.tone !== "default" ? ` tone-${p.tone}` : ""}`)}>${textContent(node, ctx)}</p>`;
    case "element.heading": {
      const lvl = String(p.level ?? "2");
      return `<h${lvl}${cls(ctx, node, `el-heading el-h${lvl}`)}>${textContent(node, ctx)}</h${lvl}>`;
    }
    case "element.image": {
      const ov = overVar(node, "src", ctx);
      const dynamic = !!ov || !!node.bind?.src;
      const src = ov ? `src={${ov}}` : node.bind?.src ? `src={String(${bindingExpr(node.bind.src, ctx)} ?? "")}` : jsxAttr("src", p.src);
      const set = dynamic ? null : srcSetOf(p.src);
      const load = p.priority ? ` loading="eager" fetchPriority="high"` : ` loading="lazy" decoding="async"`;
      const img = `<img${cls(ctx, node, "el-image")} ${src}${set ? ` ${jsxAttr("srcSet", set)} ${jsxAttr("sizes", sizesOf(node))}` : ""} ${jsxAttr("alt", p.alt ?? "")}${load} />`;
      // Art direction: a different picture on phones / tablets.
      const source = (media: string, v: unknown) => { const ss = srcSetOf(v); return `<source media="${media}" ${jsxAttr("srcSet", ss ?? String(v))}${ss ? ` ${jsxAttr("sizes", sizesOf(node))}` : ""} />`; };
      const sources = [typeof p.srcPhone === "string" && p.srcPhone ? source("(max-width: 599px)", p.srcPhone) : "", typeof p.srcTablet === "string" && p.srcTablet ? source("(max-width: 1023px)", p.srcTablet) : ""].filter(Boolean);
      return sources.length ? `<picture className="el-picture">\n${indent([...sources, img].join("\n"), 2)}\n</picture>` : img;
    }
    case "element.svg": {
      const markup = svgMarkupFor(p, (v) => String(resolveToken(ctx.project.theme, v) ?? v));
      const label = String(p.title ?? "").trim();
      return `<span${cls(ctx, node, "el-svg")}${label ? ` role="img" ${jsxAttr("aria-label", label)}` : ` aria-hidden="true"`} dangerouslySetInnerHTML={{ __html: ${JSON.stringify(markup)} }} />`;
    }
    case "element.gallery": {
      use(ctx, "gallery.tsx", "Gallery");
      const b = node.bind?.images;
      const images = b ? bindingExpr(b, ctx) : JSON.stringify(Array.isArray(p.images) ? p.images : []);
      return tag("Gallery", [`images={${images}}`, num(p.columns, 3) !== 3 ? `columns={${num(p.columns, 3)}}` : "", num(p.gap, 12) !== 12 ? `gap={${num(p.gap, 12)}}` : "",
        p.aspect && p.aspect !== "square" ? jsxAttr("aspect", p.aspect) : "", p.lightbox === false ? "lightbox={false}" : ""], cls(ctx, node, ""));
    }
    case "element.lottie":
      use(ctx, "players.tsx", "LottiePlayer");
      return tag("LottiePlayer", [jsxAttr("src", p.src ?? ""), p.play && p.play !== "inView" ? jsxAttr("play", p.play) : "", p.loop === false ? "loop={false}" : "",
        num(p.speed, 1) !== 1 ? `speed={${num(p.speed, 1)}}` : "", `height={${num(p.height, 280)}}`, p.label ? jsxAttr("label", p.label) : ""], cls(ctx, node, ""));
    case "element.rive":
      use(ctx, "players.tsx", "RivePlayer");
      return tag("RivePlayer", [jsxAttr("src", p.src ?? ""), p.stateMachine ? jsxAttr("stateMachine", p.stateMachine) : "", p.artboard ? jsxAttr("artboard", p.artboard) : "",
        p.fit && p.fit !== "contain" ? jsxAttr("fit", p.fit) : "", `height={${num(p.height, 320)}}`, p.label ? jsxAttr("label", p.label) : ""], cls(ctx, node, ""));
    case "element.localeSwitcher":
      ctx.usesSwitcher = true;
      return tag("LocaleSwitcher", [p.variant === "inline" ? `variant="inline"` : "", p.codes ? "codes" : ""], cls(ctx, node, ""));
    case "element.html":
      use(ctx, "embed.tsx", "HtmlEmbed");
      return tag("HtmlEmbed", [`code={${JSON.stringify(String(p.code ?? ""))}}`, p.mode === "frame" ? `mode="frame"` : "", p.mode === "frame" && num(p.height, 0) > 0 ? `height={${num(p.height, 0)}}` : ""], cls(ctx, node, "el-html"));
    case "element.button": {
      const at = atArg(ctx);
      const onClick = typeof p.onClick === "string" ? ((ctx.usesActions = true), ctx.comp?.events && (ctx.comp.emitUsed = true), ` onClick={() => actions.${p.onClick}(${ctx.comp?.events ? "{ emit }" : at ? "undefined" : ""}${at ? `, ${at}` : ""})}`) : "";
      const off = node.disabledIf?.length ? ` disabled={off} aria-disabled={off || undefined}` : "";
      return `<button type="button"${cls(ctx, node, `btn btn--${p.variant ?? "primary"} btn--${p.size ?? "md"}`)}${off}${onClick}>${contentExpr("label", node, ctx)}</button>`;
    }
    case "element.link":
      if (typeof p.href === "string" && p.href) return `<a${cls(ctx, node, "el-link")} ${jsxAttr("href", p.href)} target="_blank" rel="noreferrer">${contentExpr("label", node, ctx)}</a>`;
      ctx.usesLink = true;
      return `<Link${cls(ctx, node, "el-link")} ${routeAttr("to", node, ctx)}>${contentExpr("label", node, ctx)}</Link>`;
    case "element.input":
    case "element.textarea": {
      use(ctx, "forms.tsx", "TextField");
      const t = String(p.inputType ?? "text");
      return tag("TextField", [...fieldAttrs(node, ctx), node.type === "element.input" && t !== "text" ? jsxAttr("type", t) : "", node.type === "element.textarea" ? `rows={${num(p.rows, 4)}}` : "", textAttr(node, ctx, "placeholder"),
        num(p.minLength, 0) > 0 ? `minLength={${num(p.minLength, 0)}}` : "", num(p.maxLength, 0) > 0 ? `maxLength={${num(p.maxLength, 0)}}` : "", p.pattern ? jsxAttr("pattern", p.pattern) : ""], cls(ctx, node, ""));
    }
    case "element.select":
      use(ctx, "forms.tsx", "SelectField");
      return tag("SelectField", [...fieldAttrs(node, ctx), `options={${JSON.stringify(lines(p.options))}}`, p.placeholder && p.placeholder !== "Select…" ? jsxAttr("placeholder", p.placeholder) : ""], cls(ctx, node, ""));
    case "element.checkbox":
      use(ctx, "forms.tsx", "CheckboxField");
      return tag("CheckboxField", [...fieldAttrs(node, ctx), p.checked ? "checked" : ""], cls(ctx, node, ""));
    case "element.radioGroup":
      use(ctx, "forms.tsx", "RadioField");
      return tag("RadioField", [...fieldAttrs(node, ctx), `options={${JSON.stringify(lines(p.options))}}`, p.layout === "row" ? `layout="row"` : ""], cls(ctx, node, ""));
    case "element.toggle":
      use(ctx, "forms.tsx", "ToggleField");
      return tag("ToggleField", [...fieldAttrs(node, ctx), p.checked ? "checked" : ""], cls(ctx, node, ""));
    case "element.slider":
      use(ctx, "forms.tsx", "SliderField");
      return tag("SliderField", [...fieldAttrs(node, ctx), `min={${num(p.min, 0)}}`, `max={${num(p.max, 100)}}`, num(p.step, 1) !== 1 ? `step={${num(p.step, 1)}}` : "", `value={${num(p.value, 50)}}`, p.unit ? jsxAttr("unit", p.unit) : ""], cls(ctx, node, ""));
    case "element.ratingInput":
      use(ctx, "forms.tsx", "RatingField");
      return tag("RatingField", [...fieldAttrs(node, ctx), num(p.max, 5) !== 5 ? `max={${num(p.max, 5)}}` : ""], cls(ctx, node, ""));
    case "element.fileUpload":
      use(ctx, "forms.tsx", "FileField");
      return tag("FileField", [...fieldAttrs(node, ctx), p.accept ? jsxAttr("accept", p.accept) : "", p.multiple === false ? "multiple={false}" : "", `maxMb={${num(p.maxMb, 10)}}`], cls(ctx, node, ""));
    case "element.signature":
      use(ctx, "forms.tsx", "SignatureField");
      return tag("SignatureField", [...fieldAttrs(node, ctx), num(p.height, 160) !== 160 ? `height={${num(p.height, 160)}}` : ""], cls(ctx, node, ""));
    case "layout.form": {
      use(ctx, "forms.tsx", "Form");
      const a = [jsxAttr("name", p.name ?? "Form")];
      if (p.multiStep === true) {
        a.push("multiStep");
        if (p.progress && p.progress !== "bar") a.push(jsxAttr("progress", p.progress));
        if (p.nextLabel && p.nextLabel !== "Next") a.push(jsxAttr("nextLabel", p.nextLabel));
        if (p.backLabel && p.backLabel !== "Back") a.push(jsxAttr("backLabel", p.backLabel));
      }
      if (p.submitLabel !== undefined && p.submitLabel !== "Send") a.push(jsxAttr("submitLabel", p.submitLabel));
      if (p.submitVariant && p.submitVariant !== "primary") a.push(jsxAttr("submitVariant", p.submitVariant));
      if (p.successText) a.push(jsxAttr("successText", p.successText));
      if (p.endpoint) a.push(jsxAttr("endpoint", p.endpoint));
      if (sendsEmail(formEmailSettings(node))) a.push(`notify="/api/form-email"`);
      if (p.honeypot === false) a.push("honeypot={false}");
      if (typeof p.onSubmit === "string" && p.onSubmit) { ctx.usesActions = true; a.push(`onSubmit={actions.${p.onSubmit}}`); }
      return wrap(`<Form ${a.join(" ")}${cls(ctx, node, "")}>`, emitChildren(node, ctx, registry), `</Form>`);
    }
    case "block.signIn": {
      use(ctx, "auth.tsx", "SignInPanel");
      const a = [textAttr(node, ctx, "title"), textAttr(node, ctx, "subtitle"), p.signUpTitle && p.signUpTitle !== "Create your account" ? jsxAttr("signUpTitle", p.signUpTitle) : "",
        p.start === "signUp" ? `start="signUp"` : "", p.showSignUp === false ? "showSignUp={false}" : "", textAttr(node, ctx, "terms"), p.layout === "plain" ? `layout="plain"` : ""];
      return tag("SignInPanel", a, cls(ctx, node, ""));
    }
    case "block.account":
      use(ctx, "auth.tsx", "AccountPanel");
      return tag("AccountPanel", [textAttr(node, ctx, "title"), p.showRole === false ? "showRole={false}" : "", p.allowName === false ? "allowName={false}" : "", p.allowPassword === false ? "allowPassword={false}" : "", p.allowDelete === true ? "allowDelete" : ""], cls(ctx, node, ""));
    case "block.resetPassword":
      use(ctx, "auth.tsx", "ResetPanel");
      return tag("ResetPanel", [textAttr(node, ctx, "title"), textAttr(node, ctx, "text")], cls(ctx, node, ""));
    case "element.userMenu":
      use(ctx, "auth.tsx", "UserMenu");
      return tag("UserMenu", [p.signInLabel && p.signInLabel !== "Sign in" ? textAttr(node, ctx, "signInLabel") : "", p.showName === true ? "showName" : "", p.accountRoute && p.accountRoute !== "/account" ? routeAttr("accountRoute", node, ctx) : ""], cls(ctx, node, ""));
    case "layout.modal": {
      use(ctx, "widgets.tsx", "Modal");
      ctx.store.add("ui"); ctx.store.add("closeModal");
      const id = JSON.stringify(node.id);
      const a = [`open={ui.modals.includes(${id})}`, `onClose={() => closeModal(${id})}`, p.dismissable === false ? "dismissable={false}" : "", num(p.width, 520) !== 520 ? `width={${num(p.width, 520)}}` : "", jsxAttr("label", p.name ?? "Modal")].filter(Boolean);
      return wrap(`<Modal ${a.join(" ")}${cls(ctx, node, "")}>`, emitChildren(node, ctx, registry), `</Modal>`);
    }
    case "element.divider":
      return `<hr${cls(ctx, node, "el-divider")} />`;
    case "element.spacer":
      { const dyn = dynStyleExpr(node, ctx); return `<div aria-hidden${cls(ctx, node, "", { ownStyle: true })} style={{ height: ${Number(p.size ?? 32)}${dyn ? `, ...${dyn}` : ""} }} />`; }
    case "element.badge":
      return `<span${cls(ctx, node, "el-badge")}>${textContent(node, ctx)}</span>`;
    case "element.video":
      return `<video${cls(ctx, node, "el-video")} ${jsxAttr("src", p.src)}${p.poster ? " " + jsxAttr("poster", p.poster) : ""}${p.controls !== false ? " controls" : ""} />`;
    case "layout.section": {
      const id = p.anchor ? ` ${jsxAttr("id", p.anchor)}` : "";
      return wrap(`<section${cls(ctx, node, "l-section")}${id}>`, emitChildren(node, ctx, registry), `</section>`);
    }
    case "layout.container":
    case "layout.stack":
    case "layout.card": {
      const kind = node.type.split(".")[1];
      if ((typeof p.to === "string" && p.to) || overVar(node, "to", ctx)) {
        ctx.usesLink = true;
        return wrap(`<Link${cls(ctx, node, `l-${kind}`)} ${routeAttr("to", node, ctx)}>`, emitChildren(node, ctx, registry), `</Link>`);
      }
      return wrap(`<div${cls(ctx, node, `l-${kind}`)}>`, emitChildren(node, ctx, registry), `</div>`);
    }
    case "layout.grid": {
      const cols = Math.min(Math.max(Number(node.style?.columns ?? 3), 1), 6);
      return wrap(`<div${cls(ctx, node, `l-grid cols-${cols}`)}>`, emitChildren(node, ctx, registry), `</div>`);
    }
    case "layout.collectionList": {
      const cid = String(p.collection);
      ctx.collections.add(cid);
      ctx.usesQuery = true;
      const prev = ctx.item;
      const v = prev ? `item${ctx.depth + 2}` : "item";
      ctx.item = { v, collection: cid };
      ctx.depth++;
      const kids = emitChildren(node, ctx, registry);
      ctx.depth--;
      ctx.item = prev;
      const lq = listQueryOf(node);
      const q = JSON.stringify({
        ...(lq.sortBy ? { sortBy: lq.sortBy, dir: lq.dir } : {}),
        ...(lq.filterField ? { filterField: lq.filterField, filterOp: lq.filterOp, filterValue: lq.filterValue } : {}),
        ...(lq.limit ? { limit: lq.limit } : {}),
      });
      const empty = `<p className="l-collection__empty">${jsxText(String(p.emptyText ?? "Nothing here yet."))}</p>`;
      const perPage = Math.max(0, Math.round(num(p.perPage, 0)));
      const searchOn = p.search === true;
      let body: string;
      if (perPage > 0 || searchOn) {
        use(ctx, "collection.tsx", "Paged");
        const col = ctx.project.data.collections.find((c) => c.id === cid);
        const fields = p.searchField ? [String(p.searchField)] : (col?.fields ?? []).filter((f) => f.type === "text" || f.type === "longText").map((f) => f.key);
        const attrs = [`items={query(${camel(cid)}, ${q})}`, perPage ? `perPage={${perPage}}` : "", perPage && p.paging === "more" ? `paging="more"` : "", searchOn ? `search={${JSON.stringify(fields)}}` : "", searchOn && p.searchPlaceholder ? jsxAttr("placeholder", p.searchPlaceholder) : "", `empty={${empty}}`].filter(Boolean);
        body = `<Paged\n${attrs.map((a) => "  " + a).join("\n")}\n>\n  {(${v}) => (\n    <>\n${indent(kids || "{/* add layers inside the collection list */}", 6)}\n    </>\n  )}\n</Paged>`;
      } else body = `<Each items={query(${camel(cid)}, ${q})} empty={${empty}}>\n  {(${v}) => (\n    <>\n${indent(kids || "{/* add layers inside the collection list */}", 6)}\n    </>\n  )}\n</Each>`;
      return wrap(`<div${cls(ctx, node, "l-collection")}>`, body, `</div>`);
    }

    case "layout.repeat": {
      const b = node.bind?.source;
      use(ctx, "repeat.tsx", "Repeat");
      const prev = { item: ctx.item, index: ctx.index };
      const v = prev.item ? `item${ctx.depth + 2}` : "item";
      const iv = prev.index ? `index${ctx.depth + 2}` : "index";
      ctx.item = { v, collection: b?.startsWith("state.") ? `repeat:${b.slice(6)}` : b?.startsWith("data.") ? b.slice(5) : "" };
      ctx.index = iv;
      ctx.depth++;
      const kids = emitChildren(node, ctx, registry);
      ctx.depth--;
      ctx.item = prev.item;
      ctx.index = prev.index;
      const list = b ? bindingExpr(b, ctx) : "[]";
      const limit = Math.max(0, Math.round(num(p.limit, 0)));
      const usesV = new RegExp(`\\b${v}\\b`).test(kids), usesI = new RegExp(`\\b${iv}\\b`).test(kids);
      const params = usesI ? `(${usesV ? v : `_${v}`}, ${iv})` : `(${usesV ? v : `_${v}`})`;
      const empty = String(p.emptyText ?? "").trim() ? ` empty={<p className="l-repeat__empty">${jsxText(String(p.emptyText))}</p>}` : "";
      const body = `<Repeat items={${list}}${limit ? ` limit={${limit}}` : ""}${empty}>\n  {${params} => (\n    <>\n${indent(kids || "{/* add layers inside the repeater */}", 6)}\n    </>\n  )}\n</Repeat>`;
      return wrap(`<div${cls(ctx, node, "l-stack l-repeat")}>`, body, `</div>`);
    }

    // ---------- v0.6 library ----------
    case "element.icon": {
      const name = String(p.icon ?? "sparkles");
      ctx.icons.add(name);
      return `<Icon ${jsxAttr("name", name)} size={${num(p.size, 28)}} stroke={${num(p.stroke, 2)}}${cls(ctx, node, [p.tone && p.tone !== "default" ? `tone-${p.tone}` : "", p.badge ? "el-icon--badge" : ""].filter(Boolean).join(" "))} />`;
    }
    case "element.list": {
      const style = String(p.style ?? "check");
      const tag = style === "number" ? "ol" : "ul";
      const icon = style === "check" ? "check" : style === "icon" ? String(p.icon ?? "sparkles") : "";
      if (icon) ctx.icons.add(icon);
      const li = (x: string) => icon ? `<li><Icon ${jsxAttr("name", icon)} size={18} stroke={2.4} className="el-list__icon" /><span>${x}</span></li>` : `<li>${x}</li>`;
      const dyn = dynText(node, "items", ctx);
      const body = dyn ? `{String(${dyn} ?? "").split("\\n").filter(Boolean).map((x, i) => (\n  ${li("{x}").replace("<li>", "<li key={i}>")}\n))}` : lines(p.items).map((x) => li(jsxText(x))).join("\n");
      return wrap(`<${tag}${cls(ctx, node, `el-list el-list--${style}${p.iconColor && p.iconColor !== "primary" ? ` el-list--ic-${p.iconColor}` : ""}`)}>`, body, `</${tag}>`);
    }
    case "element.socialLinks": {
      const items = ((p.items as { network?: string; url?: string }[]) ?? []).filter((x) => x.url);
      const kids = items.map((it) => { const net = String(it.network ?? "globe"); ctx.icons.add(net); return `<a ${jsxAttr("href", it.url)} target="_blank" rel="noreferrer" ${jsxAttr("aria-label", SOCIAL_LABEL[net] ?? net)}><Icon ${jsxAttr("name", net)} size={${num(p.size, 20)}} /></a>`; });
      return wrap(`<div${cls(ctx, node, `el-social el-social--${p.shape ?? "circle"}`)}>`, kids.join("\n"), `</div>`);
    }
    case "element.richText":
      use(ctx, "markdown.tsx", "Markdown");
      return `<Markdown ${propExpr("source", node, ctx, registry) ?? 'source=""'}${cls(ctx, node, "")} />`;
    case "element.quote": {
      const cap = p.author || overVar(node, "author", ctx) ? `\n  <figcaption><strong>${contentExpr("author", node, ctx)}</strong>${p.role ? `<span>${contentExpr("role", node, ctx)}</span>` : ""}</figcaption>` : "";
      return `<figure${cls(ctx, node, "el-quote")}>\n  <blockquote>${textContent(node, ctx)}</blockquote>${cap}\n</figure>`;
    }
    case "element.avatar": {
      const size = num(p.size, 56);
      const ov = overVar(node, "src", ctx);
      const hasSrc = ov || node.bind?.src || p.src;
      const src = ov ? `src={${ov}}` : node.bind?.src ? `src={String(${bindingExpr(node.bind.src, ctx)} ?? "")}` : jsxAttr("src", p.src);
      const nameAlt = node.bind?.name ? `alt={String(${bindingExpr(node.bind.name, ctx)} ?? "")}` : jsxAttr("alt", String(p.name ?? ""));
      const img = hasSrc ? `<img className="el-avatar__img" ${src} ${nameAlt} width={${size}} height={${size}} />` : `<span className="el-avatar__img el-avatar__initials" style={{ width: ${size}, height: ${size}, fontSize: ${Math.round(size * 0.38)} }}>${jsxText(initials(p.name))}</span>`;
      const meta = p.showName ? `\n  <span className="el-avatar__meta"><strong>${contentExpr("name", node, ctx)}</strong>${p.caption ? `<span>${contentExpr("caption", node, ctx)}</span>` : ""}</span>` : "";
      return `<div${cls(ctx, node, "el-avatar")}>\n  ${img}${meta}\n</div>`;
    }
    case "element.rating": {
      const max = Math.min(10, Math.max(1, Math.round(num(p.max, 5))));
      const v = Math.min(max, Math.max(0, num(p.value, 5)));
      const stars = "★".repeat(max);
      const label = p.label ? `\n  <span className="el-rating__label">${contentExpr("label", node, ctx)}</span>` : "";
      return `<div${cls(ctx, node, "el-rating")} ${jsxAttr("aria-label", `${v} out of ${max} stars`)}>\n  <span className="el-rating__stars" aria-hidden="true"><span className="el-rating__base">${stars}</span><span className="el-rating__fill" style={{ width: "${+(v / max * 100).toFixed(2)}%" }}>${stars}</span></span>${label}\n</div>`;
    }
    case "element.progress": {
      const v = Math.min(100, Math.max(0, num(p.value, 0)));
      return `<div${cls(ctx, node, "el-progress")}>\n  <div className="el-progress__head"><span>${contentExpr("label", node, ctx)}</span>${p.showValue !== false ? `<span>${v}%</span>` : ""}</div>\n  <div className="el-progress__track"><div className="el-progress__bar" style={{ width: "${v}%" }} /></div>\n</div>`;
    }
    case "element.table": {
      const rows = tableRows(p.rows);
      const head = p.header !== false && rows.length ? rows.shift()! : null;
      const cells = (r: string[], tag: string) => `<tr>${r.map((c) => `<${tag}>${jsxText(c) || ""}</${tag}>`).join("")}</tr>`;
      const thead = head ? `\n    <thead>${cells(head, "th")}</thead>` : "";
      const tbody = `\n    <tbody>\n${rows.map((r) => "      " + cells(r, "td")).join("\n")}\n    </tbody>`;
      return `<div${cls(ctx, node, `el-table${p.striped !== false ? " el-table--striped" : ""}`)}>\n  <table>${thead}${tbody}\n  </table>\n</div>`;
    }
    case "element.code": {
      const code = String(p.code ?? "");
      const copy = p.copy !== false ? `<button type="button" onClick={() => void navigator.clipboard?.writeText(${JSON.stringify(code)})}>Copy</button>` : "";
      return `<div${cls(ctx, node, "el-code")}>\n  <div className="el-code__bar"><span>${jsxText(String(p.language ?? "")) || ""}</span>${copy}</div>\n  <pre><code>{${JSON.stringify(code)}}</code></pre>\n</div>`;
    }
    case "element.embed": {
      const src = embedUrl(String(p.url ?? ""));
      return `<div${cls(ctx, node, `el-embed el-embed--${ASPECT_CLASS[String(p.aspect ?? "16:9")] ?? "r169"}`)}>\n  <iframe ${jsxAttr("src", src)} ${jsxAttr("title", String(p.title || "Embedded content"))} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />\n</div>`;
    }
    case "element.map": {
      if (mapBuiltIn(ctx.project, node)) {
        use(ctx, "map.tsx", "MapView");
        const c = mapCentre(node);
        const attrs = [c ? `lat={${c.lat}} lng={${c.lng}}` : "", `zoom={${num(p.zoom, 14)}}`, `style=${JSON.stringify(String(p.style ?? "streets"))}`, `pins={${JSON.stringify(mapPins(ctx.project, node))}}`, p.scrollZoom ? "scrollZoom" : "", jsxAttr("title", `Map: ${String(p.address ?? "")}`)].filter(Boolean).join(" ");
        return `<div${cls(ctx, node, "el-map")}>\n  <MapView ${attrs} />\n</div>`;
      }
      return `<div${cls(ctx, node, "el-map")}>\n  <iframe ${jsxAttr("src", mapUrl(String(p.address ?? ""), num(p.zoom, 14)))} ${jsxAttr("title", `Map: ${String(p.address ?? "")}`)} loading="lazy" />\n</div>`;
    }
    case "element.audio":
      return `<figure${cls(ctx, node, "el-audio")}>${p.title ? `\n  <figcaption>${contentExpr("title", node, ctx)}</figcaption>` : ""}\n  <audio controls preload="none" ${jsxAttr("src", String(p.src ?? ""))} />\n</figure>`;
    case "element.counter": {
      use(ctx, "motion.tsx", "Counter");
      const attrs = ["to", "from", "duration", "decimals", "prefix", "suffix"].map((k) => propExpr(k, node, ctx, registry)).filter(Boolean);
      return `<Counter ${attrs.join(" ")}${cls(ctx, node, `el-counter--${p.size ?? "xxl"}`)} />`;
    }
    case "element.typewriter": {
      use(ctx, "motion.tsx", "Typewriter");
      const lvl = String(p.level ?? "2");
      const dyn = dynText(node, "words", ctx);
      const words = dyn ? `words={String(${dyn} ?? "").split("\\n").filter(Boolean)}` : `words={${JSON.stringify(lines(p.words))}}`;
      const attrs = [words, propExpr("prefix", node, ctx, registry), propExpr("suffix", node, ctx, registry), propExpr("speed", node, ctx, registry), `as="${lvl === "text" ? "p" : `h${lvl}`}"`].filter(Boolean);
      return `<Typewriter ${attrs.join(" ")}${cls(ctx, node, lvl === "text" ? "el-text el-text--xl" : `el-heading el-h${lvl}`)} />`;
    }
    case "element.countdown": {
      use(ctx, "motion.tsx", "Countdown");
      const attrs = [propExpr("to", node, ctx, registry), p.labels === false ? "labels={false}" : "", propExpr("doneText", node, ctx, registry)].filter(Boolean);
      return `<Countdown ${attrs.join(" ")}${cls(ctx, node, "")} />`;
    }
    case "layout.ticker": {
      const kids = emitChildren(node, ctx, registry) || "{/* add logos or words inside the ticker */}";
      const c = `l-ticker l-ticker--${p.direction === "right" ? "right" : "left"}${p.fade !== false ? " l-ticker--fade" : ""}${p.pauseOnHover !== false ? " l-ticker--pause" : ""}`;
      return `<div${cls(ctx, node, c)}>\n  <div className="l-ticker__track">\n    <div className="l-ticker__group">\n${indent(kids, 6)}\n    </div>\n    <div className="l-ticker__group" aria-hidden="true">\n${indent(kids, 6)}\n    </div>\n  </div>\n</div>`;
    }
    case "layout.accordion":
      return `<details${cls(ctx, node, "l-accordion")}${p.open ? " open" : ""}>\n  <summary className="l-accordion__title"><span>${contentExpr("title", node, ctx)}</span><span className="l-accordion__icon" aria-hidden="true" /></summary>\n${wrap(`  <div className="l-accordion__body">`, indent(emitChildren(node, ctx, registry), 2), `  </div>`)}\n</details>`;
    case "layout.tabs":
      use(ctx, "widgets.tsx", "Tabs");
      return wrap(`<Tabs labels={${JSON.stringify(lines(p.labels))}} variant="${p.variant === "underline" ? "underline" : "pills"}"${cls(ctx, node, "")}>`, emitChildren(node, ctx, registry), `</Tabs>`);
    case "layout.carousel":
      use(ctx, "widgets.tsx", "Carousel");
      return wrap(`<Carousel perView={${num(p.perView, 1)}} gap={${num(p.gap, 16)}} autoplay={${num(p.autoplay, 0)}} arrows={${p.arrows !== false}} dots={${p.dots !== false}}${cls(ctx, node, "")}>`, emitChildren(node, ctx, registry), `</Carousel>`);
    case "component.instance": {
      const def = (ctx.project.components ?? []).find((c) => c.id === p.component);
      const name = def && ctx.compNames.get(def.id);
      if (!def || !name) return `{/* missing component */}`;
      ctx.components.add(def.id);
      const values = (p.values ?? {}) as Record<string, unknown>;
      const attrs: string[] = [];
      for (const prop of def.props) {
        const bound = node.bind?.[`values.${prop.key}`];
        if (bound) { attrs.push(`${prop.key}={${coerce(bindingExpr(bound, ctx), bound, prop.type)}}`); continue; }
        let v = values[prop.key];
        if (v === undefined && prop.type === "link") { const d = propDefault(def, prop); if (typeof d === "string" && isParamRoute(d)) v = d; }
        if (v === undefined) continue;
        if (prop.type === "link" && typeof v === "string") { const rx = routeValueExpr(v, ctx); attrs.push(rx ? `${prop.key}={${rx}}` : jsxAttr(prop.key, v)); continue; }
        if (prop.type === "slot") continue;
        if (prop.type === "icon" && typeof v === "string") ctx.icons.add(v);
        if (prop.type === "color" && typeof v === "string") { attrs.push(jsxAttr(prop.key, colorValue(v))); continue; }
        if (typeof v === "boolean") attrs.push(v ? prop.key : `${prop.key}={false}`);
        else if (typeof v === "number") attrs.push(`${prop.key}={${v}}`);
        else attrs.push(jsxAttr(prop.key, v));
      }
      const vname = pickableVariants(def).find((x) => x.id === p.variant)?.name;
      if (dynamicVariants(ctx.project).has(node.id)) {
        ctx.store.add("ui");
        const names = ["Default", ...pickableVariants(def).map((v) => v.name)];
        attrs.push(`variant={(ui.variants[${JSON.stringify(node.id)}] ?? ${JSON.stringify(vname ?? "Default")}) as ${names.map((x) => JSON.stringify(x)).join(" | ")}}`);
      } else if (vname) attrs.push(jsxAttr("variant", vname));
      if (p.active === true && def.variants.some((v) => v.state === "active")) attrs.push("active");
      if (p.disabled === true && def.variants.some((v) => v.state === "disabled")) attrs.push("disabled");
      for (const ev of def.events ?? []) {
        const act = ((p.events ?? {}) as Record<string, string>)[ev.key];
        if (act && ctx.project.logic.actions.some((a) => a.id === act)) { ctx.usesActions = true; attrs.push(`${eventProp(ev.key)}={() => void actions.${act}(${atArg(ctx) ? `undefined, ${atArg(ctx)}` : ""})}`); }
      }
      const icls = [...classNames(node), needsClass(node) ? nodeClass(node) : ""].filter(Boolean).join(" ");
      if (icls) attrs.push(`className="${icls}"`);
      for (const [k, v] of Object.entries(effectAttrs(node, motionTargets(ctx.project), ctx.project))) attrs.push(`${k}="${v}"`);
      // Slot content: <Card content={<>...</>} />
      for (const fill of node.children ?? []) {
        const sp = slotPropsOf(def).find((x) => x.key === fill.props.slot);
        if (!sp || fill.type !== "component.slot" || !fill.children?.length) continue;
        attrs.push(`${sp.key}={\n  <>\n${indent(emitChildren(fill, ctx, registry), 4)}\n  </>\n}`);
      }
      const one = `<${name}${attrs.length ? " " + attrs.join(" ") : ""} />`;
      return one.length <= 100 && !one.includes("\n") ? one : `<${name}\n${attrs.map((a) => indent(a, 2)).join("\n")}\n/>`;
    }
  }
  const tpl = BLOCK_TEMPLATES[node.type];
  if (!tpl) {
    ctx.warnings.push({ level: "warning", path: node.id, message: `No React renderer for ${node.type} yet; skipped` });
    return `{/* TODO: ${node.type} has no React renderer yet */}`;
  }
  ctx.blocks.add(node.type);
  const def = registry.get(node.type)!;
  // accountRoute reaches the navbar through its UserMenu (below), never as a prop of its own (it'd land on <header>).
  const attrs = Object.keys(def.props).filter((k) => !(node.type === "block.navbar" && k === "accountRoute")).map((k) => propExpr(k, node, ctx, registry)).filter(Boolean) as string[];
  if (node.type === "block.navbar" && node.props.showAccount === true && ctx.project.auth?.enabled) {
    use(ctx, "auth.tsx", "UserMenu");
    const route = String(node.props.accountRoute ?? "/account");
    attrs.push(`account={<UserMenu${route !== "/account" ? " " + jsxAttr("accountRoute", route) : ""} />}`);
  }
  const isRoot = !!ctx.comp && node.id === ctx.comp.rootId;
  const own = [...classNames(node), nodeClass(node), ...(isRoot ? [ctx.comp!.base] : [])].join(" ");
  if (isRoot) attrs.push(`className={cx(${JSON.stringify(own)}, VARIANTS[variant], className)}`, ...(ctx.comp!.rootFlags ? [ctx.comp!.rootFlags.trim()] : []), "{...rest}", ...(ctx.comp!.rootStyle ? [ctx.comp!.rootStyle.trim()] : []));
  else if (needsClass(node) || ctx.comp) attrs.push(`className="${own}"`);
  else if (node.classes?.length) attrs.push(`className="${classNames(node).join(" ")}"`);
  for (const [k, v] of Object.entries(effectAttrs(node, motionTargets(ctx.project), ctx.project))) attrs.push(`${k}="${v}"`);
  const oneLine = `<${tpl.component} ${attrs.join(" ")} />`;
  return oneLine.length <= 100 ? oneLine : `<${tpl.component}\n${attrs.map((a) => "  " + a).join("\n")}\n/>`;
}

// ---------------- Files ----------------

function tsType(f: Field, p?: Project): string {
  switch (f.type) {
    case "number": case "currency": return "number";
    case "boolean": return "boolean";
    case "gallery": case "multiReference": return "string[]";
    case "reference": {
      const target = p?.data.collections.find((c) => c.id === f.collection);
      const inner = (target?.fields ?? []).filter((x) => x.type !== "reference" && x.type !== "multiReference").map((x) => `${x.key}?: ${tsType(x)}`);
      return `{ ${["id: string", ...inner].join("; ")} } | null`;
    }
    default: return "string";
  }
}

function emptyValue(f: Field): unknown {
  switch (f.type) {
    case "number": case "currency": return 0;
    case "boolean": return false;
    case "gallery": case "multiReference": return [];
    case "reference": return null;
    default: return "";
  }
}

/** Data files: published records only (drafts never ship), references joined in, scheduled records appear at their time. */
function emitCollection(c: Collection, p: Project): string {
  const typeName = pascal(c.name).replace(/s$/, "") || "Item";
  const refs = c.fields.filter((f) => f.type === "reference" || f.type === "multiReference");
  const fields = [`  id: string;`, ...c.fields.map((f) => `  ${f.key}${f.required ? "" : "?"}: ${tsType(f, p)};`),
    ...refs.filter((f) => f.type === "multiReference").map((f) => `  ${f.key}Items?: ${tsType({ ...f, type: "reference" }, p).replace(/ \| null$/, "")}[];`)];
  const all = rowsOf(fillSlugs(c));
  const kept = all.filter((r) => rowStatus(r, 0) !== "draft");
  const scheduled = kept.some((r) => typeof r[PUBLISH_KEY] === "string" && r[PUBLISH_KEY]);
  if (scheduled) fields.push(`  ${PUBLISH_KEY}?: string;`);
  const shallow = (target: Collection | undefined, row: Row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.includes("@") && !k.startsWith("_") && !(target?.fields ?? []).some((f) => f.key === k && (f.type === "reference" || f.type === "multiReference"))));
  const rows = kept.map((r) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (!k.includes("@") && (k !== STATUS_KEY) && (k !== PUBLISH_KEY || v)) out[k] = v;
    // Required fields always have a value in the export, even when a row left them blank.
    for (const f of c.fields) if (f.required && (out[f.key] === undefined || out[f.key] === null)) out[f.key] = emptyValue(f);
    for (const f of refs) {
      const target = p.data.collections.find((x) => x.id === f.collection);
      const hits = resolveReference(p, f, r[f.key]).map((h) => shallow(target, h));
      if (f.type === "reference") out[f.key] = hits[0] ?? null;
      else { out[f.key] = hits.map((h) => rowLabel(target, h)); out[`${f.key}Items`] = hits; }
    }
    return out;
  });
  const list = JSON.stringify(rows, null, 2);
  const dbT = c.storage === "wren" ? dbTarget(p) : null;
  if (dbT?.slugs[c.id]) {
    const v = camel(c.id);
    return `${HEADER(`Collection: ${c.name} (live in Wren Database)`)}import { liveSource } from "../runtime/db";

export type ${typeName} = {
${fields.join("\n")}
};

/** The records built into the app show first; the database's replace them as soon as they arrive. */
export let ${v}: ${typeName}[] = ${list};

liveSource(${JSON.stringify(dbT)}, ${JSON.stringify(c.id)}, (rows) => { ${v} = rows as unknown as ${typeName}[]; });
`;
  }
  return `${HEADER(`Collection: ${c.name}`)}
export type ${typeName} = {
${fields.join("\n")}
};

${scheduled ? `const ALL: ${typeName}[] = ${list};

/** Scheduled items show up once their publish time has passed. */
export const ${camel(c.id)}: ${typeName}[] = ALL.filter((r) => !r.${PUBLISH_KEY} || Date.parse(r.${PUBLISH_KEY}) <= Date.now());` : `export const ${camel(c.id)}: ${typeName}[] = ${list};`}
`;
}

const fieldTs = (t: string) => (t === "number" ? "number" : t === "boolean" ? "boolean" : "string");
/** Records with known fields get exact types (item.title is a string); free-form ones stay open. */
const recordTs = (s: StateVar) => (s.fields?.length ? `{ ${s.fields.map((f) => `${isIdent(f.key) ? f.key : JSON.stringify(f.key)}: ${fieldTs(f.type)}`).join("; ")} }` : "Record<string, unknown>");
function stateTsType(s: StateVar): string {
  switch (s.type) {
    case "number": return "number";
    case "boolean": return "boolean";
    case "string": return "string";
    case "object": return recordTs(s);
    case "list": return (s.item ?? "object") === "object" ? `Array<${recordTs(s)}>` : `Array<${fieldTs(s.item!)}>`;
  }
}

const hasPersist = (p: Project) => p.logic.state.some((s) => s.persist);
/** Does any formula / rule / style binding read screen.width, screen.height or screen.device? */
export const usesScreen = (p: Project) => /\bscreen\.(width|height|device)\b/.test(JSON.stringify(p));
/** Remembered variables: read once at start, written after every change (JSON in local/session storage). */
function persistBlock(p: Project): string {
  const list = p.logic.state.filter((s) => s.persist);
  if (!list.length) return "";
  return `
/** Variables remembered between visits ("local" = this device, "session" = this tab). */
const REMEMBER: Partial<Record<keyof AppState, "local" | "session">> = ${JSON.stringify(Object.fromEntries(list.map((s) => [s.key, s.persist])))};
const storageKey = (k: string) => \`${(p.name || "app").replace(/[^A-Za-z0-9_-]/g, "").toLowerCase() || "app"}:\${k}\`;
const store = (where: "local" | "session") => (typeof window === "undefined" ? null : where === "local" ? window.localStorage : window.sessionStorage);

function loadState(): AppState {
  const s: AppState = { ...initialState };
  for (const [k, where] of Object.entries(REMEMBER) as [keyof AppState, "local" | "session"][]) {
    try { const raw = store(where)?.getItem(storageKey(String(k))); if (raw !== null && raw !== undefined) (s as Record<string, unknown>)[k] = JSON.parse(raw); } catch { /* keep the starting value */ }
  }
  return s;
}

function saveState(s: AppState) {
  for (const [k, where] of Object.entries(REMEMBER) as [keyof AppState, "local" | "session"][]) {
    try { store(where)?.setItem(storageKey(String(k)), JSON.stringify(s[k])); } catch { /* storage full or blocked */ }
  }
}
`;
}

function emitStore(p: Project): string {
  const fields = p.logic.state.map((s) => `  ${s.key}: ${stateTsType(s)};`).join("\n");
  const init = p.logic.state.map((s) => `  ${s.key}: ${JSON.stringify(s.initial)},`).join("\n");
  return `${HEADER("App state store")}import { createContext, useCallback, useContext, ${usesScreen(p) ? "useEffect, " : ""}useRef, useState, type ReactNode } from "react";

export type AppState = {
${fields}
};

export const initialState: AppState = {
${init}
};
${persistBlock(p)}

/** Open modals + component variants switched by actions. */
export interface UiState {
  modals: string[];
  variants: Record<string, string>;
}

interface StoreValue {
  state: AppState;
  /** Latest state, even inside a running action (React state updates later). */
  getState: () => AppState;
  update: (fn: (s: AppState) => AppState) => void;
  toast: (message: string) => void;
  ui: UiState;
  openModal: (id: string) => void;
  closeModal: (id?: string) => void;
  setVariant: (instance: string, variant: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const ref = useRef<AppState>(${hasPersist(p) ? "loadState()" : "initialState"});
  const [state, setState] = useState<AppState>(ref.current);
  const [ui, setUi] = useState<UiState>({ modals: [], variants: {} });
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const update = useCallback((fn: (s: AppState) => AppState) => { ref.current = fn(ref.current); setState(ref.current);${hasPersist(p) ? " saveState(ref.current);" : ""} }, []);
  const getState = useCallback(() => ref.current, []);
  const toast = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2500);
  }, []);
  const openModal = useCallback((id: string) => setUi((u) => ({ ...u, modals: [...u.modals.filter((m) => m !== id), id] })), []);
  const closeModal = useCallback((id?: string) => setUi((u) => ({ ...u, modals: id ? u.modals.filter((m) => m !== id) : u.modals.slice(0, -1) })), []);
  const setVariant = useCallback((instance: string, variant: string) => setUi((u) => ({ ...u, variants: { ...u.variants, [instance]: variant } })), []);${usesScreen(p) ? `
  // screen.width / screen.height / screen.device are read live: re-render when the window changes size.
  const [, setTick] = useState(0);
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setTick((n) => n + 1)); };
    window.addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", on); };
  }, []);` : ""}
  return (
    <StoreContext.Provider value={{ state, getState, update, toast, ui, openModal, closeModal, setVariant }}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => <div key={t.id} className="toast">{t.message}</div>)}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error("useStore must be used inside <StoreProvider>");
  return v;
}
`;
}

const QUERY = `${HEADER("Collection list helpers: filter, sort, limit + repeat")}import { Fragment, type ReactNode } from "react";

export interface ListQuery {
  sortBy?: string;
  dir?: "asc" | "desc";
  filterField?: string;
  filterOp?: "is" | "isNot" | "contains" | "gt" | "lt";
  filterValue?: string;
  limit?: number;
}

export function query<T extends Record<string, unknown>>(rows: T[], q: ListQuery): T[] {
  let out = rows;
  if (q.filterField) {
    const f = q.filterField;
    const v = q.filterValue ?? "";
    const num = (x: unknown) => (typeof x === "number" ? x : Number(x));
    out = out.filter((r) => {
      const x = r[f];
      switch (q.filterOp ?? "is") {
        case "is": return String(x ?? "") === v;
        case "isNot": return String(x ?? "") !== v;
        case "contains": return String(x ?? "").toLowerCase().includes(v.toLowerCase());
        case "gt": return num(x) > num(v);
        case "lt": return num(x) < num(v);
      }
    });
  }
  if (q.sortBy) {
    const k = q.sortBy;
    const d = q.dir === "desc" ? -1 : 1;
    out = [...out].sort((a, b) => {
      const x = a[k];
      const y = b[k];
      if (typeof x === "number" && typeof y === "number") return (x - y) * d;
      return String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true }) * d;
    });
  }
  if (q.limit && q.limit > 0) out = out.slice(0, q.limit);
  return out;
}

export function Each<T extends { id: string }>({ items, empty, children }: { items: T[]; empty?: ReactNode; children: (item: T, index: number) => ReactNode }) {
  if (!items.length) return <>{empty}</>;
  return <>{items.map((it, i) => <Fragment key={it.id}>{children(it, i)}</Fragment>)}</>;
}
`;

interface StepNeeds { nav: boolean; init: boolean; scope: boolean; at?: boolean; helpers: Set<string>; store: Set<string>; appState: boolean; auth?: boolean; fx?: boolean; anims?: boolean; connect?: boolean; mcp?: boolean; mcpArg?: boolean; shop?: Set<string>; track?: boolean; device?: Set<string>; offline?: boolean; push?: Set<string>; flows?: boolean; db?: boolean }

const varType = (p: Project, key: string) => p.logic.state.find((v) => v.key === key)?.type ?? "string";
const tmpl = (t: string, n: StepNeeds) => (/\{[^{}]+\}/.test(t) ? (n.helpers.add("fill"), (n.scope = true), `fill(${JSON.stringify(t)}, scope())`) : JSON.stringify(t));

function emitSteps(steps: Step[], p: Project, n: StepNeeds, depth = 0): string {
  return steps.map((s) => emitStep(s, p, n, depth)).filter(Boolean).join("\n");
}

function emitStep(s: Step, p: Project, n: StepNeeds, depth: number): string {
  switch (s.kind) {
    case "navigate": n.nav = true; return `navigate(${JSON.stringify(s.to)});`;
    case "openUrl": return `window.open(${tmpl(s.url, n)}, ${JSON.stringify(s.newTab ? "_blank" : "_self")});`;
    case "setState":
      n.store.add("update");
      if (s.formula) {
        n.helpers.add("formula"); n.helpers.add("asType"); n.scope = true; n.appState = true;
        return `update((s) => ({ ...s, ${s.key}: asType(formula(${JSON.stringify(String(s.value ?? ""))}, scope()), ${JSON.stringify(varType(p, s.key))}) as AppState[${JSON.stringify(s.key)}] }));`;
      }
      return `update((s) => ({ ...s, ${s.key}: ${JSON.stringify(s.value)} }));`;
    case "toggleState": n.store.add("update"); return `update((s) => ({ ...s, ${s.key}: !s.${s.key} }));`;
    case "increment": n.store.add("update"); return `update((s) => ({ ...s, ${s.key}: s.${s.key} + ${s.by ?? 1} }));`;
    case "appendItem": n.store.add("update"); n.appState = true; return `if (event && typeof event === "object") update((s) => ({ ...s, ${s.key}: [...s.${s.key}, event as AppState[${JSON.stringify(s.key)}][number]] }));`;
    case "addItem": {
      const sv = p.logic.state.find((v) => v.key === s.key);
      if (!sv || sv.type !== "list") return `// Add item: "${s.key}" isn't a list`;
      n.store.add("update"); n.helpers.add("formula"); n.helpers.add("asType"); n.scope = true; n.appState = true;
      const val = (src: string, t: string) => `asType(formula(${JSON.stringify(src || "''")}, scope()), ${JSON.stringify(t)}) as ${fieldTs(t)}`;
      const record = (sv.item ?? "object") === "object";
      const item = record
        ? `{ ${(sv.fields ?? []).map((f) => `${isIdent(f.key) ? f.key : JSON.stringify(f.key)}: ${val(s.fields?.find((x) => x.key === f.key)?.value ?? "", f.type)}`).join(", ")} }`
        : val(s.value ?? "", sv.item ?? "string");
      const list = s.at === "start" ? `[added, ...s.${s.key}]` : `[...s.${s.key}, added]`;
      return `{
  const added: AppState[${JSON.stringify(s.key)}][number] = ${item};
  update((s) => ({ ...s, ${s.key}: ${list} }));
}`;
    }
    case "removeItem": {
      n.store.add("update"); n.helpers.add("formula"); n.scope = true;
      return `{
  const row = Number(formula(${JSON.stringify(s.index || "index")}, scope()));
  update((s) => ({ ...s, ${s.key}: s.${s.key}.filter((_x, i) => i !== row) }));
}`;
    }
    case "updateItem": {
      const sv = p.logic.state.find((v) => v.key === s.key);
      if (!sv || sv.type !== "list") return `// Change item: "${s.key}" isn't a list`;
      n.store.add("update"); n.helpers.add("formula"); n.helpers.add("asType"); n.scope = true; n.appState = true;
      const record = (sv.item ?? "object") === "object";
      const f = record ? sv.fields?.find((x) => x.key === s.field) : undefined;
      const t = record ? f?.type ?? "string" : sv.item ?? "string";
      const value = `asType(formula(${JSON.stringify(s.value || "''")}, scope()), ${JSON.stringify(t)}) as ${fieldTs(t)}`;
      const next = record && s.field ? `{ ...x, ${isIdent(s.field) ? s.field : JSON.stringify(s.field)}: value }` : "value";
      return `{
  const row = Number(formula(${JSON.stringify(s.index || "index")}, scope()));
  const value = ${value};
  update((s) => ({ ...s, ${s.key}: s.${s.key}.map((x, i) => (i === row ? ${next} : x)) as AppState[${JSON.stringify(s.key)}] }));
}`;
    }
    case "element": n.helpers.add("elementOp"); return s.target ? `elementOp(${JSON.stringify(s.target)}, ${JSON.stringify(s.op)});` : "// Control a layer: pick a layer";
    case "runAction": {
      if (!p.logic.actions.some((a) => a.id === s.action)) return `// Run action: pick an action`;
      if (!String(s.input ?? "").trim()) { n.at = true; return `await actions.${s.action}(event, at);`; }
      n.helpers.add("formula"); n.scope = true;
      return `await actions.${s.action}(formula(${JSON.stringify(String(s.input))}, scope()), at);`;
    }
    case "setField": {
      const sv = p.logic.state.find((v) => v.key === s.key);
      if (!sv || sv.type !== "object" || !s.field) return `// Set field: "${s.key}" isn't an object`;
      n.store.add("update"); n.helpers.add("formula"); n.helpers.add("asType"); n.scope = true;
      const t = sv.fields?.find((x) => x.key === s.field)?.type ?? "string";
      return `{
  const value = asType(formula(${JSON.stringify(s.value || "''")}, scope()), ${JSON.stringify(t)}) as ${fieldTs(t)};
  update((s) => ({ ...s, ${s.key}: { ...s.${s.key}, ${isIdent(s.field) ? s.field : JSON.stringify(s.field)}: value } }));
}`;
    }
    case "clearState": n.store.add("update"); n.init = true; return `update((s) => ({ ...s, ${s.key}: initialState.${s.key} }));`;
    case "showToast": n.store.add("toast"); return `toast(${tmpl(s.message, n)});`;
    case "submitForm": {
      const webhook = p.integrations.find((i) => i.id === (s.integration ?? "webhook"))?.config.url;
      const endpoint = s.endpoint ?? webhook;
      if (!endpoint) return `console.info("Form submitted (no endpoint configured)", event);`;
      n.store.add("toast");
      return `void fetch(${JSON.stringify(endpoint)}, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event ?? {}) }).catch(() => toast("Couldn't send, try again"));`;
    }
    case "if": {
      n.helpers.add("checkRules"); n.scope = true;
      const head = `if (checkRules(${JSON.stringify(s.rules)}, scope()${s.match === "any" ? `, "any"` : ""})) {\n${indent(emitSteps(s.then, p, n, depth) || "// nothing", 2)}\n}`;
      const els = emitSteps(s.else, p, n, depth);
      return els ? `${head} else {\n${indent(els, 2)}\n}` : head;
    }
    case "wait": n.helpers.add("sleep"); return `await sleep(${Math.max(0, Math.round(Number(s.ms) || 0))});`;
    case "repeat": {
      const v = ["i", "j", "k", "l"][depth] ?? `i${depth}`;
      const times = /^\s*\d+\s*$/.test(String(s.times)) ? String(Number(s.times)) : (n.helpers.add("formula"), (n.scope = true), `Number(formula(${JSON.stringify(String(s.times))}, scope()))`);
      return `for (let ${v} = 0; ${v} < ${times}; ${v}++) {\n${indent(emitSteps(s.steps, p, n, depth + 1) || "// nothing", 2)}\n}`;
    }
    case "scrollTo": n.helpers.add("scrollToTarget"); return `scrollToTarget(${JSON.stringify(s.target || "top")});`;
    case "copyText": return `void navigator.clipboard?.writeText(${tmpl(s.text, n)});`;
    case "openModal": n.store.add("openModal"); return `openModal(${JSON.stringify(s.modal)});`;
    case "closeModal": n.store.add("closeModal"); return `closeModal(${s.modal ? JSON.stringify(s.modal) : ""});`;
    case "setVariant": {
      n.store.add("setVariant");
      let inst: Node | undefined;
      for (const v of walkProjectNodes(p)) if (v.id === s.instance) inst = v;
      const def = (p.components ?? []).find((c) => c.id === inst?.props.component);
      const name = def?.variants.find((v) => v.id === s.variant)?.name ?? "Default";
      return `setVariant(${JSON.stringify(s.instance)}, ${JSON.stringify(name)});`;
    }
    case "apiRequest": {
      let call: string;
      let note = "";
      if (s.connection) {
        // A saved request: the base URL, auth + secrets live in src/connections.ts / api/connect (never in the page).
        const c = connectionById(p, s.connection), ep = endpointById(c, s.endpoint);
        if (!c || !ep) return `// API request: pick a saved request (it was removed)`;
        n.connect = true;
        const ins = (s.inputs ?? []).filter((x) => ep.params.some((q) => q.key === x.key) && x.value.trim());
        if (ins.length) { n.helpers.add("formula"); n.scope = true; }
        const insObj = ins.length ? `{ ${ins.map((x) => `${isIdent(x.key) ? x.key : JSON.stringify(x.key)}: formula(${JSON.stringify(x.value)}, scope())`).join(", ")} }` : "";
        call = `await callEndpoint(${JSON.stringify(c.id)}, ${JSON.stringify(ep.id)}${insObj ? `, ${insObj}` : ""})`;
        // Offline mode: reads remember their last good reply (keyed by the request + its inputs).
        if (offlineOf(p).cache && (ep.method ?? "GET") === "GET") { n.offline = true; call = `await remembered(${JSON.stringify(`${c.id}/${ep.id} `)} + JSON.stringify(${insObj || "{}"}), () => ${call.slice(6)})`; }
        note = `// ${connectionName(c).replace(/[\r\n]/g, " ")} › ${ep.name.replace(/[\r\n]/g, " ")}\n`;
      } else {
        n.helpers.add("request");
        const headers = (s.headers ?? []).filter((h) => h.key.trim());
        call = `await request(${JSON.stringify(s.method)}, ${tmpl(s.url, n)}${s.body ? `, ${tmpl(s.body, n)}` : headers.length ? ", undefined" : ""}${headers.length ? `, ${JSON.stringify(Object.fromEntries(headers.map((h) => [h.key, h.value])))}` : ""})`;
        if (offlineOf(p).cache && (s.method || "GET") === "GET") { n.offline = true; call = `await remembered("GET " + ${tmpl(s.url, n)}, () => ${call.slice(6)})`; }
      }
      const maps = (s.map ?? []).filter((m) => m.key);
      let body: string;
      if (maps.length) {
        n.helpers.add("pick"); n.helpers.add("asType"); n.store.add("update"); n.appState = true;
        body = `const response = ${call};\nupdate((s) => ({\n  ...s,\n${maps.map((m) => `  ${m.key}: asType(pick(response, ${JSON.stringify(m.path)}), ${JSON.stringify(varType(p, m.key))}) as AppState[${JSON.stringify(m.key)}],`).join("\n")}\n}));`;
      } else body = `${call};`;
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast("Something went wrong. Please try again.");`);
      return `${note}try {\n${indent(body, 2)}\n} catch {\n${indent(fail, 2)}\n}`;
    }
    case "loadOrders": {
      if (p.store?.enabled && p.store.orders === "firebase" && p.auth?.enabled && p.auth.backend === "firebase") {
        n.shop ??= new Set(); n.shop.add("myOrdersFirestore"); n.auth = true; n.store.add("update"); n.appState = true;
        return `{\n  const rows = await myOrdersFirestore(CATALOG, ${JSON.stringify(String(p.auth.config.projectId ?? ""))}, await auth.adapter.token?.(), auth.getUser()?.email);\n  update((x) => ({ ...x, ${s.key}: rows as unknown as AppState[${JSON.stringify(s.key)}] }));\n}`;
      }
      if (!p.store?.enabled || p.auth?.backend !== "supabase") return `// Load my orders: needs the store + Supabase sign-in (or Firebase orders + Firebase sign-in)`;
      n.shop ??= new Set(); n.shop.add("myOrders"); n.auth = true; n.store.add("update"); n.appState = true;
      return `{\n  const rows = await myOrders(CATALOG, import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, await auth.adapter.token?.());\n  update((x) => ({ ...x, ${s.key}: rows as unknown as AppState[${JSON.stringify(s.key)}] }));\n}`;
    }
    case "addToCart": case "updateCart": case "clearCart": case "applyCoupon": case "setShipping": case "checkout": {
      if (!p.store?.enabled) return `// ${s.kind}: turn the store on first`;
      n.shop ??= new Set();
      n.store.add("getState"); n.store.add("update"); n.appState = true;
      const fx = (src: string | undefined, fallback = "undefined") => (src?.trim() ? (n.helpers.add("formula"), (n.scope = true), `formula(${JSON.stringify(src)}, scope())`) : fallback);
      const put = (r: string) => `update((x) => ({ ...x, cart: ${r}.cart as unknown as AppState["cart"], order: ${r}.order as unknown as AppState["order"] }));`;
      switch (s.kind) {
        case "addToCart": n.shop.add("addLine"); return `{\n  const s = getState();\n  const r = addLine(CATALOG, s.cart, s.order, ${fx(s.product)}, ${fx(s.variant)}, ${fx(s.qty, "1")});\n  ${put("r")}\n}`;
        case "updateCart": n.shop.add("setLineQty"); return `{\n  const s = getState();\n  const r = setLineQty(CATALOG, s.cart, s.order, ${fx(s.line, "0")}, ${fx(s.qty, "0")});\n  ${put("r")}\n}`;
        case "applyCoupon": n.shop.add("withCoupon"); return `{\n  const s = getState();\n  const r = await withCoupon(CATALOG, s.cart, s.order, ${fx(s.code, '""')});\n  ${put("r")}\n}`;
        case "setShipping": {
          n.shop.add("reprice");
          const parts = [s.country?.trim() && `country: String(${fx(s.country)} ?? "").toUpperCase()`, s.region?.trim() && `region: String(${fx(s.region)} ?? "")`, s.rate?.trim() && `shippingRate: String(${fx(s.rate)} ?? "")`].filter(Boolean);
          return `{\n  const s = getState();\n  const r = reprice(CATALOG, s.cart, s.order, { ${parts.join(", ")} });\n  ${put("r")}\n}`;
        }
        case "clearCart":
          n.shop.add("reprice");
          if (s.finish) { n.shop.add("finishReturn"); return `{\n  const how = await finishReturn("", APP_SCHEME);\n  const s = getState();\n  if (how !== "none") {\n    const r = reprice(CATALOG, how === "paid" ? [] : s.cart, s.order, { coupon: "", couponTerms: null });\n    update((x) => ({ ...x, cart: r.cart as unknown as AppState["cart"], order: { ...r.order, status: how, message: how === "paid" ? "Thanks! Your order is confirmed." : "We couldn't confirm that payment." } as unknown as AppState["order"] }));\n  }\n}`; }
          return `{\n  const s = getState();\n  const r = reprice(CATALOG, [], s.order, { coupon: "", couponTerms: null });\n  ${put("r")}\n}`;
        case "checkout": {
          n.shop.add("startCheckout"); n.shop.add("reprice"); n.nav = true;
          const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast(e instanceof Error ? e.message : "Checkout failed");`);
          return `try {\n  const s = getState();\n  update((x) => ({ ...x, order: { ...x.order, status: "paying", message: "" } }));\n  const how = await startCheckout(${s.provider ? JSON.stringify(s.provider) : "undefined"}, s.cart, s.order${s.email?.trim() ? `, String(${fx(s.email)} ?? "")` : ""});\n  if (how === "paid") {\n    const r = reprice(CATALOG, [], getState().order, { coupon: "", couponTerms: null, status: "paid" });\n    update((x) => ({ ...x, cart: r.cart as unknown as AppState["cart"], order: { ...r.order, status: "paid" } as unknown as AppState["order"] }));\n    navigate(STORE_SUCCESS);\n  }\n} catch (e) {\n  update((x) => ({ ...x, order: { ...x.order, status: "", message: e instanceof Error ? e.message : "Checkout failed" } }));\n${indent(fail, 2)}\n}`;
        }
      }
      return "";
    }
    case "runFlow": {
      const f = flowById(p, s.flow);
      if (!f) return `// Run workflow: pick a workflow`;
      if (f.trigger.kind === "schedule" || (f.trigger.kind === "webhook" && f.trigger.key)) return `// Run workflow: ${f.name.replace(/[\r\n]/g, " ")} can't be run from a page (${f.trigger.kind === "schedule" ? "it's scheduled" : "it needs its key"})`;
      n.flows = true;
      const input = s.input?.trim() ? (n.helpers.add("formula"), (n.scope = true), `formula(${JSON.stringify(s.input)}, scope())`) : "event";
      const call = `await callFlow(${JSON.stringify(f.trigger.path)}, ${input})`;
      const note = `// ${f.name.replace(/[\r\n]/g, " ")} (backend workflow, runs on the server at /api/flows/${f.trigger.path})\n`;
      const maps = (s.map ?? []).filter((m) => m.key);
      let body: string;
      if (maps.length) {
        n.helpers.add("pick"); n.helpers.add("asType"); n.store.add("update"); n.appState = true;
        body = `const response = ${call};\nupdate((s) => ({\n  ...s,\n${maps.map((m) => `  ${m.key}: asType(${m.path.trim() ? `pick(response, ${JSON.stringify(m.path)})` : "response"}, ${JSON.stringify(varType(p, m.key))}) as AppState[${JSON.stringify(m.key)}],`).join("\n")}\n}));`;
      } else body = `${call};`;
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast("Something went wrong. Please try again.");`);
      return `${note}try {\n${indent(body, 2)}\n} catch {\n${indent(fail, 2)}\n}`;
    }
    case "dbLoad": case "dbAdd": case "dbUpdate": case "dbDelete": {
      const label = s.kind === "dbLoad" ? "Load records" : s.kind === "dbAdd" ? "Add record" : s.kind === "dbUpdate" ? "Change record" : "Delete record";
      const t = dbTarget(p), c = p.data.collections.find((x) => x.id === s.collection);
      if (!t || !c || !t.slugs[c.id]) return `// ${label}: put the collection in Wren Database first (Data → Live in Wren Database)`;
      n.db = true; n.helpers.add("formula"); n.scope = true;
      if (p.auth?.enabled) n.auth = true;
      const fx = (src: string | undefined) => (src?.trim() ? `formula(${JSON.stringify(src)}, scope())` : "undefined");
      const tok = p.auth?.enabled ? "await dbToken()" : "null";
      const col = JSON.stringify(c.id);
      const data = () => `{ ${("fields" in s ? s.fields : []).filter((x) => x.key).map((x) => `${isIdent(x.key) ? x.key : JSON.stringify(x.key)}: ${fx(x.value)}`).join(", ")} }`;
      let body: string;
      if (s.kind === "dbLoad") {
        n.store.add("update"); n.appState = true;
        const where = (s.where ?? []).filter((w) => w.field);
        const q = [s.mine && "mine: true", where.length && `where: { ${where.map((w) => `${isIdent(w.field) ? w.field : JSON.stringify(w.field)}: String(${fx(w.value)} ?? "")`).join(", ")} }`, s.search?.trim() && `q: String(${fx(s.search)} ?? "")`, s.sort && `sort: ${JSON.stringify(s.sort)}`, s.dir && `dir: ${JSON.stringify(s.dir)} as const`, `limit: ${s.limit ?? 100}`].filter(Boolean).join(", ");
        body = `const rows = await dbCall(DB, { op: "load", collection: ${col}, query: { ${q} } }, ${tok});\nupdate((x) => ({ ...x, ${s.key}: rows as AppState[${JSON.stringify(s.key)}] }));`;
      } else if (s.kind === "dbAdd") {
        body = `const row = await dbCall(DB, { op: "add", collection: ${col}, data: ${data()} }, ${tok});`;
        if (s.key) { n.store.add("update"); n.appState = true; body += `\nupdate((x) => ({ ...x, ${s.key}: row as AppState[${JSON.stringify(s.key)}] }));`; }
        body += `\ntouched(DB, ${col}, dbToken);`;
      } else if (s.kind === "dbUpdate") body = `await dbCall(DB, { op: "update", collection: ${col}, id: String(${fx(s.id)} ?? ""), data: ${data()} }, ${tok});\ntouched(DB, ${col}, dbToken);`;
      else body = `await dbCall(DB, { op: "delete", collection: ${col}, id: String(${fx(s.id)} ?? "") }, ${tok});\ntouched(DB, ${col}, dbToken);`;
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast(e instanceof Error ? e.message : "Something went wrong. Please try again.");`);
      return `// ${label} · ${c.name.replace(/[\r\n]/g, " ")} (Wren Database: who may do this is checked on the server)\ntry {\n${indent(body, 2)}\n} catch (e) {\n${indent(fail, 2)}\n}`;
    }
    case "flowSet": case "sendEmail": case "sendPush": case "respond": case "log":
      return `// ${s.kind}: only runs in a backend workflow`;
    case "mcpTool": {
      const c = p.integrations.find((x) => x.id === s.connection && (x.provider ?? x.id) === "mcp");
      if (!c || !s.tool) return `// Use MCP tool: pick a server + tool`;
      const t = c.mcp?.tools.find((x) => x.name === s.tool);
      n.mcp = true;
      const ins = (s.args ?? []).filter((x) => x.key && x.value.trim());
      if (ins.length) { n.helpers.add("formula"); n.scope = true; n.mcpArg = true; }
      const argSrc = ins.map((x) => `${isIdent(x.key) ? x.key : JSON.stringify(x.key)}: arg(formula(${JSON.stringify(x.value)}, scope()), ${JSON.stringify(t?.params.find((q) => q.key === x.key)?.type ?? "string")})`).join(", ");
      const call = `await callMcp(${JSON.stringify(c.id)}, ${JSON.stringify(s.tool)}${ins.length ? `, { ${argSrc} }` : ""})`;
      const note = `// ${connectionName(c).replace(/[\r\n]/g, " ")} › ${s.tool.replace(/[\r\n]/g, " ")} (MCP, runs through api/mcp-call)\n`;
      const maps = (s.map ?? []).filter((m) => m.key);
      let body: string;
      if (maps.length) {
        n.helpers.add("pick"); n.helpers.add("asType"); n.store.add("update"); n.appState = true;
        body = `const response = ${call};\nupdate((s) => ({\n  ...s,\n${maps.map((m) => `  ${m.key}: asType(pick(response, ${JSON.stringify(m.path)}), ${JSON.stringify(varType(p, m.key))}) as AppState[${JSON.stringify(m.key)}],`).join("\n")}\n}));`;
      } else body = `${call};`;
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast("Something went wrong. Please try again.");`);
      return `${note}try {\n${indent(body, 2)}\n} catch {\n${indent(fail, 2)}\n}`;
    }
    // ---- v1.1k device features (runtime/device: the browser here, native versions on phones) ----
    case "takePhoto": case "getLocation": {
      if (!s.key) return `// ${s.kind === "takePhoto" ? "Take photo" : "Get location"}: pick a variable`;
      (n.device ??= new Set()).add(s.kind); n.store.add("update"); n.appState = true;
      const got = s.kind === "takePhoto" ? `const photo = await takePhoto(${JSON.stringify(s.source ?? "camera")});
if (photo) update((st) => ({ ...st, ${s.key}: photo as AppState[${JSON.stringify(s.key)}] }));` : `const place = await getLocation();
update((st) => ({ ...st, ${s.key}: place as unknown as AppState[${JSON.stringify(s.key)}] }));`;
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : (n.store.add("toast"), `toast(e instanceof Error ? e.message : "That didn't work. Please try again.");`);
      return `try {
${indent(got, 2)}
} catch (e) {
${s.onError?.length ? "  void e;\n" : ""}${indent(fail, 2)}
}`;
    }
    case "haptic": (n.device ??= new Set()).add("haptic"); return `haptic(${JSON.stringify(s.style)});`;
    case "biometric": {
      (n.device ??= new Set()).add("biometric");
      const head = `if (await biometric(${tmpl(s.reason || "Confirm it's you", n)})) {\n${indent(emitSteps(s.then, p, n, depth) || "// nothing", 2)}\n}`;
      const els = emitSteps(s.else, p, n, depth);
      return els ? `${head} else {\n${indent(els, 2)}\n}` : head;
    }
    case "sendNotification": {
      (n.device ??= new Set()).add("sendNotification"); n.store.add("toast");
      const delay = !s.delay || /^\s*0?\s*$/.test(s.delay) ? "0" : /^\s*\d+\s*$/.test(s.delay) ? String(Number(s.delay)) : (n.helpers.add("formula"), (n.scope = true), `Number(formula(${JSON.stringify(s.delay)}, scope())) || 0`);
      return `await sendNotification(${tmpl(s.title, n)}, ${tmpl(s.body ?? "", n)}, ${delay}).catch((e: Error) => toast(e.message));`;
    }
    case "share": {
      (n.device ??= new Set()).add("share"); n.store.add("toast");
      const parts = [s.title && `title: ${tmpl(s.title, n)}`, s.text && `text: ${tmpl(s.text, n)}`, s.url && `url: ${tmpl(s.url, n)}`].filter(Boolean).join(", ");
      return `if ((await share({ ${parts} })) === "copied") toast("Link copied");`;
    }
    // ---- v1.1k-3 push notifications (runtime/push: Web Push here, Expo push on phones) ----
    case "enablePush": {
      (n.push ??= new Set()).add("enablePush"); n.store.add("toast");
      const topics = s.topics?.trim() ? `${tmpl(s.topics, n)}.split(",").map((t) => t.trim()).filter(Boolean)` : "[]";
      const who = p.auth?.enabled ? ((n.auth = true), "await auth.adapter.token?.()") : "null";
      const fail = s.onError?.length ? emitSteps(s.onError, p, n, depth) : `toast(e instanceof Error ? e.message : "Couldn't turn on notifications");`;
      // A "no" (or a browser without push) stops the action: its On error steps run instead of the rest.
      return `try {
  await enablePush(${topics}, ${who});
} catch (e) {
${s.onError?.length ? "  void e;\n" : ""}${indent(fail, 2)}
  return;
}`;
    }
    case "disablePush": (n.push ??= new Set()).add("disablePush"); return `await disablePush().catch(() => {});`;
    case "signIn":
      n.auth = true;
      return s.provider ? `await auth.signInWith(${JSON.stringify(s.provider)});` : `auth.requireSignIn();`;
    case "signOut":
      n.auth = true;
      return `await auth.signOut();`;
    case "track": {
      if (!s.event.trim()) return "// Track event: name the event";
      n.track = true;
      const props = (s.props ?? []).filter((x) => x.key.trim() && x.value.trim());
      if (props.length) { n.helpers.add("formula"); n.scope = true; }
      return `track(${JSON.stringify(s.event.trim())}${props.length ? `, { ${props.map((x) => `${isIdent(x.key) ? x.key : JSON.stringify(x.key)}: formula(${JSON.stringify(x.value)}, scope())`).join(", ")} }` : ""});`;
    }
    case "emitEvent":
      // Components pass { emit } when they run an action; on a page there's nothing to tell.
      return `(event as { emit?: (name: string) => void } | undefined)?.emit?.(${JSON.stringify(s.event)});`;
    case "playAnimation": {
      const mode = s.mode ?? "play";
      if (!s.target) return "// Play animation: pick a layer to animate";
      n.fx = true;
      if (mode === "stop") return `void playAnimation(${JSON.stringify(s.target)}, undefined, "stop");`;
      const a = animationById(p, s.animation);
      if (!a) return "// Play animation: pick an animation from the Motion library";
      n.anims = true;
      return `await playAnimation(${JSON.stringify(s.target)}, ANIMATIONS[${JSON.stringify(a.id)}]${mode !== "play" ? `, ${JSON.stringify(mode)}` : ""}); // ${a.name.replace(/[\r\n*/]/g, " ")}`;
    }
  }
}

/** MCP tools each connection's steps call (only these can run through api/mcp-call). */
function mcpToolsUsed(p: Project, steps?: Iterable<Step>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  if (steps) { for (const s of steps) if (s.kind === "mcpTool" && s.connection && s.tool) { const c = p.integrations.find((x) => x.id === s.connection && (x.provider ?? x.id) === "mcp" && x.api); if (c) { if (!out.has(c.id)) out.set(c.id, new Set()); out.get(c.id)!.add(s.tool); } } return out; }
  for (const s of walkSteps(p)) if (s.kind === "mcpTool" && s.connection && s.tool) {
    const c = p.integrations.find((x) => x.id === s.connection && (x.provider ?? x.id) === "mcp" && x.api);
    if (!c) continue;
    if (!out.has(c.id)) out.set(c.id, new Set());
    out.get(c.id)!.add(s.tool);
  }
  return out;
}

function readmeStore(p: Project): string {
  const st = p.store!;
  const names = st.payments.map((x) => PAYMENT_INFO[x].label).join(", ");
  const gw = storeGateways(p, (c) => envPrefix(p, c));
  if (st.payments.length && st.payments.every((x) => gw[x])) {
    const sb = storeSupabase(p);
    return `\n## Store\n\n${st.products.length} product${st.products.length === 1 ? "" : "s"} in ${st.currency}. Payments: ${names}, connected in Wren with one click. Every payment call runs through Wren Connect, which signs it for your account, so this app holds no payment keys. Prices, coupons, tax and shipping are checked again on the server (\`api/checkout\`), so a changed page can't change what anyone pays.\n\n1. Copy \`.env.local\` (Wren filled it in) into your host's env vars and set \`SITE_URL\`.\n2. Paid orders are confirmed on the return page with the provider itself: no webhooks to set up. Set \`ORDERS_WEBHOOK_URL\` to get every paid order (Zapier, Make, n8n or your own server).\n${sb ? `3. Orders + stock are saved in your Supabase project (${sb.ref}), which Wren set up when you connected it.\n` : ""}`;
  }
  return `\n## Store\n\n${st.products.length} product${st.products.length === 1 ? "" : "s"} in ${st.currency}. Payments: ${names || "none switched on yet"}. Prices, coupons, tax and shipping are checked again on the server (\`api/checkout\`), so a changed page can't change what anyone pays.\n\n1. Put the keys from \`.env.example\` in your host's env vars (test keys first).\n2. Point the payment webhooks at \`https://<your-domain>/api/commerce-webhook\`${st.payments.includes("stripe") ? " (Stripe: event checkout.session.completed)" : ""}${st.payments.includes("razorpay") ? " (Razorpay: order.paid)" : ""}${st.payments.includes("paypal") ? " (PayPal: PAYMENT.CAPTURE.COMPLETED)" : ""}.\n3. Set \`ORDERS_WEBHOOK_URL\` to get every paid order (Zapier, Make, n8n or your own server). Digital files go out with the order.\n4. Optional: run \`supabase/wren-store.sql\` in your Supabase project and set \`SUPABASE_URL\` + \`SUPABASE_SERVICE_ROLE_KEY\`. Orders are saved once (repeat webhooks are ignored), stock counts down, and signed-in buyers can load their own orders ("Load my orders" step).\n`;
}

function readmeMcp(p: Project, conns: IntegrationRef[], tools: { name: string; label: string }[]): string {
  let t = "\n## MCP\n";
  if (conns.length) t += `\nActions use tools from ${conns.map((c) => `**${connectionName(c)}**`).join(", ")}. They run in \`api/mcp-call\` (your server function), so tokens never reach the browser. Set the env vars in \`.env.example\` on your host${conns.some((c) => c.api?.auth === "oauth2") ? "; for OAuth servers run `npm run connect -- <name>` once to get the refresh token" : ""}.\n`;
  if (tools.length) {
    const tok = usesToken(p), mem = usesMembers(p);
    const how = mem && tok ? " Agents connect either with `Authorization: Bearer $MCP_TOKEN` or by signing in as one of your members" : mem ? " Agents connect by signing in as one of your members" : tok ? " with `Authorization: Bearer $MCP_TOKEN`" : "";
    t += `\nThis app is an MCP server too: \`https://<your-domain>/api/mcp\`.${how}${mem ? ` (OAuth 2.1: the agent opens \`/mcp/authorize\` on your site, the member signs in as usual and taps Allow${appMcpOf(p).memberRoles?.length ? `; only ${appMcpOf(p).memberRoles!.join(", ")} can` : ""}). Set \`MCP_AUTH_SECRET\` (long + random) on Vercel / Netlify; Wren Hosting sets it for you. Change it to sign every agent out.` : "."} Tools: ${tools.map((x) => `\`${x.name}\``).join(", ")}.\n${tools.some((x) => x.name.startsWith("submit_")) ? "\nForm tools (`submit_…`) check answers like the site does, then send to the form's webhook and emails. File and signature fields can't come through MCP.\n" : ""}\nClaude Desktop / Cursor config:\n\n\`\`\`json\n${JSON.stringify({ mcpServers: { [slugTool(p.name)]: { url: "https://<your-domain>/api/mcp", ...(tok && !mem ? { headers: { Authorization: "Bearer <MCP_TOKEN>" } } : {}) } } }, null, 2)}\n\`\`\`\n`;
  }
  return t;
}

function* walkSteps(p: Project, withFlows = false): Generator<Step> {
  const stack = [...p.logic.actions.flatMap((a) => a.steps), ...(withFlows ? liveFlows(p).flatMap((f) => f.steps) : [])];
  while (stack.length) { const s = stack.pop()!; yield s; if (s.kind === "if") stack.push(...s.then, ...s.else); if (s.kind === "repeat") stack.push(...s.steps); if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout" || s.kind === "runFlow") && s.onError) stack.push(...s.onError); }
}

function* walkProjectNodes(p: Project): Generator<Node> {
  const stack = [...p.pages.map((pg) => pg.root), ...(p.components ?? []).map((c) => c.root)];
  while (stack.length) { const x = stack.pop()!; yield x; stack.push(...(x.children ?? [])); }
}

/** Instances whose variant changes at runtime (a "Set variant" step points at them). */
const dynVariantCache = new WeakMap<Project, Set<string>>();
function dynamicVariants(p: Project): Set<string> {
  let out = dynVariantCache.get(p);
  if (!out) {
    out = new Set();
    const walk = (steps: Step[]) => { for (const s of steps) { if (s.kind === "setVariant") out!.add(s.instance); if (s.kind === "if") { walk(s.then); walk(s.else); } if (s.kind === "repeat") walk(s.steps); if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout") && s.onError) walk(s.onError); } };
    for (const a of p.logic.actions) walk(a.steps);
    dynVariantCache.set(p, out);
  }
  return out;
}

function emitActions(p: Project): { source: string; helpers: Set<string>; auth: boolean; device: Set<string> } {
  const all: StepNeeds = { nav: false, init: false, scope: false, helpers: new Set(), store: new Set(), appState: false, auth: false };
  const authOn = !!p.auth?.enabled;
  const body = p.logic.actions.map((a) => {
    const n: StepNeeds = { nav: false, init: false, scope: false, helpers: all.helpers, store: all.store, appState: false, auth: false };
    const steps = emitSteps(a.steps, p, n) || "// no steps yet";
    all.nav ||= n.nav; all.init ||= n.init; all.appState ||= n.appState; all.fx ||= n.fx; all.anims ||= n.anims; all.connect ||= n.connect; all.mcp ||= n.mcp; all.mcpArg ||= n.mcpArg; all.track ||= n.track; for (const x of n.device ?? []) (all.device ??= new Set()).add(x); for (const x of n.push ?? []) (all.push ??= new Set()).add(x); all.offline ||= n.offline; all.flows ||= n.flows; all.db ||= n.db; for (const x of n.shop ?? []) (all.shop ??= new Set()).add(x);
    if (n.scope && authOn) { n.auth = true; all.helpers.add("userScope"); }
    all.auth ||= n.auth;
    const usesEvent = /\bevent\b/.test(steps) || n.scope;
    const isAsync = /\bawait\b/.test(steps);
    const abOn = (p.analytics?.experiments ?? []).length > 0;
    if (n.scope && abOn) all.helpers.add("AB");
    const scope = n.scope ? `\n      const scope = () => ({ state: getState(), event, item: at?.item, index: at?.index${authOn ? ", user: userScope(auth.getUser())" : ""}${abOn ? ", ab: AB" : ""} });` : "";
    if (n.scope) all.store.add("getState");
    return `    /** ${a.name} */\n    ${a.id}: ${isAsync ? "async " : ""}(${usesEvent ? "event" : "_event"}?: unknown${n.scope || n.at ? ", at?: At" : ""}) => {${scope}\n${indent(steps, 6)}\n    },`;
  }).join("\n");
  const storeParts = [...all.store].sort().join(", ");
  const helperLine = all.helpers.size ? `import { ${[...all.helpers].sort().join(", ")} } from "../runtime/logic";\n` : "";
  const storeImport = [all.init && "initialState", "useStore", all.appState && "type AppState"].filter(Boolean).join(", ");
  const dbT = all.db ? dbTarget(p) : null;
  const dbHead = dbT ? `import { dbCall, touched, type DbTarget } from "../runtime/db";\n` : "";
  const dbConst = dbT ? `\n/** Wren Database (records + who may change them live on Wren Connect). */\nconst DB: DbTarget = ${JSON.stringify(dbT)};\n` : "";
  if (dbT && authOn) all.auth = true;
  const source = `${HEADER("Actions built in the visual logic editor")}${dbHead}${all.offline ? `import { remembered } from "../runtime/offline";\n` : ""}${all.device?.size ? `import { ${[...all.device].sort().join(", ")} } from "../runtime/device";\n` : ""}${all.push?.size ? `import { ${[...all.push].sort().join(", ")} } from "../runtime/push";\n` : ""}${all.nav ? `import { useRouter } from "../runtime/router";\n` : ""}${all.fx ? `import { playAnimation } from "../runtime/fx";\n` : ""}${all.anims ? `import { ANIMATIONS } from "../motion";\n` : ""}${all.auth ? `import { useAuth } from "../runtime/auth";\n` : ""}${all.connect ? `import { callEndpoint } from "../connections";\n` : ""}${all.flows ? `import { callFlow } from "../runtime/flows";\n` : ""}${all.mcp ? `import { ${all.mcpArg ? "arg, callMcp" : "callMcp"} } from "../runtime/mcp";\n` : ""}${all.track ? `import { track } from "../runtime/analytics";\n` : ""}${all.shop?.size ? `import { ${[...all.shop].sort().join(", ")} } from "../runtime/commerce";\nimport { CATALOG${all.shop.has("startCheckout") ? ", STORE_SUCCESS" : ""}${all.shop.has("finishReturn") ? ", APP_SCHEME" : ""} } from "../store";\n` : ""}${helperLine}import { ${storeImport} } from "../runtime/store";

${dbConst}/** Inside a repeater (or collection list) actions also get the row they were fired from. */
export interface At { item?: unknown; index?: number }
export type ActionFn = (event?: unknown, at?: At) => void | Promise<void>;

export function useActions(): Record<string, ActionFn> {
${all.nav ? "  const { navigate } = useRouter();\n" : ""}${all.auth ? "  const auth = useAuth();\n" : ""}${dbT ? (authOn ? "  const dbToken = async () => (await auth.adapter.token?.().catch(() => null)) ?? null;\n" : "  const dbToken = async () => null;\n") : ""}${storeParts ? `  const { ${storeParts} } = useStore();\n` : "  useStore();\n"}  const actions: Record<string, ActionFn> = {
${body}
  };
  return actions;
}
`;
  return { source, helpers: all.helpers, auth: !!all.auth, device: all.device ?? new Set<string>() };
}

function pageComponentName(pg: Page, used: Set<string>): string {
  let base = `${pascal(pg.name)}Page`;
  let n = 2;
  while (used.has(base)) base = `${pascal(pg.name)}${n++}Page`;
  used.add(base);
  return base;
}

function newCtx(p: Project, warnings: Issue[], compNames: Map<string, string>): PageCtx {
  return { project: p, blocks: new Set(), collections: new Set(), components: new Set(), compNames, usesActions: false, usesState: false, usesLink: false, usesQuery: false, runtime: new Map(), icons: new Set(), store: new Set(), usesUser: false, warnings, depth: 0 };
}

function userHook(ctx: PageCtx): string {
  return ctx.usesUser ? "  const { user } = useAuth();" : "";
}

function storeHook(ctx: PageCtx): string {
  const names = [...(ctx.usesState ? ["state"] : []), ...[...ctx.store].sort()];
  return names.length ? `  const { ${names.join(", ")} } = useStore();` : "";
}

function importLines(ctx: PageCtx, base: "../" | "../../", extraRouter: string[] = []): string[] {
  const imports: string[] = [];
  const router = [...(ctx.usesLink ? ["Link"] : []), ...(ctx.usesSwitcher ? ["LocaleSwitcher"] : []), ...extraRouter];
  if (router.length) imports.push(`import { ${router.join(", ")} } from "${base}runtime/router";`);
  if (ctx.usesQuery) imports.push(`import { Each, query } from "${base}runtime/query";`);
  if (ctx.usesState || ctx.store.size) imports.push(`import { useStore } from "${base}runtime/store";`);
  if (ctx.usesActions) imports.push(`import { useActions } from "${base}logic/actions";`);
  for (const [file, names] of [...ctx.runtime.entries()].sort()) imports.push(`import { ${[...names].sort().join(", ")} } from "${base}runtime/${file.replace(/\.tsx?$/, "")}";`);
  if (ctx.icons.size) imports.push(`import { Icon } from "${base}runtime/icons";`);
  for (const c of [...ctx.collections].sort()) imports.push(`import { ${camel(c)} } from "${base}data/${camel(c)}";`);
  const blockBase = base === "../" ? "../components/" : "../";
  for (const b of [...ctx.blocks].sort()) { const t = BLOCK_TEMPLATES[b]!; imports.push(`import { ${t.component} } from "${blockBase}${t.component}";`); }
  const compBase = base === "../" ? "../components/user/" : "./";
  for (const id of [...ctx.components].sort()) { const n = ctx.compNames.get(id)!; imports.push(`import { ${n} } from "${compBase}${n}";`); }
  for (const id of [...(ctx.codeComps ?? [])].sort()) { const c = codeComponentById(ctx.project, id); if (c) imports.push(`import Code${c.name} from "${base}code/${c.name}";`); }
  return imports;
}

/** HeadData as readable source: one tag per line. */
function headSource(h: { title: string; tags: { tag: string; attrs: Record<string, string>; content?: string }[] }): string {
  const obj = (o: Record<string, string>) => `{ ${Object.entries(o).map(([k, v]) => `${/^[a-z_]+$/i.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;
  const tags = h.tags.map((t) => `    { tag: ${JSON.stringify(t.tag)}, attrs: ${obj(t.attrs)}${t.content !== undefined ? `, content: ${JSON.stringify(t.content)}` : ""} },`);
  return `{\n  title: ${JSON.stringify(h.title)},\n  tags: [\n${tags.join("\n")}\n  ],\n}`;
}

function emitPage(pg: Page, name: string, p: Project, registry: Registry, warnings: Issue[], compNames: Map<string, string>): { source: string; ctx: PageCtx } {
  const ctx = newCtx(p, warnings, compNames);
  const cms = pg.collection ? p.data.collections.find((c) => c.id === pg.collection) : undefined;
  const param = routeParams(pg.route)[0];
  if (cms && param) { ctx.collections.add(cms.id); ctx.item = { v: "item", collection: cms.id }; }
  const jsx = emitNode(pg.root, ctx, registry);
  const liveCols = [...ctx.collections].filter((id) => p.data.collections.find((c) => c.id === id)?.storage === "wren" && !!dbTarget(p)?.slugs[id]).sort();
  if (liveCols.length) use(ctx, "live.ts", "useLive");
  const trg = (pg.triggers ?? []).filter((t) => p.logic.actions.some((a) => a.id === t.action));
  if (trg.length) { ctx.usesActions = true; use(ctx, "logic.tsx", "useTriggers"); }
  if (trg.some((t) => t.kind === "change")) { use(ctx, "logic.tsx", "formula"); ctx.usesState = true; }
  const triggers = trg.length ? `  useTriggers([\n${trg.map((t) => `    { ${[`kind: ${JSON.stringify(t.kind)}`, t.kind === "timer" ? `ms: ${Math.max(50, Number(t.ms) || 1000)}` : "", t.kind === "scroll" ? `percent: ${Number(t.percent ?? 50)}` : "", t.kind === "change" ? `value: formula(${JSON.stringify(String(t.watch ?? "").trim() || "null")}, { state })` : "", t.repeat ? "repeat: true" : "", `run: () => void actions.${t.action}()`].filter(Boolean).join(", ")} },`).join("\n")}\n  ]);` : "";
  use(ctx, "head.ts", "useHead");
  if (cms && param) use(ctx, "head.ts", "fillHead");
  const imports = importLines(ctx, "../", cms && param ? ["useParams"] : []);
  imports.push(`import type { HeadData } from "../runtime/head";`);
  if (cms && param) imports.push(`import NotFoundPage from "./NotFoundPage";`);
  const hooks = [
    liveCols.length && `  useLive(${JSON.stringify(liveCols)});`,
    cms && param && `  const params = useParams();\n  const item = ${camel(cms.id)}.find((r) => String(r.${param} ?? "") === params.${param});`,
    cms && param ? "  useHead(item ? fillHead(HEAD, item) : null);" : "  useHead(HEAD);",
    storeHook(ctx),
    userHook(ctx),
    ctx.usesActions && "  const actions = useActions();",
    triggers,
    cms && param && "  if (!item) return <NotFoundPage />;",
  ].filter(Boolean).join("\n");
  const headConst = `/** <head> for this page${cms ? ` ({field} placeholders come from the ${cms.name} item)` : ""}: title, description, share card, structured data. */\nconst HEAD: HeadData = ${headSource(pageHeadData(p, pg))};\n\n`;
  const source = `${HEADER(`Page: ${pg.name} (${pg.route})${cms ? `, one per ${cms.name} item` : ""}`)}${imports.join("\n")}${imports.length ? "\n\n" : ""}${headConst}export default function ${name}() {
${hooks}${hooks ? "\n" : ""}  return (
${indent(jsx, 4)}
  );
}
`;
  return { source, ctx };
}

const COMP_TS: Record<ComponentProp["type"], string> = { text: "string", image: "string", link: "string", number: "number", boolean: "boolean", option: "string", icon: "string", color: "string", slot: "ReactNode" };
const RESERVED_NAMES = new Set(["Link", "Each", "Fragment", "NotFoundPage", "App", "Routes", ...Object.values(BLOCK_TEMPLATES).map((t) => t.component)]);

export function componentNames(p: Project): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const c of p.components ?? []) {
    let base = pascal(c.name);
    if (!/^[A-Z]/.test(base)) base = `C${base}`;
    if (RESERVED_NAMES.has(base)) base = `${base}Component`;
    let n = base; let i = 2;
    while (used.has(n)) n = `${base}${i++}`;
    used.add(n);
    out.set(c.id, n);
  }
  return out;
}

/** "select" → "onSelect" */
const eventProp = (key: string) => `on${key.charAt(0).toUpperCase()}${key.slice(1)}`;

function emitComponent(def: ComponentDef, name: string, p: Project, registry: Registry, warnings: Issue[], compNames: Map<string, string>): { source: string; ctx: PageCtx } {
  const ctx = newCtx(p, warnings, compNames);
  const over = new Map<string, Map<string, string>>();
  const visible = new Map<string, string>();
  const opt = new Map<string, Map<string, string>>();
  const slots = new Map<string, string>();
  const vars: string[] = [];
  for (const prop of def.props) {
    for (const t of prop.targets) {
      if (t.kind === "visible") { visible.set(t.nodeId, visible.has(t.nodeId) ? `${visible.get(t.nodeId)} && ${prop.key}` : prop.key); continue; }
      if (t.kind === "slot") { slots.set(t.nodeId, prop.key); continue; }
      if (t.kind === "style") { if (!vars.some((v) => v.endsWith(`: ${prop.key}`))) vars.push(`${JSON.stringify(cpVar(def.id, prop.key))}: ${prop.key}`); continue; }
      if (prop.type === "option" || prop.type === "icon") {
        const m = opt.get(t.nodeId) ?? new Map<string, string>();
        m.set(t.path, prop.key);
        opt.set(t.nodeId, m);
        continue;
      }
      if (t.path.includes(".")) { warnings.push({ level: "warning", path: `components.${def.id}`, message: `Prop "${prop.label}" targets a nested field; the React export uses the master value` }); continue; }
      const m = over.get(t.nodeId) ?? new Map<string, string>();
      m.set(t.path, prop.key);
      over.set(t.nodeId, m);
    }
  }
  const rootStyle = vars.length ? ` style={{ ${vars.join(", ")} } as CSSProperties}` : "";
  const hasActive = def.variants.some((v) => v.state === "active"), hasDisabled = def.variants.some((v) => v.state === "disabled");
  const events = def.events ?? [];
  const rootFlags = `${hasActive ? ` data-active={active ? "true" : undefined}` : ""}${hasDisabled ? ` aria-disabled={disabled ? "true" : undefined}` : ""}`;
  // Gliding layers need a DOM root (block roots render through their own component, so they only restyle).
  const flip = !!def.layoutMotion && def.variantMotion !== "off" && !def.root.type.startsWith("block.");
  ctx.comp = { def, rootId: def.root.id, over, visible, opt, slots, base: componentClass(def.id), rootStyle, events: events.length > 0, rootFlags, flip };
  if (flip) use(ctx, "flip.ts", "useVariantFlip");
  const jsx = emitNode(def.root, ctx, registry);
  const reactTypes = [vars.length ? "CSSProperties" : "", slots.size ? "ReactNode" : ""].filter(Boolean);
  const imports = [...(reactTypes.length ? [`import type { ${reactTypes.join(", ")} } from "react";`] : []), `import { cx, type BlockRest } from "../_block";`, ...importLines(ctx, "../../")];
  const picks = pickableVariants(def);
  const variants = ["Default", ...picks.map((v) => v.name)];
  const vType = `${name}Variant`;
  const fields = def.props.map((x) => `  ${x.key}?: ${x.type === "option" && x.options?.length ? x.options.map((o) => JSON.stringify(o)).join(" | ") : COMP_TS[x.type]};`);
  const defaults = def.props.map((x) => {
    if (x.type === "slot" || x.type === "color") return x.key;
    const d = propDefault(def, x);
    return d === undefined ? x.key : `${x.key} = ${JSON.stringify(x.type === "number" ? Number(d ?? 0) : x.type === "boolean" ? d !== false : String(d ?? ""))}`;
  });
  const c = ctx.comp;
  const emitFn = !events.length ? "" : c.emitUsed || c.withEmitUsed ? [
    "  // Events: \"Fire component event\" steps inside run the handler the page wired up.",
    `  const emit = (name: string) => ({ ${events.map((e) => `${JSON.stringify(e.key)}: ${eventProp(e.key)}`).join(", ")} } as Record<string, (() => void) | undefined>)[name]?.();`,
    ...(c.withEmitUsed ? ["  const withEmit = (e?: unknown) => (e && typeof e === \"object\" ? { ...(e as object), emit } : { emit });"] : []),
  ].join("\n") : `  void [${events.map((e) => eventProp(e.key)).join(", ")}]; // fired by actions inside (none wired yet)`;
  const flipHook = flip ? `  // Layers glide to where they sit in the new variant.\n  const flip = useVariantFlip(variant, { duration: ${def.transition ?? 200}, easing: ${JSON.stringify(easingCss(def.easing))}${p.motion?.reducedMotion === "ignore" ? `, reducedMotion: "ignore"` : ""} });` : "";
  const hooks = [storeHook(ctx), userHook(ctx), ctx.usesActions && "  const actions = useActions();", emitFn, flipHook].filter(Boolean).join("\n");
  const source = `${HEADER(`Component: ${def.name}`)}${imports.join("\n")}

export type ${vType} = ${variants.map((v) => JSON.stringify(v)).join(" | ")};

const VARIANTS: Record<${vType}, string> = {
${variants.map((v, i) => `  ${JSON.stringify(v)}: ${JSON.stringify(i === 0 ? "" : variantClass(def.id, picks[i - 1]!.id))},`).join("\n")}
};

export interface ${name}Props {
${[...fields, `  variant?: ${vType};`, ...(hasActive ? ["  /** Shows the Active state. */", "  active?: boolean;"] : []), ...(hasDisabled ? ["  /** Shows the Disabled state. */", "  disabled?: boolean;"] : []), ...events.map((e) => `  /** ${e.label} */\n  ${eventProp(e.key)}?: () => void;`)].join("\n")}
}

export function ${name}({ ${[...defaults, `variant = "Default"`, ...(hasActive ? ["active"] : []), ...(hasDisabled ? ["disabled"] : []), ...events.map((e) => eventProp(e.key)), "className", "...rest"].join(", ")} }: ${name}Props & BlockRest) {
${hooks}${hooks ? "\n" : ""}  return (
${indent(jsx, 4)}
  );
}
`;
  return { source, ctx };
}

function* walkAll(p: Project): Generator<Node> {
  const stack = [...p.pages.map((pg) => pg.root), ...(p.components ?? []).map((c) => c.root)];
  while (stack.length) { const n = stack.pop()!; yield n; stack.push(...(n.children ?? [])); }
}

/** src/auth/backend.ts: the real backend when its public settings are filled in, else demo sign-in. */
function emitAuthBackend(p: Project, files: Record<string, string>): { source: string; deps: Record<string, string> } {
  const a = p.auth!;
  const be = backendInfo(a.backend);
  const env = (key: string) => be.fields.find((f) => f.key === key)!.env;
  const val = (key: string) => `import.meta.env.${env(key)} || ${JSON.stringify(a.config[key] ?? "")}`;
  if (authConnected(p).connected) {
    const file = a.backend === "supabase" ? "auth-supabase.ts" : "auth-firebase.ts";
    files[`src/auth/${a.backend}.ts`] = HEADER(`${be.label} sign-in adapter`) + RUNTIME_SOURCES[file]!.replace(`from "./auth-core"`, `from "../runtime/auth-core"`);
    const fn = a.backend === "supabase" ? "supabaseAdapter" : "firebaseAdapter";
    const fields = be.fields.map((f) => `  ${f.key}: ${val(f.key)},`).join("\n");
    // Wren Sign-in (v1.0g-2): these buttons go through Wren Connect, so nothing is set up with Google / Microsoft / GitHub.
    const via = brokered(p);
    const routes = Object.fromEntries(via.map((id) => [id, brokerRoute(a.backend, id)]));
    const broker = via.length ? `  // Sign in with ${via.join(", ")} through Wren (no provider setup). Remove this to use ${be.label}'s own providers.\n  broker: { connectUrl: import.meta.env.VITE_WREN_CONNECT_URL || ${JSON.stringify(a.config.connectUrl)}, routes: ${JSON.stringify(routes)} },\n` : "";
    if (Object.values(routes).includes("server")) {
      files["api/_signin.ts"] = HEADER("Wren Sign-in: swaps Wren's identity token for a Supabase session (GitHub)") + SERVER_SOURCES["signin.ts"]!;
      files["api/wren-signin.ts"] = `${HEADER("POST /api/wren-signin: GitHub sign-in for Supabase through Wren (Vercel function)")}import { handleWrenSignin } from "./_signin";\n\nexport async function POST(request: Request): Promise<Response> {\n  return handleWrenSignin(request, { connectUrl: ${JSON.stringify(a.config.connectUrl)} }, process.env);\n}\n`;
    }
    return {
      source: `${HEADER(`Sign-in backend: ${be.label}`)}import { ${fn} } from "./${a.backend}";\n\n// Public client settings (safe in the browser). Override them with ${be.fields.map((f) => f.env).join(" / ")} in .env.local.\nexport const adapter = ${fn}({\n${fields}\n  defaultRole: ${JSON.stringify(a.defaultRole)},\n${broker}});\n`,
      deps: a.backend === "supabase" ? { "@supabase/supabase-js": "^2.45.0" } : { firebase: "^11.0.0" },
    };
  }
  const users = a.testUsers.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, ...(u.avatar ? { avatar: u.avatar } : {}) }));
  return {
    source: `${HEADER("Sign-in backend: demo (no backend connected yet)")}import { demoAdapter } from "../runtime/auth-core";

// Demo sign-in: accounts live in this browser (localStorage) and codes show on screen.
// Connect Supabase or Firebase in the builder (Users) before you publish.
console.warn("Demo sign-in is on. Connect Supabase or Firebase before publishing.");

export const adapter = demoAdapter({
  users: ${indent(JSON.stringify(users, null, 2), 2).trimStart()},
  defaultRole: ${JSON.stringify(a.defaultRole)},
  storage: typeof localStorage === "undefined" ? null : localStorage,
});
`,
    deps: {},
  };
}

function readmeAuth(p: Project): string {
  const a = p.auth!;
  const be = backendInfo(a.backend);
  const conn = authConnected(p).connected;
  const gated = p.pages.filter((pg) => pg.access);
  const via = brokered(p);
  const own = ownGoogle(p);
  return `
## Sign-in
${own ? `\n- **Google** signs in with your own Google login (Google Cloud project \`${own.project}\`), so visitors see your app's name on Google's screen.\n` : ""}${via.length ? `\n- **One-click sign-in:** ${via.map((id) => id[0]!.toUpperCase() + id.slice(1)).join(", ")} sign in through Wren (\`${p.auth!.config.connectUrl}\`), so there's nothing to set up with those providers. The sign-in screen shows Wren's name.${via.some((id) => brokerRoute(p.auth!.backend, id) === "server") ? " GitHub runs through \`api/wren-signin\` and needs \`SUPABASE_SERVICE_ROLE_KEY\` on your host (already in \`.env.local\`)." : ""}\n` : ""}
- Backend: **${be.label}**${conn ? "" : " (not connected yet: the app runs **demo sign-in**, accounts live in the browser)"}. Settings live in \`src/auth/backend.ts\`; override them with ${be.fields.map((f) => `\`${f.env}\``).join(", ")} in \`.env.local\`.
- Sign in with: ${a.providers.length ? a.providers.map((id) => id[0]!.toUpperCase() + id.slice(1)).join(", ") : "no OAuth providers"}${activeFallbacks(a).length ? `, plus ${activeFallbacks(a).join(", ")} as fallbacks` : ""}. Switch each provider on in ${be.console} and add your site URL (and \`http://localhost:5173/**\`) to the allowed redirect URLs.
- Roles: ${a.roles.join(", ")} (new members get **${a.defaultRole}**). ${a.backend === "supabase" ? "Set a member's role in `auth.users.raw_app_meta_data.role` (server-side only, members can't change it)." : "Set a member's role with a `role` custom claim (Admin SDK: `setCustomUserClaims(uid, { role })`)."}
${gated.length ? `- Members-only pages: ${gated.map((pg) => `\`${pg.route}\` (${pg.access!.roles?.length ? pg.access!.roles.join(", ") : "any member"})`).join(", ")}. This hides pages in the app; protect the data itself with ${a.backend === "supabase" ? "Row Level Security policies" : "Firestore / Storage security rules"}.\n` : ""}${a.backend === "supabase" ? "- Account deletion calls a `delete_user` SQL function: `create function delete_user() returns void language sql security definer as $$ delete from auth.users where id = auth.uid() $$;`\n" : ""}`;
}

function readmeConnections(p: Project, conns: Project["integrations"]): string {
  const secret = conns.filter((c) => c.api!.auth !== "none");
  return `
## API connections

${conns.map((c) => `- **${connectionName(c)}** (\`${c.api!.baseUrl}\`): ${c.api!.endpoints.map((e) => `${e.name}`).join(", ") || "no saved requests yet"}. ${c.api!.auth === "none" ? "No secrets: called straight from the browser." : `Runs through \`api/connect\` with ${envVarsOf(p, c).map((e) => `\`${e.key}\``).join(", ")}.`}`).join("\n")}
${secret.length ? `
Only the requests saved in Wren can run through \`api/connect\` (it's not an open proxy) and only their parameters can be filled in from the browser. Set the env vars in your host (Vercel / Netlify settings) or \`.env.local\` for \`vercel dev\` / \`netlify dev\`.
${conns.some((c) => c.api!.auth === "oauth2") ? "OAuth 2 connections: create an OAuth app with the provider, set its client id (+ secret), then run `npm run connect -- <name>` once and copy the printed refresh token into your env vars.\n" : ""}` : ""}`;
}

function readmeEmail(info: (typeof EMAIL_PROVIDERS)[number], forms: string[], oneClick = false): string {
  if (oneClick) return `
## Form emails

${forms.map((f) => `\`${f}\``).join(", ")} send notifications / auto-replies from your ${info.label} mailbox through \`api/form-email.ts\` (\`netlify/functions/form-email.ts\` on Netlify). You connected it in Wren with one click, so there's nothing to set up: the key is in \`.env.local\`; copy it into your host's env vars when you deploy.
`;
  return `
## Form emails

${forms.map((f) => `\`${f}\``).join(", ")} send notifications / auto-replies through \`api/form-email.ts\` (a Vercel function; \`netlify/functions/form-email.ts\` does the same on Netlify). Recipients and templates stay on the server (\`api/_forms.ts\`).

- Sending with **${info.label}** (${info.auth === "oauth" ? "OAuth: sends as your own mailbox" : info.auth === "smtp" ? "SMTP" : "API key, no OAuth available"}). Set ${info.env.map((e) => `\`${e.key}\``).join(", ")} in your host's env vars.
${info.auth === "oauth" ? `- Get the refresh token once: put the OAuth client id + secret in \`.env.local\`, run \`npm run email:connect\`, approve in the browser, copy the printed token.\n` : ""}- Test locally with \`vercel dev\` or \`netlify dev\` (plain \`vite\` doesn't run functions).
`;
}

function authSettingsSource(p: Project): string {
  const a = p.auth!;
  const on = new Set(activeFallbacks(a));
  const settings = {
    providers: a.providers,
    methods: { password: on.has("password"), magicLink: on.has("magicLink"), emailCode: on.has("emailCode"), phone: on.has("phone") },
    allowSignUp: a.allowSignUp,
    roles: a.roles,
    signInRoute: a.signInRoute,
    afterSignIn: a.afterSignIn,
    afterSignOut: a.afterSignOut,
    resetRoute: a.resetRoute,
  };
  return JSON.stringify(settings, null, 2);
}

/** v1.2a: where an imported file goes in the export ("src/components/Card.tsx" → "src/imported/components/Card.tsx"). */
export const importedPath = (path: string) => `src/imported/${path.replace(/^\.?\/+/, "").replace(/^src\//, "")}`;

function readmeCms(list: { slug: string; name: string; fields: string[] }[]): string {
  return `
## CMS API

Read-only JSON for ${list.map((c) => c.name).join(", ")} (published items only; drafts + scheduled items appear when their time comes). Any site or app can read it (CORS open).

- \`GET /api/cms\` the collections, their fields + item counts
${list.map((c) => `- \`GET /api/cms/${c.slug}\` ${c.name} (fields: ${c.fields.join(", ")})`).join("\n")}

Query: \`?q=word\` search, \`?field=value\` match (also \`field[gt]=\`, \`[lt]\`, \`[gte]\`, \`[lte]\`, \`[ne]\`, \`[contains]\`), \`?sort=field\` or \`-field\`, \`?limit=20&offset=0\` (100 at most), \`?fields=a,b\`, \`?id=…\` or \`?slug=…\` for one item. Replies are \`{ items, total, limit, offset }\`, cached for a minute.
`;
}

export function compileReact(input: Project, registry: Registry = coreRegistry, opts: CompileOptions = {}): CompileResult {
  const issues = validateProject(input, registry);
  if (hasErrors(issues)) throw new CompileError(issues);
  // Uploaded files: "asset:<id>" → /assets/<file> everywhere (props, styles, CMS rows, SEO, icons).
  const project = prepareAssets(input, opts);
  setCompileLocale(opts.locale ?? "");
  const files: Record<string, string> = {};
  const warnings: Issue[] = [...issues];
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";

  // Pages
  const usedNames = new Set<string>();
  const usedBlocks = new Set<string>();
  const usedCollections = new Set<string>();
  const routes: { route: string; comp: string }[] = [];
  /** v2.6a pages the export adds on its own (not in the project), e.g. /mcp/authorize. Auth apps only. */
  const extraRoutes: { route: string; comp: string }[] = [];
  if (appMcpToolNames(project).length && usesMembers(project)) extraRoutes.push({ route: "/mcp/authorize", comp: "McpAuthorizePage" });
  const compNames = componentNames(project);
  let usesQuery = false;
  const usedComponents = new Set<string>();
  const usedIcons = new Set<string>();
  const usedRuntime = new Set<string>();
  const absorb = (ctx: PageCtx) => {
    ctx.blocks.forEach((b) => usedBlocks.add(b));
    ctx.collections.forEach((c) => usedCollections.add(c));
    ctx.components.forEach((c) => usedComponents.add(c));
    ctx.icons.forEach((i) => usedIcons.add(i));
    for (const file of ctx.runtime.keys()) usedRuntime.add(file);
    usesQuery ||= ctx.usesQuery;
  };
  for (const pg of project.pages) {
    const comp = pageComponentName(pg, usedNames);
    const { source, ctx } = emitPage(pg, comp, project, registry, warnings, compNames);
    files[`src/pages/${comp}.tsx`] = source;
    absorb(ctx);
    routes.push({ route: pg.route, comp });
  }
  // Components used by pages (and by other components)
  const done = new Set<string>();
  while ([...usedComponents].some((c) => !done.has(c))) {
    for (const cid of [...usedComponents]) {
      if (done.has(cid)) continue;
      done.add(cid);
      const def = project.components!.find((c) => c.id === cid)!;
      const name = compNames.get(cid)!;
      const { source, ctx } = emitComponent(def, name, project, registry, warnings, compNames);
      files[`src/components/user/${name}.tsx`] = source;
      absorb(ctx);
    }
  }
  if (usesQuery) files["src/runtime/query.tsx"] = QUERY;
  files["src/pages/NotFoundPage.tsx"] = `${HEADER("404 page")}import { Link } from "../runtime/router";
import { useHead } from "../runtime/head";

export default function NotFoundPage() {
  useHead({ title: ${JSON.stringify(`Not found | ${project.name}`)}, tags: [{ tag: "meta", attrs: { name: "robots", content: "noindex" } }] });
  return (
    <div className="not-found">
      <h1 className="el-heading el-h1">Page not found</h1>
      <p className="el-text tone-muted">That page doesn't exist.</p>
      <Link to="/" className="el-link">Go home</Link>
    </div>
  );
}
`;

  // Blocks
  for (const b of [...usedBlocks].sort()) { const t = BLOCK_TEMPLATES[b]!; files[`src/components/${t.file}`] = HEADER(`Block: ${t.component}`) + t.source; }
  if (usedBlocks.size || usedComponents.size) files["src/components/_block.ts"] = `${HEADER("Shared block helpers")}import type { CSSProperties } from "react";\n\nexport type BlockRest = { className?: string; style?: CSSProperties; [attr: \`data-\${string}\`]: string | undefined };\nexport const cx = (...c: (string | undefined | false)[]) => c.filter(Boolean).join(" ");\n`;

  // Data
  for (const c of project.data.collections) if (usedCollections.has(c.id)) files[`src/data/${camel(c.id)}.ts`] = emitCollection(c, project);

  // Runtime + logic
  const pt = motionOf(project).pageTransition;
  files["src/runtime/router.tsx"] = routerSource(isMultilingual(project) ? localesOf(project).map((l) => ({ code: l.code, name: l.name, dir: localeDir(project, l.code) })) : [], {
    transition: !!pt && pt.preset !== "none", reduce: motionOf(project).reducedMotion !== "ignore",
  });
  usedRuntime.add("head.ts");
  if (usedRuntime.has("live.ts") || project.data.collections.some((c) => c.storage === "wren" && usedCollections.has(c.id) && !!dbTarget(project)?.slugs[c.id])) usedRuntime.add("db.ts");
  for (const file of [...usedRuntime].sort()) files[`src/runtime/${file}`] = HEADER(`Runtime widgets (${file.replace(/\.tsx?$/, "")})`) + RUNTIME_SOURCES[file]!;
  if (usedIcons.size) files["src/runtime/icons.tsx"] = iconRuntime(usedIcons);
  files["src/runtime/store.tsx"] = emitStore(project);
  if (project.logic.actions.length) {
    const acts = emitActions(project);
    files["src/logic/actions.ts"] = acts.source;
    if (acts.source.includes('"../runtime/db"') && !files["src/runtime/db.ts"]) files["src/runtime/db.ts"] = HEADER("Runtime widgets (db)") + RUNTIME_SOURCES["db.ts"]!;
    if (acts.helpers.size) usedRuntime.add("logic.tsx");
    if (acts.device.size) files["src/runtime/device.ts"] = HEADER("Runtime (device features)") + RUNTIME_SOURCES["device.ts"]!;
  }
  // Users + sign-in
  const auth = project.auth?.enabled ? project.auth : undefined;
  let authDeps: Record<string, string> = {};
  if (auth) {
    files["src/runtime/auth.tsx"] = HEADER("Runtime widgets (sign-in)") + RUNTIME_SOURCES["auth.tsx"]!;
    files["src/runtime/auth-core.ts"] = HEADER("Sign-in core: backend contract + demo backend") + RUNTIME_SOURCES["auth-core.ts"]!;
    const be = emitAuthBackend(project, files);
    files["src/auth/backend.ts"] = be.source;
    authDeps = be.deps;
    files["src/vite-env.d.ts"] = `/// <reference types="vite/client" />\n`;
  }
  // logic.tsx reads form values for rules.
  if (usedRuntime.has("logic.tsx")) { usedRuntime.add("forms.tsx"); if (!files["src/runtime/logic.tsx"]) files["src/runtime/logic.tsx"] = HEADER("Runtime widgets (logic)") + RUNTIME_SOURCES["logic.tsx"]!; if (!files["src/runtime/forms.tsx"]) files["src/runtime/forms.tsx"] = HEADER("Runtime widgets (forms)") + RUNTIME_SOURCES["forms.tsx"]!; }

  // App + entry
  const gates = auth ? routes.map((r, i) => ({ ...r, access: project.pages[i]!.access })).filter((r) => r.access) : [];
  const gateName = (comp: string) => comp.replace(/Page$/, "") + "Members";
  const nfPage = siteOf(project).notFound ? project.pages.findIndex((pg) => pg.id === siteOf(project).notFound) : -1;
  const fallbackRoute = `{ component: ${nfPage >= 0 && routes[nfPage] ? routes[nfPage]!.comp : "NotFoundPage"} }`;
  files["src/App.tsx"] = auth ? `${HEADER("Routes + sign-in")}import type { ReactNode } from "react";
import { RouterProvider, Routes, useRouter, type RouteDef } from "./runtime/router";
import { StoreProvider } from "./runtime/store";
import { AuthProvider${gates.length ? ", RequireAuth" : ""}, type AuthSettings } from "./runtime/auth";
import { adapter } from "./auth/backend";
${[...routes, ...extraRoutes].map((r) => `import ${r.comp} from "./pages/${r.comp}";`).join("\n")}
${nfPage >= 0 ? "" : `import NotFoundPage from "./pages/NotFoundPage";\n`}
const AUTH: AuthSettings = ${authSettingsSource(project)};
${gates.length ? `\n// Members-only pages. This gates the UI; protect the data itself with your backend's rules (README).\n${gates.map((g) => `const ${gateName(g.comp)} = () => <RequireAuth${g.access!.roles?.length ? ` roles={${JSON.stringify(g.access!.roles)}}` : ""}><${g.comp} /></RequireAuth>;`).join("\n")}\n` : ""}
const routes: Record<string, RouteDef> = {
${routes.map((r) => `  ${JSON.stringify(r.route)}: { component: ${gates.some((g) => g.comp === r.comp) ? gateName(r.comp) : r.comp} },`).join("\n")}${extraRoutes.map((r) => `\n  ${JSON.stringify(r.route)}: { component: ${r.comp} },`).join("")}
};

function WithAuth({ children }: { children: ReactNode }) {
  const { navigate } = useRouter();
  return <AuthProvider adapter={adapter} settings={AUTH} navigate={navigate}>{children}</AuthProvider>;
}

export default function App() {
  return (
    <StoreProvider>
      <RouterProvider>
        <WithAuth>
          <Routes routes={routes} fallback={${fallbackRoute}} />
        </WithAuth>
      </RouterProvider>
    </StoreProvider>
  );
}
` : `${HEADER("Routes")}import { RouterProvider, Routes, type RouteDef } from "./runtime/router";
import { StoreProvider } from "./runtime/store";
${routes.map((r) => `import ${r.comp} from "./pages/${r.comp}";`).join("\n")}
${nfPage >= 0 ? "" : `import NotFoundPage from "./pages/NotFoundPage";\n`}
const routes: Record<string, RouteDef> = {
${routes.map((r) => `  ${JSON.stringify(r.route)}: { component: ${r.comp} },`).join("\n")}
};

export default function App() {
  return (
    <StoreProvider>
      <RouterProvider>
        <Routes routes={routes} fallback={${fallbackRoute}} />
      </RouterProvider>
    </StoreProvider>
  );
}
`;
  const mu = motionUsage(project);
  const motion = motionOf(project);
  const usesEffects = mu.runtime;
  // v0.9b: the site stylesheet (Project settings → Code) ships as its own file, imported after nodes.css.
  const siteCss = (siteOf(project).css ?? "").trim();
  if (usesEffects) files["src/runtime/fx.ts"] = HEADER("Motion runtime: appear on scroll, scroll effects + scenes, pointer, drag, cursor, Play animation") + RUNTIME_SOURCES["fx.ts"]!;
  // Library animations that Play animation steps use (appear + loop animations compile to CSS keyframes).
  const played = [...mu.animations].map((id) => animationById(project, id)).filter((a): a is NonNullable<typeof a> => !!a && [...walkSteps(project)].some((s) => s.kind === "playAnimation" && s.animation === a.id && (s.mode ?? "play") !== "stop"));
  if (played.length) files["src/motion.ts"] = `${HEADER("Motion library animations used by Play animation steps")}import type { PlayableAnimation } from "./runtime/fx";

export const ANIMATIONS: Record<string, PlayableAnimation> = {
${played.map((a) => `  // ${a.name.replace(/[\r\n]/g, " ")}\n  ${JSON.stringify(a.id)}: ${JSON.stringify(playableAnimation(a, (v) => colorValue(v)))},`).join("\n")}
};
`;
  const fxOpts = { ...(motion.cursor ? { cursor: motion.cursor } : {}), ...(motion.reducedMotion === "ignore" ? { reducedMotion: "ignore" } : {}) };
  const playerTypes = new Set([...walkAll(project)].map((n) => n.type).filter((t) => t === "element.lottie" || t === "element.rive"));
  const loaderLines = [playerTypes.has("element.lottie") ? `lottie: () => import("@lottiefiles/dotlottie-web")` : "", playerTypes.has("element.rive") ? `rive: () => import("@rive-app/canvas")` : ""].filter(Boolean);
  const playerDeps: Record<string, string> = { ...(playerTypes.has("element.lottie") ? { "@lottiefiles/dotlottie-web": "^0.82.1" } : {}), ...(playerTypes.has("element.rive") ? { "@rive-app/canvas": "^2.49.4" } : {}) };
  files["src/main.tsx"] = `${HEADER("Entry point")}import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/theme.css";
import "./styles/app.css";
import "./styles/nodes.css";${siteCss ? `\nimport "./styles/site.css";` : ""}${usesEffects ? `\nimport { startFx } from "./runtime/fx";` : ""}${loaderLines.length ? `\nimport { setPlayerLoaders } from "./runtime/players";` : ""}${loaderLines.length ? `\n\n// Animation players load their libraries on demand.\nsetPlayerLoaders({ ${loaderLines.join(", ")} });` : ""}${usesEffects ? `\n\nstartFx(document${Object.keys(fxOpts).length ? `, ${JSON.stringify(fxOpts)}` : ""});` : ""}

${analyticsExport(project).on ? `import { startAnalytics } from "./runtime/analytics";\nimport { ANALYTICS } from "./analytics";\n\n// Before the first render: A/B variants are picked, so the right layers show straight away.\nstartAnalytics(ANALYTICS);\n` : ""}
${codeComponentsOf(project).length ? `// Phone apps show code components from here: /?__wren_code=Name&p={props} renders just that component.
const codeName = new URLSearchParams(location.search).get("__wren_code");
if (codeName) mountCodeHost(codeName);
else ` : ""}createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;
  // Offline mode: the outbox (form sends that wait) loads with the app and empties when the connection is back.
  if (offlineOf(project).cache || offlineOf(project).queue) {
    files["src/runtime/offline.ts"] = HEADER("Runtime (offline mode)") + RUNTIME_SOURCES["offline.ts"]!;
    if (offlineOf(project).queue) files["src/main.tsx"] = files["src/main.tsx"]!.replace('import App from "./App";', 'import App from "./App";\nimport "./runtime/offline";');
  }
  // Push: browsers that already said yes register again on each visit (and after signing in or out). Never asks by itself.
  if (pushOn(project)) {
    if (auth) {
      files["src/App.tsx"] = files["src/App.tsx"]!
        .replace('import { adapter } from "./auth/backend";', 'import { adapter } from "./auth/backend";\nimport { useEffect } from "react";\nimport { useAuth } from "./runtime/auth";\nimport { refreshPush } from "./runtime/push";')
        .replace("export default function App() {", "/** Keeps this browser's push sign-up tied to whoever is signed in. */\nfunction PushSync() {\n  const a = useAuth();\n  useEffect(() => { void a.adapter.token?.().then((t) => refreshPush(t), () => refreshPush(null)); }, [a.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps\n  return null;\n}\n\nexport default function App() {")
        .replace("          <Routes routes={routes}", "          <PushSync />\n          <Routes routes={routes}");
    } else files["src/main.tsx"] = files["src/main.tsx"]!.replace('import App from "./App";', 'import App from "./App";\nimport { refreshPush } from "./runtime/push";\n\nvoid refreshPush(null);');
  }
  if (codeComponentsOf(project).length) {
    files["src/main.tsx"] = files["src/main.tsx"]!.replace('import App from "./App";', 'import App from "./App";\nimport { mountCodeHost } from "./code-host";');
    const list = codeComponentsOf(project);
    files["src/code-host.tsx"] = `${HEADER("Code components for the phone app: one component per page, its props from ?p=, its height sent to the app")}import { createRoot } from "react-dom/client";
${list.map((c) => `import Code${c.name} from "./code/${c.name}";`).join("\n")}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CODE: Record<string, (props: any) => unknown> = { ${list.map((c) => `${JSON.stringify(c.name)}: Code${c.name}`).join(", ")} };
declare global { interface Window { ReactNativeWebView?: { postMessage(m: string): void } } }

export function mountCodeHost(name: string) {
  const C = CODE[name];
  let props: Record<string, unknown> = {};
  try { props = JSON.parse(new URLSearchParams(location.search).get("p") ?? "{}") as Record<string, unknown>; } catch { /* bad props: render with defaults */ }
  document.documentElement.style.background = "transparent";
  document.body.style.background = "transparent";
  document.body.style.margin = "0";
  const el = document.getElementById("root")!;
  el.innerHTML = "";
  const Comp = C as unknown as (p: Record<string, unknown>) => JSX.Element;
  createRoot(el).render(C ? <Comp {...props} /> : <p style={{ font: "14px system-ui", color: "#888" }}>Unknown code component</p>);
  // Tell the app how tall we are, so the web view fits its content.
  const send = () => window.ReactNativeWebView?.postMessage(JSON.stringify({ wrenHeight: Math.ceil(document.documentElement.scrollHeight) }));
  new ResizeObserver(send).observe(document.body);
  window.addEventListener("load", send);
  setTimeout(send, 50);
}
`;
  }
  const faces = fontFaceCss(project);
  files["src/styles/theme.css"] = (faces ? `/* Uploaded fonts */\n${faces}\n\n` : "") + themeCss(project.theme);
  files["src/styles/nodes.css"] = `/* Per-element styles, breakpoints (tablet <= 1023px, phone <= 599px), hover/press + animations. Generated. */\n${projectNodeCss(project)}\n`;
  // Code components ship as written (plain React; type checking is up to you).
  // v1.2a: imported source files, kept as written under src/imported/ (only a @ts-nocheck line on top of TypeScript:
  // the app's own type setup didn't come along). Code components from them re-export the component.
  const imported = importedPath;
  for (const [path, text] of Object.entries(project.codeFiles ?? {})) {
    const own = codeComponentsOf(project).find((c) => c.module === path);
    const body = own?.source || text;
    files[imported(path)] = /\.(tsx?|mts|cts)$/.test(path) ? `// @ts-nocheck\n${body}` : body;
  }
  for (const c of codeComponentsOf(project)) {
    if (c.module) { const from = `../${imported(c.module).slice(4).replace(/\.(tsx?|jsx?|mjs)$/, "")}`; files[`src/code/${c.name}.tsx`] = `// @ts-nocheck\n// Code component "${c.name}", imported from ${c.module}.\nexport { ${(c.exportName ?? "default") === "default" ? "default" : `${c.exportName} as default`} } from ${JSON.stringify(from)};\n`; continue; }
    files[`src/code/${c.name}.tsx`] = `// @ts-nocheck\n// Code component "${c.name}", written in Wren. Plain React: edit freely.\n${c.source.replace(/\s*$/, "\n")}`;
  }
  if (siteCss) files["src/styles/site.css"] = `/* Site stylesheet (Project settings → Code). Loaded last, so it can restyle anything. */\n${siteCss}\n`;
  files["src/styles/app.css"] = `/* Base + block styles. Generated. */\n${BASE_CSS}${auth ? AUTH_CSS : ""}\n${[...usedBlocks].sort().map((b) => BLOCK_TEMPLATES[b]!.css).join("\n")}`;

  // Form emails (server-side: recipients, templates + credentials never reach the browser)
  const mailForms = emailForms(project);
  const mail = project.email ?? { provider: "gmail" as const, from: "" };
  const mailInfo = EMAIL_PROVIDERS.find((e) => e.id === mail.provider)!;
  if (mailForms.length) {
    files["api/_mailer.ts"] = HEADER("Form email sender (Gmail / Outlook OAuth, Resend, SendGrid, Postmark, Mailgun, SMTP)") + SERVER_SOURCES["mailer.ts"]!;
    const forms = Object.fromEntries(mailForms.map((f) => [f.form, { notifyTo: f.notifyTo, notifySubject: f.notifySubject, notifyBody: f.notifyBody, autoReply: f.autoReply, autoReplyTo: f.autoReplyTo, autoReplySubject: f.autoReplySubject, autoReplyBody: f.autoReplyBody, labels: f.labels }]));
    const box = mailConnection(project);
    const cfg = { provider: mail.provider, from: mail.from || box?.config.account || "", ...(mail.fromName ? { fromName: mail.fromName } : {}), ...(mail.replyTo ? { replyTo: mail.replyTo } : {}), ...(box ? { wrenKey: `${envPrefix(project, box)}_WREN_KEY`, connectUrl: box.config.connectUrl ?? "" } : {}) };
    files["api/_forms.ts"] = `${HEADER("Form email settings (server-side only)")}import type { FormEmail, MailConfig } from "./_mailer";\n\nexport const EMAIL: MailConfig = ${JSON.stringify(cfg, null, 2)};\n\nexport const FORMS: Record<string, FormEmail> = ${JSON.stringify(forms, null, 2)};\n`;
    files["api/form-email.ts"] = `${HEADER("POST /api/form-email: form notifications + auto-replies (Vercel function)")}import { handleFormEmail } from "./_mailer";\nimport { EMAIL, FORMS } from "./_forms";\n\nexport async function POST(request: Request): Promise<Response> {\n  return handleFormEmail(request, FORMS, EMAIL, process.env);\n}\n`;
    files["netlify/functions/form-email.ts"] = `${HEADER("Netlify version of api/form-email")}import { POST } from "../../api/form-email";\n\nexport default POST;\nexport const config = { path: "/api/form-email" };\n`;
    if (mailInfo.auth === "oauth" && !box) files["scripts/email-connect.mjs"] = SERVER_SOURCES["email-connect.mjs"]!.replace("__PROVIDER__", mail.provider);
  }
  // Integrations (v1.0): saved API requests. Open ones call the API from the browser; anything with a secret goes through api/connect.
  const apiConns = project.integrations.filter((c) => c.api && (c.provider ?? c.id) !== "mcp");
  const specs = apiConns.map((c) => connSpec(project, c)!).filter(Boolean);
  const secretConns = apiConns.filter((c) => c.api!.auth !== "none");
  const oauthConns = apiConns.filter((c) => c.api!.auth === "oauth2" && c.api!.oauth);
  if (specs.length) {
    files["src/runtime/connect.ts"] = HEADER("Runtime widgets (connect)") + RUNTIME_SOURCES["connect.ts"]!;
    const open = specs.filter((x) => x.auth === "none");
    files["src/connections.ts"] = `${HEADER("API connections (saved requests). Connections with secrets run through api/connect: their keys never reach the browser.")}import { callWith, type ConnSpec, type Inputs } from "./runtime/connect";\n\n/** Connections without secrets: called straight from the browser. */\nconst OPEN: Record<string, ConnSpec> = ${JSON.stringify(Object.fromEntries(open.map((x) => [x.id, x])), null, 2)};\n\n${secretConns.length ? `/** Run through the server: ${secretConns.map((c) => connectionName(c)).join(", ")}. */\n` : ""}export const callEndpoint = (connection: string, endpoint: string, inputs?: Inputs) => callWith(OPEN, connection, endpoint, inputs);\n`;
  }
  if (secretConns.length) {
    files["api/_connect.ts"] = HEADER("Saved API requests, run server-side with their secrets") + SERVER_SOURCES["connect.ts"]!;
    files["api/_connections.ts"] = `${HEADER("API connections for the server function (no secrets in here: they come from env vars)")}import type { ConnSpec } from "../src/runtime/connect";\n\nexport const CONNECTIONS: Record<string, ConnSpec> = ${JSON.stringify(Object.fromEntries(specs.filter((x) => x.auth !== "none").map((x) => [x.id, x])), null, 2)};\n`;
    files["api/connect.ts"] = `${HEADER("POST /api/connect: runs a saved API request with its secret (Vercel function)")}import { handleConnect } from "./_connect";\nimport { CONNECTIONS } from "./_connections";\n\nexport async function POST(request: Request): Promise<Response> {\n  return handleConnect(request, CONNECTIONS, process.env);\n}\n`;
    files["netlify/functions/connect.ts"] = `${HEADER("Netlify version of api/connect")}import { POST } from "../../api/connect";\n\nexport default POST;\nexport const config = { path: "/api/connect" };\n`;
  }
  if (oauthConns.length) {
    files["scripts/connect.mjs"] = SERVER_SOURCES["connect.mjs"]!;
    files["scripts/connections.json"] = JSON.stringify(oauthConns.map((c) => ({ env: envPrefix(project, c), name: connectionName(c), authorizeUrl: c.api!.oauth!.authorizeUrl, tokenUrl: c.api!.oauth!.tokenUrl, clientId: c.api!.oauth!.clientId, scopes: c.api!.oauth!.scopes, pkce: c.api!.oauth!.pkce })), null, 2) + "\n";
  }
  // v1.0b-2: MCP both ways. Tools the actions use run through api/mcp-call; api/mcp serves the app itself to agents.
  const mcpUse = mcpToolsUsed(project);
  const mcpConns = project.integrations.filter((c) => mcpUse.has(c.id));
  if (mcpConns.length) {
    files["src/runtime/mcp.ts"] = HEADER("Runtime (MCP tools)") + RUNTIME_SOURCES["mcp.ts"]!;
    files["api/_mcp-call.ts"] = HEADER("MCP tools, run server-side with their sign-in") + SERVER_SOURCES["mcp-call.ts"]!;
    const servers = Object.fromEntries(mcpConns.map((c) => [c.id, { id: c.id, env: envPrefix(project, c), url: c.api!.baseUrl, auth: c.api!.auth, ...(c.api!.keyName ? { keyName: c.api!.keyName } : {}), ...(c.api!.headers?.some((h) => h.key.trim()) ? { headers: c.api!.headers.filter((h) => h.key.trim()) } : {}), ...(c.api!.auth === "oauth2" && c.api!.oauth ? { oauth: { tokenUrl: c.api!.oauth.tokenUrl, clientId: c.api!.oauth.clientId } } : {}), tools: [...mcpUse.get(c.id)!].sort() }]));
    files["api/_mcp-servers.ts"] = `${HEADER("MCP servers the app's actions use (no secrets in here: they come from env vars)")}import type { McpServerSpec } from "./_mcp-call";\n\nexport const SERVERS: Record<string, McpServerSpec> = ${JSON.stringify(servers, null, 2)};\n`;
    files["api/mcp-call.ts"] = `${HEADER("POST /api/mcp-call: runs an MCP tool for the app's actions (Vercel function)")}import { handleMcpCall } from "./_mcp-call";\nimport { SERVERS } from "./_mcp-servers";\n\nexport async function POST(request: Request): Promise<Response> {\n  return handleMcpCall(request, SERVERS, process.env);\n}\n`;
    files["netlify/functions/mcp-call.ts"] = `${HEADER("Netlify version of api/mcp-call")}import { POST } from "../../api/mcp-call";\n\nexport default POST;\nexport const config = { path: "/api/mcp-call" };\n`;
    const mcpOauth = mcpConns.filter((c) => c.api!.auth === "oauth2" && c.api!.oauth);
    if (mcpOauth.length && !oauthConns.length) files["scripts/connect.mjs"] = SERVER_SOURCES["connect.mjs"]!;
    if (mcpOauth.length) files["scripts/connections.json"] = JSON.stringify([...oauthConns, ...mcpOauth].map((c) => ({ env: envPrefix(project, c), name: connectionName(c), authorizeUrl: c.api!.oauth!.authorizeUrl, tokenUrl: c.api!.oauth!.tokenUrl, clientId: c.api!.oauth!.clientId, scopes: c.api!.oauth!.scopes, pkce: c.api!.oauth!.pkce })), null, 2) + "\n";
  }
  const appTools = appMcpToolNames(project);
  if (appTools.length) {
    const am = appMcpOf(project);
    const used = new Set(appTools.filter((t) => t.kind === "call").map((t) => t.ref.split(":")[0]!));
    const conns = Object.fromEntries(project.integrations.filter((c) => used.has(c.id)).map((c) => [c.id, connSpec(project, c)!]).filter(([, x]) => !!x));
    const cols = Object.fromEntries(project.data.collections.filter((c) => appTools.some((t) => t.ref === c.id)).map((c) => [c.id, { name: c.name, fields: c.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })), items: c.seed ?? [] }]));
    // v2.6a forms as tools + who may connect (MCP_TOKEN, the app's own members over OAuth 2.1, both, or anyone).
    const formTools = appTools.filter((t) => t.kind === "form");
    const mailNames = new Set(emailForms(project).map((f) => f.form));
    const formSpecs = Object.fromEntries(appForms(project).filter((f) => formTools.some((t) => t.ref === f.name)).map((f) => [f.name, { name: f.name, fields: f.fields, skipped: f.skipped, ...(f.endpoint ? { endpoint: f.endpoint } : {}), successText: f.successText, ...(mailNames.has(f.name) ? { emails: true } : {}) }]));
    const members = usesMembers(project) ? { backend: project.auth!.backend, ...(project.auth!.backend === "supabase" ? { url: project.auth!.config.url ?? "", anonKey: project.auth!.config.anonKey ?? "" } : { apiKey: project.auth!.config.apiKey ?? "" }), roles: am.memberRoles ?? [], defaultRole: project.auth!.defaultRole } : undefined;
    const access = usesMembers(project) ? (usesToken(project) ? "both" : "members") : usesToken(project) ? "token" : "open";
    const formMail = formTools.some((t) => mailNames.has(t.ref)) && mailForms.length > 0;
    const site = { name: project.name, version: String(project.version), requireToken: access !== "open", access, ...(members ? { members } : {}), ...(formTools.length ? { forms: formSpecs } : {}), tools: appTools, pages: am.pages ? project.pages.map((pg) => ({ name: pg.name, path: pg.route, ...(pg.meta?.title ? { title: pg.meta.title } : {}), ...(pg.meta?.description ? { description: pg.meta.description } : {}) })) : [], collections: cols, connections: conns };
    if (!files["api/_connect.ts"]) files["api/_connect.ts"] = HEADER("Saved API requests, run server-side with their secrets") + SERVER_SOURCES["connect.ts"]!;
    if (!files["src/runtime/connect.ts"]) files["src/runtime/connect.ts"] = HEADER("Runtime widgets (connect)") + RUNTIME_SOURCES["connect.ts"]!;
    files["api/_mcp-app.ts"] = HEADER("This app as an MCP server") + SERVER_SOURCES["mcp-app.ts"]!;
    files["api/_site.ts"] = `${HEADER("What agents can see + do through api/mcp (no secrets in here)")}import type { AppSite } from "./_mcp-app";\n\nexport const SITE: AppSite = ${JSON.stringify(site, null, 2)};\n`;
    files["api/_mcp-auth.ts"] = HEADER("Agents sign in as the app's members (OAuth 2.1 + PKCE, stateless)") + SERVER_SOURCES["mcp-auth.ts"]!;
    files["api/mcp.ts"] = `${HEADER("POST /api/mcp: this app as an MCP server for agents (Vercel function)")}import { handleAppMcp } from "./_mcp-app";\nimport { SITE } from "./_site";\n${formMail ? `import { buildEmails, sendMail } from "./_mailer";\nimport { EMAIL, FORMS } from "./_forms";\n\n// Forms agents send get the same emails as the website's.\nconst sendEmails = async (form: string, values: Record<string, unknown>) => {\n  const conf = FORMS[form];\n  if (!conf) return 0;\n  const mails = buildEmails(form, conf, values);\n  await Promise.all(mails.map((m) => sendMail(EMAIL, m, process.env)));\n  return mails.length;\n};\n` : ""}\nexport async function POST(request: Request): Promise<Response> {\n  return handleAppMcp(request, SITE, process.env, fetch${formMail ? ", { sendEmails }" : ""});\n}\nexport const GET = POST;\nexport const OPTIONS = POST;\nexport const DELETE = POST;\n`;
    files["netlify/functions/mcp.ts"] = `${HEADER("Netlify version of api/mcp")}import { POST } from "../../api/mcp";\n\nexport default POST;\nexport const config = { path: "/api/mcp" };\n`;
    if (members) {
      // Sign-in for agents: discovery documents, client registration, the hand-over to /mcp/authorize, the member's
      // answer, and the token swap. All stateless (signed with MCP_AUTH_SECRET), so any host works.
      const AUTH_FNS: [string, string, string][] = [
        ["metadata", "handleMetadata(request, process.env)", "the discovery documents (/.well-known/oauth-protected-resource + oauth-authorization-server)"],
        ["register", "handleRegister(request, process.env)", "agents register themselves (dynamic client registration)"],
        ["authorize", "handleAuthorize(request, process.env)", "checks the agent's request, then opens /mcp/authorize"],
        ["approve", "handleApprove(request, SITE.members!, process.env)", "the member's Allow / Don't allow"],
        ["token", "handleToken(request, SITE.members!, process.env)", "codes + refresh tokens → access tokens"],
      ];
      for (const [op, call, what] of AUTH_FNS) {
        const fn = call.split("(")[0];
        files[`api/mcp-auth/${op}.ts`] = `${HEADER(`/api/mcp-auth/${op}: ${what}`)}import { ${fn} } from "../_mcp-auth";\n${call.includes("SITE") ? `import { SITE } from "../_site";\n` : ""}\nexport async function GET(request: Request): Promise<Response> {\n  return ${call};\n}\nexport const POST = GET;\nexport const OPTIONS = GET;\n`;
        const paths = op === "metadata" ? ["/api/mcp-auth/metadata", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/*", "/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/*", "/.well-known/openid-configuration"] : [`/api/mcp-auth/${op}`];
        files[`netlify/functions/mcp-auth-${op}.ts`] = `${HEADER(`Netlify version of api/mcp-auth/${op}`)}import { GET } from "../../api/mcp-auth/${op}";\n\nexport default GET;\nexport const config = { path: ${JSON.stringify(paths.length === 1 ? paths[0] : paths)} };\n`;
      }
      files["src/runtime/mcp-authorize.tsx"] = HEADER("Runtime widgets (agents ask to sign in as a member)") + RUNTIME_SOURCES["mcp-authorize.tsx"]!;
      files["src/pages/McpAuthorizePage.tsx"] = `${HEADER("/mcp/authorize: a member lets an agent use the app as them")}import { McpAuthorize } from "../runtime/mcp-authorize";\n\nexport default function McpAuthorizePage() {\n  return <McpAuthorize app={${JSON.stringify(project.name)}} />;\n}\n`;
    }
  }
  // v1.0c: the store. Browser catalog (coupon codes hashed, no files) + server catalog + the payment functions.
  const shop = project.store?.enabled ? project.store : undefined;
  if (shop) {
    files["src/runtime/commerce.ts"] = HEADER("Store engine (pricing, cart, checkout)") + RUNTIME_SOURCES["commerce.ts"]!;
    files["src/store.ts"] = `${HEADER("Store catalog for the browser: coupon codes are hashed, digital files left out")}import type { Catalog } from "./runtime/commerce";\n\nexport const CATALOG: Catalog = ${JSON.stringify(catalogOf(shop, true), null, 2)};\n\n/** Where buyers land after paying. */\nexport const STORE_SUCCESS = ${JSON.stringify(shop.successPage)};\n\n/** The phone app's URL scheme: buyers who paid from the app go back to it. */\nexport const APP_SCHEME = ${JSON.stringify(appScheme(project))};\n`;
    const gateways = storeGateways(project, (c) => envPrefix(project, c));
    const server = { name: shop.name, catalog: catalogOf(shop, false), payments: shop.payments, successPage: shop.successPage, cancelPage: shop.cancelPage, files: Object.fromEntries(shop.products.filter((x) => x.kind === "digital" && x.file).map((x) => [x.id, x.file!])), ...(Object.keys(gateways).length ? { gateways } : {}) };
    const { coupons, ...cat } = server.catalog;
    // v2.5a: receipts + your order note (Email settings), download links, where orders are kept.
    const em = shop.emails;
    const mailOn = !!project.email?.provider && !!(em?.receipt || em?.notify?.trim());
    const extras = { ...(em?.receipt ? { receipt: { subject: em.receiptSubject?.trim() || "Your order from {store}", body: em.receiptBody?.trim() || "Thanks for your order!\n\n{items}\n\nTotal: {total}\nOrder: {order}\n\n{downloads}" } } : {}), ...(em?.notify?.trim() ? { notify: em.notify.trim() } : {}),
      ...(shop.downloadHours ? { downloadHours: shop.downloadHours } : {}), ...(shop.orders && shop.orders !== "supabase" ? { orders: shop.orders } : {}) };
    let mailLines = "";
    if (mailOn) {
      if (!files["api/_mailer.ts"]) files["api/_mailer.ts"] = HEADER("Email sender (Gmail / Outlook OAuth, Resend, SendGrid, Postmark, Mailgun, SMTP)") + SERVER_SOURCES["mailer.ts"]!;
      const box = mailConnection(project);
      const cfg = { provider: mail.provider, from: mail.from || box?.config.account || "", ...(mail.fromName ? { fromName: mail.fromName } : {}), ...(mail.replyTo ? { replyTo: mail.replyTo } : {}), ...(box ? { wrenKey: `${envPrefix(project, box)}_WREN_KEY`, connectUrl: box.config.connectUrl ?? "" } : {}) };
      mailLines = `import { sendMail, type MailConfig } from "./_mailer";\n\nconst MAIL: MailConfig = ${JSON.stringify(cfg, null, 2)};\n`;
    }
    const storeObj = JSON.stringify({ ...server, ...extras, catalog: { ...cat, coupons: {} }, coupons }, null, 2);
    files["api/_shop.ts"] = `${HEADER("Store catalog for the server (prices, coupon codes, digital files). Server-only.")}import type { ServerStore } from "./_checkout";\n${mailLines}\nexport const STORE: ServerStore = ${mailOn ? `{\n  ...${storeObj.replace(/\n/g, "\n  ")},\n  /** Receipts + order notes go out with your Email settings. */\n  mailer: (m) => sendMail(MAIL, m, process.env),\n}` : storeObj};\n`;
    files["api/_checkout.ts"] = HEADER("Checkout, payment checks + webhooks (Stripe, Razorpay, PayPal)") + SERVER_SOURCES["checkout.ts"]!;
    const fn = (path: string, handler: string, file: string, depth: string) => {
      files[`api/${file}.ts`] = `${HEADER(`POST /api/${path} (Vercel function)`)}import { ${handler} } from "${depth}_checkout";\nimport { STORE } from "${depth}_shop";\n\nexport async function POST(request: Request): Promise<Response> {\n  return ${handler}(request, STORE, process.env);\n}\n`;
      files[`netlify/functions/${file.replace(/\//g, "-")}.ts`] = `${HEADER(`Netlify version of api/${path}`)}import { POST } from "../../api/${file}";\n\nexport default POST;\nexport const config = { path: "/api/${path}" };\n`;
    };
    fn("checkout", "handleCheckout", "checkout", "./");
    fn("checkout/verify", "handleVerify", "checkout/verify", "../");
    fn("commerce-webhook", "handleWebhook", "commerce-webhook", "./");
    fn("refund", "handleRefund", "refund", "./");
    if (Object.keys(server.files).length) {
      files["api/download.ts"] = `${HEADER("GET /api/download: signed, expiring download links for digital products (Vercel function)")}import { handleDownload } from "./_checkout";\nimport { STORE } from "./_shop";\n\nexport async function GET(request: Request): Promise<Response> {\n  return handleDownload(request, STORE, process.env);\n}\n`;
      files["netlify/functions/download.ts"] = `${HEADER("Netlify version of api/download")}import { GET } from "../../api/download";\n\nexport default GET;\nexport const config = { path: "/api/download" };\n`;
    }
    if (shop.orders === "firebase") files["firebase/wren-store.rules"] = `// Firestore rules for the store (paste into Firebase console → Firestore → Rules, next to your own).\n// Orders are written by your server (service account); buyers can read only their own.\nrules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /wren_orders/{order} {\n      allow read: if request.auth != null && request.auth.token.email != null && resource.data.email == request.auth.token.email.lower();\n      allow write: if false;\n    }\n  }\n}\n`;
    files["supabase/wren-store.sql"] = storeSql(shop);
  }
  const envLines: string[] = [];
  if (shop) envLines.push(`# Store (${shop.payments.map((x) => PAYMENT_INFO[x].label).join(", ") || "no payments yet"}). Server-only: set in your host's env vars, never commit.`, ...storeEnv(project).map((e) => `# ${e.label}\n${e.key}=`), "");
  for (const c of mcpConns) if (c.api!.auth !== "none") envLines.push(`# ${connectionName(c)} (MCP server, ${c.api!.auth === "oauth2" ? "OAuth" : c.api!.auth === "bearer" ? "token" : "key"}). Server-only: set in your host's env vars, never commit.`, ...envVarsOf(project, c).map((e) => `${e.key}=`), "");
  if (appTools.length && usesToken(project)) envLines.push("# This app's MCP server (api/mcp): agents send Authorization: Bearer <MCP_TOKEN>. Make it long + random.", "MCP_TOKEN=", "");
  if (appTools.length && usesMembers(project)) envLines.push("# Members connect agents with OAuth (api/mcp-auth): signs their codes + tokens. Long + random; change it to sign every agent out.", "MCP_AUTH_SECRET=", "");
  const oneClickConns = secretConns.filter((c) => c.api!.auth === "connect");
  if (oneClickConns.length) {
    const urls = [...new Set(oneClickConns.map((c) => c.config.connectUrl).filter(Boolean))];
    envLines.push(`# One-click connections (${oneClickConns.map(connectionName).join(", ")}): Wren filled these in when you exported (.env.local).`, "# Each key gets fresh tokens from Wren Connect's vault; nobody has to touch a developer portal. Server-only, never commit.", `WREN_CONNECT_URL=${urls[0] ?? ""}`, ...oneClickConns.flatMap((c) => envVarsOf(project, c).map((e) => `${e.key}=`)), "");
  }
  for (const c of secretConns.filter((x) => x.api!.auth !== "connect")) envLines.push(`# ${connectionName(c)} (${c.api!.auth === "oauth2" ? "OAuth 2" : c.api!.auth === "basic" ? "username + password" : c.api!.auth === "bearer" ? "token" : "API key"}). Server-only: set in your host's env vars, never commit.`, ...envVarsOf(project, c).map((e) => `${e.key}=`), "");
  if (auth) {
    const be = backendInfo(auth.backend);
    envLines.push(`# Sign-in (${be.label}). Public values, safe in the browser.`, ...be.fields.map((f) => `${f.env}=${auth.config[f.key] ?? ""}`), "");
  }
  if (mailForms.length && !mailConnection(project)) envLines.push(`# Form emails via ${mailInfo.label}. Server-only secrets: set them in your host's env vars, never commit them.`, ...mailInfo.env.map((e) => `${e.key}=`), "");
  // v1.1k-3 push notifications: api/push/* keeps device tokens + sends (Expo, APNs, FCM, Web Push).
  if (pushOn(project)) {
    const cfg = pushServerConfig(project);
    files["api/_push.ts"] = HEADER("Push notifications: device tokens + sending (Expo, APNs, FCM, Web Push)") + SERVER_SOURCES["push.ts"]!;
    files["api/_push-site.ts"] = `${HEADER("Push settings for the server (no secrets in here: they come from env vars)")}import type { PushSite } from "./_push";\n\nexport const PUSH: PushSite = ${JSON.stringify(cfg, null, 2)};\n`;
    for (const [route, handler] of [["register", "handleRegister"], ["unregister", "handleUnregister"], ["send", "handleSend"]] as const) {
      files[`api/push/${route}.ts`] = `${HEADER(`POST /api/push/${route} (Vercel function)`)}import { ${handler} } from "../_push";\nimport { PUSH } from "../_push-site";\n\nexport async function POST(request: Request): Promise<Response> {\n  return ${handler}(request, PUSH, process.env);\n}\nexport const OPTIONS = POST;\n`;
      files[`netlify/functions/push-${route}.ts`] = `${HEADER(`Netlify version of api/push/${route}`)}import { POST } from "../../api/push/${route}";\n\nexport default POST;\nexport const config = { path: "/api/push/${route}" };\n`;
    }
    files["supabase/wren-push.sql"] = PUSH_SQL;
    files["src/push-config.ts"] = `${HEADER("Push settings for the browser (public values only)")}export const PUSH = ${JSON.stringify({ key: pushOf(project).webKey ?? "", topics: autoTopics(project), launch: pushAsksAtLaunch(project) })};\n`;
    files["src/runtime/push.ts"] = HEADER("Runtime (push notifications)") + RUNTIME_SOURCES["push.ts"]!;
    files["public/wren-push-sw.js"] = PUSH_SW;
    if (shop && cfg.orders) files["api/_shop.ts"] += `\n// Paid orders tell the buyer's phones (Settings → Push notifications → Order confirmations).\nimport { orderPush } from "./_push";\nimport { PUSH } from "./_push-site";\nSTORE.onPaid = async (o) => { await orderPush(PUSH, o, process.env); };\n`;
    envLines.push(
      "# Push notifications (api/push). Wren filled these in when you exported (.env.local). Server-only, never commit.",
      "# Who may send: the studio's Send push + your own scripts use Authorization: Bearer <PUSH_ADMIN_TOKEN>.", "PUSH_ADMIN_TOKEN=",
      ...(pushOf(project).web ? ["# Web Push (the private half of the key in src/push-config.ts).", "VAPID_PRIVATE_KEY="] : []),
      ...(cfg.store === "connect" ? ["# Device tokens live in Wren Connect's push store for this app (no database needed).", "WREN_PUSH_KEY=", ...(oneClickConns.length ? [] : [`WREN_CONNECT_URL=${cfg.connectUrl ?? ""}`])] : ["# Device tokens live in your Supabase project (supabase/wren-push.sql): SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY."]),
      "# iPhone apps (native Swift): your Apple push key (.p8) from developer.apple.com → Keys.", "APNS_KEY=", "APNS_KEY_ID=", "APNS_TEAM_ID=",
      ...(cfg.fcm?.wrenKeyEnv ? ["# Android: sent through your connected Firebase project (no key to add)."] : ["# Android apps (native Kotlin): a Firebase service account JSON with Cloud Messaging, or connect Firebase in Wren.", "FCM_SERVICE_ACCOUNT="]),
      "# Optional: Expo push security (expo.dev → Access tokens) if you turned on Enhanced Security for push.", "EXPO_ACCESS_TOKEN=", "",
    );
  }
  // v2.1a backend workflows: api/flows/<path> (webhooks + calls from the pages) and api/cron/<name> (schedules).
  const flowList = liveFlows(project);
  let flowSmtp = false;
  if ((project.backend?.flows ?? []).length) files["src/runtime/flows.ts"] = HEADER("Runtime (backend workflows: one runner for the server + the Run workflow step)") + RUNTIME_SOURCES["flows.ts"]! + FLOW_CALL;
  if (flowList.length) {
    const used = flowList.flatMap((f) => [...walkStepTree(f.steps)]);
    const conns = [...new Set(used.flatMap((x) => (x.kind === "apiRequest" && x.connection ? [x.connection] : [])))].map((id) => project.integrations.find((c) => c.id === id)).filter((c): c is IntegrationRef => !!c?.api);
    const flowMcp = mcpToolsUsed(project, used);
    const mails = used.some((x) => x.kind === "sendEmail");
    const pushes = used.some((x) => x.kind === "sendPush") && pushOn(project);
    if (!files["src/runtime/logic.tsx"]) files["src/runtime/logic.tsx"] = HEADER("Runtime widgets (logic)") + RUNTIME_SOURCES["logic.tsx"]!;
    if (!files["src/runtime/forms.tsx"]) files["src/runtime/forms.tsx"] = HEADER("Runtime widgets (forms)") + RUNTIME_SOURCES["forms.tsx"]!;
    files["api/_flow-run.ts"] = HEADER("Backend workflows: webhooks, calls + schedules") + SERVER_SOURCES["flows.ts"]!;
    const imports: string[] = [`import type { FlowSpec } from "../src/runtime/flows";`, `import type { FlowDeps } from "./_flow-run";`];
    const deps: string[] = [];
    if (conns.length) {
      if (!files["api/_connect.ts"]) files["api/_connect.ts"] = HEADER("Saved API requests, run server-side with their secrets") + SERVER_SOURCES["connect.ts"]!;
      if (!files["src/runtime/connect.ts"]) files["src/runtime/connect.ts"] = HEADER("Runtime widgets (connect)") + RUNTIME_SOURCES["connect.ts"]!;
      imports.push(`import type { ConnSpec } from "../src/runtime/connect";`, `import { handleConnect } from "./_connect";`);
      deps.push(`  async call(connection, endpoint, inputs, env) {
    const r = await handleConnect(new Request("https://flow.local/api/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ connection, endpoint, inputs }) }), CONNECTIONS, env);
    const text = await r.text();
    let v: unknown = text;
    try { v = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok) throw new Error(v && typeof v === "object" && "error" in v ? String((v as { error: unknown }).error) : \`The saved request answered \${r.status}\`);
    return v;
  },`);
    }
    if (flowMcp.size) {
      // The workflows' own list of MCP servers + tools (api/mcp-call only allows what the pages use).
      if (!files["api/_mcp-call.ts"]) files["api/_mcp-call.ts"] = HEADER("MCP tools, run server-side with their sign-in") + SERVER_SOURCES["mcp-call.ts"]!;
      const servers = Object.fromEntries([...flowMcp].map(([id, tools]) => { const c = project.integrations.find((x) => x.id === id)!; return [c.id, { id: c.id, env: envPrefix(project, c), url: c.api!.baseUrl, auth: c.api!.auth, ...(c.api!.keyName ? { keyName: c.api!.keyName } : {}), ...(c.api!.headers?.some((h) => h.key.trim()) ? { headers: c.api!.headers.filter((h) => h.key.trim()) } : {}), ...(c.api!.auth === "oauth2" && c.api!.oauth ? { oauth: { tokenUrl: c.api!.oauth.tokenUrl, clientId: c.api!.oauth.clientId } } : {}), tools: [...tools].sort() }]; }));
      imports.push(`import { runTool, type McpServerSpec } from "./_mcp-call";`, `\nconst SERVERS: Record<string, McpServerSpec> = ${JSON.stringify(servers, null, 2)};`);
      for (const [id] of flowMcp) { const c = project.integrations.find((x) => x.id === id)!; if (c.api!.auth !== "none" && !mcpConns.some((m) => m.id === id)) envLines.push(`# ${connectionName(c)} (MCP server used by workflows). Server-only: set in your host's env vars, never commit.`, ...envVarsOf(project, c).map((e) => `${e.key}=`), ""); }
      deps.push(`  async mcp(connection, tool, args, env) {
    const s = SERVERS[connection];
    if (!s) throw new Error(\`No MCP server \${connection}\`);
    return runTool(s, tool, args, env);
  },`);
    }
    if (mails) {
      if (!files["api/_mailer.ts"]) files["api/_mailer.ts"] = HEADER("Form email sender (Gmail / Outlook OAuth, Resend, SendGrid, Postmark, Mailgun, SMTP)") + SERVER_SOURCES["mailer.ts"]!;
      const box = mailConnection(project);
      const cfg = { provider: mail.provider, from: mail.from || box?.config.account || "", ...(mail.fromName ? { fromName: mail.fromName } : {}), ...(mail.replyTo ? { replyTo: mail.replyTo } : {}), ...(box ? { wrenKey: `${envPrefix(project, box)}_WREN_KEY`, connectUrl: box.config.connectUrl ?? "" } : {}) };
      imports.push(`import { sendMail, type MailConfig } from "./_mailer";`);
      deps.push(`  async mail(m, env) {
    await sendMail(MAIL, m, env);
  },`);
      imports.push(`\nconst MAIL: MailConfig = ${JSON.stringify(cfg)};`);
      flowSmtp = mail.provider === "smtp";
      if (!mailForms.length && !box) envLines.push(`# Workflow emails via ${mailInfo.label}. Server-only secrets: set them in your host's env vars, never commit them.`, ...mailInfo.env.map((e) => `${e.key}=`), "");
    }
    if (pushes) {
      imports.push(`import { sendPush } from "./_push";`, `import { PUSH } from "./_push-site";`);
      deps.push(`  async push(m, env) {
    const r = await sendPush(PUSH, m, env);
    return { sent: r.sent };
  },`);
    }
    const specs = Object.fromEntries(flowList.map((f) => [f.id, { id: f.id, name: f.name, trigger: f.trigger.kind, ...(f.trigger.kind === "webhook" && f.trigger.key ? { keyEnv: flowKeyEnv(f) } : {}), steps: f.steps }]));
    const connSpecs = Object.fromEntries(conns.map((c) => [c.id, connSpec(project, c)]).filter(([, x]) => !!x));
    files["api/_flows.ts"] = `${HEADER("Backend workflows: their steps + what the server can do for them (no secrets in here: they come from env vars)")}${imports.join("\n")}\n${conns.length ? `\nconst CONNECTIONS: Record<string, ConnSpec> = ${JSON.stringify(connSpecs, null, 2)};\n` : ""}
export const FLOWS: Record<string, FlowSpec> = ${JSON.stringify(specs, null, 2)};

export const DEPS: FlowDeps = {
${deps.join("\n")}
};
`;
    for (const f of flowList) {
      const path = flowPath(f);
      const depth = "../";
      if (f.trigger.kind === "schedule") {
        const slug = flowSlug(f.name);
        files[`api/${path}.ts`] = `${HEADER(`GET /api/${path}: "${f.name.replace(/[\r\n"]/g, " ")}", started on schedule (Vercel Cron / Wren Hosting)`)}import { handleCron } from "${depth}_flow-run";\nimport { DEPS, FLOWS } from "${depth}_flows";\n\nexport async function GET(request: Request): Promise<Response> {\n  return handleCron(request, ${JSON.stringify(f.id)}, FLOWS, DEPS, process.env);\n}\nexport const POST = GET;\n`;
        files[`netlify/functions/cron-${slug}.ts`] = `${HEADER(`Netlify scheduled version of api/${path}`)}import { runCron } from "../../api/_flow-run";\nimport { DEPS, FLOWS } from "../../api/_flows";\n\nexport default async function run(): Promise<Response> {\n  const r = await runCron(${JSON.stringify(f.id)}, FLOWS, DEPS, process.env);\n  return new Response(r.text, { status: r.status });\n}\nexport const config = { schedule: ${JSON.stringify(flowCrons(project).find((c) => c.flow === f.id)!.schedule)} };\n`;
      } else {
        files[`api/${path}.ts`] = `${HEADER(`/api/${path}: "${f.name.replace(/[\r\n"]/g, " ")}" (${f.trigger.kind === "webhook" ? "webhook" : "called by the app's actions"})`)}import { handleFlow } from "${depth}_flow-run";\nimport { DEPS, FLOWS } from "${depth}_flows";\n\nexport async function POST(request: Request): Promise<Response> {\n  return handleFlow(request, ${JSON.stringify(f.id)}, FLOWS, DEPS, process.env);\n}\n${f.trigger.kind === "webhook" ? "export const GET = POST;\n" : ""}export const OPTIONS = POST;\n`;
        files[`netlify/functions/flow-${f.trigger.path}.ts`] = `${HEADER(`Netlify version of api/${path}`)}import { POST } from "../../api/${path}";\n\nexport default POST;\nexport const config = { path: "/api/${path}" };\n`;
      }
    }
    const keyed = flowList.filter((f) => f.trigger.kind === "webhook" && f.trigger.key);
    if (keyed.length) envLines.push("# Webhook keys: callers send ?key=… or an X-Wren-Key header. Make each one long + random. Server-only.", ...keyed.map((f) => `${flowKeyEnv(f)}=`), "");
    if (flowCrons(project).length) envLines.push("# Scheduled workflows: Vercel Cron + Wren Hosting send Authorization: Bearer <CRON_SECRET> (Wren Hosting sets it for you).", "CRON_SECRET=", "");
  }
  if (envLines.length) files[".env.example"] = envLines.join("\n");

  // Integrations
  const an = analyticsExport(project);
  const ga = an.ga4 || project.integrations.find((i) => i.id === "google-analytics")?.config.measurementId;
  // With the analytics runtime on, it sends page_view itself (on every route change), so gtag skips its own.
  const head = (ga && /^G-[A-Z0-9]{4,}$/.test(ga)
    ? `\n    <script async src="https://www.googletagmanager.com/gtag/js?id=${ga}"></script>\n    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}'${an.on ? ", { send_page_view: false }" : ""});</script>`
    : "") + (an.plausible ? `\n    <script defer data-domain="${an.plausible.domain}" src="${an.plausible.host}/js/script.js"></script>` : "");
  if (an.on) {
    if (!files["src/runtime/logic.tsx"]) files["src/runtime/logic.tsx"] = HEADER("Runtime widgets (logic)") + RUNTIME_SOURCES["logic.tsx"]!;
    if (!files["src/runtime/forms.tsx"]) files["src/runtime/forms.tsx"] = HEADER("Runtime widgets (forms)") + RUNTIME_SOURCES["forms.tsx"]!;
    files["src/runtime/analytics.ts"] = HEADER("Runtime (analytics + A/B tests)") + RUNTIME_SOURCES["analytics.ts"]!;
    files["src/analytics.ts"] = `${HEADER("Analytics settings: Wren Analytics site, GA4 / Plausible, A/B tests (no secrets in here)")}import type { AnalyticsSettings } from "./runtime/analytics";\n\nexport const ANALYTICS: AnalyticsSettings = ${JSON.stringify(an.settings, null, 2)};\n`;
  }
  for (const i of project.integrations) if (!i.api && !["google-analytics", "webhook"].includes(i.provider ?? i.id)) warnings.push({ level: "warning", path: `integrations.${i.id}`, message: `Integration "${i.id}" isn't supported by the React compiler v0.1 yet` });

  files["index.html"] = indexHtml(project, opts, head);
  Object.assign(files, seoFiles(project, opts));
  // v2.6a agents look for the member sign-in at the root /.well-known addresses: route them to api/mcp-auth/metadata.
  if (files["api/mcp-auth/metadata.ts"]) {
    try {
      const vc = JSON.parse(files["vercel.json"] ?? "{}") as { rewrites?: { source: string; destination: string }[] };
      const wk = [["oauth-protected-resource", "resource"], ["oauth-authorization-server", "server"], ["openid-configuration", "server"]].flatMap(([n, d]) => [{ source: `/.well-known/${n}`, destination: `/api/mcp-auth/metadata?doc=${d}` }, { source: `/.well-known/${n}/:path*`, destination: `/api/mcp-auth/metadata?doc=${d}` }]);
      vc.rewrites = [...wk, ...(vc.rewrites ?? []).filter((r) => !r.source.startsWith("/.well-known/o"))];
      files["vercel.json"] = JSON.stringify(vc, null, 2) + "\n";
    } catch { /* left as is */ }
  }
  const crons = flowCrons(project);
  if (crons.length) {
    try { const vc = JSON.parse(files["vercel.json"] ?? "{}") as Record<string, unknown>; vc.crons = crons.map((c) => ({ path: c.path, schedule: c.schedule })); files["vercel.json"] = JSON.stringify(vc, null, 2) + "\n"; } catch { /* left as is */ }
    files["wren-crons.json"] = JSON.stringify(crons.map((c) => ({ path: c.path, schedule: c.schedule })), null, 2) + "\n";
  }
  // v2.3a CMS API: GET /api/cms (what's here) + /api/cms/<collection> (published rows as JSON, search, filters, sort, pages).
  const cmsList = apiCollections(project);
  if (cmsList.length) {
    files["api/_cms-api.ts"] = HEADER("CMS API: read-only JSON for your collections") + SERVER_SOURCES["cms-api.ts"]!;
    const data = cmsList.map(({ collection: c, slug: s2 }) => ({ slug: s2, name: c.name, fields: c.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })), rows: rowsOf(fillSlugs(c)) }));
    files["api/_cms-data.ts"] = `${HEADER("Collections served by the CMS API (drafts + scheduled rows stay hidden until their time; export again after edits)")}import type { CmsCollection } from "./_cms-api";

export const CMS: CmsCollection[] = ${JSON.stringify(data, null, 1)};
`;
    files["api/cms.ts"] = `${HEADER("GET /api/cms: the collections this site serves (Vercel function)")}import { handleCmsIndex } from "./_cms-api";
import { CMS } from "./_cms-data";

export async function GET(request: Request): Promise<Response> { return handleCmsIndex(request, CMS); }
export const OPTIONS = GET;
`;
    files["netlify/functions/cms.ts"] = `${HEADER("Netlify version of api/cms")}import { GET } from "../../api/cms";

export default GET;
export const config = { path: "/api/cms" };
`;
    for (const { slug: s2 } of cmsList) {
      files[`api/cms/${s2}.ts`] = `${HEADER(`GET /api/cms/${s2} (Vercel function)`)}import { handleCms } from "../_cms-api";
import { CMS } from "../_cms-data";

const COLLECTION = CMS.find((c) => c.slug === ${JSON.stringify(s2)});

export async function GET(request: Request): Promise<Response> { return handleCms(request, COLLECTION); }
export const OPTIONS = GET;
`;
      files[`netlify/functions/cms-${s2}.ts`] = `${HEADER(`Netlify version of api/cms/${s2}`)}import { GET } from "../../api/cms/${s2}";

export default GET;
export const config = { path: "/api/cms/${s2}" };
`;
    }
  }
  const storeMail = !!project.store?.enabled && !!project.email?.provider && !!(project.store.emails?.receipt || project.store.emails?.notify?.trim());
  const smtp = ((mailForms.length > 0 || storeMail) && mail.provider === "smtp") || flowSmtp;
  files["package.json"] = JSON.stringify({
    name: slug, private: true, version: "0.1.0", type: "module",
    scripts: { dev: "vite", build: "tsc -b && vite build && node scripts/seo.mjs", preview: "vite preview", ...(mailForms.length && mailInfo.auth === "oauth" && !mailConnection(project) ? { "email:connect": "node scripts/email-connect.mjs" } : {}), ...(oauthConns.length ? { connect: "node scripts/connect.mjs" } : {}) },
    dependencies: { react: "^19.2.0", "react-dom": "^19.2.0", ...authDeps, ...playerDeps, ...(smtp ? { nodemailer: "^6.9.0" } : {}), ...Object.fromEntries(Object.entries(project.codePackages ?? {}).filter(([k]) => k !== "react" && k !== "react-dom")) },
    devDependencies: { "@types/react": "^19.2.0", "@types/react-dom": "^19.2.0", "@vitejs/plugin-react": "^5.0.0", typescript: "~5.6.0", vite: "^7.0.0", ...(mailForms.length || storeMail ? { "@types/node": "^22.0.0" } : {}), ...(smtp ? { "@types/nodemailer": "^6.4.0" } : {}) },
  }, null, 2) + "\n";
  files["vite.config.ts"] = project.codeFiles && Object.keys(project.codeFiles).length
    // v1.2a: imported code keeps its "@/…" + "~/…" imports working.
    ? `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\nimport { fileURLToPath } from "node:url";\n\nconst imported = fileURLToPath(new URL("./src/imported", import.meta.url));\n\nexport default defineConfig({ plugins: [react()], resolve: { alias: { "@": imported, "~": imported } } });\n`
    : `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()] });\n`;
  files["tsconfig.json"] = JSON.stringify({
    compilerOptions: { target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler", jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true, noUnusedLocals: true },
    include: ["src"],
  }, null, 2) + "\n";
  files[".gitignore"] = "node_modules\ndist\n.DS_Store\n.env\n.env.local\n";
  files["builder.project.json"] = JSON.stringify({ ...input, comments: undefined }, null, 2) + "\n"; // v1.3c: review comments stay in Wren
  files["README.md"] = `# ${project.name}

Exported from ${BRAND.name} (React + TypeScript, schema v${project.schemaVersion}, project version ${project.version}).

## Run it

\`\`\`bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
\`\`\`

## What's inside

- \`src/pages/\` one component per page (${project.pages.map((p) => `\`${p.route}\``).join(", ")})
- \`src/components/\` the blocks this project uses (\`user/\` holds your own components)
- \`src/data/\` collections with their seed data
- \`src/logic/actions.ts\` actions from the visual logic editor
- \`src/runtime/\` tiny router + state store (no extra dependencies)
- \`src/styles/theme.css\` design tokens as CSS variables
- \`builder.project.json\` the original Project Tree, so this export can be re-imported later

No lock-in: this code runs without the builder. Edits made here won't sync back to the builder (yet).
${readmeSeo(project)}${cmsList.length ? readmeCms(cmsList.map((x) => ({ slug: x.slug, name: x.collection.name, fields: x.collection.fields.map((f) => f.key) }))) : ""}${pushOn(project) ? readmePush(project) : ""}${auth ? readmeAuth(project) : ""}${mailForms.length ? readmeEmail(mailInfo, mailForms.map((f) => f.form), !!mailConnection(project)) : ""}${apiConns.length ? readmeConnections(project, apiConns) : ""}${mcpConns.length || appTools.length ? readmeMcp(project, mcpConns, appTools) : ""}${shop ? readmeStore(project) : ""}`;
  if (isMultilingual(project) && !opts.locale) addLocales(project, files, registry, opts, warnings);
  return { files, issues: warnings };
}


// ---------------- Languages ----------------

const normPath = (p: string) => { const out: string[] = []; for (const seg of p.split("/")) { if (seg === "..") out.pop(); else if (seg && seg !== ".") out.push(seg); } return out.join("/"); };
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
function relPath(fromDir: string, to: string): string {
  const a = fromDir.split("/").filter(Boolean), b = to.split("/").filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const r = [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
  return r.startsWith(".") ? r : `./${r}`;
}
const LOCAL_DIRS = /^src\/(pages|components\/user|data)\//;

/**
 * Every extra language gets its own translated copy of the pages, components and data under src/locales/<code>/,
 * sharing the runtime, styles, logic and store. App.tsx picks the copy for the language in the URL.
 */
function addLocales(project: Project, files: Record<string, string>, registry: Registry, opts: CompileOptions, warnings: Issue[]) {
  const extra = localesOf(project).slice(1);
  const ident = (code: string) => code.replace(/[^A-Za-z0-9]/g, "_");
  for (const l of extra) {
    const sub = compileReact(translateProject(project, l.code, registry), registry, { ...opts, locale: l.code });
    for (const w of sub.issues) if (w.level === "warning" && !warnings.some((x) => x.message === w.message)) warnings.push(w);
    const base = `src/locales/${l.code}/`;
    for (const [path, src] of Object.entries(sub.files)) {
      if (!LOCAL_DIRS.test(path) || path === "src/pages/NotFoundPage.tsx") continue;
      const to = path.replace(/^src\//, base);
      files[to] = src.replace(/from "(\.{1,2}\/[^"]+)"/g, (_m, spec: string) => {
        const target = normPath(`${dirOf(path)}/${spec}`);
        const moved = LOCAL_DIRS.test(`${target}/`) || LOCAL_DIRS.test(target) ? (target === "src/pages/NotFoundPage" ? target : target.replace(/^src\//, base)) : target;
        return `from "${relPath(dirOf(to), moved)}"`;
      });
    }
  }
  setCompileLocale("");
  // App.tsx: each page import becomes a wrapper that renders the copy for the current language.
  const app = files["src/App.tsx"]!;
  const wrappers: string[] = [];
  const out = app.replace(/^import (\w+) from "\.\/pages\/(\w+)";$/gm, (line, name: string, file: string) => {
    if (file === "NotFoundPage") return line;
    wrappers.push(`/** ${name} in every language. */\nfunction ${name}() {\n  const locale = useLocale();\n  ${extra.map((l) => `if (locale === ${JSON.stringify(l.code)}) return <${name}_${ident(l.code)} />;`).join("\n  ")}\n  return <${name}_default />;\n}`);
    return [`import ${name}_default from "./pages/${file}";`, ...extra.map((l) => `import ${name}_${ident(l.code)} from "./locales/${l.code}/pages/${file}";`)].join("\n");
  });
  const withHook = out.replace(/import \{ RouterProvider, Routes/, "import { RouterProvider, Routes, useLocale");
  const firstConst = withHook.search(/^(const |function |export default)/m);
  files["src/App.tsx"] = `${withHook.slice(0, firstConst)}${wrappers.join("\n\n")}\n\n${withHook.slice(firstConst)}`;
}

/** v1.0l: what the exported app needs for analytics + A/B tests. */
function analyticsExport(p: Project) {
  const a = p.analytics ?? {};
  const exps = (a.experiments ?? []).map((e) => ({ key: e.key, status: e.status, ...(e.winner ? { winner: e.winner } : {}), variants: e.variants.map((v) => ({ key: v.key, weight: v.weight })) }));
  const wren = !!(a.wren && a.siteId && a.endpoint);
  const ga4 = a.ga4?.measurementId && /^G-[A-Z0-9]{4,}$/.test(a.ga4.measurementId) ? a.ga4.measurementId : "";
  const plausible = a.plausible?.domain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(a.plausible.domain) ? { domain: a.plausible.domain, host: (a.plausible.host || "https://plausible.io").replace(/\/+$/, "") } : undefined;
  const tracks = [...walkSteps(p)].some((s) => s.kind === "track");
  const on = wren || !!ga4 || !!plausible || exps.length > 0 || tracks;
  const settings = { ...(wren ? { endpoint: a.endpoint, site: a.siteId } : {}), ...(ga4 ? { ga4 } : {}), ...(plausible ? { plausible: plausible.domain } : {}), ...(exps.length ? { experiments: exps } : {}) };
  return { on, ga4, plausible, settings };
}

/** Shared with the React Native compiler (same data files, same actions, same list helpers). */
export const __shared = { emitActions, emitCollection, stateTsType, QUERY, HEADER, authSettingsSource, emitAuthBackend };

/** api/_push-site.ts: what the push server needs to know (public values only). */
export function pushServerConfig(p: Project): PushServerConfig {
  const pc = pushOf(p);
  const sb = p.integrations.find((c) => c.provider === "supabase" && c.api?.auth === "connect");
  const fb = p.integrations.find((c) => c.provider === "firebase" && c.api?.auth === "connect");
  const a = p.auth?.enabled ? p.auth : undefined;
  const lang = p.targets.language;
  const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
  const bundleId = lang === "swift" ? `app.wren.${appScheme(p)}` : `app.wren.${slug.replace(/-/g, "")}`;
  const connectUrl = p.integrations.map((c) => c.config.connectUrl).find(Boolean) || a?.config.connectUrl || "";
  return {
    name: p.name || "App",
    topics: pc.topics.map((t) => t.id), auto: autoTopics(p),
    store: sb || a?.backend === "supabase" ? "supabase" : "connect",
    ...(connectUrl ? { connectUrl } : {}),
    ...(a ? { auth: a.backend === "supabase" ? { backend: "supabase" as const, url: a.config.url ?? "", anonKey: a.config.anonKey ?? "" } : { backend: "firebase" as const, apiKey: a.config.apiKey ?? "" } } : {}),
    apns: { bundleId },
    ...(fb?.config.projectRef ? { fcm: { project: fb.config.projectRef, wrenKeyEnv: `${envPrefix(p, fb)}_WREN_KEY` } } : {}),
    ...(pc.web && pc.webKey ? { web: { publicKey: pc.webKey } } : {}),
    ...(pc.orders.enabled && p.store?.enabled ? { orders: { title: pc.orders.title, body: pc.orders.body } } : {}),
  };
}

/** public/wren-push-sw.js: shows Web Push messages and opens their page when tapped. */
export const PUSH_SW = `// Wren push notifications for this website. Generated by Wren. Safe to edit after export.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.title || "New notification", { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: d.data || {} }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || "/";
  const url = new URL(raw, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (new URL(c.url).origin === self.location.origin && "focus" in c) { if (c.url !== url && "navigate" in c) c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
`;

function readmePush(p: Project): string {
  const pc = pushOf(p), cfg = pushServerConfig(p);
  return `
## Push notifications

Phones and browsers sign up through \`api/push/register\` once people say yes (${pc.askAt === "launch" ? "the apps ask on first open" : "when an Enable push step runs"}${pc.web ? "; browsers only ask after a tap" : ""}). Device tokens are kept ${cfg.store === "supabase" ? "in your Supabase project (\`supabase/wren-push.sql\`, set up by Wren)" : "in Wren Connect's push store for this app (\`WREN_PUSH_KEY\`)"}.${pc.topics.length ? ` Topics: ${pc.topics.map((t) => `\`${t.id}\`${t.auto ? " (everyone)" : ""}`).join(", ")}.` : ""}

Send one from Wren (Settings → Push notifications → Send a push), from an agent (\`send_push\`), or from anywhere:

\`\`\`bash
curl -X POST https://<your-domain>/api/push/send \\
  -H "Authorization: Bearer $PUSH_ADMIN_TOKEN" -H "Content-Type: application/json" \\
  -d '{"title":"Fresh bread","body":"Out of the oven","url":"/menu"${pc.topics[0] ? `,"topic":"${pc.topics[0].id}"` : ""}}'
\`\`\`

Who sends what: the React Native app goes through Expo's push service (run \`eas init\` once), iPhone apps through Apple (\`APNS_KEY\`, \`APNS_KEY_ID\`, \`APNS_TEAM_ID\` from developer.apple.com → Keys), Android apps through Firebase (${cfg.fcm ? "your connected Firebase project: nothing to add" : "\`FCM_SERVICE_ACCOUNT\`, or connect Firebase in Wren"}), the website through Web Push (\`VAPID_PRIVATE_KEY\`, filled in by Wren). Devices that uninstall are removed on the next send.${cfg.orders ? " Paid orders also tell the buyer's signed-in devices." : ""}
`;
}
