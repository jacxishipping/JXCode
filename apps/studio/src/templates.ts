import { starterPhoto } from "../../../packages/core/src/starter.ts";
import { R, addPage, atoms, createProject, fontStack, newId, stylePart, type Effects, type LanguageId, type StyleTokens, type Node, type Project, type Theme } from "../../../packages/core/src/index.ts";
import { THEME_PRESETS } from "./themes.ts";

export interface Template { id: string; name: string; tagline: string; emoji: string; category?: string; build: (name: string, lang: LanguageId) => Project }

/**
 * One flagship template instead of a gallery: a four-page studio site on the Matte theme (bone, graphite green,
 * terracotta, black-and-white photography) that shows off what JXCode does well: split-word headlines, staggered
 * scroll reveals, a scrubbed hero image, a pinned statement scene, counters, a client ticker, spring hovers,
 * magnetic buttons, a soft ring cursor and fade page transitions. Everything is plain stacks, grids, cards and text,
 * so every piece stays editable and every compiler can export it.
 */

const { mk, h, t, btn, link, col, row, grid, card, section, split, TABLET_COL } = atoms;


/**
 * Meridian Studio: an editorial studio site. Paper-cream pages, a book serif for display (EB Garamond, regular weight,
 * very large, very tight, the second half of each headline in italic) over a rounded sans for UI (Figtree), ink-outlined
 * "sticker" buttons with a hard offset shadow, rounded section chambers, one forest-green band and a dark ink stage for
 * testimonials. Every piece is a normal Wren layer: stacks, grids, cards, tabs, accordions, a carousel, counters,
 * progress bars, HTML + SVG layers (the hero's orbiting text is an SVG textPath) and CSS rules.
 */
const C = { paper: "#FBF8EE", ink: "#1B1B19", forest: "#0E4A3F", sage: "#DCE5D3", peach: "#F6D7C3", haze: "#E8E1F2", fog: "#77746B", line: "#1B1B19" };
const SERIF = fontStack("EB Garamond", "serif");
const SANS = fontStack("Figtree", "sans");
const photo = (seed: string, w = 1400, hh = 1000) => starterPhoto(seed, w, hh);
const image = (seed: string, height: number, alt: string, w = 1400, hh = 1000): Node =>
  mk("element.image", { src: photo(seed, w, hh), height, alt }, { radius: 28 }, undefined, { phone: { height: Math.round(height * 0.62) } });

const fx = <T extends Node>(n: T, e: Effects): T => { n.effects = { ...n.effects, ...e }; return n; };
const reveal = (n: Node, delay = 0, distance = 28) => fx(n, { appear: { preset: "slideUp", duration: 750, delay, distance } });
/** Word-by-word reveal. Display headlines are an HTML heading with two spans, so each span reveals in turn. */
const words = (n: Node, delay = 0): Node => {
  if (n.type === "html.element" && n.children?.length) { n.children.forEach((c, i) => fx(c, { appear: { preset: "slideUp", duration: 700, delay: delay + i * 260, distance: 18, split: "words", stagger: 55 } })); return n; }
  return fx(n, { appear: { preset: "slideUp", duration: 700, delay, distance: 18, split: "words", stagger: 55 } });
};
const go = (n: Node, action: string) => { n.props = { ...n.props, onClick: action }; return n; };
const rule = (n: Node, selector: string, css: string, at?: string) => { n.rules = [...(n.rules ?? []), { id: newId("rule"), selector, css, ...(at ? { at } : {}) }]; return n; };

/** One half of a display headline: a normal text layer (so it can split into words) that flows inline and inherits the headline's type. */
const part = (text: string, italic: boolean): Node => rule(mk("element.text", { text, size: "md", tone: "default" }, italic ? { fontStyle: "italic" } : undefined, undefined, undefined, italic ? "Italic half" : "Lead"),
  "&", `display: inline; margin: 0; font-family: inherit; font-size: inherit; font-weight: inherit; line-height: inherit; letter-spacing: inherit; color: inherit${italic ? "; font-style: italic" : ""}`);
/** Display headline: serif, regular weight, huge + tight; `rest` is set in italic. */
function display(lead: string, rest: string, px = 104, level: "h1" | "h2" = "h1", color: string = C.ink): Node {
  const h = mk("html.element", { tag: level, attrs: {} }, { fontFamily: SERIF, fontWeight: 400, fontSize: px, lineHeight: 0.95, letterSpacing: -Math.round(px * 0.04), color, maxWidth: 1080 },
    [part(lead, false), part(rest, true)],
    { tablet: { fontSize: Math.round(px * 0.72) }, phone: { fontSize: Math.max(40, Math.round(px * 0.46)), letterSpacing: -1.5 } }, `${lead}${rest}`.slice(0, 40));
  h.style = { ...h.style, margin: 0, textWrap: "balance" };
  return h;
}
const label = (text: string, color: string = C.ink) => t(text, "sm", "default", { fontFamily: SANS, fontWeight: 600, letterSpacing: 0.4, color });
/** Big text steps down on phones so a 390pt screen isn't a wall of 28px copy. */
const onPhone = (n: Node, phone: StyleTokens): Node => { n.responsive = { ...n.responsive, phone: { ...n.responsive?.phone, ...phone } }; return n; };
const body = (text: string, size = "lg", style = {}) => { const n = t(text, size, "default", { fontFamily: SANS, lineHeight: 1.55, color: C.fog, ...style }); return size === "xl" ? onPhone(n, { fontSize: 19 }) : n; };

/** Ink-outlined button with a hard offset shadow that "presses" on hover + tap. */
function sticker(text: string, action: string, fill: string = C.peach): Node {
  const b = go(btn(text, "primary", "lg"), action);
  // the Editorial theme's shadows are hard ink offsets: sm at rest, md lifted, none pressed flat
  b.style = { background: fill, color: C.ink, borderWidth: 2, borderColor: C.ink, radius: 12, shadow: "shadow.sm", fontFamily: SANS, fontWeight: 600 };
  return fx(b, { hover: { x: -2, y: -2, shadow: "shadow.md" }, press: { x: 3, y: 3, shadow: "shadow.none" }, transition: 180, easing: "snappy", pointer: { kind: "magnetic", strength: 0.25 } });
}
const ghost = (text: string, action: string) => { const b = go(btn(text, "outline", "lg"), action); b.style = { background: "transparent", color: C.ink, borderWidth: 2, borderColor: C.ink, radius: 12, fontFamily: SANS, fontWeight: 600 }; return b; };

/** Rounded section "chamber": a full-width room with big corners. */
const chamber = (name: string, children: Node[], bg: string = C.paper, style = {}, inner = {}) => {
  const s = section(name, children, { background: bg, radius: 48, paddingY: "space.10", ...style }, { gap: "space.8", ...inner });
  s.style = { ...s.style, marginX: 16 };
  s.responsive = { ...s.responsive, phone: { ...s.responsive?.phone, marginX: 8, radius: 32 } };
  // grows into place as it scrolls in, like a page being laid down
  return fx(s, { scroll: { from: { scale: 0.96, y: 30 }, to: { scale: 1, y: 0 }, start: 100, end: 60 } });
};

/** Editorial: paper cream, ink, forest, with peach / sage / haze as card fills. EB Garamond display over Figtree. */
export const MATTE_THEME: Theme = (() => {
  const base = structuredClone(THEME_PRESETS.find((x) => x.id === "theme_editorial") ?? THEME_PRESETS[0]!);
  return { ...base, typography: { ...base.typography, headingFamily: SERIF, fontFamily: SANS } };
})();

type Link = { label: string; to: string };

/** The orbiting text in the hero: a circle path with the studio's disciplines set along it, slowly turning. */
function orbit(): Node {
  const line = "brand identity · digital product · websites · motion · strategy · ";
  const svg = mk("html.svg", { tag: "svg", attrs: { viewBox: "0 0 400 400", width: "100%", height: "100%", fill: "none", role: "img", "aria-label": "Brand identity, digital product, websites, motion, strategy" } }, { width: 420, height: 420 }, [
    mk("html.element", { tag: "defs", attrs: {} }, undefined, [mk("html.element", { tag: "path", attrs: { id: "meridian-orbit", d: "M200,200 m-160,0 a160,160 0 1,1 320,0 a160,160 0 1,1 -320,0" } })]),
    mk("html.element", { tag: "circle", attrs: { cx: "200", cy: "200", r: "118", fill: C.forest } }),
    mk("html.element", { tag: "circle", attrs: { cx: "200", cy: "200", r: "186", stroke: C.ink, "stroke-width": "2", "stroke-dasharray": "2 10" } }),
    mk("html.element", { tag: "text", attrs: { "font-family": "Figtree, sans-serif", "font-size": "19", "letter-spacing": "2", fill: C.ink } }, undefined, [
      mk("html.element", { tag: "textPath", attrs: { href: "#meridian-orbit" }, text: (line + line).toUpperCase() }),
    ]),
    mk("html.element", { tag: "text", attrs: { x: "200", y: "214", "text-anchor": "middle", "font-family": "'EB Garamond', serif", "font-style": "italic", "font-size": "46", fill: C.paper }, text: "Meridian" }),
  ], { tablet: { width: 340, height: 340 }, phone: { width: 280, height: 280 } }, "Orbit");
  return fx(svg, { loop: { preset: "spin", duration: 60000, easing: "linear" } });
}

function hero(): Node {
  const copy = col([
    reveal(row([mk("element.badge", { text: "Booking Q1 2027" }, { background: C.sage, color: C.forest, fontFamily: SANS, fontWeight: 600, radius: 999, paddingX: "space.3" })]), 0, 10),
    words(display("Brands that ", "age well."), 80),
    reveal(body("An independent design and engineering studio. Twelve people in Ahmedabad and Lisbon making identities, products and websites for teams who plan to be around for a while.", "xl", { maxWidth: 560 }), 420),
    reveal(row([sticker("Start a project", "goContact"), ghost("See the work", "goWork")], { gap: "space.4" }), 560, 14),
    reveal(label("Partner-led · Fixed fee · Design + code under one roof", C.fog), 700, 8),
  ], { gap: "space.6", width: "fill" });
  const art = reveal(mk("layout.stack", {}, { direction: "column", align: "center", justify: "center" }, [orbit()]), 300, 40);
  return section("Hero", [split(copy, art, { align: "center" })], { paddingY: "space.10", background: C.paper }, { gap: "space.8" });
}

function logos(): Node {
  const names = ["Halden", "Oro", "Kestrel", "Arden", "Fieldnote", "Tidewater", "Lumen", "Northwind"];
  return section("Clients", [
    t("Trusted by teams at", "sm", "default", { fontFamily: SANS, textAlign: "center", color: C.fog, fontWeight: 600 }),
    mk("layout.ticker", { speed: 26, direction: "left", gap: 72, pauseOnHover: true, fade: true }, undefined,
      names.map((n) => h(n, "3", { fontFamily: SERIF, fontStyle: "italic", fontWeight: 400, fontSize: 34, color: C.ink, opacity: 0.8 }))),
  ], { paddingY: "space.7", background: C.paper }, { gap: "space.5" });
}

/** "Half the time": two bars that fill on scroll, with counters. */
function speed(): Node {
  const bar = (who: string, weeks: number, pct: number, fill: string, delay: number) => reveal(col([
    row([label(who), row([mk("element.counter", { to: weeks, from: 0, duration: 1600, decimals: 0, prefix: "", suffix: " weeks", size: "lg" }, { fontFamily: SERIF, fontSize: 30 })], { gap: "space.1" })], { justify: "between", wrap: false }),
    stylePart(stylePart(stylePart(mk("element.progress", { value: pct, label: "", showValue: false }), "head", "display: none"),
      "track", `height: 18px; background: ${C.paper}; border: 2px solid ${C.ink}; border-radius: 999px`),
      "fill", `background: ${fill}; border-right: 2px solid ${C.ink}; transition: width 1.4s cubic-bezier(.2,.8,.2,1)`),
  ], { gap: "space.3" }), delay);
  return chamber("Speed", [
    split(
      col([label("Typical launch, brief to live", C.forest), display("Half the time, ", "none of the hand-offs.", 72, "h2")], { gap: "space.4" }),
      col([body("One partner owns your project from the first call to launch day. Strategy, design and engineering sit at the same table, so nothing gets lost between teams and nothing waits in a queue."), bar("Typical agency", 16, 100, C.haze, 150), bar("Meridian", 8, 50, C.peach, 300)], { gap: "space.6" }),
      { align: "center" }),
  ], C.sage);
}

const PROCESS: [string, string, string, string][] = [
  ["Discover", "Two weeks of interviews, audits and workshops.", "We talk to your customers, your team and your numbers, then leave with a one-page brief everyone signs.", "mer-d1"],
  ["Define", "Strategy and the core idea, tested early.", "Naming, positioning and a creative direction, tried with real customers before anyone opens a design file.", "mer-d2"],
  ["Design", "Identity, product and web, in parallel.", "Weekly reviews in working prototypes, not slide decks. You see the real thing from week three.", "mer-d3"],
  ["Deliver", "Production files and a team that stays.", "A living guideline, clean code or developer hand-off, and a partner on call through launch.", "mer-d4"],
];

function process(): Node {
  return section("Process", [
    col([label("How we work", C.forest), display("Four steps, ", "no surprises.", 80, "h2")], { gap: "space.4", align: "center", textAlign: "center" }),
    reveal(mk("layout.tabs", { labels: PROCESS.map((x) => x[0]).join("\n"), variant: "pills" }, { fontFamily: SANS }, PROCESS.map(([n, ti, tx, seed], i) =>
      row([
        col([t(`0${i + 1}`, "sm", "default", { fontFamily: SANS, fontWeight: 700, color: C.forest }), h(ti, "3", { fontFamily: SERIF, fontWeight: 400, fontSize: 40, lineHeight: 1.05, letterSpacing: -1 }), body(tx, "lg")], { gap: "space.4", width: "fill", padding: "space.7" }),
        mk("layout.stack", {}, { direction: "column", width: "fill", radius: 28, overflow: "hidden", borderWidth: 2, borderColor: C.ink }, [image(seed, 380, n, 1200, 900)]),
      ], { gap: "space.6", align: "center", wrap: false, background: C.paper, radius: 36, borderWidth: 2, borderColor: C.ink, padding: "space.4" }, TABLET_COL),
    )), 150),
  ], { paddingY: "space.10", background: C.paper }, { gap: "space.8" });
}

const SERVICES: [string, string, string][] = [
  ["Brand identity", "Names, strategy and visual systems built to flex for a decade.", C.peach],
  ["Digital product", "Research, UX and interfaces for apps people come back to.", C.haze],
  ["Websites", "Fast, accessible sites with real motion and a CMS your team will actually use.", C.sage],
  ["Motion", "Launch films, product animation and the small details in between.", C.paper],
];

function services(): Node {
  return section("Services", [
    col([label("What we do", C.forest), display("Small team, ", "end to end.", 80, "h2")], { gap: "space.4" }),
    grid(2, SERVICES.map(([ti, tx, bg], i) => reveal(card([
      h(ti, "3", { fontFamily: SERIF, fontWeight: 400, fontSize: 44, letterSpacing: -1, lineHeight: 1 }),
      body(tx, "lg", { color: C.ink, opacity: 0.75 }),
      row([link("Learn more →", "/studio")], {}),
    ], { padding: "space.8", gap: "space.4", background: bg, radius: 36, borderWidth: 2, borderColor: C.ink, shadow: "shadow.none", minHeight: 300, justify: "end" }), (i % 2) * 120)), { gap: "space.5" }, { phone: { columns: 1 } }),
  ], { paddingY: "space.9", background: C.paper }, { gap: "space.8" });
}

function privacy(): Node {
  const point = (ti: string, tx: string) => col([h(ti, "4", { fontFamily: SANS, fontWeight: 700, color: C.paper }), t(tx, "md", "default", { fontFamily: SANS, color: C.paper, opacity: 0.75, lineHeight: 1.55 })], { gap: "space.2" });
  return chamber("Ownership", [
    col([display("Your work ", "stays yours.", 88, "h2", C.paper), t("Every file, font licence and line of code transfers to you at launch. We sign your NDA before the first call and never show unreleased work.", "xl", "default", { fontFamily: SANS, color: C.paper, opacity: 0.8, maxWidth: 680, lineHeight: 1.5 })], { gap: "space.5", align: "center", textAlign: "center" }),
    grid(3, [point("Full IP transfer", "Source files, code and rights, handed over on day one."), point("NDA first", "Signed before discovery, kept after launch."), point("Private by default", "Nothing goes in our portfolio without your yes.")].map((x, i) => reveal(x, i * 100)), { gap: "space.7" }, { phone: { columns: 1 } }),
  ], C.forest, { color: C.paper });
}

const QUOTES: [string, string, string, string][] = [
  ["mer-q1", "Ines Duarte", "COO, Halden Bank", "They understood the business before they touched the brand. Sign-ups doubled in the quarter after launch."],
  ["mer-q2", "Rohan Iyer", "Founder, Fieldnote", "The only studio we've worked with where the designers and the engineers finish each other's sentences."],
  ["mer-q3", "Clara Moss", "Head of Brand, Arden Hotels", "Two years on, the system still holds up. Our in-house team extends it without calling anyone."],
  ["mer-q4", "Tomás Pinto", "CEO, Kestrel Air", "Eight weeks from brief to a live site, and it's the fastest page we've ever shipped."],
];

function testimonials(): Node {
  return chamber("Testimonials", [
    col([t("In their words", "sm", "default", { fontFamily: SANS, fontWeight: 600, color: C.peach }), display("From the people ", "we build for.", 80, "h2", C.paper)], { gap: "space.4" }),
    reveal(mk("layout.carousel", { perView: 2, gap: 20, autoplay: 6, arrows: true, dots: true }, undefined, QUOTES.map(([seed, n, r, q]) => card([
      onPhone(t(`“${q}”`, "xl", "default", { fontFamily: SERIF, fontSize: 30, lineHeight: 1.25, color: C.paper }), { fontSize: 23 }),
      mk("element.avatar", { src: photo(seed, 240, 240), name: n, caption: r, size: 48, showName: true }, { color: C.paper }),
    ], { padding: "space.8", gap: "space.7", background: "#262623", radius: 32, borderWidth: 1, borderColor: "#3A3A35", shadow: "shadow.none", justify: "between", minHeight: 340 })), { phone: { } }), 150),
  ], C.ink, { color: C.paper });
}

function faq(): Node {
  const items: [string, string][] = [
    ["How long does a project take?", "Brand identities run 8 to 12 weeks. Product and web work is scoped per phase, usually 6 to 10 weeks each."],
    ["Do you work with early-stage teams?", "Yes. About half our partners are pre-Series A, and we keep a few slots a year for founders we believe in."],
    ["Can you build what you design?", "We can. Our engineers ship production websites and front-end code, or hand over cleanly to your team."],
    ["How do you price?", "A fixed fee per phase, agreed before we start. No hourly billing, no surprise invoices."],
    ["Do you work remotely?", "Mostly. We fly in for discovery workshops and launch week, and work async the rest of the time."],
  ];
  return section("FAQ", [
    split(
      col([label("FAQ", C.forest), display("Good ", "questions.", 80, "h2")], { gap: "space.4" }),
      col(items.map(([q, a], i) => rule(mk("layout.accordion", { title: q, open: i === 0 }, { fontFamily: SANS, borderColor: C.ink }, [body(a, "md")]), "&", `border-top: 2px solid ${C.ink}`)), { gap: "space.0" }),
      { align: "start" }),
  ], { paddingY: "space.10", background: C.paper });
}

function closer(): Node {
  return chamber("CTA", [col([
    display("Have something ", "worth building?", 96, "h2"),
    body("We take on four new partners a quarter. Tell us about yours.", "xl", { color: C.ink, opacity: 0.75 }),
    row([sticker("Book an intro call", "goContact", C.paper), ghost("See the work", "goWork")], { justify: "center", gap: "space.4" }),
  ], { gap: "space.6", align: "center", textAlign: "center" })], C.peach, { marginBottom: 16 } as StyleTokens);
}

const WORK = [
  { seed: "mer-w1", title: "Halden Bank", kind: "Brand + app", year: "2026", bg: C.sage },
  { seed: "mer-w2", title: "Oro Ceramics", kind: "Identity + e-commerce", year: "2026", bg: C.peach },
  { seed: "mer-w3", title: "Fieldnote", kind: "Product design", year: "2025", bg: C.haze },
  { seed: "mer-w4", title: "Kestrel Air", kind: "Website + motion", year: "2025", bg: C.sage },
  { seed: "mer-w5", title: "Arden Hotels", kind: "Brand system", year: "2024", bg: C.haze },
  { seed: "mer-w6", title: "Tidewater", kind: "Campaign", year: "2024", bg: C.peach },
];

function workCard(w: (typeof WORK)[number], i: number): Node {
  const pic = fx(image(w.seed, 420, w.title, 1200, 1000), { hover: { scale: 1.04 }, transition: 600, easing: "smooth" });
  const c = mk("layout.stack", {}, { direction: "column", gap: "space.4", padding: "space.4", background: w.bg, radius: 36, borderWidth: 2, borderColor: C.ink }, [
    mk("layout.stack", {}, { direction: "column", radius: 28, overflow: "hidden" }, [pic]),
    row([h(w.title, "3", { fontFamily: SERIF, fontWeight: 400, fontSize: 32, letterSpacing: -0.6 }), t(w.year, "sm", "default", { fontFamily: SANS, fontWeight: 600 })], { justify: "between", wrap: false, paddingX: "space.2" }),
    t(w.kind, "md", "default", { fontFamily: SANS, color: C.fog, paddingX: "space.2" }),
  ], undefined, w.title);
  rule(c, "&", "transition: transform .3s cubic-bezier(.2,.8,.2,1)");
  rule(c, "&:hover", "transform: translateY(-6px)");
  fx(c, { cursor: { label: "View", scale: 2.4 } });
  return reveal(c, (i % 2) * 120);
}
const workGrid = (items: typeof WORK) => grid(2, items.map(workCard), { gap: "space.6", align: "start" }, { phone: { columns: 1 } });

function selectedWork(): Node {
  return section("Selected work", [
    row([col([label("Selected work", C.forest), display("Recent ", "projects.", 80, "h2")], { gap: "space.4" }), link("All projects →", "/work")], { justify: "between", align: "end" }, TABLET_COL),
    workGrid(WORK.slice(0, 4)),
  ], { paddingY: "space.9", background: C.paper }, { gap: "space.8" });
}

function pageHead(kicker: string, lead: string, rest: string, text: string): Node {
  return section("Intro", [col([
    reveal(label(kicker, C.forest), 0, 10),
    words(display(lead, rest, 96), 80),
    reveal(body(text, "xl", { maxWidth: 620 }), 400),
  ], { gap: "space.5" })], { paddingY: "space.10", background: C.paper });
}

const PEOPLE: [string, string, string, string][] = [["mer-p1", "Aarav Mehta", "Founder, design", C.peach], ["mer-p2", "Sofia Lind", "Partner, strategy", C.sage], ["mer-p3", "Kabir Rao", "Engineering lead", C.haze], ["mer-p4", "Marta Reis", "Motion director", C.peach]];

function studioPage(): Node[] {
  return [
    pageHead("The studio", "Twelve people who care ", "how things are made.", "Designers, writers and engineers who'd rather ship one excellent thing than ten good ones."),
    chamber("About", [split(
      reveal(mk("layout.stack", {}, { direction: "column", radius: 28, overflow: "hidden", borderWidth: 2, borderColor: C.ink }, [fx(image("mer-about", 520, "The studio", 1200, 1400), { parallax: 0.1 })])),
      reveal(col([
        label("Since 2012", C.forest),
        display("Sized for attention, ", "not overhead.", 64, "h2"),
        body("We stay small on purpose. Every project is led by a partner from first call to launch, and we only run a handful at once so each one gets our best thinking."),
        mk("element.list", { items: ["Partner-led, every project", "Design and engineering under one roof", "Fixed scope, fixed fee"].join("\n"), style: "check", iconColor: "primary" }, { fontFamily: SANS }),
      ], { gap: "space.5", align: "start" }), 150),
    )], C.sage),
    process(),
    section("Team", [
      col([label("Team", C.forest), display("The ", "people.", 80, "h2")], { gap: "space.4" }),
      grid(4, PEOPLE.map(([seed, n, r, bg], i) => reveal(col([
        mk("layout.stack", {}, { direction: "column", radius: 28, overflow: "hidden", borderWidth: 2, borderColor: C.ink, background: bg }, [fx(image(seed, 320, n, 600, 760), { hover: { scale: 1.04 }, transition: 600, easing: "smooth" })]),
        h(n, "4", { fontFamily: SERIF, fontWeight: 400, fontSize: 26 }), t(r, "sm", "default", { fontFamily: SANS, color: C.fog }),
      ], { gap: "space.2" }), i * 90)), { gap: "space.5" }, { phone: { columns: 2 } }),
    ], { paddingY: "space.9", background: C.paper }, { gap: "space.8" }),
    faq(),
  ];
}

function contactPage(): Node[] {
  const details = col([
    ...([["Email", "hello@meridian.studio"], ["Phone", "+91 79 4000 1200"], ["Studios", "Ahmedabad · Lisbon"]] as const).map(([l, v], i) => reveal(col([
      label(l, C.fog), onPhone(t(v, "xl", "default", { fontFamily: SERIF, fontSize: 34 }), { fontSize: 26 }),
    ], { gap: "space.1", paddingY: "space.4" }), 200 + i * 100)),
  ], { gap: "space.2" });
  const form = reveal(card([mk("block.contactForm", { title: "Tell us about your project", submitLabel: "Send enquiry", successText: "Thank you. A partner will reply within two working days.", onSubmit: "thanks" }, { fontFamily: SANS })],
    { padding: "space.7", background: C.paper, radius: 36, borderWidth: 2, borderColor: C.ink, shadows: [{ x: 6, y: 6, blur: 0, spread: 0, color: C.ink }] }), 150);
  return [
    pageHead("Contact", "Let's make something ", "that lasts.", "Share a little about what you're building and when. We reply to every enquiry within two working days."),
    chamber("Enquiry", [split(details, form, { align: "start" })], C.haze, { marginBottom: 16 } as StyleTokens),
  ];
}

/**
 * v2.4c: Meridian Studio as Dhyanam customised it with Wren Agent (centred wordmark hero, new motion, contact copy).
 * The project is kept as data; a new project gets its own id, name and language. The original hand-built version
 * stays below as meridianClassic (test fixtures, and the starting point it grew from).
 */
function meridian(name: string, lang: LanguageId): Project {
  const base = createProject(name, lang);
  const raw = name === "Meridian Studio" ? JSON.stringify(MERIDIAN) : JSON.stringify(MERIDIAN).split("Meridian Studio").join(name.replace(/["\\]/g, ""));
  const t = JSON.parse(raw) as Omit<Project, "id" | "targets" | "schemaVersion" | "integrations" | "version">;
  return { ...base, ...t, id: base.id, name, targets: base.targets, schemaVersion: base.schemaVersion, integrations: [], version: 1 } as Project;
}

export function meridianClassic(name: string, lang: LanguageId): Project {
  let p = createProject(name, lang);
  p.theme = structuredClone(MATTE_THEME);
  p = addPage(p, "Work", "/work");
  p = addPage(p, "Studio", "/studio");
  p = addPage(p, "Contact", "/contact");
  const links: Link[] = [{ label: "Work", to: "/work" }, { label: "Studio", to: "/studio" }, { label: "Contact", to: "/contact" }];
  p.logic.actions.push(
    { id: "goWork", name: "Go to work", steps: [{ kind: "navigate", to: "/work" }] },
    { id: "goContact", name: "Go to contact", steps: [{ kind: "navigate", to: "/contact" }] },
    { id: "thanks", name: "Thank the visitor", steps: [{ kind: "showToast", message: "Thanks, we'll be in touch soon." }] },
  );
  p.motion = {
    ...(p.motion ?? { animations: [] }),
    animations: p.motion?.animations ?? [],
    pageTransition: { preset: "fade", duration: 450, easing: "smooth" },
    cursor: { kind: "ring", color: C.ink, size: 28, hoverScale: 1.8 },
    reducedMotion: "respect",
  };
  p.site = { ...(p.site ?? {}), css: [
    `body { background: ${C.paper}; }`,
    `em { font-style: italic; }`,
    `::selection { background: ${C.peach}; color: ${C.ink}; }`,
  ].join("\n") } as Project["site"];

  const nav = () => {
    const n = R.nav(name, links);
    n.props = { ...n.props, phoneMenu: true };
    n.style = { ...n.style, background: C.paper, fontFamily: SANS };
    return n;
  };
  const foot = () => { const f = R.footer(name, "Independent design + engineering studio. Ahmedabad and Lisbon.", links); f.style = { ...f.style, background: C.paper, fontFamily: SANS }; return f; };
  const content: Record<string, Node[]> = {
    "/": [nav(), hero(), logos(), speed(), process(), services(), selectedWork(), privacy(), testimonials(), faq(), closer(), foot()],
    "/work": [nav(), pageHead("Work", "Selected projects, ", "2024 to now.", "Brands, products and websites for companies we'd happily be customers of."), section("Projects", [workGrid(WORK)], { paddingY: "space.6", background: C.paper }), closer(), foot()],
    "/studio": [nav(), ...studioPage(), closer(), foot()],
    "/contact": [nav(), ...contactPage(), foot()],
  };
  const meta: Record<string, { title: string; description: string }> = {
    "/": { title: `${name} · Design + engineering studio`, description: "Independent studio for brand identity, digital product and websites." },
    "/work": { title: `Work · ${name}`, description: "Selected brand, product and web projects." },
    "/studio": { title: `Studio · ${name}`, description: "A partner-led team of designers, writers and engineers." },
    "/contact": { title: `Contact · ${name}`, description: "Tell us about your project. We reply within two working days." },
  };
  p.pages = p.pages.map((pg) => ({ ...pg, meta: { ...pg.meta, ...meta[pg.route] }, root: { ...pg.root, style: { ...pg.root.style, background: C.paper }, children: [...(pg.root.children ?? []), ...(content[pg.route] ?? [])] } }));
  return p;
}

import MERIDIAN from "./templates/meridian.project.json" with { type: "json" };

export const TEMPLATES: Template[] = [
  { id: "blank", name: "Blank", tagline: "Start from nothing", emoji: "✨", build: (name, lang) => createProject(name, lang) },
  { id: "meridian", name: "Meridian Studio", tagline: "4-page editorial studio site, full motion", emoji: "📰", build: meridian },
];

export { newId };
