import { Component, createContext, createElement, useContext, useLayoutEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { previewDb } from "../account/database.ts";
import type { DbOp } from "../../../../packages/compiler-react/runtime/db.ts";
import * as device from "../../../../packages/compiler-react/runtime/device.ts";
import * as ReactNS from "react";
import { loadCodeComponent, loadModuleComponent } from "../code/jsx.ts";
import { setShimRoute } from "../code/shims.ts";
import { assetSrc } from "../assets.ts";
import { ASPECT_CLASS, SOCIAL_LABEL, componentClass, cpVar, embedKind, embedUrl, fillRoute, iconInner, initials, lines, listQueryOf, mapUrl, queryRows, resolveInstance, rowsOf, slotPropsOf, tableRows, variantClass, type ComponentDef, type Node, type Project, type Step } from "../../../../packages/core/src/index.ts";
import { dbTarget, fillSlugs, isLive, liveRows, localesOf, withReferences, type Collection } from "../../../../packages/core/src/index.ts";
import { Gallery } from "../../../../packages/compiler-react/runtime/gallery.tsx";
import { MapView } from "../../../../packages/compiler-react/runtime/map.tsx";
import { mapBuiltIn, mapCentre, mapPins } from "../../../../packages/core/src/maps.ts";
import { Countdown, Counter, SplitText, Typewriter } from "../../../../packages/compiler-react/runtime/motion.tsx";
import { LottiePlayer, RivePlayer, setPlayerLoaders } from "../../../../packages/compiler-react/runtime/players.tsx";
import { playAnimation } from "../../../../packages/compiler-react/runtime/fx.ts";
import { animationById, easingCss, effectsUnion, playableAnimation } from "../../../../packages/core/src/index.ts";
import { useVariantFlip } from "../../../../packages/compiler-react/runtime/flip.ts";
import { VOID_TAGS, codeComponentById, codePropValue, connectionById, endpointById, tagInfo, toReactAttrs } from "../../../../packages/core/src/index.ts";
import { callSaved } from "../integrations/call.ts";
import { runMcpTool } from "../integrations/mcp.ts";
import { testFlow } from "../integrations/flows.ts";
import { catalogFor, runShopStep } from "./shop.ts";
import { findVariant, money, productOf } from "../../../../packages/compiler-react/runtime/commerce.ts";
import { Carousel, Tabs } from "../../../../packages/compiler-react/runtime/widgets.tsx";
import type { StateType } from "../../../../packages/core/src/index.ts";
import { Markdown } from "../../../../packages/compiler-react/runtime/markdown.tsx";
import { Paged } from "../../../../packages/compiler-react/runtime/collection.tsx";
import { CheckboxField, FileField, Form, RadioField, RatingField, SelectField, SignatureField, SliderField, TextField, ToggleField } from "../../../../packages/compiler-react/runtime/forms.tsx";
import { AB, Check, When, asType, checkRules, dynStyle, elementOp, fill, pick, request, scrollToTarget, sleep, tryFormula, userScope } from "../../../../packages/compiler-react/runtime/logic.tsx";
import { AccountPanel, ResetPanel, SignInPanel, UserMenu, useAuth } from "../../../../packages/compiler-react/runtime/auth.tsx";
import type { ProviderId } from "../../../../packages/compiler-react/runtime/auth-core.ts";
import { Modal } from "../../../../packages/compiler-react/runtime/widgets.tsx";
import { SCENE_TYPES, SPLIT_TYPES, classNames, colorValue, effectAttrs, motionTargets, needsClass, nodeClass } from "../../../../packages/compiler-react/src/css.ts";

// The canvas loads the animation players from a CDN (exported apps bundle the npm packages).
const cdnImport = new Function("u", "return import(u)") as (u: string) => Promise<unknown>;
setPlayerLoaders({
  lottie: () => cdnImport("https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.82/+esm"),
  rive: () => cdnImport("https://cdn.jsdelivr.net/npm/@rive-app/canvas@2.49/+esm"),
});
import { HtmlEmbed } from "../../../../packages/compiler-react/runtime/embed.tsx";
import { resolveToken, svgMarkupFor } from "../../../../packages/core/src/index.ts";

/** Live renderer: same markup + CSS classes as the React compiler output, so canvas = export. */

export interface RuntimeCtx {
  project: Project;
  editing: boolean;
  state: Record<string, unknown>;
  /** `at`: the repeater row (item + index) or collection item the action fired from. */
  run: (actionId: unknown, event?: unknown, at?: { item?: unknown; index?: number }) => void | Promise<void>;
  go: (route: string) => void;
  /** Inside component instances text isn't edited in place (edit the master instead). */
  noText?: boolean;
  /** Preview: open modals + variants switched by actions. */
  ui: { modals: string[]; variants: Record<string, string> };
  closeModal: (id?: string) => void;
  /** Preview: record a form entry in the submissions inbox. */
  submit?: (form: string, values: Record<string, unknown>) => void;
  /** Which kind of device this canvas shows (per-device images). */
  device?: "desktop" | "tablet" | "phone";
  /** Current URL (links to it get aria-current, so "active" styles show). */
  path?: string;
  /** Language shown + switching it (language switcher in Preview). */
  locale?: string;
  setLocale?: (code: string) => void;
  /** The device frame's size: screen.width / screen.height / screen.device in formulas, rules + style bindings. */
  screen?: { width: number; height: number; device: string };
  /** v1.2c: Preview: an input bound to a variable writes it (two-way). */
  setVar?: (key: string, value: unknown) => void;
}

/** A state forced on one layer so it can be styled (focus, disabled, current page). */
export const ForceCtx = createContext<{ id: string; state: string } | null>(null);

/** CMS rows as the app sees them: slugs filled, references joined in, drafts + future items hidden in Preview. */
export function prepRows(rt: Pick<RuntimeCtx, "project" | "editing">, col: Collection | undefined): Record<string, unknown>[] {
  if (!col) return [];
  const rows = rowsOf(fillSlugs(col));
  return (rt.editing ? rows : liveRows(rows)).map((r) => withReferences(rt.project, col, r));
}
const getPath = (o: unknown, keys: string[]): unknown => keys.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);

/** Canvas selection (tabs open the pane holding it). Separate context so selecting doesn't re-render the page. */
export const SelectionCtx = createContext<string | null>(null);

const Ctx = createContext<RuntimeCtx | null>(null);
const useRt = () => useContext(Ctx)!;

/** Component scope: masters (editable) and instances (one selectable box). */
export interface Scope {
  rootId: string; rootCls: string[]; selectable: boolean; rootNid?: string; fx?: Record<string, string>;
  /** Instance flags on the root: data-active / aria-disabled. */
  rootAttrs?: Record<string, string>;
  /** Color-prop CSS variables set on the instance root. */
  rootStyle?: Record<string, string>;
  /** Master node id -> the instance's slot content (rendered in the page's own scope, so it stays editable). */
  slots?: Map<string, SlotFill>;
  /** Ref for the instance root (layers glide between variants). */
  rootRef?: (el: HTMLElement | null) => void;
}
interface SlotFill { fill: Node; rt: RuntimeCtx; sc: Scope | null; depth: number }
export const ScopeCtx = createContext<Scope | null>(null);
/** Current CMS item (Collection list row or CMS page record). */
export const ItemCtx = createContext<Record<string, unknown> | null>(null);
const DepthCtx = createContext(0);

function attrsFor(node: Node, rt: RuntimeCtx, sc: Scope | null, isRoot: boolean): Record<string, string> {
  if (!rt.editing) return { ...effectAttrs(node, motionTargets(rt.project), rt.project), ...(isRoot ? sc?.fx ?? {} : {}) };
  if (!sc || sc.selectable) return { "data-nid": node.id };
  return isRoot && sc.rootNid ? { "data-nid": sc.rootNid } : {};
}

/** v1.1n plain HTML export: the page is drawn once as static markup (all tabs, FAQ answers + modals included, hidden). */
export interface StaticMode { ids: Set<string>; native?: boolean; rows?: Record<string, unknown[]> }
export const isStaticMarkup = () => (globalThis as { __wrenStatic?: StaticMode }).__wrenStatic;
const ROW = /\bitem\b|\bindex\b/;
/** v1.1t framework exports: bound props the framework can show itself, per layer type. */
export const NATIVE_BIND: Record<string, string[]> = { "element.text": ["text"], "element.heading": ["text"], "element.badge": ["text"], "element.button": ["label"], "element.link": ["label"], "html.element": ["text"], "element.image": ["src", "alt"] };
const rowBoundBind = (b: unknown) => typeof b === "string" && (b === "item" || b === "index" || b.startsWith("item.") || (b.startsWith("=") && ROW.test(b)));
/** v1.1u: what a project component's prop is, when the master doesn't say otherwise: the master's own value. */
export function propDefault(def: ComponentDef, key: string): unknown {
  const prop = def.props.find((p) => p.key === key);
  const t = prop?.targets[0];
  if (!t) return prop?.default;
  const find = (n: Node): Node | undefined => (n.id === t.nodeId ? n : (n.children ?? []).map(find).find(Boolean));
  const at = find(def.root);
  return at ? t.path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), at.props) : prop?.default;
}
const ROW_REF = /\b(item|index)\b/;
/**
 * v1.1u framework round three: a component the framework exports as its own component with props. Text, image + link
 * props that set a layer's prop; no events, colors, toggles, slots, nested copies or lists; nothing inside reads a row.
 */
export function componentizable(def: ComponentDef): boolean {
  if (def.events?.length) return false;
  for (const p of def.props) {
    if (p.type !== "text" && p.type !== "image" && p.type !== "link") return false;
    if (!p.targets.length || p.targets.some((t) => t.kind !== "prop" || t.path.startsWith("values."))) return false;
  }
  const bad = (n: Node): boolean =>
    ["layout.repeat", "layout.collectionList", "component.instance", "component.slot", "code.component"].includes(n.type) ||
    Object.values(n.bind ?? {}).some((b) => typeof b === "string" && ROW_REF.test(b)) ||
    Object.values(n.styleBind ?? {}).some((b) => typeof b === "string" && ROW_REF.test(b)) ||
    (n.visibleIf ?? []).some((c) => /^(item|field|user)\b/.test(c.source)) ||
    (n.children ?? []).some(bad);
  return !bad(def.root);
}
/** An instance written as a framework component: a qualifying master, no slot layers of its own. */
const asComponent = (n: Node, comps: ComponentDef[] | undefined) => {
  const def = comps?.find((c) => c.id === n.props.component);
  return !!def && !(n.children ?? []).length && componentizable(def);
};
/** A list whose template the framework can loop over itself: row values only where it can show them, no nested lists. */
function loopable(kids: Node[], comps?: ComponentDef[]): boolean {
  const ok = (n: Node): boolean => {
    if (n.type === "layout.repeat" || n.type === "layout.collectionList" || n.type === "component.instance" || n.type === "code.component") {
      if (n.type === "component.instance" && !Object.values(n.bind ?? {}).some(rowBoundBind) && !(n.children ?? []).length) return true;
      // v1.1u: a component copy whose props come from the row: the framework component gets them per row.
      if (n.type === "component.instance" && asComponent(n, comps) && Object.entries(n.bind ?? {}).every(([k, b]) => !rowBoundBind(b) || k.startsWith("values.")) && !Object.values(n.styleBind ?? {}).some((v) => typeof v === "string" && ROW.test(v))) return true;
      return false;
    }
    if (Object.values(n.styleBind ?? {}).some((v) => typeof v === "string" && ROW.test(v))) return false;
    for (const [k, b] of Object.entries(n.bind ?? {})) if (rowBoundBind(b) && !(NATIVE_BIND[n.type] ?? []).includes(k)) return false;
    if ((n.visibleIf ?? []).some((c) => /^(field|user)\./.test(c.source))) return false;
    return (n.children ?? []).every(ok);
  };
  return kids.every(ok);
}
const WID_TYPES = new Set(["element.counter", "element.typewriter", "element.countdown", "layout.carousel", "layout.modal", "layout.form", "block.contact", "block.contactForm", "element.button", "block.cta", "block.hero", "block.pricing"]);
/** Layers wren.js has to find again: anything with an action, a widget that moves, a form, a modal. */
export function staticNeeds(node: Node, native = false): boolean {
  if (WID_TYPES.has(node.type)) return true;
  if (native && Object.values(node.bind ?? {}).some(rowBoundBind)) return true;
  // Live values: props bound to variables or formulas (not to a repeater row, which stays as drawn).
  if (Object.values(node.bind ?? {}).some((b) => typeof b === "string" && (b.startsWith("state.") || (b.startsWith("=") && !/\bitem\b|\bindex\b/.test(b))))) return true;
  return Object.entries(node.props ?? {}).some(([k, v]) => /^on[A-Z]/.test(k) && !!v);
}

/** v1.2d: inside a list the HTML site redraws (row values get runtime ids). */
const LoopCtx = createContext(false);
function useNodeKit(node: Node) {
  const rt = useRt();
  const sc = useContext(ScopeCtx);
  const kitItem = useContext(ItemCtx);
  const kitIndex = useContext(IndexCtx);
  const isRoot = !!sc && node.id === sc.rootId;
  const slot = sc?.slots?.get(node.id);
  const a: Record<string, any> = attrsFor(node, rt, sc, isRoot);
  const stat = !rt.editing ? isStaticMarkup() : undefined;
  const inLoop = useContext(LoopCtx);
  if (stat && staticNeeds(node, !!stat.native || inLoop)) { a["data-wid"] = node.id; stat.ids.add(node.id); }
  // The slot area selects (and accepts drops for) the instance's slot layer.
  if (slot && rt.editing && (!slot.sc || slot.sc.selectable)) { a["data-nid"] = slot.fill.id; a["data-slot"] = "1"; }
  if (isRoot && sc!.rootStyle) a.style = sc!.rootStyle;
  if (isRoot && sc!.rootAttrs) Object.assign(a, sc!.rootAttrs);
  if (isRoot && sc!.rootRef) a.ref = sc!.rootRef;
  // Style formulas (v0.9b): live values from state + the repeater row, on the canvas too.
  if (node.styleBind && Object.keys(node.styleBind).length) a.style = { ...(a.style ?? {}), ...dynStyle(node.styleBind, { state: rt.state, item: kitItem, index: kitIndex, ...(rt.screen ? { screen: rt.screen } : {}) }) };
  const forced = useContext(ForceCtx);
  const force = rt.editing && forced && forced.id === node.id ? `nb-state-${forced.state}` : "";
  return {
    slot,
    a,
    k: (base: string) => [base, ...classNames(node), needsClass(node) || sc ? nodeClass(node) : "", ...(isRoot ? sc!.rootCls : []), force].filter(Boolean).join(" ") || undefined,
  };
}

export function RuntimeProvider({ value, children }: { value: RuntimeCtx; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Resolve a prop: binding first, literal second. */
function resolveBinding(b: string, rt: RuntimeCtx, item: Record<string, unknown> | null, index: number | null = null): unknown {
  // "=…": a formula over state, the current item and its row number.
  if (b.startsWith("=")) return tryFormula(b.slice(1), { state: rt.state, item, index, ...(rt.screen ? { screen: rt.screen } : {}) });
  const [ns, key] = b.split(".") as [string, string];
  if (b === "index") return index ?? 0;
  if (ns === "data") return prepRows(rt, rt.project.data.collections.find((c) => c.id === key));
  // A repeater over plain values: "item" is the value itself.
  if (b === "item") return item;
  // item.author.name: fields of a referenced item.
  if (ns === "item") return getPath(item, b.split(".").slice(1));
  // state.user.name: a field of an object variable.
  return b.split(".").length > 2 ? getPath(rt.state as Record<string, unknown>, b.split(".").slice(1)) : rt.state[key];
}

/** The repeater row a layer sits in (0-based). */
const IndexCtx = createContext<number | null>(null);

function useProp(node: Node) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const index = useContext(IndexCtx);
  return (k: string): unknown => {
    const b = node.bind?.[k];
    return b ? resolveBinding(b, rt, item, index) : node.props[k];
  };
}

const str = (v: unknown) => (v == null ? "" : String(v));
/** Marks text that can be edited in place on the canvas (double-click). */
const dp = (rt: RuntimeCtx, path: string) => (rt.editing && !rt.noText ? { "data-prop": path } : {});

const samePath = (a: string, b: string) => (a.replace(/\/$/, "") || "/") === (b.replace(/\/$/, "") || "/");

function RLink({ to, className, children }: { to: string; className?: string; children?: ReactNode }) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const href = fillRoute(to, item);
  const route = item && to.includes(":") && isStaticMarkup()?.native ? { "data-route": to } : {};
  return (
    <a href={href} {...route} className={className} aria-current={rt.path && samePath(href, rt.path) ? "page" : undefined} onClick={(e) => { e.preventDefault(); if (!rt.editing) rt.go(href); }}>{children}</a>
  );
}

function Instance({ node }: { node: Node }) {
  const rt = useRt();
  const sc = useContext(ScopeCtx);
  const item = useContext(ItemCtx);
  const depth = useContext(DepthCtx);
  const def = rt.project.components?.find((c) => c.id === node.props.component);
  // Variant shown: switched by actions in Preview, else the one picked on the copy.
  const vid = String(rt.ui.variants[node.id] ?? node.props.variant ?? "");
  const glide = !!def?.layoutMotion && def.variantMotion !== "off" && !rt.editing;
  const flipRef = useVariantFlip(vid, { on: glide, duration: def?.transition ?? 200, easing: easingCss(def?.easing), reducedMotion: "ignore" });
  if (!def || depth > 8) return rt.editing ? <div data-nid={!sc || sc.selectable ? node.id : undefined} className="nb-placeholder">{def ? "Component nests too deep" : "This component was deleted"}</div> : null;
  const values: Record<string, unknown> = { ...((node.props.values as Record<string, unknown>) ?? {}) };
  for (const [k, b] of Object.entries(node.bind ?? {})) if (k.startsWith("values.")) values[k.slice(7)] = resolveBinding(b, rt, item);
  const tree = resolveInstance(def, values);
  const fills = new Map((node.children ?? []).filter((c) => c.type === "component.slot").map((c) => [String(c.props.slot), c]));
  const slots = new Map<string, SlotFill>();
  for (const prop of slotPropsOf(def)) { const f = fills.get(prop.key); if (f) for (const t of prop.targets) slots.set(t.nodeId, { fill: f, rt, sc, depth }); }
  const rootStyle: Record<string, string> = {};
  for (const prop of def.props) if (prop.type === "color" && typeof values[prop.key] === "string" && values[prop.key]) rootStyle[cpVar(def.id, prop.key)] = colorValue(values[prop.key] as string);
  const flags: Record<string, string> = { ...(node.props.active === true ? { "data-active": "true" } : {}), ...(node.props.disabled === true ? { "aria-disabled": "true" } : {}) };
  const scope: Scope = {
    rootId: def.root.id,
    rootAttrs: Object.keys(flags).length ? flags : undefined,
    rootStyle: Object.keys(rootStyle).length ? rootStyle : undefined,
    slots: slots.size ? slots : undefined,
    rootCls: [componentClass(def.id), vid ? variantClass(def.id, vid) : "", ...classNames(node), needsClass(node) ? nodeClass(node) : ""].filter(Boolean),
    selectable: false,
    rootNid: rt.editing && (!sc || sc.selectable) ? node.id : undefined,
    fx: rt.editing ? undefined : effectAttrs(node, motionTargets(rt.project), rt.project),
    rootRef: glide ? flipRef : undefined,
  };
  // Component events: "Fire component event" steps inside run what this copy wired up.
  const wired = (node.props.events ?? {}) as Record<string, string>;
  const emit = (key: string) => { const act = wired[key]; if (act) void rt.run(act); };
  const withEmit = (e?: unknown) => (e && typeof e === "object" ? { ...(e as object), emit } : { emit });
  const inner: RuntimeCtx = def.events?.length ? { ...rt, noText: true, run: (id, e, at) => rt.run(id, withEmit(e), at) } : { ...rt, noText: true };
  const drawn = (
    <DepthCtx.Provider value={depth + 1}>
      <Ctx.Provider value={inner}>
        <ScopeCtx.Provider value={scope}><RenderNode node={tree} /></ScopeCtx.Provider>
      </Ctx.Provider>
    </DepthCtx.Provider>
  );
  // v1.1u framework exports: the copy is marked (master, copy, the values it shows) so the export can write it as a
  // component tag with props; the drawn copy inside is what it must match.
  const stat = !rt.editing ? isStaticMarkup() : undefined;
  if (stat?.native && asComponent(node, rt.project.components)) {
    stat.ids.add(node.id);
    const shown = Object.fromEntries(def.props.map((pr) => { const v = values[pr.key] !== undefined ? values[pr.key] : propDefault(def, pr.key); return [pr.key, v == null ? "" : String(v)]; }));
    return createElement("wren-c", { "data-c": def.id, "data-i": node.id, "data-v": JSON.stringify(shown) }, drawn);
  }
  return drawn;
}

/** Inside an <svg> (so <a>, <title>, <image> are the SVG ones); <foreignObject> switches back to HTML. */
const SvgCtx = createContext(false);
/** Document-level tags render as boxes inside a page (one page = one document). */
const DOC_TAGS = new Set(["html", "head", "body"]);

/** Any HTML / SVG element: the tag, its attributes (mapped to React props) and either text or child layers. */
const BOOL_ATTR = new Set(["disabled", "checked", "hidden", "readonly", "required", "selected", "open", "multiple"]);
const REACT_ATTR: Record<string, string> = { for: "htmlFor", readonly: "readOnly", tabindex: "tabIndex", maxlength: "maxLength", colspan: "colSpan", rowspan: "rowSpan", srcset: "srcSet", crossorigin: "crossOrigin", autocomplete: "autoComplete" };
function HtmlNode({ node }: { node: Node }) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const inSvg = useContext(SvgCtx);
  const { a, k, slot } = useNodeKit(node);
  const p = node.props;
  const info = tagInfo(node.type === "html.svg" ? "svg" : str(p.tag || "div"), inSvg);
  const index = useContext(IndexCtx);
  const bound = node.bind?.text ? resolveBinding(node.bind.text, rt, item, index) : undefined;
  const text = bound !== undefined && bound !== null ? String(bound) : str(p.text);
  // v1.2h: a live text run on the static site keeps a hook (<wren-t data-wid>) so the site script can update it.
  if (info.kind === "text") return a["data-wid"] ? createElement("wren-t", { "data-wid": a["data-wid"] }, text) : <>{text}</>;
  if (info.kind === "invalid") return rt.editing ? <div {...a} className={k("nb-placeholder")}>{`<${str(p.tag)}> can't be shown here`}</div> : null;
  const { props, className } = toReactAttrs(info.tag, info.kind, (p.attrs ?? {}) as Record<string, string>);
  const tag = DOC_TAGS.has(info.tag) ? "div" : info.tag;
  const own: Record<string, unknown> = { ...props, ...a, className: k(className) };
  if (a.style) own.style = { ...(props.style as object | undefined), ...(a.style as object) };
  if (DOC_TAGS.has(info.tag)) own["data-tag"] = info.tag;
  // Clicks run an action (Preview); on the canvas they select.
  if (typeof p.onClick === "string" && p.onClick && !rt.editing) own.onClick = () => { void rt.run(p.onClick); };
  // v1.2c: attributes from variables / the row (bind["attr.href"]), inputs that save to a variable (bind.value / bind.checked).
  for (const [bk, b] of Object.entries(node.bind ?? {})) {
    if (!b) continue;
    if (bk.startsWith("attr.")) {
      const v = resolveBinding(b, rt, item, index);
      const name = bk.slice(5);
      const out = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      if (name === "class") own.className = [own.className, out].filter(Boolean).join(" ");
      else if (BOOL_ATTR.has(name)) own[REACT_ATTR[name] ?? name] = !!v && v !== "false";
      else own[REACT_ATTR[name] ?? name] = out;
    }
  }
  const two = node.bind?.value ?? node.bind?.checked;
  if (two && (info.tag === "input" || info.tag === "textarea" || info.tag === "select")) {
    const key = two.startsWith("state.") ? two.slice(6).split(".")[0]! : "";
    const cur = resolveBinding(two, rt, item, index);
    if (node.bind?.checked) { own.checked = !!cur && cur !== "false"; delete own.defaultChecked; }
    else { own.value = cur === null || cur === undefined ? "" : String(cur); delete own.defaultValue; }
    own.onChange = (e: { target: { value: string; checked: boolean; type?: string } }) => {
      if (rt.editing || !key) return;
      rt.setVar?.(key, node.bind?.checked ? e.target.checked : e.target.type === "number" || e.target.type === "range" ? Number(e.target.value) : e.target.value);
    };
    if (rt.editing) own.readOnly = true;
  }
  if (VOID_TAGS.has(tag)) return createElement(tag, own);
  const kids = node.children ?? [];
  // Word / letter / line reveals on a leaf tag's own text, and scroll scenes on a tag with children (like any layout).
  const split = !rt.editing && !kids.length && tag !== "style" && info.kind !== "custom" ? effectsUnion(node).appear?.split : undefined;
  // v1.2b: an HTML tag can be a component's slot (imported components that take children).
  const kidEls = slot ? [<SlotContent key="slot" slot={slot} fallback={kids} />] : kids.map((c) => <RenderNode key={c.id} node={c} />);
  const body = kids.length || slot ? (!rt.editing && effectsUnion(node).scene ? <div className="nb-pin">{kidEls}</div> : kidEls) : split && text ? <SplitText text={text} by={split} from={effectsUnion(node).appear?.staggerFrom} /> : text;
  // Leaf text edits in place (double-click), like any text layer.
  if (!kids.length && !node.bind?.text && tag !== "style" && info.kind !== "custom") Object.assign(own, dp(rt, "text"));
  const el = createElement(tag, own, body);
  const svgNext = tag === "svg" ? true : tag === "foreignObject" ? false : inSvg;
  return svgNext !== inSvg ? <SvgCtx.Provider value={svgNext}>{el}</SvgCtx.Provider> : el;
}

/** Runtime errors inside a code component stay inside it (the canvas keeps working). */
class CodeBoundary extends Component<{ name: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() { return this.state.error ? <CodeError name={this.props.name} error={this.state.error} /> : this.props.children; }
}
function CodeError({ name, error, line }: { name: string; error: string; line?: number }) {
  return <div className="code-err" role="alert"><strong>{name}</strong>{line ? ` · line ${line}` : ""}: {error}</div>;
}

/** Your own React component: compiled in the browser, rendered with this copy's props. */
function CodeNode({ node }: { node: Node }) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const index = useContext(IndexCtx);
  const { a, k } = useNodeKit(node);
  const def = codeComponentById(rt.project, node.props.component);
  // v1.2d: imported code that routes (React Router, Next) reads Preview's page + moves through it.
  useLayoutEffect(() => { if (def?.module && !isStaticMarkup()) setShimRoute(rt.path ?? "/", rt.editing ? () => {} : rt.go); }, [def?.module, rt.path, rt.editing, rt.go]);
  if (!def) return <div {...a} className={k("code-comp")}><CodeError name="Code component" error="it was deleted" /></div>;
  const loaded = def.module ? loadModuleComponent(rt.project.codeFiles ?? {}, def.module, def.exportName ?? "default", ReactNS, (path) => { const id = rt.project.codeAssets?.[path]; return id ? assetSrc(`asset:${id}`) : path; }, def.source) : loadCodeComponent(def.source, ReactNS);
  const values = Object.fromEntries(def.props.map((pr) => { const b = node.bind?.[`values.${pr.key}`]; return [pr.key, b ? resolveBinding(b, rt, item, index) : codePropValue(pr, node.props.values as Record<string, unknown>)]; }));
  return (
    <div {...a} className={k("code-comp")}>
      {loaded.ok ? <CodeBoundary key={`${rt.editing ? "e" : "p"}:${def.source}`} name={def.name}>{createElement(loaded.Component as never, values)}</CodeBoundary> : <CodeError name={def.name} error={loaded.error} line={loaded.line} />}
    </div>
  );
}

/** One copy of its layers per item of a list variable. Actions inside get the row (item + index). */
function Repeater({ node }: { node: Node }) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const index = useContext(IndexCtx);
  const { a, k } = useNodeKit(node);
  const b = node.bind?.source;
  const raw = b ? resolveBinding(b, rt, item, index) : undefined;
  const list = Array.isArray(raw) ? raw : [];
  const limit = Math.max(0, Math.round(Number(node.props.limit ?? 0)));
  const rows = limit ? list.slice(0, limit) : list;
  const kids = node.children ?? [];
  const cls = k("l-stack l-repeat");
  const stat = !rt.editing ? isStaticMarkup() : undefined;
  if (stat?.native && item === null && kids.length && loopable(kids, rt.project.components)) return <NativeLoop node={node} a={a} cls={cls} rows={rows} kids={kids} empty={str(node.props.emptyText)} emptyCls="l-repeat__empty" />;
  // v1.2d: the plain HTML site redraws lists over variables when they change (wren.js clones the row template).
  if (stat && !stat.native && item === null && kids.length && b && /^(state\.|=)/.test(b) && loopable(kids, rt.project.components)) {
    // Every row is drawn (pages read without JavaScript); an empty list keeps one hidden row as the template.
    stat.ids.add(node.id);
    const empty = str(node.props.emptyText);
    return (
      <LoopCtx.Provider value={true}>
        <div {...a} data-each={node.id} className={cls}>
          {(rows.length ? rows : [{}]).map((it, i) => createElement("wren-row", { key: i, ...(rows.length ? {} : { hidden: true }) }, <RepeatRow item={it} index={i} kids={kids} />))}
          {empty ? createElement("wren-empty", rows.length ? { hidden: true } : null, <p className="l-repeat__empty">{empty}</p>) : null}
        </div>
      </LoopCtx.Provider>
    );
  }
  if (!kids.length) return <div {...a} className={cls}><Empty label={b ? "Drop layers in here: they repeat for every item" : "Pick a list in the inspector"} /></div>;
  if (!rows.length) return <div {...a} className={cls}>{rt.editing && <RepeatRow item={{}} index={0} kids={kids} />}{str(node.props.emptyText) && <p className="l-repeat__empty">{str(node.props.emptyText)}</p>}</div>;
  return <div {...a} className={cls}>{rows.map((it, i) => <RepeatRow key={i} item={it} index={i} kids={kids} />)}</div>;
}

function RepeatRow({ item, index, kids }: { item: unknown; index: number; kids: Node[] }) {
  const rt = useRt();
  const scoped = useMemo<RuntimeCtx>(() => ({ ...rt, run: (id, ev, at) => rt.run(id, ev, at ?? { item, index }) }), [rt, item, index]);
  return (
    <Ctx.Provider value={scoped}>
      <ItemCtx.Provider value={item as Record<string, unknown>}>
        <IndexCtx.Provider value={index}>{kids.map((c) => <RenderNode key={c.id} node={c} />)}</IndexCtx.Provider>
      </ItemCtx.Provider>
    </Ctx.Provider>
  );
}

function CollectionList({ node }: { node: Node }) {
  const rt = useRt();
  const outer = useContext(ItemCtx);
  const { a, k } = useNodeKit(node);
  const p = node.props;
  const col = rt.project.data.collections.find((c) => c.id === p.collection);
  const rows = queryRows(prepRows(rt, col), listQueryOf(node));
  const kids = node.children ?? [];
  const tpl = (row: Record<string, unknown>, key: string) => <ItemCtx.Provider key={key} value={row}>{kids.map((c) => <RenderNode key={c.id} node={c} />)}</ItemCtx.Provider>;
  // v2.5b plain HTML site: a list on a live Wren Database collection is drawn with its starting records (readable
  // without JavaScript), then wren.js swaps in the database's records and redraws after every write.
  const live = !rt.editing ? isStaticMarkup() : undefined;
  if (live && !live.native && outer === null && kids.length && isLive(col) && dbTarget(rt.project) && !(Number(p.perPage) > 0 || p.search === true) && loopable(kids, rt.project.components)) {
    live.ids.add(node.id);
    (live.rows ??= {})[node.id] = rows;
    const empty = str(p.emptyText);
    return (
      <LoopCtx.Provider value={true}>
        <div {...a} data-each={node.id} className={k("l-collection")}>
          {(rows.length ? rows : [{}]).map((row, i) => createElement("wren-row", { key: i, ...(rows.length ? {} : { hidden: true }) }, tpl(row as Record<string, unknown>, String(i))))}
          {empty ? createElement("wren-empty", rows.length ? { hidden: true } : null, <p className="l-collection__empty">{empty}</p>) : null}
        </div>
      </LoopCtx.Provider>
    );
  }
  if (!kids.length) return <div {...a} className={k("l-collection")}><Empty label={col ? `Drop a card in here: it repeats for every ${col.name.replace(/s$/, "").toLowerCase()}` : "Pick a collection in the inspector"} /></div>;
  if (!rows.length) return <div {...a} className={k("l-collection")}>{rt.editing && tpl({}, "tpl")}<p className="l-collection__empty">{str(p.emptyText)}</p></div>;
  const perPage = Math.max(0, Math.round(Number(p.perPage ?? 0)));
  const stat = !rt.editing ? isStaticMarkup() : undefined;
  if (stat?.native && outer === null && !(perPage > 0 || p.search === true) && loopable(kids, rt.project.components)) return <NativeLoop node={node} a={a} cls={k("l-collection")} rows={rows} kids={kids} empty={str(p.emptyText)} emptyCls="l-collection__empty" />;
  if (perPage > 0 || p.search === true) {
    const fields = p.searchField ? [String(p.searchField)] : (col?.fields ?? []).filter((f) => f.type === "text" || f.type === "longText").map((f) => f.key);
    return (
      <div {...a} className={k("l-collection")}>
        <Paged items={rows} perPage={perPage} paging={p.paging === "more" ? "more" : "pages"} search={p.search === true ? fields : undefined} placeholder={str(p.searchPlaceholder) || "Search…"} empty={<p className="l-collection__empty">{str(p.emptyText)}</p>}>
          {(row) => tpl(row, row.id)}
        </Paged>
      </div>
    );
  }
  return <div {...a} className={k("l-collection")}>{rows.map((row) => tpl(row, row.id))}</div>;
}

/** v1.1t: a list the framework loops over itself: one row as the template (first row's values), its rows on the side. */
function NativeLoop({ node, a, cls, rows, kids, empty, emptyCls }: { node: Node; a: Record<string, any>; cls?: string; rows: unknown[]; kids: Node[]; empty: string; emptyCls: string }) {
  const stat = isStaticMarkup()!;
  stat.ids.add(node.id);
  (stat.rows ??= {})[node.id] = rows;
  const probe = (rows[0] ?? {}) as Record<string, unknown>;
  return (
    <div {...a} data-each={node.id} className={cls}>
      {createElement("wren-row", null, node.type === "layout.repeat" ? <RepeatRow item={probe} index={0} kids={kids} /> : <ItemCtx.Provider value={probe}>{kids.map((c) => <RenderNode key={c.id} node={c} />)}</ItemCtx.Provider>)}
      {empty ? createElement("wren-empty", null, <p className={emptyCls}>{empty}</p>) : null}
    </div>
  );
}

/** Slot content: the page's layers (editable, page scope) or the master's default children. */
function SlotContent({ slot, fallback }: { slot: SlotFill; fallback: Node[] }) {
  const kids = slot.fill.children ?? [];
  if (!kids.length) return fallback.length ? <>{fallback.map((c) => <RenderNode key={c.id} node={c} />)}</> : <Empty label="Drop layers into this slot" />;
  return (
    <Ctx.Provider value={slot.rt}>
      <ScopeCtx.Provider value={slot.sc}>
        <DepthCtx.Provider value={slot.depth}>{kids.map((c) => <RenderNode key={c.id} node={c} />)}</DepthCtx.Provider>
      </ScopeCtx.Provider>
    </Ctx.Provider>
  );
}

function Empty({ label = "Drop blocks here" }: { label?: string }) {
  const rt = useRt();
  return rt.editing ? <div className="nb-empty">{label}</div> : null;
}

export function RenderNode({ node }: { node: Node }) {
  const rt = useRt();
  const item = useContext(ItemCtx);
  const { user } = useAuth();
  // Plain HTML export: the layer is always in the page, inside <wren-if> (hidden when its rules fail) for wren.js.
  const stat = !rt.editing && node.visibleIf?.length ? isStaticMarkup() : undefined;
  if (stat) {
    stat.ids.add(node.id);
    const pass = checkRules(node.visibleIf, { state: rt.state, item: item ?? {}, field: {}, user: userScope(user), ...(rt.screen ? { screen: rt.screen } : {}) }, node.visibleMatch);
    const runtimeOnly = node.visibleIf!.some((c) => /^(field|user)\./.test(c.source));
    return createElement("wren-if", { "data-wif": node.id, hidden: pass ? undefined : true, ...(stat.native && !runtimeOnly ? { "data-native": "" } : {}) }, <RenderNodeBody node={node} />);
  }
  if (!rt.editing && node.visibleIf?.length) return <When rules={node.visibleIf} match={node.visibleMatch} state={rt.state} item={item ?? undefined} user={user} screen={rt.screen}><RenderNodeBody node={node} /></When>;
  return <RenderNodeBody node={node} />;
}

/** Form container: steps, validation, spam trap (inert on the canvas, opens the step holding the selection). */
function FormNode({ node, a, cls, children }: { node: Node; a: Record<string, unknown>; cls?: string; children: ReactNode }) {
  const rt = useRt();
  const sel = useContext(SelectionCtx);
  const p = node.props;
  const has = (n: Node, id: string): boolean => n.id === id || (n.children ?? []).some((c) => has(c, id));
  const step = rt.editing && p.multiStep === true && sel ? (node.children ?? []).findIndex((c) => has(c, sel)) : -1;
  return (
    <Form key={rt.editing ? "edit" : "live"} {...a} className={cls} name={str(p.name) || "Form"} multiStep={p.multiStep === true} progress={(p.progress as "bar") ?? "bar"} submitLabel={str(p.submitLabel) || "Send"} submitVariant={str(p.submitVariant) || "primary"}
      nextLabel={str(p.nextLabel) || "Next"} backLabel={str(p.backLabel) || "Back"} successText={str(p.successText) || "Thanks!"} endpoint={rt.editing ? undefined : str(p.endpoint) || undefined} honeypot={p.honeypot !== false}
      inert={rt.editing} step={step >= 0 ? step : undefined}
      onSubmit={async (values) => { rt.submit?.(str(p.name) || "Form", values); await rt.run(p.onSubmit, values); }}>
      {children}
    </Form>
  );
}

function RenderNodeBody({ node }: { node: Node }) {
  const rt = useRt();
  const get = useProp(node);
  const item = useContext(ItemCtx);
  const { user: who } = useAuth();
  const { a, k, slot } = useNodeKit(node);
  if (node.visibleOn && !node.visibleOn.includes("web")) return null;
  const ed = (prop: string) => (node.bind?.[prop] ? {} : dp(rt, prop));
  const p = node.props;
  const kids = slot ? [<SlotContent key="slot" slot={slot} fallback={node.children ?? []} />] : (node.children ?? []).map((c) => <RenderNode key={c.id} node={c} />);
  // Scroll scene (Preview): children stay pinned while the section scrolls by.
  const body = kids.length ? (!rt.editing && effectsUnion(node).scene && SCENE_TYPES.has(node.type) ? <div className="nb-pin">{kids}</div> : kids) : <Empty />;
  const split = !rt.editing && SPLIT_TYPES.has(node.type) ? effectsUnion(node).appear?.split : undefined;
  const textOf = () => (split ? <SplitText text={str(get("text"))} by={split} from={effectsUnion(node).appear?.staggerFrom} /> : str(get("text")));

  switch (node.type) {
    case "element.text":
      return <p {...a} {...ed("text")} className={k(`el-text el-text--${str(p.size || "md")}${p.tone && p.tone !== "default" ? ` tone-${p.tone}` : ""}`)}>{textOf()}</p>;
    case "element.heading": {
      const lvl = str(p.level || "2");
      const H = `h${lvl}` as "h1";
      return <H {...a} {...ed("text")} className={k(`el-heading el-h${lvl}`)}>{textOf()}</H>;
    }
    case "element.image": {
      // Per-device pictures: phone → phone image (or tablet), tablet → tablet image.
      const own = node.bind?.src ? "" : rt.device === "phone" ? str(p.srcPhone) || str(p.srcTablet) : rt.device === "tablet" ? str(p.srcTablet) : "";
      return <img {...a} className={k("el-image")} src={own || str(get("src"))} alt={str(p.alt)} draggable={false} />;
    }
    case "html.element":
    case "html.svg":
      return <HtmlNode node={node} />;
    case "layout.repeat":
      return <Repeater node={node} />;
    case "code.component":
      return <CodeNode node={node} />;
    case "element.svg": {
      const label = str(p.title).trim();
      return <span {...a} className={k("el-svg")} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} dangerouslySetInnerHTML={{ __html: svgMarkupFor(p, (v) => String(resolveToken(rt.project.theme, v) ?? v)) }} />;
    }
    case "element.html":
      // Always isolated on the canvas so pasted scripts can't touch the studio. The export honours "In the page".
      return <HtmlEmbed {...a} className={k("el-html")} code={str(p.code)} mode="frame" height={Number(p.height ?? 0) || undefined} />;
    case "element.button": {
      const btn = (off: boolean) => <button {...a} {...ed("label")} type="button" disabled={off || undefined} aria-disabled={off || undefined} className={k(`btn btn--${str(p.variant || "primary")} btn--${str(p.size || "md")}`)} onClick={() => rt.run(p.onClick)}>{str(get("label"))}</button>;
      // "Disabled when" rules run in Preview; the canvas keeps the button clickable for editing.
      return !rt.editing && node.disabledIf?.length ? <Check rules={node.disabledIf} match={node.disabledMatch} state={rt.state} item={item ?? undefined} user={who} screen={rt.screen}>{btn}</Check> : btn(false);
    }
    case "element.gallery":
      return <Gallery {...a} className={k("")} images={get("images")} columns={Number(p.columns ?? 3)} gap={Number(p.gap ?? 12)} aspect={str(p.aspect || "square")} lightbox={!rt.editing && p.lightbox !== false} />;
    case "element.localeSwitcher": {
      const locs = localesOf(rt.project);
      if (locs.length < 2) return rt.editing ? <div {...a} className={k("nb-placeholder")}>Language switcher: add languages in Settings → Languages</div> : null;
      const cur = rt.locale || locs[0]!.code;
      const label = (l: { code: string; name: string }) => (p.codes ? l.code.toUpperCase() : l.name);
      if (p.variant === "inline") {
        return <nav {...a} className={k("locale-switch")} aria-label="Language">{locs.map((l) => <a key={l.code} href={`#${l.code}`} lang={l.code} aria-current={l.code === cur ? "true" : undefined} onClick={(e) => { e.preventDefault(); if (!rt.editing) rt.setLocale?.(l.code); }}>{label(l)}</a>)}</nav>;
      }
      return <select {...a} className={k("locale-select")} aria-label="Language" value={cur} onChange={(e) => { if (!rt.editing) rt.setLocale?.(e.target.value); }}>{locs.map((l) => <option key={l.code} value={l.code} lang={l.code}>{label(l)}</option>)}</select>;
    }
    case "element.link":
      return p.href
        ? <a {...a} {...dp(rt, "label")} className={k("el-link")} href={str(p.href)} onClick={(e) => rt.editing && e.preventDefault()} target="_blank" rel="noreferrer">{str(p.label)}</a>
        : <span {...a} {...dp(rt, "label")} className={k("")} style={{ display: "inline-flex" }}><RLink to={str(p.to || "/")} className="el-link">{str(p.label)}</RLink></span>;
    case "element.input":
    case "element.textarea":
      return <TextField {...a} className={k("")} name={str(p.name) || "field"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required}
        type={node.type === "element.input" ? str(p.inputType) || "text" : "text"} rows={node.type === "element.textarea" ? Number(p.rows ?? 4) : undefined} placeholder={str(get("placeholder")) || undefined}
        minLength={Number(p.minLength ?? 0) || undefined} maxLength={Number(p.maxLength ?? 0) || undefined} pattern={str(p.pattern) || undefined} />;
    case "element.select":
      return <SelectField {...a} className={k("")} name={str(p.name) || "choice"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} options={lines(p.options)} placeholder={str(p.placeholder) || "Select…"} />;
    case "element.checkbox":
      return <CheckboxField {...a} className={k("")} name={str(p.name) || "agree"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} checked={!!p.checked} />;
    case "element.radioGroup":
      return <RadioField {...a} className={k("")} name={str(p.name) || "choice"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} options={lines(p.options)} layout={p.layout === "row" ? "row" : "column"} />;
    case "element.toggle":
      return <ToggleField {...a} className={k("")} name={str(p.name) || "toggle"} label={str(get("label"))} help={str(p.help) || undefined} checked={!!p.checked} />;
    case "element.slider":
      return <SliderField {...a} className={k("")} name={str(p.name) || "value"} label={str(get("label"))} help={str(p.help) || undefined} min={Number(p.min ?? 0)} max={Number(p.max ?? 100)} step={Number(p.step ?? 1)} value={Number(p.value ?? 50)} unit={str(p.unit)} />;
    case "element.ratingInput":
      return <RatingField {...a} className={k("")} name={str(p.name) || "rating"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} max={Number(p.max ?? 5)} />;
    case "element.fileUpload":
      return <FileField {...a} className={k("")} name={str(p.name) || "files"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} accept={str(p.accept) || undefined} multiple={p.multiple !== false} maxMb={Number(p.maxMb ?? 10)} />;
    case "element.signature":
      return <SignatureField {...a} className={k("")} name={str(p.name) || "signature"} label={str(get("label"))} help={str(p.help) || undefined} errorText={str(p.errorText) || undefined} required={!!p.required} height={Number(p.height ?? 160)} />;
    case "layout.form":
      return <FormNode node={node} a={a} cls={k("")}>{body}</FormNode>;
    case "block.signIn":
      return <SignInPanel {...a} className={k("")} title={str(p.title)} subtitle={str(p.subtitle)} signUpTitle={str(p.signUpTitle) || "Create your account"} start={p.start === "signUp" ? "signUp" : "signIn"} showSignUp={p.showSignUp !== false} terms={str(p.terms)} layout={p.layout === "plain" ? "plain" : "card"} />;
    case "block.account":
      return <AccountPanel {...a} className={k("")} title={str(p.title) || "Your account"} showRole={p.showRole !== false} allowName={p.allowName !== false} allowPassword={p.allowPassword !== false} allowDelete={p.allowDelete === true} />;
    case "block.resetPassword":
      return <ResetPanel {...a} className={k("")} title={str(p.title) || "Reset your password"} text={str(p.text)} />;
    case "element.userMenu":
      return <UserMenu {...a} className={k("")} signInLabel={str(p.signInLabel) || "Sign in"} showName={p.showName === true} accountRoute={str(p.accountRoute) || "/account"} />;
    case "layout.modal":
      return <Modal {...a} className={k("")} open={rt.ui.modals.includes(node.id)} onClose={() => rt.closeModal(node.id)} dismissable={p.dismissable !== false} width={Number(p.width ?? 520)} label={str(p.name) || "Modal"} inline={rt.editing}>{body}</Modal>;
    case "element.divider":
      return <hr {...a} className={k("el-divider")} />;
    case "element.spacer":
      return <div {...a} aria-hidden className={k(rt.editing ? "nb-spacer" : "")} style={{ height: Number(p.size ?? 32) }} />;
    case "element.badge":
      return <span {...a} {...ed("text")} className={k("el-badge")}>{textOf()}</span>;
    case "element.lottie":
      return <LottiePlayer {...a} className={k("")} src={str(p.src)} play={(str(p.play) || "inView") as "auto"} loop={p.loop !== false} speed={Number(p.speed ?? 1) || 1} height={Number(p.height ?? 280) || 280} label={str(p.label) || undefined} />;
    case "element.rive":
      return <RivePlayer {...a} className={k("")} src={str(p.src)} stateMachine={str(p.stateMachine) || undefined} artboard={str(p.artboard) || undefined} fit={(str(p.fit) || "contain") as "contain"} height={Number(p.height ?? 320) || 320} label={str(p.label) || undefined} />;
    case "element.video":
      return p.src ? <video {...a} className={k("el-video")} src={str(p.src)} poster={str(p.poster) || undefined} controls={p.controls !== false} />
        : <div {...a} className={k("nb-placeholder")}>Video: add a URL in the inspector</div>;
    case "layout.section":
      return <section {...a} id={str(p.anchor) || undefined} className={k("l-section")}>{body}</section>;
    case "layout.container":
    case "layout.stack":
    case "layout.card": {
      const to = str(get("to"));
      const cls = k(`l-${node.type.split(".")[1]}`);
      if (to) return <a {...a} href={fillRoute(to, item)} {...(item && to.includes(":") && isStaticMarkup()?.native ? { "data-route": to } : {})} className={cls} onClick={(e) => { e.preventDefault(); if (!rt.editing) rt.go(fillRoute(to, item)); }}>{body}</a>;
      return <div {...a} className={cls}>{body}</div>;
    }

    // ---------- v0.6 library ----------
    case "element.icon":
      return <SvgIcon {...a} name={str(p.icon || "sparkles")} size={Number(p.size ?? 28)} stroke={Number(p.stroke ?? 2)} className={k([p.tone && p.tone !== "default" ? `tone-${p.tone}` : "", p.badge ? "el-icon--badge" : ""].filter(Boolean).join(" "))} />;
    case "element.list": {
      const style = str(p.style || "check");
      const icon = style === "check" ? "check" : style === "icon" ? str(p.icon || "sparkles") : "";
      const T = style === "number" ? "ol" : "ul";
      return <T {...a} className={k(`el-list el-list--${style}${p.iconColor && p.iconColor !== "primary" ? ` el-list--ic-${p.iconColor}` : ""}`)}>{lines(get("items")).map((x, i) => <li key={i}>{icon ? <><SvgIcon name={icon} size={18} stroke={2.4} className="el-list__icon" /><span>{x}</span></> : x}</li>)}</T>;
    }
    case "element.socialLinks": {
      const items = ((p.items as { network?: string; url?: string }[]) ?? []).filter((x) => x.url);
      return (
        <div {...a} className={k(`el-social el-social--${str(p.shape || "circle")}`)}>
          {items.map((it, i) => <a key={i} href={str(it.url)} target="_blank" rel="noreferrer" aria-label={SOCIAL_LABEL[str(it.network)] ?? str(it.network)} onClick={(e) => rt.editing && e.preventDefault()}><SvgIcon name={str(it.network || "globe")} size={Number(p.size ?? 20)} /></a>)}
          {!items.length && rt.editing && <span className="nb-placeholder">Add links in the inspector</span>}
        </div>
      );
    }
    case "element.richText":
      return <Markdown {...a} source={str(get("source"))} className={k("")} />;
    case "element.quote":
      return (
        <figure {...a} className={k("el-quote")}>
          <blockquote {...ed("text")}>{textOf()}</blockquote>
          {!!p.author && <figcaption><strong {...dp(rt, "author")}>{str(p.author)}</strong>{!!p.role && <span {...dp(rt, "role")}>{str(p.role)}</span>}</figcaption>}
        </figure>
      );
    case "element.avatar": {
      const size = Number(p.size ?? 56);
      const src = str(get("src"));
      const name = str(get("name"));
      return (
        <div {...a} className={k("el-avatar")}>
          {src ? <img className="el-avatar__img" src={src} alt={name} width={size} height={size} draggable={false} /> : <span className="el-avatar__img el-avatar__initials" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>{initials(name)}</span>}
          {!!p.showName && <span className="el-avatar__meta"><strong {...ed("name")}>{name}</strong>{!!p.caption && <span {...dp(rt, "caption")}>{str(p.caption)}</span>}</span>}
        </div>
      );
    }
    case "element.rating": {
      const max = Math.min(10, Math.max(1, Math.round(Number(p.max ?? 5))));
      const v = Math.min(max, Math.max(0, Number(p.value ?? 5)));
      const stars = "★".repeat(max);
      return (
        <div {...a} className={k("el-rating")} aria-label={`${v} out of ${max} stars`}>
          <span className="el-rating__stars" aria-hidden="true"><span className="el-rating__base">{stars}</span><span className="el-rating__fill" style={{ width: `${+(v / max * 100).toFixed(2)}%` }}>{stars}</span></span>
          {!!p.label && <span className="el-rating__label" {...dp(rt, "label")}>{str(p.label)}</span>}
        </div>
      );
    }
    case "element.progress": {
      const v = Math.min(100, Math.max(0, Number(p.value ?? 0)));
      return (
        <div {...a} className={k("el-progress")}>
          <div className="el-progress__head"><span {...dp(rt, "label")}>{str(p.label)}</span>{p.showValue !== false && <span>{v}%</span>}</div>
          <div className="el-progress__track"><div className="el-progress__bar" style={{ width: `${v}%` }} /></div>
        </div>
      );
    }
    case "element.table": {
      const rows = tableRows(p.rows);
      const head = p.header !== false && rows.length ? rows.shift()! : null;
      return (
        <div {...a} className={k(`el-table${p.striped !== false ? " el-table--striped" : ""}`)}>
          <table>
            {head && <thead><tr>{head.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>}
            <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
    case "element.code": {
      const code = str(p.code);
      return (
        <div {...a} className={k("el-code")}>
          <div className="el-code__bar"><span>{str(p.language)}</span>{p.copy !== false && <button type="button" onClick={() => { if (!rt.editing) void navigator.clipboard?.writeText(code); }}>Copy</button>}</div>
          <pre><code>{code}</code></pre>
        </div>
      );
    }
    case "element.embed": {
      const src = embedUrl(str(p.url));
      if (!src) return <div {...a} className={k("nb-placeholder")}>Embed: paste a YouTube, Vimeo, Spotify, Loom, Figma or CodePen link</div>;
      return (
        <div {...a} className={k(`el-embed el-embed--${ASPECT_CLASS[str(p.aspect || "16:9")] ?? "r169"}`)}>
          <iframe src={src} title={str(p.title || "Embedded content")} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          {rt.editing && <span className="nb-embed-tag">{embedKind(str(p.url))}</span>}
        </div>
      );
    }
    case "element.map": {
      if (mapBuiltIn(rt.project, node)) {
        const c = mapCentre(node);
        return <div {...a} className={k("el-map")}><MapView {...(c ?? {})} zoom={Number(p.zoom ?? 14)} style={(str(p.style) || "streets") as "streets"} pins={mapPins(rt.project, node)} scrollZoom={!!p.scrollZoom} static={rt.editing} title={`Map: ${str(p.address)}`} />{rt.editing && <span className="nb-embed-tag">Map · {str(p.address)}</span>}</div>;
      }
      return <div {...a} className={k("el-map")}><iframe src={mapUrl(str(p.address), Number(p.zoom ?? 14))} title={`Map: ${str(p.address)}`} loading="lazy" />{rt.editing && <span className="nb-embed-tag">Map · {str(p.address)}</span>}</div>;
    }
    case "element.audio":
      return (
        <figure {...a} className={k("el-audio")}>
          {!!p.title && <figcaption {...dp(rt, "title")}>{str(p.title)}</figcaption>}
          {p.src ? <audio controls preload="none" src={str(p.src)} /> : rt.editing ? <div className="nb-placeholder">Add an audio URL in the inspector</div> : null}
        </figure>
      );
    case "element.counter":
      return <Counter {...a} to={Number(get("to") ?? 0)} from={Number(p.from ?? 0)} duration={Number(p.duration ?? 1600)} decimals={Number(p.decimals ?? 0)} prefix={str(p.prefix)} suffix={str(p.suffix)} animate={!rt.editing} className={k(`el-counter--${str(p.size || "xxl")}`)} />;
    case "element.typewriter": {
      const lvl = str(p.level || "2");
      return <Typewriter {...a} key={rt.editing ? "e" : "p"} words={lines(get("words"))} prefix={str(p.prefix)} suffix={str(p.suffix)} speed={Number(p.speed ?? 70)} as={lvl === "text" ? "p" : (`h${lvl}` as "h2")} animate={!rt.editing} className={k(lvl === "text" ? "el-text el-text--xl" : `el-heading el-h${lvl}`)} />;
    }
    case "element.countdown":
      return <Countdown {...a} to={str(p.to)} labels={p.labels !== false} doneText={str(p.doneText)} className={k("")} />;
    case "layout.ticker": {
      const c = `l-ticker l-ticker--${p.direction === "right" ? "right" : "left"}${p.fade !== false ? " l-ticker--fade" : ""}${p.pauseOnHover !== false ? " l-ticker--pause" : ""}${rt.editing ? " l-ticker--static" : ""}`;
      return <div {...a} className={k(c)}><div className="l-ticker__track"><div className="l-ticker__group">{body}</div>{!rt.editing && kids.length > 0 && <div className="l-ticker__group" aria-hidden="true">{kids}</div>}</div></div>;
    }
    case "layout.accordion":
      return (
        <details {...a} className={k("l-accordion")} open={rt.editing || !!p.open || undefined}>
          <summary className="l-accordion__title" onClick={(e) => rt.editing && e.preventDefault()}><span {...ed("title")}>{str(get("title"))}</span><span className="l-accordion__icon" aria-hidden="true" /></summary>
          <div className="l-accordion__body">{body}</div>
        </details>
      );
    case "layout.tabs":
      return <TabsNode node={node} a={a} cls={k("")}>{kids.length ? kids : <Empty label="Drop a stack in here for each tab" />}</TabsNode>;
    case "layout.carousel":
      return <Carousel {...a} perView={Number(p.perView ?? 1)} gap={Number(p.gap ?? 16)} autoplay={rt.editing ? 0 : Number(p.autoplay ?? 0)} arrows={p.arrows !== false} dots={p.dots !== false} className={k("")}>{kids.length ? kids : <Empty label="Drop slides in here" />}</Carousel>;
    case "layout.collectionList":
      return <CollectionList node={node} />;
    case "component.instance":
      return <Instance node={node} />;
    case "layout.grid": {
      const cols = Math.min(Math.max(Number(node.style?.columns ?? 3), 1), 6);
      return <div {...a} className={k(`l-grid cols-${cols}`)}>{body}</div>;
    }
    case "block.navbar": {
      const links = (p.links as { label: string; to: string }[]) ?? [];
      return (
        <header {...a} className={k(`b-navbar${p.phoneMenu ? " b-navbar--menu" : ""}`)}>
          <div className="b-navbar__inner">
            <RLink to="/" className="b-navbar__brand">{str(p.brand)}</RLink>
            {!!p.phoneMenu && (
              <details className="b-navbar__menu">
                <summary className="b-navbar__toggle" aria-label="Menu"><span /><span /></summary>
                <nav className="b-navbar__sheet">
                  {links.map((l, i) => <RLink key={i} to={l.to} className="b-navbar__sheet-link">{l.label}</RLink>)}
                  {!!p.showCart && <RLink to={str(p.cartTo || "/cart")} className="b-navbar__sheet-link">Cart ({str(get("cartCount") ?? 0)})</RLink>}
                </nav>
              </details>
            )}
            <nav className="b-navbar__links">
              {links.map((l, i) => <RLink key={i} to={l.to} className="b-navbar__link">{l.label}</RLink>)}
              {!!p.showCart && <RLink to={str(p.cartTo || "/cart")} className="b-navbar__cart">Cart <span className="b-navbar__count">{str(get("cartCount") ?? 0)}</span></RLink>}
              {p.showAccount === true && <span className="b-navbar__account"><UserMenu accountRoute={str(p.accountRoute) || "/account"} /></span>}
            </nav>
          </div>
        </header>
      );
    }
    case "block.hero": {
      const align = str(p.align || "split");
      return (
        <section {...a} className={k(`b-hero b-hero--${align}`)}>
          <div className="b-hero__inner">
            <div className="b-hero__copy">
              {!!p.eyebrow && <span className="b-hero__eyebrow" {...dp(rt, "eyebrow")}>{str(p.eyebrow)}</span>}
              <h1 className="b-hero__title" {...dp(rt, "title")}>{str(p.title)}</h1>
              {!!p.subtitle && <p className="b-hero__subtitle" {...dp(rt, "subtitle")}>{str(p.subtitle)}</p>}
              {!!p.ctaLabel && <button type="button" className="btn btn--primary btn--lg" {...dp(rt, "ctaLabel")} onClick={() => rt.run(p.ctaAction)}>{str(p.ctaLabel)}</button>}
            </div>
            {!!p.image && <img className="b-hero__image" src={str(p.image)} alt="" draggable={false} />}
          </div>
        </section>
      );
    }
    case "block.features": {
      const items = (p.items as { icon?: string; title?: string; text?: string }[]) ?? [];
      return (
        <section {...a} className={k("b-features")}><div className="b-wrap">
          {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
          <div className={`b-features__grid cols-${Number(p.columns ?? 3)}`}>
            {items.map((f, i) => (
              <div key={i} className="b-features__item">{f.icon && <div className="b-features__icon" {...dp(rt, `items.${i}.icon`)}>{f.icon}</div>}<h3 {...dp(rt, `items.${i}.title`)}>{f.title}</h3><p {...dp(rt, `items.${i}.text`)}>{f.text}</p></div>
            ))}
          </div>
        </div></section>
      );
    }
    case "block.productGrid": {
      const items = (get("items") as Record<string, unknown>[]) ?? [];
      const cur = str(p.currency || "$");
      return (
        <section {...a} className={k("b-products")}><div className="b-wrap">
          {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
          {items.length === 0 && rt.editing && <div className="nb-empty">Bind this grid to a collection in the inspector</div>}
          <div className="b-products__grid cols-3">
            {items.map((it, i) => (
              <article key={str(it.id) || i} className="b-products__card">
                {!!it.image && <img className="b-products__img" src={str(it.image)} alt={str(it.name)} draggable={false} />}
                <div className="b-products__body">
                  <h3>{str(it.name ?? it.title)}</h3>
                  {!!it.description && <p>{str(it.description)}</p>}
                  <div className="b-products__row"><strong>{cur}{Number(it.price ?? 0).toFixed(2)}</strong>
                    {!!p.onAdd && <button type="button" className="btn btn--primary btn--sm" onClick={() => rt.run(p.onAdd, it)}>Add to cart</button>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div></section>
      );
    }
    case "block.buyBox": return <BuyBoxView a={a} cls={k("b-buy")} rt={rt} productId={get("product")} showQty={p.showQty !== false} label={str(p.label || "Add to cart")} onAdded={p.onAdded} />;
    case "block.cart": {
      const items = (get("items") as Record<string, unknown>[]) ?? [];
      const cur = str(p.currency || "$");
      const lines = new Map<string, { item: Record<string, unknown>; qty: number }>();
      for (const it of items) { const k = str(it.id ?? it.name); const l = lines.get(k); if (l) l.qty++; else lines.set(k, { item: it, qty: 1 }); }
      const total = items.reduce((s, it) => s + Number(it.price ?? 0), 0);
      return (
        <section {...a} className={k("b-cart")}><div className="b-wrap b-cart__wrap">
          {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
          {items.length === 0 ? <p className="b-cart__empty">{str(p.emptyText || "Your cart is empty.")}</p> : (
            <>
              <ul className="b-cart__lines">{[...lines.entries()].map(([k, { item, qty }]) => (
                <li key={k} className="b-cart__line"><span>{str(item.name ?? "Item")} <em>x{qty}</em></span><strong>{cur}{(Number(item.price ?? 0) * qty).toFixed(2)}</strong></li>
              ))}</ul>
              <div className="b-cart__total"><span>Total</span><strong>{cur}{total.toFixed(2)}</strong></div>
              <div className="b-cart__actions">
                {!!p.onClear && <button type="button" className="btn btn--outline" onClick={() => rt.run(p.onClear)}>Clear</button>}
                {!!p.onCheckout && <button type="button" className="btn btn--primary" onClick={() => rt.run(p.onCheckout, items)}>Checkout</button>}
              </div>
            </>
          )}
        </div></section>
      );
    }
    case "block.pricing": {
      const plans = (p.plans as { name?: string; price?: string; period?: string; features?: string; highlighted?: boolean }[]) ?? [];
      return (
        <section {...a} className={k("b-pricing")}><div className="b-wrap">
          {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
          <div className={`b-pricing__grid cols-${Math.min(Math.max(plans.length, 1), 4)}`}>
            {plans.map((pl, i) => (
              <div key={i} className={`b-pricing__plan${pl.highlighted ? " is-highlighted" : ""}`}>
                <h3 {...dp(rt, `plans.${i}.name`)}>{pl.name}</h3><div className="b-pricing__price"><span className="b-pricing__amt" {...dp(rt, `plans.${i}.price`)}>{pl.price}</span><span>{pl.period}</span></div>
                <ul>{(pl.features ?? "").split("\n").filter(Boolean).map((f) => <li key={f}>{f}</li>)}</ul>
                <button type="button" className={`btn ${pl.highlighted ? "btn--primary" : "btn--outline"}`} onClick={() => rt.run(p.onSelect, pl)}>Choose {pl.name}</button>
              </div>
            ))}
          </div>
        </div></section>
      );
    }
    case "block.testimonials": {
      const items = (p.items as { quote?: string; name?: string; role?: string }[]) ?? [];
      return (
        <section {...a} className={k("b-testimonials")}><div className="b-wrap">
          {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
          <div className="b-testimonials__grid cols-3">{items.map((t, i) => (
            <figure key={i} className="b-testimonials__item"><blockquote>"<span {...dp(rt, `items.${i}.quote`)}>{t.quote}</span>"</blockquote><figcaption><strong {...dp(rt, `items.${i}.name`)}>{t.name}</strong>{t.role && <span {...dp(rt, `items.${i}.role`)}>{t.role}</span>}</figcaption></figure>
          ))}</div>
        </div></section>
      );
    }
    case "block.faq": return <Faq node={node} />;
    case "block.cta":
      return (
        <section {...a} className={k("b-cta")}><div className="b-wrap b-cta__inner">
          <div><h2 {...dp(rt, "title")}>{str(p.title)}</h2>{!!p.text && <p {...dp(rt, "text")}>{str(p.text)}</p>}</div>
          {!!p.buttonLabel && <button type="button" className="btn btn--light btn--lg" {...dp(rt, "buttonLabel")} onClick={() => rt.run(p.onClick)}>{str(p.buttonLabel)}</button>}
        </div></section>
      );
    case "block.contactForm": return <ContactForm node={node} />;
    case "block.footer": {
      const links = (p.links as { label: string; to: string }[]) ?? [];
      return (
        <footer {...a} className={k("b-footer")}>
          <div className="b-wrap b-footer__inner">
            <div><strong className="b-footer__brand" {...dp(rt, "brand")}>{str(p.brand)}</strong>{!!p.text && <p {...dp(rt, "text")}>{str(p.text)}</p>}</div>
            <nav className="b-footer__links">{links.map((l, i) => <RLink key={i} to={l.to}>{l.label}</RLink>)}</nav>
          </div>
          <div className="b-footer__copy">© {new Date().getFullYear()} {str(p.brand)}</div>
        </footer>
      );
    }
  }
  return rt.editing ? <div {...a} className={k("nb-placeholder")}>{node.type}: no renderer yet</div> : null;
}

function TabsNode({ node, a, cls, children }: { node: Node; a: Record<string, string>; cls?: string; children: ReactNode }) {
  const sel = useContext(SelectionCtx);
  const list = node.children ?? [];
  const active = sel ? list.findIndex((c) => containsId(c, sel)) : -1;
  return <Tabs {...a} labels={lines(node.props.labels)} variant={node.props.variant === "underline" ? "underline" : "pills"} active={active >= 0 ? active : undefined} className={cls}>{children}</Tabs>;
}

const containsId = (n: Node, id: string): boolean => n.id === id || (n.children ?? []).some((c) => containsId(c, id));

/** Same markup as the exported Icon runtime component. */
export function SvgIcon({ name, size = 24, stroke = 2, className, ...rest }: { name: string; size?: number; stroke?: number; className?: string } & Record<string, unknown>) {
  return (
    <span className={["el-icon", className].filter(Boolean).join(" ")} {...rest}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconInner(name) }} />
    </span>
  );
}

function Faq({ node }: { node: Node }) {
  const kit = useNodeKit(node);
  const rt = useRt();
  const [open, setOpen] = useState<number | null>(0);
  const items = (node.props.items as { q?: string; a?: string }[]) ?? [];
  return (
    <section {...kit.a} className={kit.k("b-faq")}><div className="b-wrap b-faq__wrap">
      {!!node.props.title && <h2 className="b-title" {...dp(rt, "title")}>{str(node.props.title)}</h2>}
      {items.map((it, i) => (
        <div key={i} className={`b-faq__item${open === i ? " is-open" : ""}`}>
          <button type="button" className="b-faq__q" onClick={() => setOpen(open === i ? null : i)}><span {...dp(rt, `items.${i}.q`)}>{it.q}</span><span aria-hidden>{open === i ? "-" : "+"}</span></button>
          {(open === i || isStaticMarkup()) && <p className="b-faq__a" hidden={open !== i || undefined} {...dp(rt, `items.${i}.a`)}>{it.a}</p>}
        </div>
      ))}
    </div></section>
  );
}

function ContactForm({ node }: { node: Node }) {
  const kit = useNodeKit(node);
  const rt = useRt();
  const [sent, setSent] = useState(false);
  const p = node.props;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rt.editing) return;
    rt.run(p.onSubmit, Object.fromEntries(new FormData(e.currentTarget).entries()));
    setSent(true);
  };
  return (
    <section {...kit.a} className={kit.k("b-contact")}><div className="b-wrap b-contact__wrap">
      {!!p.title && <h2 className="b-title" {...dp(rt, "title")}>{str(p.title)}</h2>}
      {sent ? <p className="b-contact__ok">{str(p.successText)}</p> : (
        <form className="b-contact__form" onSubmit={submit}>
          <label className="field"><span>Name</span><input name="name" required readOnly={rt.editing} /></label>
          <label className="field"><span>Email</span><input name="email" type="email" required readOnly={rt.editing} /></label>
          <label className="field"><span>Message</span><textarea name="message" rows={5} required readOnly={rt.editing} /></label>
          <button type="submit" className="btn btn--primary" {...dp(rt, "submitLabel")}>{str(p.submitLabel || "Send")}</button>
        </form>
      )}
    </div></section>
  );
}

export interface StepApi {
  getState: () => Record<string, unknown>;
  /** Must update the live state synchronously (later steps read it). */
  setState: (fn: (s: Record<string, unknown>) => Record<string, unknown>) => void;
  initial: Record<string, unknown>;
  types: Record<string, StateType>;
  go: (route: string) => void;
  toast: (m: string) => void;
  openModal: (id: string) => void;
  closeModal: (id?: string) => void;
  setVariant: (instance: string, variant: string) => void;
  /** Canvas document (scroll targets live in the iframe). */
  doc?: Document;
  /** The project (Play animation reads its Motion library). */
  project?: Project;
  /** Preview sign-in (demo backend). */
  auth?: { signInWith(p: ProviderId): Promise<void>; requireSignIn(): void; signOut(): Promise<void>; getUser(): object | null };
  /** Run another action (Run action step). */
  runAction?: (id: string, event: unknown, at?: { item?: unknown; index?: number }) => Promise<void>;
  /** Track event step (Preview logs it; nothing is sent from the builder). */
  track?: (name: string, props: Record<string, unknown>) => void;
}

/** Track events seen in Preview (the Analytics page shows them live; nothing leaves the builder). */
export const previewEvents: { name: string; props: Record<string, unknown>; at: number; ab: Record<string, string> }[] = [];
export const previewEventListeners = new Set<() => void>();

/** Executes visual-logic steps in preview mode. Mirrors the compiler's emitted actions (same formula + rule runtime). */
export async function runSteps(steps: Step[], event: unknown, api: StepApi, at?: { item?: unknown; index?: number }): Promise<void> {
  const scope = () => ({ state: api.getState(), event, item: at?.item, index: at?.index, user: userScope(api.auth?.getUser() ?? null), ab: AB });
  const val = (src: string | undefined, t: string) => asType(tryFormula(String(src || "''"), scope()), t as "string");
  const listOf = (st: Record<string, unknown>, key: string) => (Array.isArray(st[key]) ? (st[key] as unknown[]) : []);
  for (const s of steps) {
    switch (s.kind) {
      case "navigate": api.go(s.to); break;
      case "openUrl": window.open(fill(s.url, scope()), s.newTab ? "_blank" : "_self"); break;
      case "setState": api.setState((st) => ({ ...st, [s.key]: s.formula ? asType(tryFormula(String(s.value ?? ""), scope()), api.types[s.key] ?? "string") : s.value })); break;
      case "toggleState": api.setState((st) => ({ ...st, [s.key]: !st[s.key] })); break;
      case "increment": api.setState((st) => ({ ...st, [s.key]: Number(st[s.key] ?? 0) + (s.by ?? 1) })); break;
      case "appendItem": if (event && typeof event === "object") api.setState((st) => ({ ...st, [s.key]: [...((st[s.key] as unknown[]) ?? []), event] })); break;
      case "clearState": api.setState((st) => ({ ...st, [s.key]: api.initial[s.key] })); break;
      // ---- v0.9b: lists + objects ----
      case "addItem": {
        const sv = api.project?.logic.state.find((v) => v.key === s.key);
        if (!sv || sv.type !== "list") break;
        const added = (sv.item ?? "object") === "object"
          ? Object.fromEntries((sv.fields ?? []).map((f) => [f.key, val(s.fields?.find((x) => x.key === f.key)?.value, f.type)]))
          : val(s.value, sv.item ?? "string");
        api.setState((st) => ({ ...st, [s.key]: s.at === "start" ? [added, ...listOf(st, s.key)] : [...listOf(st, s.key), added] }));
        break;
      }
      case "removeItem": {
        const i = Number(tryFormula(String(s.index || "index"), scope()));
        api.setState((st) => ({ ...st, [s.key]: listOf(st, s.key).filter((_x, j) => j !== i) }));
        break;
      }
      case "updateItem": {
        const sv = api.project?.logic.state.find((v) => v.key === s.key);
        if (!sv || sv.type !== "list") break;
        const i = Number(tryFormula(String(s.index || "index"), scope()));
        const record = (sv.item ?? "object") === "object";
        const t = record ? sv.fields?.find((f) => f.key === s.field)?.type ?? "string" : sv.item ?? "string";
        const v = val(s.value, t);
        api.setState((st) => ({ ...st, [s.key]: listOf(st, s.key).map((x, j) => (j !== i ? x : record && s.field ? { ...(x as object), [s.field]: v } : v)) }));
        break;
      }
      case "element": if (s.target && api.doc) elementOp(s.target, s.op, api.doc); break;
      case "runAction": if (s.action && api.runAction) await api.runAction(s.action, String(s.input ?? "").trim() ? tryFormula(String(s.input), scope()) : event, at); break;
      case "setField": {
        const sv = api.project?.logic.state.find((v) => v.key === s.key);
        if (!sv || !s.field) break;
        const v = val(s.value, sv.fields?.find((f) => f.key === s.field)?.type ?? "string");
        api.setState((st) => ({ ...st, [s.key]: { ...((st[s.key] as object) ?? {}), [s.field]: v } }));
        break;
      }
      case "showToast": api.toast(fill(s.message, scope())); break;
      case "submitForm": break;
      case "if": await runSteps(checkRules(s.rules, scope(), s.match) ? s.then : s.else, event, api, at); break;
      case "wait": await sleep(Number(s.ms) || 0); break;
      case "repeat": {
        const n = Math.min(500, Math.max(0, Math.floor(Number(/^\s*\d+\s*$/.test(String(s.times)) ? s.times : tryFormula(String(s.times), scope())) || 0)));
        for (let i = 0; i < n; i++) await runSteps(s.steps, event, api, at);
        break;
      }
      case "scrollTo": scrollToTarget(s.target, api.doc); break;
      case "copyText": void navigator.clipboard?.writeText(fill(s.text, scope())).catch(() => {}); break;
      // v1.1k device features: the browser's versions in Preview (the apps use the phone's own).
      case "takePhoto": case "getLocation": {
        try {
          if (s.kind === "takePhoto") { const photo = await device.takePhoto(s.source ?? "camera"); if (photo && s.key) api.setState((st) => ({ ...st, [s.key]: photo })); }
          else { const place = await device.getLocation(); if (s.key) api.setState((st) => ({ ...st, [s.key]: place })); }
        } catch (e) {
          if (s.onError?.length) await runSteps(s.onError, event, api, at); else api.toast((e as Error).message);
        }
        break;
      }
      case "haptic": device.haptic(s.style); break;
      case "biometric": await runSteps((await device.biometric(fill(s.reason || "Confirm it's you", scope()))) ? s.then : s.else, event, api, at); break;
      case "sendNotification": {
        const delay = Number(!s.delay?.trim() ? 0 : /^\s*\d+(\.\d+)?\s*$/.test(s.delay) ? s.delay : tryFormula(s.delay, scope())) || 0;
        await device.sendNotification(fill(s.title, scope()), fill(s.body ?? "", scope()), delay).catch((e: Error) => api.toast(e.message));
        break;
      }
      case "share": {
        const r = await device.share({ ...(s.title ? { title: fill(s.title, scope()) } : {}), ...(s.text ? { text: fill(s.text, scope()) } : {}), ...(s.url ? { url: fill(s.url, scope()) } : {}) });
        if (r === "copied") api.toast("Link copied");
        break;
      }
      // Push in Preview: the browser's own permission prompt; nothing is registered or sent from here.
      case "enablePush": {
        const ok = typeof Notification !== "undefined" ? await Notification.requestPermission().catch(() => "denied" as NotificationPermission) : "denied";
        if (ok !== "granted") {
          if (s.onError?.length) await runSteps(s.onError, event, api, at); else api.toast("Notifications are blocked for this site. Allow them in the browser's site settings.");
          return;
        }
        api.toast("Push is on (Preview doesn't send real pushes)");
        break;
      }
      case "disablePush": break;
      case "openModal": if (s.modal) api.openModal(s.modal); break;
      case "closeModal": api.closeModal(s.modal); break;
      case "setVariant": api.setVariant(s.instance, s.variant); break;
      case "emitEvent": (event as { emit?: (name: string) => void } | undefined)?.emit?.(s.event); break;
      case "playAnimation": {
        if (!api.doc || !s.target) break;
        const anim = api.project && s.mode !== "stop" ? animationById(api.project, s.animation) : undefined;
        await playAnimation(s.target, anim ? playableAnimation(anim, (v) => colorValue(v)) : undefined, s.mode ?? "play", api.doc);
        break;
      }
      case "signIn":
        if (api.auth) { if (s.provider) await api.auth.signInWith(s.provider); else api.auth.requireSignIn(); }
        break;
      case "signOut":
        if (api.auth) await api.auth.signOut();
        break;
      case "track": {
        if (!s.event.trim()) break;
        const props = Object.fromEntries((s.props ?? []).filter((x) => x.key.trim() && x.value.trim()).map((x) => [x.key.trim(), tryFormula(x.value, scope())]));
        if (api.track) api.track(s.event.trim(), props);
        else { previewEvents.unshift({ name: s.event.trim(), props, at: Date.now(), ab: { ...AB } }); previewEvents.splice(50); previewEventListeners.forEach((f) => f()); }
        break;
      }
      case "addToCart": case "updateCart": case "clearCart": case "applyCoupon": case "setShipping": case "checkout": case "loadOrders":
        await runShopStep(s, api, scope, (steps) => runSteps(steps, event, api, at));
        break;
      case "dbLoad": case "dbAdd": case "dbUpdate": case "dbDelete":
        try {
          // Preview reads + writes as the owner (the published app checks each person's rules on the server).
          if (!api.project) throw new Error("No project");
          const v = (src: string | undefined) => (String(src ?? "").trim() ? tryFormula(String(src), scope()) : undefined);
          const data = () => Object.fromEntries((("fields" in s ? s.fields : []) ?? []).filter((x) => x.key).map((x) => [x.key, v(x.value) ?? null]));
          const o: DbOp = s.kind === "dbLoad"
            ? { op: "load", collection: s.collection, query: { where: Object.fromEntries((s.where ?? []).filter((w) => w.field).map((w) => [w.field, String(v(w.value) ?? "")])), q: String(v(s.search) ?? ""), sort: s.sort ?? "", ...(s.dir ? { dir: s.dir } : {}), limit: s.limit ?? 100 } }
            : s.kind === "dbAdd" ? { op: "add", collection: s.collection, data: data() }
            : s.kind === "dbUpdate" ? { op: "update", collection: s.collection, id: String(v(s.id) ?? ""), data: data() }
            : { op: "delete", collection: s.collection, id: String(v(s.id) ?? "") };
          const out = await previewDb(api.project, o);
          if ((s.kind === "dbLoad" || s.kind === "dbAdd") && s.key) { const key = s.key; api.setState((st) => ({ ...st, [key]: out })); }
        } catch (e) {
          if (s.onError?.length) await runSteps(s.onError, event, api, at);
          else api.toast((e as Error).message || "Something went wrong. Please try again.");
        }
        break;
      case "runFlow":
        try {
          // Preview runs the backend workflow right here (the published app runs it on its server).
          if (!api.project || !s.flow) throw new Error("Pick a workflow");
          const input = s.input?.trim() ? tryFormula(s.input, scope()) : event ?? null;
          const r = await testFlow(api.project, s.flow, input);
          if (!r.ok) throw new Error(r.error ?? String(r.status));
          const maps = (s.map ?? []).filter((m) => m.key);
          if (maps.length) api.setState((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(m.path.trim() ? pick(r.body, m.path) : r.body, api.types[m.key] ?? "string"); return o; });
        } catch {
          if (s.onError?.length) await runSteps(s.onError, event, api, at);
          else api.toast("Something went wrong. Please try again.");
        }
        break;
      case "mcpTool":
        try {
          if (!api.project || !s.connection || !s.tool) throw new Error("Pick an MCP tool");
          const inputs = Object.fromEntries((s.args ?? []).filter((x) => x.value.trim()).map((x) => [x.key, tryFormula(x.value, scope())]));
          const out = await runMcpTool(api.project, s.connection, s.tool, inputs);
          if (!out.ok) throw new Error("tool error");
          const maps = (s.map ?? []).filter((m) => m.key);
          if (maps.length) api.setState((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(pick(out.value, m.path), api.types[m.key] ?? "string"); return o; });
        } catch {
          if (s.onError?.length) await runSteps(s.onError, event, api, at);
          else api.toast("Something went wrong. Please try again.");
        }
        break;
      case "apiRequest":
        try {
          let res: unknown;
          if (s.connection && api.project) {
            // A saved request: the studio signs it with this device's vault (exported apps use their server).
            const ep = endpointById(connectionById(api.project, s.connection), s.endpoint);
            const inputs = Object.fromEntries((s.inputs ?? []).filter((x) => x.value.trim()).map((x) => [x.key, val(x.value, ep?.params.find((q) => q.key === x.key)?.type ?? "string")]));
            const out = await callSaved(api.project, s.connection, s.endpoint ?? "", inputs);
            if (!out.ok) throw new Error(String(out.status));
            res = out.reply;
          } else {
            const headers = Object.fromEntries((s.headers ?? []).filter((h) => h.key.trim()).map((h) => [h.key, h.value]));
            res = await request(s.method, fill(s.url, scope()), s.body ? fill(s.body, scope()) : undefined, headers);
          }
          const maps = (s.map ?? []).filter((m) => m.key);
          if (maps.length) api.setState((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(pick(res, m.path), api.types[m.key] ?? "string"); return o; });
        } catch {
          if (s.onError?.length) await runSteps(s.onError, event, api, at);
          else api.toast("Something went wrong. Please try again.");
        }
        break;
    }
  }
}


/** Store product options + price + stock + quantity, same markup as the exported BuyBox. */
function BuyBoxView({ a, cls, rt, productId, showQty, label, onAdded }: { a: Record<string, unknown>; cls: string; rt: RuntimeCtx; productId: unknown; showQty: boolean; label: string; onAdded: unknown }) {
  const c = catalogFor(rt.project);
  const prod = c ? productOf(c, productId) ?? (rt.editing ? c.products[0] : undefined) : undefined;
  const [pick, setPick] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  if (!c || !prod) return <section {...a} className={cls}><div className="b-wrap"><p className="b-buy__missing">{c ? "Bind this to a store product (item.id on a product page)." : "Turn the store on to sell this."}</p></div></section>;
  const chosen = Object.fromEntries(prod.options.map((o) => [o.name, pick[o.name] ?? o.values[0] ?? ""]));
  const v = prod.variants.length ? findVariant(prod, chosen) : undefined;
  const price = v?.price ?? prod.price;
  const stock = v ? v.stock : prod.stock;
  const out = stock !== undefined && stock !== null && stock <= 0;
  const add = async () => {
    if (rt.editing) return;
    await rt.run({ steps: [{ kind: "addToCart", product: `'${prod.id}'`, ...(v ? { variant: `'${v.id}'` } : {}), qty: String(qty) }] });
    if (onAdded) await rt.run(onAdded);
  };
  return (
    <section {...a} className={cls}><div className="b-wrap b-buy__wrap">
      <div className="b-buy__price"><strong>{money(price, c.currency)}</strong>{prod.compareAt ? <s>{money(prod.compareAt, c.currency)}</s> : null}{prod.kind === "subscription" ? <span className="b-buy__per">/{prod.interval ?? "month"}</span> : null}</div>
      {prod.options.map((o) => (
        <div key={o.name} className="b-buy__opt" role="radiogroup" aria-label={o.name}>
          <span className="b-buy__label">{o.name}</span>
          <div className="b-buy__chips">{o.values.map((val) => (
            <button key={val} type="button" role="radio" aria-checked={chosen[o.name] === val} className={`b-buy__chip${chosen[o.name] === val ? " is-on" : ""}`} onClick={() => setPick((x) => ({ ...x, [o.name]: val }))}>{val}</button>
          ))}</div>
        </div>
      ))}
      <p className={`b-buy__stock${out ? " is-out" : ""}`}>{out ? "Sold out" : stock !== undefined && stock !== null && stock <= 5 ? `Only ${stock} left` : prod.kind === "digital" ? "Instant download" : "In stock"}</p>
      <div className="b-buy__row">
        {showQty && prod.kind !== "subscription" && <div className="b-buy__qty"><button type="button" aria-label="One less" onClick={() => setQty((n) => Math.max(1, n - 1))}>−</button><span aria-live="polite">{qty}</span><button type="button" aria-label="One more" onClick={() => setQty((n) => Math.min(99, n + 1))}>+</button></div>}
        <button type="button" className="btn btn--primary" disabled={out} onClick={() => void add()}>{prod.kind === "subscription" ? "Subscribe" : label}</button>
      </div>
    </div></section>
  );
}
