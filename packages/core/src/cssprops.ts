/**
 * v1.0e: every remaining CSS property as a visual control. One schema drives the style tokens, the CSS the
 * compiler writes, the Inspector's "All CSS" group and the tests, so a property can't be half-supported.
 * Values follow breakpoints, classes, variants and states like every other style.
 */

export type CssPropKind = "enum" | "length" | "number" | "color" | "text";
export interface CssProp {
  key: string; css: string; label: string; group: CssPropGroup; kind: CssPropKind;
  options?: readonly string[]; unit?: string; min?: number; max?: number; step?: number; placeholder?: string;
  /** Extra declarations written with it (vendor prefixes). */
  also?: readonly string[];
}
export type CssPropGroup = "Layout" | "Flex + grid" | "Spacing" | "Size" | "Scroll" | "Borders + outline" | "Corners" | "Background" | "Text" | "Typography" | "Lists + columns" | "Effects" | "SVG" | "Interaction" | "Performance";

const en = (key: string, css: string, label: string, group: CssPropGroup, options: readonly string[], more: Partial<CssProp> = {}): CssProp => ({ key, css, label, group, kind: "enum", options, ...more });
const ln = (key: string, css: string, label: string, group: CssPropGroup, more: Partial<CssProp> = {}): CssProp => ({ key, css, label, group, kind: "length", ...more });
const nm = (key: string, css: string, label: string, group: CssPropGroup, more: Partial<CssProp> = {}): CssProp => ({ key, css, label, group, kind: "number", ...more });
const co = (key: string, css: string, label: string, group: CssPropGroup): CssProp => ({ key, css, label, group, kind: "color" });
const tx = (key: string, css: string, label: string, group: CssPropGroup, placeholder: string, more: Partial<CssProp> = {}): CssProp => ({ key, css, label, group, kind: "text", placeholder, ...more });

const BORDER_STYLES = ["none", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"] as const;
const BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"] as const;
const CURSORS = ["auto", "default", "pointer", "text", "move", "grab", "grabbing", "not-allowed", "wait", "progress", "help", "crosshair", "zoom-in", "zoom-out", "copy", "alias", "cell", "col-resize", "row-resize", "ew-resize", "ns-resize", "context-menu", "none"] as const;

export const CSS_PROPS: readonly CssProp[] = [
  // ---- layout
  en("display", "display", "Display", "Layout", ["block", "inline", "inline-block", "flex", "inline-flex", "grid", "inline-grid", "contents", "flow-root", "none"]),
  en("boxSizing", "box-sizing", "Box sizing", "Layout", ["border-box", "content-box"]),
  en("float", "float", "Float", "Layout", ["none", "left", "right", "inline-start", "inline-end"]),
  en("clear", "clear", "Clear", "Layout", ["none", "left", "right", "both"]),
  en("visibility", "visibility", "Visibility", "Layout", ["visible", "hidden", "collapse"]),
  en("isolation", "isolation", "New stacking layer", "Layout", ["auto", "isolate"]),
  tx("inset", "inset", "Inset (all sides)", "Layout", "0 · 10px 20px"),
  en("containerType", "container-type", "Container (for size queries)", "Layout", ["normal", "inline-size", "size"]),
  tx("containerName", "container-name", "Container name", "Layout", "card"),
  en("textDirection", "direction", "Text direction", "Layout", ["ltr", "rtl"]),
  en("writingMode", "writing-mode", "Writing mode", "Layout", ["horizontal-tb", "vertical-rl", "vertical-lr", "sideways-rl", "sideways-lr"]),
  // ---- flex + grid
  nm("flexGrow", "flex-grow", "Grow", "Flex + grid", { min: 0, max: 20, step: 1 }),
  nm("flexShrink", "flex-shrink", "Shrink", "Flex + grid", { min: 0, max: 20, step: 1 }),
  ln("flexBasis", "flex-basis", "Basis", "Flex + grid", { placeholder: "auto · 240" }),
  nm("order", "order", "Order", "Flex + grid", { min: -20, max: 20, step: 1 }),
  en("justifySelf", "justify-self", "Justify self", "Flex + grid", ["auto", "start", "center", "end", "stretch"]),
  en("justifyItems", "justify-items", "Justify items", "Flex + grid", ["start", "center", "end", "stretch"]),
  en("alignContent", "align-content", "Align content (wrapped rows)", "Flex + grid", ["normal", "start", "center", "end", "space-between", "space-around", "space-evenly", "stretch"]),
  en("placeItems", "place-items", "Place items", "Flex + grid", ["start", "center", "end", "stretch"]),
  en("gridAutoFlow", "grid-auto-flow", "Auto flow", "Flex + grid", ["row", "column", "row dense", "column dense"]),
  tx("gridTemplateColumns", "grid-template-columns", "Columns (raw)", "Flex + grid", "200px 1fr 2fr"),
  tx("gridTemplateRows", "grid-template-rows", "Rows (raw)", "Flex + grid", "auto 1fr auto"),
  tx("gridColumn", "grid-column", "Grid column", "Flex + grid", "1 / -1 · span 2"),
  tx("gridRow", "grid-row", "Grid row", "Flex + grid", "2 / 4"),
  ln("gridAutoColumns", "grid-auto-columns", "Auto column width", "Flex + grid", { placeholder: "minmax(200px, 1fr)" }),
  // ---- spacing (per side)
  ln("marginLeft", "margin-left", "Margin left", "Spacing"), ln("marginRight", "margin-right", "Margin right", "Spacing"),
  ln("paddingLeft", "padding-left", "Padding left", "Spacing"), ln("paddingRight", "padding-right", "Padding right", "Spacing"),
  ln("marginY", "margin-block", "Margin top + bottom", "Spacing"),
  // ---- size
  ln("minBlockSize", "min-block-size", "Min height (logical)", "Size"),
  en("objectFit", "object-fit", "Image fit", "Size", ["fill", "contain", "cover", "none", "scale-down"]),
  tx("objectPositionRaw", "object-position", "Image focus point", "Size", "30% 20%"),
  en("resize", "resize", "Resizable", "Size", ["none", "both", "horizontal", "vertical"]),
  // ---- scroll
  en("overflowX", "overflow-x", "Overflow sideways", "Scroll", ["visible", "hidden", "clip", "auto", "scroll"]),
  en("overflowY", "overflow-y", "Overflow up/down", "Scroll", ["visible", "hidden", "clip", "auto", "scroll"]),
  en("scrollSnapType", "scroll-snap-type", "Snap scrolling", "Scroll", ["none", "x mandatory", "x proximity", "y mandatory", "y proximity", "both mandatory"]),
  en("scrollSnapAlign", "scroll-snap-align", "Snap to", "Scroll", ["none", "start", "center", "end"]),
  en("scrollSnapStop", "scroll-snap-stop", "Snap stop", "Scroll", ["normal", "always"]),
  en("scrollBehavior", "scroll-behavior", "Scroll behaviour", "Scroll", ["auto", "smooth"]),
  ln("scrollMarginTop", "scroll-margin-top", "Scroll offset (anchors)", "Scroll"),
  ln("scrollPadding", "scroll-padding", "Scroll padding", "Scroll"),
  en("overscrollBehavior", "overscroll-behavior", "Overscroll", "Scroll", ["auto", "contain", "none"]),
  en("scrollbarWidth", "scrollbar-width", "Scrollbar", "Scroll", ["auto", "thin", "none"]),
  co("scrollbarColor", "scrollbar-color", "Scrollbar colour", "Scroll"),
  en("scrollbarGutter", "scrollbar-gutter", "Scrollbar gutter", "Scroll", ["auto", "stable", "stable both-edges"]),
  // ---- borders + outline
  nm("borderTopWidth", "border-top-width", "Border top", "Borders + outline", { unit: "px", min: 0, max: 40 }),
  nm("borderRightWidth", "border-right-width", "Border right", "Borders + outline", { unit: "px", min: 0, max: 40 }),
  nm("borderBottomWidth", "border-bottom-width", "Border bottom", "Borders + outline", { unit: "px", min: 0, max: 40 }),
  nm("borderLeftWidth", "border-left-width", "Border left", "Borders + outline", { unit: "px", min: 0, max: 40 }),
  en("borderStyleAll", "border-style", "Border style", "Borders + outline", BORDER_STYLES),
  co("borderTopColor", "border-top-color", "Border top colour", "Borders + outline"),
  co("borderBottomColor", "border-bottom-color", "Border bottom colour", "Borders + outline"),
  tx("borderImage", "border-image", "Border image / gradient", "Borders + outline", "linear-gradient(90deg,#f0f,#0ff) 1"),
  nm("outlineWidth", "outline-width", "Outline width", "Borders + outline", { unit: "px", min: 0, max: 20 }),
  en("outlineStyle", "outline-style", "Outline style", "Borders + outline", BORDER_STYLES),
  co("outlineColor", "outline-color", "Outline colour", "Borders + outline"),
  nm("outlineOffset", "outline-offset", "Outline offset", "Borders + outline", { unit: "px", min: -20, max: 40 }),
  // ---- corners
  ln("radiusTopLeft", "border-top-left-radius", "Top left", "Corners"), ln("radiusTopRight", "border-top-right-radius", "Top right", "Corners"),
  ln("radiusBottomRight", "border-bottom-right-radius", "Bottom right", "Corners"), ln("radiusBottomLeft", "border-bottom-left-radius", "Bottom left", "Corners"),
  en("cornerShape", "corner-shape", "Corner shape", "Corners", ["round", "squircle", "bevel", "scoop", "notch"]),
  // ---- background
  tx("backgroundPosition", "background-position", "Position", "Background", "center · 30% 70%"),
  en("backgroundRepeat", "background-repeat", "Repeat", "Background", ["repeat", "no-repeat", "repeat-x", "repeat-y", "space", "round"]),
  en("backgroundAttachment", "background-attachment", "Attachment (fixed = parallax)", "Background", ["scroll", "fixed", "local"]),
  en("backgroundClip", "background-clip", "Clip", "Background", ["border-box", "padding-box", "content-box", "text"], { also: ["-webkit-background-clip"] }),
  en("backgroundOrigin", "background-origin", "Origin", "Background", ["border-box", "padding-box", "content-box"]),
  en("backgroundBlend", "background-blend-mode", "Blend layers", "Background", BLENDS),
  tx("backgroundLayers", "background", "Layers (raw CSS)", "Background", "radial-gradient(...), url(...)"),
  tx("backgroundSizeRaw", "background-size", "Size (raw)", "Background", "200% 200% · 40px 40px"),
  // ---- text
  en("whiteSpace", "white-space", "White space", "Text", ["normal", "nowrap", "pre", "pre-wrap", "pre-line", "break-spaces"]),
  en("wordBreak", "word-break", "Word break", "Text", ["normal", "break-all", "keep-all", "break-word"]),
  en("overflowWrap", "overflow-wrap", "Long words", "Text", ["normal", "anywhere", "break-word"]),
  en("hyphens", "hyphens", "Hyphens", "Text", ["none", "manual", "auto"], { also: ["-webkit-hyphens"] }),
  ln("textIndent", "text-indent", "First-line indent", "Text"),
  en("textOverflow", "text-overflow", "Cut-off text", "Text", ["clip", "ellipsis"]),
  en("textAlignLast", "text-align-last", "Last line align", "Text", ["auto", "start", "center", "end", "justify"]),
  en("textJustify", "text-align", "Justify text", "Text", ["justify"]),
  co("textDecorationColor", "text-decoration-color", "Underline colour", "Text"),
  en("textDecorationStyle", "text-decoration-style", "Underline style", "Text", ["solid", "double", "dotted", "dashed", "wavy"]),
  ln("textDecorationThickness", "text-decoration-thickness", "Underline thickness", "Text"),
  ln("textUnderlineOffset", "text-underline-offset", "Underline offset", "Text"),
  en("textUnderlinePosition", "text-underline-position", "Underline position", "Text", ["auto", "under", "from-font"]),
  ln("wordSpacing", "word-spacing", "Word spacing", "Text"),
  en("verticalAlign", "vertical-align", "Vertical align", "Text", ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super"]),
  en("textOrientation", "text-orientation", "Text orientation", "Text", ["mixed", "upright", "sideways"]),
  co("caretColor", "caret-color", "Cursor (caret) colour", "Text"),
  co("selectionColor", "--nb-selection", "Selection highlight", "Text"),
  tx("textEmphasis", "text-emphasis", "Emphasis marks", "Text", "filled circle red", { also: ["-webkit-text-emphasis"] }),
  nm("tabSize", "tab-size", "Tab size", "Text", { min: 0, max: 16 }),
  // ---- typography
  en("fontVariantNumeric", "font-variant-numeric", "Numbers", "Typography", ["normal", "tabular-nums", "proportional-nums", "lining-nums", "oldstyle-nums", "slashed-zero", "diagonal-fractions"]),
  en("fontVariantCaps", "font-variant-caps", "Capitals", "Typography", ["normal", "small-caps", "all-small-caps", "petite-caps", "unicase", "titling-caps"]),
  en("fontKerning", "font-kerning", "Kerning", "Typography", ["auto", "normal", "none"]),
  tx("fontFeatures", "font-feature-settings", "OpenType features", "Typography", "\"ss01\", \"liga\" 0"),
  en("fontSmoothing", "-webkit-font-smoothing", "Font smoothing", "Typography", ["auto", "antialiased", "subpixel-antialiased"], { also: ["-moz-osx-font-smoothing"] }),
  en("fontOpticalSizing", "font-optical-sizing", "Optical sizing", "Typography", ["auto", "none"]),
  en("fontStretch", "font-stretch", "Width (stretch)", "Typography", ["ultra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "ultra-expanded"]),
  en("textRendering", "text-rendering", "Text rendering", "Typography", ["auto", "optimizeSpeed", "optimizeLegibility", "geometricPrecision"]),
  nm("initialLetter", "initial-letter", "Drop cap (lines)", "Typography", { min: 0, max: 8 }),
  // ---- lists + columns
  en("listStyleType", "list-style-type", "Bullet", "Lists + columns", ["disc", "circle", "square", "decimal", "decimal-leading-zero", "lower-alpha", "upper-alpha", "lower-roman", "upper-roman", "none"]),
  en("listStylePosition", "list-style-position", "Bullet position", "Lists + columns", ["outside", "inside"]),
  nm("columnCount", "column-count", "Text columns", "Lists + columns", { min: 1, max: 8 }),
  ln("columnWidth", "column-width", "Column width", "Lists + columns"),
  tx("columnRule", "column-rule", "Column divider", "Lists + columns", "1px solid #ddd"),
  en("columnSpan", "column-span", "Span all columns", "Lists + columns", ["none", "all"]),
  en("breakInside", "break-inside", "Keep together", "Lists + columns", ["auto", "avoid", "avoid-column", "avoid-page"]),
  // ---- effects
  tx("clipPath", "clip-path", "Clip shape", "Effects", "circle(50%) · inset(0 round 24px)"),
  tx("dropShadow", "--nb-drop", "Drop shadow (follows the shape)", "Effects", "0 10px 20px rgba(0,0,0,.3)"),
  nm("backdropBrightness", "--nb-bd-b", "Glass brightness", "Effects", { unit: "%", min: 0, max: 300 }),
  nm("backdropSaturate", "--nb-bd-s", "Glass saturation", "Effects", { unit: "%", min: 0, max: 300 }),
  en("blendRaw", "mix-blend-mode", "Blend mode (all)", "Effects", BLENDS),
  tx("maskRaw", "mask", "Mask (raw)", "Effects", "linear-gradient(#000, transparent)", { also: ["-webkit-mask"] }),
  tx("transformRaw", "--nb-tx", "Extra transform", "Effects", "translate(10px, 0) skewY(3deg)"),
  tx("translateRaw", "translate", "Offset (translate)", "Effects", "12px -8px"),
  tx("filterRaw", "--nb-filter", "Extra filter", "Effects", "url(#goo) · drop-shadow(...)"),
  tx("viewTransitionName", "view-transition-name", "Page-morph name", "Effects", "hero-image"),
  en("imageRendering", "image-rendering", "Image rendering", "Effects", ["auto", "smooth", "crisp-edges", "pixelated"]),
  en("backfaceRaw", "backface-visibility", "Backface", "Effects", ["visible", "hidden"]),
  tx("perspectiveOrigin", "perspective-origin", "Perspective origin", "Effects", "50% 0%"),
  // ---- svg
  co("fill", "fill", "Fill", "SVG"),
  co("stroke", "stroke", "Stroke", "SVG"),
  nm("strokeWidth", "stroke-width", "Stroke width", "SVG", { min: 0, max: 40, step: 0.5 }),
  en("strokeLinecap", "stroke-linecap", "Line ends", "SVG", ["butt", "round", "square"]),
  en("strokeLinejoin", "stroke-linejoin", "Line joins", "SVG", ["miter", "round", "bevel"]),
  tx("strokeDasharray", "stroke-dasharray", "Dashes", "SVG", "6 4"),
  en("vectorEffect", "vector-effect", "Keep stroke width when scaled", "SVG", ["none", "non-scaling-stroke"]),
  // ---- interaction
  en("cursorKind", "cursor", "Cursor", "Interaction", CURSORS),
  en("userSelect", "user-select", "Text selection", "Interaction", ["auto", "none", "text", "all"], { also: ["-webkit-user-select"] }),
  en("touchAction", "touch-action", "Touch gestures", "Interaction", ["auto", "none", "pan-x", "pan-y", "manipulation", "pinch-zoom"]),
  en("pointerEvents", "pointer-events", "Pointer events", "Interaction", ["auto", "none"]),
  co("accentColor", "accent-color", "Checkbox / radio colour", "Interaction"),
  en("appearance", "appearance", "Native look", "Interaction", ["auto", "none"], { also: ["-webkit-appearance"] }),
  // ---- performance
  en("contentVisibility", "content-visibility", "Render when visible", "Performance", ["visible", "auto", "hidden"]),
  tx("containIntrinsicSize", "contain-intrinsic-size", "Placeholder size", "Performance", "auto 600px"),
  en("contain", "contain", "Contain", "Performance", ["none", "layout", "paint", "content", "strict"]),
  tx("willChange", "will-change", "Will change", "Performance", "transform, opacity"),
];

export const CSS_PROP_GROUPS: CssPropGroup[] = [...new Set(CSS_PROPS.map((p) => p.group))];
export const CSS_PROP_BY_KEY: ReadonlyMap<string, CssProp> = new Map(CSS_PROPS.map((p) => [p.key, p]));

/** Style keys that write CSS through the schema (the Inspector + compiler use this). */
export type CssPropKey = (typeof CSS_PROPS)[number]["key"];
