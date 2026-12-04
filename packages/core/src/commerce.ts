import { oneClickConn } from "./oneclick.ts";
import type { Collection, Coupon, IntegrationRef, PaymentProvider, Product, ProductVariant, Project, ShippingZone, StateVar, StoreConfig, TaxRate } from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId } from "./walk.ts";

/**
 * v1.0c commerce. The store lives in project.store: products with options + variants, stock, digital goods and
 * subscriptions; coupons; tax rates; shipping zones; payment providers. Prices are minor units (paise, cents).
 * The store keeps a read-only "Products" collection in sync, so grids, lists and one page per product work like
 * any CMS collection, and two variables, "cart" + "order", that the commerce steps update.
 */

export const STORE_COLLECTION = "store_products";
/**
 * v1.0f: payments connect in one click through Wren Connect (Stripe Connect, Razorpay partner OAuth, PayPal partner
 * onboarding). `env` is only for older exports that still carry keys; new stores never ask for them.
 */
export const PAYMENT_INFO: Record<PaymentProvider, { label: string; env: { key: string; label: string }[]; subscriptions: boolean; color: string; note: string }> = {
  stripe: { label: "Stripe", color: "#635BFF", subscriptions: true, note: "Cards, Apple Pay, Google Pay, subscriptions. Paid into your own Stripe account.",
    env: [{ key: "STRIPE_SECRET_KEY", label: "Secret key (sk_live_… or sk_test_…)" }, { key: "STRIPE_WEBHOOK_SECRET", label: "Webhook signing secret (whsec_…)" }] },
  razorpay: { label: "Razorpay", color: "#2B6BE6", subscriptions: true, note: "UPI, cards, netbanking, wallets, subscriptions. Paid into your own Razorpay account.",
    env: [{ key: "RAZORPAY_KEY_ID", label: "Key ID (rzp_live_… or rzp_test_…)" }, { key: "RAZORPAY_KEY_SECRET", label: "Key secret" }, { key: "RAZORPAY_WEBHOOK_SECRET", label: "Webhook secret" }] },
  paypal: { label: "PayPal", color: "#1F4E99", subscriptions: true, note: "PayPal, Pay Later and cards, subscriptions. Paid into your own PayPal business account.",
    env: [{ key: "PAYPAL_CLIENT_ID", label: "Client ID" }, { key: "PAYPAL_CLIENT_SECRET", label: "Client secret" }, { key: "PAYPAL_WEBHOOK_ID", label: "Webhook ID" }, { key: "PAYPAL_ENV", label: "live or sandbox" }] },
};

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AUD", "CAD", "SGD", "AED", "JPY", "CHF", "SEK", "NZD", "ZAR", "BRL", "MXN"];

export function defaultStore(name = "Store"): StoreConfig {
  return {
    enabled: true, name, currency: "INR", products: [], coupons: [],
    tax: { inclusive: true, rates: [{ country: "IN", rate: 18, name: "GST" }] },
    shipping: { zones: [{ id: "zone_home", name: "India", countries: ["IN"], rates: [{ id: "rate_std", name: "Standard", price: 4900, freeOver: 99900, minDays: 3, maxDays: 6 }] }, { id: "zone_world", name: "Rest of world", countries: ["*"], rates: [{ id: "rate_intl", name: "International", price: 199900, minDays: 7, maxDays: 14 }] }] },
    payments: ["razorpay", "stripe"], successPage: "/thank-you", cancelPage: "/cart", defaultCountry: "IN",
  };
}

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
export const storeOf = (p: Project): StoreConfig | undefined => p.store;
export const productById = (p: Project, id: unknown) => p.store?.products.find((x) => x.id === id);
export const storeSlug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
const digits = (cur: string) => (["JPY", "KRW", "VND", "CLP", "ISK"].includes(cur) ? 0 : 2);
export const majorOf = (minor: number, cur: string) => minor / 10 ** digits(cur);
export const minorOf = (major: number, cur: string) => Math.round(major * 10 ** digits(cur));

// ---------------- Variables + the synced collection ----------------

type VF = { key: string; type: "string" | "number" | "boolean" };
const f = (type: VF["type"], keys: string[]): VF[] => keys.map((key) => ({ key, type }));
const CART_FIELDS: VF[] = [...f("string", ["product", "variant", "name", "variantName", "image", "unitText", "totalText"]), ...f("number", ["qty", "unit", "total"])];
const ORDER_FIELDS: VF[] = [...f("number", ["count", "subtotal", "discount", "shipping", "tax", "total"]), ...f("string", ["currency", "subtotalText", "discountText", "shippingText", "taxText", "totalText", "taxLabel", "coupon", "country", "region", "shippingRate", "recurring", "message", "status"]), ...f("boolean", ["ok"])];

function storeVars(p: Project): StateVar[] {
  const have = new Set(p.logic.state.map((s) => s.key));
  const out: StateVar[] = [];
  if (!have.has("cart")) out.push({ key: "cart", type: "list", item: "object", initial: [], fields: CART_FIELDS, persist: "local" });
  if (!have.has("order")) out.push({ key: "order", type: "object", initial: Object.fromEntries(ORDER_FIELDS.map((x) => [x.key, x.type === "number" ? 0 : x.type === "boolean" ? false : ""])), fields: ORDER_FIELDS, persist: "local" });
  return out;
}

function productRow(pr: Product, cur: string): Record<string, unknown> {
  const stock = pr.variants.length ? pr.variants.some((v) => v.stock === undefined || v.stock === null || v.stock > 0) : pr.stock === undefined || pr.stock === null || pr.stock > 0;
  const prices = pr.variants.length ? pr.variants.map((v) => v.price ?? pr.price) : [pr.price];
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const fmt = (n: number) => { try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: cur }).format(majorOf(n, cur)); } catch { return `${cur} ${majorOf(n, cur)}`; } };
  return {
    id: pr.id, name: pr.name, slug: pr.slug, description: pr.description ?? "", image: pr.images[0] ?? "", gallery: pr.images,
    price: majorOf(pr.price, cur), ...(pr.compareAt ? { compareAt: majorOf(pr.compareAt, cur) } : {}), priceText: lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`,
    compareText: pr.compareAt ? fmt(pr.compareAt) : "", kind: pr.kind, inStock: stock, hasOptions: pr.variants.length > 0,
    options: pr.options.map((o) => `${o.name}: ${o.values.join(", ")}`).join(" · "), billing: pr.kind === "subscription" ? `/${pr.interval ?? "month"}` : "",
  };
}

/** Keep the Products collection + the cart/order variables in step with the store. */
export function syncStore(p: Project): Project {
  const st = p.store;
  if (!st) return p;
  const col: Collection = {
    id: STORE_COLLECTION, name: "Products",
    fields: [
      { key: "name", label: "Name", type: "text", required: true }, { key: "slug", label: "Slug", type: "slug" }, { key: "description", label: "Description", type: "longText" },
      { key: "image", label: "Image", type: "image" }, { key: "gallery", label: "Gallery", type: "gallery" }, { key: "price", label: "Price", type: "currency" }, { key: "compareAt", label: "Compare at", type: "currency" },
      { key: "priceText", label: "Price text", type: "text" }, { key: "compareText", label: "Compare text", type: "text" }, { key: "kind", label: "Kind", type: "text" }, { key: "inStock", label: "In stock", type: "boolean" },
      { key: "hasOptions", label: "Has options", type: "boolean" }, { key: "options", label: "Options", type: "text" }, { key: "billing", label: "Billing", type: "text" },
    ],
    seed: st.products.filter((x) => x.active).map((x) => productRow(x, st.currency)),
  };
  const cols = p.data.collections.some((c) => c.id === STORE_COLLECTION) ? p.data.collections.map((c) => (c.id === STORE_COLLECTION ? col : c)) : [...p.data.collections, col];
  const vars = storeVars(p);
  return { ...p, data: { ...p.data, collections: cols }, ...(vars.length ? { logic: { ...p.logic, state: [...p.logic.state, ...vars] } } : {}) };
}

export function enableStore(p: Project): Project {
  return bump(syncStore({ ...p, store: p.store ? { ...p.store, enabled: true } : defaultStore(p.name) }));
}
export function updateStore(p: Project, patch: Partial<StoreConfig>): Project {
  if (!p.store) return p;
  return bump(syncStore({ ...p, store: { ...p.store, ...patch } }));
}

// ---------------- Products ----------------

export function addProduct(p: Project, name = "New product", price = 99900): { project: Project; id: string } {
  if (!p.store) p = enableStore(p);
  const st = p.store!;
  const id = newId("prod");
  let slug = storeSlug(name), i = 2;
  while (st.products.some((x) => x.slug === slug)) slug = `${storeSlug(name)}-${i++}`;
  const pr: Product = { id, name, slug, images: [], price, kind: "physical", options: [], variants: [], taxable: true, active: true, stock: null };
  return { project: updateStore(p, { products: [...st.products, pr] }), id };
}
export function updateProduct(p: Project, id: string, patch: Partial<Product>): Project {
  if (!p.store) return p;
  return updateStore(p, { products: p.store.products.map((x) => (x.id === id ? { ...x, ...patch, ...(patch.name !== undefined && patch.slug === undefined && x.slug === storeSlug(x.name) ? { slug: storeSlug(patch.name) } : {}) } : x)) });
}
export function removeProduct(p: Project, id: string): Project {
  if (!p.store) return p;
  return updateStore(p, { products: p.store.products.filter((x) => x.id !== id), coupons: p.store.coupons.map((c) => (c.products ? { ...c, products: c.products.filter((x) => x !== id) } : c)) });
}

/** Every combination of the options, keeping prices / stock / SKUs of combinations that already existed. */
export function variantsFor(pr: Pick<Product, "options" | "variants" | "id">): ProductVariant[] {
  const opts = pr.options.filter((o) => o.name.trim() && o.values.length);
  if (!opts.length) return [];
  let combos: Record<string, string>[] = [{}];
  for (const o of opts) combos = combos.flatMap((c) => o.values.map((v) => ({ ...c, [o.name]: v })));
  return combos.slice(0, 250).map((options) => {
    const have = pr.variants.find((v) => opts.every((o) => v.options[o.name] === options[o.name]));
    return have ? { ...have, options } : { id: `${pr.id}_${Object.values(options).map(storeSlug).join("_")}`.slice(0, 80), options };
  });
}
export function setOptions(p: Project, id: string, options: Product["options"]): Project {
  const pr = productById(p, id);
  if (!pr) return p;
  return updateProduct(p, id, { options, variants: variantsFor({ ...pr, options }) });
}

// ---------------- Coupons, tax, shipping ----------------

export function addCoupon(p: Project, code = "WELCOME10"): Project {
  if (!p.store) return p;
  let c = code.toUpperCase(), i = 2;
  while (p.store.coupons.some((x) => x.code === c)) c = `${code.toUpperCase()}${i++}`;
  const cp: Coupon = { code: c, kind: "percent", amount: 10, active: true };
  return updateStore(p, { coupons: [...p.store.coupons, cp] });
}
export const updateCoupon = (p: Project, code: string, patch: Partial<Coupon>) => (p.store ? updateStore(p, { coupons: p.store.coupons.map((c) => (c.code === code ? { ...c, ...patch, ...(patch.code ? { code: patch.code.toUpperCase().replace(/\s+/g, "") } : {}) } : c)) }) : p);
export const removeCoupon = (p: Project, code: string) => (p.store ? updateStore(p, { coupons: p.store.coupons.filter((c) => c.code !== code) }) : p);
export const setTaxRates = (p: Project, rates: TaxRate[], inclusive?: boolean) => (p.store ? updateStore(p, { tax: { inclusive: inclusive ?? p.store.tax.inclusive, rates } }) : p);
export const setZones = (p: Project, zones: ShippingZone[]) => (p.store ? updateStore(p, { shipping: { zones } }) : p);

// ---------------- Catalog for the runtime (browser copy hides codes + files) ----------------

export interface CatalogOut {
  currency: string; inclusive: boolean; products: Omit<Product, "file" | "weightGrams">[]; taxes: TaxRate[]; zones: ShippingZone[];
  coupons: Record<string, { kind: Coupon["kind"]; amount: number; minSubtotal?: number; expires?: string; products?: string[] }>; defaultCountry: string;
}
export function catalogOf(st: StoreConfig, browser: boolean): CatalogOut {
  const terms = (c: Coupon) => ({ kind: c.kind, amount: c.amount, ...(c.minSubtotal ? { minSubtotal: c.minSubtotal } : {}), ...(c.expires ? { expires: c.expires } : {}), ...(c.products?.length ? { products: c.products } : {}) });
  return {
    currency: st.currency, inclusive: st.tax.inclusive, taxes: st.tax.rates, zones: st.shipping.zones, defaultCountry: st.defaultCountry,
    products: st.products.filter((x) => x.active).map(({ file: _f, weightGrams: _w, ...rest }) => rest),
    coupons: Object.fromEntries(st.coupons.filter((c) => c.active).map((c) => [browser ? sha256(c.code.toUpperCase()) : c.code.toUpperCase(), terms(c)])),
  };
}

// ---------------- Checks ----------------

export function storeIssues(p: Project): Issue[] {
  const st = p.store;
  const out: Issue[] = [];
  const boxes = p.pages.flatMap((pg) => { const acc: string[] = []; const walk = (n: { id: string; type: string; children?: unknown[] }) => { if (n.type === "block.buyBox") acc.push(n.id); for (const c of (n.children ?? []) as typeof n[]) walk(c); }; walk(pg.root); return acc; });
  if (!st?.enabled) { for (const id of boxes) out.push({ level: "error", path: id, message: "The buy box needs the store turned on (Store)" }); return out; }
  const err = (path: string, message: string) => out.push({ level: "error", path, message });
  const warn = (path: string, message: string) => out.push({ level: "warning", path, message });
  if (!/^[A-Z]{3}$/.test(st.currency)) err("store.currency", "Pick the store's currency");
  if (!st.payments.length) warn("store.payments", "Switch on a payment provider (Stripe, Razorpay or PayPal) so buyers can pay");
  const routes = new Set(p.pages.map((pg) => pg.route));
  if (!routes.has(st.successPage)) warn("store.successPage", `There's no ${st.successPage} page for buyers who just paid`);
  const slugs = new Set<string>();
  st.products.forEach((x, i) => {
    const at = `store.products[${i}]`;
    if (!x.name.trim()) err(at, "A product needs a name");
    if (slugs.has(x.slug)) err(at, `Two products use the slug "${x.slug}"`);
    slugs.add(x.slug);
    if (!(x.price >= 0) || !Number.isInteger(x.price)) err(at, `${x.name}: price must be a whole number of ${st.currency === "INR" ? "paise" : "cents"}`);
    if (x.kind === "subscription" && !st.payments.some((pp) => PAYMENT_INFO[pp].subscriptions)) err(at, `${x.name} is a subscription: switch on a payment provider`);
    if (x.kind === "digital" && !x.file) warn(at, `${x.name} is digital but has no file to deliver`);
    if (x.options.length && !x.variants.length) err(at, `${x.name} has options but no variants`);
  });
  const codes = new Set<string>();
  st.coupons.forEach((c, i) => {
    if (!/^[A-Z0-9_-]{3,32}$/.test(c.code)) err(`store.coupons[${i}]`, `Coupon "${c.code}": 3-32 letters, digits, - or _`);
    if (codes.has(c.code)) err(`store.coupons[${i}]`, `Two coupons use ${c.code}`);
    codes.add(c.code);
    if (c.kind === "percent" && !(c.amount > 0 && c.amount <= 100)) err(`store.coupons[${i}]`, `${c.code}: percent off must be 1-100`);
  });
  if (st.products.some((x) => x.kind === "physical") && !st.shipping.zones.some((z) => z.rates.length)) warn("store.shipping", "Physical products need a shipping zone with a rate");
  // v2.5a
  const em = st.emails;
  if ((em?.receipt || em?.notify?.trim()) && !p.email?.provider) warn("store.emails", "Order emails need Email set up (Project settings → Email) to send");
  if (em?.notify?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.notify.trim())) err("store.emails.notify", `"${em.notify}" isn't an email address`);
  if (st.downloadHours !== undefined && !(st.downloadHours >= 1 && st.downloadHours <= 2160)) err("store.downloadHours", "Download links last 1 hour to 90 days");
  return out;
}

/** Env vars an exported store needs (server-only). One-click payments + Supabase need none of their own: their app keys come with the connections. */
export function storeEnv(p: Project): { key: string; label: string }[] {
  const st = p.store;
  if (!st?.enabled) return [];
  const legacy = st.payments.filter((x) => !oneClickConn(p, x));
  const sb = !!storeSupabase(p);
  return [
    ...legacy.flatMap((x) => PAYMENT_INFO[x].env.map((e) => ({ key: e.key, label: `${PAYMENT_INFO[x].label} (not connected in Wren yet): ${e.label}` }))),
    { key: "ORDERS_WEBHOOK_URL", label: "Optional: paid orders are POSTed here (Zapier, Make, n8n, your server)" },
    ...(sb ? [] : [{ key: "SUPABASE_URL", label: "Optional: save orders + live stock in your Supabase project (run supabase/wren-store.sql once)" }, { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Optional: Supabase service role key (server only, never in the page)" }]),
    { key: "SITE_URL", label: "Your site's address, e.g. https://shop.example.com (return links)" },
    // v2.5a
    ...(st.products.some((x) => x.kind === "digital" && x.file) ? [{ key: "DOWNLOAD_SECRET", label: "Signs download links so they expire (any long random text; without it buyers get the plain file address)" }] : []),
    { key: "STORE_ADMIN_KEY", label: "Lets you refund orders: POST /api/refund with Authorization: Bearer <this> (any long random text)" },
    ...(st.orders === "firebase" ? [{ key: "FIREBASE_SERVICE_ACCOUNT", label: "Firebase service account JSON (Project settings → Service accounts → Generate key): saves orders to Firestore" }] : []),
  ];
}

/** The connected Supabase project that keeps orders + stock (one click: Users → Supabase, or Store → Orders). */
export function storeSupabase(p: Project): { conn: IntegrationRef; ref: string; url: string } | undefined {
  const c = oneClickConn(p, "supabase");
  const ref = c?.config.projectRef;
  return c && ref ? { conn: c, ref, url: `https://${ref}.supabase.co` } : undefined;
}

/** Payment gateways for the server: one-click connections run through Wren Connect with their app key. */
export function storeGateways(p: Project, envName: (c: IntegrationRef) => string): Partial<Record<PaymentProvider, { keyEnv: string; connectUrl: string; publicKey?: string; live?: boolean }>> {
  const out: Partial<Record<PaymentProvider, { keyEnv: string; connectUrl: string; publicKey?: string; live?: boolean }>> = {};
  for (const x of p.store?.payments ?? []) {
    const c = oneClickConn(p, x);
    if (c) out[x] = { keyEnv: `${envName(c)}_WREN_KEY`, connectUrl: c.config.connectUrl ?? "", ...(c.config.publicKey ? { publicKey: c.config.publicKey } : {}), ...(c.config.live ? { live: c.config.live !== "false" } : {}) };
  }
  return out;
}

// ---------------- SHA-256 (sync, so the compiler can hash coupon codes anywhere) ----------------

const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(text: string): string {
  const msg = new TextEncoder().encode(text);
  const len = msg.length, total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 2 ** 32)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15]!, b = w[i - 2]!; w[i] = (w[i - 16]! + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7]! + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h as unknown as number[];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh! + (r(e!, 6) ^ r(e!, 11) ^ r(e!, 25)) + ((e! & f!) ^ (~e! & g!)) + K[i]! + w[i]!) >>> 0;
      const t2 = ((r(a!, 2) ^ r(a!, 13) ^ r(a!, 22)) + ((a! & b!) ^ (a! & c!) ^ (b! & c!))) >>> 0;
      hh = g; g = f; f = e; e = (d! + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a!) >>> 0; h[1] = (h[1]! + b!) >>> 0; h[2] = (h[2]! + c!) >>> 0; h[3] = (h[3]! + d!) >>> 0; h[4] = (h[4]! + e!) >>> 0; h[5] = (h[5]! + f!) >>> 0; h[6] = (h[6]! + g!) >>> 0; h[7] = (h[7]! + hh!) >>> 0;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}

/** supabase/wren-store.sql: orders (buyers read only their own), live stock seeded from the store, one RPC. */
export function storeSql(st: StoreConfig): string {
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const seed = st.products.flatMap((pr) => (pr.variants.length ? pr.variants.filter((v) => v.stock !== undefined && v.stock !== null).map((v) => `(${q(pr.id)}, ${q(v.id)}, ${v.stock})`) : pr.stock !== undefined && pr.stock !== null ? [`(${q(pr.id)}, '', ${pr.stock})`] : []));
  return `-- Wren store tables for your Supabase project. Run once in the SQL editor (safe to run again).
-- Orders are written by your app's server (service role); buyers can only read their own (row-level security).

create table if not exists public.wren_orders (
  id text primary key,
  provider text not null,
  email text,
  total bigint not null,
  currency text not null,
  lines jsonb not null default '[]',
  paid_at timestamptz not null default now()
);
create table if not exists public.wren_stock (
  product text not null,
  variant text not null default '',
  "left" integer not null check ("left" >= 0),
  primary key (product, variant)
);
alter table public.wren_orders enable row level security;
alter table public.wren_stock enable row level security;
drop policy if exists "buyers read their own orders" on public.wren_orders;
create policy "buyers read their own orders" on public.wren_orders for select to authenticated using (lower(email) = lower(auth.jwt() ->> 'email'));

-- Saves an order once and counts its stock down. Returns false when the order was already saved.
create or replace function public.wren_record_order(p jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare l jsonb;
begin
  insert into wren_orders (id, provider, email, total, currency, lines, paid_at)
  values (p->>'id', p->>'provider', p->>'email', (p->>'total')::bigint, p->>'currency', coalesce(p->'lines', '[]'::jsonb), coalesce((p->>'paidAt')::timestamptz, now()))
  on conflict (id) do nothing;
  if not found then return false; end if;
  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    update wren_stock set "left" = greatest(0, "left" - coalesce((l->>'qty')::int, 0))
    where product = l->>'product' and variant = coalesce(l->>'variant', '');
  end loop;
  return true;
end $$;
revoke execute on function public.wren_record_order(jsonb) from public, anon, authenticated;

-- Starting stock from Wren (existing rows are kept, so sales aren't undone).
${seed.length ? `insert into public.wren_stock (product, variant, "left") values\n  ${seed.join(",\n  ")}\non conflict do nothing;` : "-- (no limited stock yet)"}
`;
}

/** The phone app's URL scheme (app.json "scheme"): checkout in the browser hands buyers back through it. */
export function appScheme(p: { name: string }): string {
  return p.name.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^[0-9]+/, "").slice(0, 40) || "app";
}
