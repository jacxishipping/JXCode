/**
 * Store engine from Wren: one pricing function shared by the studio's Preview, the browser and the server, so
 * the total a buyer sees is the total they pay. Money is in minor units (paise, cents) everywhere inside; the
 * cart + order variables get major units (12.5) and ready-made text ("₹1,250.00") for binding.
 * The server never trusts the browser: api/checkout reprices from its own catalog before it charges anything.
 */

export type Provider = "stripe" | "razorpay" | "paypal";
export interface Variant { id: string; options: Record<string, string>; price?: number; sku?: string; stock?: number | null; image?: string }
export interface Product {
  id: string; name: string; slug: string; description?: string; images: string[]; price: number; compareAt?: number;
  kind: "physical" | "digital" | "subscription"; interval?: "week" | "month" | "year"; trialDays?: number;
  sku?: string; stock?: number | null; options: { name: string; values: string[] }[]; variants: Variant[]; taxable: boolean; active: boolean;
}
export interface CouponTerms { kind: "percent" | "fixed" | "freeShipping"; amount: number; minSubtotal?: number; expires?: string; products?: string[] }
export interface Coupon extends CouponTerms { code: string; active: boolean }
export interface TaxRate { country: string; region?: string; rate: number; name?: string; shipping?: boolean }
export interface ShippingRate { id: string; name: string; price: number; freeOver?: number; minDays?: number; maxDays?: number }
export interface Zone { id: string; name: string; countries: string[]; rates: ShippingRate[] }
export interface Catalog {
  currency: string;
  inclusive: boolean;
  products: Product[];
  taxes: TaxRate[];
  zones: Zone[];
  /** Browser copy: SHA-256(code) → terms, so codes aren't listed in the page. The server keeps plain codes. */
  coupons: Record<string, CouponTerms>;
  defaultCountry: string;
}
export interface CartLine { product: string; variant?: string; qty: number }
export interface Where { country?: string; region?: string; rate?: string }
export interface QuoteLine { product: string; variant?: string; name: string; variantName?: string; image?: string; qty: number; unit: number; total: number; kind: Product["kind"]; sku?: string }
export interface Quote {
  currency: string;
  lines: QuoteLine[];
  count: number;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  inclusive: boolean;
  needsShipping: boolean;
  shippingRates: { id: string; name: string; price: number; days?: string }[];
  shippingRate?: string;
  recurring?: { interval: "week" | "month" | "year"; trialDays?: number };
  coupon?: string;
  errors: string[];
}

const MAX_QTY = 999;
export const digits = (currency: string) => { try { return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; } };
export const toMajor = (minor: number, currency: string) => minor / 10 ** digits(currency);
export const toMinor = (major: number, currency: string) => Math.round(major * 10 ** digits(currency));
export function money(minor: number, currency: string, locale?: string): string {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(toMajor(minor, currency)); } catch { return `${currency} ${toMajor(minor, currency).toFixed(2)}`; }
}

export const productOf = (c: Catalog, id: unknown) => c.products.find((p) => p.id === id || p.slug === id);
export const variantName = (v: Variant | undefined) => (v ? Object.values(v.options).join(" / ") : undefined);
/** The variant for chosen options ({ Size: "M", Color: "Red" }), or by id. */
export function findVariant(p: Product, v: unknown): Variant | undefined {
  if (!p.variants.length || v === undefined || v === null || v === "") return undefined;
  if (typeof v === "string") return p.variants.find((x) => x.id === v || variantName(x)?.toLowerCase() === v.toLowerCase());
  if (typeof v === "object") { const want = v as Record<string, unknown>; return p.variants.find((x) => Object.entries(x.options).every(([k, val]) => String(want[k] ?? "") === val)); }
  return undefined;
}

function taxRateFor(c: Catalog, country: string, region?: string): TaxRate | undefined {
  const cc = country.toUpperCase();
  return c.taxes.find((t) => t.country.toUpperCase() === cc && !!region && t.region?.toLowerCase() === region.toLowerCase())
    ?? c.taxes.find((t) => t.country.toUpperCase() === cc && !t.region)
    ?? c.taxes.find((t) => t.country === "*");
}
function zoneFor(c: Catalog, country: string): Zone | undefined {
  const cc = country.toUpperCase();
  return c.zones.find((z) => z.countries.some((x) => x.toUpperCase() === cc)) ?? c.zones.find((z) => z.countries.includes("*"));
}

/** Price a cart. `coupon` = the code + its terms (the server looks terms up by code itself). `today` = YYYY-MM-DD. */
export function quote(c: Catalog, cart: CartLine[], where: Where = {}, coupon?: { code: string; terms: CouponTerms }, today = new Date().toISOString().slice(0, 10)): Quote {
  const errors: string[] = [];
  const lines: QuoteLine[] = [];
  for (const l of cart.slice(0, 100)) {
    const p = productOf(c, l.product);
    const qty = Math.min(MAX_QTY, Math.max(0, Math.floor(Number(l.qty) || 0)));
    if (!p || !p.active) { errors.push("A product in your cart isn't for sale any more"); continue; }
    if (!qty) continue;
    const v = findVariant(p, l.variant);
    if (p.variants.length && !v) { errors.push(`Pick ${p.options.map((o) => o.name.toLowerCase()).join(" + ") || "an option"} for ${p.name}`); continue; }
    const stock = v ? v.stock : p.stock;
    const already = lines.filter((x) => x.product === p.id && x.variant === v?.id).reduce((n, x) => n + x.qty, 0);
    if (stock !== undefined && stock !== null && already + qty > stock) errors.push(stock <= 0 ? `${p.name}${v ? ` (${variantName(v)})` : ""} is sold out` : `Only ${stock} left of ${p.name}${v ? ` (${variantName(v)})` : ""}`);
    const unit = Math.max(0, Math.round(v?.price ?? p.price));
    lines.push({ product: p.id, ...(v ? { variant: v.id, variantName: variantName(v) } : {}), name: p.name, ...(v?.image ?? p.images[0] ? { image: v?.image ?? p.images[0] } : {}), qty, unit, total: unit * qty, kind: p.kind, ...(v?.sku ?? p.sku ? { sku: v?.sku ?? p.sku } : {}) });
  }
  // Subscriptions check out on their own, one billing period per checkout.
  const subs = lines.filter((x) => x.kind === "subscription");
  let recurring: Quote["recurring"];
  if (subs.length) {
    const ps = subs.map((x) => productOf(c, x.product)!);
    const iv = new Set(ps.map((p) => p.interval ?? "month"));
    if (subs.length !== lines.length) errors.push("Subscriptions check out on their own: buy other items separately");
    else if (iv.size > 1) errors.push("Subscriptions with different billing periods check out separately");
    const trial = Math.max(0, ...ps.map((p) => p.trialDays ?? 0));
    recurring = { interval: ps[0]!.interval ?? "month", ...(trial ? { trialDays: trial } : {}) };
  }
  const subtotal = lines.reduce((s, x) => s + x.total, 0);
  // Coupon.
  let discount = 0, freeShip = false, couponCode: string | undefined;
  if (coupon) {
    const t = coupon.terms;
    const eligible = lines.filter((x) => !t.products?.length || t.products.includes(x.product));
    const base = eligible.reduce((s, x) => s + x.total, 0);
    if (t.expires && t.expires < today) errors.push(`The code ${coupon.code} has expired`);
    else if (t.minSubtotal && subtotal < t.minSubtotal) errors.push(`${coupon.code} needs ${money(t.minSubtotal, c.currency)} or more`);
    else if (!eligible.length) errors.push(`${coupon.code} doesn't apply to these items`);
    else {
      couponCode = coupon.code;
      if (t.kind === "percent") discount = Math.round(base * Math.min(100, Math.max(0, t.amount)) / 100);
      else if (t.kind === "fixed") discount = Math.min(base, Math.max(0, Math.round(t.amount)));
      else freeShip = true;
    }
  }
  const afterDiscount = subtotal - discount;
  // Shipping.
  const needsShipping = lines.some((x) => x.kind === "physical");
  const country = (where.country || c.defaultCountry || "US").toUpperCase();
  let shipping = 0, shippingRate: string | undefined;
  let rates: Quote["shippingRates"] = [];
  if (needsShipping) {
    const z = zoneFor(c, country);
    if (!z || !z.rates.length) errors.push(`We don't ship to ${country} yet`);
    else {
      rates = z.rates.map((r) => ({ id: r.id, name: r.name, price: r.freeOver !== undefined && afterDiscount >= r.freeOver ? 0 : r.price, ...(r.minDays || r.maxDays ? { days: r.minDays && r.maxDays && r.minDays !== r.maxDays ? `${r.minDays}-${r.maxDays} days` : `${r.maxDays ?? r.minDays} days` } : {}) }));
      const pick = rates.find((r) => r.id === where.rate) ?? rates[0]!;
      shippingRate = pick.id;
      shipping = freeShip ? 0 : pick.price;
    }
  }
  // Tax: on taxable items after their share of the discount (+ shipping where the rate says so).
  const rate = taxRateFor(c, country, where.region);
  let tax = 0;
  if (rate && rate.rate > 0) {
    const taxableSub = lines.filter((x) => productOf(c, x.product)?.taxable !== false).reduce((s, x) => s + x.total, 0);
    const share = subtotal ? taxableSub / subtotal : 0;
    const base = Math.max(0, taxableSub - Math.round(discount * share)) + (rate.shipping ? shipping : 0);
    tax = c.inclusive ? Math.round(base - base / (1 + rate.rate / 100)) : Math.round(base * rate.rate / 100);
  }
  const total = Math.max(0, afterDiscount + shipping + (c.inclusive ? 0 : tax));
  return {
    currency: c.currency, lines, count: lines.reduce((n, x) => n + x.qty, 0), subtotal, discount, shipping, tax, total, inclusive: c.inclusive, needsShipping,
    shippingRates: rates, ...(shippingRate ? { shippingRate } : {}), ...(recurring ? { recurring } : {}), ...(couponCode ? { coupon: couponCode } : {}), errors: [...new Set(errors)],
  };
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
export const normCode = (code: string) => code.trim().toUpperCase();

// ---------------- The cart + order variables ----------------

export type Row = Record<string, unknown>;
/** What the "order" variable holds: totals in major units + text, the buyer's choices and the message to show. */
export function orderState(q: Quote, prev: Row = {}): Row {
  const t = (n: number) => money(n, q.currency);
  return {
    count: q.count, currency: q.currency,
    subtotal: toMajor(q.subtotal, q.currency), discount: toMajor(q.discount, q.currency), shipping: toMajor(q.shipping, q.currency), tax: toMajor(q.tax, q.currency), total: toMajor(q.total, q.currency),
    subtotalText: t(q.subtotal), discountText: q.discount ? `-${t(q.discount)}` : "", shippingText: q.needsShipping ? (q.shipping ? t(q.shipping) : "Free") : "", taxText: q.tax ? t(q.tax) : "", totalText: t(q.total),
    taxLabel: q.inclusive ? "Includes tax" : "Tax",
    coupon: q.coupon ?? "", couponTerms: q.coupon ? prev.couponTerms ?? null : null,
    country: String(prev.country ?? ""), region: String(prev.region ?? ""), shippingRate: q.shippingRate ?? "",
    shippingOptions: q.shippingRates.map((r) => ({ id: r.id, name: r.name, price: toMajor(r.price, q.currency), priceText: r.price ? t(r.price) : "Free", days: r.days ?? "" })),
    recurring: q.recurring ? `every ${q.recurring.interval}${q.recurring.trialDays ? `, ${q.recurring.trialDays}-day free trial` : ""}` : "",
    message: q.errors[0] ?? String(prev.notice ?? ""), notice: "", ok: q.errors.length === 0 && q.count > 0,
    status: String(prev.status ?? ""),
  };
}
export function cartRows(q: Quote): Row[] {
  return q.lines.map((l) => ({ product: l.product, variant: l.variant ?? "", name: l.name, variantName: l.variantName ?? "", image: l.image ?? "", qty: l.qty, unit: toMajor(l.unit, q.currency), total: toMajor(l.total, q.currency), unitText: money(l.unit, q.currency), totalText: money(l.total, q.currency) }));
}
const linesOf = (rows: unknown): CartLine[] => (Array.isArray(rows) ? rows : []).filter((r): r is Row => !!r && typeof r === "object").map((r) => ({ product: String(r.product ?? ""), ...(r.variant ? { variant: String(r.variant) } : {}), qty: Number(r.qty) || 0 }));
const couponOf = (o: Row) => (o.coupon && o.couponTerms && typeof o.couponTerms === "object" ? { code: String(o.coupon), terms: o.couponTerms as CouponTerms } : undefined);

/** Recompute both variables from the cart lines + the buyer's choices. */
export function reprice(c: Catalog, cart: unknown, order: unknown, patch: Row = {}): { cart: Row[]; order: Row } {
  const o = { ...((order && typeof order === "object" ? order : {}) as Row), ...patch };
  const q = quote(c, linesOf(cart), { country: String(o.country ?? "") || c.defaultCountry, region: String(o.region ?? ""), rate: String(o.shippingRate ?? "") }, couponOf(o));
  return { cart: cartRows(q), order: orderState(q, o) };
}
export function addLine(c: Catalog, cart: unknown, order: unknown, product: unknown, variant: unknown, qty: unknown) {
  const p = productOf(c, product);
  const lines = linesOf(cart);
  if (!p) return { ...reprice(c, lines, order), order: { ...reprice(c, lines, order).order, message: "That product isn't in the store" } };
  const v = findVariant(p, variant);
  const n = Math.max(1, Math.floor(Number(qty ?? 1) || 1));
  const at = lines.findIndex((l) => l.product === p.id && (l.variant ?? "") === (v?.id ?? (p.variants.length ? String(variant ?? "") : "")));
  if (at >= 0) lines[at] = { ...lines[at]!, qty: lines[at]!.qty + n };
  else lines.push({ product: p.id, ...(v ? { variant: v.id } : {}), qty: n });
  return reprice(c, lines, order);
}
export function setLineQty(c: Catalog, cart: unknown, order: unknown, index: unknown, qty: unknown) {
  const lines = linesOf(cart);
  const i = Math.floor(Number(index));
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (i >= 0 && i < lines.length) { if (n) lines[i] = { ...lines[i]!, qty: n }; else lines.splice(i, 1); }
  return reprice(c, lines, order);
}
export async function withCoupon(c: Catalog, cart: unknown, order: unknown, code: unknown) {
  const k = normCode(String(code ?? ""));
  if (!k) return reprice(c, cart, order, { coupon: "", couponTerms: null });
  const terms = c.coupons[await sha256Hex(k)];
  if (!terms) { const r = reprice(c, cart, order, { coupon: "", couponTerms: null }); return { ...r, order: { ...r.order, message: `${k} isn't a valid code` } }; }
  const r = reprice(c, cart, order, { coupon: k, couponTerms: terms });
  return { ...r, order: { ...r.order, message: r.order.coupon ? `${k} applied` : r.order.message } };
}

// ---------------- Checkout (browser side) ----------------

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open(): void; on(ev: string, f: (r: unknown) => void): void } } }

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script"); s.src = src; s.async = true;
    s.onload = () => resolve(); s.onerror = () => reject(new Error("Couldn't load the payment window"));
    document.head.appendChild(s);
  });
}

export interface CheckoutStart { url?: string; razorpay?: { key: string; order?: string; subscription?: string; amount: number; currency: string; name: string; email?: string }; error?: string }

/**
 * Start paying: the server reprices and creates the payment, then we go to Stripe / PayPal or open Razorpay.
 * Resolves with "redirect" (we're leaving the page) or "paid" (Razorpay verified on the server).
 */
export async function startCheckout(provider: Provider | undefined, cart: unknown, order: unknown, email?: string, base = ""): Promise<"redirect" | "paid"> {
  const o = (order && typeof order === "object" ? order : {}) as Row;
  const res = await fetch(`${base}/api/checkout`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, lines: linesOf(cart), coupon: o.coupon || undefined, country: o.country || undefined, region: o.region || undefined, rate: o.shippingRate || undefined, email: email || undefined, origin: location.origin }) });
  const body = (await res.json().catch(() => ({}))) as CheckoutStart;
  if (!res.ok || body.error) throw new Error(body.error ?? `Checkout failed (${res.status})`);
  if (body.url) { location.assign(body.url); return "redirect"; }
  if (body.razorpay) {
    await loadScript("https://checkout.razorpay.com/v1/checkout.js");
    const r = body.razorpay;
    return new Promise((resolve, reject) => {
      const rz = new window.Razorpay!({
        key: r.key, ...(r.subscription ? { subscription_id: r.subscription } : { order_id: r.order, amount: r.amount, currency: r.currency }), name: r.name, ...(r.email ? { prefill: { email: r.email } } : {}),
        handler: async (pay: Record<string, string>) => {
          const v = await fetch(`${base}/api/checkout/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "razorpay", ...pay }) });
          if (v.ok) resolve("paid"); else reject(new Error("We couldn't confirm the payment. If you were charged, contact us."));
        },
        modal: { ondismiss: () => reject(new Error("Payment cancelled")) },
      });
      rz.on("payment.failed", () => reject(new Error("The payment didn't go through")));
      rz.open();
    });
  }
  throw new Error("Checkout isn't set up");
}

/** On the success page: PayPal sends buyers back with ?token=…; capture it once. */
export async function finishReturn(base = "", app = ""): Promise<"paid" | "none" | "failed"> {
  const how = await settle(base);
  // Paid from the phone app: hand the buyer back to it (only this app's own scheme).
  const back = new URLSearchParams(location.search).get("app");
  if (app && back === app && how !== "none") location.replace(`${app}://checkout?result=${how}`);
  return how;
}

async function settle(base: string): Promise<"paid" | "none" | "failed"> {
  const q = new URLSearchParams(location.search);
  const token = q.get("token");
  const provider = q.get("provider");
  const sub = q.get("subscription_id");
  if (provider === "paypal-sub" && sub) {
    const r = await fetch(`${base}/api/checkout/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "paypal-sub", subscription: sub }) });
    return r.ok ? "paid" : "failed";
  }
  const session = q.get("session_id");
  if (session && provider !== "paypal") {
    // Stripe: ask the server, which asks Stripe (no webhook needed for one-click stores).
    const r = await fetch(`${base}/api/checkout/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "stripe", session }) }).catch(() => null);
    return r?.status === 402 ? "failed" : "paid";
  }
  if (provider !== "paypal" || !token) return "none";
  const r = await fetch(`${base}/api/checkout/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "paypal", order: token }) });
  return r.ok ? "paid" : "failed";
}

// ---------------- A signed-in buyer's orders (Supabase, row-level security: only their own) ----------------

export async function myOrders(c: Catalog, url: string | undefined, anonKey: string | undefined, token: string | null | undefined): Promise<Row[]> {
  if (!url || !anonKey || !token) return [];
  const r = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/wren_orders?select=id,provider,total,currency,lines,paid_at&order=paid_at.desc&limit=100`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Couldn't load your orders (${r.status})`);
  const rows = (await r.json()) as { id: string; provider: string; total: number; currency: string; lines: CartLine[]; paid_at: string }[];
  return rows.map((o) => ordersRow(c, o.id, o.provider, o.total, o.currency, o.lines, o.paid_at));
}
/** v2.5a: the signed-in buyer's orders from Firestore (wren_orders, rules let people read only their own). */
export async function myOrdersFirestore(c: Catalog, projectId: string | undefined, token: string | null | undefined, email: string | undefined): Promise<Row[]> {
  if (!projectId || !token || !email) return [];
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "wren_orders" }], where: { fieldFilter: { field: { fieldPath: "email" }, op: "EQUAL", value: { stringValue: email.toLowerCase() } } }, limit: 100 } }) });
  if (!r.ok) throw new Error(`Couldn't load your orders (${r.status})`);
  const val = (v: Record<string, unknown> | undefined): unknown => !v ? undefined : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue
    : "arrayValue" in v ? (((v.arrayValue as { values?: Record<string, unknown>[] }).values ?? []).map(val)) : "mapValue" in v ? Object.fromEntries(Object.entries((v.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields ?? {}).map(([k, x]) => [k, val(x)])) : null;
  const docs = ((await r.json()) as { document?: { fields: Record<string, Record<string, unknown>> } }[]).filter((d) => d.document).map((d) => Object.fromEntries(Object.entries(d.document!.fields).map(([k, x]) => [k, val(x)])) as { id: string; provider: string; total: number; currency: string; lines: CartLine[]; paidAt: string });
  return docs.sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt))).map((o) => ordersRow(c, o.id, o.provider, o.total, o.currency, o.lines ?? [], String(o.paidAt ?? "")));
}
export function ordersRow(c: Catalog, id: string, provider: string, total: number, currency: string, lines: { product?: string; name?: string; qty: number; variant?: string }[], at: string): Row {
  const items = lines.map((l) => { const p = l.product ? productOf(c, l.product) : undefined; const v = p ? findVariant(p, l.variant) : undefined; return `${l.name ?? p?.name ?? "Item"}${v ? ` (${variantName(v)})` : ""} × ${l.qty}`; }).join(", ");
  return { id, provider, total: toMajor(total, currency), totalText: money(total, currency), date: at.slice(0, 10), items, count: lines.reduce((n, l) => n + (Number(l.qty) || 0), 0), status: "paid" };
}
