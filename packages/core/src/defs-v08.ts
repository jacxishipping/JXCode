import type { BlockDefinition, PropSpec, Support } from "./registry.ts";
import type { Platform } from "./types.ts";

/** v0.8: SVG graphics with editable colors, custom HTML embeds, and responsive image options. */

const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
const WEBBY: Record<Platform, Support> = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };

export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#0a84ff"/><path d="M20 33l8 8 16-18" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const V08_DEFS: BlockDefinition[] = [
  { type: "element.svg", category: "element", label: "SVG", group: "Media", description: "Vector graphic with editable colors. Upload one in Assets or paste the code.", acceptsChildren: false, platforms: ALL,
    defaultStyle: { width: 96, height: 96 },
    props: {
      svg: { type: "svg", label: "SVG code", default: SAMPLE_SVG, required: true },
      title: { type: "string", label: "Label for screen readers", default: "" },
      useTextColor: { type: "boolean", label: "Paint with the text color", default: false },
      colors: { type: "object", label: "Colors", default: {} },
    } },
  { type: "element.html", category: "element", label: "HTML embed", group: "Media", description: "Your own HTML, CSS or script: widgets, pixels, forms from other tools.", acceptsChildren: false, platforms: WEBBY,
    props: {
      code: { type: "code", label: "Code", default: `<div style="padding:16px;border-radius:12px;background:#f2f2f7;font:15px system-ui">Hello from custom code</div>`, required: true },
      mode: { type: "enum", label: "Runs", options: ["inline", "frame"], optionLabels: { inline: "In the page", frame: "Isolated frame" }, default: "inline" },
      height: { type: "number", label: "Frame height (0 = fit)", default: 0 },
    } },
];

/** Extra image options: art direction per device, and loading priority. */
export const IMAGE_V08_PROPS: Record<string, PropSpec> = {
  priority: { type: "boolean", label: "Load first (top of the page)", default: false },
  srcTablet: { type: "image", label: "Tablet image", group: "Per-device images" },
  srcPhone: { type: "image", label: "Phone image", group: "Per-device images" },
};
