import type { BlockDefinition, PropSpec } from "./registry.ts";
import type { Platform, Support } from "./registry.ts";
import { STARTER_BASE } from "./starter.ts";

/** v0.6 library explosion: 16 elements + 4 interactive layouts. */
const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
const WEBBY: Record<Platform, Support> = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
const s = (label: string, def = "", extra: Partial<PropSpec> = {}): PropSpec => ({ type: "string", label, default: def, ...extra });
const t = (label: string, def = "", extra: Partial<PropSpec> = {}): PropSpec => ({ type: "text", label, default: def, ...extra });
const num = (label: string, def: number): PropSpec => ({ type: "number", label, default: def });
const bool = (label: string, def: boolean): PropSpec => ({ type: "boolean", label, default: def });
const en = (label: string, options: string[], def: string): PropSpec => ({ type: "enum", label, options, default: def });

export const SOCIAL_NETWORKS = ["github", "twitter", "instagram", "facebook", "linkedin", "youtube", "dribbble", "figma", "twitch", "slack", "gitlab", "codepen", "mail", "globe", "phone", "rss"];

export const DEFS_V06: BlockDefinition[] = [
  { type: "element.icon", category: "element", label: "Icon", group: "Basic", description: "Vector icon from a 330+ icon set.", acceptsChildren: false, platforms: ALL,
    props: { icon: { type: "icon", label: "Icon", default: "sparkles", required: true }, size: num("Size (px)", 28), tone: en("Color", ["default", "primary", "accent", "muted", "light"], "primary"), stroke: num("Stroke width", 2), badge: bool("Tinted circle behind", false) } },
  { type: "element.list", category: "element", label: "List", group: "Basic", description: "Bullet, numbered, check or icon list.", acceptsChildren: false, platforms: ALL,
    props: { items: t("Items (one per line)", "Unlimited projects\nCustom domain\nPriority support"), style: en("Style", ["bullet", "number", "check", "icon"], "check"), icon: { type: "icon", label: "Icon (icon style)", default: "sparkles" }, iconColor: en("Icon color", ["primary", "accent", "inherit"], "primary") } },
  { type: "element.socialLinks", category: "element", label: "Social links", group: "Basic", description: "Row of social icons with links.", acceptsChildren: false, platforms: ALL,
    props: { items: { type: "list", label: "Links", default: [{ network: "instagram", url: "https://instagram.com" }, { network: "twitter", url: "https://x.com" }, { network: "linkedin", url: "https://linkedin.com" }], item: { network: en("Network", SOCIAL_NETWORKS, "github"), url: { type: "url", label: "URL" } } }, size: num("Icon size", 20), shape: en("Shape", ["plain", "circle"], "circle") } },

  { type: "element.richText", category: "element", label: "Rich text", group: "Content", description: "Formatted text: headings, bold, links, lists (Markdown).", acceptsChildren: false, platforms: ALL,
    props: { source: t("Content (Markdown)", "## A heading\n\nWrite **bold**, *italic* and [links](https://example.com).\n\n- Lists work\n- So do quotes\n\n> Keep it simple.", { bindable: true, required: true }) } },
  { type: "element.quote", category: "element", label: "Quote", group: "Content", description: "Pull quote with author.", acceptsChildren: false, platforms: ALL,
    props: { text: t("Quote", "Design is not just what it looks like. Design is how it works.", { bindable: true }), author: s("Author", "Steve Jobs"), role: s("Role", "Co-founder, Apple") } },
  { type: "element.avatar", category: "element", label: "Avatar", group: "Content", description: "Round photo or initials, with optional name.", acceptsChildren: false, platforms: ALL,
    props: { src: { type: "image", label: "Photo", default: `${STARTER_BASE}/person-1.webp`, bindable: true }, name: s("Name", "Alex Morgan", { bindable: true }), caption: s("Caption", "Founder"), size: num("Size (px)", 56), showName: bool("Show name", true) } },
  { type: "element.rating", category: "element", label: "Rating", group: "Content", description: "Star rating (halves allowed).", acceptsChildren: false, platforms: ALL,
    props: { value: num("Stars", 4.5), max: num("Out of", 5), label: s("Label", "4.9 from 2,000+ reviews") } },
  { type: "element.progress", category: "element", label: "Progress bar", group: "Content", description: "Labeled progress or skill bar.", acceptsChildren: false, platforms: ALL,
    props: { value: num("Percent", 72), label: s("Label", "Funding goal"), showValue: bool("Show percent", true) } },
  { type: "element.table", category: "element", label: "Table", group: "Content", description: "Simple table: one row per line, cells split by |.", acceptsChildren: false, platforms: WEBBY,
    props: { rows: t("Rows", "Plan | Price | Seats\nStarter | $0 | 1\nPro | $12 | 10\nTeam | $49 | Unlimited"), header: bool("First row is a header", true), striped: bool("Striped rows", true) } },
  { type: "element.code", category: "element", label: "Code", group: "Content", description: "Code snippet with copy button.", acceptsChildren: false, platforms: ALL,
    props: { code: t("Code", "npm create my-app@latest\ncd my-app && npm run dev"), language: s("Language", "bash"), copy: bool("Copy button", true) } },

  { type: "element.embed", category: "element", label: "Embed", group: "Media", description: "YouTube, Vimeo, Spotify, Loom, Figma, CodePen or any page.", acceptsChildren: false, platforms: WEBBY,
    props: { url: { type: "url", label: "Link to embed", default: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", required: true }, aspect: en("Shape", ["16:9", "4:3", "1:1", "9:16", "21:9", "player"], "16:9"), title: s("Title (for screen readers)", "Embedded content") } },
  { type: "element.map", category: "element", label: "Map", group: "Media", description: "Interactive map with pins, no API key (OpenStreetMap). Native maps on iOS + Android.", acceptsChildren: false, platforms: ALL,
    props: {
      address: s("Address", "Marine Drive, Mumbai", { required: true }), lat: num("Latitude", 18.9438), lng: num("Longitude", 72.8231),
      zoom: num("Zoom (1-20)", 14), height: num("Height (px)", 320), style: { ...en("Style", ["streets", "light", "dark"], "streets"), optionLabels: { streets: "Streets", light: "Light", dark: "Dark" } },
      pins: { type: "list", label: "Pins", default: [{ title: "Marine Drive", lat: 18.9438, lng: 72.8231 }], item: { title: s("Title", "Pin"), lat: num("Latitude", 0), lng: num("Longitude", 0) } },
      pinsFrom: { type: "collection", label: "Pins from a collection", default: "", required: false },
      latField: { type: "field", label: "Latitude field", fieldOf: "pinsFrom", default: "" },
      lngField: { type: "field", label: "Longitude field", fieldOf: "pinsFrom", default: "" },
      titleField: { type: "field", label: "Title field", fieldOf: "pinsFrom", default: "" },
      scrollZoom: bool("Zoom with the scroll wheel", false),
    } },
  { type: "element.audio", category: "element", label: "Audio", group: "Media", description: "Audio player for a song or podcast episode.", acceptsChildren: false, platforms: ALL,
    props: { src: { type: "url", label: "Audio URL", default: "", required: true }, title: s("Title", "Episode 1: Getting started") } },

  { type: "element.counter", category: "element", label: "Counter", group: "Motion", description: "Number that counts up when it scrolls into view.", acceptsChildren: false, platforms: ALL,
    props: { to: num("Count to", 1200), from: num("Start at", 0), duration: num("Duration (ms)", 1600), decimals: num("Decimals", 0), prefix: s("Before", ""), suffix: s("After", "+"), size: en("Size", ["lg", "xl", "xxl", "display"], "xxl") } },
  { type: "element.typewriter", category: "element", label: "Typewriter", group: "Motion", description: "Types, pauses and swaps between words.", acceptsChildren: false, platforms: ALL,
    props: { prefix: s("Before", "Build "), words: t("Words (one per line)", "websites\napps\nstores"), suffix: s("After", ""), speed: num("Typing speed (ms)", 70), level: en("Size", ["1", "2", "3", "text"], "2") } },
  { type: "element.countdown", category: "element", label: "Countdown", group: "Motion", description: "Live countdown to a date.", acceptsChildren: false, platforms: ALL,
    props: { to: { type: "date", label: "Count down to", default: "2027-01-01T09:00", required: true }, labels: bool("Show labels", true), doneText: s("When it hits zero", "We're live!") } },

  // ---------- Interactive layouts ----------
  { type: "layout.ticker", category: "layout", label: "Ticker", group: "Layout", description: "Endless scrolling row (logos, words, cards).", acceptsChildren: true, platforms: WEBBY,
    props: { speed: num("Seconds per loop", 30), direction: en("Direction", ["left", "right"], "left"), gap: num("Gap (px)", 56), pauseOnHover: bool("Pause on hover", true), fade: bool("Fade the edges", true) } },
  { type: "layout.accordion", category: "layout", label: "Accordion item", group: "Layout", description: "Click-to-expand panel. Stack a few for an FAQ.", acceptsChildren: true, platforms: ALL,
    props: { title: s("Title", "What's included?", { bindable: true, required: true }), open: bool("Open by default", false) } },
  { type: "layout.tabs", category: "layout", label: "Tabs", group: "Layout", description: "Each child layer is one tab.", acceptsChildren: true, platforms: ALL,
    props: { labels: t("Tab names (one per line)", "Overview\nFeatures\nPricing"), variant: en("Style", ["pills", "underline"], "pills") } },
  { type: "layout.carousel", category: "layout", label: "Carousel", group: "Layout", description: "Swipeable slides with arrows, dots and autoplay.", acceptsChildren: true, platforms: ALL,
    props: { perView: num("Slides visible", 1), gap: num("Gap (px)", 16), autoplay: num("Autoplay seconds (0 = off)", 0), arrows: bool("Arrows", true), dots: bool("Dots", true) } },
];
