import { atoms } from "./sections.ts";
import type { Node, StyleTokens } from "./types.ts";

/** Parametric sections: same designs as the library, with your own content. Used by templates. */

const { mk, pic, h, big, t, muted, eyebrow, btn, badge, icon, img, link, list, avatar, col, row, grid, card, wrapc, section, head, split, brand, TABLET_COL, PHONE_COL } = atoms;
type Item3 = [string, string, string];

export const R = {
  nav: (brandName: string, links: { label: string; to: string }[]) => mk("block.navbar", { brand: brandName, links, showCart: false }),

  heroSplit: (o: { eyebrow?: string; title: string; text: string; cta: string; cta2?: string; seed: string; proof?: string; tall?: boolean }) => section("Hero", [
    split(col([...(o.eyebrow ? [eyebrow(o.eyebrow)] : []), big(o.title, 56), muted(o.text), row([btn(o.cta), ...(o.cta2 ? [btn(o.cta2, "secondary")] : [])]),
      ...(o.proof ? [row([row([avatar(`${o.seed}a`, "", "", 34, false), avatar(`${o.seed}b`, "", "", 34, false), avatar(`${o.seed}c`, "", "", 34, false)], { gap: "space.1", wrap: false }), mk("element.rating", { value: 5, max: 5, label: o.proof })], { gap: "space.4" })] : [])], { gap: "space.5" }),
      img(o.seed, o.tall ? 560 : 480, { shadow: "shadow.lg" }, 1200, o.tall ? 1400 : 1000)),
  ]),

  heroCentered: (o: { badge?: string; title: string; text: string; cta: string; cta2?: string; seed?: string }) => section("Hero", [
    col([...(o.badge ? [badge(o.badge, { alignSelf: "center" })] : []), big(o.title, 64), muted(o.text, "xl", { maxWidth: 640 }), row([btn(o.cta), ...(o.cta2 ? [btn(o.cta2, "outline")] : [])], { justify: "center" })], { align: "center", textAlign: "center", gap: "space.5" }),
    ...(o.seed ? [img(o.seed, 520, { shadow: "shadow.lg" }, 1600, 1000)] : []),
  ], { paddingY: "space.10" }),

  heroImage: (o: { eyebrow?: string; title: string; text: string; cta: string; cta2?: string; seed: string; center?: boolean }) => section("Hero", [
    col([...(o.eyebrow ? [eyebrow(o.eyebrow, { color: "#ffffff" })] : []), big(o.title, 60), t(o.text, "lg", "default", { opacity: 0.92 }), row([btn(o.cta, "secondary"), ...(o.cta2 ? [btn(o.cta2, "ghost")] : [])], o.center ? { justify: "center" } : {})],
      { gap: "space.4", maxWidth: 600, padding: "space.7", radius: "radius.lg", background: "rgba(12,14,22,.45)", backdropBlur: 14, color: "#ffffff", ...(o.center ? { alignSelf: "center", textAlign: "center", align: "center" } : {}) }),
  ], { backgroundImage: pic(o.seed, 1800, 1100), minHeight: 660, justify: "center", paddingY: "space.10" }),

  heroGradient: (o: { badge?: string; prefix: string; words: string[]; text: string; cta: string; cta2?: string; angle?: number }) => section("Hero", [
    col([...(o.badge ? [badge(o.badge, { alignSelf: "center", background: "rgba(255,255,255,.18)", color: "color.onPrimary" })] : []),
      mk("element.typewriter", { prefix: o.prefix, words: o.words.join("\n"), suffix: "", speed: 70, level: "1" }, { fontSize: 64, lineHeight: 1.05, letterSpacing: -2 }, undefined, { phone: { fontSize: 38 } }),
      t(o.text, "xl", "default", { opacity: 0.9, maxWidth: 640 }), row([btn(o.cta, "secondary"), ...(o.cta2 ? [btn(o.cta2, "ghost")] : [])], { justify: "center" })], { align: "center", textAlign: "center", gap: "space.5" }),
  ], { gradient: { angle: o.angle ?? 135, from: "color.primary", to: "color.accent" }, color: "color.onPrimary", paddingY: "space.10" }),

  heroMinimal: (o: { kicker: string; title: string; links: string[] }) => section("Hero", [
    col([t(o.kicker, "sm", "muted", { fontWeight: 700 }), big(o.title, 80, { maxWidth: 980 }), row(o.links.map((l) => link(l)), { gap: "space.6" })], { gap: "space.6" }),
  ], { paddingY: "space.10" }),

  logos: (caption: string, names: string[]) => section("Logos", [
    t(caption, "sm", "muted", { textAlign: "center", fontWeight: 700 }),
    mk("layout.ticker", { speed: 28, direction: "left", gap: 64, pauseOnHover: true, fade: true }, undefined, names.map(brand)),
  ], { paddingY: "space.7" }, { gap: "space.5" }),

  stats: (items: [number, string, string][], band = true) => section("Stats", [
    grid(Math.min(4, items.length), items.map(([n, suf, label]) => col([mk("element.counter", { to: n, from: 0, duration: 1800, decimals: Number.isInteger(n) ? 0 : 1, prefix: "", suffix: suf, size: "display" }), t(label, "md", band ? "default" : "muted", { opacity: band ? 0.85 : 1, fontWeight: 600 })], { gap: "space.2", align: "center", textAlign: "center" })), { gap: "space.6" }, { phone: { columns: 2 } }),
  ], band ? { background: "color.primary", color: "color.onPrimary", paddingY: "space.8" } : { paddingY: "space.8" }),

  features: (o: { eyebrow?: string; title: string; text?: string; items: Item3[]; cards?: boolean; cols?: number }) => section("Features", [
    head(o.title, o.text, { eyebrow: o.eyebrow }),
    grid(o.cols ?? 3, o.items.map(([ic, ti, tx]) => o.cards === false ? col([icon(ic, { size: 22 }), h(ti, "3"), muted(tx, "md")], { gap: "space.2" }) : card([icon(ic), h(ti, "3"), muted(tx, "md")])), { gap: o.cards === false ? "space.7" : "space.5" }),
  ]),

  featureSplit: (o: { eyebrow?: string; title: string; text: string; bullets?: string[]; cta?: string; seed: string; flip?: boolean }) => {
    const copy = col([...(o.eyebrow ? [eyebrow(o.eyebrow)] : []), h(o.title, "2", { fontSize: 40, lineHeight: 1.1 }, { phone: { fontSize: 30 } }), muted(o.text), ...(o.bullets ? [list(o.bullets)] : []), ...(o.cta ? [btn(o.cta, "primary", "md")] : [])], { gap: "space.4", align: "start" });
    const pic2 = img(o.seed, 460);
    return section("Feature", [o.flip ? split(copy, pic2) : split(pic2, copy)]);
  },

  cards: (o: { title: string; text?: string; eyebrow?: string; items: { seed: string; title: string; meta?: string; text?: string; price?: string; cta?: string }[]; cols?: number }) => section("Cards", [
    head(o.title, o.text, { eyebrow: o.eyebrow }),
    grid(o.cols ?? 3, o.items.map((it) => card([img(it.seed, 220, { radius: "radius.md" }), ...(it.meta ? [badge(it.meta)] : []), row([h(it.title, "3"), ...(it.price ? [t(it.price, "lg", "primary", { fontWeight: 900 })] : [])], { justify: "between", wrap: false }), ...(it.text ? [muted(it.text, "md")] : []), ...(it.cta ? [btn(it.cta, "outline", "sm")] : [])], { padding: "space.4", gap: "space.3" }))),
  ]),

  priceList: (o: { title: string; text?: string; eyebrow?: string; groups: { name: string; items: [string, string, string][] }[] }) => section("Menu", [
    head(o.title, o.text, { eyebrow: o.eyebrow }),
    mk("layout.tabs", { labels: o.groups.map((g) => g.name).join("\n"), variant: "underline" }, undefined, o.groups.map((g) => grid(2, g.items.map(([name, desc, price]) => row([col([h(name, "4"), muted(desc, "sm")], { gap: "space.1", width: "fill" }), t(price, "lg", "primary", { fontWeight: 900 })], { align: "start", wrap: false, paddingY: "space.3", gap: "space.4" })), { gap: "space.4" }, { tablet: { columns: 1 } }))),
  ]),

  agenda: (o: { title: string; text?: string; items: [string, string, string][] }) => section("Agenda", [
    head(o.title, o.text, { eyebrow: "Schedule" }),
    col(o.items.map(([time, title, who]) => row([t(time, "md", "primary", { fontWeight: 900, width: 120 }), col([h(title, "3"), muted(who, "md")], { gap: "space.1", width: "fill" })], { align: "start", wrap: false, gap: "space.5", paddingY: "space.4" }, PHONE_COL)), { gap: "space.1", maxWidth: 820, width: "100%", alignSelf: "center" }),
  ]),

  timeline: (o: { title: string; eyebrow?: string; items: Item3[] }) => section("Timeline", [
    head(o.title, undefined, { eyebrow: o.eyebrow }),
    col(o.items.map(([y, ti, tx]) => row([t(y, "lg", "primary", { fontWeight: 900, width: 110 }), col([h(ti, "3"), muted(tx, "md")], { gap: "space.1", width: "fill" })], { align: "start", wrap: false, gap: "space.4", paddingY: "space.4" }, PHONE_COL)), { gap: "space.1", maxWidth: 780, width: "100%", alignSelf: "center" }),
  ]),

  skills: (o: { title: string; items: [string, number][] }) => section("Skills", [
    head(o.title),
    grid(2, o.items.map(([label, v]) => mk("element.progress", { value: v, label, showValue: true })), { gap: "space.6" }),
  ]),

  gallery: (o: { title: string; text?: string; seeds: string[]; cols?: number }) => section("Gallery", [
    head(o.title, o.text),
    grid(o.cols ?? 3, o.seeds.map((s, i) => img(s, i % 3 === 0 ? 420 : 260, {}, 900, 900)), { gap: "space.4", dense: true }),
  ]),

  carousel: (o: { title: string; text?: string; items: { seed: string; title: string; meta: string }[]; perView?: number }) => section("Carousel", [
    head(o.title, o.text),
    mk("layout.carousel", { perView: o.perView ?? 3, gap: 20, autoplay: 0, arrows: true, dots: true }, undefined, o.items.map((it) => card([img(it.seed, 240, { radius: "radius.md" }), h(it.title, "4"), t(it.meta, "sm", "muted")], { padding: "space.4", gap: "space.2" }))),
  ]),

  testimonials: (o: { title: string; text?: string; items: [string, string, string, string][] }) => section("Testimonials", [
    head(o.title, o.text),
    grid(3, o.items.map(([seed, n, r, q]) => card([mk("element.rating", { value: 5, max: 5, label: "" }), t(q, "lg", "default", { lineHeight: 1.5 }), avatar(seed, n, r, 40)], { gap: "space.4" }))),
  ]),

  quote: (o: { text: string; name: string; role: string; seed: string }) => section("Quote", [
    col([mk("element.quote", { text: o.text, author: "", role: "" }, { textAlign: "center", maxWidth: 820 }), avatar(o.seed, o.name, o.role, 52)], { align: "center", textAlign: "center", gap: "space.5" }),
  ]),

  pricing: (o: { title: string; text?: string; plans: [string, string, string, string[], boolean][]; currencyNote?: string }) => section("Pricing", [
    head(o.title, o.text, { eyebrow: "Pricing" }),
    grid(Math.min(4, o.plans.length), o.plans.map(([name, price, per, feats, hi]) => card([
      row([h(name, "3"), ...(hi ? [badge("Most popular", { background: "rgba(255,255,255,.2)", color: "color.onPrimary" })] : [])], { justify: "between" }),
      row([h(price, "2", { fontSize: 44 }), t(per, "md", hi ? "default" : "muted", hi ? { opacity: 0.85 } : undefined)], { gap: "space.1", align: "end" }),
      list(feats, "check", hi ? "inherit" : "primary"),
      btn(hi ? "Get started" : "Choose plan", hi ? "secondary" : "outline", "md"),
    ], { gap: "space.4", padding: "space.7", ...(hi ? { background: "color.primary", color: "color.onPrimary", shadow: "shadow.lg", borderWidth: undefined, scale: 1.03 } : {}) })), { gap: "space.5", align: "center" }),
  ]),

  faq: (o: { title: string; text?: string; items: [string, string][] }) => section("FAQ", [
    split(head(o.title, o.text, { align: "left", eyebrow: "FAQ" }), col(o.items.map(([q, a], i) => mk("layout.accordion", { title: q, open: i === 0 }, undefined, [t(a, "md", "muted")])), { gap: "space.0" }), { align: "start" }),
  ]),

  cta: (o: { title: string; text: string; cta: string; cta2?: string }) => section("CTA", [
    row([col([h(o.title, "2", { fontSize: 40 }, { phone: { fontSize: 30 } }), t(o.text, "lg", "default", { opacity: 0.9 })], { gap: "space.2", width: "fill" }), row([btn(o.cta, "secondary"), ...(o.cta2 ? [btn(o.cta2, "ghost")] : [])])],
      { justify: "between", gap: "space.6", padding: "space.8", radius: "radius.lg", gradient: { angle: 120, from: "color.primary", to: "color.accent" }, color: "color.onPrimary", wrap: false }, TABLET_COL),
  ]),

  newsletter: (o: { title: string; text: string; cta: string }) => section("Newsletter", [
    col([icon("mail", { size: 26 }), h(o.title, "2", { fontSize: 36 }, { phone: { fontSize: 28 } }), muted(o.text),
      row([mk("element.input", { name: "email", label: "", placeholder: "you@example.com", inputType: "email", required: true }, { width: 320 }, undefined, { phone: { width: "fill" } }), btn(o.cta, "primary", "md")], { justify: "center", gap: "space.2" })], { align: "center", textAlign: "center", gap: "space.4" }),
  ], { background: "color.secondary" }),

  countdown: (o: { badge?: string; title: string; text: string; date: string; cta: string }) => section("Countdown", [
    col([...(o.badge ? [badge(o.badge, { alignSelf: "center" })] : []), h(o.title, "2", { fontSize: 48 }, { phone: { fontSize: 32 } }), muted(o.text), mk("element.countdown", { to: o.date, labels: true, doneText: "It's happening!" }, { justify: "center" }), btn(o.cta)], { align: "center", textAlign: "center", gap: "space.5" }),
  ]),

  team: (o: { title: string; text?: string; people: Item3[] }) => section("Team", [
    head(o.title, o.text, { eyebrow: "People" }),
    grid(Math.min(4, o.people.length), o.people.map(([seed, n, r]) => col([img(seed, 260, { radius: "radius.lg" }, 600, 700), h(n, "4"), t(r, "sm", "muted")], { gap: "space.2" })), { gap: "space.5" }, { phone: { columns: 2 } }),
  ]),

  contact: (o: { title: string; text: string; email: string; phone: string; address: string }) => section("Contact", [
    split(col([head(o.title, o.text, { align: "left" }), ...[["mail", "Email", o.email], ["phone", "Phone", o.phone], ["map-pin", "Visit", o.address]].map(([ic, l, v]) => row([icon(ic!, { size: 20 }), col([t(l!, "sm", "muted", { fontWeight: 700 }), t(v!, "lg", "default", { fontWeight: 700 })], { gap: "space.0" })], { gap: "space.4", wrap: false }))], { gap: "space.5" }),
      mk("element.map", { address: o.address, zoom: 14, height: 420 }, { radius: "radius.lg" })),
  ]),

  video: (o: { title: string; text?: string; url: string }) => section("Video", [head(o.title, o.text), mk("element.embed", { url: o.url, aspect: "16:9", title: o.title }, { radius: "radius.lg", shadow: "shadow.lg" })]),

  embed: (o: { title: string; text?: string; url: string; aspect?: string }) => section("Listen", [head(o.title, o.text), mk("element.embed", { url: o.url, aspect: o.aspect ?? "player", title: o.title }, { radius: "radius.lg" })]),

  episodes: (o: { title: string; items: [string, string, string][] }) => section("Episodes", [
    head(o.title, undefined, { eyebrow: "Latest" }),
    col(o.items.map(([n, title, desc]) => card([row([badge(n), h(title, "3")], { gap: "space.3" }), muted(desc, "md"), mk("element.audio", { src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", title: "" })], { gap: "space.3" })), { gap: "space.4", maxWidth: 820, width: "100%", alignSelf: "center" }),
  ]),

  table: (o: { title: string; text?: string; rows: string; cta?: string }) => section("Table", [head(o.title, o.text), mk("element.table", { rows: o.rows, header: true, striped: true }), ...(o.cta ? [row([btn(o.cta)], { justify: "center" })] : [])]),

  article: (o: { eyebrow: string; title: string; text: string; source: string }) => section("Article", [
    col([eyebrow(o.eyebrow), h(o.title, "1", { fontSize: 48, lineHeight: 1.1 }, { phone: { fontSize: 34 } }), muted(o.text), mk("element.richText", { source: o.source })], { gap: "space.4", maxWidth: 720, width: "100%", alignSelf: "center" }),
  ]),

  footer: (brandName: string, tagline: string, links: { label: string; to: string }[]) => mk("layout.section", {}, { paddingY: "space.8", paddingX: "space.5", background: "color.surface" }, [wrapc([
    row([col([h(brandName, "3"), muted(tagline, "md"), mk("element.socialLinks", { items: [{ network: "instagram", url: "https://instagram.com" }, { network: "twitter", url: "https://x.com" }, { network: "youtube", url: "https://youtube.com" }, { network: "linkedin", url: "https://linkedin.com" }], size: 18, shape: "circle" })], { gap: "space.3", maxWidth: 340 }),
      col([t("Explore", "sm", "default", { fontWeight: 800 }), ...links.map((l) => link(l.label, l.to))], { gap: "space.2" })], { align: "start", justify: "between", gap: "space.8", wrap: false }, TABLET_COL),
    mk("element.divider"),
    t(`© ${new Date().getFullYear()} ${brandName}. All rights reserved.`, "sm", "muted"),
  ], { gap: "space.6" })], undefined, "Footer"),
};

export type Recipe = (typeof R)[keyof typeof R];
export const styleOf = (n: Node, patch: StyleTokens) => { n.style = { ...n.style, ...patch }; return n; };
