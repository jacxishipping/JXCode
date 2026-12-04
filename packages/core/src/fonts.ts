import { axisRequest } from "./v08b.ts";
import type { CustomFont, Project, StyleTokens } from "./types.ts";
import { newId } from "./walk.ts";

/** v0.8 fonts: a bundled Google Fonts catalog (works offline), uploaded font files, and the font stacks layers use. */

export type FontCategory = "sans" | "serif" | "display" | "handwriting" | "mono";
export interface GoogleFont { family: string; category: FontCategory; weights: number[] }

export const FONT_CATEGORIES: { id: FontCategory; label: string }[] = [
  { id: "sans", label: "Sans serif" }, { id: "serif", label: "Serif" }, { id: "display", label: "Display" }, { id: "handwriting", label: "Handwriting" }, { id: "mono", label: "Monospace" },
];

export const FALLBACK_STACK: Record<FontCategory, string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  display: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  handwriting: "'Segoe Script', 'Brush Script MT', cursive",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

// family|category|weights ("100-900" = every hundred in the range, variable font)
const RAW = `Inter|sans|100-900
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

const parseWeights = (w: string) => w.includes("-")
  ? (() => { const [a, b] = w.split("-").map(Number) as [number, number]; const out: number[] = []; for (let x = a; x <= b; x += 100) out.push(x); return out; })()
  : w.split(",").map(Number);

export const GOOGLE_FONTS: GoogleFont[] = RAW.split("\n").map((l) => { const [family, category, w] = l.split("|") as [string, FontCategory, string]; return { family, category, weights: parseWeights(w) }; });
const BY_FAMILY = new Map(GOOGLE_FONTS.map((f) => [f.family.toLowerCase(), f]));
export const googleFont = (family: string) => BY_FAMILY.get(family.trim().toLowerCase());

/** Theme font tokens layers can point at. */
export const FONT_BODY = "family.body";
export const FONT_HEADING = "family.heading";

/** "'Playfair Display', Georgia, serif" for a catalog family. */
export function fontStack(family: string, category: FontCategory = googleFont(family)?.category ?? "sans"): string {
  return `'${family.replace(/'/g, "")}', ${FALLBACK_STACK[category]}`;
}

/** First family in a CSS stack, unquoted: "'Playfair Display', serif" → "Playfair Display". */
export function primaryFamily(stack: string | undefined): string {
  const first = String(stack ?? "").split(",")[0] ?? "";
  return first.trim().replace(/^['"]|['"]$/g, "");
}

function* styleSets(p: Project): Generator<StyleTokens | undefined> {
  const fromNode = function* (n: Project["pages"][number]["root"]): Generator<StyleTokens | undefined> {
    yield n.style; for (const r of Object.values(n.responsive ?? {})) yield r;
    for (const c of n.children ?? []) yield* fromNode(c);
  };
  for (const pg of p.pages) yield* fromNode(pg.root);
  for (const c of p.components ?? []) { yield* fromNode(c.root); for (const v of c.variants) for (const st of Object.values(v.styles)) yield st; }
  for (const s of p.styles ?? []) { yield s.style; for (const r of Object.values(s.responsive ?? {})) yield r; }
}

/** Every font family the project uses (theme + layers + classes), with where it comes from. */
export function usedFonts(p: Project): { family: string; source: "google" | "custom" | "system" }[] {
  const stacks = new Set<string>([p.theme.typography.fontFamily, p.theme.typography.headingFamily]);
  for (const st of styleSets(p)) if (st?.fontFamily && !st.fontFamily.startsWith("family.")) stacks.add(st.fontFamily);
  const seen = new Map<string, "google" | "custom" | "system">();
  for (const stack of stacks) {
    const fam = primaryFamily(stack);
    if (!fam || seen.has(fam)) continue;
    // Google families come from the font picker, always quoted ('Playfair Display', …); bare names like "Inter, system-ui" mean "use it if installed".
    const quoted = /^\s*['"]/.test(stack);
    seen.set(fam, (p.fonts ?? []).some((f) => f.family === fam) ? "custom" : quoted && googleFont(fam) ? "google" : "system");
  }
  return [...seen.entries()].map(([family, source]) => ({ family, source }));
}

/** Weights requested from Google: regular → bold range the styles use, limited to what the family has. */
export function requestWeights(f: GoogleFont): number[] {
  const want = f.weights.filter((w) => w >= 400 && w <= 700);
  return want.length ? want : [f.weights.includes(400) ? 400 : f.weights[0]!];
}

/** Variable-font axes any layer sets (wght, wdth, opsz…). */
export function usedAxes(p: Project): Set<string> {
  const out = new Set<string>();
  for (const st of styleSets(p)) for (const k of Object.keys(st?.fontAxes ?? {})) out.add(k);
  return out;
}

/** One stylesheet URL per Google family (a bad family can't break the others). Variable families load full ranges once axes are in use. */
export function googleFontUrls(p: Project): string[] {
  const axes = usedAxes(p);
  return usedFonts(p).filter((f) => f.source === "google").map((f) => {
    const g = googleFont(f.family)!;
    const fam = encodeURIComponent(g.family).replace(/%20/g, "+");
    const range = axes.size ? axisRequest(g.family, axes) : null;
    if (range) return `https://fonts.googleapis.com/css2?family=${fam}${range}&display=swap`;
    const w = requestWeights(g);
    return `https://fonts.googleapis.com/css2?family=${fam}${w.length === 1 && w[0] === 400 ? "" : `:wght@${w.join(";")}`}&display=swap`;
  });
}

const FORMAT: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };

/** @font-face rules for uploaded fonts, given each asset's URL. */
export function customFontFaces(p: Project, urlFor: (assetId: string) => string | undefined): string {
  return (p.fonts ?? []).map((f) => {
    const url = urlFor(f.asset);
    if (!url) return "";
    const a = (p.assets ?? []).find((x) => x.id === f.asset);
    const ext = (/\.([a-z0-9]+)$/i.exec(a?.name ?? "")?.[1] ?? "woff2").toLowerCase();
    return `@font-face { font-family: '${f.family.replace(/'/g, "")}'; src: url("${url}") format("${FORMAT[ext] ?? "woff2"}"); font-weight: ${f.weight}; font-style: ${f.style}; font-display: swap; }`;
  }).filter(Boolean).join("\n");
}

const WEIGHT_WORDS: [RegExp, number][] = [[/thin|hairline/i, 100], [/extra-?light|ultra-?light/i, 200], [/light/i, 300], [/medium/i, 500], [/semi-?bold|demi-?bold/i, 600], [/extra-?bold|ultra-?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]];

const STYLE_TOKEN = /^(thin|hairline|extra-?light|ultra-?light|light|regular|book|normal|medium|semi-?bold|demi-?bold|bold|extra-?bold|ultra-?bold|black|heavy|italic|oblique|[1-9]00)+(italic|oblique)?$/i;

/** Guess family, weight and style from a font file name: "PlayfairDisplay-BoldItalic.woff2" → Playfair Display, 700, italic. */
export function fontFromFileName(name: string): { family: string; weight: number; style: "normal" | "italic" } {
  const base = name.replace(/\.[^.]+$/, "").replace(/[-_ ]?\[?(variablefont|vf)(?![a-z]).*$/i, "");
  const parts = base.split(/[-_ ]+/).filter(Boolean);
  const stylePart = parts.length > 1 && STYLE_TOKEN.test(parts[parts.length - 1]!) ? parts.pop()! : "";
  const family = parts.join(" ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim() || "Custom font";
  const num = /([1-9]00)/.exec(stylePart);
  const weight = num ? Number(num[1]) : WEIGHT_WORDS.find(([re]) => re.test(stylePart))?.[1] ?? 400;
  return { family, weight, style: /italic|oblique/i.test(stylePart) ? "italic" : "normal" };
}

export function addCustomFont(p: Project, f: Omit<CustomFont, "id">): { project: Project; id: string } {
  const id = newId("fnt");
  return { project: { ...p, version: p.version + 1, fonts: [...(p.fonts ?? []), { ...f, id }] }, id };
}
export function updateCustomFont(p: Project, id: string, patch: Partial<Omit<CustomFont, "id">>): Project {
  const before = (p.fonts ?? []).find((f) => f.id === id);
  if (!before) return p;
  let next: Project = { ...p, version: p.version + 1, fonts: (p.fonts ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)) };
  // Renaming a family: stacks that pointed at the old name follow.
  if (patch.family && patch.family !== before.family && !(p.fonts ?? []).some((f) => f.id !== id && f.family === before.family)) {
    const swap = (stack: string) => (primaryFamily(stack) === before.family ? stack.replace(/^\s*(['"]?)[^,'"]+\1/, `'${patch.family}'`) : stack);
    next = { ...next, theme: { ...next.theme, typography: { ...next.theme.typography, fontFamily: swap(next.theme.typography.fontFamily), headingFamily: swap(next.theme.typography.headingFamily) } } };
  }
  return next;
}
export function removeCustomFont(p: Project, id: string): Project {
  return { ...p, version: p.version + 1, fonts: (p.fonts ?? []).filter((f) => f.id !== id) };
}

/** Pick the theme's body or heading font. */
export function setThemeFont(p: Project, slot: "body" | "heading" | "both", stack: string): Project {
  const t = p.theme.typography;
  return { ...p, version: p.version + 1, theme: { ...p.theme, typography: { ...t, fontFamily: slot === "heading" ? t.fontFamily : stack, headingFamily: slot === "body" ? t.headingFamily : stack } } };
}

/** Stack for an uploaded family. */
export const customStack = (family: string) => `'${family.replace(/'/g, "")}', ${FALLBACK_STACK.sans}`;
