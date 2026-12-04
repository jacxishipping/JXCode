import type { ComponentDef, Condition, Node, Project, StyleClass, StyleTokens } from "../../core/src/types.ts";
import { coreRegistry } from "../../core/src/registry.ts";
import { mapBuiltIn, mapCentre, mapPins } from "../../core/src/maps.ts";
import { isParamRoute, listQueryOf } from "../../core/src/cms.ts";
import { resolveInstance } from "../../core/src/components.ts";
import { embedUrl, lines, tableRows } from "../../core/src/media.ts";
import { svgMarkupFor } from "../../core/src/assets.ts";
import { resolveToken } from "../../core/src/theme.ts";
import { primaryFamily } from "../../core/src/fonts.ts";
import { formEmailSettings, sendsEmail } from "../../core/src/email.ts";
import { codeComponentById, codePropValue } from "../../core/src/index.ts";
import { camel, indent } from "../../compiler-react/src/util.ts";
import { Resolver, objSrc, rnStyle, splitText, type RnStyle } from "./style.ts";

/** Everything one screen needs while its layers are turned into React Native. */
export interface Ctx {
  p: Project;
  r: Resolver;
  /** Something shown differently on phones: what → where (for MOBILE.md). */
  note: (what: string, where?: string) => void;
  styles: Map<string, string>;
  ui: Set<string>;
  blocks: Set<string>;
  shop: Set<string>;
  /** Sign-in pieces this screen uses (runtime/auth). */
  auth: Set<string>;
  /** Members are on in this project. */
  authOn?: boolean;
  forms: Set<string>;
  web: Set<string>;
  /** v2.6c code components that run natively here (their names; imported as Code<Name>). */
  code?: Set<string>;
  nativeCode?: Map<string, { name: string }>;
  media: Set<string>;
  logic: Set<string>;
  icons: Set<string>;
  collections: Set<string>;
  store: Set<string>;
  usesActions: boolean;
  usesState: boolean;
  usesQuery: boolean;
  usesRepeat: boolean;
  /** Calls the website's server functions (form emails, saved requests, MCP, checkout). */
  usesServer?: boolean;
  fontKeys: Map<string, string>;
  item?: { v: string; collection: string };
  index?: string;
  depth: number;
  row: { wide: boolean; phone: boolean };
  inst: number;
  /** Inside a text layer (HTML headings with inline words): children render as nested text. */
  inText?: boolean;
}

const J = (v: unknown) => JSON.stringify(v);
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : v == null ? d : String(v));

// ---------------------------------------------------------------- styles

function classTokens(p: Project, node: Node): StyleClass[] {
  return (node.classes ?? []).map((id) => (p.styles ?? []).find((s) => s.id === id)).filter((x): x is StyleClass => !!x);
}
/** Desktop = base; wide screens (tablets) get the tablet overrides, phones tablet + phone (they cascade). */
export function tokens(p: Project, node: Node): { wide: StyleTokens; phone: StyleTokens; responsiveColumns: boolean } {
  const cls = classTokens(p, node);
  const base: StyleTokens = Object.assign({}, ...cls.map((c) => c.style), node.style ?? {});
  const tab: StyleTokens = Object.assign({}, ...cls.map((c) => c.responsive?.tablet ?? {}), node.responsive?.tablet ?? {});
  const ph: StyleTokens = Object.assign({}, ...cls.map((c) => c.responsive?.phone ?? {}), node.responsive?.phone ?? {});
  return { wide: { ...base, ...tab }, phone: { ...base, ...tab, ...ph }, responsiveColumns: tab.columns !== undefined || ph.columns !== undefined || tab.gridMin !== undefined || ph.gridMin !== undefined };
}

function register(ctx: Ctx, wide: Record<string, string>, phone: Record<string, string>): string | null {
  const a = objSrc(wide), b = objSrc(phone);
  if (!Object.keys(wide).length && !Object.keys(phone).length) return null;
  const src = a === b ? a : `wide ? ${a} : ${b}`;
  let key = ctx.styles.get(src);
  if (!key) { key = `n${ctx.styles.size + 1}`; ctx.styles.set(src, key); }
  return `s.${key}`;
}

interface Sx { style: string | null; text: string | null; lh: string; lines: string; bg: string; pointer: string; hide: (jsx: string) => string; wide: StyleTokens; phone: StyleTokens }

/** Styles for a layer. `asText`: one style (Text takes box + text styles); otherwise text styles are inherited by children. */
function sx(node: Node, ctx: Ctx, asText = false): Sx {
  const t = tokens(ctx.p, node);
  const fonts = (stack: string) => fontFor(ctx, stack);
  const w = rnStyle(t.wide, ctx.r, "tablet", { row: ctx.row.wide, fonts });
  const ph = rnStyle(t.phone, ctx.r, "phone", { row: ctx.row.phone, fonts });
  const one = (x: RnStyle) => ({ ...x.view, ...x.text });
  let style: string | null, text: string | null = null;
  if (asText) style = register(ctx, one(w), one(ph));
  else { splitText(w); splitText(ph); style = register(ctx, w.view, ph.view); text = register(ctx, w.text, ph.text); }
  const pick = <T,>(a: T | undefined, b: T | undefined, f: (v: T) => string) => (a === b ? (a === undefined ? "" : f(a)) : `{wide ? ${a === undefined ? "undefined" : f(a)} : ${b === undefined ? "undefined" : f(b)}}`);
  const lhA = pick(w.lh, ph.lh, (v) => String(v));
  const lh = lhA ? (lhA.startsWith("{") ? ` lh=${lhA}` : ` lh={${lhA}}`) : "";
  const lnA = pick(w.lines, ph.lines, (v) => String(v));
  const ln = lnA ? (lnA.startsWith("{") ? ` lines=${lnA}` : ` lines={${lnA}}`) : "";
  const bg = w.bg ? ` bg=${J(w.bg)}${w.bgSize && w.bgSize !== "cover" ? ` bgSize=${J(w.bgSize)}` : ""}` : "";
  const pointer = w.pointerNone ? " pointerNone" : "";
  const hide = (jsx: string) => (w.hidden && ph.hidden ? "" : w.hidden ? `{!wide && (\n${indent(jsx, 2)}\n)}` : ph.hidden ? `{wide && (\n${indent(jsx, 2)}\n)}` : jsx);
  return { style, text, lh, lines: ln, bg, pointer, hide, wide: t.wide, phone: t.phone };
}

export function fontFor(ctx: Ctx, stack: string): string | undefined {
  if (stack === "family.body") return ctx.fontKeys.has("@body") ? J(ctx.fontKeys.get("@body")) : undefined;
  if (stack === "family.heading") return ctx.fontKeys.has("@heading") ? J(ctx.fontKeys.get("@heading")) : undefined;
  const fam = primaryFamily(stack);
  return ctx.fontKeys.has(fam) ? J(fam) : undefined;
}

const styleArr = (...parts: (string | null | undefined | false)[]) => { const xs = parts.filter(Boolean) as string[]; return xs.length === 0 ? "" : xs.length === 1 ? ` style={${xs[0]}}` : ` style={[${xs.join(", ")}]}`; };

// ---------------------------------------------------------------- bindings

function bindingExpr(b: string, ctx: Ctx): string {
  if (b.startsWith("=")) { ctx.logic.add("formula"); return `formula(${J(b.slice(1))}, ${scope(ctx)})`; }
  const [ns, key] = b.split(".") as [string, string];
  if (b === "index") return ctx.index ?? "0";
  if (ns === "data") { ctx.collections.add(key); return camel(key); }
  if (b === "item") return ctx.item?.v ?? "undefined";
  if (ns === "item") return `${ctx.item?.v ?? "({} as Record<string, unknown>)"}?.${b.split(".").slice(1).join("?.")}`;
  ctx.usesState = true;
  return `state.${b.split(".").slice(1).join("?.")}`;
}
function scope(ctx: Ctx): string {
  ctx.usesState = true;
  if (ctx.authOn) { ctx.auth.add("useAuth"); ctx.logic.add("userScope"); }
  return `{ state${ctx.item ? `, item: ${ctx.item.v}` : ""}${ctx.index ? `, index: ${ctx.index}` : ""}${ctx.authOn ? ", user: userScope(user)" : ""} }`;
}
function atArg(ctx: Ctx): string {
  if (!ctx.item) return "";
  return ctx.index ? `{ item: ${ctx.item.v}, index: ${ctx.index} }` : `{ item: ${ctx.item.v} }`;
}
/** A text value: a JS expression that is always a string. */
function textVal(node: Node, prop: string, ctx: Ctx, fallback = ""): string {
  const b = node.bind?.[prop];
  if (b) { ctx.logic.add("text"); return `text(${bindingExpr(b, ctx)})`; }
  return J(str(node.props[prop], fallback));
}
function numVal(node: Node, prop: string, ctx: Ctx, d: number): string {
  const b = node.bind?.[prop];
  if (b) return `Number(${bindingExpr(b, ctx)} ?? ${d})`;
  return String(num(node.props[prop], d));
}
/** Values for block props: bound expressions or JSON literals. */
function anyVal(node: Node, prop: string, ctx: Ctx): string | null {
  const b = node.bind?.[prop];
  if (b) return bindingExpr(b, ctx);
  const v = node.props[prop];
  return v === undefined || v === null || v === "" ? null : J(v);
}
function routeExpr(route: string, ctx: Ctx): string {
  if (!isParamRoute(route) || !ctx.item) return J(route);
  const v = ctx.item.v;
  return "`" + route.split("/").map((seg) => (seg.startsWith(":") ? "${encodeURIComponent(String(" + v + "?." + seg.slice(1) + ' ?? ""))}' : seg)).join("/") + "`";
}
function action(id: unknown, ctx: Ctx): string | null {
  if (typeof id !== "string" || !id || !ctx.p.logic.actions.some((a) => a.id === id)) return null;
  ctx.usesActions = true;
  const at = atArg(ctx);
  return `() => void actions.${id}(undefined${at ? `, ${at}` : ""})`;
}
function actionWith(id: unknown, ctx: Ctx, arg: string): string | null {
  if (typeof id !== "string" || !id || !ctx.p.logic.actions.some((a) => a.id === id)) return null;
  ctx.usesActions = true;
  const at = atArg(ctx);
  return `(${arg}: unknown) => void actions.${id}(${arg}${at ? `, ${at}` : ""})`;
}

// ---------------------------------------------------------------- layers

const FALLBACK: Record<string, [string, string]> = {
  "element.rive": ["Rive animation", "Rive needs a native build; it's shown on the website."],
};

const TONE: Record<string, string> = { muted: "TX.muted", primary: "TX.primary", accent: "TX.accent" };
const TONE_COLOR: Record<string, string> = { muted: "theme.colors.muted", primary: "theme.colors.primary", accent: "theme.colors.accent", default: "theme.colors.text" };

export function emitNode(node: Node, ctx: Ctx): string {
  if (node.visibleOn && !node.visibleOn.includes("react-native")) return "";
  let out = emitRaw(node, ctx);
  if (!out) return "";
  if (node.type === "element.button" && node.disabledIf?.length) out = wrapCheck(node, out, ctx);
  out = withMotion(node, out, ctx);
  if (node.visibleIf?.length) out = wrapWhen(node.visibleIf, node.visibleMatch, out, ctx);
  return out;
}

/** Appear on scroll becomes a native animation; other web motion (hover, parallax, scenes, cursors) is listed. */
function withMotion(node: Node, out: string, ctx: Ctx): string {
  const e = node.effects;
  if (!e || ctx.inText) return out;
  if (e.parallax || e.scene || e.scroll || e.pointer || e.drag || e.loop) ctx.note("Scroll + pointer effects (parallax, scenes, tilt, loops, dragging) stay on the website");
  const a = e.appear;
  if (!a || !out) return out;
  ui(ctx, "Appear");
  // Word / letter reveals: plain text layers become a row of pieces that appear one after another.
  if (a.split && /^<T[\s>]/.test(out) && out.endsWith("</T>") && !out.slice(2).includes("<T")) {
    ui(ctx, "Words");
    return out.replace(/^<T/, `<Words split=${J(a.split)} preset=${J(a.preset ?? "slideUp")} ms={${num(a.duration, 600)}} delay={${num(a.delay, 0)}} stagger={${num(a.stagger, 60)}}${a.distance ? ` distance={${num(a.distance, 18)}}` : ""}`).replace(/<\/T>$/, "</Words>");
  }
  if (a.split) ctx.note("Word-by-word reveals on rich text (the whole text fades in on phones)");
  return `<Appear preset=${J(a.preset ?? "fade")} ms={${num(a.duration, 600)}} delay={${num(a.delay, 0)}}${a.distance ? ` distance={${num(a.distance, 24)}}` : ""}>\n${indent(out, 2)}\n</Appear>`;
}

function ruleScope(rules: Condition[], ctx: Ctx): string {
  const wantsState = rules.some((r) => r.source.startsWith("state.") || r.op === "formula" || !/^(item|field|user|ab)\./.test(r.source));
  if (wantsState) ctx.usesState = true;
  const wantsUser = !!ctx.authOn && rules.some((r) => r.source.startsWith("user.") || r.op === "formula" || /\buser\./.test(String(r.value ?? "")));
  if (wantsUser) ctx.auth.add("useAuth");
  return `${wantsState ? " state={state}" : ""}${ctx.item ? ` item={${ctx.item.v} as object}` : ""}${wantsUser ? " user={user}" : ""}`;
}
function wrapWhen(rules: Condition[], match: "all" | "any" | undefined, out: string, ctx: Ctx): string {
  ctx.logic.add("When");
  return `<When rules={${J(rules)}}${match === "any" ? ` match="any"` : ""}${ruleScope(rules, ctx)}>\n${indent(out, 2)}\n</When>`;
}
function wrapCheck(node: Node, out: string, ctx: Ctx): string {
  ctx.logic.add("Check");
  return `<Check rules={${J(node.disabledIf)}}${node.disabledMatch === "any" ? ` match="any"` : ""}${ruleScope(node.disabledIf!, ctx)}>\n  {(off) => (\n${indent(out.replace("<Button ", "<Button disabled={off} "), 4)}\n  )}\n</Check>`;
}

function children(node: Node, ctx: Ctx, dir?: { wide: StyleTokens; phone: StyleTokens }): string {
  const prev = ctx.row;
  if (dir) ctx.row = { wide: dir.wide.direction === "row", phone: dir.phone.direction === "row" };
  const out = (node.children ?? []).map((c) => emitNode(c, ctx)).filter(Boolean).join("\n");
  ctx.row = prev;
  return out;
}
const wrapTag = (open: string, inner: string, close: string) => (inner ? `${open}\n${indent(inner, 2)}\n${close}` : `${open.replace(/>$/, " />")}`);
const ui = (ctx: Ctx, ...names: string[]) => { for (const n of names) ctx.ui.add(n); };
const fallback = (ctx: Ctx, node: Node, what: string, note: string, st?: string) => { ui(ctx, "Fallback"); ctx.note(what, note); return `<Fallback what=${J(what)} note=${J(note)}${st ?? ""} />`; };

function box(node: Node, ctx: Ctx, extra = ""): string {
  ui(ctx, "Box");
  const x = sx(node, ctx);
  const inner = children(node, ctx, x);
  return x.hide(wrapTag(`<Box${extra}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}${x.lh}${x.bg}${x.pointer}>`, inner, "</Box>"));
}

function emitRaw(node: Node, ctx: Ctx): string {
  const p = node.props;
  const fb = FALLBACK[node.type];
  if (fb) { const x = sx(node, ctx); return x.hide(fallback(ctx, node, fb[0], fb[1], styleArr(x.style))); }
  switch (node.type) {
    // ---------- layout
    case "layout.section": return box(node, ctx, p.anchor ? ` anchor=${J(String(p.anchor))}` : "");
    case "layout.container": case "layout.stack": case "layout.card": {
      const to = typeof p.to === "string" && p.to ? ` to={${routeExpr(p.to, ctx)}}` : "";
      return box(node, ctx, to);
    }
    case "layout.grid": return grid(node, ctx, children);
    case "layout.form": {
      ctx.forms.add("Form");
      const x = sx(node, ctx);
      const sub = actionWith(p.onSubmit, ctx, "values");
      const attrs = [`name=${J(str(p.name, "Form"))}`, p.submitLabel !== undefined ? `submitLabel=${J(str(p.submitLabel))}` : "", p.submitVariant && p.submitVariant !== "primary" ? `submitVariant=${J(p.submitVariant)}` : "", p.successText ? `successText=${J(str(p.successText))}` : "", p.endpoint ? `endpoint=${J(str(p.endpoint))}` : "", sub ? `onSubmit={${sub}}` : ""].filter(Boolean);
      if (p.multiStep === true) ctx.note("Multi-step forms (one page on phones)");
      if (sendsEmail(formEmailSettings(node))) { attrs.push("notify"); ctx.usesServer = true; }
      return x.hide(wrapTag(`<Form ${attrs.join(" ")}${styleArr(x.style)}>`, children(node, ctx, x), "</Form>"));
    }
    case "layout.modal": {
      ui(ctx, "ModalLayer"); ctx.store.add("ui"); ctx.store.add("closeModal");
      const x = sx(node, ctx);
      const id = J(node.id);
      return wrapTag(`<ModalLayer open={ui.modals.includes(${id})} onClose={${p.dismissable === false ? "() => undefined" : `() => closeModal(${id})`}}${styleArr(x.style)}>`, children(node, ctx, x), "</ModalLayer>");
    }
    case "layout.accordion": {
      ui(ctx, "Accordion");
      const x = sx(node, ctx);
      return x.hide(`<Accordion open={${p.open ? 0 : "null"}}${styleArr(x.style)} items={[{ title: ${textVal(node, "title", ctx)}, body: (\n  <>\n${indent(children(node, ctx) || "{null}", 4)}\n  </>\n) }]} />`);
    }
    case "layout.tabs": {
      ui(ctx, "Tabs");
      const x = sx(node, ctx);
      const labels = lines(p.labels);
      const kids = (node.children ?? []).map((c) => emitNode(c, ctx));
      const tabs = labels.map((l, i) => `{ title: ${J(l)}, body: (\n  <>\n${indent(kids[i] || "{null}", 4)}\n  </>\n) }`);
      return x.hide(`<Tabs${styleArr(x.style)} tabs={[\n${indent(tabs.join(",\n"), 2)}\n]} />`);
    }
    case "layout.carousel": {
      ui(ctx, "Carousel");
      const x = sx(node, ctx);
      const per = Math.max(1, num(p.perView, 1));
      if (num(p.autoplay, 0) > 0) ctx.note("Carousel autoplay (people swipe on phones)");
      return x.hide(wrapTag(`<Carousel gap={${num(p.gap, 16)}} peek={${per === 1 ? 0.86 : +(0.92 / per).toFixed(3)}}${styleArr(x.style)}>`, children(node, ctx), "</Carousel>"));
    }
    case "layout.ticker": {
      ui(ctx, "Ticker");
      const x = sx(node, ctx);
      const prev = ctx.row; ctx.row = { wide: true, phone: true };
      const kids = (node.children ?? []).map((c) => emitNode(c, ctx)).filter(Boolean).join("\n");
      ctx.row = prev;
      return x.hide(`<Ticker speed={${num(p.speed, 30)}}${styleArr(x.style)}>\n  <View style={{ flexDirection: "row", alignItems: "center", gap: ${num(p.gap, 56)}, paddingRight: ${num(p.gap, 56)} }}>\n${indent(kids, 4)}\n  </View>\n</Ticker>`);
    }
    case "layout.collectionList": return collectionList(node, ctx);
    case "html.element": return htmlElement(node, ctx);
    case "html.svg": {
      ui(ctx, "Svg");
      const x = sx(node, ctx);
      const vb = String((p.attrs as Record<string, unknown> | undefined)?.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
      const ratio = vb.length === 4 && vb[2]! > 0 && vb[3]! > 0 ? +(vb[2]! / vb[3]!).toFixed(4) : 0;
      return x.hide(`<Svg markup={${J(svgOf(node))}}${ratio ? ` ratio={${ratio}}` : ""}${styleArr(x.style)} />`);
    }
    case "layout.repeat": return repeat(node, ctx);
    case "component.instance": return instance(node, ctx);
    case "component.slot": return children(node, ctx);

    // ---------- text
    case "element.text": {
      ui(ctx, "T", "TX");
      const x = sx(node, ctx, true);
      if (ctx.inText) return x.hide(`<T inline${styleArr(x.style)}>{${textVal(node, "text", ctx)}}</T>`);
      const tone = TONE[str(p.tone)] ?? "";
      return x.hide(`<T${styleArr(`TX.${["xs", "sm", "md", "lg", "xl"].includes(str(p.size)) ? p.size : "md"}`, tone, x.style)}${x.lh || " lh={1.6}"}${x.lines}>{${textVal(node, "text", ctx)}}</T>`);
    }
    case "element.heading": {
      ui(ctx, "T", "TX");
      const x = sx(node, ctx, true);
      const lvl = Math.min(6, Math.max(1, Number(p.level ?? 2) || 2));
      return x.hide(`<T role="header"${styleArr(`TX.h${lvl}`, x.style)}${x.lh || " lh={1.1}"}${x.lines}>{${textVal(node, "text", ctx)}}</T>`);
    }
    case "element.badge": {
      ui(ctx, "Badge");
      const x = sx(node, ctx);
      return x.hide(`<Badge label={${textVal(node, "text", ctx)}}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""} />`);
    }
    case "element.quote": {
      ui(ctx, "Quote");
      const x = sx(node, ctx);
      const author = p.author || node.bind?.author ? `author={${textVal(node, "author", ctx)}${p.role ? ` + ${J(`, ${str(p.role)}`)}` : ""}}` : "";
      return x.hide(`<Quote text={${textVal(node, "text", ctx)}} ${author}${styleArr(x.style)} />`);
    }
    case "element.richText": {
      ui(ctx, "RichText");
      const x = sx(node, ctx);
      return x.hide(`<RichText html={${textVal(node, "source", ctx)}}${styleArr(x.style)} />`);
    }
    case "element.list": {
      ui(ctx, "BulletList");
      const x = sx(node, ctx);
      const b = node.bind?.items;
      const items = b ? `String(${bindingExpr(b, ctx)} ?? "").split("\\n").filter(Boolean)` : J(lines(p.items));
      return x.hide(`<BulletList items={${items}}${p.style === "number" ? " ordered" : ""}${styleArr(x.style)} />`);
    }
    case "code.component": {
      const def = codeComponentById(ctx.p, p.component);
      if (!def) return "";
      const nat = ctx.nativeCode?.get(def.id);
      if (!nat) { ctx.web.add("CodeView"); ctx.usesServer = true; }
      const values = (p.values ?? {}) as Record<string, unknown>;
      const kv: string[] = [];
      for (const prop of def.props) {
        const b = node.bind?.[`values.${prop.key}`];
        if (b) { kv.push(`${J(prop.key)}: ${bindingExpr(b, ctx)}`); continue; }
        const v = codePropValue(prop, values);
        if (v === undefined || v === null || v === "") continue;
        kv.push(`${J(prop.key)}: ${JSON.stringify(v)}`);
      }
      const x = sx(node, ctx);
      if (nat) { (ctx.code ??= new Set()).add(def.name); return x.hide(`<View${styleArr(x.style)}>\n  <Code${def.name}${kv.length ? ` {...{ ${kv.join(", ")} }}` : ""} />\n</View>`); }
      ctx.note("Code components (shown from your published website in a web view; their events stay on the website)");
      return x.hide(`<CodeView name=${J(def.name)}${kv.length ? ` props={{ ${kv.join(", ")} }}` : ""}${styleArr(x.style)} />`);
    }
    case "element.localeSwitcher": { if ((ctx.p.i18n?.locales.length ?? 0) < 2) return ""; const x = sx(node, ctx); return x.hide(`<LocaleSwitcher${str(p.variant) === "inline" ? ' variant="inline"' : ""}${p.codes ? " codes" : ""} />`); }
    case "element.code": { ui(ctx, "Code"); const x = sx(node, ctx); return x.hide(`<Code code={${J(str(p.code))}}${styleArr(x.style)} />`); }
    case "element.table": { ui(ctx, "Table"); const x = sx(node, ctx); return x.hide(`<Table rows={${J(tableRows(p.rows))}}${p.header !== false ? " header" : ""}${styleArr(x.style)} />`); }
    case "element.typewriter": {
      ui(ctx, "Typewriter", "TX");
      const x = sx(node, ctx, true);
      const lvl = str(p.level, "2");
      const b = node.bind?.words;
      const words = b ? `String(${bindingExpr(b, ctx)} ?? "").split("\\n").filter(Boolean)` : J(lines(p.words));
      return x.hide(`<Typewriter words={${words}} prefix={${J(str(p.prefix))}} speed={${num(p.speed, 70)}}${styleArr(lvl === "text" ? "TX.xl" : `TX.h${Math.min(6, Number(lvl) || 2)}`, x.style)} />`);
    }
    case "element.counter": {
      ui(ctx, "Counter", "TX");
      const x = sx(node, ctx, true);
      const size = ["xs", "sm", "md", "lg", "xl", "xxl", "display"].includes(str(p.size)) ? str(p.size) : "xxl";
      return x.hide(`<Counter to={${numVal(node, "to", ctx, 1200)}} from={${numVal(node, "from", ctx, 0)}} ms={${num(p.duration, 1600)}} decimals={${num(p.decimals, 0)}} prefix={${textVal(node, "prefix", ctx)}} suffix={${textVal(node, "suffix", ctx)}}${styleArr(`TX.${size}`, `{ fontWeight: "900" }`, x.style)} />`);
    }
    case "element.countdown": { ui(ctx, "Countdown"); const x = sx(node, ctx); return x.hide(`<Countdown to={${textVal(node, "to", ctx)}} done={${textVal(node, "doneText", ctx, "We're live!")}}${styleArr(x.style)} />`); }

    // ---------- actions + links
    case "element.button": {
      ui(ctx, "Button");
      const x = sx(node, ctx);
      const on = action(p.onClick, ctx);
      const size = ["sm", "md", "lg"].includes(str(p.size)) ? str(p.size) : "md";
      return x.hide(`<Button label={${textVal(node, "label", ctx)}} variant=${J(str(p.variant, "primary"))}${size !== "md" ? ` size="${size}"` : ""}${on ? ` onPress={${on}}` : ""}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""} />`);
    }
    case "element.link": {
      ui(ctx, "Link");
      const x = sx(node, ctx);
      const target = typeof p.href === "string" && p.href ? `href={${J(p.href)}}` : `to={${routeExpr(str(p.to, "/"), ctx)}}`;
      return x.hide(`<Link label={${textVal(node, "label", ctx)}} ${target}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""} />`);
    }

    // ---------- media
    case "element.image": {
      ui(ctx, "Img");
      const x = sx(node, ctx);
      const b = node.bind?.src;
      let src = b ? `String(${bindingExpr(b, ctx)} ?? "")` : J(str(p.src));
      if (!b && typeof p.srcPhone === "string" && p.srcPhone) src = `wide ? ${typeof p.srcTablet === "string" && p.srcTablet ? J(p.srcTablet) : src} : ${J(p.srcPhone)}`;
      else if (!b && typeof p.srcTablet === "string" && p.srcTablet) src = `wide ? ${J(p.srcTablet)} : ${src}`;
      const fixedH = x.wide.height !== undefined || x.wide.aspectRatio !== undefined;
      return x.hide(`<Img src={${src}}${p.alt ? ` alt={${textVal(node, "alt", ctx)}}` : ""}${p.fit && p.fit !== "cover" ? ` fit=${J(p.fit)}` : ""}${fixedH ? "" : ` height={${num(p.height, 320)}}`}${styleArr(x.style)} />`);
    }
    case "element.avatar": {
      ui(ctx, "Avatar");
      const x = sx(node, ctx);
      const src = node.bind?.src ? `src={String(${bindingExpr(node.bind.src, ctx)} ?? "")}` : p.src ? `src={${J(p.src)}}` : "";
      const av = `<Avatar ${src} name={${textVal(node, "name", ctx)}} size={${num(p.size, 56)}} />`;
      if (!p.showName) return x.hide(av.replace(" />", `${styleArr(x.style)} />`));
      ui(ctx, "T", "Box");
      return x.hide(`<Box style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, ${x.style ?? "{}"}]}>\n  ${av}\n  <View>\n    <T style={{ fontWeight: "800" }}>{${textVal(node, "name", ctx)}}</T>${p.caption ? `\n    <T style={{ color: theme.colors.muted }}>{${textVal(node, "caption", ctx)}}</T>` : ""}\n  </View>\n</Box>`);
    }
    case "element.icon": {
      ui(ctx, "Icon");
      const x = sx(node, ctx);
      const name = str(p.icon, "sparkles");
      ctx.icons.add(name);
      const color = TONE_COLOR[str(p.tone, "primary")] ?? "theme.colors.primary";
      const icon = `<Icon name=${J(name)} size={${num(p.size, 28)}} stroke={${num(p.stroke, 2)}} color={${color}}${p.badge ? "" : styleArr(x.style)} />`;
      return x.hide(p.badge ? `<View style={[{ width: ${num(p.size, 28) + 24}, height: ${num(p.size, 28) + 24}, borderRadius: ${Math.round((num(p.size, 28) + 24) / 3)}, backgroundColor: theme.colors.secondary, alignItems: "center", justifyContent: "center" }, ${x.style ?? "{}"}]}>\n  ${icon}\n</View>` : icon);
    }
    case "element.svg": {
      ui(ctx, "Svg");
      const x = sx(node, ctx);
      const markup = svgMarkupFor(p, (v) => String(resolveToken(ctx.p.theme, v) ?? v));
      return x.hide(`<Svg markup={${J(markup)}}${styleArr(x.style)} />`);
    }
    case "element.gallery": {
      ui(ctx, "Gallery");
      const x = sx(node, ctx);
      const b = node.bind?.images;
      return x.hide(`<Gallery images={${b ? `((${bindingExpr(b, ctx)} ?? []) as unknown[]).map((g) => (typeof g === "string" ? { src: g } : g as { src: string; alt?: string })) as { src: string; alt?: string }[]` : J(Array.isArray(p.images) ? p.images : [])}} columns={${num(p.columns, 3)}} gap={${num(p.gap, 12)}}${styleArr(x.style)} />`);
    }
    case "element.video": { ctx.media.add("video"); const x = sx(node, ctx); return x.hide(`<Video src={${textVal(node, "src", ctx)}}${p.controls === false ? " controls={false}" : ""}${styleArr(x.style)} />`); }
    case "element.audio": { ctx.media.add("audio"); const x = sx(node, ctx); return x.hide(`<Audio src={${textVal(node, "src", ctx)}}${p.title ? ` title={${textVal(node, "title", ctx)}}` : ""}${styleArr(x.style)} />`); }
    case "element.lottie": {
      ctx.media.add("lottie");
      const x = sx(node, ctx);
      if (p.play === "hover" || p.play === "click") ctx.note("Lottie play-on-hover/click (plays on its own on phones)");
      return x.hide(`<Lottie src={${J(str(p.src))}}${p.loop === false ? " loop={false}" : ""}${num(p.speed, 1) !== 1 ? ` speed={${num(p.speed, 1)}}` : ""} height={${num(p.height, 280)}}${styleArr(x.style)} />`);
    }
    case "element.embed": {
      ctx.web.add("Embed");
      const x = sx(node, ctx);
      const [aw, ah] = str(p.aspect, "16:9").split(":").map(Number);
      const ratio = aw && ah ? +(aw / ah).toFixed(4) : 16 / 9;
      return x.hide(`<Embed url={${J(embedUrl(str(p.url)))}}${styleArr(`{ height: undefined, aspectRatio: ${ratio} }`, x.style)} />`);
    }
    case "element.map": {
      ctx.web.add("MapView"); const x = sx(node, ctx);
      const c = mapCentre(node); const pins = mapPins(ctx.p, node); const built = mapBuiltIn(ctx.p, node);
      return x.hide(`<MapView query={${textVal(node, "address", ctx)}}${built && c ? ` lat={${c.lat}} lng={${c.lng}}` : ""}${built ? ` pins={${JSON.stringify(pins)}} mapStyle=${JSON.stringify(String(p.style ?? "streets"))}` : ""} zoom={${num(p.zoom, 14)}} height={${num(p.height, 320)}}${styleArr(x.style)} />`);
    }
    case "element.html": { ctx.web.add("HtmlView"); const x = sx(node, ctx); return x.hide(`<HtmlView html={${J(str(p.code))}} height={${num(p.height, 0) > 0 ? num(p.height, 0) : 220}}${styleArr(x.style)} />`); }

    // ---------- small things
    case "element.divider": { ui(ctx, "Divider"); const x = sx(node, ctx); return x.hide(`<Divider${styleArr(x.style)} />`); }
    case "element.spacer": { ui(ctx, "Spacer"); const x = sx(node, ctx); return x.hide(`<Spacer size={${num(p.size, 32)}}${styleArr(x.style)} />`); }
    case "element.progress": { ui(ctx, "Progress"); const x = sx(node, ctx); return x.hide(`<Progress value={${numVal(node, "value", ctx, 0)}}${p.label ? ` label={${textVal(node, "label", ctx)}}` : ""}${styleArr(x.style)} />`); }
    case "element.rating": {
      ui(ctx, "Stars", "T");
      const x = sx(node, ctx);
      const stars = `<Stars value={${numVal(node, "value", ctx, 5)}} max={${Math.min(10, Math.max(1, Math.round(num(p.max, 5))))}} />`;
      return x.hide(p.label ? `<View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, ${x.style ?? "{}"}]}>\n  ${stars}\n  <T style={{ color: theme.colors.muted }}>{${textVal(node, "label", ctx)}}</T>\n</View>` : stars.replace(" />", `${styleArr(x.style)} />`));
    }
    case "element.socialLinks": {
      ui(ctx, "Social");
      const x = sx(node, ctx);
      const items = ((p.items as { network?: string; url?: string }[]) ?? []).filter((i) => i.url).map((i) => ({ network: str(i.network, "website"), url: str(i.url) }));
      return x.hide(`<Social links={${J(items)}} size={${num(p.size, 20)}}${styleArr(x.style)} />`);
    }

    // ---------- form fields
    case "element.input": case "element.textarea": {
      ctx.forms.add("TextField");
      const x = sx(node, ctx);
      const kind = node.type === "element.textarea" ? "" : str(p.inputType, "text");
      return x.hide(`<TextField name=${J(str(p.name, "field"))} label={${textVal(node, "label", ctx)}}${p.placeholder ? ` placeholder={${textVal(node, "placeholder", ctx)}}` : ""}${kind && kind !== "text" ? ` kind=${J(kind)}` : ""}${node.type === "element.textarea" ? " multiline" : ""}${p.required ? " required" : ""}${styleArr(x.style)} />`);
    }
    case "element.select": { ctx.forms.add("SelectField"); const x = sx(node, ctx); return x.hide(`<SelectField name=${J(str(p.name, "choice"))} label={${textVal(node, "label", ctx)}} options={${J(lines(p.options))}}${p.placeholder ? ` placeholder={${J(str(p.placeholder))}}` : ""}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
    case "element.radioGroup": { ctx.forms.add("RadioField"); const x = sx(node, ctx); return x.hide(`<RadioField name=${J(str(p.name, "choice"))} label={${textVal(node, "label", ctx)}} options={${J(lines(p.options))}}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
    case "element.checkbox": { ctx.forms.add("CheckboxField"); const x = sx(node, ctx); return x.hide(`<CheckboxField name=${J(str(p.name, "agree"))} label={${textVal(node, "label", ctx)}}${p.checked ? " checked" : ""}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
    case "element.toggle": { ctx.forms.add("ToggleField"); const x = sx(node, ctx); return x.hide(`<ToggleField name=${J(str(p.name, "toggle"))} label={${textVal(node, "label", ctx)}}${p.checked ? " checked" : ""}${styleArr(x.style)} />`); }
    case "element.slider": { ctx.forms.add("SliderField"); const x = sx(node, ctx); return x.hide(`<SliderField name=${J(str(p.name, "amount"))} label={${textVal(node, "label", ctx)}} min={${num(p.min, 0)}} max={${num(p.max, 100)}} step={${num(p.step, 1)}} value={${num(p.value, 50)}}${styleArr(x.style)} />`); }
    case "element.fileUpload": { ctx.forms.add("FileField"); ctx.media.add("files"); const x = sx(node, ctx); return x.hide(`<FileField name=${J(str(p.name, "files"))} label={${textVal(node, "label", ctx)}}${p.accept ? ` accept=${J(str(p.accept))}` : ""}${p.multiple === false ? " multiple={false}" : ""} maxMb={${num(p.maxMb, 10)}}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
    case "element.signature": { ctx.forms.add("SignatureField"); const x = sx(node, ctx); return x.hide(`<SignatureField name=${J(str(p.name, "signature"))} label={${textVal(node, "label", ctx)}} height={${num(p.height, 160)}}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
    case "element.ratingInput": { ctx.forms.add("RatingField"); const x = sx(node, ctx); return x.hide(`<RatingField name=${J(str(p.name, "rating"))} label={${textVal(node, "label", ctx)}} max={${num(p.max, 5)}}${p.required ? " required" : ""}${styleArr(x.style)} />`); }
  }
  if (node.type.startsWith("block.") || node.type === "element.userMenu") return block(node, ctx);
  ctx.note(`${coreRegistry.get(node.type)?.label ?? node.type} layers`);
  return "";
}

const TEXT_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "strong", "b", "em", "i", "u", "small", "label", "a", "li", "blockquote", "code", "mark", "sub", "sup", "q", "cite", "figcaption", "dt", "dd", "time", "abbr", "s", "del", "ins", "kbd", "pre", "legend", "caption", "th", "td"]);
const BLOCK_TAGS = new Set(["div", "section", "article", "header", "footer", "main", "nav", "aside", "ul", "ol", "figure", "form", "dl", "details", "summary", "fieldset", "address", "hgroup", "search", "table", "thead", "tbody", "tr", "picture"]);
const INLINE_LOOK: Record<string, string> = { strong: `{ fontWeight: "800" }`, b: `{ fontWeight: "800" }`, em: `{ fontStyle: "italic" }`, i: `{ fontStyle: "italic" }`, u: `{ textDecorationLine: "underline" }`, s: `{ textDecorationLine: "line-through" }`, del: `{ textDecorationLine: "line-through" }`, a: `{ color: theme.colors.primary }`, code: `{ fontFamily: "monospace" }`, kbd: `{ fontFamily: "monospace" }`, small: `{ fontSize: theme.font.sm }`, mark: `{ backgroundColor: "#fde68a" }` };

/** HTML layers become native views: text tags → Text (nesting like inline HTML), boxes → View, img → Image, svg → SvgXml. */
/** v1.2e: <input> / <textarea> / <select> layers: native fields, saved both ways to their variable when bound. */
function htmlField(node: Node, tag: string, attrs: Record<string, unknown>, ctx: Ctx): string {
  const x = sx(node, ctx);
  const type = String(attrs.type ?? "text").toLowerCase();
  const two = node.bind?.checked ?? node.bind?.value;
  const key = two?.startsWith("state.") ? two.slice(6).split(".")[0]! : "";
  const vt = ctx.p?.logic?.state.find((v) => v.key === key)?.type;
  const set = key ? (val: string) => { ctx.store.add("update"); ctx.usesState = true; return `(v) => update((s) => ({ ...s, ${J(key)}: ${val} }))`; } : null;
  if (type === "hidden" || type === "submit" || type === "button" || type === "file") return "";
  if (type === "checkbox" || type === "radio") {
    ui(ctx, "Check");
    const cur = key ? `!!state[${J(key)}]` : attrs.checked !== undefined ? "true" : "false";
    return x.hide(`<Check value={${cur}}${set ? ` onChange={${set("v")}}` : ""}${styleArr(x.style)} />`);
  }
  ui(ctx, "Input");
  const options = tag === "select" ? (node.children ?? []).filter((c) => String(c.props.tag ?? "") === "option").map((c) => str(c.props.text) || str((c.props.attrs as Record<string, unknown> | undefined)?.value)) : null;
  const cur = key ? `String(state[${J(key)}] ?? "")` : null;
  const kind = type === "email" ? "email" : type === "number" || type === "range" ? "number" : type === "tel" ? "tel" : type === "url" ? "url" : type === "password" ? "password" : "";
  return x.hide(`<Input${cur ? ` value={${cur}}` : ""}${set ? ` onChange={${set(vt === "number" ? "Number(v)" : "v")}}` : ""}${attrs.placeholder ? ` placeholder={${J(str(attrs.placeholder))}}` : ""}${kind ? ` kind=${J(kind)}` : ""}${tag === "textarea" ? " multiline" : ""}${options ? ` options={${J(options)}}` : ""}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""} />`);
}

function htmlElement(node: Node, ctx: Ctx): string {
  const p = node.props;
  const tag = String(p.tag ?? "div").toLowerCase();
  const attrs = (p.attrs ?? {}) as Record<string, unknown>;
  // v1.2e: text bound to variables / formulas / the row, attributes from values, inputs saved to their variable.
  const ownText = node.bind?.text ? `{${textVal(node, "text", ctx)}}` : str(p.text) ? `{${J(str(p.text))}}` : "";
  if (tag === "br") return ctx.inText ? `{"\n"}` : "";
  const ab = (k: string) => node.bind?.[`attr.${k}`];
  if (tag === "input" || tag === "textarea" || tag === "select") return htmlField(node, tag, attrs, ctx);
  if (tag === "hr") { ui(ctx, "Divider"); const x = sx(node, ctx); return x.hide(`<Divider${styleArr(x.style)} />`); }
  if (tag === "img") { ui(ctx, "Img"); const x = sx(node, ctx); const fixed = x.wide.height !== undefined || x.wide.aspectRatio !== undefined; return x.hide(`<Img src={${ab("src") ? `String(${bindingExpr(ab("src")!, ctx)} ?? "")` : J(str(attrs.src))}}${attrs.alt ? ` alt={${J(str(attrs.alt))}}` : ""}${fixed ? "" : ` height={${Number(attrs.height) || 240}}`}${styleArr(x.style)} />`); }
  const href = typeof attrs.href === "string" ? attrs.href : "";
  const hrefB = ab("href");
  const dis = ab("disabled");
  let on = action(p.onClick, ctx) ?? (hrefB ? `() => follow(String(${bindingExpr(hrefB, ctx)} ?? ""))` : href && !href.startsWith("#") ? `() => follow(${J(href)})` : null);
  if (on && !p.onClick) ui(ctx, "follow");
  // disabled={…}: no tap while it holds.
  if (on && dis) on = `() => { if (!(${bindingExpr(dis, ctx)})) (${on})(); }`;
  if (TEXT_TAGS.has(tag) || ctx.inText) {
    ui(ctx, "T", "TX");
    const x = sx(node, ctx, true);
    const prev = ctx.inText;
    // A headline made of word-reveal pieces (Meridian's "Brands that / age well."): one row of words, each piece on its own clock.
    const kidsAll = node.children ?? [];
    if (!prev && !ownText && kidsAll.length && kidsAll.every((c) => c.type === "element.text" && c.effects?.appear?.split && !c.visibleIf?.length)) {
      ui(ctx, "Words");
      const parts = kidsAll.map((c) => { const a = c.effects!.appear!; const cx = sx(c, ctx, true); return `{ text: String(${textVal(c, "text", ctx)}), ${cx.style ? `style: ${cx.style}, ` : ""}delay: ${num(a.delay, 0)}, stagger: ${num(a.stagger, 60)} }`; });
      const a0 = kidsAll[0]!.effects!.appear!;
      const h = /^h([1-6])$/.exec(tag);
      const base = h ? `TX.h${h[1]}` : tag === "small" ? "TX.sm" : "TX.md";
      return x.hide(`<Words${h ? ` role="header"` : ""}${styleArr(base, INLINE_LOOK[tag], x.style)}${x.lh || (h ? " lh={1.1}" : " lh={1.6}")} split=${J(a0.split)} preset=${J(a0.preset ?? "slideUp")} ms={${num(a0.duration, 600)}}${a0.distance ? ` distance={${num(a0.distance, 18)}}` : ""} parts={[${parts.join(", ")}]} />`);
    }
    ctx.inText = true;
    const kids = (node.children ?? []).map((c) => emitNode(c, ctx)).filter(Boolean).join("\n");
    ctx.inText = prev;
    const inner = [ownText, kids].filter(Boolean).join("\n");
    const look = INLINE_LOOK[tag];
    if (prev) return x.hide(`<T inline${styleArr(look, x.style)}${on ? ` onPress={${on}}` : ""}>${inner.includes("\n") ? `\n${indent(inner, 2)}\n` : inner}</T>`);
    const h = /^h([1-6])$/.exec(tag);
    const base = h ? `TX.h${h[1]}` : tag === "small" ? "TX.sm" : "TX.md";
    return x.hide(`<T${h ? ` role="header"` : ""}${styleArr(base, look, x.style)}${x.lh || (h ? " lh={1.1}" : " lh={1.6}")}${x.lines}${on ? ` onPress={${on}}` : ""}>${inner.includes("\n") ? `\n${indent(inner, 2)}\n` : inner || "{\"\"}"}</T>`);
  }
  if (BLOCK_TAGS.has(tag) || tag === "button") {
    const extra = on ? ` onPress={${on}}` : "";
    if (!ownText) return box(node, ctx, extra);
    ui(ctx, "Box", "T");
    const x = sx(node, ctx);
    const kids = children(node, ctx, x);
    return x.hide(`<Box${extra}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}${x.lh}>\n  <T>${ownText}</T>${kids ? `\n${indent(kids, 2)}` : ""}\n</Box>`);
  }
  if (tag === "svg") { ui(ctx, "Svg"); const x = sx(node, ctx); return x.hide(`<Svg markup={${J(svgOf(node))}}${styleArr(x.style)} />`); }
  ctx.note(`<${tag}> HTML layers`);
  return box(node, ctx);
}

const xmlEsc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** An SVG layer tree → markup for SvgXml. */
function svgOf(n: Node): string {
  const tag = String(n.props.tag ?? "g").replace(/[^A-Za-z0-9:-]/g, "") || "g";
  const attrs = Object.entries((n.props.attrs ?? {}) as Record<string, unknown>).filter(([k, v]) => v !== undefined && v !== null && v !== false && /^[A-Za-z_:][A-Za-z0-9_:.-]*$/.test(k) && !/^on/i.test(k)).map(([k, v]) => ` ${k}="${xmlEsc(String(v === true ? "" : v))}"`).join("");
  const ns = tag === "svg" && !(n.props.attrs as Record<string, unknown> | undefined)?.xmlns ? ` xmlns="http://www.w3.org/2000/svg"` : "";
  const inner = `${xmlEsc(str(n.props.text))}${(n.children ?? []).map(svgOf).join("")}`;
  return `<${tag}${ns}${attrs}>${inner}</${tag}>`;
}

function gridAttrs(node: Node, ctx: Ctx, x: Sx, defCols: number): string {
  const t = tokens(ctx.p, node);
  const cw = Math.min(6, Math.max(1, Number(x.wide.columns ?? defCols) || defCols)), cp = Math.min(6, Math.max(1, Number(x.phone.columns ?? cw) || cw));
  const mw = x.wide.gridMin, mp = x.phone.gridMin;
  if (mw || mp) return ` min={${mw === mp ? mw : `wide ? ${mw ?? "undefined"} : ${mp ?? "undefined"}`}}`;
  if (t.responsiveColumns) return ` columns={${cw === cp ? cw : `wide ? ${cw} : ${cp}`}}`;
  return ` columns={${cw}} auto`;
}
function grid(node: Node, ctx: Ctx, kidsOf: (n: Node, c: Ctx, d?: { wide: StyleTokens; phone: StyleTokens }) => string): string {
  ui(ctx, "Grid");
  const x = sx(node, ctx);
  if (x.wide.gridAreas) ctx.note("Grid areas (cells flow in order on phones)");
  const inner = kidsOf(node, ctx);
  return x.hide(wrapTag(`<Grid${gridAttrs(node, ctx, x, 3)}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}>`, inner, "</Grid>"));
}

function collectionList(node: Node, ctx: Ctx): string {
  const p = node.props;
  const cid = String(p.collection ?? "");
  const col = ctx.p.data.collections.find((c) => c.id === cid);
  if (!col) return "";
  ctx.collections.add(cid); ctx.usesQuery = true; ui(ctx, "T", "TX");
  const prev = ctx.item;
  const v = prev ? `item${ctx.depth + 2}` : "item";
  ctx.item = { v, collection: cid }; ctx.depth++;
  const x = sx(node, ctx);
  const kids = children(node, ctx, x);
  ctx.depth--; ctx.item = prev;
  const lq = listQueryOf(node);
  const q = J({ ...(lq.sortBy ? { sortBy: lq.sortBy, dir: lq.dir } : {}), ...(lq.filterField ? { filterField: lq.filterField, filterOp: lq.filterOp, filterValue: lq.filterValue } : {}), ...(lq.limit ? { limit: lq.limit } : {}) });
  if (num(p.perPage, 0) > 0 || p.search === true) ctx.note("Collection paging + search (phones show the whole list)");
  const empty = `<T style={[TX.muted, { textAlign: "center", paddingVertical: 24 }]}>${"{" + J(str(p.emptyText, "Nothing here yet.")) + "}"}</T>`;
  const body = `<Each items={query(${camel(cid)}, ${q})} empty={${empty}}>\n  {(${v}) => (\n    <>\n${indent(kids || "{null}", 6)}\n    </>\n  )}\n</Each>`;
  const isGrid = x.wide.columns !== undefined || x.wide.gridMin !== undefined || x.phone.columns !== undefined;
  if (isGrid) { ui(ctx, "Grid"); return x.hide(`<Grid${gridAttrs(node, ctx, x, 3)}${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}>\n${indent(body, 2)}\n</Grid>`); }
  ui(ctx, "Box");
  return x.hide(`<Box${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}>\n${indent(body, 2)}\n</Box>`);
}

function repeat(node: Node, ctx: Ctx): string {
  const p = node.props;
  const b = node.bind?.source;
  ctx.usesRepeat = true; ui(ctx, "Box", "T", "TX");
  const prev = { item: ctx.item, index: ctx.index };
  const v = prev.item ? `item${ctx.depth + 2}` : "item";
  const iv = prev.index ? `index${ctx.depth + 2}` : "index";
  ctx.item = { v, collection: b?.startsWith("state.") ? `repeat:${b.slice(6)}` : b?.startsWith("data.") ? b.slice(5) : "" };
  ctx.index = iv; ctx.depth++;
  const x = sx(node, ctx);
  const kids = children(node, ctx, x);
  ctx.depth--; ctx.item = prev.item; ctx.index = prev.index;
  const list = b ? bindingExpr(b, ctx) : "[]";
  const limit = Math.max(0, Math.round(num(p.limit, 0)));
  const usesV = new RegExp(`\\b${v}\\b`).test(kids), usesI = new RegExp(`\\b${iv}\\b`).test(kids);
  const params = usesI ? `(${usesV ? v : `_${v}`}: any, ${iv}: number)` : `(${usesV ? v : `_${v}`}: any)`;
  const empty = str(p.emptyText).trim() ? ` empty={<T style={TX.muted}>${"{" + J(str(p.emptyText)) + "}"}</T>}` : "";
  return x.hide(`<Box${styleArr(x.style)}${x.text ? ` text={${x.text}}` : ""}>\n  <Repeat items={${list} as readonly unknown[]}${limit ? ` limit={${limit}}` : ""}${empty}>\n    {${params} => (\n      <>\n${indent(kids || "{null}", 8)}\n      </>\n    )}\n  </Repeat>\n</Box>`);
}

function setBind(n: Node, id: string, path: string, b: string): Node {
  if (n.id === id) return { ...n, bind: { ...(n.bind ?? {}), [path]: b } };
  return n.children ? { ...n, children: n.children.map((c) => setBind(c, id, path, b)) } : n;
}
function setKids(n: Node, id: string, kids: Node[]): Node {
  if (n.id === id) return { ...n, children: kids };
  return n.children ? { ...n, children: n.children.map((c) => setKids(c, id, kids)) } : n;
}

/** Components are drawn inline on phones: the master with this copy's values, variant, layers and styles. */
function instance(node: Node, ctx: Ctx): string {
  const p = node.props;
  const def = (ctx.p.components ?? []).find((c: ComponentDef) => c.id === p.component);
  if (!def || ctx.inst > 12) return "";
  let root = resolveInstance(def, (p.values ?? {}) as Record<string, unknown>, { variantId: typeof p.variant === "string" ? p.variant : undefined, bakeVariant: true });
  for (const prop of def.props) {
    const b = node.bind?.[`values.${prop.key}`];
    for (const t of prop.targets) {
      if (b && t.kind === "prop") root = setBind(root, t.nodeId, t.path, b);
      if (t.kind === "slot") {
        const fill = (node.children ?? []).find((c) => c.type === "component.slot" && c.props.slot === prop.key);
        if (fill?.children?.length) root = setKids(root, t.nodeId, fill.children);
      }
    }
  }
  if ((def.events ?? []).length) ctx.note("Component events (inline copies run their own actions)");
  root = { ...root, style: { ...(root.style ?? {}), ...(node.style ?? {}) }, responsive: { ...(root.responsive ?? {}), ...Object.fromEntries(Object.entries(node.responsive ?? {}).map(([k, v]) => [k, { ...(root.responsive?.[k] ?? {}), ...(v ?? {}) }])) }, classes: [...(root.classes ?? []), ...(node.classes ?? [])], ...(node.visibleIf?.length ? { visibleIf: node.visibleIf, visibleMatch: node.visibleMatch } : {}) };
  ctx.inst++;
  const out = emitNode(root, ctx);
  ctx.inst--;
  return out;
}

/** Ready-made sections: native versions with the same props. */
const BLOCK_PROPS: Record<string, { name: string; props: (string | [string, string])[]; shop?: boolean; auth?: boolean }> = {
  "block.signIn": { name: "SignInPanel", props: ["title", "subtitle", "signUpTitle", "start", "showSignUp", "terms"], auth: true },
  "block.account": { name: "AccountPanel", props: ["title", "showRole", "allowName", "allowPassword", "allowDelete"], auth: true },
  "block.resetPassword": { name: "ResetPanel", props: ["title", "text"], auth: true },
  "element.userMenu": { name: "UserMenu", props: ["signInLabel", "showName", "accountRoute"], auth: true },
  "block.buyBox": { name: "BuyBox", props: ["product", "showQty", "label", ["onAdded", "onAdded"]], shop: true },
  "block.productGrid": { name: "ProductGrid", props: ["title", "items", "currency", ["onAdd", "onAdd"]], shop: true },
  "block.cart": { name: "Cart", props: ["title", "items", "currency", "emptyText", ["onCheckout", "onCheckout"], ["onClear", "onClear"]], shop: true },
  "block.navbar": { name: "Navbar", props: ["brand", "links"] },
  "block.hero": { name: "Hero", props: ["eyebrow", "title", "subtitle", "ctaLabel", ["ctaAction", "onCta"], "image", "align"] },
  "block.features": { name: "Features", props: ["title", "items", "columns"] },
  "block.pricing": { name: "Pricing", props: ["title", "plans", ["onSelect", "onSelect"]] },
  "block.testimonials": { name: "Testimonials", props: ["title", "items"] },
  "block.faq": { name: "Faq", props: ["title", "items"] },
  "block.cta": { name: "Cta", props: ["title", "text", "buttonLabel", ["onClick", "onPress"]] },
  "block.contactForm": { name: "ContactForm", props: ["title", "submitLabel", "successText", ["onSubmit", "onSubmit"]] },
  "block.footer": { name: "Footer", props: ["brand", "text", "links"] },
};

function block(node: Node, ctx: Ctx): string {
  const spec = BLOCK_PROPS[node.type];
  if (!spec) { ctx.note(`${coreRegistry.get(node.type)?.label ?? node.type} blocks`); return ""; }
  if (spec.auth && !ctx.authOn) return "";
  if (spec.shop) { ctx.shop.add(spec.name); ctx.usesServer = true; } else if (spec.auth) ctx.auth.add(spec.name); else ctx.blocks.add(spec.name);
  const x = sx(node, ctx);
  const attrs: string[] = [];
  for (const entry of spec.props) {
    if (Array.isArray(entry)) {
      const [from, to] = entry;
      const fn = ["onSelect", "onSubmit", "onAdd", "onCheckout"].includes(to) ? actionWith(node.props[from], ctx, "value") : action(node.props[from], ctx);
      if (fn) attrs.push(`${to}={${fn}}`);
      continue;
    }
    const v = anyVal(node, entry, ctx);
    if (v !== null) attrs.push(`${entry}={${spec.shop && entry === "items" && node.bind?.items ? `(${v} ?? []) as Record<string, unknown>[]` : v}}`);
  }
  if (node.type === "block.features") for (const it of (node.props.items as { icon?: string }[]) ?? []) if (it?.icon) ctx.icons.add(it.icon);
  if (node.type === "block.navbar" && (node.props.showCart || node.props.showAccount)) ctx.note("Navbar cart + account buttons");
  if (x.style) attrs.push(`style={${x.style}}`);
  const one = `<${spec.name} ${attrs.join(" ")} />`;
  return x.hide(one.length <= 110 ? one : `<${spec.name}\n${attrs.map((a) => indent(a, 2)).join("\n")}\n/>`);
}
