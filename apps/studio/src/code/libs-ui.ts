/**
 * v1.2h: stand-ins for MUI (@mui/material, icons, styles, system) and Chakra UI (@chakra-ui/react v2 + the v3 part
 * namespaces, @chakra-ui/icons), so apps built on them run in the studio. Both sit on one style engine: sx / style props
 * (spacing scales, palette + colour tokens, responsive arrays + breakpoint objects, pseudo states, nested selectors)
 * become real CSS classes injected into the rendering document, so the original markup + look come through. Components
 * keep each library's DOM shape + class names (MuiButton-root, chakra-button…) so the app's own CSS still applies. The
 * export keeps the real packages.
 */
import { inject, hash, iconKit, reactIconName, lucideName, DOM_PROP, STYLED_SHEET, scopeCss } from "./libs.ts";

type R = typeof import("react");
type P = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ================================================================ the style engine */
type Flavor = "mui" | "chakra";
interface Eng { f: Flavor; theme: P }
const SHORT: Record<string, string | string[]> = {
  p: "padding", pt: "paddingTop", pr: "paddingRight", pb: "paddingBottom", pl: "paddingLeft", px: ["paddingLeft", "paddingRight"], py: ["paddingTop", "paddingBottom"], ps: "paddingInlineStart", pe: "paddingInlineEnd", paddingX: ["paddingLeft", "paddingRight"], paddingY: ["paddingTop", "paddingBottom"], paddingStart: "paddingInlineStart", paddingEnd: "paddingInlineEnd",
  m: "margin", mt: "marginTop", mr: "marginRight", mb: "marginBottom", ml: "marginLeft", mx: ["marginLeft", "marginRight"], my: ["marginTop", "marginBottom"], ms: "marginInlineStart", me: "marginInlineEnd", marginX: ["marginLeft", "marginRight"], marginY: ["marginTop", "marginBottom"], marginStart: "marginInlineStart", marginEnd: "marginInlineEnd",
  w: "width", h: "height", minW: "minWidth", maxW: "maxWidth", minH: "minHeight", maxH: "maxHeight", boxSize: ["width", "height"],
  bg: "background", bgColor: "backgroundColor", bgcolor: "backgroundColor", bgImage: "backgroundImage", bgImg: "backgroundImage", bgSize: "backgroundSize", bgPos: "backgroundPosition", bgRepeat: "backgroundRepeat",
  rounded: "borderRadius", roundedTop: ["borderTopLeftRadius", "borderTopRightRadius"], roundedBottom: ["borderBottomLeftRadius", "borderBottomRightRadius"], roundedLeft: ["borderTopLeftRadius", "borderBottomLeftRadius"], roundedRight: ["borderTopRightRadius", "borderBottomRightRadius"],
  shadow: "boxShadow", align: "alignItems", justify: "justifyContent", flexDir: "flexDirection", wrap: "flexWrap", pos: "position",
  templateColumns: "gridTemplateColumns", templateRows: "gridTemplateRows", templateAreas: "gridTemplateAreas", area: "gridArea", autoFlow: "gridAutoFlow",
  borderX: ["borderLeft", "borderRight"], borderY: ["borderTop", "borderBottom"], borderStartWidth: "borderInlineStartWidth", borderEndWidth: "borderInlineEndWidth",
  insetX: ["left", "right"], insetY: ["top", "bottom"], textColor: "color", textDecor: "textDecoration", noOfLines: "WebkitLineClamp", lineClamp: "WebkitLineClamp",
  displayPrint: "display", typography: "font",
};
const CSS_PROPS = "display flex flexGrow flexShrink flexBasis flexDirection flexWrap flexFlow alignItems alignContent alignSelf justifyContent justifyItems justifySelf placeItems placeContent order gap rowGap columnGap gridTemplateColumns gridTemplateRows gridColumn gridRow gridArea gridAutoFlow gridAutoColumns gridAutoRows gridColumnStart gridColumnEnd width height minWidth maxWidth minHeight maxHeight padding paddingTop paddingRight paddingBottom paddingLeft margin marginTop marginRight marginBottom marginLeft color background backgroundColor backgroundImage backgroundSize backgroundPosition backgroundRepeat border borderTop borderRight borderBottom borderLeft borderWidth borderStyle borderColor borderRadius borderTopWidth borderBottomWidth borderLeftWidth borderRightWidth borderTopColor borderBottomColor borderTopLeftRadius borderTopRightRadius borderBottomLeftRadius borderBottomRightRadius boxShadow position top right bottom left inset zIndex overflow overflowX overflowY opacity cursor textAlign textTransform textDecoration textOverflow fontSize fontWeight fontFamily fontStyle lineHeight letterSpacing whiteSpace wordBreak overflowWrap transition transform transformOrigin visibility objectFit objectPosition boxSizing verticalAlign pointerEvents userSelect filter backdropFilter aspectRatio listStyleType listStylePosition outline outlineOffset content float clear resize animation fill stroke".split(" ");
const STYLE_PROPS = new Set([...Object.keys(SHORT), ...CSS_PROPS]);
const PSEUDO: Record<string, string> = {
  _hover: "&:hover, &[data-hover]", _active: "&:active, &[data-active]", _focus: "&:focus, &[data-focus]", _focusVisible: "&:focus-visible", _focusWithin: "&:focus-within", _disabled: "&:disabled, &[disabled], &[aria-disabled=true], &[data-disabled]",
  _before: "&::before", _after: "&::after", _first: "&:first-of-type", _last: "&:last-of-type", _even: "&:nth-of-type(even)", _odd: "&:nth-of-type(odd)", _placeholder: "&::placeholder", _checked: "&[aria-checked=true], &[data-checked], &:checked",
  _selected: "&[aria-selected=true], &[data-selected]", _expanded: "&[aria-expanded=true], &[data-expanded]", _invalid: "&[aria-invalid=true], &[data-invalid]", _groupHover: "[role=group]:hover &, .group:hover &", _visited: "&:visited", _readOnly: "&[aria-readonly=true], &[readonly]", _open: "&[data-state=open], &[open]", _notFirst: "&:not(:first-of-type)", _notLast: "&:not(:last-of-type)",
};
const kebabCss = (k: string) => (k.startsWith("--") ? k : k.replace(/^(Webkit|Moz|ms)/, (m) => `-${m.toLowerCase()}`).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
const UNITLESS = /^(opacity|zIndex|fontWeight|lineHeight|flex|flexGrow|flexShrink|order|zoom|WebkitLineClamp|aspectRatio|gridRow|gridColumn|gridColumnStart|gridColumnEnd|gridRowStart|gridRowEnd|columnCount|scale)$/;
const SPACE = /^(padding|margin|gap|rowGap|columnGap|top|right|bottom|left|inset)/;
const SIZE = /^(width|height|minWidth|maxWidth|minHeight|maxHeight|flexBasis)$/;
const COLORISH = /(color|Color)$|^(background|fill|stroke|border|borderTop|borderBottom|borderLeft|borderRight|outline|boxShadow)$/;

/* --- token tables */
const hues = (list: string) => list.split(",").reduce((o, c, i) => ({ ...o, [i === 0 ? 50 : i * 100]: c }), {} as Record<number, string>);
const CHAKRA_COLORS: Record<string, Record<number, string> | string> = {
  gray: hues("#F7FAFC,#EDF2F7,#E2E8F0,#CBD5E0,#A0AEC0,#718096,#4A5568,#2D3748,#1A202C,#171923"), red: hues("#FFF5F5,#FED7D7,#FEB2B2,#FC8181,#F56565,#E53E3E,#C53030,#9B2C2C,#822727,#63171B"),
  orange: hues("#FFFAF0,#FEEBC8,#FBD38D,#F6AD55,#ED8936,#DD6B20,#C05621,#9C4221,#7B341E,#652B19"), yellow: hues("#FFFFF0,#FEFCBF,#FAF089,#F6E05E,#ECC94B,#D69E2E,#B7791F,#975A16,#744210,#5F370E"),
  green: hues("#F0FFF4,#C6F6D5,#9AE6B4,#68D391,#48BB78,#38A169,#2F855A,#276749,#22543D,#1C4532"), teal: hues("#E6FFFA,#B2F5EA,#81E6D9,#4FD1C5,#38B2AC,#319795,#2C7A7B,#285E61,#234E52,#1D4044"),
  blue: hues("#EBF8FF,#BEE3F8,#90CDF4,#63B3ED,#4299E1,#3182CE,#2B6CB0,#2C5282,#2A4365,#1A365D"), cyan: hues("#EDFDFD,#C4F1F9,#9DECF9,#76E4F7,#0BC5EA,#00B5D8,#00A3C4,#0987A0,#086F83,#065666"),
  purple: hues("#FAF5FF,#E9D8FD,#D6BCFA,#B794F4,#9F7AEA,#805AD5,#6B46C1,#553C9A,#44337A,#322659"), pink: hues("#FFF5F7,#FED7E2,#FBB6CE,#F687B3,#ED64A6,#D53F8C,#B83280,#97266D,#702459,#521B41"),
  white: "#FFFFFF", black: "#000000", transparent: "transparent", current: "currentColor",
  // v3 semantic tokens (light).
  fg: "#18181b", "fg.muted": "#52525b", "fg.subtle": "#a1a1aa", "fg.error": "#dc2626", "bg.subtle": "#fafafa", "bg.muted": "#f4f4f5", "bg.emphasized": "#e4e4e7", "bg.panel": "#ffffff", border: "#e4e4e7", "border.muted": "#f4f4f5",
};
const CHAKRA_SPACE_NAMED: Record<string, string> = { px: "1px", full: "100%" };
const CHAKRA_SIZES: Record<string, string> = { full: "100%", "3xs": "14rem", "2xs": "16rem", xs: "20rem", sm: "24rem", md: "28rem", lg: "32rem", xl: "36rem", "2xl": "42rem", "3xl": "48rem", "4xl": "56rem", "5xl": "64rem", "6xl": "72rem", "7xl": "80rem", "8xl": "90rem", prose: "60ch", "container.sm": "640px", "container.md": "768px", "container.lg": "1024px", "container.xl": "1280px", min: "min-content", max: "max-content", fit: "fit-content" };
const CHAKRA_FONT: Record<string, string> = { "2xs": "0.625rem", xs: "0.75rem", sm: "0.875rem", md: "1rem", lg: "1.125rem", xl: "1.25rem", "2xl": "1.5rem", "3xl": "1.875rem", "4xl": "2.25rem", "5xl": "3rem", "6xl": "3.75rem", "7xl": "4.5rem", "8xl": "6rem", "9xl": "8rem" };
const WEIGHTS: Record<string, string> = { hairline: "100", thin: "200", light: "300", normal: "400", regular: "400", medium: "500", semibold: "600", bold: "700", extrabold: "800", black: "900", fontWeightLight: "300", fontWeightRegular: "400", fontWeightMedium: "500", fontWeightBold: "700" };
const CHAKRA_RADII: Record<string, string> = { none: "0", sm: "0.125rem", base: "0.25rem", md: "0.375rem", lg: "0.5rem", xl: "0.75rem", "2xl": "1rem", "3xl": "1.5rem", "4xl": "2rem", full: "9999px", l1: "0.125rem", l2: "0.25rem", l3: "0.375rem" };
const CHAKRA_SHADOWS: Record<string, string> = { xs: "0 0 0 1px rgba(0, 0, 0, 0.05)", sm: "0 1px 2px 0 rgba(0, 0, 0, 0.05)", base: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)", md: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)", lg: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)", xl: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)", "2xl": "0 25px 50px -12px rgba(0, 0, 0, 0.25)", outline: "0 0 0 3px rgba(66, 153, 225, 0.6)", inner: "inset 0 2px 4px 0 rgba(0,0,0,0.06)", none: "none", "dark-lg": "rgba(0, 0, 0, 0.1) 0px 0px 0px 1px, rgba(0, 0, 0, 0.2) 0px 5px 10px, rgba(0, 0, 0, 0.4) 0px 15px 40px" };
const LINE_HEIGHTS: Record<string, string> = { normal: "normal", none: "1", shorter: "1.25", short: "1.375", base: "1.5", tall: "1.625", taller: "2" };
const LETTER: Record<string, string> = { tighter: "-0.05em", tight: "-0.025em", normal: "0", wide: "0.025em", wider: "0.05em", widest: "0.1em" };
const ZI: Record<string, string> = { hide: "-1", auto: "auto", base: "0", docked: "10", dropdown: "1000", sticky: "1100", banner: "1200", overlay: "1300", modal: "1400", popover: "1500", skipLink: "1600", toast: "1700", tooltip: "1800", appBar: "1100", drawer: "1200", mobileStepper: "1000", fab: "1050", speedDial: "1050", snackbar: "1400" };
const CHAKRA_FONTS: Record<string, string> = { heading: `-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"`, body: `-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"`, mono: `SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` };
const MUI_SHADOWS = ["none", "0px 2px 1px -1px rgba(0,0,0,0.2),0px 1px 1px 0px rgba(0,0,0,0.14),0px 1px 3px 0px rgba(0,0,0,0.12)", "0px 3px 1px -2px rgba(0,0,0,0.2),0px 2px 2px 0px rgba(0,0,0,0.14),0px 1px 5px 0px rgba(0,0,0,0.12)", "0px 3px 3px -2px rgba(0,0,0,0.2),0px 3px 4px 0px rgba(0,0,0,0.14),0px 1px 8px 0px rgba(0,0,0,0.12)", "0px 2px 4px -1px rgba(0,0,0,0.2),0px 4px 5px 0px rgba(0,0,0,0.14),0px 1px 10px 0px rgba(0,0,0,0.12)", "0px 3px 5px -1px rgba(0,0,0,0.2),0px 5px 8px 0px rgba(0,0,0,0.14),0px 1px 14px 0px rgba(0,0,0,0.12)", "0px 3px 5px -1px rgba(0,0,0,0.2),0px 6px 10px 0px rgba(0,0,0,0.14),0px 1px 18px 0px rgba(0,0,0,0.12)", "0px 4px 5px -2px rgba(0,0,0,0.2),0px 7px 10px 1px rgba(0,0,0,0.14),0px 2px 16px 1px rgba(0,0,0,0.12)", "0px 5px 5px -3px rgba(0,0,0,0.2),0px 8px 10px 1px rgba(0,0,0,0.14),0px 3px 14px 2px rgba(0,0,0,0.12)"];
const muiShadow = (n: number) => MUI_SHADOWS[Math.min(n, 8)] ?? MUI_SHADOWS[8]!.replace(/(\d+)px/g, (_m, x: string) => `${Math.round(Number(x) * n / 8)}px`);

export function hexRgb(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3,8})$/i.exec(c.trim());
  if (m) { let x = m[1]!; if (x.length <= 4) x = x.split("").map((ch) => ch + ch).join(""); return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)]; }
  const r = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c.trim());
  return r ? [Number(r[1]), Number(r[2]), Number(r[3])] : null;
}
export const alpha = (c: string, a: number) => { const rgb = hexRgb(c); return rgb ? `rgba(${rgb.join(", ")}, ${a})` : c; };
const shade = (c: string, k: number) => { const rgb = hexRgb(c); if (!rgb) return c; const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); return `rgb(${rgb.map(f).join(", ")})`; };

/* --- MUI theme */
function deepMerge(a: P, b: P): P { const out: P = { ...a }; for (const [k, v] of Object.entries(b ?? {})) out[k] = v && typeof v === "object" && !Array.isArray(v) && a?.[k] && typeof a[k] === "object" && !Array.isArray(a[k]) && typeof v !== "function" ? deepMerge(a[k], v) : v; return out; }
const MUI_BP: Record<string, number> = { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 };
function augmentColor(c: P): P { const main = c.main; return { light: shade(main, 0.2), dark: shade(main, -0.25), contrastText: "#fff", ...c }; }
export function createMuiTheme(...opts: P[]): P {
  const o = opts.reduce((acc, x) => deepMerge(acc, x ?? {}), {} as P);
  const pal = o.palette ?? {};
  const dark = pal.mode === "dark";
  const base: P = {
    mode: dark ? "dark" : "light", common: { black: "#000", white: "#fff" },
    primary: { main: "#1976d2", light: "#42a5f5", dark: "#1565c0", contrastText: "#fff" }, secondary: { main: "#9c27b0", light: "#ba68c8", dark: "#7b1fa2", contrastText: "#fff" },
    error: { main: "#d32f2f", light: "#ef5350", dark: "#c62828", contrastText: "#fff" }, warning: { main: "#ed6c02", light: "#ff9800", dark: "#e65100", contrastText: "#fff" },
    info: { main: "#0288d1", light: "#03a9f4", dark: "#01579b", contrastText: "#fff" }, success: { main: "#2e7d32", light: "#4caf50", dark: "#1b5e20", contrastText: "#fff" },
    grey: { 50: "#fafafa", 100: "#f5f5f5", 200: "#eeeeee", 300: "#e0e0e0", 400: "#bdbdbd", 500: "#9e9e9e", 600: "#757575", 700: "#616161", 800: "#424242", 900: "#212121", A100: "#f5f5f5", A200: "#eeeeee", A400: "#bdbdbd", A700: "#616161" },
    text: dark ? { primary: "#fff", secondary: "rgba(255, 255, 255, 0.7)", disabled: "rgba(255, 255, 255, 0.5)" } : { primary: "rgba(0, 0, 0, 0.87)", secondary: "rgba(0, 0, 0, 0.6)", disabled: "rgba(0, 0, 0, 0.38)" },
    background: dark ? { default: "#121212", paper: "#121212" } : { default: "#fff", paper: "#fff" }, divider: dark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.12)",
    action: { active: "rgba(0, 0, 0, 0.54)", hover: "rgba(0, 0, 0, 0.04)", selected: "rgba(0, 0, 0, 0.08)", disabled: "rgba(0, 0, 0, 0.26)", disabledBackground: "rgba(0, 0, 0, 0.12)", focus: "rgba(0, 0, 0, 0.12)" },
  };
  const palette = deepMerge(base, pal);
  for (const k of ["primary", "secondary", "error", "warning", "info", "success"]) if (pal[k]) palette[k] = augmentColor({ ...pal[k] });
  for (const [k, v] of Object.entries(pal)) if (v && typeof v === "object" && (v as P).main && !palette[k].light) palette[k] = augmentColor(v as P);
  const factor = typeof o.spacing === "number" ? o.spacing : 8;
  const spacingFn = typeof o.spacing === "function" ? o.spacing : (n: number) => n * factor;
  const spacing = (...a: unknown[]) => (a.length ? a : [1]).map((x) => (typeof x === "number" ? `${spacingFn(x)}px` : String(x))).join(" ");
  const bpv = { ...MUI_BP, ...(o.breakpoints?.values ?? {}) };
  const breakpoints = { keys: Object.keys(bpv), values: bpv, up: (k: string | number) => `@media (min-width:${typeof k === "number" ? k : bpv[k]}px)`, down: (k: string | number) => `@media (max-width:${(typeof k === "number" ? k : bpv[k]) - 0.05}px)`, between: (a: string, b: string) => `@media (min-width:${bpv[a]}px) and (max-width:${bpv[b] - 0.05}px)`, only: (k: string) => `@media (min-width:${bpv[k]}px)`, not: (k: string) => `@media not all and (min-width:${bpv[k]}px)` };
  const ff = o.typography?.fontFamily ?? `"Roboto", "Helvetica", "Arial", sans-serif`;
  const t = (size: string, weight: number, lh: number, ls: string, extra: P = {}) => ({ fontFamily: ff, fontWeight: weight, fontSize: size, lineHeight: lh, letterSpacing: ls, ...extra });
  const typography = deepMerge({
    fontFamily: ff, fontSize: 14, fontWeightLight: 300, fontWeightRegular: 400, fontWeightMedium: 500, fontWeightBold: 700, htmlFontSize: 16,
    h1: t("6rem", 300, 1.167, "-0.01562em"), h2: t("3.75rem", 300, 1.2, "-0.00833em"), h3: t("3rem", 400, 1.167, "0em"), h4: t("2.125rem", 400, 1.235, "0.00735em"), h5: t("1.5rem", 400, 1.334, "0em"), h6: t("1.25rem", 500, 1.6, "0.0075em"),
    subtitle1: t("1rem", 400, 1.75, "0.00938em"), subtitle2: t("0.875rem", 500, 1.57, "0.00714em"), body1: t("1rem", 400, 1.5, "0.00938em"), body2: t("0.875rem", 400, 1.43, "0.01071em"),
    button: t("0.875rem", 500, 1.75, "0.02857em", { textTransform: "uppercase" }), caption: t("0.75rem", 400, 1.66, "0.03333em"), overline: t("0.75rem", 400, 2.66, "0.08333em", { textTransform: "uppercase" }),
  }, o.typography ?? {});
  return { ...o, palette, spacing, breakpoints, typography, shape: { borderRadius: 4, ...(o.shape ?? {}) }, shadows: o.shadows ?? Array.from({ length: 25 }, (_x, i) => muiShadow(i)), zIndex: { appBar: 1100, drawer: 1200, modal: 1300, snackbar: 1400, tooltip: 1500, ...(o.zIndex ?? {}) }, transitions: { create: (p: string | string[]) => `${[p].flat().join(",")} 250ms cubic-bezier(0.4, 0, 0.2, 1)`, duration: { shortest: 150, shorter: 200, short: 250, standard: 300 }, easing: { easeInOut: "cubic-bezier(0.4, 0, 0.2, 1)" } }, components: o.components ?? {}, vars: undefined, applyStyles: (_mode: string, s: P) => (_mode === (palette.mode ?? "light") ? s : {}) };
}
/* --- Chakra theme */
export function createChakraTheme(...over: P[]): P {
  const base: P = { colors: CHAKRA_COLORS, fonts: CHAKRA_FONTS, fontSizes: CHAKRA_FONT, radii: CHAKRA_RADII, shadows: CHAKRA_SHADOWS, sizes: CHAKRA_SIZES, breakpoints: { base: "0em", sm: "30em", md: "48em", lg: "62em", xl: "80em", "2xl": "96em" }, styles: {}, config: { initialColorMode: "light" }, semanticTokens: {} };
  return over.reduce((acc, x) => {
    if (!x) return acc;
    // v3 createSystem config: theme.tokens.colors.brand[500].value → colors.brand[500].
    const tokens = x.theme?.tokens ?? x.tokens;
    const fromTokens: P = {};
    if (tokens) for (const [scale, vals] of Object.entries(tokens as P)) { const map: P = {}; for (const [k, v] of Object.entries(vals as P)) map[k] = v && typeof v === "object" && "value" in v ? v.value : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as P).map(([k2, v2]) => [k2, (v2 as P)?.value ?? v2])) : v; fromTokens[scale] = map; }
    return deepMerge(deepMerge(acc, fromTokens), x.theme ? {} : x);
  }, base);
}

const isResp = (e: Eng, v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v as P).length > 0 && Object.keys(v as P).every((k) => (e.f === "mui" ? k in (e.theme.breakpoints?.values ?? MUI_BP) : k === "base" || k in (e.theme.breakpoints ?? {})));
const bpKeys = (e: Eng) => (e.f === "mui" ? Object.keys(e.theme.breakpoints?.values ?? MUI_BP) : ["base", "sm", "md", "lg", "xl", "2xl"]);
const bpMedia = (e: Eng, bp: string) => { if (e.f === "mui") { const v = (e.theme.breakpoints?.values ?? MUI_BP)[bp]; return v ? `@media (min-width:${v}px)` : ""; } const v = e.theme.breakpoints?.[bp]; return bp === "base" || !v || v === "0em" ? "" : `@media screen and (min-width: ${v})`; };

function colorOf(e: Eng, v: string): string {
  if (e.f === "mui") {
    const parts = v.split(".");
    let cur: unknown = e.theme.palette;
    for (const p of parts) cur = (cur as P)?.[p];
    if (typeof cur === "string") return cur;
    if (cur && typeof cur === "object" && (cur as P).main) return (cur as P).main;
    return v;
  }
  const colors = e.theme.colors ?? CHAKRA_COLORS;
  if (typeof colors[v] === "string") return colors[v];
  const m = /^([a-zA-Z]+)\.(\d{2,3}|[a-z]+)$/.exec(v);
  if (m) {
    if (m[1] === "whiteAlpha" || m[1] === "blackAlpha") return `rgba(${m[1] === "whiteAlpha" ? "255, 255, 255" : "0, 0, 0"}, ${({ 50: 0.04, 100: 0.06, 200: 0.08, 300: 0.16, 400: 0.24, 500: 0.36, 600: 0.48, 700: 0.64, 800: 0.8, 900: 0.92 } as Record<string, number>)[m[2]!] ?? 0.5})`;
    const hue = colors[m[1]!];
    if (hue && typeof hue === "object") return hue[m[2]!] ?? hue[500] ?? v;
    // v3 colour-palette semantic tokens: blue.solid, blue.fg, blue.subtle, blue.muted, blue.emphasized, blue.contrast.
    const pal = colors[m[1]!] ?? CHAKRA_COLORS[m[1]!];
    if (pal && typeof pal === "object") { const step: Record<string, number> = { solid: 500, fg: 700, subtle: 100, muted: 200, emphasized: 300, focusRing: 500 }; if (m[2] === "contrast") return "#fff"; if (step[m[2]!]) return (pal as P)[step[m[2]!]!]; }
  }
  if (colors[v] && typeof colors[v] === "object") return colors[v][500] ?? v;
  return v;
}
const tokenColors = (e: Eng, s: string) => s.replace(/\b((?:[a-z]+)(?:Alpha)?\.(?:\d{2,3}|solid|fg|subtle|muted|emphasized)|primary\.(?:main|light|dark)|text\.(?:primary|secondary|disabled)|divider|grey\.\d{2,3})\b/g, (m) => colorOf(e, m));

function scale(e: Eng, key: string, v: unknown): string {
  if (typeof v === "number") {
    if (e.f === "mui") {
      if (SPACE.test(key)) return `${typeof e.theme.spacing === "function" ? e.theme.spacing(v) : `${v * 8}px`}`;
      if (SIZE.test(key)) return v > 0 && v <= 1 ? `${v * 100}%` : `${v}px`;
      if (/Radius$/.test(key)) return `${v * (e.theme.shape?.borderRadius ?? 4)}px`;
      if (key === "boxShadow") return e.theme.shadows?.[v] ?? muiShadow(v);
      if (/^border(Top|Right|Bottom|Left)?$/.test(key)) return `${v}px solid`;
      if (key === "fontWeight" || UNITLESS.test(key)) return String(v);
      return `${v}px`;
    }
    if (SPACE.test(key) || SIZE.test(key)) return v === 0 ? "0" : `${v * 0.25}rem`;
    if (UNITLESS.test(key)) return String(v);
    return `${v}px`;
  }
  let s = String(v);
  if (e.f === "chakra") {
    if ((SPACE.test(key) || SIZE.test(key)) && /^-?\d+(\.\d+)?$/.test(s)) return `${Number(s) * 0.25}rem`;
    if (SPACE.test(key) && CHAKRA_SPACE_NAMED[s]) return CHAKRA_SPACE_NAMED[s]!;
    if (SIZE.test(key) && (e.theme.sizes?.[s] ?? CHAKRA_SIZES[s])) return e.theme.sizes?.[s] ?? CHAKRA_SIZES[s]!;
    if (key === "fontSize" && (e.theme.fontSizes?.[s] ?? CHAKRA_FONT[s])) return e.theme.fontSizes?.[s] ?? CHAKRA_FONT[s]!;
    if (/Radius$/.test(key) && (e.theme.radii?.[s] ?? CHAKRA_RADII[s])) return e.theme.radii?.[s] ?? CHAKRA_RADII[s]!;
    if (key === "boxShadow" && (e.theme.shadows?.[s] ?? CHAKRA_SHADOWS[s])) return e.theme.shadows?.[s] ?? CHAKRA_SHADOWS[s]!;
    if (key === "lineHeight" && LINE_HEIGHTS[s]) return LINE_HEIGHTS[s]!;
    if (key === "letterSpacing" && LETTER[s]) return LETTER[s]!;
    if (key === "fontFamily" && (e.theme.fonts?.[s] ?? CHAKRA_FONTS[s])) return e.theme.fonts?.[s] ?? CHAKRA_FONTS[s]!;
  } else {
    if (key === "maxWidth" && MUI_BP[s] !== undefined) return `${e.theme.breakpoints?.values?.[s] ?? MUI_BP[s]}px`;
    if (key === "fontFamily" && s === "monospace") return "monospace";
    if (key === "fontSize" && e.theme.typography?.[s]?.fontSize) return e.theme.typography[s].fontSize;
  }
  if (key === "fontWeight" && WEIGHTS[s]) return WEIGHTS[s]!;
  if (key === "zIndex" && ZI[s]) return ZI[s]!;
  if (COLORISH.test(key)) { const c = colorOf(e, s); s = c !== s ? c : tokenColors(e, s); }
  return s;
}
function decls(e: Eng, k: string, v: unknown): string[] {
  const keys = SHORT[k] ?? k;
  const out: string[] = [];
  for (const key of [keys].flat()) {
    if (key === "WebkitLineClamp") { out.push("overflow:hidden", "display:-webkit-box", "-webkit-box-orient:vertical", `-webkit-line-clamp:${v}`); continue; }
    if (key === "font" && e.f === "mui" && typeof v === "string" && e.theme.typography?.[v]) { for (const [k2, v2] of Object.entries(e.theme.typography[v] as P)) out.push(`${kebabCss(k2)}:${scale(e, k2, v2)}`); continue; }
    out.push(`${kebabCss(key)}:${scale(e, key, v)}`);
  }
  return out;
}
const wrapMedia = (q: string, body: string) => (q ? `${q}{${body}}` : body);
function walk(e: Eng, obj: P, sel: string, media: string, outer: string[]) {
  const own: string[] = [];
  // Nested rules (pseudo states, selectors, @media) go after the element's own rule so they win at equal specificity.
  const out: string[] = [];
  const by = new Map<string, string[]>();
  for (const [k, raw] of Object.entries(obj)) {
    let v = raw;
    if (typeof v === "function") v = v(e.theme);
    if (v === undefined || v === null || v === false || v === "") continue;
    if (k.startsWith("_")) { const ps = PSEUDO[k]; if (ps && typeof v === "object") walk(e, v, ps.split(",").map((x) => x.trim().replace(/&/g, sel)).join(", "), media, out); continue; }
    if (/^@(media|container|supports)/.test(k)) { walk(e, v, sel, k, out); continue; }
    const responsive = Array.isArray(v) || isResp(e, v);
    if (typeof v === "object" && !responsive) {
      const s2 = k.split(",").map((x) => { const t = x.trim(); return t.includes("&") ? t.replace(/&/g, sel) : t.startsWith(":") ? sel + t : `${sel} ${t}`; }).join(", ");
      walk(e, v, s2, media, out);
      continue;
    }
    if (responsive) {
      const entries: [string, unknown][] = Array.isArray(v) ? (v as unknown[]).map((x, i) => [bpKeys(e)[i]!, x]) : Object.entries(v);
      for (const [bp, x] of entries) {
        if (x === null || x === undefined) continue;
        const q = bpMedia(e, bp);
        const d = decls(e, k, typeof x === "function" ? (x as (t: P) => unknown)(e.theme) : x);
        if (!q) own.push(...d); else { if (!by.has(q)) by.set(q, []); by.get(q)!.push(...d); }
      }
      continue;
    }
    own.push(...decls(e, k, v));
  }
  if (own.length) outer.push(wrapMedia(media, `${sel}{${own.join(";")}}`));
  const order = bpKeys(e).map((b) => bpMedia(e, b)).filter(Boolean);
  for (const q of [...by.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b))) outer.push(wrapMedia(q, `${sel}{${by.get(q)!.join(";")}}`));
  outer.push(...out);
}
/** v1.2i: component styles written in px (MUI's own); sx / system props are in theme units. */
const RAW = new WeakSet<object>();
const rawPx = <T,>(o: T): T => { if (o && typeof o === "object") RAW.add(o as object); return o; };
const pxify = (o: P): P => { const out: P = Array.isArray(o) ? [] : {}; for (const [k, v] of Object.entries(o)) out[k] = typeof v === "number" && !UNITLESS.test(k) && !/^(fontWeight|zIndex|lineHeight|opacity|flexGrow|flexShrink|order)$/.test(k) ? (v === 0 ? "0" : `${v}px`) : v && typeof v === "object" ? pxify(v) : v; return out; };
const cssCache = new Map<string, string>();
let lastDoc: Document | null = null;
const noRef = () => {};
/** Style objects (later wins; arrays + theme functions allowed) → a class + the ref that injects its CSS. */
function styleClass(e: Eng, styles: unknown[], prefix: string): { className: string; ref: (el: Element | null) => void } {
  const flat: P[] = [];
  const add = (s: unknown) => { if (!s) return; if (Array.isArray(s)) s.forEach(add); else if (typeof s === "function") add((s as (t: P) => unknown)(e.theme)); else if (typeof s === "object") flat.push(RAW.has(s as object) ? pxify(s as P) : (s as P)); };
  styles.forEach(add);
  const merged = flat.reduce((a, b) => deepMerge(a, b), {} as P);
  if (!Object.keys(merged).length) return { className: "", ref: noRef };
  const text = JSON.stringify(merged, (_k, v) => (typeof v === "function" ? String(v) : v));
  const cls = `${prefix}-${hash(e.f + text)}`;
  let css = cssCache.get(cls);
  if (css === undefined) { const out: string[] = []; walk(e, merged, `.${cls}`, "", out); css = out.join("\n"); cssCache.set(cls, css); }
  return { className: cls, ref: (el) => { if (el) { lastDoc = el.ownerDocument; inject(el.ownerDocument, cls, css!); } } };
}
function globalCss(e: Eng, styles: P | string, key: string, doc: Document | null) {
  if (typeof styles === "string") { inject(doc, key, styles); return; }
  const out: string[] = [];
  for (const [sel, body] of Object.entries(styles)) { const b = typeof body === "function" ? body(e.theme) : body; if (b && typeof b === "object") walk(e, b, sel, "", out); }
  inject(doc, key, out.join("\n"));
}
const mergeRefs = (...refs: unknown[]) => (el: unknown) => { for (const r of refs) { if (typeof r === "function") r(el); else if (r && typeof r === "object") (r as { current: unknown }).current = el; } };
const cx = (...a: unknown[]) => a.filter((x) => typeof x === "string" && x).join(" ");
/** DOM-safe props for a host tag (all of them for a component). */
function domProps(tag: unknown, props: P): P {
  if (typeof tag !== "string") return props;
  const out: P = {};
  for (const [k, v] of Object.entries(props)) if (DOM_PROP.test(k) || /^(data-|aria-)/.test(k) || k === "for" || k === "list" || k === "enterKeyHint") out[k] = v;
  return out;
}
function splitStyle(props: P): [P, P] {
  const sys: P = {}, rest: P = {};
  for (const [k, v] of Object.entries(props)) (STYLE_PROPS.has(k) || PSEUDO[k] ? sys : rest)[k] = v;
  return [sys, rest];
}

/* ================================================================ MUI */
function muiKit(React: R) {
  const h = React.createElement;
  const st: { theme: P } = { theme: createMuiTheme() };
  const eng = (): Eng => ({ f: "mui", theme: st.theme });
  const ThemeCtx = React.createContext<P | null>(null);
  const useTheme = () => React.useContext(ThemeCtx) ?? st.theme;
  const pal = (t: P, c: string | undefined) => (c && t.palette[c]?.main ? t.palette[c] : null);
  type Def = { tag: string; base?: (p: P, t: P) => unknown; cls?: (p: P) => string; consume?: string[]; system?: boolean; defaults?: P; render?: (p: P, kids: unknown) => unknown };
  const muiName = (n: string) => `Mui${n}`;
  const make = (name: string, d: Def) => {
    const C = React.forwardRef(function Mui(raw: P, ref) {
      const t = useTheme();
      const themed = t.components?.[muiName(name)]?.defaultProps ?? {};
      const props: P = { ...d.defaults, ...themed, ...raw };
      const { sx, component, className, children, classes: _c, slotProps: _sp, componentsProps: _cp, ...rest0 } = props;
      for (const k of d.consume ?? []) delete rest0[k];
      const [sys, rest] = d.system ? splitStyle(rest0) : [{}, rest0];
      const override = t.components?.[muiName(name)]?.styleOverrides?.root;
      const s = styleClass({ f: "mui", theme: t }, [rawPx(d.base?.(props, t)), sys, rawPx(typeof override === "function" ? override({ theme: t, ownerState: props }) : override), sx], "css");
      const tag = component ?? (props.href && (name === "Button" || name === "IconButton" || name === "ListItemButton" || name === "Fab") ? "a" : d.tag);
      return h(tag as never, { ...domProps(tag, rest), className: cx(`${muiName(name)}-root`, d.cls?.(props), s.className, className), ref: mergeRefs(s.ref, ref) }, (d.render ? d.render(props, children) : children) as never);
    });
    return Object.assign(C, { displayName: name, muiName: name });
  };
  const ff = (t: P) => t.typography.fontFamily;
  const VAR_TAG: Record<string, string> = { h1: "h1", h2: "h2", h3: "h3", h4: "h4", h5: "h5", h6: "h6", subtitle1: "h6", subtitle2: "h6", body1: "p", body2: "p", inherit: "p", caption: "span", overline: "span", button: "span" };
  const Typography = React.forwardRef(function Typography(raw: P, ref) {
    const t = useTheme();
    const { variant = "body1", component, align, gutterBottom, noWrap, paragraph, color, sx, className, children, variantMapping, ...rest0 } = { ...(t.components?.MuiTypography?.defaultProps ?? {}), ...raw };
    const [sys, rest] = splitStyle(rest0);
    const tag = component ?? (paragraph ? "p" : variantMapping?.[variant] ?? VAR_TAG[variant] ?? "span");
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ margin: 0 }), rawPx(variant === "inherit" ? { font: "inherit" } : t.typography[variant]), rawPx(align && align !== "inherit" ? { textAlign: align } : null), rawPx(gutterBottom ? { marginBottom: "0.35em" } : null), rawPx(paragraph ? { marginBottom: 16 } : null), rawPx(noWrap ? { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : null), rawPx(color ? { color: pal(t, color)?.main ?? colorOf({ f: "mui", theme: t }, color) } : null), sys, sx], "css");
    return h(tag, { ...domProps(tag, rest), className: cx("MuiTypography-root", `MuiTypography-${variant}`, s.className, className), ref: mergeRefs(s.ref, ref) }, children);
  });
  const btnPad: Record<string, Record<string, string>> = { text: { small: "4px 5px", medium: "6px 8px", large: "8px 11px" }, outlined: { small: "3px 9px", medium: "5px 15px", large: "7px 21px" }, contained: { small: "4px 10px", medium: "6px 16px", large: "8px 22px" } };
  const Button = make("Button", {
    tag: "button", consume: ["variant", "color", "size", "startIcon", "endIcon", "fullWidth", "disableElevation", "disableRipple", "disableFocusRipple", "loading", "loadingPosition", "loadingIndicator"],
    base: (p, t) => {
      const v = p.variant ?? "text", size = p.size ?? "medium", c = pal(t, p.color === "inherit" ? undefined : p.color ?? "primary") ?? t.palette.primary;
      const inherit = p.color === "inherit";
      return { ...t.typography.button, display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative", boxSizing: "border-box", outline: 0, margin: 0, cursor: "pointer", userSelect: "none", verticalAlign: "middle", textDecoration: "none", minWidth: 64, borderRadius: t.shape.borderRadius, padding: btnPad[v]?.[size] ?? "6px 8px", fontSize: size === "small" ? "0.8125rem" : size === "large" ? "0.9375rem" : "0.875rem", transition: "background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms, box-shadow 250ms, border-color 250ms, color 250ms",
        border: v === "outlined" ? `1px solid ${inherit ? "currentColor" : alpha(c.main, 0.5)}` : 0,
        color: v === "contained" ? (inherit ? "inherit" : c.contrastText) : inherit ? "inherit" : c.main,
        backgroundColor: v === "contained" ? (inherit ? t.palette.grey[300] : c.main) : "transparent",
        boxShadow: v === "contained" && !p.disableElevation ? t.shadows[2] : "none", width: p.fullWidth ? "100%" : undefined,
        "&:hover": v === "contained" ? { backgroundColor: inherit ? t.palette.grey.A100 : c.dark, boxShadow: p.disableElevation ? "none" : t.shadows[4] } : { backgroundColor: alpha(c.main, 0.04), ...(v === "outlined" ? { borderColor: c.main } : {}) },
        "&:disabled": { color: t.palette.action.disabled, cursor: "default", pointerEvents: "none", ...(v === "contained" ? { backgroundColor: t.palette.action.disabledBackground, boxShadow: "none" } : {}), ...(v === "outlined" ? { borderColor: t.palette.action.disabledBackground } : {}) } };
    },
    cls: (p) => { const v = p.variant ?? "text", c = p.color ?? "primary", s = p.size ?? "medium"; const C = (x: string) => x[0]!.toUpperCase() + x.slice(1); return `MuiButtonBase-root MuiButton-${v} MuiButton-${v}${C(c)} MuiButton-size${C(s)} MuiButton-${v}Size${C(s)}${p.fullWidth ? " MuiButton-fullWidth" : ""}${p.disabled ? " Mui-disabled" : ""}`; },
    render: (p, kids) => [p.startIcon ? h("span", { key: "s", className: "MuiButton-icon MuiButton-startIcon", style: { display: "inherit", marginRight: 8, marginLeft: -4 } }, p.startIcon) : null, h(React.Fragment, { key: "k" }, kids as never), p.endIcon ? h("span", { key: "e", className: "MuiButton-icon MuiButton-endIcon", style: { display: "inherit", marginLeft: 8, marginRight: -4 } }, p.endIcon) : null],
    defaults: { type: "button" },
  });
  const IconButton = make("IconButton", { tag: "button", consume: ["color", "size", "edge", "disableRipple"], defaults: { type: "button" }, cls: () => "MuiButtonBase-root",
    base: (p, t) => { const c = pal(t, p.color); return { display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative", boxSizing: "border-box", outline: 0, border: 0, margin: 0, cursor: "pointer", userSelect: "none", verticalAlign: "middle", textDecoration: "none", textAlign: "center", flex: "0 0 auto", fontSize: p.size === "small" ? "1.125rem" : p.size === "large" ? "1.75rem" : "1.5rem", padding: p.size === "small" ? 5 : p.size === "large" ? 12 : 8, borderRadius: "50%", overflow: "visible", color: p.color === "inherit" ? "inherit" : c ? c.main : t.palette.action.active, backgroundColor: "transparent", transition: "background-color 150ms", marginLeft: p.edge === "start" ? (p.size === "small" ? -3 : -12) : undefined, marginRight: p.edge === "end" ? (p.size === "small" ? -3 : -12) : undefined, "&:hover": { backgroundColor: c ? alpha(c.main, 0.04) : t.palette.action.hover }, "&:disabled": { color: t.palette.action.disabled, pointerEvents: "none" } }; } });
  const Fab = make("Fab", { tag: "button", consume: ["color", "size", "variant"], defaults: { type: "button" }, base: (p, t) => { const c = pal(t, p.color ?? "default") ; const s = p.size === "small" ? 40 : p.size === "medium" ? 48 : 56; return { ...t.typography.button, display: "inline-flex", alignItems: "center", justifyContent: "center", border: 0, cursor: "pointer", boxSizing: "border-box", minHeight: 36, borderRadius: p.variant === "extended" ? s / 2 : "50%", padding: p.variant === "extended" ? "0 16px" : 0, minWidth: p.variant === "extended" ? s : 0, width: p.variant === "extended" ? "auto" : s, height: p.variant === "extended" ? 48 : s, boxShadow: t.shadows[6], color: c ? c.contrastText : t.palette.text.primary, backgroundColor: c ? c.main : t.palette.grey[300], "&:hover": { backgroundColor: c ? c.dark : t.palette.grey.A100 } }; } });
  const Paper = make("Paper", { tag: "div", consume: ["elevation", "square", "variant"], cls: (p) => (p.variant === "outlined" ? "MuiPaper-outlined" : `MuiPaper-elevation MuiPaper-elevation${p.elevation ?? 1}${p.square ? "" : " MuiPaper-rounded"}`),
    base: (p, t) => ({ backgroundColor: t.palette.background.paper, color: t.palette.text.primary, transition: "box-shadow 300ms cubic-bezier(0.4, 0, 0.2, 1) 0ms", borderRadius: p.square ? 0 : t.shape.borderRadius, ...(p.variant === "outlined" ? { border: `1px solid ${t.palette.divider}` } : { boxShadow: t.shadows[p.elevation ?? 1] }) }) });
  const Card = make("Card", { tag: "div", consume: ["elevation", "square", "variant", "raised"], cls: (p) => `MuiPaper-root ${p.variant === "outlined" ? "MuiPaper-outlined" : `MuiPaper-elevation${p.raised ? 8 : p.elevation ?? 1}`} MuiPaper-rounded`, base: (p, t) => ({ backgroundColor: t.palette.background.paper, color: t.palette.text.primary, borderRadius: p.square ? 0 : t.shape.borderRadius, overflow: "hidden", ...(p.variant === "outlined" ? { border: `1px solid ${t.palette.divider}` } : { boxShadow: t.shadows[p.raised ? 8 : p.elevation ?? 1] }) }) });
  const CardContent = make("CardContent", { tag: "div", base: () => ({ padding: 16, "&:last-child": { paddingBottom: 24 } }) });
  const CardActions = make("CardActions", { tag: "div", consume: ["disableSpacing"], base: (p) => ({ display: "flex", alignItems: "center", padding: 8, ...(p.disableSpacing ? {} : { "& > :not(style) ~ :not(style)": { marginLeft: 8 } }) }) });
  const CardActionArea = make("CardActionArea", { tag: "button", defaults: { type: "button" }, base: () => ({ display: "block", textAlign: "inherit", borderRadius: "inherit", width: "100%", border: 0, margin: 0, padding: 0, background: "transparent", cursor: "pointer", font: "inherit", color: "inherit" }) });
  const CardMedia = React.forwardRef(function CardMedia({ component = "div", image, src, title, height, sx, className, style, alt, ...rest }: P, ref) {
    const t = useTheme();
    const isMedia = ["img", "video", "picture", "iframe", "audio"].includes(component);
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "block", ...(isMedia ? { width: "100%", objectFit: "cover" } : { backgroundSize: "cover", backgroundRepeat: "no-repeat", backgroundPosition: "center" }) }), rawPx(height !== undefined ? { height } : null), sx], "css");
    return h(component, { ...domProps(component, rest), className: cx("MuiCardMedia-root", isMedia ? "MuiCardMedia-media MuiCardMedia-img" : "", s.className, className), ref: mergeRefs(s.ref, ref), title, ...(isMedia ? { src: src ?? image, alt: alt ?? title } : { style: { backgroundImage: image ? `url("${image}")` : undefined, ...style } }), ...(isMedia ? { style } : {}) });
  });
  const CardHeader = React.forwardRef(function CardHeader({ title, subheader, avatar, action, sx, className, titleTypographyProps, subheaderTypographyProps, disableTypography, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "flex", alignItems: "center", padding: 16 }), sx], "css");
    return h("div", { ...domProps("div", rest), className: cx("MuiCardHeader-root", s.className, className), ref: mergeRefs(s.ref, ref) },
      avatar ? h("div", { className: "MuiCardHeader-avatar", style: { display: "flex", flex: "0 0 auto", marginRight: 16 } }, avatar) : null,
      h("div", { className: "MuiCardHeader-content", style: { flex: "1 1 auto" } }, title !== undefined ? (disableTypography ? title : h(Typography, { variant: avatar ? "body2" : "h5", component: "span", className: "MuiCardHeader-title", sx: { display: "block" }, ...titleTypographyProps }, title)) : null, subheader !== undefined ? (disableTypography ? subheader : h(Typography, { variant: avatar ? "body2" : "body1", component: "span", color: "text.secondary", className: "MuiCardHeader-subheader", sx: { display: "block" }, ...subheaderTypographyProps }, subheader)) : null),
      action ? h("div", { className: "MuiCardHeader-action", style: { flex: "0 0 auto", alignSelf: "flex-start", marginTop: -4, marginRight: -8, marginBottom: -4 } }, action) : null);
  });
  const Box = make("Box", { tag: "div", system: true });
  const Container = make("Container", { tag: "div", consume: ["maxWidth", "disableGutters", "fixed"], cls: (p) => (p.maxWidth === false ? "" : `MuiContainer-maxWidth${String(p.maxWidth ?? "lg").replace(/^./, (c) => c.toUpperCase())}`),
    base: (p, t) => ({ width: "100%", marginLeft: "auto", boxSizing: "border-box", marginRight: "auto", display: "block", ...(p.disableGutters ? {} : { paddingLeft: 16, paddingRight: 16, [t.breakpoints.up("sm")]: { paddingLeft: 24, paddingRight: 24 } }), ...(p.maxWidth === false ? {} : { [t.breakpoints.up(p.maxWidth === "xs" ? "xs" : p.maxWidth ?? "lg")]: { maxWidth: p.maxWidth === "xs" ? 444 : t.breakpoints.values[p.maxWidth ?? "lg"] } }) }) });
  const Stack = React.forwardRef(function Stack(raw: P, ref) {
    const t = useTheme();
    const { direction = "column", spacing = 0, divider, useFlexGap: _u, component = "div", sx, className, children, ...rest0 } = { ...(t.components?.MuiStack?.defaultProps ?? {}), ...raw };
    const [sys, rest] = splitStyle(rest0);
    const s = styleClass({ f: "mui", theme: t }, [{ display: "flex", flexDirection: direction, gap: spacing }, sys, sx], "css");
    const kids = React.Children.toArray(children as never).filter(Boolean);
    const out = divider ? kids.flatMap((k, i) => (i ? [React.cloneElement(divider as never, { key: `d${i}` }), k] : [k])) : kids;
    return h(component, { ...domProps(component, rest), className: cx("MuiStack-root", s.className, className), ref: mergeRefs(s.ref, ref) }, ...(out as never[]));
  });
  const GridCtx = React.createContext<{ spacing: unknown; columns: number } | null>(null);
  const Grid = React.forwardRef(function Grid(raw: P, ref) {
    const t = useTheme();
    const { container, item: _item, spacing, rowSpacing, columnSpacing, columns = 12, size, xs, sm, md, lg, xl, offset, direction, wrap, zeroMinWidth: _z, component = "div", sx, className, children, ...rest0 } = raw;
    const [sys, rest] = splitStyle(rest0);
    const parent = React.useContext(GridCtx);
    const spans: P = typeof size === "object" && size ? { ...size } : size !== undefined ? { xs: size } : Object.fromEntries(Object.entries({ xs, sm, md, lg, xl }).filter(([, v]) => v !== undefined));
    const cols = parent?.columns ?? columns;
    const gapOf = (v: unknown) => (typeof v === "number" ? t.spacing(v) : typeof v === "string" ? v : "0px");
    const own: P = {};
    if (Object.keys(spans).length) {
      for (const [bp, v] of Object.entries(spans)) {
        const q = bp === "xs" ? "" : t.breakpoints.up(bp);
        const rule = v === true ? { flexGrow: 1, flexBasis: 0, maxWidth: "100%" } : v === "auto" || v === "grow" ? (v === "grow" ? { flexGrow: 1, flexBasis: 0, maxWidth: "100%" } : { flex: "0 0 auto", maxWidth: "none", width: "auto" }) : { flexBasis: `${(Number(v) / cols) * 100}%`, flexGrow: 0, maxWidth: `${(Number(v) / cols) * 100}%` };
        if (q) own[q] = { ...(own[q] ?? {}), ...rule }; else Object.assign(own, rule);
      }
    }
    if (offset !== undefined) own.marginLeft = `${(Number(typeof offset === "object" ? offset.xs ?? 0 : offset) / cols) * 100}%`;
    // Items take their spacing from the container's CSS variables (they pass through repeaters + wrappers).
    let box: P = { boxSizing: "border-box", minWidth: 0, ...(container ? {} : { paddingTop: "var(--mui-grid-rs, 0px)", paddingLeft: "var(--mui-grid-cs, 0px)" }) };
    if (container) {
      const rs = gapOf(rowSpacing ?? spacing), cs = gapOf(columnSpacing ?? spacing);
      box = { ...box, display: "flex", flexWrap: wrap ?? "wrap", flexDirection: direction, width: `calc(100% + ${cs})`, marginTop: `calc(-1 * ${rs})`, marginLeft: `calc(-1 * ${cs})`, "--mui-grid-rs": rs, "--mui-grid-cs": cs };
    }
    const s = styleClass({ f: "mui", theme: t }, [rawPx(box), rawPx(own), sys, sx], "css");
    const el = h(component, { ...domProps(component, rest), className: cx("MuiGrid-root", container ? "MuiGrid-container" : "MuiGrid-item", s.className, className), ref: mergeRefs(s.ref, ref) }, children);
    return container ? h(GridCtx.Provider, { value: { spacing, columns } }, el) : el;
  });
  const Divider = React.forwardRef(function Divider({ orientation = "horizontal", flexItem, variant = "fullWidth", light: _l, textAlign: _ta, component, sx, className, children, ...rest }: P, ref) {
    const t = useTheme();
    const vert = orientation === "vertical";
    const tag = component ?? (children ? "div" : vert ? "hr" : "hr");
    const line = `thin solid ${t.palette.divider}`;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ margin: 0, flexShrink: 0, borderWidth: 0, borderStyle: "solid", borderColor: t.palette.divider }), rawPx(vert ? { height: flexItem ? "auto" : "100%", borderBottomWidth: 0, borderRightWidth: "thin", alignSelf: flexItem ? "stretch" : undefined } : { borderBottomWidth: "thin" }), rawPx(variant === "middle" ? (vert ? { marginTop: 8, marginBottom: 8 } : { marginLeft: 16, marginRight: 16 }) : variant === "inset" ? { marginLeft: 72 } : null), rawPx(children ? { display: "flex", whiteSpace: "nowrap", textAlign: "center", border: 0, "&::before, &::after": { content: '""', borderTop: line, alignSelf: "center", width: "100%" } } : null), sx], "css");
    return h(tag, { ...domProps(tag, rest), role: tag === "hr" ? undefined : "separator", className: cx("MuiDivider-root", vert ? "MuiDivider-vertical" : "", s.className, className), ref: mergeRefs(s.ref, ref) }, children ? h("span", { className: "MuiDivider-wrapper", style: { display: "inline-block", paddingLeft: 9.6, paddingRight: 9.6 } }, children) : null);
  });
  const AppBar = make("AppBar", { tag: "header", consume: ["position", "color", "elevation", "enableColorOnDark", "square"], cls: (p) => `MuiPaper-root MuiAppBar-position${String(p.position ?? "fixed").replace(/^./, (c) => c.toUpperCase())}`,
    base: (p, t) => { const c = p.color === "transparent" || p.color === "inherit" ? null : pal(t, p.color ?? "primary") ?? t.palette.primary; const pos = p.position ?? "fixed"; return { display: "flex", flexDirection: "column", width: "100%", boxSizing: "border-box", flexShrink: 0, position: pos, zIndex: t.zIndex.appBar, ...(pos === "fixed" || pos === "absolute" || pos === "sticky" ? { top: 0, left: "auto", right: 0 } : {}), backgroundColor: c ? c.main : p.color === "transparent" ? "transparent" : "inherit", color: c ? c.contrastText : "inherit", boxShadow: t.shadows[p.elevation ?? 4] }; } });
  const Toolbar = make("Toolbar", { tag: "div", consume: ["variant", "disableGutters"], base: (p, t) => ({ position: "relative", display: "flex", alignItems: "center", ...(p.disableGutters ? {} : { paddingLeft: 16, paddingRight: 16, [t.breakpoints.up("sm")]: { paddingLeft: 24, paddingRight: 24 } }), ...(p.variant === "dense" ? { minHeight: 48 } : { minHeight: 56, [t.breakpoints.up("sm")]: { minHeight: 64 } }) }) });
  const Link = make("Link", { tag: "a", consume: ["underline", "color", "variant", "TypographyClasses"], cls: () => "MuiTypography-root", base: (p, t) => { const c = p.color && p.color !== "primary" ? pal(t, p.color)?.main ?? colorOf({ f: "mui", theme: t }, p.color) : t.palette.primary.main; const u = p.underline ?? "always"; return { ...(t.typography[p.variant ?? "inherit"] ?? {}), margin: 0, color: c, cursor: "pointer", textDecoration: u === "always" ? "underline" : "none", textDecorationColor: alpha(c, 0.4), "&:hover": { textDecoration: u === "none" ? "none" : "underline", textDecorationColor: "inherit" } }; } });
  const Chip = React.forwardRef(function Chip({ label, color = "default", variant = "filled", size = "medium", onDelete, onClick, icon, avatar, deleteIcon, clickable, sx, className, component, ...rest }: P, ref) {
    const t = useTheme();
    const c = pal(t, color);
    const small = size === "small";
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ maxWidth: "100%", fontFamily: ff(t), fontSize: "0.8125rem", display: "inline-flex", alignItems: "center", justifyContent: "center", height: small ? 24 : 32, color: variant === "outlined" ? (c ? c.main : t.palette.text.primary) : c ? c.contrastText : t.palette.text.primary, backgroundColor: variant === "outlined" ? "transparent" : c ? c.main : t.palette.action.selected, borderRadius: 16, whiteSpace: "nowrap", cursor: onClick || clickable ? "pointer" : "unset", outline: 0, textDecoration: "none", border: variant === "outlined" ? `1px solid ${c ? alpha(c.main, 0.7) : "#bdbdbd"}` : 0, padding: 0, verticalAlign: "middle", boxSizing: "border-box" }), rawPx(onClick || clickable ? { "&:hover": { backgroundColor: c ? c.dark : "rgba(0, 0, 0, 0.12)" } } : null), sx], "css");
    const tag = component ?? (onClick || clickable ? "div" : "div");
    return h(tag, { ...domProps(tag, rest), role: onClick || clickable ? "button" : undefined, tabIndex: onClick || clickable ? 0 : undefined, onClick, className: cx("MuiChip-root", `MuiChip-${variant}`, `MuiChip-size${small ? "Small" : "Medium"}`, `MuiChip-color${String(color).replace(/^./, (x: string) => x.toUpperCase())}`, s.className, className), ref: mergeRefs(s.ref, ref) },
      avatar ?? (icon ? h("span", { className: "MuiChip-icon", style: { marginLeft: small ? 4 : 5, marginRight: small ? -4 : -6, display: "inline-flex", fontSize: small ? 18 : 24 } }, icon) : null),
      h("span", { className: "MuiChip-label", style: { overflow: "hidden", textOverflow: "ellipsis", paddingLeft: small ? 8 : 12, paddingRight: small ? 8 : 12, whiteSpace: "nowrap" } }, label),
      onDelete ? h("span", { className: "MuiChip-deleteIcon", role: "button", "aria-label": "delete", onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onDelete(e); }, style: { cursor: "pointer", margin: small ? "0 4px 0 -4px" : "0 5px 0 -6px", display: "inline-flex", opacity: 0.6, fontSize: small ? 16 : 22 } }, deleteIcon ?? "✕") : null);
  });
  const Avatar = React.forwardRef(function Avatar({ src, srcSet, alt, variant = "circular", children, sx, className, imgProps, component = "div", ...rest }: P, ref) {
    const t = useTheme();
    const [bad, setBad] = React.useState(false);
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: 40, height: 40, fontFamily: ff(t), fontSize: "1.25rem", lineHeight: 1, borderRadius: variant === "circular" ? "50%" : variant === "rounded" ? t.shape.borderRadius : 0, overflow: "hidden", userSelect: "none" }), rawPx(src && !bad ? null : { color: t.palette.background.default, backgroundColor: t.palette.grey[400] }), sx], "css");
    return h(component, { ...domProps(component, rest), className: cx("MuiAvatar-root", `MuiAvatar-${variant}`, src && !bad ? "" : "MuiAvatar-colorDefault", s.className, className), ref: mergeRefs(s.ref, ref) }, src && !bad ? h("img", { src, srcSet, alt, className: "MuiAvatar-img", onError: () => setBad(true), style: { width: "100%", height: "100%", textAlign: "center", objectFit: "cover", color: "transparent", textIndent: 10000 }, ...imgProps }) : children ?? (alt ? alt[0] : h("svg", { viewBox: "0 0 24 24", width: "75%", height: "75%", fill: "currentColor" }, h("path", { d: "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" }))));
  });
  const AvatarGroup = make("AvatarGroup", { tag: "div", consume: ["max", "spacing", "total"], base: () => ({ display: "flex", flexDirection: "row-reverse", justifyContent: "flex-end", "& .MuiAvatar-root": { border: "2px solid #fff", boxSizing: "content-box", marginLeft: -8 } }) });
  const Badge = React.forwardRef(function Badge({ badgeContent, color = "default", variant = "standard", invisible, max = 99, showZero, overlap: _o, anchorOrigin, children, sx, className, component = "span", ...rest }: P, ref) {
    const t = useTheme();
    const c = pal(t, color);
    const hidden = invisible || (variant !== "dot" && (badgeContent === undefined || badgeContent === null || (badgeContent === 0 && !showZero)));
    const shown = typeof badgeContent === "number" && badgeContent > max ? `${max}+` : badgeContent;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "relative", display: "inline-flex", verticalAlign: "middle", flexShrink: 0 }), sx], "css");
    const top = (anchorOrigin?.vertical ?? "top") === "top", right = (anchorOrigin?.horizontal ?? "right") === "right";
    return h(component, { ...domProps(component, rest), className: cx("MuiBadge-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children,
      h("span", { className: cx("MuiBadge-badge", `MuiBadge-${variant}`, hidden ? "MuiBadge-invisible" : ""), style: { display: "flex", flexFlow: "row wrap", justifyContent: "center", alignContent: "center", alignItems: "center", position: "absolute", boxSizing: "border-box", fontFamily: ff(t), fontWeight: 500, fontSize: "0.75rem", minWidth: variant === "dot" ? 8 : 20, lineHeight: 1, padding: variant === "dot" ? 0 : "0 6px", height: variant === "dot" ? 8 : 20, borderRadius: 10, zIndex: 1, backgroundColor: c ? c.main : t.palette.grey[300], color: c ? c.contrastText : t.palette.text.primary, [top ? "top" : "bottom"]: 0, [right ? "right" : "left"]: 0, transform: `scale(${hidden ? 0 : 1}) translate(${right ? "50%" : "-50%"}, ${top ? "-50%" : "50%"})`, transformOrigin: "100% 0%" } }, variant === "dot" ? null : shown));
  });
  const ListCtx = React.createContext<{ dense: boolean }>({ dense: false });
  const List = React.forwardRef(function List({ dense = false, disablePadding, subheader, component = "ul", sx, className, children, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ listStyle: "none", margin: 0, padding: 0, position: "relative", ...(disablePadding ? {} : { paddingTop: 8, paddingBottom: 8 }), ...(subheader ? { paddingTop: 0 } : {}) }), sx], "css");
    return h(ListCtx.Provider, { value: { dense } }, h(component, { ...domProps(component, rest), className: cx("MuiList-root", dense ? "MuiList-dense" : "", disablePadding ? "" : "MuiList-padding", s.className, className), ref: mergeRefs(s.ref, ref) }, subheader, children));
  });
  const itemBase = (t: P, dense: boolean, gutters: boolean) => ({ display: "flex", justifyContent: "flex-start", alignItems: "center", position: "relative", textDecoration: "none", width: "100%", boxSizing: "border-box", textAlign: "left", paddingTop: dense ? 4 : 8, paddingBottom: dense ? 4 : 8, ...(gutters ? { paddingLeft: 16, paddingRight: 16 } : {}) });
  const ListItemButton = React.forwardRef(function ListItemButton({ selected, dense, disableGutters, divider, autoFocus: _a, component, sx, className, children, alignItems, ...rest }: P, ref) {
    const t = useTheme(); const l = React.useContext(ListCtx);
    const tag = component ?? (rest.href ? "a" : "div");
    const s = styleClass({ f: "mui", theme: t }, [rawPx(itemBase(t, dense ?? l.dense, !disableGutters)), rawPx({ flexGrow: 1, cursor: "pointer", color: "inherit", outline: 0, border: 0, margin: 0, backgroundColor: selected ? alpha(t.palette.primary.main, 0.08) : "transparent", transition: "background-color 150ms", "&:hover": { backgroundColor: selected ? alpha(t.palette.primary.main, 0.12) : t.palette.action.hover }, ...(alignItems === "flex-start" ? { alignItems: "flex-start" } : {}), ...(divider ? { borderBottom: `1px solid ${t.palette.divider}`, backgroundClip: "padding-box" } : {}) }), sx], "css");
    return h(tag, { role: tag === "div" ? "button" : undefined, tabIndex: 0, ...domProps(tag, rest), className: cx("MuiButtonBase-root MuiListItemButton-root", selected ? "Mui-selected" : "", s.className, className), ref: mergeRefs(s.ref, ref) }, children);
  });
  const ListItem = React.forwardRef(function ListItem({ dense, disableGutters, disablePadding, divider, secondaryAction, button, selected, alignItems, component, sx, className, children, ContainerComponent: _cc, ...rest }: P, ref) {
    const t = useTheme(); const l = React.useContext(ListCtx);
    if (button) return h(ListItemButton, { selected, dense, disableGutters, divider, component: component ?? "div", sx, className: cx("MuiListItem-root", className), ref, ...rest }, children);
    const tag = component ?? "li";
    const s = styleClass({ f: "mui", theme: t }, [rawPx(disablePadding ? { display: "flex", justifyContent: "flex-start", alignItems: "center", position: "relative", width: "100%", boxSizing: "border-box", textAlign: "left" } : itemBase(t, dense ?? l.dense, !disableGutters)), rawPx(alignItems === "flex-start" ? { alignItems: "flex-start" } : null), rawPx(secondaryAction ? { paddingRight: 48 } : null), rawPx(divider ? { borderBottom: `1px solid ${t.palette.divider}`, backgroundClip: "padding-box" } : null), sx], "css");
    return h(tag, { ...domProps(tag, rest), className: cx("MuiListItem-root", dense ? "MuiListItem-dense" : "", disableGutters ? "" : "MuiListItem-gutters", disablePadding ? "" : "MuiListItem-padding", s.className, className), ref: mergeRefs(s.ref, ref) }, children, secondaryAction ? h("div", { className: "MuiListItemSecondaryAction-root", style: { position: "absolute", right: 16, top: "50%", transform: "translateY(-50%)" } }, secondaryAction) : null);
  });
  const ListItemText = React.forwardRef(function ListItemText({ primary, secondary, inset, disableTypography, primaryTypographyProps, secondaryTypographyProps, sx, className, children, ...rest }: P, ref) {
    const t = useTheme(); const l = React.useContext(ListCtx);
    const p0 = primary ?? children;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ flex: "1 1 auto", minWidth: 0, marginTop: 4, marginBottom: 4, ...(secondary ? { marginTop: 6, marginBottom: 6 } : {}), ...(inset ? { paddingLeft: 56 } : {}) }), sx], "css");
    return h("div", { ...domProps("div", rest), className: cx("MuiListItemText-root", secondary ? "MuiListItemText-multiline" : "", s.className, className), ref: mergeRefs(s.ref, ref) },
      p0 !== undefined && p0 !== null ? (disableTypography || (React.isValidElement(p0) && (p0 as { type: unknown }).type === Typography) ? p0 : h(Typography, { variant: l.dense ? "body2" : "body1", component: "span", className: "MuiListItemText-primary", sx: { display: "block" }, ...primaryTypographyProps }, p0)) : null,
      secondary !== undefined && secondary !== null ? (disableTypography || (React.isValidElement(secondary) && (secondary as { type: unknown }).type === Typography) ? secondary : h(Typography, { variant: "body2", color: "text.secondary", className: "MuiListItemText-secondary", sx: { display: "block" }, ...secondaryTypographyProps }, secondary)) : null);
  });
  const ListItemIcon = make("ListItemIcon", { tag: "div", base: (_p, t) => ({ minWidth: 56, color: t.palette.action.active, flexShrink: 0, display: "inline-flex" }) });
  const ListItemAvatar = make("ListItemAvatar", { tag: "div", base: () => ({ minWidth: 56, flexShrink: 0 }) });
  const ListSubheader = make("ListSubheader", { tag: "li", consume: ["disableSticky", "inset", "disableGutters", "color"], base: (_p, t) => ({ boxSizing: "border-box", lineHeight: "48px", listStyle: "none", color: t.palette.text.secondary, fontFamily: ff(t), fontWeight: 500, fontSize: "0.875rem", paddingLeft: 16, paddingRight: 16, backgroundColor: t.palette.background.paper }) });
  /* --- inputs */
  const inputBox = (t: P, variant: string, error: boolean, multiline = false) => ({ fontFamily: ff(t), fontSize: "1rem", lineHeight: "1.4375em", color: t.palette.text.primary, boxSizing: "border-box", position: "relative", cursor: "text", display: "inline-flex", alignItems: "center", width: "100%",
    ...(variant === "outlined" ? { borderRadius: t.shape.borderRadius, border: `1px solid ${error ? t.palette.error.main : "rgba(0, 0, 0, 0.23)"}`, "&:hover": { borderColor: error ? t.palette.error.main : t.palette.text.primary }, "&:focus-within": { borderColor: error ? t.palette.error.main : t.palette.primary.main, boxShadow: `inset 0 0 0 1px ${error ? t.palette.error.main : t.palette.primary.main}` } }
      : variant === "filled" ? { backgroundColor: "rgba(0, 0, 0, 0.06)", borderTopLeftRadius: t.shape.borderRadius, borderTopRightRadius: t.shape.borderRadius, borderBottom: `1px solid ${error ? t.palette.error.main : "rgba(0, 0, 0, 0.42)"}`, "&:focus-within": { borderBottom: `2px solid ${t.palette.primary.main}` } }
      : { borderBottom: `1px solid ${error ? t.palette.error.main : "rgba(0, 0, 0, 0.42)"}`, "&:focus-within": { borderBottom: `2px solid ${t.palette.primary.main}` }, marginTop: 16 }),
    "& input, & textarea, & select": { font: "inherit", letterSpacing: "inherit", color: "currentColor", border: 0, boxSizing: "content-box", background: "none", margin: 0, display: "block", minWidth: 0, width: "100%", outline: 0, padding: variant === "outlined" ? (multiline ? 0 : "16.5px 14px") : variant === "filled" ? (multiline ? 0 : "25px 12px 8px") : "4px 0 5px", resize: "none" },
    ...(multiline ? { padding: variant === "outlined" ? "16.5px 14px" : variant === "filled" ? "25px 12px 8px" : "4px 0 5px" } : {}) });
  const FormCtx = React.createContext<P>({});
  const TextField = React.forwardRef(function TextField({ label, variant = "outlined", helperText, error, fullWidth, multiline, rows, minRows, maxRows: _mr, select, SelectProps, children, InputProps, inputProps, InputLabelProps: _il, FormHelperTextProps: _fh, slotProps, size, margin, required, disabled, id, name, type, value, defaultValue, onChange, onBlur, onFocus, placeholder, autoComplete, autoFocus, inputRef, sx, className, color: _c, ...rest }: P, ref) {
    const t = useTheme();
    const fallbackId = React.useMemo(() => `tf-${Math.random().toString(36).slice(2, 8)}`, []);
    const fid = id ?? fallbackId;
    const ip = { ...(InputProps ?? {}), ...(slotProps?.input ?? {}) }, inp = { ...(inputProps ?? {}), ...(slotProps?.htmlInput ?? {}) };
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", flexDirection: "column", position: "relative", minWidth: 0, padding: 0, margin: margin === "normal" ? "16px 0 8px" : margin === "dense" ? "8px 0 4px" : 0, border: 0, verticalAlign: "top", width: fullWidth ? "100%" : undefined }), sx], "css");
    const box = styleClass({ f: "mui", theme: t }, [rawPx(inputBox(t, variant, !!error, !!multiline)), rawPx(size === "small" && variant === "outlined" ? { "& input": { padding: "8.5px 14px" } } : null)], "css");
    const field: P = { id: fid, name, value, defaultValue, onChange, onBlur, onFocus, placeholder: placeholder ?? (label && variant !== "outlined" ? undefined : undefined), autoComplete, autoFocus, required, disabled, "aria-invalid": error || undefined, ref: inputRef, ...inp };
    const control = select
      ? h("select", { ...field, ...(SelectProps ?? {}), className: "MuiSelect-select MuiInputBase-input" }, React.Children.map(children as never, (c: { props?: P }) => (c?.props ? h("option", { value: c.props.value ?? "", disabled: c.props.disabled }, c.props.children as never) : null)))
      : multiline ? h("textarea", { ...field, rows: rows ?? minRows ?? 1, className: "MuiInputBase-input MuiInputBase-inputMultiline" })
      : h("input", { ...field, type, className: "MuiInputBase-input" });
    const shrink = true;
    return h("div", { ...domProps("div", rest), className: cx("MuiFormControl-root MuiTextField-root", s.className, className), ref: mergeRefs(s.ref, ref) },
      label ? h("label", { htmlFor: fid, className: cx("MuiFormLabel-root MuiInputLabel-root", shrink ? "MuiInputLabel-shrink" : "", error ? "Mui-error" : ""), style: { color: error ? t.palette.error.main : t.palette.text.secondary, fontFamily: ff(t), fontSize: "1rem", lineHeight: "1.4375em", padding: 0, position: "absolute", left: 0, top: 0, transformOrigin: "top left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "calc(133% - 32px)", zIndex: 1, pointerEvents: "none", transform: variant === "outlined" ? "translate(14px, -9px) scale(0.75)" : variant === "filled" ? "translate(12px, 7px) scale(0.75)" : "translate(0, -1.5px) scale(0.75)", ...(variant === "outlined" ? { background: t.palette.background.paper, padding: "0 4px" } : {}) } }, label, required ? " *" : null) : null,
      h("div", { className: cx("MuiInputBase-root", `Mui${variant === "outlined" ? "Outlined" : variant === "filled" ? "Filled" : ""}Input-root`, fullWidth ? "MuiInputBase-fullWidth" : "", box.className), ref: box.ref },
        ip.startAdornment ?? null, control, ip.endAdornment ?? null),
      helperText ? h("p", { className: cx("MuiFormHelperText-root", error ? "Mui-error" : ""), style: { color: error ? t.palette.error.main : t.palette.text.secondary, fontFamily: ff(t), fontSize: "0.75rem", lineHeight: 1.66, letterSpacing: "0.03333em", textAlign: "left", margin: variant === "standard" ? "3px 0 0" : "3px 14px 0" } }, helperText) : null);
  });
  const InputBaseFor = (variant: string, name: string) => React.forwardRef(function InputBase({ startAdornment, endAdornment, multiline, rows, minRows, error, fullWidth, inputProps, inputRef, sx, className, size: _s, notched: _n, label: _l, disableUnderline: _du, inputComponent: _ic, ...rest }: P, ref) {
    const t = useTheme();
    const box = styleClass({ f: "mui", theme: t }, [rawPx(variant === "base" ? { fontFamily: ff(t), fontSize: "1rem", lineHeight: "1.4375em", color: t.palette.text.primary, display: "inline-flex", alignItems: "center", position: "relative", boxSizing: "border-box", width: fullWidth ? "100%" : undefined, "& input, & textarea": { font: "inherit", color: "currentColor", border: 0, background: "none", outline: 0, padding: "4px 0 5px", width: "100%", minWidth: 0 } } : inputBox(t, variant, !!error, !!multiline)), rawPx(fullWidth ? { width: "100%" } : variant === "base" ? null : { width: "auto" }), sx], "css");
    const field = { ...domProps("input", rest), ...inputProps, ref: inputRef };
    return h("div", { className: cx("MuiInputBase-root", name, box.className, className), ref: mergeRefs(box.ref, ref) }, startAdornment, multiline ? h("textarea", { ...field, rows: rows ?? minRows ?? 1 }) : h("input", { ...field, className: "MuiInputBase-input" }), endAdornment);
  });
  const InputBase = InputBaseFor("base", "MuiInputBase-root"), OutlinedInput = InputBaseFor("outlined", "MuiOutlinedInput-root"), FilledInput = InputBaseFor("filled", "MuiFilledInput-root"), Input = InputBaseFor("standard", "MuiInput-root");
  const InputAdornment = make("InputAdornment", { tag: "div", consume: ["position", "disablePointerEvents", "disableTypography", "variant"], cls: (p) => `MuiInputAdornment-position${p.position === "start" ? "Start" : "End"}`, base: (p, t) => ({ display: "flex", height: "0.01em", maxHeight: "2em", alignItems: "center", whiteSpace: "nowrap", color: t.palette.action.active, ...(p.position === "start" ? { marginRight: 8, paddingLeft: 14 } : { marginLeft: 8, paddingRight: 14 }) }) });
  const Select = React.forwardRef(function Select({ value, defaultValue, onChange, children, label: _l, labelId, displayEmpty, multiple, native: _n, variant = "outlined", fullWidth, size: _s, sx, className, input: _i, renderValue: _r, MenuProps: _mp, inputProps, name, disabled, error, id, ...rest }: P, ref) {
    const t = useTheme();
    const fc = React.useContext(FormCtx);
    const box = styleClass({ f: "mui", theme: t }, [rawPx(inputBox(t, variant, !!error, false)), rawPx({ "& select": { appearance: "none", cursor: "pointer", paddingRight: 32 } }), rawPx(fullWidth || fc.fullWidth ? { width: "100%" } : { width: "auto", minWidth: 120 }), sx], "css");
    const opts = React.Children.map(children as never, (c: { props?: P }) => (c?.props ? h("option", { value: c.props.value ?? "", disabled: c.props.disabled }, c.props.children as never) : null));
    return h("div", { className: cx("MuiInputBase-root MuiOutlinedInput-root MuiSelect-root", box.className, className), ref: box.ref },
      h("select", { ...domProps("select", rest), ...inputProps, id, name, "aria-labelledby": labelId, value, defaultValue, multiple, disabled, onChange: (e: { target: { value: string; name?: string } }) => onChange?.({ ...e, target: { ...e.target, value: e.target.value, name } }, null), className: "MuiSelect-select MuiInputBase-input", ref }, displayEmpty && !opts?.some((o: { props?: P }) => o?.props?.value === "") ? h("option", { value: "" }) : null, opts),
      h("svg", { viewBox: "0 0 24 24", width: 24, height: 24, fill: "currentColor", style: { position: "absolute", right: 7, top: "calc(50% - 12px)", pointerEvents: "none", color: t.palette.action.active }, className: "MuiSelect-icon" }, h("path", { d: "M7 10l5 5 5-5z" })));
  });
  const MenuItem = make("MenuItem", { tag: "li", consume: ["selected", "dense", "divider", "disableGutters", "value"], cls: (p) => `MuiButtonBase-root${p.selected ? " Mui-selected" : ""}`, defaults: { role: "menuitem", tabIndex: -1 }, base: (p, t) => ({ ...t.typography.body1, display: "flex", justifyContent: "flex-start", alignItems: "center", position: "relative", textDecoration: "none", minHeight: 48, paddingTop: 6, paddingBottom: 6, boxSizing: "border-box", whiteSpace: "nowrap", cursor: "pointer", userSelect: "none", ...(p.disableGutters ? {} : { paddingLeft: 16, paddingRight: 16 }), backgroundColor: p.selected ? alpha(t.palette.primary.main, 0.08) : undefined, "&:hover": { backgroundColor: t.palette.action.hover }, [t.breakpoints.up("sm")]: { minHeight: "auto" } }) });
  const FormControl = React.forwardRef(function FormControl({ fullWidth, margin, error, disabled, required, variant: _v, size: _s, component = "div", sx, className, children, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", flexDirection: "column", position: "relative", minWidth: 0, padding: 0, margin: margin === "normal" ? "16px 0 8px" : margin === "dense" ? "8px 0 4px" : 0, border: 0, verticalAlign: "top", width: fullWidth ? "100%" : undefined }), sx], "css");
    return h(FormCtx.Provider, { value: { fullWidth, error, disabled, required } }, h(component, { ...domProps(component, rest), className: cx("MuiFormControl-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children));
  });
  const labelBase = (t: P, error?: boolean) => ({ color: error ? t.palette.error.main : t.palette.text.secondary, fontFamily: ff(t), fontWeight: 400, fontSize: "1rem", lineHeight: "1.4375em", padding: 0, position: "relative" });
  const InputLabel = make("InputLabel", { tag: "label", consume: ["shrink", "error", "required", "variant", "disableAnimation", "focused", "margin", "size"], cls: () => "MuiFormLabel-root", base: (p, t) => ({ ...labelBase(t, p.error), display: "block", transformOrigin: "top left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 4 }), render: (p, kids) => [kids, p.required ? " *" : null] });
  const FormLabel = make("FormLabel", { tag: "label", consume: ["error", "required", "focused", "filled", "color"], base: (p, t) => labelBase(t, p.error), render: (p, kids) => [kids, p.required ? " *" : null] });
  const FormHelperText = make("FormHelperText", { tag: "p", consume: ["error", "variant", "filled", "focused", "margin", "required"], base: (p, t) => ({ color: p.error ? t.palette.error.main : t.palette.text.secondary, fontFamily: ff(t), fontSize: "0.75rem", lineHeight: 1.66, letterSpacing: "0.03333em", textAlign: "left", margin: "3px 14px 0" }) });
  const FormGroup = make("FormGroup", { tag: "div", consume: ["row"], base: (p) => ({ display: "flex", flexDirection: p.row ? "row" : "column", flexWrap: "wrap" }) });
  const FormControlLabel = React.forwardRef(function FormControlLabel({ control, label, labelPlacement = "end", disabled, checked, value, name, onChange, inputRef, sx, className, componentsProps: _c, slotProps: _sp, disableTypography, required, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", alignItems: "center", cursor: disabled ? "default" : "pointer", verticalAlign: "middle", marginLeft: labelPlacement === "end" ? -11 : 16, marginRight: labelPlacement === "end" ? 16 : -11, flexDirection: labelPlacement === "start" ? "row-reverse" : labelPlacement === "top" ? "column-reverse" : labelPlacement === "bottom" ? "column" : "row" }), sx], "css");
    const extra: P = {}; for (const [k, v] of Object.entries({ disabled, checked, value, name, onChange, inputRef })) if (v !== undefined && (control as { props?: P })?.props?.[k] === undefined) extra[k] = v;
    return h("label", { ...domProps("label", rest), className: cx("MuiFormControlLabel-root", s.className, className), ref: mergeRefs(s.ref, ref) }, React.isValidElement(control) ? React.cloneElement(control as never, extra) : control, disableTypography ? label : h(Typography, { component: "span", className: "MuiFormControlLabel-label", sx: disabled ? { color: t.palette.text.disabled } : undefined }, label, required ? " *" : null));
  });
  const RadioCtx = React.createContext<P | null>(null);
  const check = (kind: "checkbox" | "radio" | "switch") => React.forwardRef(function Check({ checked, defaultChecked, onChange, color = "primary", size, disabled, name, value, inputProps, inputRef, required, sx, className, icon: _i, checkedIcon: _ci, indeterminate, disableRipple: _dr, edge, id, ...rest }: P, ref) {
    const t = useTheme();
    const group = React.useContext(RadioCtx);
    const c = pal(t, color) ?? t.palette.primary;
    const [own, setOwn] = React.useState(!!defaultChecked);
    const on = kind === "radio" && group ? String(group.value) === String(value) : checked ?? own;
    const change = (e: { target: { checked: boolean } }) => { if (checked === undefined) setOwn(e.target.checked); if (kind === "radio" && group) group.onChange?.({ ...e, target: { ...e.target, value: String(value), name: group.name } }, String(value)); onChange?.(e, e.target.checked); };
    const input = h("input", { type: kind === "radio" ? "radio" : "checkbox", role: kind === "switch" ? "switch" : undefined, id, name: name ?? group?.name, value, checked: on, disabled, required, onChange: change, ref: inputRef, ...inputProps, className: `Mui${kind === "switch" ? "Switch" : kind === "radio" ? "Radio" : "Checkbox"}-input`, "data-indeterminate": indeterminate ? true : undefined, style: kind === "switch" ? { position: "absolute", inset: 0, opacity: 0, margin: 0, cursor: "inherit", width: "100%", height: "100%", zIndex: 1 } : { width: size === "small" ? 20 : 24, height: size === "small" ? 20 : 24, margin: 0, accentColor: c.main, cursor: "inherit" } });
    if (kind === "switch") {
      const small = size === "small";
      const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", width: small ? 40 : 58, height: small ? 24 : 38, overflow: "hidden", padding: small ? 7 : 12, boxSizing: "border-box", position: "relative", flexShrink: 0, zIndex: 0, verticalAlign: "middle", marginLeft: edge === "start" ? -8 : undefined, marginRight: edge === "end" ? -8 : undefined }), sx], "css");
      return h("span", { ...domProps("span", rest), className: cx("MuiSwitch-root", s.className, className), ref: mergeRefs(s.ref, ref) },
        h("span", { className: cx("MuiSwitch-switchBase", on ? "Mui-checked" : ""), style: { position: "absolute", top: 0, left: 0, zIndex: 1, padding: small ? 4 : 9, transform: on ? `translateX(${small ? 16 : 20}px)` : "none", transition: "transform 150ms", color: on ? c.main : "#fff", display: "inline-flex", cursor: disabled ? "default" : "pointer" } }, input, h("span", { className: "MuiSwitch-thumb", style: { boxShadow: t.shadows[1], backgroundColor: "currentColor", width: small ? 16 : 20, height: small ? 16 : 20, borderRadius: "50%" } })),
        h("span", { className: "MuiSwitch-track", style: { height: "100%", width: "100%", borderRadius: 7, zIndex: -1, transition: "opacity 150ms, background-color 150ms", backgroundColor: on ? c.main : "#000", opacity: on ? 0.5 : 0.38 } }));
    }
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative", boxSizing: "border-box", padding: 9, borderRadius: "50%", color: on ? c.main : t.palette.text.secondary, cursor: disabled ? "default" : "pointer", verticalAlign: "middle", marginLeft: edge === "start" ? -12 : undefined, marginRight: edge === "end" ? -12 : undefined }), sx], "css");
    return h("span", { ...domProps("span", rest), className: cx("MuiButtonBase-root", kind === "radio" ? "MuiRadio-root" : "MuiCheckbox-root", on ? "Mui-checked" : "", s.className, className), ref: mergeRefs(s.ref, ref) }, input);
  });
  const Checkbox = check("checkbox"), Radio = check("radio"), Switch = check("switch");
  const RadioGroup = React.forwardRef(function RadioGroup({ value, defaultValue, onChange, name, row, children, sx, className, ...rest }: P, ref) {
    const t = useTheme();
    const [own, setOwn] = React.useState(defaultValue);
    const v = value !== undefined ? value : own;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "flex", flexDirection: row ? "row" : "column", flexWrap: "wrap" }), sx], "css");
    return h(RadioCtx.Provider, { value: { value: v, name, onChange: (e: unknown, x: string) => { if (value === undefined) setOwn(x); onChange?.(e, x); } } }, h("div", { role: "radiogroup", ...domProps("div", rest), className: cx("MuiFormGroup-root MuiRadioGroup-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children));
  });
  const Slider = React.forwardRef(function Slider({ value, defaultValue, onChange, onChangeCommitted, min = 0, max = 100, step = 1, disabled, color = "primary", sx, className, valueLabelDisplay: _v, marks: _m, name, inputProps, ...rest }: P, ref) {
    const t = useTheme();
    const [own, setOwn] = React.useState(defaultValue ?? min);
    const v = value ?? own;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-block", position: "relative", width: "100%", padding: "13px 0", boxSizing: "content-box", "& input": { width: "100%", accentColor: (pal(t, color) ?? t.palette.primary).main, margin: 0 } }), sx], "css");
    return h("span", { ...domProps("span", rest), className: cx("MuiSlider-root", s.className, className), ref: mergeRefs(s.ref, ref) }, h("input", { ...(inputProps ?? {}), type: "range", name, min, max, step: step ?? 1, disabled, value: Array.isArray(v) ? v[0] : v, onChange: (e: { target: { value: string } }) => { const n = Number(e.target.value); const next = Array.isArray(v) ? [n, ...v.slice(1)] : n; if (value === undefined) setOwn(next); onChange?.(e, next); }, onMouseUp: (e: unknown) => onChangeCommitted?.(e, v) }));
  });
  const Rating = React.forwardRef(function Rating({ value, defaultValue, onChange, max = 5, readOnly, size, precision: _p, name, sx, className, ...rest }: P, ref) {
    const t = useTheme();
    const [own, setOwn] = React.useState(defaultValue ?? 0);
    const v = value ?? own;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", position: "relative", fontSize: size === "small" ? "1.125rem" : size === "large" ? "1.875rem" : "1.5rem", color: "#faaf00", cursor: readOnly ? "default" : "pointer", textAlign: "left" }), sx], "css");
    return h("span", { role: readOnly ? "img" : "radiogroup", "aria-label": `${v} Stars`, ...domProps("span", rest), className: cx("MuiRating-root", s.className, className), ref: mergeRefs(s.ref, ref) }, Array.from({ length: max }, (_x, i) => h("span", { key: i, className: "MuiRating-icon", style: { color: i < Math.round(v) ? "#faaf00" : "rgba(0, 0, 0, 0.26)" }, onClick: readOnly ? undefined : (e: unknown) => { if (value === undefined) setOwn(i + 1); onChange?.(e, i + 1); } }, "★")));
  });
  /* --- feedback */
  const SEV: Record<string, { bg: string; fg: string; icon: string }> = { success: { bg: "#edf7ed", fg: "#1e4620", icon: "circle-check" }, info: { bg: "#e5f6fd", fg: "#014361", icon: "info" }, warning: { bg: "#fff4e5", fg: "#663c00", icon: "triangle-alert" }, error: { bg: "#fdeded", fg: "#5f2120", icon: "circle-alert" } };
  const icons = iconKit(React, (n) => n, "react-icons") as P;
  const Alert = React.forwardRef(function Alert({ severity = "success", variant = "standard", color, icon, action, onClose, children, sx, className, iconMapping: _im, closeText: _ct, role = "alert", ...rest }: P, ref) {
    const t = useTheme();
    const sev = SEV[color ?? severity] ?? SEV.success!;
    const main = t.palette[color ?? severity]?.main ?? "#2e7d32";
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.body2, borderRadius: t.shape.borderRadius, backgroundColor: variant === "filled" ? main : variant === "outlined" ? "transparent" : sev.bg, color: variant === "filled" ? "#fff" : sev.fg, display: "flex", padding: "6px 16px", border: variant === "outlined" ? `1px solid ${t.palette[color ?? severity]?.light ?? main}` : undefined }), sx], "css");
    const Ic = icons[sev.icon];
    return h("div", { role, ...domProps("div", rest), className: cx("MuiPaper-root MuiAlert-root", `MuiAlert-${variant}${(color ?? severity).replace(/^./, (x: string) => x.toUpperCase())}`, s.className, className), ref: mergeRefs(s.ref, ref) },
      icon === false ? null : h("div", { className: "MuiAlert-icon", style: { marginRight: 12, padding: "7px 0", display: "flex", fontSize: 22, opacity: 0.9, color: variant === "filled" ? "#fff" : main } }, icon ?? h(Ic, { size: 22 })),
      h("div", { className: "MuiAlert-message", style: { padding: "8px 0", minWidth: 0, overflow: "auto" } }, children),
      action ?? (onClose ? h("div", { className: "MuiAlert-action", style: { display: "flex", alignItems: "flex-start", padding: "4px 0 0 16px", marginLeft: "auto", marginRight: -8 } }, h(IconButton, { size: "small", "aria-label": "Close", title: "Close", color: "inherit", onClick: onClose }, "✕")) : null));
  });
  const AlertTitle = make("AlertTitle", { tag: "div", base: (_p, t) => ({ ...t.typography.body1, fontWeight: 500, marginTop: -2, marginBottom: "0.35em" }) });
  const KF = "@keyframes mui-spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}@keyframes mui-dash{0%{stroke-dasharray:1px,200px;stroke-dashoffset:0}50%{stroke-dasharray:100px,200px;stroke-dashoffset:-15px}100%{stroke-dasharray:100px,200px;stroke-dashoffset:-125px}}@keyframes mui-pulse{0%{opacity:1}50%{opacity:.4}100%{opacity:1}}@keyframes mui-bar{0%{left:-35%;right:100%}60%{left:100%;right:-90%}100%{left:100%;right:-90%}}";
  const kfRef = (el: Element | null) => { if (el) inject(el.ownerDocument, "mui-kf", KF); };
  const CircularProgress = React.forwardRef(function CircularProgress({ size = 40, thickness = 3.6, value = 0, variant = "indeterminate", color = "primary", sx, className, disableShrink: _d, ...rest }: P, ref) {
    const t = useTheme();
    const c = color === "inherit" ? "currentColor" : (pal(t, color) ?? t.palette.primary).main;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-block", width: size, height: size, color: c, ...(variant === "indeterminate" ? { animation: "mui-spin 1.4s linear infinite" } : { transform: "rotate(-90deg)" }) }), sx], "css");
    const C = 2 * Math.PI * ((44 - thickness) / 2);
    return h("span", { role: "progressbar", "aria-valuenow": variant === "determinate" ? value : undefined, ...domProps("span", rest), className: cx("MuiCircularProgress-root", s.className, className), ref: mergeRefs(s.ref, ref, kfRef) }, h("svg", { viewBox: "22 22 44 44", style: { display: "block" } }, h("circle", { cx: 44, cy: 44, r: (44 - thickness) / 2, fill: "none", strokeWidth: thickness, stroke: "currentColor", style: variant === "determinate" ? { strokeDasharray: C.toFixed(3), strokeDashoffset: `${(((100 - value) / 100) * C).toFixed(3)}px`, transition: "stroke-dashoffset 300ms" } : { strokeDasharray: "80px, 200px", strokeDashoffset: 0, animation: "mui-dash 1.4s ease-in-out infinite" } })));
  });
  const LinearProgress = React.forwardRef(function LinearProgress({ value = 0, variant = "indeterminate", color = "primary", sx, className, ...rest }: P, ref) {
    const t = useTheme();
    const c = (pal(t, color) ?? t.palette.primary).main;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "relative", overflow: "hidden", display: "block", height: 4, zIndex: 0, backgroundColor: alpha(c, 0.3) }), sx], "css");
    return h("span", { role: "progressbar", "aria-valuenow": variant === "determinate" ? Math.round(value) : undefined, ...domProps("span", rest), className: cx("MuiLinearProgress-root", s.className, className), ref: mergeRefs(s.ref, ref, kfRef) }, h("span", { className: "MuiLinearProgress-bar", style: variant === "determinate" ? { position: "absolute", left: 0, top: 0, bottom: 0, width: "100%", backgroundColor: c, transform: `translateX(${value - 100}%)`, transition: "transform .4s linear" } : { position: "absolute", top: 0, bottom: 0, backgroundColor: c, animation: "mui-bar 2.1s cubic-bezier(0.65, 0.815, 0.735, 0.395) infinite" } }));
  });
  const Skeleton = React.forwardRef(function Skeleton({ variant = "text", width, height, animation = "pulse", sx, className, children, component = "span", ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "block", backgroundColor: "rgba(0, 0, 0, 0.11)", height: height ?? (variant === "text" ? "1.2em" : undefined), width, ...(variant === "text" ? { marginTop: 0, marginBottom: 0, transformOrigin: "0 55%", transform: "scale(1, 0.60)", borderRadius: "4px/6.7px" } : variant === "circular" ? { borderRadius: "50%" } : variant === "rounded" ? { borderRadius: t.shape.borderRadius } : {}), ...(animation === "pulse" ? { animation: "mui-pulse 2s ease-in-out 0.5s infinite" } : {}), ...(children ? { "& > *": { visibility: "hidden" }, maxWidth: "fit-content" } : {}) }), sx], "css");
    return h(component, { ...domProps(component, rest), className: cx("MuiSkeleton-root", `MuiSkeleton-${variant}`, s.className, className), ref: mergeRefs(s.ref, ref, kfRef) }, children);
  });
  /* --- overlays */
  function useEscape(open: boolean, el: { current: Element | null }, fn: (e: KeyboardEvent) => void) {
    React.useEffect(() => { if (!open) return; const doc = el.current?.ownerDocument ?? document; const k = (e: KeyboardEvent) => { if (e.key === "Escape") fn(e); }; doc.addEventListener("keydown", k); return () => doc.removeEventListener("keydown", k); }, [open]); // eslint-disable-line
  }
  const Backdrop = React.forwardRef(function Backdrop({ open, invisible, onClick, sx, className, children, transitionDuration: _t, ...rest }: P, ref) {
    const t = useTheme();
    if (!open) return null;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "fixed", display: "flex", alignItems: "center", justifyContent: "center", right: 0, bottom: 0, top: 0, left: 0, backgroundColor: invisible ? "transparent" : "rgba(0, 0, 0, 0.5)", WebkitTapHighlightColor: "transparent" }), sx], "css");
    return h("div", { "aria-hidden": true, ...domProps("div", rest), onClick, className: cx("MuiBackdrop-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children);
  });
  const Modal = React.forwardRef(function Modal({ open, onClose, children, sx, className, hideBackdrop, slotProps: _s, BackdropProps, disableEscapeKeyDown, keepMounted, ...rest }: P, ref) {
    const t = useTheme();
    const el = React.useRef<Element | null>(null);
    useEscape(open, el, (e) => { if (!disableEscapeKeyDown) onClose?.(e, "escapeKeyDown"); });
    if (!open && !keepMounted) return null;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "fixed", zIndex: t.zIndex.modal, right: 0, bottom: 0, top: 0, left: 0, display: open ? undefined : "none" }), sx], "css");
    return h("div", { role: "presentation", ...domProps("div", rest), className: cx("MuiModal-root", s.className, className), ref: mergeRefs(s.ref, ref, el) }, hideBackdrop ? null : h(Backdrop, { open: true, onClick: (e: unknown) => onClose?.(e, "backdropClick"), sx: { zIndex: -1 }, ...BackdropProps }), children);
  });
  const DIALOG_W: Record<string, number> = { xs: 444, sm: 600, md: 900, lg: 1200, xl: 1536 };
  const DialogCtx = React.createContext<{ id: string }>({ id: "d" });
  const Dialog = React.forwardRef(function Dialog({ open, onClose, maxWidth = "sm", fullWidth, fullScreen, scroll: _s, PaperProps, slotProps, TransitionComponent: _tc, TransitionProps: _tp, children, sx, className, disableEscapeKeyDown, keepMounted, ...rest }: P, ref) {
    const t = useTheme();
    const id = React.useMemo(() => `dlg-${Math.random().toString(36).slice(2, 8)}`, []);
    const paper = styleClass({ f: "mui", theme: t }, [rawPx({ margin: fullScreen ? 0 : 32, position: "relative", overflowY: "auto", display: "flex", flexDirection: "column", maxHeight: fullScreen ? "none" : "calc(100% - 64px)", maxWidth: fullScreen ? "100%" : maxWidth === false ? "calc(100% - 64px)" : DIALOG_W[maxWidth] ?? 600, width: fullScreen ? "100%" : fullWidth ? "calc(100% - 64px)" : undefined, height: fullScreen ? "100%" : undefined, backgroundColor: t.palette.background.paper, color: t.palette.text.primary, borderRadius: fullScreen ? 0 : t.shape.borderRadius, boxShadow: t.shadows[24] }), PaperProps?.sx, slotProps?.paper?.sx], "css");
    return h(Modal, { open, onClose, sx, className: cx("MuiDialog-root", className), ref, disableEscapeKeyDown, keepMounted, ...rest },
      h("div", { className: "MuiDialog-container", role: "presentation", style: { height: "100%", outline: 0, display: "flex", justifyContent: "center", alignItems: "center" }, onMouseDown: (e: { target: unknown; currentTarget: unknown }) => { if (e.target === e.currentTarget) onClose?.(e, "backdropClick"); } },
        h(DialogCtx.Provider, { value: { id } }, h("div", { role: "dialog", "aria-modal": true, "aria-labelledby": `${id}-t`, ...(PaperProps ? domProps("div", PaperProps) : {}), className: cx("MuiPaper-root MuiPaper-elevation24 MuiPaper-rounded MuiDialog-paper", `MuiDialog-paperWidth${String(maxWidth).replace(/^./, (x) => x.toUpperCase())}`, paper.className, PaperProps?.className), ref: paper.ref }, children))));
  });
  const DialogTitle = React.forwardRef(function DialogTitle({ component = "h2", sx, className, children, ...rest }: P, ref) { const t = useTheme(); const d = React.useContext(DialogCtx); const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.h6, margin: 0, padding: "16px 24px", flex: "0 0 auto" }), sx], "css"); return h(component, { id: `${d.id}-t`, ...domProps(component, rest), className: cx("MuiTypography-root MuiDialogTitle-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children); });
  const DialogContent = make("DialogContent", { tag: "div", consume: ["dividers"], base: (p, t) => ({ flex: "1 1 auto", WebkitOverflowScrolling: "touch", overflowY: "auto", ...(p.dividers ? { padding: "16px 24px", borderTop: `1px solid ${t.palette.divider}`, borderBottom: `1px solid ${t.palette.divider}` } : { padding: "20px 24px", ".MuiDialogTitle-root + &": { paddingTop: 0 } }) }) });
  const DialogContentText = make("DialogContentText", { tag: "p", cls: () => "MuiTypography-root", base: (_p, t) => ({ ...t.typography.body1, margin: 0, color: t.palette.text.secondary }) });
  const DialogActions = make("DialogActions", { tag: "div", consume: ["disableSpacing"], base: (p) => ({ display: "flex", alignItems: "center", padding: 8, justifyContent: "flex-end", flex: "0 0 auto", ...(p.disableSpacing ? {} : { "& > :not(style) ~ :not(style)": { marginLeft: 8 } }) }) });
  const Drawer = React.forwardRef(function Drawer({ open, onClose, anchor = "left", variant = "temporary", PaperProps, slotProps, ModalProps: _m, children, sx, className, elevation = 16, ...rest }: P, ref) {
    const t = useTheme();
    const side: P = anchor === "left" ? { top: 0, left: 0, height: "100%" } : anchor === "right" ? { top: 0, right: 0, height: "100%" } : anchor === "top" ? { top: 0, left: 0, right: 0, height: "auto", maxHeight: "100%" } : { bottom: 0, left: 0, right: 0, height: "auto", maxHeight: "100%" };
    const docked = variant !== "temporary";
    const paper = styleClass({ f: "mui", theme: t }, [rawPx({ overflowY: "auto", display: "flex", flexDirection: "column", boxSizing: "border-box", position: "fixed", zIndex: t.zIndex.drawer, outline: 0, backgroundColor: t.palette.background.paper, color: t.palette.text.primary, ...side, ...(docked ? { [anchor === "left" ? "borderRight" : anchor === "right" ? "borderLeft" : anchor === "top" ? "borderBottom" : "borderTop"]: `1px solid ${t.palette.divider}` } : { boxShadow: t.shadows[elevation] }) }), PaperProps?.sx, slotProps?.paper?.sx], "css");
    const paperEl = h("div", { ...(PaperProps ? domProps("div", PaperProps) : {}), className: cx("MuiPaper-root MuiDrawer-paper", `MuiDrawer-paperAnchor${anchor.replace(/^./, (x: string) => x.toUpperCase())}`, paper.className, PaperProps?.className), ref: paper.ref }, children);
    if (docked) {
      if (variant === "persistent" && !open) return null;
      const s = styleClass({ f: "mui", theme: t }, [rawPx({ flex: "0 0 auto" }), sx], "css");
      return h("div", { ...domProps("div", rest), className: cx("MuiDrawer-root MuiDrawer-docked", s.className, className), ref: mergeRefs(s.ref, ref) }, paperEl);
    }
    return h(Modal, { open, onClose, sx, className: cx("MuiDrawer-root MuiDrawer-modal", className), ref, ...rest }, paperEl);
  });
  const Snackbar = React.forwardRef(function Snackbar({ open, onClose, autoHideDuration, message, action, anchorOrigin, children, sx, className, ContentProps: _cp, ...rest }: P, ref) {
    const t = useTheme();
    React.useEffect(() => { if (!open || !autoHideDuration) return; const tm = setTimeout(() => onClose?.(null, "timeout"), autoHideDuration); return () => clearTimeout(tm); }, [open, autoHideDuration]); // eslint-disable-line
    if (!open) return null;
    const v = anchorOrigin?.vertical ?? "bottom", hz = anchorOrigin?.horizontal ?? "left";
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ zIndex: t.zIndex.snackbar, position: "fixed", display: "flex", [v]: 24, ...(hz === "center" ? { left: "50%", transform: "translateX(-50%)" } : { [hz]: 24 }), alignItems: "center", justifyContent: "flex-start" }), sx], "css");
    return h("div", { ...domProps("div", rest), className: cx("MuiSnackbar-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children ?? h("div", { role: "alert", className: "MuiPaper-root MuiSnackbarContent-root", style: { ...t.typography.body2, color: "#fff", display: "flex", alignItems: "center", flexWrap: "wrap", padding: "6px 16px", borderRadius: t.shape.borderRadius, flexGrow: 1, minWidth: 288, backgroundColor: "rgb(50, 50, 50)", boxShadow: t.shadows[6] } }, h("div", { className: "MuiSnackbarContent-message", style: { padding: "8px 0" } }, message), action ? h("div", { className: "MuiSnackbarContent-action", style: { display: "flex", alignItems: "center", marginLeft: "auto", paddingLeft: 16, marginRight: -8 } }, action) : null));
  });
  const Tooltip = function Tooltip({ title, children, placement: _p, arrow: _a, ...rest }: P) {
    if (!React.isValidElement(children)) return children ?? null;
    const label = typeof title === "string" || typeof title === "number" ? String(title) : undefined;
    return React.cloneElement(children as never, { title: (children as { props: P }).props.title ?? label, "aria-label": (children as { props: P }).props["aria-label"] ?? label, ...domProps("span", rest) });
  };
  const Popover = React.forwardRef(function Popover({ open, anchorEl, onClose, anchorOrigin, transformOrigin: _to, children, PaperProps, slotProps, sx, className, marginThreshold: _mt, ...rest }: P, ref) {
    const t = useTheme();
    const [pos, setPos] = React.useState<P>({ top: 0, left: 0 });
    React.useLayoutEffect(() => { if (!open) return; const a = typeof anchorEl === "function" ? anchorEl() : anchorEl; const r = a?.getBoundingClientRect?.(); if (r) setPos({ top: (anchorOrigin?.vertical ?? "bottom") === "top" ? r.top : (anchorOrigin?.vertical === "center" ? r.top + r.height / 2 : r.bottom), left: anchorOrigin?.horizontal === "right" ? r.right : anchorOrigin?.horizontal === "center" ? r.left + r.width / 2 : r.left }); }, [open, anchorEl]); // eslint-disable-line
    const paper = styleClass({ f: "mui", theme: t }, [rawPx({ position: "absolute", overflowY: "auto", overflowX: "hidden", minWidth: 16, minHeight: 16, maxWidth: "calc(100% - 32px)", maxHeight: "calc(100% - 32px)", outline: 0, backgroundColor: t.palette.background.paper, color: t.palette.text.primary, borderRadius: t.shape.borderRadius, boxShadow: t.shadows[8] }), PaperProps?.sx, slotProps?.paper?.sx], "css");
    return h(Modal, { open, onClose, sx, className: cx("MuiPopover-root", className), ref, BackdropProps: { invisible: true }, ...rest }, h("div", { className: cx("MuiPaper-root MuiPopover-paper", paper.className), ref: paper.ref, style: { top: pos.top, left: pos.left } }, children));
  });
  const Menu = React.forwardRef(function Menu({ open, anchorEl, onClose, children, MenuListProps, ...rest }: P, ref) {
    return h(Popover, { open, anchorEl, onClose, className: "MuiMenu-root", ref, ...rest }, h(List, { role: "menu", className: "MuiMenu-list", ...MenuListProps, onClick: (e: { target: Element }) => { if ((e.target as Element).closest?.("[role=menuitem]") && (MenuListProps?.autoClose ?? false)) onClose?.(e, "itemClick"); } }, children));
  });
  const MenuList = React.forwardRef(function MenuList(p: P, ref) { return h(List, { role: "menu", ...p, ref }); });
  /* --- disclosure */
  const AccCtx = React.createContext<{ open: boolean; toggle: (e: unknown) => void; disabled?: boolean }>({ open: false, toggle: () => {} });
  const Accordion = React.forwardRef(function Accordion({ expanded, defaultExpanded = false, onChange, disabled, disableGutters, square, children, sx, className, TransitionProps: _t, slotProps: _s, elevation = 1, ...rest }: P, ref) {
    const t = useTheme();
    const [own, setOwn] = React.useState(defaultExpanded);
    const open = expanded ?? own;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ position: "relative", transition: "margin 150ms", overflowAnchor: "none", backgroundColor: t.palette.background.paper, color: t.palette.text.primary, boxShadow: t.shadows[elevation], ...(square ? {} : { "&:first-of-type": { borderTopLeftRadius: t.shape.borderRadius, borderTopRightRadius: t.shape.borderRadius }, "&:last-of-type": { borderBottomLeftRadius: t.shape.borderRadius, borderBottomRightRadius: t.shape.borderRadius } }), "&::before": { position: "absolute", left: 0, top: -1, right: 0, height: 1, content: '""', opacity: 1, backgroundColor: t.palette.divider }, "&:first-of-type::before": { display: "none" }, ...(open && !disableGutters ? { margin: "16px 0", "&:first-of-type": { marginTop: 0 }, "&:last-of-type": { marginBottom: 0 }, "&::before": { opacity: 0 } } : {}) }), sx], "css");
    return h(AccCtx.Provider, { value: { open, disabled, toggle: (e: unknown) => { if (disabled) return; if (expanded === undefined) setOwn(!open); onChange?.(e, !open); } } }, h("div", { ...domProps("div", rest), className: cx("MuiPaper-root MuiAccordion-root", open ? "Mui-expanded" : "", s.className, className), ref: mergeRefs(s.ref, ref) }, children));
  });
  const AccordionSummary = React.forwardRef(function AccordionSummary({ expandIcon, children, sx, className, onClick, ...rest }: P, ref) {
    const t = useTheme(); const a = React.useContext(AccCtx);
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "flex", width: "100%", minHeight: a.open ? 64 : 48, padding: "0 16px", border: 0, background: "transparent", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer", alignItems: "center", boxSizing: "border-box" }), sx], "css");
    return h("button", { type: "button", "aria-expanded": a.open, ...domProps("button", rest), className: cx("MuiButtonBase-root MuiAccordionSummary-root", a.open ? "Mui-expanded" : "", s.className, className), ref: mergeRefs(s.ref, ref), onClick: (e: unknown) => { onClick?.(e); a.toggle(e); } }, h("span", { className: "MuiAccordionSummary-content", style: { display: "flex", flexGrow: 1, margin: a.open ? "20px 0" : "12px 0" } }, children), expandIcon ? h("span", { className: "MuiAccordionSummary-expandIconWrapper", style: { display: "flex", color: t.palette.action.active, transform: a.open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 150ms" } }, expandIcon) : null);
  });
  const AccordionDetails = React.forwardRef(function AccordionDetails({ sx, className, children, ...rest }: P, ref) { const t = useTheme(); const a = React.useContext(AccCtx); if (!a.open) return null; const s = styleClass({ f: "mui", theme: t }, [rawPx({ padding: "8px 16px 16px" }), sx], "css"); return h("div", { role: "region", ...domProps("div", rest), className: cx("MuiAccordionDetails-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children); });
  const AccordionActions = make("AccordionActions", { tag: "div", base: () => ({ display: "flex", alignItems: "center", padding: 8, justifyContent: "flex-end" }) });
  const Collapse = function Collapse({ in: open, children, unmountOnExit: _u, timeout: _t, orientation: _o, collapsedSize, className, sx: _sx, ...rest }: P) { return open ? h("div", { className: cx("MuiCollapse-root MuiCollapse-entered", className), ...domProps("div", rest) }, h("div", { className: "MuiCollapse-wrapper" }, h("div", { className: "MuiCollapse-wrapperInner" }, children))) : collapsedSize ? h("div", { className: "MuiCollapse-root MuiCollapse-hidden", style: { height: collapsedSize, overflow: "hidden" } }, children) : null; };
  const transition = (name: string) => function Transition({ in: open = true, children }: P) { if (!open || !React.isValidElement(children)) return open ? children ?? null : null; return React.cloneElement(children as never, { className: cx((children as { props: P }).props.className, `Mui${name}-entered`) }); };
  /* --- tabs */
  const TabsCtx = React.createContext<{ value: unknown; onChange: (e: unknown, v: unknown) => void; variant: string; color: string; textColor: string } | null>(null);
  const Tabs = React.forwardRef(function Tabs({ value, onChange, variant = "standard", centered, orientation = "horizontal", indicatorColor = "primary", textColor = "primary", children, sx, className, scrollButtons: _sb, allowScrollButtonsMobile: _a, TabIndicatorProps: _ti, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ overflow: "hidden", minHeight: 48, display: "flex", ...(orientation === "vertical" ? { flexDirection: "column" } : {}) }), sx], "css");
    let i = 0;
    const kids = React.Children.map(children as never, (c: unknown) => (React.isValidElement(c) ? React.cloneElement(c as never, { __index: (c as { props: P }).props.value === undefined ? i++ : (i++, undefined) }) : c));
    return h(TabsCtx.Provider, { value: { value, onChange: onChange ?? (() => {}), variant, color: indicatorColor, textColor } }, h("div", { ...domProps("div", rest), className: cx("MuiTabs-root", s.className, className), ref: mergeRefs(s.ref, ref) }, h("div", { className: "MuiTabs-scroller", style: { position: "relative", display: "inline-block", flex: "1 1 auto", whiteSpace: "nowrap", overflowX: variant === "scrollable" ? "auto" : "hidden", width: "100%" } }, h("div", { role: "tablist", "aria-orientation": orientation === "vertical" ? "vertical" : undefined, className: "MuiTabs-flexContainer", style: { display: "flex", flexDirection: orientation === "vertical" ? "column" : "row", justifyContent: centered ? "center" : undefined } }, kids))));
  });
  const Tab = React.forwardRef(function Tab({ label, value, __index, icon, iconPosition = "top", disabled, wrapped: _w, sx, className, onClick, component = "button", ...rest }: P, ref) {
    const t = useTheme(); const tabs = React.useContext(TabsCtx);
    const v = value ?? __index;
    const on = tabs ? tabs.value === v : false;
    const c = (pal(t, tabs?.color ?? "primary") ?? t.palette.primary).main;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.button, maxWidth: 360, minWidth: 90, position: "relative", minHeight: 48, flexShrink: 0, padding: "12px 16px", overflow: "hidden", whiteSpace: "normal", textAlign: "center", border: 0, background: "transparent", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexDirection: icon && iconPosition === "top" ? "column" : "row", gap: icon ? 6 : 0, color: on ? (tabs?.textColor === "inherit" ? "inherit" : c) : t.palette.text.secondary, opacity: disabled ? 0.38 : 1, flexGrow: tabs?.variant === "fullWidth" ? 1 : 0, flexBasis: tabs?.variant === "fullWidth" ? 0 : undefined, boxShadow: on ? `inset 0 -2px 0 ${c}` : "none" }), sx], "css");
    return h(component, { type: component === "button" ? "button" : undefined, role: "tab", "aria-selected": on, tabIndex: on ? 0 : -1, disabled, ...domProps(component, rest), className: cx("MuiButtonBase-root MuiTab-root", on ? "Mui-selected" : "", s.className, className), ref: mergeRefs(s.ref, ref), onClick: (e: unknown) => { onClick?.(e); if (!disabled) tabs?.onChange(e, v); } }, icon && iconPosition !== "end" && iconPosition !== "bottom" ? icon : null, label, icon && (iconPosition === "end" || iconPosition === "bottom") ? icon : null);
  });
  /* --- table */
  const TableCtx = React.createContext<{ size: string; head: boolean }>({ size: "medium", head: false });
  const Table = React.forwardRef(function Table({ size = "medium", stickyHeader: _s, padding: _p, component = "table", sx, className, children, ...rest }: P, ref) { const t = useTheme(); const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "table", width: "100%", borderCollapse: "collapse", borderSpacing: 0 }), sx], "css"); return h(TableCtx.Provider, { value: { size, head: false } }, h(component, { ...domProps(component, rest), className: cx("MuiTable-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children)); });
  const section = (name: string, tag: string, head: boolean) => React.forwardRef(function Section({ component = tag, sx, className, children, ...rest }: P, ref) { const t = useTheme(); const outer = React.useContext(TableCtx); const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: `table-${tag === "thead" ? "header-group" : tag === "tfoot" ? "footer-group" : "row-group"}` }), sx], "css"); return h(TableCtx.Provider, { value: { ...outer, head } }, h(component, { ...domProps(component, rest), className: cx(`Mui${name}-root`, s.className, className), ref: mergeRefs(s.ref, ref) }, children)); });
  const TableHead = section("TableHead", "thead", true), TableBody = section("TableBody", "tbody", false), TableFooter = section("TableFooter", "tfoot", false);
  const TableRow = make("TableRow", { tag: "tr", consume: ["hover", "selected"], base: (p, t) => ({ color: "inherit", display: "table-row", verticalAlign: "middle", outline: 0, ...(p.hover ? { "&:hover": { backgroundColor: t.palette.action.hover } } : {}), ...(p.selected ? { backgroundColor: alpha(t.palette.primary.main, 0.08) } : {}) }) });
  const TableCell = React.forwardRef(function TableCell({ align = "inherit", padding, size, variant, component, scope, sx, className, children, sortDirection: _sd, ...rest }: P, ref) {
    const t = useTheme(); const tc = React.useContext(TableCtx);
    const head = variant ? variant === "head" : tc.head;
    const tag = component ?? (head ? "th" : "td");
    const small = (size ?? tc.size) === "small";
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.body2, display: "table-cell", verticalAlign: "inherit", borderBottom: "1px solid rgba(224, 224, 224, 1)", textAlign: align === "inherit" ? "left" : align, padding: padding === "none" ? 0 : padding === "checkbox" ? "0 0 0 4px" : small ? "6px 16px" : 16, ...(head ? { color: t.palette.text.primary, lineHeight: "1.5rem", fontWeight: 500 } : { color: t.palette.text.primary }), ...(align === "right" ? { flexDirection: "row-reverse" } : {}) }), sx], "css");
    return h(tag, { scope: scope ?? (head ? "col" : undefined), ...domProps(tag, rest), className: cx("MuiTableCell-root", head ? "MuiTableCell-head" : "MuiTableCell-body", s.className, className), ref: mergeRefs(s.ref, ref) }, children);
  });
  const TableContainer = make("TableContainer", { tag: "div", base: () => ({ width: "100%", overflowX: "auto" }) });
  /* --- navigation bits */
  const Breadcrumbs = React.forwardRef(function Breadcrumbs({ separator = "/", children, sx, className, maxItems: _m, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.body1, color: t.palette.text.secondary }), sx], "css");
    const kids = React.Children.toArray(children as never).filter(Boolean);
    return h("nav", { "aria-label": "breadcrumb", ...domProps("nav", rest), className: cx("MuiTypography-root MuiBreadcrumbs-root", s.className, className), ref: mergeRefs(s.ref, ref) }, h("ol", { className: "MuiBreadcrumbs-ol", style: { display: "flex", flexWrap: "wrap", alignItems: "center", padding: 0, margin: 0, listStyle: "none" } }, ...kids.flatMap((k, i) => [i ? h("li", { key: `s${i}`, "aria-hidden": true, className: "MuiBreadcrumbs-separator", style: { display: "flex", userSelect: "none", marginLeft: 8, marginRight: 8 } }, separator) : null, h("li", { key: `i${i}`, className: "MuiBreadcrumbs-li" }, k)]).filter(Boolean)));
  });
  const Pagination = React.forwardRef(function Pagination({ count = 1, page, defaultPage = 1, onChange, color = "standard", shape = "circular", variant: _v, size: _sz, sx, className, ...rest }: P, ref) {
    const t = useTheme();
    const [own, setOwn] = React.useState(defaultPage);
    const cur = page ?? own;
    const c = pal(t, color);
    const go = (e: unknown, n: number) => { if (n < 1 || n > count) return; if (page === undefined) setOwn(n); onChange?.(e, n); };
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ "& ul": { display: "flex", flexWrap: "wrap", alignItems: "center", padding: 0, margin: 0, listStyle: "none", gap: 4 }, "& button": { ...t.typography.body2, borderRadius: shape === "rounded" ? t.shape.borderRadius : 16, textAlign: "center", boxSizing: "border-box", minWidth: 32, height: 32, padding: "0 6px", border: 0, background: "transparent", color: t.palette.text.primary, cursor: "pointer" }, "& button[aria-current=true]": { backgroundColor: c ? c.main : t.palette.action.selected, color: c ? c.contrastText : t.palette.text.primary } }), sx], "css");
    const btn = (label: unknown, n: number, cur2?: boolean) => h("li", { key: `${String(label)}${n}` }, h("button", { type: "button", "aria-current": cur2 || undefined, "aria-label": typeof label === "string" && label.length > 1 ? label : `page ${n}`, onClick: (e: unknown) => go(e, n), className: cx("MuiPaginationItem-root", cur2 ? "Mui-selected" : "") }, label as never));
    return h("nav", { "aria-label": "pagination navigation", ...domProps("nav", rest), className: cx("MuiPagination-root", s.className, className), ref: mergeRefs(s.ref, ref) }, h("ul", null, btn("‹", cur - 1), ...Array.from({ length: count }, (_x, i) => btn(String(i + 1), i + 1, cur === i + 1)), btn("›", cur + 1)));
  });
  const StepCtx = React.createContext<{ active: number; index: number; orientation: string; alt?: boolean }>({ active: 0, index: 0, orientation: "horizontal" });
  const Stepper = React.forwardRef(function Stepper({ activeStep = 0, orientation = "horizontal", alternativeLabel, children, sx, className, connector: _c, ...rest }: P, ref) {
    const t = useTheme();
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "flex", flexDirection: orientation === "vertical" ? "column" : "row", alignItems: alternativeLabel ? "flex-start" : "center" }), sx], "css");
    const kids = React.Children.toArray(children as never).filter(Boolean);
    return h("div", { ...domProps("div", rest), className: cx("MuiStepper-root", s.className, className), ref: mergeRefs(s.ref, ref) }, ...kids.flatMap((k, i) => [i ? h("div", { key: `c${i}`, className: "MuiStepConnector-root", style: { flex: "1 1 auto", borderTop: orientation === "vertical" ? undefined : "1px solid #bdbdbd", borderLeft: orientation === "vertical" ? "1px solid #bdbdbd" : undefined, minHeight: orientation === "vertical" ? 24 : undefined, marginLeft: orientation === "vertical" ? 12 : undefined } }) : null, h(StepCtx.Provider, { key: `s${i}`, value: { active: activeStep, index: i, orientation, alt: alternativeLabel } }, k)]).filter(Boolean));
  });
  const Step = React.forwardRef(function Step({ completed: _c, active: _a, children, className, ...rest }: P, ref) { const st2 = React.useContext(StepCtx); return h("div", { ...domProps("div", rest), className: cx("MuiStep-root", className), style: { paddingLeft: st2.orientation === "vertical" ? 0 : 8, paddingRight: st2.orientation === "vertical" ? 0 : 8, flex: st2.alt ? 1 : undefined, position: "relative" }, ref }, children); });
  const StepLabel = React.forwardRef(function StepLabel({ children, optional, className, error, icon, ...rest }: P, ref) {
    const t = useTheme(); const st2 = React.useContext(StepCtx);
    const state = st2.index < st2.active ? "completed" : st2.index === st2.active ? "active" : "disabled";
    return h("span", { ...domProps("span", rest), className: cx("MuiStepLabel-root", className), style: { display: "flex", alignItems: "center", gap: 8, flexDirection: st2.alt ? "column" : "row" }, ref }, h("span", { className: "MuiStepIcon-root", style: { width: 24, height: 24, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "0.75rem", color: "#fff", backgroundColor: error ? t.palette.error.main : state === "disabled" ? "rgba(0, 0, 0, 0.38)" : t.palette.primary.main } }, icon ?? (state === "completed" ? "✓" : String(st2.index + 1))), h("span", { className: "MuiStepLabel-labelContainer" }, h("span", { className: "MuiStepLabel-label", style: { ...t.typography.body2, fontWeight: state === "active" ? 500 : 400, color: state === "disabled" ? t.palette.text.secondary : t.palette.text.primary } }, children), optional ?? null));
  });
  const ToggleCtx = React.createContext<{ value: unknown; exclusive: boolean; onChange?: (e: unknown, v: unknown) => void; size?: string; color?: string } | null>(null);
  const ToggleButtonGroup = React.forwardRef(function ToggleButtonGroup({ value, exclusive, onChange, size, color, orientation, children, sx, className, ...rest }: P, ref) { const t = useTheme(); const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", borderRadius: t.shape.borderRadius, flexDirection: orientation === "vertical" ? "column" : "row" }), sx], "css"); return h(ToggleCtx.Provider, { value: { value, exclusive: !!exclusive, onChange, size, color } }, h("div", { role: "group", ...domProps("div", rest), className: cx("MuiToggleButtonGroup-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children)); });
  const ToggleButton = React.forwardRef(function ToggleButton({ value, selected, onChange, onClick, size, color, disabled, children, sx, className, fullWidth, ...rest }: P, ref) {
    const t = useTheme(); const g = React.useContext(ToggleCtx);
    const on = selected ?? (g ? (Array.isArray(g.value) ? g.value.includes(value) : g.value === value) : false);
    const c = pal(t, color ?? g?.color);
    const sz = size ?? g?.size;
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ ...t.typography.button, borderRadius: t.shape.borderRadius, padding: sz === "small" ? 7 : sz === "large" ? 15 : 11, border: `1px solid ${t.palette.divider}`, color: on ? (c ? c.main : t.palette.text.primary) : t.palette.action.active, backgroundColor: on ? (c ? alpha(c.main, 0.08) : t.palette.action.selected) : "transparent", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", width: fullWidth ? "100%" : undefined, "&:hover": { backgroundColor: t.palette.action.hover } }), sx], "css");
    return h("button", { type: "button", "aria-pressed": on, disabled, ...domProps("button", rest), className: cx("MuiButtonBase-root MuiToggleButton-root", on ? "Mui-selected" : "", s.className, className), ref: mergeRefs(s.ref, ref), onClick: (e: unknown) => { onClick?.(e, value); onChange?.(e, value); if (g?.onChange) { if (g.exclusive) g.onChange(e, on ? null : value); else { const list = Array.isArray(g.value) ? g.value : []; g.onChange(e, on ? list.filter((x: unknown) => x !== value) : [...list, value]); } } } }, children);
  });
  const ButtonGroup = React.forwardRef(function ButtonGroup({ variant = "outlined", color, size, orientation, disabled, fullWidth, children, sx, className, disableElevation, ...rest }: P, ref) { const t = useTheme(); const s = styleClass({ f: "mui", theme: t }, [rawPx({ display: "inline-flex", borderRadius: t.shape.borderRadius, flexDirection: orientation === "vertical" ? "column" : "row", width: fullWidth ? "100%" : undefined, boxShadow: variant === "contained" && !disableElevation ? t.shadows[2] : "none", "& > *:not(:last-of-type)": orientation === "vertical" ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : { borderTopRightRadius: 0, borderBottomRightRadius: 0 }, "& > *:not(:first-of-type)": orientation === "vertical" ? { borderTopLeftRadius: 0, borderTopRightRadius: 0, marginTop: -1 } : { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, marginLeft: -1 } }), sx], "css"); return h("div", { role: "group", ...domProps("div", rest), className: cx("MuiButtonGroup-root", s.className, className), ref: mergeRefs(s.ref, ref) }, React.Children.map(children as never, (c: unknown) => (React.isValidElement(c) ? React.cloneElement(c as never, { variant: (c as { props: P }).props.variant ?? variant, color: (c as { props: P }).props.color ?? color, size: (c as { props: P }).props.size ?? size, disabled: (c as { props: P }).props.disabled ?? disabled, disableElevation: true, fullWidth }) : c))); });
  const Autocomplete = React.forwardRef(function Autocomplete({ options = [], renderInput, getOptionLabel, value, defaultValue, onChange, onInputChange, freeSolo: _f, multiple: _m, sx, className, id, ...rest }: P, ref) {
    const t = useTheme();
    const listId = React.useMemo(() => `ac-${Math.random().toString(36).slice(2, 8)}`, []);
    const label = (o: unknown) => (getOptionLabel ? getOptionLabel(o) : typeof o === "string" ? o : (o as P)?.label ?? String(o));
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ width: rest.fullWidth ? "100%" : undefined }), sx], "css");
    const params = { id, fullWidth: true, InputProps: {}, inputProps: { list: listId, defaultValue: value !== undefined && value !== null ? label(value) : defaultValue ? label(defaultValue) : undefined, onChange: (e: { target: { value: string } }) => { onInputChange?.(e, e.target.value); const hit = (options as unknown[]).find((o) => label(o) === e.target.value); if (hit !== undefined) onChange?.(e, hit); } } };
    return h("div", { className: cx("MuiAutocomplete-root", s.className, className), ref: mergeRefs(s.ref, ref) }, renderInput ? renderInput(params) : h("input", params.inputProps), h("datalist", { id: listId }, (options as unknown[]).map((o, i) => h("option", { key: i, value: label(o) }))));
  });
  /* --- styling api */
  const SvgIcon = React.forwardRef(function SvgIcon({ children, viewBox = "0 0 24 24", fontSize = "medium", color = "inherit", htmlColor, titleAccess, sx, className, component, ...rest }: P, ref) {
    const t = useTheme();
    const fs: Record<string, string> = { small: "1.25rem", medium: "1.5rem", large: "2.1875rem", inherit: "inherit" };
    const s = styleClass({ f: "mui", theme: t }, [rawPx({ userSelect: "none", width: "1em", height: "1em", display: "inline-block", flexShrink: 0, fontSize: fs[fontSize] ?? fontSize, color: htmlColor ?? (color === "inherit" ? undefined : pal(t, color)?.main ?? colorOf({ f: "mui", theme: t }, color === "action" ? "action.active" : color)), fill: "currentColor" }), sx], "css");
    return h(component ?? "svg", { focusable: "false", "aria-hidden": titleAccess ? undefined : true, viewBox, ...domProps("svg", rest), className: cx("MuiSvgIcon-root", s.className, className), ref: mergeRefs(s.ref, ref) }, children, titleAccess ? h("title", null, titleAccess) : null);
  });
  const lucide = iconKit(React, muiIconName, "react-icons") as P;
  const iconCache = new Map<string, unknown>();
  const muiIcon = (name: string) => {
    let c = iconCache.get(name);
    if (!c) {
      const L = lucide[name];
      c = React.forwardRef(function MuiIcon({ fontSize = "medium", color, sx, className, htmlColor, titleAccess, ...rest }: P, ref) {
        const t = useTheme();
        const fs: Record<string, string> = { small: "1.25rem", medium: "1.5rem", large: "2.1875rem", inherit: "inherit" };
        const s = styleClass({ f: "mui", theme: t }, [rawPx({ userSelect: "none", width: "1em", height: "1em", display: "inline-block", flexShrink: 0, fontSize: fs[fontSize] ?? fontSize, color: htmlColor ?? (color && color !== "inherit" ? pal(t, color)?.main ?? colorOf({ f: "mui", theme: t }, color === "action" ? "action.active" : color) : undefined) }), sx], "css");
        return h(L, { ...rest, title: titleAccess, size: "1em", className: cx("MuiSvgIcon-root", `MuiSvgIcon-fontSize${String(fontSize).replace(/^./, (x: string) => x.toUpperCase())}`, s.className, className), ref: mergeRefs(s.ref, ref), "data-testid": `${name}Icon` });
      });
      (c as P).muiName = "SvgIcon";
      iconCache.set(name, c);
    }
    return c;
  };
  const styled = (target: unknown, options: P = {}) => (...styles: unknown[]) => {
    const forward = options.shouldForwardProp as ((p: string) => boolean) | undefined;
    const label = options.name ? `${options.name}-${options.slot ?? "root"}` : "";
    const C = React.forwardRef(function MuiStyled(raw: P, ref) {
      const t = useTheme();
      const { sx, as, className, ...props } = raw;
      const args = { ...props, theme: t, ownerState: props.ownerState ?? props };
      let objs: unknown[];
      if (Array.isArray(styles[0]) && (styles[0] as unknown as { raw?: unknown }).raw) {
        const strs = styles[0] as string[]; let text = "";
        strs.forEach((part, i) => { text += part; if (i + 1 < styles.length) { const x = styles[i + 1]; text += typeof x === "function" ? String((x as (a: P) => unknown)(args) ?? "") : String(x ?? ""); } });
        const cls = `mst-${hash(text)}`;
        const css = scopeCss(cls, text);
        STYLED_SHEET.set(cls, css);
        objs = [];
        const tag = as ?? target;
        const pass: P = {};
        for (const [k, v] of Object.entries(props)) { if (k === "ownerState" || k.startsWith("$") || (forward && !forward(k))) continue; if (typeof tag !== "string" || DOM_PROP.test(k) || /^(data-|aria-)/.test(k)) pass[k] = v; }
        const s2 = styleClass({ f: "mui", theme: t }, [sx], "css");
        return h(tag as never, { ...pass, className: cx(label, cls, s2.className, className), ref: mergeRefs((el: Element | null) => { if (el) inject(el.ownerDocument, cls, css); }, s2.ref, ref) });
      }
      objs = styles.map((x) => (typeof x === "function" ? (x as (a: P) => unknown)(args) : x));
      const s = styleClass({ f: "mui", theme: t }, [...objs.map((o) => rawPx(o)), sx], "css");
      const tag = as ?? target;
      const pass: P = {};
      for (const [k, v] of Object.entries(props)) { if (k === "ownerState" || k.startsWith("$") || (forward && !forward(k))) continue; if (typeof tag !== "string" || DOM_PROP.test(k) || /^(data-|aria-)/.test(k)) pass[k] = v; }
      if (typeof tag !== "string" && sx === undefined) delete pass.theme;
      return h(tag as never, { ...pass, className: cx(label, s.className, className), ref: mergeRefs(s.ref, ref) });
    });
    return Object.assign(C, { displayName: `Styled(${typeof target === "string" ? target : (target as { displayName?: string; name?: string })?.displayName ?? "Component"})` });
  };
  const styledProxy = new Proxy(styled as unknown as P, { get: (tgt, k) => (typeof k === "string" && /^[a-z]/.test(k) && !(k in tgt) ? styled(k) : (tgt as P)[k as string]) });
  function ThemeProvider({ theme, children }: P) { const outer = React.useContext(ThemeCtx) ?? st.theme; const tt = typeof theme === "function" ? theme(outer) : theme?.palette?.primary?.main && typeof theme.spacing === "function" ? theme : createMuiTheme(theme ?? {}); st.theme = tt; return h(ThemeCtx.Provider, { value: tt }, children); }
  function CssBaseline({ children }: P) { const t = useTheme(); return h(React.Fragment, null, h("style", { "data-wren-styled": "mui-baseline" }, `html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;box-sizing:border-box;-webkit-text-size-adjust:100%}*,*::before,*::after{box-sizing:inherit}strong,b{font-weight:700}body{margin:0;color:${t.palette.text.primary};font-family:${t.typography.fontFamily};font-weight:400;font-size:1rem;line-height:1.5;letter-spacing:0.00938em;background-color:${t.palette.background.default}}`), children); }
  function GlobalStyles({ styles }: P) { const t = useTheme(); const r = React.useCallback((el: Element | null) => { if (el) globalCss({ f: "mui", theme: t }, typeof styles === "function" ? styles(t) : styles, `mui-global-${hash(JSON.stringify(styles ?? ""))}`, el.ownerDocument); }, [styles, t]); return h("span", { ref: r, hidden: true, "data-wren-global": "" }); }
  const useMediaQuery = (q: string | ((t: P) => string)) => { const t = useTheme(); const query = (typeof q === "function" ? q(t) : q).replace(/^@media\s*/, ""); const win = typeof window !== "undefined" ? window : null; const [m, set] = React.useState(() => !!win?.matchMedia?.(query).matches); React.useEffect(() => { const mq = win?.matchMedia?.(query); if (!mq) return; const f = () => set(mq.matches); f(); mq.addEventListener?.("change", f); return () => mq.removeEventListener?.("change", f); }, [query]); return m; }; // eslint-disable-line
  const keyframes = (strings: TemplateStringsArray, ...exprs: unknown[]) => { const body = strings.reduce((a, s2, i) => a + s2 + (i < exprs.length ? String(exprs[i]) : ""), ""); const name = `mk-${hash(body)}`; STYLED_SHEET.set(name, `@keyframes ${name}{${body}}`); if (lastDoc) inject(lastDoc, name, `@keyframes ${name}{${body}}`); else if (typeof document !== "undefined") inject(document, name, `@keyframes ${name}{${body}}`); return name; };
  const Pass = function Pass({ children }: P) { return h(React.Fragment, null, children); };
  const material: P = {
    Box, Container, Stack, Grid, Grid2: Grid, Typography, Button, IconButton, Fab, Paper, Card, CardContent, CardActions, CardActionArea, CardMedia, CardHeader, Divider, AppBar, Toolbar, Link, Chip, Avatar, AvatarGroup, Badge,
    List, ListItem, ListItemButton, ListItemText, ListItemIcon, ListItemAvatar, ListSubheader, TextField, InputBase, OutlinedInput, FilledInput, Input, InputAdornment, Select, NativeSelect: Select, MenuItem, FormControl, InputLabel, FormLabel, FormHelperText, FormGroup, FormControlLabel,
    Checkbox, Radio, RadioGroup, Switch, Slider, Rating, Alert, AlertTitle, CircularProgress, LinearProgress, Skeleton, Backdrop, Modal, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions, Drawer, SwipeableDrawer: Drawer, Snackbar, Tooltip, Popover, Menu, MenuList,
    Accordion, AccordionSummary, AccordionDetails, AccordionActions, Collapse, Fade: transition("Fade"), Grow: transition("Grow"), Slide: transition("Slide"), Zoom: transition("Zoom"), Tabs, Tab, Table, TableHead, TableBody, TableFooter, TableRow, TableCell, TableContainer, TablePagination: () => null,
    Breadcrumbs, Pagination, Stepper, Step, StepLabel, StepContent: Pass, ToggleButton, ToggleButtonGroup, ButtonGroup, Autocomplete, SvgIcon, Icon: SvgIcon, CssBaseline, ScopedCssBaseline: CssBaseline, GlobalStyles, Portal: Pass, ClickAwayListener: Pass, NoSsr: Pass, Unstable_TrapFocus: Pass, ButtonBase: make("ButtonBase", { tag: "button", defaults: { type: "button" }, base: () => ({ display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative", boxSizing: "border-box", backgroundColor: "transparent", outline: 0, border: 0, margin: 0, borderRadius: 0, padding: 0, cursor: "pointer", userSelect: "none", verticalAlign: "middle", textDecoration: "none", color: "inherit" }) }),
    ThemeProvider, StyledEngineProvider: Pass, createTheme: createMuiTheme, extendTheme: createMuiTheme, responsiveFontSizes: (t: P) => t, useTheme, styled: styledProxy, alpha, darken: (c: string, k: number) => shade(c, -k), lighten: (c: string, k: number) => shade(c, k), useMediaQuery, keyframes, css: (x: unknown) => x,
    useColorScheme: () => ({ mode: "light", setMode: () => {}, systemMode: "light" }), colors: { red: { 500: "#f44336" }, blue: { 500: "#2196f3" }, green: { 500: "#4caf50" }, grey: createMuiTheme().palette.grey },
  };
  return { material, muiIcon };
}
/** MUI icon names (Search, DeleteOutlined, AccountCircleRounded…) → Wren's Lucide set. */
export function muiIconName(name: string): string | null {
  const base = name.replace(/Icon$/, "").replace(/(Outlined|Rounded|TwoTone|Sharp)$/, "");
  const alias: Record<string, string> = { Delete: "trash-2", DeleteForever: "trash-2", AccountCircle: "circle-user", Close: "x", Clear: "x", Add: "plus", AddCircle: "circle-plus", Remove: "minus", ExpandMore: "chevron-down", ExpandLess: "chevron-up", Favorite: "heart", FavoriteBorder: "heart", Star: "star", StarBorder: "star", Home: "house", Email: "mail", Mail: "mail", Notifications: "bell", Edit: "pencil", ArrowForward: "arrow-right", ArrowBack: "arrow-left", ArrowForwardIos: "chevron-right", ArrowBackIos: "chevron-left", ArrowDropDown: "chevron-down", ArrowUpward: "arrow-up", ArrowDownward: "arrow-down", Check: "check", CheckCircle: "circle-check", Info: "info", Warning: "triangle-alert", Error: "circle-alert", MoreVert: "ellipsis-vertical", MoreHoriz: "ellipsis", Person: "user", People: "users", Group: "users", Logout: "log-out", Login: "log-in", Visibility: "eye", VisibilityOff: "eye-off", Share: "share-2", Download: "download", Upload: "upload", CloudUpload: "cloud-upload", Lock: "lock", LockOpen: "lock-open", Phone: "phone", LocationOn: "map-pin", Place: "map-pin", CalendarToday: "calendar", CalendarMonth: "calendar", Event: "calendar", AccessTime: "clock", Schedule: "clock", Dashboard: "layout-dashboard", Language: "globe", Public: "globe", DarkMode: "moon", LightMode: "sun", Brightness4: "moon", Brightness7: "sun", Settings: "settings", Search: "search", Menu: "menu", ShoppingCart: "shopping-cart", ShoppingBag: "shopping-bag", Send: "send", Chat: "message-circle", Message: "message-square", Help: "circle-help", HelpOutline: "circle-help", ContentCopy: "copy", Refresh: "refresh-cw", FilterList: "list-filter", Sort: "arrow-up-down", Image: "image", PhotoCamera: "camera", Bookmark: "bookmark", BookmarkBorder: "bookmark", ThumbUp: "thumbs-up", Launch: "external-link", OpenInNew: "external-link", Link: "link", AttachFile: "paperclip", Folder: "folder", Description: "file-text", InsertDriveFile: "file", Work: "briefcase", School: "graduation-cap", GitHub: "github", Twitter: "twitter", Facebook: "facebook", Instagram: "instagram", LinkedIn: "linkedin", YouTube: "youtube", Inbox: "inbox", Drafts: "mail-open", Code: "code", BarChart: "bar-chart-3", ShowChart: "line-chart", PieChart: "pie-chart", TrendingUp: "trending-up", AttachMoney: "dollar-sign", CreditCard: "credit-card", Store: "store", LocalShipping: "truck", ChevronLeft: "chevron-left", ChevronRight: "chevron-right", KeyboardArrowDown: "chevron-down", KeyboardArrowUp: "chevron-up", KeyboardArrowRight: "chevron-right", KeyboardArrowLeft: "chevron-left", Save: "save", Print: "printer", PlayArrow: "play", Pause: "pause", Stop: "square", VolumeUp: "volume-2", Mic: "mic", Videocam: "video", Wifi: "wifi", Bolt: "zap", Inventory: "package", Category: "shapes", Tag: "tag", LocalOffer: "tag" };
  return (alias[base] && alias[base]) || lucideName(base) || reactIconName(base);
}

/* ================================================================ Chakra */
function chakraKit(React: R) {
  const h = React.createElement;
  const st: { theme: P } = { theme: createChakraTheme() };
  const e = (): Eng => ({ f: "chakra", theme: st.theme });
  const C = (n: string) => `chakra-${n}`;
  type Base = (p: P) => unknown;
  /** A Chakra component: its own styles from props, then style props, then sx / __css. */
  const make = (name: string, tag: string, base: Base = () => null, consume: string[] = [], cls = "", render?: (p: P, kids: unknown) => unknown) => {
    const Comp = React.forwardRef(function Chakra(raw: P, ref) {
      const { as, sx, __css, css: cssProp, className, children, asChild, ...rest0 } = raw;
      const own = base(raw);
      for (const k of consume) delete rest0[k];
      for (const k of ["colorScheme", "colorPalette", "variant", "size", "isDisabled", "isLoading", "isInvalid", "isRequired", "isReadOnly", "isActive", "isFullWidth", "isTruncated", "orientation", "spacing", "loadingText", "spinner", "spinnerPlacement", "iconSpacing", "centerContent", "isExternal", "isAttached", "isRound", "fallbackSrc", "fallback", "htmlWidth", "htmlHeight", "ignoreFallback", "loading", "colorMode"]) if (k in rest0 && !(DOM_PROP.test(k) && typeof (as ?? tag) === "string" && /^(loading|width|height|wrap)$/.test(k))) delete rest0[k];
      const [sys, rest] = splitStyle(rest0);
      const s = styleClass(e(), [__css, own, sys, cssProp, sx], "css");
      const T = as ?? tag;
      const kids = render ? render(raw, children) : children;
      if (asChild && React.isValidElement(children)) return React.cloneElement(children as never, { className: cx(C(name), s.className, className, (children as { props: P }).props.className), ref: mergeRefs(s.ref, ref) });
      return h(T as never, { ...domProps(T, rest), className: cx(cls || C(name), s.className, className), ref: mergeRefs(s.ref, ref) }, kids as never);
    });
    return Object.assign(Comp, { displayName: name });
  };
  const scheme = (p: P) => p.colorScheme ?? p.colorPalette ?? "gray";
  const col = (sch: string, n: number) => colorOf(e(), `${sch}.${n}`);
  const Box = make("box", "div");
  const Flex = make("flex", "div", (p) => ({ display: "flex", flexDirection: p.direction, alignItems: p.align, justifyContent: p.justify, flexWrap: p.wrap, flexBasis: p.basis, flexGrow: p.grow, flexShrink: p.shrink }), ["direction", "align", "justify", "wrap", "basis", "grow", "shrink"]);
  const stack = (dir: string | null, centerAlign = false) => React.forwardRef(function Stack({ direction, spacing, gap, divider, align, justify, wrap, children, shouldWrapChildren, ...rest }: P, ref) {
    const d = direction ?? dir ?? "column";
    const g = gap ?? spacing ?? "0.5rem";
    const kids = React.Children.toArray(children as never).filter(Boolean);
    const out = divider ? kids.flatMap((k, i) => (i ? [React.cloneElement(divider as never, { key: `d${i}`, ...(d === "row" ? { orientation: "vertical", borderLeftWidth: "1px", height: "auto", alignSelf: "stretch", width: "auto" } : {}) }), k] : [k])) : shouldWrapChildren ? kids.map((k, i) => h("div", { key: i, style: { display: "inline-block", flex: "0 0 auto" } }, k)) : kids;
    return h(Box, { ref, __css: { display: "flex", flexDirection: d, alignItems: align ?? (centerAlign ? "center" : undefined), justifyContent: justify, flexWrap: wrap, gap: g }, ...rest, className: cx("chakra-stack", rest.className) }, ...(out as never[]));
  });
  const Stack = stack(null), HStack = stack("row", true), VStack = stack("column", true);
  const Center = make("center", "div", () => ({ display: "flex", alignItems: "center", justifyContent: "center" }));
  const Square = make("square", "div", (p) => ({ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: p.size, height: p.size }), ["size"]);
  const Circle = make("circle", "div", (p) => ({ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: p.size, height: p.size, borderRadius: "9999px" }), ["size"]);
  const Spacer = make("spacer", "div", () => ({ flex: 1, justifySelf: "stretch", alignSelf: "stretch" }));
  const Container = make("container", "div", (p) => ({ width: "100%", marginInlineStart: "auto", marginInlineEnd: "auto", maxWidth: "60ch", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", ...(p.centerContent ? { display: "flex", flexDirection: "column", alignItems: "center" } : {}) }));
  const SimpleGrid = make("simple-grid", "div", (p) => { const tpl = (n: unknown) => (n === undefined || n === null ? undefined : `repeat(${n}, minmax(0, 1fr))`); const cols = p.minChildWidth ? (Array.isArray(p.minChildWidth) ? p.minChildWidth.map((w: unknown) => `repeat(auto-fit, minmax(${scale(e(), "width", w)}, 1fr))`) : `repeat(auto-fit, minmax(${scale(e(), "width", p.minChildWidth)}, 1fr))`) : Array.isArray(p.columns) ? p.columns.map(tpl) : p.columns && typeof p.columns === "object" ? Object.fromEntries(Object.entries(p.columns).map(([k, v]) => [k, tpl(v)])) : tpl(p.columns); return { display: "grid", gridTemplateColumns: cols, gap: p.spacing ?? p.gap, rowGap: p.spacingY, columnGap: p.spacingX }; }, ["columns", "minChildWidth", "spacingX", "spacingY"]);
  const Grid = make("grid", "div", (p) => ({ display: "grid", gridTemplateColumns: p.templateColumns, gridTemplateRows: p.templateRows, gridTemplateAreas: p.templateAreas, gridAutoFlow: p.autoFlow, gridAutoRows: p.autoRows, gridAutoColumns: p.autoColumns, gridColumn: p.column, gridRow: p.row }), ["autoRows", "autoColumns", "column", "row"]);
  const span = (v: unknown) => (v === undefined || v === null ? undefined : v === "auto" ? "auto" : `span ${v} / span ${v}`);
  const GridItem = make("grid-item", "div", (p) => ({ gridColumn: Array.isArray(p.colSpan) ? p.colSpan.map(span) : p.colSpan && typeof p.colSpan === "object" ? Object.fromEntries(Object.entries(p.colSpan).map(([k, v]) => [k, span(v)])) : span(p.colSpan), gridRow: span(p.rowSpan), gridColumnStart: p.colStart, gridColumnEnd: p.colEnd, gridRowStart: p.rowStart, gridRowEnd: p.rowEnd }), ["colSpan", "rowSpan", "colStart", "colEnd", "rowStart", "rowEnd"]);
  const Wrap = React.forwardRef(function Wrap({ spacing = "0.5rem", align, justify, children, ...rest }: P, ref) { return h(Box, { ref, __css: { display: "flex", flexWrap: "wrap", gap: spacing, alignItems: align, justifyContent: justify, listStyleType: "none", padding: 0, margin: 0 }, as: "ul", ...rest, className: cx("chakra-wrap", rest.className) }, React.Children.map(children as never, (c: unknown) => c)); });
  const WrapItem = make("wrap__listitem", "li", () => ({ display: "flex", alignItems: "flex-start" }));
  const HEAD: Record<string, [string, string?]> = { "4xl": ["6xl", "7xl"], "3xl": ["5xl", "6xl"], "2xl": ["4xl", "5xl"], xl: ["3xl", "4xl"], lg: ["2xl", "3xl"], md: ["xl"], sm: ["md"], xs: ["sm"] };
  const Heading = make("heading", "h2", (p) => { const [a, b] = HEAD[p.size ?? "xl"] ?? [p.size]; return { fontFamily: "heading", fontWeight: "bold", lineHeight: ["4xl", "3xl", "2xl"].includes(p.size ?? "xl") ? 1.2 : 1.33, fontSize: b ? [a, null, b] : a, ...(p.noOfLines ? {} : {}) }; }, ["size"]);
  const Text = make("text", "p", (p) => ({ fontSize: p.size, ...(p.isTruncated ? { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}) }), ["size"]);
  const Link = make("link", "a", (p) => ({ transition: "all 0.15s ease-out", cursor: "pointer", textDecoration: "none", outline: "none", color: p.colorPalette ? col(p.colorPalette, 600) : "inherit", "&:hover": { textDecoration: "underline" } }), ["isExternal"]);
  const LinkWrap = React.forwardRef(function LinkW({ isExternal, ...p }: P, ref) { return h(Link, { ref, ...(isExternal ? { target: "_blank", rel: "noopener" } : {}), ...p }); });
  const btnSize: Record<string, P> = { xs: { height: "1.5rem", minWidth: "1.5rem", fontSize: "xs", paddingInlineStart: "0.5rem", paddingInlineEnd: "0.5rem" }, sm: { height: "2rem", minWidth: "2rem", fontSize: "sm", paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem" }, md: { height: "2.5rem", minWidth: "2.5rem", fontSize: "md", paddingInlineStart: "1rem", paddingInlineEnd: "1rem" }, lg: { height: "3rem", minWidth: "3rem", fontSize: "lg", paddingInlineStart: "1.5rem", paddingInlineEnd: "1.5rem" } };
  const btnStyle = (p: P): P => {
    const sch = scheme(p), v = p.variant ?? "solid", gray = sch === "gray";
    const disabled = p.isDisabled || p.disabled;
    const look: P = v === "solid" ? { bg: gray ? "gray.100" : `${sch}.500`, color: gray ? "gray.800" : "white", "&:hover": disabled ? {} : { bg: gray ? "gray.200" : `${sch}.600` }, "&:active": { bg: gray ? "gray.300" : `${sch}.700` } }
      : v === "outline" ? { border: "1px solid", borderColor: gray ? "gray.200" : "currentColor", color: gray ? "inherit" : `${sch}.600`, bg: "transparent", "&:hover": { bg: gray ? "gray.100" : `${sch}.50` } }
      : v === "ghost" ? { color: gray ? "inherit" : `${sch}.600`, bg: "transparent", "&:hover": { bg: gray ? "gray.100" : `${sch}.50` } }
      : v === "link" ? { padding: 0, height: "auto", lineHeight: "normal", verticalAlign: "baseline", color: `${sch}.500`, "&:hover": { textDecoration: "underline" } }
      : v === "subtle" || v === "surface" ? { bg: `${sch}.100`, color: `${sch}.700` } : {};
    return { display: "inline-flex", appearance: "none", alignItems: "center", justifyContent: "center", userSelect: "none", position: "relative", whiteSpace: "nowrap", verticalAlign: "middle", outline: "none", lineHeight: 1.2, borderRadius: "md", fontWeight: "semibold", transitionProperty: "background-color, border-color, color, fill, stroke, opacity, box-shadow, transform", transitionDuration: "200ms", cursor: "pointer", border: 0, gap: "0.5rem", ...(btnSize[p.size ?? "md"] ?? btnSize.md), ...look, ...(v === "link" ? { padding: 0, height: "auto" } : {}), ...(p.isFullWidth ? { width: "100%" } : {}), ...(disabled ? { opacity: 0.4, cursor: "not-allowed", boxShadow: "none" } : {}) };
  };
  const Spinner = make("spinner", "div", (p) => { const s = ({ xs: "0.75rem", sm: "1rem", md: "1.5rem", lg: "2rem", xl: "3rem" } as P)[p.size ?? "md"]; return { display: "inline-block", borderColor: "currentColor", borderStyle: "solid", borderRadius: "99999px", borderWidth: p.thickness ?? "2px", borderBottomColor: p.emptyColor ?? "transparent", borderInlineStartColor: p.emptyColor ?? "transparent", animation: `chakra-spin ${p.speed ?? "0.45s"} linear infinite`, width: s, height: s, color: p.color }; }, ["thickness", "speed", "emptyColor", "label"], "", () => h("span", { style: { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0,0,0,0)" } }, "Loading..."));
  const Button = React.forwardRef(function Button(raw: P, ref) {
    const { leftIcon, rightIcon, isLoading, loading, loadingText, isDisabled, disabled, children, type = "button", spinner, ...rest } = raw;
    const busy = isLoading || loading;
    return h(Box, { as: "button", type, ref, disabled: isDisabled || disabled || busy, "data-loading": busy ? "" : undefined, className: cx("chakra-button", raw.className), __css: btnStyle(raw), ...rest, colorScheme: undefined, colorPalette: undefined, variant: undefined, size: undefined, isFullWidth: undefined, iconSpacing: undefined },
      busy ? (spinner ?? h(Spinner, { size: "sm", width: "1em", height: "1em" })) : leftIcon ? h("span", { className: "chakra-button__icon", style: { display: "inline-flex", alignSelf: "center", flexShrink: 0 } }, leftIcon) : null,
      busy && loadingText ? loadingText : busy ? h("span", { style: { opacity: 0 } }, children) : children,
      !busy && rightIcon ? h("span", { className: "chakra-button__icon", style: { display: "inline-flex", alignSelf: "center", flexShrink: 0 } }, rightIcon) : null);
  });
  const IconButton = React.forwardRef(function IconButton({ icon, children, isRound, ...rest }: P, ref) { return h(Button, { ref, padding: 0, borderRadius: isRound ? "full" : undefined, ...rest }, icon ?? children); });
  const ButtonGroup = make("button__group", "div", (p) => ({ display: "inline-flex", gap: p.isAttached ? 0 : p.spacing ?? "0.5rem" }), [], "chakra-button__group");
  const FieldCtx = React.createContext<P>({});
  const inputSize: Record<string, P> = { xs: { fontSize: "xs", paddingInlineStart: "0.5rem", paddingInlineEnd: "0.5rem", height: "1.5rem", borderRadius: "sm" }, sm: { fontSize: "sm", paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem", height: "2rem", borderRadius: "sm" }, md: { fontSize: "md", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", height: "2.5rem", borderRadius: "md" }, lg: { fontSize: "lg", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", height: "3rem", borderRadius: "md" } };
  const fieldStyle = (p: P, invalid: boolean): P => { const v = p.variant ?? "outline"; return { width: "100%", minWidth: 0, outline: 0, position: "relative", appearance: "none", transitionProperty: "border-color, box-shadow", transitionDuration: "200ms", font: "inherit", ...(inputSize[p.size ?? "md"] ?? inputSize.md), ...(v === "outline" ? { border: "1px solid", borderColor: invalid ? "red.500" : "inherit", bg: "inherit", "&:hover": { borderColor: invalid ? "red.500" : "gray.300" }, "&:focus-visible, &:focus": { zIndex: 1, borderColor: p.focusBorderColor ?? "blue.500", boxShadow: `0 0 0 1px ${colorOf(e(), p.focusBorderColor ?? "blue.500")}` } } : v === "filled" ? { border: "2px solid", borderColor: "transparent", bg: "gray.100", "&:hover": { bg: "gray.200" }, "&:focus": { bg: "transparent", borderColor: "blue.500" } } : v === "flushed" ? { borderBottom: "1px solid", borderColor: "inherit", borderRadius: 0, paddingInlineStart: 0, paddingInlineEnd: 0, bg: "transparent" } : { bg: "transparent", paddingInlineStart: 0, paddingInlineEnd: 0, height: "auto" }), "&::placeholder": { color: "gray.500" } }; };
  const field = (tag: string, name: string, extra: (p: P) => P = () => ({})) => React.forwardRef(function Field(raw: P, ref) {
    const fc = React.useContext(FieldCtx);
    const { isInvalid, isRequired, isDisabled, isReadOnly, focusBorderColor: _f, errorBorderColor: _eb, htmlSize: _hs, children, placeholder, ...rest } = raw;
    const inv = isInvalid ?? fc.isInvalid ?? false;
    const opts = tag === "select" ? [placeholder ? h("option", { key: "_p", value: "" }, placeholder) : null, children] : children;
    return h(Box, { as: tag, ref, id: rest.id ?? fc.id, placeholder: tag === "select" ? undefined : placeholder, required: isRequired ?? fc.isRequired, disabled: isDisabled ?? fc.isDisabled, readOnly: isReadOnly, "aria-invalid": inv || undefined, className: cx(`chakra-${name}`, raw.className), __css: { ...fieldStyle(raw, inv), ...extra(raw) }, ...rest }, opts);
  });
  const Input = field("input", "input");
  const Textarea = field("textarea", "textarea", () => ({ height: "auto", minHeight: "5rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", lineHeight: "short", verticalAlign: "top" }));
  const SelectField = field("select", "select", () => ({ paddingInlineEnd: "2rem", cursor: "pointer", backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='currentColor' d='M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z'/%3E%3C/svg%3E")`, backgroundRepeat: "no-repeat", backgroundPosition: "right 0.5rem center", backgroundSize: "1.25rem" }));
  const InputGroup = make("input__group", "div", () => ({ width: "100%", display: "flex", position: "relative", isolation: "isolate" }));
  const element = (side: string) => make(`input__${side}-element`, "div", () => ({ display: "flex", alignItems: "center", justifyContent: "center", position: "absolute", top: 0, zIndex: 2, [side === "left" ? "insetStart" : "insetEnd"]: 0, [side === "left" ? "left" : "right"]: 0, width: "2.5rem", height: "2.5rem" }));
  const addon = (side: string) => make(`input__${side}-addon`, "div", () => ({ display: "flex", alignItems: "center", whiteSpace: "nowrap", flex: "0 0 auto", width: "auto", fontSize: "md", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", height: "2.5rem", border: "1px solid", borderColor: "inherit", bg: "gray.100", [side === "left" ? "borderStartRadius" : "borderEndRadius"]: "md" }));
  const toggleField = (kind: "checkbox" | "radio" | "switch") => React.forwardRef(function Toggle(raw: P, ref) {
    const { isChecked, defaultChecked, onChange, isDisabled, isInvalid: _ii, isRequired, isReadOnly: _r, children, value, name, colorScheme, colorPalette, size, spacing = "0.5rem", isIndeterminate: _ind, inputProps, id, className, ...rest } = raw;
    const sch = colorScheme ?? colorPalette ?? "blue";
    const group = React.useContext(kind === "checkbox" ? CheckGroupCtx : RadioGroupCtx);
    const [own, setOwn] = React.useState(!!defaultChecked);
    const on = group ? (kind === "radio" ? String(group.value) === String(value) : (group.value ?? []).includes(value)) : isChecked ?? own;
    const change = (ev: { target: { checked: boolean } }) => { if (isChecked === undefined && !group) setOwn(ev.target.checked); if (group) group.onToggle(value, ev.target.checked); onChange?.(ev); };
    const sw = kind === "switch";
    const dims = ({ sm: ["1.375rem", "0.75rem"], md: ["1.875rem", "1rem"], lg: ["2.875rem", "1.5rem"] } as Record<string, string[]>)[size ?? "md"] ?? ["1.875rem", "1rem"];
    const s = styleClass(e(), [{ display: "inline-flex", alignItems: "center", verticalAlign: "top", cursor: isDisabled ? "not-allowed" : "pointer", position: "relative", gap: spacing, opacity: isDisabled ? 0.4 : undefined }, splitStyle(rest)[0]], "css");
    const input = h("input", { type: kind === "radio" ? "radio" : "checkbox", role: sw ? "switch" : undefined, id, name: name ?? group?.name, value, checked: on, disabled: isDisabled, required: isRequired, onChange: change, ref, ...inputProps, className: `chakra-${kind}__input`, style: sw ? { position: "absolute", inset: 0, opacity: 0, margin: 0, cursor: "inherit" } : { width: size === "lg" ? "1.25rem" : size === "sm" ? "0.75rem" : "1rem", height: size === "lg" ? "1.25rem" : size === "sm" ? "0.75rem" : "1rem", margin: 0, accentColor: col(sch, 500), cursor: "inherit" } });
    return h("label", { ...domProps("label", splitStyle(rest)[1]), className: cx(`chakra-${kind}`, s.className, className), ref: s.ref, "data-checked": on ? "" : undefined },
      input,
      sw ? h("span", { className: "chakra-switch__track", "data-checked": on ? "" : undefined, style: { display: "inline-flex", flexShrink: 0, justifyContent: "flex-start", boxSizing: "content-box", cursor: "inherit", borderRadius: 9999, padding: 2, width: dims[0], height: dims[1], background: on ? col(sch, 500) : colorOf(e(), "gray.300"), transition: "background 150ms" } }, h("span", { className: "chakra-switch__thumb", style: { background: "white", transition: "transform 200ms", borderRadius: "inherit", width: dims[1], height: dims[1], transform: on ? `translateX(calc(${dims[0]} - ${dims[1]}))` : "translateX(0)" } })) : null,
      children !== undefined ? h("span", { className: `chakra-${kind}__label`, style: { userSelect: "none" } }, children) : null);
  });
  const CheckGroupCtx = React.createContext<P | null>(null);
  const RadioGroupCtx = React.createContext<P | null>(null);
  const Checkbox = toggleField("checkbox"), Radio = toggleField("radio"), Switch = toggleField("switch");
  const CheckboxGroup = function CheckboxGroup({ value, defaultValue = [], onChange, children }: P) { const [own, setOwn] = React.useState<unknown[]>(defaultValue); const v = value ?? own; return h(CheckGroupCtx.Provider, { value: { value: v, onToggle: (x: unknown, on: boolean) => { const next = on ? [...v, x] : v.filter((y: unknown) => y !== x); if (value === undefined) setOwn(next); onChange?.(next); } } }, children); };
  const RadioGroup = React.forwardRef(function RadioGroup({ value, defaultValue, onChange, name, children, ...rest }: P, ref) { const [own, setOwn] = React.useState(defaultValue); const v = value ?? own; return h(RadioGroupCtx.Provider, { value: { value: v, name, onToggle: (x: unknown) => { if (value === undefined) setOwn(x); onChange?.(x); } } }, h(Box, { role: "radiogroup", ref, className: cx("chakra-radio-group", rest.className), ...rest }, children)); });
  const FormControl = React.forwardRef(function FormControl({ isInvalid, isRequired, isDisabled, isReadOnly, id, children, ...rest }: P, ref) { const fid = React.useMemo(() => id ?? `field-${Math.random().toString(36).slice(2, 8)}`, [id]); return h(FieldCtx.Provider, { value: { isInvalid, isRequired, isDisabled, isReadOnly, id: fid } }, h(Box, { ref, role: "group", __css: { width: "100%", position: "relative" }, ...rest, className: cx("chakra-form-control", rest.className) }, children)); });
  const FormLabel = React.forwardRef(function FormLabel({ children, requiredIndicator, ...rest }: P, ref) { const fc = React.useContext(FieldCtx); return h(Box, { as: "label", ref, htmlFor: rest.htmlFor ?? fc.id, __css: { display: "block", textAlign: "start", fontSize: "md", marginEnd: "0.75rem", marginBottom: "0.5rem", fontWeight: "medium", transitionProperty: "common", opacity: fc.isDisabled ? 0.4 : 1 }, ...rest, className: cx("chakra-form__label", rest.className) }, children, fc.isRequired ? (requiredIndicator ?? h("span", { role: "presentation", "aria-hidden": true, className: "chakra-form__required-indicator", style: { marginInlineStart: "0.25rem", color: colorOf(e(), "red.500") } }, "*")) : null); });
  const FormHelperText = make("form__helper-text", "div", () => ({ marginTop: "0.5rem", color: "gray.600", lineHeight: "normal", fontSize: "sm" }));
  const FormErrorMessage = React.forwardRef(function FormErrorMessage(p: P, ref) { const fc = React.useContext(FieldCtx); if (!fc.isInvalid) return null; return h(Box, { ref, "aria-live": "polite", __css: { display: "flex", alignItems: "center", color: "red.500", marginTop: "0.5rem", fontSize: "sm", lineHeight: "normal" }, ...p, className: cx("chakra-form__error-message", p.className) }); });
  const badgeLook = (p: P): P => { const sch = scheme(p), v = p.variant ?? "subtle"; return v === "solid" ? { bg: `${sch}.500`, color: "white" } : v === "outline" ? { color: `${sch}.500`, boxShadow: `inset 0 0 0px 1px ${col(sch, 500)}` } : { bg: `${sch}.100`, color: `${sch}.800` }; };
  const Badge = make("badge", "span", (p) => ({ display: "inline-block", whiteSpace: "nowrap", verticalAlign: "middle", paddingInlineStart: "0.25rem", paddingInlineEnd: "0.25rem", textTransform: "uppercase", fontSize: "xs", borderRadius: "sm", fontWeight: "bold", ...badgeLook(p) }));
  const Tag = make("tag", "span", (p) => ({ display: "inline-flex", verticalAlign: "top", alignItems: "center", maxWidth: "100%", fontWeight: "medium", lineHeight: 1.2, outline: 0, minHeight: p.size === "sm" ? "1.25rem" : p.size === "lg" ? "2rem" : "1.5rem", minWidth: p.size === "sm" ? "1.25rem" : "1.5rem", fontSize: p.size === "lg" ? "md" : p.size === "sm" ? "xs" : "sm", paddingInlineStart: "0.5rem", paddingInlineEnd: "0.5rem", borderRadius: "md", ...badgeLook(p) }));
  const TagLabel = make("tag__label", "span", () => ({ lineHeight: 1.2, overflow: "visible" }));
  const TagCloseButton = React.forwardRef(function TagCloseButton(p: P, ref) { return h(Box, { as: "button", type: "button", "aria-label": "close", ref, __css: { display: "flex", alignItems: "center", justifyContent: "center", outline: 0, border: 0, background: "transparent", cursor: "pointer", marginInlineStart: "0.375rem", marginInlineEnd: "-1", opacity: 0.5, borderRadius: "full", width: "1.25rem", height: "1.25rem", color: "inherit" }, ...p }, "✕"); });
  const AV: Record<string, string> = { "2xs": "1rem", xs: "1.5rem", sm: "2rem", md: "3rem", lg: "4rem", xl: "6rem", "2xl": "8rem", full: "100%" };
  const avatarColor = (name?: string) => { if (!name) return colorOf(e(), "gray.400"); const hues2 = ["red", "orange", "yellow", "green", "teal", "blue", "cyan", "purple", "pink"]; let x = 0; for (const c of name) x = (x * 31 + c.charCodeAt(0)) >>> 0; return colorOf(e(), `${hues2[x % hues2.length]}.500`); };
  const Avatar = React.forwardRef(function Avatar({ name, src, size = "md", icon, children, showBorder, ...rest }: P, ref) {
    const [bad, setBad] = React.useState(false);
    const dim = AV[size] ?? size;
    const initials = name ? name.split(" ").filter(Boolean).slice(0, 2).map((w: string) => w[0]!.toUpperCase()).join("") : "";
    return h(Box, { as: "span", ref, __css: { display: "inline-flex", alignItems: "center", justifyContent: "center", textAlign: "center", textTransform: "uppercase", fontWeight: "medium", position: "relative", flexShrink: 0, borderRadius: "full", width: dim, height: dim, fontSize: `calc(${dim} / 2.5)`, bg: src && !bad ? "transparent" : avatarColor(name), color: "white", verticalAlign: "top", ...(showBorder ? { border: "2px solid white" } : {}) }, ...rest, className: cx("chakra-avatar", rest.className) }, src && !bad ? h("img", { src, alt: name, onError: () => setBad(true), className: "chakra-avatar__img", style: { width: "100%", height: "100%", objectFit: "cover", borderRadius: "9999px" } }) : initials ? h("div", { role: "img", "aria-label": name, className: "chakra-avatar__initials" }, initials) : (icon ?? h("svg", { viewBox: "0 0 128 128", width: "100%", height: "100%", fill: "currentColor", role: "img", className: "chakra-avatar__svg" }, h("path", { d: "M103,102.1388 C93.094,111.92 79.3504,118 64.1638,118 C48.8056,118 34.9294,111.768 25,101.7892 L25,95.2 C25,86.8096 31.981,80 40.6,80 L87.4,80 C96.019,80 103,86.8096 103,95.2 L103,102.1388 Z" }), h("path", { d: "M63.9961647,24 C51.2938136,24 41,34.2938136 41,46.9961647 C41,59.7061864 51.2938136,70 63.9961647,70 C76.6985159,70 87,59.7061864 87,46.9961647 C87,34.2938136 76.6985159,24 63.9961647,24" }))), children);
  });
  const AvatarGroup = make("avatar__group", "div", () => ({ display: "flex", alignItems: "center", justifyContent: "flex-end", flexDirection: "row-reverse", "& > *:not(:last-child)": { marginStart: "-0.75rem" } }), ["max"]);
  const Divider = React.forwardRef(function Divider({ orientation = "horizontal", ...rest }: P, ref) { return h(Box, { as: "hr", ref, "aria-orientation": orientation, __css: { opacity: 0.6, border: 0, borderColor: "inherit", borderStyle: "solid", ...(orientation === "vertical" ? { borderLeftWidth: "1px", height: "100%" } : { borderBottomWidth: "1px", width: "100%" }) }, ...rest, className: cx("chakra-divider", rest.className) }); });
  const Image = React.forwardRef(function Image({ fallbackSrc, fallback, src, htmlWidth, htmlHeight, ...rest }: P, ref) { const [bad, setBad] = React.useState(false); if (bad && fallback) return fallback; return h(Box, { as: "img", ref, src: bad && fallbackSrc ? fallbackSrc : src, width: htmlWidth, height: htmlHeight, onError: () => setBad(true), className: cx("chakra-image", rest.className), ...rest }); });
  const cardLook = (p: P): P => (p.variant === "outline" ? { border: "1px solid", borderColor: "gray.200" } : p.variant === "filled" ? { bg: "gray.100" } : p.variant === "unstyled" ? {} : { boxShadow: "base" });
  const Card = make("card", "div", (p) => ({ display: "flex", flexDirection: p.direction ?? "column", position: "relative", minWidth: 0, wordWrap: "break-word", bg: "white", borderRadius: "md", color: "inherit", ...cardLook(p) }), ["direction"]);
  const CardHeader = make("card__header", "div", () => ({ padding: "1.25rem" }));
  const CardBody = make("card__body", "div", () => ({ padding: "1.25rem", flex: "1 1 0%" }));
  const CardFooter = make("card__footer", "div", () => ({ padding: "1.25rem", display: "flex" }));
  const STATUS: Record<string, string> = { info: "blue", warning: "orange", success: "green", error: "red", loading: "blue", neutral: "gray" };
  const AlertCtx = React.createContext<{ status: string; variant: string }>({ status: "info", variant: "subtle" });
  const Alert = React.forwardRef(function Alert({ status = "info", variant = "subtle", children, ...rest }: P, ref) { const c = STATUS[status] ?? "blue"; return h(AlertCtx.Provider, { value: { status, variant } }, h(Box, { role: "alert", "data-status": status, ref, __css: { width: "100%", display: "flex", alignItems: "center", position: "relative", overflow: "hidden", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", paddingTop: "0.75rem", paddingBottom: "0.75rem", ...(variant === "solid" ? { bg: `${c}.500`, color: "white" } : { bg: `${c}.100` }), ...(variant === "left-accent" ? { borderInlineStartWidth: "4px", borderInlineStartColor: `${c}.500`, borderInlineStartStyle: "solid" } : variant === "top-accent" ? { borderTopWidth: "4px", borderTopColor: `${c}.500`, borderTopStyle: "solid" } : {}) }, ...rest, className: cx("chakra-alert", rest.className) }, children)); });
  const icons = iconKit(React, (n) => n, "react-icons") as P;
  const AlertIcon = React.forwardRef(function AlertIcon(p: P, ref) { const a = React.useContext(AlertCtx); const I = icons[({ info: "info", warning: "triangle-alert", success: "circle-check", error: "circle-alert", loading: "loader" } as Record<string, string>)[a.status] ?? "info"]; return h(Box, { as: "span", ref, className: "chakra-alert__icon", __css: { flexShrink: 0, marginEnd: "0.75rem", width: "1.25rem", height: "1.5rem", display: "inherit", color: a.variant === "solid" ? "white" : `${STATUS[a.status] ?? "blue"}.500` }, ...p }, h(I, { size: "100%" })); });
  const AlertTitle = make("alert__title", "div", () => ({ fontWeight: "bold", lineHeight: "1.5rem", marginEnd: "0.5rem" }));
  const AlertDescription = make("alert__desc", "div", () => ({ lineHeight: "1.5rem", display: "inline" }));
  const Code = make("code", "code", (p) => ({ display: "inline-block", fontFamily: "mono", fontSize: "sm", paddingInlineStart: "0.2em", paddingInlineEnd: "0.2em", borderRadius: "sm", ...badgeLook({ ...p, variant: p.variant ?? "subtle" }) }));
  const Kbd = make("kbd", "kbd", () => ({ bg: "gray.100", borderRadius: "md", borderWidth: "1px", borderBottomWidth: "3px", fontSize: "0.8em", fontWeight: "bold", lineHeight: "normal", paddingInlineStart: "0.4em", paddingInlineEnd: "0.4em", whiteSpace: "nowrap", fontFamily: "mono" }));
  const List = make("list", "ul", (p) => ({ listStyleType: p.styleType ?? "none", paddingInlineStart: p.styleType && p.styleType !== "none" ? "1em" : 0, margin: 0, "& > li + li": { marginTop: p.spacing } }), ["styleType", "stylePosition"]);
  const UnorderedList = make("list", "ul", (p) => ({ listStyleType: p.styleType ?? "initial", marginInlineStart: "1em", "& > li + li": { marginTop: p.spacing } }), ["styleType"]);
  const OrderedList = make("list", "ol", (p) => ({ listStyleType: p.styleType ?? "decimal", marginInlineStart: "1em", "& > li + li": { marginTop: p.spacing } }), ["styleType"]);
  const ListItem = make("list__item", "li");
  const ListIcon = React.forwardRef(function ListIcon({ as: I, ...p }: P, ref) { return h(Box, { as: "span", ref, __css: { marginEnd: "0.5rem", display: "inline", verticalAlign: "text-bottom", width: "1em", height: "1em" }, ...p }, I ? h(I, { size: "1em" }) : null); });
  const Skeleton = React.forwardRef(function Skeleton({ isLoaded, children, startColor: _s, endColor: _e, fadeDuration: _f, speed: _sp, ...rest }: P, ref) { if (isLoaded) return h(React.Fragment, null, children); return h(Box, { ref, __css: { bg: "gray.100", borderRadius: "sm", boxShadow: "none", backgroundClip: "padding-box", cursor: "default", color: "transparent", pointerEvents: "none", userSelect: "none", animation: "chakra-pulse 0.8s linear infinite alternate", minHeight: children ? undefined : "1rem", "& *": { visibility: "hidden" } }, ...rest, className: cx("chakra-skeleton", rest.className) }, children); });
  const SkeletonText = React.forwardRef(function SkeletonText({ noOfLines = 3, spacing = "0.5rem", skeletonHeight = "0.5rem", isLoaded, children, ...rest }: P, ref) { if (isLoaded) return h(React.Fragment, null, children); return h(Box, { ref, ...rest }, Array.from({ length: noOfLines }, (_x, i) => h(Skeleton, { key: i, height: skeletonHeight, marginBottom: i === noOfLines - 1 ? 0 : spacing, width: noOfLines > 1 && i === noOfLines - 1 ? "80%" : "100%" }))); });
  const SkeletonCircle = React.forwardRef(function SkeletonCircle({ size = "2rem", ...rest }: P, ref) { return h(Skeleton, { ref, borderRadius: "full", boxSize: size, ...rest }); });
  const Progress = React.forwardRef(function Progress({ value = 0, min = 0, max = 100, size = "md", colorScheme = "blue", hasStripe: _h, isIndeterminate, ...rest }: P, ref) { const pct = ((value - min) / (max - min || 1)) * 100; return h(Box, { ref, __css: { overflow: "hidden", position: "relative", bg: "gray.100", height: ({ xs: "0.25rem", sm: "0.5rem", md: "0.75rem", lg: "1rem" } as P)[size] ?? "0.75rem" }, ...rest, className: cx("chakra-progress", rest.className) }, h("div", { role: "progressbar", "aria-valuemax": max, "aria-valuemin": min, "aria-valuenow": isIndeterminate ? undefined : value, className: "chakra-progress__filled-track", style: { height: "100%", width: isIndeterminate ? "40%" : `${pct}%`, background: col(colorScheme, 500), transition: "all 0.3s" } })); });
  const Stat = make("stat", "div", () => ({ position: "relative", flex: "1 1 0%" }));
  const StatLabel = make("stat__label", "dt", () => ({ fontWeight: "medium", fontSize: "sm" }));
  const StatNumber = make("stat__number", "dd", () => ({ fontSize: "2xl", fontWeight: "semibold", marginInlineStart: 0, verticalAlign: "baseline" }));
  const StatHelpText = make("stat__help-text", "dd", () => ({ opacity: 0.8, marginBottom: "0.5rem", fontSize: "sm", marginInlineStart: 0 }));
  const StatGroup = make("stat__group", "div", () => ({ display: "flex", flexWrap: "wrap", justifyContent: "space-around", alignItems: "flex-start" }));
  const StatArrow = ({ type }: P) => h("span", { "aria-label": type === "increase" ? "increased by" : "decreased by", style: { color: colorOf(e(), type === "increase" ? "green.400" : "red.400"), marginInlineEnd: "0.25rem" } }, type === "increase" ? "▲" : "▼");
  /* tabs (v2 index-based + v3 value-based parts) */
  const TabsCtx = React.createContext<{ index: unknown; set: (i: unknown) => void; variant: string; scheme: string; fitted: boolean }>({ index: 0, set: () => {}, variant: "line", scheme: "blue", fitted: false });
  const TabIdx = React.createContext<number>(0);
  const indexed = (children: unknown) => { let i = 0; return React.Children.map(children as never, (c: unknown) => (React.isValidElement(c) ? h(TabIdx.Provider, { value: i++, key: (c as { key?: string }).key ?? i }, c) : c)); };
  const Tabs = Object.assign(React.forwardRef(function Tabs({ index, defaultIndex = 0, onChange, value, defaultValue, onValueChange, variant = "line", colorScheme, colorPalette, isFitted, fitted, isLazy: _l, orientation: _o, children, ...rest }: P, ref) {
    const v3 = value !== undefined || defaultValue !== undefined || onValueChange !== undefined;
    const [own, setOwn] = React.useState(v3 ? defaultValue : defaultIndex);
    const cur = v3 ? value ?? own : index ?? own;
    return h(TabsCtx.Provider, { value: { index: cur, set: (i) => { if ((v3 ? value : index) === undefined) setOwn(i); if (v3) onValueChange?.({ value: i }); else onChange?.(i); }, variant, scheme: colorScheme ?? colorPalette ?? "blue", fitted: !!(isFitted ?? fitted) } }, h(Box, { ref, className: cx("chakra-tabs", rest.className), ...rest }, children));
  }), {} as P);
  const TabList = React.forwardRef(function TabList({ children, ...rest }: P, ref) { const t = React.useContext(TabsCtx); return h(Box, { role: "tablist", ref, __css: { display: "flex", ...(t.variant === "line" ? { borderBottom: "2px solid", borderColor: "inherit" } : t.variant === "enclosed" ? { borderBottom: "1px solid", borderColor: "inherit" } : {}) }, ...rest, className: cx("chakra-tabs__tablist", rest.className) }, indexed(children)); });
  const Tab = React.forwardRef(function Tab({ value, children, isDisabled, onClick, ...rest }: P, ref) {
    const t = React.useContext(TabsCtx); const i = React.useContext(TabIdx);
    const key = value ?? i; const on = t.index === key;
    const look: P = t.variant === "line" ? { borderBottom: "2px solid", borderColor: on ? "currentColor" : "transparent", marginBottom: "-2px", color: on ? `${t.scheme}.600` : undefined } : t.variant === "enclosed" ? { borderTopRadius: "md", border: "1px solid", borderColor: on ? "inherit" : "transparent", marginBottom: "-1px", color: on ? `${t.scheme}.600` : undefined, ...(on ? { borderBottomColor: "white", bg: "white" } : {}) } : t.variant === "soft-rounded" ? { borderRadius: "full", fontWeight: "semibold", color: on ? `${t.scheme}.700` : "gray.600", bg: on ? `${t.scheme}.100` : "transparent" } : t.variant === "solid-rounded" ? { borderRadius: "full", fontWeight: "semibold", color: on ? "white" : "gray.600", bg: on ? `${t.scheme}.500` : "transparent" } : {};
    return h(Box, { as: "button", type: "button", role: "tab", "aria-selected": on, tabIndex: on ? 0 : -1, disabled: isDisabled, ref, className: cx("chakra-tabs__tab", rest.className), __css: { outline: 0, display: "flex", alignItems: "center", justifyContent: "center", transitionProperty: "common", transitionDuration: "200ms", fontSize: "md", paddingTop: "0.5rem", paddingBottom: "0.5rem", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", background: "transparent", border: 0, cursor: "pointer", font: "inherit", flex: t.fitted ? 1 : undefined, ...look }, ...rest, onClick: (ev: unknown) => { onClick?.(ev); t.set(key); } }, children);
  });
  const TabPanels = React.forwardRef(function TabPanels({ children, ...rest }: P, ref) { return h(Box, { ref, className: cx("chakra-tabs__tab-panels", rest.className), ...rest }, indexed(children)); });
  const TabPanel = React.forwardRef(function TabPanel({ value, children, ...rest }: P, ref) { const t = React.useContext(TabsCtx); const i = React.useContext(TabIdx); const on = t.index === (value ?? i); if (!on) return null; return h(Box, { role: "tabpanel", ref, tabIndex: 0, __css: { padding: "1rem", outline: 0 }, ...rest, className: cx("chakra-tabs__tab-panel", rest.className) }, children); });
  Object.assign(Tabs, { Root: Tabs, List: TabList, Trigger: Tab, Content: TabPanel, Indicator: () => null, ContentGroup: Box });
  /* accordion (v2) */
  const AccCtx = React.createContext<{ open: (i: number) => boolean; toggle: (i: number) => void }>({ open: () => false, toggle: () => {} });
  const AccItem = React.createContext<{ index: number; open: boolean; disabled?: boolean }>({ index: 0, open: false });
  const Accordion = Object.assign(React.forwardRef(function Accordion({ allowMultiple, allowToggle, defaultIndex, index, onChange, children, reduceMotion: _r, ...rest }: P, ref) {
    const [own, setOwn] = React.useState<number[]>(() => [defaultIndex ?? (allowMultiple ? [] : -1)].flat().filter((x) => x >= 0));
    const cur: number[] = index !== undefined ? [index].flat() : own;
    const toggle = (i: number) => { const open = cur.includes(i); const next = allowMultiple ? (open ? cur.filter((x) => x !== i) : [...cur, i]) : open ? (allowToggle ? [] : cur) : [i]; if (index === undefined) setOwn(next); onChange?.(allowMultiple ? next : next[0] ?? -1); };
    let i = 0;
    return h(AccCtx.Provider, { value: { open: (x) => cur.includes(x), toggle } }, h(Box, { ref, className: cx("chakra-accordion", rest.className), ...rest }, React.Children.map(children as never, (c: unknown) => (React.isValidElement(c) ? h(TabIdx.Provider, { value: i++ }, c) : c))));
  }), {} as P);
  const AccordionItem = React.forwardRef(function AccordionItem({ children, isDisabled, ...rest }: P, ref) { const a = React.useContext(AccCtx); const i = React.useContext(TabIdx); const open = a.open(i); return h(AccItem.Provider, { value: { index: i, open, disabled: isDisabled } }, h(Box, { ref, __css: { borderTopWidth: "1px", borderColor: "inherit", "&:last-of-type": { borderBottomWidth: "1px" } }, ...rest, className: cx("chakra-accordion__item", rest.className) }, typeof children === "function" ? children({ isExpanded: open, isDisabled }) : children)); });
  const AccordionButton = React.forwardRef(function AccordionButton({ children, onClick, ...rest }: P, ref) { const a = React.useContext(AccCtx); const it = React.useContext(AccItem); return h(Box, { as: "button", type: "button", "aria-expanded": it.open, disabled: it.disabled, ref, __css: { display: "flex", alignItems: "center", width: "100%", outline: 0, transitionProperty: "common", fontSize: "md", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", border: 0, background: "transparent", cursor: "pointer", font: "inherit", color: "inherit", textAlign: "start", "&:hover": { bg: "blackAlpha.50" } }, ...rest, className: cx("chakra-accordion__button", rest.className), onClick: (ev: unknown) => { onClick?.(ev); if (!it.disabled) a.toggle(it.index); } }, children); });
  const AccordionPanel = React.forwardRef(function AccordionPanel(p: P, ref) { const it = React.useContext(AccItem); if (!it.open) return null; return h(Box, { role: "region", ref, __css: { paddingTop: "0.5rem", paddingInlineStart: "1rem", paddingInlineEnd: "1rem", paddingBottom: "1.25rem" }, ...p, className: cx("chakra-accordion__panel", p.className) }); });
  const AccordionIcon = function AccordionIcon(p: P) { const it = React.useContext(AccItem); return h("svg", { viewBox: "0 0 24 24", width: "1.25em", height: "1.25em", "aria-hidden": true, className: "chakra-accordion__icon", style: { transform: it.open ? "rotate(-180deg)" : undefined, transition: "transform 0.2s", transformOrigin: "center", flexShrink: 0, opacity: p.opacity ?? 1 } }, h("path", { fill: "currentColor", d: "M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" })); };
  Object.assign(Accordion, { Root: Accordion, Item: AccordionItem, ItemTrigger: AccordionButton, ItemContent: AccordionPanel, ItemIndicator: AccordionIcon, ItemBody: Box });
  /* overlays */
  const ModalCtx = React.createContext<{ onClose: () => void; size: string; placement?: string; drawer: boolean; centered?: boolean }>({ onClose: () => {}, size: "md", drawer: false });
  const MODAL_W: Record<string, string> = { xs: "20rem", sm: "24rem", md: "28rem", lg: "32rem", xl: "36rem", "2xl": "42rem", "3xl": "48rem", "4xl": "56rem", "5xl": "64rem", "6xl": "72rem", full: "100vw" };
  const modalRoot = (drawer: boolean) => function Modal({ isOpen, open, onClose, onOpenChange, size = drawer ? "xs" : "md", placement = "right", isCentered, closeOnEsc = true, children }: P) {
    const shown = isOpen ?? open;
    const close = () => { onClose?.(); onOpenChange?.({ open: false }); };
    const holder = React.useRef<HTMLSpanElement | null>(null);
    React.useEffect(() => { if (!shown || !closeOnEsc) return; const doc = holder.current?.ownerDocument ?? document; const k = (ev: KeyboardEvent) => { if (ev.key === "Escape") close(); }; doc.addEventListener("keydown", k); return () => doc.removeEventListener("keydown", k); }, [shown]); // eslint-disable-line
    if (!shown) return null;
    return h(ModalCtx.Provider, { value: { onClose: close, size, placement, drawer, centered: isCentered } }, h("span", { ref: holder, hidden: true }), children);
  };
  const ModalOverlay = React.forwardRef(function ModalOverlay(p: P, ref) { const m = React.useContext(ModalCtx); return h(Box, { ref, __css: { position: "fixed", left: 0, top: 0, width: "100vw", height: "100vh", bg: "blackAlpha.600", zIndex: "modal" }, ...p, className: cx("chakra-modal__overlay", p.className), onClick: (e: unknown) => { p.onClick?.(e); m.onClose(); } }); });
  const ModalContent = React.forwardRef(function ModalContent({ children, ...rest }: P, ref) {
    const m = React.useContext(ModalCtx);
    const side = m.placement ?? "right";
    const panel: P = m.drawer ? { position: "fixed", [side]: 0, top: side === "bottom" ? undefined : 0, bottom: side === "top" ? undefined : 0, ...(side === "left" || side === "right" ? { height: "100vh", width: "100%", maxWidth: MODAL_W[m.size] ?? m.size } : { width: "100vw", maxHeight: "100vh" }), display: "flex", flexDirection: "column", bg: "white", boxShadow: "lg", zIndex: "modal" } : { display: "flex", flexDirection: "column", position: "relative", width: "100%", outline: 0, borderRadius: m.size === "full" ? 0 : "md", bg: "white", color: "inherit", marginTop: m.centered ? "auto" : "4rem", marginBottom: m.centered ? "auto" : "4rem", zIndex: "modal", maxWidth: MODAL_W[m.size] ?? m.size, boxShadow: "lg" };
    const content = h(Box, { as: "section", role: "dialog", "aria-modal": true, tabIndex: -1, ref, className: cx(m.drawer ? "chakra-modal__content chakra-drawer__content" : "chakra-modal__content", rest.className), __css: panel, ...rest }, children);
    return m.drawer ? content : h("div", { className: "chakra-modal__content-container", onClick: (ev: { target: unknown; currentTarget: unknown }) => { if (ev.target === ev.currentTarget) m.onClose(); }, style: { display: "flex", width: "100vw", height: "100dvh", position: "fixed", left: 0, top: 0, zIndex: 1400, justifyContent: "center", alignItems: m.centered ? "center" : "flex-start", overflow: "auto" } }, content);
  });
  const ModalHeader = make("modal__header", "header", () => ({ flex: 0, paddingInlineStart: "1.5rem", paddingInlineEnd: "1.5rem", paddingTop: "1rem", paddingBottom: "1rem", fontSize: "xl", fontWeight: "semibold" }));
  const ModalBody = make("modal__body", "div", () => ({ paddingInlineStart: "1.5rem", paddingInlineEnd: "1.5rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", flex: 1, overflow: "auto" }));
  const ModalFooter = make("modal__footer", "footer", () => ({ display: "flex", alignItems: "center", justifyContent: "flex-end", paddingInlineStart: "1.5rem", paddingInlineEnd: "1.5rem", paddingTop: "1rem", paddingBottom: "1rem", gap: "0.5rem" }));
  const ModalCloseButton = React.forwardRef(function ModalCloseButton(p: P, ref) { const m = React.useContext(ModalCtx); return h(Box, { as: "button", type: "button", "aria-label": "Close", ref, __css: { position: "absolute", top: "0.5rem", insetEnd: "0.75rem", right: "0.75rem", width: "2rem", height: "2rem", display: "flex", alignItems: "center", justifyContent: "center", border: 0, background: "transparent", borderRadius: "md", cursor: "pointer", fontSize: "12px", "&:hover": { bg: "blackAlpha.100" } }, ...p, className: cx("chakra-modal__close-btn", p.className), onClick: (e: unknown) => { p.onClick?.(e); m.onClose(); } }, "✕"); });
  const Modal = Object.assign(modalRoot(false), {} as P), Drawer = Object.assign(modalRoot(true), {} as P);
  const dialogParts = { Root: Modal, Backdrop: ModalOverlay, Positioner: ({ children }: P) => h(React.Fragment, null, children), Content: ModalContent, Header: ModalHeader, Body: ModalBody, Footer: ModalFooter, CloseTrigger: ModalCloseButton, Title: make("dialog__title", "h2", () => ({ fontSize: "xl", fontWeight: "semibold" })), Description: make("dialog__description", "p", () => ({ color: "fg.muted" })), Trigger: ({ children, asChild: _a }: P) => children, ActionTrigger: ({ children }: P) => children };
  Object.assign(Modal, dialogParts); Object.assign(Drawer, { ...dialogParts, Root: Drawer });
  /* menu + popover (click toggles, fixed under the trigger) */
  const PopCtx = React.createContext<{ open: boolean; set: (v: boolean) => void; anchor: { current: HTMLElement | null }; hover?: boolean }>({ open: false, set: () => {}, anchor: { current: null } });
  const disclosureRoot = function Disclosure({ isOpen, defaultIsOpen, onOpen, onClose, trigger, children, open, onOpenChange }: P) {
    const [own, setOwn] = React.useState(!!defaultIsOpen);
    const cur = isOpen ?? open ?? own;
    const anchor = React.useRef<HTMLElement | null>(null);
    const set = (v: boolean) => { if ((isOpen ?? open) === undefined) setOwn(v); (v ? onOpen : onClose)?.(); onOpenChange?.({ open: v }); };
    return h(PopCtx.Provider, { value: { open: cur, set, anchor, hover: trigger === "hover" } }, typeof children === "function" ? children({ isOpen: cur, onClose: () => set(false) }) : children);
  };
  const MenuButton = React.forwardRef(function MenuButton({ as, children, onClick, ...rest }: P, ref) { const p = React.useContext(PopCtx); return h((as ?? "button") as never, { type: "button", "aria-expanded": p.open, "aria-haspopup": "menu", className: cx("chakra-menu__menu-button", rest.className), ...rest, ref: mergeRefs((el: HTMLElement | null) => { p.anchor.current = el; }, ref), onClick: (ev: unknown) => { onClick?.(ev); p.set(!p.open); } }, children); });
  const floatingList = (role: string, name: string, base: P) => React.forwardRef(function Floating({ children, ...rest }: P, ref) {
    const p = React.useContext(PopCtx);
    const el = React.useRef<HTMLElement | null>(null);
    const [pos, setPos] = React.useState<P>({ visibility: "hidden" });
    React.useLayoutEffect(() => { if (!p.open) return; const r = p.anchor.current?.getBoundingClientRect(); if (r) setPos({ top: r.bottom + 8, left: r.left }); }, [p.open]); // eslint-disable-line
    React.useEffect(() => { if (!p.open) return; const doc = el.current?.ownerDocument ?? document; const down = (ev: Event) => { const t = ev.target as Node; if (el.current?.contains(t) || p.anchor.current?.contains(t)) return; p.set(false); }; const k = (ev: KeyboardEvent) => { if (ev.key === "Escape") p.set(false); }; const tm = setTimeout(() => doc.addEventListener("pointerdown", down), 0); doc.addEventListener("keydown", k); return () => { clearTimeout(tm); doc.removeEventListener("pointerdown", down); doc.removeEventListener("keydown", k); }; }, [p.open]); // eslint-disable-line
    if (!p.open) return null;
    return h(Box, { role, ref: mergeRefs(el, ref), className: cx(name, rest.className), __css: { position: "fixed", zIndex: "dropdown", ...base }, style: pos, ...rest }, children);
  });
  const MenuList = floatingList("menu", "chakra-menu__menu-list", { outline: 0, bg: "white", boxShadow: "sm", minWidth: "14rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", borderRadius: "md", border: "1px solid", borderColor: "gray.200", color: "inherit" });
  const MenuItem = React.forwardRef(function MenuItem({ icon, command, children, onClick, closeOnSelect = true, isDisabled, as, ...rest }: P, ref) { const p = React.useContext(PopCtx); return h(Box, { as: as ?? "button", type: as ? undefined : "button", role: "menuitem", disabled: isDisabled, ref, className: cx("chakra-menu__menuitem", rest.className), __css: { textDecoration: "none", color: "inherit", userSelect: "none", display: "flex", width: "100%", alignItems: "center", textAlign: "start", flex: "0 0 auto", outline: 0, paddingTop: "0.375rem", paddingBottom: "0.375rem", paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem", border: 0, background: "transparent", font: "inherit", cursor: "pointer", gap: "0.75rem", "&:hover, &:focus": { bg: "gray.100" } }, ...rest, onClick: (ev: unknown) => { onClick?.(ev); if (closeOnSelect) p.set(false); } }, icon, h("span", { style: { flex: 1 } }, children), command ? h("span", { className: "chakra-menu__command", style: { opacity: 0.6 } }, command) : null); });
  const MenuDivider = make("menu__divider", "hr", () => ({ border: 0, borderBottom: "1px solid", borderColor: "inherit", marginTop: "0.5rem", marginBottom: "0.5rem", opacity: 0.6 }));
  const MenuGroup = React.forwardRef(function MenuGroup({ title, children, ...rest }: P, ref) { return h(Box, { role: "group", ref, ...rest }, title ? h("p", { className: "chakra-menu__group__title", style: { margin: "0.5rem 1rem", fontWeight: 600, fontSize: "0.875rem" } }, title) : null, children); });
  const PopoverTrigger = function PopoverTrigger({ children }: P) { const p = React.useContext(PopCtx); if (!React.isValidElement(children)) return children ?? null; const cp = (children as { props: P }).props; return React.cloneElement(children as never, { ref: (el: HTMLElement | null) => { p.anchor.current = el; }, "aria-expanded": p.open, ...(p.hover ? { onMouseEnter: () => p.set(true), onMouseLeave: () => p.set(false) } : { onClick: (ev: unknown) => { cp.onClick?.(ev); p.set(!p.open); } }) }); };
  const PopoverContent = floatingList("dialog", "chakra-popover__content", { width: "20rem", bg: "white", border: "1px solid", borderColor: "gray.200", borderRadius: "md", boxShadow: "sm", outline: 0 });
  const PopoverHeader = make("popover__header", "header", () => ({ paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", borderBottomWidth: "1px" }));
  const PopoverBody = make("popover__body", "div", () => ({ paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem", paddingTop: "0.5rem", paddingBottom: "0.5rem" }));
  const PopoverFooter = make("popover__footer", "footer", () => ({ paddingInlineStart: "0.75rem", paddingInlineEnd: "0.75rem", paddingTop: "0.5rem", paddingBottom: "0.5rem", borderTopWidth: "1px" }));
  const PopoverCloseButton = React.forwardRef(function PopoverCloseButton(p: P, ref) { const c = React.useContext(PopCtx); return h(Box, { as: "button", type: "button", "aria-label": "Close", ref, onClick: () => c.set(false), __css: { position: "absolute", borderRadius: "md", top: "0.25rem", right: "0.5rem", padding: "0.5rem", border: 0, background: "transparent", cursor: "pointer" }, ...p }, "✕"); });
  const Menu = Object.assign(disclosureRoot, {} as P), Popover = Object.assign(function Popover(p: P) { return h(disclosureRoot, p); }, {} as P);
  Object.assign(Menu, { Root: Menu, Trigger: MenuButton, Content: MenuList, Item: MenuItem, Separator: MenuDivider, ItemGroup: MenuGroup, Positioner: ({ children }: P) => children });
  Object.assign(Popover, { Root: Popover, Trigger: PopoverTrigger, Content: PopoverContent, Header: PopoverHeader, Body: PopoverBody, Footer: PopoverFooter, CloseTrigger: PopoverCloseButton, Arrow: () => null, Positioner: ({ children }: P) => children, Title: make("popover__title", "div", () => ({ fontWeight: "semibold" })) });
  const Tooltip = function Tooltip({ label, content, children, hasArrow: _h, placement: _p, ...rest }: P) { const text = label ?? content; if (!React.isValidElement(children)) return children ?? null; const str = typeof text === "string" || typeof text === "number" ? String(text) : undefined; return React.cloneElement(children as never, { title: (children as { props: P }).props.title ?? str, "aria-label": (children as { props: P }).props["aria-label"] ?? str, ...domProps("span", rest) }); };
  /* hooks + providers */
  const useDisclosure = (o: P = {}) => { const [own, setOwn] = React.useState(!!o.defaultIsOpen || !!o.defaultOpen); const isOpen = o.isOpen ?? o.open ?? own; const onOpen = React.useCallback(() => { if ((o.isOpen ?? o.open) === undefined) setOwn(true); o.onOpen?.(); }, [o.isOpen, o.open]); const onClose = React.useCallback(() => { if ((o.isOpen ?? o.open) === undefined) setOwn(false); o.onClose?.(); }, [o.isOpen, o.open]); /* eslint-disable-line */ const onToggle = () => (isOpen ? onClose() : onOpen()); return { isOpen, open: isOpen, onOpen, onClose, onToggle, setOpen: (v: boolean) => (v ? onOpen() : onClose()), isControlled: o.isOpen !== undefined, getButtonProps: (p: P = {}) => ({ ...p, "aria-expanded": isOpen, onClick: (ev: unknown) => { p.onClick?.(ev); onToggle(); } }), getDisclosureProps: (p: P = {}) => ({ ...p, hidden: !isOpen }) }; };
  const toast = (o: P = {}) => {
    const doc = lastDoc ?? (typeof document !== "undefined" ? document : null);
    if (!doc) return;
    let box = doc.getElementById("chakra-toast-manager");
    if (!box) { box = doc.createElement("ul"); box.id = "chakra-toast-manager"; box.setAttribute("style", "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:5500;list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px"); doc.body.appendChild(box); }
    const c = STATUS[o.status ?? "info"] ?? "blue";
    const li = doc.createElement("li");
    li.setAttribute("role", "status");
    li.setAttribute("style", `background:${colorOf(e(), `${c}.500`)};color:#fff;border-radius:6px;padding:12px 16px;min-width:300px;box-shadow:${CHAKRA_SHADOWS.lg};font:inherit`);
    li.innerHTML = `${o.title ? `<div style="font-weight:700">${String(o.title).replace(/</g, "&lt;")}</div>` : ""}${o.description ? `<div>${String(o.description).replace(/</g, "&lt;")}</div>` : ""}`;
    box.appendChild(li);
    if (o.duration !== null) setTimeout(() => li.remove(), o.duration ?? 5000);
    return Math.random().toString(36).slice(2);
  };
  const ChakraProvider = function ChakraProvider({ theme, value, children, resetCSS = true, disableGlobalStyle }: P) {
    const t = theme ?? value;
    if (t) st.theme = t.colors ? t : createChakraTheme(t);
    const reset = resetCSS && !disableGlobalStyle ? `*,*::before,*::after{border-width:0;border-style:solid;box-sizing:border-box;word-wrap:break-word;border-color:${colorOf(e(), "gray.200")}}html{line-height:1.5;-webkit-text-size-adjust:100%;font-family:system-ui,sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}body{margin:0;position:relative;min-height:100%;font-feature-settings:"kern";font-family:${CHAKRA_FONTS.body};color:${colorOf(e(), "gray.800")};background:white;line-height:1.5}h1,h2,h3,h4,h5,h6,p,figure,blockquote,dl,dd,hr{margin:0}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}ol,ul{margin:0;padding:0}button,input,select,textarea{font:inherit;color:inherit;margin:0}button{background:transparent;padding:0}img,svg,video{display:block;max-width:100%;height:auto}a{color:inherit;text-decoration:inherit}hr{border-top-width:1px;height:0}@keyframes chakra-spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}@keyframes chakra-pulse{from{opacity:.4}to{opacity:1}}` : "@keyframes chakra-spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}";
    return h(React.Fragment, null, h("style", { "data-wren-styled": "chakra-reset" }, reset), children);
  };
  const Pass = function Pass({ children }: P) { return h(React.Fragment, null, children); };
  const chakraFactory = new Proxy(function chakra(Comp: unknown, opts?: P) { return React.forwardRef(function ChakraFactory(p: P, ref) { return h(Box, { as: Comp, ref, __css: opts?.baseStyle, ...p }); }); } as unknown as P, { get: (tgt, k) => { if (typeof k !== "string") return undefined; if (!(tgt as P)[`__${k}`]) (tgt as P)[`__${k}`] = React.forwardRef(function ChakraEl(p: P, ref) { return h(Box, { as: k, ref, ...p }); }); return (tgt as P)[`__${k}`]; } });
  const breakpointValue = (v: unknown) => { if (!v || typeof v !== "object") return v; const w = typeof window !== "undefined" ? window.innerWidth : 1280; const em = w / 16; const keys = ["base", "sm", "md", "lg", "xl", "2xl"]; const mins: Record<string, number> = { base: 0, sm: 30, md: 48, lg: 62, xl: 80, "2xl": 96 }; let out: unknown; if (Array.isArray(v)) { v.forEach((x, i) => { if (x !== null && x !== undefined && em >= mins[keys[i]!]!) out = x; }); return out; } for (const k of keys) if ((v as P)[k] !== undefined && em >= mins[k]!) out = (v as P)[k]; return out; };
  const Show = function Show({ above, below, breakpoint: _b, children }: P) { const w = typeof window !== "undefined" ? window.innerWidth / 16 : 80; const mins: Record<string, number> = { sm: 30, md: 48, lg: 62, xl: 80, "2xl": 96 }; if (above && w < mins[above]!) return null; if (below && w >= mins[below]!) return null; return h(React.Fragment, null, children); };
  const Hide = function Hide({ above, below, children }: P) { const w = typeof window !== "undefined" ? window.innerWidth / 16 : 80; const mins: Record<string, number> = { sm: 30, md: 48, lg: 62, xl: 80, "2xl": 96 }; if (above && w >= mins[above]!) return null; if (below && w < mins[below]!) return null; return h(React.Fragment, null, children); };
  const IconC = React.forwardRef(function Icon({ as: I, boxSize = "1em", color, children, viewBox = "0 0 24 24", ...rest }: P, ref) { if (I) return h(Box, { as: I, ref, width: boxSize, height: boxSize, color, display: "inline-block", lineHeight: "1em", flexShrink: 0, verticalAlign: "middle", ...rest }); return h(Box, { as: "svg", viewBox, ref, width: boxSize, height: boxSize, color, fill: "currentColor", display: "inline-block", lineHeight: "1em", flexShrink: 0, verticalAlign: "middle", ...rest }, children); });
  const createIcon = ({ path, d, viewBox = "0 0 24 24", displayName }: P) => Object.assign(React.forwardRef(function Created(p: P, ref) { return h(IconC, { ref, viewBox, ...p }, path ?? h("path", { fill: "currentColor", d })); }), { displayName });
  const mergedCard = Object.assign(Card, { Root: Card, Header: CardHeader, Body: CardBody, Footer: CardFooter, Title: make("card__title", "h3", () => ({ fontWeight: "semibold", fontSize: "lg" })), Description: make("card__description", "p", () => ({ color: "fg.muted", fontSize: "sm" })) });
  const mergedAlert = Object.assign(Alert, { Root: Alert, Indicator: AlertIcon, Title: AlertTitle, Description: AlertDescription, Content: Box });
  const Field = Object.assign(FormControl, { Root: FormControl, Label: FormLabel, HelperText: FormHelperText, ErrorText: FormErrorMessage, RequiredIndicator: () => null });
  const react: P = {
    Box, Flex, Stack, HStack, VStack, Center, AbsoluteCenter: make("absolute-center", "div", () => ({ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)" })), Square, Circle, Spacer, Container, SimpleGrid, Grid, GridItem, Wrap, WrapItem, Heading, Text, Link: LinkWrap, LinkBox: Box, LinkOverlay: LinkWrap,
    Button, IconButton, ButtonGroup, CloseButton: ModalCloseButton, Input, Textarea, Select: SelectField, NativeSelect: SelectField, InputGroup, InputLeftElement: element("left"), InputRightElement: element("right"), InputLeftAddon: addon("left"), InputRightAddon: addon("right"),
    Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, FormControl, FormLabel, FormHelperText, FormErrorMessage, Field, Badge, Tag, TagLabel, TagCloseButton, TagLeftIcon: IconC, TagRightIcon: IconC, Avatar, AvatarGroup, AvatarBadge: make("avatar__badge", "div", () => ({ position: "absolute", display: "flex", alignItems: "center", justifyContent: "center", transform: "translate(25%, 25%)", borderRadius: "full", border: "0.2em solid white", insetEnd: 0, right: 0, bottom: 0 })),
    Divider, Separator: Divider, Image, Img: Image, Card: mergedCard, CardHeader, CardBody, CardFooter, Spinner, Alert: mergedAlert, AlertIcon, AlertTitle, AlertDescription, Code, Kbd, Mark: make("mark", "mark", () => ({ bg: "transparent", whiteSpace: "nowrap" })), List, UnorderedList, OrderedList, ListItem, ListIcon,
    Skeleton, SkeletonText, SkeletonCircle, Progress, CircularProgress: Spinner, Stat, StatLabel, StatNumber, StatHelpText, StatGroup, StatArrow, Tabs, TabList, Tab, TabPanels, TabPanel, TabIndicator: () => null, Accordion, AccordionItem, AccordionButton, AccordionPanel, AccordionIcon,
    Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter, ModalCloseButton, Drawer, DrawerOverlay: ModalOverlay, DrawerContent: ModalContent, DrawerHeader: ModalHeader, DrawerBody: ModalBody, DrawerFooter: ModalFooter, DrawerCloseButton: ModalCloseButton, AlertDialog: Modal, AlertDialogOverlay: ModalOverlay, AlertDialogContent: ModalContent, AlertDialogHeader: ModalHeader, AlertDialogBody: ModalBody, AlertDialogFooter: ModalFooter, Dialog: Modal,
    Menu, MenuButton, MenuList, MenuItem, MenuDivider, MenuGroup, MenuOptionGroup: MenuGroup, MenuItemOption: MenuItem, Popover, PopoverTrigger, PopoverContent, PopoverHeader, PopoverBody, PopoverFooter, PopoverCloseButton, PopoverArrow: () => null, Tooltip, Portal: Pass, Show, Hide, VisuallyHidden: make("visually-hidden", "span", () => ({ border: 0, clip: "rect(0, 0, 0, 0)", height: "1px", width: "1px", margin: "-1px", padding: 0, overflow: "hidden", whiteSpace: "nowrap", position: "absolute" })),
    Icon: IconC, createIcon, chakra: chakraFactory, ChakraProvider, Provider: ChakraProvider, ColorModeScript: () => null, ColorModeProvider: Pass, CSSReset: () => null, CSSPolyfill: () => null, DarkMode: Pass, LightMode: Pass, Global: ({ styles }: P) => h("style", { "data-wren-styled": "chakra-global" }, typeof styles === "string" ? styles : ""),
    extendTheme: createChakraTheme, extendBaseTheme: createChakraTheme, createSystem: createChakraTheme, defineConfig: (x: P) => x, defaultConfig: {}, defaultSystem: createChakraTheme(), theme: createChakraTheme(), baseTheme: createChakraTheme(), withDefaultColorScheme: () => ({}), defineStyle: (x: P) => x, defineStyleConfig: (x: P) => x, createMultiStyleConfigHelpers: () => ({ definePartsStyle: (x: P) => x, defineMultiStyleConfig: (x: P) => x }),
    useDisclosure, useColorMode: () => ({ colorMode: "light", toggleColorMode: () => {}, setColorMode: () => {} }), useColorModeValue: (light: unknown) => light, useToast: () => Object.assign(toast, { close: () => {}, closeAll: () => {}, isActive: () => false, update: () => {} }), createStandaloneToast: () => ({ toast, ToastContainer: () => null }), toaster: { create: toast, success: (o: P) => toast({ ...o, status: "success" }), error: (o: P) => toast({ ...o, status: "error" }) }, Toaster: () => null,
    useBreakpointValue: breakpointValue, useMediaQuery: (q: string | string[]) => [q].flat().map((x) => (typeof window !== "undefined" ? !!window.matchMedia?.(x).matches : false)), useBoolean: (init = false) => { const [v, set] = React.useState(init); return [v, { on: () => set(true), off: () => set(false), toggle: () => set((x) => !x) }]; }, useClipboard: (value: string) => { const [has, set] = React.useState(false); return { value, setValue: () => {}, hasCopied: has, onCopy: () => { void navigator.clipboard?.writeText(value).catch(() => {}); set(true); setTimeout(() => set(false), 1500); } }; },
    useTheme: () => st.theme, useToken: (_scale: string, token: string | string[]) => [token].flat().map((t) => colorOf(e(), t)), useOutsideClick: () => {}, useMergeRefs: (...refs: unknown[]) => mergeRefs(...refs), useControllableState: ({ value, defaultValue, onChange }: P) => { const [own, setOwn] = React.useState(defaultValue); const v = value ?? own; return [v, (n: unknown) => { const next = typeof n === "function" ? (n as (x: unknown) => unknown)(v) : n; if (value === undefined) setOwn(next); onChange?.(next); }]; }, useStyleConfig: () => ({}), useMultiStyleConfig: () => ({}), forwardRef: React.forwardRef, ThemeProvider: Pass,
  };
  return { react, icons: iconKit(React, (n) => muiIconName(n.replace(/Icon$/, "")) ?? chakraIconName(n), "react-icons") };
}
function chakraIconName(n: string): string | null { const base = n.replace(/Icon$/, ""); const alias: Record<string, string> = { Hamburger: "menu", ArrowForward: "arrow-right", ArrowBack: "arrow-left", ExternalLink: "external-link", Moon: "moon", Sun: "sun", View: "eye", ViewOff: "eye-off", Attachment: "paperclip", Time: "clock", Repeat: "repeat", SmallClose: "x", SmallAdd: "plus", Question: "circle-help", QuestionOutline: "circle-help", TriangleDown: "chevron-down", TriangleUp: "chevron-up", Spinner: "loader", Unlock: "lock-open", NotAllowed: "ban", Bell: "bell", At: "at-sign", Drag: "grip-vertical", DragHandle: "grip-vertical" }; return alias[base] ?? lucideName(base) ?? reactIconName(base); }

const kits = new WeakMap<object, { mui?: ReturnType<typeof muiKit>; chakra?: ReturnType<typeof chakraKit> }>();
const kitOf = (React: R) => { let k = kits.get(React); if (!k) { k = {}; kits.set(React, k); } return k; };
export const UI_SPECS = /^(@mui\/(material|system|icons-material|joy|lab)(\/.*)?|@material-ui\/(core|icons)(\/.*)?|@chakra-ui\/(react|icons|provider|layout|button|theme)(\/.*)?|@emotion\/cache)$/;
/** The stand-in for an MUI / Chakra package (null = none). */
export function uiShim(spec: string, React: R): unknown {
  const k = kitOf(React);
  if (/^@mui\/icons-material|^@material-ui\/icons/.test(spec)) {
    if (!k.mui) k.mui = muiKit(React);
    const mui = k.mui;
    const sub = spec.split("/")[2];
    if (sub) return { default: mui.muiIcon(sub), __esModule: true };
    return new Proxy({}, { get: (_t, key) => (typeof key === "string" && key !== "__esModule" && key !== "then" && key !== "default" ? mui.muiIcon(key) : undefined) });
  }
  if (/^@mui\/|^@material-ui\/core/.test(spec)) {
    if (!k.mui) k.mui = muiKit(React);
    const m = k.mui.material;
    const sub = spec.split("/").slice(2).join("/");
    // @mui/material/Button → default Button; @mui/material/styles, @mui/system → the styling API.
    if (sub && !/^(styles|colors|utils|locale)$/.test(sub) && m[sub]) return { default: m[sub], [sub]: m[sub], ...m };
    if (sub === "colors") return m.colors;
    return { ...m, default: m.styled };
  }
  if (spec === "@emotion/cache") return { default: () => ({ key: "css", insert: () => {}, inserted: {}, registered: {}, sheet: { insert: () => {}, flush: () => {} } }) };
  if (!k.chakra) k.chakra = chakraKit(React);
  if (spec === "@chakra-ui/icons") return k.chakra.icons;
  return k.chakra.react;
}
