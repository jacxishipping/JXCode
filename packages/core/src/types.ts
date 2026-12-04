/**
 * Project Tree: the single source of truth for every project.
 * The canvas edits this; compilers turn it into code. Nothing else is canonical.
 */

export const SCHEMA_VERSION = "0.1";

export type Platform = "web" | "react-native" | "swift" | "kotlin";

export type LanguageId =
  | "typescript" // React (default)
  | "javascript"
  | "react-native"
  | "swift"
  | "kotlin"
  | "html"
  | "python"
  | "php"
  | "ruby"
  | "go"
  | "java"
  | "csharp"
  | "rust"
  | "c"
  | "cpp"
  | "markdown";

export type MobileTarget = "react-native" | "swift" | "kotlin";

export interface Targets {
  /** Primary project language. React (TypeScript) by default. */
  language: LanguageId;
  /** Framework flavour inside the language, e.g. "react", "vue", "django". */
  framework?: string;
  /** Mobile output. null = no mobile app (or locked for this language). */
  mobile: MobileTarget | null;
}

/** A style value is either a token reference ("color.primary", "space.4") or a raw value. */
export type StyleValue = string | number;

/** "desktop" (base), the built-in "tablet" + "phone", or a custom breakpoint id (project.breakpoints). */
export type Breakpoint = "desktop" | "tablet" | "phone" | (string & {});
export const BREAKPOINT_MAX: Record<Exclude<Breakpoint, "desktop">, number> = { tablet: 1023, phone: 599 };

export interface Gradient { angle: number; from: StyleValue; to: StyleValue }

export interface StyleTokens {
  direction?: "row" | "column";
  wrap?: boolean;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between" | "around";
  gap?: StyleValue;
  padding?: StyleValue;
  paddingX?: StyleValue;
  paddingY?: StyleValue;
  margin?: StyleValue;
  width?: StyleValue;
  maxWidth?: StyleValue;
  minHeight?: StyleValue;
  background?: StyleValue;
  color?: StyleValue;
  radius?: StyleValue;
  border?: StyleValue;
  shadow?: StyleValue;
  fontSize?: StyleValue;
  fontWeight?: number;
  textAlign?: "left" | "center" | "right";
  columns?: number;
  // ---- pro styles ----
  height?: StyleValue;
  minWidth?: StyleValue;
  maxHeight?: StyleValue;
  marginTop?: StyleValue;
  /** Left + right margin ("auto" centres a layer with a max width). v1.0d */
  marginX?: StyleValue;
  paddingTop?: StyleValue;
  paddingBottom?: StyleValue;
  /** Grids: space between rows / columns when they differ. v1.0d */
  rowGap?: StyleValue;
  columnGap?: StyleValue;
  /** Text wrapping: "balance" evens out headline lines, "pretty" avoids lonely last words. v1.0d */
  textWrap?: "wrap" | "nowrap" | "balance" | "pretty";
  /** Cut text after this many lines with "…". v1.0d */
  lineClamp?: number;
  /** Layers that clicks pass through (overlays, decorations). v1.0d */
  clickThrough?: boolean;
  marginBottom?: StyleValue;
  position?: "relative" | "absolute" | "sticky" | "fixed";
  top?: StyleValue;
  right?: StyleValue;
  bottom?: StyleValue;
  left?: StyleValue;
  zIndex?: number;
  overflow?: "visible" | "hidden" | "auto";
  opacity?: number;
  rotate?: number;
  scale?: number;
  blur?: number;
  backdropBlur?: number;
  // ---- 3D (v0.9a) ----
  rotateX?: number;
  rotateY?: number;
  skewX?: number;
  skewY?: number;
  /** Depth for this layer's children (px); 3D-rotated children look closer or further away. */
  perspective?: number;
  transformOrigin?: "center" | "top" | "bottom" | "left" | "right" | "top left" | "top right" | "bottom left" | "bottom right";
  /** Children keep their own 3D position (needed for flip cards). */
  preserve3d?: boolean;
  /** Hide the back when flipped over. */
  backfaceHidden?: boolean;
  borderWidth?: number;
  borderColor?: StyleValue;
  borderStyle?: "solid" | "dashed" | "dotted";
  gradient?: Gradient;
  backgroundImage?: string;
  backgroundSize?: "cover" | "contain" | "auto";
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline" | "line-through";
  aspectRatio?: string;
  cursor?: "default" | "pointer";
  /** Align this layer inside its parent stack (cross axis). */
  alignSelf?: "start" | "center" | "end" | "stretch";
  // ---- grid (v0.6) ----
  /** Auto-fit columns: as many as fit at this minimum width (px). Overrides `columns`. */
  gridMin?: number;
  /** Height of each grid row (auto rows). */
  rowHeight?: StyleValue;
  /** Fill gaps left by spanning items. */
  dense?: boolean;
  /** Grid children: span this many columns / rows. Desktop spans switch off on smaller screens unless set there. */
  colSpan?: number;
  rowSpan?: number;
  // ---- effects + text (v0.6b) ----
  /** Filters in %, except hueRotate (deg). */
  brightness?: number;
  contrast?: number;
  saturate?: number;
  grayscale?: number;
  sepia?: number;
  hueRotate?: number;
  invert?: number;
  blend?: "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "difference" | "luminosity";
  /** Fill the text with the layer's gradient. */
  gradientText?: boolean;
  textStroke?: number;
  textStrokeColor?: StyleValue;
  /** "soft" | "strong" | "glow" or a raw CSS text-shadow. */
  textShadow?: string;
  objectPosition?: "center" | "top" | "bottom" | "left" | "right";
  /** Extra raw CSS declarations (advanced). */
  css?: string;
  // ---- v0.8 ----
  /** Font for this layer: "family.body", "family.heading" or a CSS font stack ("'Playfair Display', Georgia, serif"). */
  fontFamily?: string;
  /** Hide on this breakpoint (only meaningful inside responsive overrides or as a base). */
  hidden?: boolean;
  // ---- v0.8b ----
  /** Several shadows, outer or inner (inset). Wins over `shadow`. */
  shadows?: ShadowLayer[];
  /** Fade or shape the layer with a mask. "image" uses maskImage. */
  mask?: MaskPreset;
  maskImage?: string;
  maskSize?: "cover" | "contain";
  /** Variable font axes, e.g. { wght: 650, wdth: 90, opsz: 32 }. */
  fontAxes?: Record<string, number>;
  /** Grid: named areas, one row per line or separated by "/", e.g. "hero hero side / a b side". "." = empty cell. */
  gridAreas?: string;
  /** Grid child: the named area it fills. */
  gridArea?: string;
  // ---- v1.0e: every other CSS property (schema in cssprops.ts) ----
  textDirection?: StyleValue;
  display?: StyleValue;
  boxSizing?: StyleValue;
  float?: StyleValue;
  clear?: StyleValue;
  visibility?: StyleValue;
  isolation?: StyleValue;
  inset?: StyleValue;
  containerType?: StyleValue;
  containerName?: StyleValue;
  writingMode?: StyleValue;
  flexGrow?: StyleValue;
  flexShrink?: StyleValue;
  flexBasis?: StyleValue;
  order?: StyleValue;
  justifySelf?: StyleValue;
  justifyItems?: StyleValue;
  alignContent?: StyleValue;
  placeItems?: StyleValue;
  gridAutoFlow?: StyleValue;
  gridTemplateColumns?: StyleValue;
  gridTemplateRows?: StyleValue;
  gridColumn?: StyleValue;
  gridRow?: StyleValue;
  gridAutoColumns?: StyleValue;
  marginLeft?: StyleValue;
  marginRight?: StyleValue;
  paddingLeft?: StyleValue;
  paddingRight?: StyleValue;
  marginY?: StyleValue;
  minBlockSize?: StyleValue;
  objectFit?: StyleValue;
  objectPositionRaw?: StyleValue;
  resize?: StyleValue;
  overflowX?: StyleValue;
  overflowY?: StyleValue;
  scrollSnapType?: StyleValue;
  scrollSnapAlign?: StyleValue;
  scrollSnapStop?: StyleValue;
  scrollBehavior?: StyleValue;
  scrollMarginTop?: StyleValue;
  scrollPadding?: StyleValue;
  overscrollBehavior?: StyleValue;
  scrollbarWidth?: StyleValue;
  scrollbarColor?: StyleValue;
  scrollbarGutter?: StyleValue;
  borderTopWidth?: StyleValue;
  borderRightWidth?: StyleValue;
  borderBottomWidth?: StyleValue;
  borderLeftWidth?: StyleValue;
  borderStyleAll?: StyleValue;
  borderTopColor?: StyleValue;
  borderBottomColor?: StyleValue;
  borderImage?: StyleValue;
  outlineWidth?: StyleValue;
  outlineStyle?: StyleValue;
  outlineColor?: StyleValue;
  outlineOffset?: StyleValue;
  radiusTopLeft?: StyleValue;
  radiusTopRight?: StyleValue;
  radiusBottomRight?: StyleValue;
  radiusBottomLeft?: StyleValue;
  cornerShape?: StyleValue;
  backgroundPosition?: StyleValue;
  backgroundRepeat?: StyleValue;
  backgroundAttachment?: StyleValue;
  backgroundClip?: StyleValue;
  backgroundOrigin?: StyleValue;
  backgroundBlend?: StyleValue;
  backgroundLayers?: StyleValue;
  backgroundSizeRaw?: StyleValue;
  whiteSpace?: StyleValue;
  wordBreak?: StyleValue;
  overflowWrap?: StyleValue;
  hyphens?: StyleValue;
  textIndent?: StyleValue;
  textOverflow?: StyleValue;
  textAlignLast?: StyleValue;
  textJustify?: StyleValue;
  textDecorationColor?: StyleValue;
  textDecorationStyle?: StyleValue;
  textDecorationThickness?: StyleValue;
  textUnderlineOffset?: StyleValue;
  textUnderlinePosition?: StyleValue;
  wordSpacing?: StyleValue;
  verticalAlign?: StyleValue;
  textOrientation?: StyleValue;
  caretColor?: StyleValue;
  selectionColor?: StyleValue;
  textEmphasis?: StyleValue;
  tabSize?: StyleValue;
  fontVariantNumeric?: StyleValue;
  fontVariantCaps?: StyleValue;
  fontKerning?: StyleValue;
  fontFeatures?: StyleValue;
  fontSmoothing?: StyleValue;
  fontOpticalSizing?: StyleValue;
  fontStretch?: StyleValue;
  textRendering?: StyleValue;
  initialLetter?: StyleValue;
  listStyleType?: StyleValue;
  listStylePosition?: StyleValue;
  columnCount?: StyleValue;
  columnWidth?: StyleValue;
  columnRule?: StyleValue;
  columnSpan?: StyleValue;
  breakInside?: StyleValue;
  clipPath?: StyleValue;
  dropShadow?: StyleValue;
  backdropBrightness?: StyleValue;
  backdropSaturate?: StyleValue;
  blendRaw?: StyleValue;
  maskRaw?: StyleValue;
  transformRaw?: StyleValue;
  translateRaw?: StyleValue;
  filterRaw?: StyleValue;
  viewTransitionName?: StyleValue;
  imageRendering?: StyleValue;
  backfaceRaw?: StyleValue;
  perspectiveOrigin?: StyleValue;
  fill?: StyleValue;
  stroke?: StyleValue;
  strokeWidth?: StyleValue;
  strokeLinecap?: StyleValue;
  strokeLinejoin?: StyleValue;
  strokeDasharray?: StyleValue;
  vectorEffect?: StyleValue;
  cursorKind?: StyleValue;
  userSelect?: StyleValue;
  touchAction?: StyleValue;
  pointerEvents?: StyleValue;
  accentColor?: StyleValue;
  appearance?: StyleValue;
  contentVisibility?: StyleValue;
  containIntrinsicSize?: StyleValue;
  contain?: StyleValue;
  willChange?: StyleValue;
}

/** One box shadow. `color` is a token or any CSS color. */
export interface ShadowLayer { x: number; y: number; blur: number; spread: number; color: StyleValue; inset?: boolean }

export type MaskPreset = "fade-bottom" | "fade-top" | "fade-left" | "fade-right" | "fade-x" | "fade-y" | "vignette" | "circle" | "image";

/** Responsive overrides: built-in tablet + phone, plus any custom breakpoint id. */
export type ResponsiveStyles = { tablet?: StyleTokens; phone?: StyleTokens; [breakpoint: string]: StyleTokens | undefined };

/** State styles for hover/press. */
export interface InteractionStyle {
  background?: StyleValue;
  color?: StyleValue;
  borderColor?: StyleValue;
  shadow?: StyleValue;
  opacity?: number;
  scale?: number;
  rotate?: number;
  y?: number;
  /** Sideways move in px (hover nudges, "pressed" sticker buttons). v1.0d */
  x?: number;
}

export type AppearPreset = "fade" | "slideUp" | "slideDown" | "slideLeft" | "slideRight" | "scale" | "blur";

export interface Effects {
  hover?: InteractionStyle;
  press?: InteractionStyle;
  /** Transition for hover/press in ms. */
  transition?: number;
  appear?: {
    preset: AppearPreset; duration: number; delay: number; distance?: number;
    /** A custom animation from the Motion library instead of the preset (v0.9a). */
    animation?: string;
    /** Text layers: reveal word by word, letter by letter or line by line (v0.9a). */
    split?: "words" | "letters" | "lines";
    /** Delay between each word / letter / line, ms. */
    stagger?: number;
    /** Order pieces reveal in: from the start (default), the end, the centre, the edges or random. v1.0e */
    staggerFrom?: "start" | "end" | "center" | "edges" | "random";
    /** Play again every time it scrolls back into view. v1.0e */
    repeat?: boolean;
    /** Plays when it scrolls out of view (implies repeat): library id or "cat:<catalog id>". v1.0e */
    exit?: string;
    /** How much of it must be on screen before it plays, 0..1 (default .12). v1.0e */
    threshold?: number;
    /** Wait for: scrolling into view (default), the page load, or its parent's appear. v1.0e */
    trigger?: "view" | "load";
  };
  /** Scroll parallax speed, -1..1 (0 = off). */
  parallax?: number;
  /** Keyboard focus (inputs + buttons): applies while focused. */
  focus?: InteractionStyle;
  /** Applies while the button / input is disabled. */
  disabled?: InteractionStyle;
  /** Links + nav items: applies while the link points at the open page. */
  current?: InteractionStyle;
  // ---- motion (v0.9a) ----
  /** Easing for hover / press / focus transitions (default: smooth). */
  easing?: Easing;
  /** Plays on repeat: a preset or a custom animation. */
  loop?: LoopFx;
  /** Values that follow the scroll position (scrubbed). */
  scroll?: ScrollFx;
  /** Pins this layer for `length` screens while you scroll through it; children with scroll effects follow the scene. */
  scene?: { length: number };
  /** Reacts to the pointer: 3D tilt, magnetic pull or follow. */
  pointer?: PointerFx;
  /** Can be dragged around (Preview + published app). */
  drag?: DragFx;
  /** What the custom cursor does over this layer. */
  cursor?: { label?: string; scale?: number; hide?: boolean };
  // ---- v1.0e ----
  /** Plays an animation while hovered / pressed / focused (library id or "cat:<catalog id>"). */
  hoverAnimation?: AnimRef;
  pressAnimation?: AnimRef;
  focusAnimation?: AnimRef;
  /** Plays when a "Control a layer" step (or a modal / menu closing) hides it, before it disappears. */
  exit?: AnimRef;
  /** Plays when a "Control a layer" step shows it. */
  enter?: AnimRef;
  /** Children appear one after another (each child's own appear, or this preset), ms between each. */
  stagger?: { gap: number; animation?: string; duration?: number; from?: "start" | "end" | "center" | "edges" | "random" };
  /** Smoothly animates size + position changes (layout animation, FLIP) when content or breakpoint changes. */
  layout?: { duration: number; easing?: Easing };
  /** Scroll-driven CSS animation (no JS): any animation scrubbed by the page scroll or this layer's view progress. */
  scrollTimeline?: { animation: string; source: "view" | "page"; range?: string };
  /** CSS view-transition-name: morphs into the layer with the same name on the next page (shared element transition). */
  morphName?: string;
}

/** One played animation: a library id or "cat:<catalog id>", with optional timing overrides. */
export interface AnimRef { animation: string; duration?: number; delay?: number; iterations?: number | "infinite"; easing?: Easing }

/** A per-breakpoint effects override: any effect replaced on that breakpoint (and narrower), null switches it off. v1.0e */
export type EffectsOverride = { [K in keyof Effects]?: Effects[K] | null };

export type LoopPreset = "pulse" | "float" | "spin" | "bounce" | "wiggle" | "breathe" | "shake" | "swing" | "custom";
export interface LoopFx { preset: LoopPreset; animation?: string; duration: number; delay?: number; easing?: Easing }
/** One scrubbed value, interpolated from `from` to `to` as the layer crosses the viewport from `start`% to `end`% (100 = bottom edge). */
export interface ScrollFx {
  from: MotionValues; to: MotionValues;
  start: number; end: number;
  /** "scene": follow the parent scroll scene's progress (start/end are % of the scene). */
  source?: "self" | "scene";
}
export interface PointerFx { kind: "tilt" | "magnetic" | "follow"; strength: number; glare?: boolean }
export interface DragFx { axis: "x" | "y" | "both"; bounds: "parent" | "none"; snapBack?: boolean }

export interface Node {
  id: string;
  /** Must exist in the Block Registry, e.g. "element.text", "layout.stack", "block.hero". */
  type: string;
  props: Record<string, unknown>;
  style?: StyleTokens;
  /** Prop name -> binding path. "data.<collection>" or "state.<key>". */
  bind?: Record<string, string>;
  children?: Node[];
  /** Restrict to platforms. Omitted = everywhere. */
  visibleOn?: Platform[];
  /** Custom layer name shown in the builder. */
  name?: string;
  /** Per-breakpoint style overrides. Desktop = base `style`; wider breakpoints cascade into narrower ones. */
  responsive?: ResponsiveStyles;
  effects?: Effects;
  /** Per-breakpoint effects (cascade like styles): turn an effect off on phones, slow it on tablets… v1.0e */
  responsiveEffects?: { [breakpoint: string]: EffectsOverride | undefined };
  /** Locked layers can't be picked on the canvas (still editable from Layers). */
  locked?: boolean;
  /** Reusable style classes applied to this layer (ids into project.styles). Layer styles win over class styles. */
  classes?: string[];
  /** Only render when these rules pass (form fields, state, CMS item). */
  visibleIf?: Condition[];
  visibleMatch?: "all" | "any";
  /** Buttons + inputs: disabled while these rules pass. */
  disabledIf?: Condition[];
  disabledMatch?: "all" | "any";
  /** Extra CSS rules for this layer: any selector relative to it, optionally inside @media / @container / @supports (v0.9b). */
  rules?: CssRule[];
  /** Style values computed by formulas while the app runs: { opacity: "item.done ? 0.4 : 1" } (v0.9b). */
  styleBind?: Record<string, string>;
}

/** A reusable style class (Webflow-style). Text styles are classes with kind "text". */
export interface StyleClass {
  id: string;
  name: string;
  kind?: "text" | "style";
  style: StyleTokens;
  responsive?: ResponsiveStyles;
}

/** Named color token. Referenced as "color.<id>" like the theme colors. */
export interface Swatch { id: string; name: string; value: string }

export interface Page {
  id: string;
  name: string;
  route: string;
  root: Node;
  meta?: PageMeta;
  /** CMS page: one page per record of this collection. Route must have one param, e.g. /blog/:slug */
  collection?: string;
  /** Actions that run on page load, timers or scroll depth. */
  triggers?: Trigger[];
  /** Members-only page. Omitted = everyone can open it. */
  access?: PageAccess;
  /** Custom canvas guides (px from the frame's left / top edge). */
  guides?: { v?: number[]; h?: number[] };
}

/** SEO + sharing for one page. CMS pages can use {field} placeholders from their item. */
export interface PageMeta {
  title?: string;
  description?: string;
  /** Social share image (asset ref or URL). Falls back to the site's. */
  ogImage?: string;
  /** Full URL of the original if this page is a copy. */
  canonical?: string;
  /** Keep this page out of search engines and the sitemap. */
  noindex?: boolean;
  /** JSON-LD structured data, as JSON text. */
  schema?: string;
  /** Extra tags for this page's <head> (HTML). */
  head?: string;
}

/** Who can open a page: any signed-in member, or only these roles. */
export interface PageAccess { roles?: string[] }

// ---------- Components ----------

/** Where a component prop's value flows inside the master. */
export interface PropTarget {
  nodeId: string;
  /**
   * "prop": sets node.props[path]; "visible": false hides the node;
   * "style": a color that overrides node.style[path] (background | color | borderColor) through a CSS variable;
   * "slot": instances drop their own layers into this layout (replacing its default children).
   */
  kind: "prop" | "visible" | "style" | "slot";
  path: string;
}

export type ComponentPropType = "text" | "image" | "link" | "number" | "boolean" | "option" | "icon" | "color" | "slot";

export interface ComponentProp {
  /** Identifier used in exported code, e.g. "title". */
  key: string;
  label: string;
  type: ComponentPropType;
  targets: PropTarget[];
  /** Only used for "boolean" (visibility) props. Text/image/link/number defaults are the master's own values. */
  default?: unknown;
  /** "option" props: the allowed values (copied from the target's enum). */
  options?: string[];
}

export interface VariantDef {
  id: string;
  name: string;
  /** Master node id -> style overrides in this variant. */
  styles: Record<string, StyleTokens>;
  /**
   * Interactive state instead of a pickable variant: hover / pressed while pointed at, active when the instance is
   * marked active (or its link is the open page), disabled when marked disabled, container when the component is at most `maxWidth` wide.
   */
  state?: "hover" | "pressed" | "active" | "disabled" | "container";
  /** state "container": applies while the component is at most this many px wide (container query). */
  maxWidth?: number;
  /** How copies animate into this variant (falls back to the component's transition). v0.9a */
  transition?: VariantTransition;
}

export interface VariantTransition { duration?: number; easing?: Easing }

/** An event a component fires from inside (an "Emit event" step); each instance wires it to an action. */
export interface ComponentEvent { key: string; label: string }

export interface ComponentDef {
  id: string;
  name: string;
  root: Node;
  props: ComponentProp[];
  variants: VariantDef[];
  /** Duration (ms) of the animation between variants and interactive states. Default 200. */
  transition?: number;
  /** Easing of that animation (default smooth). v0.9a */
  easing?: Easing;
  /** "off": copies snap between variants instead of animating. v0.9a */
  variantMotion?: "off";
  /** Layers that end up somewhere else in the new variant glide there (FLIP), not just restyle. v0.9a */
  layoutMotion?: boolean;
  /** Events instances can wire to actions (v0.8b). */
  events?: ComponentEvent[];
  /** Came from the shared library: which entry + which version. */
  /** v0.8b linked library item · v2.5f its library, the master's fingerprint when it last matched, a version you chose to skip */
  library?: { id: string; version: number; lib?: string; hash?: string; skip?: number };
}

export interface Theme {
  id: string;
  name: string;
  colors: Record<"primary" | "onPrimary" | "secondary" | "background" | "surface" | "text" | "muted" | "border" | "accent", string>;
  typography: {
    fontFamily: string;
    headingFamily: string;
    scale: Record<"xs" | "sm" | "md" | "lg" | "xl" | "xxl" | "display", number>;
  };
  /** space.0 .. space.N in px */
  spacing: number[];
  radius: Record<"none" | "sm" | "md" | "lg" | "full", number>;
  shadows: Record<"none" | "sm" | "md" | "lg", string>;
  /** Extra named colors (color styles). */
  swatches?: Swatch[];
  /** Fluid scaling (v0.9b): the screen widths fluid sizes grow between, and how much the spacing + type scales shrink on phones. */
  fluid?: FluidScale;
}

/** from/to: screen widths (px) fluid sizes grow between. space/type: 0.3–1, how much of the scale above 8px (space) / 16px (type) phones keep. */
export interface FluidScale { from?: number; to?: number; space?: number; type?: number }

export type FieldType = "text" | "longText" | "number" | "currency" | "boolean" | "image" | "date" | "email" | "url"
  | "richText" | "gallery" | "file" | "color" | "option" | "reference" | "multiReference" | "slug";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** "option": the choices. */
  options?: string[];
  /** "reference" / "multiReference": the collection it points at. */
  collection?: string;
  /** "slug": the field it's generated from. */
  from?: string;
  /** Different value per language (stored as "<key>@<locale>" on rows). */
  localized?: boolean;
}

export interface Collection {
  id: string;
  name: string;
  fields: Field[];
  seed?: Record<string, unknown>[];
  /** v2.3a: readable as JSON at /api/cms/<slug> on the published site (published rows only). */
  api?: boolean;
  /** v2.4a: records live in Wren Database (people using the app can add + change them) instead of the project. */
  storage?: "wren";
  /** v2.4a: who may see / add / change / delete records (checked on the database server). */
  rules?: DbRules;
}

/** v2.4a Wren Database rules. "owner" = the signed-in person who added the record. */
export type DbWho = "everyone" | "signedIn" | "owner" | "roles" | "nobody";
export interface DbRule { who: DbWho; roles?: string[] }
export interface DbRules { read: DbRule; create: DbRule; update: DbRule; delete: DbRule }

export type StateType = "number" | "string" | "boolean" | "list" | "object";

/** One field of an object variable (or of each item in a list of records). */
export interface VarField { key: string; label?: string; type: "string" | "number" | "boolean" }

export interface StateVar {
  key: string;
  type: StateType;
  initial: unknown;
  /** Objects + lists of records: the fields each value has (v0.9b). */
  fields?: VarField[];
  /** Lists: what each item is. Records ("object", the default) have fields; or plain text / numbers / yes-no. */
  item?: "object" | "string" | "number" | "boolean";
  /** Remember the value between visits: on this device ("local") or for this tab ("session"). */
  persist?: "local" | "session";
  /** v1.0j: filled from a live data source (a sheet, an Airtable table, a Notion database, a Supabase / Firestore table). */
  source?: { service: string; label: string; connection: string; endpoint: string };
}

/**
 * A visibility / branch rule. `source` is a reference: "state.cart", "field.email" (form values),
 * "item.price" (CMS item) or "event.name" (action input). "formula" ops evaluate `value` as a formula.
 */
export interface Condition {
  source: string;
  op: "is" | "isNot" | "contains" | "gt" | "lt" | "empty" | "notEmpty" | "isTrue" | "isFalse" | "formula";
  value?: string;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Step =
  | { kind: "navigate"; to: string }
  | { kind: "openUrl"; url: string; newTab?: boolean }
  /** `formula: true` = value is a formula, e.g. "count * 2" or "concat(first, ' ', last)". */
  | { kind: "setState"; key: string; value: unknown; formula?: boolean }
  | { kind: "toggleState"; key: string }
  | { kind: "increment"; key: string; by?: number }
  | { kind: "appendItem"; key: string; from: "event" }
  | { kind: "clearState"; key: string }
  | { kind: "showToast"; message: string }
  | { kind: "submitForm"; integration?: string; endpoint?: string }
  // ---- v0.7 ----
  | { kind: "if"; rules: Condition[]; match?: "all" | "any"; then: Step[]; else: Step[] }
  | { kind: "wait"; ms: number }
  /** `times` is a number or a formula. */
  | { kind: "repeat"; times: string; steps: Step[] }
  /** Section anchor id, or "top". */
  | { kind: "scrollTo"; target: string }
  /** Text with {formula} placeholders. */
  | { kind: "copyText"; text: string }
  | { kind: "openModal"; modal: string }
  /** No modal = close whichever is open. */
  | { kind: "closeModal"; modal?: string }
  | { kind: "setVariant"; instance: string; variant: string }
  /** v1.0: `connection` + `endpoint` call a saved request (auth + secrets handled for you); `inputs` fill its {params} (formulas). */
  | { kind: "apiRequest"; method: HttpMethod; url: string; body?: string; headers?: { key: string; value: string }[]; map?: { path: string; key: string }[]; onError?: Step[]; connection?: string; endpoint?: string; inputs?: { key: string; value: string }[] }
  // ---- v0.7b ----
  /** OAuth sign-in with this provider; no provider = open the sign-in page. */
  | { kind: "signIn"; provider?: AuthProviderId }
  | { kind: "signOut" }
  // ---- v1.0l: analytics ----
  /** Send an analytics event (Wren Analytics, plus GA4 / Plausible when they're on). Props are formulas. */
  | { kind: "track"; event: string; props?: { key: string; value: string }[] }
  /** Inside a component: fire one of its events (the instance decides what happens). */
  | { kind: "emitEvent"; event: string }
  /** Run an animation from the Motion library on a layer (or stop it). */
  | { kind: "playAnimation"; target: string; animation: string; mode?: "play" | "reverse" | "stop" }
  // ---- v0.9b: lists + objects (values are formulas; inside a repeater "item" + "index" are the current row) ----
  /** Add an item: records take one formula per field, plain lists one formula. */
  | { kind: "addItem"; key: string; fields?: { key: string; value: string }[]; value?: string; at?: "start" | "end" }
  /** Remove the item at `index` (a formula, "index" = the tapped row). */
  | { kind: "removeItem"; key: string; index: string }
  /** Change the item at `index`: one field of it (records) or the whole item. */
  | { kind: "updateItem"; key: string; index: string; field?: string; value: string }
  /** Set one field of an object variable. */
  | { kind: "setField"; key: string; field: string; value: string }
  /** Do something to a layer: focus / blur / click / select a field, play / pause / toggle / mute media, scroll to it. */
  | { kind: "element"; target: string; op: "focus" | "blur" | "click" | "select" | "play" | "pause" | "toggle" | "mute" | "scrollIntoView" | "show" | "hide" | "toggleShow" }
  /** Run another action (reusable logic). `input` is a formula its steps read as event. */
  | { kind: "runAction"; action: string; input?: string }
  // ---- v1.0b-2: MCP ----
  /** Use a tool from a connected MCP server. `args` are formulas, one per tool parameter; `map` saves parts of the result (structured content, or the text parsed as JSON). */
  | { kind: "mcpTool"; connection: string; tool: string; args?: { key: string; value: string }[]; map?: { path: string; key: string }[]; onError?: Step[] }
  // ---- v1.0c: commerce (the cart lives in the "cart" + "order" variables the store creates) ----
  /** `product` / `variant` / `qty` are formulas; in a product grid "event.id" is the tapped product. */
  | { kind: "addToCart"; product: string; variant?: string; qty?: string }
  /** `line` is a formula: the row index ("index" inside the cart repeater). qty 0 removes it. */
  | { kind: "updateCart"; line: string; qty: string }
  /** `finish`: on the thank-you page, confirm the payment first (PayPal capture) and only empty a paid cart. */
  | { kind: "clearCart"; finish?: boolean }
  /** Coupon code (formula); blank removes the coupon. */
  | { kind: "applyCoupon"; code: string }
  /** Country / region / shipping choice for tax + shipping (formulas). */
  | { kind: "setShipping"; country?: string; region?: string; rate?: string }
  /** Pay: reprices on the server, then Stripe Checkout / Razorpay / PayPal. No provider = the first switched on. */
  | { kind: "checkout"; provider?: PaymentProvider; email?: string; onError?: Step[] }
  /** The signed-in buyer's paid orders (Supabase sign-in + supabase/wren-store.sql) into a list variable. */
  | { kind: "loadOrders"; key: string }
  /** v2.4d Wren Database: records of a live collection into a list variable (where = field equals formula). */
  | { kind: "dbLoad"; collection: string; key: string; mine?: boolean; where?: { field: string; value: string }[]; search?: string; sort?: string; dir?: "asc" | "desc"; limit?: number; onError?: Step[] }
  /** Add a record; `key` (optional) keeps the new record (with its id) in an object variable. */
  | { kind: "dbAdd"; collection: string; fields: { key: string; value: string }[]; key?: string; onError?: Step[] }
  /** Change fields of a record (id is a formula: item.id in a list). */
  | { kind: "dbUpdate"; collection: string; id: string; fields: { key: string; value: string }[]; onError?: Step[] }
  | { kind: "dbDelete"; collection: string; id: string; onError?: Step[] }
  // ---- v1.1k device features (phones, tablets + the website where browsers allow) ----
  /** Take a photo or pick one from the library; its address goes into a text variable. */
  | { kind: "takePhoto"; key: string; source?: "camera" | "library"; onError?: Step[] }
  /** Where the device is now: { lat, lng, accuracy } into an object variable. */
  | { kind: "getLocation"; key: string; onError?: Step[] }
  /** A tap felt in the hand. */
  | { kind: "haptic"; style: HapticStyle }
  /** Face ID / Touch ID / fingerprint (or the device passcode): then-steps when it's really them. */
  | { kind: "biometric"; reason: string; then: Step[]; else: Step[] }
  /** A notification on this device, now or after a delay (seconds, formula). */
  | { kind: "sendNotification"; title: string; body?: string; delay?: string }
  /** The system share sheet (Messages, WhatsApp, Mail…). */
  | { kind: "share"; text?: string; url?: string; title?: string }
  /** v1.1k-3: ask to send push notifications and register this device (topics: comma-separated, formulas allowed). */
  | { kind: "enablePush"; topics?: string; onError?: Step[] }
  | { kind: "disablePush" }
  // ---- v2.1a: backend workflows ----
  /** Run a backend workflow on the app's server and save parts of its reply (`input` is a formula sent as its event). */
  | { kind: "runFlow"; flow: string; input?: string; map?: { path: string; key: string }[]; onError?: Step[] }
  /** Backend only: keep a value for later steps (read as vars.<name> or just <name>). */
  | { kind: "flowSet"; name: string; value: string }
  /** Backend only: send an email through the project's email settings ({formulas} in every field). */
  | { kind: "sendEmail"; to: string; subject: string; body: string; replyTo?: string }
  /** Backend only: push notification to a topic or one person's devices (by email), "" = everyone. */
  | { kind: "sendPush"; title: string; body?: string; topic?: string; email?: string; url?: string }
  /** Backend only: what the webhook / call answers (status + body, both with {formulas}). The first Reply wins; the workflow keeps going. */
  | { kind: "respond"; status?: string; body: string; json?: boolean }
  /** Backend only: a line in the workflow's log. */
  | { kind: "log"; message: string };
export type HapticStyle = "light" | "medium" | "heavy" | "success" | "warning" | "error" | "selection";
/** Why the app asks for each device permission (shown by iOS + Android). */
export type DevicePermission = "camera" | "photos" | "location" | "faceId" | "notifications";

/** Runs an action without a click: when a page opens, on a timer, or at a scroll depth. */
export interface Trigger {
  id: string;
  /** "change": whenever the `watch` formula's value changes (v0.9b). */
  kind: "load" | "timer" | "scroll" | "change";
  watch?: string;
  action: string;
  /** timer: delay / interval in ms */
  ms?: number;
  /** timer: keep repeating; scroll: fire every time the depth is crossed */
  repeat?: boolean;
  /** scroll: % of the page */
  percent?: number;
}

/** A form entry captured while previewing (exported apps post to the form's webhook). */
export interface Submission {
  id: string;
  form: string;
  at: string;
  page?: string;
  values: Record<string, unknown>;
}

/** An email a form sent while previewing (exported apps send it from api/form-email). */
export interface OutboxEmail {
  id: string;
  at: string;
  form: string;
  kind: "notify" | "autoReply";
  to: string;
  subject: string;
  body: string;
}

// ---------- Users + sign-in (v0.7b) ----------

export type AuthProviderId = "google" | "apple" | "github" | "microsoft" | "facebook" | "x" | "discord" | "linkedin" | "slack" | "gitlab" | "spotify" | "twitch";
export type AuthBackend = "supabase" | "firebase";

/** A fake account for Preview ("Preview as"). Exported apps only use these in demo mode. */
export interface TestUser { id: string; name: string; email: string; role: string; avatar?: string }

export interface AuthConfig {
  enabled: boolean;
  backend: AuthBackend;
  /** Public client settings only (project URL + anon key, Firebase web config). Secrets never live in the project. */
  config: Record<string, string>;
  /** OAuth sign-in buttons, in this order. OAuth comes first; the email/phone options are fallbacks. */
  providers: AuthProviderId[];
  fallback: { password: boolean; magicLink: boolean; emailCode: boolean; phone: boolean };
  allowSignUp: boolean;
  roles: string[];
  defaultRole: string;
  /** Gated pages send signed-out people here. */
  signInRoute: string;
  afterSignIn: string;
  afterSignOut: string;
  /** Page holding the reset-password block ("" = none). */
  resetRoute: string;
  testUsers: TestUser[];
}

/** How form emails are sent. OAuth (Gmail, Outlook) first; API keys / SMTP only as fallbacks. Secrets live in env vars. */
export type EmailProviderId = "gmail" | "outlook" | "resend" | "sendgrid" | "postmark" | "mailgun" | "smtp";
export interface EmailConfig { provider: EmailProviderId; from: string; fromName?: string; replyTo?: string }

export interface Action {
  id: string;
  name: string;
  steps: Step[];
}

export interface Logic {
  state: StateVar[];
  actions: Action[];
}

export interface IntegrationRef {
  /** Unique per project. Older projects used the provider id ("google-analytics", "webhook"). */
  id: string;
  /** Manifest id (rest, graphql, webhook, google-analytics…); defaults to `id`. */
  provider?: string;
  /** Shown in the studio + used for env var names ("Weather API" → WEATHER_API_KEY). */
  name?: string;
  /** Non-secret settings only. Secrets stay on the device (studio vault) or in env vars (exported apps). */
  config: Record<string, string>;
  /** Generic REST / GraphQL connections: base URL, auth style, saved requests (v1.0). MCP connections reuse it for the server URL + sign-in. */
  api?: ApiConnection;
  /** MCP server connections (v1.0b-2): the tools it offers, as last loaded. */
  mcp?: McpConnection;
}

/** One parameter of an MCP tool, read from its JSON Schema. */
export interface McpParam { key: string; type: "string" | "number" | "integer" | "boolean" | "object" | "array"; required?: boolean; description?: string; enum?: string[] }
export interface McpTool { name: string; title?: string; description?: string; params: McpParam[]; readOnly?: boolean; destructive?: boolean }
export interface McpConnection {
  tools: McpTool[];
  /** What the server called itself on connect. */
  server?: { name: string; version?: string };
  loadedAt?: string;
}

// ---------- Commerce (v1.0c) ----------

export type PaymentProvider = "stripe" | "razorpay" | "paypal";
export interface ProductOption { name: string; values: string[] }
export interface ProductVariant { id: string; options: Record<string, string>; price?: number; sku?: string; stock?: number | null; image?: string }
/** Prices are in minor units (paise, cents). stock null/undefined = unlimited. */
export interface Product {
  id: string;
  name: string;
  slug: string;
  description?: string;
  images: string[];
  price: number;
  compareAt?: number;
  kind: "physical" | "digital" | "subscription";
  /** subscription: billed every `interval` (with an optional free trial). */
  interval?: "week" | "month" | "year";
  trialDays?: number;
  /** digital: the file buyers get (asset:<id> or a URL), delivered after payment. */
  file?: string;
  sku?: string;
  stock?: number | null;
  options: ProductOption[];
  variants: ProductVariant[];
  taxable: boolean;
  weightGrams?: number;
  active: boolean;
}
export interface Coupon { code: string; kind: "percent" | "fixed" | "freeShipping"; amount: number; minSubtotal?: number; expires?: string; products?: string[]; active: boolean }
export interface TaxRate { country: string; region?: string; rate: number; name?: string; shipping?: boolean }
export interface ShippingRate { id: string; name: string; price: number; freeOver?: number; minDays?: number; maxDays?: number }
export interface ShippingZone { id: string; name: string; countries: string[]; rates: ShippingRate[] }
export interface StoreConfig {
  enabled: boolean;
  name: string;
  currency: string;
  products: Product[];
  coupons: Coupon[];
  tax: { inclusive: boolean; rates: TaxRate[] };
  shipping: { zones: ShippingZone[] };
  payments: PaymentProvider[];
  /** Where buyers land after paying / cancelling (page routes). */
  successPage: string;
  cancelPage: string;
  /** Country used until the buyer picks one. */
  defaultCountry: string;
  /** v2.5a: emails after a paid order, sent with Email settings ({order} {total} {items} {downloads} {store} {email}). */
  emails?: { receipt: boolean; receiptSubject?: string; receiptBody?: string; notify?: string };
  /** v2.5a: digital products: signed download links that expire after this many hours (default 72). */
  downloadHours?: number;
  /** v2.5a: where paid orders are kept: Supabase (tables + live stock) or Firebase (Firestore). */
  orders?: "supabase" | "firebase" | "none";
}
/** An order captured while previewing (exported apps get real ones from the payment webhooks). */
export interface PreviewOrder { id: string; at: string; provider: PaymentProvider | "test"; email?: string; total: number; currency: string; lines: { name: string; qty: number; total: number }[] }

/** The exported app's own MCP server (api/mcp): what agents may read + do in the published app. */
export interface AppMcpServer {
  enabled: boolean;
  /** Read tools + resources for these collections (ids). */
  collections: string[];
  /** Saved requests agents may call, as "connectionId:endpointId" (they run server-side with the app's secrets). */
  endpoints: string[];
  /** Page list + texts as a resource. */
  pages: boolean;
  /** Require MCP_TOKEN (Authorization: Bearer). On by default. Superseded by `access` (v2.6a) when that's set. */
  requireToken: boolean;
  /** v2.6a forms agents may fill in and send (form names), as submit_<form> tools. */
  forms?: string[];
  /**
   * v2.6a who may connect: "token" (MCP_TOKEN), "members" (the app's own signed-in members, OAuth 2.1 with a
   * one-tap Allow page), "both", or "open" (anyone). Unset = from requireToken.
   */
  access?: "token" | "members" | "both" | "open";
  /** members / both: only these roles may connect (empty = any signed-in member). */
  memberRoles?: string[];
}

/** How a connection signs its requests. The secret itself is never stored in the project. */
/** "connect": one-click OAuth through Wren Connect (Wren's own app; nothing to set up). */
export type ApiAuth = "none" | "bearer" | "header" | "query" | "basic" | "oauth2" | "connect";
export interface ApiConnection {
  baseUrl: string;
  auth: ApiAuth;
  /** header / query auth: the header or query parameter that carries the key (X-API-Key, api_key). */
  keyName?: string;
  /** Sent with every request (non-secret values only). */
  headers?: { key: string; value: string }[];
  /** OAuth 2 with your own app: public settings only (a client secret, if any, stays on the device / in env vars). */
  oauth?: { authorizeUrl: string; tokenUrl: string; clientId: string; scopes: string; pkce: boolean; userInfoUrl?: string; accountPath?: string };
  /** One-click: the Wren Connect provider + scopes it signs in with. */
  connect?: { provider: string; scopes: string[] };
  endpoints: ApiEndpoint[];
}
export interface ApiParam { key: string; type: "string" | "number" | "boolean"; example?: string; required?: boolean }
/** A saved request: called from actions ("API request" step) or loaded into a list variable (data source). */
export interface ApiEndpoint {
  id: string;
  name: string;
  method: HttpMethod;
  /** After the base URL, with {param} placeholders ("/users/{id}"). */
  path: string;
  query?: { key: string; value: string }[];
  headers?: { key: string; value: string }[];
  /** JSON body template with {param} placeholders (GraphQL: the variables). */
  body?: string;
  /** GraphQL connections: the query / mutation document. */
  graphql?: string;
  params: ApiParam[];
  /** Where the list sits in the reply ("data.items"); "" = the reply itself. */
  itemsPath?: string;
  /** Fields seen in the last test call (become list fields when used as a data source). */
  fields?: VarField[];
  /** v1.0j: turn the reply into plain records (sheet rows, Airtable / Notion / Firestore records). */
  shape?: ReplyShape;
}
export type ReplyShape = "rows" | "airtable" | "notion" | "firestore";

/** Hand-written code. Language-tagged because it does NOT survive language conversion automatically. */
/** v1.2a: the import report: every file + component, where it went, what's editable. */
export interface ImportReport {
  source: string;
  at: string;
  kind: "wren" | "react";
  items: { path: string; name?: string; outcome: "layers" | "component" | "code" | "kept" | "style" | "asset" | "skipped"; note: string }[];
  counts: { elements: number; components: number; code: number; pages: number; styles: number; assets: number; handlers: number; state: number };
  /** v1.2d: the last side-by-side check against the original. */
  verify?: VerifyReport;
}

/** v1.2d: original vs import, per address and screen width (0–1 scores) plus each control used in both. */
export interface VerifyReport { at: string; widths: number[]; score: number; pages: VerifyPage[] }
export interface VerifyPage { route: string; path: string; widths: VerifyWidth[]; steps: VerifyStep[]; error?: string }
export interface VerifyWidth { w: number; text: number; a11y: number; layout: number; styles: number; missing: string[]; extra: string[]; styleDiffs: string[]; a11yMissing: string[] }
export interface VerifyStep { what: string; ok: boolean; detail?: string }

/** v1.1w Git sync settings. The sign-in key stays on the device (vault), never in the project. */
export interface GitSync {
  provider: "github";
  owner: string;
  repo: string;
  branch: string;
  /** Folder inside the repo ("" = the top). */
  folder?: string;
  /** Signed in as (GitHub login). */
  account?: string;
  /** The Wren Connect server that holds the sign-in. */
  connectUrl?: string;
  /** Last commit Wren pushed or pulled. */
  lastSha?: string;
  lastAt?: string;
  lastFiles?: number;
  /** Push by itself a little while after edits. */
  auto?: boolean;
}

export interface CustomCode {
  id: string;
  name: string;
  language: LanguageId;
  source: string;
  status?: "ok" | "needs-rewrite";
}

// ---------- v0.8: assets, fonts, site + SEO ----------

export type AssetKind = "image" | "svg" | "font" | "video" | "file";

/** An uploaded file. Metadata lives in the project; the bytes live in the studio's asset store (IndexedDB). Props point at it as "asset:<id>". */
export interface Asset {
  id: string;
  /** File name shown in the asset manager, e.g. "hero.jpg". */
  name: string;
  kind: AssetKind;
  mime: string;
  /** Bytes. */
  size: number;
  width?: number;
  height?: number;
  /** AssetFolder id (omitted = top level). */
  folder?: string;
  /** Default alt text when this image is placed. */
  alt?: string;
  /** v1.0k: stock photos keep who took them + the licence. */
  credit?: AssetCredit;
  created: number;
}
export interface AssetCredit { author: string; authorUrl?: string; source: string; link: string; license: string; licenseUrl?: string }

export interface AssetFolder { id: string; name: string }

/** An uploaded font file registered as a font family. */
export interface CustomFont { id: string; family: string; asset: string; weight: number; style: "normal" | "italic" }

export interface Redirect { from: string; to: string; permanent?: boolean }

/** Site-wide SEO, sharing, icons, redirects and custom code. */
/** A prop a code component takes (shown in the Inspector for every copy). */
export interface CodeProp { key: string; label?: string; type: "string" | "number" | "boolean" | "color" | "enum"; default?: unknown; options?: string[] }

/** A React component written in code (JSX): placed like any layer, exported as src/code/<Name>.tsx (v0.9b). */
export interface CodeComponent {
  id: string;
  /** PascalCase, also the file + import name. */
  name: string;
  source: string;
  props: CodeProp[];
  /** v1.0o: added by a plugin block (the source is copied in, so the export never needs the plugin). */
  from?: { plugin: string; block: string; version: string };
  /**
   * v1.2a imported code: the component lives in an imported module (a path into project.codeFiles) and is that
   * module's `exportName` export. `source` holds the module's text (edits there win over codeFiles).
   */
  module?: string;
  exportName?: string;
}

/**
 * A CSS rule hanging off one layer. `selector` uses "&" for the layer ("&:hover", "&::before", "& > p",
 * ".dark &", "&[aria-expanded=true]"); without "&" it targets what's inside ("p" = "& p").
 */
export interface CssRule {
  id: string;
  selector: string;
  /** Wrapper at-rule: "@media (max-width: 600px)", "@container (min-width: 400px)", "@supports (display: grid)". */
  at?: string;
  /** Declarations: "content: ''; position: absolute; inset: 0". */
  css: string;
}

export interface SiteSettings {
  /** Site stylesheet: any CSS (selectors, @keyframes, @font-face, @layer, @media), loaded after everything else (v0.9b). */
  css?: string;
  /** Production URL, e.g. https://example.com. Needed for the sitemap, canonical and share links. */
  url?: string;
  /** "%s" is the page title, e.g. "%s | Acme". Not used on the home page. */
  titleTemplate?: string;
  description?: string;
  /** Default social share image (asset ref or URL). */
  ogImage?: string;
  /** Favicon + app icon (asset ref or URL). */
  favicon?: string;
  themeColor?: string;
  /** <html lang>, e.g. "en". */
  lang?: string;
  /** Generate sitemap.xml (default on; needs url). */
  sitemap?: boolean;
  /** Extra robots.txt lines. */
  robots?: string;
  redirects?: Redirect[];
  /** Page shown for unknown URLs (page id). */
  notFound?: string;
  /** HTML added to every page's <head> / end of <body>. */
  headCode?: string;
  bodyCode?: string;
}

/** v1.3d branches. */
export interface BranchOf { of: string; name: string; created: number; by: string; base: unknown }
export interface BranchRef { id: string; name: string; created: number; by: string; merged?: number }
/** v1.3c: who wrote a comment (their Wren account, or "you" when not signed in). */
export interface CommentAuthor { uid: string; name: string; email: string; picture?: string }
export interface CommentReply { id: string; author: CommentAuthor; text: string; created: number; edited?: number }
export interface CommentThread {
  id: string;
  /** The page it's on, and the layer it's pinned to (none: about the whole page). */
  page: string;
  node?: string;
  author: CommentAuthor;
  text: string;
  created: number;
  edited?: number;
  resolved?: { by: string; at: number };
  replies: CommentReply[];
  /** Emails @mentioned anywhere in the thread. */
  mentions?: string[];
}
export interface Project {
  id: string;
  name: string;
  /** Code components (v0.9b). */
  codeComponents?: CodeComponent[];
  schemaVersion: string;
  targets: Targets;
  theme: Theme;
  pages: Page[];
  data: { collections: Collection[]; submissions?: Submission[]; outbox?: OutboxEmail[]; orders?: PreviewOrder[]; /** v2.4a: this project's Wren Database (ids are public; access is by rules). */ database?: { id: string; base: string } };
  logic: Logic;
  integrations: IntegrationRef[];
  /** v1.0b-2: the exported app's own MCP server. */
  appMcp?: AppMcpServer;
  /** v1.0c: the store (products, coupons, tax, shipping, payments). */
  store?: StoreConfig;
  customCode: CustomCode[];
  /** v1.1w: Git sync (the export pushed to a GitHub repo, with the project file to bring back). */
  git?: GitSync;
  /** v1.3d: this project is a branch of another one (its main), forked from `base`. */
  branch?: BranchOf;
  /** v1.3d: branches made from this project (main keeps the list). */
  branches?: BranchRef[];
  /** v1.3c: review comments (threads pinned to layers or pages). Never exported into the app. */
  comments?: CommentThread[];
  /** v1.2a: imported source files kept as written (path → text), for code components that run from them. */
  codeFiles?: Record<string, string>;
  /** v1.2a: imported images those files import (path → asset id), copied back to that path on export. */
  codeAssets?: Record<string, string>;
  /** v1.2a: npm packages the imported code uses (name → version), added to the exported package.json. */
  codePackages?: Record<string, string>;
  /** v1.2a: what the last import did (shown in Settings → Code). */
  importReport?: ImportReport;
  /** Reusable components (masters). Instances are "component.instance" nodes. */
  components?: ComponentDef[];
  /** Reusable style classes + text styles. Order = precedence (later wins). */
  styles?: StyleClass[];
  /** Sign-in, members, roles and gated pages. */
  auth?: AuthConfig;
  /** Sending form notifications + auto-replies. */
  email?: EmailConfig;
  /** Uploaded images, SVGs, fonts, videos and files. */
  assets?: Asset[];
  assetFolders?: AssetFolder[];
  /** Uploaded font families. Google fonts need no entry: picking one is enough. */
  fonts?: CustomFont[];
  /** SEO, icons, redirects, custom code. */
  site?: SiteSettings;
  /** Custom breakpoints next to the built-in tablet + phone. */
  breakpoints?: BreakpointDef[];
  /** Languages + translations. */
  i18n?: I18nConfig;
  /** Animation library, page transitions, custom cursor, reduced motion. */
  motion?: MotionSettings;
  /** v1.0l: Wren Analytics, GA4 / Plausible, A/B experiments. */
  analytics?: AnalyticsConfig;
  /** v1.1j: how the phone + tablet apps move between screens (tabs, drawer, sheets, native title bars). */
  appNav?: AppNavConfig;
  /** v1.1k: your own words for the device permission prompts. */
  permissions?: Partial<Record<DevicePermission, string>>;
  /** v1.1k-2: keep working without a connection (remembered replies, form sends that wait). */
  offline?: OfflineConfig;
  /** v1.1k-3 push notifications from the app's server (Expo, APNs, FCM, Web Push). */
  push?: PushConfig;
  /** v1.1l: app icon, launch screen, home-screen name, version, bundle id. */
  app?: AppIdentity;
  /** v2.1a: backend workflows (webhooks, calls from the app's actions, scheduled jobs) run on the app's server. */
  backend?: BackendConfig;
  /** Bumped on every saved edit. */
  version: number;
}

// ---------- v0.8b ----------

/** A custom breakpoint: "max" applies at this width and below (desktop-first), "min" at this width and above (wide screens). */
export interface BreakpointDef { id: string; name: string; width: number; kind: "max" | "min" }

export interface LocaleDef { code: string; name: string; dir?: "ltr" | "rtl" }

/** Languages. The first locale is the default (no URL prefix); others live under /<code>/…. */
export interface I18nConfig {
  locales: LocaleDef[];
  /** locale → key → text. Keys: "<nodeId>.<prop>", "<instanceId>.values.<prop>", "page.<pageId>.title" / ".description", "site.description". */
  strings: Record<string, Record<string, string>>;
}

// ---------- v0.9a: motion ----------

export type EasingPreset = "linear" | "ease" | "easeIn" | "easeOut" | "easeInOut" | "smooth" | "snappy" | "back" | "bounce";
export interface SpringEasing { type: "spring"; stiffness: number; damping: number; mass?: number }
export interface BezierEasing { type: "bezier"; x1: number; y1: number; x2: number; y2: number }
export type Easing = EasingPreset | SpringEasing | BezierEasing;

/** Animatable values. x/y in px, rotations + skew in deg, blur + radius in px, scale is a factor. */
export interface MotionValues {
  opacity?: number; x?: number; y?: number; scale?: number; scaleX?: number; scaleY?: number;
  rotate?: number; rotateX?: number; rotateY?: number; skewX?: number; skewY?: number;
  blur?: number; radius?: number; background?: string; color?: string;
  // ---- v1.0e: everything CSS can animate ----
  /** Move by a % of the layer's own size (slides that travel exactly their width / height). */
  xp?: number; yp?: number;
  /** Depth move (px, needs perspective). */
  z?: number;
  /** Perspective applied to this layer's own 3D moves (px). */
  perspective?: number;
  /** Filters: %, hue in degrees. */
  brightness?: number; contrast?: number; saturate?: number; grayscale?: number; hue?: number; sepia?: number; invert?: number;
  /** Shape reveal: any CSS clip-path ("inset(0 100% 0 0)", "circle(0% at 50% 50%)"…). */
  clip?: string;
  /** Box shadow (any CSS shadow, tokens allowed). */
  shadow?: string;
  /** Text glow / shadow. */
  textShadow?: string;
  borderColor?: string;
  /** Background position, e.g. "0% 50%" (moving gradients, shimmer). */
  bgPos?: string;
  /** Background size, e.g. "200% 200%". */
  bgSize?: string;
  letterSpacing?: number;
  wordSpacing?: number;
  /** SVG lines: how much of each path is drawn, 0..1. */
  draw?: number;
  /** SVG fill / stroke colors. */
  fill?: string; stroke?: string;
  /** Size changes (any CSS length: "120px", "50%", "auto" doesn't animate). */
  width?: string; height?: string;
  /** Variable font weight (wght axis) for weight morphs. */
  weight?: number;
}
/** `at` is a % of the animation (0..100); `easing` shapes the move from this keyframe to the next. */
export interface Keyframe extends MotionValues { at: number; easing?: Easing }
export interface MotionAnimation {
  id: string; name: string;
  duration: number; delay?: number;
  /** Pivot for rotations + scales while it plays ("center", "top left", "50% 100%"…). v1.0e */
  origin?: string;
  easing?: Easing;
  iterations?: number | "infinite";
  direction?: "normal" | "reverse" | "alternate";
  keyframes: Keyframe[];
}
export type PageTransitionPreset = "none" | "fade" | "slide" | "slideUp" | "scale" | "blur"
  | "slideDown" | "slideRight" | "zoomOut" | "flip" | "flipY" | "rotate" | "wipe" | "wipeUp" | "wipeDown" | "wipeLeft" | "circle" | "diamond"
  | "curtain" | "blinds" | "push" | "pushUp" | "cube" | "swing" | "fold" | "glitch" | "morph" | "custom";
export interface PageTransition {
  preset: PageTransitionPreset; duration: number; easing?: Easing;
  /** "custom": any animation (library id or "cat:<catalog id>") for the new page coming in / the old one leaving. v1.0e */
  in?: string; out?: string;
}
export interface CursorSettings {
  kind: "dot" | "ring" | "dotRing" | "blend";
  color: string; size: number;
  /** How much it grows over links, buttons and labelled layers. */
  hoverScale: number;
  /** Hide the system cursor (desktop only; touch screens never show the custom one). */
  hideNative?: boolean;
}
export interface MotionSettings {
  animations: MotionAnimation[];
  pageTransition?: PageTransition;
  cursor?: CursorSettings;
  /** "respect" (default) follows the visitor's Reduce Motion setting; "ignore" always animates. */
  reducedMotion?: "respect" | "ignore";
}

// ---------- v1.0l: analytics + A/B tests ----------

/**
 * Wren Analytics is first-party and cookieless: page views + events go to the Wren Connect server, counted per site.
 * GA4 + Plausible are optional extra destinations. Experiments split visitors between variants: a layer shows for
 * a variant with a "Show when · Experiment · <name> is <variant>" rule; results compare a goal per variant.
 */
export interface AnalyticsConfig {
  /** Wren Analytics on (needs a Wren account; the site id is made on the server). */
  wren?: boolean;
  siteId?: string;
  /** Where exported apps send events (the Connect server's address). */
  endpoint?: string;
  ga4?: { measurementId: string; property?: string; name?: string };
  plausible?: { domain: string; host?: string };
  experiments?: Experiment[];
}
export interface ExperimentVariant { key: string; name: string; weight: number }
export interface Experiment {
  id: string;
  /** Rules + formulas read it as ab.<key>. */
  key: string;
  name: string;
  variants: ExperimentVariant[];
  /** What counts as a win: an event ("signup") or a page view ("/thanks"). */
  goal: { kind: "event" | "page"; value: string };
  status: "draft" | "running" | "done";
  /** After it's done: everyone sees this variant. */
  winner?: string;
  started?: number;
  ended?: number;
}

// ---------- v1.1j: native app navigation ----------

/** One main screen in the app's tab bar or drawer. */
export interface AppNavItem { id: string; pageId: string; label: string; icon: string; /** Only signed-in members see it. */ members?: boolean }
export interface AppNavConfig {
  /** stack: one screen at a time (the website's navbar moves you around); tabs: a bottom tab bar, each tab keeps its own history; drawer: a side menu. */
  style: "stack" | "tabs" | "drawer";
  items: AppNavItem[];
  /** Native title bar with a back button on screens you push to. */
  header: boolean;
  /** Hide the website's navbar + footer blocks in the apps when tabs or the drawer move you around. */
  hideSiteNav: boolean;
  /** How a page opens in the apps: pushed (default), as a sheet that slides up, or full screen. */
  present: Record<string, "push" | "sheet" | "full">;
}

/** Offline mode: GET requests fall back to their last good reply; JSON form sends wait and go when the connection is back. */
export interface OfflineConfig { cache: boolean; queue: boolean }
export interface AppIdentity {
  /** Square image (asset ref); defaults to the site favicon. */
  icon?: string;
  /** Behind the icon (iOS icons can't be see-through) + the Android adaptive background. */
  iconBg: string;
  /** Breathing room around the image, % of the icon. */
  iconPad: number;
  /** Launch screen: logo (defaults to the icon) centred on a colour (+ a dark-mode colour). */
  splash: { image?: string; background: string; dark?: string; size: number };
  /** Home-screen name, when it should differ from the project name. */
  name?: string;
  version: string;
  build: number;
  bundleId?: string;
}
export interface PushTopic { id: string; label: string; /** New devices join it without asking. */ auto: boolean }
export interface PushConfig {
  enabled: boolean;
  /** "launch": phones ask on first open; "step": only when an Enable push step runs (websites always wait for a tap). */
  askAt: "launch" | "step";
  topics: PushTopic[];
  /** Websites get Web Push too (Chrome, Edge, Firefox, Safari 16.4+ when added to the Home Screen). */
  web: boolean;
  /** VAPID public key (base64url) for Web Push; the private half lives only in the studio's vault + the server's env. */
  webKey?: string;
  /** A push to the buyer when an order is paid (signed-in buyers, or the device that checked out). */
  orders: { enabled: boolean; title: string; body: string };
}

// ---------- v2.1a: backend workflows ----------

/** How often a scheduled workflow runs. Daily + weekly ones run at `at` (HH:MM, UTC). */
export type FlowEvery = "5m" | "15m" | "30m" | "1h" | "6h" | "12h" | "1d" | "1w";
export type FlowTrigger =
  /** Another service calls https://<site>/api/flows/<path> (optionally with the workflow's key). */
  | { kind: "webhook"; path: string; key?: boolean }
  /** The app's own actions call it with the Run workflow step. */
  | { kind: "call"; path: string }
  /** On a timer, on the app's server (Wren Hosting, Vercel cron, Netlify scheduled functions). */
  | { kind: "schedule"; every: FlowEvery; at?: string; weekday?: number };
export interface BackendFlow {
  id: string;
  name: string;
  on: boolean;
  trigger: FlowTrigger;
  steps: Step[];
  /** JSON used as the event for test runs in the studio. */
  sample?: string;
}
export interface BackendConfig { flows: BackendFlow[] }
