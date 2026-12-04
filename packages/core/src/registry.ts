import type { Platform, StyleTokens } from "./types.ts";
import { STARTER_BASE } from "./starter.ts";
import { DEFS_V06 } from "./defs-v06.ts";
import { INPUT_EXTRA, INPUT_TYPES, V07_DEFS } from "./defs-v07.ts";
import { FORM_EMAIL_PROPS, NAVBAR_ACCOUNT_PROPS, V07B_DEFS } from "./defs-v07b.ts";
import { IMAGE_V08_PROPS, V08_DEFS } from "./defs-v08.ts";
import { V08B_DEFS } from "./defs-v08b.ts";
import { V09A_DEFS } from "./defs-v09a.ts";
import { V09B_DEFS } from "./defs-v09b.ts";
export type { Platform };

export type PropType = "string" | "text" | "number" | "boolean" | "enum" | "image" | "url" | "action" | "route" | "list" | "binding" | "collection" | "field" | "component" | "object" | "icon" | "color" | "date" | "code" | "svg";

export interface PropSpec {
  type: PropType;
  label: string;
  default?: unknown;
  required?: boolean;
  options?: string[]; // enum
  /** Friendlier labels for enum options. */
  optionLabels?: Record<string, string>;
  /** For "list": shape of each item. */
  item?: Record<string, PropSpec>;
  /** Can this prop be bound to data/state instead of a literal? */
  bindable?: boolean;
  /** Only relevant when this other boolean prop is on (hidden + not validated otherwise). */
  dependsOn?: string;
  /** For "field": the sibling prop that holds the collection id. */
  fieldOf?: string;
  /** Inspector section (props without one sit in the main group). */
  group?: string;
}

export type Support = "native" | "fallback" | "unsupported";

export interface BlockDefinition {
  type: string;
  category: "element" | "layout" | "block" | "component";
  /** Not shown in the library (e.g. component instances are inserted from the Components section). */
  hidden?: boolean;
  label: string;
  group: string;
  description: string;
  props: Record<string, PropSpec>;
  acceptsChildren: boolean;
  defaultStyle?: StyleTokens;
  /** Every block must answer: how does this render on each platform? */
  platforms: Record<Platform, Support>;
}

const ALL_NATIVE: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
const action = (label = "On click"): PropSpec => ({ type: "action", label });

const DEFS: BlockDefinition[] = [
  // ---------- Components ----------
  { type: "component.instance", category: "component", label: "Component", group: "Components", description: "An instance of a reusable component.", acceptsChildren: false, platforms: ALL_NATIVE, hidden: true,
    props: { component: { type: "component", label: "Component", required: true }, variant: { type: "string", label: "Variant", default: "" }, values: { type: "object", label: "Values", default: {} },
      active: { type: "boolean", label: "Active", default: false }, disabled: { type: "boolean", label: "Disabled", default: false }, events: { type: "object", label: "Events", default: {} } } },
  { type: "component.slot", category: "component", label: "Slot", group: "Components", description: "Layers this instance puts into one of the component's slots.", acceptsChildren: true, platforms: ALL_NATIVE, hidden: true,
    props: { slot: { type: "string", label: "Slot", required: true } } },

  // ---------- Elements ----------
  { type: "element.text", category: "element", label: "Text", group: "Basic", description: "Paragraph or inline text.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { text: { type: "text", label: "Text", default: "Your text here", required: true, bindable: true }, size: { type: "enum", label: "Size", options: ["xs", "sm", "md", "lg", "xl"], default: "md" }, tone: { type: "enum", label: "Tone", options: ["default", "muted", "primary", "accent"], default: "default" } } },
  { type: "element.heading", category: "element", label: "Heading", group: "Basic", description: "Section or page heading.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { text: { type: "string", label: "Text", default: "Heading", required: true, bindable: true }, level: { type: "enum", label: "Level", options: ["1", "2", "3", "4"], default: "2" } } },
  { type: "element.image", category: "element", label: "Image", group: "Media", description: "Responsive image.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { src: { type: "image", label: "Source", default: `${STARTER_BASE}/studio.webp`, required: true, bindable: true }, alt: { type: "string", label: "Alt text", default: "" }, fit: { type: "enum", label: "Fit", options: ["cover", "contain"], default: "cover" }, height: { type: "number", label: "Height (px)", default: 240 } } },
  { type: "element.button", category: "element", label: "Button", group: "Basic", description: "Clickable button that runs an action.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { label: { type: "string", label: "Label", default: "Click me", required: true, bindable: true }, variant: { type: "enum", label: "Variant", options: ["primary", "secondary", "outline", "ghost"], default: "primary" }, size: { type: "enum", label: "Size", options: ["sm", "md", "lg"], default: "md" }, onClick: action() } },
  { type: "element.link", category: "element", label: "Link", group: "Basic", description: "Text link to a page or URL.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { label: { type: "string", label: "Label", default: "Learn more", required: true }, to: { type: "route", label: "Page", default: "/" }, href: { type: "url", label: "External URL" } } },
  { type: "element.input", category: "element", label: "Input", group: "Forms", description: "Single-line text field.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { name: { type: "string", label: "Field name", default: "field", required: true }, label: { type: "string", label: "Label", default: "Label" }, placeholder: { type: "string", label: "Placeholder", default: "" }, inputType: { type: "enum", label: "Type", options: INPUT_TYPES, optionLabels: { "datetime-local": "Date + time", tel: "Phone", url: "Link" }, default: "text" }, required: { type: "boolean", label: "Required", default: false }, ...INPUT_EXTRA } },
  { type: "element.textarea", category: "element", label: "Text area", group: "Forms", description: "Multi-line text field.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { name: { type: "string", label: "Field name", default: "message", required: true }, label: { type: "string", label: "Label", default: "Message" }, placeholder: { type: "string", label: "Placeholder", default: "" }, rows: { type: "number", label: "Rows", default: 4 }, required: { type: "boolean", label: "Required", default: false }, ...INPUT_EXTRA } },
  { type: "element.divider", category: "element", label: "Divider", group: "Basic", description: "Horizontal rule.", acceptsChildren: false, platforms: ALL_NATIVE, props: {} },
  { type: "element.spacer", category: "element", label: "Spacer", group: "Basic", description: "Empty vertical space.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { size: { type: "number", label: "Size (px)", default: 32 } } },
  { type: "element.badge", category: "element", label: "Badge", group: "Basic", description: "Small label pill.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { text: { type: "string", label: "Text", default: "New", required: true, bindable: true } } },
  { type: "element.video", category: "element", label: "Video", group: "Media", description: "Embedded video file.", acceptsChildren: false,
    platforms: { web: "native", "react-native": "native", swift: "native", kotlin: "native" },
    props: { src: { type: "url", label: "Video URL", required: true, default: "" }, poster: { type: "image", label: "Poster" }, controls: { type: "boolean", label: "Show controls", default: true } } },

  // ---------- Layouts ----------
  { type: "layout.section", category: "layout", label: "Section", group: "Layout", description: "Full-width band with centered content.", acceptsChildren: true, platforms: ALL_NATIVE,
    props: { anchor: { type: "string", label: "Anchor id" } }, defaultStyle: { paddingY: "space.8", paddingX: "space.5" } },
  { type: "layout.container", category: "layout", label: "Container", group: "Layout", description: "Max-width wrapper.", acceptsChildren: true, platforms: ALL_NATIVE,
    props: {}, defaultStyle: { maxWidth: 1120, width: "100%" } },
  { type: "layout.stack", category: "layout", label: "Stack", group: "Layout", description: "Vertical or horizontal flex stack.", acceptsChildren: true, platforms: ALL_NATIVE,
    props: { to: { type: "route", label: "Link to page" } }, defaultStyle: { direction: "column", gap: "space.4" } },
  { type: "layout.grid", category: "layout", label: "Grid", group: "Layout", description: "Responsive column grid.", acceptsChildren: true,
    platforms: { web: "native", "react-native": "fallback", swift: "native", kotlin: "native" },
    props: {}, defaultStyle: { columns: 3, gap: "space.5" } },
  { type: "layout.card", category: "layout", label: "Card", group: "Layout", description: "Surface with padding, radius and shadow.", acceptsChildren: true, platforms: ALL_NATIVE,
    props: { to: { type: "route", label: "Link to page" } }, defaultStyle: { padding: "space.5", radius: "radius.lg", background: "color.surface", shadow: "shadow.sm", direction: "column", gap: "space.3" } },
  { type: "layout.collectionList", category: "layout", label: "Collection list", group: "CMS", description: "Repeats its content for every item in a collection.", acceptsChildren: true, platforms: ALL_NATIVE,
    props: {
      collection: { type: "collection", label: "Collection", required: true },
      sortBy: { type: "field", label: "Sort by", fieldOf: "collection", default: "" },
      sortDir: { type: "enum", label: "Order", options: ["asc", "desc"], default: "asc", dependsOn: "sortBy" },
      filterField: { type: "field", label: "Filter by", fieldOf: "collection", default: "" },
      filterOp: { type: "enum", label: "Condition", options: ["is", "isNot", "contains", "gt", "lt"], default: "is", dependsOn: "filterField" },
      filterValue: { type: "string", label: "Value", default: "", dependsOn: "filterField" },
      limit: { type: "number", label: "Max items (0 = all)", default: 0 },
      perPage: { type: "number", label: "Items per page (0 = all)", default: 0 },
      paging: { type: "enum", label: "Show more with", options: ["pages", "more"], optionLabels: { pages: "Page numbers", more: "Load more button" }, default: "pages", dependsOn: "perPage" },
      search: { type: "boolean", label: "Search box", default: false },
      searchField: { type: "field", label: "Search in", fieldOf: "collection", default: "", dependsOn: "search" },
      searchPlaceholder: { type: "string", label: "Search placeholder", default: "Search…", dependsOn: "search" },
      emptyText: { type: "string", label: "Empty message", default: "Nothing here yet." },
    },
    defaultStyle: { columns: 3, gap: "space.5" } },

  // ---------- Blocks ----------
  { type: "block.navbar", category: "block", label: "Navbar", group: "Navigation", description: "Top bar with brand, links and optional cart.", acceptsChildren: false,
    platforms: { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" },
    props: { brand: { type: "string", label: "Brand", default: "Brand", required: true }, links: { type: "list", label: "Links", default: [], item: { label: { type: "string", label: "Label" }, to: { type: "route", label: "Page" } } }, showCart: { type: "boolean", label: "Show cart", default: false }, cartTo: { type: "route", label: "Cart page", default: "/cart", dependsOn: "showCart" }, cartCount: { type: "number", label: "Cart count", default: 0, bindable: true, dependsOn: "showCart" }, phoneMenu: { type: "boolean", label: "Menu button on phones", default: false }, ...NAVBAR_ACCOUNT_PROPS } },
  { type: "block.hero", category: "block", label: "Hero", group: "Headers", description: "Big headline, subtext, CTA and image.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { eyebrow: { type: "string", label: "Eyebrow" }, title: { type: "string", label: "Title", default: "Build something great", required: true }, subtitle: { type: "text", label: "Subtitle", default: "" }, ctaLabel: { type: "string", label: "Button label", default: "Get started" }, ctaAction: action("Button action"), image: { type: "image", label: "Image" }, align: { type: "enum", label: "Layout", options: ["split", "center"], default: "split" } } },
  { type: "block.features", category: "block", label: "Feature grid", group: "Content", description: "Grid of icon/title/text features.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Features" }, items: { type: "list", label: "Features", default: [], item: { icon: { type: "string", label: "Emoji/icon" }, title: { type: "string", label: "Title" }, text: { type: "text", label: "Text" } } }, columns: { type: "number", label: "Columns", default: 3 } } },
  { type: "block.productGrid", category: "block", label: "Product grid", group: "Commerce", description: "Products from a collection with add-to-cart.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Products" }, items: { type: "binding", label: "Products", required: true, bindable: true }, currency: { type: "string", label: "Currency symbol", default: "$" }, onAdd: action("Add to cart") } },
  { type: "block.cart", category: "block", label: "Cart", group: "Commerce", description: "Cart line items, total and checkout.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Your cart" }, items: { type: "binding", label: "Cart items", required: true, bindable: true }, currency: { type: "string", label: "Currency symbol", default: "$" }, emptyText: { type: "string", label: "Empty text", default: "Your cart is empty." }, onCheckout: action("Checkout"), onClear: action("Clear cart") } },
  { type: "block.buyBox", category: "block", label: "Buy box", group: "Commerce", description: "A store product's options, live price + stock, quantity and Add to cart. Bind it to item.id on a product page.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { product: { type: "string", label: "Product", default: "", bindable: true }, showQty: { type: "boolean", label: "Quantity picker", default: true }, label: { type: "string", label: "Button", default: "Add to cart" }, onAdded: action("After adding") } },
  { type: "block.pricing", category: "block", label: "Pricing table", group: "Commerce", description: "Plan cards with features and CTA.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Pricing" }, plans: { type: "list", label: "Plans", default: [], item: { name: { type: "string", label: "Name" }, price: { type: "string", label: "Price" }, period: { type: "string", label: "Period" }, features: { type: "text", label: "Features (one per line)" }, highlighted: { type: "boolean", label: "Highlight" } } }, onSelect: action("Plan button") } },
  { type: "block.testimonials", category: "block", label: "Testimonials", group: "Social proof", description: "Customer quotes.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "What people say" }, items: { type: "list", label: "Quotes", default: [], item: { quote: { type: "text", label: "Quote" }, name: { type: "string", label: "Name" }, role: { type: "string", label: "Role" } } } } },
  { type: "block.faq", category: "block", label: "FAQ", group: "Content", description: "Expandable questions.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "FAQ" }, items: { type: "list", label: "Questions", default: [], item: { q: { type: "string", label: "Question" }, a: { type: "text", label: "Answer" } } } } },
  { type: "block.cta", category: "block", label: "Call to action", group: "Content", description: "Colored band with headline and button.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Ready?", required: true }, text: { type: "text", label: "Text" }, buttonLabel: { type: "string", label: "Button", default: "Let's go" }, onClick: action() } },
  { type: "block.contactForm", category: "block", label: "Contact form", group: "Forms", description: "Name, email, message + submit.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Contact us" }, submitLabel: { type: "string", label: "Submit label", default: "Send" }, successText: { type: "string", label: "Success message", default: "Thanks! We'll be in touch." }, onSubmit: action("On submit") } },
  { type: "block.footer", category: "block", label: "Footer", group: "Navigation", description: "Brand, links and copyright.", acceptsChildren: false, platforms: ALL_NATIVE,
    props: { brand: { type: "string", label: "Brand", default: "Brand" }, text: { type: "string", label: "Text", default: "" }, links: { type: "list", label: "Links", default: [], item: { label: { type: "string", label: "Label" }, to: { type: "route", label: "Page" } } } } },
];

export class Registry {
  private defs = new Map<string, BlockDefinition>();
  constructor(defs: BlockDefinition[] = []) {
    for (const d of defs) this.register(d);
  }
  register(def: BlockDefinition): void {
    if (this.defs.has(def.type)) throw new Error(`Block type already registered: ${def.type}`);
    if (!/^(element|layout|block|component|html|code)\.[a-zA-Z][a-zA-Z0-9]*$/.test(def.type)) throw new Error(`Invalid block type id: ${def.type}`);
    this.defs.set(def.type, def);
  }
  get(type: string): BlockDefinition | undefined {
    return this.defs.get(type);
  }
  has(type: string): boolean {
    return this.defs.has(type);
  }
  all(): BlockDefinition[] {
    return [...this.defs.values()];
  }
  byCategory(c: BlockDefinition["category"]): BlockDefinition[] {
    return this.all().filter((d) => d.category === c);
  }
  defaultsFor(type: string): Record<string, unknown> {
    const def = this.get(type);
    if (!def) throw new Error(`Unknown block type: ${type}`);
    const out: Record<string, unknown> = {};
    for (const [k, spec] of Object.entries(def.props)) if (spec.default !== undefined) out[k] = structuredClone(spec.default);
    return out;
  }
}

const withFormEmails = (d: BlockDefinition): BlockDefinition => (d.type === "layout.form" ? { ...d, props: { ...d.props, ...FORM_EMAIL_PROPS } } : d);
const withImageV08 = (d: BlockDefinition): BlockDefinition => (d.type === "element.image" ? { ...d, props: { ...d.props, ...IMAGE_V08_PROPS } } : d);
export const coreRegistry = new Registry([...DEFS.map(withImageV08), ...DEFS_V06, ...V07_DEFS.map(withFormEmails), ...V07B_DEFS, ...V08_DEFS, ...V08B_DEFS, ...V09A_DEFS, ...V09B_DEFS]);
