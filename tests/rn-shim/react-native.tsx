// Test-only: a tiny React Native → DOM layer so generated phone apps render in Chromium (not a product runtime).
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";

type Style = Record<string, any>;
const UNITLESS = new Set(["flex", "flexGrow", "flexShrink", "opacity", "zIndex", "fontWeight", "aspectRatio", "lineHeight_"]);
export function flatten(s: any): Style { if (!s) return {}; if (Array.isArray(s)) return Object.assign({}, ...s.map(flatten)); return typeof s === "object" ? s : {}; }
function css(st: Style, text = false): Record<string, any> {
  const o: Record<string, any> = {};
  const px = (v: any) => (typeof v === "number" ? `${v}px` : v);
  for (const [k, v] of Object.entries(st)) {
    if (v === undefined || v === null || v === false) continue;
    switch (k) {
      case "paddingHorizontal": o.paddingLeft = o.paddingRight = px(v); break;
      case "paddingVertical": o.paddingTop = o.paddingBottom = px(v); break;
      case "marginHorizontal": o.marginLeft = o.marginRight = px(v); break;
      case "marginVertical": o.marginTop = o.marginBottom = px(v); break;
      case "flex": if (typeof v === "number") { o.flexGrow = v; o.flexShrink = v > 0 ? 1 : 0; o.flexBasis = v > 0 ? "0%" : "auto"; } break;
      case "transform": o.transform = (v as any[]).map((t) => Object.entries(t).map(([a, b]) => `${a}(${typeof b === "number" && /translate|perspective/.test(a) ? `${b}px` : b})`).join(" ")).join(" "); break;
      case "textDecorationLine": o.textDecoration = v; break;
      case "experimental_backgroundImage": o.backgroundImage = v; break;
      case "borderWidth": o.borderWidth = px(v); if (!st.borderStyle) o.borderStyle = "solid"; break;
      default: o[k] = UNITLESS.has(k) || typeof v !== "number" ? v : px(v);
    }
  }
  if (!text) { o.display ??= "flex"; o.flexDirection ??= "column"; o.position ??= "relative"; o.boxSizing = "border-box"; o.flexShrink ??= 0; o.minWidth ??= 0; }
  return o;
}
const InText = createContext(false);
export const View = ({ style, children, onLayout, accessibilityLabel, accessibilityRole, pointerEvents, ref, onPointerDown, onPointerMove, onPointerUp }: any) => {
  return createElement("div", { ...(onPointerDown ? { onPointerDown, onPointerMove, onPointerUp, onPointerLeave: onPointerUp, style: { touchAction: "none" } } : {}), ...(accessibilityRole === "header" ? { role: "heading" } : {}), ref: (el: HTMLElement | null) => { if (ref) { if (typeof ref === "function") ref(el && wrap(el)); else ref.current = el && wrap(el); } if (el && onLayout) queueMicrotask(() => onLayout({ nativeEvent: { layout: { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } } })); }, style: { ...css(flatten(style)), ...(pointerEvents === "none" ? { pointerEvents: "none" } : {}) }, "aria-label": accessibilityLabel }, children);
};
function wrap(el: HTMLElement) { return { el, measureLayout(rel: any, ok: (x: number, y: number) => void) { const a = el.getBoundingClientRect(), b = (rel.el as HTMLElement).getBoundingClientRect(); ok(a.left - b.left, a.top - b.top); }, scrollTo(o: { y?: number }) { el.scrollTop = o.y ?? 0; } }; }
export const Text = ({ style, children, numberOfLines, onPress, accessibilityRole }: any) => {
  const inside = useContext(InText);
  const st = css(flatten(style), true);
  if (numberOfLines) Object.assign(st, { display: "-webkit-box", WebkitLineClamp: numberOfLines, WebkitBoxOrient: "vertical", overflow: "hidden" });
  return createElement(InText.Provider, { value: true }, createElement("span", { style: { ...(inside ? {} : { display: "block", whiteSpace: "pre-wrap" }), ...st }, onClick: onPress, role: accessibilityRole === "header" ? "heading" : accessibilityRole, "data-rn": "text" }, children));
};
export const Pressable = ({ style, children, onPress, disabled, accessibilityLabel, accessibilityRole, accessibilityState }: any) => createElement("div", { role: accessibilityRole ?? "button", "aria-label": accessibilityLabel, ...(accessibilityState && "selected" in accessibilityState ? { "aria-selected": String(!!accessibilityState.selected) } : {}), "aria-disabled": disabled || undefined, onClick: disabled ? undefined : onPress, style: { ...css(flatten(typeof style === "function" ? style({ pressed: false }) : style)), cursor: "pointer" } }, children);
export const ScrollView = ({ style, contentContainerStyle, children, horizontal, ref, onScroll, onLayout }: any) => createElement("div", { "data-scroll": horizontal ? undefined : "1", onScroll: (e: any) => onScroll?.({ nativeEvent: { contentOffset: { x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop }, layoutMeasurement: { width: e.currentTarget.clientWidth, height: e.currentTarget.clientHeight } } }), ref: (el: HTMLElement | null) => { if (el && onLayout) queueMicrotask(() => onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: el.clientWidth, height: el.clientHeight } } })); if (ref) { const w = el && wrap(el); if (typeof ref === "function") ref(w); else ref.current = w; } }, style: { ...css(flatten(style)), overflow: "auto", ...(horizontal ? { flexDirection: "row" } : {}) } }, createElement("div", { style: { ...css(flatten(contentContainerStyle)), ...(horizontal ? { flexDirection: "row" } : {}) } }, children));
export const TextInput = ({ value, onChangeText, placeholder, multiline, style, accessibilityLabel, secureTextEntry }: any) => createElement(multiline ? "textarea" : "input", { value, placeholder, "aria-label": accessibilityLabel, type: secureTextEntry ? "password" : "text", onChange: (e: any) => onChangeText?.(e.target.value), style: css(flatten(style), true) });
export const Switch = ({ value, onValueChange, accessibilityLabel }: any) => createElement("input", { type: "checkbox", role: "switch", checked: !!value, "aria-label": accessibilityLabel, onChange: (e: any) => onValueChange?.(e.target.checked) });
export const ImageBackground = ({ source, style, children }: any) => createElement("div", { style: { ...css(flatten(style)), backgroundImage: `url(${typeof source === "number" ? "" : source?.uri})`, backgroundSize: "cover" } }, children);
export const Modal = ({ visible, children }: any) => (visible ? createElement("div", { "data-modal": "1", style: { position: "fixed", inset: 0, display: "flex", flexDirection: "column", zIndex: 50 } }, children) : null);
export const StyleSheet = { create: (s: any) => s, flatten, hairlineWidth: 1, absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } };
export function useWindowDimensions() {
  const [d, setD] = useState({ width: window.innerWidth, height: window.innerHeight, scale: 2, fontScale: 1 });
  useEffect(() => { const f = () => setD({ width: window.innerWidth, height: window.innerHeight, scale: 2, fontScale: 1 }); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return d;
}
export const Platform = { OS: "ios", select: (o: any) => o.ios ?? o.default };
export const Linking = { openURL: async (u: string) => { ((window as any).__opened ??= []).push(u); }, getInitialURL: async () => (window as any).__initialUrl ?? null, addEventListener: (_e: string, f: (e: { url: string }) => void) => { (window as any).__openLink = (url: string) => f({ url }); return { remove() {} }; } };
export const ActivityIndicator = () => createElement("div", { "aria-busy": "true" });
export const Alert = { alert: (m: string) => { ((window as any).__alerts ??= []).push(m); } };
export const Easing = { linear: (t: number) => t, cubic: (t: number) => t * t * t, out: (f: (t: number) => number) => (t: number) => 1 - f(1 - t) };
export const AccessibilityInfo = { isReduceMotionEnabled: async () => false };
class AValue { v: number; subs = new Set<() => void>(); constructor(v: number) { this.v = v; } setValue(v: number) { this.v = v; this.subs.forEach((f) => f()); } interpolate(o: { inputRange: number[]; outputRange: number[] }) { const src = this; const d = new AValue(0); const map = () => { const [a, b] = o.inputRange as [number, number]; const [x, y] = o.outputRange as [number, number]; d.setValue(x + ((src.v - a) / (b - a)) * (y - x)); }; map(); src.subs.add(map); return d; } }
const read = (st: any): any => { if (st instanceof AValue) return st.v; if (Array.isArray(st)) return st.map(read); if (st && typeof st === "object") return Object.fromEntries(Object.entries(st).map(([k, x]) => [k, read(x)])); return st; };
const collect = (st: any, out: AValue[] = []): AValue[] => { if (st instanceof AValue) out.push(st); else if (Array.isArray(st)) st.forEach((x) => collect(x, out)); else if (st && typeof st === "object") Object.values(st).forEach((x) => collect(x, out)); return out; };
function AnimatedView(p: any) {
  const [, tick] = useState(0);
  useEffect(() => { const vals = collect(p.style); const f = () => tick((n) => n + 1); vals.forEach((v) => v.subs.add(f)); return () => vals.forEach((v) => v.subs.delete(f)); }, [p.style]);
  return View({ ...p, style: read(flatten(p.style)) });
}
export const Animated = { Value: AValue, timing: (v: AValue, o: { toValue: number; duration: number; delay?: number }) => ({ start() { setTimeout(() => v.setValue(o.toValue), (o.delay ?? 0) + o.duration); }, stop() {} }), loop: () => ({ start() {}, stop() {} }), View: AnimatedView };
export type ReactNodeAlias = ReactNode;

/** Finger drags → pointer events (locationX/Y relative to the view). */
export const PanResponder = {
  create(cfg: any) {
    const ev = (e: any) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { nativeEvent: { locationX: e.clientX - r.left, locationY: e.clientY - r.top } }; };
    let on = false;
    return { panHandlers: {
      onPointerDown: (e: any) => { on = true; cfg.onPanResponderGrant?.(ev(e)); },
      onPointerMove: (e: any) => { if (on) cfg.onPanResponderMove?.(ev(e)); },
      onPointerUp: () => { if (on) { on = false; cfg.onPanResponderRelease?.(); } },
    } };
  },
};

export const Share = { sharedAction: "sharedAction", dismissedAction: "dismissedAction", share: async (c: { message?: string; url?: string; title?: string }) => { ((window as any).__device ??= []).push(`share:${c.message}`); return { action: "sharedAction" }; } };

export const AppState = { currentState: "active", addEventListener: (_ev: string, f: (s: string) => void) => { const h = () => f(document.hidden ? "background" : "active"); document.addEventListener("visibilitychange", h); return { remove: () => document.removeEventListener("visibilitychange", h) }; } };
// v2.6c react-native's own Image (the DOM adapter uses it for imported <img>).
export const Image = Object.assign(({ source, style, accessibilityLabel }: any) => createElement("img", { src: source?.uri, alt: accessibilityLabel, style: css(flatten(style)) }), { getSize: (_u: string, ok: (w: number, h: number) => void) => ok(400, 300) });
