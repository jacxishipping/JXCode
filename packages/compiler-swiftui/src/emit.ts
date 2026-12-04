/**
 * Project nodes → SwiftUI. Every container becomes its own small `@ViewBuilder` function (fast for Swift's type
 * checker and readable), leaves are inlined. Text, rules and actions go through the shared logic engine
 * (`app.text`, `app.formula`, `app.rules`, `app.run`), so they behave like the website's.
 */
import type { Node, Project, StyleTokens } from "../../core/src/types.ts";
import { coreRegistry } from "../../core/src/registry.ts";
import { mapBuiltIn, mapPins, mapView } from "../../core/src/maps.ts";
import { listQueryOf, queryRows, rowsOf } from "../../core/src/cms.ts";
import { resolveInstance } from "../../core/src/components.ts";
import { embedUrl, lines, tableRows } from "../../core/src/media.ts";
import { svgMarkupFor } from "../../core/src/assets.ts";
import { primaryFamily } from "../../core/src/fonts.ts";
import { resolveToken } from "../../core/src/theme.ts";
import { codeComponentById, codePropValue } from "../../core/src/index.ts";
import { formEmailSettings, sendsEmail } from "../../core/src/email.ts";
import { tokens } from "../../compiler-rn/src/emit.ts";
import type { Resolver } from "../../compiler-rn/src/style.ts";
import { S, frameAlign, len, lookMod, pick, resolve, textArgs, textLook, type Pair, type TextLook } from "./look.ts";

export interface Ctx {
  p: Project;
  /** v2.6e: code components that run in the phone's JS engine (WCodeComponent). */
  code?: Set<string>;
  r: Resolver;
  note: (what: string) => void;
  fns: string[];
  n: { v: number };
  text: TextLook;
  row: { wide: boolean; phone: boolean };
  /** Collections + list queries the bundle ships (key → rows). */
  data: Record<string, Record<string, unknown>[]>;
  apiUrl: string;
  assets: (ref: string) => string;
  depth: number;
}

const str = (v: unknown, d = "") => (v === undefined || v === null ? d : String(v));
const ind = (s: string, n: number) => s.split("\n").map((l) => (l ? " ".repeat(n) + l : l)).join("\n");

/** A text prop: bound (formula / reference), with {placeholders}, or plain. */
export function tv(node: Node, prop: string, fallback = ""): string {
  const b = node.bind?.[prop];
  if (b) return `app.formula(${S(b.startsWith("=") ? b.slice(1) : b)}, row).text`;
  const v = str(node.props[prop], fallback);
  return /\{[^}]+\}/.test(v) ? `app.text(${S(v)}, row)` : S(v);
}
/** A number prop: bound (formula / reference) or fixed. */
function numOf(node: Node, prop: string, d: number): string {
  const b = node.bind?.[prop];
  if (b) return `app.formula(${S(b.startsWith("=") ? b.slice(1) : b)}, row).number`;
  const n = Number(node.props[prop]);
  return String(Number.isFinite(n) ? n : d);
}
const routeOf = (to: string) => (/:(\w+)/.test(to) ? `app.text(${S(to.replace(/:(\w+)/g, "{item.$1}"))}, row)` : S(to));
const act = (id: unknown) => (typeof id === "string" && id ? `app.run(${S(id)}, row: row)` : "");

function fnFor(ctx: Ctx, body: string): string {
  const name = `n${++ctx.n.v}`;
  ctx.fns.push(`@ViewBuilder func ${name}(_ row: Row?) -> some View {\n${ind(body || "EmptyView()", 2)}\n}`);
  return `${name}(row)`;
}

function styleOf(node: Node, ctx: Ctx): { pr: Pair; t: { wide: StyleTokens; phone: StyleTokens } } {
  const t = tokens(ctx.p, node);
  return { pr: resolve(t, ctx.r, ctx.row), t };
}
function familyOf(t: { wide: StyleTokens; phone: StyleTokens }, base: TextLook): string | undefined {
  const f = t.wide.fontFamily ?? t.phone.fontFamily;
  return f ? S(primaryFamily(String(f))) : base.family;
}
/** Hidden on phones / wide screens, and Show-when rules. */
/** Appear-on-scroll motion as a native modifier (word reveals on joined text use the first word's settings). */
function appearMod(node: Node): string {
  const a = node.effects?.appear ?? (node.children ?? []).find((c) => c.type === "element.text" && c.effects?.appear?.split)?.effects?.appear;
  if (!a) return "";
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== "" ? Number(v) : d);
  return `\n.modifier(Appear(preset: ${S(String(a.preset ?? (a.split ? "slideUp" : "fade")))}, ms: ${n(a.duration, 600)}, delay: ${n(a.delay, 0)}${a.distance ? `, distance: ${n(a.distance, 24)}` : ""}))`;
}

function guard(node: Node, pr: Pair, view: string): string {
  if (!view) return "";
  let out = view + appearMod(node);
  if (pr.w.hidden && pr.p.hidden) return "";
  if (pr.w.hidden) out = `if !wide {\n${ind(out, 2)}\n}`;
  else if (pr.p.hidden) out = `if wide {\n${ind(out, 2)}\n}`;
  if (node.visibleIf?.length) out = `if app.rules(${S(JSON.stringify(node.visibleIf))}, ${S(node.visibleMatch ?? "all")}, row) {\n${ind(out, 2)}\n}`;
  return out;
}

function kids(node: Node, ctx: Ctx, row: boolean, text: TextLook): string[] {
  const prev = { row: ctx.row, text: ctx.text };
  ctx.row = { wide: row, phone: row }; ctx.text = text; ctx.depth++;
  const out = (node.children ?? []).map((c) => emitNode(c, ctx)).filter(Boolean);
  ctx.row = prev.row; ctx.text = prev.text; ctx.depth--;
  return out;
}

const ALIGN_V: Record<string, string> = { start: ".leading", center: ".center", end: ".trailing", stretch: ".leading" };
const ALIGN_H: Record<string, string> = { start: ".top", center: ".center", end: ".bottom", stretch: ".top" };

/** Stacks, sections, cards, containers: VStack / HStack (or Flow when wrapping), per screen size. */
function stack(node: Node, ctx: Ctx): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const dirW = t.wide.direction ?? "column", dirP = t.phone.direction ?? "column";
  const g = pick(len(pr.w.view.gap), len(pr.p.view.gap));
  const hAlign = text.align === ".center" ? ".center" : text.align === ".trailing" ? ".trailing" : ".leading";
  const build = (dir: string, s: StyleTokens) => {
    const row = dir === "row";
    const body = kids(node, ctx, row, text);
    const stretch = !row && (!s.align || s.align === "stretch");
    const items = body.map((b) => (stretch ? `${b}\n  .frame(maxWidth: .infinity, alignment: ${frameAlign(text)})` : b));
    const between = s.justify === "between" && items.length > 1;
    const inner = (between ? items.join("\nSpacer(minLength: 0)\n") : items.join("\n")) || "EmptyView()";
    const sp = `spacing: ${g ?? 0}`;
    if (row && s.wrap) return `Flow(spacing: ${g ?? 0}, rowSpacing: ${g ?? 0}) {\n${ind(inner, 2)}\n}`;
    if (row) return `HStack(alignment: ${ALIGN_H[s.align ?? "start"] ?? ".top"}, ${sp}) {\n${ind(inner, 2)}\n}`;
    return `VStack(alignment: ${s.align && s.align !== "stretch" ? ALIGN_V[s.align] : hAlign}, ${sp}) {\n${ind(inner, 2)}\n}`;
  };
  const wideV = build(dirW, t.wide), phoneV = dirW === dirP && JSON.stringify([t.wide.align, t.wide.justify, t.wide.wrap]) === JSON.stringify([t.phone.align, t.phone.justify, t.phone.wrap]) ? wideV : build(dirP, t.phone);
  const core = wideV === phoneV ? wideV : `if wide {\n${ind(wideV, 2)}\n} else {\n${ind(phoneV, 2)}\n}`;
  const to = typeof node.props.to === "string" && node.props.to ? node.props.to : "";
  const look = lookMod(pr, { align: frameAlign(text) === ".leading" ? ".topLeading" : frameAlign(text) === ".center" ? ".top" : ".topTrailing" });
  let view = `Group {\n${ind(core, 2)}\n}${look ? `\n${look}` : ""}`;
  if (pr.w.bg) view += `\n.background(WImage(src: ${S(ctx.assets(pr.w.bg))}))`;
  if (to) view = `Button { app.go(${routeOf(to)}) } label: {\n${ind(view, 2)}\n}\n.buttonStyle(.plain)`;
  return guard(node, pr, fnFor(ctx, view));
}

function grid(node: Node, ctx: Ctx): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const items = kids(node, ctx, false, text).map((b) => `${b}\n  .frame(maxWidth: .infinity, alignment: .topLeading)`);
  const cw = Number(t.wide.columns ?? node.props.columns ?? 3) || 3, cp = Number(t.phone.columns ?? (t.wide.columns ? 1 : 1)) || 1;
  const gap = pick(pr.w.view.gap ?? pr.w.view.columnGap, pr.p.view.gap ?? pr.p.view.columnGap) ?? "16";
  const min = t.wide.gridMin ?? t.phone.gridMin;
  const look = lookMod(pr);
  const view = `WGrid(columns: ${cw === cp ? cw : `wide ? ${cw} : ${cp}`}${min ? `, min: ${Number(min) || 200}` : ""}, gap: ${gap}) {\n${ind(items.join("\n") || "EmptyView()", 2)}\n}${look ? `\n${look}` : ""}`;
  return guard(node, pr, fnFor(ctx, view));
}

/** Repeaters over a list variable or a collection: each row gets its own `Row` (formulas see item + index). */
function each(node: Node, ctx: Ctx, list: string, empty?: string): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const body = kids(node, ctx, (t.wide.direction ?? "column") === "row", text);
  const one = fnFor(ctx, `VStack(alignment: .leading, spacing: 0) {\n${ind(body.join("\n") || "EmptyView()", 2)}\n}`);
  const cols = Number(t.wide.columns ?? 0), colsP = Number(t.phone.columns ?? (cols ? 1 : 0));
  const gap = pick(pr.w.view.gap, pr.p.view.gap) ?? "0";
  const loop = `ForEach(Array(${list}.enumerated()), id: \\.offset) { i, item in\n  ${one.replace("(row)", "(Row(item: item, index: i))")}\n    .frame(maxWidth: .infinity, alignment: .topLeading)\n}`;
  const wrap = cols > 1 ? `WGrid(columns: ${cols === colsP ? cols : `wide ? ${cols} : ${Math.max(1, colsP)}`}, gap: ${gap}) {\n${ind(loop, 2)}\n}` : (t.wide.direction ?? "column") === "row" ? `ScrollView(.horizontal, showsIndicators: false) {\n  HStack(alignment: .top, spacing: ${gap}) {\n${ind(loop, 4)}\n  }\n}` : `VStack(alignment: .leading, spacing: ${gap}) {\n${ind(loop, 2)}\n}`;
  const look = lookMod(pr, { fillDefault: true });
  const emptyV = empty ? `if ${list}.isEmpty {\n  WText(text: ${S(empty)}, color: Theme.muted, align: .center)\n    .frame(maxWidth: .infinity).padding(.vertical, 24)\n} else {\n${ind(wrap, 2)}\n}` : wrap;
  return guard(node, pr, fnFor(ctx, `Group {\n${ind(emptyV, 2)}\n}${look ? `\n${look}` : ""}`));
}

const ICONS: Record<string, string> = { star: "star.fill", heart: "heart.fill", check: "checkmark", x: "xmark", close: "xmark", menu: "line.3.horizontal", search: "magnifyingglass", user: "person", mail: "envelope", phone: "phone", "arrow-right": "arrow.right", "arrow-left": "arrow.left", "chevron-right": "chevron.right", "chevron-down": "chevron.down", home: "house", settings: "gearshape", cart: "cart", "shopping-cart": "cart", calendar: "calendar", clock: "clock", "map-pin": "mappin", globe: "globe", lock: "lock", zap: "bolt.fill", sparkles: "sparkles", play: "play.fill", plus: "plus", minus: "minus", trash: "trash", edit: "pencil", share: "square.and.arrow.up", download: "arrow.down.circle", camera: "camera", image: "photo", bell: "bell", info: "info.circle", "alert-triangle": "exclamationmark.triangle", shield: "checkmark.shield", github: "chevron.left.forwardslash.chevron.right", twitter: "bird", instagram: "camera", linkedin: "briefcase", facebook: "f.circle", youtube: "play.rectangle" };

export function emitNode(node: Node, ctx: Ctx): string {
  const p = node.props;
  switch (node.type) {
    case "layout.section": case "layout.container": case "layout.stack": case "layout.card": return stack(node, ctx);
    case "layout.grid": return grid(node, ctx);
    case "layout.repeat": {
      const b = node.bind?.source;
      return each(node, ctx, b ? `app.formula(${S(b.startsWith("=") ? b.slice(1) : b)}, row).list` : "[JSON]()");
    }
    case "layout.collectionList": {
      const cid = str(p.collection);
      const col = ctx.p.data.collections.find((c) => c.id === cid);
      if (!col) return "";
      const key = `list_${node.id.replace(/\W/g, "_")}`;
      ctx.data[key] = queryRows(rowsOf(col) as Record<string, unknown>[], listQueryOf(node));
      if (Number(p.perPage) > 0 || p.search === true) ctx.note("Collection paging + search (phones show the whole list)");
      return each(node, ctx, `app.formula(${S(`data.${key}`)}, row).list`, str(p.emptyText, "Nothing here yet."));
    }
    case "component.instance": {
      const def = (ctx.p.components ?? []).find((c) => c.id === p.component);
      if (!def || ctx.depth > 24) return "";
      if (Object.keys(node.bind ?? {}).length) ctx.note("Component props bound to data (copies show their fixed values on iOS for now)");
      return emitNode(resolveInstance(def, (p.values ?? {}) as Record<string, unknown>, { variantId: typeof p.variant === "string" ? p.variant : undefined, bakeVariant: true }), ctx);
    }
    case "component.slot": return kids(node, ctx, ctx.row.wide, ctx.text).join("\n");

    case "element.text": case "element.heading": case "element.richText": case "element.quote": {
      const { pr, t } = styleOf(node, ctx);
      const lvl = Math.min(6, Math.max(1, Number(p.level ?? 2) || 2));
      const sc = ctx.p.theme.typography.scale;
      const hs = [sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][lvl - 1]!;
      const head = node.type === "element.heading";
      const base: TextLook = head ? { ...ctx.text, size: String(hs), weight: ".black", family: S(primaryFamily(ctx.p.theme.typography.headingFamily)) } : { ...ctx.text, ...(p.size && (sc as Record<string, number>)[String(p.size)] ? { size: String((sc as Record<string, number>)[String(p.size)]) } : {}) };
      const tl = { ...textLook(pr, base), family: familyOf(t, base) };
      const txt = node.type === "element.richText" ? `app.text(${S(String(p.html ?? p.text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())}, row)` : tv(node, "text");
      const look = lookMod(pr);
      return guard(node, pr, `WText(text: ${txt}${textArgs(tl, { ...(pr.w.lines ? { lines: pr.w.lines } : {}), heading: head })})${look ? `\n${look}` : ""}`);
    }
    case "element.button": {
      const { pr } = styleOf(node, ctx);
      const tap = act(p.onClick) || (typeof p.to === "string" && p.to ? `app.go(${routeOf(p.to)})` : typeof p.href === "string" && p.href ? `app.go(${S(p.href)})` : "");
      const look = lookMod(pr);
      return guard(node, pr, `WButton(label: ${tv(node, "label", "Button")}, variant: ${S(str(p.variant, "primary"))}, size: ${S(str(p.size, "md"))}) {\n  ${tap || "()"}\n}${look ? `\n${look}` : ""}`);
    }
    case "element.link": {
      const { pr, t } = styleOf(node, ctx);
      const tl = { ...textLook(pr, { ...ctx.text, color: "Theme.primary", weight: ".semibold" }), family: familyOf(t, ctx.text) };
      const to = str(p.to) || str(p.href);
      return guard(node, pr, `Button { app.go(${routeOf(to || "/")}) } label: {\n  WText(text: ${tv(node, "label", "Link")}${textArgs(tl)})\n}\n.buttonStyle(.plain)${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.image": case "element.avatar": {
      const { pr } = styleOf(node, ctx);
      const src = node.bind?.src ? `app.formula(${S(node.bind.src)}, row).text` : S(ctx.assets(str(p.src)));
      const fit = str(p.fit) === "contain" ? ".fit" : ".fill";
      const look = lookMod(pr, { fillDefault: node.type === "element.image" });
      const av = node.type === "element.avatar" ? "\n.frame(width: 56, height: 56).clipShape(Circle())" : "";
      return guard(node, pr, `WImage(src: ${src}, fit: ${fit}, alt: ${tv(node, "alt")})${!pr.w.view.height && !pr.w.view.aspectRatio && node.type === "element.image" ? "\n.frame(height: 220)" : ""}${av}${look ? `\n${look}` : ""}`);
    }
    case "element.icon": {
      const { pr } = styleOf(node, ctx);
      const name = ICONS[str(p.name)] ?? "circle";
      return guard(node, pr, `Image(systemName: ${S(name)})\n.font(.system(size: ${Number(p.size) || 24}))\n.foregroundStyle(${pr.w.text.color ? `Color(css: ${pr.w.text.color})` : "Theme.primary"})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.divider": { const { pr } = styleOf(node, ctx); return guard(node, pr, `Rectangle().fill(Theme.border).frame(height: 1)${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.spacer": return `Spacer().frame(height: ${Number(p.size) || 24})`;
    case "element.badge": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WText(text: ${tv(node, "label", "New")}, size: 13, weight: .bold, color: Theme.primary)\n.padding(.vertical, 5).padding(.horizontal, 10)\n.background(Capsule().fill(Theme.secondary))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.svg": case "html.svg": {
      const { pr } = styleOf(node, ctx);
      const markup = node.type === "html.svg" ? str(p.markup ?? p.svg) : svgMarkupFor(p, (v) => String(resolveToken(ctx.p.theme, v) ?? v));
      if (!markup) return "";
      const ratio = /viewBox="[\d.\s-]+?\s([\d.]+)\s([\d.]+)"/.exec(markup);
      return guard(node, pr, `WWeb(html: ${S(markup)})\n.aspectRatio(${ratio ? `${Number(ratio[1])} / ${Number(ratio[2])}` : "1"}, contentMode: .fit)${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.map": if (mapBuiltIn(ctx.p, node)) {
      const { pr } = styleOf(node, ctx);
      const v = mapView(ctx.p, node);
      const pins = mapPins(ctx.p, node).map((x) => `WPin(lat: ${x.lat}, lng: ${x.lng}, title: ${S(x.title ?? "")})`);
      return guard(node, pr, `WMap(lat: ${v.lat}, lng: ${v.lng}, span: ${v.latDelta}, pins: [${pins.join(", ")}], dark: ${str(p.style) === "dark"}, height: ${Number(p.height) || 320})\n.clipShape(RoundedRectangle(cornerRadius: 12))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    // falls through: an older map with only an address
    case "element.embed": case "element.video": {
      const { pr } = styleOf(node, ctx);
      const url = node.type === "element.map" ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(str(p.query ?? p.address))}` : embedUrl(str(p.url ?? p.src)) ?? str(p.url ?? p.src);
      if (!url) return "";
      return guard(node, pr, `WWeb(url: ${S(url)})\n.frame(height: ${Number(p.height) || 240})\n.clipShape(RoundedRectangle(cornerRadius: 12))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.input": case "element.textarea": {
      const { pr } = styleOf(node, ctx);
      const name = str(p.name, node.id);
      const label = tv(node, "label");
      const secure = str(p.inputType) === "password";
      const field = secure ? `SecureField(${tv(node, "placeholder")}, text: app.field(${S(name)}))` : `TextField(${tv(node, "placeholder")}, text: app.field(${S(name)})${node.type === "element.textarea" ? ", axis: .vertical" : ""})`;
      return guard(node, pr, `VStack(alignment: .leading, spacing: 6) {\n  if !${label}.isEmpty { WText(text: ${label}, size: 14, weight: .bold) }\n  ${field}\n    .textFieldStyle(.roundedBorder)${str(p.inputType) === "email" ? "\n    .keyboardType(.emailAddress).textInputAutocapitalization(.never)" : ""}\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.toggle": case "element.checkbox": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `Toggle(${tv(node, "label")}, isOn: app.flag(${S(str(p.name, node.id))}))\n.tint(Theme.primary)${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "layout.form": {
      const { pr, t } = styleOf(node, ctx);
      const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
      const body = kids(node, ctx, false, text).map((b) => `${b}\n  .frame(maxWidth: .infinity, alignment: .leading)`);
      const sub = typeof p.onSubmit === "string" && p.onSubmit ? `app.run(${S(p.onSubmit)}, event: app.formValues(), row: row)` : "";
      const done = str(p.successText, "Thanks!");
      // Required fields (checked before sending), the form's endpoint, and emails through the website.
      const req: string[] = [];
      const walk = (n: Node) => { for (const c of n.children ?? []) { if (c.props?.required && /^element\.(input|textarea|select|radioGroup|checkbox|ratingInput|fileUpload|signature)$/.test(c.type)) req.push(`(${S(str(c.props.name, c.id))}, ${S(str(c.props.label, str(c.props.name, "This field")))})`); walk(c); } };
      walk(node);
      const notify = sendsEmail(formEmailSettings(node));
      if (notify && !ctx.apiUrl) ctx.note("Form emails (publish the website first: iOS sends them through it)");
      const args = [`form: ${S(node.id)}`, `name: ${S(str(p.name, "Form"))}`, req.length ? `required: [${req.join(", ")}]` : "", p.endpoint ? `endpoint: ${S(str(p.endpoint))}` : "", notify ? "notify: true" : ""].filter(Boolean).join(", ");
      const label = S(str(p.submitLabel, "Send"));
      const view = `VStack(alignment: .leading, spacing: 14) {\n  if app.sent.contains(${S(node.id)}) {\n    WText(text: ${S(done)}, weight: .bold)\n  } else {\n${ind(body.join("\n"), 4)}\n    WButton(label: app.sending.contains(${S(node.id)}) ? "Sending…" : ${label}) {\n      app.submit(${args})${sub ? ` { ${sub} }` : ""}\n    }\n    .disabled(app.sending.contains(${S(node.id)}))\n  }\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`;
      return guard(node, pr, fnFor(ctx, view));
    }
    case "code.component": {
      const def = codeComponentById(ctx.p, p.component);
      if (!def) return "";
      const values = (p.values ?? {}) as Record<string, unknown>;
      const props: Record<string, unknown> = {};
      for (const prop of def.props) { const v = codePropValue(prop, values); if (v !== undefined && v !== null && v !== "") props[prop.key] = v; }
      if (ctx.code?.has(def.id) && !(node.bind && Object.keys(node.bind).length)) return `WCodeComponent(name: ${S(def.name)}, props: ${S(JSON.stringify(props))})`;
      if (!ctx.apiUrl) { ctx.note("Code components (publish the website first: iOS shows them from it)"); return `WFallback(what: ${S(`Code component: ${def.name}`)}, note: "Publish the website, then export again.")`; }
      return `WWeb(url: ${S(`${ctx.apiUrl.replace(/\/+$/, "")}/?__wren_code=${encodeURIComponent(def.name)}&p=${encodeURIComponent(JSON.stringify(props))}`)})\n.frame(height: ${Number(p.height) || 160})`;
    }
    case "html.element": return htmlEl(node, ctx);
    // ---------- widgets
    case "element.counter": {
      const { pr } = styleOf(node, ctx);
      const sc = ctx.p.theme.typography.scale as Record<string, number>;
      const size = sc[str(p.size)] ?? sc.xxl ?? 40;
      const col = pr.w.text.color ? `, color: Color(css: ${pr.w.text.color})` : "";
      return guard(node, pr, `WCounter(to: ${numOf(node, "to", 1200)}, from: ${numOf(node, "from", 0)}, ms: ${Number(p.duration) || 1600}, decimals: ${Number(p.decimals) || 0}, prefix: ${tv(node, "prefix")}, suffix: ${tv(node, "suffix")}, size: ${size}${col})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.progress": { const { pr } = styleOf(node, ctx); return guard(node, pr, `WProgress(value: ${numOf(node, "value", 0)}${p.label ? `, label: ${tv(node, "label")}` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.list": {
      const { pr } = styleOf(node, ctx);
      const b = node.bind?.items;
      const items = b ? `app.formula(${S(b)}, row).text.split(separator: "\\n").map(String.init)` : `[${lines(p.items).map(S).join(", ")}]`;
      return guard(node, pr, `WList(items: ${items}${p.style === "number" ? ", ordered: true" : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.socialLinks": {
      const { pr } = styleOf(node, ctx);
      const items = ((p.items as { network?: string; url?: string }[]) ?? []).filter((i) => i.url).map((i) => `WLink(label: ${S(str(i.network, "website"))}, to: ${S(str(i.url))})`);
      return guard(node, pr, `WSocial(links: [${items.join(", ")}])${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.rating": { const { pr } = styleOf(node, ctx); return guard(node, pr, `WStars(value: ${numOf(node, "value", 5)}, max: ${Math.min(10, Math.max(1, Math.round(Number(p.max) || 5)))})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.table": { const { pr } = styleOf(node, ctx); return guard(node, pr, `WTable(rows: [${tableRows(p.rows).map((r) => `[${r.map(S).join(", ")}]`).join(", ")}]${p.header === false ? ", header: false" : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.typewriter": {
      const { pr } = styleOf(node, ctx);
      const sc = ctx.p.theme.typography.scale as Record<string, number>;
      const lvl = str(p.level, "2");
      const size = lvl === "text" ? sc.xl ?? 24 : [sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][Math.min(6, Number(lvl) || 2) - 1] ?? 32;
      const b = node.bind?.words;
      const words = b ? `app.formula(${S(b)}, row).text.split(separator: "\\n").map(String.init)` : `[${lines(p.words).map(S).join(", ")}]`;
      return guard(node, pr, `WTypewriter(words: ${words}, prefix: ${S(str(p.prefix))}, speed: ${Number(p.speed) || 70}, size: ${size})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.countdown": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WCountdown(to: ${tv(node, "to")}, done: ${tv(node, "doneText", "We're live!")})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    // ---------- more form inputs
    case "element.select": case "element.radioGroup": {
      const { pr } = styleOf(node, ctx);
      const name = S(str(p.name, "choice"));
      const opts = `[${lines(p.options).map(S).join(", ")}]`;
      const view = node.type === "element.select"
        ? `WSelect(label: ${tv(node, "label")}, options: ${opts}${p.placeholder ? `, placeholder: ${S(str(p.placeholder))}` : ""}, value: app.field(${name}))`
        : `WRadios(label: ${tv(node, "label")}, options: ${opts}, value: app.field(${name}))`;
      return guard(node, pr, `${view}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.slider": {
      const { pr } = styleOf(node, ctx);
      const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== "" ? Number(v) : d);
      return guard(node, pr, `WSlider(label: ${tv(node, "label")}, min: ${n(p.min, 0)}, max: ${n(p.max, 100)}, step: ${n(p.step, 1) || 1}, value: app.number(${S(str(p.name, "amount"))}, ${n(p.value, 50)}))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.fileUpload": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WFileUpload(label: ${tv(node, "label")}${p.accept ? `, accept: ${S(str(p.accept))}` : ""}${p.multiple === false ? ", multiple: false" : ""}, maxMb: ${Number(p.maxMb) > 0 ? Number(p.maxMb) : 10}${p.required ? ", required: true" : ""}, files: app.fileList(${S(str(p.name, "files"))}))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.signature": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WSignature(label: ${tv(node, "label")}, height: ${Number(p.height) > 0 ? Number(p.height) : 160}${p.required ? ", required: true" : ""}, value: app.field(${S(str(p.name, "signature"))}))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.ratingInput": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WRatingInput(label: ${tv(node, "label")}, max: ${Math.min(10, Math.max(1, Math.round(Number(p.max) || 5)))}, value: app.number(${S(str(p.name, "rating"))}, 0))${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    // ---------- media, code, modals
    case "element.gallery": {
      const { pr } = styleOf(node, ctx);
      const list = (Array.isArray(p.images) ? p.images : []) as { src?: string }[];
      if (node.bind?.images) ctx.note("Galleries bound to data (iOS shows the gallery's own photos)");
      return guard(node, pr, `WGallery(images: [${list.filter((x) => x?.src).map((x) => S(ctx.assets(str(x.src)))).join(", ")}], columns: ${Math.max(1, Number(p.columns) || 3)}, gap: ${Number(p.gap) || 12})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.localeSwitcher": { const { pr } = styleOf(node, ctx); return guard(node, pr, `WLocaleSwitcher(variant: ${S(str(p.variant, "dropdown"))}${p.codes ? ", codes: true" : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.code": { const { pr } = styleOf(node, ctx); return guard(node, pr, `WCode(code: ${S(str(p.code))})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`); }
    case "element.audio": {
      const { pr } = styleOf(node, ctx);
      const src = str(p.src);
      if (!src) return "";
      return guard(node, pr, `WAudio(src: ${S(ctx.assets(src))}${p.title ? `, title: ${tv(node, "title")}` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.html": {
      const { pr } = styleOf(node, ctx);
      return guard(node, pr, `WWeb(html: ${S(str(p.code))})\n.frame(height: ${Number(p.height) > 0 ? Number(p.height) : 220})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "element.lottie": case "element.rive": {
      const { pr } = styleOf(node, ctx);
      const src = str(p.src);
      if (!src) return "";
      const h = Number(p.height) || 280;
      // The official web players inside a web view: no extra Swift packages to add.
      const page = node.type === "element.lottie"
        ? `<script src="https://unpkg.com/@lottiefiles/dotlottie-wc@0.6.2/dist/dotlottie-wc.js" type="module"></script><dotlottie-wc src="${src}" autoplay${p.loop === false ? "" : " loop"} style="width:100%;height:${h}px"></dotlottie-wc>`
        : `<canvas id="r" style="width:100%;height:${h}px"></canvas><script src="https://unpkg.com/@rive-app/canvas@2.21.6"></script><script>new rive.Rive({src:${JSON.stringify(src)},canvas:document.getElementById("r"),autoplay:true,onLoad:function(){this.resizeDrawingSurfaceToCanvas&&this.resizeDrawingSurfaceToCanvas()}})</script>`;
      return guard(node, pr, `WWeb(html: ${S(page)})\n.frame(height: ${h})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "layout.modal": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, false, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      const sheet = `ScrollView {\n  VStack(alignment: .leading, spacing: 16) {\n${ind(body.join("\n") || "EmptyView()", 4)}\n  }\n  .padding(24)\n}\n.presentationDetents([.medium, .large])${p.dismissable === false ? "\n.interactiveDismissDisabled()" : ""}`;
      return fnFor(ctx, `Color.clear.frame(width: 0, height: 0)\n.sheet(isPresented: app.modal(${S(node.id)})) {\n${ind(sheet, 2)}\n}`);
    }
    case "layout.accordion": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, false, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return guard(node, pr, fnFor(ctx, `WAccordion(title: ${tv(node, "title", "Details")}${p.open ? ", open: true" : ""}) {\n  VStack(alignment: .leading, spacing: 10) {\n${ind(body.join("\n") || "EmptyView()", 4)}\n  }\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`));
    }
    case "layout.tabs": {
      const { pr, t } = styleOf(node, ctx);
      const labels = lines(p.labels);
      const body = (node.children ?? []).map((c) => { const prev = ctx.text; ctx.text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) }; const v = emitNode(c, ctx); ctx.text = prev; return v; });
      const cases = labels.map((_l, i) => `case ${i}:\n${ind(body[i] || "EmptyView()", 2)}`).join("\n");
      return guard(node, pr, fnFor(ctx, `WTabs(labels: [${labels.map(S).join(", ")}]) { tab in\n  switch tab {\n${ind(cases, 2)}\n  default: EmptyView()\n  }\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`));
    }
    case "layout.carousel": {
      const { pr, t } = styleOf(node, ctx);
      const per = Math.max(1, Number(p.perView) || 1);
      if (Number(p.autoplay) > 0) ctx.note("Carousel autoplay (people swipe on phones)");
      const body = kids(node, ctx, true, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return guard(node, pr, fnFor(ctx, `WCarousel(gap: ${Number(p.gap) || 16}, peek: ${per === 1 ? 0.86 : +(0.92 / per).toFixed(3)}) {\n${ind(body.join("\n") || "EmptyView()", 2)}\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`));
    }
    case "layout.ticker": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, true, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      const gap = Number(p.gap) || 56;
      return guard(node, pr, fnFor(ctx, `WTicker(speed: ${Number(p.speed) || 30}) {\n  HStack(spacing: ${gap}) {\n${ind(body.join("\n") || "EmptyView()", 4)}\n  }\n  .padding(.trailing, ${gap})\n}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`));
    }
    // ---------- ready-made sections
    case "block.navbar": case "block.footer": {
      const { pr } = styleOf(node, ctx);
      const links = ((p.links as { label?: string; to?: string }[]) ?? []).map((l) => `WLink(label: ${S(str(l.label))}, to: ${S(str(l.to, "/"))})`);
      if (node.type === "block.navbar" && (p.showCart || p.showAccount)) ctx.note("Navbar cart + account buttons (iOS: next)");
      const call = node.type === "block.navbar" ? `WNavbar(brand: ${tv(node, "brand", ctx.p.name)}, links: [${links.join(", ")}])` : `WFooter(brand: ${tv(node, "brand")}, text: ${tv(node, "text")}, links: [${links.join(", ")}])`;
      return guard(node, pr, `${call}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.hero": {
      const { pr } = styleOf(node, ctx);
      const tap = act(p.ctaAction);
      return guard(node, pr, `WHero(eyebrow: ${tv(node, "eyebrow")}, title: ${tv(node, "title", "Hello")}, subtitle: ${tv(node, "subtitle")}, ctaLabel: ${tv(node, "ctaLabel")}, image: ${S(ctx.assets(str(p.image)))}${tap ? `, onCta: { ${tap} }` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.features": {
      const { pr } = styleOf(node, ctx);
      const items = ((p.items as { icon?: string; title?: string; text?: string }[]) ?? []).map((i) => `WItem(icon: ${S(str(i.icon))}, title: ${S(str(i.title))}, text: ${S(str(i.text))})`);
      return guard(node, pr, `WFeatures(title: ${tv(node, "title")}, items: [${items.join(", ")}], columns: ${Number(p.columns) || 3})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.pricing": {
      const { pr } = styleOf(node, ctx);
      const plans = ((p.plans as Record<string, unknown>[]) ?? []).map((x) => `WPlan(name: ${S(str(x.name))}, price: ${S(str(x.price))}, period: ${S(str(x.period))}, features: ${S(str(x.features))}, highlighted: ${x.highlighted ? "true" : "false"})`);
      const sel = typeof p.onSelect === "string" && p.onSelect ? `, onSelect: { plan in app.run(${S(p.onSelect)}, event: .object(["name": .string(plan.name), "price": .string(plan.price)]), row: row) }` : "";
      return guard(node, pr, `WPricing(title: ${tv(node, "title")}, plans: [${plans.join(", ")}]${sel})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.testimonials": {
      const { pr } = styleOf(node, ctx);
      const items = ((p.items as Record<string, unknown>[]) ?? []).map((x) => `WQuote(quote: ${S(str(x.quote))}, name: ${S(str(x.name))}, role: ${S(str(x.role))})`);
      return guard(node, pr, `WTestimonials(title: ${tv(node, "title")}, items: [${items.join(", ")}])${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.faq": {
      const { pr } = styleOf(node, ctx);
      const items = ((p.items as Record<string, unknown>[]) ?? []).map((x) => `WQA(q: ${S(str(x.q))}, a: ${S(str(x.a))})`);
      return guard(node, pr, `WFaq(title: ${tv(node, "title")}, items: [${items.join(", ")}])${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.cta": {
      const { pr } = styleOf(node, ctx);
      const tap = act(p.onClick);
      return guard(node, pr, `WCta(title: ${tv(node, "title", "Ready?")}, text: ${tv(node, "text")}, buttonLabel: ${tv(node, "buttonLabel")}${tap ? `, onPress: { ${tap} }` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    // ---------- members
    case "block.signIn": case "block.account": case "block.resetPassword": case "element.userMenu": {
      const { pr } = styleOf(node, ctx);
      if (!ctx.p.auth?.enabled) return `WFallback(what: ${S(coreRegistry.get(node.type)?.label ?? "Sign in")}, note: "Turn members on (Users) to use this.")`;
      const b = (k: string, d: boolean) => (p[k] === undefined ? d : p[k] === true);
      const view = node.type === "block.signIn"
        ? `WSignIn(title: ${tv(node, "title", "Welcome back")}, subtitle: ${tv(node, "subtitle")}, signUpTitle: ${tv(node, "signUpTitle", "Create your account")}, start: ${S(str(p.start, "signIn"))}, showSignUp: ${b("showSignUp", true)}, terms: ${tv(node, "terms")})`
        : node.type === "block.account"
          ? `WAccount(title: ${tv(node, "title", "Your account")}, showRole: ${b("showRole", true)}, allowName: ${b("allowName", true)}, allowPassword: ${b("allowPassword", true)}, allowDelete: ${b("allowDelete", false)})`
          : node.type === "block.resetPassword" ? `WResetPassword(title: ${tv(node, "title", "Reset your password")})`
            : `WUserMenu(accountRoute: ${S(str(p.accountRoute, "/account"))})`;
      return guard(node, pr, `${view}${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    // ---------- store
    case "block.buyBox": {
      const { pr } = styleOf(node, ctx);
      if (!ctx.p.store?.enabled) return `WFallback(what: "Buy box", note: "Turn the store on to sell this product.")`;
      const b = node.bind?.product;
      const id = b ? `app.formula(${S(b)}, row).text` : S(str(p.product));
      const done = act(p.onAdded);
      return guard(node, pr, `WBuyBox(product: ${id}${p.showQty === false ? ", showQty: false" : ""}${p.label ? `, label: ${S(str(p.label))}` : ""}${done ? `, onAdded: { ${done} }` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.productGrid": case "block.cart": {
      const { pr } = styleOf(node, ctx);
      const b = node.bind?.items ?? (typeof p.items === "string" ? str(p.items) : "");
      const items = b ? `app.formula(${S(b.startsWith("=") ? b.slice(1) : b)}, row).list` : "[]";
      const cur = S(str(p.currency, "$"));
      if (node.type === "block.productGrid") {
        const add = typeof p.onAdd === "string" && p.onAdd ? `, onAdd: { item in app.run(${S(p.onAdd)}, event: item, row: row) }` : "";
        return guard(node, pr, `WProductGrid(title: ${tv(node, "title")}, items: ${items}, currency: ${cur}${add})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
      }
      const co = act(p.onCheckout), cl = act(p.onClear);
      return guard(node, pr, `WCart(title: ${tv(node, "title")}, items: ${items}, currency: ${cur}, emptyText: ${tv(node, "emptyText", "Your cart is empty.")}${co ? `, onCheckout: { ${co} }` : ""}${cl ? `, onClear: { ${cl} }` : ""})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    case "block.contactForm": {
      const { pr } = styleOf(node, ctx);
      const sub = typeof p.onSubmit === "string" && p.onSubmit ? `, onSubmit: { v in app.run(${S(p.onSubmit)}, event: v, row: row) }` : "";
      return guard(node, pr, `WContactForm(title: ${tv(node, "title")}, submitLabel: ${S(str(p.submitLabel, "Send"))}, successText: ${S(str(p.successText, "Thanks!"))}${sub})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`);
    }
    default: {
      const label = coreRegistry.get(node.type)?.label ?? node.type;
      if (node.type.startsWith("block.")) ctx.note(`${label} blocks (native iOS versions come next)`); else ctx.note(`${label} on iOS`);
      if (node.children?.length) return stack(node, ctx);
      return `WFallback(what: ${S(label)}, note: "Shown on the website; the native iOS version is next.")`;
    }
  }
}

const TEXT_TAGS = new Set(["#text", "h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "strong", "b", "em", "i", "u", "small", "label", "a", "li", "blockquote", "code", "mark", "sup", "sub", "q", "cite", "figcaption", "time", "s", "del", "pre"]);
/** HTML layers: text tags become one Text (inline pieces joined), everything else a stack. */
/** v1.2e: a bound attribute as a Swift value (formula over variables / the row). */
const attrExpr = (b: string) => `app.formula(${S(b.startsWith("=") ? b.slice(1) : b)}, row)`;
/** v1.2e: what tapping an imported layer does: its action, else its link (app pages as screens, the rest in the browser). */
function htmlTap(node: Node): string {
  const attrs = (node.props.attrs ?? {}) as Record<string, unknown>;
  const hb = node.bind?.["attr.href"];
  const href = typeof attrs.href === "string" ? attrs.href : "";
  return act(node.props.onClick) || (hb ? `app.go(${attrExpr(hb)}.text)` : href && !href.startsWith("#") ? `app.go(${S(href)})` : "");
}
function tappable(node: Node, view: string): string {
  const tap = htmlTap(node);
  if (!tap) return view;
  const dis = node.bind?.["attr.disabled"];
  return `Button { ${tap} } label: {\n${ind(view, 2)}\n}\n.buttonStyle(.plain)${dis ? `\n.disabled(${attrExpr(dis)}.truthy)\n.opacity(${attrExpr(dis)}.truthy ? 0.5 : 1)` : ""}`;
}
/** v1.2e: <input> / <textarea> / <select>: native fields, saved both ways to their variable when bound. */
function htmlField(node: Node, tag: string, ctx: Ctx): string {
  const { pr } = styleOf(node, ctx);
  const attrs = (node.props.attrs ?? {}) as Record<string, unknown>;
  const type = String(attrs.type ?? "text").toLowerCase();
  if (/^(hidden|submit|button|file)$/.test(type)) return "EmptyView()";
  const two = node.bind?.checked ?? node.bind?.value;
  const key = two?.startsWith("state.") ? two.slice(6).split(".")[0]! : "";
  const vt = ctx.p.logic.state.find((v) => v.key === key)?.type;
  const look = lookMod(pr) ? `\n${lookMod(pr)}` : "";
  if (type === "checkbox" || type === "radio") return guard(node, pr, `Toggle(isOn: ${key ? `app.boundFlag(${S(key)})` : `app.flag(${S(`__local.${node.id}`)})`}) { EmptyView() }\n.labelsHidden()\n.tint(Theme.primary)${look}`);
  const bind = key ? `app.bound(${S(key)}${vt === "number" ? ", number: true" : ""})` : `app.local(${S(node.id)})`;
  if (tag === "select") {
    const opts = (node.children ?? []).filter((c) => String(c.props.tag ?? "") === "option").map((c) => S(str(c.props.text) || str((c.props.attrs as Record<string, unknown> | undefined)?.value)));
    return guard(node, pr, `Picker("", selection: ${bind}) {\n  ForEach([${opts.join(", ")}], id: \\.self) { Text($0).tag($0) }\n}\n.pickerStyle(.menu)\n.tint(Theme.primary)${look}`);
  }
  const ph = S(str(attrs.placeholder));
  const field = type === "password" ? `SecureField(${ph}, text: ${bind})` : `TextField(${ph}, text: ${bind}${tag === "textarea" ? ", axis: .vertical" : ""})${tag === "textarea" ? "\n.lineLimit(4...8)" : ""}`;
  const kb = type === "email" ? "\n.keyboardType(.emailAddress).textInputAutocapitalization(.never)" : type === "number" || type === "range" ? "\n.keyboardType(.decimalPad)" : type === "tel" ? "\n.keyboardType(.phonePad)" : type === "url" ? "\n.keyboardType(.URL).textInputAutocapitalization(.never)" : "";
  return guard(node, pr, `${field}\n.textFieldStyle(.roundedBorder)${kb}${look}`);
}

function htmlEl(node: Node, ctx: Ctx): string {
  const tag = str(node.props.tag, "div").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return htmlField(node, tag, ctx);
  // v1.2e: text holding a field or picture (<label><input type="checkbox" /> I agree</label>): a row of its parts.
  const holds = (n: Node): boolean => (n.children ?? []).some((c) => (c.type === "html.element" && /^(input|select|textarea|img|button|svg)$/.test(str(c.props.tag).toLowerCase())) || (c.type !== "html.element" && c.type !== "element.text") || holds(c));
  if (TEXT_TAGS.has(tag) && tag !== "#text" && holds(node)) return tappable(node, stack({ ...node, style: { direction: "row", align: "center", gap: 8, ...(node.style ?? {}) } } as Node, ctx));
  // v1.2k: a box / button holding just its own words (<button>Orders</button>, <div>Thirty days…</div>) is a text, too.
  const ownText = !TEXT_TAGS.has(tag) && !/^(svg|path|img|video|iframe|br|hr)$/.test(tag) && !(node.children ?? []).length && (!!str(node.props.text).trim() || !!node.bind?.text);
  if (TEXT_TAGS.has(tag) || ownText) {
    const { pr, t } = styleOf(node, ctx);
    const h = /^h([1-6])$/.exec(tag);
    const sc = ctx.p.theme.typography.scale;
    const base: TextLook = h ? { ...ctx.text, size: String([sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][Number(h[1]) - 1]), weight: ".black", family: S(primaryFamily(ctx.p.theme.typography.headingFamily)) } : { ...ctx.text, ...(tag === "strong" || tag === "b" ? { weight: ".bold" } : {}), ...(tag === "em" || tag === "i" ? { italic: "true" } : {}) };
    const tl = { ...textLook(pr, base), family: familyOf(t, base) };
    const parts: string[] = [];
    const own = str(node.props.text);
    // v1.2e: text bound to variables / formulas / the row.
    if (node.bind?.text) parts.push(tv(node, "text"));
    else if (own) parts.push(/\{[^}]+\}/.test(own) ? `app.text(${S(own)}, row)` : S(own));
    const walk = (n: Node) => { for (const c of n.children ?? []) { if (c.type === "element.text") parts.push(tv(c, "text")); else if (c.type === "html.element") { if (c.bind?.text) parts.push(tv(c, "text")); else if (c.props.text) parts.push(S(str(c.props.text))); walk(c); } } };
    walk(node);
    if ((node.children ?? []).some((c) => c.type === "element.text" && c.effects?.appear?.split)) ctx.note("Word-by-word reveals (the headline slides in as one piece on iOS)");
    const txt = parts.length > 1 ? `[${parts.join(", ")}].joined()` : parts[0] ?? '""';
    return guard(node, pr, tappable(node, `WText(text: ${txt}${textArgs(tl, { heading: !!h })})${lookMod(pr) ? `\n${lookMod(pr)}` : ""}`));
  }
  if (tag === "img") { const sb = node.bind?.["attr.src"]; const n2 = { ...node, type: "element.image", props: { ...node.props, src: (node.props.attrs as Record<string, unknown> | undefined)?.src ?? node.props.src }, ...(sb ? { bind: { ...(node.bind ?? {}), src: sb.startsWith("=") ? sb.slice(1) : sb } } : {}) } as Node; return emitNode(n2, ctx); }
  if (tag === "hr") return emitNode({ ...node, type: "element.divider" } as Node, ctx);
  return tappable(node, stack(node, ctx));
}
