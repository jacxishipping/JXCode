import { withNativeCss, withNativeHtml } from "../../core/src/css-native.ts";
import { classStyles, planNativeCode } from "./native-code.ts";
import type { Page, Project, Step } from "../../core/src/types.ts";
import { coreRegistry, type Registry } from "../../core/src/registry.ts";
import { hasErrors, validateProject, type Issue } from "../../core/src/validate.ts";
import { routeParams } from "../../core/src/cms.ts";
import { assetPaths, replaceAssetRefs } from "../../core/src/assets.ts";
import { googleFont, usedFonts } from "../../core/src/fonts.ts";
import { iconInner } from "../../core/src/icons.ts";
import { BRAND } from "../../core/src/brand.ts";
import { CompileError, __shared, compileReact } from "../../compiler-react/src/index.ts";
import { dbTarget } from "../../core/src/database.ts";
import { appScheme } from "../../core/src/commerce.ts";
import { bundleLocales, localeBuilds } from "../../core/src/native-i18n.ts";
import { RUNTIME_SOURCES } from "../../compiler-react/src/runtime-sources.ts";
import { camel, indent, pascal } from "../../compiler-react/src/util.ts";
import { RN_RUNTIME } from "./runtime-sources.ts";
import { rnDevice } from "./device.ts";
import { offlineOf } from "../../core/src/device.ts";
import { autoTopics, pushAsksAtLaunch, pushOn } from "../../core/src/push.ts";
import { ADAPTIVE_PAD, appDisplayName, appIconRef, appOf, buildNumber, bundleIdFor, splashRef, type AppImage } from "../../core/src/app-identity.ts";
import { appNavPlan, withoutSiteNav } from "../../core/src/app-nav.ts";
import { Resolver } from "./style.ts";
import { emitNode, type Ctx } from "./emit.ts";

export interface RnCompileResult {
  files: Record<string, string>;
  /** v1.1l: icon + splash pictures the studio renders at export (app.json already points at them). */
  images: AppImage[];
  issues: Issue[];
  /** What phones show differently (also written to MOBILE.md). */
  notes: { what: string; where: string[] }[];
}

const HEADER = (what: string) => `// ${what}\n// ${BRAND.generated}\n`;
const J = (v: unknown, r?: null, sp?: number) => JSON.stringify(v, r, sp);

/** Files Metro bundles as assets (fonts only as .ttf / .otf). */
const METRO_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|mp4|mov|m4v|webm|mp3|wav|aac|m4a|caf|ttf|otf|json|pdf)$/i;
const WEIGHT_NAME: Record<number, string> = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
const ALWAYS_ICONS = ["check", "chevron-down", "chevron-up", "menu", "x", "link", "globe", "mail", "play", "pause", "music", "twitter", "instagram", "facebook", "linkedin", "youtube", "github"];

/** "/" → app/index.tsx, "/about" → app/about.tsx, "/blog/:slug" → app/blog/[slug].tsx (a folder route gets index.tsx). */
export function routeFile(route: string, all: string[]): string {
  const segs = route.split("/").filter(Boolean).map((s) => (s.startsWith(":") ? `[${s.slice(1)}]` : s.replace(/[^A-Za-z0-9_-]/g, "-")));
  if (!segs.length) return "app/index.tsx";
  const isFolder = all.some((r) => r !== route && r.startsWith(route.replace(/\/$/, "") + "/"));
  return `app/${segs.join("/")}${isFolder ? "/index" : ""}.tsx`;
}

/** Steps the app can't run yet become a friendly message (and get listed in MOBILE.md). */
export function mobileSteps(steps: Step[], note: (what: string) => void): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    switch (s.kind) {
      case "element": case "playAnimation": note("Control-a-layer + Play animation steps"); break;
      case "setVariant": note("Switch-variant steps (components are drawn inline)"); break;
      case "apiRequest": case "mcpTool": case "checkout": out.push({ ...s, ...(s.onError ? { onError: mobileSteps(s.onError, note) } : {}) }); break;
      case "if": case "biometric": out.push({ ...s, then: mobileSteps(s.then, note), else: mobileSteps(s.else, note) }); break;
      case "takePhoto": case "getLocation": case "enablePush": out.push({ ...s, ...(s.onError ? { onError: mobileSteps(s.onError, note) } : {}) }); break;
      case "repeat": out.push({ ...s, steps: mobileSteps(s.steps, note) }); break;
      default: out.push(s);
    }
  }
  return out;
}

const rtFile = (name: string) => HEADER(`Runtime (${name.replace(/\.tsx?$/, "")})`) + RN_RUNTIME[name]!;

/** The website's sign-in core (types, demo backend, messages) with Wren Sign-in through the phone's browser. */
function authCoreSource(): string {
  let src = RUNTIME_SOURCES["auth-core.ts"]!;
  const cut = (from: string, to: string, put: string) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`auth-core changed: ${from}`); src = src.slice(0, a) + put + src.slice(b); };
  cut("const rand = ", "/** Human message for a failed call. */", `const rand = (n: number) => Array.from(Crypto.getRandomBytes(n), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256hex = (s: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);
const enc = encodeURIComponent;
/** Query + fragment of a URL as a plain object (no URL polyfill needed). */
export function parseQ(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of url.replace(/^[^?#]*/, "").replace(/^[?#]/, "").split(/[&#?]/)) {
    if (!part) continue;
    const i = part.indexOf("=");
    const k = decodeURIComponent((i < 0 ? part : part.slice(0, i)).replace(/\\+/g, " "));
    out[k] = i < 0 ? "" : decodeURIComponent(part.slice(i + 1).replace(/\\+/g, " "));
  }
  return out;
}
/**
 * Wren Sign-in on phones: Wren Connect opens in the system browser and hands the result back through the app's own
 * scheme. The identity is issued for the website (it runs the app's server functions); the raw nonce never leaves the phone.
 */
export async function brokerSignIn(connectUrl: string, provider: ProviderId): Promise<BrokerResult> {
  const base = connectUrl.replace(/\\/+$/, "");
  const origin = /^https?:\\/\\/[^/]+/.exec(API_URL)?.[0];
  if (!origin) throw new Error("Sign-in needs the website's address: publish the site, then export again.");
  const nonce = rand(24), state = rand(16);
  const start = \`\${base}/signin/start?provider=\${enc(provider)}&state=\${state}&nonce=\${await sha256hex(nonce)}&origin=\${enc(origin)}&app=\${enc(APP_SCHEME)}\`;
  const r = await WebBrowser.openAuthSessionAsync(start, \`\${APP_SCHEME}://wren-signin\`);
  if (r.type !== "success") throw new Error("Sign-in was cancelled.");
  const q = parseQ(r.url);
  if (q.state !== state) throw new Error("That sign-in doesn't belong to this app. Try again.");
  if (q.error) throw new Error(q.error === "not_configured" ? "This sign-in isn't switched on yet." : q.error);
  return { provider, identity: q.identity ?? "", nonce, user: { email: q.email ?? "", ...(q.name ? { name: q.name } : {}), ...(q.picture ? { picture: q.picture } : {}) }, ...(q.id_token ? { id_token: q.id_token } : {}) };
}

`);
  cut("export const absoluteUrl = ", "// ---------------- demo backend", `export const absoluteUrl = (_route: string) => \`\${APP_SCHEME}://auth\`;

let nextPath: string | null = null;
/** Remember where to go after signing in. */
export function rememberNext(path: string | null) { nextPath = path; }
export function takeNext(): string | null { const v = nextPath; nextPath = null; return v; }

`);
  src = src.replace("storage?: Storage | null;", "storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void } | null;");
  return HEADER("Sign-in core (shared with the website)") + `import * as Crypto from "expo-crypto";\nimport * as WebBrowser from "expo-web-browser";\nimport { API_URL, APP_SCHEME } from "../api";\n` + src;
}

/** The website's store engine (same prices, coupons, tax + shipping), with checkout in the phone's browser. */
function commerceSource(razorpay = false): string {
  let src = RUNTIME_SOURCES["commerce.ts"]!;
  const body = /body: JSON\.stringify\(\{ provider, lines: linesOf\(cart\)[^\n]*?origin: location\.origin \}\)/.exec(src)?.[0] ?? "body: JSON.stringify({ provider, lines: linesOf(cart), email: email || undefined })";
  src = src.replace(/export async function sha256Hex[\s\S]*?\n}\n/, "export async function sha256Hex(s: string): Promise<string> {\n  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);\n}\n");
  const a = src.indexOf("declare global"), b = src.indexOf("// ---------------- A signed-in buyer");
  const checkout = `export interface CheckoutStart { url?: string; razorpay?: { key: string; order?: string; subscription?: string; amount: number; currency: string; name: string; email?: string }; error?: string }

/**
 * Pay on the phone: the website's server reprices the cart and creates the payment, the payment page opens in the
 * phone's browser, and the website's thank-you page hands the buyer back to the app (\${APP_SCHEME}://checkout).
 */
export async function startCheckout(provider: Provider | undefined, cart: unknown, order: unknown, email?: string, base = API_URL): Promise<"redirect" | "paid"> {
  if (!base) throw new Error("Payments need the website's address: publish the site, then export again");
  const o = (order && typeof order === "object" ? order : {}) as Row;
  const res = await fetch(\`\${base}/api/checkout\`, { method: "POST", headers: { "Content-Type": "application/json" }, ${body.replace("origin: location.origin", "app: APP_SCHEME")} });
  const reply = (await res.json().catch(() => ({}))) as CheckoutStart;
  if (!res.ok || reply.error) throw new Error(reply.error ?? \`Checkout failed (\${res.status})\`);
  if (reply.razorpay) {
    ${razorpay ? `// Razorpay's own checkout sheet (native SDK), then the website's server checks the signature.
    const z = reply.razorpay;
    let pay: Record<string, string>;
    try {
      pay = await RazorpayCheckout.open({ key: z.key, ...(z.subscription ? { subscription_id: z.subscription } : { order_id: z.order, amount: z.amount, currency: z.currency }), name: z.name, ...(z.email ? { prefill: { email: z.email } } : {}) });
    } catch (e) {
      const d = e as { description?: string; error?: { description?: string } };
      throw new Error(d?.error?.description || d?.description || "Payment cancelled");
    }
    const v = await fetch(\`\${base}/api/checkout/verify\`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "razorpay", ...pay }) });
    if (v.ok) return "paid";
    throw new Error("We couldn't confirm the payment. If you were charged, contact us.");` : `throw new Error("Razorpay isn't switched on for this store");`}
  }
  if (!reply.url) throw new Error("Checkout isn't set up");
  const r = await WebBrowser.openAuthSessionAsync(reply.url, \`\${APP_SCHEME}://checkout\`);
  if (r.type !== "success") throw new Error("Payment cancelled");
  const result = /[?&]result=([a-z]+)/.exec(r.url)?.[1];
  if (result === "paid") return "paid";
  throw new Error("We couldn't confirm the payment. If you were charged, contact us.");
}

/** On phones the payment is confirmed when the browser hands back (see startCheckout). */
export async function finishReturn(_base = "", _app = ""): Promise<"paid" | "none" | "failed"> {
  return "none";
}

`;
  src = src.slice(0, a) + checkout + src.slice(b);
  return HEADER("Store engine (same pricing as the website) + checkout in the browser") + `import * as Crypto from "expo-crypto";\nimport * as WebBrowser from "expo-web-browser";\n${razorpay ? `import RazorpayCheckout from "react-native-razorpay";\n` : ""}import { API_URL, APP_SCHEME } from "../api";\n` + src;
}

/** The web formula runtime, minus the DOM parts, plus phone triggers + style formulas. */
function logicSource(): string {
  let src = RUNTIME_SOURCES["logic.tsx"]!;
  src = src.slice(0, src.indexOf("// ---------------- triggers ----------------"));
  src = src.replace(/^(import [^\n]*\n)+/, "").replace(/export function scrollToTarget[\s\S]*?\n}\n/, "");
  return `${HEADER("Formulas, rules + action helpers (same engine as the website)")}import { useEffect, useRef, type ReactNode } from "react";
import { useFormValues } from "./forms";
export { scrollToTarget } from "./ui";
${src}
// ---------------- triggers ----------------

/** "load", "timer" and "change" triggers (phones have no page-scroll trigger: one runs on open instead). */
export interface TriggerDef { kind: "load" | "timer" | "scroll" | "change"; run: () => void; ms?: number; repeat?: boolean; value?: unknown }

export function useTriggers(list: TriggerDef[]) {
  const ref = useRef(list);
  ref.current = list;
  useEffect(() => {
    const stops: (() => void)[] = [];
    ref.current.forEach((t, i) => {
      const fire = () => ref.current[i]?.run();
      if (t.kind === "change") return;
      if (t.kind === "load" || t.kind === "scroll") fire();
      else {
        const ms = Math.max(50, t.ms ?? 1000);
        if (t.repeat) { const h = setInterval(fire, ms); stops.push(() => clearInterval(h)); }
        else { const h = setTimeout(fire, ms); stops.push(() => clearTimeout(h)); }
      }
    });
    return () => stops.forEach((s) => s());
  }, []);
  const seen = useRef(new Map<number, string>());
  const watched = list.map((t) => (t.kind === "change" ? JSON.stringify(t.value ?? null) : "")).join("");
  useEffect(() => {
    ref.current.forEach((t, i) => {
      if (t.kind !== "change") return;
      const now = JSON.stringify(t.value ?? null);
      const before = seen.current.get(i);
      seen.current.set(i, now);
      if (before !== undefined && before !== now) t.run();
    });
  }, [watched]);
}

// ---------------- formulas on styles ----------------

/** Style values from formulas, e.g. { opacity: "item.done ? 0.4 : 1" }, as a React Native style. */
export function dynStyle(spec: Record<string, string> | undefined, scope: Scope): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const transform: Record<string, unknown>[] = [];
  for (const [prop, src] of Object.entries(spec ?? {})) {
    if (!String(src ?? "").trim()) continue;
    let v: unknown;
    try { v = formula(String(src), scope); } catch { continue; }
    if (v === undefined || v === null || v === "" || (typeof v === "number" && !Number.isFinite(v))) continue;
    const n = typeof v === "number" ? v : Number.parseFloat(String(v));
    switch (prop) {
      case "background": out.backgroundColor = text(v); break;
      case "color": case "borderColor": case "boxShadow": case "filter": out[prop] = text(v); break;
      case "opacity": case "width": case "height": case "fontSize": case "borderRadius": case "gap": if (Number.isFinite(n)) out[prop] = n; break;
      case "fontWeight": out.fontWeight = text(v); break;
      case "display": out.display = text(v) === "none" ? "none" : "flex"; break;
      case "rotate": transform.push({ rotate: typeof v === "number" ? \`\${v}deg\` : text(v) }); break;
      case "scale": if (Number.isFinite(n)) transform.push({ scale: n }); break;
      case "translateX": if (Number.isFinite(n)) transform.push({ translateX: n }); break;
      case "translateY": if (Number.isFinite(n)) transform.push({ translateY: n }); break;
      case "textDecoration": out.textDecorationLine = text(v); break;
    }
  }
  if (transform.length) out.transform = transform;
  return out;
}

/** Control-a-layer steps are web-only. */
export function elementOp(_target: string, _op: string): void { /* no-op on phones */ }
`;
}

function storeSource(p: Project, stateTsType: (s: Project["logic"]["state"][number]) => string): string {
  const persisted = p.logic.state.filter((s) => s.persist === "local");
  const key = (p.name || "app").replace(/[^A-Za-z0-9_-]/g, "").toLowerCase() || "app";
  return `${HEADER("App state store")}import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
${persisted.length ? `import AsyncStorage from "@react-native-async-storage/async-storage";\n` : ""}import { toast as showToast } from "./ui";

export type AppState = {
${p.logic.state.map((s) => `  ${s.key}: ${stateTsType(s)};`).join("\n")}
};

export const initialState: AppState = {
${p.logic.state.map((s) => `  ${s.key}: ${J(s.initial)},`).join("\n")}
};
${persisted.length ? `
/** Variables remembered on this device between launches. */
const REMEMBER: (keyof AppState)[] = ${J(persisted.map((s) => s.key))};
const storageKey = (k: string) => \`${key}:\${k}\`;
` : ""}
/** Open modals + component variants switched by actions. */
export interface UiState {
  modals: string[];
  variants: Record<string, string>;
}

interface StoreValue {
  state: AppState;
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
  const ref = useRef<AppState>(initialState);
  const [state, setState] = useState<AppState>(initialState);
  const [ui, setUi] = useState<UiState>({ modals: [], variants: {} });
  const update = useCallback((fn: (s: AppState) => AppState) => {
    ref.current = fn(ref.current);
    setState(ref.current);${persisted.length ? `
    for (const k of REMEMBER) void AsyncStorage.setItem(storageKey(String(k)), JSON.stringify(ref.current[k])).catch(() => undefined);` : ""}
  }, []);${persisted.length ? `
  useEffect(() => {
    void AsyncStorage.multiGet(REMEMBER.map((k) => storageKey(String(k)))).then((pairs) => {
      const next = { ...ref.current } as Record<string, unknown>;
      pairs.forEach(([, raw], i) => { if (raw !== null) { try { next[String(REMEMBER[i])] = JSON.parse(raw); } catch { /* keep */ } } });
      ref.current = next as AppState;
      setState(ref.current);
    }).catch(() => undefined);
  }, []);` : `
  useEffect(() => undefined, []);`}
  const getState = useCallback(() => ref.current, []);
  const toast = useCallback((message: string) => showToast(message), []);
  const openModal = useCallback((id: string) => setUi((u) => ({ ...u, modals: [...u.modals.filter((m) => m !== id), id] })), []);
  const closeModal = useCallback((id?: string) => setUi((u) => ({ ...u, modals: id ? u.modals.filter((m) => m !== id) : u.modals.slice(0, -1) })), []);
  const setVariant = useCallback((instance: string, variant: string) => setUi((u) => ({ ...u, variants: { ...u.variants, [instance]: variant } })), []);
  return <StoreContext.Provider value={{ state, getState, update, toast, ui, openModal, closeModal, setVariant }}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error("useStore must be used inside <StoreProvider>");
  return v;
}
`;
}

interface Fonts { keys: Map<string, string>; faces: Record<string, Record<number, string>>; imports: string[]; files: string[]; packages: string[] }

function fontsOf(p: Project, paths: Record<string, string>, note: (w: string) => void): Fonts {
  const keys = new Map<string, string>(), faces: Fonts["faces"] = {}, imports: string[] = [], files: string[] = [], packages: string[] = [];
  for (const f of usedFonts(p)) {
    const id = f.family.replace(/[^A-Za-z0-9]/g, "");
    if (f.source === "google") {
      const g = googleFont(f.family)!;
      const want = [400, 500, 600, 700, 800, 900].map((w) => g.weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), g.weights[0]!));
      const ws = [...new Set(want)].sort((a, b) => a - b);
      const names = ws.map((w) => `${id}_${w}${WEIGHT_NAME[w]}`);
      faces[f.family] = Object.fromEntries(ws.map((w, i) => [w, names[i]!]));
      const pkg = `@expo-google-fonts/${g.family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      imports.push(`import { ${names.join(", ")} } from "${pkg}";`);
      files.push(...names.map((n) => `  ${n},`));
      packages.push(pkg);
      keys.set(f.family, f.family);
    } else if (f.source === "custom") {
      for (const cf of (p.fonts ?? []).filter((x) => x.family === f.family)) {
        const path = paths[cf.asset];
        if (!path || !/\.(ttf|otf)$/i.test(path)) { note(`Uploaded ${f.family} font (phones need .ttf or .otf)`); continue; }
        const name = `${id}_${cf.weight}${cf.style === "italic" ? "Italic" : ""}`;
        if (cf.style !== "italic") (faces[f.family] ??= {})[cf.weight] = name;
        files.push(`  ${name}: require(${J(`..${path}`)}),`);
        keys.set(f.family, f.family);
      }
    }
  }
  const body = p.theme.typography.fontFamily.split(",")[0]!.trim().replace(/^['"]|['"]$/g, "");
  const head = p.theme.typography.headingFamily.split(",")[0]!.trim().replace(/^['"]|['"]$/g, "");
  if (keys.has(body)) keys.set("@body", body);
  if (keys.has(head)) keys.set("@heading", head);
  return { keys, faces, imports, files, packages };
}

function themeSource(p: Project, fonts: Fonts): string {
  const t = p.theme;
  const colors = { ...t.colors, ...Object.fromEntries((t.swatches ?? []).map((s) => [s.id, s.value])) };
  return `${HEADER(`Theme "${t.name}": colors, type scale, radius, shadows + fonts. Edit tokens in Wren, not here.`)}
export const theme = {
  colors: ${J(colors, null, 2).replace(/\n/g, "\n  ")},
  font: ${J(t.typography.scale)},
  spacing: ${J(t.spacing)},
  radius: ${J(t.radius)},
  shadows: ${J(t.shadows, null, 2).replace(/\n/g, "\n  ")},
  /** Font families (the system font when undefined). */
  fonts: { body: ${J(fonts.keys.get("@body"))} as string | undefined, heading: ${J(fonts.keys.get("@heading") ?? fonts.keys.get("@body"))} as string | undefined },
};

/** Each loaded font file is one weight: family + weight → the file's name. */
const FACES: Record<string, Record<number, string>> = ${J(fonts.faces, null, 2)};

export function face(family?: string, weight?: string | number): string | undefined {
  const f = family ? FACES[family] : undefined;
  if (!f) return undefined;
  const want = weight === "bold" ? 700 : Number(weight ?? 400) || 400;
  const best = Object.keys(f).map(Number).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  return f[best];
}
`;
}

function pageSource(pg: Page, file: string, p: Project, ctx: Ctx, jsx: string, cms: { coll: string; param: string } | null): string {
  const up = "../".repeat(file.split("/").length - 1);
  const name = `${pascal(pg.name)}Screen`;
  const imp: string[] = [`import { useMemo } from "react";`, `import { StyleSheet, View, useWindowDimensions } from "react-native";`];
  if (cms) imp.push(`import { useLocalSearchParams } from "expo-router";`);
  imp.push(`import { ${[...new Set(["Screen", ...ctx.ui])].sort().join(", ")} } from "${up}src/runtime/ui";`);
  if (ctx.blocks.size) imp.push(`import { ${[...ctx.blocks].sort().join(", ")} } from "${up}src/runtime/blocks";`);
  if (ctx.auth.size) imp.push(`import { ${[...ctx.auth].sort().join(", ")} } from "${up}src/runtime/auth";`);
  const usesUser = ctx.auth.has("useAuth");
  if (ctx.shop.size) imp.push(`import { ${[...ctx.shop].sort().join(", ")} } from "${up}src/runtime/shop";`);
  if (ctx.forms.size) imp.push(`import { ${[...ctx.forms].sort().join(", ")} } from "${up}src/runtime/forms";`);
  if (ctx.web.size) imp.push(`import { ${[...ctx.web].sort().join(", ")} } from "${up}src/runtime/web";`);
  for (const n of [...(ctx.code ?? [])].sort()) imp.push(`import Code${n} from "${up}src/code/${n}";`);
  if (ctx.media.has("video")) imp.push(`import { Video } from "${up}src/runtime/video";`);
  if (ctx.media.has("audio")) imp.push(`import { Audio } from "${up}src/runtime/audio";`);
  if (ctx.media.has("lottie")) imp.push(`import { Lottie } from "${up}src/runtime/lottie";`);
  const trg = (pg.triggers ?? []).filter((t) => p.logic.actions.some((a) => a.id === t.action));
  if (trg.length) { ctx.logic.add("useTriggers"); ctx.usesActions = true; }
  if (trg.some((t) => t.kind === "change")) { ctx.logic.add("formula"); ctx.usesState = true; }
  if (ctx.logic.size) imp.push(`import { ${[...ctx.logic].sort().join(", ")} } from "${up}src/runtime/logic";`);
  if (ctx.usesQuery) imp.push(`import { Each, query } from "${up}src/runtime/query";`);
  if (ctx.usesRepeat) imp.push(`import { Repeat } from "${up}src/runtime/repeat";`);
  const storeParts = [...(ctx.usesState ? ["state"] : []), ...[...ctx.store].sort()];
  if (storeParts.length) imp.push(`import { useStore } from "${up}src/runtime/store";`);
  if (ctx.usesActions) imp.push(`import { useActions } from "${up}src/logic/actions";`);
  imp.push(`import { theme } from "${up}src/theme";`);
  for (const c of [...ctx.collections].sort()) imp.push(`import { ${camel(c)} } from "${up}src/data/${camel(c)}";`);
  const liveCols = [...ctx.collections].filter((id) => ctx.p.data.collections.find((c) => c.id === id)?.storage === "wren" && !!dbTarget(ctx.p)?.slugs[id]).sort();
  if (liveCols.length) imp.push(`import { useLive } from "${up}src/runtime/live";`);
  const styles = [...ctx.styles].map(([src, key]) => `    ${key}: ${src},`).join("\n");
  const triggers = trg.length ? `  useTriggers([\n${trg.map((t) => `    { ${[`kind: ${J(t.kind)}`, t.kind === "timer" ? `ms: ${Math.max(50, Number(t.ms) || 1000)}` : "", t.kind === "change" ? `value: formula(${J(String(t.watch ?? "").trim() || "null")}, { state })` : "", t.repeat ? "repeat: true" : "", `run: () => void actions.${t.action}()`].filter(Boolean).join(", ")} },`).join("\n")}\n  ]);` : "";
  const hooks = [
    usesUser && "  const { user } = useAuth();",
    liveCols.length && `  useLive(${J(liveCols)});`,
    "  const { width: w, height: h } = useWindowDimensions();",
    "  // screen.width / screen.height / screen.device in formulas + rules read the phone's real size.",
    "  (globalThis as { __wrenScreen?: { width: number; height: number } }).__wrenScreen = { width: w, height: h };",
    "  const wide = w >= 768;",
    "  const s = useMemo(() => build(w, h, wide), [w, h, wide]);",
    cms && `  const params = useLocalSearchParams<{ ${cms.param}: string }>();\n  const item = ${camel(cms.coll)}.find((r) => String(r.${cms.param} ?? "") === String(params.${cms.param} ?? ""));`,
    storeParts.length && `  const { ${storeParts.join(", ")} } = useStore();`,
    ctx.usesActions && "  const actions = useActions();",
    triggers,
    cms && `  if (!item) return (\n    <Screen title="Not found">\n      <View style={{ padding: 32, gap: 12, alignItems: "center" }}><T role="header" style={TX.h2}>Not found</T><T style={TX.muted}>This page doesn't exist (anymore).</T></View>\n    </Screen>\n  );`,
  ].filter(Boolean).join("\n");
  const root = pg.root.style?.background;
  const bg = typeof root === "string" ? ctx.r.color(root) : undefined;
  return `${HEADER(`Screen: ${pg.name} (${pg.route})${cms ? `, one per ${cms.coll} item` : ""}`)}${imp.join("\n")}

/** Styles for phones and tablets (wide = 768pt and up): built from the page's desktop, tablet + phone styles. */
function build(w: number, h: number, wide: boolean) {
  void w; void h; void wide;
  return StyleSheet.create({
${styles}
  });
}

export default function ${name}() {
${hooks}
  return (
    <Screen title=${J(pg.meta?.title || pg.name)}${bg ? ` bg={${bg}}` : ""}>
${indent(jsx || "{null}", 6)}
    </Screen>
  );
}
`;
}

/** React Native (Expo) app for iOS + Android from a Wren project. Same pages, data, logic and theme as the website. */
export interface RnOptions {
  /** The published website (it runs the app's server functions: saved requests, MCP tools, form emails, checkout). */
  apiUrl?: string;
  /** Android's Firebase file from the connected Firebase project (push on Android without EAS). */
  googleServices?: string;
}

export function compileReactNative(source: Project, registry: Registry = coreRegistry, opts: RnOptions = {}): RnCompileResult {
  // v1.2e: the website's CSS (site stylesheet + inline styles) becomes native style tokens on HTML layers.
  const original = source;
  source = withNativeCss(withNativeHtml(source));
  // v2.6c code components that only need React run natively; the rest stay in a web view.
  const codePlan = planNativeCode(source);
  // App navigation (tabs / side menu): the website's navbar + footer step aside when those take over.
  const nav = appNavPlan(source);
  const input = nav.hideSiteNav ? withoutSiteNav(source) : source;
  const issues = validateProject(input, registry);
  if (hasErrors(issues)) throw new CompileError(issues);
  const paths = assetPaths(input);
  const project = replaceAssetRefs(input, (id) => paths[id]);
  const notes = new Map<string, Set<string>>();
  const note = (what: string, where = "") => { const s = notes.get(what) ?? new Set<string>(); if (where) s.add(where); notes.set(what, s); };
  const fonts = fontsOf(project, paths, (w) => note(w));
  const files: Record<string, string> = {};
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
  const icons = new Set<string>([...ALWAYS_ICONS, ...nav.items.map((i) => i.icon)]);
  const collections = new Set<string>();
  const used = { ui: new Set<string>(), media: new Set<string>(), web: new Set<string>(), forms: false, blocks: false, shop: false, server: false, query: false, repeat: false };
  const routes = project.pages.map((x) => x.route);
  const localeCollections = new Set<string>();

  // Languages: with more than one, each screen is compiled per language into src/screens/<code>/…, and the route
  // file just picks the one for the current language (translated lists, component copies + CMS rows included).
  const builds = localeBuilds(project, registry);
  const multi = builds.length > 1;
  for (const pg of project.pages) {
    const route = routeFile(pg.route, routes);
    for (const lb of builds) {
    const lp = lb.project, lpg = lp.pages.find((x) => x.id === pg.id) ?? pg;
    const file = multi ? `src/screens/${lb.code}/${route.replace(/^app\//, "")}` : route;
    const where = `${pg.name} (${pg.route})`;
    const ctx: Ctx = {
      p: lp, r: new Resolver(project.theme, (w) => note(w, where)), note: (w, n) => note(n ? `${w}: ${n}` : w, where),
      styles: new Map(), ui: new Set(["T", "TX"]), blocks: new Set(), shop: new Set(), auth: new Set(), authOn: !!project.auth?.enabled, forms: new Set(), web: new Set(), code: new Set(), nativeCode: codePlan.native, media: new Set(), logic: new Set(), icons, collections: new Set(), store: new Set(),
      usesActions: false, usesState: false, usesQuery: false, usesRepeat: false, fontKeys: fonts.keys, depth: 0, row: { wide: false, phone: false }, inst: 0,
    };
    const coll = lpg.collection ? lp.data.collections.find((c) => c.id === lpg.collection) : undefined;
    const param = routeParams(pg.route)[0];
    const cms = coll && param ? { coll: coll.id, param } : null;
    if (cms) { ctx.collections.add(cms.coll); ctx.item = { v: "item", collection: cms.coll }; }
    let jsx = emitNode(lpg.root, ctx);
    if (project.auth?.enabled && pg.access) { ctx.auth.add("RequireAuth"); jsx = `<RequireAuth from=${J(pg.route)}${pg.access.roles?.length ? ` roles={${JSON.stringify(pg.access.roles)}}` : ""}>\n${indent(jsx || "{null}", 2)}\n</RequireAuth>`; }
    let src = pageSource(lpg, file, lp, ctx, jsx, cms);
    if (jsx.includes("<LocaleSwitcher")) src = src.replace(/\n\n/, `\nimport { LocaleSwitcher } from "${"../".repeat(file.split("/").length - 1)}src/runtime/i18n";\n\n`);
    // Translated CMS rows live next to the main ones: src/data/<code>/<collection>.ts.
    if (multi && !lb.isDefault) src = src.replace(/(from "(?:\.\.\/)*)src\/data\//g, `$1src/data/${lb.code}/`);
    if (multi && !lb.isDefault) for (const c of ctx.collections) localeCollections.add(`${lb.code}|${c}`);
    files[file] = src;
    ctx.collections.forEach((c) => collections.add(c));
    ctx.ui.forEach((u) => used.ui.add(u)); ctx.media.forEach((m) => used.media.add(m)); ctx.web.forEach((m) => used.web.add(m));
    used.forms ||= ctx.forms.size > 0; used.blocks ||= ctx.blocks.size > 0; used.shop ||= ctx.shop.size > 0; used.server ||= !!ctx.usesServer; used.query ||= ctx.usesQuery; used.repeat ||= ctx.usesRepeat;
    }
    if (multi) {
      const up = "../".repeat(route.split("/").length - 1);
      const name = `${pascal(pg.name)}Screen`;
      const id = (code: string) => `In${code.split(/[^A-Za-z0-9]+/).map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join("")}`;
      files[route] = `${HEADER(`Screen: ${pg.name} (${pg.route}), in the app's current language`)}import { useLocale } from "${up}src/runtime/i18n";
${builds.map((lb) => `import ${id(lb.code)} from "${up}src/screens/${lb.code}/${route.replace(/^app\//, "").replace(/\.tsx$/, "")}";`).join("\n")}

export default function ${name}() {
  const { locale } = useLocale();
${builds.slice(1).map((lb) => `  if (locale === ${J(lb.code)}) return <${id(lb.code)} />;`).join("\n")}
  return <${id(builds[0]!.code)} />;
}
`;
    }
  }
  // Logic: the website's actions, with steps phones can't run yet swapped for a message.
  if (project.logic.actions.length) {
    const mobile: Project = { ...project, logic: { ...project.logic, actions: project.logic.actions.map((a) => ({ ...a, steps: mobileSteps(a.steps, (w) => note(w, `action "${a.name}"`)) })) } };
    let src = __shared.emitActions(mobile).source;
    src = src.replace(/window\.open\(([\s\S]+?), "_(?:blank|self)"\);/g, "openUrl($1);");
    if (src.includes("openUrl(")) src = src.replace(`import { useStore`, `import { openUrl } from "../runtime/ui";\nimport { useStore`);
    if (src.includes("navigator.clipboard")) { src = src.replace(/navigator\.clipboard\?\.writeText\(/g, "Clipboard.setStringAsync("); src = `import * as Clipboard from "expo-clipboard";\n${src}`; }
    if (project.auth?.backend === "supabase") src = src.replace("import.meta.env.VITE_SUPABASE_URL", `(process.env.EXPO_PUBLIC_SUPABASE_URL || ${J(String(project.auth.config.url ?? ""))})`).replace("import.meta.env.VITE_SUPABASE_ANON_KEY", `(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ${J(String(project.auth.config.anonKey ?? ""))})`);
    src = src.replace(/import\.meta\.env\.VITE_(\w+)/g, "process.env.EXPO_PUBLIC_$1");
    files["src/logic/actions.ts"] = src;
  }
  const actionsSrc = files["src/logic/actions.ts"] ?? "";
  // v2.4d Wren Database: live collection lists + steps use the website's client.
  if (actionsSrc.includes("../runtime/db")) files["src/runtime/db.ts"] = HEADER("Runtime (Wren Database)") + RUNTIME_SOURCES["db.ts"]!;
  // v2.1b Run workflow: the website's backend workflows, called on its server (keys never ship in the app).
  if (actionsSrc.includes("../runtime/flows")) files["src/runtime/flows.ts"] = `${HEADER("Runtime (Run workflow: backend workflows on your website's server)")}import { api } from "../api";

/** POST { input } to /api/flows/<path> on the website; throws when it fails (the step's On error runs). */
export async function callFlow(path: string, input?: unknown): Promise<unknown> {
  const r = await fetch(api(\`/api/flows/\${path}\`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: input ?? null }) });
  const text = await r.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* plain text */ }
  if (!r.ok) throw new Error(body && typeof body === "object" && "message" in body ? String((body as { message: unknown }).message) : \`The workflow answered \${r.status}\`);
  return body;
}
`;
  // v1.1k device features: camera, location, haptics, Face ID, notifications, share (only what the actions use).
  const device = rnDevice(project);
  // Offline mode: remembered replies + the form outbox (AsyncStorage), loaded with the app shell.
  const off = offlineOf(project);
  if (off.cache || off.queue) files["src/runtime/offline.ts"] = rtFile("offline.ts");
  if (device) { files["src/runtime/device.ts"] = HEADER("Runtime (device features)") + device.source; for (const n of device.notes) note(n); }
  // v1.1k-3 push: Expo push token (or the raw APNs / FCM token) registered with the website's api/push.
  const push = pushOn(project);
  if (push) {
    files["src/runtime/push.ts"] = rtFile("push.ts");
    files["src/push-config.ts"] = `${HEADER("Push settings (public values only)")}export const PUSH = ${J({ launch: pushAsksAtLaunch(project), topics: autoTopics(project) })};\n`;
    if (opts.googleServices) files["google-services.json"] = opts.googleServices;
    note(opts.googleServices ? "Push: Expo push service; Android's Firebase file (google-services.json) came from your connected Firebase project" : "Push: run `eas init` once so the app gets an Expo push token (EAS sets up the Apple + Google push keys)");
  }

  // Server-backed features run on the website's server functions, so no secret ever ships inside the app.
  const needs = { connect: actionsSrc.includes("../connections"), mcp: actionsSrc.includes("../runtime/mcp"), shop: used.shop || actionsSrc.includes("../runtime/commerce") };
  const scheme = appScheme(project);
  const authDeps: Record<string, string> = {};
  if (off.cache || off.queue) authDeps["@react-native-async-storage/async-storage"] = "2.2.0";
  files["src/api.ts"] = `${HEADER("Where the app's server functions live: your published website")}
/** Set EXPO_PUBLIC_API_URL to override (e.g. a preview address). Empty = server features show an error. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? ${J((opts.apiUrl ?? "").replace(/\/+$/, ""))}).replace(/\\/+$/, "");

/** This app's URL scheme (app.json): checkout in the browser comes back through it. */
export const APP_SCHEME = ${J(scheme)};

export function api(path: string): string {
  if (!API_URL) throw new Error("This needs the website's address: publish the site, then export again (or set EXPO_PUBLIC_API_URL)");
  return \`\${API_URL}\${path}\`;
}
`;
  if (!opts.apiUrl && (used.server || needs.connect || needs.mcp || needs.shop || actionsSrc.includes("../runtime/flows"))) note("Server features need your website's address (publish the site, then export again, or set EXPO_PUBLIC_API_URL)");
  if (needs.connect || needs.mcp || needs.shop) {
    // The website keeps the original CSS (only the phone screens take it as style tokens).
    const web = compileReact(nav.hideSiteNav ? withoutSiteNav(original) : original, registry).files;
    if (needs.connect && web["src/connections.ts"]) {
      files["src/connections.ts"] = web["src/connections.ts"]!;
      files["src/runtime/connect.ts"] = HEADER("Runtime (saved API requests)") + `import { api } from "../api";\n` + RUNTIME_SOURCES["connect.ts"]!.replace(`fetch("/api/connect"`, `fetch(api("/api/connect")`);
    }
    if (needs.mcp) files["src/runtime/mcp.ts"] = HEADER("Runtime (MCP tools)") + `import { api } from "../api";\n` + RUNTIME_SOURCES["mcp.ts"]!.replace(`fetch("/api/mcp-call"`, `fetch(api("/api/mcp-call")`);
    if (needs.shop && web["src/store.ts"]) {
      files["src/store.ts"] = web["src/store.ts"]!;
      const rzp = !!project.store?.payments.includes("razorpay");
      files["src/runtime/commerce.ts"] = commerceSource(rzp);
      if (rzp) authDeps["react-native-razorpay"] = "^2.3.0";
      if (used.shop) files["src/runtime/shop.tsx"] = rtFile("shop.tsx");
      if (rzp) note("Razorpay pays in its own native sheet: it needs a development or store build (not Expo Go)");
    }
  }
  for (const c of project.data.collections) if (collections.has(c.id)) files[`src/data/${camel(c.id)}.ts`] = __shared.emitCollection(c, project);
  for (const key of localeCollections) {
    const [code, cid] = key.split("|") as [string, string];
    const lp = builds.find((b) => b.code === code)!.project;
    const c = lp.data.collections.find((x) => x.id === cid);
    if (c) files[`src/data/${code}/${camel(c.id)}.ts`] = __shared.emitCollection(c, lp).replace(/from "\.\.\//g, 'from "../../');
  }
  if (multi) {
    files["src/locales.ts"] = `${HEADER("The app's languages (the first is the main one)")}export const LOCALES: { code: string; name: string; dir: "ltr" | "rtl" }[] = ${JSON.stringify(bundleLocales(project))};\nexport const LOCALE_KEY = ${J(`${appScheme(project)}:locale`)};\n`;
    files["src/runtime/i18n.tsx"] = rtFile("i18n.tsx");
  }

  // Runtime
  const rt = rtFile;
  for (const f of ["ui.tsx", "forms.tsx", "router.ts", "analytics.ts"]) files[`src/runtime/${f}`] = rt(f);
  if (used.blocks) files["src/runtime/blocks.tsx"] = rt("blocks.tsx");
  const authOn = !!project.auth?.enabled;
  if (authOn) {
    // Members: the same backend as the website (Supabase, Firebase, or demo until one is connected).
    const a = project.auth!;
    const scratch: Record<string, string> = {};
    const be = __shared.emitAuthBackend(project, scratch);
    files["src/auth/backend.ts"] = be.source.replace(/import\.meta\.env\.VITE_(\w+)/g, "process.env.EXPO_PUBLIC_$1").replace('typeof localStorage === "undefined" ? null : localStorage', "null").replace("accounts live in this browser (localStorage)", "accounts live in memory on the phone");
    for (const k of Object.keys(scratch)) if (k.startsWith("src/auth/")) files[k] = HEADER(`${a.backend === "supabase" ? "Supabase" : "Firebase"} sign-in on phones`) + RN_RUNTIME[a.backend === "supabase" ? "auth-supabase.ts" : "auth-firebase.ts"]!;
    files["src/runtime/auth-core.ts"] = authCoreSource();
    files["src/runtime/auth.tsx"] = rt("auth.tsx");
    files["src/auth/settings.ts"] = `${HEADER("Sign-in settings (same as the website)")}import type { AuthSettings } from "../runtime/auth";\n\nexport const AUTH: AuthSettings = ${__shared.authSettingsSource(project)};\n`;
    if (Object.keys(scratch).some((k) => k.startsWith("src/auth/"))) {
      if (a.backend === "supabase") { authDeps["@supabase/supabase-js"] = "^2.45.0"; authDeps["react-native-url-polyfill"] = "^2.0.0"; }
      else authDeps.firebase = "^11.0.0";
      authDeps["@react-native-async-storage/async-storage"] = "2.2.0"; authDeps["expo-web-browser"] = "~15.0.0"; authDeps["expo-crypto"] = "~15.0.0";
      if (a.backend === "firebase" && a.providers.some((x) => x !== "google")) note("Firebase sign-in with providers other than Google (works on the website; phones offer Google + email)");
      if (a.backend === "supabase") note(`Supabase: add ${scheme}://auth to Authentication → URL Configuration → Redirect URLs`);
    }
  } else if (actionsSrc.includes("../runtime/auth")) files["src/runtime/auth.tsx"] = rt("auth-stub.tsx");
  if (used.media.has("video")) files["src/runtime/video.tsx"] = rt("video.tsx");
  if (used.media.has("audio")) files["src/runtime/audio.tsx"] = rt("audio.tsx");
  if (used.media.has("lottie")) files["src/runtime/lottie.tsx"] = rt("lottie.tsx");
  if (used.web.size) files["src/runtime/web.tsx"] = rt("web.tsx");
  if (codePlan.native.size) {
    files["src/dom/dom.tsx"] = rt("dom.tsx");
    files["src/dom/jsx-runtime.ts"] = rt("dom-jsx-runtime.ts");
    files["src/dom/jsx-dev-runtime.ts"] = rt("dom-jsx-dev-runtime.ts");
    files["src/dom/classes.ts"] = `${HEADER("The site stylesheet's class rules, for imported code drawn natively (src/dom)")}export const CLASSES: Record<string, { wide: Record<string, string>; phone: Record<string, string> }> = ${JSON.stringify(classStyles(source), null, 1)};\n`;
    for (const c of codePlan.native.values()) Object.assign(files, c.files);
  }
  files["src/runtime/logic.tsx"] = logicSource();
  files["src/runtime/store.tsx"] = storeSource(project, __shared.stateTsType);
  if (used.query) files["src/runtime/query.tsx"] = __shared.QUERY;
  if (used.repeat) files["src/runtime/repeat.tsx"] = HEADER("Runtime (repeat)") + RUNTIME_SOURCES["repeat.tsx"]!;
  files["src/runtime/icons.ts"] = `${HEADER("Icons used by this app (Lucide, ISC license)")}export const ICONS: Record<string, string> = {\n${[...icons].sort().filter((n) => iconInner(n)).map((n) => `  ${J(n)}: ${J(iconInner(n))},`).join("\n")}\n};\n`;
  files["src/theme.ts"] = themeSource(project, fonts);
  files["src/fonts.ts"] = `${HEADER("Fonts bundled with the app (loaded before the first screen)")}${fonts.imports.join("\n")}${fonts.imports.length ? "\n" : ""}${fonts.files.some((f) => f.includes("require(")) ? "\ndeclare const require: (path: string) => number;\n" : ""}
export const FONT_FILES: Record<string, number> = {
${fonts.files.join("\n")}
};
`;
  const bundled = (project.assets ?? []).map((a) => paths[a.id]).filter((x): x is string => !!x && METRO_EXT.test(x));
  files["src/files.ts"] = `${HEADER("Uploaded files bundled with the app (\"/assets/…\" paths → the bundled copy)")}${bundled.length ? "declare const require: (path: string) => number;\n\n" : ""}export const FILES: Record<string, number> = {\n${bundled.map((x) => `  ${J(x)}: require(${J(`..${x}`)}),`).join("\n")}\n};\n`;

  // App navigation: tabs / side menu / sheets / title bars (src/nav.ts drives the runtime + every Screen).
  const screenName = (route: string) => routeFile(route, routes).replace(/^app\//, "").replace(/\.tsx$/, "");
  const screenOpts: string[] = [];
  for (const [route, how] of Object.entries(nav.present)) screenOpts.push(`        <Stack.Screen name=${J(screenName(route))} options={${how === "sheet" ? `{ presentation: "formSheet", sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true, sheetCornerRadius: 22 }` : `{ presentation: "fullScreenModal" }`}} />`);
  if (nav.style === "drawer" && nav.header) for (const i of nav.items) screenOpts.push(`        <Stack.Screen name=${J(screenName(i.route))} options={{ headerLeft: () => <MenuButton /> }} />`);
  const stackScreens = screenOpts.length ? `\n${screenOpts.join("\n")}\n      ` : "";
  files["src/nav.ts"] = `${HEADER("App navigation: how the app moves between screens")}export interface NavItem { route: string; label: string; icon: string; members: boolean }
export const NAV: { style: "stack" | "tabs" | "drawer"; header: boolean; title: string; items: NavItem[]; present: Record<string, "sheet" | "full"> } = {
  style: ${J(nav.style)},
  header: ${nav.header},
  title: ${J(project.name)},
  items: [${nav.items.map((i) => `\n    { route: ${J(i.route)}, label: ${J(i.label)}, icon: ${J(i.icon)}, members: ${i.members} },`).join("")}${nav.items.length ? "\n  " : ""}],
  present: ${JSON.stringify(nav.present)},
};
`;
  if (nav.style !== "stack") files["src/runtime/nav.tsx"] = rtFile("nav.tsx");
  if (nav.style === "tabs") note(`Tab bar: ${nav.items.map((i) => i.label).join(", ")} (each tab remembers where you were)`);
  if (nav.style === "drawer") note(`Side menu: ${nav.items.map((i) => i.label).join(", ")}`);

  // App shell
  files["app/_layout.tsx"] = `${HEADER("App shell: fonts, state + navigation")}import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { StoreProvider } from "../src/runtime/store";
${off.queue ? `import "../src/runtime/offline";\n` : ""}${push ? `import { usePush } from "../src/runtime/push";\n` : ""}
${multi ? `import { LocaleProvider } from "../src/runtime/i18n";\n` : ""}${authOn ? `import { AuthProvider } from "../src/runtime/auth";\nimport { adapter } from "../src/auth/backend";\nimport { AUTH } from "../src/auth/settings";\n` : ""}import { FONT_FILES } from "../src/fonts";
import { theme } from "../src/theme";
${nav.style !== "stack" ? `import { AppChrome${nav.style === "drawer" && nav.header ? ", MenuButton" : ""} } from "../src/runtime/nav";\n` : ""}${nav.style !== "stack" && authOn ? `import { useAuth } from "../src/runtime/auth";
import type { ReactNode } from "react";

/** Members-only tabs show once you're signed in. */
function SignedInChrome({ children }: { children: ReactNode }) {
  const a = useAuth();
  return <AppChrome signedIn={!!a.user}>{children}</AppChrome>;
}
` : ""}
${push ? (authOn ? `${nav.style !== "stack" ? "" : `import { useAuth } from "../src/runtime/auth";\n`}
/** Push sign-up follows whoever is signed in; tapped notifications open their page. */
function PushBoot() {
  const a = useAuth();
  usePush(async () => (await a.adapter.token?.()) ?? null, a.user?.id ?? null);
  return null;
}
` : `
/** Asks on first open (if set to) and opens tapped notifications. */
function PushBoot() {
  usePush();
  return null;
}
`) : ""}
export default function RootLayout() {
  const [loaded, error] = useFonts(FONT_FILES);
  if (!loaded && !error) return null;
  return (
    <StoreProvider>
${multi ? "    <LocaleProvider>\n" : ""}${authOn ? "      <AuthProvider adapter={adapter} settings={AUTH}>\n" : ""}      <StatusBar style="auto" />${push ? "\n      <PushBoot />" : ""}
      ${nav.style !== "stack" ? (authOn ? "<SignedInChrome>" : "<AppChrome>") : ""}<Stack screenOptions={{ headerShown: ${nav.header ? "true" : "false"}, contentStyle: { backgroundColor: theme.colors.background }${nav.header ? ", headerTintColor: theme.colors.primary, headerStyle: { backgroundColor: theme.colors.surface }, headerTitleStyle: { color: theme.colors.text }, headerShadowVisible: false" : ""} }}>${stackScreens}</Stack>${nav.style !== "stack" ? (authOn ? "</SignedInChrome>" : "</AppChrome>") : ""}
${authOn ? "      </AuthProvider>\n" : ""}${multi ? "    </LocaleProvider>\n" : ""}    </StoreProvider>
  );
}
`;
  if (!files["app/+not-found.tsx"]) files["app/+not-found.tsx"] = `${HEADER("Not found")}import { View } from "react-native";
import { Button, Screen, T, TX, navigate } from "../src/runtime/ui";

export default function NotFoundScreen() {
  return (
    <Screen title="Not found">
      <View style={{ padding: 32, gap: 14, alignItems: "center" }}>
        <T role="header" style={TX.h2}>Page not found</T>
        <T style={TX.muted}>This page doesn't exist (anymore).</T>
        <Button label="Go home" onPress={() => navigate("/")} />
      </View>
    </Screen>
  );
}
`;

  // Packages: only what this app uses (\`npx expo install --fix\` lines versions up with your Expo SDK).
  const deps: Record<string, string> = {
    expo: "~54.0.0", "expo-router": "~6.0.0", "expo-font": "~14.0.0", "expo-status-bar": "~3.0.0", "expo-linking": "~8.0.0", "expo-constants": "~18.0.0", "expo-image": "~3.0.0",
    react: "19.1.0", "react-native": "0.81.4", "react-native-safe-area-context": "~5.6.0", "react-native-screens": "~4.16.0", "react-native-svg": "15.12.1",
  };
  if (used.media.has("video")) deps["expo-video"] = "~3.0.0";
  if (used.media.has("files") || used.forms) deps["expo-document-picker"] = "~14.0.0";
  if (used.media.has("audio")) deps["expo-audio"] = "~1.0.0";
  if (used.media.has("lottie")) deps["lottie-react-native"] = "~7.3.1";
  if (used.web.size) deps["react-native-webview"] = "13.15.0";
  if (project.logic.state.some((s) => s.persist === "local") || multi) deps["@react-native-async-storage/async-storage"] = "2.2.0";
  if (actionsSrc.includes("expo-clipboard")) deps["expo-clipboard"] = "~8.0.0";
  Object.assign(deps, authDeps, device?.deps ?? {});
  if (push) { deps["expo-notifications"] = "~0.32.0"; deps["@react-native-async-storage/async-storage"] = "2.2.0"; }
  if (files["src/runtime/commerce.ts"]) { deps["expo-web-browser"] = "~15.0.0"; deps["expo-crypto"] = "~15.0.0"; }
  for (const pkg of fonts.packages) deps[pkg] = "^0.4.0";
  files["package.json"] = J({ name: slug, version: "1.0.0", private: true, main: "expo-router/entry", scripts: { start: "expo start", android: "expo run:android", ios: "expo run:ios", "build:android": "eas build -p android", "build:ios": "eas build -p ios", typecheck: "tsc --noEmit" }, dependencies: Object.fromEntries(Object.entries(deps).sort()), devDependencies: { "@types/react": "~19.1.0", typescript: "~5.9.2" } }, null, 2) + "\n";
  const bundleId = bundleIdFor(project, "react-native");
  // v1.1l: icon (opaque 1024), Android adaptive layers, splash logo (expo-splash-screen), version + build numbers.
  const ident = appOf(project);
  const hasIcon = !!appIconRef(project), hasSplash = !!splashRef(project);
  const images: AppImage[] = [
    ...(hasIcon ? [{ path: "assets/icon.png", kind: "icon" as const, size: 1024, bg: ident.iconBg, pad: ident.iconPad }, { path: "assets/adaptive-icon.png", kind: "foreground" as const, size: 1024, pad: ADAPTIVE_PAD + ident.iconPad / 2 }] : []),
    ...(hasSplash ? [{ path: "assets/splash-icon.png", kind: "splash" as const, size: 1024, pad: 0 }] : []),
  ];
  files["package.json"] = J({ ...JSON.parse(files["package.json"]!), dependencies: Object.fromEntries(Object.entries({ ...JSON.parse(files["package.json"]!).dependencies, "expo-splash-screen": "~31.0.0" }).sort()) }, null, 2) + "\n";
  const splashPlugin = ["expo-splash-screen", { backgroundColor: ident.splash.background, ...(hasSplash ? { image: "./assets/splash-icon.png", imageWidth: ident.splash.size, resizeMode: "contain" } : {}), ...(ident.splash.dark ? { dark: { backgroundColor: ident.splash.dark, ...(hasSplash ? { image: "./assets/splash-icon.png" } : {}) } } : {}) }];
  files["app.json"] = J({ expo: { name: appDisplayName(project), slug, scheme, version: ident.version, orientation: "default", userInterfaceStyle: "automatic", newArchEnabled: true, ...(hasIcon ? { icon: "./assets/icon.png" } : {}), ios: { supportsTablet: true, bundleIdentifier: bundleId, buildNumber: String(buildNumber(project)) }, android: { package: bundleId.replace(/[^a-zA-Z0-9._]/g, ""), versionCode: buildNumber(project), edgeToEdgeEnabled: true, ...(hasIcon ? { adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: ident.iconBg } } : {}), ...(push && opts.googleServices ? { googleServicesFile: "./google-services.json" } : {}) }, plugins: ["expo-router", "expo-font", ...(used.media.has("video") ? ["expo-video"] : []), ...(used.media.has("audio") ? ["expo-audio"] : []), ...(device?.plugins ?? []), ...(push && !(device?.plugins ?? []).includes("expo-notifications") ? ["expo-notifications"] : []), splashPlugin], experiments: { typedRoutes: false } } }, null, 2) + "\n";
  files["tsconfig.json"] = J({ extends: "expo/tsconfig.base", compilerOptions: { strict: true } }, null, 2) + "\n";
  files["eas.json"] = J({ cli: { appVersionSource: "remote" }, build: { development: { developmentClient: true, distribution: "internal" }, preview: { distribution: "internal", android: { buildType: "apk" } }, production: { autoIncrement: true } }, submit: { production: {} } }, null, 2) + "\n";
  files[".gitignore"] = "node_modules/\n.expo/\ndist/\nios/\nandroid/\n*.log\n.env*.local\n";
  const noteList = [...notes].map(([what, where]) => ({ what, where: [...where].sort() })).sort((a, b) => a.what.localeCompare(b.what));
  files["MOBILE.md"] = `# What's different on phones\n\nWren turns every page, block, style, variable and action into native React Native views. A few things work differently (or come in a later update):\n\n${noteList.length ? noteList.map((n) => `- **${n.what}**${n.where.length ? ` (${n.where.slice(0, 6).join(", ")}${n.where.length > 6 ? `, +${n.where.length - 6} more` : ""})` : ""}`).join("\n") : "- Nothing: everything in this project runs natively."}\n\nStyles: phones get the desktop style plus the tablet and phone overrides; tablets (768pt and wider) get desktop plus tablet.\n`;
  if (Object.entries(files).some(([k, v]) => k.startsWith("app/") && v.includes("src/runtime/live"))) files["src/runtime/live.ts"] = HEADER("Runtime (live Wren Database lists)") + RUNTIME_SOURCES["live.ts"]!;
  if (Object.entries(files).some(([k, v]) => (k.startsWith("src/data/") || k === "src/logic/actions.ts") && v.includes("../runtime/db"))) files["src/runtime/db.ts"] = HEADER("Runtime (Wren Database)") + RUNTIME_SOURCES["db.ts"]!;
  files["README.md"] = `# ${project.name || "App"} (iOS + Android)\n\nA React Native app (Expo SDK 54, expo-router) generated by Wren from the same project as the website.\n\n## Run it\n\n\`\`\`bash\nnpm install\nnpx expo install --fix   # lines package versions up with your Expo SDK\nnpx expo start           # scan the QR code with Expo Go, or press i / a for a simulator\n\`\`\`\n\n## Build for the stores\n\n\`\`\`bash\nnpm install -g eas-cli\neas build -p android --profile preview   # an installable .apk\neas build -p ios                         # needs an Apple developer account\n\`\`\`\n\n## Where things are\n\n- \`app/\`: one screen per page (\`/blog/:slug\` → \`app/blog/[slug].tsx\`)\n- \`src/runtime/\`: the native building blocks (edit freely)\n- \`src/logic/actions.ts\`: actions from the visual logic editor\n- \`src/data/\`: your collections\n- \`src/theme.ts\`: colors, type, radius + shadows\n- \`MOBILE.md\`: what shows differently on phones\n`;
  return { files, issues, notes: noteList, images };
}

/** Where an uploaded file goes in the app ("/assets/hero.jpg" → "assets/hero.jpg"). */
export const appAssetPath = (webPath: string) => webPath.replace(/^\//, "");
