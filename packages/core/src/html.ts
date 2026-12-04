/**
 * v0.9b: any HTML or SVG element, with any attributes (React parity: nothing gets dropped).
 *
 * One layer type, `html.element`, holds a tag, its attributes and (for leaves) text. `html.svg` is the
 * same thing rooted at <svg>. "#text" is a bare text run (mixed content like `Hi <b>there</b>!`).
 * This file maps attribute names + values to React props, says which ones type-check as plain JSX,
 * and flags what can't be kept (inline event handlers, javascript: URLs, <script>).
 */

export const HTML_TAGS = [
  // document + sections
  "html", "head", "body", "title", "base", "link", "meta", "style", "noscript", "template", "slot",
  "main", "header", "footer", "nav", "section", "article", "aside", "address", "hgroup", "search",
  "h1", "h2", "h3", "h4", "h5", "h6",
  // grouping
  "div", "p", "hr", "pre", "blockquote", "ol", "ul", "li", "menu", "dl", "dt", "dd", "figure", "figcaption",
  // text-level
  "a", "em", "strong", "small", "s", "cite", "q", "dfn", "abbr", "ruby", "rt", "rp", "data", "time", "code", "var", "samp", "kbd",
  "sub", "sup", "i", "b", "u", "mark", "bdi", "bdo", "span", "br", "wbr", "ins", "del",
  // embedded
  "picture", "source", "img", "iframe", "embed", "object", "video", "audio", "track", "map", "area", "canvas",
  // tables
  "table", "caption", "colgroup", "col", "tbody", "thead", "tfoot", "tr", "td", "th",
  // forms
  "form", "label", "input", "button", "select", "datalist", "optgroup", "option", "textarea", "output", "progress", "meter", "fieldset", "legend",
  // interactive
  "details", "summary", "dialog",
  // math (renders as MathML)
  "math",
] as const;

export const SVG_TAGS = [
  "svg", "g", "defs", "symbol", "use", "title", "desc", "metadata", "switch", "view",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "textPath", "image", "foreignObject", "a",
  "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask", "marker",
  "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap",
  "feDistantLight", "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur", "feImage", "feMerge", "feMergeNode",
  "feMorphology", "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence",
  "animate", "animateMotion", "animateTransform", "mpath", "set",
] as const;

/** Elements that never have children. */
export const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** SVG shapes: drawn, not containers (new layers never go inside them). */
export const SVG_LEAVES = new Set(["circle", "rect", "ellipse", "line", "path", "polygon", "polyline", "stop", "image", "use", "feGaussianBlur", "feOffset", "feBlend", "feColorMatrix", "feFlood", "feComposite"]);

/** HTML layers that can't take child layers: void tags, text runs, SVG shapes. */
export function htmlLeaf(n: { type: string; props: Record<string, unknown> }): boolean {
  if (n.type !== "html.element") return false;
  const t = String(n.props.tag ?? "div");
  return t === "#text" || VOID_TAGS.has(t) || SVG_LEAVES.has(t);
}
/** The <svg> root of a drawing (the tile or an html element with tag svg). */
export const isSvgRoot = (n: { type: string; props: Record<string, unknown> }) => n.type === "html.svg" || (n.type === "html.element" && n.props.tag === "svg");
/** Never kept: they'd run code inside the page. Custom code (head/body) and code components do that job. */
export const BLOCKED_TAGS = new Set(["script"]);
const HTML_SET = new Set<string>(HTML_TAGS);
const SVG_SET = new Set<string>(SVG_TAGS);
/** SVG tags are case-sensitive (linearGradient); pasted HTML lowercases them. */
const SVG_BY_LOWER = new Map(SVG_TAGS.map((t) => [t.toLowerCase(), t]));

export const TAG_GROUPS: { label: string; tags: string[] }[] = [
  { label: "Layout", tags: ["div", "section", "article", "aside", "header", "footer", "main", "nav", "figure", "figcaption", "address", "search"] },
  { label: "Text", tags: ["p", "h1", "h2", "h3", "h4", "h5", "h6", "span", "a", "strong", "em", "b", "i", "u", "s", "small", "mark", "code", "pre", "kbd", "samp", "var", "sub", "sup", "blockquote", "q", "cite", "abbr", "dfn", "time", "data", "ins", "del", "br", "wbr", "hr", "bdi", "bdo", "ruby", "rt", "rp", "#text"] },
  { label: "Lists", tags: ["ul", "ol", "li", "menu", "dl", "dt", "dd"] },
  { label: "Tables", tags: ["table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col"] },
  { label: "Media", tags: ["img", "picture", "source", "video", "audio", "track", "iframe", "embed", "object", "canvas", "map", "area"] },
  { label: "Forms", tags: ["form", "label", "input", "button", "select", "option", "optgroup", "datalist", "textarea", "output", "progress", "meter", "fieldset", "legend"] },
  { label: "Interactive", tags: ["details", "summary", "dialog"] },
  { label: "Page", tags: ["style", "noscript", "template", "slot", "link", "meta", "math"] },
  { label: "SVG", tags: SVG_TAGS.filter((t) => t !== "a" && t !== "title") as string[] },
];

export type TagKind = "html" | "svg" | "custom" | "text" | "invalid";

/** Canonical spelling of a tag (SVG camelCase restored) and what it is. `inSvg`: the parent is SVG. */
export function tagInfo(raw: string, inSvg = false): { tag: string; kind: TagKind } {
  const t = String(raw ?? "").trim();
  if (t === "#text") return { tag: t, kind: "text" };
  if (!/^[A-Za-z][A-Za-z0-9-]*(:[A-Za-z0-9-]+)?$/.test(t) || BLOCKED_TAGS.has(t.toLowerCase())) return { tag: t, kind: "invalid" };
  const svg = SVG_BY_LOWER.get(t.toLowerCase());
  // <a>, <title>, <image> exist in both: the parent decides.
  if (svg && (inSvg || !HTML_SET.has(t.toLowerCase()))) return { tag: svg, kind: "svg" };
  if (HTML_SET.has(t.toLowerCase())) return { tag: t.toLowerCase(), kind: "html" };
  if (t.includes("-")) return { tag: t.toLowerCase(), kind: "custom" };
  return { tag: t, kind: "custom" };
}

export const isSvgTag = (tag: string) => SVG_SET.has(tag);

// ---------------------------------------------------------------- attributes

/** HTML attribute (lowercase) → React prop. */
const HTML_ALIASES: Record<string, string> = {
  class: "className", for: "htmlFor", tabindex: "tabIndex", readonly: "readOnly", maxlength: "maxLength", minlength: "minLength",
  colspan: "colSpan", rowspan: "rowSpan", contenteditable: "contentEditable", crossorigin: "crossOrigin", autocomplete: "autoComplete",
  autofocus: "autoFocus", autoplay: "autoPlay", accesskey: "accessKey", enterkeyhint: "enterKeyHint", inputmode: "inputMode",
  spellcheck: "spellCheck", srcset: "srcSet", srcdoc: "srcDoc", srclang: "srcLang", datetime: "dateTime", usemap: "useMap",
  frameborder: "frameBorder", allowfullscreen: "allowFullScreen", playsinline: "playsInline", novalidate: "noValidate",
  formaction: "formAction", formmethod: "formMethod", formnovalidate: "formNoValidate", formtarget: "formTarget", formenctype: "formEncType",
  enctype: "encType", "http-equiv": "httpEquiv", "accept-charset": "acceptCharset", referrerpolicy: "referrerPolicy",
  fetchpriority: "fetchPriority", popovertarget: "popoverTarget", popovertargetaction: "popoverTargetAction", hreflang: "hrefLang",
  cellpadding: "cellPadding", cellspacing: "cellSpacing", charset: "charSet", marginheight: "marginHeight", marginwidth: "marginWidth",
  itemprop: "itemProp", itemscope: "itemScope", itemtype: "itemType", itemid: "itemID", itemref: "itemRef", nomodule: "noModule",
  controlslist: "controlsList", disablepictureinpicture: "disablePictureInPicture", disableremoteplayback: "disableRemotePlayback",
  autocapitalize: "autoCapitalize", autocorrect: "autoCorrect", "xlink:href": "xlinkHref", "xml:space": "xmlSpace", "xml:lang": "xmlLang",
  "xmlns:xlink": "xmlnsXlink",
};

/** SVG attributes React spells in camelCase (pasted markup may be lowercased). */
const SVG_CAMEL = [
  "viewBox", "preserveAspectRatio", "gradientUnits", "gradientTransform", "patternUnits", "patternContentUnits", "patternTransform",
  "clipPathUnits", "maskUnits", "maskContentUnits", "markerWidth", "markerHeight", "markerUnits", "refX", "refY", "stdDeviation",
  "baseFrequency", "numOctaves", "stitchTiles", "filterUnits", "primitiveUnits", "kernelMatrix", "tableValues", "pathLength", "textLength",
  "lengthAdjust", "startOffset", "spreadMethod", "attributeName", "attributeType", "repeatCount", "repeatDur", "calcMode", "keyTimes",
  "keySplines", "keyPoints", "diffuseConstant", "specularConstant", "specularExponent", "surfaceScale", "limitingConeAngle", "pointsAtX",
  "pointsAtY", "pointsAtZ", "xChannelSelector", "yChannelSelector", "edgeMode", "kernelUnitLength", "targetX", "targetY", "zoomAndPan",
  "requiredExtensions", "systemLanguage", "baseProfile", "contentScriptType", "contentStyleType", "glyphRef", "preserveAlpha", "divisor", "bias",
  "elevation", "azimuth", "order",
];
const SVG_CAMEL_BY_LOWER = new Map(SVG_CAMEL.map((a) => [a.toLowerCase(), a]));

/** Props React types as booleans. */
export const BOOLEAN_PROPS = new Set([
  "allowFullScreen", "async", "autoFocus", "autoPlay", "checked", "controls", "default", "defer", "disabled", "formNoValidate", "hidden",
  "inert", "loop", "multiple", "muted", "noValidate", "open", "playsInline", "readOnly", "required", "reversed", "selected", "itemScope",
  "noModule", "disablePictureInPicture", "disableRemotePlayback", "defaultChecked",
]);
/** Props React types as numbers. */
export const NUMBER_PROPS = new Set(["tabIndex", "colSpan", "rowSpan", "maxLength", "minLength", "size", "cols", "rows", "span", "start", "high", "low", "optimum"]);
/** Props React types as a fixed set of words. */
export const ENUM_PROPS: Record<string, string[]> = {
  dir: ["ltr", "rtl", "auto"], translate: ["yes", "no"], loading: ["eager", "lazy"], decoding: ["async", "auto", "sync"],
  crossOrigin: ["anonymous", "use-credentials", ""], fetchPriority: ["high", "low", "auto"], draggable: ["true", "false"],
  spellCheck: ["true", "false"], contentEditable: ["true", "false", "inherit", "plaintext-only"],
  referrerPolicy: ["", "no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin", "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"],
  wrap: ["hard", "soft", "off"], scope: ["row", "col", "rowgroup", "colgroup"], kind: ["subtitles", "captions", "descriptions", "chapters", "metadata"],
  preload: ["none", "metadata", "auto", ""], popoverTargetAction: ["toggle", "show", "hide"],
};
/** Button type is checked against these when it sits on a <button>. */
const BUTTON_TYPES = ["submit", "reset", "button"];

/** Plain-JSX-safe props (React knows them for every element or for this kind of element). */
const SAFE_GLOBAL = new Set([
  "id", "className", "title", "lang", "dir", "hidden", "tabIndex", "role", "draggable", "translate", "spellCheck", "contentEditable",
  "accessKey", "slot", "style", "inert", "popover", "autoFocus", "enterKeyHint", "inputMode", "autoCapitalize", "itemProp", "itemScope", "itemType", "itemID", "itemRef", "is",
]);
const SAFE_HTML = new Set([
  "href", "target", "rel", "download", "hrefLang", "type", "src", "alt", "width", "height", "srcSet", "sizes", "loading", "decoding", "crossOrigin",
  "referrerPolicy", "useMap", "name", "value", "defaultValue", "defaultChecked", "checked", "disabled", "form", "placeholder", "required", "readOnly", "min", "max", "step",
  "pattern", "maxLength", "minLength", "autoComplete", "multiple", "accept", "size", "list", "rows", "cols", "wrap", "htmlFor", "action", "method", "encType",
  "noValidate", "srcDoc", "allow", "allowFullScreen", "sandbox", "controls", "autoPlay", "loop", "muted", "playsInline", "poster", "preload", "media",
  "kind", "srcLang", "label", "default", "colSpan", "rowSpan", "headers", "scope", "span", "start", "reversed", "open", "dateTime", "cite", "low", "high",
  "optimum", "selected", "content", "httpEquiv", "charSet", "async", "defer", "frameBorder", "coords", "shape", "data", "formAction", "formMethod",
  "formNoValidate", "formTarget", "formEncType", "fetchPriority", "popoverTarget", "popoverTargetAction", "abbr", "summary", "dirName", "capture", "integrity",
]);
const SAFE_SVG = new Set([
  ...SVG_CAMEL, "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "d", "points", "width", "height", "transform", "fill", "stroke",
  "strokeWidth", "strokeLinecap", "strokeLinejoin", "strokeMiterlimit", "strokeDasharray", "strokeDashoffset", "strokeOpacity", "fillOpacity", "fillRule",
  "clipRule", "clipPath", "mask", "filter", "opacity", "offset", "stopColor", "stopOpacity", "href", "xlinkHref", "xmlns", "xmlnsXlink", "version", "textAnchor",
  "dominantBaseline", "alignmentBaseline", "baselineShift", "fontSize", "fontFamily", "fontWeight", "fontStyle", "letterSpacing", "wordSpacing", "markerStart",
  "markerMid", "markerEnd", "vectorEffect", "visibility", "display", "overflow", "color", "colorInterpolation", "colorInterpolationFilters", "floodColor",
  "floodOpacity", "lightingColor", "shapeRendering", "textRendering", "imageRendering", "paintOrder", "pointerEvents", "dx", "dy", "rotate", "in", "in2",
  "result", "mode", "operator", "k1", "k2", "k3", "k4", "scale", "seed", "type", "values", "from", "to", "by", "begin", "dur", "end", "fill", "keyTimes",
  "xmlSpace", "xmlLang", "method", "spacing", "side", "path", "radius", "amplitude", "exponent", "intercept", "slope", "z",
]);

export interface ReactAttrs {
  /** React props (className not included: merge `className` yourself). */
  props: Record<string, string | number | boolean | Record<string, string>>;
  /** The element's own class attribute. */
  className: string;
  /** Every prop is one React types for this element with a fitting value: safe as plain JSX. */
  typed: boolean;
  /** Attributes that can't be kept, with why. */
  dropped: { name: string; why: string }[];
}

/** "color: red; --gap: 4px" → { color: "red", "--gap": "4px" } (React style object; custom properties keep their name). */
export function parseStyleAttr(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(css ?? "").replace(/\/\*[\s\S]*?\*\//g, "").split(";")) {
    const i = part.indexOf(":");
    if (i <= 0) continue;
    const name = part.slice(0, i).trim(), value = part.slice(i + 1).trim();
    if (!name || !value || /[{}<>]/.test(value)) continue;
    if (name.startsWith("--")) { out[name] = value; continue; }
    const key = name.toLowerCase().replace(/^-(webkit|moz|ms|o)-/, (_m, v: string) => `${v === "ms" ? "ms" : v[0]!.toUpperCase() + v.slice(1)}-`).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    if (/^[A-Za-z]+$/.test(key)) out[key] = value;
  }
  return out;
}

/** React style object → "color: red; --gap: 4px" (for showing + editing). */
export function styleToAttr(style: Record<string, string>): string {
  return Object.entries(style).map(([k, v]) => `${k.startsWith("--") ? k : k.replace(/^(Webkit|Moz|O|ms)(?=[A-Z])/, (m) => `-${m.toLowerCase()}`).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${v}`).join("; ");
}

const URL_PROPS = new Set(["href", "src", "action", "formAction", "xlinkHref", "poster", "data", "cite"]);
const isScriptUrl = (v: string) => /^\s*(javascript|vbscript|data:text\/html)/i.test(v.replace(/[\u0000-\u001F\s]+/g, ""));

/** Map an element's attributes to React props. Form fields get uncontrolled defaults (no React warnings, still editable). */
export function toReactAttrs(tag: string, kind: TagKind, attrs: Record<string, string> | undefined): ReactAttrs {
  const props: ReactAttrs["props"] = {};
  const dropped: ReactAttrs["dropped"] = [];
  let className = "";
  let typed = kind === "html" || kind === "svg";
  const svg = kind === "svg";
  const formField = tag === "input" || tag === "textarea" || tag === "select";
  for (const [rawName, rawValue] of Object.entries(attrs ?? {})) {
    const name = String(rawName).trim();
    const value = rawValue == null ? "" : String(rawValue);
    if (!name) continue;
    if (!/^[A-Za-z_:][-A-Za-z0-9_:.]*$/.test(name)) { dropped.push({ name, why: "not a valid attribute name" }); continue; }
    const lower = name.toLowerCase();
    if (/^on[a-z]/.test(lower)) { dropped.push({ name, why: "inline scripts don't run: use an action instead" }); continue; }
    if (lower === "class" || name === "className") { className = value.trim().replace(/\s+/g, " "); continue; }
    if (lower === "style") { const st = parseStyleAttr(value); if (Object.keys(st).length) props.style = st; continue; }
    if (lower.startsWith("data-") || lower.startsWith("aria-")) { props[lower] = value; continue; }
    let key = HTML_ALIASES[lower] ?? (svg ? SVG_CAMEL_BY_LOWER.get(lower) : undefined) ?? (name.includes("-") && svg ? name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase()) : name.includes(":") ? name : /[A-Z]/.test(name) ? name : lower);
    if (formField && key === "value") key = "defaultValue";
    if (tag === "input" && key === "checked") key = "defaultChecked";
    if (tag === "select" && key === "multiple") key = "multiple";
    if (URL_PROPS.has(key) && isScriptUrl(value)) { dropped.push({ name, why: "script links are blocked" }); continue; }
    if (key === "dangerouslySetInnerHTML" || key === "ref" || key === "key") { dropped.push({ name, why: "reserved by React" }); continue; }
    if (BOOLEAN_PROPS.has(key)) {
      props[key] = !(value === "false" || value === "0");
    } else if (NUMBER_PROPS.has(key)) {
      const n = Number(value);
      if (value.trim() !== "" && Number.isFinite(n)) props[key] = n;
      else { props[key] = value; typed = false; }
    } else props[key] = value;
    // Would React's types accept it as written?
    const enumOk = ENUM_PROPS[key] ? ENUM_PROPS[key]!.includes(value) : key === "type" && tag === "button" ? BUTTON_TYPES.includes(value) : true;
    const known = SAFE_GLOBAL.has(key) || (svg ? SAFE_SVG.has(key) : SAFE_HTML.has(key));
    if (!known || !enumOk) typed = false;
  }
  return { props, className, typed, dropped };
}

/** Problems worth showing in the Issues panel. */
export function htmlIssues(tag: string, attrs: Record<string, string> | undefined, opts: { hasChildren: boolean; inSvg: boolean }): { level: "error" | "warning"; message: string }[] {
  const out: { level: "error" | "warning"; message: string }[] = [];
  const info = tagInfo(tag, opts.inSvg);
  if (BLOCKED_TAGS.has(String(tag).trim().toLowerCase())) out.push({ level: "error", message: "<script> doesn't run inside pages. Put scripts in Custom code (head/body) or use a code component." });
  else if (info.kind === "invalid") out.push({ level: "error", message: `"${tag}" isn't a valid tag name` });
  if (VOID_TAGS.has(info.tag) && opts.hasChildren) out.push({ level: "warning", message: `<${info.tag}> can't hold layers: they won't show` });
  for (const d of toReactAttrs(info.tag, info.kind, attrs).dropped) out.push({ level: "warning", message: `Attribute "${d.name}" is skipped: ${d.why}` });
  return out;
}

/** Layer name shown in Layers: "<section>", "<svg>", "text". */
export function htmlLabel(tag: string, attrs?: Record<string, string>): string {
  if (tag === "#text") return "Text run";
  const id = attrs?.id ? `#${attrs.id}` : "";
  const cls = attrs?.class ? `.${String(attrs.class).trim().split(/\s+/)[0]}` : "";
  return `<${tag}>${id || cls}`;
}

// ---------------------------------------------------------------- HTML in → layers

/** A parsed element (from DOMParser in the studio, or any HTML parser): tag, attributes, children. */
export interface HtmlTree { tag: string; attrs: Record<string, string>; children: (HtmlTree | string)[] }

export interface HtmlImport { nodes: import("./types.ts").Node[]; skipped: string[] }

/**
 * Pasted HTML / SVG → editable layers, nothing lost: every element keeps its tag + attributes, text keeps its
 * exact runs. Only <script> and inline event handlers are left out (reported in `skipped`).
 */
export function htmlTreeToNodes(roots: (HtmlTree | string)[], mk: (type: string, props: Record<string, unknown>, children?: import("./types.ts").Node[]) => import("./types.ts").Node): HtmlImport {
  const skipped: string[] = [];
  const isInline = (t: HtmlTree | string) => typeof t === "string" || /^(a|abbr|b|bdi|bdo|br|cite|code|data|dfn|em|i|img|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr|input|button|label|select|textarea|svg)$/i.test(t.tag);
  const conv = (list: (HtmlTree | string)[], inSvg: boolean, pre: boolean): import("./types.ts").Node[] => {
    const out: import("./types.ts").Node[] = [];
    const inline = list.some((x) => typeof x !== "string" && isInline(x)) || list.every((x) => typeof x === "string");
    for (const item of list) {
      if (typeof item === "string") {
        // Formatting whitespace between blocks goes; spaces between inline bits stay.
        if (!pre && !item.trim() && (!inline || /\n/.test(item))) continue;
        out.push(mk("html.element", { tag: "#text", attrs: {}, text: pre ? item : item.replace(/\s+/g, " ") }));
        continue;
      }
      const info = tagInfo(item.tag, inSvg);
      if (info.kind === "invalid") { skipped.push(`<${item.tag}>`); continue; }
      const attrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(item.attrs)) {
        if (/^on[a-z]/i.test(k)) { skipped.push(`${k} on <${info.tag}>`); continue; }
        attrs[k] = v;
      }
      const childSvg = info.tag === "svg" ? true : info.tag === "foreignObject" ? false : inSvg;
      const childPre = pre || info.tag === "pre" || info.tag === "textarea" || info.tag === "style";
      const kids = item.children;
      const onlyText = kids.length > 0 && kids.every((x) => typeof x === "string");
      const type = info.tag === "svg" && !inSvg ? "html.svg" : "html.element";
      if (VOID_TAGS.has(info.tag) || !kids.length) out.push(mk(type, { tag: info.tag, attrs, text: "" }, []));
      else if (onlyText) {
        const t = (kids as string[]).join("");
        out.push(mk(type, { tag: info.tag, attrs, text: childPre ? t : t.replace(/\s+/g, " ").trim() }, []));
      } else out.push(mk(type, { tag: info.tag, attrs, text: "" }, conv(kids, childSvg, childPre)));
    }
    return out;
  };
  return { nodes: conv(roots, false, false), skipped };
}

/* ---------------------------------------------------------------- v2.6b HTML text → tree (no DOM needed) */
const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", times: "×", euro: "€", pound: "£", rarr: "→", larr: "←" };
export const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITY[e.toLowerCase()] ?? m));
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
/** A forgiving HTML parser (tags, attributes, comments, entities, void + unclosed tags). Good for pasted snippets. */
export function parseHtmlString(html: string): (HtmlTree | string)[] {
  const root: HtmlTree = { tag: "#root", attrs: {}, children: [] };
  const stack: HtmlTree[] = [root];
  const top = () => stack[stack.length - 1]!;
  let i = 0;
  const text = (s: string) => { if (s) top().children.push(decodeEntities(s)); };
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) { text(html.slice(i)); break; }
    text(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) { const e = html.indexOf("-->", lt + 4); i = e < 0 ? html.length : e + 3; continue; }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") { const e = html.indexOf(">", lt); i = e < 0 ? html.length : e + 1; continue; }
    const close = /^<\/\s*([A-Za-z][\w:-]*)\s*>/.exec(html.slice(lt));
    if (close) {
      const tag = close[1]!.toLowerCase();
      const at = stack.map((s) => s.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      i = lt + close[0].length; continue;
    }
    const open = /^<([A-Za-z][\w:-]*)/.exec(html.slice(lt));
    if (!open) { text("<"); i = lt + 1; continue; }
    let j = lt + open[0].length;
    const attrs: Record<string, string> = {};
    for (;;) {
      const m = /^\s*([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/.exec(html.slice(j));
      if (!m || !m[0].trim()) break;
      attrs[m[1]!.toLowerCase().startsWith("on") ? m[1]!.toLowerCase() : m[1]!] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
      j += m[0].length;
    }
    const end = /^\s*(\/?)>/.exec(html.slice(j));
    j += end ? end[0].length : 0;
    const raw = open[1]!, tag = /[A-Z]/.test(raw) && isSvgTag(raw) ? raw : raw.toLowerCase();
    const el: HtmlTree = { tag, attrs, children: [] };
    top().children.push(el);
    if (RAW_TEXT.has(tag)) {
      const e = html.toLowerCase().indexOf(`</${tag}`, j);
      const body = html.slice(j, e < 0 ? html.length : e);
      if (body) el.children.push(tag === "textarea" || tag === "title" ? decodeEntities(body) : body);
      const gt = e < 0 ? -1 : html.indexOf(">", e);
      i = gt < 0 ? html.length : gt + 1; continue;
    }
    if (!(end?.[1]) && !VOID_TAGS.has(tag)) stack.push(el);
    i = j;
  }
  return root.children;
}

/** Tags a phone can't draw as native views: these HTML blocks stay in a web view. */
const WEB_ONLY = /^(script|style|link|iframe|object|embed|canvas|video|audio|form|template|slot|frameset|frame|noscript|dialog|portal|math)$/;
/** Plain HTML (no scripts, frames, media, forms, inline handlers, custom elements) → its tree; anything else → null. */
export function staticHtml(code: string): (HtmlTree | string)[] | null {
  if (!code.trim() || code.length > 200_000) return null;
  const tree = parseHtmlString(code);
  let ok = true, n = 0;
  const walk = (t: HtmlTree | string) => {
    if (!ok || typeof t === "string") return;
    if (++n > 3000 || WEB_ONLY.test(t.tag) || t.tag.includes("-")) { ok = false; return; }
    for (const [k, v] of Object.entries(t.attrs)) if (/^on/i.test(k) || /^\s*javascript:/i.test(v)) { ok = false; return; }
    t.children.forEach(walk);
  };
  tree.forEach(walk);
  return ok && n > 0 ? tree : null;
}
