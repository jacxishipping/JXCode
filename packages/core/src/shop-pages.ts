import type { Node, Project, Step } from "./types.ts";
import { addAction, addTrigger } from "./model.ts";
import { addPage, createNode, insertNode, setBinding } from "./ops.ts";
import { STORE_COLLECTION, addCoupon, enableStore } from "./commerce.ts";

/**
 * Starter store pages, wired to the cart steps: /shop (product grid), /cart (lines with − / +, coupon, totals,
 * checkout) and /thank-you (confirms the payment, empties the cart). Pages that already exist are left alone.
 */
export function addShopPages(input: Project): Project {
  let p = input.store ? input : enableStore(input);
  if (!p.store!.coupons.length) p = addCoupon(p, "WELCOME10");
  let sym = "";
  try { sym = new Intl.NumberFormat("en-IN", { style: "currency", currency: p.store!.currency }).formatToParts(0).find((x) => x.type === "currency")?.value ?? ""; } catch { /* unknown currency */ }
  const have = (r: string) => p.pages.some((x) => x.route === r);
  const act = (name: string, steps: Step[]) => { const a = addAction(p, name, steps); p = a.project; return a.id; };
  const pageId = (r: string) => p.pages.find((x) => x.route === r)!;
  const add = (route: string, n: Node) => { p = insertNode(p, pageId(route).root.id, n); };
  const text = (id: string, bind: string, size?: string) => createNode("element.text", { id, props: { text: "", ...(size ? { size } : {}) }, bind: { text: bind } });
  const btn = (id: string, label: string, onClick: string, variant?: string) => createNode("element.button", { id, props: { label, onClick, ...(variant ? { variant } : {}) } });

  if (!have("/shop")) {
    p = addPage(p, "Shop", "/shop");
    add("/shop", createNode("element.heading", { id: "shop_h", props: { text: "Shop", level: "1" } }));
    const card = createNode("layout.card", { id: "shop_card", props: { to: "/shop/:slug" }, children: [
      createNode("element.image", { id: "shop_card_img", props: { src: "", alt: "" }, bind: { src: "item.image" } }),
      text("shop_card_name", "item.name"),
      text("shop_card_price", "item.priceText"),
    ] });
    add("/shop", createNode("layout.collectionList", { id: "shop_list", props: { collection: STORE_COLLECTION }, style: { columns: 3, gap: "space.5" }, children: [card] }));
    add("/shop", btn("shop_to_cart", "View cart", act("Go to cart", [{ kind: "navigate", to: "/cart" }]), "outline"));
  }
  if (!have("/shop/:slug")) {
    p = addPage(p, "Product", "/shop/:slug");
    p = { ...p, pages: p.pages.map((x) => (x.route === "/shop/:slug" ? { ...x, collection: STORE_COLLECTION } : x)) };
    add("/shop/:slug", createNode("element.image", { id: "pp_img", props: { src: "", alt: "" }, bind: { src: "item.image" } }));
    add("/shop/:slug", createNode("element.heading", { id: "pp_name", props: { text: "", level: "1" }, bind: { text: "item.name" } }));
    add("/shop/:slug", text("pp_desc", "item.description"));
    add("/shop/:slug", createNode("block.buyBox", { id: "pp_buy", props: { label: "Add to cart", showQty: true }, bind: { product: "item.id" } }));
    add("/shop/:slug", text("pp_msg", "state.order.message"));
    add("/shop/:slug", btn("pp_cart", "View cart", act("Open cart", [{ kind: "navigate", to: "/cart" }]), "outline"));
  }
  if (!have("/cart")) {
    p = addPage(p, "Cart", "/cart");
    add("/cart", createNode("element.heading", { id: "cart_h", props: { text: "Your cart", level: "1" } }));
    const minus = act("One less", [{ kind: "updateCart", line: "index", qty: "item.qty - 1" }]);
    const plus = act("One more", [{ kind: "updateCart", line: "index", qty: "item.qty + 1" }]);
    const row = createNode("layout.stack", { id: "cart_row", style: { direction: "row", gap: "space.3", align: "center" }, children: [
      text("cart_line_name", "=concat(item.name, if(item.variantName, concat(' · ', item.variantName), ''))"),
      btn("cart_minus", "−", minus, "outline"), text("cart_line_qty", "item.qty"), btn("cart_plus", "+", plus, "outline"), text("cart_line_total", "item.totalText"),
    ] });
    add("/cart", createNode("layout.repeat", { id: "cart_lines", children: [row] }));
    p = setBinding(p, "cart_lines", "source", "state.cart");
    add("/cart", text("cart_sub", "=concat('Subtotal ', order.subtotalText)"));
    add("/cart", text("cart_disc", "=if(order.discountText, concat('Discount ', order.discountText), '')"));
    add("/cart", text("cart_ship", "=if(order.shippingText, concat('Shipping ', order.shippingText), '')"));
    add("/cart", text("cart_tax", "=if(order.taxText, concat(order.taxLabel, ' ', order.taxText), '')"));
    add("/cart", text("cart_total", "=concat('Total ', order.totalText)", "lg"));
    add("/cart", text("cart_msg", "state.order.message"));
    add("/cart", btn("cart_coupon", "Use code WELCOME10", act("Use coupon", [{ kind: "applyCoupon", code: "'WELCOME10'" }]), "outline"));
    add("/cart", btn("cart_pay", "Checkout", act("Checkout", [{ kind: "checkout" }])));
  }
  if (!have("/thank-you")) {
    p = addPage(p, "Thank you", "/thank-you");
    add("/thank-you", createNode("element.heading", { id: "ty_h", props: { text: "Thank you!", level: "1" } }));
    add("/thank-you", text("ty_msg", "state.order.message"));
    const finish = act("Finish order", [{ kind: "clearCart", finish: true }]);
    p = addTrigger(p, pageId("/thank-you").id, { kind: "load", action: finish }).project;
  }
  return p;
}
