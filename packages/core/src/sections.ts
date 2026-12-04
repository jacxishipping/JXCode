import { createNode } from "./ops.ts";
import type { Node, StyleTokens } from "./types.ts";
import { starterPhoto } from "./starter.ts";
import { fontStack } from "./fonts.ts";

/**
 * Section library: ready-made sections built only from primitives (stacks, grids, cards, text, icons...),
 * so every piece stays editable and every compiler already knows how to export them.
 */

export interface SectionCtx { brand: string; routes: { label: string; to: string }[] }
export interface SectionPreset { id: string; name: string; category: string; description: string; build: (ctx: SectionCtx) => Node }

type R = Partial<Record<"tablet" | "phone", StyleTokens>>;
const mk = (type: string, props: Record<string, unknown> = {}, style?: StyleTokens, children?: Node[], responsive?: R, name?: string): Node => {
  const n = createNode(type, { props, ...(style ? { style } : {}), ...(children ? { children } : {}) });
  if (responsive) n.responsive = responsive;
  if (name) n.name = name;
  return n;
};
const pic = (seed: string, w = 1200, h = 900) => starterPhoto(seed, w, h);
const PHONE_COL: R = { phone: { direction: "column", align: "stretch" } };
const TABLET_COL: R = { tablet: { direction: "column", align: "stretch", gap: "space.6" } };

// ---------- atoms (Meridian: paper cream, ink outlines, forest, sage / peach / haze fills; EB Garamond display over Figtree) ----------
export const MERIDIAN = { paper: "#FBF8EE", ink: "#1B1B19", forest: "#0E4A3F", sage: "#DCE5D3", peach: "#F6D7C3", haze: "#E8E1F2", fog: "#77746B" };
const M = MERIDIAN;
const SERIF = fontStack("EB Garamond", "serif");
const SANS = fontStack("Figtree", "sans");
const FILLS = [M.sage, M.peach, M.haze];
let fillAt = 0;
const nextFill = () => FILLS[fillAt++ % FILLS.length]!;
const h = (text: string, level: "1" | "2" | "3" | "4" = "2", style?: StyleTokens, r?: R) => mk("element.heading", { text, level }, { fontFamily: SERIF, fontWeight: 400, ...(level === "3" || level === "4" ? { letterSpacing: -0.4, lineHeight: 1.15 } : {}), ...style }, undefined, r);
const big = (text: string, px = 64, style: StyleTokens = {}) => { const size = Math.round(px * 1.25); return h(text, "1", { fontSize: size, lineHeight: 0.98, letterSpacing: -Math.round(size * 0.04), ...style }, { tablet: { fontSize: Math.round(size * 0.74) }, phone: { fontSize: Math.max(40, Math.round(size * 0.48)), letterSpacing: -1.5 } }); };
const t = (text: string, size = "md", tone = "default", style?: StyleTokens) => mk("element.text", { text, size, tone }, { fontFamily: SANS, ...(tone === "muted" ? { color: M.fog } : {}), ...style });
const muted = (text: string, size = "lg", style?: StyleTokens) => t(text, size, "muted", { lineHeight: 1.55, ...style });
const eyebrow = (text: string, style: StyleTokens = {}) => t(text, "sm", "default", { fontWeight: 600, letterSpacing: 0.4, color: M.forest, ...style });
/** Ink-outlined "sticker" button: peach fill, hard offset shadow that lifts on hover + presses flat on tap. Outline = ghost. */
const btn = (label: string, variant = "primary", size = "lg") => {
  const b = mk("element.button", { label, variant, size });
  const ghost = variant === "outline" || variant === "ghost" || variant === "secondary";
  b.style = { background: ghost ? "transparent" : M.peach, ...(ghost ? { borderColor: "currentColor" } : { color: M.ink, borderColor: M.ink }), borderWidth: 2, radius: 12, fontFamily: SANS, fontWeight: 600, ...(ghost ? {} : { shadow: "shadow.sm" }) };
  if (!ghost) b.effects = { hover: { x: -2, y: -2, shadow: "shadow.md" }, press: { x: 3, y: 3, shadow: "shadow.none" }, transition: 180, easing: "snappy" };
  return b;
};
const badge = (text: string, style: StyleTokens = {}) => mk("element.badge", { text }, { background: M.paper, color: M.ink, borderWidth: 2, borderColor: M.ink, radius: 999, fontFamily: SANS, fontWeight: 600, ...style });
const icon = (name: string, o: { size?: number; tone?: string; badge?: boolean } = {}) => mk("element.icon", { icon: name, size: o.size ?? 24, tone: o.tone ?? "primary", badge: o.badge ?? true, stroke: 2 });
const img = (seed: string, height = 380, style: StyleTokens = {}, w = 1200, hh = 900, alt = "") => mk("element.image", { src: pic(seed, w, hh), height, alt }, { radius: 28, borderWidth: 2, borderColor: M.ink, ...style, shadow: "shadow.none" }, undefined, height > 300 ? { phone: { height: Math.round(height * 0.62) } } : undefined);
const link = (label: string, to = "/") => mk("element.link", { label, to }, { fontFamily: SANS, fontWeight: 600 });
const list = (items: string[], style = "check", iconColor = "primary") => mk("element.list", { items: items.join("\n"), style, iconColor }, { fontFamily: SANS });
const avatar = (seed: string, name: string, caption = "", size = 44, showName = true) => mk("element.avatar", { src: pic(seed, 240, 240), name, caption, size, showName }, { fontFamily: SANS });

// ---------- layout ----------
const col = (children: Node[], style: StyleTokens = {}, r?: R, name?: string) => mk("layout.stack", {}, { direction: "column", gap: "space.3", ...style }, children, r, name);
const row = (children: Node[], style: StyleTokens = {}, r?: R) => mk("layout.stack", {}, { direction: "row", gap: "space.3", align: "center", wrap: true, ...style }, children, r);
const grid = (cols: number, children: Node[], style: StyleTokens = {}, r?: R) => mk("layout.grid", {}, { columns: cols, gap: "space.5", ...style }, children, r);
/** Meridian card: big corners, a 2px ink outline, no soft shadow, filled sage / peach / haze in turn. */
const card = (children: Node[], style: StyleTokens = {}) => mk("layout.card", {}, { padding: "space.6", gap: "space.3", radius: 32, background: nextFill(), shadow: "shadow.none", direction: "column", borderWidth: 2, borderColor: M.ink, color: M.ink, ...style }, children);
const wrapc = (children: Node[], style: StyleTokens = {}) => mk("layout.container", {}, { maxWidth: 1120, width: "100%", gap: "space.7", ...style }, children);
const section = (name: string, children: Node[], style: StyleTokens = {}, inner: StyleTokens = {}) => { fillAt = 0; return mk("layout.section", {}, { paddingY: "space.9", paddingX: "space.5", background: M.paper, color: M.ink, ...style }, [wrapc(children, inner)], { phone: { paddingY: "space.8" } }, name); };
const head = (title: string, text?: string, o: { eyebrow?: string; align?: "center" | "left"; px?: number } = {}) => {
  const c = (o.align ?? "center") === "center";
  const px = Math.round((o.px ?? 44) * 1.3);
  return col([
    ...(o.eyebrow ? [eyebrow(o.eyebrow)] : []),
    h(title, "2", { fontSize: px, lineHeight: 1.0, letterSpacing: -Math.round(px * 0.035) }, { tablet: { fontSize: Math.round(px * 0.8) }, phone: { fontSize: 38, letterSpacing: -1 } }),
    ...(text ? [muted(text)] : []),
  ], { gap: "space.4", align: c ? "center" : "start", textAlign: c ? "center" : "left", maxWidth: 760, width: "100%", alignSelf: c ? "center" : "start" });
};
const split = (a: Node, b: Node, style: StyleTokens = {}) => {
  a.style = { ...a.style, width: "fill" };
  b.style = { ...b.style, width: "fill" };
  return row([a, b], { gap: "space.8", align: "center", wrap: false, ...style }, TABLET_COL);
};

const BRANDS = ["Northwind", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Acme"];
const brand = (name: string) => h(name, "3", { color: M.ink, fontStyle: "italic", fontWeight: 400, letterSpacing: -0.5, opacity: 0.7 });

// ---------- forms ----------
const formNode = (name: string, props: Record<string, unknown>, children: Node[]) => mk("layout.form", { name, honeypot: true, ...props }, { gap: "space.4", width: "100%" }, children);
const field = (type: string, props: Record<string, unknown>, style?: StyleTokens) => mk(type, props, style);

// ---------- presets ----------
export const SECTIONS: SectionPreset[] = [
  // Hero
  { id: "hero-centered", name: "Hero: centered", category: "Hero", description: "Badge, big headline, two buttons, product shot.", build: () => section("Hero", [
    col([badge("New · Version 2 is here", { alignSelf: "center" }), big("Build faster.\nShip happier."), muted("Everything your team needs to plan, build and launch, in one calm place.", "xl", { maxWidth: 640 }), row([btn("Get started"), btn("Watch demo", "outline")], { justify: "center" })], { align: "center", textAlign: "center", gap: "space.5" }),
    img("herodash", 520, { shadow: "shadow.sm" }, 1600, 1000),
  ], { paddingY: "space.10" }) },
  { id: "hero-split", name: "Hero: split", category: "Hero", description: "Copy and proof on the left, image on the right.", build: () => section("Hero", [
    split(
      col([eyebrow("Loved by 12,000+ teams"), big("The simplest way to run your business.", 56), muted("Bookings, payments and customer messages in one tidy dashboard. Set up in five minutes."),
        row([btn("Start free trial"), btn("Book a demo", "secondary")]),
        row([row([avatar("p1", "", "", 34, false), avatar("p2", "", "", 34, false), avatar("p3", "", "", 34, false)], { gap: "space.1", wrap: false }), mk("element.rating", { value: 5, max: 5, label: "4.9 from 2,000+ reviews" })], { gap: "space.4" }),
      ], { gap: "space.5" }),
      img("herosplit", 520, { shadow: "shadow.sm" }, 1200, 1300),
    ),
  ]) },
  { id: "hero-gradient", name: "Hero: gradient", category: "Hero", description: "Bold color wash with a typewriter headline.", build: () => section("Hero", [
    col([badge("Launching today", { alignSelf: "center", background: "rgba(255,255,255,.18)", color: M.paper }),
      mk("element.typewriter", { prefix: "Make ", words: "websites\nmobile apps\nonline stores", suffix: "", speed: 70, level: "1" }, { fontSize: 64, lineHeight: 1.05, letterSpacing: -2 }, undefined, { phone: { fontSize: 38 } }),
      t("No code, no limits. Design it, connect your data and publish in an afternoon.", "xl", "default", { opacity: 0.9, maxWidth: 620 }),
      row([btn("Start building", "secondary"), btn("See examples", "ghost")], { justify: "center" })], { align: "center", textAlign: "center", gap: "space.5" }),
  ], { background: M.ink, color: M.paper, paddingY: "space.10" }) },
  { id: "hero-image", name: "Hero: photo + glass", category: "Hero", description: "Full-bleed photo with a frosted glass card.", build: () => section("Hero", [
    col([eyebrow("Spring collection", { color: "#ffffff" }), big("Made slowly. Made to last.", 60), t("Small-batch pieces from independent makers, delivered free across India.", "lg", "default", { opacity: 0.9 }), row([btn("Shop the edit", "secondary"), btn("Our story", "ghost")])],
      { gap: "space.4", maxWidth: 560, padding: "space.7", radius: 28, background: "rgba(12,14,22,.45)", backdropBlur: 14, color: "#ffffff" }),
  ], { backgroundImage: pic("heroglass", 1800, 1100), minHeight: 640, justify: "center", paddingY: "space.10" }) },
  { id: "hero-app", name: "Hero: app launch", category: "Hero", description: "App pitch with store buttons and a phone shot.", build: () => section("Hero", [
    split(
      col([eyebrow("iPhone · Android"), big("Your money, finally organised.", 56), muted("Track spending, split bills and grow savings with an app that feels like a friend."), row([btn("Download on the App Store"), btn("Get it on Google Play", "outline")]), row([icon("shield-check", { size: 18 }), t("Bank-grade security. Never sells your data.", "sm", "muted")], { gap: "space.2" })], { gap: "space.5" }),
      img("heroapp", 560, { radius: 40, shadow: "shadow.sm", maxWidth: 340, alignSelf: "center" }, 700, 1300),
    ),
  ]) },
  { id: "hero-minimal", name: "Hero: minimal", category: "Hero", description: "Huge left-aligned headline, one link. Very editorial.", build: () => section("Hero", [
    col([t("Studio North · Independent design studio", "sm", "muted", { fontWeight: 700 }), big("We design brands people remember.", 80, { maxWidth: 980 }), row([link("See our work →"), link("Get in touch")], { gap: "space.6" })], { gap: "space.6" }),
  ], { paddingY: "space.10" }) },
  { id: "hero-video", name: "Hero: video", category: "Hero", description: "Headline over an embedded product video.", build: () => section("Hero", [
    head("See it in action", "A two-minute tour of everything you can build."),
    mk("element.embed", { url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", aspect: "16:9", title: "Product tour" }, { radius: 28, shadow: "shadow.sm" }),
  ]) },

  // Logos + proof
  { id: "logos-ticker", name: "Logo ticker", category: "Logos", description: "Endless scrolling row of customer logos.", build: () => section("Logos", [
    t("Trusted by product teams at", "sm", "muted", { textAlign: "center", fontWeight: 700 }),
    mk("layout.ticker", { speed: 28, direction: "left", gap: 64, pauseOnHover: true, fade: true }, undefined, BRANDS.map(brand)),
  ], { paddingY: "space.7" }, { gap: "space.5" }) },
  { id: "logos-grid", name: "Logo grid", category: "Logos", description: "Customer logos in a tidy grid.", build: () => section("Logos", [
    head("Teams that switched and stayed"),
    grid(4, BRANDS.map((b) => card([brand(b)], { align: "center", padding: "space.6", shadow: undefined })), { gap: "space.4" }, { phone: { columns: 2 } }),
  ]) },
  { id: "stats-band", name: "Stats band", category: "Stats", description: "Four animated counters on a color band.", build: () => section("Stats", [
    grid(4, [["12000", "+", "Teams on board"], ["98", "%", "Would recommend"], ["4", "x", "Faster launches"], ["24", "/7", "Human support"]].map(([n, suf, label]) => col([mk("element.counter", { to: Number(n), from: 0, duration: 1800, decimals: 0, prefix: "", suffix: suf, size: "display" }), t(label!, "md", "default", { opacity: 0.85, fontWeight: 600 })], { gap: "space.2", align: "center", textAlign: "center" })), { gap: "space.6" }, { phone: { columns: 2 } }),
  ], { background: M.forest, color: M.paper, paddingY: "space.8" }) },
  { id: "stats-cards", name: "Stats cards", category: "Stats", description: "Metrics in cards with icons and short notes.", build: () => section("Stats", [
    head("Numbers we're proud of", "Measured across 2,400 customers last year.", { eyebrow: "Impact" }),
    grid(3, [["trending-up", "312", "%", "Average revenue lift"], ["clock", "9", " hrs", "Saved per person, weekly"], ["smile", "4.9", "", "Customer rating"]].map(([ic, n, suf, label]) => card([icon(ic!), mk("element.counter", { to: Number(n), from: 0, duration: 1600, decimals: n!.includes(".") ? 1 : 0, prefix: "", suffix: suf, size: "xxl" }), muted(label!, "md")]))),
  ]) },

  // Features
  { id: "features-cards", name: "Features: 3 cards", category: "Features", description: "Icon cards with title and text.", build: () => section("Features", [
    head("Everything you need, nothing you don't", "Powerful on day one, simple on day one hundred.", { eyebrow: "Features" }),
    grid(3, [["zap", "Fast by default", "Pages load in under a second on any phone."], ["shield-check", "Secure", "Encryption, backups and roles built in."], ["sparkles", "Delightful", "Thoughtful details your customers will notice."]].map(([ic, ti, tx]) => card([icon(ic!), h(ti!, "3"), muted(tx!, "md")]))),
  ]) },
  { id: "features-grid", name: "Features: 6 icons", category: "Features", description: "Two rows of icon + text, no boxes.", build: () => section("Features", [
    head("Built for the way you work"),
    grid(3, [["layout-dashboard", "Dashboards", "See every number that matters at a glance."], ["workflow", "Automations", "Hand repetitive work to rules that never sleep."], ["users", "Collaboration", "Comments, mentions and shared views."], ["database", "Your data", "Import a spreadsheet or connect a database."], ["smartphone", "Mobile apps", "Native iOS and Android from the same project."], ["code-xml", "Real code", "Export clean code whenever you want it."]].map(([ic, ti, tx]) => col([icon(ic!, { size: 22 }), h(ti!, "3"), muted(tx!, "md")], { gap: "space.2" })), { gap: "space.7" }),
  ]) },
  { id: "feature-left", name: "Feature: image left", category: "Features", description: "Image beside a headline, text and checklist.", build: () => section("Feature", [
    split(img("featleft", 460), col([eyebrow("Insights"), h("Know what's working, instantly", "2", { fontSize: 40, lineHeight: 1.1 }, { phone: { fontSize: 30 } }), muted("Live reports show which pages convert, which campaigns pay off and where people drop off."), list(["Real-time dashboards", "Weekly email digests", "Export to CSV in one click"]), btn("Explore analytics", "primary", "md")], { gap: "space.4", align: "start" })),
  ]) },
  { id: "feature-right", name: "Feature: image right", category: "Features", description: "Mirror of the image-left layout.", build: () => section("Feature", [
    split(col([eyebrow("Payments"), h("Get paid in a tap", "2", { fontSize: 40, lineHeight: 1.1 }, { phone: { fontSize: 30 } }), muted("Cards, UPI and wallets with instant payouts. No setup fees, no surprises."), list(["UPI, cards and wallets", "Automatic invoices", "Payouts in 24 hours"]), btn("Start accepting payments", "primary", "md")], { gap: "space.4", align: "start" }), img("featright", 460)),
  ]) },
  { id: "bento", name: "Bento grid", category: "Features", description: "Mixed-size tiles, Apple-style.", build: () => section("Bento", [
    head("One app. Every superpower.", undefined, { eyebrow: "Overview" }),
    grid(3, [
      card([icon("sparkles"), h("AI that writes with you", "3"), muted("Drafts, rewrites and summaries in your voice.", "md"), img("bento1", 220, { marginTop: "space.3" })], { colSpan: 2, background: M.sage, borderWidth: undefined, shadow: undefined }),
      card([icon("lock"), h("Private by design", "3"), muted("Your data never trains anyone's model.", "md")]),
      card([icon("globe"), h("Works everywhere", "3"), muted("Web, iOS, Android and desktop.", "md")]),
      card([icon("zap"), h("Instant sync", "3"), muted("Edits show up on every device in milliseconds.", "md"), img("bento2", 200, { marginTop: "space.3" })], { colSpan: 2, background: M.ink, color: M.paper, borderWidth: undefined, shadow: undefined }),
    ], { gap: "space.4", dense: true }),
  ]) },
  { id: "steps", name: "How it works", category: "Features", description: "Three numbered steps.", build: () => section("Steps", [
    head("Up and running in three steps", undefined, { eyebrow: "How it works" }),
    grid(3, [["01", "Pick a template", "Start from 20+ designs or a blank page."], ["02", "Make it yours", "Drag, drop, restyle. Connect your data."], ["03", "Publish", "Go live on the web and in the app stores."]].map(([n, ti, tx]) => col([h(n!, "2", { color: M.forest, fontSize: 48, opacity: 0.9 }), h(ti!, "3"), muted(tx!, "md")], { gap: "space.2", paddingY: "space.4", borderColor: M.ink }))),
  ]) },
  { id: "feature-tabs", name: "Feature tabs", category: "Features", description: "Tabs that each show a feature with an image.", build: () => section("Feature tabs", [
    head("One workspace for the whole team"),
    mk("layout.tabs", { labels: "Plan\nBuild\nLaunch", variant: "pills" }, { align: "center" }, [["Plan the work", "Roadmaps, sprints and docs that stay in sync.", "tabplan"], ["Build together", "Live cursors, comments and reviews in context.", "tabbuild"], ["Launch with confidence", "Checklists, approvals and one-click publish.", "tablaunch"]].map(([ti, tx, seed]) => split(col([h(ti!, "3", { fontSize: 30 }), muted(tx!), list(["Templates for every team", "Keyboard-first and fast", "Works offline"])], { gap: "space.3" }), img(seed!, 360)))),
  ]) },

  // Content
  { id: "gallery", name: "Image gallery", category: "Content", description: "Six photos in a responsive grid.", build: () => section("Gallery", [
    head("Moments from the studio"),
    grid(3, [1, 2, 3, 4, 5, 6].map((i) => img(`gal${i}`, i % 3 === 1 ? 420 : 260, {}, 900, 900)), { gap: "space.4", dense: true }),
  ]) },
  { id: "gallery-carousel", name: "Carousel", category: "Content", description: "Swipeable cards with captions.", build: () => section("Carousel", [
    head("Recent projects", "Swipe through a few favourites."),
    mk("layout.carousel", { perView: 3, gap: 20, autoplay: 0, arrows: true, dots: true }, undefined, ["Harbor Hotel", "Lumen Bank", "Atlas Trails", "Field Notes", "Orbit OS"].map((n, i) => card([img(`car${i}`, 220, { radius: "radius.md" }), h(n, "4"), t("Brand · Web · App", "sm", "muted")], { padding: "space.4", gap: "space.2" }))),
  ]) },
  { id: "quote-big", name: "Big quote", category: "Content", description: "One standout testimonial, centered.", build: () => section("Quote", [
    col([mk("element.rating", { value: 5, max: 5, label: "" }), mk("element.quote", { text: "We rebuilt our whole site in a weekend and conversions went up 40%. I honestly can't imagine going back.", author: "", role: "" }, { textAlign: "center", maxWidth: 820 }), avatar("quoteguy", "Rahul Mehta", "Founder, Chai Point Labs", 52)], { align: "center", textAlign: "center", gap: "space.5" }),
  ]) },
  { id: "timeline", name: "Timeline", category: "Content", description: "Milestones down a vertical line.", build: () => section("Timeline", [
    head("Our story so far", undefined, { eyebrow: "About" }),
    col([["2021", "Started in a garage", "Two friends, one laptop and a lot of chai."], ["2022", "First 1,000 customers", "Mostly word of mouth. We still answer every email."], ["2024", "Raised our seed round", "Backed by people who build what they invest in."], ["2026", "Going global", "Teams in 40 countries now run on us."]].map(([y, ti, tx]) => row([t(y!, "lg", "primary", { fontWeight: 900, width: 90 }), col([h(ti!, "3"), muted(tx!, "md")], { gap: "space.1", width: "fill", paddingX: "space.5", borderColor: M.ink })], { align: "start", wrap: false, gap: "space.4", paddingY: "space.4" }, PHONE_COL)), { gap: "space.1", maxWidth: 760, width: "100%", alignSelf: "center" }),
  ]) },
  { id: "rich-article", name: "Article", category: "Content", description: "Readable long-form text with headings and lists.", build: () => section("Article", [
    col([eyebrow("Guide · 6 min read"), h("How we design for calm", "1", { fontSize: 48, lineHeight: 1.1 }, { phone: { fontSize: 34 } }), muted("Notes from a decade of building quiet, useful software."),
      mk("element.richText", { source: "Most products shout. **Calm products wait** until you need them, then get out of the way.\n\n## Three rules we follow\n\n1. Show one thing at a time\n2. Make the next step obvious\n3. Never punish a mistake\n\n> If it needs a tutorial, it needs a redesign.\n\nRead more on [our blog](/)." })], { gap: "space.4", maxWidth: 720, width: "100%", alignSelf: "center" }),
  ]) },

  // Testimonials
  { id: "testimonials-grid", name: "Testimonials grid", category: "Testimonials", description: "Three review cards with stars and faces.", build: () => section("Testimonials", [
    head("Loved by thousands", "Don't take our word for it."),
    grid(3, [["t1", "Priya Sharma", "Product lead, Zeta", "The cleanest tool our team has ever used. Onboarding took an afternoon."], ["t2", "Marco Rossi", "Founder, Forno", "We launched our online store in two days. Sales doubled the next month."], ["t3", "Aisha Khan", "Designer", "Finally a builder that respects good typography. It just looks right."]].map(([seed, n, r, q]) => card([mk("element.rating", { value: 5, max: 5, label: "" }), t(q!, "lg", "default", { lineHeight: 1.5 }), avatar(seed!, n!, r!, 40)], { gap: "space.4" }))),
  ]) },
  { id: "testimonial-carousel", name: "Testimonial slider", category: "Testimonials", description: "Big quotes that slide, with autoplay.", build: () => section("Testimonials", [
    mk("layout.carousel", { perView: 1, gap: 24, autoplay: 6, arrows: true, dots: true }, undefined, [["s1", "Neha Gupta", "COO, Bloom", "It replaced four tools and two spreadsheets. Our Monday meetings are now ten minutes."], ["s2", "Daniel Park", "CTO, Lattice", "The exported code is genuinely clean. Our engineers were shocked."], ["s3", "Sara Ali", "Owner, Saffron Table", "Bookings went up the week we launched. Customers say the site feels premium."]].map(([seed, n, r, q]) => card([mk("element.quote", { text: q, author: "", role: "" }, { textAlign: "center" }), avatar(seed!, n!, r!, 48)], { align: "center", textAlign: "center", padding: "space.8", gap: "space.5", background: M.sage, borderWidth: undefined, shadow: undefined }))),
  ]) },
  { id: "reviews-wall", name: "Reviews wall", category: "Testimonials", description: "A wall of short reviews in two columns.", build: () => section("Reviews", [
    head("What customers are saying", "4.9 average from 2,000+ reviews.", { eyebrow: "Reviews" }),
    grid(2, [["w1", "Kabir", "Ridiculously easy. I built my portfolio on my phone."], ["w2", "Meera", "Support replied in four minutes on a Sunday."], ["w3", "Arjun", "The templates are better than what we paid an agency for."], ["w4", "Zoya", "Export to code saved our launch."]].map(([seed, n, q]) => card([row([avatar(seed!, n!, "Verified customer", 36), mk("element.rating", { value: 5, max: 5, label: "" })], { justify: "between" }), t(q!, "md")], { gap: "space.3" })), { gap: "space.4" }),
  ]) },

  // Pricing
  { id: "pricing-cards", name: "Pricing cards", category: "Pricing", description: "Three plans, the middle one highlighted.", build: () => section("Pricing", [
    head("Simple, honest pricing", "Start free. Upgrade when you grow.", { eyebrow: "Pricing" }),
    grid(3, [
      ["Starter", "₹0", "/month", ["1 project", "Community support", "Basic analytics"], false],
      ["Pro", "₹999", "/month", ["Unlimited projects", "Custom domain", "Priority support", "Remove branding"], true],
      ["Team", "₹2,999", "/month", ["Everything in Pro", "10 seats", "Roles + permissions", "SSO"], false],
    ].map(([name, price, per, feats, hi]) => card([
      row([h(name as string, "3"), ...(hi ? [badge("Most popular", { background: "rgba(255,255,255,.2)", color: M.paper })] : [])], { justify: "between" }),
      row([h(price as string, "2", { fontSize: 44 }), t(per as string, "md", hi ? "default" : "muted", hi ? { opacity: 0.85 } : undefined)], { gap: "space.1", align: "end" }),
      list(feats as string[], "check", hi ? "inherit" : "primary"),
      btn(hi ? "Start free trial" : "Choose plan", hi ? "secondary" : "outline", "md"),
    ], { gap: "space.4", padding: "space.7", ...(hi ? { background: M.forest, color: M.paper, shadow: "shadow.sm", borderWidth: undefined, scale: 1.03 } : {}) })), { gap: "space.5", align: "center" }),
  ]) },
  { id: "pricing-table", name: "Plan comparison", category: "Pricing", description: "Side-by-side plan table with a CTA.", build: () => section("Compare", [
    head("Compare plans"),
    mk("element.table", { rows: "Feature | Starter | Pro | Team\nProjects | 1 | Unlimited | Unlimited\nCustom domain | – | ✓ | ✓\nTeam seats | 1 | 3 | 10\nSSO + audit log | – | – | ✓\nSupport | Community | Priority | Dedicated", header: true, striped: true }),
    row([btn("Start free"), btn("Talk to sales", "outline")], { justify: "center" }),
  ]) },

  // FAQ
  { id: "faq", name: "FAQ accordion", category: "FAQ", description: "Questions that expand, heading on the left.", build: () => section("FAQ", [
    split(head("Questions? Answers.", "Can't find what you need? Write to us any time.", { align: "left", eyebrow: "FAQ" }),
      col([["Is there a free plan?", "Yes. Free forever for one project, no card needed."], ["Can I use my own domain?", "Yes, on Pro and above. SSL is included."], ["Do you have mobile apps?", "Your project exports as a native iOS and Android app."], ["Can I export my code?", "Any time, in React or one of 15+ other languages."], ["How do I cancel?", "One click in settings. No calls, no fees."]].map(([q, a], i) => mk("layout.accordion", { title: q, open: i === 0 }, undefined, [t(a!, "md", "muted")])), { gap: "space.0" }), { align: "start" }),
  ]) },

  // CTA
  { id: "cta-band", name: "CTA: gradient card", category: "CTA", description: "Rounded color card with a strong ask.", build: () => section("CTA", [
    row([col([h("Ready when you are", "2", { fontSize: 40 }, { phone: { fontSize: 30 } }), t("Start free today. Bring your team when you're ready.", "lg", "default", { opacity: 0.9 })], { gap: "space.2", width: "fill" }), row([btn("Get started", "secondary"), btn("Contact sales", "ghost")])],
      { justify: "between", gap: "space.6", padding: "space.8", radius: 28, background: M.ink, color: M.paper, wrap: false }, TABLET_COL),
  ]) },
  { id: "cta-newsletter", name: "Newsletter signup", category: "CTA", description: "Email field + button, centered.", build: () => section("Newsletter", [
    col([icon("mail", { size: 26 }), h("Get one useful email a week", "2", { fontSize: 36 }, { phone: { fontSize: 28 } }), muted("Ideas, templates and behind-the-scenes. No spam, unsubscribe anytime."),
      row([mk("element.input", { name: "email", label: "", placeholder: "you@example.com", inputType: "email", required: true }, { width: 320 }, undefined, { phone: { width: "fill" } }), btn("Subscribe", "primary", "md")], { justify: "center", gap: "space.2" })], { align: "center", textAlign: "center", gap: "space.4" }),
  ], { background: M.sage }) },
  { id: "cta-countdown", name: "Launch countdown", category: "CTA", description: "Countdown timer with a waitlist button.", build: () => section("Countdown", [
    col([badge("Coming soon", { alignSelf: "center" }), h("Something big is landing", "2", { fontSize: 48 }, { phone: { fontSize: 32 } }), muted("Join the waitlist and get early access plus 3 months free."), mk("element.countdown", { to: "2027-01-01T09:00", labels: true, doneText: "We're live!" }, { justify: "center" }), btn("Join the waitlist")], { align: "center", textAlign: "center", gap: "space.5" }),
  ]) },

  // Team + about
  { id: "team", name: "Team grid", category: "Team", description: "People with photos, roles and links.", build: () => section("Team", [
    head("Meet the team", "Small team, big care.", { eyebrow: "People" }),
    grid(4, [["tm1", "Ananya Rao", "CEO"], ["tm2", "Vikram Shah", "Engineering"], ["tm3", "Lena Fischer", "Design"], ["tm4", "Omar Haddad", "Customer love"]].map(([seed, n, r]) => col([img(seed!, 260, { radius: 28 }, 600, 700), h(n!, "4"), t(r!, "sm", "muted"), mk("element.socialLinks", { items: [{ network: "linkedin", url: "https://linkedin.com" }, { network: "twitter", url: "https://x.com" }], size: 16, shape: "plain" })], { gap: "space.2" })), { gap: "space.5" }, { phone: { columns: 2 } }),
  ]) },
  { id: "about-stats", name: "About + numbers", category: "Team", description: "Mission statement beside key numbers.", build: () => section("About", [
    split(col([eyebrow("Our mission"), h("We help small businesses look as good as the big ones.", "2", { fontSize: 40, lineHeight: 1.12 }, { phone: { fontSize: 30 } }), muted("Since 2021 we've helped 40,000 founders launch websites and apps without hiring an agency.")], { gap: "space.4" }),
      grid(2, [["40000", "+", "Founders"], ["150", "+", "Countries"], ["99.99", "%", "Uptime"], ["4", " min", "Avg. support reply"]].map(([n, s, l]) => card([mk("element.counter", { to: Number(n), from: 0, duration: 1600, decimals: n!.includes(".") ? 2 : 0, prefix: "", suffix: s, size: "xxl" }), muted(l!, "md")], { gap: "space.1" })), { gap: "space.4" }, { tablet: { columns: 2 }, phone: { columns: 2 } })),
  ]) },

  // Contact
  { id: "contact-split", name: "Contact + map", category: "Contact", description: "Ways to reach you next to a live map.", build: () => section("Contact", [
    split(col([head("Come say hello", "We'd love to hear from you. Drop by or reach out.", { align: "left" }),
      ...[["mail", "Email", "hello@yourbrand.com"], ["phone", "Phone", "+91 98765 43210"], ["map-pin", "Studio", "Marine Drive, Mumbai"]].map(([ic, l, v]) => row([icon(ic!, { size: 20 }), col([t(l!, "sm", "muted", { fontWeight: 700 }), t(v!, "lg", "default", { fontWeight: 700 })], { gap: "space.0" })], { gap: "space.4", wrap: false }))], { gap: "space.5" }),
      mk("element.map", { address: "Marine Drive, Mumbai", zoom: 14, height: 420 }, { radius: 28 })),
  ]) },
  { id: "contact-cards", name: "Contact cards", category: "Contact", description: "Three contact options in cards.", build: () => section("Contact", [
    head("How can we help?"),
    grid(3, [["message-circle", "Chat with us", "Replies in about 4 minutes.", "Start a chat"], ["mail", "Email support", "We answer within a day.", "Send an email"], ["calendar", "Book a call", "Pick a time that suits you.", "Book now"]].map(([ic, ti, tx, cta]) => card([icon(ic!), h(ti!, "3"), muted(tx!, "md"), btn(cta!, "outline", "sm")], { gap: "space.3", align: "start" }))),
  ]) },

  // Blog
  { id: "blog-cards", name: "Blog cards", category: "Blog", description: "Latest posts with image, tag and excerpt.", build: () => section("Blog", [
    row([head("From the blog", undefined, { align: "left" }), link("View all posts →")], { justify: "between", align: "end" }),
    grid(3, [["b1", "Design", "10 rules for calm interfaces", "What we learned shipping 200 screens in a year."], ["b2", "Growth", "From 0 to 10k customers", "The boring, repeatable playbook that worked."], ["b3", "Engineering", "Why we export real code", "No lock-in is a feature, not a promise."]].map(([seed, tag, ti, ex]) => card([img(seed!, 200, { radius: "radius.md" }), badge(tag!), h(ti!, "3"), muted(ex!, "md"), link("Read more")], { padding: "space.4", gap: "space.3" }))),
  ]) },

  // Forms (v0.7): real forms with validation, steps and conditional fields
  { id: "form-contact", name: "Contact form", category: "Forms", description: "Name, email, topic and message with validation.", build: () => section("Contact form", [
    split(col([eyebrow("Contact"), h("Let's talk", "2", { fontSize: 44 }, { phone: { fontSize: 32 } }), muted("Questions, ideas or a project in mind? Send a note and we'll reply within a day."), list(["Replies within 24 hours", "No sales pressure", "Real humans, promise"])], { gap: "space.4" }),
      card([formNode("Contact", { submitLabel: "Send message", successText: "Thanks! We'll get back to you within a day." }, [
        row([field("element.input", { name: "name", label: "Name", required: true, placeholder: "Ada Lovelace" }, { width: "fill" }), field("element.input", { name: "email", label: "Email", inputType: "email", required: true, placeholder: "ada@example.com" }, { width: "fill" })], { gap: "space.3", wrap: false, align: "start" }, PHONE_COL),
        field("element.select", { name: "topic", label: "Topic", options: "General question\nSales\nSupport\nPartnership", required: true }),
        field("element.textarea", { name: "message", label: "Message", rows: 5, required: true, minLength: 10, placeholder: "How can we help?" }),
        field("element.checkbox", { name: "updates", label: "Email me product updates" }),
      ])], { padding: "space.6" })),
  ]) },
  { id: "form-newsletter", name: "Newsletter form", category: "Forms", description: "Email + consent, with spam protection.", build: () => section("Newsletter form", [
    card([col([h("Get the good stuff", "2", { fontSize: 36 }, { phone: { fontSize: 28 } }), muted("One email a month. No spam, unsubscribe any time.", "md")], { gap: "space.2", align: "center", textAlign: "center" }),
      formNode("Newsletter", { submitLabel: "Subscribe", successText: "You're in! Check your inbox to confirm." }, [
        field("element.input", { name: "email", label: "Email", inputType: "email", required: true, placeholder: "you@example.com" }),
        field("element.checkbox", { name: "consent", label: "I agree to receive emails", required: true }),
      ])], { maxWidth: 560, width: "100%", alignSelf: "center", padding: "space.7", gap: "space.5" }),
  ], { background: M.sage }) },
  { id: "form-signup-steps", name: "Multi-step signup", category: "Forms", description: "Three steps with progress, a conditional field and terms.", build: () => {
    const other = field("element.input", { name: "otherUse", label: "Tell us more", required: true, placeholder: "What will you build?" });
    other.visibleIf = [{ source: "field.use", op: "is", value: "Something else" }];
    return section("Signup", [
      head("Create your account", "Takes about a minute. You can change everything later."),
      card([formNode("Signup", { multiStep: true, progress: "steps", submitLabel: "Create account", successText: "Welcome aboard! Your account is ready." }, [
        col([h("About you", "3"), field("element.input", { name: "name", label: "Full name", required: true, minLength: 2 }), field("element.input", { name: "email", label: "Work email", inputType: "email", required: true })], { gap: "space.4" }, undefined, "Step 1"),
        col([h("Your plans", "3"), field("element.radioGroup", { name: "use", label: "What are you building?", options: "Website\nMobile app\nOnline store\nSomething else", required: true }), other, field("element.slider", { name: "team", label: "Team size", min: 1, max: 50, step: 1, value: 5, unit: " people" })], { gap: "space.4" }, undefined, "Step 2"),
        col([h("Almost done", "3"), field("element.toggle", { name: "news", label: "Send me tips and updates", checked: true }), field("element.checkbox", { name: "terms", label: "I accept the terms and privacy policy", required: true })], { gap: "space.4" }, undefined, "Step 3"),
      ])], { maxWidth: 620, width: "100%", alignSelf: "center", padding: "space.7" }),
    ]);
  } },
  { id: "form-survey", name: "Feedback survey", category: "Forms", description: "Star rating, choices, a 0-10 score and a screenshot upload.", build: () => {
    const other = field("element.input", { name: "sourceOther", label: "Where exactly?" });
    other.visibleIf = [{ source: "field.source", op: "is", value: "Other" }];
    return section("Survey", [
      head("How are we doing?", "Two minutes of your time makes the product better for everyone."),
      card([formNode("Feedback", { submitLabel: "Send feedback", successText: "Thank you! Every answer gets read." }, [
        field("element.ratingInput", { name: "rating", label: "Overall, how happy are you?", required: true, errorText: "Pick a star rating" }),
        field("element.radioGroup", { name: "source", label: "How did you hear about us?", options: "Search\nA friend\nSocial media\nOther", layout: "row" }),
        other,
        field("element.slider", { name: "nps", label: "How likely are you to recommend us? (0-10)", min: 0, max: 10, step: 1, value: 8 }),
        field("element.textarea", { name: "comments", label: "Anything we should improve?", rows: 4, maxLength: 1000 }),
        field("element.fileUpload", { name: "screenshot", label: "Screenshot (optional)", accept: "image/*", multiple: false, maxMb: 5 }),
      ])], { maxWidth: 680, width: "100%", alignSelf: "center", padding: "space.7" }),
    ]);
  } },
  { id: "form-booking", name: "Booking request", category: "Forms", description: "Date, time, guests and a signature to confirm.", build: () => section("Booking", [
    split(col([eyebrow("Reservations"), h("Book a table", "2", { fontSize: 44 }, { phone: { fontSize: 32 } }), muted("Pick a time and we'll confirm by email. Groups over 8, call us."), row([icon("clock", { size: 18 }), t("Open daily, 8am to 10pm", "md", "default", { fontWeight: 700 })], { gap: "space.2" })], { gap: "space.4" }),
      card([formNode("Booking", { submitLabel: "Request booking", successText: "Request sent! We'll confirm by email shortly." }, [
        row([field("element.input", { name: "date", label: "Date", inputType: "date", required: true }, { width: "fill" }), field("element.input", { name: "time", label: "Time", inputType: "time", required: true }, { width: "fill" })], { gap: "space.3", wrap: false, align: "start" }, PHONE_COL),
        field("element.select", { name: "guests", label: "Guests", options: "1\n2\n3\n4\n5\n6\n7\n8", required: true }),
        field("element.input", { name: "phone", label: "Phone", inputType: "tel", required: true }),
        field("element.signature", { name: "signature", label: "Sign to confirm", required: true, height: 120 }),
      ])], { padding: "space.6" })),
  ]) },

  // Footer + utility
  { id: "footer-columns", name: "Footer: columns", category: "Footer", description: "Brand, link columns, socials and copyright.", build: (ctx) => mk("layout.section", {}, { paddingY: "space.8", paddingX: "space.5", background: M.paper, borderColor: M.ink }, [wrapc([
    row([col([h(ctx.brand, "3"), muted("Tools for people who make things.", "md"), mk("element.socialLinks", { items: [{ network: "instagram", url: "https://instagram.com" }, { network: "twitter", url: "https://x.com" }, { network: "youtube", url: "https://youtube.com" }, { network: "linkedin", url: "https://linkedin.com" }], size: 18, shape: "circle" })], { gap: "space.3", maxWidth: 320 }),
      grid(3, [["Product", ["Features", "Pricing", "Templates"]], ["Company", ["About", "Careers", "Press"]], ["Help", ["Docs", "Contact", "Status"]]].map(([ti, ls]) => col([t(ti as string, "sm", "default", { fontWeight: 800 }), ...(ls as string[]).map((l) => link(l, ctx.routes[0]?.to ?? "/"))], { gap: "space.2" })), { gap: "space.6", width: "fill" }, { phone: { columns: 2 } })], { align: "start", justify: "between", gap: "space.8", wrap: false }, TABLET_COL),
    mk("element.divider"),
    row([t(`© ${new Date().getFullYear()} ${ctx.brand}. All rights reserved.`, "sm", "muted"), row([link("Privacy"), link("Terms")], { gap: "space.5" })], { justify: "between" }),
  ], { gap: "space.6" })], undefined, "Footer") },
  { id: "announcement", name: "Announcement bar", category: "Utility", description: "Slim banner with a badge and link.", build: () => mk("layout.section", {}, { paddingY: "space.3", paddingX: "space.5", background: "color.text", color: "color.background" }, [row([badge("New", { background: "color.accent", color: "#ffffff" }), t("Mobile apps are here: publish to iOS and Android.", "sm", "default", { fontWeight: 600 }), link("Learn more →")], { justify: "center", gap: "space.3" })], undefined, "Announcement") },
  { id: "app-download", name: "App download", category: "Utility", description: "Store buttons, QR hint and a phone shot.", build: () => section("App", [
    split(col([h("Take it everywhere", "2", { fontSize: 44 }, { phone: { fontSize: 32 } }), muted("Everything syncs between your phone, tablet and laptop. Works offline too."), row([btn("App Store"), btn("Google Play", "outline")]), row([icon("star", { size: 16, badge: false, tone: "accent" }), t("4.8 rating · 50k+ downloads", "sm", "muted", { fontWeight: 700 })], { gap: "space.2" })], { gap: "space.4" }),
      img("appdl", 480, { radius: 36, maxWidth: 300, alignSelf: "center", shadow: "shadow.sm" }, 600, 1200)),
  ], { background: M.sage }) },
  { id: "not-found", name: "404 page", category: "Utility", description: "Friendly not-found message with a way home.", build: () => section("404", [
    col([h("404", "1", { fontSize: 140, color: M.forest, letterSpacing: -6, lineHeight: 1 }, { phone: { fontSize: 96 } }), h("This page wandered off", "2"), muted("The link might be old, or the page moved. Let's get you back."), btn("Back to home")], { align: "center", textAlign: "center", gap: "space.4" }),
  ], { minHeight: 560, justify: "center" }) },
  { id: "code-snippet", name: "Developer quickstart", category: "Utility", description: "Install command and steps for developer products.", build: () => section("Quickstart", [
    split(col([eyebrow("Developers"), h("Install in 30 seconds", "2", { fontSize: 40 }, { phone: { fontSize: 30 } }), muted("One command, zero config. Works with any framework."), list(["TypeScript types included", "Tree-shakeable, 3kb gzipped", "MIT licensed"])], { gap: "space.4" }),
      mk("element.code", { code: "npm install @yourbrand/sdk\n\nimport { client } from \"@yourbrand/sdk\";\nconst data = await client.get(\"/projects\");", language: "typescript", copy: true })),
  ]) },
  // ---------- Users (v0.7b) ----------
  { id: "auth-split", name: "Sign in, split", category: "Users", description: "Sign-in card next to a photo and a quote.", build: () => section("Sign in", [
    split(col([img("signin-studio", 460, { radius: 28 }), t("“Signing in takes one tap. Everything we built is right where we left it.”", "lg", "default", { fontWeight: 650 }), t("Maya Chen · Product lead", "sm", "muted")], { gap: "space.4" }, TABLET_COL),
      mk("block.signIn", { title: "Welcome back", subtitle: "Sign in to pick up where you left off" })),
  ]) },
  { id: "auth-card", name: "Sign in, centered", category: "Users", description: "Centered sign-in card on a soft background.", build: () => section("Sign in", [
    mk("layout.stack", {}, { direction: "column", align: "stretch", maxWidth: 440, width: "100%", alignSelf: "center" }, [mk("block.signIn", { title: "Create your account", start: "signUp", subtitle: "Free forever. No credit card." })]),
  ], { background: M.sage, minHeight: "70vh", justify: "center" }) },
];

export const SECTION_CATEGORIES = [...new Set(SECTIONS.map((s) => s.category))];
export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id);

/** Building blocks for recipes + templates (and later, AI generation). */
export const atoms = { mk, pic, h, big, t, muted, eyebrow, btn, badge, icon, img, link, list, avatar, col, row, grid, card, wrapc, section, head, split, brand, PHONE_COL, TABLET_COL };
