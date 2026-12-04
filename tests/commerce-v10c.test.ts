import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { createHash, createHmac } from "node:crypto";
import { catalogOf, removeProduct, sha256, storeIssues, updateStore, validateProject, variantsFor } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { addLine, money, quote, reprice, setLineQty, withCoupon, type Catalog } from "../packages/compiler-react/runtime/commerce.ts";
import { shopProject } from "./fixtures/v10c.ts";

const SHOP = shopProject();
const cat = (browser = false) => catalogOf(SHOP.project.store!, browser) as unknown as Catalog;
const plain = (code: string) => ({ code, terms: catalogOf(SHOP.project.store!, false).coupons[code]! });

test("core: store setup, synced collection, variables, variants", () => {
  const { project: p, ids } = shopProject();
  assert.deepEqual(validateProject(p).filter((i) => i.level !== "info").map((i) => i.message), []);
  const col = p.data.collections.find((c) => c.id === "store_products")!;
  assert.deepEqual(col.seed!.map((r) => r.name), ["Studio Tee", "Glaze Handbook", "Studio Membership"]);
  assert.equal(col.seed![0]!.priceText, "₹799.00 – ₹899.00");
  assert.equal(col.seed![2]!.billing, "/month");
  assert.ok(p.logic.state.some((s) => s.key === "cart" && s.persist === "local") && p.logic.state.some((s) => s.key === "order"));
  const tee = p.store!.products.find((x) => x.id === ids.tee)!;
  assert.equal(tee.variants.length, 3);
  // Adding an option keeps existing variant prices + stock.
  const more = variantsFor({ ...tee, options: [...tee.options, { name: "Colour", values: ["Ash", "Clay"] }] });
  assert.equal(more.length, 6);
  // Removing a product drops it from the collection.
  assert.equal(removeProduct(p, ids.ebook).data.collections.find((c) => c.id === "store_products")!.seed!.length, 2);
  // Checks: subscriptions need Stripe, slugs unique.
  const none = updateStore(p, { payments: [] });
  assert.ok(storeIssues(none).some((i) => i.message.includes("switch on a payment provider")));
  assert.equal(storeIssues(updateStore(p, { payments: ["razorpay"] })).length, 0, "Razorpay does subscriptions too");
  // A buy box without the store is flagged.
  assert.ok(storeIssues({ ...p, store: { ...p.store!, enabled: false } }).some((i) => i.message.includes("buy box")));
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  for (const t of ["a".repeat(1000), "₹ coupon ✓", "x".repeat(55), "y".repeat(56), "z".repeat(64)]) assert.equal(sha256(t), createHash("sha256").update(t).digest("hex"));
});

test("pricing: GST included, free shipping, coupons, stock, options", () => {
  const { ids } = SHOP;
  const c = cat();
  // Tee M ₹799 + ebook ₹499, GST 18% inside the price, ₹49 shipping under ₹999 … here it's ₹1298, so free.
  const q = quote(c, [{ product: ids.tee, variant: "M", qty: 1 }, { product: ids.ebook, qty: 1 }], { country: "IN" });
  assert.equal(q.subtotal, 129800);
  assert.equal(q.shipping, 0);
  assert.equal(q.tax, Math.round(129800 - 129800 / 1.18));
  assert.equal(q.total, 129800);
  assert.deepEqual(q.errors, []);
  // Under the threshold: shipping is charged.
  assert.equal(quote(c, [{ product: ids.tee, variant: "S", qty: 1 }], { country: "IN" }).shipping, 4900);
  // Abroad: international rate, no GST rate for US.
  const us = quote(c, [{ product: ids.tee, variant: "S", qty: 1 }], { country: "US" });
  assert.equal(us.shipping, 199900);
  assert.equal(us.tax, 0);
  // 10% off, fixed ₹200 needs ₹1000+, expired code.
  assert.equal(quote(c, [{ product: ids.tee, variant: "L", qty: 1 }], {}, plain("SAVE10")).discount, 8990);
  assert.match(quote(c, [{ product: ids.ebook, qty: 1 }], {}, plain("FLAT200")).errors[0]!, /needs ₹1,000.00/);
  assert.equal(quote(c, [{ product: ids.ebook, qty: 3 }], {}, plain("FLAT200")).discount, 20000);
  assert.match(quote(c, [{ product: ids.ebook, qty: 1 }], {}, plain("OLD"), "2026-11-06").errors[0]!, /expired/);
  // Stock: only 2 M tees.
  assert.match(quote(c, [{ product: ids.tee, variant: "M", qty: 3 }]).errors[0]!, /Only 2 left of Studio Tee \(M\)/);
  // Options required.
  assert.match(quote(c, [{ product: ids.tee, qty: 1 }]).errors[0]!, /Pick size for Studio Tee/);
  // Subscriptions on their own, with the trial.
  const sub = quote(c, [{ product: ids.member, qty: 1 }]);
  assert.deepEqual(sub.recurring, { interval: "month", trialDays: 7 });
  assert.equal(sub.needsShipping, false);
  assert.match(quote(c, [{ product: ids.member, qty: 1 }, { product: ids.ebook, qty: 1 }]).errors[0]!, /Subscriptions check out on their own/);
  // Tax added on top when prices exclude it.
  const ex = { ...c, inclusive: false };
  const qe = quote(ex, [{ product: ids.ebook, qty: 2 }], { country: "IN" });
  assert.equal(qe.tax, Math.round(99800 * 0.18));
  assert.equal(qe.total, 99800 + qe.tax);
  assert.equal(money(129800, "INR", "en-IN"), "₹1,298.00");
  assert.equal(money(1200, "JPY", "en"), "¥1,200");
});

test("cart variables: add, merge, change, coupon by hash, ship abroad", async () => {
  const { ids } = SHOP;
  const c = cat(true);
  assert.ok(!JSON.stringify(c).includes("SAVE10") && !JSON.stringify(c).includes("glaze.pdf"), "browser catalog hides codes + files");
  let r = addLine(c, [], {}, ids.tee, "M", 1);
  r = addLine(c, r.cart, r.order, ids.tee, "M", 1);
  assert.equal(r.cart.length, 1);
  assert.equal(r.cart[0]!.qty, 2);
  assert.equal(r.cart[0]!.variantName, "M");
  assert.equal(r.order.totalText, "₹1,598.00");
  assert.equal(r.order.ok, true);
  r = addLine(c, r.cart, r.order, ids.tee, "M", 1);
  assert.match(String(r.order.message), /Only 2 left/);
  assert.equal(r.order.ok, false);
  r = setLineQty(c, r.cart, r.order, 0, 1);
  assert.equal(r.order.ok, true);
  r = await withCoupon(c, r.cart, r.order, "save10");
  assert.equal(r.order.coupon, "SAVE10");
  assert.equal(r.order.message, "SAVE10 applied");
  assert.equal(r.order.discountText, "-₹79.90");
  const bad = await withCoupon(c, r.cart, r.order, "NOPE");
  assert.equal(bad.order.message, "NOPE isn't a valid code");
  const us = reprice(c, r.cart, r.order, { country: "US" });
  assert.equal(us.order.country, "US");
  assert.equal((us.order.shippingOptions as { name: string }[])[0]!.name, "International");
  assert.equal(us.order.coupon, "SAVE10", "coupon survives a reprice");
  assert.equal(setLineQty(c, us.cart, us.order, 0, 0).cart.length, 0);
});

// ---------------- the exported server functions, against fake payment APIs ----------------

let runs = 0;
async function bundled() {
  const { project, ids } = shopProject();
  const dir = `/tmp/wren-v10c-${process.pid}-${++runs}`;
  rmSync(dir, { recursive: true, force: true });
  const { files } = compileReact(project, undefined, { today: "2026-11-06" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  const out: Record<string, { POST(r: Request): Promise<Response> }> = {};
  for (const n of ["checkout", "checkout/verify", "commerce-webhook"]) {
    await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", outfile: join(dir, `${n.replace("/", "-")}.mjs`), logLevel: "error" });
    out[n] = await import(join(dir, `${n.replace("/", "-")}.mjs`));
  }
  return { fns: out, ids, files };
}
type Call = { url: string; method: string; headers: Record<string, string>; body: string };
function fakeFetch(answer: (c: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const g = globalThis as { fetch: typeof fetch };
  const real = g.fetch;
  g.fetch = (async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? "" };
    calls.push(c);
    const a = answer(c);
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { calls, restore: () => { g.fetch = real; } };
}
const post = (fn: { POST(r: Request): Promise<Response> }, body: unknown, headers: Record<string, string> = {}) =>
  fn.POST(new Request("https://kiln.example/api/x", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://kiln.example", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

test("checkout: Stripe session from server prices, coupon, shipping, subscription", async () => {
  const { fns, ids } = await bundled();
  delete env.SITE_URL;
  delete env.STRIPE_SECRET_KEY;
  const miss = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 1 }] });
  assert.equal(miss.status, 500);
  assert.match(((await miss.json()) as any).error, /STRIPE_SECRET_KEY/);
  env.STRIPE_SECRET_KEY = "sk_test_123";
  const f = fakeFetch((c) => (c.url.endsWith("/v1/coupons") ? { body: { id: "co_1" } } : { body: { id: "cs_1", url: "https://checkout.stripe.com/c/cs_1" } }));
  try {
    const r = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.tee, variant: "L", qty: 2, price: 1 }], coupon: "save10", country: "IN", email: "a@b.co" });
    const b = (await r.json()) as any;
    assert.equal(r.status, 200, JSON.stringify(b));
    assert.equal(b.url, "https://checkout.stripe.com/c/cs_1");
    const coupon = new URLSearchParams(f.calls[0]!.body);
    assert.equal(coupon.get("amount_off"), "17980");
    const s = new URLSearchParams(f.calls[1]!.body);
    assert.equal(f.calls[1]!.headers.Authorization, "Bearer sk_test_123");
    assert.equal(s.get("mode"), "payment");
    assert.equal(s.get("line_items[0][price_data][unit_amount]"), "89900", "server price, not the browser's");
    assert.equal(s.get("line_items[0][quantity]"), "2");
    assert.equal(s.get("line_items[0][price_data][product_data][name]"), "Studio Tee (L)");
    assert.equal(s.get("discounts[0][coupon]"), "co_1");
    assert.equal(s.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), "0");
    assert.equal(s.get("success_url"), "https://kiln.example/thank-you?session_id={CHECKOUT_SESSION_ID}");
    assert.equal(s.get("customer_email"), "a@b.co");
    assert.equal(s.get("line_items[1][price_data][unit_amount]"), null, "GST is inside the price: no tax line");
    f.calls.length = 0;
    const sub = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.member, qty: 1 }] });
    assert.equal(sub.status, 200);
    const ss = new URLSearchParams(f.calls[0]!.body);
    assert.equal(ss.get("mode"), "subscription");
    assert.equal(ss.get("line_items[0][price_data][recurring][interval]"), "month");
    assert.equal(ss.get("subscription_data[trial_period_days]"), "7");
    // Refusals.
    assert.equal((await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.tee, variant: "M", qty: 5 }] })).status, 409);
    assert.equal((await post(fns.checkout!, { provider: "stripe", lines: [] })).status, 400);
    assert.equal((await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 1 }], coupon: "FAKE" })).status, 400);
    assert.equal((await post(fns.checkout!, { provider: "bitcoin", lines: [{ product: ids.ebook, qty: 1 }] })).status, 400);
    assert.match(((await (await post(fns.checkout!, { provider: "razorpay", lines: [{ product: ids.member, qty: 1 }], coupon: "SAVE10" })).json()) as any).error, /Coupons work on Stripe subscriptions/);
  } finally { f.restore(); }
});

test("checkout: Razorpay order + signature check, PayPal order + capture", async () => {
  const { fns, ids } = await bundled();
  env.RAZORPAY_KEY_ID = "rzp_test_1"; env.RAZORPAY_KEY_SECRET = "rz-secret";
  env.PAYPAL_CLIENT_ID = "pp-id"; env.PAYPAL_CLIENT_SECRET = "pp-secret"; delete env.PAYPAL_ENV;
  env.ORDERS_WEBHOOK_URL = "https://hooks.example/orders";
  const f = fakeFetch((c) => {
    if (c.url.includes("razorpay.com/v1/orders")) return { body: { id: "order_9" } };
    if (c.url.endsWith("/v1/oauth2/token")) return { body: { access_token: "pp-token" } };
    if (c.url.endsWith("/v2/checkout/orders")) return { body: { id: "PP123ABC", links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/checkoutnow?token=PP123ABC" }] } };
    if (c.url.endsWith("/capture")) return { body: { status: "COMPLETED", payer: { email_address: "p@b.co" }, purchase_units: [{ custom_id: JSON.stringify([[ids.ebook, "", 1]]), payments: { captures: [{ amount: { value: "499.00", currency_code: "INR" } }] } }] } };
    return { body: {} };
  });
  try {
    const r = (await (await post(fns.checkout!, { provider: "razorpay", lines: [{ product: ids.ebook, qty: 1 }, { product: ids.tee, variant: "S", qty: 1 }], email: "b@b.co" })).json()) as any;
    assert.deepEqual(r.razorpay, { key: "rzp_test_1", order: "order_9", amount: 49900 + 79900, currency: "INR", name: "Kiln & Co", email: "b@b.co" });
    const rz = JSON.parse(f.calls[0]!.body);
    assert.equal(rz.amount, 129800);
    assert.equal(f.calls[0]!.headers.Authorization, `Basic ${btoa("rzp_test_1:rz-secret")}`);
    const good = createHmac("sha256", "rz-secret").update("order_9|pay_1").digest("hex");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_order_id: "order_9", razorpay_payment_id: "pay_1", razorpay_signature: good })).status, 200);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_order_id: "order_9", razorpay_payment_id: "pay_2", razorpay_signature: good })).status, 400);
    f.calls.length = 0;
    const pp = (await (await post(fns.checkout!, { provider: "paypal", lines: [{ product: ids.tee, variant: "S", qty: 1 }], coupon: "SAVE10" })).json()) as any;
    assert.equal(pp.url, "https://www.sandbox.paypal.com/checkoutnow?token=PP123ABC");
    const order = JSON.parse(f.calls[1]!.body);
    const amt = order.purchase_units[0].amount;
    assert.equal(amt.value, "768.10");
    assert.equal(amt.breakdown.item_total.value, "799.00");
    assert.equal(amt.breakdown.discount.value, "79.90");
    assert.equal(amt.breakdown.shipping.value, "49.00");
    assert.equal(order.application_context.return_url, "https://kiln.example/thank-you?provider=paypal");
    assert.ok(f.calls[0]!.url.startsWith("https://api-m.sandbox.paypal.com"));
    f.calls.length = 0;
    assert.equal((await post(fns["checkout/verify"]!, { provider: "paypal", order: "PP123ABC" })).status, 200);
    const hook = f.calls.find((c) => c.url === "https://hooks.example/orders")!;
    const sent = JSON.parse(hook.body);
    assert.equal(sent.order.total, 49900);
    assert.equal(sent.order.email, "p@b.co");
    assert.deepEqual(sent.files, ["https://files.example.com/glaze.pdf"], "digital files go out with the order");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "paypal", order: "../../x" })).status, 400);
  } finally { f.restore(); }
});

test("webhooks: Stripe + Razorpay signatures", async () => {
  const { fns, ids } = await bundled();
  env.STRIPE_WEBHOOK_SECRET = "whsec_test"; env.RAZORPAY_WEBHOOK_SECRET = "rz-hook"; env.ORDERS_WEBHOOK_URL = "https://hooks.example/orders";
  const f = fakeFetch(() => ({ body: {} }));
  try {
    const ev = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_1", payment_status: "paid", amount_total: 49900, currency: "inr", customer_details: { email: "s@b.co" }, metadata: { wren_lines: JSON.stringify([[ids.ebook, "", 1]]) } } } });
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_test").update(`${t}.${ev}`).digest("hex");
    assert.equal((await post(fns["commerce-webhook"]!, ev, { "Stripe-Signature": `t=${t},v1=${sig}` })).status, 200);
    const sent = JSON.parse(f.calls.find((c) => c.url === "https://hooks.example/orders")!.body);
    assert.equal(sent.order.provider, "stripe");
    assert.equal(sent.order.currency, "INR");
    assert.deepEqual(sent.order.lines, [{ product: ids.ebook, qty: 1 }]);
    assert.equal((await post(fns["commerce-webhook"]!, ev, { "Stripe-Signature": `t=${t},v1=${"0".repeat(64)}` })).status, 400);
    const old = t - 3600; const oldSig = createHmac("sha256", "whsec_test").update(`${old}.${ev}`).digest("hex");
    assert.equal((await post(fns["commerce-webhook"]!, ev, { "Stripe-Signature": `t=${old},v1=${oldSig}` })).status, 400, "replays are refused");
    const rz = JSON.stringify({ event: "order.paid", payload: { payment: { entity: { id: "pay_1", order_id: "order_9", amount: 129800, currency: "INR", email: "r@b.co" } }, order: { entity: { id: "order_9", notes: { wren_lines: "[]" } } } } });
    assert.equal((await post(fns["commerce-webhook"]!, rz, { "X-Razorpay-Signature": createHmac("sha256", "rz-hook").update(rz).digest("hex") })).status, 200);
    assert.equal((await post(fns["commerce-webhook"]!, rz, { "X-Razorpay-Signature": "nope" })).status, 400);
    assert.equal((await post(fns["commerce-webhook"]!, "{}")).status, 400);
  } finally { f.restore(); }
});

test("export: env vars, README, browser catalog hides secrets", async () => {
  const { files } = await bundled();
  for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "PAYPAL_CLIENT_ID", "ORDERS_WEBHOOK_URL", "SITE_URL"]) assert.match(files[".env.example"]!, new RegExp(`^${k}=$`, "m"), k);
  assert.match(files["README.md"]!, /## Store/);
  assert.doesNotMatch(files["src/store.ts"]!, /SAVE10|glaze\.pdf/);
  assert.match(files["api/_shop.ts"]!, /"SAVE10"/);
  assert.match(files["src/logic/actions.ts"]!, /await startCheckout\("razorpay"/);
  assert.match(files["src/logic/actions.ts"]!, /await finishReturn\("", APP_SCHEME\)/);
});


test("subscriptions: Razorpay plan + subscription, PayPal plan with trial", async () => {
  const { fns, ids } = await bundled();
  env.RAZORPAY_KEY_ID = "rzp_test_1"; env.RAZORPAY_KEY_SECRET = "rz-secret"; env.PAYPAL_CLIENT_ID = "pp-id"; env.PAYPAL_CLIENT_SECRET = "pp-secret"; delete env.ORDERS_WEBHOOK_URL;
  delete env.SUPABASE_URL; delete env.SUPABASE_SERVICE_ROLE_KEY;
  const f = fakeFetch((c) => {
    if (c.url.endsWith("razorpay.com/v1/plans")) return { body: { id: "plan_1" } };
    if (c.url.endsWith("razorpay.com/v1/subscriptions")) return { body: { id: "sub_1" } };
    if (c.url.endsWith("/v1/oauth2/token")) return { body: { access_token: "pp-token" } };
    if (c.url.endsWith("/v1/catalogs/products")) return { body: { id: "PROD-1" } };
    if (c.url.endsWith("/v1/billing/plans")) return { body: { id: "P-1" } };
    if (c.url.endsWith("/v1/billing/subscriptions")) return { body: { id: "I-SUB12345", links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1" }] } };
    if (c.url.includes("/v1/billing/subscriptions/I-SUB12345")) return { body: { status: "ACTIVE", custom_id: JSON.stringify([[ids.member, "", 1]]), subscriber: { email_address: "m@b.co" }, billing_info: { last_payment: { amount: { value: "0.00", currency_code: "INR" } } } } };
    return { body: {} };
  });
  try {
    const rz = (await (await post(fns.checkout!, { provider: "razorpay", lines: [{ product: ids.member, qty: 1 }], email: "m@b.co" })).json()) as any;
    assert.equal(rz.razorpay.subscription, "sub_1");
    const plan = JSON.parse(f.calls[0]!.body);
    assert.equal(plan.period, "monthly");
    assert.equal(plan.item.amount, 149900);
    const sub = JSON.parse(f.calls[1]!.body);
    assert.equal(sub.plan_id, "plan_1");
    assert.ok(sub.start_at > Date.now() / 1000 + 6 * 86400, "7-day trial delays the first charge");
    const good = createHmac("sha256", "rz-secret").update("pay_9|sub_1").digest("hex");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_payment_id: "pay_9", razorpay_subscription_id: "sub_1", razorpay_signature: good })).status, 200);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_payment_id: "pay_9", razorpay_subscription_id: "sub_2", razorpay_signature: good })).status, 400);
    f.calls.length = 0;
    const pp = (await (await post(fns.checkout!, { provider: "paypal", lines: [{ product: ids.member, qty: 1 }] })).json()) as any;
    assert.match(pp.url, /ba_token=BA-1/);
    const ppPlan = JSON.parse(f.calls.find((c) => c.url.endsWith("/v1/billing/plans"))!.body);
    assert.equal(ppPlan.billing_cycles[0].tenure_type, "TRIAL");
    assert.equal(ppPlan.billing_cycles[0].frequency.interval_count, 7);
    assert.equal(ppPlan.billing_cycles[1].frequency.interval_unit, "MONTH");
    assert.equal(ppPlan.billing_cycles[1].pricing_scheme.fixed_price.value, "1499.00");
    const ppSub = JSON.parse(f.calls.find((c) => c.url.endsWith("/v1/billing/subscriptions"))!.body);
    assert.match(ppSub.application_context.return_url, /\/thank-you\?provider=paypal-sub$/);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "paypal-sub", subscription: "I-SUB12345" })).status, 200);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "paypal-sub", subscription: "../x" })).status, 400);
    // Two plans in one checkout: one at a time.
    const two = await post(fns.checkout!, { provider: "razorpay", lines: [{ product: ids.member, qty: 1 }, { product: ids.member, qty: 1 }] });
    assert.equal(two.status, 400);
    assert.match(((await two.json()) as any).error, /one plan at a time/);
  } finally { f.restore(); }
});

test("Supabase: live stock blocks overselling, orders saved once, stock counted down", async () => {
  const { fns, ids, files } = await bundled();
  env.SUPABASE_URL = "https://abcd1234.supabase.co"; env.SUPABASE_SERVICE_ROLE_KEY = "service-key"; env.STRIPE_SECRET_KEY = "sk_test_1"; env.STRIPE_WEBHOOK_SECRET = "whsec_test"; delete env.ORDERS_WEBHOOK_URL;
  let saved = 0;
  const f = fakeFetch((c) => {
    if (c.url.includes("/rest/v1/wren_stock")) return { body: [{ product: ids.ebook, variant: "", left: 1 }] };
    if (c.url.endsWith("/rest/v1/rpc/wren_record_order")) return { body: saved++ === 0 };
    if (c.url.endsWith("/v1/checkout/sessions")) return { body: { url: "https://checkout.stripe.com/x" } };
    return { body: {} };
  });
  try {
    const over = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 2 }] });
    assert.equal(over.status, 409);
    assert.match(((await over.json()) as any).error, /Only 1 left of Glaze Handbook/);
    assert.equal(f.calls[0]!.headers.apikey, "service-key");
    assert.equal((await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 1 }] })).status, 200);
    const ev = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_9", payment_status: "paid", amount_total: 49900, currency: "inr", metadata: { wren_lines: JSON.stringify([[ids.ebook, "", 1]]) } } } });
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_test").update(`${t}.${ev}`).digest("hex");
    for (let i = 0; i < 2; i++) assert.equal((await post(fns["commerce-webhook"]!, ev, { "Stripe-Signature": `t=${t},v1=${sig}` })).status, 200);
    const rpc = f.calls.filter((c) => c.url.endsWith("/rpc/wren_record_order"));
    assert.equal(rpc.length, 2);
    assert.equal(JSON.parse(rpc[0]!.body).p.id, "cs_9");
    // The SQL: orders readable only by their buyer, the RPC not callable from the browser, starting stock.
    const sql = files["supabase/wren-store.sql"]!;
    assert.match(sql, /using \(lower\(email\) = lower\(auth\.jwt\(\) ->> 'email'\)\)/);
    assert.match(sql, /revoke execute on function public\.wren_record_order\(jsonb\) from public, anon, authenticated/);
    assert.match(sql, new RegExp(`\\('${ids.tee}', '${ids.tee}_m', 2\\)`));
    assert.match(files["src/logic/actions.ts"]!, /await myOrders\(CATALOG, import\.meta\.env\.VITE_SUPABASE_URL, import\.meta\.env\.VITE_SUPABASE_ANON_KEY, await auth\.adapter\.token\?\.\(\)\)/);
    assert.ok(files["src/components/BuyBox.tsx"], "buy box block exported");
  } finally { f.restore(); delete env.SUPABASE_URL; delete env.SUPABASE_SERVICE_ROLE_KEY; }
});
