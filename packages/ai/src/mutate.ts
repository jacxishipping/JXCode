import { cloneNode, createNode } from "../../core/src/ops.ts";
import { starterPhoto } from "../../core/src/starter.ts";
import type { Node } from "../../core/src/types.ts";

/** v2.0a: seeded variety for the dataset: new copy, nudged styles, other colours, a child more or less. */
export type Rng = () => number;
export function rngFrom(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const pick = <T,>(r: Rng, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;

const ADJ = ["quiet", "bold", "honest", "simple", "slow", "bright", "local", "modern", "careful", "open", "small", "fresh", "clear", "warm", "steady", "handmade", "better", "real", "everyday", "lasting"];
const NOUN = ["coffee", "studio", "garden", "brand", "kitchen", "journey", "product", "team", "story", "craft", "workshop", "school", "clinic", "market", "library", "bakery", "app", "shop", "project", "community"];
const VERB = ["build", "design", "grow", "plan", "make", "launch", "brew", "teach", "ship", "share", "shape", "find", "track", "book", "learn", "discover"];
const BRANDS = ["Kiln", "Northwind", "Juniper", "Atlas & Oak", "Lumen", "Paperplane", "Saffron", "Tidewater", "Cobalt", "Marigold", "Fernway", "Osian", "Halcyon", "Brightside", "Pebble"];
export const randomBrand = (r: Rng) => pick(r, BRANDS);
function phrase(r: Rng, words: number): string {
  const out: string[] = [];
  const shapes = [() => `${pick(r, VERB)} ${pick(r, ADJ)} ${pick(r, NOUN)}s`, () => `the ${pick(r, ADJ)} ${pick(r, NOUN)}`, () => `${pick(r, ADJ)} ${pick(r, NOUN)}`, () => `for ${pick(r, NOUN)} people`, () => `${pick(r, VERB)} with us`];
  while (!out.length || out.join(" ").split(" ").length < words) out.push(pick(r, shapes)());
  const s = out.join(" ").split(" ").slice(0, Math.max(1, words)).join(" ");
  return s[0]!.toUpperCase() + s.slice(1);
}
const TEXT_KEYS = new Set(["text", "label", "title", "subtitle", "heading", "body", "quote", "author", "role", "description", "caption", "alt", "placeholder", "eyebrow", "question", "answer", "name", "cta", "price", "tagline", "value"]);
const isCopy = (k: string, v: unknown): v is string => TEXT_KEYS.has(k) && typeof v === "string" && !!v.trim() && !/^(https?:|\/|#|asset:|data:)/.test(v) && !/^[\d.,%$€₹+\-×x\s]+$/.test(v);
function newCopy(r: Rng, old: string): string {
  const n = old.replace(/<[^>]+>/g, "").trim().split(/\s+/).length;
  const tail = /[→.!?:]$/.exec(old.trim())?.[0] ?? "";
  return phrase(r, Math.max(1, Math.round(n * (0.7 + r() * 0.6)))) + (tail === "→" ? " →" : tail);
}
function copyIn(v: unknown, r: Rng, key = ""): unknown {
  if (isCopy(key, v)) return newCopy(r, v);
  if (Array.isArray(v)) return v.map((x) => copyIn(x, r, key));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyIn(x, r, k)]));
  return v;
}
const HEX = /^#[0-9a-f]{6}$/i;
const PALETTE = ["#1B1B19", "#0E4A3F", "#3D5A80", "#7A4E2D", "#C2563A", "#2F3A34", "#5B4B8A", "#14532D", "#9A3412", "#1E3A8A", "#FBF8EE", "#F1EEE8", "#FFFFFF", "#F6D7C3", "#DCE5D3", "#E8E1F2", "#FEF3C7", "#E0F2FE", "#77746B", "#6B7280"];
const NUMERIC = new Set(["fontSize", "maxWidth", "letterSpacing", "radius", "width", "height", "minHeight", "lineHeight", "borderWidth"]);
function styleIn(s: Record<string, unknown> | undefined, r: Rng): Record<string, unknown> | undefined {
  if (!s) return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (typeof v === "number" && NUMERIC.has(k) && r() < 0.5) out[k] = k === "lineHeight" ? Math.round(v * (0.9 + r() * 0.2) * 100) / 100 : Math.round(v * (0.75 + r() * 0.5));
    else if (typeof v === "string" && HEX.test(v) && r() < 0.35) out[k] = pick(r, PALETTE);
    else if (typeof v === "string" && /^space\.\d+$/.test(v) && r() < 0.3) out[k] = `space.${Math.max(0, Math.min(10, Number(v.slice(6)) + (r() < 0.5 ? -1 : 1)))}`;
    else out[k] = v;
  }
  return out;
}
// v2.5e round one never saw a link destination (and the model learned to leave them out): give links real ones.
const ROUTES = ["/work", "/pricing", "/about", "/blog", "/contact", "/shop", "/docs", "/careers", "/features", "/blog/first-steps", "/team", "#faq"];
const EXTERNAL = ["https://instagram.com", "https://x.com", "https://github.com", "https://youtube.com", "https://www.linkedin.com", "mailto:hello@example.com"];
function destination(n: Node, r: Rng): void {
  if (n.type === "element.link" && r() < 0.8) { if (r() < 0.8) { n.props = { ...n.props, to: pick(r, ROUTES) }; delete n.props.href; } else n.props = { ...n.props, href: pick(r, EXTERNAL) }; }
  else if (n.type === "layout.card" && r() < 0.2) n.props = { ...n.props, to: pick(r, ROUTES) };
}
export function mutate(n: Node, r: Rng, depth = 0): Node {
  const out: Node = { ...n, props: copyIn(n.props, r) as Record<string, unknown>, style: styleIn(n.style as Record<string, unknown>, r) as Node["style"] };
  if (n.name && r() < 0.5) out.name = phrase(r, 2);
  destination(out, r);
  if (n.children) {
    let kids = n.children.map((c) => mutate(c, r, depth + 1));
    if (kids.length >= 3 && r() < 0.2) kids.splice(Math.floor(r() * kids.length), 1);
    if (kids.length >= 2 && kids.length < 8 && r() < 0.15) { const i = Math.floor(r() * kids.length); kids.splice(i + 1, 0, mutate(cloneNode(kids[i]!), r, depth + 1)); }
    out.children = kids;
  }
  return out;
}

// ---------------------------------------------------------------- random layer trees
const LEAVES = ["element.heading", "element.text", "element.text", "element.button", "element.link", "element.image", "element.badge", "element.icon", "element.divider", "element.avatar", "element.quote"];
const BOXES = ["layout.stack", "layout.stack", "layout.grid", "layout.card", "layout.container"];
const SPACE = () => `space.${Math.floor(Math.random() * 9)}`;
export function randomTree(r: Rng, depth = 0): Node {
  if (depth === 0) {
    const sec = createNode("layout.section");
    sec.style = { paddingY: `space.${6 + Math.floor(r() * 5)}`, paddingX: `space.${3 + Math.floor(r() * 4)}`, ...(r() < 0.5 ? { background: pick(r, PALETTE) } : {}) };
    sec.children = [randomTree(r, 1)];
    return sec;
  }
  const leaf = depth >= 4 || (depth > 1 && r() < 0.45);
  const type = leaf ? pick(r, LEAVES) : pick(r, BOXES);
  const n = createNode(type);
  n.props = copyIn(n.props, r) as Record<string, unknown>;
  const st: Record<string, unknown> = {};
  if (type === "element.heading") { n.props.level = pick(r, ["1", "2", "3", "4"]); if (r() < 0.5) st.fontSize = 24 + Math.floor(r() * 60); if (r() < 0.3) st.letterSpacing = -Math.round(r() * 3); }
  if (type === "element.text" && r() < 0.5) n.props.size = pick(r, ["sm", "md", "lg", "xl"]);
  if (type === "element.image") { n.props.src = starterPhoto(String(Math.floor(r() * 1000)), 1200, 800); if (r() < 0.5) st.radius = Math.floor(r() * 24); }
  if (type === "element.button") n.props.variant = pick(r, ["primary", "secondary", "outline", "ghost"]);
  if (type === "layout.stack") { st.direction = r() < 0.6 ? "column" : "row"; st.gap = `space.${Math.floor(r() * 8)}`; if (r() < 0.4) st.align = pick(r, ["center", "start", "end", "stretch"]); if (st.direction === "row" && r() < 0.5) st.wrap = true; }
  if (type === "layout.grid") {
    const cols = 2 + Math.floor(r() * 3);
    st.columns = cols; st.gap = `space.${3 + Math.floor(r() * 4)}`; // a style (round one put it in props: invalid)
    if (r() < 0.6) n.responsive = { ...(cols > 2 && r() < 0.6 ? { tablet: { columns: 2 } } : {}), phone: { columns: r() < 0.7 ? 1 : 2 } } as Node["responsive"];
  }
  if (type === "layout.card" && r() < 0.6) { st.padding = `space.${3 + Math.floor(r() * 4)}`; st.radius = Math.floor(r() * 24); }
  if (type === "layout.container") st.maxWidth = pick(r, [720, 960, 1120, 1280]);
  if ((type.startsWith("element.") && r() < 0.3)) st.color = pick(r, PALETTE);
  if (Object.keys(st).length) n.style = { ...(n.style ?? {}), ...st } as Node["style"];
  destination(n, r);
  if (!leaf) n.children = Array.from({ length: 1 + Math.floor(r() * (type === "layout.grid" ? 4 : 3)) }, () => randomTree(r, depth + 1));
  void SPACE;
  return n;
}
