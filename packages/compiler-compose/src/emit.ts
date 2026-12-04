/**
 * Project tree → Jetpack Compose. Every container becomes `@Composable fun nK(row: WRow?)` (so screens stay small and
 * repeaters pass their row), text / rules / actions go through the shared logic engine (`app.text`, `app.formula`,
 * `app.rules`, `app.run`), and layers map onto Wren's Compose runtime (W* composables, `Look` for boxes).
 */
import type { Node, StyleTokens } from "../../core/src/types.ts";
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
import type { Project } from "../../core/src/types.ts";
import { K, boxAlign, colAlign, len, lookArgs, pct, pick, resolve, textArgs, textLook, withLook, type Pair, type TextLook } from "./look.ts";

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
  data: Record<string, Record<string, unknown>[]>;
  apiUrl: string;
  assets: (ref: string) => string;
  depth: number;
}

const str = (v: unknown, d = "") => (v === undefined || v === null ? d : String(v));
export const ind = (s: string, n: number) => s.split("\n").map((l) => (l ? " ".repeat(n) + l : l)).join("\n");
const block = (head: string, body: string) => `${head} {\n${ind(body || "", 2)}\n}`;
const list = (items: string[]) => (items.length ? `listOf(${items.join(", ")})` : "emptyList()");
const f = (n: unknown, d: number) => { const x = Number(n); return `${Number.isFinite(x) && n !== undefined && n !== "" ? x : d}f`; };
const i = (n: unknown, d: number) => { const x = Math.round(Number(n)); return String(Number.isFinite(x) && n !== undefined && n !== "" ? x : d); };

/** A text prop: bound (formula / reference), with {placeholders}, or plain. */
export function tv(node: Node, prop: string, fallback = ""): string {
  const b = node.bind?.[prop];
  if (b) return `app.formula(${K(b.startsWith("=") ? b.slice(1) : b)}, row).text`;
  const v = str(node.props[prop], fallback);
  return /\{[^}]+\}/.test(v) ? `app.text(${K(v)}, row)` : K(v);
}
function numOf(node: Node, prop: string, d: number): string {
  const b = node.bind?.[prop];
  if (b) return `app.formula(${K(b.startsWith("=") ? b.slice(1) : b)}, row).number.toFloat()`;
  return f(node.props[prop], d);
}
const routeOf = (to: string) => (/:(\w+)/.test(to) ? `app.text(${K(to.replace(/:(\w+)/g, "{item.$1}"))}, row)` : K(to));
const act = (id: unknown) => (typeof id === "string" && id ? `app.run(${K(id)}, row = row)` : "");

function fnFor(ctx: Ctx, body: string): string {
  const name = `n${++ctx.n.v}`;
  ctx.fns.push(block(`@Composable\nprivate fun ${name}(row: WRow?)`, body || "Unit"));
  return `${name}(row)`;
}

function styleOf(node: Node, ctx: Ctx): { pr: Pair; t: { wide: StyleTokens; phone: StyleTokens } } {
  const t = tokens(ctx.p, node);
  return { pr: resolve(t, ctx.r, ctx.row), t };
}
function familyOf(t: { wide: StyleTokens; phone: StyleTokens }, base: TextLook): string | undefined {
  const fam = t.wide.fontFamily ?? t.phone.fontFamily;
  return fam ? K(primaryFamily(String(fam))) : base.family;
}
const look = (view: string, pr: Pair, o: { align?: string; fillDefault?: boolean } = {}) => withLook(view, lookArgs(pr, o));

/** Appear motion, hidden on phones / wide screens, Show-when rules. */
function guard(node: Node, pr: Pair, view: string): string {
  if (!view) return "";
  let out = view;
  const a = node.effects?.appear ?? (node.children ?? []).find((c) => c.type === "element.text" && c.effects?.appear?.split)?.effects?.appear;
  if (a) out = block(`Appear(preset = ${K(String(a.preset ?? (a.split ? "slideUp" : "fade")))}, ms = ${i(a.duration, 600)}, delay = ${i(a.delay, 0)}${a.distance ? `, distance = ${f(a.distance, 24)}` : ""})`, out);
  if (pr.w.hidden && pr.p.hidden) return "";
  if (pr.w.hidden) out = block("if (!wide)", out);
  else if (pr.p.hidden) out = block("if (wide)", out);
  if (node.visibleIf?.length) out = block(`if (app.rules(${K(JSON.stringify(node.visibleIf))}, ${K(node.visibleMatch ?? "all")}, row))`, out);
  return out;
}

/** Does this child grow to fill (width 100% / flex 1)? In rows it takes the leftover space (weight). */
function grows(c: Node, ctx: Ctx, rowCtx: boolean): boolean {
  const t = tokens(ctx.p, c);
  const pr = resolve(t, ctx.r, { wide: rowCtx, phone: rowCtx });
  const p = pct(pr.w.view.width);
  return pr.w.view.flex === "1" || (p !== undefined && p >= 100) || t.wide.width === "fill";
}
function kids(node: Node, ctx: Ctx, row: boolean, text: TextLook, o: { stretch?: string } = {}): string[] {
  const prev = { row: ctx.row, text: ctx.text };
  ctx.row = { wide: row, phone: row }; ctx.text = text; ctx.depth++;
  const out: string[] = [];
  for (const c of node.children ?? []) {
    const v = emitNode(c, ctx);
    if (!v) continue;
    if (row && grows(c, ctx, row)) out.push(block("Grow", v));
    else if (o.stretch) out.push(block(`FillW(align = ${o.stretch})`, v));
    else out.push(v);
  }
  ctx.row = prev.row; ctx.text = prev.text; ctx.depth--;
  return out;
}

const COL_ALIGN: Record<string, string> = { start: "Alignment.Start", center: "Alignment.CenterHorizontally", end: "Alignment.End" };
const ROW_ALIGN: Record<string, string> = { start: "Alignment.Top", center: "Alignment.CenterVertically", end: "Alignment.Bottom", stretch: "Alignment.Top" };

/** Stacks, sections, cards, containers: Column / Row (FlowRow when wrapping), per screen size. */
function stack(node: Node, ctx: Ctx): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const dirW = t.wide.direction ?? "column", dirP = t.phone.direction ?? "column";
  const g = pick(len(pr.w.view.gap), len(pr.p.view.gap)) ?? "0f";
  const build = (dir: string, s: StyleTokens) => {
    const row = dir === "row";
    const stretch = !row && (!s.align || s.align === "stretch");
    const body = kids(node, ctx, row, text, stretch ? { stretch: boxAlign(text) } : {});
    const between = s.justify === "between" && body.length > 1;
    const inner = body.join("\n");
    if (row && s.wrap) return block(`FlowRow(horizontalArrangement = Arrangement.spacedBy(${g}.dp), verticalArrangement = Arrangement.spacedBy(${g}.dp))`, inner);
    if (row) return block(`Row(horizontalArrangement = ${between ? "Arrangement.SpaceBetween" : `Arrangement.spacedBy(${g}.dp)`}, verticalAlignment = ${ROW_ALIGN[s.align ?? "start"] ?? "Alignment.Top"}${between ? ", modifier = Modifier.fillMaxWidth()" : ""})`, inner);
    return block(`Column(horizontalAlignment = ${s.align && s.align !== "stretch" ? COL_ALIGN[s.align] ?? "Alignment.Start" : colAlign(text)}, verticalArrangement = ${between ? "Arrangement.SpaceBetween" : `Arrangement.spacedBy(${g}.dp)`})`, inner);
  };
  const wideV = build(dirW, t.wide);
  const phoneV = dirW === dirP && JSON.stringify([t.wide.align, t.wide.justify, t.wide.wrap]) === JSON.stringify([t.phone.align, t.phone.justify, t.phone.wrap]) ? wideV : build(dirP, t.phone);
  const core = wideV === phoneV ? wideV : `${block("if (wide)", wideV)} else {\n${ind(phoneV, 2)}\n}`;
  const args = [lookArgs(pr, { align: boxAlign(text) }), pr.w.bg ? `bgImage = ${K(ctx.assets(pr.w.bg))}` : ""].filter(Boolean).join(", ");
  let view = args ? block(`Look(${args})`, core) : core;
  const to = typeof node.props.to === "string" && node.props.to ? node.props.to : "";
  if (to) view = block(`Tap(onClick = { app.go(${routeOf(to)}) })`, view);
  return guard(node, pr, fnFor(ctx, view));
}

function grid(node: Node, ctx: Ctx): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const items = kids(node, ctx, false, text);
  const cw = Number(t.wide.columns ?? node.props.columns ?? 3) || 3, cp = Number(t.phone.columns ?? 1) || 1;
  const gap = pick(len(pr.w.view.gap ?? pr.w.view.columnGap), len(pr.p.view.gap ?? pr.p.view.columnGap)) ?? "16f";
  const min = t.wide.gridMin ?? t.phone.gridMin;
  const view = block(`WGrid(columns = ${cw === cp ? cw : `if (wide) ${cw} else ${cp}`}${min ? `, min = ${f(min, 200)}` : ""}, gap = ${gap})`, items.join("\n"));
  return guard(node, pr, fnFor(ctx, look(view, pr)));
}

/** Repeaters over a list variable or a collection: each row gets its own `Row` (formulas see item + index). */
function each(node: Node, ctx: Ctx, src: string, empty?: string): string {
  const { pr, t } = styleOf(node, ctx);
  const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
  const body = kids(node, ctx, (t.wide.direction ?? "column") === "row", text);
  const one = fnFor(ctx, block("Column", body.join("\n")));
  const cols = Number(t.wide.columns ?? 0), colsP = Number(t.phone.columns ?? (cols ? 1 : 0));
  const gap = pick(len(pr.w.view.gap), len(pr.p.view.gap)) ?? "0f";
  const loop = block("for ((i, item) in items.withIndex())", one.replace("(row)", "(WRow(item, i))"));
  const wrap = cols > 1 ? block(`WGrid(columns = ${cols === colsP ? cols : `if (wide) ${cols} else ${Math.max(1, colsP)}`}, gap = ${gap})`, loop)
    : (t.wide.direction ?? "column") === "row" ? block(`HScroll(gap = ${gap})`, loop)
      : block(`Column(verticalArrangement = Arrangement.spacedBy(${gap}.dp), modifier = Modifier.fillMaxWidth())`, block("for ((i, item) in items.withIndex())", block("FillW", one.replace("(row)", "(WRow(item, i))"))));
  const inner = `val items = ${src}\n${empty ? `${block("if (items.isEmpty())", `WText(text = ${K(empty)}, color = Theme.muted, align = TextAlign.Center)`)} else {\n${ind(wrap, 2)}\n}` : wrap}`;
  return guard(node, pr, fnFor(ctx, look(block("Column", inner), pr, { fillDefault: true })));
}

export function emitNode(node: Node, ctx: Ctx): string {
  const p = node.props;
  const lk = (view: string, pr: Pair, o: { align?: string; fillDefault?: boolean } = {}) => guard(node, pr, look(view, pr, o));
  switch (node.type) {
    case "layout.section": case "layout.container": case "layout.stack": case "layout.card": return stack(node, ctx);
    case "layout.grid": return grid(node, ctx);
    case "layout.repeat": {
      const b = node.bind?.source;
      return each(node, ctx, b ? `app.formula(${K(b.startsWith("=") ? b.slice(1) : b)}, row).list` : "emptyList<Json>()");
    }
    case "layout.collectionList": {
      const col = ctx.p.data.collections.find((c) => c.id === str(p.collection));
      if (!col) return "";
      const key = `list_${node.id.replace(/\W/g, "_")}`;
      ctx.data[key] = queryRows(rowsOf(col) as Record<string, unknown>[], listQueryOf(node));
      if (Number(p.perPage) > 0 || p.search === true) ctx.note("Collection paging + search (phones show the whole list)");
      return each(node, ctx, `app.formula(${K(`data.${key}`)}, row).list`, str(p.emptyText, "Nothing here yet."));
    }
    case "component.instance": {
      const def = (ctx.p.components ?? []).find((c) => c.id === p.component);
      if (!def || ctx.depth > 24) return "";
      if (Object.keys(node.bind ?? {}).length) ctx.note("Component props bound to data (copies show their fixed values on Android for now)");
      return emitNode(resolveInstance(def, (p.values ?? {}) as Record<string, unknown>, { variantId: typeof p.variant === "string" ? p.variant : undefined, bakeVariant: true }), ctx);
    }
    case "component.slot": return kids(node, ctx, ctx.row.wide, ctx.text).join("\n");

    case "element.text": case "element.heading": case "element.richText": case "element.quote": {
      const { pr, t } = styleOf(node, ctx);
      const lvl = Math.min(6, Math.max(1, Number(p.level ?? 2) || 2));
      const sc = ctx.p.theme.typography.scale as Record<string, number>;
      const hs = [sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][lvl - 1]!;
      const head = node.type === "element.heading";
      const base: TextLook = head ? { ...ctx.text, size: `${hs}f`, weight: "FontWeight.Black", family: K(primaryFamily(ctx.p.theme.typography.headingFamily)) } : { ...ctx.text, ...(p.size && sc[String(p.size)] ? { size: `${sc[String(p.size)]}f` } : {}) };
      const tl = { ...textLook(pr, base), family: familyOf(t, base) };
      const txt = node.type === "element.richText" ? `app.text(${K(String(p.html ?? p.text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())}, row)` : tv(node, "text");
      return lk(`WText(text = ${txt}${textArgs(tl, { ...(pr.w.lines ? { lines: pr.w.lines } : {}), heading: head })})`, pr);
    }
    case "element.button": {
      const { pr } = styleOf(node, ctx);
      const tap = act(p.onClick) || (typeof p.to === "string" && p.to ? `app.go(${routeOf(p.to)})` : typeof p.href === "string" && p.href ? `app.go(${K(p.href)})` : "");
      return lk(block(`WButton(label = ${tv(node, "label", "Button")}, variant = ${K(str(p.variant, "primary"))}, size = ${K(str(p.size, "md"))})`, tap || "Unit"), pr);
    }
    case "element.link": {
      const { pr, t } = styleOf(node, ctx);
      const tl = { ...textLook(pr, { ...ctx.text, color: "Theme.primary", weight: "FontWeight.SemiBold" }), family: familyOf(t, ctx.text) };
      const to = str(p.to) || str(p.href);
      return lk(block(`Tap(onClick = { app.go(${routeOf(to || "/")}) })`, `WText(text = ${tv(node, "label", "Link")}${textArgs(tl)})`), pr);
    }
    case "element.image": case "element.avatar": {
      const { pr } = styleOf(node, ctx);
      const src = node.bind?.src ? `app.formula(${K(node.bind.src)}, row).text` : K(ctx.assets(str(p.src)));
      const fit = str(p.fit) === "contain" ? "contain" : "cover";
      const fixedH = !pr.w.view.height && !pr.w.view.aspectRatio && node.type === "element.image";
      const av = node.type === "element.avatar";
      return lk(`WImage(src = ${src}, fit = ${K(fit)}, alt = ${tv(node, "alt")}${fixedH ? ", height = 220f" : ""}${av ? ", size = 56f, circle = true" : ""})`, pr, { fillDefault: node.type === "element.image" });
    }
    case "element.icon": {
      const { pr } = styleOf(node, ctx);
      return lk(`WIcon(name = ${K(str(p.name, "circle"))}, size = ${f(p.size, 24)}${pr.w.text.color ? `, color = css(${pr.w.text.color})` : ""})`, pr);
    }
    case "element.divider": { const { pr } = styleOf(node, ctx); return lk("WDivider()", pr); }
    case "element.spacer": return `WSpacer(${f(p.size, 24)})`;
    case "element.badge": { const { pr } = styleOf(node, ctx); return lk(`WBadge(text = ${tv(node, "label", "New")})`, pr); }
    case "element.svg": case "html.svg": {
      const { pr } = styleOf(node, ctx);
      const markup = node.type === "html.svg" ? str(p.markup ?? p.svg) : svgMarkupFor(p, (v) => String(resolveToken(ctx.p.theme, v) ?? v));
      if (!markup) return "";
      const ratio = /viewBox="[\d.\s-]+?\s([\d.]+)\s([\d.]+)"/.exec(markup);
      return lk(`WWeb(html = ${K(markup)}, aspect = ${ratio ? `${Number(ratio[1]) / Number(ratio[2] || 1)}f` : "1f"})`, pr);
    }
    case "element.map": if (mapBuiltIn(ctx.p, node)) {
      const { pr } = styleOf(node, ctx);
      const v = mapView(ctx.p, node);
      const pins = mapPins(ctx.p, node).map((x) => `WPin(${x.lat}, ${x.lng}, ${K(x.title ?? "")})`);
      return lk(`WMap(lat = ${v.lat}, lng = ${v.lng}, zoom = ${v.zoom}.0, pins = listOf(${pins.join(", ")}), height = ${f(p.height, 320)})`, pr);
    }
    // falls through: an older map with only an address
    case "element.embed": case "element.video": {
      const { pr } = styleOf(node, ctx);
      const url = node.type === "element.map" ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(str(p.query ?? p.address))}` : embedUrl(str(p.url ?? p.src)) ?? str(p.url ?? p.src);
      if (!url) return "";
      return lk(`WWeb(url = ${K(url)}, height = ${f(p.height, 240)})`, pr);
    }
    // ---------- forms
    case "element.input": case "element.textarea": {
      const { pr } = styleOf(node, ctx);
      const kind = str(p.inputType);
      return lk(`WInput(name = ${K(str(p.name, node.id))}, label = ${tv(node, "label")}, placeholder = ${tv(node, "placeholder")}${kind === "password" ? ", secure = true" : ""}${kind === "email" ? ", email = true" : ""}${node.type === "element.textarea" ? ", multiline = true" : ""})`, pr);
    }
    case "element.toggle": case "element.checkbox": { const { pr } = styleOf(node, ctx); return lk(`WToggle(name = ${K(str(p.name, node.id))}, label = ${tv(node, "label")}${node.type === "element.checkbox" ? ", checkbox = true" : ""})`, pr); }
    case "element.select": case "element.radioGroup": {
      const { pr } = styleOf(node, ctx);
      const opts = list(lines(p.options).map(K));
      return lk(node.type === "element.select" ? `WSelect(name = ${K(str(p.name, "choice"))}, label = ${tv(node, "label")}, options = ${opts}${p.placeholder ? `, placeholder = ${K(str(p.placeholder))}` : ""})` : `WRadios(name = ${K(str(p.name, "choice"))}, label = ${tv(node, "label")}, options = ${opts})`, pr);
    }
    case "element.slider": { const { pr } = styleOf(node, ctx); return lk(`WSlider(name = ${K(str(p.name, "amount"))}, label = ${tv(node, "label")}, min = ${f(p.min, 0)}, max = ${f(p.max, 100)}, step = ${f(p.step, 1)}, start = ${f(p.value, 50)})`, pr); }
    case "element.fileUpload": { const { pr } = styleOf(node, ctx); return lk(`WFileUpload(name = ${K(str(p.name, "files"))}, label = ${tv(node, "label")}${p.accept ? `, accept = ${K(str(p.accept))}` : ""}${p.multiple === false ? ", multiple = false" : ""}, maxMb = ${f(p.maxMb, 10)}${p.required ? ", required = true" : ""})`, pr); }
    case "element.signature": { const { pr } = styleOf(node, ctx); return lk(`WSignature(name = ${K(str(p.name, "signature"))}, label = ${tv(node, "label")}, height = ${f(p.height, 160)}${p.required ? ", required = true" : ""})`, pr); }
    case "element.ratingInput": { const { pr } = styleOf(node, ctx); return lk(`WRatingInput(name = ${K(str(p.name, "rating"))}, label = ${tv(node, "label")}, max = ${Math.min(10, Math.max(1, Math.round(Number(p.max) || 5)))})`, pr); }
    case "layout.form": {
      const { pr, t } = styleOf(node, ctx);
      const text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) };
      const body = kids(node, ctx, false, text, { stretch: "Alignment.TopStart" });
      const sub = typeof p.onSubmit === "string" && p.onSubmit ? `app.run(${K(p.onSubmit)}, event = app.formValues(), row = row)` : "";
      const req: string[] = [];
      const walk = (n: Node) => { for (const c of n.children ?? []) { if (c.props?.required && /^element\.(input|textarea|select|radioGroup|checkbox|ratingInput|fileUpload|signature)$/.test(c.type)) req.push(`${K(str(c.props.name, c.id))} to ${K(str(c.props.label, str(c.props.name, "This field")))}`); walk(c); } };
      walk(node);
      const notify = sendsEmail(formEmailSettings(node));
      if (notify && !ctx.apiUrl) ctx.note("Form emails (publish the website first: Android sends them through it)");
      const args = [`id = ${K(node.id)}`, `name = ${K(str(p.name, "Form"))}`, `submitLabel = ${K(str(p.submitLabel, "Send"))}`, `successText = ${K(str(p.successText, "Thanks!"))}`, req.length ? `required = ${list(req)}` : "", p.endpoint ? `endpoint = ${K(str(p.endpoint))}` : "", notify ? "notify = true" : "", sub ? `onSubmit = { ${sub} }` : ""].filter(Boolean).join(", ");
      return guard(node, pr, fnFor(ctx, look(block(`WForm(${args})`, body.join("\n")), pr)));
    }
    case "code.component": {
      const def = codeComponentById(ctx.p, p.component);
      if (!def) return "";
      const values = (p.values ?? {}) as Record<string, unknown>;
      const props: Record<string, unknown> = {};
      for (const prop of def.props) { const v = codePropValue(prop, values); if (v !== undefined && v !== null && v !== "") props[prop.key] = v; }
      if (ctx.code?.has(def.id) && !(node.bind && Object.keys(node.bind).length)) return `WCodeComponent(name = ${K(def.name)}, props = ${K(JSON.stringify(props))})`;
      if (!ctx.apiUrl) { ctx.note("Code components (publish the website first: Android shows them from it)"); return `WFallback(what = ${K(`Code component: ${def.name}`)}, note = "Publish the website, then export again.")`; }
      return `WWeb(url = ${K(`${ctx.apiUrl.replace(/\/+$/, "")}/?__wren_code=${encodeURIComponent(def.name)}&p=${encodeURIComponent(JSON.stringify(props))}`)}, height = ${f(p.height, 160)})`;
    }
    case "html.element": return htmlEl(node, ctx);
    // ---------- widgets
    case "element.counter": {
      const { pr } = styleOf(node, ctx);
      const sc = ctx.p.theme.typography.scale as Record<string, number>;
      return lk(`WCounter(to = ${numOf(node, "to", 1200)}, from = ${numOf(node, "from", 0)}, ms = ${i(p.duration, 1600)}, decimals = ${i(p.decimals, 0)}, prefix = ${tv(node, "prefix")}, suffix = ${tv(node, "suffix")}, size = ${sc[str(p.size)] ?? sc.xxl ?? 40}f${pr.w.text.color ? `, color = css(${pr.w.text.color})` : ""})`, pr);
    }
    case "element.progress": { const { pr } = styleOf(node, ctx); return lk(`WProgress(value = ${numOf(node, "value", 0)}${p.label ? `, label = ${tv(node, "label")}` : ""})`, pr); }
    case "element.list": {
      const { pr } = styleOf(node, ctx);
      const b = node.bind?.items;
      const items = b ? `app.formula(${K(b)}, row).text.split("\\n")` : list(lines(p.items).map(K));
      return lk(`WList(items = ${items}${p.style === "number" ? ", ordered = true" : ""})`, pr);
    }
    case "element.socialLinks": {
      const { pr } = styleOf(node, ctx);
      const items = ((p.items as { network?: string; url?: string }[]) ?? []).filter((x) => x.url).map((x) => `WLink(${K(str(x.network, "website"))}, ${K(str(x.url))})`);
      return lk(`WSocial(links = ${list(items)})`, pr);
    }
    case "element.rating": { const { pr } = styleOf(node, ctx); return lk(`WStars(value = ${numOf(node, "value", 5)}, max = ${Math.min(10, Math.max(1, Math.round(Number(p.max) || 5)))})`, pr); }
    case "element.table": { const { pr } = styleOf(node, ctx); return lk(`WTable(rows = ${list(tableRows(p.rows).map((r) => list(r.map(K))))}${p.header === false ? ", header = false" : ""})`, pr); }
    case "element.typewriter": {
      const { pr } = styleOf(node, ctx);
      const sc = ctx.p.theme.typography.scale as Record<string, number>;
      const lvl = str(p.level, "2");
      const size = lvl === "text" ? sc.xl ?? 24 : [sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][Math.min(6, Number(lvl) || 2) - 1] ?? 32;
      const b = node.bind?.words;
      const words = b ? `app.formula(${K(b)}, row).text.split("\\n")` : list(lines(p.words).map(K));
      return lk(`WTypewriter(words = ${words}, prefix = ${K(str(p.prefix))}, speed = ${i(p.speed, 70)}, size = ${size}f)`, pr);
    }
    case "element.countdown": { const { pr } = styleOf(node, ctx); return lk(`WCountdown(to = ${tv(node, "to")}, done = ${tv(node, "doneText", "We're live!")})`, pr); }
    case "element.gallery": {
      const { pr } = styleOf(node, ctx);
      const imgs = ((Array.isArray(p.images) ? p.images : []) as { src?: string }[]).filter((x) => x?.src).map((x) => K(ctx.assets(str(x.src))));
      if (node.bind?.images) ctx.note("Galleries bound to data (Android shows the gallery's own photos)");
      return lk(`WGallery(images = ${list(imgs)}, columns = ${Math.max(1, Number(p.columns) || 3)}, gap = ${f(p.gap, 12)})`, pr);
    }
    case "element.localeSwitcher": { const { pr } = styleOf(node, ctx); return lk(`WLocaleSwitcher(variant = ${K(str(p.variant, "dropdown"))}${p.codes ? ", codes = true" : ""})`, pr); }
    case "element.code": { const { pr } = styleOf(node, ctx); return lk(`WCode(code = ${K(str(p.code))})`, pr); }
    case "element.audio": { const { pr } = styleOf(node, ctx); const src = str(p.src); if (!src) return ""; return lk(`WAudio(src = ${K(ctx.assets(src))}${p.title ? `, title = ${tv(node, "title")}` : ""})`, pr); }
    case "element.html": { const { pr } = styleOf(node, ctx); return lk(`WWeb(html = ${K(str(p.code))}, height = ${Number(p.height) > 0 ? f(p.height, 220) : "220f"})`, pr); }
    case "element.lottie": case "element.rive": {
      const { pr } = styleOf(node, ctx);
      const src = str(p.src);
      if (!src) return "";
      const h = Number(p.height) || 280;
      const page = node.type === "element.lottie"
        ? `<script src="https://unpkg.com/@lottiefiles/dotlottie-wc@0.6.2/dist/dotlottie-wc.js" type="module"></script><dotlottie-wc src="${src}" autoplay${p.loop === false ? "" : " loop"} style="width:100%;height:${h}px"></dotlottie-wc>`
        : `<canvas id="r" style="width:100%;height:${h}px"></canvas><script src="https://unpkg.com/@rive-app/canvas@2.21.6"></script><script>new rive.Rive({src:${JSON.stringify(src)},canvas:document.getElementById("r"),autoplay:true})</script>`;
      return lk(`WWeb(html = ${K(page)}, height = ${h}f)`, pr);
    }
    case "layout.modal": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, false, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return fnFor(ctx, block(`WModal(id = ${K(node.id)}${p.dismissable === false ? ", dismissable = false" : ""})`, body.join("\n")));
    }
    case "layout.accordion": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, false, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return guard(node, pr, fnFor(ctx, look(block(`WAccordion(title = ${tv(node, "title", "Details")}${p.open ? ", open = true" : ""})`, body.join("\n")), pr)));
    }
    case "layout.tabs": {
      const { pr, t } = styleOf(node, ctx);
      const labels = lines(p.labels);
      const body = (node.children ?? []).map((c) => { const prev = ctx.text; ctx.text = { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) }; const v = emitNode(c, ctx); ctx.text = prev; return v; });
      const cases = labels.map((_l, k) => `${k} -> {\n${ind(body[k] || "Unit", 2)}\n}`).join("\n");
      return guard(node, pr, fnFor(ctx, look(block(`WTabs(labels = ${list(labels.map(K))}) { tab ->`, block("when (tab)", `${cases}\nelse -> Unit`)).replace(" { tab -> {", " { tab ->"), pr)));
    }
    case "layout.carousel": {
      const { pr, t } = styleOf(node, ctx);
      const per = Math.max(1, Number(p.perView) || 1);
      if (Number(p.autoplay) > 0) ctx.note("Carousel autoplay (people swipe on phones)");
      const body = kids(node, ctx, true, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return guard(node, pr, fnFor(ctx, look(block(`WCarousel(gap = ${f(p.gap, 16)}, peek = ${per === 1 ? 0.86 : +(0.92 / per).toFixed(3)}f)`, body.join("\n")), pr)));
    }
    case "layout.ticker": {
      const { pr, t } = styleOf(node, ctx);
      const body = kids(node, ctx, true, { ...textLook(pr, ctx.text), family: familyOf(t, ctx.text) });
      return guard(node, pr, fnFor(ctx, look(block(`WTicker(speed = ${f(p.speed, 30)}, gap = ${f(p.gap, 56)})`, body.join("\n")), pr)));
    }
    // ---------- ready-made sections
    case "block.navbar": case "block.footer": {
      const { pr } = styleOf(node, ctx);
      const links = list(((p.links as { label?: string; to?: string }[]) ?? []).map((l) => `WLink(${K(str(l.label))}, ${K(str(l.to, "/"))})`));
      if (node.type === "block.navbar" && p.showCart) ctx.note("Navbar cart button (Android: next)");
      return lk(node.type === "block.navbar" ? `WNavbar(brand = ${tv(node, "brand", ctx.p.name)}, links = ${links}${p.showAccount && ctx.p.auth?.enabled ? ", account = true" : ""})` : `WFooter(brand = ${tv(node, "brand")}, text = ${tv(node, "text")}, links = ${links})`, pr);
    }
    case "block.hero": {
      const { pr } = styleOf(node, ctx);
      const tap = act(p.ctaAction);
      return lk(`WHero(eyebrow = ${tv(node, "eyebrow")}, title = ${tv(node, "title", "Hello")}, subtitle = ${tv(node, "subtitle")}, ctaLabel = ${tv(node, "ctaLabel")}, image = ${K(ctx.assets(str(p.image)))}${tap ? `, onCta = { ${tap} }` : ""})`, pr);
    }
    case "block.features": {
      const { pr } = styleOf(node, ctx);
      const items = list(((p.items as Record<string, unknown>[]) ?? []).map((x) => `WItem(${K(str(x.icon))}, ${K(str(x.title))}, ${K(str(x.text))})`));
      return lk(`WFeatures(title = ${tv(node, "title")}, items = ${items}, columns = ${Number(p.columns) || 3})`, pr);
    }
    case "block.pricing": {
      const { pr } = styleOf(node, ctx);
      const plans = list(((p.plans as Record<string, unknown>[]) ?? []).map((x) => `WPlan(${K(str(x.name))}, ${K(str(x.price))}, ${K(str(x.period))}, ${K(str(x.features))}, ${x.highlighted ? "true" : "false"})`));
      const sel = typeof p.onSelect === "string" && p.onSelect ? `, onSelect = { plan -> app.run(${K(p.onSelect)}, event = Json.obj("name" to plan.name, "price" to plan.price), row = row) }` : "";
      return lk(`WPricing(title = ${tv(node, "title")}, plans = ${plans}${sel})`, pr);
    }
    case "block.testimonials": {
      const { pr } = styleOf(node, ctx);
      return lk(`WTestimonials(title = ${tv(node, "title")}, items = ${list(((p.items as Record<string, unknown>[]) ?? []).map((x) => `WQuote(${K(str(x.quote))}, ${K(str(x.name))}, ${K(str(x.role))})`))})`, pr);
    }
    case "block.faq": {
      const { pr } = styleOf(node, ctx);
      return lk(`WFaq(title = ${tv(node, "title")}, items = ${list(((p.items as Record<string, unknown>[]) ?? []).map((x) => `WQA(${K(str(x.q))}, ${K(str(x.a))})`))})`, pr);
    }
    case "block.cta": { const { pr } = styleOf(node, ctx); const tap = act(p.onClick); return lk(`WCta(title = ${tv(node, "title", "Ready?")}, text = ${tv(node, "text")}, buttonLabel = ${tv(node, "buttonLabel")}${tap ? `, onPress = { ${tap} }` : ""})`, pr); }
    case "block.contactForm": {
      const { pr } = styleOf(node, ctx);
      const sub = typeof p.onSubmit === "string" && p.onSubmit ? `, onSubmit = { v -> app.run(${K(p.onSubmit)}, event = v, row = row) }` : "";
      return lk(`WContactForm(title = ${tv(node, "title")}, submitLabel = ${K(str(p.submitLabel, "Send"))}, successText = ${K(str(p.successText, "Thanks!"))}${sub})`, pr);
    }
    // ---------- members
    case "block.signIn": case "block.account": case "block.resetPassword": case "element.userMenu": {
      const { pr } = styleOf(node, ctx);
      if (!ctx.p.auth?.enabled) return `WFallback(what = ${K(coreRegistry.get(node.type)?.label ?? "Sign in")}, note = "Turn members on (Users) to use this.")`;
      const b = (k: string, d: boolean) => (p[k] === undefined ? d : p[k] === true);
      return lk(node.type === "block.signIn"
        ? `WSignIn(title = ${tv(node, "title", "Welcome back")}, subtitle = ${tv(node, "subtitle")}, signUpTitle = ${tv(node, "signUpTitle", "Create your account")}, start = ${K(str(p.start, "signIn"))}, showSignUp = ${b("showSignUp", true)}, terms = ${tv(node, "terms")})`
        : node.type === "block.account" ? `WAccount(title = ${tv(node, "title", "Your account")}, showRole = ${b("showRole", true)}, allowName = ${b("allowName", true)}, allowPassword = ${b("allowPassword", true)}, allowDelete = ${b("allowDelete", false)})`
          : node.type === "block.resetPassword" ? `WResetPassword(title = ${tv(node, "title", "Reset your password")})` : `WUserMenu(accountRoute = ${K(str(p.accountRoute, "/account"))})`, pr);
    }
    // ---------- store
    case "block.buyBox": {
      const { pr } = styleOf(node, ctx);
      if (!ctx.p.store?.enabled) return `WFallback(what = "Buy box", note = "Turn the store on to sell this product.")`;
      const b = node.bind?.product;
      const done = act(p.onAdded);
      return lk(`WBuyBox(product = ${b ? `app.formula(${K(b)}, row).text` : K(str(p.product))}${p.showQty === false ? ", showQty = false" : ""}${p.label ? `, label = ${K(str(p.label))}` : ""}${done ? `, onAdded = { ${done} }` : ""})`, pr);
    }
    case "block.productGrid": case "block.cart": {
      const { pr } = styleOf(node, ctx);
      const b = node.bind?.items ?? (typeof p.items === "string" ? str(p.items) : "");
      const items = b ? `app.formula(${K(b.startsWith("=") ? b.slice(1) : b)}, row).list` : "emptyList()";
      const cur = K(str(p.currency, "$"));
      if (node.type === "block.productGrid") return lk(`WProductGrid(title = ${tv(node, "title")}, items = ${items}, currency = ${cur}${typeof p.onAdd === "string" && p.onAdd ? `, onAdd = { item -> app.run(${K(p.onAdd)}, event = item, row = row) }` : ""})`, pr);
      const co = act(p.onCheckout), cl = act(p.onClear);
      return lk(`WCart(title = ${tv(node, "title")}, items = ${items}, currency = ${cur}, emptyText = ${tv(node, "emptyText", "Your cart is empty.")}${co ? `, onCheckout = { ${co} }` : ""}${cl ? `, onClear = { ${cl} }` : ""})`, pr);
    }
    default: {
      const label = coreRegistry.get(node.type)?.label ?? node.type;
      if (node.type.startsWith("block.")) ctx.note(`${label} blocks (native Android versions come next)`); else ctx.note(`${label} on Android`);
      if (node.children?.length) return stack(node, ctx);
      return `WFallback(what = ${K(label)}, note = "Shown on the website; the native Android version is next.")`;
    }
  }
}

const TEXT_TAGS = new Set(["#text", "h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "strong", "b", "em", "i", "u", "small", "label", "a", "li", "blockquote", "code", "mark", "sup", "sub", "q", "cite", "figcaption", "time", "s", "del", "pre"]);
/** HTML layers: text tags become one WText (inline pieces joined), everything else a stack. */
/** v1.2e: a bound attribute as a Kotlin value (formula over variables / the row). */
const attrExpr = (b: string) => `app.formula(${K(b.startsWith("=") ? b.slice(1) : b)}, row)`;
function htmlTap(node: Node): string {
  const attrs = (node.props.attrs ?? {}) as Record<string, unknown>;
  const hb = node.bind?.["attr.href"];
  const href = typeof attrs.href === "string" ? attrs.href : "";
  return act(node.props.onClick) || (hb ? `app.go(${attrExpr(hb)}.text)` : href && !href.startsWith("#") ? `app.go(${K(href)})` : "");
}
function tappable(node: Node, view: string): string {
  const tap = htmlTap(node);
  if (!tap) return view;
  const dis = node.bind?.["attr.disabled"];
  return `Tap(onClick = { ${dis ? `if (!${attrExpr(dis)}.truthy) ` : ""}${tap} }) {\n${ind(view, 2)}\n}`;
}
/** v1.2e: <input> / <textarea> / <select>: native fields, saved both ways to their variable when bound. */
function htmlField(node: Node, tag: string, ctx: Ctx): string {
  const { pr } = styleOf(node, ctx);
  const attrs = (node.props.attrs ?? {}) as Record<string, unknown>;
  const type = String(attrs.type ?? "text").toLowerCase();
  if (/^(hidden|submit|button|file)$/.test(type)) return "";
  const two = node.bind?.checked ?? node.bind?.value;
  const key = two?.startsWith("state.") ? two.slice(6).split(".")[0]! : "";
  const vt = ctx.p.logic.state.find((v) => v.key === key)?.type;
  const k = key ? K(key) : "null";
  if (type === "checkbox" || type === "radio") return guard(node, pr, look(`WBoundCheck(key = ${k}${attrs.checked !== undefined && !key ? ", start = true" : ""})`, pr));
  const opts = tag === "select" ? (node.children ?? []).filter((c) => String(c.props.tag ?? "") === "option").map((c) => K(str(c.props.text) || str((c.props.attrs as Record<string, unknown> | undefined)?.value))) : null;
  return guard(node, pr, look(`WBoundInput(key = ${k}${attrs.placeholder ? `, placeholder = ${K(str(attrs.placeholder))}` : ""}${type === "password" ? ", secure = true" : ""}${type === "email" ? ", email = true" : ""}${vt === "number" || type === "number" ? ", number = true" : ""}${tag === "textarea" ? ", multiline = true" : ""}${opts ? `, options = listOf(${opts.join(", ")})` : ""})`, pr));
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
    const base: TextLook = h ? { ...ctx.text, size: `${[sc.xxl, sc.xl, sc.lg, sc.md, sc.sm, sc.xs][Number(h[1]) - 1]}f`, weight: "FontWeight.Black", family: K(primaryFamily(ctx.p.theme.typography.headingFamily)) } : { ...ctx.text, ...(tag === "strong" || tag === "b" ? { weight: "FontWeight.Bold" } : {}), ...(tag === "em" || tag === "i" ? { italic: "true" } : {}) };
    const tl = { ...textLook(pr, base), family: familyOf(t, base) };
    const parts: string[] = [];
    const own = str(node.props.text);
    // v1.2e: text bound to variables / formulas / the row.
    if (node.bind?.text) parts.push(tv(node, "text"));
    else if (own) parts.push(/\{[^}]+\}/.test(own) ? `app.text(${K(own)}, row)` : K(own));
    const walk = (n: Node) => { for (const c of n.children ?? []) { if (c.type === "element.text") parts.push(tv(c, "text")); else if (c.type === "html.element") { if (c.bind?.text) parts.push(tv(c, "text")); else if (c.props.text) parts.push(K(str(c.props.text))); walk(c); } } };
    walk(node);
    if ((node.children ?? []).some((c) => c.type === "element.text" && c.effects?.appear?.split)) ctx.note("Word-by-word reveals (the headline slides in as one piece on Android)");
    const txt = parts.length > 1 ? `listOf(${parts.join(", ")}).joinToString("")` : parts[0] ?? '""';
    return guard(node, pr, tappable(node, look(`WText(text = ${txt}${textArgs(tl, { heading: !!h })})`, pr)));
  }
  if (tag === "img") { const sb = node.bind?.["attr.src"]; return emitNode({ ...node, type: "element.image", props: { ...node.props, src: (node.props.attrs as Record<string, unknown> | undefined)?.src ?? node.props.src }, ...(sb ? { bind: { ...(node.bind ?? {}), src: sb.startsWith("=") ? sb.slice(1) : sb } } : {}) } as Node, ctx); }
  if (tag === "hr") return emitNode({ ...node, type: "element.divider" } as Node, ctx);
  return tappable(node, stack(node, ctx));
}
