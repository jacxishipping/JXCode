import { writeFileSync } from "node:fs";
import { addPage, createNode as n, createProject, insertNode, type Project } from "../packages/core/src/index.ts";

let p: Project = createProject("Crumb & Co Bakery");
p = { ...p, id: "prj_crumb", theme: { ...p.theme, name: "Warm matte", colors: { ...p.theme.colors, primary: "#7A4E2D", secondary: "#E9D8C4", background: "#FBF7F2", accent: "#C2563A", text: "#2A211C", muted: "#7A6E66", border: "#E8DED3" } } };
p = addPage(p, "Menu", "/menu");
p = addPage(p, "Cart", "/cart");
p = addPage(p, "Subscribe", "/subscribe");
p = addPage(p, "Contact", "/contact");

p.data.collections.push({
  id: "products", name: "Products",
  fields: [
    { key: "name", label: "Name", type: "text", required: true },
    { key: "description", label: "Description", type: "longText" },
    { key: "price", label: "Price", type: "currency", required: true },
    { key: "image", label: "Image", type: "image" },
  ],
  seed: [
    { id: "p1", name: "Sourdough Loaf", description: "48-hour ferment, crackly crust.", price: 8.5, image: "https://picsum.photos/seed/sourdough/800/600" },
    { id: "p2", name: "Butter Croissant", description: "Laminated with French butter, 27 layers.", price: 4.25, image: "https://picsum.photos/seed/croissant/800/600" },
    { id: "p3", name: "Cardamom Bun", description: "Swedish style, twisted and glazed.", price: 4.75, image: "https://picsum.photos/seed/cardamom/800/600" },
    { id: "p4", name: "Rye Seed Bread", description: "Dense, nutty, keeps for a week.", price: 9, image: "https://picsum.photos/seed/rye/800/600" },
    { id: "p5", name: "Pain au Chocolat", description: "Two batons of dark chocolate.", price: 4.95, image: "https://picsum.photos/seed/chocolat/800/600" },
    { id: "p6", name: "Olive Focaccia", description: "Rosemary, Kalamata olives, sea salt.", price: 7.5, image: "https://picsum.photos/seed/focaccia/800/600" },
  ],
});
p.logic.state.push({ key: "cart", type: "list", initial: [] }, { key: "cartCount", type: "number", initial: 0 });
p.logic.actions.push(
  { id: "goMenu", name: "Go to menu", steps: [{ kind: "navigate", to: "/menu" }] },
  { id: "addToCart", name: "Add to cart", steps: [{ kind: "appendItem", key: "cart", from: "event" }, { kind: "increment", key: "cartCount" }, { kind: "showToast", message: "Added to cart" }] },
  { id: "clearCart", name: "Clear cart", steps: [{ kind: "clearState", key: "cart" }, { kind: "setState", key: "cartCount", value: 0 }] },
  { id: "checkout", name: "Checkout", steps: [{ kind: "showToast", message: "Order placed! See you soon." }, { kind: "clearState", key: "cart" }, { kind: "setState", key: "cartCount", value: 0 }, { kind: "navigate", to: "/" }] },
  { id: "choosePlan", name: "Choose plan", steps: [{ kind: "showToast", message: "Nice pick! Tell us where to deliver." }, { kind: "navigate", to: "/contact" }] },
  { id: "sendContact", name: "Send contact form", steps: [{ kind: "submitForm" }, { kind: "showToast", message: "Message sent" }] },
);

const nav = () => n("block.navbar", { props: { brand: "Crumb & Co", links: [{ label: "Menu", to: "/menu" }, { label: "Subscribe", to: "/subscribe" }, { label: "Contact", to: "/contact" }], showCart: true, cartTo: "/cart" }, bind: { cartCount: "state.cartCount" } });
const footer = () => n("block.footer", { props: { brand: "Crumb & Co", text: "Baked before sunrise in Ahmedabad.", links: [{ label: "Menu", to: "/menu" }, { label: "Subscribe", to: "/subscribe" }, { label: "Contact", to: "/contact" }] } });
const page = (route: string) => p.pages.find((x) => x.route === route)!.root.id;
const add = (route: string, ...nodes: ReturnType<typeof n>[]) => { for (const x of nodes) p = insertNode(p, page(route), x); };

add("/",
  nav(),
  n("block.hero", { props: { eyebrow: "Fresh every morning", title: "Bread worth waking up for.", subtitle: "Small-batch sourdough, laminated pastries and seasonal bakes. Order by 9pm, pick up warm at 7am.", ctaLabel: "See the menu", ctaAction: "goMenu", image: "https://picsum.photos/seed/bakery/1200/900" } }),
  n("block.features", { props: { title: "Why people line up", columns: 3, items: [
    { icon: "🌾", title: "Stone-milled flour", text: "Heritage grains milled weekly, never bleached." },
    { icon: "⏱️", title: "Slow fermented", text: "48 hours of patience for flavor and easy digestion." },
    { icon: "🚲", title: "Local delivery", text: "Bike couriers within 5 km, before breakfast." },
  ] } }),
  n("block.productGrid", { props: { title: "Today's favourites", currency: "₹", onAdd: "addToCart" }, bind: { items: "data.products" } }),
  n("block.testimonials", { props: { items: [
    { quote: "The croissant ruined every other croissant for me.", name: "Aarav M.", role: "Regular since 2023" },
    { quote: "Subscription bread on my doorstep is peak adulthood.", name: "Neha K.", role: "Weekly subscriber" },
    { quote: "Cardamom buns. That's the review.", name: "Rohan S.", role: "Food blogger" },
  ] } }),
  n("block.cta", { props: { title: "Bread on autopilot", text: "Get a fresh loaf every week. Pause anytime.", buttonLabel: "Pick a plan", onClick: "choosePlan" } }),
  footer(),
);

// Menu page: built from raw elements + layouts to exercise the element compiler
const menuSection = n("layout.section", { style: { paddingY: "space.8", paddingX: "space.5" } });
const menuWrap = n("layout.container", { style: { maxWidth: 1120, width: "100%", gap: "space.4" } });
add("/menu", nav(), menuSection);
p = insertNode(p, menuSection.id, menuWrap);
p = insertNode(p, menuWrap.id, n("element.badge", { props: { text: "Baked today" } }));
p = insertNode(p, menuWrap.id, n("element.heading", { props: { text: "The full menu", level: "1" } }));
p = insertNode(p, menuWrap.id, n("element.text", { props: { text: "Everything below came out of the oven this morning. When it's gone, it's gone.", size: "lg", tone: "muted" } }));
p = insertNode(p, page("/menu"), n("block.productGrid", { props: { title: "", currency: "₹", onAdd: "addToCart" }, bind: { items: "data.products" } }));
p = insertNode(p, page("/menu"), n("block.faq", { props: { title: "Questions", items: [
  { q: "Do you have gluten-free options?", a: "Our rye seed loaf is low-gluten. A fully gluten-free line is coming soon." },
  { q: "What time can I pick up?", a: "From 7am to 11am, or until we sell out." },
  { q: "Do you deliver?", a: "Yes, within 5 km for orders over ₹500." },
] } }));
p = insertNode(p, page("/menu"), footer());

add("/cart", nav(), n("block.cart", { props: { title: "Your cart", currency: "₹", emptyText: "Your cart is empty. Go grab a croissant.", onCheckout: "checkout", onClear: "clearCart" }, bind: { items: "state.cart" } }), footer());

add("/subscribe", nav(), n("block.pricing", { props: { title: "Bread subscriptions", onSelect: "choosePlan", plans: [
  { name: "Weekly Loaf", price: "₹399", period: "/week", features: "1 sourdough loaf\nFree delivery\nPause anytime" },
  { name: "Breakfast Club", price: "₹899", period: "/week", features: "1 loaf + 4 pastries\nFree delivery\nMember-only bakes", highlighted: true },
  { name: "Office Box", price: "₹2,499", period: "/week", features: "20 pastries\nMonday delivery\nInvoice billing" },
] } }), footer());

add("/contact", nav(), n("block.contactForm", { props: { title: "Say hello", submitLabel: "Send message", successText: "Thanks! We'll get back to you within a day.", onSubmit: "sendContact" } }), footer());

p.pages = p.pages.map((pg) => ({ ...pg, meta: { title: pg.route === "/" ? "Crumb & Co Bakery" : `${pg.name} | Crumb & Co`, description: "Small-batch bakery in Ahmedabad." } }));
writeFileSync(new URL("../examples/bakery.project.json", import.meta.url), JSON.stringify(p, null, 2));
console.log("pages", p.pages.length, "version", p.version);
