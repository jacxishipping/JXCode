import type { BlockDefinition, Support } from "./registry.ts";
import type { Platform } from "./types.ts";

/** v0.9b: React parity layers (any HTML/SVG element). */

const WEB: Record<Platform, Support> = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };

export const V09B_DEFS: BlockDefinition[] = [
  { type: "html.element", category: "element", label: "HTML element", group: "HTML + SVG", description: "Any HTML tag with any attributes: <section>, <table>, <details>, <dialog>, custom elements, text runs.", acceptsChildren: true, platforms: WEB,
    props: {
      tag: { type: "string", label: "Tag", default: "div" },
      attrs: { type: "object", label: "Attributes", default: {} },
      text: { type: "text", label: "Text", default: "", bindable: true },
      onClick: { type: "action", label: "On click" },
    } },
  { type: "html.svg", category: "element", label: "SVG drawing", group: "HTML + SVG", description: "An inline <svg> you edit shape by shape: paths, circles, gradients, filters.", acceptsChildren: true, platforms: WEB,
    props: {
      tag: { type: "string", label: "Tag", default: "svg" },
      attrs: { type: "object", label: "Attributes", default: { viewBox: "0 0 120 120", width: "120", height: "120", fill: "none" } },
      text: { type: "text", label: "Text", default: "" },
    } },
];

/** v0.9b-3: the repeater (one copy of its layers per item of a list variable or collection). */
V09B_DEFS.push({
  type: "layout.repeat", category: "layout", label: "Repeater", group: "Data", description: "Repeats its layers for every item of a list variable: to-dos, cart lines, tags, steps.", acceptsChildren: true,
  platforms: { web: "native", "react-native": "native", swift: "native", kotlin: "native" },
  props: {
    source: { type: "binding", label: "List", bindable: true },
    limit: { type: "number", label: "Show at most (0 = all)", default: 0 },
    emptyText: { type: "string", label: "When the list is empty", default: "Nothing here yet." },
  },
  defaultStyle: { direction: "column", gap: "space.3" },
});

/** v0.9b-5: a copy of a code component (inserted from the Code shelf, not the element list). */
V09B_DEFS.push({
  type: "code.component", category: "element", label: "Code component", group: "Code", description: "Your own React component, written in code.", acceptsChildren: false, hidden: true,
  platforms: { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" },
  props: { component: { type: "string", label: "Component", required: true }, values: { type: "object", label: "Props", default: {} } },
});
