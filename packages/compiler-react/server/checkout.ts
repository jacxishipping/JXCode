/**
 * Store server functions: POST /api/checkout (reprice + create the payment), POST /api/checkout/verify
 * (Razorpay signature, PayPal capture) and POST /api/commerce-webhook (signed events from Stripe, Razorpay,
 * PayPal). Prices always come from this server's catalog, never from the browser. Secrets are env vars:
 * STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET, RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET + RAZORPAY_WEBHOOK_SECRET,
 * PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET + PAYPAL_WEBHOOK_ID (+ PAYPAL_ENV=live). Paid orders are POSTed to
 * ORDERS_WEBHOOK_URL when set. No SDKs: plain HTTPS calls + Web Crypto, so it runs on any serverless host.
 *
 * v1.0f one-click payments: when the store's payment was connected in Wren, `gateways` names the env var with that
 * connection's app key. Every call to Stripe / Razorpay / PayPal then goes through Wren Connect's /vault/call, which
 * adds the sign-in on its side; this app never holds a payment key at all. Paid orders are confirmed on the return
 * page by asking the provider (no webhook setup needed); the older key + webhook setup still works.
 */
import { quote, toMajor, toMinor, type CartLine, type Catalog, type CouponTerms, type Provider, type Quote } from "../src/runtime/commerce";

export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;

export interface ServerStore {
  name: string;
  catalog: Catalog;
  /** Plain codes here (server only). */
  coupons: Record<string, CouponTerms>;
  payments: Provider[];
  successPage: string;
  cancelPage: string;
  /** Digital products: what a buyer gets (delivered by your order webhook / email). */
  files: Record<string, string>;
  /** One-click payments (v1.0f): which env var holds each connection's Wren app key. */
  gateways?: Partial<Record<Provider, { keyEnv: string; connectUrl: string; publicKey?: string; live?: boolean }>>;
  /** Server events (v1.1k-3): runs once per paid order, e.g. a push to the buyer. */
  onPaid?: (o: PaidOrder) => Promise<void>;
  /** v2.5a: emails with your Email settings: a receipt to the buyer (with download links) and a note to you. */
  mailer?: (m: { to: string; subject: string; text: string; replyTo?: string }) => Promise<void>;
  receipt?: { subject: string; body: string };
  notify?: string;
  /** v2.5a: download links for digital products last this many hours (signed with DOWNLOAD_SECRET). */
  downloadHours?: number;
  /** v2.5a: where paid orders are kept (Supabase tables or Firestore). */
  orders?: "supabase" | "firebase" | "none";
}
export interface Download { product: string; name: string; url: string; expires: string }
export interface PaidOrder { id: string; provider: Provider; email?: string; total: number; currency: string; lines: { product: string; variant?: string; qty: number }[]; paidAt: string; raw?: unknown }

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
async function hmac(secret: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
function same(a: string, b: string): boolean { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const need = (env: Env, k: string) => { const v = env[k]; if (!v) throw Object.assign(new Error(`Server is missing ${k}`), { status: 500 }); return v; };
const major = (minor: number, cur: string) => toMajor(minor, cur).toFixed(toMajor(1, cur) === 1 ? 0 : 2);
const linesOf = (v: unknown): CartLine[] => (Array.isArray(v) ? v : []).slice(0, 100).filter((l): l is Record<string, unknown> => !!l && typeof l === "object").map((l) => ({ product: String(l.product ?? ""), ...(l.variant ? { variant: String(l.variant) } : {}), qty: Number(l.qty) || 0 }));
const compact = (q: Quote) => JSON.stringify(q.lines.map((l) => [l.product, l.variant ?? "", l.qty])).slice(0, 480);

function siteOf(req: Request, env: Env): string {
  if (env.SITE_URL) return env.SITE_URL.replace(/\/+$/, "");
  const o = req.headers.get("origin");
  if (o && /^https?:\/\/[^/]+$/.test(o)) return o;
  return new URL(req.url).origin;
}

/** Connected in Wren (its app key is set)? Then calls run through Wren Connect, which signs them. */
const oneClick = (s: ServerStore, x: Provider, env: Env) => { const g = s.gateways?.[x]; return !!g && !!env[g.keyEnv]; };
interface Init { method?: string; headers?: Record<string, string>; body?: string }
/** Call a payment API: through Wren Connect for one-click stores, straight (with the env key headers) otherwise. */
async function pay(s: ServerStore, x: Provider, env: Env, f: Fetch, url: string, init: Init, legacyAuth: () => Promise<Record<string, string>> | Record<string, string>): Promise<Response> {
  const g = s.gateways?.[x];
  const key = g ? env[g.keyEnv] : undefined;
  if (g && key) {
    const base = (env.WREN_CONNECT_URL || g.connectUrl || "").replace(/\/+$/, "");
    if (!base) throw Object.assign(new Error("Server is missing WREN_CONNECT_URL"), { status: 500 });
    const r = await f(`${base}/vault/call`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, url, method: init.method ?? "GET", headers: init.headers ?? {}, ...(init.body !== undefined ? { body: init.body } : {}) }) });
    if (r.headers.get("x-wren-vault") === "1") {
      const b = (await r.json().catch(() => ({}))) as { message?: string };
      throw Object.assign(new Error(`Wren Connect: ${b.message ?? r.status}`), { status: r.status === 401 ? 503 : 502 });
    }
    return r;
  }
  return f(url, { ...init, headers: { ...(await legacyAuth()), ...(init.headers ?? {}) } });
}
/** One-click stores tell Wren Connect where their webhook is (once per warm server), so renewals reach them. */
const hooked = new Set<string>();
async function registerHook(s: ServerStore, x: Provider, env: Env, f: Fetch, site: string): Promise<void> {
  const g = s.gateways?.[x];
  const key = g ? env[g.keyEnv] : undefined;
  if (!g || !key || hooked.has(x) || !/^https:\/\//.test(site)) return;
  hooked.add(x);
  const base = (env.WREN_CONNECT_URL || g.connectUrl || "").replace(/\/+$/, "");
  if (!base) return;
  await f(`${base}/vault/hook`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, url: `${site}/api/commerce-webhook` }), signal: AbortSignal.timeout(5_000) }).catch(() => { hooked.delete(x); });
}

const stripeAuth = (env: Env) => () => ({ Authorization: `Bearer ${need(env, "STRIPE_SECRET_KEY")}` });
const razorpayAuth = (env: Env) => () => ({ Authorization: `Basic ${btoa(`${need(env, "RAZORPAY_KEY_ID")}:${need(env, "RAZORPAY_KEY_SECRET")}`)}` });
const paypalAuth = (env: Env, f: Fetch) => async () => ({ Authorization: `Bearer ${await paypalToken(env, f)}` });

async function form(s: ServerStore, env: Env, f: Fetch, url: string, body: URLSearchParams) {
  const r = await pay(s, "stripe", env, f, url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() }, stripeAuth(env));
  const b = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw Object.assign(new Error(String((b.error as { message?: string } | undefined)?.message ?? `Stripe answered ${r.status}`)), { status: 502 });
  return b;
}

async function stripeSession(s: ServerStore, q: Quote, where: { country: string }, email: string | undefined, site: string, env: Env, f: Fetch, back = ""): Promise<string> {
  const cur = q.currency.toLowerCase();
  const b = new URLSearchParams();
  const sub = !!q.recurring;
  b.set("mode", sub ? "subscription" : "payment");
  b.set("success_url", `${site}${s.successPage}?session_id={CHECKOUT_SESSION_ID}${back}`);
  b.set("cancel_url", `${site}${s.cancelPage}`);
  if (email) b.set("customer_email", email);
  let i = 0;
  const item = (name: string, unit: number, qty: number) => {
    b.set(`line_items[${i}][quantity]`, String(qty));
    b.set(`line_items[${i}][price_data][currency]`, cur);
    b.set(`line_items[${i}][price_data][unit_amount]`, String(unit));
    b.set(`line_items[${i}][price_data][product_data][name]`, name.slice(0, 250));
    if (sub) b.set(`line_items[${i}][price_data][recurring][interval]`, q.recurring!.interval);
    i++;
  };
  for (const l of q.lines) item(l.variantName ? `${l.name} (${l.variantName})` : l.name, l.unit, l.qty);
  if (q.tax && !q.inclusive) item("Tax", q.tax, 1);
  if (sub && q.recurring!.trialDays) b.set("subscription_data[trial_period_days]", String(q.recurring!.trialDays));
  if (q.needsShipping && !sub) {
    b.set("shipping_address_collection[allowed_countries][0]", where.country);
    b.set("shipping_options[0][shipping_rate_data][type]", "fixed_amount");
    b.set("shipping_options[0][shipping_rate_data][display_name]", q.shippingRates.find((r) => r.id === q.shippingRate)?.name ?? "Shipping");
    b.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]", String(q.shipping));
    b.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]", cur);
  }
  if (q.discount) {
    const c = await form(s, env, f, "https://api.stripe.com/v1/coupons", new URLSearchParams({ amount_off: String(q.discount), currency: cur, duration: "once", name: (q.coupon ?? "Discount").slice(0, 40) }));
    b.set("discounts[0][coupon]", String(c.id));
  }
  b.set("metadata[wren_lines]", compact(q));
  b.set("metadata[wren_total]", String(q.total));
  if (sub) b.set("subscription_data[metadata][wren_lines]", compact(q));
  const session = await form(s, env, f, "https://api.stripe.com/v1/checkout/sessions", b);
  return String(session.url);
}

/** The public key Razorpay Checkout opens with: the connection's public token (one-click) or the key id. */
const razorpayKey = (s: ServerStore, env: Env) => (oneClick(s, "razorpay", env) ? s.gateways!.razorpay!.publicKey || need(env, "RAZORPAY_PUBLIC_TOKEN") : need(env, "RAZORPAY_KEY_ID"));

async function razorpayOrder(s: ServerStore, q: Quote, email: string | undefined, env: Env, f: Fetch) {
  const id = razorpayKey(s, env);
  const r = await pay(s, "razorpay", env, f, "https://api.razorpay.com/v1/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: q.total, currency: q.currency, receipt: `w_${Date.now().toString(36)}`, notes: { wren_lines: compact(q), ...(q.coupon ? { coupon: q.coupon } : {}) } }) }, razorpayAuth(env));
  const b = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok || !b.id) throw Object.assign(new Error(String((b.error as { description?: string } | undefined)?.description ?? `Razorpay answered ${r.status}`)), { status: 502 });
  return { key: id, order: String(b.id), amount: q.total, currency: q.currency, name: s.name, ...(email ? { email } : {}) };
}

const RZ_PERIOD = { week: "weekly", month: "monthly", year: "yearly" } as const;
const RZ_COUNT = { week: 520, month: 120, year: 10 } as const;
/** One recurring amount per period for a single-product subscription (tax added when prices exclude it). */
function perPeriod(q: Quote): { unit: number; qty: number; name: string } {
  if (q.lines.length !== 1) throw Object.assign(new Error("Subscribe to one plan at a time"), { status: 400 });
  if (q.discount) throw Object.assign(new Error("Coupons work on Stripe subscriptions only for now"), { status: 400 });
  const l = q.lines[0]!;
  const unit = q.inclusive ? l.unit : l.unit + Math.round(q.tax / l.qty);
  return { unit, qty: l.qty, name: l.variantName ? `${l.name} (${l.variantName})` : l.name };
}
async function razorpaySubscription(s: ServerStore, q: Quote, email: string | undefined, env: Env, f: Fetch) {
  const { unit, qty, name } = perPeriod(q);
  const id = razorpayKey(s, env);
  const auth = { "Content-Type": "application/json" };
  const r = q.recurring!;
  const plan = await pay(s, "razorpay", env, f, "https://api.razorpay.com/v1/plans", { method: "POST", headers: auth, body: JSON.stringify({ period: RZ_PERIOD[r.interval], interval: 1, item: { name: name.slice(0, 100), amount: unit, currency: q.currency }, notes: { wren_product: q.lines[0]!.product } }) }, razorpayAuth(env));
  const pb = (await plan.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!plan.ok || !pb.id) throw Object.assign(new Error(pb.error?.description ?? `Razorpay answered ${plan.status}`), { status: 502 });
  const start = r.trialDays ? Math.floor(Date.now() / 1000) + r.trialDays * 86400 : undefined;
  const sub = await pay(s, "razorpay", env, f, "https://api.razorpay.com/v1/subscriptions", { method: "POST", headers: auth, body: JSON.stringify({ plan_id: pb.id, total_count: RZ_COUNT[r.interval], quantity: qty, customer_notify: 1, ...(start ? { start_at: start } : {}), notes: { wren_lines: compact(q) } }) }, razorpayAuth(env));
  const sb = (await sub.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!sub.ok || !sb.id) throw Object.assign(new Error(sb.error?.description ?? `Razorpay answered ${sub.status}`), { status: 502 });
  return { key: id, subscription: sb.id, amount: unit * qty, currency: q.currency, name: s.name, ...(email ? { email } : {}) };
}

const SANDBOX = "https://api-m.sandbox.paypal.com", LIVE = "https://api-m.paypal.com";
/** Key setups default to the sandbox; one-click stores run live (PAYPAL_ENV=sandbox to test). */
const paypalBase = (env: Env, s?: ServerStore) => (s && oneClick(s, "paypal", env) ? (env.PAYPAL_ENV === "sandbox" ? SANDBOX : LIVE) : env.PAYPAL_ENV === "live" ? LIVE : SANDBOX);
async function paypalToken(env: Env, f: Fetch): Promise<string> {
  const r = await f(`${paypalBase(env)}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${need(env, "PAYPAL_CLIENT_ID")}:${need(env, "PAYPAL_CLIENT_SECRET")}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  const b = (await r.json().catch(() => ({}))) as { access_token?: string };
  if (!r.ok || !b.access_token) throw Object.assign(new Error(`PayPal sign-in failed (${r.status})`), { status: 502 });
  return b.access_token;
}
async function paypalOrder(s: ServerStore, q: Quote, site: string, env: Env, f: Fetch, back = ""): Promise<string> {
  const cur = q.currency;
  const itemTotal = q.lines.reduce((n, l) => n + l.total, 0);
  const tax = q.inclusive ? 0 : q.tax;
  const body = {
    intent: "CAPTURE",
    purchase_units: [{
      custom_id: compact(q).slice(0, 127),
      amount: { currency_code: cur, value: major(q.total, cur), breakdown: { item_total: { currency_code: cur, value: major(itemTotal, cur) }, ...(q.shipping ? { shipping: { currency_code: cur, value: major(q.shipping, cur) } } : {}), ...(tax ? { tax_total: { currency_code: cur, value: major(tax, cur) } } : {}), ...(q.discount ? { discount: { currency_code: cur, value: major(q.discount, cur) } } : {}) } },
      items: q.lines.map((l) => ({ name: (l.variantName ? `${l.name} (${l.variantName})` : l.name).slice(0, 127), quantity: String(l.qty), unit_amount: { currency_code: cur, value: major(l.unit, cur) }, category: l.kind === "digital" ? "DIGITAL_GOODS" : "PHYSICAL_GOODS", ...(l.sku ? { sku: l.sku } : {}) })),
    }],
    application_context: { brand_name: s.name.slice(0, 127), return_url: `${site}${s.successPage}?provider=paypal${back}`, cancel_url: `${site}${s.cancelPage}`, shipping_preference: q.needsShipping ? "GET_FROM_FILE" : "NO_SHIPPING", user_action: "PAY_NOW" },
  };
  const r = await pay(s, "paypal", env, f, `${paypalBase(env, s)}/v2/checkout/orders`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, paypalAuth(env, f));
  const b = (await r.json().catch(() => ({}))) as { links?: { rel: string; href: string }[]; message?: string };
  const link = b.links?.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;
  if (!r.ok || !link) throw Object.assign(new Error(b.message ?? `PayPal answered ${r.status}`), { status: 502 });
  return link;
}

const PP_UNIT = { week: "WEEK", month: "MONTH", year: "YEAR" } as const;
async function paypalSubscription(s: ServerStore, q: Quote, site: string, env: Env, f: Fetch, back = ""): Promise<string> {
  perPeriod(q);
  const h = { "Content-Type": "application/json" };
  const r = q.recurring!;
  const { unit, qty, name } = perPeriod(q);
  const cur = q.currency;
  const call = async (path: string, body: unknown) => {
    const res = await pay(s, "paypal", env, f, `${paypalBase(env, s)}${path}`, { method: "POST", headers: h, body: JSON.stringify(body) }, paypalAuth(env, f));
    const b = (await res.json().catch(() => ({}))) as { id?: string; links?: { rel: string; href: string }[]; message?: string };
    if (!res.ok || !b.id) throw Object.assign(new Error(b.message ?? `PayPal answered ${res.status}`), { status: 502 });
    return b;
  };
  const product = await call("/v1/catalogs/products", { name: name.slice(0, 127), type: "SERVICE" });
  const cycles = [
    ...(r.trialDays ? [{ frequency: { interval_unit: "DAY", interval_count: r.trialDays }, tenure_type: "TRIAL", sequence: 1, total_cycles: 1, pricing_scheme: { fixed_price: { value: "0", currency_code: cur } } }] : []),
    { frequency: { interval_unit: PP_UNIT[r.interval], interval_count: 1 }, tenure_type: "REGULAR", sequence: r.trialDays ? 2 : 1, total_cycles: 0, pricing_scheme: { fixed_price: { value: major(unit, cur), currency_code: cur } } },
  ];
  const plan = await call("/v1/billing/plans", { product_id: product.id, name: name.slice(0, 127), billing_cycles: cycles, payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 3 } });
  const sub = await call("/v1/billing/subscriptions", { plan_id: plan.id, quantity: String(qty), custom_id: compact(q).slice(0, 127), application_context: { brand_name: s.name.slice(0, 127), return_url: `${site}${s.successPage}?provider=paypal-sub${back}`, cancel_url: `${site}${s.cancelPage}`, user_action: "SUBSCRIBE_NOW", shipping_preference: "NO_SHIPPING" } });
  const link = sub.links?.find((l) => l.rel === "approve")?.href;
  if (!link) throw Object.assign(new Error("PayPal didn't return an approval link"), { status: 502 });
  return link;
}

export async function handleCheckout(req: Request, s: ServerStore, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const raw = await req.text();
  if (raw.length > 64_000) return json(413, { error: "Too big" });
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw) as Record<string, unknown>; } catch { return json(400, { error: "Send JSON" }); }
  const provider = (typeof b.provider === "string" && b.provider ? b.provider : s.payments[0]) as Provider;
  if (!s.payments.includes(provider)) return json(400, { error: "That payment method isn't available" });
  const code = typeof b.coupon === "string" ? b.coupon.trim().toUpperCase() : "";
  const terms = code ? s.coupons[code] : undefined;
  if (code && !terms) return json(400, { error: `${code} isn't a valid code` });
  const country = (typeof b.country === "string" && /^[A-Za-z]{2}$/.test(b.country) ? b.country : s.catalog.defaultCountry).toUpperCase();
  const q = quote(await liveCatalog(s.catalog, env, f), linesOf(b.lines), { country, region: typeof b.region === "string" ? b.region : undefined, rate: typeof b.rate === "string" ? b.rate : undefined }, terms ? { code, terms } : undefined);
  if (!q.count) return json(400, { error: "Your cart is empty" });
  if (q.errors.length) return json(409, { error: q.errors[0], errors: q.errors });
  if (!q.recurring && q.total <= 0) return json(400, { error: "Nothing to pay" });
  const email = typeof b.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) ? b.email.slice(0, 200) : undefined;
  const site = siteOf(req, env);
  // Phone apps pay in the browser, then the thank-you page sends the buyer back to the app (its own URL scheme only).
  const app = typeof b.app === "string" && /^[a-z][a-z0-9+.-]{1,40}$/.test(b.app) && !/^(https?|javascript|data|file|blob|about|vbscript)$/.test(b.app) ? b.app : "";
  const back = app ? `&app=${app}` : "";
  await registerHook(s, provider, env, f, site);
  try {
    if (provider === "stripe") return json(200, { url: await stripeSession(s, q, { country }, email, site, env, f, back), total: q.total });
    if (provider === "razorpay") return json(200, { razorpay: q.recurring ? await razorpaySubscription(s, q, email, env, f) : await razorpayOrder(s, q, email, env, f), total: q.total });
    return json(200, { url: q.recurring ? await paypalSubscription(s, q, site, env, f, back) : await paypalOrder(s, q, site, env, f, back), total: q.total });
  } catch (e) {
    return json((e as { status?: number }).status ?? 502, { error: (e as Error).message });
  }
}

// ---------------- Your Supabase project (optional): orders + live stock ----------------

const sbOn = (env: Env) => !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
const sbHeaders = (env: Env) => ({ apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`, "Content-Type": "application/json" });
/** Stock left per product / variant (rows from supabase/wren-store.sql), laid over the catalog. */
async function liveCatalog(c: Catalog, env: Env, f: Fetch): Promise<Catalog> {
  if (!sbOn(env)) return c;
  const r = await f(`${env.SUPABASE_URL!.replace(/\/+$/, "")}/rest/v1/wren_stock?select=product,variant,left`, { method: "GET", headers: sbHeaders(env) });
  if (!r.ok) return c;
  const rows = (await r.json().catch(() => [])) as { product: string; variant: string; left: number }[];
  if (!rows.length) return c;
  const left = new Map(rows.map((x) => [`${x.product}|${x.variant ?? ""}`, Number(x.left)]));
  return { ...c, products: c.products.map((p) => ({
    ...p,
    ...(left.has(`${p.id}|`) ? { stock: left.get(`${p.id}|`)! } : {}),
    variants: p.variants.map((v) => (left.has(`${p.id}|${v.id}`) ? { ...v, stock: left.get(`${p.id}|${v.id}`)! } : v)),
  })) };
}
/** Saves the order once (repeat webhooks are ignored) and counts its stock down. */
async function recordOrder(o: PaidOrder, s: ServerStore, env: Env, f: Fetch): Promise<boolean> {
  if (s.orders === "firebase") return recordFirestore(o, env, f);
  if (!sbOn(env)) return true;
  const r = await f(`${env.SUPABASE_URL!.replace(/\/+$/, "")}/rest/v1/rpc/wren_record_order`, { method: "POST", headers: sbHeaders(env), body: JSON.stringify({ p: { ...o, raw: undefined } }) });
  if (!r.ok) { console.error("wren: couldn't save the order to Supabase", r.status); return true; }
  return (await r.json().catch(() => true)) !== false;
}

/** Hand a paid order to the store owner's systems (your Supabase, Zapier / Make / n8n / your server). */
const delivered = new Set<string>();
async function deliver(o: PaidOrder, s: ServerStore, env: Env, f: Fetch): Promise<Download[]> {
  // The return page and a webhook can both report one order. Supabase remembers orders for good; without it,
  // hand each one on once per warm server.
  if (!sbOn(env) && !(s.orders === "firebase" && env.FIREBASE_SERVICE_ACCOUNT)) {
    const k = `${o.provider}:${o.id}`;
    if (delivered.has(k)) return downloadsFor(o, s, env);
    delivered.add(k);
    if (delivered.size > 5000) delivered.clear();
  }
  const downloads = await downloadsFor(o, s, env);
  // Already seen (webhook + return page both report it): don't send it twice.
  if (!(await recordOrder(o, s, env, f))) return downloads;
  if (s.onPaid) await s.onPaid(o).catch((e: unknown) => console.error("wren: order event failed", e));
  await orderEmails(o, s, downloads).catch((e: unknown) => console.error("wren: order email failed", e));
  if (!env.ORDERS_WEBHOOK_URL) { console.log("wren order paid", JSON.stringify({ ...o, raw: undefined })); return downloads; }
  const files = o.lines.map((l) => s.files[l.product]).filter(Boolean);
  await f(env.ORDERS_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "order.paid", order: { ...o, raw: undefined }, ...(files.length ? { files } : {}), ...(downloads.length ? { downloads } : {}) }) }).catch(() => {});
  return downloads;
}
const parseLines = (v: unknown): PaidOrder["lines"] => { try { return (JSON.parse(String(v ?? "[]")) as [string, string, number][]).map(([product, variant, qty]) => ({ product, ...(variant ? { variant } : {}), qty })); } catch { return []; } };

export async function handleVerify(req: Request, s: ServerStore, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  let b: Record<string, string>;
  try { b = JSON.parse(await req.text()) as Record<string, string>; } catch { return json(400, { error: "Send JSON" }); }
  SITE = siteOf(req, env);
  let dl: Download[] = [];
  try {
    if (b.provider === "razorpay" && s.payments.includes("razorpay")) {
      if (oneClick(s, "razorpay", env)) {
        // One-click: no shared secret to check a signature with, so ask Razorpay about the payment itself.
        if (!/^pay_[A-Za-z0-9]{6,40}$/.test(String(b.razorpay_payment_id ?? ""))) return json(400, { error: "No payment to check" });
        const r = await pay(s, "razorpay", env, f, `https://api.razorpay.com/v1/payments/${b.razorpay_payment_id}`, { method: "GET" }, razorpayAuth(env));
        const pmt = (await r.json().catch(() => ({}))) as { status?: string; order_id?: string; amount?: number; currency?: string; email?: string; notes?: Record<string, string> };
        const paid = r.ok && (pmt.status === "captured" || pmt.status === "authorized");
        const matches = b.razorpay_subscription_id ? true : pmt.order_id === b.razorpay_order_id;
        if (!paid || !matches) return json(402, { error: "The payment wasn't completed" });
        dl = await deliver({ id: String(b.razorpay_order_id ?? b.razorpay_subscription_id ?? b.razorpay_payment_id), provider: "razorpay", email: pmt.email, total: Number(pmt.amount ?? 0), currency: String(pmt.currency ?? s.catalog.currency), lines: parseLines(pmt.notes?.wren_lines), paidAt: new Date().toISOString(), raw: pmt }, s, env, f);
        return json(200, { ok: true, ...(dl.length ? { downloads: dl } : {}), payment: b.razorpay_payment_id });
      }
      // Orders sign "order_id|payment_id"; subscriptions sign "payment_id|subscription_id".
      const signed = b.razorpay_subscription_id ? `${b.razorpay_payment_id}|${b.razorpay_subscription_id}` : `${b.razorpay_order_id}|${b.razorpay_payment_id}`;
      const sig = await hmac(need(env, "RAZORPAY_KEY_SECRET"), signed);
      if (!b.razorpay_signature || !same(sig, String(b.razorpay_signature))) return json(400, { error: "Signature doesn't match" });
      return json(200, { ok: true, ...(dl.length ? { downloads: dl } : {}), payment: b.razorpay_payment_id });
    }
    if (b.provider === "stripe" && s.payments.includes("stripe") && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(String(b.session ?? ""))) {
      const r = await pay(s, "stripe", env, f, `https://api.stripe.com/v1/checkout/sessions/${b.session}`, { method: "GET" }, stripeAuth(env));
      const o = (await r.json().catch(() => ({}))) as Record<string, any>;
      if (!r.ok || !(o.payment_status === "paid" || (o.mode === "subscription" && o.status === "complete"))) return json(402, { error: "The payment wasn't completed" });
      dl = await deliver({ id: String(o.id), provider: "stripe", email: o.customer_details?.email ?? o.customer_email, total: Number(o.amount_total ?? 0), currency: String(o.currency ?? s.catalog.currency).toUpperCase(), lines: parseLines(o.metadata?.wren_lines), paidAt: new Date().toISOString(), raw: o }, s, env, f);
      return json(200, { ok: true, ...(dl.length ? { downloads: dl } : {}) });
    }
    if (b.provider === "paypal" && s.payments.includes("paypal") && /^[A-Z0-9]{5,40}$/.test(String(b.order ?? ""))) {
      const r = await pay(s, "paypal", env, f, `${paypalBase(env, s)}/v2/checkout/orders/${b.order}/capture`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, paypalAuth(env, f));
      const c = (await r.json().catch(() => ({}))) as { status?: string; payer?: { email_address?: string }; purchase_units?: { custom_id?: string; payments?: { captures?: { amount?: { value?: string; currency_code?: string } }[] } }[] };
      if (!r.ok || c.status !== "COMPLETED") return json(402, { error: "The payment wasn't completed" });
      const cap = c.purchase_units?.[0]?.payments?.captures?.[0]?.amount;
      dl = await deliver({ id: String(b.order), provider: "paypal", email: c.payer?.email_address, total: toMinor(Number(cap?.value ?? 0), cap?.currency_code ?? s.catalog.currency), currency: cap?.currency_code ?? s.catalog.currency, lines: parseLines(c.purchase_units?.[0]?.custom_id), paidAt: new Date().toISOString() }, s, env, f);
      return json(200, { ok: true, ...(dl.length ? { downloads: dl } : {}) });
    }
    if (b.provider === "paypal-sub" && s.payments.includes("paypal") && /^I-[A-Z0-9]{6,30}$/.test(String(b.subscription ?? ""))) {
      const r = await pay(s, "paypal", env, f, `${paypalBase(env, s)}/v1/billing/subscriptions/${b.subscription}`, { method: "GET" }, paypalAuth(env, f));
      const sub = (await r.json().catch(() => ({}))) as { status?: string; custom_id?: string; subscriber?: { email_address?: string }; billing_info?: { last_payment?: { amount?: { value?: string; currency_code?: string } } } };
      if (!r.ok || !["ACTIVE", "APPROVED"].includes(String(sub.status))) return json(402, { error: "The subscription isn't active" });
      const amt = sub.billing_info?.last_payment?.amount;
      dl = await deliver({ id: String(b.subscription), provider: "paypal", email: sub.subscriber?.email_address, total: amt ? toMinor(Number(amt.value ?? 0), amt.currency_code ?? s.catalog.currency) : 0, currency: amt?.currency_code ?? s.catalog.currency, lines: parseLines(sub.custom_id), paidAt: new Date().toISOString() }, s, env, f);
      return json(200, { ok: true, ...(dl.length ? { downloads: dl } : {}) });
    }
    return json(400, { error: "Nothing to verify" });
  } catch (e) { return json((e as { status?: number }).status ?? 502, { error: (e as Error).message }); }
}

/**
 * A provider event relayed by Wren Connect (one-click stores). It's only a hint: the event / payment is fetched again
 * from the provider with this store's own connection, so a forged message can't make an order. Renewals only:
 * first payments are already confirmed on the return page.
 */
async function relayed(raw: string, s: ServerStore, env: Env, f: Fetch): Promise<Response> {
  const m = JSON.parse(raw) as { provider?: string; type?: string; id?: string; subscription?: string };
  const x = m.provider as Provider;
  if (!s.payments.includes(x) || !oneClick(s, x, env) || typeof m.id !== "string" || !/^[A-Za-z0-9_-]{6,80}$/.test(m.id)) return json(200, { ignored: true });
  const get = async (url: string, auth: () => Promise<Record<string, string>> | Record<string, string>) => {
    const r = await pay(s, x, env, f, url, { method: "GET" }, auth);
    return r.ok ? ((await r.json().catch(() => ({}))) as Record<string, any>) : null;
  };
  if (x === "stripe" && m.type === "invoice.paid") {
    const ev = await get(`https://api.stripe.com/v1/events/${m.id}`, stripeAuth(env));
    const inv = ev?.type === "invoice.paid" ? ev.data?.object : null;
    if (!inv || inv.status !== "paid" || inv.billing_reason === "subscription_create") return json(200, { ignored: true });
    await deliver({ id: String(inv.id), provider: "stripe", email: inv.customer_email, total: Number(inv.amount_paid ?? 0), currency: String(inv.currency ?? s.catalog.currency).toUpperCase(), lines: parseLines(inv.subscription_details?.metadata?.wren_lines ?? inv.lines?.data?.[0]?.metadata?.wren_lines), paidAt: new Date().toISOString() }, s, env, f);
    return json(200, { received: true, renewal: true });
  }
  if (x === "razorpay" && m.type === "subscription.charged" && m.subscription && /^sub_[A-Za-z0-9]{6,40}$/.test(m.subscription)) {
    const pmt = await get(`https://api.razorpay.com/v1/payments/${m.id}`, razorpayAuth(env));
    const sub = await get(`https://api.razorpay.com/v1/subscriptions/${m.subscription}`, razorpayAuth(env));
    if (!pmt || pmt.status !== "captured" || !sub || Number(sub.paid_count ?? 0) <= 1) return json(200, { ignored: true });
    await deliver({ id: String(pmt.id), provider: "razorpay", email: pmt.email, total: Number(pmt.amount ?? 0), currency: String(pmt.currency ?? s.catalog.currency), lines: parseLines(sub.notes?.wren_lines), paidAt: new Date().toISOString() }, s, env, f);
    return json(200, { received: true, renewal: true });
  }
  if (x === "paypal" && m.type === "PAYMENT.SALE.COMPLETED" && m.subscription && /^I-[A-Z0-9]{6,30}$/.test(m.subscription)) {
    const sale = await get(`${paypalBase(env, s)}/v1/payments/sale/${m.id}`, paypalAuth(env, f));
    const sub = await get(`${paypalBase(env, s)}/v1/billing/subscriptions/${m.subscription}`, paypalAuth(env, f));
    if (!sale || sale.state !== "completed" || !sub) return json(200, { ignored: true });
    const cycles = (sub.billing_info?.cycle_executions ?? []) as { tenure_type?: string; cycles_completed?: number }[];
    const trial = cycles.some((c) => c.tenure_type === "TRIAL");
    const regular = Number(cycles.find((c) => c.tenure_type === "REGULAR")?.cycles_completed ?? 0);
    if (!trial && regular <= 1) return json(200, { ignored: true });
    await deliver({ id: String(sale.id), provider: "paypal", email: sub.subscriber?.email_address, total: toMinor(Number(sale.amount?.total ?? 0), sale.amount?.currency ?? s.catalog.currency), currency: sale.amount?.currency ?? s.catalog.currency, lines: parseLines(sub.custom_id), paidAt: new Date().toISOString() }, s, env, f);
    return json(200, { received: true, renewal: true });
  }
  return json(200, { ignored: true });
}

export async function handleWebhook(req: Request, s: ServerStore, env: Env, f: Fetch = fetch): Promise<Response> {
  SITE = siteOf(req, env);
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const raw = await req.text();
  if (raw.length > 1_000_000) return json(413, { error: "Too big" });
  try {
    if (req.headers.get("x-wren-relay") === "1") return await relayed(raw, s, env, f);
    const stripeSig = req.headers.get("stripe-signature");
    if (stripeSig) {
      const parts = Object.fromEntries(stripeSig.split(",").map((x) => x.split("=") as [string, string]));
      const t = Number(parts.t);
      const v1s = stripeSig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
      const want = await hmac(need(env, "STRIPE_WEBHOOK_SECRET"), `${parts.t}.${raw}`);
      if (!t || Math.abs(Date.now() / 1000 - t) > 300 || !v1s.some((v) => same(v, want))) return json(400, { error: "Bad signature" });
      const ev = JSON.parse(raw) as { type?: string; data?: { object?: Record<string, any> } };
      const o = ev.data?.object ?? {};
      if (ev.type === "checkout.session.completed" && (o.payment_status === "paid" || o.mode === "subscription")) await deliver({ id: String(o.id), provider: "stripe", email: o.customer_details?.email ?? o.customer_email, total: Number(o.amount_total ?? 0), currency: String(o.currency ?? s.catalog.currency).toUpperCase(), lines: parseLines(o.metadata?.wren_lines), paidAt: new Date().toISOString() }, s, env, f);
      return json(200, { received: true });
    }
    const rzSig = req.headers.get("x-razorpay-signature");
    if (rzSig) {
      if (!same(await hmac(need(env, "RAZORPAY_WEBHOOK_SECRET"), raw), rzSig)) return json(400, { error: "Bad signature" });
      const ev = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: Record<string, any> }; order?: { entity?: Record<string, any> } } };
      if (ev.event === "order.paid" || ev.event === "payment.captured" || ev.event === "subscription.charged") {
        const p = ev.payload?.payment?.entity ?? {}, ord = ev.payload?.order?.entity ?? {};
        await deliver({ id: String(ord.id ?? p.order_id ?? p.id), provider: "razorpay", email: p.email, total: Number(p.amount ?? ord.amount_paid ?? 0), currency: String(p.currency ?? s.catalog.currency), lines: parseLines(ord.notes?.wren_lines ?? p.notes?.wren_lines), paidAt: new Date().toISOString() }, s, env, f);
      }
      return json(200, { received: true });
    }
    if (req.headers.get("paypal-transmission-id")) {
      const token = await paypalToken(env, f);
      const h = (k: string) => req.headers.get(k) ?? "";
      const v = await f(`${paypalBase(env)}/v1/notifications/verify-webhook-signature`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"), transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"), webhook_id: need(env, "PAYPAL_WEBHOOK_ID"), webhook_event: JSON.parse(raw) }) });
      const ok = ((await v.json().catch(() => ({}))) as { verification_status?: string }).verification_status === "SUCCESS";
      if (!ok) return json(400, { error: "Bad signature" });
      return json(200, { received: true });
    }
    return json(400, { error: "Unknown sender" });
  } catch (e) { return json((e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
}


// ---------------- v2.5a: download links, receipts, refunds, Firebase orders ----------------

let SITE = "";
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(secret: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const nameOf = (s: ServerStore, id: string) => s.catalog.products.find((p) => p.id === id)?.name ?? id;

/** Signed links that expire (DOWNLOAD_SECRET); without the secret the plain file address is used, like before. */
async function downloadsFor(o: PaidOrder, s: ServerStore, env: Env): Promise<Download[]> {
  const hours = Math.max(1, Math.min(24 * 90, s.downloadHours ?? 72));
  const exp = Math.floor(Date.parse(o.paidAt || new Date().toISOString()) / 1000) + hours * 3600;
  const site = (env.SITE_URL || SITE || "").replace(/\/+$/, "");
  const out: Download[] = [];
  for (const l of o.lines) {
    const file = s.files[l.product];
    if (!file || out.some((d) => d.product === l.product)) continue;
    const plain = /^https?:\/\//.test(file) ? file : `${site}${file.startsWith("/") ? "" : "/"}${file}`;
    const url = env.DOWNLOAD_SECRET && site
      ? `${site}/api/download?o=${encodeURIComponent(`${o.provider}:${o.id}`)}&p=${encodeURIComponent(l.product)}&e=${exp}&s=${await sign(env.DOWNLOAD_SECRET, `${o.provider}:${o.id}|${l.product}|${exp}`)}`
      : plain;
    out.push({ product: l.product, name: nameOf(s, l.product), url, expires: new Date(exp * 1000).toISOString() });
  }
  return out;
}

/** GET /api/download?o&p&e&s: checks the signature + expiry, then sends the buyer to the file. */
export async function handleDownload(req: Request, s: ServerStore, env: Env): Promise<Response> {
  const u = new URL(req.url);
  const o = u.searchParams.get("o") ?? "", p = u.searchParams.get("p") ?? "", e = Number(u.searchParams.get("e") ?? 0), sig = u.searchParams.get("s") ?? "";
  const page = (status: number, msg: string) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Download</title><body style="font:16px system-ui;padding:40px;max-width:520px;margin:auto"><h1 style="font-size:22px">${msg}</h1><p>Your receipt email has a fresh link, or reply to it and we'll send one.</p></body>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  if (!env.DOWNLOAD_SECRET) return page(404, "Downloads aren't set up on this site");
  const file = s.files[p];
  if (!file || !o || !e || !sig) return page(404, "That download link isn't complete");
  if (!same(sig, await sign(env.DOWNLOAD_SECRET, `${o}|${p}|${e}`))) return page(403, "That download link isn't valid");
  if (e * 1000 < Date.now()) return page(410, "That download link has expired");
  const site = (env.SITE_URL || u.origin).replace(/\/+$/, "");
  const to = /^https?:\/\//.test(file) ? file : `${site}${file.startsWith("/") ? "" : "/"}${file}`;
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

const money = (minor: number, currency: string) => { try { return new Intl.NumberFormat("en", { style: "currency", currency }).format(toMajor(minor, currency)); } catch { return `${toMajor(minor, currency)} ${currency}`; } };
function fillOrder(tpl: string, o: PaidOrder, s: ServerStore, downloads: Download[]): string {
  const items = o.lines.map((l) => `${l.qty} × ${nameOf(s, l.product)}${l.variant ? ` (${l.variant})` : ""}`).join("\n");
  const dl = downloads.map((d) => `${d.name}: ${d.url}`).join("\n");
  return tpl.replace(/\{(order|total|items|downloads|store|email)\}/g, (_m, k: string) => ({ order: o.id, total: money(o.total, o.currency), items, downloads: dl, store: s.name, email: o.email ?? "" } as Record<string, string>)[k] ?? "");
}
export const DEFAULT_RECEIPT = { subject: "Your order from {store}", body: "Thanks for your order!\n\n{items}\n\nTotal: {total}\nOrder: {order}\n\n{downloads}" };
async function orderEmails(o: PaidOrder, s: ServerStore, downloads: Download[]): Promise<void> {
  if (!s.mailer) return;
  const r = s.receipt ?? DEFAULT_RECEIPT;
  if (o.email) await s.mailer({ to: o.email, subject: fillOrder(r.subject, o, s, downloads), text: fillOrder(r.body, o, s, downloads).replace(/\n{3,}/g, "\n\n").trim() + (downloads.length && !r.body.includes("{downloads}") ? `\n\n${downloads.map((d) => `${d.name}: ${d.url}`).join("\n")}` : "") });
  if (s.notify) await s.mailer({ to: s.notify, subject: `New order: ${money(o.total, o.currency)} · ${s.name}`, text: `${fillOrder("{items}\n\nTotal: {total}\nOrder: {order} ({email})", o, s, downloads)}\nPaid with ${o.provider}`, ...(o.email ? { replyTo: o.email } : {}) });
}

/**
 * POST /api/refund { provider, id, amount? } with Authorization: Bearer STORE_ADMIN_KEY.
 * id = the order id from your order email / webhook (Stripe checkout session, Razorpay payment, PayPal order).
 * amount (in the store's currency, e.g. 4.99) refunds part of it; leave it out for all of it.
 */
export async function handleRefund(req: Request, s: ServerStore, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const auth = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!env.STORE_ADMIN_KEY || !auth || !same(auth, env.STORE_ADMIN_KEY)) return json(401, { error: "Refunds need your STORE_ADMIN_KEY" });
  let b: { provider?: string; id?: string; amount?: number | string };
  try { b = JSON.parse(await req.text()) as typeof b; } catch { return json(400, { error: "Send JSON" }); }
  const id = String(b.id ?? "").trim(), amount = b.amount !== undefined && b.amount !== "" ? Number(b.amount) : undefined;
  if (!id || (amount !== undefined && !(amount > 0))) return json(400, { error: "Send the order id (and a positive amount for part of it)" });
  const cur = s.catalog.currency;
  try {
    if (b.provider === "stripe") {
      const r = await pay(s, "stripe", env, f, `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, { method: "GET" }, stripeAuth(env));
      const o = (await r.json().catch(() => ({}))) as { payment_intent?: string };
      if (!r.ok || !o.payment_intent) return json(404, { error: "Stripe doesn't know that order (or it was a subscription: refund the invoice in Stripe)" });
      const body = new URLSearchParams({ payment_intent: o.payment_intent, ...(amount ? { amount: String(toMinor(amount, cur)) } : {}) });
      const x = await form(s, env, f, "https://api.stripe.com/v1/refunds", body);
      return json(200, { ok: true, refund: x.id, status: x.status });
    }
    if (b.provider === "razorpay") {
      const r = await pay(s, "razorpay", env, f, `https://api.razorpay.com/v1/payments/${encodeURIComponent(id)}/refund`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(amount ? { amount: toMinor(amount, cur) } : {}) }, razorpayAuth(env));
      const x = (await r.json().catch(() => ({}))) as { id?: string; status?: string; error?: { description?: string } };
      if (!r.ok) return json(502, { error: x.error?.description ?? `Razorpay answered ${r.status}` });
      return json(200, { ok: true, refund: x.id, status: x.status });
    }
    if (b.provider === "paypal") {
      const r = await pay(s, "paypal", env, f, `${paypalBase(env, s)}/v2/checkout/orders/${encodeURIComponent(id)}`, { method: "GET" }, paypalAuth(env, f));
      const o = (await r.json().catch(() => ({}))) as { purchase_units?: { payments?: { captures?: { id: string }[] } }[] };
      const cap = o.purchase_units?.[0]?.payments?.captures?.[0]?.id;
      if (!r.ok || !cap) return json(404, { error: "PayPal doesn't have a captured payment for that order" });
      const x = await pay(s, "paypal", env, f, `${paypalBase(env, s)}/v2/payments/captures/${cap}/refund`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(amount ? { amount: { value: amount.toFixed(2), currency_code: cur } } : {}) }, paypalAuth(env, f));
      const y = (await x.json().catch(() => ({}))) as { id?: string; status?: string; message?: string };
      if (!x.ok) return json(502, { error: y.message ?? `PayPal answered ${x.status}` });
      return json(200, { ok: true, refund: y.id, status: y.status });
    }
    return json(400, { error: "provider must be stripe, razorpay or paypal" });
  } catch (e) { return json((e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
}

/** Firestore (FIREBASE_SERVICE_ACCOUNT = the service account JSON): one wren_orders document per order, written once. */
let fbToken: { token: string; until: number } | null = null;
async function firestoreToken(env: Env, f: Fetch): Promise<{ token: string; project: string } | null> {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as { client_email: string; private_key: string; project_id: string };
  if (fbToken && fbToken.until > Date.now()) return { token: fbToken.token, project: sa.project_id };
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const jwt = `${head}.${claim}.${b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${head}.${claim}`)))}`;
  const r = await f("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${jwt}` });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !t.access_token) { console.error("wren: Firebase sign-in for orders failed", r.status); return null; }
  fbToken = { token: t.access_token, until: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000 };
  return { token: t.access_token, project: sa.project_id };
}
const fsValue = (v: unknown): Record<string, unknown> => typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === "boolean" ? { booleanValue: v } : v === null || v === undefined ? { nullValue: null }
  : Array.isArray(v) ? { arrayValue: { values: v.map(fsValue) } } : typeof v === "object" ? { mapValue: { fields: Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, fsValue(x)])) } } : { stringValue: String(v) };
async function recordFirestore(o: PaidOrder, env: Env, f: Fetch): Promise<boolean> {
  const t = await firestoreToken(env, f).catch((e: unknown) => { console.error("wren: Firebase orders", e); return null; });
  if (!t) return true;
  const docId = `${o.provider}_${o.id}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 300);
  const r = await f(`https://firestore.googleapis.com/v1/projects/${t.project}/databases/(default)/documents/wren_orders?documentId=${docId}`, { method: "POST", headers: { Authorization: `Bearer ${t.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries({ id: o.id, provider: o.provider, email: (o.email ?? "").toLowerCase(), total: o.total, currency: o.currency, lines: o.lines, paidAt: o.paidAt, status: "paid" }).map(([k, v]) => [k, fsValue(v)])) }) });
  if (r.status === 409) return false; // already saved: this order was handled
  if (!r.ok) console.error("wren: couldn't save the order to Firestore", r.status);
  return true;
}
