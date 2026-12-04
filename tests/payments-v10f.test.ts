import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { addConnection, oneClickKeep, oneClickById, storeEnv, storeGateways, storeSupabase, updateConnection, envPrefix, type Project } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { shopProject } from "./fixtures/v10c.ts";

/* v1.0f: Stripe, Razorpay + PayPal connected in one click. The exported store holds no payment keys: every call goes
   through Wren Connect's /vault/call with the connection's app key, and orders are confirmed by asking the provider. */

const CONNECT = "https://connect.example";
function oneClickShop(): { project: Project; ids: ReturnType<typeof shopProject>["ids"] } {
  const { project, ids } = shopProject();
  let p = project;
  const keep: Record<string, Record<string, string>> = {
    stripe: { accountId: "acct_1", publicKey: "pk_live_1", account: "kiln@example.com" },
    razorpay: { accountId: "acc_R1", publicKey: "rzp_live_oauth_PUB" },
    paypal: { accountId: "MERCH1", account: "pay@kiln.example" },
    supabase: { projectRef: "abcdefghijklmnop", projectName: "Kiln" },
  };
  for (const id of ["stripe", "razorpay", "paypal", "supabase"]) {
    const r = addConnection(p, id);
    p = updateConnection(r.project, r.id, { config: { connectUrl: CONNECT, ...keep[id] } });
  }
  return { project: p, ids };
}

test("core: payment + backend templates, kept values, gateways, env", () => {
  const { project: p } = oneClickShop();
  const stripe = p.integrations.find((c) => c.provider === "stripe")!;
  assert.equal(stripe.api?.auth, "connect");
  assert.equal(stripe.api?.connect?.provider, "stripe");
  assert.deepEqual(oneClickKeep(oneClickById("razorpay")!, { public_token: "rzp_live_oauth_X", razorpay_account_id: "acc_1", access_token: "secret!" }), { publicKey: "rzp_live_oauth_X", accountId: "acc_1" }, "only the listed public values");
  const gw = storeGateways(p, (c) => envPrefix(p, c));
  assert.deepEqual(Object.keys(gw).sort(), ["paypal", "razorpay", "stripe"]);
  assert.equal(gw.razorpay!.publicKey, "rzp_live_oauth_PUB");
  assert.equal(gw.stripe!.keyEnv, "STRIPE_WREN_KEY");
  assert.equal(storeSupabase(p)!.url, "https://abcdefghijklmnop.supabase.co");
  const env = storeEnv(p).map((e) => e.key);
  assert.ok(!env.some((k) => /STRIPE_SECRET|RAZORPAY_KEY|PAYPAL_CLIENT|SUPABASE_SERVICE/.test(k)), env.join(","));
  // Not connected yet → the old keys are still listed (older exports keep working)
  const { project: plain } = shopProject();
  assert.ok(storeEnv(plain).some((e) => e.key === "STRIPE_SECRET_KEY"));
});

let runs = 0;
async function bundled(project: Project) {
  const dir = `/tmp/wren-v10f-${process.pid}-${++runs}`;
  rmSync(dir, { recursive: true, force: true });
  const { files } = compileReact(project, undefined, { today: "2026-11-09" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  const out: Record<string, { POST(r: Request): Promise<Response> }> = {};
  for (const n of ["checkout", "checkout/verify", "commerce-webhook"]) {
    await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", outfile: join(dir, `${n.replace("/", "-")}.mjs`), logLevel: "error" });
    out[n] = await import(join(dir, `${n.replace("/", "-")}.mjs`));
  }
  return { fns: out, files };
}
type Inner = { key: string; url: string; method: string; headers: Record<string, string>; body?: string };
type Call = { url: string; body: string; headers: Record<string, string> };
function fakeConnect(answer: (c: Inner) => { status?: number; body: unknown; vault?: boolean }) {
  const inner: Inner[] = [], outer: Call[] = [];
  const g = globalThis as { fetch: typeof fetch };
  const real = g.fetch;
  g.fetch = (async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    outer.push({ url: String(url), body: init.body ?? "", headers: init.headers ?? {} });
    if (String(url) === `${CONNECT}/vault/call`) {
      const c = JSON.parse(init.body ?? "{}") as Inner;
      inner.push(c);
      const a = answer(c);
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { "Content-Type": "application/json", ...(a.vault ? { "X-Wren-Vault": "1" } : {}) } });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { inner, outer, restore: () => { g.fetch = real; } };
}
const post = (fn: { POST(r: Request): Promise<Response> }, body: unknown) =>
  fn.POST(new Request("https://kiln.example/api/x", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://kiln.example" }, body: JSON.stringify(body) }));
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const KEYS = { STRIPE_WREN_KEY: "wk_stripe.secret", RAZORPAY_WREN_KEY: "wk_rzp.secret", PAYPAL_WREN_KEY: "wk_pp.secret" };

test("export: no payment keys anywhere; gateways + one-click README", async () => {
  const { project } = oneClickShop();
  const { files } = compileReact(project, undefined, { today: "2026-11-09" });
  const shop = files["api/_shop.ts"]!;
  assert.match(shop, /"gateways"/);
  assert.match(shop, /"keyEnv": "STRIPE_WREN_KEY"/);
  assert.match(shop, /rzp_live_oauth_PUB/, "Razorpay's public token is public");
  const ex = files[".env.example"]!;
  assert.ok(!/STRIPE_SECRET_KEY|RAZORPAY_KEY_SECRET|PAYPAL_CLIENT_SECRET|SUPABASE_SERVICE_ROLE_KEY/.test(ex), ex);
  assert.match(ex, /WREN_CONNECT_URL=https:\/\/connect\.example/);
  assert.match(ex, /STRIPE_WREN_KEY=/);
  assert.match(files["README.md"]!, /connected in Wren with one click/);
  assert.match(files["README.md"]!, /no webhooks to set up/);
});

test("checkout: Stripe, Razorpay + PayPal all run through Wren Connect", async () => {
  const { project, ids } = oneClickShop();
  const { fns } = await bundled(project);
  for (const k of ["STRIPE_SECRET_KEY", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_ENV", "WREN_CONNECT_URL"]) delete env[k];
  Object.assign(env, KEYS, { SITE_URL: "https://kiln.example", ORDERS_WEBHOOK_URL: "https://hooks.example/orders" });
  const f = fakeConnect((c) => {
    if (c.url.endsWith("/v1/checkout/sessions")) return { body: { id: "cs_1", url: "https://checkout.stripe.com/c/cs_1" } };
    if (c.url.endsWith("/v1/orders")) return { body: { id: "order_9" } };
    if (c.url.endsWith("/v2/checkout/orders")) return { body: { id: "PP1", links: [{ rel: "approve", href: "https://www.paypal.com/checkoutnow?token=PP1" }] } };
    return { body: {} };
  });
  try {
    const s = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.tee, variant: "L", qty: 1 }] });
    assert.equal(s.status, 200, await s.clone().text());
    assert.equal(((await s.json()) as { url: string }).url, "https://checkout.stripe.com/c/cs_1");
    const sc = f.inner.at(-1)!;
    assert.equal(sc.key, "wk_stripe.secret");
    assert.equal(sc.method, "POST");
    assert.equal(sc.headers.Authorization, undefined, "no key in this app: Connect signs it");
    assert.equal(new URLSearchParams(sc.body).get("line_items[0][price_data][unit_amount]"), "89900", "server price");

    const r = (await (await post(fns.checkout!, { provider: "razorpay", lines: [{ product: ids.ebook, qty: 1 }] })).json()) as { razorpay: { key: string; order: string } };
    assert.equal(r.razorpay.key, "rzp_live_oauth_PUB", "Checkout opens with the connection's public token");
    assert.equal(r.razorpay.order, "order_9");
    assert.equal(f.inner.at(-1)!.key, "wk_rzp.secret");

    const pp = (await (await post(fns.checkout!, { provider: "paypal", lines: [{ product: ids.ebook, qty: 1 }] })).json()) as { url: string };
    assert.equal(pp.url, "https://www.paypal.com/checkoutnow?token=PP1");
    assert.match(f.inner.at(-1)!.url, /^https:\/\/api-m\.paypal\.com\//, "one-click PayPal runs live");
    assert.ok(f.outer.every((c) => c.url === `${CONNECT}/vault/call` || c.url === `${CONNECT}/vault/hook`), "nothing calls a payment API directly");
    const hooks = f.outer.filter((c) => c.url === `${CONNECT}/vault/hook`).map((c) => JSON.parse(c.body));
    assert.deepEqual(hooks.map((h) => h.key).sort(), ["wk_pp.secret", "wk_rzp.secret", "wk_stripe.secret"], "each provider registers the store's webhook once");
    assert.ok(hooks.every((h) => h.url === "https://kiln.example/api/commerce-webhook"));
  } finally { f.restore(); }
});

test("verify: the return page asks the provider (no webhooks, no shared secrets)", async () => {
  const { project, ids } = oneClickShop();
  const { fns } = await bundled(project);
  Object.assign(env, KEYS, { ORDERS_WEBHOOK_URL: "https://hooks.example/orders" });
  const lines = JSON.stringify([[ids.ebook, "", 1]]);
  const f = fakeConnect((c) => {
    if (c.url.endsWith("/v1/payments/pay_GOOD123")) return { body: { status: "captured", order_id: "order_9", amount: 49900, currency: "INR", email: "b@b.co", notes: { wren_lines: lines } } };
    if (c.url.endsWith("/v1/payments/pay_FAIL123")) return { body: { status: "failed", order_id: "order_9" } };
    if (c.url.includes("/v1/checkout/sessions/cs_test_paid0000001")) return { body: { id: "cs_test_paid0000001", payment_status: "paid", amount_total: 49900, currency: "inr", customer_details: { email: "s@b.co" }, metadata: { wren_lines: lines } } };
    if (c.url.includes("/v1/checkout/sessions/cs_test_open0000001")) return { body: { id: "cs_test_open0000001", payment_status: "unpaid", status: "open" } };
    if (c.url.endsWith("/capture")) return { body: { status: "COMPLETED", payer: { email_address: "p@b.co" }, purchase_units: [{ custom_id: lines, payments: { captures: [{ amount: { value: "499.00", currency_code: "INR" } }] } }] } };
    if (c.url.includes("vault-down")) return { status: 401, vault: true, body: { message: "This sign-in was removed" } };
    return { body: {} };
  });
  try {
    const good = await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_order_id: "order_9", razorpay_payment_id: "pay_GOOD123", razorpay_signature: "ignored" });
    assert.equal(good.status, 200, await good.clone().text());
    assert.equal(f.inner.at(-1)!.method, "GET");
    const hook = f.outer.find((c) => c.url === "https://hooks.example/orders");
    assert.ok(hook, "paid order handed on");
    assert.equal(JSON.parse(hook!.body).order.provider, "razorpay");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_order_id: "order_9", razorpay_payment_id: "pay_FAIL123" })).status, 402);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_order_id: "order_OTHER", razorpay_payment_id: "pay_GOOD123" })).status, 402, "payment must belong to this order");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "razorpay", razorpay_payment_id: "../etc" })).status, 400);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "stripe", session: "cs_test_paid0000001" })).status, 200);
    assert.equal((await post(fns["checkout/verify"]!, { provider: "stripe", session: "cs_test_open0000001" })).status, 402);
    const before = f.outer.filter((c) => c.url === "https://hooks.example/orders").length;
    await post(fns["checkout/verify"]!, { provider: "stripe", session: "cs_test_paid0000001" });
    assert.equal(f.outer.filter((c) => c.url === "https://hooks.example/orders").length, before, "an order is handed on once");
    assert.equal((await post(fns["checkout/verify"]!, { provider: "paypal", order: "PPORDER12" })).status, 200);
  } finally { f.restore(); }
});

test("checkout: Connect problems come back as clear errors", async () => {
  const { project, ids } = oneClickShop();
  const { fns } = await bundled(project);
  Object.assign(env, KEYS);
  const f = fakeConnect(() => ({ status: 401, vault: true, body: { message: "This sign-in was removed: connect again in Wren" } }));
  try {
    const r = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 1 }] });
    assert.equal(r.status, 503);
    assert.match(((await r.json()) as { error: string }).error, /Wren Connect: This sign-in was removed/);
  } finally { f.restore(); }
  delete env.STRIPE_WREN_KEY;
  const miss = await post(fns.checkout!, { provider: "stripe", lines: [{ product: ids.ebook, qty: 1 }] });
  assert.equal(miss.status, 500, "no app key and no old key: says what's missing");
});

test("renewals: relayed events are checked with the provider before an order goes out", async () => {
  const { project, ids } = oneClickShop();
  const { fns } = await bundled(project);
  Object.assign(env, KEYS, { ORDERS_WEBHOOK_URL: "https://hooks.example/orders" });
  const lines = JSON.stringify([[ids.member, "", 1]]);
  const f = fakeConnect((c) => {
    if (c.url.endsWith("/v1/events/evt_renew01")) return { body: { type: "invoice.paid", data: { object: { id: "in_2", status: "paid", billing_reason: "subscription_cycle", amount_paid: 149900, currency: "inr", customer_email: "m@b.co", subscription_details: { metadata: { wren_lines: lines } } } } } };
    if (c.url.endsWith("/v1/events/evt_first01")) return { body: { type: "invoice.paid", data: { object: { id: "in_1", status: "paid", billing_reason: "subscription_create", amount_paid: 149900 } } } };
    if (c.url.endsWith("/v1/events/evt_forged1")) return { status: 404, body: { error: { message: "No such event" } } };
    if (c.url.endsWith("/v1/payments/pay_RENEW001")) return { body: { id: "pay_RENEW001", status: "captured", amount: 149900, currency: "INR" } };
    if (c.url.endsWith("/v1/subscriptions/sub_ABCDEF1")) return { body: { id: "sub_ABCDEF1", paid_count: 2, notes: { wren_lines: lines } } };
    if (c.url.endsWith("/v1/subscriptions/sub_FIRST01")) return { body: { id: "sub_FIRST01", paid_count: 1 } };
    return { body: {} };
  });
  const relay = (body: unknown) => fns["commerce-webhook"]!.POST(new Request("https://kiln.example/api/commerce-webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Wren-Relay": "1" }, body: JSON.stringify(body) }));
  const orders = () => f.outer.filter((c) => c.url === "https://hooks.example/orders").map((c) => JSON.parse(c.body).order);
  try {
    assert.equal(((await (await relay({ provider: "stripe", type: "invoice.paid", id: "evt_renew01" })).json()) as any).renewal, true);
    assert.equal(orders().at(-1).id, "in_2");
    assert.equal(orders().at(-1).total, 149900);
    assert.equal(orders().at(-1).lines[0].product, ids.member);
    const n = orders().length;
    await relay({ provider: "stripe", type: "invoice.paid", id: "evt_first01" });
    await relay({ provider: "stripe", type: "invoice.paid", id: "evt_forged1" });
    await relay({ provider: "stripe", type: "invoice.paid", id: "../../etc" });
    assert.equal(orders().length, n, "first invoices, forged and odd ids make no order");
    await relay({ provider: "razorpay", type: "subscription.charged", id: "pay_RENEW001", subscription: "sub_ABCDEF1" });
    assert.equal(orders().at(-1).id, "pay_RENEW001");
    const m = orders().length;
    await relay({ provider: "razorpay", type: "subscription.charged", id: "pay_RENEW001", subscription: "sub_FIRST01" });
    assert.equal(orders().length, m, "the first charge was confirmed on the return page already");
    assert.ok(f.inner.every((c) => c.key.startsWith("wk_")), "checked through Wren Connect");
  } finally { f.restore(); }
});
