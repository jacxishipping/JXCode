import type { BlockDefinition, Support } from "./registry.ts";
import type { Platform } from "./types.ts";
import { starterPhoto } from "./starter.ts";

/** v0.8b: photo galleries (CMS gallery fields) and a language switcher. */

const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };

const pic = (seed: string) => ({ src: starterPhoto(seed, 900, 901), alt: "" });

export const V08B_DEFS: BlockDefinition[] = [
  { type: "element.gallery", category: "element", label: "Gallery", group: "Media", description: "A grid of photos with a full-screen viewer. Connect it to a CMS gallery field.", acceptsChildren: false, platforms: ALL,
    props: {
      images: { type: "list", label: "Images", bindable: true, item: { src: { type: "image", label: "Image" }, alt: { type: "string", label: "Alt text" } }, default: [pic("g1"), pic("g2"), pic("g3"), pic("g4"), pic("g5"), pic("g6")] },
      columns: { type: "number", label: "Columns", default: 3 },
      gap: { type: "number", label: "Gap", default: 12 },
      aspect: { type: "enum", label: "Shape", options: ["square", "4:3", "3:2", "16:9", "portrait", "auto"], optionLabels: { square: "Square", "4:3": "4:3", "3:2": "3:2", "16:9": "Wide", portrait: "Portrait", auto: "Original" }, default: "square" },
      lightbox: { type: "boolean", label: "Open full screen on tap", default: true },
    } },
  { type: "element.localeSwitcher", category: "element", label: "Language switcher", group: "Basic", description: "Lets visitors pick a language. Add languages in Settings → Languages.", acceptsChildren: false, platforms: ALL,
    props: {
      variant: { type: "enum", label: "Style", options: ["dropdown", "inline"], optionLabels: { dropdown: "Dropdown", inline: "Links" }, default: "dropdown" },
      codes: { type: "boolean", label: "Show codes (EN, FR)", default: false },
    } },
];
