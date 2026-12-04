import {createRequire} from "module";const require=createRequire(import.meta.url);

// scripts/ai/score.ts
import { readFileSync } from "node:fs";

// packages/core/src/languages.ts
var LANGUAGES = {
  typescript: { id: "typescript", label: "TypeScript (React)", stack: "React + Vite/Next.js, Node backend", web: "full", mobile: [], wave: 0, frameworks: ["react", "vue", "svelte", "angular"] },
  javascript: { id: "javascript", label: "JavaScript (React)", stack: "React + Vite in plain JavaScript (.jsx), same app as the TypeScript export", web: "full", mobile: [], wave: 1, frameworks: ["react", "vue", "svelte", "angular"] },
  "react-native": { id: "react-native", label: "React Native", stack: "Expo / React Native, React Native Web for the site", web: "full", mobile: ["ios", "android"], wave: 0 },
  swift: { id: "swift", label: "Swift", stack: "SwiftUI app, optional Vapor backend", web: "backend-only", mobile: ["ios"], wave: 2 },
  kotlin: { id: "kotlin", label: "Kotlin", stack: "Jetpack Compose app, Ktor backend", web: "full", mobile: ["android"], wave: 2 },
  html: { id: "html", label: "HTML / CSS", stack: "Plain HTML + CSS pages, a small script, no build step", web: "full", mobile: [], wave: 1 },
  python: { id: "python", label: "Python", stack: "The site + its own Python server (standard library, nothing to install)", web: "full", mobile: [], wave: 1 },
  php: { id: "php", label: "PHP", stack: "The site + its own PHP 8 server (no framework, any PHP host)", web: "full", mobile: [], wave: 1 },
  ruby: { id: "ruby", label: "Ruby", stack: "The site + its own Ruby 3 server (standard library, no gems)", web: "full", mobile: [], wave: 2 },
  go: { id: "go", label: "Go", stack: "The site + its own Go server (net/http, one binary)", web: "full", mobile: [], wave: 2 },
  java: { id: "java", label: "Java", stack: "The site + its own Java 17+ server (JDK only, one file)", web: "full", mobile: [], wave: 2 },
  csharp: { id: "csharp", label: "C#", stack: "The site + its own ASP.NET Core server (.NET 8, no NuGet packages)", web: "full", mobile: [], wave: 2 },
  rust: { id: "rust", label: "Rust", stack: "The site + its own Rust server (one binary: tiny_http + ureq)", web: "full", mobile: [], wave: 2 },
  c: { id: "c", label: "C", stack: "The site + a small C server (POSIX, site + forms)", web: "full", mobile: [], wave: 2, experimental: true },
  cpp: { id: "cpp", label: "C++", stack: "The site + a small C++17 server (POSIX, site + forms)", web: "full", mobile: [], wave: 2, experimental: true },
  markdown: { id: "markdown", label: "Markdown", stack: "Every page as Markdown + front matter (GitHub Pages, docs, notes) and a one-file book", web: "content-only", mobile: [], wave: 1 }
};
var DEFAULT_LANGUAGE = "typescript";

// packages/core/src/starter.ts
var STARTER_BASE = "https://wren.osian.tech/starter";
var STARTER_SCENES = ["studio", "ceramics", "lobby", "wing", "sketch", "workshop", "laptop", "coast"];
var STARTER_PEOPLE = ["person-1", "person-2", "person-3", "person-4"];
var PICK = {
  "mer-w1": "studio",
  "mer-w2": "ceramics",
  "mer-w3": "laptop",
  "mer-w4": "wing",
  "mer-w5": "lobby",
  "mer-w6": "coast",
  "mer-d1": "sketch",
  "mer-d2": "workshop",
  "mer-d3": "laptop",
  "mer-d4": "studio",
  "mer-about": "lobby",
  "mer-p1": "person-1",
  "mer-p2": "person-2",
  "mer-p3": "person-3",
  "mer-p4": "person-4",
  "mer-q1": "person-3",
  "mer-q2": "person-2",
  "mer-q3": "person-1",
  "mer-q4": "person-4",
  tm1: "person-1",
  tm2: "person-2",
  tm3: "person-3",
  tm4: "person-4",
  p1: "person-1",
  p2: "person-2",
  p3: "person-3",
  quoteguy: "person-2",
  avatar1: "person-1",
  heroapp: "laptop",
  herodash: "laptop",
  herosplit: "studio",
  heroglass: "lobby",
  featleft: "sketch",
  featright: "workshop",
  bento1: "ceramics",
  bento2: "coast",
  appdl: "laptop",
  "signin-studio": "studio"
};
var hash = (s4) => {
  let h = 7;
  for (let i = 0; i < s4.length; i++) h = h * 31 + s4.charCodeAt(i) >>> 0;
  return h;
};
var PERSON = /avatar|person|people|team|face|user|author|quote|member|profile/i;
function starterPhoto(seed = "wren", w = 1200, h = 900) {
  const name = PICK[seed] ?? (PERSON.test(seed) || w === h && w <= 320 ? STARTER_PEOPLE[hash(seed) % STARTER_PEOPLE.length] : STARTER_SCENES[hash(seed) % STARTER_SCENES.length]);
  return `${STARTER_BASE}/${name}.webp`;
}

// packages/core/src/defs-v06.ts
var ALL = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var WEBBY = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
var s = (label, def = "", extra = {}) => ({ type: "string", label, default: def, ...extra });
var t = (label, def = "", extra = {}) => ({ type: "text", label, default: def, ...extra });
var num = (label, def) => ({ type: "number", label, default: def });
var bool = (label, def) => ({ type: "boolean", label, default: def });
var en = (label, options, def) => ({ type: "enum", label, options, default: def });
var SOCIAL_NETWORKS = ["github", "twitter", "instagram", "facebook", "linkedin", "youtube", "dribbble", "figma", "twitch", "slack", "gitlab", "codepen", "mail", "globe", "phone", "rss"];
var DEFS_V06 = [
  {
    type: "element.icon",
    category: "element",
    label: "Icon",
    group: "Basic",
    description: "Vector icon from a 330+ icon set.",
    acceptsChildren: false,
    platforms: ALL,
    props: { icon: { type: "icon", label: "Icon", default: "sparkles", required: true }, size: num("Size (px)", 28), tone: en("Color", ["default", "primary", "accent", "muted", "light"], "primary"), stroke: num("Stroke width", 2), badge: bool("Tinted circle behind", false) }
  },
  {
    type: "element.list",
    category: "element",
    label: "List",
    group: "Basic",
    description: "Bullet, numbered, check or icon list.",
    acceptsChildren: false,
    platforms: ALL,
    props: { items: t("Items (one per line)", "Unlimited projects\nCustom domain\nPriority support"), style: en("Style", ["bullet", "number", "check", "icon"], "check"), icon: { type: "icon", label: "Icon (icon style)", default: "sparkles" }, iconColor: en("Icon color", ["primary", "accent", "inherit"], "primary") }
  },
  {
    type: "element.socialLinks",
    category: "element",
    label: "Social links",
    group: "Basic",
    description: "Row of social icons with links.",
    acceptsChildren: false,
    platforms: ALL,
    props: { items: { type: "list", label: "Links", default: [{ network: "instagram", url: "https://instagram.com" }, { network: "twitter", url: "https://x.com" }, { network: "linkedin", url: "https://linkedin.com" }], item: { network: en("Network", SOCIAL_NETWORKS, "github"), url: { type: "url", label: "URL" } } }, size: num("Icon size", 20), shape: en("Shape", ["plain", "circle"], "circle") }
  },
  {
    type: "element.richText",
    category: "element",
    label: "Rich text",
    group: "Content",
    description: "Formatted text: headings, bold, links, lists (Markdown).",
    acceptsChildren: false,
    platforms: ALL,
    props: { source: t("Content (Markdown)", "## A heading\n\nWrite **bold**, *italic* and [links](https://example.com).\n\n- Lists work\n- So do quotes\n\n> Keep it simple.", { bindable: true, required: true }) }
  },
  {
    type: "element.quote",
    category: "element",
    label: "Quote",
    group: "Content",
    description: "Pull quote with author.",
    acceptsChildren: false,
    platforms: ALL,
    props: { text: t("Quote", "Design is not just what it looks like. Design is how it works.", { bindable: true }), author: s("Author", "Steve Jobs"), role: s("Role", "Co-founder, Apple") }
  },
  {
    type: "element.avatar",
    category: "element",
    label: "Avatar",
    group: "Content",
    description: "Round photo or initials, with optional name.",
    acceptsChildren: false,
    platforms: ALL,
    props: { src: { type: "image", label: "Photo", default: `${STARTER_BASE}/person-1.webp`, bindable: true }, name: s("Name", "Alex Morgan", { bindable: true }), caption: s("Caption", "Founder"), size: num("Size (px)", 56), showName: bool("Show name", true) }
  },
  {
    type: "element.rating",
    category: "element",
    label: "Rating",
    group: "Content",
    description: "Star rating (halves allowed).",
    acceptsChildren: false,
    platforms: ALL,
    props: { value: num("Stars", 4.5), max: num("Out of", 5), label: s("Label", "4.9 from 2,000+ reviews") }
  },
  {
    type: "element.progress",
    category: "element",
    label: "Progress bar",
    group: "Content",
    description: "Labeled progress or skill bar.",
    acceptsChildren: false,
    platforms: ALL,
    props: { value: num("Percent", 72), label: s("Label", "Funding goal"), showValue: bool("Show percent", true) }
  },
  {
    type: "element.table",
    category: "element",
    label: "Table",
    group: "Content",
    description: "Simple table: one row per line, cells split by |.",
    acceptsChildren: false,
    platforms: WEBBY,
    props: { rows: t("Rows", "Plan | Price | Seats\nStarter | $0 | 1\nPro | $12 | 10\nTeam | $49 | Unlimited"), header: bool("First row is a header", true), striped: bool("Striped rows", true) }
  },
  {
    type: "element.code",
    category: "element",
    label: "Code",
    group: "Content",
    description: "Code snippet with copy button.",
    acceptsChildren: false,
    platforms: ALL,
    props: { code: t("Code", "npm create my-app@latest\ncd my-app && npm run dev"), language: s("Language", "bash"), copy: bool("Copy button", true) }
  },
  {
    type: "element.embed",
    category: "element",
    label: "Embed",
    group: "Media",
    description: "YouTube, Vimeo, Spotify, Loom, Figma, CodePen or any page.",
    acceptsChildren: false,
    platforms: WEBBY,
    props: { url: { type: "url", label: "Link to embed", default: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", required: true }, aspect: en("Shape", ["16:9", "4:3", "1:1", "9:16", "21:9", "player"], "16:9"), title: s("Title (for screen readers)", "Embedded content") }
  },
  {
    type: "element.map",
    category: "element",
    label: "Map",
    group: "Media",
    description: "Interactive map with pins, no API key (OpenStreetMap). Native maps on iOS + Android.",
    acceptsChildren: false,
    platforms: ALL,
    props: {
      address: s("Address", "Marine Drive, Mumbai", { required: true }),
      lat: num("Latitude", 18.9438),
      lng: num("Longitude", 72.8231),
      zoom: num("Zoom (1-20)", 14),
      height: num("Height (px)", 320),
      style: { ...en("Style", ["streets", "light", "dark"], "streets"), optionLabels: { streets: "Streets", light: "Light", dark: "Dark" } },
      pins: { type: "list", label: "Pins", default: [{ title: "Marine Drive", lat: 18.9438, lng: 72.8231 }], item: { title: s("Title", "Pin"), lat: num("Latitude", 0), lng: num("Longitude", 0) } },
      pinsFrom: { type: "collection", label: "Pins from a collection", default: "", required: false },
      latField: { type: "field", label: "Latitude field", fieldOf: "pinsFrom", default: "" },
      lngField: { type: "field", label: "Longitude field", fieldOf: "pinsFrom", default: "" },
      titleField: { type: "field", label: "Title field", fieldOf: "pinsFrom", default: "" },
      scrollZoom: bool("Zoom with the scroll wheel", false)
    }
  },
  {
    type: "element.audio",
    category: "element",
    label: "Audio",
    group: "Media",
    description: "Audio player for a song or podcast episode.",
    acceptsChildren: false,
    platforms: ALL,
    props: { src: { type: "url", label: "Audio URL", default: "", required: true }, title: s("Title", "Episode 1: Getting started") }
  },
  {
    type: "element.counter",
    category: "element",
    label: "Counter",
    group: "Motion",
    description: "Number that counts up when it scrolls into view.",
    acceptsChildren: false,
    platforms: ALL,
    props: { to: num("Count to", 1200), from: num("Start at", 0), duration: num("Duration (ms)", 1600), decimals: num("Decimals", 0), prefix: s("Before", ""), suffix: s("After", "+"), size: en("Size", ["lg", "xl", "xxl", "display"], "xxl") }
  },
  {
    type: "element.typewriter",
    category: "element",
    label: "Typewriter",
    group: "Motion",
    description: "Types, pauses and swaps between words.",
    acceptsChildren: false,
    platforms: ALL,
    props: { prefix: s("Before", "Build "), words: t("Words (one per line)", "websites\napps\nstores"), suffix: s("After", ""), speed: num("Typing speed (ms)", 70), level: en("Size", ["1", "2", "3", "text"], "2") }
  },
  {
    type: "element.countdown",
    category: "element",
    label: "Countdown",
    group: "Motion",
    description: "Live countdown to a date.",
    acceptsChildren: false,
    platforms: ALL,
    props: { to: { type: "date", label: "Count down to", default: "2027-01-01T09:00", required: true }, labels: bool("Show labels", true), doneText: s("When it hits zero", "We're live!") }
  },
  // ---------- Interactive layouts ----------
  {
    type: "layout.ticker",
    category: "layout",
    label: "Ticker",
    group: "Layout",
    description: "Endless scrolling row (logos, words, cards).",
    acceptsChildren: true,
    platforms: WEBBY,
    props: { speed: num("Seconds per loop", 30), direction: en("Direction", ["left", "right"], "left"), gap: num("Gap (px)", 56), pauseOnHover: bool("Pause on hover", true), fade: bool("Fade the edges", true) }
  },
  {
    type: "layout.accordion",
    category: "layout",
    label: "Accordion item",
    group: "Layout",
    description: "Click-to-expand panel. Stack a few for an FAQ.",
    acceptsChildren: true,
    platforms: ALL,
    props: { title: s("Title", "What's included?", { bindable: true, required: true }), open: bool("Open by default", false) }
  },
  {
    type: "layout.tabs",
    category: "layout",
    label: "Tabs",
    group: "Layout",
    description: "Each child layer is one tab.",
    acceptsChildren: true,
    platforms: ALL,
    props: { labels: t("Tab names (one per line)", "Overview\nFeatures\nPricing"), variant: en("Style", ["pills", "underline"], "pills") }
  },
  {
    type: "layout.carousel",
    category: "layout",
    label: "Carousel",
    group: "Layout",
    description: "Swipeable slides with arrows, dots and autoplay.",
    acceptsChildren: true,
    platforms: ALL,
    props: { perView: num("Slides visible", 1), gap: num("Gap (px)", 16), autoplay: num("Autoplay seconds (0 = off)", 0), arrows: bool("Arrows", true), dots: bool("Dots", true) }
  }
];

// packages/core/src/defs-v07.ts
var WEBBY2 = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
var ALL2 = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var s2 = (label, d = "", extra = {}) => ({ type: "string", label, default: d, ...extra });
var num2 = (label, d, extra = {}) => ({ type: "number", label, default: d, ...extra });
var bool2 = (label, d = false, extra = {}) => ({ type: "boolean", label, default: d, ...extra });
var field = (name, label) => ({ name: s2("Field name", name, { required: true }), label: s2("Label", label) });
var common = { help: s2("Help text"), errorText: s2("Custom error message") };
var V07_DEFS = [
  {
    type: "layout.form",
    category: "layout",
    label: "Form",
    group: "Forms",
    description: "Collects its fields, validates them and sends them. Turn on steps for a multi-step form.",
    acceptsChildren: true,
    platforms: ALL2,
    props: {
      name: s2("Form name", "Contact", { required: true }),
      submitLabel: s2("Submit button", "Send"),
      submitVariant: { type: "enum", label: "Button style", options: ["primary", "secondary", "outline"], default: "primary" },
      successText: { type: "text", label: "Success message", default: "Thanks! We got your message." },
      onSubmit: { type: "action", label: "When sent, run" },
      endpoint: { type: "url", label: "Webhook URL (optional)", default: "" },
      multiStep: bool2("Multi-step (each child is a step)"),
      progress: { type: "enum", label: "Progress", options: ["bar", "steps", "none"], optionLabels: { bar: "Bar", steps: "Step dots", none: "None" }, default: "bar", dependsOn: "multiStep" },
      nextLabel: s2("Next button", "Next", { dependsOn: "multiStep" }),
      backLabel: s2("Back button", "Back", { dependsOn: "multiStep" }),
      honeypot: bool2("Spam protection", true)
    },
    defaultStyle: { gap: "space.4" }
  },
  {
    type: "layout.modal",
    category: "layout",
    label: "Modal",
    group: "Layout",
    description: "Pop-up dialog. Open and close it with actions.",
    acceptsChildren: true,
    platforms: ALL2,
    props: { name: s2("Modal name", "Modal", { required: true }), dismissable: bool2("Close on backdrop / Esc", true), width: num2("Max width (px)", 520) },
    defaultStyle: { padding: "space.6", gap: "space.4", radius: "radius.lg", background: "color.surface" }
  },
  {
    type: "element.select",
    category: "element",
    label: "Dropdown",
    group: "Forms",
    description: "Pick one option from a list.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("choice", "Choose one"), options: { type: "text", label: "Options (one per line)", default: "Option A\nOption B\nOption C" }, placeholder: s2("Placeholder", "Select\u2026"), required: bool2("Required"), ...common }
  },
  {
    type: "element.checkbox",
    category: "element",
    label: "Checkbox",
    group: "Forms",
    description: "Single yes/no box, e.g. accept terms.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("agree", "I agree to the terms"), checked: bool2("Checked by default"), required: bool2("Must be checked"), ...common }
  },
  {
    type: "element.radioGroup",
    category: "element",
    label: "Radio group",
    group: "Forms",
    description: "Pick one of a few options.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("plan", "Pick one"), options: { type: "text", label: "Options (one per line)", default: "Basic\nPro\nTeam" }, layout: { type: "enum", label: "Layout", options: ["column", "row"], default: "column" }, required: bool2("Required"), ...common }
  },
  {
    type: "element.toggle",
    category: "element",
    label: "Toggle",
    group: "Forms",
    description: "On/off switch.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("subscribe", "Send me updates"), checked: bool2("On by default"), help: s2("Help text") }
  },
  {
    type: "element.slider",
    category: "element",
    label: "Slider",
    group: "Forms",
    description: "Pick a number by dragging.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("budget", "Budget"), min: num2("Min", 0), max: num2("Max", 100), step: num2("Step", 1), value: num2("Starts at", 50), unit: s2("Unit", ""), help: s2("Help text") }
  },
  {
    type: "element.ratingInput",
    category: "element",
    label: "Star rating",
    group: "Forms",
    description: "Tap a star rating.",
    acceptsChildren: false,
    platforms: ALL2,
    props: { ...field("rating", "How was it?"), max: num2("Stars", 5), required: bool2("Required"), ...common }
  },
  {
    type: "element.fileUpload",
    category: "element",
    label: "File upload",
    group: "Forms",
    description: "Attach files (type + size limits).",
    acceptsChildren: false,
    platforms: WEBBY2,
    props: { ...field("files", "Attachments"), accept: s2("Allowed types", "image/*,.pdf"), multiple: bool2("Multiple files", true), maxMb: num2("Max size (MB)", 10), required: bool2("Required"), ...common }
  },
  {
    type: "element.signature",
    category: "element",
    label: "Signature",
    group: "Forms",
    description: "Draw a signature with mouse or finger.",
    acceptsChildren: false,
    platforms: WEBBY2,
    props: { ...field("signature", "Sign here"), height: num2("Height (px)", 160), required: bool2("Required"), ...common }
  }
];
var INPUT_EXTRA = {
  minLength: num2("Min length", 0),
  maxLength: num2("Max length", 0),
  pattern: s2("Pattern (regex)", ""),
  ...common
};
var INPUT_TYPES = ["text", "email", "number", "password", "tel", "url", "date", "time", "datetime-local"];

// packages/core/src/defs-v07b.ts
var ALL3 = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var s3 = (label, d = "", extra = {}) => ({ type: "string", label, default: d, ...extra });
var bool3 = (label, d = false, extra = {}) => ({ type: "boolean", label, default: d, ...extra });
var V07B_DEFS = [
  {
    type: "block.signIn",
    category: "block",
    label: "Sign in",
    group: "Users",
    description: "Continue with Google, Apple, GitHub\u2026 plus the email fallbacks you picked in Users.",
    acceptsChildren: false,
    platforms: ALL3,
    props: {
      title: s3("Title", "Welcome back"),
      subtitle: s3("Subtitle", "Sign in to continue"),
      signUpTitle: s3("Sign-up title", "Create your account"),
      start: { type: "enum", label: "Opens on", options: ["signIn", "signUp"], optionLabels: { signIn: "Sign in", signUp: "Sign up" }, default: "signIn" },
      showSignUp: bool3("Offer sign up", true),
      terms: { type: "text", label: "Small print", default: "By continuing you agree to our Terms and Privacy Policy." },
      layout: { type: "enum", label: "Look", options: ["card", "plain"], optionLabels: { card: "Card", plain: "Plain" }, default: "card" }
    }
  },
  {
    type: "block.account",
    category: "block",
    label: "Account",
    group: "Users",
    description: "Profile, change name or password, sign out.",
    acceptsChildren: false,
    platforms: ALL3,
    props: {
      title: s3("Title", "Your account"),
      showRole: bool3("Show role", true),
      allowName: bool3("Edit name", true),
      allowPassword: bool3("Change password", true),
      allowDelete: bool3("Delete account button", false)
    }
  },
  {
    type: "block.resetPassword",
    category: "block",
    label: "Reset password",
    group: "Users",
    description: "Email a reset link, then set a new password.",
    acceptsChildren: false,
    platforms: ALL3,
    props: { title: s3("Title", "Reset your password"), text: s3("Text", "Enter your email and we'll send you a link to set a new one.") }
  },
  {
    type: "element.userMenu",
    category: "element",
    label: "User menu",
    group: "Users",
    description: "Sign-in button, or the member's avatar with Account + Sign out.",
    acceptsChildren: false,
    platforms: ALL3,
    props: { signInLabel: s3("Signed-out button", "Sign in"), showName: bool3("Show name"), accountRoute: { type: "route", label: "Account page", default: "/account" } }
  }
];
var FORM_EMAIL_PROPS = {
  notifyTo: s3("Email entries to", "", { group: "Emails" }),
  notifySubject: s3("Subject", "New {form} entry", { group: "Emails", dependsOn: "notifyTo" }),
  notifyBody: { type: "text", label: "Message", default: "New entry from the {form} form:\n\n{fields}", group: "Emails", dependsOn: "notifyTo" },
  autoReply: bool3("Auto-reply to the sender", false, { group: "Emails" }),
  autoReplyTo: s3("Sender's email field", "email", { group: "Emails", dependsOn: "autoReply" }),
  autoReplySubject: s3("Auto-reply subject", "Thanks for getting in touch", { group: "Emails", dependsOn: "autoReply" }),
  autoReplyBody: { type: "text", label: "Auto-reply message", default: "Hi {name},\n\nThanks for reaching out. We got your message and will reply soon.", group: "Emails", dependsOn: "autoReply" }
};
var NAVBAR_ACCOUNT_PROPS = {
  showAccount: bool3("Sign in + user menu"),
  accountRoute: { type: "route", label: "Account page", default: "/account", dependsOn: "showAccount" }
};

// packages/core/src/defs-v08.ts
var ALL4 = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var WEBBY3 = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
var SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#0a84ff"/><path d="M20 33l8 8 16-18" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
var V08_DEFS = [
  {
    type: "element.svg",
    category: "element",
    label: "SVG",
    group: "Media",
    description: "Vector graphic with editable colors. Upload one in Assets or paste the code.",
    acceptsChildren: false,
    platforms: ALL4,
    defaultStyle: { width: 96, height: 96 },
    props: {
      svg: { type: "svg", label: "SVG code", default: SAMPLE_SVG, required: true },
      title: { type: "string", label: "Label for screen readers", default: "" },
      useTextColor: { type: "boolean", label: "Paint with the text color", default: false },
      colors: { type: "object", label: "Colors", default: {} }
    }
  },
  {
    type: "element.html",
    category: "element",
    label: "HTML embed",
    group: "Media",
    description: "Your own HTML, CSS or script: widgets, pixels, forms from other tools.",
    acceptsChildren: false,
    platforms: WEBBY3,
    props: {
      code: { type: "code", label: "Code", default: `<div style="padding:16px;border-radius:12px;background:#f2f2f7;font:15px system-ui">Hello from custom code</div>`, required: true },
      mode: { type: "enum", label: "Runs", options: ["inline", "frame"], optionLabels: { inline: "In the page", frame: "Isolated frame" }, default: "inline" },
      height: { type: "number", label: "Frame height (0 = fit)", default: 0 }
    }
  }
];
var IMAGE_V08_PROPS = {
  priority: { type: "boolean", label: "Load first (top of the page)", default: false },
  srcTablet: { type: "image", label: "Tablet image", group: "Per-device images" },
  srcPhone: { type: "image", label: "Phone image", group: "Per-device images" }
};

// packages/core/src/defs-v08b.ts
var ALL5 = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var pic = (seed) => ({ src: starterPhoto(seed, 900, 901), alt: "" });
var V08B_DEFS = [
  {
    type: "element.gallery",
    category: "element",
    label: "Gallery",
    group: "Media",
    description: "A grid of photos with a full-screen viewer. Connect it to a CMS gallery field.",
    acceptsChildren: false,
    platforms: ALL5,
    props: {
      images: { type: "list", label: "Images", bindable: true, item: { src: { type: "image", label: "Image" }, alt: { type: "string", label: "Alt text" } }, default: [pic("g1"), pic("g2"), pic("g3"), pic("g4"), pic("g5"), pic("g6")] },
      columns: { type: "number", label: "Columns", default: 3 },
      gap: { type: "number", label: "Gap", default: 12 },
      aspect: { type: "enum", label: "Shape", options: ["square", "4:3", "3:2", "16:9", "portrait", "auto"], optionLabels: { square: "Square", "4:3": "4:3", "3:2": "3:2", "16:9": "Wide", portrait: "Portrait", auto: "Original" }, default: "square" },
      lightbox: { type: "boolean", label: "Open full screen on tap", default: true }
    }
  },
  {
    type: "element.localeSwitcher",
    category: "element",
    label: "Language switcher",
    group: "Basic",
    description: "Lets visitors pick a language. Add languages in Settings \u2192 Languages.",
    acceptsChildren: false,
    platforms: ALL5,
    props: {
      variant: { type: "enum", label: "Style", options: ["dropdown", "inline"], optionLabels: { dropdown: "Dropdown", inline: "Links" }, default: "dropdown" },
      codes: { type: "boolean", label: "Show codes (EN, FR)", default: false }
    }
  }
];

// packages/core/src/defs-v09a.ts
var ALL6 = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var SAMPLE_LOTTIE = "https://lottie.host/4db68bbd-31f6-4cd8-84eb-189de081159a/IGmMCqhzpt.lottie";
var SAMPLE_RIVE = "https://cdn.rive.app/animations/vehicles.riv";
var V09A_DEFS = [
  {
    type: "element.lottie",
    category: "element",
    label: "Lottie",
    group: "Media",
    description: "A Lottie (.json) or dotLottie (.lottie) animation. Paste a link from LottieFiles.",
    acceptsChildren: false,
    platforms: ALL6,
    props: {
      src: { type: "url", label: "Animation URL (.lottie or .json)", default: SAMPLE_LOTTIE },
      play: { type: "enum", label: "Plays", options: ["auto", "inView", "hover", "click"], optionLabels: { auto: "Right away", inView: "When scrolled into view", hover: "On hover", click: "On click / tap" }, default: "inView" },
      loop: { type: "boolean", label: "Loop", default: true },
      speed: { type: "number", label: "Speed", default: 1 },
      height: { type: "number", label: "Height", default: 280 },
      label: { type: "string", label: "Description (screen readers)", default: "" }
    }
  },
  {
    type: "element.rive",
    category: "element",
    label: "Rive",
    group: "Media",
    description: "An interactive Rive (.riv) animation with its state machine.",
    acceptsChildren: false,
    platforms: ALL6,
    props: {
      src: { type: "url", label: "Rive file URL (.riv)", default: SAMPLE_RIVE },
      stateMachine: { type: "string", label: "State machine", default: "bumpy" },
      artboard: { type: "string", label: "Artboard (blank = default)", default: "" },
      fit: { type: "enum", label: "Fit", options: ["contain", "cover", "fill", "fitWidth", "fitHeight"], optionLabels: { contain: "Contain", cover: "Cover", fill: "Stretch", fitWidth: "Fit width", fitHeight: "Fit height" }, default: "contain" },
      height: { type: "number", label: "Height", default: 320 },
      label: { type: "string", label: "Description (screen readers)", default: "" }
    }
  }
];

// packages/core/src/defs-v09b.ts
var WEB = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
var V09B_DEFS = [
  {
    type: "html.element",
    category: "element",
    label: "HTML element",
    group: "HTML + SVG",
    description: "Any HTML tag with any attributes: <section>, <table>, <details>, <dialog>, custom elements, text runs.",
    acceptsChildren: true,
    platforms: WEB,
    props: {
      tag: { type: "string", label: "Tag", default: "div" },
      attrs: { type: "object", label: "Attributes", default: {} },
      text: { type: "text", label: "Text", default: "", bindable: true },
      onClick: { type: "action", label: "On click" }
    }
  },
  {
    type: "html.svg",
    category: "element",
    label: "SVG drawing",
    group: "HTML + SVG",
    description: "An inline <svg> you edit shape by shape: paths, circles, gradients, filters.",
    acceptsChildren: true,
    platforms: WEB,
    props: {
      tag: { type: "string", label: "Tag", default: "svg" },
      attrs: { type: "object", label: "Attributes", default: { viewBox: "0 0 120 120", width: "120", height: "120", fill: "none" } },
      text: { type: "text", label: "Text", default: "" }
    }
  }
];
V09B_DEFS.push({
  type: "layout.repeat",
  category: "layout",
  label: "Repeater",
  group: "Data",
  description: "Repeats its layers for every item of a list variable: to-dos, cart lines, tags, steps.",
  acceptsChildren: true,
  platforms: { web: "native", "react-native": "native", swift: "native", kotlin: "native" },
  props: {
    source: { type: "binding", label: "List", bindable: true },
    limit: { type: "number", label: "Show at most (0 = all)", default: 0 },
    emptyText: { type: "string", label: "When the list is empty", default: "Nothing here yet." }
  },
  defaultStyle: { direction: "column", gap: "space.3" }
});
V09B_DEFS.push({
  type: "code.component",
  category: "element",
  label: "Code component",
  group: "Code",
  description: "Your own React component, written in code.",
  acceptsChildren: false,
  hidden: true,
  platforms: { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" },
  props: { component: { type: "string", label: "Component", required: true }, values: { type: "object", label: "Props", default: {} } }
});

// packages/core/src/registry.ts
var ALL_NATIVE = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
var action = (label = "On click") => ({ type: "action", label });
var DEFS = [
  // ---------- Components ----------
  {
    type: "component.instance",
    category: "component",
    label: "Component",
    group: "Components",
    description: "An instance of a reusable component.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    hidden: true,
    props: {
      component: { type: "component", label: "Component", required: true },
      variant: { type: "string", label: "Variant", default: "" },
      values: { type: "object", label: "Values", default: {} },
      active: { type: "boolean", label: "Active", default: false },
      disabled: { type: "boolean", label: "Disabled", default: false },
      events: { type: "object", label: "Events", default: {} }
    }
  },
  {
    type: "component.slot",
    category: "component",
    label: "Slot",
    group: "Components",
    description: "Layers this instance puts into one of the component's slots.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
    hidden: true,
    props: { slot: { type: "string", label: "Slot", required: true } }
  },
  // ---------- Elements ----------
  {
    type: "element.text",
    category: "element",
    label: "Text",
    group: "Basic",
    description: "Paragraph or inline text.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { text: { type: "text", label: "Text", default: "Your text here", required: true, bindable: true }, size: { type: "enum", label: "Size", options: ["xs", "sm", "md", "lg", "xl"], default: "md" }, tone: { type: "enum", label: "Tone", options: ["default", "muted", "primary", "accent"], default: "default" } }
  },
  {
    type: "element.heading",
    category: "element",
    label: "Heading",
    group: "Basic",
    description: "Section or page heading.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { text: { type: "string", label: "Text", default: "Heading", required: true, bindable: true }, level: { type: "enum", label: "Level", options: ["1", "2", "3", "4"], default: "2" } }
  },
  {
    type: "element.image",
    category: "element",
    label: "Image",
    group: "Media",
    description: "Responsive image.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { src: { type: "image", label: "Source", default: `${STARTER_BASE}/studio.webp`, required: true, bindable: true }, alt: { type: "string", label: "Alt text", default: "" }, fit: { type: "enum", label: "Fit", options: ["cover", "contain"], default: "cover" }, height: { type: "number", label: "Height (px)", default: 240 } }
  },
  {
    type: "element.button",
    category: "element",
    label: "Button",
    group: "Basic",
    description: "Clickable button that runs an action.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { label: { type: "string", label: "Label", default: "Click me", required: true, bindable: true }, variant: { type: "enum", label: "Variant", options: ["primary", "secondary", "outline", "ghost"], default: "primary" }, size: { type: "enum", label: "Size", options: ["sm", "md", "lg"], default: "md" }, onClick: action() }
  },
  {
    type: "element.link",
    category: "element",
    label: "Link",
    group: "Basic",
    description: "Text link to a page or URL.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { label: { type: "string", label: "Label", default: "Learn more", required: true }, to: { type: "route", label: "Page", default: "/" }, href: { type: "url", label: "External URL" } }
  },
  {
    type: "element.input",
    category: "element",
    label: "Input",
    group: "Forms",
    description: "Single-line text field.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { name: { type: "string", label: "Field name", default: "field", required: true }, label: { type: "string", label: "Label", default: "Label" }, placeholder: { type: "string", label: "Placeholder", default: "" }, inputType: { type: "enum", label: "Type", options: INPUT_TYPES, optionLabels: { "datetime-local": "Date + time", tel: "Phone", url: "Link" }, default: "text" }, required: { type: "boolean", label: "Required", default: false }, ...INPUT_EXTRA }
  },
  {
    type: "element.textarea",
    category: "element",
    label: "Text area",
    group: "Forms",
    description: "Multi-line text field.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { name: { type: "string", label: "Field name", default: "message", required: true }, label: { type: "string", label: "Label", default: "Message" }, placeholder: { type: "string", label: "Placeholder", default: "" }, rows: { type: "number", label: "Rows", default: 4 }, required: { type: "boolean", label: "Required", default: false }, ...INPUT_EXTRA }
  },
  { type: "element.divider", category: "element", label: "Divider", group: "Basic", description: "Horizontal rule.", acceptsChildren: false, platforms: ALL_NATIVE, props: {} },
  {
    type: "element.spacer",
    category: "element",
    label: "Spacer",
    group: "Basic",
    description: "Empty vertical space.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { size: { type: "number", label: "Size (px)", default: 32 } }
  },
  {
    type: "element.badge",
    category: "element",
    label: "Badge",
    group: "Basic",
    description: "Small label pill.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { text: { type: "string", label: "Text", default: "New", required: true, bindable: true } }
  },
  {
    type: "element.video",
    category: "element",
    label: "Video",
    group: "Media",
    description: "Embedded video file.",
    acceptsChildren: false,
    platforms: { web: "native", "react-native": "native", swift: "native", kotlin: "native" },
    props: { src: { type: "url", label: "Video URL", required: true, default: "" }, poster: { type: "image", label: "Poster" }, controls: { type: "boolean", label: "Show controls", default: true } }
  },
  // ---------- Layouts ----------
  {
    type: "layout.section",
    category: "layout",
    label: "Section",
    group: "Layout",
    description: "Full-width band with centered content.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
    props: { anchor: { type: "string", label: "Anchor id" } },
    defaultStyle: { paddingY: "space.8", paddingX: "space.5" }
  },
  {
    type: "layout.container",
    category: "layout",
    label: "Container",
    group: "Layout",
    description: "Max-width wrapper.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
    props: {},
    defaultStyle: { maxWidth: 1120, width: "100%" }
  },
  {
    type: "layout.stack",
    category: "layout",
    label: "Stack",
    group: "Layout",
    description: "Vertical or horizontal flex stack.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
    props: { to: { type: "route", label: "Link to page" } },
    defaultStyle: { direction: "column", gap: "space.4" }
  },
  {
    type: "layout.grid",
    category: "layout",
    label: "Grid",
    group: "Layout",
    description: "Responsive column grid.",
    acceptsChildren: true,
    platforms: { web: "native", "react-native": "fallback", swift: "native", kotlin: "native" },
    props: {},
    defaultStyle: { columns: 3, gap: "space.5" }
  },
  {
    type: "layout.card",
    category: "layout",
    label: "Card",
    group: "Layout",
    description: "Surface with padding, radius and shadow.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
    props: { to: { type: "route", label: "Link to page" } },
    defaultStyle: { padding: "space.5", radius: "radius.lg", background: "color.surface", shadow: "shadow.sm", direction: "column", gap: "space.3" }
  },
  {
    type: "layout.collectionList",
    category: "layout",
    label: "Collection list",
    group: "CMS",
    description: "Repeats its content for every item in a collection.",
    acceptsChildren: true,
    platforms: ALL_NATIVE,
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
      searchPlaceholder: { type: "string", label: "Search placeholder", default: "Search\u2026", dependsOn: "search" },
      emptyText: { type: "string", label: "Empty message", default: "Nothing here yet." }
    },
    defaultStyle: { columns: 3, gap: "space.5" }
  },
  // ---------- Blocks ----------
  {
    type: "block.navbar",
    category: "block",
    label: "Navbar",
    group: "Navigation",
    description: "Top bar with brand, links and optional cart.",
    acceptsChildren: false,
    platforms: { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" },
    props: { brand: { type: "string", label: "Brand", default: "Brand", required: true }, links: { type: "list", label: "Links", default: [], item: { label: { type: "string", label: "Label" }, to: { type: "route", label: "Page" } } }, showCart: { type: "boolean", label: "Show cart", default: false }, cartTo: { type: "route", label: "Cart page", default: "/cart", dependsOn: "showCart" }, cartCount: { type: "number", label: "Cart count", default: 0, bindable: true, dependsOn: "showCart" }, phoneMenu: { type: "boolean", label: "Menu button on phones", default: false }, ...NAVBAR_ACCOUNT_PROPS }
  },
  {
    type: "block.hero",
    category: "block",
    label: "Hero",
    group: "Headers",
    description: "Big headline, subtext, CTA and image.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { eyebrow: { type: "string", label: "Eyebrow" }, title: { type: "string", label: "Title", default: "Build something great", required: true }, subtitle: { type: "text", label: "Subtitle", default: "" }, ctaLabel: { type: "string", label: "Button label", default: "Get started" }, ctaAction: action("Button action"), image: { type: "image", label: "Image" }, align: { type: "enum", label: "Layout", options: ["split", "center"], default: "split" } }
  },
  {
    type: "block.features",
    category: "block",
    label: "Feature grid",
    group: "Content",
    description: "Grid of icon/title/text features.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Features" }, items: { type: "list", label: "Features", default: [], item: { icon: { type: "string", label: "Emoji/icon" }, title: { type: "string", label: "Title" }, text: { type: "text", label: "Text" } } }, columns: { type: "number", label: "Columns", default: 3 } }
  },
  {
    type: "block.productGrid",
    category: "block",
    label: "Product grid",
    group: "Commerce",
    description: "Products from a collection with add-to-cart.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Products" }, items: { type: "binding", label: "Products", required: true, bindable: true }, currency: { type: "string", label: "Currency symbol", default: "$" }, onAdd: action("Add to cart") }
  },
  {
    type: "block.cart",
    category: "block",
    label: "Cart",
    group: "Commerce",
    description: "Cart line items, total and checkout.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Your cart" }, items: { type: "binding", label: "Cart items", required: true, bindable: true }, currency: { type: "string", label: "Currency symbol", default: "$" }, emptyText: { type: "string", label: "Empty text", default: "Your cart is empty." }, onCheckout: action("Checkout"), onClear: action("Clear cart") }
  },
  {
    type: "block.buyBox",
    category: "block",
    label: "Buy box",
    group: "Commerce",
    description: "A store product's options, live price + stock, quantity and Add to cart. Bind it to item.id on a product page.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { product: { type: "string", label: "Product", default: "", bindable: true }, showQty: { type: "boolean", label: "Quantity picker", default: true }, label: { type: "string", label: "Button", default: "Add to cart" }, onAdded: action("After adding") }
  },
  {
    type: "block.pricing",
    category: "block",
    label: "Pricing table",
    group: "Commerce",
    description: "Plan cards with features and CTA.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Pricing" }, plans: { type: "list", label: "Plans", default: [], item: { name: { type: "string", label: "Name" }, price: { type: "string", label: "Price" }, period: { type: "string", label: "Period" }, features: { type: "text", label: "Features (one per line)" }, highlighted: { type: "boolean", label: "Highlight" } } }, onSelect: action("Plan button") }
  },
  {
    type: "block.testimonials",
    category: "block",
    label: "Testimonials",
    group: "Social proof",
    description: "Customer quotes.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "What people say" }, items: { type: "list", label: "Quotes", default: [], item: { quote: { type: "text", label: "Quote" }, name: { type: "string", label: "Name" }, role: { type: "string", label: "Role" } } } }
  },
  {
    type: "block.faq",
    category: "block",
    label: "FAQ",
    group: "Content",
    description: "Expandable questions.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "FAQ" }, items: { type: "list", label: "Questions", default: [], item: { q: { type: "string", label: "Question" }, a: { type: "text", label: "Answer" } } } }
  },
  {
    type: "block.cta",
    category: "block",
    label: "Call to action",
    group: "Content",
    description: "Colored band with headline and button.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Ready?", required: true }, text: { type: "text", label: "Text" }, buttonLabel: { type: "string", label: "Button", default: "Let's go" }, onClick: action() }
  },
  {
    type: "block.contactForm",
    category: "block",
    label: "Contact form",
    group: "Forms",
    description: "Name, email, message + submit.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { title: { type: "string", label: "Title", default: "Contact us" }, submitLabel: { type: "string", label: "Submit label", default: "Send" }, successText: { type: "string", label: "Success message", default: "Thanks! We'll be in touch." }, onSubmit: action("On submit") }
  },
  {
    type: "block.footer",
    category: "block",
    label: "Footer",
    group: "Navigation",
    description: "Brand, links and copyright.",
    acceptsChildren: false,
    platforms: ALL_NATIVE,
    props: { brand: { type: "string", label: "Brand", default: "Brand" }, text: { type: "string", label: "Text", default: "" }, links: { type: "list", label: "Links", default: [], item: { label: { type: "string", label: "Label" }, to: { type: "route", label: "Page" } } } }
  }
];
var Registry = class {
  defs = /* @__PURE__ */ new Map();
  constructor(defs = []) {
    for (const d of defs) this.register(d);
  }
  register(def) {
    if (this.defs.has(def.type)) throw new Error(`Block type already registered: ${def.type}`);
    if (!/^(element|layout|block|component|html|code)\.[a-zA-Z][a-zA-Z0-9]*$/.test(def.type)) throw new Error(`Invalid block type id: ${def.type}`);
    this.defs.set(def.type, def);
  }
  get(type) {
    return this.defs.get(type);
  }
  has(type) {
    return this.defs.has(type);
  }
  all() {
    return [...this.defs.values()];
  }
  byCategory(c) {
    return this.all().filter((d) => d.category === c);
  }
  defaultsFor(type) {
    const def = this.get(type);
    if (!def) throw new Error(`Unknown block type: ${type}`);
    const out2 = {};
    for (const [k, spec] of Object.entries(def.props)) if (spec.default !== void 0) out2[k] = structuredClone(spec.default);
    return out2;
  }
};
var withFormEmails = (d) => d.type === "layout.form" ? { ...d, props: { ...d.props, ...FORM_EMAIL_PROPS } } : d;
var withImageV08 = (d) => d.type === "element.image" ? { ...d, props: { ...d.props, ...IMAGE_V08_PROPS } } : d;
var coreRegistry = new Registry([...DEFS.map(withImageV08), ...DEFS_V06, ...V07_DEFS.map(withFormEmails), ...V07B_DEFS, ...V08_DEFS, ...V08B_DEFS, ...V09A_DEFS, ...V09B_DEFS]);

// packages/core/src/walk.ts
function* walkNode(node, pageId, path, parent = null, index = 0) {
  yield { node, parent, pageId, path, index };
  for (const [i, c] of (node.children ?? []).entries()) yield* walkNode(c, pageId, `${path}.children[${i}]`, node, i);
}
function* walkProject(p2) {
  for (const [i, page] of p2.pages.entries()) yield* walkNode(page.root, page.id, `pages[${i}].root`);
  for (const [i, c] of (p2.components ?? []).entries()) yield* walkNode(c.root, `cmp:${c.id}`, `components[${i}].root`);
}
var counter = 0;
function newId(prefix = "n") {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// packages/core/src/types.ts
var SCHEMA_VERSION = "0.1";
var BREAKPOINT_MAX = { tablet: 1023, phone: 599 };

// packages/core/src/cms.ts
function rowsOf(c) {
  return (c?.seed ?? []).map((r, i) => ({ ...r, id: String(r.id ?? `${c.id}_${i + 1}`) }));
}
var routeParams = (route) => route.split("/").filter((s4) => s4.startsWith(":")).map((s4) => s4.slice(1));
var isParamRoute = (route) => route.includes("/:");
function itemContexts(p2) {
  const out2 = /* @__PURE__ */ new Map();
  const visit = (n, ctx) => {
    out2.set(n.id, ctx);
    const src = n.type === "layout.repeat" ? n.bind?.source ?? "" : "";
    const inner = n.type === "layout.collectionList" ? n.props.collection : n.type === "layout.repeat" ? src.startsWith("state.") ? `repeat:${src.slice(6)}` : src.startsWith("data.") ? src.slice(5) : ctx : ctx;
    for (const c of n.children ?? []) visit(c, inner);
  };
  for (const pg of p2.pages) visit(pg.root, pg.collection);
  for (const c of p2.components ?? []) for (const v of walkNode(c.root, `cmp:${c.id}`, "")) out2.set(v.node.id, void 0);
  return out2;
}

// packages/core/src/v08b.ts
function parseAreas(text2) {
  return String(text2 ?? "").split(/\n|\//).map((r) => r.trim().replace(/["']/g, "")).filter(Boolean).map((r) => r.split(/\s+/));
}
var areaNames = (text2) => [...new Set(parseAreas(text2).flat().filter((x) => x !== "."))];
function gridAreaProblem(text2) {
  const rows = parseAreas(text2);
  if (!rows.length) return null;
  if (rows.some((r) => r.length !== rows[0].length)) return "Every row of the grid areas needs the same number of cells";
  for (const r of rows) for (const c of r) if (c !== "." && !/^[A-Za-z_][\w-]*$/.test(c)) return `"${c}" isn't a valid area name (letters, numbers, - and _)`;
  for (const name of areaNames(text2)) {
    const cells = [];
    rows.forEach((r, y) => r.forEach((c, x) => {
      if (c === name) cells.push([x, y]);
    }));
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    if (w * h !== cells.length) return `Area "${name}" must be a rectangle`;
  }
  return null;
}
var FLUID_RE = /^fluid\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*)?\)$/;
function parseFluid(v) {
  const m = typeof v === "string" ? FLUID_RE.exec(v.trim()) : null;
  if (!m) return null;
  return { min: Number(m[1]), max: Number(m[2]), ...m[3] !== void 0 ? { from: Number(m[3]), to: Number(m[4]) } : {} };
}
var AXIS_LABEL = { wght: "Weight", wdth: "Width", slnt: "Slant", opsz: "Optical size", ital: "Italic", GRAD: "Grade", SOFT: "Softness", WONK: "Wonky", CASL: "Casual", MONO: "Monospace", CRSV: "Cursive", YTLC: "Lowercase height" };
var ax = (tag, min, max, def, step) => ({ tag, label: AXIS_LABEL[tag] ?? tag, min, max, default: def, ...step ? { step } : {} });
var W = (min, max) => [ax("wght", min, max, 400)];
var VARIABLE_FONTS = {
  "Inter": [ax("opsz", 14, 32, 14), ax("wght", 100, 900, 400)],
  "Roboto": [ax("wdth", 75, 100, 100), ax("wght", 100, 900, 400)],
  "Roboto Flex": [ax("opsz", 8, 144, 14), ax("slnt", -10, 0, 0), ax("wdth", 25, 151, 100), ax("wght", 100, 1e3, 400), ax("GRAD", -200, 150, 0)],
  "Open Sans": [ax("wdth", 75, 100, 100), ax("wght", 300, 800, 400)],
  "Noto Sans": [ax("wdth", 62.5, 100, 100), ax("wght", 100, 900, 400)],
  "Nunito Sans": [ax("opsz", 6, 12, 12), ax("wdth", 75, 125, 100), ax("wght", 200, 1e3, 400), ax("YTLC", 440, 540, 500)],
  "DM Sans": [ax("opsz", 9, 40, 14), ax("wght", 100, 1e3, 400)],
  "Archivo": [ax("wdth", 62, 125, 100), ax("wght", 100, 900, 400)],
  "Bricolage Grotesque": [ax("opsz", 12, 96, 14), ax("wdth", 75, 100, 100), ax("wght", 200, 800, 400)],
  "Fredoka": [ax("wdth", 75, 125, 100), ax("wght", 300, 700, 400)],
  "Instrument Sans": [ax("wdth", 75, 100, 100), ax("wght", 400, 700, 400)],
  "Cabin": [ax("wdth", 75, 100, 100), ax("wght", 400, 700, 400)],
  "Cairo": [ax("slnt", -11, 11, 0), ax("wght", 200, 1e3, 400)],
  "Fraunces": [ax("opsz", 9, 144, 14), ax("wght", 100, 900, 400), ax("SOFT", 0, 100, 0), ax("WONK", 0, 1, 0, 1)],
  "Recursive": [ax("slnt", -15, 0, 0), ax("wght", 300, 1e3, 400), ax("CASL", 0, 1, 0, 0.01), ax("CRSV", 0, 1, 0.5, 0.5), ax("MONO", 0, 1, 0, 0.01)],
  "Montserrat": W(100, 900),
  "Raleway": W(100, 900),
  "Work Sans": W(100, 900),
  "Manrope": W(200, 800),
  "Rubik": W(300, 900),
  "Outfit": W(100, 900),
  "Plus Jakarta Sans": W(200, 800),
  "Sora": W(100, 800),
  "Urbanist": W(100, 900),
  "Lexend": W(100, 900),
  "Figtree": W(300, 900),
  "Onest": W(100, 900),
  "Albert Sans": W(100, 900),
  "Red Hat Display": W(300, 900),
  "Libre Franklin": W(100, 900),
  "Chivo": W(100, 900),
  "Exo 2": W(100, 900),
  "Karla": W(200, 800),
  "Source Sans 3": W(200, 900),
  "Mulish": W(200, 1e3),
  "Nunito": W(200, 1e3),
  "Heebo": W(100, 900),
  "Epilogue": W(100, 900),
  "Public Sans": W(100, 900),
  "Hanken Grotesk": W(100, 900),
  "Schibsted Grotesk": W(400, 900),
  "Space Grotesk": W(300, 700),
  "Josefin Sans": W(100, 700),
  "Quicksand": W(300, 700),
  "Comfortaa": W(300, 700),
  "Oswald": W(200, 700),
  "Playfair Display": W(400, 900),
  "Lora": W(400, 700)
};
var localesOf = (p2) => p2.i18n?.locales ?? [];
var isMultilingual = (p2) => (p2.i18n?.locales.length ?? 0) > 1;
var NOT_TEXT = /* @__PURE__ */ new Set([
  "name",
  "slot",
  "variant",
  "icon",
  "currency",
  "filterValue",
  "anchor",
  "sortBy",
  "sortDir",
  "filterField",
  "filterOp",
  "provider",
  "modal",
  "target",
  "route",
  "href",
  "to",
  "src",
  "url",
  "code",
  "svg",
  "collection",
  "field",
  "component",
  "size",
  "tone",
  "level",
  "mode",
  "fit",
  "align",
  "layout",
  "kind",
  "type",
  "format",
  "accept",
  "action"
]);
function nodeEntries(n, where, registry, out2, pageId) {
  const def = registry.get(n.type);
  for (const [prop, spec] of Object.entries(def?.props ?? {})) {
    if (NOT_TEXT.has(prop) || n.bind?.[prop]) continue;
    const v = n.props[prop];
    if ((spec.type === "string" || spec.type === "text") && typeof v === "string" && v.trim()) out2.push({ key: `${n.id}.${prop}`, text: v, where, nodeId: n.id, pageId });
    if (spec.type === "list" && Array.isArray(v)) v.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      for (const [k, iv] of Object.entries(item)) {
        const ispec = spec.item?.[k];
        if (NOT_TEXT.has(k) || typeof iv !== "string" || !iv.trim() || ispec && ispec.type !== "string" && ispec.type !== "text") continue;
        out2.push({ key: `${n.id}.${prop}.${i}.${k}`, text: iv, where, nodeId: n.id, pageId });
      }
    });
  }
  if (n.type === "component.instance") {
    for (const [k, v] of Object.entries(n.props.values ?? {})) if (typeof v === "string" && v.trim() && !n.bind?.[`values.${k}`] && !/^(https?:|\/|asset:|#|color\.)/.test(v)) out2.push({ key: `${n.id}.values.${k}`, text: v, where, nodeId: n.id, pageId });
  }
  for (const c of n.children ?? []) nodeEntries(c, where, registry, out2, pageId);
}
function translatableEntries(p2, registry = coreRegistry) {
  const out2 = [];
  for (const pg of p2.pages) {
    if (pg.meta?.title) out2.push({ key: `page.${pg.id}.title`, text: pg.meta.title, where: `${pg.name}: SEO`, pageId: pg.id });
    if (pg.meta?.description) out2.push({ key: `page.${pg.id}.description`, text: pg.meta.description, where: `${pg.name}: SEO`, pageId: pg.id });
    nodeEntries(pg.root, pg.name, registry, out2, pg.id);
  }
  for (const c of p2.components ?? []) nodeEntries(c.root, `Component: ${c.name}`, registry, out2);
  if (p2.site?.description) out2.push({ key: "site.description", text: p2.site.description, where: "Site settings" });
  return out2;
}
function missingTranslations(p2, locale) {
  const have = p2.i18n?.strings[locale] ?? {};
  return translatableEntries(p2).filter((e) => !have[e.key]?.trim());
}
function v08bIssues(p2) {
  const out2 = [];
  const err = (path, message) => out2.push({ level: "error", path, message });
  const warn = (path, message) => out2.push({ level: "warning", path, message });
  for (const [i, c] of p2.data.collections.entries()) for (const [j, f2] of c.fields.entries()) {
    const at = `data.collections[${i}].fields[${j}]`;
    if ((f2.type === "reference" || f2.type === "multiReference") && !p2.data.collections.some((x) => x.id === f2.collection)) err(at, `${c.name} \u2192 ${f2.label} points at a collection that doesn't exist`);
    if (f2.type === "option" && !f2.options?.length) err(at, `${c.name} \u2192 ${f2.label} needs at least one option`);
    if (f2.type === "slug" && f2.from && !c.fields.some((x) => x.key === f2.from)) warn(at, `${c.name} \u2192 ${f2.label} is made from a field that was removed`);
    if (f2.type === "slug") {
      const seen = /* @__PURE__ */ new Set();
      for (const r of rowsOf(c)) {
        const v = String(r[f2.key] ?? "");
        if (v && seen.has(v)) {
          err(at, `Two ${c.name} items share the slug "${v}"`);
          break;
        }
        seen.add(v);
      }
    }
  }
  if (p2.i18n) {
    const codes = /* @__PURE__ */ new Set();
    for (const [i, l] of p2.i18n.locales.entries()) {
      if (codes.has(l.code)) err(`i18n.locales[${i}]`, `${l.name} is listed twice`);
      codes.add(l.code);
    }
    if (isMultilingual(p2)) for (const l of p2.i18n.locales.slice(1)) {
      const miss = missingTranslations(p2, l.code).length;
      if (miss) warn(`i18n.strings.${l.code}`, `${miss} text${miss === 1 ? "" : "s"} not translated to ${l.name} yet (they show in ${localesOf(p2)[0].name})`);
    }
  }
  const defs = new Map((p2.components ?? []).map((c) => [c.id, c]));
  const scan = (n, where) => {
    if (n.type === "component.instance") {
      const def = defs.get(String(n.props.component));
      for (const [k, a] of Object.entries(n.props.events ?? {})) {
        if (def && !(def.events ?? []).some((e) => e.key === k)) warn(where, `${def.name} no longer has a "${k}" event`);
        if (!p2.logic.actions.some((x) => x.id === a)) err(where, `An event runs an action that was deleted`);
      }
    }
    n.children?.forEach((c) => scan(c, where));
  };
  p2.pages.forEach((pg, i) => scan(pg.root, `pages[${i}]`));
  return out2;
}

// packages/core/src/breakpoints.ts
var BUILTIN_BREAKPOINTS = [
  { id: "tablet", name: "Tablet", width: BREAKPOINT_MAX.tablet, kind: "max" },
  { id: "phone", name: "Phone", width: BREAKPOINT_MAX.phone, kind: "max" }
];
var DEVICE_LIMITS = {
  phone: { minW: 320, maxW: BREAKPOINT_MAX.phone, minH: 480, maxH: 1400 },
  tablet: { minW: BREAKPOINT_MAX.phone + 1, maxW: BREAKPOINT_MAX.tablet, minH: 600, maxH: 1600 },
  desktop: { minW: BREAKPOINT_MAX.tablet + 1, maxW: 3840, minH: 560, maxH: 2400 }
};
function breakpointList(p2) {
  const all = [...BUILTIN_BREAKPOINTS, ...p2?.breakpoints ?? []];
  return [
    ...all.filter((b) => b.kind === "max").sort((a, b) => b.width - a.width),
    ...all.filter((b) => b.kind === "min").sort((a, b) => a.width - b.width)
  ];
}

// packages/core/src/ops.ts
function createNode(type, overrides = {}, registry = coreRegistry) {
  const def = registry.get(type);
  if (!def) throw new Error(`Unknown block type: ${type}`);
  const { id, props, style, bind, children, ...rest } = overrides;
  return {
    ...rest,
    id: id ?? newId(type.split(".")[1]),
    type,
    props: { ...registry.defaultsFor(type), ...props ?? {} },
    ...def.defaultStyle || style ? { style: { ...def.defaultStyle, ...style } } : {},
    ...bind ? { bind } : {},
    ...def.acceptsChildren ? { children: children ?? [] } : {}
  };
}

// packages/core/src/theme.ts
var DEFAULT_THEME = {
  id: "theme_clean",
  name: "Clean",
  colors: {
    primary: "#3D5A80",
    onPrimary: "#FFFFFF",
    secondary: "#98C1D9",
    background: "#FAFAF7",
    surface: "#FFFFFF",
    text: "#1F2933",
    muted: "#6B7280",
    border: "#E5E7EB",
    accent: "#EE6C4D"
  },
  typography: {
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    headingFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    scale: { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, xxl: 40, display: 56 }
  },
  spacing: [0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128],
  radius: { none: 0, sm: 4, md: 8, lg: 16, full: 9999 },
  shadows: {
    none: "none",
    sm: "0 1px 2px rgba(0,0,0,0.06)",
    md: "0 4px 12px rgba(0,0,0,0.08)",
    lg: "0 12px 32px rgba(0,0,0,0.12)"
  }
};
var TOKEN_RE = /^(color|space|radius|font|shadow)\.([A-Za-z0-9]+)$/;
function parseToken(v) {
  if (typeof v !== "string") return null;
  const m = TOKEN_RE.exec(v);
  return m ? { kind: m[1], name: m[2] } : null;
}
function resolveToken(theme, v) {
  const t2 = parseToken(v);
  if (!t2) return v;
  switch (t2.kind) {
    case "color":
      return theme.colors[t2.name] ?? theme.swatches?.find((x) => x.id === t2.name)?.value;
    case "space":
      return theme.spacing[Number(t2.name)];
    case "radius":
      return theme.radius[t2.name];
    case "font":
      return theme.typography.scale[t2.name];
    case "shadow":
      return theme.shadows[t2.name];
  }
}
function tokenExists(theme, v) {
  const t2 = parseToken(v);
  if (!t2) return true;
  return resolveToken(theme, v) !== void 0;
}

// packages/core/src/project.ts
function createProject(name, language = DEFAULT_LANGUAGE) {
  return {
    id: newId("prj"),
    name,
    schemaVersion: SCHEMA_VERSION,
    targets: { language, framework: language === "typescript" ? "react" : void 0, mobile: language === "react-native" ? "react-native" : null },
    theme: structuredClone(DEFAULT_THEME),
    pages: [{ id: newId("pg"), name: "Home", route: "/", root: createNode("layout.stack", { style: { gap: 0 } }), meta: { title: name } }],
    data: { collections: [] },
    logic: { state: [], actions: [] },
    integrations: [],
    customCode: [],
    version: 1
  };
}

// packages/core/src/icon-data.ts
var ICON_PATHS = {
  "arrow-right": "<path d='M5 12h14'/><path d='m12 5 7 7-7 7'/>",
  "arrow-left": "<path d='m12 19-7-7 7-7'/><path d='M19 12H5'/>",
  "arrow-up": "<path d='m5 12 7-7 7 7'/><path d='M12 19V5'/>",
  "arrow-down": "<path d='M12 5v14'/><path d='m19 12-7 7-7-7'/>",
  "arrow-up-right": "<path d='M7 7h10v10'/><path d='M7 17 17 7'/>",
  "arrow-down-right": "<path d='m7 7 10 10'/><path d='M17 7v10H7'/>",
  "chevron-right": "<path d='m9 18 6-6-6-6'/>",
  "chevron-left": "<path d='m15 18-6-6 6-6'/>",
  "chevron-up": "<path d='m18 15-6-6-6 6'/>",
  "chevron-down": "<path d='m6 9 6 6 6-6'/>",
  "chevrons-right": "<path d='m6 17 5-5-5-5'/><path d='m13 17 5-5-5-5'/>",
  "move-right": "<path d='M18 8L22 12L18 16'/><path d='M2 12H22'/>",
  "corner-down-right": "<path d='m15 10 5 5-5 5'/><path d='M4 4v7a4 4 0 0 0 4 4h12'/>",
  "external-link": "<path d='M15 3h6v6'/><path d='M10 14 21 3'/><path d='M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'/>",
  "refresh-cw": "<path d='M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8'/><path d='M21 3v5h-5'/><path d='M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16'/><path d='M8 16H3v5'/>",
  "rotate-ccw": "<path d='M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'/><path d='M3 3v5h5'/>",
  "repeat": "<path d='m17 2 4 4-4 4'/><path d='M3 11v-1a4 4 0 0 1 4-4h14'/><path d='m7 22-4-4 4-4'/><path d='M21 13v1a4 4 0 0 1-4 4H3'/>",
  "shuffle": "<path d='m18 14 4 4-4 4'/><path d='m18 2 4 4-4 4'/><path d='M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22'/><path d='M2 6h1.972a4 4 0 0 1 3.6 2.2'/><path d='M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45'/>",
  "undo-2": "<path d='M9 14 4 9l5-5'/><path d='M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'/>",
  "redo-2": "<path d='m15 14 5-5-5-5'/><path d='M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13'/>",
  "menu": "<path d='M4 5h16'/><path d='M4 12h16'/><path d='M4 19h16'/>",
  "x": "<path d='M18 6 6 18'/><path d='m6 6 12 12'/>",
  "plus": "<path d='M5 12h14'/><path d='M12 5v14'/>",
  "minus": "<path d='M5 12h14'/>",
  "check": "<path d='M20 6 9 17l-5-5'/>",
  "circle-check": "<circle cx='12' cy='12' r='10'/><path d='m9 12 2 2 4-4'/>",
  "circle-x": "<circle cx='12' cy='12' r='10'/><path d='m15 9-6 6'/><path d='m9 9 6 6'/>",
  "circle-plus": "<circle cx='12' cy='12' r='10'/><path d='M8 12h8'/><path d='M12 8v8'/>",
  "info": "<circle cx='12' cy='12' r='10'/><path d='M12 16v-4'/><path d='M12 8h.01'/>",
  "circle-help": "<circle cx='12' cy='12' r='10'/><path d='M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3'/><path d='M12 17h.01'/>",
  "triangle-alert": "<path d='m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'/><path d='M12 9v4'/><path d='M12 17h.01'/>",
  "circle-alert": "<circle cx='12' cy='12' r='10'/><line x1='12' x2='12' y1='8' y2='12'/><line x1='12' x2='12.01' y1='16' y2='16'/>",
  "search": "<path d='m21 21-4.34-4.34'/><circle cx='11' cy='11' r='8'/>",
  "filter": "<path d='M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z'/>",
  "sliders-horizontal": "<path d='M10 5H3'/><path d='M12 19H3'/><path d='M14 3v4'/><path d='M16 17v4'/><path d='M21 12h-9'/><path d='M21 19h-5'/><path d='M21 5h-7'/><path d='M8 10v4'/><path d='M8 12H3'/>",
  "settings": "<path d='M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915'/><circle cx='12' cy='12' r='3'/>",
  "ellipsis": "<circle cx='12' cy='12' r='1'/><circle cx='19' cy='12' r='1'/><circle cx='5' cy='12' r='1'/>",
  "ellipsis-vertical": "<circle cx='12' cy='12' r='1'/><circle cx='12' cy='5' r='1'/><circle cx='12' cy='19' r='1'/>",
  "grid-3x3": "<rect width='18' height='18' x='3' y='3' rx='2'/><path d='M3 9h18'/><path d='M3 15h18'/><path d='M9 3v18'/><path d='M15 3v18'/>",
  "list": "<path d='M3 5h.01'/><path d='M3 12h.01'/><path d='M3 19h.01'/><path d='M8 5h13'/><path d='M8 12h13'/><path d='M8 19h13'/>",
  "layout-grid": "<rect width='7' height='7' x='3' y='3' rx='1'/><rect width='7' height='7' x='14' y='3' rx='1'/><rect width='7' height='7' x='14' y='14' rx='1'/><rect width='7' height='7' x='3' y='14' rx='1'/>",
  "layout-dashboard": "<rect width='7' height='9' x='3' y='3' rx='1'/><rect width='7' height='5' x='14' y='3' rx='1'/><rect width='7' height='9' x='14' y='12' rx='1'/><rect width='7' height='5' x='3' y='16' rx='1'/>",
  "maximize": "<path d='M8 3H5a2 2 0 0 0-2 2v3'/><path d='M21 8V5a2 2 0 0 0-2-2h-3'/><path d='M3 16v3a2 2 0 0 0 2 2h3'/><path d='M16 21h3a2 2 0 0 0 2-2v-3'/>",
  "minimize": "<path d='M8 3v3a2 2 0 0 1-2 2H3'/><path d='M21 8h-3a2 2 0 0 1-2-2V3'/><path d='M3 16h3a2 2 0 0 1 2 2v3'/><path d='M16 21v-3a2 2 0 0 1 2-2h3'/>",
  "eye": "<path d='M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0'/><circle cx='12' cy='12' r='3'/>",
  "eye-off": "<path d='M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49'/><path d='M14.084 14.158a3 3 0 0 1-4.242-4.242'/><path d='M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143'/><path d='m2 2 20 20'/>",
  "lock": "<rect width='18' height='11' x='3' y='11' rx='2' ry='2'/><path d='M7 11V7a5 5 0 0 1 10 0v4'/>",
  "lock-open": "<rect width='18' height='11' x='3' y='11' rx='2' ry='2'/><path d='M7 11V7a5 5 0 0 1 9.9-1'/>",
  "key": "<path d='m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4'/><path d='m21 2-9.6 9.6'/><circle cx='7.5' cy='15.5' r='5.5'/>",
  "shield": "<path d='M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'/>",
  "shield-check": "<path d='M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'/><path d='m9 12 2 2 4-4'/>",
  "log-in": "<path d='m10 17 5-5-5-5'/><path d='M15 12H3'/><path d='M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4'/>",
  "log-out": "<path d='m16 17 5-5-5-5'/><path d='M21 12H9'/><path d='M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'/>",
  "power": "<path d='M12 2v10'/><path d='M18.4 6.6a9 9 0 1 1-12.77.04'/>",
  "toggle-right": "<circle cx='15' cy='12' r='3'/><rect width='20' height='14' x='2' y='5' rx='7'/>",
  "bell": "<path d='M10.268 21a2 2 0 0 0 3.464 0'/><path d='M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'/>",
  "bell-ring": "<path d='M10.268 21a2 2 0 0 0 3.464 0'/><path d='M22 8c0-2.3-.8-4.3-2-6'/><path d='M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'/><path d='M4 2C2.8 3.7 2 5.7 2 8'/>",
  "bookmark": "<path d='M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z'/>",
  "flag": "<path d='M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528'/>",
  "pin": "<path d='M12 17v5'/><path d='M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'/>",
  "paperclip": "<path d='m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551'/>",
  "link": "<path d='M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'/><path d='M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'/>",
  "link-2": "<path d='M9 17H7A5 5 0 0 1 7 7h2'/><path d='M15 7h2a5 5 0 1 1 0 10h-2'/><line x1='8' x2='16' y1='12' y2='12'/>",
  "copy": "<rect width='14' height='14' x='8' y='8' rx='2' ry='2'/><path d='M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'/>",
  "clipboard": "<rect width='8' height='4' x='8' y='2' rx='1' ry='1'/><path d='M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'/>",
  "trash-2": "<path d='M10 11v6'/><path d='M14 11v6'/><path d='M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6'/><path d='M3 6h18'/><path d='M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'/>",
  "pencil": "<path d='M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'/><path d='m15 5 4 4'/>",
  "pen-tool": "<path d='M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z'/><path d='m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18'/><path d='m2.3 2.3 7.286 7.286'/><circle cx='11' cy='11' r='2'/>",
  "scissors": "<circle cx='6' cy='6' r='3'/><path d='M8.12 8.12 12 12'/><path d='M20 4 8.12 15.88'/><circle cx='6' cy='18' r='3'/><path d='M14.8 14.8 20 20'/>",
  "save": "<path d='M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z'/><path d='M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7'/><path d='M7 3v4a1 1 0 0 0 1 1h7'/>",
  "download": "<path d='M12 15V3'/><path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/><path d='m7 10 5 5 5-5'/>",
  "upload": "<path d='M12 3v12'/><path d='m17 8-5-5-5 5'/><path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/>",
  "share-2": "<circle cx='18' cy='5' r='3'/><circle cx='6' cy='12' r='3'/><circle cx='18' cy='19' r='3'/><line x1='8.59' x2='15.42' y1='13.51' y2='17.49'/><line x1='15.41' x2='8.59' y1='6.51' y2='10.49'/>",
  "send": "<path d='M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z'/><path d='m21.854 2.147-10.94 10.939'/>",
  "inbox": "<polyline points='22 12 16 12 14 15 10 15 8 12 2 12'/><path d='M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'/>",
  "archive": "<rect width='20' height='5' x='2' y='3' rx='1'/><path d='M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8'/><path d='M10 12h4'/>",
  "folder": "<path d='M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'/>",
  "folder-open": "<path d='m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2'/>",
  "file": "<path d='M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z'/><path d='M14 2v5a1 1 0 0 0 1 1h5'/>",
  "file-text": "<path d='M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z'/><path d='M14 2v5a1 1 0 0 0 1 1h5'/><path d='M10 9H8'/><path d='M16 13H8'/><path d='M16 17H8'/>",
  "files": "<path d='M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8'/><path d='M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z'/><path d='M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1'/>",
  "image": "<rect width='18' height='18' x='3' y='3' rx='2' ry='2'/><circle cx='9' cy='9' r='2'/><path d='m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'/>",
  "images": "<path d='m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16'/><path d='M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2'/><circle cx='13' cy='7' r='1' fill='currentColor'/><rect x='8' y='2' width='14' height='14' rx='2'/>",
  "camera": "<path d='M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z'/><circle cx='12' cy='13' r='3'/>",
  "video": "<path d='m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5'/><rect x='2' y='6' width='14' height='12' rx='2'/>",
  "film": "<rect width='18' height='18' x='3' y='3' rx='2'/><path d='M7 3v18'/><path d='M3 7.5h4'/><path d='M3 12h18'/><path d='M3 16.5h4'/><path d='M17 3v18'/><path d='M17 7.5h4'/><path d='M17 16.5h4'/>",
  "mic": "<path d='M12 19v3'/><path d='M19 10v2a7 7 0 0 1-14 0v-2'/><rect x='9' y='2' width='6' height='13' rx='3'/>",
  "music": "<path d='M9 18V5l12-2v13'/><circle cx='6' cy='18' r='3'/><circle cx='18' cy='16' r='3'/>",
  "headphones": "<path d='M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3'/>",
  "volume-2": "<path d='M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z'/><path d='M16 9a5 5 0 0 1 0 6'/><path d='M19.364 18.364a9 9 0 0 0 0-12.728'/>",
  "play": "<path d='M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z'/>",
  "pause": "<rect x='14' y='3' width='5' height='18' rx='1'/><rect x='5' y='3' width='5' height='18' rx='1'/>",
  "circle-play": "<path d='M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z'/><circle cx='12' cy='12' r='10'/>",
  "skip-forward": "<path d='M21 4v16'/><path d='M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z'/>",
  "skip-back": "<path d='M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z'/><path d='M3 20V4'/>",
  "radio": "<path d='M16.247 7.761a6 6 0 0 1 0 8.478'/><path d='M19.075 4.933a10 10 0 0 1 0 14.134'/><path d='M4.925 19.067a10 10 0 0 1 0-14.134'/><path d='M7.753 16.239a6 6 0 0 1 0-8.478'/><circle cx='12' cy='12' r='2'/>",
  "tv": "<path d='m17 2-5 5-5-5'/><rect width='20' height='15' x='2' y='7' rx='2'/>",
  "monitor": "<rect width='20' height='14' x='2' y='3' rx='2'/><line x1='8' x2='16' y1='21' y2='21'/><line x1='12' x2='12' y1='17' y2='21'/>",
  "smartphone": "<rect width='14' height='20' x='5' y='2' rx='2' ry='2'/><path d='M12 18h.01'/>",
  "tablet": "<rect width='16' height='20' x='4' y='2' rx='2' ry='2'/><line x1='12' x2='12.01' y1='18' y2='18'/>",
  "laptop": "<path d='M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z'/><path d='M20.054 15.987H3.946'/>",
  "watch": "<path d='M12 10v2.2l1.6 1'/><path d='m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05'/><path d='m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05'/><circle cx='12' cy='12' r='6'/>",
  "printer": "<path d='M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2'/><path d='M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6'/><rect x='6' y='14' width='12' height='8' rx='1'/>",
  "keyboard": "<path d='M10 8h.01'/><path d='M12 12h.01'/><path d='M14 8h.01'/><path d='M16 12h.01'/><path d='M18 8h.01'/><path d='M6 8h.01'/><path d='M7 16h10'/><path d='M8 12h.01'/><rect width='20' height='16' x='2' y='4' rx='2'/>",
  "mouse-pointer": "<path d='M12.586 12.586 19 19'/><path d='M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z'/>",
  "cpu": "<path d='M12 20v2'/><path d='M12 2v2'/><path d='M17 20v2'/><path d='M17 2v2'/><path d='M2 12h2'/><path d='M2 17h2'/><path d='M2 7h2'/><path d='M20 12h2'/><path d='M20 17h2'/><path d='M20 7h2'/><path d='M7 20v2'/><path d='M7 2v2'/><rect x='4' y='4' width='16' height='16' rx='2'/><rect x='8' y='8' width='8' height='8' rx='1'/>",
  "hard-drive": "<path d='M10 16h.01'/><path d='M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'/><path d='M21.946 12.013H2.054'/><path d='M6 16h.01'/>",
  "server": "<rect width='20' height='8' x='2' y='2' rx='2' ry='2'/><rect width='20' height='8' x='2' y='14' rx='2' ry='2'/><line x1='6' x2='6.01' y1='6' y2='6'/><line x1='6' x2='6.01' y1='18' y2='18'/>",
  "database": "<ellipse cx='12' cy='5' rx='9' ry='3'/><path d='M3 5V19A9 3 0 0 0 21 19V5'/><path d='M3 12A9 3 0 0 0 21 12'/>",
  "cloud": "<path d='M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z'/>",
  "cloud-upload": "<path d='M12 13v8'/><path d='M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242'/><path d='m8 17 4-4 4 4'/>",
  "cloud-download": "<path d='M12 13v8l-4-4'/><path d='m12 21 4-4'/><path d='M4.393 15.269A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.436 8.284'/>",
  "wifi": "<path d='M12 20h.01'/><path d='M2 8.82a15 15 0 0 1 20 0'/><path d='M5 12.859a10 10 0 0 1 14 0'/><path d='M8.5 16.429a5 5 0 0 1 7 0'/>",
  "bluetooth": "<path d='m7 7 10 10-5 5V2l5 5L7 17'/>",
  "battery": "<path d='M 22 14 L 22 10'/><rect x='2' y='6' width='16' height='12' rx='2'/>",
  "battery-charging": "<path d='m11 7-3 5h4l-3 5'/><path d='M14.856 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935'/><path d='M22 14v-4'/><path d='M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936'/>",
  "plug": "<path d='M12 22v-5'/><path d='M15 8V2'/><path d='M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z'/><path d='M9 8V2'/>",
  "zap": "<path d='M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z'/>",
  "sun": "<circle cx='12' cy='12' r='4'/><path d='M12 2v2'/><path d='M12 20v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='m17.66 17.66 1.41 1.41'/><path d='M2 12h2'/><path d='M20 12h2'/><path d='m6.34 17.66-1.41 1.41'/><path d='m19.07 4.93-1.41 1.41'/>",
  "moon": "<path d='M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401'/>",
  "cloud-rain": "<path d='M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242'/><path d='M16 14v6'/><path d='M8 14v6'/><path d='M12 16v6'/>",
  "cloud-sun": "<path d='M12 2v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='M20 12h2'/><path d='m19.07 4.93-1.41 1.41'/><path d='M15.947 12.65a4 4 0 0 0-5.925-4.128'/><path d='M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z'/>",
  "snowflake": "<path d='m10 20-1.25-2.5L6 18'/><path d='M10 4 8.75 6.5 6 6'/><path d='m14 20 1.25-2.5L18 18'/><path d='m14 4 1.25 2.5L18 6'/><path d='m17 21-3-6h-4'/><path d='m17 3-3 6 1.5 3'/><path d='M2 12h6.5L10 9'/><path d='m20 10-1.5 2 1.5 2'/><path d='M22 12h-6.5L14 15'/><path d='m4 10 1.5 2L4 14'/><path d='m7 21 3-6-1.5-3'/><path d='m7 3 3 6h4'/>",
  "wind": "<path d='M12.8 19.6A2 2 0 1 0 14 16H2'/><path d='M17.5 8a2.5 2.5 0 1 1 2 4H2'/><path d='M9.8 4.4A2 2 0 1 1 11 8H2'/>",
  "thermometer": "<path d='M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z'/>",
  "umbrella": "<path d='M12 13v7a2 2 0 0 0 4 0'/><path d='M12 2v2'/><path d='M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z'/>",
  "droplet": "<path d='M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z'/>",
  "droplets": "<path d='M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z'/><path d='M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97'/>",
  "flame": "<path d='M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4'/>",
  "leaf": "<path d='M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z'/><path d='M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12'/>",
  "sprout": "<path d='M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3'/><path d='M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4'/><path d='M5 21h14'/>",
  "trees": "<path d='M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z'/><path d='M7 16v6'/><path d='M13 19v3'/><path d='M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5'/>",
  "tree-pine": "<path d='m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z'/><path d='M12 22v-3'/>",
  "flower": "<circle cx='12' cy='12' r='3'/><path d='M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5'/><path d='M12 7.5V9'/><path d='M7.5 12H9'/><path d='M16.5 12H15'/><path d='M12 16.5V15'/><path d='m8 8 1.88 1.88'/><path d='M14.12 9.88 16 8'/><path d='m8 16 1.88-1.88'/><path d='M14.12 14.12 16 16'/>",
  "mountain": "<path d='m8 3 4 8 5-5 5 15H2L8 3z'/>",
  "waves": "<path d='M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1'/><path d='M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1'/><path d='M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1'/>",
  "globe": "<circle cx='12' cy='12' r='10'/><path d='M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20'/><path d='M2 12h20'/>",
  "map": "<path d='M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z'/><path d='M15 5.764v15'/><path d='M9 3.236v15'/>",
  "map-pin": "<path d='M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0'/><circle cx='12' cy='10' r='3'/>",
  "navigation": "<polygon points='3 11 22 2 13 21 11 13 3 11'/>",
  "compass": "<circle cx='12' cy='12' r='10'/><path d='m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z'/>",
  "house": "<path d='M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8'/><path d='M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/>",
  "building": "<path d='M12 10h.01'/><path d='M12 14h.01'/><path d='M12 6h.01'/><path d='M16 10h.01'/><path d='M16 14h.01'/><path d='M16 6h.01'/><path d='M8 10h.01'/><path d='M8 14h.01'/><path d='M8 6h.01'/><path d='M9 22v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3'/><rect x='4' y='2' width='16' height='20' rx='2'/>",
  "building-2": "<path d='M10 12h4'/><path d='M10 8h4'/><path d='M14 21v-3a2 2 0 0 0-4 0v3'/><path d='M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2'/><path d='M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16'/>",
  "store": "<path d='M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5'/><path d='M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244'/><path d='M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05'/>",
  "hotel": "<path d='M10 22v-6.57'/><path d='M12 11h.01'/><path d='M12 7h.01'/><path d='M14 15.43V22'/><path d='M15 16a5 5 0 0 0-6 0'/><path d='M16 11h.01'/><path d='M16 7h.01'/><path d='M8 11h.01'/><path d='M8 7h.01'/><rect x='4' y='2' width='16' height='20' rx='2'/>",
  "school": "<path d='M14 21v-3a2 2 0 0 0-4 0v3'/><path d='M18 5v16'/><path d='m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6'/><path d='m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11'/><path d='M6 5v16'/><circle cx='12' cy='9' r='2'/>",
  "landmark": "<path d='M10 18v-7'/><path d='M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949z'/><path d='M14 18v-7'/><path d='M18 18v-7'/><path d='M3 22h18'/><path d='M6 18v-7'/>",
  "factory": "<path d='M12 16h.01'/><path d='M16 16h.01'/><path d='M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z'/><path d='M8 16h.01'/>",
  "warehouse": "<path d='M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11'/><path d='M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z'/><path d='M6 13h12'/><path d='M6 17h12'/>",
  "tent": "<path d='M3.5 21 14 3'/><path d='M20.5 21 10 3'/><path d='M15.5 21 12 15l-3.5 6'/><path d='M2 21h20'/>",
  "user": "<path d='M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2'/><circle cx='12' cy='7' r='4'/>",
  "users": "<path d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/><path d='M16 3.128a4 4 0 0 1 0 7.744'/><path d='M22 21v-2a4 4 0 0 0-3-3.87'/><circle cx='9' cy='7' r='4'/>",
  "user-plus": "<path d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/><circle cx='9' cy='7' r='4'/><line x1='19' x2='19' y1='8' y2='14'/><line x1='22' x2='16' y1='11' y2='11'/>",
  "user-check": "<path d='m16 11 2 2 4-4'/><path d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/><circle cx='9' cy='7' r='4'/>",
  "circle-user": "<circle cx='12' cy='12' r='10'/><circle cx='12' cy='10' r='3'/><path d='M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662'/>",
  "contact": "<path d='M16 2v2'/><path d='M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2'/><path d='M8 2v2'/><circle cx='12' cy='11' r='3'/><rect x='3' y='4' width='18' height='18' rx='2'/>",
  "mail": "<path d='m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7'/><rect x='2' y='4' width='20' height='16' rx='2'/>",
  "mail-open": "<path d='M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z'/><path d='m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10'/>",
  "phone": "<path d='M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384'/>",
  "phone-call": "<path d='M13 2a9 9 0 0 1 9 9'/><path d='M13 6a5 5 0 0 1 5 5'/><path d='M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384'/>",
  "message-circle": "<path d='M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719'/>",
  "message-square": "<path d='M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z'/>",
  "messages-square": "<path d='M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'/><path d='M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1'/>",
  "at-sign": "<circle cx='12' cy='12' r='4'/><path d='M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8'/>",
  "hash": "<line x1='4' x2='20' y1='9' y2='9'/><line x1='4' x2='20' y1='15' y2='15'/><line x1='10' x2='8' y1='3' y2='21'/><line x1='16' x2='14' y1='3' y2='21'/>",
  "smile": "<circle cx='12' cy='12' r='10'/><path d='M8 14s1.5 2 4 2 4-2 4-2'/><line x1='9' x2='9.01' y1='9' y2='9'/><line x1='15' x2='15.01' y1='9' y2='9'/>",
  "heart": "<path d='M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'/>",
  "heart-handshake": "<path d='M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762'/>",
  "thumbs-up": "<path d='M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z'/><path d='M7 10v12'/>",
  "thumbs-down": "<path d='M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z'/><path d='M17 14V2'/>",
  "star": "<path d='M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'/>",
  "sparkles": "<path d='M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z'/><path d='M20 2v4'/><path d='M22 4h-4'/><circle cx='4' cy='20' r='2'/>",
  "sparkle": "<path d='M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z'/>",
  "award": "<path d='m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526'/><circle cx='12' cy='8' r='6'/>",
  "trophy": "<path d='M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978'/><path d='M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978'/><path d='M18 9h1.5a1 1 0 0 0 0-5H18'/><path d='M4 22h16'/><path d='M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z'/><path d='M6 9H4.5a1 1 0 0 1 0-5H6'/>",
  "medal": "<path d='M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15'/><path d='M11 12 5.12 2.2'/><path d='m13 12 5.88-9.8'/><path d='M8 7h8'/><circle cx='12' cy='17' r='5'/><path d='M12 18v-2h-.5'/>",
  "crown": "<path d='M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z'/><path d='M5 21h14'/>",
  "gem": "<path d='M10.5 3 8 9l4 13 4-13-2.5-6'/><path d='M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z'/><path d='M2 9h20'/>",
  "gift": "<path d='M12 7v14'/><path d='M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8'/><path d='M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5'/><rect x='3' y='7' width='18' height='4' rx='1'/>",
  "party-popper": "<path d='M5.8 11.3 2 22l10.7-3.79'/><path d='M4 3h.01'/><path d='M22 8h.01'/><path d='M15 2h.01'/><path d='M22 20h.01'/><path d='m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10'/><path d='m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17'/><path d='m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7'/><path d='M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z'/>",
  "cake": "<path d='M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8'/><path d='M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1'/><path d='M2 21h20'/><path d='M7 8v3'/><path d='M12 8v3'/><path d='M17 8v3'/><path d='M7 4h.01'/><path d='M12 4h.01'/><path d='M17 4h.01'/>",
  "baby": "<path d='M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5'/><path d='M15 12h.01'/><path d='M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1'/><path d='M9 12h.01'/>",
  "hand": "<path d='M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2'/><path d='M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2'/><path d='M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8'/><path d='M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'/>",
  "handshake": "<path d='m11 17 2 2a1 1 0 1 0 3-3'/><path d='m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4'/><path d='m21 3 1 11h-2'/><path d='M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3'/><path d='M3 4h8'/>",
  "briefcase": "<path d='M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'/><rect width='20' height='14' x='2' y='6' rx='2'/>",
  "wallet": "<path d='M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1'/><path d='M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'/>",
  "credit-card": "<rect width='20' height='14' x='2' y='5' rx='2'/><line x1='2' x2='22' y1='10' y2='10'/>",
  "banknote": "<rect width='20' height='12' x='2' y='6' rx='2'/><circle cx='12' cy='12' r='2'/><path d='M6 12h.01M18 12h.01'/>",
  "coins": "<path d='M13.744 17.736a6 6 0 1 1-7.48-7.48'/><path d='M15 6h1v4'/><path d='m6.134 14.768.866-.5 2 3.464'/><circle cx='16' cy='8' r='6'/>",
  "dollar-sign": "<line x1='12' x2='12' y1='2' y2='22'/><path d='M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6'/>",
  "euro": "<path d='M4 10h12'/><path d='M4 14h9'/><path d='M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2'/>",
  "indian-rupee": "<path d='M6 3h12'/><path d='M6 8h12'/><path d='m6 13 8.5 8'/><path d='M6 13h3'/><path d='M9 13c6.667 0 6.667-10 0-10'/>",
  "receipt": "<path d='M12 17V7'/><path d='M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8'/><path d='M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z'/>",
  "shopping-cart": "<circle cx='8' cy='21' r='1'/><circle cx='19' cy='21' r='1'/><path d='M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12'/>",
  "shopping-bag": "<path d='M16 10a4 4 0 0 1-8 0'/><path d='M3.103 6.034h17.794'/><path d='M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z'/>",
  "tag": "<path d='M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z'/><circle cx='7.5' cy='7.5' r='.5' fill='currentColor'/>",
  "tags": "<path d='M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z'/><path d='M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193'/><circle cx='10.5' cy='6.5' r='.5' fill='currentColor'/>",
  "ticket": "<path d='M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z'/><path d='M13 5v2'/><path d='M13 17v2'/><path d='M13 11v2'/>",
  "percent": "<line x1='19' x2='5' y1='5' y2='19'/><circle cx='6.5' cy='6.5' r='2.5'/><circle cx='17.5' cy='17.5' r='2.5'/>",
  "package": "<path d='M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z'/><path d='M12 22V12'/><polyline points='3.29 7 12 12 20.71 7'/><path d='m7.5 4.27 9 5.15'/>",
  "truck": "<path d='M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2'/><path d='M15 18H9'/><path d='M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14'/><circle cx='17' cy='18' r='2'/><circle cx='7' cy='18' r='2'/>",
  "box": "<path d='M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z'/><path d='m3.3 7 8.7 5 8.7-5'/><path d='M12 22V12'/>",
  "barcode": "<path d='M3 5v14'/><path d='M8 5v14'/><path d='M12 5v14'/><path d='M17 5v14'/><path d='M21 5v14'/>",
  "qr-code": "<rect width='5' height='5' x='3' y='3' rx='1'/><rect width='5' height='5' x='16' y='3' rx='1'/><rect width='5' height='5' x='3' y='16' rx='1'/><path d='M21 16h-3a2 2 0 0 0-2 2v3'/><path d='M21 21v.01'/><path d='M12 7v3a2 2 0 0 1-2 2H7'/><path d='M3 12h.01'/><path d='M12 3h.01'/><path d='M12 16v.01'/><path d='M16 12h1'/><path d='M21 12v.01'/><path d='M12 21v-1'/>",
  "calculator": "<rect width='16' height='20' x='4' y='2' rx='2'/><line x1='8' x2='16' y1='6' y2='6'/><line x1='16' x2='16' y1='14' y2='18'/><path d='M16 10h.01'/><path d='M12 10h.01'/><path d='M8 10h.01'/><path d='M12 14h.01'/><path d='M8 14h.01'/><path d='M12 18h.01'/><path d='M8 18h.01'/>",
  "piggy-bank": "<path d='M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z'/><path d='M16 10h.01'/><path d='M2 8v1a2 2 0 0 0 2 2h1'/>",
  "scale": "<path d='M12 3v18'/><path d='m19 8 3 8a5 5 0 0 1-6 0zV7'/><path d='M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1'/><path d='m5 8 3 8a5 5 0 0 1-6 0zV7'/><path d='M7 21h10'/>",
  "gavel": "<path d='m14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381'/><path d='m16 16 6-6'/><path d='m21.5 10.5-8-8'/><path d='m8 8 6-6'/><path d='m8.5 7.5 8 8'/>",
  "chart-column": "<path d='M3 3v16a2 2 0 0 0 2 2h16'/><path d='M18 17V9'/><path d='M13 17V5'/><path d='M8 17v-3'/>",
  "chart-line": "<path d='M3 3v16a2 2 0 0 0 2 2h16'/><path d='m19 9-5 5-4-4-3 3'/>",
  "chart-pie": "<path d='M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z'/><path d='M21.21 15.89A10 10 0 1 1 8 2.83'/>",
  "trending-up": "<path d='M16 7h6v6'/><path d='m22 7-8.5 8.5-5-5L2 17'/>",
  "trending-down": "<path d='M16 17h6v-6'/><path d='m22 17-8.5-8.5-5 5L2 7'/>",
  "activity": "<path d='M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2'/>",
  "target": "<circle cx='12' cy='12' r='10'/><circle cx='12' cy='12' r='6'/><circle cx='12' cy='12' r='2'/>",
  "rocket": "<path d='M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5'/><path d='M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09'/><path d='M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z'/><path d='M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05'/>",
  "lightbulb": "<path d='M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5'/><path d='M9 18h6'/><path d='M10 22h4'/>",
  "puzzle": "<path d='M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z'/>",
  "layers": "<path d='M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z'/><path d='M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12'/><path d='M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17'/>",
  "boxes": "<path d='M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z'/><path d='m7 16.5-4.74-2.85'/><path d='m7 16.5 5-3'/><path d='M7 16.5v5.17'/><path d='M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z'/><path d='m17 16.5-5-3'/><path d='m17 16.5 4.74-2.85'/><path d='M17 16.5v5.17'/><path d='M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z'/><path d='M12 8 7.26 5.15'/><path d='m12 8 4.74-2.85'/><path d='M12 13.5V8'/>",
  "workflow": "<rect width='8' height='8' x='3' y='3' rx='2'/><path d='M7 11v4a2 2 0 0 0 2 2h4'/><rect width='8' height='8' x='13' y='13' rx='2'/>",
  "git-branch": "<path d='M15 6a9 9 0 0 0-9 9V3'/><circle cx='18' cy='6' r='3'/><circle cx='6' cy='18' r='3'/>",
  "git-merge": "<circle cx='18' cy='18' r='3'/><circle cx='6' cy='6' r='3'/><path d='M6 21V9a9 9 0 0 0 9 9'/>",
  "code": "<path d='m16 18 6-6-6-6'/><path d='m8 6-6 6 6 6'/>",
  "code-xml": "<path d='m18 16 4-4-4-4'/><path d='m6 8-4 4 4 4'/><path d='m14.5 4-5 16'/>",
  "terminal": "<path d='M12 19h8'/><path d='m4 17 6-6-6-6'/>",
  "bug": "<path d='M12 20v-9'/><path d='M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z'/><path d='M14.12 3.88 16 2'/><path d='M21 21a4 4 0 0 0-3.81-4'/><path d='M21 5a4 4 0 0 1-3.55 3.97'/><path d='M22 13h-4'/><path d='M3 21a4 4 0 0 1 3.81-4'/><path d='M3 5a4 4 0 0 0 3.55 3.97'/><path d='M6 13H2'/><path d='m8 2 1.88 1.88'/><path d='M9 7.13V6a3 3 0 1 1 6 0v1.13'/>",
  "wrench": "<path d='M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z'/>",
  "hammer": "<path d='m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9'/><path d='m18 15 4-4'/><path d='m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5'/>",
  "cog": "<path d='M11 10.27 7 3.34'/><path d='m11 13.73-4 6.93'/><path d='M12 22v-2'/><path d='M12 2v2'/><path d='M14 12h8'/><path d='m17 20.66-1-1.73'/><path d='m17 3.34-1 1.73'/><path d='M2 12h2'/><path d='m20.66 17-1.73-1'/><path d='m20.66 7-1.73 1'/><path d='m3.34 17 1.73-1'/><path d='m3.34 7 1.73 1'/><circle cx='12' cy='12' r='2'/><circle cx='12' cy='12' r='8'/>",
  "bot": "<path d='M12 8V4H8'/><rect width='16' height='12' x='4' y='8' rx='2'/><path d='M2 14h2'/><path d='M20 14h2'/><path d='M15 13v2'/><path d='M9 13v2'/>",
  "brain": "<path d='M12 18V5'/><path d='M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4'/><path d='M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5'/><path d='M17.997 5.125a4 4 0 0 1 2.526 5.77'/><path d='M18 18a4 4 0 0 0 2-7.464'/><path d='M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517'/><path d='M6 18a4 4 0 0 1-2-7.464'/><path d='M6.003 5.125a4 4 0 0 0-2.526 5.77'/>",
  "wand-sparkles": "<path d='m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72'/><path d='m14 7 3 3'/><path d='M5 6v4'/><path d='M19 14v4'/><path d='M10 2v2'/><path d='M7 8H3'/><path d='M21 16h-4'/><path d='M11 3H9'/>",
  "calendar": "<path d='M8 2v4'/><path d='M16 2v4'/><rect width='18' height='18' x='3' y='4' rx='2'/><path d='M3 10h18'/>",
  "calendar-days": "<path d='M8 2v4'/><path d='M16 2v4'/><rect width='18' height='18' x='3' y='4' rx='2'/><path d='M3 10h18'/><path d='M8 14h.01'/><path d='M12 14h.01'/><path d='M16 14h.01'/><path d='M8 18h.01'/><path d='M12 18h.01'/><path d='M16 18h.01'/>",
  "calendar-check": "<path d='M8 2v4'/><path d='M16 2v4'/><rect width='18' height='18' x='3' y='4' rx='2'/><path d='M3 10h18'/><path d='m9 16 2 2 4-4'/>",
  "clock": "<circle cx='12' cy='12' r='10'/><path d='M12 6v6l4 2'/>",
  "timer": "<line x1='10' x2='14' y1='2' y2='2'/><line x1='12' x2='15' y1='14' y2='11'/><circle cx='12' cy='14' r='8'/>",
  "alarm-clock": "<circle cx='12' cy='13' r='8'/><path d='M12 9v4l2 2'/><path d='M5 3 2 6'/><path d='m22 6-3-3'/><path d='M6.38 18.7 4 21'/><path d='M17.64 18.67 20 21'/>",
  "hourglass": "<path d='M5 22h14'/><path d='M5 2h14'/><path d='M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22'/><path d='M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2'/>",
  "history": "<path d='M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'/><path d='M3 3v5h5'/><path d='M12 7v5l4 2'/>",
  "heart-pulse": "<path d='M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'/><path d='M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27'/>",
  "stethoscope": "<path d='M11 2v2'/><path d='M5 2v2'/><path d='M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1'/><path d='M8 15a6 6 0 0 0 12 0v-3'/><circle cx='20' cy='10' r='2'/>",
  "pill": "<path d='m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z'/><path d='m8.5 8.5 7 7'/>",
  "syringe": "<path d='m18 2 4 4'/><path d='m17 7 3-3'/><path d='M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5'/><path d='m9 11 4 4'/><path d='m5 19-3 3'/><path d='m14 4 6 6'/>",
  "dumbbell": "<path d='M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z'/><path d='m2.5 21.5 1.4-1.4'/><path d='m20.1 3.9 1.4-1.4'/><path d='M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z'/><path d='m9.6 14.4 4.8-4.8'/>",
  "bike": "<circle cx='18.5' cy='17.5' r='3.5'/><circle cx='5.5' cy='17.5' r='3.5'/><circle cx='15' cy='5' r='1'/><path d='M12 17.5V14l-3-3 4-3 2 3h2'/>",
  "footprints": "<path d='M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z'/><path d='M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z'/><path d='M16 17h4'/><path d='M4 13h4'/>",
  "apple": "<path d='M12 6.528V3a1 1 0 0 1 1-1h0'/><path d='M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21'/>",
  "coffee": "<path d='M10 2v2'/><path d='M14 2v2'/><path d='M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1'/><path d='M6 2v2'/>",
  "cup-soda": "<path d='m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8'/><path d='M5 8h14'/><path d='M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0'/><path d='m12 8 1-6h2'/>",
  "utensils": "<path d='M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2'/><path d='M7 2v20'/><path d='M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7'/>",
  "utensils-crossed": "<path d='m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8'/><path d='M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7'/><path d='m2.1 21.8 6.4-6.3'/><path d='m19 5-7 7'/>",
  "chef-hat": "<path d='M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z'/><path d='M6 17h12'/>",
  "pizza": "<path d='m12 14-1 1'/><path d='m13.75 18.25-1.25 1.42'/><path d='M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12'/><path d='M18.8 9.3a1 1 0 0 0 2.1 7.7'/><path d='M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z'/>",
  "sandwich": "<path d='m2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777'/><path d='M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25'/><path d='M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9'/><path d='m6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2'/><rect width='20' height='4' x='2' y='11' rx='1'/>",
  "salad": "<path d='M7 21h10'/><path d='M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z'/><path d='M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1'/><path d='m13 12 4-4'/><path d='M10.9 7.25A3.99 3.99 0 0 0 4 10c0 .73.2 1.41.54 2'/>",
  "wine": "<path d='M8 22h8'/><path d='M7 10h10'/><path d='M12 15v7'/><path d='M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z'/>",
  "beer": "<path d='M17 11h1a3 3 0 0 1 0 6h-1'/><path d='M9 12v6'/><path d='M13 12v6'/><path d='M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5Z'/><path d='M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8'/>",
  "ice-cream-cone": "<path d='m7 11 4.08 10.35a1 1 0 0 0 1.84 0L17 11'/><path d='M17 7A5 5 0 0 0 7 7'/><path d='M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4'/>",
  "croissant": "<path d='M10.2 18H4.774a1.5 1.5 0 0 1-1.352-.97 11 11 0 0 1 .132-6.487'/><path d='M18 10.2V4.774a1.5 1.5 0 0 0-.97-1.352 11 11 0 0 0-6.486.132'/><path d='M18 5a4 3 0 0 1 4 3 2 2 0 0 1-2 2 10 10 0 0 0-5.139 1.42'/><path d='M5 18a3 4 0 0 0 3 4 2 2 0 0 0 2-2 10 10 0 0 1 1.42-5.14'/><path d='M8.709 2.554a10 10 0 0 0-6.155 6.155 1.5 1.5 0 0 0 .676 1.626l9.807 5.42a2 2 0 0 0 2.718-2.718l-5.42-9.807a1.5 1.5 0 0 0-1.626-.676'/>",
  "cookie": "<path d='M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5'/><path d='M8.5 8.5v.01'/><path d='M16 15.5v.01'/><path d='M12 12v.01'/><path d='M11 17v.01'/><path d='M7 14v.01'/>",
  "soup": "<path d='M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z'/><path d='M7 21h10'/><path d='M19.5 12 22 6'/><path d='M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62'/><path d='M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62'/><path d='M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62'/>",
  "egg": "<path d='M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12'/>",
  "fish": "<path d='M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z'/><path d='M18 12v.5'/><path d='M16 17.93a9.77 9.77 0 0 1 0-11.86'/><path d='M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33'/><path d='M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4'/><path d='m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98'/>",
  "carrot": "<path d='M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7zM8.64 14l-2.05-2.04M15.34 15l-2.46-2.46'/><path d='M22 9s-1.33-2-3.5-2C16.86 7 15 9 15 9s1.33 2 3.5 2S22 9 22 9z'/><path d='M15 2s-2 1.33-2 3.5S15 9 15 9s2-1.84 2-3.5C17 3.33 15 2 15 2z'/>",
  "plane": "<path d='M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'/>",
  "car": "<path d='M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2'/><circle cx='7' cy='17' r='2'/><path d='M9 17h6'/><circle cx='17' cy='17' r='2'/>",
  "bus": "<path d='M8 6v6'/><path d='M15 6v6'/><path d='M2 12h19.6'/><path d='M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3'/><circle cx='7' cy='18' r='2'/><path d='M9 18h5'/><circle cx='16' cy='18' r='2'/>",
  "train-front": "<path d='M8 3.1V7a4 4 0 0 0 8 0V3.1'/><path d='m9 15-1-1'/><path d='m15 15 1-1'/><path d='M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z'/><path d='m8 19-2 3'/><path d='m16 19 2 3'/>",
  "ship": "<path d='M12 10.189V14'/><path d='M12 2v3'/><path d='M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6'/><path d='M19.38 20A11.6 11.6 0 0 0 21 14l-8.188-3.639a2 2 0 0 0-1.624 0L3 14a11.6 11.6 0 0 0 2.81 7.76'/><path d='M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1'/>",
  "sailboat": "<path d='M10 2v15'/><path d='M7 22a4 4 0 0 1-4-4 1 1 0 0 1 1-1h16a1 1 0 0 1 1 1 4 4 0 0 1-4 4z'/><path d='M9.159 2.46a1 1 0 0 1 1.521-.193l9.977 8.98A1 1 0 0 1 20 13H4a1 1 0 0 1-.824-1.567z'/>",
  "anchor": "<path d='M12 6v16'/><path d='m19 13 2-1a9 9 0 0 1-18 0l2 1'/><path d='M9 11h6'/><circle cx='12' cy='4' r='2'/>",
  "luggage": "<path d='M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2'/><path d='M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14'/><path d='M10 20h4'/><circle cx='16' cy='20' r='2'/><circle cx='8' cy='20' r='2'/>",
  "route": "<circle cx='6' cy='19' r='3'/><path d='M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15'/><circle cx='18' cy='5' r='3'/>",
  "signpost": "<path d='M12 13v8'/><path d='M12 3v3'/><path d='M18 6a2 2 0 0 1 1.387.56l2.307 2.22a1 1 0 0 1 0 1.44l-2.307 2.22A2 2 0 0 1 18 13H6a2 2 0 0 1-1.387-.56l-2.306-2.22a1 1 0 0 1 0-1.44l2.306-2.22A2 2 0 0 1 6 6z'/>",
  "fuel": "<path d='M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5'/><path d='M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16'/><path d='M2 21h13'/><path d='M3 9h11'/>",
  "key-round": "<path d='M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z'/><circle cx='16.5' cy='7.5' r='.5' fill='currentColor'/>",
  "book": "<path d='M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20'/>",
  "book-open": "<path d='M12 7v14'/><path d='M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'/>",
  "library": "<path d='m16 6 4 14'/><path d='M12 6v14'/><path d='M8 8v12'/><path d='M4 4v16'/>",
  "graduation-cap": "<path d='M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z'/><path d='M22 10v6'/><path d='M6 12.5V16a6 3 0 0 0 12 0v-3.5'/>",
  "notebook": "<path d='M2 6h4'/><path d='M2 10h4'/><path d='M2 14h4'/><path d='M2 18h4'/><rect width='16' height='20' x='4' y='2' rx='2'/><path d='M16 2v20'/>",
  "pen": "<path d='M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'/>",
  "highlighter": "<path d='m9 11-6 6v3h9l3-3'/><path d='m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4'/>",
  "palette": "<path d='M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z'/><circle cx='13.5' cy='6.5' r='.5' fill='currentColor'/><circle cx='17.5' cy='10.5' r='.5' fill='currentColor'/><circle cx='6.5' cy='12.5' r='.5' fill='currentColor'/><circle cx='8.5' cy='7.5' r='.5' fill='currentColor'/>",
  "brush": "<path d='m11 10 3 3'/><path d='M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z'/><path d='M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031'/>",
  "paintbrush": "<path d='m14.622 17.897-10.68-2.913'/><path d='M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z'/><path d='M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15'/>",
  "frame": "<line x1='22' x2='2' y1='6' y2='6'/><line x1='22' x2='2' y1='18' y2='18'/><line x1='6' x2='6' y1='2' y2='22'/><line x1='18' x2='18' y1='2' y2='22'/>",
  "crop": "<path d='M6 2v14a2 2 0 0 0 2 2h14'/><path d='M18 22V8a2 2 0 0 0-2-2H2'/>",
  "aperture": "<circle cx='12' cy='12' r='10'/><path d='m14.31 8 5.74 9.94'/><path d='M9.69 8h11.48'/><path d='m7.38 12 5.74-9.94'/><path d='M9.69 16 3.95 6.06'/><path d='M14.31 16H2.83'/><path d='m16.62 12-5.74 9.94'/>",
  "clapperboard": "<path d='m12.296 3.464 3.02 3.956'/><path d='M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z'/><path d='M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/><path d='m6.18 5.276 3.1 3.899'/>",
  "newspaper": "<path d='M15 18h-5'/><path d='M18 14h-8'/><path d='M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2'/><rect width='8' height='4' x='10' y='6' rx='1'/>",
  "rss": "<path d='M4 11a9 9 0 0 1 9 9'/><path d='M4 4a16 16 0 0 1 16 16'/><circle cx='5' cy='19' r='1'/>",
  "podcast": "<path d='M13 17a1 1 0 1 0-2 0l.5 4.5a0.5 0.5 0 0 0 1 0z' fill='currentColor'/><path d='M16.85 18.58a9 9 0 1 0-9.7 0'/><path d='M8 14a5 5 0 1 1 8 0'/><circle cx='12' cy='11' r='1' fill='currentColor'/>",
  "mic-vocal": "<path d='m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12'/><path d='M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5'/><circle cx='16' cy='7' r='5'/>",
  "gamepad-2": "<line x1='6' x2='10' y1='11' y2='11'/><line x1='8' x2='8' y1='9' y2='13'/><line x1='15' x2='15.01' y1='12' y2='12'/><line x1='18' x2='18.01' y1='10' y2='10'/><path d='M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z'/>",
  "dice-5": "<rect width='18' height='18' x='3' y='3' rx='2' ry='2'/><path d='M16 8h.01'/><path d='M8 8h.01'/><path d='M8 16h.01'/><path d='M16 16h.01'/><path d='M12 12h.01'/>",
  "github": "<path d='M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4'/><path d='M9 18c-4.51 2-5-2-7-2'/>",
  "gitlab": "<path d='m22 13.29-3.33-10a.42.42 0 0 0-.14-.18.38.38 0 0 0-.22-.11.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18l-2.26 6.67H8.32L6.1 3.26a.42.42 0 0 0-.1-.18.38.38 0 0 0-.26-.08.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18L2 13.29a.74.74 0 0 0 .27.83L12 21l9.69-6.88a.71.71 0 0 0 .31-.83Z'/>",
  "twitter": "<path d='M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z'/>",
  "instagram": "<rect width='20' height='20' x='2' y='2' rx='5' ry='5'/><path d='M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z'/><line x1='17.5' x2='17.51' y1='6.5' y2='6.5'/>",
  "facebook": "<path d='M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z'/>",
  "linkedin": "<path d='M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z'/><rect width='4' height='12' x='2' y='9'/><circle cx='4' cy='4' r='2'/>",
  "youtube": "<path d='M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17'/><path d='m10 15 5-3-5-3z'/>",
  "dribbble": "<circle cx='12' cy='12' r='10'/><path d='M19.13 5.09C15.22 9.14 10 10.44 2.25 10.94'/><path d='M21.75 12.84c-6.62-1.41-12.14 1-16.38 6.32'/><path d='M8.56 2.75c4.37 6 6 9.42 8 17.72'/>",
  "figma": "<path d='M5 5.5A3.5 3.5 0 0 1 8.5 2H12v7H8.5A3.5 3.5 0 0 1 5 5.5z'/><path d='M12 2h3.5a3.5 3.5 0 1 1 0 7H12V2z'/><path d='M12 12.5a3.5 3.5 0 1 1 7 0 3.5 3.5 0 1 1-7 0z'/><path d='M5 19.5A3.5 3.5 0 0 1 8.5 16H12v3.5a3.5 3.5 0 1 1-7 0z'/><path d='M5 12.5A3.5 3.5 0 0 1 8.5 9H12v7H8.5A3.5 3.5 0 0 1 5 12.5z'/>",
  "twitch": "<path d='M21 2H3v16h5v4l4-4h5l4-4V2zm-10 9V7m5 4V7'/>",
  "slack": "<rect width='3' height='8' x='13' y='2' rx='1.5'/><path d='M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5'/><rect width='3' height='8' x='8' y='14' rx='1.5'/><path d='M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5'/><rect width='8' height='3' x='14' y='13' rx='1.5'/><path d='M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5'/><rect width='8' height='3' x='2' y='8' rx='1.5'/><path d='M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5'/>",
  "codepen": "<polygon points='12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2'/><line x1='12' x2='12' y1='22' y2='15.5'/><polyline points='22 8.5 12 15.5 2 8.5'/><polyline points='2 15.5 12 8.5 22 15.5'/><line x1='12' x2='12' y1='2' y2='8.5'/>",
  "infinity": "<path d='M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8'/>",
  "recycle": "<path d='M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5'/><path d='M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12'/><path d='m14 16-3 3 3 3'/><path d='M8.293 13.596 7.196 9.5 3.1 10.598'/><path d='m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843'/><path d='m13.378 9.633 4.096 1.098 1.097-4.096'/>",
  "atom": "<circle cx='12' cy='12' r='1'/><path d='M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z'/><path d='M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z'/>",
  "dna": "<path d='m10 16 1.5 1.5'/><path d='m14 8-1.5-1.5'/><path d='M15 2c-1.798 1.998-2.518 3.995-2.807 5.993'/><path d='m16.5 10.5 1 1'/><path d='m17 6-2.891-2.891'/><path d='M2 15c6.667-6 13.333 0 20-6'/><path d='m20 9 .891.891'/><path d='M3.109 14.109 4 15'/><path d='m6.5 12.5 1 1'/><path d='m7 18 2.891 2.891'/><path d='M9 22c1.798-1.998 2.518-3.995 2.807-5.993'/>",
  "microscope": "<path d='M6 18h8'/><path d='M3 22h18'/><path d='M14 22a7 7 0 1 0 0-14h-1'/><path d='M9 14h2'/><path d='M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z'/><path d='M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3'/>",
  "flask-conical": "<path d='M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2'/><path d='M6.453 15h11.094'/><path d='M8.5 2h7'/>",
  "telescope": "<path d='m10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44'/><path d='m13.56 11.747 4.332-.924'/><path d='m16 21-3.105-6.21'/><path d='M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455z'/><path d='m6.158 8.633 1.114 4.456'/><path d='m8 21 3.105-6.21'/><circle cx='12' cy='13' r='2'/>",
  "glasses": "<circle cx='6' cy='15' r='4'/><circle cx='18' cy='15' r='4'/><path d='M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2'/><path d='M2.5 13 5 7c.7-1.3 1.4-2 3-2'/><path d='M21.5 13 19 7c-.7-1.3-1.5-2-3-2'/>",
  "shirt": "<path d='M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z'/>",
  "lamp": "<path d='M12 12v6'/><path d='M4.077 10.615A1 1 0 0 0 5 12h14a1 1 0 0 0 .923-1.385l-3.077-7.384A2 2 0 0 0 15 2H9a2 2 0 0 0-1.846 1.23Z'/><path d='M8 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z'/>",
  "sofa": "<path d='M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3'/><path d='M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z'/><path d='M4 18v2'/><path d='M20 18v2'/><path d='M12 4v9'/>",
  "bed": "<path d='M2 4v16'/><path d='M2 8h18a2 2 0 0 1 2 2v10'/><path d='M2 17h20'/><path d='M6 8v9'/>",
  "bath": "<path d='M10 4 8 6'/><path d='M17 19v2'/><path d='M2 12h20'/><path d='M7 19v2'/><path d='M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5'/>",
  "shower-head": "<path d='m4 4 2.5 2.5'/><path d='M13.5 6.5a4.95 4.95 0 0 0-7 7'/><path d='M15 5 5 15'/><path d='M14 17v.01'/><path d='M10 16v.01'/><path d='M13 13v.01'/><path d='M16 10v.01'/><path d='M11 20v.01'/><path d='M17 14v.01'/><path d='M20 11v.01'/>",
  "quote": "<path d='M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z'/><path d='M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z'/>",
  "circle": "<circle cx='12' cy='12' r='10'/>",
  "square": "<rect width='18' height='18' x='3' y='3' rx='2'/>",
  "triangle": "<path d='M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z'/>",
  "hexagon": "<path d='M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z'/>",
  "badge-check": "<path d='M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z'/><path d='m9 12 2 2 4-4'/>",
  "fingerprint": "<path d='M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4'/><path d='M14 13.12c0 2.38 0 6.38-1 8.88'/><path d='M17.29 21.02c.12-.6.43-2.3.5-3.02'/><path d='M2 12a10 10 0 0 1 18-6'/><path d='M2 16h.01'/><path d='M21.8 16c.2-2 .131-5.354 0-6'/><path d='M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2'/><path d='M8.65 22c.21-.66.45-1.32.57-2'/><path d='M9 6.8a6 6 0 0 1 9 5.2v2'/>",
  "scan-face": "<path d='M3 7V5a2 2 0 0 1 2-2h2'/><path d='M17 3h2a2 2 0 0 1 2 2v2'/><path d='M21 17v2a2 2 0 0 1-2 2h-2'/><path d='M7 21H5a2 2 0 0 1-2-2v-2'/><path d='M8 14s1.5 2 4 2 4-2 4-2'/><path d='M9 9h.01'/><path d='M15 9h.01'/>",
  "accessibility": "<circle cx='16' cy='4' r='1'/><path d='m18 19 1-7-6 1'/><path d='m5 8 3-3 5.5 3-2.36 3.5'/><path d='M4.24 14.5a5 5 0 0 0 6.88 6'/><path d='M13.76 17.5a5 5 0 0 0-6.88-6'/>",
  "languages": "<path d='m5 8 6 6'/><path d='m4 14 6-6 2-3'/><path d='M2 5h12'/><path d='M7 2h1'/><path d='m22 22-5-10-5 10'/><path d='M14 18h6'/>",
  "type": "<path d='M12 4v16'/><path d='M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2'/><path d='M9 20h6'/>"
};

// packages/core/src/icons.ts
var ICON_NAMES = Object.keys(ICON_PATHS);
var hasIcon = (name) => typeof name === "string" && name in ICON_PATHS;

// packages/core/src/html.ts
var HTML_TAGS = [
  // document + sections
  "html",
  "head",
  "body",
  "title",
  "base",
  "link",
  "meta",
  "style",
  "noscript",
  "template",
  "slot",
  "main",
  "header",
  "footer",
  "nav",
  "section",
  "article",
  "aside",
  "address",
  "hgroup",
  "search",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  // grouping
  "div",
  "p",
  "hr",
  "pre",
  "blockquote",
  "ol",
  "ul",
  "li",
  "menu",
  "dl",
  "dt",
  "dd",
  "figure",
  "figcaption",
  // text-level
  "a",
  "em",
  "strong",
  "small",
  "s",
  "cite",
  "q",
  "dfn",
  "abbr",
  "ruby",
  "rt",
  "rp",
  "data",
  "time",
  "code",
  "var",
  "samp",
  "kbd",
  "sub",
  "sup",
  "i",
  "b",
  "u",
  "mark",
  "bdi",
  "bdo",
  "span",
  "br",
  "wbr",
  "ins",
  "del",
  // embedded
  "picture",
  "source",
  "img",
  "iframe",
  "embed",
  "object",
  "video",
  "audio",
  "track",
  "map",
  "area",
  "canvas",
  // tables
  "table",
  "caption",
  "colgroup",
  "col",
  "tbody",
  "thead",
  "tfoot",
  "tr",
  "td",
  "th",
  // forms
  "form",
  "label",
  "input",
  "button",
  "select",
  "datalist",
  "optgroup",
  "option",
  "textarea",
  "output",
  "progress",
  "meter",
  "fieldset",
  "legend",
  // interactive
  "details",
  "summary",
  "dialog",
  // math (renders as MathML)
  "math"
];
var SVG_TAGS = [
  "svg",
  "g",
  "defs",
  "symbol",
  "use",
  "title",
  "desc",
  "metadata",
  "switch",
  "view",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textPath",
  "image",
  "foreignObject",
  "a",
  "linearGradient",
  "radialGradient",
  "stop",
  "pattern",
  "clipPath",
  "mask",
  "marker",
  "filter",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence",
  "animate",
  "animateMotion",
  "animateTransform",
  "mpath",
  "set"
];
var VOID_TAGS = /* @__PURE__ */ new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
var BLOCKED_TAGS = /* @__PURE__ */ new Set(["script"]);
var HTML_SET = new Set(HTML_TAGS);
var SVG_SET = new Set(SVG_TAGS);
var SVG_BY_LOWER = new Map(SVG_TAGS.map((t2) => [t2.toLowerCase(), t2]));
var TAG_GROUPS = [
  { label: "Layout", tags: ["div", "section", "article", "aside", "header", "footer", "main", "nav", "figure", "figcaption", "address", "search"] },
  { label: "Text", tags: ["p", "h1", "h2", "h3", "h4", "h5", "h6", "span", "a", "strong", "em", "b", "i", "u", "s", "small", "mark", "code", "pre", "kbd", "samp", "var", "sub", "sup", "blockquote", "q", "cite", "abbr", "dfn", "time", "data", "ins", "del", "br", "wbr", "hr", "bdi", "bdo", "ruby", "rt", "rp", "#text"] },
  { label: "Lists", tags: ["ul", "ol", "li", "menu", "dl", "dt", "dd"] },
  { label: "Tables", tags: ["table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col"] },
  { label: "Media", tags: ["img", "picture", "source", "video", "audio", "track", "iframe", "embed", "object", "canvas", "map", "area"] },
  { label: "Forms", tags: ["form", "label", "input", "button", "select", "option", "optgroup", "datalist", "textarea", "output", "progress", "meter", "fieldset", "legend"] },
  { label: "Interactive", tags: ["details", "summary", "dialog"] },
  { label: "Page", tags: ["style", "noscript", "template", "slot", "link", "meta", "math"] },
  { label: "SVG", tags: SVG_TAGS.filter((t2) => t2 !== "a" && t2 !== "title") }
];
function tagInfo(raw, inSvg = false) {
  const t2 = String(raw ?? "").trim();
  if (t2 === "#text") return { tag: t2, kind: "text" };
  if (!/^[A-Za-z][A-Za-z0-9-]*(:[A-Za-z0-9-]+)?$/.test(t2) || BLOCKED_TAGS.has(t2.toLowerCase())) return { tag: t2, kind: "invalid" };
  const svg2 = SVG_BY_LOWER.get(t2.toLowerCase());
  if (svg2 && (inSvg || !HTML_SET.has(t2.toLowerCase()))) return { tag: svg2, kind: "svg" };
  if (HTML_SET.has(t2.toLowerCase())) return { tag: t2.toLowerCase(), kind: "html" };
  if (t2.includes("-")) return { tag: t2.toLowerCase(), kind: "custom" };
  return { tag: t2, kind: "custom" };
}
var HTML_ALIASES = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  readonly: "readOnly",
  maxlength: "maxLength",
  minlength: "minLength",
  colspan: "colSpan",
  rowspan: "rowSpan",
  contenteditable: "contentEditable",
  crossorigin: "crossOrigin",
  autocomplete: "autoComplete",
  autofocus: "autoFocus",
  autoplay: "autoPlay",
  accesskey: "accessKey",
  enterkeyhint: "enterKeyHint",
  inputmode: "inputMode",
  spellcheck: "spellCheck",
  srcset: "srcSet",
  srcdoc: "srcDoc",
  srclang: "srcLang",
  datetime: "dateTime",
  usemap: "useMap",
  frameborder: "frameBorder",
  allowfullscreen: "allowFullScreen",
  playsinline: "playsInline",
  novalidate: "noValidate",
  formaction: "formAction",
  formmethod: "formMethod",
  formnovalidate: "formNoValidate",
  formtarget: "formTarget",
  formenctype: "formEncType",
  enctype: "encType",
  "http-equiv": "httpEquiv",
  "accept-charset": "acceptCharset",
  referrerpolicy: "referrerPolicy",
  fetchpriority: "fetchPriority",
  popovertarget: "popoverTarget",
  popovertargetaction: "popoverTargetAction",
  hreflang: "hrefLang",
  cellpadding: "cellPadding",
  cellspacing: "cellSpacing",
  charset: "charSet",
  marginheight: "marginHeight",
  marginwidth: "marginWidth",
  itemprop: "itemProp",
  itemscope: "itemScope",
  itemtype: "itemType",
  itemid: "itemID",
  itemref: "itemRef",
  nomodule: "noModule",
  controlslist: "controlsList",
  disablepictureinpicture: "disablePictureInPicture",
  disableremoteplayback: "disableRemotePlayback",
  autocapitalize: "autoCapitalize",
  autocorrect: "autoCorrect",
  "xlink:href": "xlinkHref",
  "xml:space": "xmlSpace",
  "xml:lang": "xmlLang",
  "xmlns:xlink": "xmlnsXlink"
};
var SVG_CAMEL = [
  "viewBox",
  "preserveAspectRatio",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
  "patternContentUnits",
  "patternTransform",
  "clipPathUnits",
  "maskUnits",
  "maskContentUnits",
  "markerWidth",
  "markerHeight",
  "markerUnits",
  "refX",
  "refY",
  "stdDeviation",
  "baseFrequency",
  "numOctaves",
  "stitchTiles",
  "filterUnits",
  "primitiveUnits",
  "kernelMatrix",
  "tableValues",
  "pathLength",
  "textLength",
  "lengthAdjust",
  "startOffset",
  "spreadMethod",
  "attributeName",
  "attributeType",
  "repeatCount",
  "repeatDur",
  "calcMode",
  "keyTimes",
  "keySplines",
  "keyPoints",
  "diffuseConstant",
  "specularConstant",
  "specularExponent",
  "surfaceScale",
  "limitingConeAngle",
  "pointsAtX",
  "pointsAtY",
  "pointsAtZ",
  "xChannelSelector",
  "yChannelSelector",
  "edgeMode",
  "kernelUnitLength",
  "targetX",
  "targetY",
  "zoomAndPan",
  "requiredExtensions",
  "systemLanguage",
  "baseProfile",
  "contentScriptType",
  "contentStyleType",
  "glyphRef",
  "preserveAlpha",
  "divisor",
  "bias",
  "elevation",
  "azimuth",
  "order"
];
var SVG_CAMEL_BY_LOWER = new Map(SVG_CAMEL.map((a) => [a.toLowerCase(), a]));
var BOOLEAN_PROPS = /* @__PURE__ */ new Set([
  "allowFullScreen",
  "async",
  "autoFocus",
  "autoPlay",
  "checked",
  "controls",
  "default",
  "defer",
  "disabled",
  "formNoValidate",
  "hidden",
  "inert",
  "loop",
  "multiple",
  "muted",
  "noValidate",
  "open",
  "playsInline",
  "readOnly",
  "required",
  "reversed",
  "selected",
  "itemScope",
  "noModule",
  "disablePictureInPicture",
  "disableRemotePlayback",
  "defaultChecked"
]);
var NUMBER_PROPS = /* @__PURE__ */ new Set(["tabIndex", "colSpan", "rowSpan", "maxLength", "minLength", "size", "cols", "rows", "span", "start", "high", "low", "optimum"]);
var ENUM_PROPS = {
  dir: ["ltr", "rtl", "auto"],
  translate: ["yes", "no"],
  loading: ["eager", "lazy"],
  decoding: ["async", "auto", "sync"],
  crossOrigin: ["anonymous", "use-credentials", ""],
  fetchPriority: ["high", "low", "auto"],
  draggable: ["true", "false"],
  spellCheck: ["true", "false"],
  contentEditable: ["true", "false", "inherit", "plaintext-only"],
  referrerPolicy: ["", "no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin", "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"],
  wrap: ["hard", "soft", "off"],
  scope: ["row", "col", "rowgroup", "colgroup"],
  kind: ["subtitles", "captions", "descriptions", "chapters", "metadata"],
  preload: ["none", "metadata", "auto", ""],
  popoverTargetAction: ["toggle", "show", "hide"]
};
var BUTTON_TYPES = ["submit", "reset", "button"];
var SAFE_GLOBAL = /* @__PURE__ */ new Set([
  "id",
  "className",
  "title",
  "lang",
  "dir",
  "hidden",
  "tabIndex",
  "role",
  "draggable",
  "translate",
  "spellCheck",
  "contentEditable",
  "accessKey",
  "slot",
  "style",
  "inert",
  "popover",
  "autoFocus",
  "enterKeyHint",
  "inputMode",
  "autoCapitalize",
  "itemProp",
  "itemScope",
  "itemType",
  "itemID",
  "itemRef",
  "is"
]);
var SAFE_HTML = /* @__PURE__ */ new Set([
  "href",
  "target",
  "rel",
  "download",
  "hrefLang",
  "type",
  "src",
  "alt",
  "width",
  "height",
  "srcSet",
  "sizes",
  "loading",
  "decoding",
  "crossOrigin",
  "referrerPolicy",
  "useMap",
  "name",
  "value",
  "defaultValue",
  "defaultChecked",
  "checked",
  "disabled",
  "form",
  "placeholder",
  "required",
  "readOnly",
  "min",
  "max",
  "step",
  "pattern",
  "maxLength",
  "minLength",
  "autoComplete",
  "multiple",
  "accept",
  "size",
  "list",
  "rows",
  "cols",
  "wrap",
  "htmlFor",
  "action",
  "method",
  "encType",
  "noValidate",
  "srcDoc",
  "allow",
  "allowFullScreen",
  "sandbox",
  "controls",
  "autoPlay",
  "loop",
  "muted",
  "playsInline",
  "poster",
  "preload",
  "media",
  "kind",
  "srcLang",
  "label",
  "default",
  "colSpan",
  "rowSpan",
  "headers",
  "scope",
  "span",
  "start",
  "reversed",
  "open",
  "dateTime",
  "cite",
  "low",
  "high",
  "optimum",
  "selected",
  "content",
  "httpEquiv",
  "charSet",
  "async",
  "defer",
  "frameBorder",
  "coords",
  "shape",
  "data",
  "formAction",
  "formMethod",
  "formNoValidate",
  "formTarget",
  "formEncType",
  "fetchPriority",
  "popoverTarget",
  "popoverTargetAction",
  "abbr",
  "summary",
  "dirName",
  "capture",
  "integrity"
]);
var SAFE_SVG = /* @__PURE__ */ new Set([
  ...SVG_CAMEL,
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fx",
  "fy",
  "d",
  "points",
  "width",
  "height",
  "transform",
  "fill",
  "stroke",
  "strokeWidth",
  "strokeLinecap",
  "strokeLinejoin",
  "strokeMiterlimit",
  "strokeDasharray",
  "strokeDashoffset",
  "strokeOpacity",
  "fillOpacity",
  "fillRule",
  "clipRule",
  "clipPath",
  "mask",
  "filter",
  "opacity",
  "offset",
  "stopColor",
  "stopOpacity",
  "href",
  "xlinkHref",
  "xmlns",
  "xmlnsXlink",
  "version",
  "textAnchor",
  "dominantBaseline",
  "alignmentBaseline",
  "baselineShift",
  "fontSize",
  "fontFamily",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "wordSpacing",
  "markerStart",
  "markerMid",
  "markerEnd",
  "vectorEffect",
  "visibility",
  "display",
  "overflow",
  "color",
  "colorInterpolation",
  "colorInterpolationFilters",
  "floodColor",
  "floodOpacity",
  "lightingColor",
  "shapeRendering",
  "textRendering",
  "imageRendering",
  "paintOrder",
  "pointerEvents",
  "dx",
  "dy",
  "rotate",
  "in",
  "in2",
  "result",
  "mode",
  "operator",
  "k1",
  "k2",
  "k3",
  "k4",
  "scale",
  "seed",
  "type",
  "values",
  "from",
  "to",
  "by",
  "begin",
  "dur",
  "end",
  "fill",
  "keyTimes",
  "xmlSpace",
  "xmlLang",
  "method",
  "spacing",
  "side",
  "path",
  "radius",
  "amplitude",
  "exponent",
  "intercept",
  "slope",
  "z"
]);
function parseStyleAttr(css) {
  const out2 = {};
  for (const part of String(css ?? "").replace(/\/\*[\s\S]*?\*\//g, "").split(";")) {
    const i = part.indexOf(":");
    if (i <= 0) continue;
    const name = part.slice(0, i).trim(), value2 = part.slice(i + 1).trim();
    if (!name || !value2 || /[{}<>]/.test(value2)) continue;
    if (name.startsWith("--")) {
      out2[name] = value2;
      continue;
    }
    const key = name.toLowerCase().replace(/^-(webkit|moz|ms|o)-/, (_m, v) => `${v === "ms" ? "ms" : v[0].toUpperCase() + v.slice(1)}-`).replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
    if (/^[A-Za-z]+$/.test(key)) out2[key] = value2;
  }
  return out2;
}
var URL_PROPS = /* @__PURE__ */ new Set(["href", "src", "action", "formAction", "xlinkHref", "poster", "data", "cite"]);
var isScriptUrl = (v) => /^\s*(javascript|vbscript|data:text\/html)/i.test(v.replace(/[\u0000-\u001F\s]+/g, ""));
function toReactAttrs(tag, kind, attrs) {
  const props = {};
  const dropped = [];
  let className = "";
  let typed = kind === "html" || kind === "svg";
  const svg2 = kind === "svg";
  const formField = tag === "input" || tag === "textarea" || tag === "select";
  for (const [rawName, rawValue] of Object.entries(attrs ?? {})) {
    const name = String(rawName).trim();
    const value2 = rawValue == null ? "" : String(rawValue);
    if (!name) continue;
    if (!/^[A-Za-z_:][-A-Za-z0-9_:.]*$/.test(name)) {
      dropped.push({ name, why: "not a valid attribute name" });
      continue;
    }
    const lower = name.toLowerCase();
    if (/^on[a-z]/.test(lower)) {
      dropped.push({ name, why: "inline scripts don't run: use an action instead" });
      continue;
    }
    if (lower === "class" || name === "className") {
      className = value2.trim().replace(/\s+/g, " ");
      continue;
    }
    if (lower === "style") {
      const st = parseStyleAttr(value2);
      if (Object.keys(st).length) props.style = st;
      continue;
    }
    if (lower.startsWith("data-") || lower.startsWith("aria-")) {
      props[lower] = value2;
      continue;
    }
    let key = HTML_ALIASES[lower] ?? (svg2 ? SVG_CAMEL_BY_LOWER.get(lower) : void 0) ?? (name.includes("-") && svg2 ? name.replace(/-([a-z])/g, (_m, c) => c.toUpperCase()) : name.includes(":") ? name : /[A-Z]/.test(name) ? name : lower);
    if (formField && key === "value") key = "defaultValue";
    if (tag === "input" && key === "checked") key = "defaultChecked";
    if (tag === "select" && key === "multiple") key = "multiple";
    if (URL_PROPS.has(key) && isScriptUrl(value2)) {
      dropped.push({ name, why: "script links are blocked" });
      continue;
    }
    if (key === "dangerouslySetInnerHTML" || key === "ref" || key === "key") {
      dropped.push({ name, why: "reserved by React" });
      continue;
    }
    if (BOOLEAN_PROPS.has(key)) {
      props[key] = !(value2 === "false" || value2 === "0");
    } else if (NUMBER_PROPS.has(key)) {
      const n = Number(value2);
      if (value2.trim() !== "" && Number.isFinite(n)) props[key] = n;
      else {
        props[key] = value2;
        typed = false;
      }
    } else props[key] = value2;
    const enumOk = ENUM_PROPS[key] ? ENUM_PROPS[key].includes(value2) : key === "type" && tag === "button" ? BUTTON_TYPES.includes(value2) : true;
    const known = SAFE_GLOBAL.has(key) || (svg2 ? SAFE_SVG.has(key) : SAFE_HTML.has(key));
    if (!known || !enumOk) typed = false;
  }
  return { props, className, typed, dropped };
}
function htmlIssues(tag, attrs, opts) {
  const out2 = [];
  const info = tagInfo(tag, opts.inSvg);
  if (BLOCKED_TAGS.has(String(tag).trim().toLowerCase())) out2.push({ level: "error", message: "<script> doesn't run inside pages. Put scripts in Custom code (head/body) or use a code component." });
  else if (info.kind === "invalid") out2.push({ level: "error", message: `"${tag}" isn't a valid tag name` });
  if (VOID_TAGS.has(info.tag) && opts.hasChildren) out2.push({ level: "warning", message: `<${info.tag}> can't hold layers: they won't show` });
  for (const d of toReactAttrs(info.tag, info.kind, attrs).dropped) out2.push({ level: "warning", message: `Attribute "${d.name}" is skipped: ${d.why}` });
  return out2;
}

// packages/core/src/cssrules.ts
var AT_OK = /^@(media|container|supports|layer)\b[^{};]*$/i;
function cleanDeclarations(css) {
  return String(css ?? "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/[{}]/g, "").split(";").map((d) => d.trim()).filter((d) => /^-{0,2}[A-Za-z_][\w-]*\s*:/.test(d)).join(";");
}
function cssRuleIssues(rule) {
  const out2 = [];
  if (/[{}<]/.test(rule.selector)) out2.push(`Selector "${rule.selector}" can't contain { } or <`);
  if (rule.at?.trim() && !AT_OK.test(rule.at.trim())) out2.push(`"${rule.at}" isn't a wrapper at-rule (use @media, @container, @supports or @layer)`);
  if (/[{}]/.test(rule.css)) out2.push("Declarations can't contain { } (one rule per block: add another rule)");
  else if (rule.css.trim() && !cleanDeclarations(rule.css)) out2.push("No declarations found (write property: value;)");
  return out2;
}
function stylesheetIssues(css) {
  const out2 = [];
  let depth = 0, quote = "", comment = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i], next = css[i + 1];
    if (comment) {
      if (ch === "*" && next === "/") {
        comment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "/" && next === "*") {
      comment = true;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (depth < 0) {
        out2.push("A } closes more than was opened");
        depth = 0;
      }
    }
  }
  if (comment) out2.push("A /* comment */ isn't closed");
  if (quote) out2.push("A quoted string isn't closed");
  if (depth > 0) out2.push(`${depth} block${depth === 1 ? " isn't" : "s aren't"} closed (missing })`);
  if (/@import\s+(url\()?\s*["']?http:/i.test(css)) out2.push("@import over http:// is blocked on https sites (use https://)");
  if (/<\/?style/i.test(css)) out2.push("Leave out <style> tags: this is plain CSS");
  return out2;
}

// packages/core/src/seo.ts
var siteOf = (p2) => p2.site ?? {};
function fillFields(text2, item, escape = (s4) => s4) {
  if (!item) return text2;
  return text2.replace(/\{([a-zA-Z_][\w]*)\}/g, (_m, k) => item[k] === void 0 || item[k] === null ? "" : escape(String(item[k])));
}
function placeholderFields(p2, pg) {
  const col = pg.collection ? p2.data.collections.find((c) => c.id === pg.collection) : void 0;
  return col ? col.fields.map((f2) => ({ key: f2.key, label: f2.label, type: f2.type })) : [];
}
var firstText = (p2, pg, prefer) => {
  const fields = placeholderFields(p2, pg);
  return (prefer.map((k) => fields.find((f2) => f2.key === k)).find(Boolean) ?? fields.find((f2) => f2.type === "text"))?.key;
};
function pageTitle(p2, pg, item) {
  const template = siteOf(p2).titleTemplate?.trim();
  const explicit = fillFields(pg.meta?.title?.trim() ?? "", item).trim();
  let base = explicit;
  if (!base && item) {
    const k = firstText(p2, pg, ["title", "name", "headline"]);
    if (k) base = String(item[k] ?? "").trim();
  }
  base ||= pg.name;
  if (pg.route === "/") return explicit || (template ? p2.name : `${pg.name} | ${p2.name}`);
  if (!template) return explicit || `${base} | ${p2.name}`;
  return template.includes("%s") ? template.replace("%s", base) : `${base} ${template}`;
}
var jsonEscape = (s4) => JSON.stringify(s4).slice(1, -1);
function structuredData(schema, item) {
  const raw = (schema ?? "").trim();
  if (!raw) return null;
  try {
    return JSON.stringify(JSON.parse(fillFields(raw, item ?? { __: "" }, jsonEscape)));
  } catch {
    return null;
  }
}
var wildcard = (from) => from.endsWith("/*");
var TITLE_MAX = 60;
var DESCRIPTION_MAX = 160;
var LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
var URL_RE = /^https?:\/\/[^\s/$.?#][^\s]*$/i;
var PATH_RE = /^\/[^\s]*$/;
function seoIssues(p2) {
  const out2 = [];
  const err = (path, message) => out2.push({ level: "error", path, message });
  const warn = (path, message) => out2.push({ level: "warning", path, message });
  const site = siteOf(p2);
  if (site.url && !URL_RE.test(site.url)) err("site.url", `Site URL "${site.url}" should look like https://example.com`);
  if (site.lang && !LANG_RE.test(site.lang)) err("site.lang", `"${site.lang}" isn't a language code (try en, hi or en-IN)`);
  if (site.themeColor && !/^#[0-9a-f]{3,8}$/i.test(site.themeColor)) warn("site.themeColor", "Theme color should be a hex color");
  if (site.titleTemplate && !site.titleTemplate.includes("%s")) warn("site.titleTemplate", 'Title template has no "%s", so every page gets the same ending without its own title in front');
  if (site.notFound) {
    const pg = p2.pages.find((x) => x.id === site.notFound);
    if (!pg) err("site.notFound", "The 404 page was deleted: pick another in Settings \u2192 SEO");
    else if (pg.collection) err("site.notFound", "A CMS page can't be the 404 page");
    else if (pg.route === "/") err("site.notFound", "The home page can't be the 404 page");
  }
  const seen = /* @__PURE__ */ new Set();
  for (const [i, r] of (site.redirects ?? []).entries()) {
    const at = `site.redirects[${i}]`;
    if (!PATH_RE.test(r.from)) err(at, `Redirect "${r.from}" must start with /`);
    else if (r.from.includes("*") && !wildcard(r.from)) err(at, `Use * only at the end of a redirect, like /blog/*`);
    if (!PATH_RE.test(r.to) && !URL_RE.test(r.to)) err(at, `Redirect target "${r.to}" must start with / or http(s)://`);
    if (r.from === r.to) err(at, `Redirect ${r.from} points at itself`);
    if (seen.has(r.from)) err(at, `Two redirects start at ${r.from}`);
    seen.add(r.from);
    if (p2.pages.some((pg) => pg.route === r.from)) warn(at, `Redirect ${r.from} hides the page at that address`);
  }
  for (const r of site.redirects ?? []) if (seen.has(r.to) && r.to !== r.from) warn("site.redirects", `${r.from} \u2192 ${r.to} \u2192 \u2026 is a redirect chain; point it at the final page`);
  if ((site.ogImage || p2.pages.some((pg) => pg.meta?.ogImage)) && !site.url) warn("site.url", "Share images need your site URL (Settings \u2192 SEO) so links show a preview");
  for (const [i, pg] of p2.pages.entries()) {
    const at = `pages[${i}].meta`;
    const m = pg.meta ?? {};
    if (m.schema?.trim() && !structuredData(m.schema)) err(`${at}.schema`, `Structured data on "${pg.name}" isn't valid JSON`);
    if (m.canonical && !URL_RE.test(m.canonical)) err(`${at}.canonical`, `Canonical URL on "${pg.name}" must be a full https:// address`);
    if (!pg.collection && pageTitle(p2, pg).length > TITLE_MAX) warn(`${at}.title`, `"${pg.name}" title is over ${TITLE_MAX} characters, search results will cut it off`);
    if (!pg.collection && (m.description ?? "").length > DESCRIPTION_MAX) warn(`${at}.description`, `"${pg.name}" description is over ${DESCRIPTION_MAX} characters`);
    if (pg.route === "/" && m.noindex) warn(`${at}.noindex`, "The home page is hidden from search engines");
  }
  return out2;
}

// packages/core/src/code.ts
var codeComponentsOf = (p2) => p2.codeComponents ?? [];
var codeComponentById = (p2, id) => codeComponentsOf(p2).find((c) => c.id === id);
function codeImports(source) {
  return [...source.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/gm)].map((m) => m[1]);
}
function codeIssues(p2) {
  const out2 = [];
  const names = /* @__PURE__ */ new Set();
  codeComponentsOf(p2).forEach((c, i) => {
    const path = `codeComponents[${i}]`;
    if (!/^[A-Z][A-Za-z0-9]*$/.test(c.name)) out2.push({ level: "error", path, message: `"${c.name}" needs a PascalCase name (like PriceTag)` });
    if (names.has(c.name)) out2.push({ level: "error", path, message: `Two code components are called ${c.name}` });
    names.add(c.name);
    if (c.module) {
      if (!p2.codeFiles?.[c.module] && !c.source) out2.push({ level: "error", path, message: `${c.name}: its imported file ${c.module} is missing` });
      return;
    }
    if (!/export\s+default\b/.test(c.source)) out2.push({ level: "error", path, message: `${c.name}: export the component as the default (export default function ${c.name}\u2026)` });
    for (const m of codeImports(c.source)) if (m !== "react") out2.push({ level: "error", path, message: `${c.name} imports "${m}": code components can only import react for now` });
    const keys = /* @__PURE__ */ new Set();
    for (const prop of c.props) {
      if (!/^[A-Za-z_$][\w$]*$/.test(prop.key)) out2.push({ level: "error", path, message: `${c.name}: prop "${prop.key}" isn't a valid name` });
      if (keys.has(prop.key)) out2.push({ level: "error", path, message: `${c.name}: two props are called "${prop.key}"` });
      keys.add(prop.key);
    }
  });
  return out2;
}

// packages/core/src/length.ts
var LENGTH_UNITS = ["px", "%", "vw", "vh", "svh", "dvh", "lvh", "vmin", "vmax", "em", "rem", "ch", "cqw", "cqh"];
var LENGTH_KEYWORDS = ["auto", "fill", "fit", "screen", "none", "min-content", "max-content"];
var LENGTH_KEYS = ["gap", "padding", "paddingX", "paddingY", "margin", "marginTop", "marginBottom", "marginX", "paddingTop", "paddingBottom", "rowGap", "columnGap", "width", "minWidth", "maxWidth", "height", "minHeight", "maxHeight", "top", "right", "bottom", "left", "rowHeight", "radius", "fontSize"];
var NUM = "-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
var UNIT_RE = new RegExp(`^(${NUM})(${[...LENGTH_UNITS].sort((a, b) => b.length - a.length).join("|")})$`);
var MATH_FN = /^(calc|min|max|clamp)\(/i;
var WORDS_OK = /* @__PURE__ */ new Set(["calc", "min", "max", "clamp", ...LENGTH_UNITS.filter((u) => u !== "%")]);
function safeCssMath(v) {
  const s4 = v.trim().replace(/\s+/g, " ");
  if (!MATH_FN.test(s4) || s4.length > 240) return null;
  if (!/^[A-Za-z0-9 .%+\-*/(),]+$/.test(s4)) return null;
  let depth = 0;
  for (const ch of s4) {
    if (ch === "(") depth++;
    else if (ch === ")" && --depth < 0) return null;
  }
  if (depth !== 0 || !s4.endsWith(")")) return null;
  const rest = s4.replace(/var\(\s*--[A-Za-z0-9_-]+\s*\)/g, "0");
  for (const w of rest.match(/[A-Za-z]+/g) ?? []) if (!WORDS_OK.has(w.toLowerCase())) return null;
  if (/--/.test(rest)) return null;
  return s4;
}
function parseLength(v) {
  if (typeof v === "number") return Number.isFinite(v) ? { kind: "px", n: v } : null;
  if (typeof v !== "string") return null;
  const s4 = v.trim();
  if (parseToken(s4)) return { kind: "token", token: s4 };
  const f2 = parseFluid(s4);
  if (f2) return { kind: "fluid", ...f2 };
  const m = UNIT_RE.exec(s4);
  if (m) return m[2] === "px" ? { kind: "px", n: Number(m[1]) } : { kind: "unit", n: Number(m[1]), unit: m[2] };
  if (LENGTH_KEYWORDS.includes(s4)) return { kind: "keyword", word: s4 };
  const e = safeCssMath(s4);
  if (e) return { kind: "math", expr: e };
  return null;
}
var unsafeCss = (v) => /[;{}<>"'\\]|\/\*|url\s*\(|expression\s*\(|@import/i.test(v);
var FLUID_DEFAULT = { from: 390, to: 1280 };
var fluidRange = (t2) => ({ from: t2?.fluid?.from ?? FLUID_DEFAULT.from, to: t2?.fluid?.to ?? FLUID_DEFAULT.to });
function lengthIssue(v) {
  if (v === void 0 || v === null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? null : "isn't a number";
  if (typeof v !== "string") return "isn't a size";
  const l = parseLength(v);
  if (l?.kind === "fluid") {
    if (l.from !== void 0 && l.to !== void 0 && l.to <= l.from) return `grows from ${l.from}px to ${l.to}px wide: the second width must be bigger`;
    return null;
  }
  if (l) return null;
  if (/^(calc|min|max|clamp)\(/i.test(v.trim())) return `"${v}" isn't CSS math Wren can ship (numbers, units, + - * / and var(--x) only)`;
  if (unsafeCss(v)) return `"${v}" can't be used as a size`;
  return null;
}
function fluidScaleIssues(t2) {
  const out2 = [];
  const f2 = t2.fluid;
  if (!f2) return out2;
  const r = fluidRange(t2);
  if (r.from < 200 || r.to > 3840) out2.push({ level: "error", path: "theme.fluid", message: "Fluid sizes grow between 200px and 3840px wide screens" });
  if (r.to <= r.from) out2.push({ level: "error", path: "theme.fluid", message: `Fluid range: the desktop width (${r.to}px) must be bigger than the phone width (${r.from}px)` });
  for (const k of ["space", "type"]) if (f2[k] !== void 0 && !(f2[k] >= 0.2 && f2[k] <= 1)) out2.push({ level: "error", path: `theme.fluid.${k}`, message: `Fluid ${k === "space" ? "spacing" : "text"} keeps 20\u2013100% on phones` });
  return out2;
}

// packages/core/src/v09b.ts
function v09bIssues(p2) {
  const out2 = [];
  const visit = (n, path, inSvg) => {
    let next = inSvg;
    for (const m of styleLengthIssues(n.style, n.responsive, path)) out2.push(m);
    if (n.type === "code.component" && !codeComponentById(p2, n.props.component)) out2.push({ level: "error", path, message: "This code component was deleted" });
    if (n.type === "layout.repeat") {
      const b = n.bind?.source ?? "";
      const sv = b.startsWith("state.") ? p2.logic.state.find((v) => v.key === b.slice(6)) : void 0;
      if (!b) out2.push({ level: "warning", path, message: "Pick a list for the repeater" });
      else if (b.startsWith("state.") && !sv) out2.push({ level: "error", path, message: `The repeater's list "${b.slice(6)}" doesn't exist` });
      else if (sv && sv.type !== "list") out2.push({ level: "error", path, message: `The repeater needs a list, but "${sv.key}" is ${sv.type === "object" ? "an object" : `a ${sv.type}`}` });
    }
    for (const [ri, r] of (n.rules ?? []).entries()) for (const m of cssRuleIssues(r)) out2.push({ level: "error", path: `${path}.rules[${ri}]`, message: `CSS rule ${r.selector.trim() || "&"}: ${m}` });
    if (n.type === "html.element" || n.type === "html.svg") {
      const tag = n.type === "html.svg" ? "svg" : String(n.props.tag ?? "div");
      for (const i of htmlIssues(tag, n.props.attrs, { hasChildren: !!n.children?.length, inSvg })) out2.push({ level: i.level, path, message: i.message });
      const info = tagInfo(tag, inSvg);
      if (info.kind === "text" && n.children?.length) out2.push({ level: "warning", path, message: "A text run can't hold layers: they won't show" });
      if (["html", "head", "body"].includes(info.tag)) out2.push({ level: "warning", path, message: `<${info.tag}> shows as a box inside the page (each page already is a document)` });
      next = info.tag === "svg" ? true : info.tag === "foreignObject" ? false : inSvg;
    }
    (n.children ?? []).forEach((c, i) => visit(c, `${path}.children[${i}]`, next));
  };
  p2.pages.forEach((pg, i) => visit(pg.root, `pages[${i}].root`, false));
  (p2.components ?? []).forEach((c, i) => visit(c.root, `components[${i}].root`, false));
  out2.push(...codeIssues(p2));
  out2.push(...fluidScaleIssues(p2.theme));
  (p2.styles ?? []).forEach((c, i) => out2.push(...styleLengthIssues(c.style, c.responsive, `styles[${i}]`)));
  for (const m of stylesheetIssues(siteOf(p2).css ?? "")) out2.push({ level: /clos/.test(m) ? "error" : "warning", path: "site.css", message: `Site stylesheet: ${m}` });
  return out2;
}
function styleLengthIssues(style, responsive, path) {
  const out2 = [];
  const check = (st, at) => {
    if (!st) return;
    for (const k of LENGTH_KEYS) {
      const m = lengthIssue(st[k]);
      if (m) out2.push({ level: "error", path: `${at}.${k}`, message: `${k}: ${m}` });
    }
  };
  check(style, `${path}.style`);
  for (const [bp, st] of Object.entries(responsive ?? {})) check(st, `${path}.responsive.${bp}`);
  return out2;
}

// packages/core/src/model.ts
function* walkSteps(steps) {
  for (const s4 of steps) {
    yield s4;
    if (s4.kind === "if") {
      yield* walkSteps(s4.then);
      yield* walkSteps(s4.else);
    }
    if (s4.kind === "repeat") yield* walkSteps(s4.steps);
    if ((s4.kind === "apiRequest" || s4.kind === "mcpTool" || s4.kind === "checkout" || s4.kind === "runFlow") && s4.onError) yield* walkSteps(s4.onError);
  }
}

// packages/core/src/oneclick.ts
var p = (key, type = "string", required = true, example) => ({ key, type, ...required ? { required } : {}, ...example ? { example } : {} });
var G = "https://www.googleapis.com/auth/";
var ONE_CLICK_ALL = [
  {
    id: "google-sheets",
    name: "Google Sheets",
    category: "data",
    color: "#1E8E3E",
    glyph: "\u25A6",
    provider: "google",
    scopes: ["openid", "email", `${G}spreadsheets`],
    baseUrl: "https://sheets.googleapis.com/v4",
    description: "Read rows into lists, add rows from forms and actions.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Read rows", method: "GET", path: "/spreadsheets/{sheetId}/values/{range}", params: [p("sheetId"), p("range", "string", true, "Sheet1!A1:F100")], itemsPath: "values" },
      { name: "Add a row", method: "POST", path: "/spreadsheets/{sheetId}/values/{range}:append", params: [p("sheetId"), p("range", "string", true, "Sheet1!A1"), p("values", "string", true, '["Ada", "ada@example.com"]')], query: [{ key: "valueInputOption", value: "USER_ENTERED" }], body: '{"values": [{values}]}' }
    ]
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    category: "scheduling",
    color: "#1A73E8",
    glyph: "31",
    provider: "google",
    scopes: ["openid", "email", `${G}calendar.events`],
    baseUrl: "https://www.googleapis.com/calendar/v3",
    description: "Show upcoming events, book slots into your calendar.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Upcoming events", method: "GET", path: "/calendars/primary/events", query: [{ key: "singleEvents", value: "true" }, { key: "orderBy", value: "startTime" }, { key: "timeMin", value: "{from}" }, { key: "maxResults", value: "20" }], params: [p("from", "string", true, "2026-11-06T00:00:00Z")], itemsPath: "items" },
      { name: "Book an event", method: "POST", path: "/calendars/primary/events", params: [p("title"), p("start", "string", true, "2026-11-10T10:00:00+05:30"), p("end", "string", true, "2026-11-10T10:30:00+05:30"), p("email", "string", false)], body: '{"summary": "{title}", "start": {"dateTime": "{start}"}, "end": {"dateTime": "{end}"}, "attendees": [{"email": "{email}"}]}' }
    ]
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "email",
    color: "#C5221F",
    glyph: "M",
    provider: "google",
    scopes: ["openid", "email", `${G}gmail.send`],
    baseUrl: "https://gmail.googleapis.com/gmail/v1",
    description: "Send email from your own Gmail: form notifications, receipts, replies.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "Send email", method: "POST", path: "/users/me/messages/send", params: [p("raw", "string", true, "base64url RFC 822 message")], body: '{"raw": "{raw}"}' }]
  },
  {
    id: "google-drive",
    name: "Google Drive",
    category: "storage",
    color: "#188038",
    glyph: "\u25B3",
    provider: "google",
    scopes: ["openid", "email", `${G}drive.file`],
    baseUrl: "https://www.googleapis.com/drive/v3",
    description: "List the files your app made, share them.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "List files", method: "GET", path: "/files", query: [{ key: "pageSize", value: "50" }, { key: "fields", value: "files(id,name,mimeType,webViewLink,modifiedTime)" }], itemsPath: "files" }]
  },
  {
    id: "ga4",
    name: "Google Analytics",
    category: "analytics",
    color: "#E37400",
    glyph: "GA",
    provider: "google",
    scopes: ["openid", "email", `${G}analytics.readonly`],
    baseUrl: "https://analyticsadmin.googleapis.com/v1beta",
    description: "Pick your GA4 property after signing in: page views + events go in automatically, and your app can read its own numbers.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Properties", method: "GET", path: "/accountSummaries", itemsPath: "accountSummaries" },
      { name: "Web streams", method: "GET", path: "/{property}/dataStreams", params: [p("property", "string", true, "properties/123456789")], itemsPath: "dataStreams" }
    ]
  },
  {
    id: "outlook",
    name: "Outlook",
    category: "email",
    color: "#0F6CBD",
    glyph: "O",
    provider: "microsoft",
    scopes: ["openid", "email", "offline_access", "User.Read", "Mail.Send", "Calendars.ReadWrite"],
    baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Send mail and book meetings from your Microsoft 365 or Outlook.com account.",
    account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Send email", method: "POST", path: "/me/sendMail", params: [p("to"), p("subject"), p("text")], body: '{"message": {"subject": "{subject}", "body": {"contentType": "Text", "content": "{text}"}, "toRecipients": [{"emailAddress": {"address": "{to}"}}]}}' },
      { name: "Upcoming events", method: "GET", path: "/me/events", query: [{ key: "$top", value: "20" }, { key: "$orderby", value: "start/dateTime" }], itemsPath: "value" }
    ]
  },
  {
    id: "onedrive-excel",
    name: "Excel (OneDrive)",
    category: "data",
    color: "#107C41",
    glyph: "X",
    provider: "microsoft",
    scopes: ["openid", "email", "offline_access", "Files.ReadWrite"],
    baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Read and add rows to an Excel table in your OneDrive.",
    account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Read table rows", method: "GET", path: "/me/drive/items/{fileId}/workbook/tables/{table}/rows", params: [p("fileId"), p("table", "string", true, "Table1")], itemsPath: "value" },
      { name: "Add a row", method: "POST", path: "/me/drive/items/{fileId}/workbook/tables/{table}/rows", params: [p("fileId"), p("table", "string", true, "Table1"), p("values", "string", true, '["Ada", 3]')], body: '{"values": [{values}]}' }
    ]
  },
  {
    id: "notion",
    name: "Notion",
    category: "data",
    color: "#2F3437",
    glyph: "N",
    provider: "notion",
    scopes: [],
    accountFrom: "workspace_name",
    baseUrl: "https://api.notion.com/v1",
    headers: [{ key: "Notion-Version", value: "2022-06-28" }],
    description: "Use a Notion database as your CMS, add pages from forms.",
    requests: [
      { name: "Query a database", method: "POST", path: "/databases/{databaseId}/query", params: [p("databaseId")], body: "{}", itemsPath: "results" },
      { name: "Add a page", method: "POST", path: "/pages", params: [p("databaseId"), p("title")], body: '{"parent": {"database_id": "{databaseId}"}, "properties": {"Name": {"title": [{"text": {"content": "{title}"}}]}}}' }
    ]
  },
  {
    id: "slack",
    name: "Slack",
    category: "chat",
    color: "#4A154B",
    glyph: "#",
    provider: "slack",
    scopes: ["chat:write", "channels:read"],
    accountFrom: "team.name",
    baseUrl: "https://slack.com/api",
    description: "Post to a channel when someone signs up, orders or fills a form.",
    requests: [
      { name: "Post a message", method: "POST", path: "/chat.postMessage", params: [p("channel", "string", true, "#general"), p("text")], body: '{"channel": "{channel}", "text": "{text}"}' },
      { name: "Channels", method: "GET", path: "/conversations.list", itemsPath: "channels" }
    ]
  },
  {
    id: "airtable",
    name: "Airtable",
    category: "data",
    color: "#2D7FF9",
    glyph: "A",
    provider: "airtable",
    scopes: ["data.records:read", "data.records:write", "schema.bases:read"],
    baseUrl: "https://api.airtable.com/v0",
    description: "Records in, records out: lists, forms, dashboards.",
    requests: [
      { name: "List records", method: "GET", path: "/{baseId}/{table}", params: [p("baseId"), p("table")], query: [{ key: "pageSize", value: "100" }], itemsPath: "records" },
      { name: "Add a record", method: "POST", path: "/{baseId}/{table}", params: [p("baseId"), p("table"), p("fields", "string", true, '{"Name": "Ada"}')], body: '{"fields": {fields}}' }
    ]
  },
  {
    id: "hubspot",
    name: "HubSpot",
    category: "crm",
    color: "#FF5C35",
    glyph: "H",
    provider: "hubspot",
    scopes: ["crm.objects.contacts.read", "crm.objects.contacts.write"],
    baseUrl: "https://api.hubapi.com",
    description: "Every signup or lead lands in your CRM as a contact.",
    requests: [
      { name: "Add a contact", method: "POST", path: "/crm/v3/objects/contacts", params: [p("email"), p("name", "string", false)], body: '{"properties": {"email": "{email}", "firstname": "{name}"}}' },
      { name: "Contacts", method: "GET", path: "/crm/v3/objects/contacts", query: [{ key: "limit", value: "50" }], itemsPath: "results" }
    ]
  },
  {
    id: "mailchimp",
    name: "Mailchimp",
    category: "email",
    color: "#C99A2E",
    glyph: "\u2709",
    provider: "mailchimp",
    scopes: [],
    baseUrl: "https://us1.api.mailchimp.com/3.0",
    baseFrom: { field: "meta.api_endpoint", suffix: "/3.0", pattern: "^https://[a-z0-9]+\\.api\\.mailchimp\\.com$" },
    accountFrom: "meta.login.email",
    description: "Newsletter signups go straight into your audience.",
    requests: [
      { name: "Audiences", method: "GET", path: "/lists", itemsPath: "lists" },
      { name: "Subscribe", method: "POST", path: "/lists/{listId}/members", params: [p("listId"), p("email")], body: '{"email_address": "{email}", "status": "subscribed"}' }
    ]
  },
  {
    id: "calendly",
    name: "Calendly",
    category: "scheduling",
    color: "#006BFF",
    glyph: "C",
    provider: "calendly",
    scopes: ["users:read", "event_types:read", "scheduled_events:read"],
    baseUrl: "https://api.calendly.com",
    description: "Show your event types and upcoming bookings.",
    account: { path: "https://api.calendly.com/users/me", field: "resource.email" },
    requests: [
      { name: "Me", method: "GET", path: "/users/me" },
      { name: "Event types", method: "GET", path: "/event_types", params: [p("user", "string", true, "https://api.calendly.com/users/\u2026")], query: [{ key: "user", value: "{user}" }], itemsPath: "collection" },
      { name: "Upcoming bookings", method: "GET", path: "/scheduled_events", params: [p("user", "string", true, "https://api.calendly.com/users/\u2026")], query: [{ key: "user", value: "{user}" }, { key: "status", value: "active" }, { key: "sort", value: "start_time:asc" }], itemsPath: "collection" }
    ]
  },
  {
    id: "zoom",
    name: "Zoom",
    category: "video",
    color: "#0B5CFF",
    glyph: "Z",
    provider: "zoom",
    scopes: ["meeting:write:meeting", "meeting:read:list_meetings"],
    baseUrl: "https://api.zoom.us/v2",
    description: "Create a meeting link when someone books.",
    account: { path: "https://api.zoom.us/v2/users/me", field: "email" },
    requests: [
      { name: "Create meeting", method: "POST", path: "/users/me/meetings", params: [p("topic"), p("start", "string", true, "2026-11-10T10:00:00Z"), p("minutes", "number", false, "30")], body: '{"topic": "{topic}", "type": 2, "start_time": "{start}", "duration": {minutes}}' },
      { name: "Meetings", method: "GET", path: "/users/me/meetings", itemsPath: "meetings" }
    ]
  },
  {
    id: "dropbox",
    name: "Dropbox",
    category: "storage",
    color: "#0061FE",
    glyph: "\u25C6",
    provider: "dropbox",
    scopes: ["files.content.read", "files.metadata.read"],
    baseUrl: "https://api.dropboxapi.com/2",
    description: "List and link files from a Dropbox folder.",
    requests: [{ name: "List a folder", method: "POST", path: "/files/list_folder", params: [p("path", "string", false, "")], body: '{"path": "{path}"}', itemsPath: "entries" }]
  },
  {
    id: "github",
    name: "GitHub",
    category: "api",
    color: "#24292F",
    glyph: "GH",
    provider: "github",
    scopes: ["read:user", "repo"],
    baseUrl: "https://api.github.com",
    headers: [{ key: "Accept", value: "application/vnd.github+json" }],
    description: "Show repos and issues, file an issue from a feedback form.",
    account: { path: "https://api.github.com/user", field: "login" },
    requests: [
      { name: "Issues", method: "GET", path: "/repos/{owner}/{repo}/issues", params: [p("owner"), p("repo")] },
      { name: "File an issue", method: "POST", path: "/repos/{owner}/{repo}/issues", params: [p("owner"), p("repo"), p("title"), p("body", "string", false)], body: '{"title": "{title}", "body": "{body}"}' }
    ]
  },
  {
    id: "linear",
    name: "Linear",
    category: "automation",
    color: "#5E6AD2",
    glyph: "L",
    provider: "linear",
    scopes: ["read", "write"],
    baseUrl: "https://api.linear.app/graphql",
    description: "Bug reports and feature requests become Linear issues.",
    requests: [{ name: "Create issue", method: "POST", path: "", params: [p("teamId"), p("title"), p("description", "string", false)], body: '{"query": "mutation($t: String!, $ti: String!, $d: String) { issueCreate(input: {teamId: $t, title: $ti, description: $d}) { issue { id url } } }", "variables": {"t": "{teamId}", "ti": "{title}", "d": "{description}"}}' }]
  },
  {
    id: "typeform",
    name: "Typeform",
    category: "data",
    color: "#262627",
    glyph: "T",
    provider: "typeform",
    scopes: ["forms:read", "responses:read", "accounts:read", "offline"],
    baseUrl: "https://api.typeform.com",
    account: { path: "https://api.typeform.com/me", field: "email" },
    description: "Pull form responses into lists and dashboards.",
    requests: [
      { name: "Forms", method: "GET", path: "/forms", itemsPath: "items" },
      { name: "Responses", method: "GET", path: "/forms/{formId}/responses", params: [p("formId")], itemsPath: "items" }
    ]
  },
  {
    id: "asana",
    name: "Asana",
    category: "automation",
    color: "#F06A6A",
    glyph: "\u25CE",
    provider: "asana",
    scopes: [],
    baseUrl: "https://app.asana.com/api/1.0",
    description: "Turn form entries into tasks in a project.",
    account: { path: "https://app.asana.com/api/1.0/users/me", field: "data.email" },
    requests: [{ name: "Create task", method: "POST", path: "/tasks", params: [p("projectId"), p("name"), p("notes", "string", false)], body: '{"data": {"projects": ["{projectId}"], "name": "{name}", "notes": "{notes}"}}' }]
  },
  {
    id: "zoho-crm",
    name: "Zoho CRM",
    category: "crm",
    color: "#E42527",
    glyph: "Zo",
    provider: "zoho",
    scopes: ["ZohoCRM.modules.ALL", "ZohoCRM.users.READ"],
    baseUrl: "https://www.zohoapis.in/crm/v6",
    baseFrom: { field: "api_domain", suffix: "/crm/v6", pattern: "^https://www\\.zohoapis\\.(com|in|eu|com\\.au|jp|ca|sa)$" },
    description: "Leads from your app go straight into Zoho CRM (India, US, EU data centres).",
    requests: [{ name: "Add a lead", method: "POST", path: "/Leads", params: [p("lastName"), p("email"), p("company", "string", false)], body: '{"data": [{"Last_Name": "{lastName}", "Email": "{email}", "Company": "{company}"}]}' }]
  },
  // ---- v1.0n: the catalog fills out (social, video, chat, CRM, work, design, finance, commerce, storage, dev, email marketing, SMS, AI) ----
  {
    id: "linkedin",
    name: "LinkedIn",
    category: "social",
    color: "#0A66C2",
    glyph: "in",
    provider: "linkedin",
    scopes: ["openid", "profile", "email", "w_member_social"],
    baseUrl: "https://api.linkedin.com",
    headers: [{ key: "LinkedIn-Version", value: "202410" }, { key: "X-Restli-Protocol-Version", value: "2.0.0" }],
    description: "Share launches and posts to your LinkedIn from an action.",
    account: { path: "https://api.linkedin.com/v2/userinfo", field: "email" },
    requests: [
      { name: "Me", method: "GET", path: "/v2/userinfo" },
      { name: "Share a post", method: "POST", path: "/rest/posts", params: [p("personId", "string", true, "the sub from Me"), p("text")], body: '{"author": "urn:li:person:{personId}", "commentary": "{text}", "visibility": "PUBLIC", "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []}, "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": false}' }
    ]
  },
  {
    id: "x",
    name: "X (Twitter)",
    category: "social",
    color: "#14171A",
    glyph: "\u{1D54F}",
    provider: "x",
    scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
    baseUrl: "https://api.x.com/2",
    description: "Post from your account, show your latest posts.",
    account: { path: "https://api.x.com/2/users/me", field: "data.username" },
    requests: [
      { name: "Me", method: "GET", path: "/users/me" },
      { name: "Post", method: "POST", path: "/tweets", params: [p("text")], body: '{"text": "{text}"}' },
      { name: "My posts", method: "GET", path: "/users/{userId}/tweets", params: [p("userId", "string", true, "data.id from Me")], query: [{ key: "max_results", value: "10" }, { key: "tweet.fields", value: "created_at,public_metrics" }], itemsPath: "data" }
    ]
  },
  {
    id: "instagram",
    name: "Instagram",
    category: "social",
    color: "#C13584",
    glyph: "\u25CE",
    provider: "facebook",
    scopes: ["instagram_basic", "pages_show_list", "business_management"],
    baseUrl: "https://graph.facebook.com/v21.0",
    description: "Your Instagram posts as a live feed or gallery (business and creator accounts).",
    account: { path: "https://graph.facebook.com/v21.0/me", field: "name" },
    requests: [
      { name: "Accounts", method: "GET", path: "/me/accounts", query: [{ key: "fields", value: "name,instagram_business_account{id,username}" }], itemsPath: "data" },
      { name: "Posts", method: "GET", path: "/{igUserId}/media", params: [p("igUserId", "string", true, "instagram_business_account.id")], query: [{ key: "fields", value: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp" }, { key: "limit", value: "24" }], itemsPath: "data" }
    ]
  },
  {
    id: "facebook-pages",
    name: "Facebook Pages",
    category: "social",
    color: "#1877F2",
    glyph: "f",
    provider: "facebook",
    scopes: ["pages_show_list", "pages_read_engagement"],
    baseUrl: "https://graph.facebook.com/v21.0",
    description: "Find your Pages and show what they're about on your site.",
    account: { path: "https://graph.facebook.com/v21.0/me", field: "name" },
    requests: [{ name: "Your pages", method: "GET", path: "/me/accounts", query: [{ key: "fields", value: "id,name,category,fan_count,link,picture" }], itemsPath: "data" }]
  },
  {
    id: "pinterest",
    name: "Pinterest",
    category: "social",
    color: "#BD081C",
    glyph: "P",
    provider: "pinterest",
    scopes: ["boards:read", "pins:read", "user_accounts:read"],
    baseUrl: "https://api.pinterest.com/v5",
    description: "Boards and pins as galleries and mood boards.",
    account: { path: "https://api.pinterest.com/v5/user_account", field: "username" },
    requests: [
      { name: "Boards", method: "GET", path: "/boards", itemsPath: "items" },
      { name: "Pins on a board", method: "GET", path: "/boards/{boardId}/pins", params: [p("boardId")], itemsPath: "items" }
    ]
  },
  {
    id: "reddit",
    name: "Reddit",
    category: "social",
    color: "#FF4500",
    glyph: "r",
    provider: "reddit",
    scopes: ["identity", "read"],
    baseUrl: "https://oauth.reddit.com",
    account: { path: "https://oauth.reddit.com/api/v1/me", field: "name" },
    description: "Top posts from a community, for a news or community page.",
    requests: [{ name: "Community posts", method: "GET", path: "/r/{community}/{sort}", params: [p("community", "string", true, "webdev"), p("sort", "string", true, "hot")], query: [{ key: "limit", value: "25" }], itemsPath: "data.children" }]
  },
  {
    id: "youtube",
    name: "YouTube",
    category: "video",
    color: "#C4302B",
    glyph: "\u25B6",
    provider: "google",
    scopes: ["openid", "email", `${G}youtube.readonly`],
    baseUrl: "https://www.googleapis.com/youtube/v3",
    description: "Your channel's videos and playlists as a live video grid.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "My channel", method: "GET", path: "/channels", query: [{ key: "part", value: "snippet,contentDetails,statistics" }, { key: "mine", value: "true" }], itemsPath: "items" },
      { name: "Playlist videos", method: "GET", path: "/playlistItems", params: [p("playlistId", "string", true, "contentDetails.relatedPlaylists.uploads")], query: [{ key: "part", value: "snippet,contentDetails" }, { key: "maxResults", value: "50" }, { key: "playlistId", value: "{playlistId}" }], itemsPath: "items" }
    ]
  },
  {
    id: "vimeo",
    name: "Vimeo",
    category: "video",
    color: "#1AB7EA",
    glyph: "V",
    provider: "vimeo",
    scopes: ["public", "private"],
    baseUrl: "https://api.vimeo.com",
    headers: [{ key: "Accept", value: "application/vnd.vimeo.*+json;version=3.4" }],
    description: "Your Vimeo videos, ready to drop into pages.",
    account: { path: "https://api.vimeo.com/me", field: "name" },
    requests: [{ name: "My videos", method: "GET", path: "/me/videos", query: [{ key: "per_page", value: "50" }, { key: "fields", value: "uri,name,description,link,duration,pictures.base_link,player_embed_url" }], itemsPath: "data" }]
  },
  {
    id: "teams",
    name: "Microsoft Teams",
    category: "chat",
    color: "#5B5FC7",
    glyph: "T",
    provider: "microsoft",
    scopes: ["openid", "email", "offline_access", "Team.ReadBasic.All", "Channel.ReadBasic.All", "ChannelMessage.Send"],
    baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Post to a Teams channel when something happens in your app.",
    account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Your teams", method: "GET", path: "/me/joinedTeams", itemsPath: "value" },
      { name: "Channels", method: "GET", path: "/teams/{teamId}/channels", params: [p("teamId")], itemsPath: "value" },
      { name: "Post to a channel", method: "POST", path: "/teams/{teamId}/channels/{channelId}/messages", params: [p("teamId"), p("channelId"), p("text")], body: '{"body": {"content": "{text}"}}' }
    ]
  },
  {
    id: "intercom",
    name: "Intercom",
    category: "chat",
    color: "#1F8DED",
    glyph: "\u2630",
    provider: "intercom",
    scopes: [],
    baseUrl: "https://api.intercom.io",
    headers: [{ key: "Intercom-Version", value: "2.11" }, { key: "Accept", value: "application/json" }],
    description: "Signups become Intercom leads your team can talk to.",
    account: { path: "https://api.intercom.io/me", field: "email" },
    requests: [
      { name: "Contacts", method: "GET", path: "/contacts", itemsPath: "data" },
      { name: "Add a lead", method: "POST", path: "/contacts", params: [p("email"), p("name", "string", false)], body: '{"role": "lead", "email": "{email}", "name": "{name}"}' }
    ]
  },
  {
    id: "salesforce",
    name: "Salesforce",
    category: "crm",
    color: "#00A1E0",
    glyph: "SF",
    provider: "salesforce",
    scopes: ["api", "refresh_token"],
    baseUrl: "https://login.my.salesforce.com/services/data/v61.0",
    baseFrom: { field: "instance_url", suffix: "/services/data/v61.0", pattern: "^https://[a-z0-9-]+(\\.[a-z0-9-]+)*\\.my\\.salesforce\\.com$" },
    description: "Leads from your forms land in Salesforce; show records with a query.",
    requests: [
      { name: "Add a lead", method: "POST", path: "/sobjects/Lead", params: [p("lastName"), p("company"), p("email", "string", false)], body: '{"LastName": "{lastName}", "Company": "{company}", "Email": "{email}"}' },
      { name: "Query", method: "GET", path: "/query", params: [p("soql", "string", true, "SELECT Id, Name FROM Account LIMIT 50")], query: [{ key: "q", value: "{soql}" }], itemsPath: "records" }
    ]
  },
  {
    id: "pipedrive",
    name: "Pipedrive",
    category: "crm",
    color: "#1A1A1A",
    glyph: "pd",
    provider: "pipedrive",
    scopes: [],
    baseUrl: "https://api.pipedrive.com/api/v1",
    baseFrom: { field: "api_domain", suffix: "/api/v1", pattern: "^https://[a-z0-9-]+\\.pipedrive\\.com$" },
    description: "New people and deals in your pipeline, straight from your app.",
    requests: [
      { name: "People", method: "GET", path: "/persons", itemsPath: "data" },
      { name: "Add a person", method: "POST", path: "/persons", params: [p("name"), p("email", "string", false)], body: '{"name": "{name}", "email": [{"value": "{email}", "primary": true}]}' },
      { name: "Add a deal", method: "POST", path: "/deals", params: [p("title"), p("value", "number", false)], body: '{"title": "{title}", "value": {value}}' }
    ]
  },
  {
    id: "clickup",
    name: "ClickUp",
    category: "automation",
    color: "#7B68EE",
    glyph: "\u2713",
    provider: "clickup",
    scopes: [],
    baseUrl: "https://api.clickup.com/api/v2",
    description: "Form entries, bug reports and orders become ClickUp tasks; show a list's tasks on a page.",
    account: { path: "https://api.clickup.com/api/v2/user", field: "user.email" },
    requests: [
      { name: "Workspaces", method: "GET", path: "/team", itemsPath: "teams" },
      { name: "Tasks in a list", method: "GET", path: "/list/{listId}/task", params: [p("listId")], itemsPath: "tasks" },
      { name: "Create task", method: "POST", path: "/list/{listId}/task", params: [p("listId"), p("name"), p("description", "string", false)], body: '{"name": "{name}", "description": "{description}"}' }
    ]
  },
  {
    id: "jira",
    name: "Jira",
    category: "automation",
    color: "#1868DB",
    glyph: "J",
    provider: "atlassian",
    scopes: ["read:jira-work", "write:jira-work", "read:jira-user", "offline_access"],
    baseUrl: "https://api.atlassian.com",
    description: "Bug reports become Jira issues; show issues from a search.",
    requests: [
      { name: "Sites", method: "GET", path: "/oauth/token/accessible-resources" },
      { name: "Create issue", method: "POST", path: "/ex/jira/{cloudId}/rest/api/3/issue", params: [p("cloudId", "string", true, "id from Sites"), p("projectKey", "string", true, "WEB"), p("summary"), p("type", "string", false, "Task")], body: '{"fields": {"project": {"key": "{projectKey}"}, "summary": "{summary}", "issuetype": {"name": "{type}"}}}' },
      { name: "Search issues", method: "GET", path: "/ex/jira/{cloudId}/rest/api/3/search/jql", params: [p("cloudId"), p("jql", "string", true, "project = WEB ORDER BY created DESC")], query: [{ key: "jql", value: "{jql}" }, { key: "fields", value: "summary,status,assignee" }], itemsPath: "issues" }
    ]
  },
  {
    id: "monday",
    name: "monday.com",
    category: "automation",
    color: "#FF3D57",
    glyph: "m",
    provider: "monday",
    scopes: ["boards:read", "boards:write"],
    baseUrl: "https://api.monday.com/v2",
    headers: [{ key: "API-Version", value: "2024-10" }],
    description: "Add items to a board from forms; show boards on a page.",
    requests: [
      { name: "Boards", method: "POST", path: "", body: '{"query": "{ boards(limit: 50) { id name items_count } }"}', itemsPath: "data.boards" },
      { name: "Add an item", method: "POST", path: "", params: [p("boardId"), p("name")], body: '{"query": "mutation ($b: ID!, $n: String!) { create_item (board_id: $b, item_name: $n) { id } }", "variables": {"b": "{boardId}", "n": "{name}"}}' }
    ]
  },
  {
    id: "todoist",
    name: "Todoist",
    category: "automation",
    color: "#E44332",
    glyph: "\u2611",
    provider: "todoist",
    scopes: ["data:read_write"],
    baseUrl: "https://api.todoist.com/api/v1",
    description: "Add tasks from your app, show what's due.",
    requests: [
      { name: "Tasks", method: "GET", path: "/tasks", itemsPath: "results" },
      { name: "Add a task", method: "POST", path: "/tasks", params: [p("content"), p("due", "string", false, "tomorrow 9am")], body: '{"content": "{content}", "due_string": "{due}"}' }
    ]
  },
  {
    id: "figma",
    name: "Figma",
    category: "design",
    color: "#A259FF",
    glyph: "F",
    provider: "figma",
    scopes: ["file_content:read", "current_user:read"],
    baseUrl: "https://api.figma.com/v1",
    description: "Pull frames out of a Figma file as images.",
    account: { path: "https://api.figma.com/v1/me", field: "email" },
    requests: [
      { name: "A file", method: "GET", path: "/files/{fileKey}", params: [p("fileKey")], query: [{ key: "depth", value: "2" }] },
      { name: "Export frames", method: "GET", path: "/images/{fileKey}", params: [p("fileKey"), p("ids", "string", true, "1:2,1:3")], query: [{ key: "ids", value: "{ids}" }, { key: "format", value: "png" }, { key: "scale", value: "2" }] }
    ]
  },
  {
    id: "canva",
    name: "Canva",
    category: "design",
    color: "#00C4CC",
    glyph: "C",
    provider: "canva",
    scopes: ["design:meta:read", "design:content:read"],
    baseUrl: "https://api.canva.com/rest/v1",
    description: "Your Canva designs with their thumbnails, ready to use.",
    requests: [{ name: "Your designs", method: "GET", path: "/designs", itemsPath: "items" }]
  },
  {
    id: "miro",
    name: "Miro",
    category: "design",
    color: "#E6B800",
    glyph: "M",
    provider: "miro",
    scopes: ["boards:read", "boards:write"],
    baseUrl: "https://api.miro.com/v2",
    description: "Ideas from a form become sticky notes on a board.",
    requests: [
      { name: "Boards", method: "GET", path: "/boards", itemsPath: "data" },
      { name: "Add a sticky note", method: "POST", path: "/boards/{boardId}/sticky_notes", params: [p("boardId"), p("text")], body: '{"data": {"content": "{text}"}}' }
    ]
  },
  {
    id: "webflow",
    name: "Webflow CMS",
    category: "data",
    color: "#146EF5",
    glyph: "W",
    provider: "webflow",
    scopes: ["sites:read", "cms:read", "cms:write"],
    baseUrl: "https://api.webflow.com/v2",
    description: "Read or add Webflow CMS items (handy when moving a site over).",
    requests: [
      { name: "Sites", method: "GET", path: "/sites", itemsPath: "sites" },
      { name: "Collections", method: "GET", path: "/sites/{siteId}/collections", params: [p("siteId")], itemsPath: "collections" },
      { name: "Collection items", method: "GET", path: "/collections/{collectionId}/items", params: [p("collectionId")], itemsPath: "items" }
    ]
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    category: "finance",
    color: "#2CA01C",
    glyph: "qb",
    provider: "quickbooks",
    scopes: ["com.intuit.quickbooks.accounting"],
    baseUrl: "https://quickbooks.api.intuit.com/v3",
    headers: [{ key: "Accept", value: "application/json" }],
    description: "Customers and invoices from your books, new customers from your app.",
    requests: [
      { name: "Customers", method: "GET", path: "/company/{realmId}/query", params: [p("realmId", "string", true, "your company ID")], query: [{ key: "query", value: "select * from Customer maxresults 100" }], itemsPath: "QueryResponse.Customer" },
      { name: "Invoices", method: "GET", path: "/company/{realmId}/query", params: [p("realmId")], query: [{ key: "query", value: "select * from Invoice maxresults 100" }], itemsPath: "QueryResponse.Invoice" },
      { name: "Add a customer", method: "POST", path: "/company/{realmId}/customer", params: [p("realmId"), p("name"), p("email", "string", false)], body: '{"DisplayName": "{name}", "PrimaryEmailAddr": {"Address": "{email}"}}' }
    ]
  },
  {
    id: "square",
    name: "Square",
    category: "commerce",
    color: "#3E4348",
    glyph: "\u25A2",
    provider: "square",
    scopes: ["MERCHANT_PROFILE_READ", "ITEMS_READ", "ORDERS_READ", "CUSTOMERS_READ", "CUSTOMERS_WRITE"],
    baseUrl: "https://connect.squareup.com/v2",
    headers: [{ key: "Square-Version", value: "2024-10-17" }],
    description: "Your Square catalog and customers: show items on your site, add customers from it.",
    requests: [
      { name: "Locations", method: "GET", path: "/locations", itemsPath: "locations" },
      { name: "Catalog items", method: "GET", path: "/catalog/list", query: [{ key: "types", value: "ITEM" }], itemsPath: "objects" },
      { name: "Add a customer", method: "POST", path: "/customers", params: [p("email"), p("name", "string", false)], body: '{"email_address": "{email}", "given_name": "{name}"}' }
    ]
  },
  {
    id: "gumroad",
    name: "Gumroad",
    category: "commerce",
    color: "#FF90E8",
    glyph: "G",
    provider: "gumroad",
    scopes: ["view_sales"],
    baseUrl: "https://api.gumroad.com/v2",
    description: "Your Gumroad products and sales on your own site.",
    account: { path: "https://api.gumroad.com/v2/user", field: "user.email" },
    requests: [
      { name: "Products", method: "GET", path: "/products", itemsPath: "products" },
      { name: "Sales", method: "GET", path: "/sales", itemsPath: "sales" }
    ]
  },
  {
    id: "box",
    name: "Box",
    category: "storage",
    color: "#0061D5",
    glyph: "box",
    provider: "box",
    scopes: [],
    baseUrl: "https://api.box.com/2.0",
    description: "List and link files from a Box folder.",
    account: { path: "https://api.box.com/2.0/users/me", field: "login" },
    requests: [{ name: "Folder items", method: "GET", path: "/folders/{folderId}/items", params: [p("folderId", "string", true, "0")], query: [{ key: "fields", value: "id,name,type,size,modified_at,shared_link" }], itemsPath: "entries" }]
  },
  {
    id: "onedrive",
    name: "OneDrive",
    category: "storage",
    color: "#0364B8",
    glyph: "\u2601",
    provider: "microsoft",
    scopes: ["openid", "email", "offline_access", "Files.Read"],
    baseUrl: "https://graph.microsoft.com/v1.0",
    description: "List and link files from your OneDrive.",
    account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [{ name: "Files", method: "GET", path: "/me/drive/root/children", itemsPath: "value" }]
  },
  {
    id: "gitlab",
    name: "GitLab",
    category: "api",
    color: "#E24329",
    glyph: "GL",
    provider: "gitlab",
    scopes: ["read_user", "api"],
    baseUrl: "https://gitlab.com/api/v4",
    description: "Show projects and issues, open an issue from a feedback form.",
    account: { path: "https://gitlab.com/api/v4/user", field: "username" },
    requests: [
      { name: "Projects", method: "GET", path: "/projects", query: [{ key: "membership", value: "true" }, { key: "per_page", value: "50" }] },
      { name: "Open an issue", method: "POST", path: "/projects/{projectId}/issues", params: [p("projectId"), p("title"), p("description", "string", false)], body: '{"title": "{title}", "description": "{description}"}' }
    ]
  },
  {
    id: "constant-contact",
    name: "Constant Contact",
    category: "email",
    color: "#1856ED",
    glyph: "cc",
    provider: "constant-contact",
    scopes: ["contact_data", "offline_access"],
    baseUrl: "https://api.cc.email/v3",
    description: "Newsletter signups join your Constant Contact lists.",
    requests: [
      { name: "Lists", method: "GET", path: "/contact_lists", itemsPath: "lists" },
      { name: "Subscribe", method: "POST", path: "/contacts/sign_up_form", params: [p("email"), p("listId")], body: '{"email_address": "{email}", "list_memberships": ["{listId}"]}' }
    ]
  },
  {
    id: "kit",
    name: "Kit (ConvertKit)",
    category: "email",
    color: "#FB6970",
    glyph: "K",
    provider: "kit",
    scopes: ["public"],
    baseUrl: "https://api.kit.com/v4",
    description: "Grow your Kit list from any form.",
    requests: [
      { name: "Subscribers", method: "GET", path: "/subscribers", itemsPath: "subscribers" },
      { name: "Add a subscriber", method: "POST", path: "/subscribers", params: [p("email"), p("name", "string", false)], body: '{"email_address": "{email}", "first_name": "{name}"}' }
    ]
  },
  {
    id: "klaviyo",
    name: "Klaviyo",
    category: "email",
    color: "#232426",
    glyph: "k",
    provider: "klaviyo",
    scopes: ["profiles:read", "profiles:write", "lists:read", "lists:write", "subscriptions:write"],
    baseUrl: "https://a.klaviyo.com/api",
    headers: [{ key: "revision", value: "2024-10-15" }, { key: "Accept", value: "application/vnd.api+json" }],
    description: "Shoppers and signups become Klaviyo profiles for your flows.",
    requests: [
      { name: "Lists", method: "GET", path: "/lists", itemsPath: "data" },
      { name: "Add a profile", method: "POST", path: "/profiles", params: [p("email"), p("name", "string", false)], body: '{"data": {"type": "profile", "attributes": {"email": "{email}", "first_name": "{name}"}}}' }
    ]
  },
  {
    id: "ringcentral",
    name: "RingCentral SMS",
    category: "sms",
    color: "#F58220",
    glyph: "\u260E",
    provider: "ringcentral",
    scopes: [],
    baseUrl: "https://platform.ringcentral.com/restapi/v1.0",
    description: "Text people from your app: booking reminders, order updates, codes.",
    requests: [
      { name: "My numbers", method: "GET", path: "/account/~/extension/~/phone-number", itemsPath: "records" },
      { name: "Send SMS", method: "POST", path: "/account/~/extension/~/sms", params: [p("from", "string", true, "+14155550100"), p("to"), p("text")], body: '{"from": {"phoneNumber": "{from}"}, "to": [{"phoneNumber": "{to}"}], "text": "{text}"}' }
    ]
  },
  {
    id: "acuity",
    name: "Acuity Scheduling",
    category: "scheduling",
    color: "#1D2B36",
    glyph: "Ac",
    provider: "acuity",
    scopes: ["api-v1"],
    baseUrl: "https://acuityscheduling.com/api/v1",
    description: "Show appointment types and upcoming bookings.",
    account: { path: "https://acuityscheduling.com/api/v1/me", field: "email" },
    requests: [
      { name: "Appointment types", method: "GET", path: "/appointment-types" },
      { name: "Appointments", method: "GET", path: "/appointments", query: [{ key: "max", value: "50" }] }
    ]
  },
  {
    id: "hugging-face",
    name: "Hugging Face",
    category: "ai",
    color: "#E8A400",
    glyph: "\u{1F917}",
    provider: "huggingface",
    scopes: ["openid", "profile", "inference-api"],
    baseUrl: "https://router.huggingface.co/v1",
    description: "Run open models (chat, summaries, classification) on your own Hugging Face account.",
    account: { path: "https://huggingface.co/oauth/userinfo", field: "preferred_username" },
    requests: [{ name: "Chat", method: "POST", path: "/chat/completions", params: [p("model", "string", true, "meta-llama/Llama-3.1-8B-Instruct"), p("prompt")], body: '{"model": "{model}", "messages": [{"role": "user", "content": "{prompt}"}], "max_tokens": 400}' }]
  },
  // ---- v1.0f: payments (Store → Payments) ----
  {
    id: "stripe",
    name: "Stripe",
    category: "payments",
    role: "payment",
    color: "#635BFF",
    glyph: "S",
    provider: "stripe",
    scopes: ["read_write"],
    baseUrl: "https://api.stripe.com/v1",
    description: "Take cards, wallets and subscriptions in your own Stripe account. Sign in or create one in the same window.",
    account: { path: "https://api.stripe.com/v1/account", field: "email" },
    keep: { stripe_user_id: "accountId", stripe_publishable_key: "publicKey", livemode: "live" },
    requests: [
      { name: "Balance", method: "GET", path: "/balance", itemsPath: "available" },
      { name: "Recent payments", method: "GET", path: "/payment_intents", query: [{ key: "limit", value: "20" }], itemsPath: "data" }
    ]
  },
  {
    id: "razorpay",
    name: "Razorpay",
    category: "payments",
    role: "payment",
    color: "#0C2451",
    glyph: "R",
    provider: "razorpay",
    scopes: ["read_write"],
    baseUrl: "https://api.razorpay.com/v1",
    description: "UPI, cards, netbanking and wallets for India, from your own Razorpay account.",
    accountFrom: "razorpay_account_id",
    keep: { public_token: "publicKey", razorpay_account_id: "accountId" },
    requests: [{ name: "Recent payments", method: "GET", path: "/payments", query: [{ key: "count", value: "20" }], itemsPath: "items" }]
  },
  {
    id: "paypal",
    name: "PayPal",
    category: "payments",
    role: "payment",
    color: "#003087",
    glyph: "P",
    provider: "paypal",
    scopes: [],
    baseUrl: "https://api-m.paypal.com",
    description: "PayPal + Pay Later, paid straight into your own PayPal business account.",
    accountFrom: "email",
    keep: { merchant_id: "accountId" },
    requests: []
  },
  // ---- v1.0f: backends (Users → Sign-in backend, Store → orders) ----
  {
    id: "supabase",
    name: "Supabase",
    category: "backend",
    role: "backend",
    color: "#3ECF8E",
    glyph: "\u26A1",
    provider: "supabase",
    scopes: [],
    baseUrl: "https://api.supabase.com/v1",
    description: "Sign-in, database and storage. Pick a project and Wren fills in its address + keys and sets up the tables.",
    requests: [{ name: "Projects", method: "GET", path: "/projects" }]
  },
  {
    id: "firebase",
    name: "Firebase",
    category: "backend",
    role: "backend",
    color: "#FFA000",
    glyph: "\u{1F525}",
    provider: "google",
    scopes: ["openid", "email", `${G}firebase`, `${G}firebase.messaging`],
    baseUrl: "https://firebase.googleapis.com/v1beta1",
    description: "Google's app backend: sign-in + data. Pick a project and Wren fills in its web app settings.",
    account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "Projects", method: "GET", path: "/projects", itemsPath: "results" }]
  }
];
var LOGO_PENDING = ["canva", "klaviyo", "ringcentral", "constant-contact", "acuity"];
var ONE_CLICK = ONE_CLICK_ALL.filter((t2) => !LOGO_PENDING.includes(t2.id));

// packages/core/src/integrations.ts
var INTEGRATIONS = [
  ...ONE_CLICK.map((t2) => ({ id: t2.id, name: t2.name, category: t2.category, kind: "api", auth: "oauth", oneClick: true, color: t2.color, glyph: t2.glyph, description: t2.description })),
  {
    id: "rest",
    name: "Custom API",
    category: "api",
    kind: "api",
    auth: "custom",
    multiple: true,
    color: "#3B6E8F",
    glyph: "{}",
    description: "Any other HTTP API, for developers: your own OAuth 2 app, or a key when the API has no OAuth. Services in this catalog connect in one click instead."
  },
  {
    id: "graphql",
    name: "GraphQL API",
    category: "api",
    kind: "graphql",
    auth: "custom",
    multiple: true,
    color: "#9B3D7A",
    glyph: "\u25C7",
    description: "Any GraphQL endpoint: saved queries + mutations with variables, used like any other request."
  },
  {
    id: "webhook",
    name: "Webhook",
    category: "automation",
    kind: "webhook",
    auth: "none",
    color: "#5E6A7D",
    glyph: "\u21AF",
    description: "Send form entries to Zapier, Make, n8n or your own server.",
    settings: [{ key: "url", label: "Webhook URL", placeholder: "https://hooks.zapier.com/\u2026", required: true }]
  },
  {
    id: "mcp",
    name: "MCP server",
    category: "ai",
    kind: "mcp",
    auth: "custom",
    multiple: true,
    color: "#6B5B95",
    glyph: "\u2318",
    description: "Any MCP server (Linear, Notion, Stripe, GitHub, your own\u2026): use its tools from actions in the studio and in exported apps. Signs in with the server's own OAuth when it has it."
  },
  {
    id: "google-analytics",
    name: "Google Analytics 4 (ID only)",
    category: "analytics",
    kind: "snippet",
    auth: "none",
    legacy: true,
    color: "#C77C2E",
    glyph: "GA",
    description: "Page views + events in GA4. Only a public measurement ID: nothing to sign in to.",
    settings: [{ key: "measurementId", label: "Measurement ID", placeholder: "G-XXXXXXXXXX", required: true, pattern: "^G-[A-Z0-9]{4,}$" }]
  }
];
var manifestOf = (id) => INTEGRATIONS.find((m) => m.id === id);
var providerOf = (c) => c.provider ?? c.id;
var connectionById = (p2, id) => p2.integrations.find((c) => c.id === id);
var connectionName = (c) => c.name || manifestOf(providerOf(c))?.name || c.id;
var endpointById = (c, id) => c?.api?.endpoints.find((e) => e.id === id);
var isGraphql = (c) => providerOf(c) === "graphql";
var urlOk = (u) => /^https:\/\/[^\s/]+/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u);
function integrationIssues(p2) {
  const out2 = [];
  p2.integrations.forEach((c, i) => {
    const path = `integrations[${i}]`;
    const m = manifestOf(providerOf(c));
    if (!m) {
      out2.push({ level: "warning", path, message: `Unknown integration "${providerOf(c)}"` });
      return;
    }
    for (const s4 of m.settings ?? []) {
      const v = (c.config[s4.key] ?? "").trim();
      if (s4.required && !v) out2.push({ level: "warning", path: `${path}.config.${s4.key}`, message: `${m.name}: add the ${s4.label}` });
      else if (v && s4.pattern && !new RegExp(s4.pattern).test(v)) out2.push({ level: "error", path: `${path}.config.${s4.key}`, message: `${m.name}: "${v}" doesn't look like a ${s4.label}` });
      else if (v && s4.key === "url" && !urlOk(v)) out2.push({ level: "error", path: `${path}.config.${s4.key}`, message: `${m.name}: the URL must start with https://` });
    }
    const a = c.api;
    if (!a) return;
    const name = connectionName(c);
    if (!urlOk(a.baseUrl)) out2.push({ level: "error", path: `${path}.api.baseUrl`, message: `${name}: the base URL must start with https:// (http only for localhost)` });
    if ((a.auth === "header" || a.auth === "query") && !a.keyName?.trim()) out2.push({ level: "error", path: `${path}.api.keyName`, message: `${name}: name the ${a.auth === "header" ? "header" : "query parameter"} that carries the key` });
    if (a.auth === "oauth2") {
      const o = a.oauth;
      if (!o || !urlOk(o.authorizeUrl) || !urlOk(o.tokenUrl)) out2.push({ level: "error", path: `${path}.api.oauth`, message: `${name}: OAuth needs an authorize URL + token URL (https)` });
      else if (!o.clientId.trim()) out2.push({ level: "error", path: `${path}.api.oauth.clientId`, message: `${name}: add your OAuth app's client ID` });
    }
    const names = /* @__PURE__ */ new Set();
    a.endpoints.forEach((e, j) => {
      const ep = `${path}.api.endpoints[${j}]`;
      if (names.has(e.name)) out2.push({ level: "error", path: ep, message: `${name}: two requests are called "${e.name}"` });
      names.add(e.name);
      if (!isGraphql(c) && !/^\/|^$/.test(e.path)) out2.push({ level: "error", path: `${ep}.path`, message: `${name} \u203A ${e.name}: the path starts with / (it goes after ${a.baseUrl})` });
      if (isGraphql(c) && !e.graphql?.trim()) out2.push({ level: "error", path: `${ep}.graphql`, message: `${name} \u203A ${e.name}: write the GraphQL query` });
      if (e.body?.trim() && !jsonTemplateOk(e.body)) out2.push({ level: "error", path: `${ep}.body`, message: `${name} \u203A ${e.name}: the body isn't valid JSON (with {params} as values)` });
    });
  });
  const steps = p2.logic.actions.flatMap((act) => [...walkSteps(act.steps)].map((s4) => ({ s: s4, act })));
  for (const { s: s4, act } of steps) {
    if (s4.kind !== "apiRequest" || !s4.connection) continue;
    const c = connectionById(p2, s4.connection), ep = endpointById(c, s4.endpoint);
    const path = `logic.actions.${act.id}`;
    if (!c) {
      out2.push({ level: "error", path, message: `${act.name}: the API connection was removed` });
      continue;
    }
    if (!ep) {
      out2.push({ level: "error", path, message: `${act.name}: pick a saved request from ${connectionName(c)}` });
      continue;
    }
    for (const prm of ep.params) if (prm.required && !s4.inputs?.find((x) => x.key === prm.key)?.value.trim()) out2.push({ level: "error", path, message: `${act.name}: ${ep.name} needs a value for {${prm.key}}` });
  }
  return out2;
}
function jsonTemplateOk(t2) {
  let out2 = "", inStr = false;
  for (let i = 0; i < t2.length; i++) {
    const ch = t2[i];
    if (inStr) {
      out2 += ch;
      if (ch === "\\") {
        out2 += t2[++i] ?? "";
      } else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out2 += ch;
      continue;
    }
    const m = /^\{([A-Za-z_]\w*)\}/.exec(t2.slice(i));
    if (m) {
      out2 += "0";
      i += m[0].length - 1;
      continue;
    }
    out2 += ch;
  }
  try {
    JSON.parse(out2);
    return true;
  } catch {
    return false;
  }
}

// packages/core/src/database.ts
var DB_DEFAULT_RULES = { read: { who: "everyone" }, create: { who: "signedIn" }, update: { who: "owner" }, delete: { who: "owner" } };
var isLive = (c) => c?.storage === "wren";
var liveCollections = (p2) => p2.data.collections.filter(isLive);
var rulesOf = (c) => ({ ...DB_DEFAULT_RULES, ...c.rules ?? {} });
function databaseIssues(p2) {
  const out2 = [];
  const live = liveCollections(p2);
  if (live.length && !p2.data.database?.id) out2.push({ level: "warning", path: "data.database", message: "Some collections are set to live in Wren Database, but it isn't set up yet: open Data and press Set up database" });
  for (const c of live) {
    const r = rulesOf(c);
    const needsSignIn = ["create", "update", "delete", "read"].some((k) => ["signedIn", "owner", "roles"].includes(r[k].who));
    if (needsSignIn && !p2.auth?.enabled) out2.push({ level: "warning", path: `data.collections.${c.id}.rules`, message: `"${c.name}" lets signed-in people in, but sign-in is off: turn on Members so people can sign in` });
    for (const k of ["read", "create", "update", "delete"]) if (r[k].who === "roles" && !r[k].roles?.length) out2.push({ level: "warning", path: `data.collections.${c.id}.rules.${k}`, message: `"${c.name}": pick at least one role` });
  }
  return out2;
}

// packages/core/src/analytics.ts
var analyticsOf = (p2) => p2.analytics ?? {};
var experimentsOf = (p2) => analyticsOf(p2).experiments ?? [];
function experimentUses(p2, e) {
  const out2 = [];
  const src = `ab.${e.key}`;
  const walk = (n) => {
    if ((n.visibleIf ?? []).some((r) => r.source === src || r.op === "formula" && (r.value ?? "").includes(src))) out2.push(n);
    (n.children ?? []).forEach(walk);
  };
  for (const pg of p2.pages) walk(pg.root);
  for (const c of p2.components ?? []) walk(c.root);
  return out2;
}
function analyticsIssues(p2) {
  const out2 = [];
  const a = analyticsOf(p2);
  if (a.ga4?.measurementId && !/^G-[A-Z0-9]{4,}$/.test(a.ga4.measurementId)) out2.push({ level: "error", path: "analytics.ga4", message: `Google Analytics: "${a.ga4.measurementId}" isn't a measurement ID (G-\u2026)` });
  if (a.plausible?.domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(a.plausible.domain)) out2.push({ level: "error", path: "analytics.plausible", message: `Plausible: "${a.plausible.domain}" isn't a domain` });
  const keys = /* @__PURE__ */ new Set();
  experimentsOf(p2).forEach((e) => {
    const path = `analytics.experiments.${e.id}`;
    if (keys.has(e.key)) out2.push({ level: "error", path, message: `Two tests are called ${e.key}` });
    keys.add(e.key);
    if (e.variants.length < 2) out2.push({ level: "error", path, message: `${e.name}: needs at least two variants` });
    if (e.variants.reduce((t2, v) => t2 + Math.max(0, v.weight), 0) <= 0) out2.push({ level: "error", path, message: `${e.name}: give a variant some traffic` });
    if (e.status !== "draft" && !e.goal.value.trim()) out2.push({ level: "error", path, message: `${e.name}: pick the goal (an event or a page)` });
    if (e.status === "running" && !experimentUses(p2, e).length) out2.push({ level: "warning", path, message: `${e.name} is running but no layer shows per variant yet (Show when \xB7 Experiment)` });
    if (e.status === "running" && !a.wren && !a.ga4?.measurementId) out2.push({ level: "warning", path, message: `${e.name}: turn on Wren Analytics to see its results` });
  });
  for (const act of p2.logic.actions) for (const s4 of walkSteps(act.steps)) if (s4.kind === "track" && !s4.event.trim()) out2.push({ level: "error", path: `logic.actions.${act.id}`, message: `${act.name}: name the event to track` });
  return out2;
}

// packages/core/src/flows.ts
var FLOW_STEPS = /* @__PURE__ */ new Set([
  "if",
  "repeat",
  "wait",
  "apiRequest",
  "mcpTool",
  "runFlow",
  "flowSet",
  "sendEmail",
  "sendPush",
  "respond",
  "log",
  "track"
]);
var BACKEND_ONLY = /* @__PURE__ */ new Set(["flowSet", "sendEmail", "sendPush", "respond", "log"]);
var flowsOf = (p2) => p2.backend?.flows ?? [];
var flowById = (p2, id) => id ? flowsOf(p2).find((f2) => f2.id === id) : void 0;
function flowSlug(name, taken = []) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "workflow";
  const used = new Set(taken);
  let s4 = base, i = 2;
  while (used.has(s4)) s4 = `${base}-${i++}`;
  return s4;
}
function flowIssues(p2) {
  const out2 = [];
  const paths = /* @__PURE__ */ new Map();
  for (const f2 of flowsOf(p2)) {
    const say = (level, message) => out2.push({ flow: f2.id, level, message: `${f2.name}: ${message}` });
    if (f2.trigger.kind !== "schedule") {
      const path = f2.trigger.path;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) say("error", "its address can only use a-z, 0-9 and dashes");
      else if (paths.has(path)) say("error", `its address /api/flows/${path} is also used by ${paths.get(path)}`);
      else paths.set(path, f2.name);
    } else {
      if (f2.trigger.at && !/^\d{1,2}:\d{2}$/.test(f2.trigger.at)) say("error", "pick a time like 09:00");
      const slug = `cron/${flowSlug(f2.name)}`;
      if (paths.has(slug)) say("error", `has the same name as ${paths.get(slug)}: scheduled workflows need different names`);
      else paths.set(slug, f2.name);
    }
    if (!f2.steps.length) say("warning", "has no steps yet");
    for (const s4 of walkSteps(f2.steps)) {
      if (!FLOW_STEPS.has(s4.kind)) say("error", `"${s4.kind}" only works on pages, not on the server`);
      if (s4.kind === "runFlow") {
        const t2 = flowById(p2, s4.flow);
        if (!t2) say("error", "a Run workflow step has no workflow picked");
        else if (t2.id === f2.id) say("error", "runs itself (that would never stop)");
      }
      if (s4.kind === "sendEmail" && !s4.to.trim()) say("error", "a Send email step has no recipient");
      if (s4.kind === "respond" && f2.trigger.kind === "schedule") say("warning", "Reply does nothing in a scheduled workflow (nobody is waiting)");
    }
  }
  for (const a of p2.logic.actions) for (const s4 of walkSteps(a.steps)) {
    if (BACKEND_ONLY.has(s4.kind)) out2.push({ flow: "", level: "error", message: `${a.name}: "${s4.kind}" only runs in a backend workflow` });
    if (s4.kind === "runFlow") {
      const t2 = flowById(p2, s4.flow);
      if (!t2) out2.push({ flow: "", level: "error", message: `${a.name}: Run workflow has no workflow picked` });
      else if (t2.trigger.kind === "schedule") out2.push({ flow: t2.id, level: "error", message: `${a.name}: ${t2.name} is scheduled; only "called by the app" workflows can be run from a page` });
      else if (t2.trigger.kind === "webhook" && t2.trigger.key) out2.push({ flow: t2.id, level: "error", message: `${a.name}: ${t2.name} needs its key, which can't go in a page; make it "called by the app" instead` });
    }
  }
  return out2;
}

// packages/core/src/commerce.ts
var PAYMENT_INFO = {
  stripe: {
    label: "Stripe",
    color: "#635BFF",
    subscriptions: true,
    note: "Cards, Apple Pay, Google Pay, subscriptions. Paid into your own Stripe account.",
    env: [{ key: "STRIPE_SECRET_KEY", label: "Secret key (sk_live_\u2026 or sk_test_\u2026)" }, { key: "STRIPE_WEBHOOK_SECRET", label: "Webhook signing secret (whsec_\u2026)" }]
  },
  razorpay: {
    label: "Razorpay",
    color: "#2B6BE6",
    subscriptions: true,
    note: "UPI, cards, netbanking, wallets, subscriptions. Paid into your own Razorpay account.",
    env: [{ key: "RAZORPAY_KEY_ID", label: "Key ID (rzp_live_\u2026 or rzp_test_\u2026)" }, { key: "RAZORPAY_KEY_SECRET", label: "Key secret" }, { key: "RAZORPAY_WEBHOOK_SECRET", label: "Webhook secret" }]
  },
  paypal: {
    label: "PayPal",
    color: "#1F4E99",
    subscriptions: true,
    note: "PayPal, Pay Later and cards, subscriptions. Paid into your own PayPal business account.",
    env: [{ key: "PAYPAL_CLIENT_ID", label: "Client ID" }, { key: "PAYPAL_CLIENT_SECRET", label: "Client secret" }, { key: "PAYPAL_WEBHOOK_ID", label: "Webhook ID" }, { key: "PAYPAL_ENV", label: "live or sandbox" }]
  }
};
var f = (type, keys) => keys.map((key) => ({ key, type }));
var CART_FIELDS = [...f("string", ["product", "variant", "name", "variantName", "image", "unitText", "totalText"]), ...f("number", ["qty", "unit", "total"])];
var ORDER_FIELDS = [...f("number", ["count", "subtotal", "discount", "shipping", "tax", "total"]), ...f("string", ["currency", "subtotalText", "discountText", "shippingText", "taxText", "totalText", "taxLabel", "coupon", "country", "region", "shippingRate", "recurring", "message", "status"]), ...f("boolean", ["ok"])];
function storeIssues(p2) {
  const st = p2.store;
  const out2 = [];
  const boxes = p2.pages.flatMap((pg) => {
    const acc = [];
    const walk = (n) => {
      if (n.type === "block.buyBox") acc.push(n.id);
      for (const c of n.children ?? []) walk(c);
    };
    walk(pg.root);
    return acc;
  });
  if (!st?.enabled) {
    for (const id of boxes) out2.push({ level: "error", path: id, message: "The buy box needs the store turned on (Store)" });
    return out2;
  }
  const err = (path, message) => out2.push({ level: "error", path, message });
  const warn = (path, message) => out2.push({ level: "warning", path, message });
  if (!/^[A-Z]{3}$/.test(st.currency)) err("store.currency", "Pick the store's currency");
  if (!st.payments.length) warn("store.payments", "Switch on a payment provider (Stripe, Razorpay or PayPal) so buyers can pay");
  const routes = new Set(p2.pages.map((pg) => pg.route));
  if (!routes.has(st.successPage)) warn("store.successPage", `There's no ${st.successPage} page for buyers who just paid`);
  const slugs = /* @__PURE__ */ new Set();
  st.products.forEach((x, i) => {
    const at = `store.products[${i}]`;
    if (!x.name.trim()) err(at, "A product needs a name");
    if (slugs.has(x.slug)) err(at, `Two products use the slug "${x.slug}"`);
    slugs.add(x.slug);
    if (!(x.price >= 0) || !Number.isInteger(x.price)) err(at, `${x.name}: price must be a whole number of ${st.currency === "INR" ? "paise" : "cents"}`);
    if (x.kind === "subscription" && !st.payments.some((pp) => PAYMENT_INFO[pp].subscriptions)) err(at, `${x.name} is a subscription: switch on a payment provider`);
    if (x.kind === "digital" && !x.file) warn(at, `${x.name} is digital but has no file to deliver`);
    if (x.options.length && !x.variants.length) err(at, `${x.name} has options but no variants`);
  });
  const codes = /* @__PURE__ */ new Set();
  st.coupons.forEach((c, i) => {
    if (!/^[A-Z0-9_-]{3,32}$/.test(c.code)) err(`store.coupons[${i}]`, `Coupon "${c.code}": 3-32 letters, digits, - or _`);
    if (codes.has(c.code)) err(`store.coupons[${i}]`, `Two coupons use ${c.code}`);
    codes.add(c.code);
    if (c.kind === "percent" && !(c.amount > 0 && c.amount <= 100)) err(`store.coupons[${i}]`, `${c.code}: percent off must be 1-100`);
  });
  if (st.products.some((x) => x.kind === "physical") && !st.shipping.zones.some((z) => z.rates.length)) warn("store.shipping", "Physical products need a shipping zone with a rate");
  const em = st.emails;
  if ((em?.receipt || em?.notify?.trim()) && !p2.email?.provider) warn("store.emails", "Order emails need Email set up (Project settings \u2192 Email) to send");
  if (em?.notify?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.notify.trim())) err("store.emails.notify", `"${em.notify}" isn't an email address`);
  if (st.downloadHours !== void 0 && !(st.downloadHours >= 1 && st.downloadHours <= 2160)) err("store.downloadHours", "Download links last 1 hour to 90 days");
  return out2;
}
var K = new Uint32Array([1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298]);

// packages/core/src/auth.ts
var AUTH_PROVIDERS = [
  { id: "google", label: "Google", supabase: "google", firebase: "native" },
  { id: "apple", label: "Apple", supabase: "apple", firebase: "native" },
  { id: "github", label: "GitHub", supabase: "github", firebase: "native" },
  { id: "microsoft", label: "Microsoft", supabase: "azure", firebase: "native" },
  { id: "facebook", label: "Facebook", supabase: "facebook", firebase: "native" },
  { id: "x", label: "X", supabase: "twitter", firebase: "native" },
  { id: "discord", label: "Discord", supabase: "discord", firebase: "oidc" },
  { id: "linkedin", label: "LinkedIn", supabase: "linkedin_oidc", firebase: "oidc" },
  { id: "slack", label: "Slack", supabase: "slack_oidc", firebase: "oidc" },
  { id: "gitlab", label: "GitLab", supabase: "gitlab", firebase: "oidc" },
  { id: "spotify", label: "Spotify", supabase: "spotify", firebase: "oidc" },
  { id: "twitch", label: "Twitch", supabase: "twitch", firebase: "oidc" }
];
var providerInfo = (id) => AUTH_PROVIDERS.find((p2) => p2.id === id);
function providerBlocked(backend, id) {
  if (backend === "firebase" && id === "microsoft") return "Firebase doesn't accept Microsoft sign-ins from Wren. Use Supabase for Microsoft.";
  return null;
}
var FALLBACKS = [
  { id: "password", label: "Email + password", description: "Classic sign up and sign in, with password reset." },
  { id: "magicLink", label: "Magic link", description: "We email a one-tap sign-in link. No password." },
  { id: "emailCode", label: "Email code", description: "We email a 6-digit code to type in." },
  { id: "phone", label: "Phone code", description: "We text a 6-digit code (SMS)." }
];
var AUTH_BACKENDS = [
  {
    id: "supabase",
    label: "Supabase",
    console: "Supabase dashboard \u2192 Authentication \u2192 Providers",
    fields: [
      { key: "url", label: "Project URL", placeholder: "https://abcd1234.supabase.co", env: "VITE_SUPABASE_URL" },
      { key: "anonKey", label: "Anon public key", placeholder: "eyJhbGciOi\u2026", env: "VITE_SUPABASE_ANON_KEY" }
    ],
    supports: { password: true, magicLink: true, emailCode: true, phone: true }
  },
  {
    id: "firebase",
    label: "Firebase",
    console: "Firebase console \u2192 Authentication \u2192 Sign-in method",
    fields: [
      { key: "apiKey", label: "API key", placeholder: "AIzaSy\u2026", env: "VITE_FIREBASE_API_KEY" },
      { key: "authDomain", label: "Auth domain", placeholder: "my-app.firebaseapp.com", env: "VITE_FIREBASE_AUTH_DOMAIN" },
      { key: "projectId", label: "Project ID", placeholder: "my-app", env: "VITE_FIREBASE_PROJECT_ID" },
      { key: "appId", label: "App ID", placeholder: "1:123:web:abc", env: "VITE_FIREBASE_APP_ID" }
    ],
    supports: { password: true, magicLink: true, emailCode: false, phone: true }
  }
];
var backendInfo = (id) => AUTH_BACKENDS.find((b) => b.id === id);
function authConnected(p2) {
  const a = p2.auth;
  if (!a) return { connected: false, missing: [] };
  const missing2 = backendInfo(a.backend).fields.filter((f2) => !a.config[f2.key]?.trim()).map((f2) => f2.label);
  return { connected: missing2.length === 0, missing: missing2 };
}
function activeFallbacks(a) {
  const sup = backendInfo(a.backend).supports;
  return FALLBACKS.map((f2) => f2.id).filter((m) => a.fallback[m] && sup[m]);
}
var AUTH_BLOCK_TYPES = /* @__PURE__ */ new Set(["block.signIn", "block.account", "block.resetPassword", "element.userMenu"]);
function* nodesOf(p2) {
  for (const pg of p2.pages) {
    const st = [pg.root];
    while (st.length) {
      const n = st.pop();
      yield { node: n, page: pg };
      st.push(...n.children ?? []);
    }
  }
  for (const c of p2.components ?? []) {
    const st = [c.root];
    while (st.length) {
      const n = st.pop();
      yield { node: n };
      st.push(...n.children ?? []);
    }
  }
}
function authLayers(p2) {
  return [...nodesOf(p2)].map((x) => x.node).filter((n) => AUTH_BLOCK_TYPES.has(n.type) || n.type === "block.navbar" && n.props.showAccount === true);
}

// packages/core/src/media.ts
var lines = (text2) => String(text2 ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

// packages/core/src/forms.ts
var FIELD_NODE_TYPES = ["element.input", "element.textarea", "element.select", "element.checkbox", "element.radioGroup", "element.toggle", "element.slider", "element.ratingInput", "element.fileUpload", "element.signature"];
var isFieldType = (t2) => FIELD_NODE_TYPES.includes(t2);
function fieldsIn(root) {
  const out2 = [];
  const walk = (x) => {
    if (isFieldType(x.type)) {
      const name = String(x.props.name ?? "");
      if (name && !out2.some((f2) => f2.name === name)) {
        const choice = x.type === "element.select" || x.type === "element.radioGroup";
        out2.push({ name, label: String(x.props.label ?? name) || name, type: x.type, ...choice ? { options: lines(x.props.options) } : {} });
      }
    }
    if (x === root || x.type !== "layout.form") x.children?.forEach(walk);
  };
  walk(root);
  return out2;
}

// packages/core/src/email.ts
var EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
var splitEmails = (v) => String(v ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
var DEFAULT_NOTIFY_BODY = "New entry from the {form} form:\n\n{fields}";
function formEmailSettings(form) {
  const p2 = form.props;
  const labels = {};
  for (const f2 of fieldsIn(form)) labels[f2.name] = f2.label || f2.name;
  return {
    form: String(p2.name ?? "Form") || "Form",
    notifyTo: splitEmails(p2.notifyTo),
    notifySubject: String(p2.notifySubject ?? "") || "New {form} entry",
    notifyBody: String(p2.notifyBody ?? "") || DEFAULT_NOTIFY_BODY,
    autoReply: p2.autoReply === true,
    autoReplyTo: String(p2.autoReplyTo ?? "") || "email",
    autoReplySubject: String(p2.autoReplySubject ?? "") || "Thanks for getting in touch",
    autoReplyBody: String(p2.autoReplyBody ?? "") || "Hi {name},\n\nThanks for reaching out. We got your message and will reply soon.",
    labels
  };
}
var sendsEmail = (s4) => s4.notifyTo.length > 0 || s4.autoReply;

// packages/core/src/assets.ts
var ASSET_PREFIX = "asset:";
var isAssetRef = (v) => typeof v === "string" && v.startsWith(ASSET_PREFIX);
var assetById = (p2, id) => id ? (p2.assets ?? []).find((a) => a.id === id) : void 0;
var MAX_ASSET_BYTES = 25 * 1024 * 1024;
var REF_RE = /asset:([A-Za-z0-9_-]+)/g;
function collectAssetRefs(value2, out2 = /* @__PURE__ */ new Set()) {
  if (typeof value2 === "string") {
    if (value2.includes(ASSET_PREFIX)) for (const m of value2.matchAll(REF_RE)) out2.add(m[1]);
  } else if (Array.isArray(value2)) for (const v of value2) collectAssetRefs(v, out2);
  else if (value2 && typeof value2 === "object") for (const v of Object.values(value2)) collectAssetRefs(v, out2);
  return out2;
}
function sanitizeSvg(raw) {
  let s4 = String(raw ?? "");
  s4 = s4.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  s4 = s4.replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<script[^>]*\/>/gi, "");
  s4 = s4.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "");
  s4 = s4.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s4 = s4.replace(/\s(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
  s4 = s4.trim();
  const start = s4.search(/<svg[\s>]/i);
  if (start < 0) return "";
  s4 = s4.slice(start);
  const end = s4.toLowerCase().lastIndexOf("</svg>");
  return end >= 0 ? s4.slice(0, end + 6) : s4;
}

// packages/core/src/motion-catalog.ts
var E = {
  out: { type: "bezier", x1: 0.215, y1: 0.61, x2: 0.355, y2: 1 },
  inn: { type: "bezier", x1: 0.55, y1: 0.055, x2: 0.675, y2: 0.19 },
  io: "easeInOut",
  smooth: "smooth",
  snappy: "snappy",
  back: "back",
  lin: "linear",
  expo: { type: "bezier", x1: 0.16, y1: 1, x2: 0.3, y2: 1 },
  spring: { type: "spring", stiffness: 220, damping: 14 },
  softSpring: { type: "spring", stiffness: 140, damping: 16 }
};
var kf = (...frames) => frames.flatMap(([at, v]) => (Array.isArray(at) ? at : [at]).map((a) => ({ at: a, ...v })));
var A = (id, name, category, duration, easing, keyframes, more = {}) => ({ id, name, category, duration, easing, keyframes, ...more });
var attention = [
  A("bounce", "Bounce", "attention", 1e3, E.out, kf([[0, 20, 53, 100], { y: 0, scaleY: 1 }], [[40, 43], { y: -30, scaleY: 1.1 }], [70, { y: -15, scaleY: 1.05 }], [80, { y: 0, scaleY: 0.95 }], [90, { y: -4, scaleY: 1.02 }]), { origin: "center bottom" }),
  A("flash", "Flash", "attention", 1e3, E.lin, kf([[0, 50, 100], { opacity: 1 }], [[25, 75], { opacity: 0 }])),
  A("pulse", "Pulse", "attention", 1e3, E.io, kf([0, { scale: 1 }], [50, { scale: 1.05 }], [100, { scale: 1 }])),
  A("rubberBand", "Rubber band", "attention", 1e3, E.smooth, kf([0, { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.25, scaleY: 0.75 }], [40, { scaleX: 0.75, scaleY: 1.25 }], [50, { scaleX: 1.15, scaleY: 0.85 }], [65, { scaleX: 0.95, scaleY: 1.05 }], [75, { scaleX: 1.05, scaleY: 0.95 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("shakeX", "Shake sideways", "attention", 1e3, E.lin, kf([[0, 100], { x: 0 }], [[10, 30, 50, 70, 90], { x: -10 }], [[20, 40, 60, 80], { x: 10 }])),
  A("shakeY", "Shake up + down", "attention", 1e3, E.lin, kf([[0, 100], { y: 0 }], [[10, 30, 50, 70, 90], { y: -10 }], [[20, 40, 60, 80], { y: 10 }])),
  A("headShake", "Head shake", "attention", 1e3, E.io, kf([0, { x: 0, rotateY: 0 }], [6.5, { x: -6, rotateY: -9 }], [18.5, { x: 5, rotateY: 7 }], [31.5, { x: -3, rotateY: -5 }], [43.5, { x: 2, rotateY: 3 }], [[50, 100], { x: 0, rotateY: 0 }])),
  A("swing", "Swing", "attention", 1e3, E.io, kf([0, { rotate: 0 }], [20, { rotate: 15 }], [40, { rotate: -10 }], [60, { rotate: 5 }], [80, { rotate: -5 }], [100, { rotate: 0 }]), { origin: "top center" }),
  A("tada", "Tada", "attention", 1e3, E.io, kf([0, { scale: 1, rotate: 0 }], [[10, 20], { scale: 0.9, rotate: -3 }], [[30, 50, 70, 90], { scale: 1.1, rotate: 3 }], [[40, 60, 80], { scale: 1.1, rotate: -3 }], [100, { scale: 1, rotate: 0 }])),
  A("wobble", "Wobble", "attention", 1e3, E.io, kf([0, { xp: 0, rotate: 0 }], [15, { xp: -25, rotate: -5 }], [30, { xp: 20, rotate: 3 }], [45, { xp: -15, rotate: -3 }], [60, { xp: 10, rotate: 2 }], [75, { xp: -5, rotate: -1 }], [100, { xp: 0, rotate: 0 }])),
  A("jello", "Jello", "attention", 1e3, E.io, kf([[0, 11.1, 100], { skewX: 0, skewY: 0 }], [22.2, { skewX: -12.5, skewY: -12.5 }], [33.3, { skewX: 6.25, skewY: 6.25 }], [44.4, { skewX: -3.125, skewY: -3.125 }], [55.5, { skewX: 1.5625, skewY: 1.5625 }], [66.6, { skewX: -0.78, skewY: -0.78 }], [77.7, { skewX: 0.39, skewY: 0.39 }], [88.8, { skewX: -0.2, skewY: -0.2 }])),
  A("heartBeat", "Heartbeat", "attention", 1300, E.io, kf([0, { scale: 1 }], [14, { scale: 1.3 }], [28, { scale: 1 }], [42, { scale: 1.3 }], [[70, 100], { scale: 1 }])),
  A("vibrate", "Vibrate", "attention", 300, E.lin, kf([[0, 100], { x: 0, y: 0 }], [20, { x: -2, y: 2 }], [40, { x: -2, y: -2 }], [60, { x: 2, y: 2 }], [80, { x: 2, y: -2 }])),
  A("jiggle", "Jiggle", "attention", 600, E.io, kf([0, { scaleX: 1, scaleY: 1 }], [25, { scaleX: 0.92, scaleY: 1.08 }], [50, { scaleX: 1.06, scaleY: 0.94 }], [75, { scaleX: 0.98, scaleY: 1.02 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("nod", "Nod", "attention", 900, E.io, kf([[0, 100], { rotateX: 0 }], [25, { rotateX: 18 }], [50, { rotateX: -6 }], [75, { rotateX: 8 }]), { hint: "3D yes-nod" }),
  A("blink", "Blink", "attention", 900, E.lin, kf([[0, 49, 100], { opacity: 1 }], [[50, 99], { opacity: 0 }])),
  A("flicker", "Neon flicker", "attention", 1600, E.lin, kf([[0, 19, 21, 23, 25, 54, 56, 100], { opacity: 1 }], [[20, 24, 55], { opacity: 0.2 }])),
  A("glow", "Glow", "attention", 1400, E.io, kf([[0, 100], { shadow: "0 0 0 0 rgba(255,255,255,0)" }], [50, { shadow: "0 0 32px 4px color-mix(in srgb, currentColor 45%, transparent)" }])),
  A("ping", "Ping", "attention", 1e3, { type: "bezier", x1: 0, y1: 0, x2: 0.2, y2: 1 }, kf([0, { scale: 1, opacity: 1 }], [[75, 100], { scale: 2, opacity: 0 }]), { hint: "Notification dot" }),
  A("squish", "Squish", "attention", 700, E.back, kf([0, { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.2, scaleY: 0.8 }], [60, { scaleX: 0.9, scaleY: 1.1 }], [100, { scaleX: 1, scaleY: 1 }]), { origin: "center bottom" }),
  A("recoil", "Recoil", "attention", 500, E.back, kf([0, { scale: 1 }], [40, { scale: 0.88 }], [100, { scale: 1 }])),
  A("popAttention", "Pop", "attention", 450, E.back, kf([0, { scale: 1 }], [50, { scale: 1.18 }], [100, { scale: 1 }])),
  A("spinOnce", "Spin once", "attention", 700, E.io, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("flipOnce", "Flip once", "attention", 800, E.io, kf([0, { perspective: 600, rotateY: 0 }], [100, { perspective: 600, rotateY: 360 }])),
  A("wiggleSoft", "Wiggle", "attention", 800, E.io, kf([[0, 100], { rotate: 0 }], [20, { rotate: -4 }], [40, { rotate: 4 }], [60, { rotate: -2 }], [80, { rotate: 2 }])),
  A("colorPop", "Brighten", "attention", 700, E.io, kf([[0, 100], { brightness: 100, saturate: 100 }], [50, { brightness: 125, saturate: 140 }])),
  A("rubberSoft", "Boing", "attention", 900, E.spring, kf([0, { scaleY: 1 }], [30, { scaleY: 0.7 }], [100, { scaleY: 1 }]), { origin: "center bottom" })
];
var big = 2e3;
var entrances = [
  // back
  A("backInDown", "Back in from top", "entrance", 1e3, E.smooth, kf([0, { y: -1200, scale: 0.7, opacity: 0.7 }], [80, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInLeft", "Back in from left", "entrance", 1e3, E.smooth, kf([0, { x: -big, scale: 0.7, opacity: 0.7 }], [80, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInRight", "Back in from right", "entrance", 1e3, E.smooth, kf([0, { x: big, scale: 0.7, opacity: 0.7 }], [80, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInUp", "Back in from bottom", "entrance", 1e3, E.smooth, kf([0, { y: 1200, scale: 0.7, opacity: 0.7 }], [80, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  // bounce
  A("bounceIn", "Bounce in", "entrance", 750, E.out, kf([0, { opacity: 0, scale: 0.3 }], [20, { scale: 1.1 }], [40, { scale: 0.9 }], [60, { opacity: 1, scale: 1.03 }], [80, { scale: 0.97 }], [100, { opacity: 1, scale: 1 }])),
  A("bounceInDown", "Bounce in from top", "entrance", 1e3, E.out, kf([0, { opacity: 0, y: -3e3, scaleY: 3 }], [60, { opacity: 1, y: 25, scaleY: 0.9 }], [75, { y: -10, scaleY: 0.95 }], [90, { y: 5, scaleY: 0.985 }], [100, { y: 0, scaleY: 1 }])),
  A("bounceInLeft", "Bounce in from left", "entrance", 1e3, E.out, kf([0, { opacity: 0, x: -3e3, scaleX: 3 }], [60, { opacity: 1, x: 25, scaleX: 1 }], [75, { x: -10, scaleX: 0.98 }], [90, { x: 5, scaleX: 0.995 }], [100, { x: 0, scaleX: 1 }])),
  A("bounceInRight", "Bounce in from right", "entrance", 1e3, E.out, kf([0, { opacity: 0, x: 3e3, scaleX: 3 }], [60, { opacity: 1, x: -25, scaleX: 1 }], [75, { x: 10, scaleX: 0.98 }], [90, { x: -5, scaleX: 0.995 }], [100, { x: 0, scaleX: 1 }])),
  A("bounceInUp", "Bounce in from bottom", "entrance", 1e3, E.out, kf([0, { opacity: 0, y: 3e3, scaleY: 5 }], [60, { opacity: 1, y: -20, scaleY: 0.9 }], [75, { y: 10, scaleY: 0.95 }], [90, { y: -5, scaleY: 0.985 }], [100, { y: 0, scaleY: 1 }])),
  // fade
  A("fadeIn", "Fade in", "entrance", 700, E.smooth, kf([0, { opacity: 0 }], [100, { opacity: 1 }])),
  A("fadeInDown", "Fade in down", "entrance", 800, E.smooth, kf([0, { opacity: 0, yp: -100 }], [100, { opacity: 1, yp: 0 }])),
  A("fadeInDownBig", "Fade in down (far)", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, y: -big }], [100, { opacity: 1, y: 0 }])),
  A("fadeInLeft", "Fade in from left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100 }], [100, { opacity: 1, xp: 0 }])),
  A("fadeInLeftBig", "Fade in from left (far)", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, x: -big }], [100, { opacity: 1, x: 0 }])),
  A("fadeInRight", "Fade in from right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100 }], [100, { opacity: 1, xp: 0 }])),
  A("fadeInRightBig", "Fade in from right (far)", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, x: big }], [100, { opacity: 1, x: 0 }])),
  A("fadeInUp", "Fade in up", "entrance", 800, E.smooth, kf([0, { opacity: 0, yp: 100 }], [100, { opacity: 1, yp: 0 }])),
  A("fadeInUpSoft", "Fade up (soft)", "entrance", 900, E.expo, kf([0, { opacity: 0, y: 28 }], [100, { opacity: 1, y: 0 }])),
  A("fadeInUpBig", "Fade in up (far)", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, y: big }], [100, { opacity: 1, y: 0 }])),
  A("fadeInTopLeft", "Fade in from top left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100, yp: -100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInTopRight", "Fade in from top right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100, yp: -100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInBottomLeft", "Fade in from bottom left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100, yp: 100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInBottomRight", "Fade in from bottom right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100, yp: 100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  // flip
  A("flip", "Flip", "3d", 1e3, E.io, kf([0, { perspective: 400, scale: 1, z: 0, rotateY: -360 }], [40, { perspective: 400, scale: 1, z: 150, rotateY: -190 }], [50, { perspective: 400, scale: 1, z: 150, rotateY: -170 }], [80, { perspective: 400, scale: 0.95, z: 0, rotateY: 0 }], [100, { perspective: 400, scale: 1, z: 0, rotateY: 0 }])),
  A("flipInX", "Flip in (X)", "entrance", 1e3, E.inn, kf([0, { perspective: 400, rotateX: 90, opacity: 0 }], [40, { perspective: 400, rotateX: -20 }], [60, { perspective: 400, rotateX: 10, opacity: 1 }], [80, { perspective: 400, rotateX: -5 }], [100, { perspective: 400, rotateX: 0, opacity: 1 }])),
  A("flipInY", "Flip in (Y)", "entrance", 1e3, E.inn, kf([0, { perspective: 400, rotateY: 90, opacity: 0 }], [40, { perspective: 400, rotateY: -20 }], [60, { perspective: 400, rotateY: 10, opacity: 1 }], [80, { perspective: 400, rotateY: -5 }], [100, { perspective: 400, rotateY: 0, opacity: 1 }])),
  // lightspeed
  A("lightSpeedInRight", "Light speed in from right", "entrance", 1e3, "easeOut", kf([0, { xp: 100, skewX: -30, opacity: 0 }], [60, { xp: 0, skewX: 20, opacity: 1 }], [80, { skewX: -5 }], [100, { xp: 0, skewX: 0, opacity: 1 }])),
  A("lightSpeedInLeft", "Light speed in from left", "entrance", 1e3, "easeOut", kf([0, { xp: -100, skewX: 30, opacity: 0 }], [60, { xp: 0, skewX: -20, opacity: 1 }], [80, { skewX: 5 }], [100, { xp: 0, skewX: 0, opacity: 1 }])),
  // rotate
  A("rotateIn", "Rotate in", "entrance", 1e3, E.smooth, kf([0, { rotate: -200, opacity: 0 }], [100, { rotate: 0, opacity: 1 }])),
  A("rotateInDownLeft", "Rotate in down-left", "entrance", 1e3, E.smooth, kf([0, { rotate: -45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "left bottom" }),
  A("rotateInDownRight", "Rotate in down-right", "entrance", 1e3, E.smooth, kf([0, { rotate: 45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "right bottom" }),
  A("rotateInUpLeft", "Rotate in up-left", "entrance", 1e3, E.smooth, kf([0, { rotate: 45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "left bottom" }),
  A("rotateInUpRight", "Rotate in up-right", "entrance", 1e3, E.smooth, kf([0, { rotate: -90, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "right bottom" }),
  // specials
  A("jackInTheBox", "Jack in the box", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, scale: 0.1, rotate: 30 }], [50, { rotate: -10 }], [70, { rotate: 3 }], [100, { opacity: 1, scale: 1, rotate: 0 }]), { origin: "center bottom" }),
  A("rollIn", "Roll in", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, xp: -100, rotate: -120 }], [100, { opacity: 1, xp: 0, rotate: 0 }])),
  // zoom
  A("zoomIn", "Zoom in", "entrance", 700, E.smooth, kf([0, { opacity: 0, scale: 0.3 }], [50, { opacity: 1 }], [100, { opacity: 1, scale: 1 }])),
  A("zoomInDown", "Zoom in from top", "entrance", 1e3, E.inn, kf([0, { opacity: 0, scale: 0.1, y: -1e3 }], [60, { opacity: 1, scale: 0.475, y: 60, easing: E.out }], [100, { opacity: 1, scale: 1, y: 0 }])),
  A("zoomInLeft", "Zoom in from left", "entrance", 1e3, E.inn, kf([0, { opacity: 0, scale: 0.1, x: -1e3 }], [60, { opacity: 1, scale: 0.475, x: 10, easing: E.out }], [100, { opacity: 1, scale: 1, x: 0 }])),
  A("zoomInRight", "Zoom in from right", "entrance", 1e3, E.inn, kf([0, { opacity: 0, scale: 0.1, x: 1e3 }], [60, { opacity: 1, scale: 0.475, x: -10, easing: E.out }], [100, { opacity: 1, scale: 1, x: 0 }])),
  A("zoomInUp", "Zoom in from bottom", "entrance", 1e3, E.inn, kf([0, { opacity: 0, scale: 0.1, y: 1e3 }], [60, { opacity: 1, scale: 0.475, y: -60, easing: E.out }], [100, { opacity: 1, scale: 1, y: 0 }])),
  // slide
  A("slideInDown", "Slide in from top", "entrance", 700, E.smooth, kf([0, { yp: -100 }], [100, { yp: 0 }])),
  A("slideInLeft", "Slide in from left", "entrance", 700, E.smooth, kf([0, { xp: -100 }], [100, { xp: 0 }])),
  A("slideInRight", "Slide in from right", "entrance", 700, E.smooth, kf([0, { xp: 100 }], [100, { xp: 0 }])),
  A("slideInUp", "Slide in from bottom", "entrance", 700, E.smooth, kf([0, { yp: 100 }], [100, { yp: 0 }])),
  // modern extras
  A("blurIn", "Blur in", "entrance", 800, "easeOut", kf([0, { opacity: 0, blur: 16, scale: 1.04 }], [100, { opacity: 1, blur: 0, scale: 1 }])),
  A("blurInUp", "Blur in up", "entrance", 900, E.expo, kf([0, { opacity: 0, blur: 12, y: 30 }], [100, { opacity: 1, blur: 0, y: 0 }])),
  A("focusIn", "Focus in", "entrance", 900, E.smooth, kf([0, { opacity: 0, blur: 20, letterSpacing: 6 }], [100, { opacity: 1, blur: 0, letterSpacing: 0 }])),
  A("puffIn", "Puff in", "entrance", 700, E.smooth, kf([0, { opacity: 0, scale: 2, blur: 4 }], [100, { opacity: 1, scale: 1, blur: 0 }])),
  A("popIn", "Pop in (spring)", "entrance", 650, E.spring, kf([0, { opacity: 0, scale: 0.6 }], [100, { opacity: 1, scale: 1 }])),
  A("springUp", "Spring up", "entrance", 800, E.softSpring, kf([0, { opacity: 0, y: 60 }], [100, { opacity: 1, y: 0 }])),
  A("scaleUp", "Scale up", "entrance", 600, E.snappy, kf([0, { opacity: 0, scale: 0.85 }], [100, { opacity: 1, scale: 1 }])),
  A("scaleDown", "Scale down", "entrance", 700, E.snappy, kf([0, { opacity: 0, scale: 1.25 }], [100, { opacity: 1, scale: 1 }])),
  A("growX", "Grow sideways", "entrance", 700, E.snappy, kf([0, { scaleX: 0 }], [100, { scaleX: 1 }]), { origin: "left center", hint: "Lines, bars, underlines" }),
  A("growY", "Grow up", "entrance", 700, E.snappy, kf([0, { scaleY: 0 }], [100, { scaleY: 1 }]), { origin: "center bottom", hint: "Charts, bars" }),
  A("unfold", "Unfold", "entrance", 900, E.io, kf([0, { scaleX: 0.02, scaleY: 5e-3 }], [50, { scaleX: 1, scaleY: 5e-3 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("swingInTop", "Swing in from top", "3d", 800, E.back, kf([0, { perspective: 800, rotateX: -100, opacity: 0 }], [100, { perspective: 800, rotateX: 0, opacity: 1 }]), { origin: "top center" }),
  A("swingInBottom", "Swing in from bottom", "3d", 800, E.back, kf([0, { perspective: 800, rotateX: 100, opacity: 0 }], [100, { perspective: 800, rotateX: 0, opacity: 1 }]), { origin: "bottom center" }),
  A("swingInLeft", "Swing in from left", "3d", 800, E.back, kf([0, { perspective: 800, rotateY: 100, opacity: 0 }], [100, { perspective: 800, rotateY: 0, opacity: 1 }]), { origin: "left center" }),
  A("swingInRight", "Swing in from right", "3d", 800, E.back, kf([0, { perspective: 800, rotateY: -100, opacity: 0 }], [100, { perspective: 800, rotateY: 0, opacity: 1 }]), { origin: "right center" }),
  A("tiltIn", "Tilt in (3D)", "3d", 900, E.expo, kf([0, { perspective: 1e3, rotateX: 35, y: 60, opacity: 0 }], [100, { perspective: 1e3, rotateX: 0, y: 0, opacity: 1 }])),
  A("riseIn3d", "Rise in (3D)", "3d", 1e3, E.expo, kf([0, { perspective: 1200, rotateX: -25, z: -200, y: 80, opacity: 0 }], [100, { perspective: 1200, rotateX: 0, z: 0, y: 0, opacity: 1 }])),
  A("slitInV", "Slit in (vertical)", "3d", 800, "easeOut", kf([0, { perspective: 1e3, z: -800, rotateY: 90, opacity: 0 }], [54, { perspective: 1e3, z: -160, rotateY: 87, opacity: 1 }], [100, { perspective: 1e3, z: 0, rotateY: 0 }])),
  A("slitInH", "Slit in (horizontal)", "3d", 800, "easeOut", kf([0, { perspective: 1e3, z: -800, rotateX: -90, opacity: 0 }], [54, { perspective: 1e3, z: -160, rotateX: -87, opacity: 1 }], [100, { perspective: 1e3, z: 0, rotateX: 0 }])),
  A("skewIn", "Skew in", "entrance", 800, E.expo, kf([0, { opacity: 0, x: -60, skewX: 20 }], [100, { opacity: 1, x: 0, skewX: 0 }])),
  A("fallIn", "Fall in", "entrance", 900, E.softSpring, kf([0, { opacity: 0, y: -80, rotate: -8 }], [100, { opacity: 1, y: 0, rotate: 0 }])),
  A("dropIn", "Drop in", "entrance", 900, "bounce", kf([0, { opacity: 0, y: -240 }], [30, { opacity: 1 }], [100, { opacity: 1, y: 0 }])),
  A("floatIn", "Float in", "entrance", 1400, E.expo, kf([0, { opacity: 0, y: 20, blur: 4 }], [100, { opacity: 1, y: 0, blur: 0 }])),
  A("glitchIn", "Glitch in", "entrance", 700, E.lin, kf([0, { opacity: 0, x: -12, hue: 90 }], [20, { opacity: 1, x: 10, skewX: 12, hue: -60 }], [40, { x: -6, skewX: -8, hue: 40 }], [60, { x: 4, skewX: 4, hue: 0, clip: "inset(10% 0 40% 0)" }], [80, { x: -2, skewX: 0, clip: "inset(0 0 0 0)" }], [100, { opacity: 1, x: 0, skewX: 0, hue: 0, clip: "inset(0 0 0 0)" }])),
  A("neonOn", "Neon on", "entrance", 1400, E.lin, kf([0, { opacity: 0 }], [[10, 30, 34], { opacity: 1 }], [[12, 32], { opacity: 0.1 }], [[50, 100], { opacity: 1, brightness: 100 }], [60, { brightness: 160 }])),
  A("expandIn", "Expand in", "entrance", 900, E.expo, kf([0, { opacity: 0, letterSpacing: -12 }], [40, { opacity: 0.6 }], [100, { opacity: 1, letterSpacing: 0 }]), { hint: "Headlines" }),
  A("trackingIn", "Tracking in", "text", 800, E.expo, kf([0, { opacity: 0, letterSpacing: 24 }], [40, { opacity: 0.6 }], [100, { opacity: 1, letterSpacing: 0 }])),
  A("colorIn", "Colour in", "entrance", 1e3, E.smooth, kf([0, { grayscale: 100, opacity: 0.3 }], [100, { grayscale: 0, opacity: 1 }])),
  A("developIn", "Develop (photo)", "entrance", 1600, E.smooth, kf([0, { brightness: 300, contrast: 40, saturate: 0, blur: 8 }], [100, { brightness: 100, contrast: 100, saturate: 100, blur: 0 }])),
  A("sharpenIn", "Sharpen", "entrance", 900, E.smooth, kf([0, { blur: 24, scale: 1.08 }], [100, { blur: 0, scale: 1 }])),
  A("bounceInSoft", "Soft bounce in", "entrance", 900, E.spring, kf([0, { opacity: 0, scale: 0.85, y: 20 }], [100, { opacity: 1, scale: 1, y: 0 }])),
  A("rotateInSoft", "Twist in", "entrance", 900, E.expo, kf([0, { opacity: 0, rotate: -12, scale: 0.92 }], [100, { opacity: 1, rotate: 0, scale: 1 }])),
  A("cardIn", "Card deal", "entrance", 900, E.expo, kf([0, { opacity: 0, x: 120, y: 60, rotate: 18 }], [100, { opacity: 1, x: 0, y: 0, rotate: 0 }])),
  A("rollInRight", "Roll in from right", "entrance", 1e3, E.smooth, kf([0, { opacity: 0, xp: 100, rotate: 120 }], [100, { opacity: 1, xp: 0, rotate: 0 }])),
  A("radiusIn", "Round to square", "entrance", 900, E.smooth, kf([0, { opacity: 0, radius: 400, scale: 0.6 }], [100, { opacity: 1, radius: 0, scale: 1 }])),
  A("sizeIn", "Size in (width)", "entrance", 900, E.snappy, kf([0, { width: "0%", opacity: 0 }], [100, { width: "100%", opacity: 1 }]), { hint: "Changes real width (layout)" })
];
var reveals = [
  A("wipeRight", "Wipe in \u2192", "reveal", 900, E.expo, kf([0, { clip: "inset(0 100% 0 0)" }], [100, { clip: "inset(0 0% 0 0)" }])),
  A("wipeLeft", "Wipe in \u2190", "reveal", 900, E.expo, kf([0, { clip: "inset(0 0 0 100%)" }], [100, { clip: "inset(0 0 0 0%)" }])),
  A("wipeUp", "Wipe in \u2191", "reveal", 900, E.expo, kf([0, { clip: "inset(100% 0 0 0)" }], [100, { clip: "inset(0% 0 0 0)" }])),
  A("wipeDown", "Wipe in \u2193", "reveal", 900, E.expo, kf([0, { clip: "inset(0 0 100% 0)" }], [100, { clip: "inset(0 0 0% 0)" }])),
  A("revealUp", "Rise from a mask", "reveal", 1e3, E.expo, kf([0, { clip: "inset(100% 0 0 0)", yp: 40 }], [100, { clip: "inset(0% 0 0 0)", yp: 0 }]), { hint: "Editorial headlines" }),
  A("curtainOpen", "Curtain open", "reveal", 1e3, E.expo, kf([0, { clip: "inset(0 50% 0 50%)" }], [100, { clip: "inset(0 0% 0 0%)" }])),
  A("curtainOpenV", "Shutter open", "reveal", 1e3, E.expo, kf([0, { clip: "inset(50% 0 50% 0)" }], [100, { clip: "inset(0% 0 0% 0)" }])),
  A("circleReveal", "Circle reveal", "reveal", 1e3, E.expo, kf([0, { clip: "circle(0% at 50% 50%)" }], [100, { clip: "circle(75% at 50% 50%)" }])),
  A("circleRevealCorner", "Circle from corner", "reveal", 1100, E.expo, kf([0, { clip: "circle(0% at 0% 100%)" }], [100, { clip: "circle(150% at 0% 100%)" }])),
  A("diamondReveal", "Diamond reveal", "reveal", 1e3, E.expo, kf([0, { clip: "polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)" }], [100, { clip: "polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)" }])),
  A("irisIn", "Iris in", "reveal", 900, E.smooth, kf([0, { clip: "ellipse(0% 0% at 50% 50%)", scale: 1.15 }], [100, { clip: "ellipse(80% 80% at 50% 50%)", scale: 1 }])),
  A("blindsIn", "Diagonal wipe", "reveal", 1e3, E.expo, kf([0, { clip: "polygon(0 0, 0 0, 0 0, 0 0)" }], [100, { clip: "polygon(0 0, 200% 0, 0 200%, 0 0)" }])),
  A("splitReveal", "Split reveal", "reveal", 1e3, E.expo, kf([0, { clip: "polygon(0 0, 0 0, 0 100%, 0 100%)", x: -30 }], [100, { clip: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", x: 0 }])),
  A("roundedReveal", "Rounded reveal", "reveal", 1100, E.expo, kf([0, { clip: "inset(40% 30% round 999px)", scale: 0.9 }], [100, { clip: "inset(0% 0% round 0px)", scale: 1 }]))
];
var exits = [
  A("backOutDown", "Back out down", "exit", 1e3, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { y: 700, scale: 0.7, opacity: 0.7 }])),
  A("backOutLeft", "Back out left", "exit", 1e3, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { x: -big, scale: 0.7, opacity: 0.7 }])),
  A("backOutRight", "Back out right", "exit", 1e3, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { x: big, scale: 0.7, opacity: 0.7 }])),
  A("backOutUp", "Back out up", "exit", 1e3, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { y: -700, scale: 0.7, opacity: 0.7 }])),
  A("bounceOut", "Bounce out", "exit", 750, E.smooth, kf([0, { scale: 1 }], [20, { scale: 0.9 }], [[50, 55], { opacity: 1, scale: 1.1 }], [100, { opacity: 0, scale: 0.3 }])),
  A("bounceOutDown", "Bounce out down", "exit", 1e3, E.smooth, kf([20, { y: 10, scaleY: 0.985 }], [[40, 45], { opacity: 1, y: -20, scaleY: 0.9 }], [100, { opacity: 0, y: big, scaleY: 3 }])),
  A("bounceOutLeft", "Bounce out left", "exit", 1e3, E.smooth, kf([20, { opacity: 1, x: 20, scaleX: 0.9 }], [100, { opacity: 0, x: -big, scaleX: 2 }])),
  A("bounceOutRight", "Bounce out right", "exit", 1e3, E.smooth, kf([20, { opacity: 1, x: -20, scaleX: 0.9 }], [100, { opacity: 0, x: big, scaleX: 2 }])),
  A("bounceOutUp", "Bounce out up", "exit", 1e3, E.smooth, kf([20, { y: -10, scaleY: 0.985 }], [[40, 45], { opacity: 1, y: 20, scaleY: 0.9 }], [100, { opacity: 0, y: -big, scaleY: 3 }])),
  A("fadeOut", "Fade out", "exit", 600, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0 }])),
  A("fadeOutDown", "Fade out down", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, yp: 100 }])),
  A("fadeOutDownBig", "Fade out down (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, y: big }])),
  A("fadeOutLeft", "Fade out left", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: -100 }])),
  A("fadeOutLeftBig", "Fade out left (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, x: -big }])),
  A("fadeOutRight", "Fade out right", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: 100 }])),
  A("fadeOutRightBig", "Fade out right (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, x: big }])),
  A("fadeOutUp", "Fade out up", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, yp: -100 }])),
  A("fadeOutUpBig", "Fade out up (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, y: -big }])),
  A("fadeOutTopLeft", "Fade out to top left", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: -100, yp: -100 }])),
  A("fadeOutTopRight", "Fade out to top right", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: 100, yp: -100 }])),
  A("fadeOutBottomLeft", "Fade out to bottom left", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: -100, yp: 100 }])),
  A("fadeOutBottomRight", "Fade out to bottom right", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: 100, yp: 100 }])),
  A("flipOutX", "Flip out (X)", "exit", 750, E.smooth, kf([0, { perspective: 400, rotateX: 0 }], [30, { perspective: 400, rotateX: -20, opacity: 1 }], [100, { perspective: 400, rotateX: 90, opacity: 0 }])),
  A("flipOutY", "Flip out (Y)", "exit", 750, E.smooth, kf([0, { perspective: 400, rotateY: 0 }], [30, { perspective: 400, rotateY: -15, opacity: 1 }], [100, { perspective: 400, rotateY: 90, opacity: 0 }])),
  A("lightSpeedOutRight", "Light speed out right", "exit", 800, "easeIn", kf([0, { opacity: 1 }], [100, { xp: 100, skewX: 30, opacity: 0 }])),
  A("lightSpeedOutLeft", "Light speed out left", "exit", 800, "easeIn", kf([0, { opacity: 1 }], [100, { xp: -100, skewX: -30, opacity: 0 }])),
  A("rotateOut", "Rotate out", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 200, opacity: 0 }])),
  A("rotateOutDownLeft", "Rotate out down-left", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 45, opacity: 0 }]), { origin: "left bottom" }),
  A("rotateOutDownRight", "Rotate out down-right", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: -45, opacity: 0 }]), { origin: "right bottom" }),
  A("rotateOutUpLeft", "Rotate out up-left", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: -45, opacity: 0 }]), { origin: "left bottom" }),
  A("rotateOutUpRight", "Rotate out up-right", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 90, opacity: 0 }]), { origin: "right bottom" }),
  A("hinge", "Hinge (falls off)", "exit", 2e3, E.io, kf([0, { rotate: 0 }], [[20, 60], { rotate: 80 }], [[40, 80], { rotate: 60, opacity: 1 }], [100, { y: 700, opacity: 0 }]), { origin: "top left" }),
  A("rollOut", "Roll out", "exit", 1e3, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: 100, rotate: 120 }])),
  A("zoomOut", "Zoom out", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [50, { opacity: 0, scale: 0.3 }], [100, { opacity: 0, scale: 0.3 }])),
  A("zoomOutDown", "Zoom out down", "exit", 1e3, E.inn, kf([40, { opacity: 1, scale: 0.475, y: -60 }], [100, { opacity: 0, scale: 0.1, y: big }]), { origin: "center bottom" }),
  A("zoomOutLeft", "Zoom out left", "exit", 1e3, E.smooth, kf([40, { opacity: 1, scale: 0.475, x: 42 }], [100, { opacity: 0, scale: 0.1, x: -big }]), { origin: "left center" }),
  A("zoomOutRight", "Zoom out right", "exit", 1e3, E.smooth, kf([40, { opacity: 1, scale: 0.475, x: -42 }], [100, { opacity: 0, scale: 0.1, x: big }]), { origin: "right center" }),
  A("zoomOutUp", "Zoom out up", "exit", 1e3, E.inn, kf([40, { opacity: 1, scale: 0.475, y: 60 }], [100, { opacity: 0, scale: 0.1, y: -big }]), { origin: "center bottom" }),
  A("slideOutDown", "Slide out down", "exit", 700, E.smooth, kf([0, { yp: 0 }], [100, { yp: 100 }])),
  A("slideOutLeft", "Slide out left", "exit", 700, E.smooth, kf([0, { xp: 0 }], [100, { xp: -100 }])),
  A("slideOutRight", "Slide out right", "exit", 700, E.smooth, kf([0, { xp: 0 }], [100, { xp: 100 }])),
  A("slideOutUp", "Slide out up", "exit", 700, E.smooth, kf([0, { yp: 0 }], [100, { yp: -100 }])),
  A("blurOut", "Blur out", "exit", 700, "easeIn", kf([0, { opacity: 1, blur: 0 }], [100, { opacity: 0, blur: 16, scale: 0.96 }])),
  A("puffOut", "Puff out", "exit", 600, E.smooth, kf([0, { opacity: 1, scale: 1, blur: 0 }], [100, { opacity: 0, scale: 2, blur: 4 }])),
  A("scaleOut", "Scale out", "exit", 500, E.snappy, kf([0, { opacity: 1, scale: 1 }], [100, { opacity: 0, scale: 0.85 }])),
  A("wipeOutRight", "Wipe out \u2192", "exit", 800, E.expo, kf([0, { clip: "inset(0 0 0 0%)" }], [100, { clip: "inset(0 0 0 100%)" }])),
  A("wipeOutLeft", "Wipe out \u2190", "exit", 800, E.expo, kf([0, { clip: "inset(0 0% 0 0)" }], [100, { clip: "inset(0 100% 0 0)" }])),
  A("wipeOutUp", "Wipe out \u2191", "exit", 800, E.expo, kf([0, { clip: "inset(0 0 0% 0)" }], [100, { clip: "inset(0 0 100% 0)" }])),
  A("wipeOutDown", "Wipe out \u2193", "exit", 800, E.expo, kf([0, { clip: "inset(0% 0 0 0)" }], [100, { clip: "inset(100% 0 0 0)" }])),
  A("circleClose", "Circle close", "exit", 900, E.expo, kf([0, { clip: "circle(75% at 50% 50%)" }], [100, { clip: "circle(0% at 50% 50%)" }])),
  A("curtainClose", "Curtain close", "exit", 900, E.expo, kf([0, { clip: "inset(0 0% 0 0%)" }], [100, { clip: "inset(0 50% 0 50%)" }])),
  A("glitchOut", "Glitch out", "exit", 600, E.lin, kf([0, { opacity: 1, x: 0 }], [30, { x: 8, skewX: -10, hue: 60 }], [60, { x: -10, skewX: 10, clip: "inset(30% 0 20% 0)", hue: -60 }], [100, { opacity: 0, x: 20, clip: "inset(50% 0 50% 0)" }])),
  A("slitOutV", "Slit out", "exit", 700, "easeIn", kf([0, { perspective: 1e3, z: 0, rotateY: 0, opacity: 1 }], [54, { perspective: 1e3, z: -160, rotateY: 87, opacity: 1 }], [100, { perspective: 1e3, z: -800, rotateY: 90, opacity: 0 }])),
  A("fallAway", "Fall away", "exit", 900, "easeIn", kf([0, { opacity: 1, y: 0, rotate: 0 }], [100, { opacity: 0, y: 300, rotate: 24 }])),
  A("swingOutTop", "Swing out top", "exit", 700, "easeIn", kf([0, { perspective: 800, rotateX: 0, opacity: 1 }], [100, { perspective: 800, rotateX: -100, opacity: 0 }]), { origin: "top center" })
];
var loops = [
  A("spin", "Spin", "loop", 2400, E.lin, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("spinReverse", "Spin backwards", "loop", 2400, E.lin, kf([0, { rotate: 0 }], [100, { rotate: -360 }])),
  A("spinSlow", "Slow spin", "loop", 18e3, E.lin, kf([0, { rotate: 0 }], [100, { rotate: 360 }]), { hint: "Badges, orbit text" }),
  A("spin3d", "Spin in 3D", "loop", 4e3, E.lin, kf([0, { perspective: 800, rotateY: 0 }], [100, { perspective: 800, rotateY: 360 }])),
  A("float", "Float", "loop", 3200, E.io, kf([[0, 100], { y: 0 }], [50, { y: -12 }])),
  A("floatX", "Drift sideways", "loop", 4e3, E.io, kf([[0, 100], { x: 0 }], [50, { x: 14 }])),
  A("bob", "Bob", "loop", 2e3, E.io, kf([[0, 100], { y: 0, rotate: 0 }], [50, { y: -6, rotate: 2 }])),
  A("levitate", "Levitate", "loop", 4200, E.io, kf([[0, 100], { y: 0, shadow: "0 18px 30px -12px rgba(0,0,0,.35)" }], [50, { y: -16, shadow: "0 34px 40px -18px rgba(0,0,0,.18)" }])),
  A("sway", "Sway", "loop", 3e3, E.io, kf([[0, 100], { rotate: -4 }], [50, { rotate: 4 }]), { origin: "bottom center" }),
  A("pendulum", "Pendulum", "loop", 2200, E.io, kf([[0, 100], { rotate: -18 }], [50, { rotate: 18 }]), { origin: "top center" }),
  A("rock", "Rock", "loop", 1600, E.io, kf([[0, 100], { rotate: -3 }], [50, { rotate: 3 }])),
  A("orbit", "Orbit", "loop", 6e3, E.lin, kf([0, { x: 30, y: 0 }], [12.5, { x: 21, y: 21 }], [25, { x: 0, y: 30 }], [37.5, { x: -21, y: 21 }], [50, { x: -30, y: 0 }], [62.5, { x: -21, y: -21 }], [75, { x: 0, y: -30 }], [87.5, { x: 21, y: -21 }], [100, { x: 30, y: 0 }])),
  A("figure8", "Figure eight", "loop", 7e3, E.lin, kf([0, { x: 0, y: 0 }], [25, { x: 24, y: -12 }], [50, { x: 0, y: 0 }], [75, { x: -24, y: 12 }], [100, { x: 0, y: 0 }])),
  A("wander", "Wander", "loop", 12e3, E.io, kf([[0, 100], { x: 0, y: 0, rotate: 0 }], [25, { x: 20, y: -14, rotate: 3 }], [50, { x: -10, y: -24, rotate: -2 }], [75, { x: -22, y: 6, rotate: 2 }]), { hint: "Blobs, background shapes" }),
  A("breathe", "Breathe", "loop", 3600, E.io, kf([[0, 100], { opacity: 1, scale: 1 }], [50, { opacity: 0.72, scale: 0.97 }])),
  A("pulseLoop", "Pulse", "loop", 1600, E.io, kf([[0, 100], { scale: 1 }], [50, { scale: 1.06 }])),
  A("pulseRing", "Pulse ring", "loop", 1800, "easeOut", kf([0, { shadow: "0 0 0 0 color-mix(in srgb, currentColor 45%, transparent)" }], [100, { shadow: "0 0 0 18px color-mix(in srgb, currentColor 0%, transparent)" }]), { hint: "Live dots, CTAs" }),
  A("heartbeatLoop", "Heartbeat", "loop", 1300, E.io, kf([0, { scale: 1 }], [14, { scale: 1.3 }], [28, { scale: 1 }], [42, { scale: 1.3 }], [[70, 100], { scale: 1 }])),
  A("wave", "Wave (hand)", "loop", 2400, E.io, kf([[0, 60, 100], { rotate: 0 }], [10, { rotate: 14 }], [20, { rotate: -8 }], [30, { rotate: 14 }], [40, { rotate: -4 }], [50, { rotate: 10 }]), { origin: "70% 70%" }),
  A("jellyLoop", "Jelly", "loop", 2e3, E.io, kf([[0, 100], { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.08, scaleY: 0.92 }], [60, { scaleX: 0.95, scaleY: 1.05 }])),
  A("tilt3dLoop", "Tilt around (3D)", "loop", 6e3, E.io, kf([[0, 100], { perspective: 900, rotateX: 8, rotateY: -10 }], [50, { perspective: 900, rotateX: -8, rotateY: 10 }])),
  A("flipLoop", "Flip over (loop)", "loop", 3e3, E.io, kf([0, { perspective: 800, rotateY: 0 }], [[40, 50], { perspective: 800, rotateY: 180 }], [[90, 100], { perspective: 800, rotateY: 360 }])),
  A("marqueeX", "Marquee (own width)", "loop", 14e3, E.lin, kf([0, { xp: 0 }], [100, { xp: -50 }]), { hint: "Put two copies inside" }),
  A("marqueeY", "Vertical marquee", "loop", 14e3, E.lin, kf([0, { yp: 0 }], [100, { yp: -50 }])),
  A("hueCycle", "Hue cycle", "background", 8e3, E.lin, kf([0, { hue: 0 }], [100, { hue: 360 }])),
  A("gradientPan", "Moving gradient", "background", 8e3, E.io, kf([[0, 100], { bgPos: "0% 50%", bgSize: "300% 300%" }], [50, { bgPos: "100% 50%", bgSize: "300% 300%" }]), { hint: "Give it a gradient fill" }),
  A("shimmer", "Shimmer", "background", 2200, E.lin, kf([0, { bgPos: "-200% 0", bgSize: "200% 100%" }], [100, { bgPos: "200% 0", bgSize: "200% 100%" }]), { hint: "Skeletons, shiny text" }),
  A("aurora", "Aurora", "background", 14e3, E.io, kf([[0, 100], { bgPos: "0% 0%", bgSize: "200% 200%", hue: 0 }], [33, { bgPos: "100% 30%", bgSize: "200% 200%", hue: 25 }], [66, { bgPos: "40% 100%", bgSize: "200% 200%", hue: -20 }])),
  A("glowLoop", "Glow", "loop", 2400, E.io, kf([[0, 100], { shadow: "0 0 0 0 rgba(255,255,255,0)" }], [50, { shadow: "0 0 36px 6px color-mix(in srgb, currentColor 40%, transparent)" }])),
  A("textGlow", "Text glow", "text", 2400, E.io, kf([[0, 100], { textShadow: "0 0 0 transparent" }], [50, { textShadow: "0 0 18px currentColor" }])),
  A("blinkLoop", "Blink", "loop", 1e3, E.lin, kf([[0, 49, 100], { opacity: 1 }], [[50, 99], { opacity: 0 }]), { hint: "Carets, recording dots" }),
  A("flickerLoop", "Neon flicker", "loop", 3e3, E.lin, kf([[0, 19, 21, 23, 25, 54, 56, 100], { opacity: 1 }], [[20, 24, 55], { opacity: 0.25 }])),
  A("glitchLoop", "Glitch", "loop", 2400, E.lin, kf([[0, 88, 100], { x: 0, skewX: 0, hue: 0, clip: "inset(0 0 0 0)" }], [90, { x: -6, skewX: 10, hue: 80, clip: "inset(20% 0 50% 0)" }], [93, { x: 6, skewX: -8, hue: -60, clip: "inset(60% 0 10% 0)" }], [96, { x: -3, skewX: 4, hue: 30, clip: "inset(40% 0 30% 0)" }])),
  A("morphRadius", "Squircle morph", "loop", 6e3, E.io, kf([[0, 100], { radius: 24 }], [50, { radius: 200 }])),
  A("weightPulse", "Weight pulse (variable font)", "text", 2400, E.io, kf([[0, 100], { weight: 300 }], [50, { weight: 800 }])),
  A("spacingBreathe", "Letter breathe", "text", 3e3, E.io, kf([[0, 100], { letterSpacing: 0 }], [50, { letterSpacing: 4 }])),
  A("colorCycle", "Colour cycle", "loop", 6e3, E.lin, kf([0, { color: "color.primary" }], [50, { color: "color.accent" }], [100, { color: "color.primary" }])),
  A("bgCycle", "Background cycle", "background", 8e3, E.lin, kf([0, { background: "color.primary" }], [50, { background: "color.accent" }], [100, { background: "color.primary" }])),
  A("scanline", "Scan line", "loop", 2400, E.lin, kf([0, { clip: "inset(0 0 100% 0)" }], [50, { clip: "inset(0 0 0% 0)" }], [100, { clip: "inset(100% 0 0 0)" }])),
  A("typingSteps", "Type out (one line)", "text", 2400, { type: "bezier", x1: 0.5, y1: 0, x2: 0.5, y2: 1 }, kf([0, { width: "0ch" }], [100, { width: "100%" }]), { hint: "Pair with No wrap + overflow hidden" })
];
var svg = [
  A("drawIn", "Draw lines in", "svg", 1800, E.io, kf([0, { draw: 0 }], [100, { draw: 1 }]), { hint: "SVG / icon strokes" }),
  A("drawOut", "Erase lines", "svg", 1200, E.io, kf([0, { draw: 1 }], [100, { draw: 0 }])),
  A("drawLoop", "Draw + erase (loop)", "svg", 3200, E.io, kf([0, { draw: 0 }], [[45, 55], { draw: 1 }], [100, { draw: 0 }])),
  A("drawFill", "Draw then fill", "svg", 2400, E.io, kf([0, { draw: 0, opacity: 1 }], [70, { draw: 1 }], [100, { draw: 1 }])),
  A("strokePulse", "Stroke colour pulse", "svg", 2e3, E.io, kf([[0, 100], { stroke: "currentColor" }], [50, { stroke: "color.accent" }])),
  A("fillIn", "Fill colour in", "svg", 1200, E.smooth, kf([0, { fill: "transparent" }], [100, { fill: "currentColor" }]))
];
var text = [
  A("letterDrop", "Letters drop", "text", 700, E.spring, kf([0, { opacity: 0, y: -40, rotate: -10 }], [100, { opacity: 1, y: 0, rotate: 0 }])),
  A("wordRise", "Words rise", "text", 900, E.expo, kf([0, { opacity: 0, yp: 110 }], [100, { opacity: 1, yp: 0 }])),
  A("letterFlip", "Letters flip", "text", 700, E.back, kf([0, { perspective: 600, rotateX: -90, opacity: 0 }], [100, { perspective: 600, rotateX: 0, opacity: 1 }]), { origin: "center bottom" }),
  A("letterSpin", "Letters spin in", "text", 800, E.back, kf([0, { rotate: -180, scale: 0, opacity: 0 }], [100, { rotate: 0, scale: 1, opacity: 1 }])),
  A("blurWords", "Words blur in", "text", 800, "easeOut", kf([0, { opacity: 0, blur: 10, y: 8 }], [100, { opacity: 1, blur: 0, y: 0 }])),
  A("typeIn", "Type in (pieces)", "text", 1, E.lin, kf([0, { opacity: 0 }], [99, { opacity: 0 }], [100, { opacity: 1 }]), { hint: "Letters + small stagger = typing" }),
  A("waveIn", "Wave in", "text", 900, E.spring, kf([0, { opacity: 0, y: 30, scaleY: 1.4 }], [100, { opacity: 1, y: 0, scaleY: 1 }])),
  A("scatterIn", "Scatter in", "text", 1e3, E.expo, kf([0, { opacity: 0, x: -40, y: 30, rotate: -40, blur: 4 }], [100, { opacity: 1, x: 0, y: 0, rotate: 0, blur: 0 }])),
  A("zoomLetters", "Letters zoom in", "text", 600, E.back, kf([0, { opacity: 0, scale: 3, blur: 6 }], [100, { opacity: 1, scale: 1, blur: 0 }])),
  A("slideMask", "Slide out of a line", "text", 800, E.expo, kf([0, { yp: 100, clip: "inset(0 0 100% 0)" }], [100, { yp: 0, clip: "inset(0 0 0% 0)" }])),
  A("highlightSweep", "Highlighter sweep", "text", 900, E.expo, kf([0, { bgSize: "0% 40%", bgPos: "0 88%" }], [100, { bgSize: "100% 40%", bgPos: "0 88%" }]), { hint: "Give the text a background image or gradient" }),
  A("underlineGrow", "Underline grows", "hover", 400, E.snappy, kf([0, { bgSize: "0% 2px", bgPos: "0 100%" }], [100, { bgSize: "100% 2px", bgPos: "0 100%" }]))
];
var hover = [
  A("hoverLift", "Lift", "hover", 300, E.snappy, kf([0, { y: 0 }], [100, { y: -6, shadow: "0 18px 40px -16px rgba(0,0,0,.35)" }]), { hint: "Plays forward while hovered" }),
  A("hoverGrow", "Grow", "hover", 300, E.snappy, kf([0, { scale: 1 }], [100, { scale: 1.05 }])),
  A("hoverShrink", "Shrink", "hover", 250, E.snappy, kf([0, { scale: 1 }], [100, { scale: 0.95 }])),
  A("hoverTilt", "Tilt", "hover", 350, E.snappy, kf([0, { rotate: 0 }], [100, { rotate: -3 }])),
  A("hoverSkew", "Skew", "hover", 350, E.snappy, kf([0, { skewX: 0 }], [100, { skewX: -8 }])),
  A("hoverFloat", "Float (while hovered)", "hover", 1600, E.io, kf([[0, 100], { y: -4 }], [50, { y: -10 }]), { iterations: "infinite" }),
  A("hoverBuzz", "Buzz", "hover", 150, E.lin, kf([[0, 100], { x: 0, rotate: 0 }], [50, { x: 2, rotate: 1 }]), { iterations: "infinite" }),
  A("hoverWobble", "Wobble", "hover", 900, E.io, kf([0, { x: 0 }], [16, { x: -10, skewX: -6 }], [33, { x: 6, skewX: 4 }], [50, { x: -4, skewX: -2 }], [66, { x: 2 }], [100, { x: 0, skewX: 0 }])),
  A("hoverPush", "Push", "hover", 300, E.snappy, kf([0, { scale: 1 }], [50, { scale: 0.9 }], [100, { scale: 1 }])),
  A("hoverPop", "Pop", "hover", 300, E.back, kf([0, { scale: 1 }], [50, { scale: 1.12 }], [100, { scale: 1 }])),
  A("hoverGlow", "Glow", "hover", 400, E.smooth, kf([0, { shadow: "0 0 0 0 transparent" }], [100, { shadow: "0 0 28px 2px color-mix(in srgb, currentColor 45%, transparent)" }])),
  A("hoverShine", "Shine sweep", "hover", 900, E.smooth, kf([0, { bgPos: "-150% 0", bgSize: "250% 100%" }], [100, { bgPos: "150% 0", bgSize: "250% 100%" }]), { hint: "Needs a gradient fill with a light band" }),
  A("hoverBrighten", "Brighten", "hover", 300, E.smooth, kf([0, { brightness: 100 }], [100, { brightness: 115 }])),
  A("hoverGrayscaleOff", "Colour on hover", "hover", 400, E.smooth, kf([0, { grayscale: 100 }], [100, { grayscale: 0 }])),
  A("hoverForward", "Nudge forward", "hover", 300, E.snappy, kf([0, { x: 0 }], [100, { x: 6 }])),
  A("hoverBack", "Nudge back", "hover", 300, E.snappy, kf([0, { x: 0 }], [100, { x: -6 }])),
  A("hoverSink", "Sink", "hover", 300, E.snappy, kf([0, { y: 0 }], [100, { y: 4 }])),
  A("hoverRotate", "Rotate a bit", "hover", 400, E.snappy, kf([0, { rotate: 0 }], [100, { rotate: 8 }])),
  A("hoverSpin", "Spin", "hover", 600, E.io, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("hoverFlip", "Flip (3D)", "hover", 700, E.io, kf([0, { perspective: 600, rotateY: 0 }], [100, { perspective: 600, rotateY: 180 }]))
];
var MOTION_CATALOG = [...attention, ...entrances, ...reveals, ...text, ...svg, ...exits, ...loops, ...hover];
var BY_ID = new Map(MOTION_CATALOG.map((a) => [a.id, a]));
if (BY_ID.size !== MOTION_CATALOG.length) throw new Error("motion catalog: duplicate ids");
var CATALOG_PREFIX = "cat:";
var catalogRef = (id) => `${CATALOG_PREFIX}${id}`;
var isCatalogRef = (ref) => !!ref && ref.startsWith(CATALOG_PREFIX);
var catalogEntry = (ref) => isCatalogRef(ref) ? BY_ID.get(ref.slice(CATALOG_PREFIX.length)) : ref ? BY_ID.get(ref) : void 0;
function catalogAnimation(ref) {
  const c = catalogEntry(ref);
  if (!c) return void 0;
  return { id: catalogRef(c.id), name: c.name, duration: c.duration, easing: c.easing, iterations: c.iterations ?? 1, direction: c.direction ?? "normal", keyframes: c.keyframes.map((k) => ({ ...k })), ...c.origin ? { origin: c.origin } : {} };
}

// packages/core/src/motion.ts
var VALUE_KEYS = [
  "opacity",
  "x",
  "y",
  "scale",
  "scaleX",
  "scaleY",
  "rotate",
  "rotateX",
  "rotateY",
  "skewX",
  "skewY",
  "blur",
  "radius",
  "background",
  "color",
  "xp",
  "yp",
  "z",
  "perspective",
  "brightness",
  "contrast",
  "saturate",
  "grayscale",
  "hue",
  "sepia",
  "invert",
  "letterSpacing",
  "wordSpacing",
  "draw",
  "weight",
  "clip",
  "shadow",
  "textShadow",
  "borderColor",
  "bgPos",
  "bgSize",
  "fill",
  "stroke",
  "width",
  "height"
];
var TEXT_KEYS = /* @__PURE__ */ new Set(["background", "color", "clip", "shadow", "textShadow", "borderColor", "bgPos", "bgSize", "fill", "stroke", "width", "height"]);
var NUM_KEYS = VALUE_KEYS.filter((k) => !TEXT_KEYS.has(k));
var FILTERS = [
  ["blur", (v) => `blur(${v}px)`],
  ["brightness", (v) => `brightness(${v}%)`],
  ["contrast", (v) => `contrast(${v}%)`],
  ["saturate", (v) => `saturate(${v}%)`],
  ["grayscale", (v) => `grayscale(${v}%)`],
  ["sepia", (v) => `sepia(${v}%)`],
  ["hue", (v) => `hue-rotate(${v}deg)`],
  ["invert", (v) => `invert(${v}%)`]
];
var FILTER_KEYS = FILTERS.map(([k]) => k);
var drawsLines = (a) => !!a?.keyframes.some((k) => k.draw !== void 0);
var LOOP_PRESETS = {
  pulse: { label: "Pulse", duration: 1600, easing: "easeInOut", keyframes: [{ at: 0, scale: 1 }, { at: 50, scale: 1.06 }, { at: 100, scale: 1 }] },
  float: { label: "Float", duration: 3200, easing: "easeInOut", keyframes: [{ at: 0, y: 0 }, { at: 50, y: -12 }, { at: 100, y: 0 }] },
  spin: { label: "Spin", duration: 2400, easing: "linear", keyframes: [{ at: 0, rotate: 0 }, { at: 100, rotate: 360 }] },
  bounce: { label: "Bounce", duration: 1400, easing: "easeOut", keyframes: [{ at: 0, y: 0 }, { at: 28, y: -18 }, { at: 50, y: 0 }, { at: 64, y: -7 }, { at: 78, y: 0 }, { at: 100, y: 0 }] },
  wiggle: { label: "Wiggle", duration: 1e3, easing: "easeInOut", keyframes: [{ at: 0, rotate: 0 }, { at: 20, rotate: -6 }, { at: 40, rotate: 6 }, { at: 60, rotate: -3 }, { at: 80, rotate: 2 }, { at: 100, rotate: 0 }] },
  breathe: { label: "Breathe", duration: 3600, easing: "easeInOut", keyframes: [{ at: 0, opacity: 1, scale: 1 }, { at: 50, opacity: 0.72, scale: 0.97 }, { at: 100, opacity: 1, scale: 1 }] },
  shake: { label: "Shake", duration: 800, easing: "easeInOut", keyframes: [{ at: 0, x: 0 }, { at: 20, x: -8 }, { at: 40, x: 8 }, { at: 60, x: -5 }, { at: 80, x: 4 }, { at: 100, x: 0 }] },
  swing: { label: "Swing", duration: 2200, easing: "easeInOut", keyframes: [{ at: 0, rotate: -8 }, { at: 50, rotate: 8 }, { at: 100, rotate: -8 }] }
};
var LOOP_OPTIONS = [...Object.keys(LOOP_PRESETS).map((k) => ({ value: k, label: LOOP_PRESETS[k].label })), { value: "custom", label: "Custom animation\u2026" }];
var motionOf = (p2) => p2.motion ?? { animations: [] };
var animationById = (p2, id) => !id ? void 0 : isCatalogRef(id) ? catalogAnimation(id) : (p2?.motion?.animations ?? []).find((a) => a.id === id);
var SCROLL_KEYS = [["opacity", "o"], ["x", "x"], ["y", "y"], ["scale", "s"], ["rotate", "r"], ["blur", "b"]];
var SCROLL_VALUE_KEYS = SCROLL_KEYS.map(([k]) => k);
function* walkStepTree(steps) {
  for (const s4 of steps) {
    yield s4;
    if (s4.kind === "if") {
      yield* walkStepTree(s4.then);
      yield* walkStepTree(s4.else);
    }
    if (s4.kind === "repeat") yield* walkStepTree(s4.steps);
    if ((s4.kind === "apiRequest" || s4.kind === "mcpTool" || s4.kind === "checkout") && s4.onError) yield* walkStepTree(s4.onError);
  }
}
function* allSteps(p2) {
  for (const a of p2.logic.actions) yield* walkStepTree(a.steps);
}
function fxVariants(n) {
  const out2 = n.effects ? [n.effects] : [];
  for (const o of Object.values(n.responsiveEffects ?? {})) {
    if (!o) continue;
    const e = {};
    for (const [k, v] of Object.entries(o)) if (v !== null && v !== void 0) e[k] = v;
    if (Object.keys(e).length) out2.push(e);
  }
  return out2;
}
function fxAnimations(e) {
  const out2 = [];
  if (e.appear?.animation) out2.push(e.appear.animation);
  if (e.appear?.exit) out2.push(e.appear.exit);
  if (e.loop?.preset === "custom" && e.loop.animation) out2.push(e.loop.animation);
  for (const r of [e.hoverAnimation, e.pressAnimation, e.focusAnimation, e.exit, e.enter]) if (r?.animation) out2.push(r.animation);
  if (e.stagger) out2.push(e.stagger.animation || DEFAULT_STAGGER);
  if (e.scrollTimeline?.animation) out2.push(e.scrollTimeline.animation);
  return out2;
}
var DEFAULT_STAGGER = "cat:fadeInUpSoft";
var SPLIT_TYPES = /* @__PURE__ */ new Set(["element.text", "element.heading", "element.badge", "element.quote", "html.element"]);
var SCENE_TYPES = /* @__PURE__ */ new Set(["layout.section", "layout.container", "layout.stack", "layout.card", "layout.grid", "html.element"]);
var APPEAR_PRESET_IDS = /* @__PURE__ */ new Set(["fade", "slideUp", "slideDown", "slideLeft", "slideRight", "scale", "blur"]);
var PAGE_TRANSITION_IDS = /* @__PURE__ */ new Set(["none", "fade", "slide", "slideUp", "scale", "blur", "slideDown", "slideRight", "zoomOut", "flip", "flipY", "rotate", "wipe", "wipeUp", "wipeDown", "wipeLeft", "circle", "diamond", "curtain", "blinds", "push", "pushUp", "cube", "swing", "fold", "glitch", "morph", "custom"]);
function motionIssues(p2) {
  const out2 = [];
  const err = (path, message) => out2.push({ level: "error", path, message });
  const warn = (path, message) => out2.push({ level: "warning", path, message });
  const m = motionOf(p2);
  const ids = /* @__PURE__ */ new Set();
  m.animations.forEach((a, i) => {
    if (ids.has(a.id)) err(`motion.animations[${i}]`, `Two animations share the id ${a.id}`);
    ids.add(a.id);
    if (a.keyframes.length < 2) err(`motion.animations[${i}]`, `"${a.name}" needs at least 2 keyframes`);
    if (a.keyframes.some((k) => k.at < 0 || k.at > 100)) err(`motion.animations[${i}]`, `"${a.name}" has a keyframe outside 0\u2013100%`);
    if (!(a.duration > 0)) err(`motion.animations[${i}]`, `"${a.name}" needs a duration above 0`);
  });
  const sceneIds = /* @__PURE__ */ new Set();
  const known = (ref) => !!ref && (ids.has(ref) || !!catalogAnimation(ref));
  for (const { node, path } of walkProject(p2)) {
    for (const v of fxVariants(node).slice(node.effects ? 1 : 0)) for (const ref of fxAnimations(v)) if (!known(ref)) warn(path, `${node.name ?? node.type}: a breakpoint plays an animation that no longer exists`);
    for (const [vi, v] of fxVariants(node).entries()) {
      const at = vi === 0 && node.effects ? `${path}.effects` : `${path}.responsiveEffects`;
      if (v?.appear && !APPEAR_PRESET_IDS.has(v.appear.preset)) err(`${at}.appear.preset`, `${node.name ?? node.type}: appear preset "${String(v.appear.preset)}" doesn't exist (use ${[...APPEAR_PRESET_IDS].join(", ")})`);
      if (v?.loop && v.loop.preset !== "custom" && !(v.loop.preset in LOOP_PRESETS)) err(`${at}.loop.preset`, `${node.name ?? node.type}: loop preset "${String(v.loop.preset)}" doesn't exist (use ${Object.keys(LOOP_PRESETS).join(", ")} or custom)`);
    }
    const e = node.effects;
    if (!e) continue;
    if (e.appear?.animation && !known(e.appear.animation)) warn(path, `${node.name ?? node.type}: its appear animation was deleted (the preset plays instead)`);
    if (e.loop?.preset === "custom" && !known(e.loop.animation)) warn(path, `${node.name ?? node.type}: pick an animation for its loop`);
    for (const [label, r] of [["hover", e.hoverAnimation], ["press", e.pressAnimation], ["focus", e.focusAnimation], ["exit", e.exit], ["enter", e.enter]]) if (r && !known(r.animation)) warn(path, `${node.name ?? node.type}: its ${label} animation no longer exists`);
    if (e.appear?.exit && !known(e.appear.exit)) warn(path, `${node.name ?? node.type}: its scroll-out animation no longer exists`);
    if (e.scrollTimeline && !known(e.scrollTimeline.animation)) warn(path, `${node.name ?? node.type}: pick an animation for its scroll timeline`);
    if (e.stagger && !node.children?.length && !/repeat|collection/i.test(node.type)) warn(path, `${node.name ?? node.type}: staggering needs layers inside`);
    const drawn = fxAnimations(e).some((r) => drawsLines(animationById(p2, r)));
    if (drawn && !/svg|icon|html\.element/.test(node.type) && !node.children?.length) warn(path, `${node.name ?? node.type}: line drawing only shows on SVG shapes (icons, SVG, HTML svg)`);
    if (e.scene) sceneIds.add(node.id);
    if (e.pointer && e.drag) warn(path, `${node.name ?? node.type}: pointer effects and dragging both move it; keep one`);
    if (e.appear?.split && !SPLIT_TYPES.has(node.type)) warn(path, `${node.name ?? node.type}: only text layers reveal word by word; this one reveals as a whole`);
    if (e.appear?.split && node.type === "html.element" && node.children?.length) warn(path, `${node.name ?? node.type}: word reveals split this tag's own text; set it on the text layers inside instead`);
    if (e.scene && (!SCENE_TYPES.has(node.type) || !node.children?.length)) warn(path, `${node.name ?? node.type}: only layouts with layers inside can be scroll scenes`);
  }
  const scan = (n, inScene, path) => {
    if (n.effects?.scroll?.source === "scene" && !inScene) warn(path, `${n.name ?? n.type}: follows a scroll scene but isn't inside one`);
    n.children?.forEach((c, i) => scan(c, inScene || !!n.effects?.scene, `${path}.children[${i}]`));
  };
  p2.pages.forEach((pg, i) => scan(pg.root, false, `pages[${i}].root`));
  const nodeIds = new Set([...walkProject(p2)].map((v) => v.node.id));
  const pt = m.pageTransition;
  if (pt && !PAGE_TRANSITION_IDS.has(pt.preset)) err("motion.pageTransition.preset", `Page transition "${String(pt.preset)}" doesn't exist (use ${[...PAGE_TRANSITION_IDS].join(", ")})`);
  if (pt?.preset === "custom" && (!known(pt.in) && !known(pt.out))) warn("motion.pageTransition", "Pick the animations for the custom page transition");
  for (const s4 of allSteps(p2)) {
    if (s4.kind !== "playAnimation") continue;
    if (!s4.target || !nodeIds.has(s4.target)) err("logic", "A Play animation step points at a layer that no longer exists");
    if (s4.mode !== "stop" && !known(s4.animation)) err("logic", "A Play animation step needs an animation from the Motion library");
  }
  return out2;
}

// packages/core/src/validate.ts
function validateProject(p2, registry = coreRegistry) {
  const issues = [];
  const err = (path, message) => issues.push({ level: "error", path, message });
  const warn = (path, message) => issues.push({ level: "warning", path, message });
  const knownBps = new Set(breakpointList(p2).map((b) => b.id));
  if (p2.schemaVersion !== SCHEMA_VERSION) err("schemaVersion", `Unsupported schema version ${p2.schemaVersion} (expected ${SCHEMA_VERSION})`);
  if (!LANGUAGES[p2.targets.language]) err("targets.language", `Unknown language ${p2.targets.language}`);
  if (!p2.pages.length) err("pages", "Project needs at least one page");
  const routes = /* @__PURE__ */ new Set();
  const pageIds = /* @__PURE__ */ new Set();
  const paramRouteCollection = /* @__PURE__ */ new Map();
  for (const [i, pg] of p2.pages.entries()) {
    if (!/^\/([a-z0-9\-]+|:[a-zA-Z][a-zA-Z0-9_]*)?(\/([a-z0-9\-]+|:[a-zA-Z][a-zA-Z0-9_]*))*$/.test(pg.route)) err(`pages[${i}].route`, `Route "${pg.route}" must start with / and use lowercase letters, numbers, - or / (CMS pages use one :field segment)`);
    if (routes.has(pg.route)) err(`pages[${i}].route`, `Duplicate route ${pg.route}`);
    if (pageIds.has(pg.id)) err(`pages[${i}].id`, `Duplicate page id ${pg.id}`);
    routes.add(pg.route);
    pageIds.add(pg.id);
    const params = routeParams(pg.route);
    if (pg.collection) {
      const col = p2.data.collections.find((c) => c.id === pg.collection);
      if (!col) err(`pages[${i}].collection`, `CMS page "${pg.name}" uses a collection that doesn't exist`);
      if (params.length !== 1) err(`pages[${i}].route`, `CMS page "${pg.name}" needs exactly one :field in its route, e.g. /blog/:slug`);
      else if (col && params[0] !== "id" && !col.fields.some((f2) => f2.key === params[0])) err(`pages[${i}].route`, `":${params[0]}" isn't a field of ${col.name}`);
      else paramRouteCollection.set(pg.route, pg.collection);
    } else if (params.length) err(`pages[${i}].route`, `Only CMS pages can have :params in the route`);
  }
  if (p2.pages.length && !routes.has("/")) warn("pages", "No home page at route /");
  const collections = new Set(p2.data.collections.map((c) => c.id));
  const state = new Map(p2.logic.state.map((s4) => [s4.key, s4]));
  const actions = new Set(p2.logic.actions.map((a2) => a2.id));
  const authOn = !!p2.auth?.enabled;
  const itemCtx = itemContexts(p2);
  const colById = new Map(p2.data.collections.map((c) => [c.id, c]));
  const checkBinding = (path, b, nodeId) => {
    if (b.startsWith("=")) {
      if (!b.slice(1).trim()) err(path, `Write a formula`);
      return;
    }
    const [ns, key] = b.split(".");
    if (ns === "data" && key && collections.has(key)) return;
    if (ns === "state" && key && state.has(key)) return;
    if (ns === "item" && key || b === "item" || b === "index") {
      const cid = nodeId ? itemCtx.get(nodeId) : void 0;
      if (cid?.startsWith("repeat:")) {
        const sv = state.get(cid.slice(7));
        if (b === "item" || b === "index" || !sv) return;
        const fields = sv.fields ?? [];
        if ((sv.item ?? "object") === "object" && fields.length && !fields.some((f2) => f2.key === key)) err(path, `Items of "${sv.key}" have no field "${key}"`);
        return;
      }
      if (b === "index") return err(path, `"index" only works inside a Repeater`);
      if (b === "item") return err(path, `"item" only works inside a Repeater over a plain list`);
      const col = cid ? colById.get(cid) : void 0;
      if (!col) return err(path, `"${b}" only works inside a Collection list, a Repeater or on a CMS page`);
      if (key !== "id" && !col.fields.some((f2) => f2.key === key)) err(path, `${col.name} has no field "${key}"`);
      return;
    }
    err(path, `Binding "${b}" doesn't point at an existing collection or state value`);
  };
  const inMaster = /* @__PURE__ */ new Set();
  for (const c of p2.components ?? []) for (const v of walkNode(c.root, "", "")) inMaster.add(v.node.id);
  const checkParamLink = (path, route, nodeId) => {
    if (!isParamRoute(route) || inMaster.has(nodeId)) return;
    const need = paramRouteCollection.get(route);
    const have = itemCtx.get(nodeId);
    if (!need) return;
    if (have !== need) err(path, `Links to "${route}" need to sit inside a Collection list of ${colById.get(need)?.name ?? need}`);
  };
  const nodeIds = /* @__PURE__ */ new Set();
  for (const { node, path, parent } of walkProject(p2)) {
    if (nodeIds.has(node.id)) err(`${path}.id`, `Duplicate node id ${node.id}`);
    nodeIds.add(node.id);
    const def = registry.get(node.type);
    if (!def) {
      err(`${path}.type`, `Unknown block type ${node.type}`);
      continue;
    }
    if (node.type === "component.instance") {
      const cdef = (p2.components ?? []).find((c) => c.id === node.props.component);
      const keys = new Set((cdef?.props ?? []).filter((x) => x.type === "slot").map((x) => x.key));
      for (const c of node.children ?? []) {
        if (c.type !== "component.slot") err(`${path}.children`, `Put layers into one of the component's slots, not straight into the instance`);
        else if (!keys.has(String(c.props.slot))) err(`${path}.children`, `${cdef?.name ?? "This component"} has no slot "${String(c.props.slot)}"`);
      }
    } else if (node.children?.length && !def.acceptsChildren) err(`${path}.children`, `${def.label} can't contain children`);
    if (node.type === "component.slot" && parent?.type !== "component.instance") err(path, `Slot layers only live inside component instances`);
    for (const c of node.classes ?? []) if (!(p2.styles ?? []).some((x) => x.id === c)) warn(`${path}.classes`, `Style class "${c}" doesn't exist`);
    for (const [k, v] of Object.entries(node.props)) {
      const spec = def.props[k];
      if (!spec) {
        warn(`${path}.props.${k}`, `${def.label} has no prop "${k}"`);
        continue;
      }
      if (spec.dependsOn && !node.props[spec.dependsOn]) continue;
      const t2 = spec.type;
      if (t2 === "number" && typeof v !== "number") err(`${path}.props.${k}`, `"${k}" must be a number`);
      if (t2 === "boolean" && typeof v !== "boolean") err(`${path}.props.${k}`, `"${k}" must be true/false`);
      if (["string", "text", "image", "url", "code", "svg"].includes(t2) && typeof v !== "string") err(`${path}.props.${k}`, `"${k}" must be text`);
      if (t2 === "enum" && !spec.options?.includes(String(v))) err(`${path}.props.${k}`, `"${k}" must be one of ${spec.options?.join(", ")}`);
      if (t2 === "list" && !Array.isArray(v)) err(`${path}.props.${k}`, `"${k}" must be a list`);
      if (t2 === "icon" && !hasIcon(v)) warn(`${path}.props.${k}`, `Unknown icon "${String(v)}"`);
      if (t2 === "date" && (typeof v !== "string" || Number.isNaN(new Date(v).getTime()))) err(`${path}.props.${k}`, `"${k}" must be a date`);
      if (t2 === "color" && typeof v !== "string") err(`${path}.props.${k}`, `"${k}" must be a color`);
      if (t2 === "object" && (typeof v !== "object" || v === null || Array.isArray(v))) err(`${path}.props.${k}`, `"${k}" must be an object`);
      if (t2 === "action" && typeof v === "string" && !actions.has(v)) err(`${path}.props.${k}`, `Action "${v}" doesn't exist`);
      if (t2 === "route" && typeof v === "string" && !routes.has(v)) err(`${path}.props.${k}`, `Page route "${v}" doesn't exist`);
      if (t2 === "route" && typeof v === "string" && routes.has(v)) checkParamLink(`${path}.props.${k}`, v, node.id);
      if (t2 === "collection" && (typeof v !== "string" || !collections.has(v)) && !(!v && spec.required === false)) err(`${path}.props.${k}`, `Pick a collection for the ${def.label}`);
      if (t2 === "field" && typeof v === "string" && v) {
        const col = colById.get(String(node.props[spec.fieldOf ?? "collection"] ?? ""));
        if (col && v !== "id" && !col.fields.some((f2) => f2.key === v)) err(`${path}.props.${k}`, `${col.name} has no field "${v}"`);
      }
    }
    for (const [k, spec] of Object.entries(def.props)) {
      if (spec.required && node.props[k] === void 0 && !node.bind?.[k]) err(`${path}.props.${k}`, `${def.label} needs "${spec.label}"`);
      if (spec.type === "list" && Array.isArray(node.props[k]) && spec.item) {
        for (const [j, it] of node.props[k].entries()) {
          for (const [ik, ispec] of Object.entries(spec.item)) {
            if (ispec.type === "route" && typeof it[ik] === "string" && !routes.has(it[ik])) err(`${path}.props.${k}[${j}].${ik}`, `Page route "${it[ik]}" doesn't exist`);
            else if (ispec.type === "route" && typeof it[ik] === "string" && isParamRoute(it[ik])) err(`${path}.props.${k}[${j}].${ik}`, `Menu links can't point at a CMS page ("${it[ik]}"); link from a Collection list instead`);
          }
        }
      }
    }
    for (const [k, b] of Object.entries(node.bind ?? {})) {
      if (node.type === "component.instance") {
        const cdef = (p2.components ?? []).find((c) => c.id === node.props.component);
        const key = k.startsWith("values.") ? k.slice(7) : "";
        if (!cdef?.props.some((x) => x.key === key)) err(`${path}.bind.${k}`, `Component has no prop "${key || k}" to bind`);
        checkBinding(`${path}.bind.${k}`, b, node.id);
        continue;
      }
      if (node.type === "code.component") {
        const cdef = (p2.codeComponents ?? []).find((c) => c.id === node.props.component);
        const key = k.startsWith("values.") ? k.slice(7) : "";
        if (!cdef?.props.some((x) => x.key === key)) err(`${path}.bind.${k}`, `${cdef?.name ?? "Code component"} has no prop "${key || k}" to bind`);
        if (inMaster.has(node.id) && b.startsWith("item.")) {
          err(`${path}.bind.${k}`, `Inside a component, connect data on the instance instead`);
          continue;
        }
        checkBinding(`${path}.bind.${k}`, b, node.id);
        continue;
      }
      if ((node.type === "html.element" || node.type === "html.svg") && (k.startsWith("attr.") || k === "value" || k === "checked")) {
        checkBinding(`${path}.bind.${k}`, b, node.id);
        continue;
      }
      const spec = def.props[k];
      if (!spec) err(`${path}.bind.${k}`, `${def.label} has no prop "${k}" to bind`);
      else if (!spec.bindable) err(`${path}.bind.${k}`, `"${k}" can't be bound to data`);
      if (inMaster.has(node.id) && b.startsWith("item.")) {
        err(`${path}.bind.${k}`, `Inside a component, connect data on the instance instead (expose "${spec?.label ?? k}" as a prop)`);
        continue;
      }
      checkBinding(`${path}.bind.${k}`, b, node.id);
    }
    if (node.type === "component.instance") {
      const cdef = (p2.components ?? []).find((c) => c.id === node.props.component);
      if (!cdef) err(`${path}.props.component`, `This component was deleted`);
      else {
        const vid = String(node.props.variant ?? "");
        if (vid && !cdef.variants.some((v) => v.id === vid)) err(`${path}.props.variant`, `Variant doesn't exist on ${cdef.name}`);
        else if (vid && cdef.variants.find((v) => v.id === vid)?.state) err(`${path}.props.variant`, `Hover and pressed states apply on their own; pick a regular variant`);
        const values = node.props.values ?? {};
        for (const [key, val] of Object.entries(values)) {
          const prop = cdef.props.find((x) => x.key === key);
          if (!prop) {
            warn(`${path}.props.values.${key}`, `${cdef.name} has no prop "${key}"`);
            continue;
          }
          if (prop.type === "number" && typeof val !== "number") err(`${path}.props.values.${key}`, `"${prop.label}" must be a number`);
          if (prop.type === "boolean" && typeof val !== "boolean") err(`${path}.props.values.${key}`, `"${prop.label}" must be on/off`);
          if (["text", "image", "link", "option", "icon", "color"].includes(prop.type) && typeof val !== "string") err(`${path}.props.values.${key}`, `"${prop.label}" must be text`);
          if (prop.type === "option" && typeof val === "string" && prop.options && !prop.options.includes(val)) err(`${path}.props.values.${key}`, `"${prop.label}" must be one of ${prop.options.join(", ")}`);
          if (prop.type === "icon" && !hasIcon(val)) warn(`${path}.props.values.${key}`, `Unknown icon "${String(val)}"`);
          if (prop.type === "color" && typeof val === "string" && !tokenExists(p2.theme, val)) err(`${path}.props.values.${key}`, `Unknown design token "${val}"`);
          if (prop.type === "slot") err(`${path}.props.values.${key}`, `"${prop.label}" is a slot: drop layers into it instead`);
          if (prop.type === "link" && typeof val === "string") {
            if (!routes.has(val)) err(`${path}.props.values.${key}`, `Page route "${val}" doesn't exist`);
            else checkParamLink(`${path}.props.values.${key}`, val, node.id);
          }
        }
        for (const prop of cdef.props.filter((x) => x.type === "link" && values[x.key] === void 0)) {
          for (const v of walkNode(cdef.root, "", "")) for (const t2 of prop.targets) if (v.node.id === t2.nodeId && typeof v.node.props[t2.path] === "string") checkParamLink(`${path}.props.values.${prop.key}`, v.node.props[t2.path], node.id);
        }
      }
    }
    const styleSets = [
      ["style", node.style ?? {}],
      ...Object.entries(node.responsive ?? {}).map(([k, v]) => [`responsive.${k}`, v ?? {}]),
      ["effects.hover", node.effects?.hover ?? {}],
      ["effects.press", node.effects?.press ?? {}],
      ["effects.focus", node.effects?.focus ?? {}],
      ["effects.disabled", node.effects?.disabled ?? {}],
      ["effects.current", node.effects?.current ?? {}]
    ];
    for (const k of Object.keys(node.responsive ?? {})) if (!knownBps.has(k)) warn(`${path}.responsive.${k}`, `Styles for a breakpoint that was deleted`);
    for (const [where, set] of styleSets) {
      for (const [k, v] of Object.entries(set)) {
        if ((typeof v === "string" || typeof v === "number") && !tokenExists(p2.theme, v)) err(`${path}.${where}.${k}`, `Unknown design token "${v}"`);
        if (k === "shadows" && Array.isArray(v)) {
          for (const sh of v) if (typeof sh?.color === "string" && !tokenExists(p2.theme, sh.color)) err(`${path}.${where}.shadows`, `Unknown design token "${sh.color}"`);
        }
        if (k === "gridAreas" && typeof v === "string") {
          const e = gridAreaProblem(v);
          if (e) err(`${path}.${where}.gridAreas`, e);
        }
        if (k === "gradient" && v && typeof v === "object") {
          for (const c of [v.from, v.to]) if (!tokenExists(p2.theme, c)) err(`${path}.${where}.gradient`, `Unknown design token "${c}"`);
        }
      }
    }
  }
  const cids = /* @__PURE__ */ new Set();
  const uses = /* @__PURE__ */ new Map();
  for (const [i, c] of (p2.components ?? []).entries()) {
    const at = `components[${i}]`;
    if (cids.has(c.id)) err(`${at}.id`, `Duplicate component id ${c.id}`);
    cids.add(c.id);
    const ids = /* @__PURE__ */ new Set();
    const used = /* @__PURE__ */ new Set();
    for (const v of walkNode(c.root, "", "")) {
      ids.add(v.node.id);
      if (v.node.type === "component.instance") used.add(String(v.node.props.component));
    }
    uses.set(c.id, used);
    const keys = /* @__PURE__ */ new Set();
    for (const [j, prop] of c.props.entries()) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(prop.key)) err(`${at}.props[${j}].key`, `Prop key "${prop.key}" must be camelCase`);
      if (keys.has(prop.key)) err(`${at}.props[${j}].key`, `Duplicate prop "${prop.key}" on ${c.name}`);
      keys.add(prop.key);
      for (const t2 of prop.targets) if (!ids.has(t2.nodeId)) err(`${at}.props[${j}]`, `Prop "${prop.label}" points at a layer that was removed`);
      if (prop.type === "option" && !prop.options?.length) err(`${at}.props[${j}]`, `Option prop "${prop.label}" has no options`);
      for (const t2 of prop.targets) {
        const tn = [...walkNode(c.root, "", "")].find((v) => v.node.id === t2.nodeId)?.node;
        if (!tn) continue;
        if (prop.type === "slot" && (t2.kind !== "slot" || tn.id === c.root.id || !registry.get(tn.type)?.acceptsChildren)) err(`${at}.props[${j}]`, `Slot "${prop.label}" must point at a container inside ${c.name}`);
        if (prop.type === "color" && (t2.kind !== "style" || !["background", "color", "borderColor"].includes(t2.path))) err(`${at}.props[${j}]`, `Color prop "${prop.label}" must drive a fill, text or border color`);
      }
    }
    const vnames = /* @__PURE__ */ new Set();
    const states = /* @__PURE__ */ new Set();
    for (const [j, v] of c.variants.entries()) {
      if (vnames.has(v.name)) err(`${at}.variants[${j}]`, `Duplicate variant name "${v.name}"`);
      vnames.add(v.name);
      if (v.state && v.state !== "container") {
        if (states.has(v.state)) err(`${at}.variants[${j}]`, `${c.name} has two ${v.state} states`);
        states.add(v.state);
      }
      if (v.state === "container" && !(Number(v.maxWidth) > 0)) err(`${at}.variants[${j}]`, `Container size "${v.name}" needs a width`);
      for (const [nid, st] of Object.entries(v.styles)) {
        if (!ids.has(nid)) warn(`${at}.variants[${j}]`, `Variant "${v.name}" styles a removed layer`);
        for (const [k, val] of Object.entries(st)) if ((typeof val === "string" || typeof val === "number") && !tokenExists(p2.theme, val)) err(`${at}.variants[${j}].styles.${k}`, `Unknown design token "${val}"`);
      }
    }
  }
  const seen = /* @__PURE__ */ new Set();
  const cyc = (id, stack) => {
    if (stack.includes(id)) return true;
    if (seen.has(id)) return false;
    const r = [...uses.get(id) ?? []].some((u) => cyc(u, [...stack, id]));
    if (!r) seen.add(id);
    return r;
  };
  for (const c of p2.components ?? []) if (cyc(c.id, [])) err(`components.${c.id}`, `${c.name} contains itself (through an instance)`);
  const actionIds = new Set(p2.logic.actions.map((a2) => a2.id));
  let currentAction = "";
  const checkStep = (path, s4, owner) => {
    if (s4.kind === "runAction") {
      if (!s4.action || !actionIds.has(s4.action)) err(path, `Pick an action to run`);
      else if (s4.action === owner) err(path, `An action can't run itself`);
    }
    if (s4.kind === "element" && (!s4.target || !nodeById.has(s4.target))) err(path, `Pick the layer this step controls`);
    if (s4.kind === "navigate" && !routes.has(s4.to)) err(path, `Navigate target "${s4.to}" doesn't exist`);
    if (s4.kind === "navigate" && isParamRoute(s4.to)) err(path, `Actions can't open a CMS page directly; use a link inside a Collection list`);
    if ("key" in s4 && typeof s4.key === "string" && (s4.kind !== "dbAdd" || s4.key)) {
      const sv = state.get(s4.key);
      if (!sv) err(path, `State "${s4.key}" doesn't exist`);
      else if (s4.kind === "increment" && sv.type !== "number") err(path, `Can't increment non-number state "${s4.key}"`);
      else if (s4.kind === "appendItem" && sv.type !== "list") err(path, `Can't append to non-list state "${s4.key}"`);
      else if (s4.kind === "toggleState" && sv.type !== "boolean") err(path, `Can't toggle non-boolean state "${s4.key}"`);
      else if ((s4.kind === "addItem" || s4.kind === "removeItem" || s4.kind === "updateItem") && sv.type !== "list") err(path, `"${s4.key}" isn't a list`);
      else if (s4.kind === "setField" && sv.type !== "object") err(path, `"${s4.key}" isn't an object variable`);
      else if ((s4.kind === "setField" || s4.kind === "updateItem" && s4.field) && !(sv.fields ?? []).some((f2) => f2.key === s4.field)) err(path, `"${s4.key}" has no field "${s4.field}"`);
    }
  };
  const nodeById = /* @__PURE__ */ new Map();
  for (const v of walkProject(p2)) nodeById.set(v.node.id, v.node);
  const checkRulesAt = (path, rules) => {
    for (const r of rules) {
      if (r.op === "formula") {
        if (!String(r.value ?? "").trim()) err(path, `Write a formula for the rule`);
        continue;
      }
      if (r.source.startsWith("state.") && !state.has(r.source.slice(6).split(".")[0])) err(path, `State "${r.source.slice(6)}" doesn't exist`);
      if (!/^(state|field|item|event|response|user|ab)\./.test(r.source)) err(path, `Rule source "${r.source}" should start with state., field., item., event., user. or ab.`);
      else if (r.source.startsWith("ab.")) {
        const e = (p2.analytics?.experiments ?? []).find((x) => `ab.${x.key}` === r.source);
        if (!e) err(path, `This rule reads A/B test "${r.source.slice(3)}", which was deleted`);
        else if ((r.op === "is" || r.op === "isNot") && r.value && !e.variants.some((v) => v.key === r.value)) err(path, `${e.name} has no variant "${r.value}"`);
      }
      if (r.source.startsWith("user.") && !authOn) warn(path, `"${r.source}" rules need sign-in turned on (Users)`);
      if (r.source === "user.role" && authOn && r.value && (r.op === "is" || r.op === "isNot") && !p2.auth.roles.includes(r.value)) warn(path, `There's no "${r.value}" role`);
    }
  };
  const walkStepList = (base, list) => list.forEach((s4, j) => {
    const path = `${base}[${j}]`;
    checkStep(path, s4, currentAction);
    switch (s4.kind) {
      case "if":
        checkRulesAt(path, s4.rules);
        walkStepList(`${path}.then`, s4.then);
        walkStepList(`${path}.else`, s4.else);
        break;
      case "repeat":
        if (!String(s4.times).trim()) err(path, `Repeat needs a count`);
        walkStepList(`${path}.steps`, s4.steps);
        break;
      case "wait":
        if (!(s4.ms >= 0)) err(path, `Wait needs a time`);
        break;
      case "biometric":
        walkStepList(`${path}.then`, s4.then);
        walkStepList(`${path}.else`, s4.else);
        break;
      case "takePhoto":
      case "getLocation": {
        if (!s4.key) {
          err(path, s4.kind === "takePhoto" ? `Pick the text variable that keeps the photo` : `Pick the object variable that keeps the location`);
          break;
        }
        const sv = p2.logic.state.find((x) => x.key === s4.key);
        if (sv && s4.kind === "takePhoto" && sv.type !== "string") err(path, `"${s4.key}" needs to be a text variable to hold the photo`);
        if (sv && s4.kind === "getLocation" && sv.type !== "object") err(path, `"${s4.key}" needs to be an object variable to hold the location`);
        if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        break;
      }
      case "sendNotification":
        if (!s4.title.trim()) err(path, `Notifications need a title`);
        break;
      case "share":
        if (!s4.text?.trim() && !s4.url?.trim()) err(path, `Share needs text or a link`);
        break;
      case "enablePush":
        if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        break;
      case "apiRequest":
        if (!s4.connection && !s4.url.trim()) err(path, `API request needs a URL (or pick a saved request)`);
        for (const m of s4.map ?? []) if (!state.has(m.key)) err(path, `Response goes into "${m.key}", which doesn't exist`);
        if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        break;
      case "dbLoad":
      case "dbAdd":
      case "dbUpdate":
      case "dbDelete": {
        const c = p2.data.collections.find((x) => x.id === s4.collection);
        const label = s4.kind === "dbLoad" ? "Load records" : s4.kind === "dbAdd" ? "Add record" : s4.kind === "dbUpdate" ? "Change record" : "Delete record";
        if (!c) {
          err(path, `${label}: pick a collection`);
          break;
        }
        if (c.storage !== "wren") err(path, `${label}: "${c.name}" isn't in Wren Database yet (ask Wren Agent to make it live)`);
        const keys = new Set(c.fields.map((f2) => f2.key));
        if (s4.kind === "dbLoad") {
          if (!state.has(s4.key) || state.get(s4.key).type !== "list") err(path, `${label}: pick a list variable for the records`);
          for (const w of s4.where ?? []) if (w.field && !keys.has(w.field) && !w.field.startsWith("_")) err(path, `${label}: "${c.name}" has no field "${w.field}"`);
          if (s4.sort && !keys.has(s4.sort) && !["_created", "_updated"].includes(s4.sort)) err(path, `${label}: "${c.name}" has no field "${s4.sort}" to sort by`);
        } else if (s4.kind === "dbAdd" || s4.kind === "dbUpdate") {
          for (const f2 of s4.fields) if (f2.key && !keys.has(f2.key)) err(path, `${label}: "${c.name}" has no field "${f2.key}"`);
          if (s4.kind === "dbAdd") {
            for (const f2 of c.fields.filter((x) => x.required)) if (!s4.fields.some((x) => x.key === f2.key && x.value.trim())) err(path, `${label}: "${f2.label}" is required`);
          }
          if (s4.kind === "dbAdd" && s4.key && (!state.has(s4.key) || state.get(s4.key).type !== "object")) err(path, `${label}: the new record goes into "${s4.key}", which isn't an object variable`);
          if (s4.kind === "dbUpdate" && !s4.id.trim()) err(path, `${label}: say which record (item.id in a list)`);
        } else if (!s4.id.trim()) err(path, `${label}: say which record (item.id in a list)`);
        if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        break;
      }
      case "loadOrders":
        if (!p2.store?.enabled) {
          err(path, `Turn the store on (Store) to load orders`);
          break;
        }
        if (p2.store.orders === "firebase" ? !authOn || p2.auth.backend !== "firebase" : !authOn || p2.auth.backend !== "supabase") err(path, p2.store.orders === "firebase" ? `Load my orders with Firebase orders needs Firebase sign-in (Users)` : `Load my orders needs Supabase sign-in (Users)`);
        if (!state.has(s4.key) || state.get(s4.key).type !== "list") err(path, `Pick a list variable for the orders`);
        break;
      case "addToCart":
      case "updateCart":
      case "clearCart":
      case "applyCoupon":
      case "setShipping":
      case "checkout":
        if (!p2.store?.enabled) {
          err(path, `Turn the store on (Store) to use ${s4.kind === "checkout" ? "Checkout" : "cart steps"}`);
          break;
        }
        if (s4.kind === "addToCart" && !s4.product.trim()) err(path, `Add to cart needs the product (event.id in a product grid)`);
        if (s4.kind === "updateCart" && (!s4.line.trim() || !s4.qty.trim())) err(path, `Change cart line needs the line and how many`);
        if (s4.kind === "checkout") {
          if (!p2.store.payments.length) err(path, `Switch on a payment provider in Store \u2192 Payments`);
          else if (s4.provider && !p2.store.payments.includes(s4.provider)) err(path, `${s4.provider} isn't switched on in Store \u2192 Payments`);
          if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        }
        break;
      case "mcpTool": {
        const c = p2.integrations.find((x) => x.id === s4.connection && (x.provider ?? x.id) === "mcp");
        if (!c) err(path, `Pick an MCP server for this step`);
        else if (!s4.tool) err(path, `Pick a tool from ${c.name ?? "the MCP server"}`);
        else {
          const t2 = c.mcp?.tools.find((x) => x.name === s4.tool);
          if (!t2) warn(path, `${c.name ?? "The MCP server"} doesn't list "${s4.tool}" any more (Reload tools in Integrations)`);
          else for (const q of t2.params) if (q.required && !(s4.args ?? []).some((a2) => a2.key === q.key && a2.value.trim())) err(path, `"${s4.tool}" needs ${q.key}`);
        }
        for (const m of s4.map ?? []) if (m.key && !state.has(m.key)) err(path, `Result goes into "${m.key}", which doesn't exist`);
        if (s4.onError) walkStepList(`${path}.onError`, s4.onError);
        break;
      }
      case "openModal":
      case "closeModal":
        if (s4.modal && nodeById.get(s4.modal)?.type !== "layout.modal") err(path, `That modal was removed`);
        else if (s4.kind === "openModal" && !s4.modal) err(path, `Pick a modal to open`);
        break;
      case "signIn":
        if (!authOn) err(path, `Sign in needs sign-in turned on (Users)`);
        else if (s4.provider && !p2.auth.providers.includes(s4.provider)) warn(path, `${providerInfo(s4.provider)?.label ?? s4.provider} isn't switched on in Users`);
        break;
      case "signOut":
        if (!authOn) err(path, `Sign out needs sign-in turned on (Users)`);
        break;
      case "emitEvent":
        if (!s4.event) err(path, `Pick the event to fire`);
        else if (!(p2.components ?? []).some((c) => (c.events ?? []).some((e) => e.key === s4.event))) warn(path, `No component has a "${s4.event}" event`);
        break;
      case "setVariant": {
        const inst = nodeById.get(s4.instance);
        const def = inst?.type === "component.instance" ? (p2.components ?? []).find((c) => c.id === inst.props.component) : void 0;
        if (!def) err(path, `Pick a component copy to switch`);
        else if (s4.variant && !def.variants.some((v) => v.id === s4.variant && !v.state)) err(path, `${def.name} has no such variant`);
        break;
      }
    }
  });
  for (const [i, a2] of p2.logic.actions.entries()) {
    currentAction = a2.id;
    walkStepList(`logic.actions[${i}].steps`, a2.steps);
  }
  currentAction = "";
  for (const [i, pg] of p2.pages.entries()) for (const [j, t2] of (pg.triggers ?? []).entries()) {
    const at = `pages[${i}].triggers[${j}]`;
    if (t2.kind === "change" && !String(t2.watch ?? "").trim()) warn(at, `Pick what this trigger watches (a variable or a formula)`);
    if (!actions.has(t2.action)) err(at, `Trigger runs an action that doesn't exist`);
    if (t2.kind === "timer" && !(Number(t2.ms) > 0)) err(at, `Timer needs a delay`);
    if (t2.kind === "scroll" && !(Number(t2.percent) >= 0 && Number(t2.percent) <= 100)) err(at, `Scroll depth must be 0-100%`);
  }
  const FIELD_TYPES = /* @__PURE__ */ new Set(["element.input", "element.textarea", "element.select", "element.checkbox", "element.radioGroup", "element.toggle", "element.slider", "element.ratingInput", "element.fileUpload", "element.signature"]);
  for (const { node, path } of walkProject(p2)) {
    if (node.visibleIf?.length) checkRulesAt(`${path}.visibleIf`, node.visibleIf);
    if (node.type === "layout.form") {
      const seen2 = /* @__PURE__ */ new Map();
      const stack = [...node.children ?? []];
      while (stack.length) {
        const n = stack.shift();
        if (n.type === "layout.form") {
          err(`${path}`, `Forms can't sit inside forms`);
          continue;
        }
        if (FIELD_TYPES.has(n.type)) seen2.set(String(n.props.name ?? ""), (seen2.get(String(n.props.name ?? "")) ?? 0) + 1);
        stack.push(...n.children ?? []);
      }
      for (const [name, c] of seen2) if (c > 1 && name) warn(`${path}`, `${c} fields are called "${name}" in form "${String(node.props.name)}"; only the last one is kept (unless the others are hidden by rules)`);
      if (node.props.multiStep === true && (node.children?.length ?? 0) < 2) warn(`${path}`, `Multi-step forms need at least 2 steps (one child layer per step)`);
    }
  }
  const a = p2.auth;
  if (!authOn) {
    for (const n of authLayers(p2)) err(`node.${n.id}`, `${n.type === "block.navbar" ? "The navbar's user menu" : registry.get(n.type)?.label ?? n.type} needs sign-in turned on (Users)`);
    for (const [i, pg] of p2.pages.entries()) if (pg.access) err(`pages[${i}].access`, `"${pg.name}" is members-only, but sign-in is off (Users)`);
  } else if (a) {
    const roles = new Set(a.roles);
    if (!a.roles.length) err("auth.roles", "Add at least one role");
    if (roles.size !== a.roles.length) err("auth.roles", "Two roles have the same name");
    if (!roles.has(a.defaultRole)) err("auth.defaultRole", `New members get the "${a.defaultRole}" role, which doesn't exist`);
    const methods = activeFallbacks(a);
    if (!a.providers.length && !methods.length) err("auth.providers", "Pick at least one way to sign in");
    for (const id of a.providers) {
      const why = providerBlocked(a.backend, id);
      if (why) err("auth.providers", why);
    }
    const be = backendInfo(a.backend);
    if (a.backend === "firebase") {
      for (const id of a.providers) if (providerInfo(id)?.firebase === "oidc") warn(`auth.providers.${id}`, `Firebase signs in with ${providerInfo(id).label} through a custom OIDC provider ("oidc.${id}", needs Identity Platform). Supabase supports it out of the box.`);
    }
    for (const m of ["password", "magicLink", "emailCode", "phone"]) if (a.fallback[m] && !be.supports[m]) warn(`auth.fallback.${m}`, `${be.label} can't do ${m === "emailCode" ? "email codes" : m}, so that option stays hidden`);
    for (const id of a.providers) if (!AUTH_PROVIDERS.some((x) => x.id === id)) err(`auth.providers`, `Unknown sign-in provider "${id}"`);
    const pageAt = (r) => p2.pages.find((pg) => pg.route === r);
    const sign = pageAt(a.signInRoute);
    if (!sign) err("auth.signInRoute", `Sign-in page "${a.signInRoute}" doesn't exist (Users \u2192 Add sign-in pages)`);
    else if (sign.access) err("auth.signInRoute", `The sign-in page can't be members-only`);
    if (!pageAt(a.afterSignIn)) err("auth.afterSignIn", `After sign-in page "${a.afterSignIn}" doesn't exist`);
    if (!pageAt(a.afterSignOut)) err("auth.afterSignOut", `After sign-out page "${a.afterSignOut}" doesn't exist`);
    else if (pageAt(a.afterSignOut).access) warn("auth.afterSignOut", `People land on a members-only page after signing out`);
    if (a.resetRoute && !pageAt(a.resetRoute)) err("auth.resetRoute", `Reset page "${a.resetRoute}" doesn't exist`);
    if (methods.includes("password") && !a.resetRoute) warn("auth.resetRoute", `Passwords are on but there's no Reset password page`);
    for (const [i, pg] of p2.pages.entries()) for (const r of pg.access?.roles ?? []) if (!roles.has(r)) err(`pages[${i}].access`, `"${pg.name}" is limited to "${r}", which isn't a role`);
    const emails = /* @__PURE__ */ new Set();
    for (const u of a.testUsers) {
      if (!roles.has(u.role)) warn(`auth.testUsers.${u.id}`, `Test account ${u.name} has the "${u.role}" role, which doesn't exist`);
      if (emails.has(u.email.toLowerCase())) warn(`auth.testUsers.${u.id}`, `Two test accounts use ${u.email}`);
      emails.add(u.email.toLowerCase());
    }
    const conn = authConnected(p2);
    if (!conn.connected) warn("auth.backend", `Sign-in isn't connected to ${be.label} yet (${conn.missing.join(", ")}): exported apps run demo sign-in`);
  }
  let mailing = false;
  for (const { node, path } of walkProject(p2)) {
    if (node.type !== "layout.form") continue;
    const st = formEmailSettings(node);
    if (!sendsEmail(st)) continue;
    mailing = true;
    for (const to of splitEmails(node.props.notifyTo)) if (!EMAIL_RE.test(to)) err(`${path}.props.notifyTo`, `"${to}" isn't an email address`);
    if (st.autoReply) {
      const f2 = fieldsIn(node).find((x) => x.name === st.autoReplyTo);
      if (!f2) err(`${path}.props.autoReplyTo`, `Auto-reply goes to the "${st.autoReplyTo}" field, which isn't in form "${st.form}"`);
      else if (f2.type !== "element.input") warn(`${path}.props.autoReplyTo`, `Auto-reply field "${st.autoReplyTo}" should be an email input`);
    }
  }
  if (mailing && !p2.email?.from?.trim()) warn("email", "Forms send emails: pick a sender in Project settings \u2192 Email");
  else if (mailing && p2.email && !EMAIL_RE.test(p2.email.from.trim())) err("email.from", `"${p2.email.from}" isn't an email address`);
  const assetIds = new Set((p2.assets ?? []).map((a2) => a2.id));
  const missing2 = (v) => [...collectAssetRefs(v)].filter((id) => !assetIds.has(id));
  for (const { node, path } of walkProject(p2)) {
    if (missing2([node.props, node.style, node.responsive]).length) err(path, `${registry.get(node.type)?.label ?? node.type} uses a file that was deleted from Assets`);
    if (node.type === "element.image" && isAssetRef(node.props.src) && !String(node.props.alt ?? "").trim()) warn(`${path}.props.alt`, `Add alt text for ${assetById(p2, String(node.props.src).slice(6))?.name ?? "this image"} (screen readers + SEO)`);
    if (node.type === "element.svg" && !sanitizeSvg(String(node.props.svg ?? ""))) err(`${path}.props.svg`, "SVG code needs an <svg> element");
  }
  for (const [i, c] of p2.data.collections.entries()) if (missing2(c.seed).length) err(`data.collections[${i}]`, `${c.name} has records pointing at deleted files`);
  for (const [i, s4] of (p2.styles ?? []).entries()) if (missing2(s4).length) err(`styles[${i}]`, `Class "${s4.name}" uses a deleted image`);
  if (missing2(p2.site).length) err("site", "Site settings point at a deleted file (share image or favicon)");
  for (const [i, pg] of p2.pages.entries()) if (missing2(pg.meta).length) err(`pages[${i}].meta`, `"${pg.name}" share image was deleted`);
  for (const [i, f2] of (p2.fonts ?? []).entries()) {
    if (!assetIds.has(f2.asset)) err(`fonts[${i}]`, `Font "${f2.family}" lost its file`);
    if (!f2.family.trim()) err(`fonts[${i}]`, "A font needs a family name");
  }
  for (const i of seoIssues(p2)) issues.push(i);
  for (const i of v08bIssues(p2)) issues.push(i);
  for (const i of motionIssues(p2)) issues.push(i);
  for (const i of v09bIssues(p2)) issues.push(i);
  for (const i of storeIssues(p2)) issues.push(i);
  for (const i of integrationIssues(p2)) issues.push(i);
  for (const i of databaseIssues(p2)) issues.push(i);
  for (const i of analyticsIssues(p2)) issues.push(i);
  for (const i of flowIssues(p2)) issues.push({ level: i.level, path: i.flow ? `backend.${i.flow}` : "logic", message: i.message });
  for (const [i, c] of p2.customCode.entries()) {
    if (c.status === "needs-rewrite") err(`customCode[${i}]`, `Custom code "${c.name}" is written in ${LANGUAGES[c.language]?.label ?? c.language} and needs a rewrite for ${LANGUAGES[p2.targets.language].label} before publishing`);
  }
  return issues;
}
var hasErrors = (issues) => issues.some((i) => i.level === "error");

// packages/core/src/fonts.ts
var FALLBACK_STACK = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  display: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  handwriting: "'Segoe Script', 'Brush Script MT', cursive",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
};
var RAW = `Inter|sans|100-900
Roboto|sans|100,300,400,500,700,900
Roboto Flex|sans|100-900
Recursive|sans|300-900
Open Sans|sans|300-800
Lato|sans|100,300,400,700,900
Montserrat|sans|100-900
Poppins|sans|100-900
Raleway|sans|100-900
Nunito|sans|200-900
Nunito Sans|sans|200-900
Source Sans 3|sans|200-900
PT Sans|sans|400,700
Noto Sans|sans|100-900
Work Sans|sans|100-900
DM Sans|sans|100-900
Manrope|sans|200-800
Rubik|sans|300-900
Karla|sans|200-800
Mulish|sans|200-900
Barlow|sans|100-900
IBM Plex Sans|sans|100-700
Fira Sans|sans|100-900
Ubuntu|sans|300,400,500,700
Titillium Web|sans|200,300,400,600,700,900
Hind|sans|300-700
Mukta|sans|200-800
Heebo|sans|100-900
Assistant|sans|200-800
Cabin|sans|400-700
Exo 2|sans|100-900
Josefin Sans|sans|100-700
Quicksand|sans|300-700
Comfortaa|sans|300-700
Varela Round|sans|400
Fredoka|sans|300-700
Outfit|sans|100-900
Plus Jakarta Sans|sans|200-800
Sora|sans|100-800
Urbanist|sans|100-900
Lexend|sans|100-900
Figtree|sans|300-900
Onest|sans|100-900
Albert Sans|sans|100-900
Red Hat Display|sans|300-900
Red Hat Text|sans|300-700
Epilogue|sans|100-900
Public Sans|sans|100-900
Libre Franklin|sans|100-900
Archivo|sans|100-900
Chivo|sans|100-900
Space Grotesk|sans|300-700
Instrument Sans|sans|400-700
Bricolage Grotesque|sans|200-800
Schibsted Grotesk|sans|400-900
Hanken Grotesk|sans|100-900
Be Vietnam Pro|sans|100-900
Kanit|sans|100-900
Prompt|sans|100-900
Oxygen|sans|300,400,700
Arimo|sans|400-700
Oswald|sans|200-700
Rajdhani|sans|300-700
Cairo|sans|200-900
Tajawal|sans|200,300,400,500,700,800,900
Noto Sans Devanagari|sans|100-900
Noto Sans Arabic|sans|100-900
Noto Sans JP|sans|100-900
Playfair Display|serif|400-900
Merriweather|serif|300,400,700,900
Lora|serif|400-700
PT Serif|serif|400,700
Noto Serif|serif|100-900
Source Serif 4|serif|200-900
Libre Baskerville|serif|400,700
Cormorant Garamond|serif|300-700
Cormorant|serif|300-700
EB Garamond|serif|400-800
Crimson Pro|serif|200-900
Crimson Text|serif|400,600,700
Spectral|serif|200-800
Bitter|serif|100-900
Roboto Slab|serif|100-900
Zilla Slab|serif|300-700
Arvo|serif|400,700
Fraunces|serif|100-900
Newsreader|serif|200-800
Literata|serif|200-900
DM Serif Display|serif|400
DM Serif Text|serif|400
Instrument Serif|serif|400
Young Serif|serif|400
Cinzel|serif|400-900
Prata|serif|400
Old Standard TT|serif|400,700
Tinos|serif|400,700
Noto Serif Devanagari|serif|100-900
Bebas Neue|display|400
Anton|display|400
Archivo Black|display|400
Abril Fatface|display|400
Alfa Slab One|display|400
Righteous|display|400
Teko|display|300-700
Barlow Condensed|display|100-900
Big Shoulders Display|display|100-900
Syne|display|400-800
Unbounded|display|200-900
Orbitron|display|400-900
Audiowide|display|400
Bungee|display|400
Monoton|display|400
Russo One|display|400
Black Ops One|display|400
Yeseva One|display|400
Lobster|display|400
Press Start 2P|display|400
Silkscreen|display|400,700
Pacifico|handwriting|400
Dancing Script|handwriting|400-700
Caveat|handwriting|400-700
Great Vibes|handwriting|400
Satisfy|handwriting|400
Permanent Marker|handwriting|400
Shadows Into Light|handwriting|400
Indie Flower|handwriting|400
Amatic SC|handwriting|400,700
Kalam|handwriting|300,400,700
Patrick Hand|handwriting|400
Architects Daughter|handwriting|400
Sacramento|handwriting|400
Parisienne|handwriting|400
Allura|handwriting|400
Kaushan Script|handwriting|400
Courgette|handwriting|400
Yellowtail|handwriting|400
Cookie|handwriting|400
Gochi Hand|handwriting|400
JetBrains Mono|mono|100-800
Fira Code|mono|300-700
Space Mono|mono|400,700
Roboto Mono|mono|100-700
Source Code Pro|mono|200-900
IBM Plex Mono|mono|100-700
Inconsolata|mono|200-900
DM Mono|mono|300,400,500
Ubuntu Mono|mono|400,700
Courier Prime|mono|400,700
VT323|mono|400`;
var parseWeights = (w) => w.includes("-") ? (() => {
  const [a, b] = w.split("-").map(Number);
  const out2 = [];
  for (let x = a; x <= b; x += 100) out2.push(x);
  return out2;
})() : w.split(",").map(Number);
var GOOGLE_FONTS = RAW.split("\n").map((l) => {
  const [family, category, w] = l.split("|");
  return { family, category, weights: parseWeights(w) };
});
var BY_FAMILY = new Map(GOOGLE_FONTS.map((f2) => [f2.family.toLowerCase(), f2]));
var googleFont = (family) => BY_FAMILY.get(family.trim().toLowerCase());
function fontStack(family, category = googleFont(family)?.category ?? "sans") {
  return `'${family.replace(/'/g, "")}', ${FALLBACK_STACK[category]}`;
}

// packages/ai/src/wrenml.ts
var BARE = /^[A-Za-z#_][\w.\-#%/]*$/;
var RESERVED = /* @__PURE__ */ new Set(["true", "false", "null"]);
var shortCache = null;
function shortNames(reg) {
  if (shortCache?.reg === reg) return shortCache;
  const count = /* @__PURE__ */ new Map();
  for (const d of reg.all()) {
    const s4 = d.type.split(".")[1];
    count.set(s4, (count.get(s4) ?? 0) + 1);
  }
  const toShort = /* @__PURE__ */ new Map(), toLong = /* @__PURE__ */ new Map();
  for (const d of reg.all()) {
    const [kind, s4] = d.type.split(".");
    if (count.get(s4) === 1 && (kind === "element" || kind === "layout" || kind === "block")) {
      toShort.set(d.type, s4);
      toLong.set(s4, d.type);
    }
  }
  shortCache = { reg, toShort, toLong };
  return shortCache;
}
var WrenMLError = class extends Error {
  line;
  constructor(line, msg) {
    super(`line ${line}: ${msg}`);
    this.line = line;
  }
};
function tokens(s4, line) {
  const out2 = [];
  let i = 0;
  while (i < s4.length) {
    while (s4[i] === " ") i++;
    if (i >= s4.length) break;
    const start = i;
    let depth = 0, inStr = false;
    for (; i < s4.length; i++) {
      const c = s4[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") depth--;
      else if (c === " " && depth === 0) break;
    }
    if (inStr || depth !== 0) throw new WrenMLError(line, "unclosed quote or bracket");
    out2.push(s4.slice(start, i));
  }
  return out2;
}
function value(raw, line) {
  if (raw === "") return "";
  const c = raw[0];
  if (c === '"' || c === "{" || c === "[" || /^-?\d/.test(raw) || RESERVED.has(raw)) {
    try {
      return JSON.parse(raw);
    } catch {
      if (/^-?\d/.test(raw) && BARE.test("x" + raw)) return raw;
      throw new WrenMLError(line, `bad value ${raw.slice(0, 40)}`);
    }
  }
  return raw;
}
function parseNodeLine(src, line, opts = {}) {
  const reg = opts.registry ?? coreRegistry;
  const t2 = tokens(src.trim(), line);
  if (!t2.length) throw new WrenMLError(line, "empty layer");
  const name = t2[0];
  const type = name.includes(".") ? name : shortNames(reg).toLong.get(name) ?? name;
  const n = { id: "", type, props: {} };
  const cleared = [];
  for (const tok of t2.slice(1)) {
    const first = tok[0];
    if (first === "#") {
      n.id = tok.slice(1);
      continue;
    }
    if (first === "-" && !tok.includes("=")) {
      cleared.push(tok.slice(1));
      continue;
    }
    const eq = tok.indexOf("=");
    if (eq < 1) throw new WrenMLError(line, `expected key=value, got ${tok.slice(0, 40)}`);
    const key = tok.slice(first === "." || first === "@" || first === "+" ? 1 : 0, eq), v = value(tok.slice(eq + 1), line);
    if (first === ".") (n.style ??= {})[key] = v;
    else if (first === "@") (n.bind ??= {})[key] = String(v);
    else if (first === "+") n[key] = v;
    else n.props[key] = v;
  }
  if (opts.defaults !== false) {
    const f2 = n.style?.fontFamily;
    if (typeof f2 === "string" && f2 && !f2.includes(",")) n.style.fontFamily = fontStack(f2.replace(/^['"]|['"]$/g, ""));
    if (Array.isArray(n.rules)) n.rules = n.rules.map((r) => r.id ? r : { ...r, id: newId("rule") });
  }
  if (opts.defaults !== false && reg.has(type)) {
    const d = reg.defaultsFor(type);
    for (const k of cleared) delete d[k];
    n.props = { ...d, ...n.props };
  }
  if (!n.id) n.id = newId("n");
  return n;
}
function parseNodes(text2, opts = {}, lineOffset = 0) {
  const roots = [];
  const stack = [];
  const lines2 = text2.split("\n");
  let base = -1;
  lines2.forEach((raw, i) => {
    if (!raw.trim() || raw.trim().startsWith("//")) return;
    const indent = raw.length - raw.trimStart().length;
    if (indent % 2) throw new WrenMLError(i + 1 + lineOffset, "indent must be a multiple of two spaces");
    if (base < 0) base = indent;
    const depth = (indent - base) / 2;
    if (depth < 0) throw new WrenMLError(i + 1 + lineOffset, "indent is left of the first layer");
    const node = parseNodeLine(raw, i + 1 + lineOffset, opts);
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent) {
      if (depth !== 0 && roots.length) throw new WrenMLError(i + 1 + lineOffset, "layer is indented too far");
      roots.push(node);
    } else {
      if (depth > parent.depth + 1) throw new WrenMLError(i + 1 + lineOffset, "layer is indented too far");
      (parent.node.children ??= []).push(node);
    }
    stack.push({ depth, node });
  });
  return roots;
}

// packages/ai/src/extract.ts
function extractWrenML(reply) {
  const m = /```(?:wrenml|wren|text)?\n([\s\S]*?)```/.exec(reply);
  return (m ? m[1] : reply).replace(/\s+$/, "");
}

// packages/ai/src/score.ts
function shape(n, d = 0, out2 = []) {
  out2.push(`${d}:${n.type}`);
  for (const c of n.children ?? []) shape(c, d + 1, out2);
  return out2;
}
function facts(n, out2 = []) {
  const t2 = n.type;
  out2.push(t2);
  for (const [k, v] of Object.entries(n.props ?? {})) out2.push(`${t2}|${k}=${JSON.stringify(v)}`);
  for (const [k, v] of Object.entries(n.style ?? {})) out2.push(`${t2}|.${k}=${JSON.stringify(v)}`);
  for (const [k, v] of Object.entries(n.bind ?? {})) out2.push(`${t2}|@${k}=${v}`);
  for (const [bp, s4] of Object.entries(n.responsive ?? {})) for (const [k, v] of Object.entries(s4 ?? {})) out2.push(`${t2}|${bp}.${k}=${JSON.stringify(v)}`);
  for (const c of n.children ?? []) facts(c, out2);
  return out2;
}
function lcs(a, b) {
  if (!a.length || !b.length) return 0;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}
function f1(a, b) {
  const m = /* @__PURE__ */ new Map();
  for (const x of b) m.set(x, (m.get(x) ?? 0) + 1);
  let hit = 0;
  for (const x of a) {
    const k = m.get(x) ?? 0;
    if (k > 0) {
      hit++;
      m.set(x, k - 1);
    }
  }
  if (!a.length || !b.length) return a.length === b.length ? 1 : 0;
  const p2 = hit / a.length, r = hit / b.length;
  return p2 + r ? 2 * p2 * r / (p2 + r) : 0;
}
var norm = (n) => ({ ...n, id: "", children: n.children?.map(norm), ...n.rules ? { rules: n.rules.map(({ id: _i, ...r }) => r) } : {} });
function scoreWrenML(predicted, gold2) {
  const g = parseNodes(gold2)[0];
  let p2;
  try {
    const roots = parseNodes(extractWrenML(predicted));
    if (roots.length !== 1) throw new Error(`${roots.length} root layers`);
    p2 = roots[0];
  } catch (e) {
    return { parse: false, valid: false, exact: false, structure: 0, facts: 0, score: 0, error: e.message };
  }
  const proj = createProject("score");
  proj.pages[0].root.children = [p2];
  const valid = !hasErrors(validateProject(proj));
  const sa = shape(p2), sb = shape(g);
  const structure = lcs(sa, sb) / Math.max(sa.length, sb.length);
  const fa = f1(facts(p2), facts(g));
  const exact = JSON.stringify(norm(p2)) === JSON.stringify(norm(g));
  return { parse: true, valid, exact, structure, facts: fa, score: exact ? 1 : 0.1 * +valid + 0.35 * structure + 0.55 * fa };
}
function summarize(scores) {
  const avg = (f2) => scores.length ? scores.reduce((a, s4) => a + f2(s4), 0) / scores.length : 0;
  return { n: scores.length, parse: avg((s4) => +s4.parse), valid: avg((s4) => +s4.valid), exact: avg((s4) => +s4.exact), structure: avg((s4) => s4.structure), facts: avg((s4) => s4.facts), score: avg((s4) => s4.score) };
}

// scripts/ai/score.ts
var [testFile, predFile] = process.argv.slice(2);
var gold = /* @__PURE__ */ new Map();
for (const l of readFileSync(testFile, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l);
  gold.set(r.id, { style: r.style, source: r.source, resolved: r.resolved, target: r.messages[2].content });
}
var groups = /* @__PURE__ */ new Map();
var add = (k, s4) => groups.set(k, [...groups.get(k) ?? [], s4]);
var missing = 0;
for (const l of readFileSync(predFile, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l);
  const g = gold.get(r.id);
  if (!g) {
    missing++;
    continue;
  }
  const s4 = scoreWrenML(r.prediction, g.target);
  add("all", s4);
  add(`style:${g.style}`, s4);
  add(`source:${g.source.startsWith("section:") ? "unseen sections" : "random trees"}`, s4);
  add(g.resolved ? "plain values" : "theme variables", s4);
}
var out = Object.fromEntries([...groups].map(([k, v]) => [k, Object.fromEntries(Object.entries(summarize(v)).map(([a, b]) => [a, Math.round(b * 1e3) / 1e3]))]));
console.log(JSON.stringify({ ...out, missing }, null, 2));
