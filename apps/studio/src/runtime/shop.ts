import { catalogOf, newId, type Project, type Step } from "../../../../packages/core/src/index.ts";
import { addLine, ordersRow, quote, reprice, setLineQty, withCoupon, type Catalog, type Row } from "../../../../packages/compiler-react/runtime/commerce.ts";
import { tryFormula } from "../../../../packages/compiler-react/runtime/logic.tsx";
import { useStudio } from "../state.ts";
import type { StepApi } from "./Renderer.tsx";

/**
 * Store steps in Preview: the same engine as the exported app. Checkout is a test payment here (nothing is
 * charged, the order is kept under Store → Orders); real payments run in the published app with test keys.
 */

const cache = new WeakMap<object, Catalog>();
export function catalogFor(p: Project): Catalog | null {
  if (!p.store?.enabled) return null;
  let c = cache.get(p.store);
  if (!c) { c = catalogOf(p.store, true) as unknown as Catalog; cache.set(p.store, c); }
  return c;
}

type ShopStep = Extract<Step, { kind: "addToCart" | "updateCart" | "clearCart" | "applyCoupon" | "setShipping" | "checkout" | "loadOrders" }>;
export async function runShopStep(s: ShopStep, api: StepApi, scope: () => Record<string, unknown>, onError: (steps: Step[]) => Promise<void>): Promise<void> {
  const c = api.project ? catalogFor(api.project) : null;
  if (!c) { api.toast("Turn the store on first (Store)"); return; }
  const fx = (src?: string) => (src?.trim() ? tryFormula(src, scope()) : undefined);
  const st = api.getState();
  const put = (r: { cart: Row[]; order: Row }) => api.setState((x) => ({ ...x, cart: r.cart, order: r.order }));
  switch (s.kind) {
    case "loadOrders": {
      // Preview: the test orders stand in for the buyer's saved orders.
      const rows = (api.project!.data.orders ?? []).map((o) => ordersRow(c, o.id, o.provider, o.total, o.currency, o.lines.map((l) => ({ name: l.name, qty: l.qty })), o.at));
      if (s.key) api.setState((x) => ({ ...x, [s.key]: rows }));
      return;
    }
    case "addToCart": put(addLine(c, st.cart, st.order, fx(s.product), fx(s.variant), fx(s.qty) ?? 1)); return;
    case "updateCart": put(setLineQty(c, st.cart, st.order, fx(s.line) ?? 0, fx(s.qty) ?? 0)); return;
    case "applyCoupon": put(await withCoupon(c, st.cart, st.order, fx(s.code) ?? "")); return;
    case "setShipping": {
      const patch: Row = {};
      if (s.country?.trim()) patch.country = String(fx(s.country) ?? "").toUpperCase();
      if (s.region?.trim()) patch.region = String(fx(s.region) ?? "");
      if (s.rate?.trim()) patch.shippingRate = String(fx(s.rate) ?? "");
      put(reprice(c, st.cart, st.order, patch)); return;
    }
    case "clearCart": {
      const r = reprice(c, [], st.order, { coupon: "", couponTerms: null });
      if (s.finish) {
        const prev = (st.order ?? {}) as Row;
        if (prev.status !== "paid") return;
        api.setState((x) => ({ ...x, cart: r.cart, order: { ...r.order, status: "paid", message: "Thanks! Your order is confirmed." } }));
        return;
      }
      put(r); return;
    }
    case "checkout": {
      const o = (st.order && typeof st.order === "object" ? st.order : {}) as Row;
      const lines = (Array.isArray(st.cart) ? st.cart : []) as Row[];
      const q = quote(c, lines.map((l) => ({ product: String(l.product), ...(l.variant ? { variant: String(l.variant) } : {}), qty: Number(l.qty) || 0 })), { country: String(o.country || c.defaultCountry), region: String(o.region ?? ""), rate: String(o.shippingRate ?? "") }, o.coupon && o.couponTerms ? { code: String(o.coupon), terms: o.couponTerms as never } : undefined);
      const fail = async (msg: string) => { api.setState((x) => ({ ...x, order: { ...(x.order as Row), message: msg, status: "" } })); if (s.onError?.length) await onError(s.onError); else api.toast(msg); };
      if (!q.count) return fail("Your cart is empty");
      if (q.errors.length) return fail(q.errors[0]!);
      const p = api.project!;
      const provider = s.provider ?? p.store!.payments[0];
      if (!provider) return fail("Switch on a payment provider in Store → Payments");
      if (q.recurring && provider !== "stripe" && (q.lines.length !== 1 || q.discount)) return fail(q.discount ? "Coupons work on Stripe subscriptions only for now" : "Subscribe to one plan at a time");
      const email = s.email?.trim() ? String(fx(s.email) ?? "") : undefined;
      useStudio.getState().recordOrder({ id: newId("ord"), at: new Date().toISOString(), provider, ...(email ? { email } : {}), total: q.total, currency: q.currency, lines: q.lines.map((l) => ({ name: l.variantName ? `${l.name} (${l.variantName})` : l.name, qty: l.qty, total: l.total })) });
      const r = reprice(c, [], o, { coupon: "", couponTerms: null });
      api.setState((x) => ({ ...x, cart: r.cart, order: { ...r.order, status: "paid", message: "Thanks! Your order is confirmed." } }));
      api.toast(`Test order with ${provider[0]!.toUpperCase()}${provider.slice(1)}: nothing was charged`);
      if (p.pages.some((pg) => pg.route === p.store!.successPage)) api.go(p.store!.successPage);
      return;
    }
  }
}
