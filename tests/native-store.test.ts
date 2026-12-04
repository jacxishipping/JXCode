import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { catalogOf } from "../packages/core/src/commerce.ts";
import { shopProject } from "./fixtures/v10c.ts";

/* v1.1f-2: the native apps' store runs in the shared JS engine with the website's pricing; payment opens in the
   secure browser (host.checkout) and the website hands back to <scheme>://checkout?result=paid. */
function boot(bundle: object, net: (u: string, b: string | null) => [number, string], back: string) {
  const went: string[] = [], toasts: string[] = [], calls: { u: string; b: unknown }[] = [], opened: string[] = [];
  const host = {
    go: (r: string) => went.push(r), back: () => {}, toast: (m: string) => toasts.push(m), openUrl: () => {}, copy: () => {},
    fetch: (_m: string, u: string, _h: string, b: string | null, done: (s: number, t: string) => void) => { calls.push({ u, b: b ? JSON.parse(b) : null }); const [s, t] = net(u, b); Promise.resolve().then(() => done(s, t)); },
    timer: (_ms: number, done: () => void) => Promise.resolve().then(done), save: () => {}, load: () => null, changed: () => {}, modal: () => {}, log: () => {},
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"),
    checkout: (url: string, scheme: string, done: (u: string) => void) => { opened.push(`${url}|${scheme}`); Promise.resolve().then(() => done(back)); },
  };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(WREN_LOGIC_JS, ctx);
  const engine = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { stateJson(): string; run(id: string): Promise<void>; product(id: string): string; addToCart(p: string, o: string, q: number): void };
  return { engine, went, toasts, calls, opened, state: () => JSON.parse(engine.stateJson()) };
}

const { project } = shopProject();
const store = project.store!;
const catalog = catalogOf(store, true);
const p0 = catalog.products.find((x) => !x.variants.length && x.kind !== "subscription")!;
const code = Object.keys(catalog.coupons)[0];
const B = (actions: object[]) => ({
  state: [{ key: "cart", type: "list", initial: [] }, { key: "order", type: "object", initial: {} }],
  actions, data: {}, apiUrl: "https://shop.test", open: {}, persistKey: "s:state",
  store: { catalog, success: "/thanks", scheme: "myshop" },
});

test("add to cart + quantity use the website's pricing", async () => {
  const s = boot(B([{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "2" }] }, { id: "less", name: "Less", steps: [{ kind: "updateCart", line: "0", qty: "1" }] }]), () => [404, ""], "");
  await s.engine.run("add");
  let st = s.state();
  assert.equal(st.cart.length, 1);
  assert.equal(st.cart[0].qty, 2);
  assert.equal(st.order.count, 2);
  assert.ok(st.order.totalText, "money text");
  await s.engine.run("less");
  st = s.state();
  assert.equal(st.cart[0].qty, 1);
});

test("buy box API: product view + adding a picked variant", () => {
  const s = boot(B([]), () => [404, ""], "");
  const view = JSON.parse(s.engine.product(JSON.stringify(p0.id)));
  assert.equal(view.id, p0.id);
  assert.ok(view.price);
  const withOpts = catalog.products.find((x) => x.variants.length);
  if (withOpts) {
    const v = withOpts.variants[0]!;
    s.engine.addToCart(withOpts.id, JSON.stringify(v.options), 1);
    assert.equal(s.state().cart[0].variant, v.id);
  }
  assert.equal(JSON.parse(s.engine.product('"nope"')), null);
});

test("coupons are checked by hash (host sha256), bad codes say so", async () => {
  const s = boot(B([{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "3" }] }, { id: "bad", name: "Bad", steps: [{ kind: "applyCoupon", code: "'NOPE'" }] }]), () => [404, ""], "");
  await s.engine.run("add");
  await s.engine.run("bad");
  assert.match(s.state().order.message, /NOPE isn't a valid code/);
  assert.ok(code, "fixture has a coupon (hashed)");
});

test("checkout: server reprices, secure browser opens, paid hand-back empties the cart + goes to the thank-you page", async () => {
  const s = boot(B([{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "1" }] }, { id: "pay", name: "Pay", steps: [{ kind: "checkout", provider: "stripe", email: "'a@b.test'" }] }]),
    (u) => (u.endsWith("/api/checkout") ? [200, JSON.stringify({ url: "https://pay.test/session/1" })] : [404, ""]), "myshop://checkout?result=paid");
  await s.engine.run("add");
  await s.engine.run("pay");
  const call = s.calls.find((c) => c.u === "https://shop.test/api/checkout")!;
  assert.deepEqual((call.b as { lines: unknown[] }).lines, [{ product: p0.id, qty: 1 }]);
  assert.equal((call.b as { app: string }).app, "myshop");
  assert.equal((call.b as { email: string }).email, "a@b.test");
  assert.deepEqual(s.opened, ["https://pay.test/session/1|myshop"]);
  assert.equal(s.state().cart.length, 0);
  assert.equal(s.state().order.status, "paid");
  assert.deepEqual(s.went, ["/thanks"]);
});

test("checkout cancelled or failing keeps the cart and explains", async () => {
  const s = boot(B([{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "1" }] }, { id: "pay", name: "Pay", steps: [{ kind: "checkout" }] }]),
    () => [200, JSON.stringify({ url: "https://pay.test/s" })], "");
  await s.engine.run("add");
  await s.engine.run("pay");
  assert.equal(s.state().cart.length, 1);
  assert.match(s.state().order.message, /cancelled/);
  assert.deepEqual(s.toasts, ["Payment cancelled"]);
  const e = boot(B([{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "1" }] }, { id: "pay", name: "Pay", steps: [{ kind: "checkout" }] }]), () => [400, JSON.stringify({ error: "Out of stock" })], "");
  await e.engine.run("add");
  await e.engine.run("pay");
  assert.match(e.state().order.message, /Out of stock/);
});
