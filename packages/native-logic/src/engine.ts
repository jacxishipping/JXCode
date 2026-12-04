/**
 * Wren's logic engine for the native SwiftUI + Compose apps. The app's UI is native; state, formulas, rules and
 * actions run here, inside the phone's own JavaScript engine (JavaScriptCore on iOS, QuickJS on Android), so the
 * logic behaves exactly like the website's. The host (Swift / Kotlin) supplies navigation, toasts, links, network,
 * timers and storage, and re-renders when `changed` fires.
 */
import { asType, checkRules, fill, pick, tryFormula, userScope, type Scope } from "../../compiler-react/runtime/logic.tsx";
import type { Condition as Rule, Step, StateVar, Action } from "../../core/src/types.ts";
import { createAuth, type AuthBundle, type ProviderId } from "./auth.ts";
import { dbHttp, dbResult, type DbOp, type DbTarget } from "../../compiler-react/runtime/db.ts";
import { queryRows } from "../../core/src/cms.ts";
import type { ListQuery } from "../../core/src/cms.ts";
import { addLine, findVariant, money, normCode, productOf, reprice, setLineQty, type Catalog, type CouponTerms } from "../../compiler-react/runtime/commerce.ts";

export interface Host {
  go(route: string): void;
  back(): void;
  toast(message: string): void;
  openUrl(url: string): void;
  copy(text: string): void;
  /** Network: resolves with the status + body text. */
  fetch(method: string, url: string, headers: string, body: string | null, done: (status: number, text: string) => void): void;
  timer(ms: number, done: () => void): void;
  save(key: string, json: string): void;
  load(key: string): string | null;
  changed(): void;
  modal(id: string, open: boolean): void;
  log(message: string): void;
  /** SHA-256 hex of a text (coupon codes are stored hashed). */
  sha256(text: string): string;
  /** Open a payment page in the system's secure browser; `done` gets the URL it hands back on (or "" if cancelled). */
  checkout(url: string, scheme: string, done: (returnUrl: string) => void): void;
  /** n random bytes as hex (sign-in nonces, PKCE). */
  random(bytes: number): string;
  /** Razorpay's native checkout sheet (only in apps whose store takes Razorpay): done(error, result JSON with razorpay_* ids + signature). */
  razorpay?(optionsJson: string, done: (error: string, resultJson: string) => void): void;
  // ---- v1.1k device features (each optional: hosts without one tell the person instead) ----
  /** Camera or photo library: done(error, file URL); "" + "" = cancelled. */
  camera?(source: string, done: (error: string, url: string) => void): void;
  /** One location fix: done(error, JSON {lat, lng, accuracy}). */
  location?(done: (error: string, json: string) => void): void;
  haptic?(style: string): void;
  /** Face ID / Touch ID / fingerprint or passcode: done(true) when it's them. */
  biometric?(reason: string, done: (ok: boolean) => void): void;
  /** Local notification after delay seconds (0 = now): done(error). */
  notify?(title: string, body: string, delay: number, done: (error: string) => void): void;
  /** Share sheet: done("shared" | "cancelled"). */
  share?(json: string, done: (result: string) => void): void;
  // ---- v1.1k-3 push ----
  /** This device's push token: done(error, JSON {kind: "apns" | "fcm", token, sandbox?}); ask=false never prompts (json "" = not allowed yet). */
  pushToken?(ask: boolean, done: (error: string, json: string) => void): void;
}

export interface Bundle {
  /** Offline mode: remembered GET replies ("connection/endpoint" reads), queued form sends (hosts do the queue). */
  offline?: { cache: boolean; queue: boolean; reads: string[] };
  /** Push notifications: ask on first open?, topics every device joins. */
  push?: { launch: boolean; topics: string[] };
  /** The app's variables (with starting values + types). */
  state: StateVar[];
  actions: Action[];
  /** v2.1b backend workflows the app may call (Run workflow step): workflow id → its /api/flows/<path>. */
  flows?: Record<string, string>;
  /** v2.4d Wren Database: where the live collections are (rules are checked on the server). */
  db?: DbTarget;
  /** v2.4g: collection lists on live collections: list key → collection + its query (loaded when the app opens). */
  liveLists?: Record<string, { collection: string; query: ListQuery }>;
  /** Collections (CMS + static data): rows keyed by collection id. */
  data: Record<string, Record<string, unknown>[]>;
  /** The published website: saved requests with secrets, MCP tools + form emails run on its server. */
  apiUrl: string;
  /** Saved requests that need no secret (called straight from the phone). */
  open: Record<string, { baseUrl: string; endpoints: Record<string, { method: string; path: string; headers?: { key: string; value: string }[]; body?: string }> }>;
  persistKey: string;
  /** The store (when it's on): the browser-safe catalog, where buyers land after paying, the app's URL scheme. */
  store?: { catalog: Catalog; success: string; scheme: string };
  /** Sign-in (when members are on): backend + its public settings, buttons, methods, routes. */
  auth?: AuthBundle;
  /** The app's URL scheme (sign-in + payments hand back through it). */
  scheme?: string;
  /** Languages (when the project has more than one): the first is the default; translated CMS rows per language. */
  i18n?: { locales: { code: string; name: string; dir?: "ltr" | "rtl" }[]; data?: Record<string, Record<string, Record<string, unknown>[]>> };
}

type At = { item?: unknown; index?: number };

export function createEngine(b: Bundle, host: Host) {
  const types: Record<string, string> = Object.fromEntries(b.state.map((v) => [v.key, v.type]));
  const initial: Record<string, unknown> = Object.fromEntries(b.state.map((v) => [v.key, v.initial ?? (v.type === "number" ? 0 : v.type === "boolean" ? false : v.type === "list" ? [] : v.type === "object" ? {} : "")]));
  const kept = b.state.filter((v) => v.persist === "local" || v.persist === "session").map((v) => v.key);
  let state: Record<string, unknown> = { ...initial };
  try { const raw = host.load(b.persistKey); if (raw) { const o = JSON.parse(raw) as Record<string, unknown>; for (const k of kept) if (k in o) state[k] = o[k]; } } catch { /* fresh start */ }
  let user: Record<string, unknown> | null = null;
  const set = (fn: (s: Record<string, unknown>) => Record<string, unknown>) => {
    state = fn(state);
    if (kept.length) host.save(b.persistKey, JSON.stringify(Object.fromEntries(kept.map((k) => [k, state[k]]))));
    host.changed();
  };
  // Members: the shared native sign-in (Supabase / Firebase over HTTPS, Wren Sign-in, demo).
  const auth = b.auth ? createAuth(b.auth, host, { scheme: b.scheme ?? b.store?.scheme ?? "wren", apiUrl: b.apiUrl, key: `${b.persistKey}:auth`, onUser: (u) => { const was = user?.id; user = u as unknown as Record<string, unknown> | null; host.changed(); if (was !== user?.id) { void pushStart(); void loadLive(); } } }) : null;
  if (auth) { user = auth.user() as unknown as Record<string, unknown> | null; void auth.start(); }
  let next: string | null = null;
  const landed = () => { const to = next ?? b.auth?.afterSignIn ?? "/"; next = null; if (to !== ".") host.go(to); };
  // Languages: the saved pick, else the phone's language (initLocale), else the default.
  const locales = b.i18n?.locales ?? [];
  const localeKey = `${b.persistKey}:locale`;
  let locale = locales[0]?.code ?? "";
  let localePicked = false;
  try { const saved = host.load(localeKey); if (saved && locales.some((l) => l.code === saved)) { locale = saved; localePicked = true; } } catch { /* default */ }
  const dataNow = () => b.i18n?.data?.[locale] ?? b.data;
  const scope = (event?: unknown, at?: At, extra?: Scope): Scope => ({ state, ...state, data: dataNow(), locale, event, item: at?.item, index: at?.index, user: userScope(user), ...(extra ?? {}) });
  const sleep = (ms: number) => new Promise<void>((r) => host.timer(Math.max(0, ms), r));
  const http = (method: string, url: string, headers: Record<string, string>, body?: string) => new Promise<{ status: number; text: string }>((r) => host.fetch(method, url, JSON.stringify(headers), body ?? null, (status, text) => r({ status, text })));
  const json = (t: string) => { try { return JSON.parse(t) as unknown; } catch { return t; } };
  const api = (path: string) => { if (!b.apiUrl) throw new Error("This needs the website's address: publish the site, then export again"); return `${b.apiUrl.replace(/\/+$/, "")}${path}`; };

  /** Offline mode: a read's last good reply, kept on the device, stands in when the request fails. */
  async function remembered(s: Extract<Step, { kind: "apiRequest" }>, sc: Scope): Promise<unknown> {
    const o = b.offline;
    const read = s.connection ? !!o?.reads.includes(`${s.connection}/${s.endpoint ?? ""}`) : (s.method || "GET") === "GET";
    if (!o?.cache || !read) return call(s, sc);
    const inputs = Object.fromEntries((s.inputs ?? []).filter((x) => x.value.trim()).map((x) => [x.key, tryFormula(x.value, sc)]));
    const key = `${b.persistKey}:reply:${s.connection ? `${s.connection}/${s.endpoint} ${JSON.stringify(inputs)}` : `GET ${fill(s.url, sc)}`}`;
    try {
      const res = await call(s, sc);
      host.save(key, JSON.stringify({ at: Date.now(), v: res }));
      return res;
    } catch (e) {
      const hit = host.load(key);
      if (hit) { try { return (JSON.parse(hit) as { v: unknown }).v; } catch { /* broken entry */ } }
      throw e;
    }
  }
  async function call(s: Extract<Step, { kind: "apiRequest" }>, sc: Scope): Promise<unknown> {
    if (s.connection) {
      const open = b.open[s.connection];
      const inputs = Object.fromEntries((s.inputs ?? []).filter((x) => x.value.trim()).map((x) => [x.key, tryFormula(x.value, sc)]));
      const ep = open?.endpoints[s.endpoint ?? ""];
      if (open && ep) {
        const sub = (t: string) => t.replace(/\{(\w+)\}/g, (_m, k: string) => encodeURIComponent(String(inputs[k] ?? "")));
        const r = await http(ep.method, open.baseUrl.replace(/\/+$/, "") + sub(ep.path), Object.fromEntries((ep.headers ?? []).map((h) => [h.key, h.value])), ep.body ? ep.body.replace(/\{(\w+)\}/g, (_m, k: string) => JSON.stringify(inputs[k] ?? null)) : undefined);
        if (!r.status || r.status >= 400) throw new Error(r.status ? String(r.status) : "You're offline");
        return json(r.text);
      }
      const r = await http("POST", api("/api/connect"), { "Content-Type": "application/json" }, JSON.stringify({ connection: s.connection, endpoint: s.endpoint, inputs }));
      if (!r.status || r.status >= 400) throw new Error(r.status ? String(r.status) : "You're offline");
      return json(r.text);
    }
    const headers = Object.fromEntries((s.headers ?? []).filter((h) => h.key.trim()).map((h) => [h.key, h.value]));
    if (s.body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
    const r = await http(s.method || "GET", fill(s.url, sc), headers, s.body ? fill(s.body, sc) : undefined);
    if (!r.status || r.status >= 400) throw new Error(r.status ? String(r.status) : "You're offline");
    return json(r.text);
  }

  type Row = Record<string, unknown>;
  type ShopStep = Extract<Step, { kind: "addToCart" | "updateCart" | "clearCart" | "applyCoupon" | "setShipping" | "checkout" }>;
  const put = (r: { cart: Row[]; order: Row }) => set((st) => ({ ...st, cart: r.cart, order: r.order }));
  const orderOf = () => (state.order && typeof state.order === "object" ? state.order : {}) as Row;

  /** Cart, coupons, shipping + checkout: the website's own pricing engine, with payment in the phone's secure browser. */
  async function shop(s: ShopStep, event: unknown, at?: At): Promise<void> {
    const c = b.store?.catalog;
    if (!c) { host.toast("Turn the store on first (Store)"); return; }
    const fx = (src: string | undefined, d?: unknown) => (src?.trim() ? tryFormula(src, scope(event, at)) : d);
    switch (s.kind) {
      case "addToCart": put(addLine(c, state.cart, state.order, fx(s.product), fx(s.variant), fx(s.qty, 1))); return;
      case "updateCart": put(setLineQty(c, state.cart, state.order, fx(s.line, 0), fx(s.qty, 0))); return;
      case "applyCoupon": {
        const k = normCode(String(fx(s.code, "") ?? ""));
        if (!k) { put(reprice(c, state.cart, state.order, { coupon: "", couponTerms: null })); return; }
        const terms = (c.coupons as Record<string, CouponTerms>)[host.sha256(k)];
        if (!terms) { const r = reprice(c, state.cart, state.order, { coupon: "", couponTerms: null }); put({ ...r, order: { ...r.order, message: `${k} isn't a valid code` } }); return; }
        const r = reprice(c, state.cart, state.order, { coupon: k, couponTerms: terms });
        put({ ...r, order: { ...r.order, message: r.order.coupon ? `${k} applied` : r.order.message } });
        return;
      }
      case "setShipping": {
        const patch: Row = {};
        if (s.country?.trim()) patch.country = String(fx(s.country) ?? "").toUpperCase();
        if (s.region?.trim()) patch.region = String(fx(s.region) ?? "");
        if (s.rate?.trim()) patch.shippingRate = String(fx(s.rate) ?? "");
        put(reprice(c, state.cart, state.order, patch));
        return;
      }
      case "clearCart": {
        // On phones the payment is confirmed when the browser hands back (checkout below), so "finish" only tidies up.
        if (s.finish && orderOf().status !== "paid") return;
        const r = reprice(c, [], state.order, { coupon: "", couponTerms: null });
        put(s.finish ? { ...r, order: { ...r.order, status: "paid" } } : r);
        return;
      }
      case "checkout": {
        try {
          if (!b.apiUrl) throw new Error("Payments need the website's address: publish the site, then export again");
          set((st) => ({ ...st, order: { ...orderOf(), status: "paying", message: "" } }));
          const o = orderOf();
          const lines = (Array.isArray(state.cart) ? state.cart : []).map((l) => { const r = l as Row; return { product: String(r.product ?? ""), ...(r.variant ? { variant: String(r.variant) } : {}), qty: Number(r.qty) || 0 }; });
          const email = s.email?.trim() ? String(fx(s.email) ?? "") : undefined;
          const res = await http("POST", api("/api/checkout"), { "Content-Type": "application/json" }, JSON.stringify({ provider: s.provider, lines, coupon: o.coupon || undefined, country: o.country || undefined, region: o.region || undefined, rate: o.shippingRate || undefined, email: email || undefined, app: b.store!.scheme }));
          const reply = json(res.text) as { url?: string; razorpay?: unknown; error?: string };
          if (res.status >= 400 || reply?.error) throw new Error(reply?.error ?? `Checkout failed (${res.status})`);
          let paid = false;
          if (reply.razorpay) {
            // Razorpay's own sheet inside the app, then the website's server checks the signature (never trusted here).
            if (typeof host.razorpay !== "function") throw new Error("Razorpay isn't switched on in this app: pick another way to pay");
            const z = reply.razorpay as { key: string; order?: string; subscription?: string; amount: number; currency: string; name: string; email?: string };
            const opts = { key: z.key, ...(z.subscription ? { subscription_id: z.subscription } : { order_id: z.order, amount: z.amount, currency: z.currency }), name: z.name, ...(z.email ? { prefill: { email: z.email } } : {}) };
            const [err, out] = await new Promise<[string, string]>((r) => host.razorpay!(JSON.stringify(opts), (e, o) => r([e, o])));
            if (err) throw new Error(err);
            const v = await http("POST", api("/api/checkout/verify"), { "Content-Type": "application/json" }, JSON.stringify({ provider: "razorpay", ...(json(out) as Record<string, unknown>) }));
            if (v.status >= 400) throw new Error("We couldn't confirm the payment. If you were charged, contact us.");
            paid = true;
          } else {
            if (!reply.url) throw new Error("Checkout isn't set up");
            const back = await new Promise<string>((r) => host.checkout(reply.url!, b.store!.scheme, r));
            if (!back) throw new Error("Payment cancelled");
            paid = /[?&]result=paid\b/.test(back);
          }
          if (paid) {
            const r = reprice(c, [], state.order, { coupon: "", couponTerms: null });
            put({ ...r, order: { ...r.order, status: "paid", message: "Thanks! Your order is confirmed." } });
            host.go(b.store!.success || "/");
            return;
          }
          throw new Error("We couldn't confirm the payment. If you were charged, contact us.");
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Checkout failed";
          set((st) => ({ ...st, order: { ...orderOf(), status: "", message: msg } }));
          if (s.onError?.length) await steps(s.onError, event, at); else host.toast(msg);
        }
        return;
      }
    }
  }

  /** What the buy box shows: options, variant prices + stock as text. */
  function productView(id: unknown): Row | null {
    const c = b.store?.catalog;
    const p = c ? productOf(c, id) : undefined;
    if (!c || !p) return null;
    return {
      id: p.id, name: p.name, image: p.images[0] ?? "", kind: p.kind, interval: p.interval ?? "month", price: money(p.price, c.currency), compareAt: p.compareAt ? money(p.compareAt, c.currency) : "", stock: p.stock ?? null,
      options: p.options.map((o) => ({ name: o.name, values: o.values })),
      variants: p.variants.map((v) => ({ id: v.id, options: v.options, price: money(v.price ?? p.price, c.currency), stock: v.stock ?? null })),
    };
  }

  // ---------------- push (v1.1k-3): the token goes to the website's api/push, tied to whoever is signed in
  const pushKey = `${b.persistKey}:push`;
  const pushSaved = (): { topics: string[]; token: string } | null => { try { return JSON.parse(host.load(pushKey) || "null") as { topics: string[]; token: string } | null; } catch { return null; } };
  async function pushRegister(ask: boolean, topics: string[]): Promise<boolean> {
    if (typeof host.pushToken !== "function") throw new Error("Notifications need a newer version of this app");
    const [err, js] = await new Promise<[string, string]>((r) => host.pushToken!(ask, (e, j) => r([e, j])));
    if (err) throw new Error(err);
    if (!js) return false;
    const t = json(js) as { kind: string; token: string; sandbox?: boolean };
    const bearer = auth && user ? await auth.token().catch(() => null) : null;
    const r = await http("POST", api("/api/push/register"), { "Content-Type": "application/json", ...(bearer && bearer !== "demo" ? { Authorization: `Bearer ${bearer}` } : {}) }, JSON.stringify({ kind: t.kind, token: t.token, platform: t.kind === "apns" ? "ios" : "android", topics, ...(t.sandbox ? { sandbox: true } : {}) }));
    if (!r.status || r.status >= 400) throw new Error(String((json(r.text) as { error?: string })?.error ?? (r.status ? "Couldn't turn on notifications" : "You're offline")));
    host.save(pushKey, JSON.stringify({ topics, token: t.token }));
    return true;
  }
  /** Launch + sign-in changes: register again quietly, or ask on first open when the app is set to. */
  async function pushStart(): Promise<void> {
    if (!b.push) return;
    const s = pushSaved();
    try {
      if (s) await pushRegister(false, s.topics);
      else if (b.push.launch) await pushRegister(true, b.push.topics);
    } catch (e) { host.log(`Push: ${(e as Error).message}`); }
  }
  class Halt {}

  async function steps(list: Step[], event: unknown, at?: At): Promise<void> {
    const sc = () => scope(event, at);
    const val = (src: string | undefined, t: string) => asType(tryFormula(String(src || "''"), sc()), t as "string");
    const listOf = (key: string) => (Array.isArray(state[key]) ? (state[key] as unknown[]) : []);
    const vdef = (key: string) => b.state.find((v) => v.key === key);
    for (const s of list) {
      switch (s.kind) {
        case "navigate": host.go(s.to); break;
        case "openUrl": host.openUrl(fill(s.url, sc())); break;
        case "setState": set((st) => ({ ...st, [s.key]: s.formula ? asType(tryFormula(String(s.value ?? ""), sc()), (types[s.key] ?? "string") as "string") : s.value })); break;
        case "toggleState": set((st) => ({ ...st, [s.key]: !st[s.key] })); break;
        case "increment": set((st) => ({ ...st, [s.key]: Number(st[s.key] ?? 0) + (s.by ?? 1) })); break;
        case "appendItem": if (event && typeof event === "object") set((st) => ({ ...st, [s.key]: [...listOf(s.key), event] })); break;
        case "clearState": set((st) => ({ ...st, [s.key]: initial[s.key] })); break;
        case "addItem": {
          const sv = vdef(s.key); if (!sv || sv.type !== "list") break;
          const added = (sv.item ?? "object") === "object" ? Object.fromEntries((sv.fields ?? []).map((f) => [f.key, val(s.fields?.find((x) => x.key === f.key)?.value, f.type)])) : val(s.value, sv.item ?? "string");
          set((st) => ({ ...st, [s.key]: s.at === "start" ? [added, ...listOf(s.key)] : [...listOf(s.key), added] }));
          break;
        }
        case "removeItem": { const i = Number(tryFormula(String(s.index || "index"), sc())); set((st) => ({ ...st, [s.key]: listOf(s.key).filter((_x, j) => j !== i) })); break; }
        case "updateItem": {
          const sv = vdef(s.key); if (!sv || sv.type !== "list") break;
          const i = Number(tryFormula(String(s.index || "index"), sc()));
          const record = (sv.item ?? "object") === "object";
          const v = val(s.value, record ? sv.fields?.find((f) => f.key === s.field)?.type ?? "string" : sv.item ?? "string");
          set((st) => ({ ...st, [s.key]: listOf(s.key).map((x, j) => (j !== i ? x : record && s.field ? { ...(x as object), [s.field]: v } : v)) }));
          break;
        }
        case "setField": { const sv = vdef(s.key); if (!sv || !s.field) break; const v = val(s.value, sv.fields?.find((f) => f.key === s.field)?.type ?? "string"); set((st) => ({ ...st, [s.key]: { ...((st[s.key] as object) ?? {}), [s.field!]: v } })); break; }
        case "showToast": host.toast(fill(s.message, sc())); break;
        case "if": await steps(checkRules(s.rules, sc(), s.match) ? s.then : s.else, event, at); break;
        case "wait": await sleep(Number(s.ms) || 0); break;
        case "repeat": {
          const n = Math.min(500, Math.max(0, Math.floor(Number(/^\s*\d+\s*$/.test(String(s.times)) ? s.times : tryFormula(String(s.times), sc())) || 0)));
          for (let i = 0; i < n; i++) await steps(s.steps, event, at);
          break;
        }
        case "copyText": host.copy(fill(s.text, sc())); break;
        // ---- v1.1k device features ----
        case "takePhoto": case "getLocation": {
          try {
            if (s.kind === "takePhoto") {
              if (typeof host.camera !== "function") throw new Error("Photos need a newer version of this app");
              const [err, url] = await new Promise<[string, string]>((r) => host.camera!(s.source ?? "camera", (e, u) => r([e, u])));
              if (err) throw new Error(err);
              if (url && s.key) set((st) => ({ ...st, [s.key]: url }));
            } else {
              if (typeof host.location !== "function") throw new Error("Location needs a newer version of this app");
              const [err, js] = await new Promise<[string, string]>((r) => host.location!((e, j) => r([e, j])));
              if (err) throw new Error(err);
              const place = json(js) as { lat?: number; lng?: number; accuracy?: number } | null;
              if (place && s.key) set((st) => ({ ...st, [s.key]: { lat: Number(place.lat), lng: Number(place.lng), accuracy: Math.round(Number(place.accuracy) || 0) } }));
            }
          } catch (e) {
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast((e as Error).message);
          }
          break;
        }
        case "haptic": host.haptic?.(s.style); break;
        case "biometric": {
          const ok = typeof host.biometric === "function" ? await new Promise<boolean>((r) => host.biometric!(fill(s.reason || "Confirm it's you", sc()), (v) => r(!!v))) : false;
          await steps(ok ? s.then : s.else, event, at);
          break;
        }
        case "sendNotification": {
          if (typeof host.notify !== "function") { host.toast("Notifications need a newer version of this app"); break; }
          const delay = !s.delay?.trim() ? 0 : Math.max(0, Number(/^\s*\d+(\.\d+)?\s*$/.test(s.delay) ? s.delay : tryFormula(s.delay, sc())) || 0);
          const err = await new Promise<string>((r) => host.notify!(fill(s.title, sc()), fill(s.body ?? "", sc()), delay, r));
          if (err) host.toast(err);
          break;
        }
        case "share": {
          const o = { ...(s.title ? { title: fill(s.title, sc()) } : {}), ...(s.text ? { text: fill(s.text, sc()) } : {}), ...(s.url ? { url: fill(s.url, sc()) } : {}) };
          if (typeof host.share === "function") await new Promise<string>((r) => host.share!(JSON.stringify(o), r));
          else { host.copy([o.text, o.url].filter(Boolean).join(" ")); host.toast("Link copied"); }
          break;
        }
        case "enablePush": {
          try {
            const topics = (s.topics?.trim() ? fill(s.topics, sc()) : "").split(",").map((t) => t.trim()).filter(Boolean);
            await pushRegister(true, [...new Set([...(pushSaved()?.topics ?? []), ...topics])]);
          } catch (e) {
            // A "no" stops the action: its On error steps run instead of the rest.
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast((e as Error).message);
            throw new Halt();
          }
          break;
        }
        case "disablePush": {
          const saved = pushSaved();
          host.save(pushKey, "");
          if (saved?.token && b.apiUrl) await http("POST", api("/api/push/unregister"), { "Content-Type": "application/json" }, JSON.stringify({ token: saved.token })).catch(() => null);
          break;
        }
        case "openModal": if (s.modal) host.modal(s.modal, true); break;
        case "closeModal": host.modal(s.modal ?? "", false); break;
        case "runAction": if (s.action) await run(s.action, String(s.input ?? "").trim() ? tryFormula(String(s.input), sc()) : event, at); break;
        case "apiRequest":
          try {
            const res = await remembered(s, sc());
            const maps = (s.map ?? []).filter((m) => m.key);
            if (maps.length) set((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(pick(res, m.path), (types[m.key] ?? "string") as "string"); return o; });
          } catch (e) {
            host.log(`API request failed: ${(e as Error).message}`);
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast("Something went wrong. Please try again.");
          }
          break;
        case "runFlow": {
          const path = b.flows?.[s.flow];
          if (!path) { host.log(`Run workflow: "${s.flow}" isn't a workflow this app can call`); break; }
          try {
            const input = String(s.input ?? "").trim() ? tryFormula(String(s.input), sc()) : event;
            const r = await http("POST", api(`/api/flows/${path}`), { "Content-Type": "application/json" }, JSON.stringify({ input: input ?? null }));
            const value = json(r.text) ?? r.text;
            if (r.status >= 400) throw new Error(value && typeof value === "object" && "message" in (value as object) ? String((value as { message: unknown }).message) : `The workflow answered ${r.status}`);
            const maps = (s.map ?? []).filter((m) => m.key);
            if (maps.length) set((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(m.path.trim() ? pick(value, m.path) : value, (types[m.key] ?? "string") as "string"); return o; });
          } catch (e) {
            host.log(`Run workflow failed: ${(e as Error).message}`);
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast("Something went wrong. Please try again.");
          }
          break;
        }
        case "mcpTool":
          try {
            const args = Object.fromEntries((s.args ?? []).filter((x) => x.value.trim()).map((x) => [x.key, tryFormula(x.value, sc())]));
            const r = await http("POST", api("/api/mcp-call"), { "Content-Type": "application/json" }, JSON.stringify({ connection: s.connection, tool: s.tool, arguments: args }));
            if (r.status >= 400) throw new Error(String(r.status));
            const out = json(r.text) as { structuredContent?: unknown; content?: { type: string; text?: string }[] };
            const value = out?.structuredContent ?? json(out?.content?.find((c) => c.type === "text")?.text ?? "");
            const maps = (s.map ?? []).filter((m) => m.key);
            if (maps.length) set((st) => { const o = { ...st }; for (const m of maps) o[m.key] = asType(pick(value, m.path), (types[m.key] ?? "string") as "string"); return o; });
          } catch {
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast("Something went wrong. Please try again.");
          }
          break;
        case "dbLoad": case "dbAdd": case "dbUpdate": case "dbDelete":
          try {
            if (!b.db) throw new Error("Wren Database isn't set up for this app yet");
            const v = (src: string | undefined) => (String(src ?? "").trim() ? tryFormula(String(src), sc()) : undefined);
            const data = () => Object.fromEntries((("fields" in s ? s.fields : []) ?? []).filter((x) => x.key).map((x) => [x.key, v(x.value) ?? null]));
            const o: DbOp = s.kind === "dbLoad"
              ? { op: "load", collection: s.collection, query: { mine: !!s.mine, where: Object.fromEntries((s.where ?? []).filter((w) => w.field).map((w) => [w.field, String(v(w.value) ?? "")])), q: String(v(s.search) ?? ""), sort: s.sort ?? "", ...(s.dir ? { dir: s.dir } : {}), limit: s.limit ?? 100 } }
              : s.kind === "dbAdd" ? { op: "add", collection: s.collection, data: data() }
              : s.kind === "dbUpdate" ? { op: "update", collection: s.collection, id: String(v(s.id) ?? ""), data: data() }
              : { op: "delete", collection: s.collection, id: String(v(s.id) ?? "") };
            const token = auth && user ? await auth.token().catch(() => null) : null;
            const h = dbHttp(b.db, o, token);
            const r = await http(h.method, h.url, h.headers, h.body ?? undefined);
            const out = dbResult(o, r.status, r.text);
            if (s.kind === "dbLoad" && s.key) set((st) => ({ ...st, [s.key]: out }));
            if (s.kind === "dbAdd" && s.key) set((st) => ({ ...st, [s.key!]: out }));
            if (s.kind !== "dbLoad") void loadLive(s.collection);
          } catch (e) {
            host.log(`Database: ${(e as Error).message}`);
            if (s.onError?.length) await steps(s.onError, event, at); else host.toast((e as Error).message || "Something went wrong. Please try again.");
          }
          break;
        case "addToCart": case "updateCart": case "clearCart": case "applyCoupon": case "setShipping": case "checkout": await shop(s, event, at); break;
        case "signIn":
          if (!auth) break;
          if (s.provider) { try { await auth.provider(s.provider as ProviderId); landed(); } catch (e) { host.toast((e as Error).message); } }
          else host.go(b.auth!.signInRoute || "/sign-in");
          break;
        case "signOut": if (auth) { await auth.signOut(); host.go(b.auth!.afterSignOut || "/"); } break;
        case "track": break; // analytics on native apps: next
        default: host.log(`Step "${s.kind}" isn't on native apps yet`);
      }
    }
  }

  async function run(id: string, event?: unknown, at?: At): Promise<void> {
    const a = b.actions.find((x) => x.id === id);
    if (!a) { host.log(`No action ${id}`); return; }
    try { await steps(a.steps, event, at); } catch (e) { if (!(e instanceof Halt)) throw e; }
  }

  /** v2.4g: collection lists on live collections get the database's records (each list keeps its own sort / filter / limit). */
  async function loadLive(only?: string): Promise<void> {
    const lists = Object.entries(b.liveLists ?? {}).filter(([, l]) => !only || l.collection === only);
    if (!b.db || !lists.length) return;
    const token = auth && user ? await auth.token().catch(() => null) : null;
    for (const cid of [...new Set(lists.map(([, l]) => l.collection))]) {
      try {
        const o: DbOp = { op: "load", collection: cid, query: { limit: 500 } };
        const h = dbHttp(b.db, o, token);
        const r = await http(h.method, h.url, h.headers, h.body ?? undefined);
        const rows = dbResult(o, r.status, r.text) as Record<string, unknown>[];
        for (const [key, l] of lists) if (l.collection === cid) {
          const shown = queryRows(rows, l.query);
          b.data[key] = shown;
          for (const d of Object.values(b.i18n?.data ?? {})) if (d) (d as Record<string, unknown>)[key] = shown;
        }
        host.changed();
      } catch (e) { host.log(`Database: ${(e as Error).message}`); }
    }
  }
  if (b.liveLists && b.db) host.timer(0, () => { void loadLive(); });

  return {
    /** Current state as JSON (the native side decodes it to render). */
    stateJson: () => JSON.stringify(state),
    run: (id: string, eventJson?: string, atJson?: string) => run(id, eventJson ? json(eventJson) : undefined, atJson ? (json(atJson) as At) : undefined).catch((e: Error) => host.log(`Action failed: ${e.message}`)),
    /** Formulas + {placeholders} + Show-when rules, against the live state (+ the row being drawn). */
    formula: (src: string, atJson?: string) => JSON.stringify(tryFormula(src, scope(undefined, atJson ? (json(atJson) as At) : undefined)) ?? null),
    text: (template: string, atJson?: string) => fill(template, scope(undefined, atJson ? (json(atJson) as At) : undefined)),
    rules: (rulesJson: string, match: "all" | "any", atJson?: string, fieldJson?: string) => checkRules(JSON.parse(rulesJson) as Rule[], scope(undefined, atJson ? (json(atJson) as At) : undefined, fieldJson ? { field: json(fieldJson) } : undefined), match),
    /** Set one variable from a native input (text field, toggle, slider). */
    input: (key: string, valueJson: string) => set((st) => ({ ...st, [key]: asType(json(valueJson), (types[key] ?? "string") as "string") })),
    setUser: (u: string | null) => { user = u ? (JSON.parse(u) as Record<string, unknown>) : null; host.changed(); },
    /** Push: the host calls this at launch (and the engine again after sign-in changes). */
    startPush: () => pushStart(),
    /** A tapped notification: open the page (or https link) it carries. */
    pushOpened: (url: string) => { if (url.startsWith("/")) host.go(url); else if (/^https:\/\//.test(url)) host.openUrl(url); },
    /** Sign-in: settings + who's signed in, for the native sign-in / account screens. */
    authInfo: () => JSON.stringify(b.auth ? { backend: b.auth.backend, demo: b.auth.backend === "demo", providers: b.auth.providers, methods: b.auth.methods, allowSignUp: b.auth.allowSignUp, signInRoute: b.auth.signInRoute, resetRoute: b.auth.resetRoute, recovery: auth?.isRecovery() ?? false, user } : null),
    userJson: () => JSON.stringify(user),
    /** A members-only screen sent someone to sign in: come back here afterwards. */
    remember: (route: string) => { next = route || null; },
    /** Run a sign-in operation; done(error, result) ("" error = it worked). Signing in lands on the remembered page. */
    auth: (op: string, argsJson: string, done: (error: string, result: string) => void) => {
      if (!auth) { done("Sign-in isn't on for this app.", ""); return; }
      const args = (JSON.parse(argsJson || "[]") as unknown[]).map((x) => String(x ?? ""));
      const fns: Record<string, (...a: string[]) => Promise<unknown>> = {
        password: (e, pw) => auth.password(e!, pw!), signUp: (e, pw, n) => auth.signUp(e!, pw!, n ?? ""), magicLink: (e) => auth.magicLink(e!), sendCode: (e) => auth.sendCode(e!),
        verifyCode: (e, c) => auth.verifyCode(e!, c!), sendPhoneCode: (ph) => auth.sendPhoneCode(ph!), verifyPhoneCode: (ph, c) => auth.verifyPhoneCode(ph!, c!), reset: (e) => auth.reset(e!), openUrl: (u) => auth.openUrl(u!), completeReset: (pw) => auth.completeReset(pw!),
        provider: (p) => auth.provider(p as ProviderId), updateName: (n) => auth.updateName(n!), updatePassword: (pw) => auth.updatePassword(pw!), deleteAccount: () => auth.deleteAccount(),
        signOut: async () => { await auth.signOut(); host.go(b.auth!.afterSignOut || "/"); },
      };
      const f = fns[op];
      if (!f) { done(`Unknown sign-in step ${op}`, ""); return; }
      f(...args).then((r) => {
        const signedIn = ["password", "verifyCode", "verifyPhoneCode", "provider"].includes(op) || (op === "signUp" && r === "ok") || (op === "openUrl" && r === "signedIn");
        if (signedIn) landed();
        if (op === "openUrl" && r === "recovery" && b.auth!.resetRoute) host.go(b.auth!.resetRoute);
        done("", typeof r === "string" ? r : "");
      }, (e: Error) => done(e.message || "Something went wrong. Please try again.", ""));
    },
    /** Store: a product for the buy box (JSON), and adding the picked variant to the cart. */
    product: (idJson: string) => JSON.stringify(productView(json(idJson))),
    addToCart: (product: string, optionsJson: string, qty: number) => {
      const c = b.store?.catalog; const p = c ? productOf(c, product) : undefined;
      if (!c || !p) return;
      const v = p.variants.length ? findVariant(p, json(optionsJson)) : undefined;
      put(addLine(c, state.cart, state.order, p.id, v?.id, qty));
    },
    /** Languages: the current one (+ its direction) and the list, for the switcher + layout direction. */
    localeJson: () => JSON.stringify({ code: locale, dir: locales.find((l) => l.code === locale)?.dir ?? "ltr", locales }),
    /** The language picked in the app (kept on the device). */
    setLocale: (code: string) => { if (!locales.some((l) => l.code === code) || code === locale) return; locale = code; localePicked = true; host.save(localeKey, code); host.changed(); },
    /** First launch: follow the phone's language when the app has it (exact, then the base language: pt-BR → pt). */
    initLocale: (device: string) => {
      if (localePicked || !locales.length || !device) return;
      const d = device.replace("_", "-").toLowerCase();
      const hit = locales.find((l) => l.code.toLowerCase() === d) ?? locales.find((l) => l.code.toLowerCase().split("-")[0] === d.split("-")[0]);
      if (hit && hit.code !== locale) { locale = hit.code; host.changed(); }
    },
    /** The window size (points), for screen.width / screen.height / screen.device in formulas + rules. */
    setScreen: (width: number, height: number) => { (globalThis as { __wrenScreen?: { width: number; height: number } }).__wrenScreen = { width, height }; },
  };
}
export type Engine = ReturnType<typeof createEngine>;
