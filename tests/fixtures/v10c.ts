import {
  addAction, addCoupon, addPage, addAuthPages, addStateVar, setAuthEnabled, setAuthConfigValue, updateAuth, addProduct, addTrigger, createNode, createProject, enableStore, insertNode, setBinding, setOptions, updateCoupon, updateProduct, updateStore,
  type Project, type Step,
} from "../../packages/core/src/index.ts";

/** v1.0c fixture "Shop": a tee with sizes (one nearly sold out), an ebook, a membership; coupons; GST; three providers. */
export function shopProject(): { project: Project; ids: { tee: string; ebook: string; member: string } } {
  let p = enableStore(createProject("Kiln & Co"));
  p = updateStore(p, { payments: ["razorpay", "stripe", "paypal"] });
  let r = addProduct(p, "Studio Tee", 79900); p = r.project; const tee = r.id;
  p = setOptions(p, tee, [{ name: "Size", values: ["S", "M", "L"] }]);
  const teeP = p.store!.products.find((x) => x.id === tee)!;
  p = updateProduct(p, tee, { images: ["https://example.com/tee.jpg"], variants: teeP.variants.map((v) => (v.options.Size === "M" ? { ...v, stock: 2 } : v.options.Size === "L" ? { ...v, price: 89900 } : v)) });
  r = addProduct(p, "Glaze Handbook", 49900); p = r.project; const ebook = r.id;
  p = updateProduct(p, ebook, { kind: "digital", file: "https://files.example.com/glaze.pdf", taxable: true });
  r = addProduct(p, "Studio Membership", 149900); p = r.project; const member = r.id;
  p = updateProduct(p, member, { kind: "subscription", interval: "month", trialDays: 7 });
  p = addCoupon(p, "SAVE10");
  p = addCoupon(p, "FLAT200"); p = updateCoupon(p, "FLAT200", { kind: "fixed", amount: 20000, minSubtotal: 100000 });
  p = addCoupon(p, "OLD"); p = updateCoupon(p, "OLD", { expires: "2020-01-01" });

  p = addPage(p, "Thank you", "/thank-you");
  const pg = p.pages.find((x) => x.route === "/thank-you")!;
  const act = (name: string, steps: Step[]) => { const a = addAction(p, name, steps); p = a.project; return a.id; };
  const addTee = act("Add tee", [{ kind: "addToCart", product: `'${tee}'`, variant: "'M'", qty: "1" }]);
  const fromGrid = act("Add from grid", [{ kind: "addToCart", product: "event.id" }]);
  const coupon = act("Use coupon", [{ kind: "applyCoupon", code: "'save10'" }]);
  const ship = act("Ship abroad", [{ kind: "setShipping", country: "'US'" }]);
  const plus = act("More", [{ kind: "updateCart", line: "index", qty: "item.qty + 1" }]);
  const pay = act("Pay", [{ kind: "checkout", provider: "razorpay", email: "'buyer@example.com'", onError: [{ kind: "showToast", message: "Payment didn't work" }] }]);
  const finish = act("Finish order", [{ kind: "clearCart", finish: true }]);
  // Signed-in buyers see their orders (Supabase).
  p = setAuthEnabled(p, true); p = updateAuth(p, { backend: "supabase" });
  p = setAuthConfigValue(p, "url", "https://abcd1234.supabase.co"); p = setAuthConfigValue(p, "anonKey", "anon-key");
  p = addAuthPages(p).project;
  const ov = addStateVar(p, "My orders", "list"); p = ov.project;
  act("Load orders", [{ kind: "loadOrders", key: ov.key }]);
  p = addTrigger(p, pg.id, { kind: "load", action: finish }).project;
  const root = p.pages[0]!.root.id;
  const grid = createNode("block.productGrid", { id: "grid", props: { title: "Shop", currency: "₹", onAdd: fromGrid } });
  p = insertNode(p, root, grid);
  p = setBinding(p, "grid", "items", "data.store_products");
  for (const [id, label, action] of [["b_add", "Add tee", addTee], ["b_coupon", "Coupon", coupon], ["b_ship", "Ship to US", ship], ["b_pay", "Pay", pay]] as const) p = insertNode(p, root, createNode("element.button", { id, props: { label, onClick: action } }));
  p = insertNode(p, root, createNode("block.buyBox", { id: "buy_tee", props: { product: tee, label: "Add to cart", showQty: true } }));
  p = insertNode(p, root, createNode("element.text", { id: "t_total", props: { text: "" }, bind: { text: "state.order.totalText" } }));
  p = insertNode(p, root, createNode("element.text", { id: "t_msg", props: { text: "" }, bind: { text: "state.order.message" } }));
  const rep = createNode("layout.repeat", { id: "lines", children: [createNode("element.text", { id: "l_name", props: { text: "" }, bind: { text: "=concat(item.name, ' x', item.qty)" } }), createNode("element.button", { id: "l_plus", props: { label: "+", onClick: plus } })] });
  p = insertNode(p, root, rep);
  p = setBinding(p, "lines", "source", "state.cart");
  return { project: p, ids: { tee, ebook, member } };
}
