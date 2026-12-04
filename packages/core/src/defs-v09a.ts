import type { BlockDefinition, Support } from "./registry.ts";
import type { Platform } from "./types.ts";

/** v0.9a: Lottie + Rive animation players. */

const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };

export const SAMPLE_LOTTIE = "https://lottie.host/4db68bbd-31f6-4cd8-84eb-189de081159a/IGmMCqhzpt.lottie";
export const SAMPLE_RIVE = "https://cdn.rive.app/animations/vehicles.riv";

export const V09A_DEFS: BlockDefinition[] = [
  { type: "element.lottie", category: "element", label: "Lottie", group: "Media", description: "A Lottie (.json) or dotLottie (.lottie) animation. Paste a link from LottieFiles.", acceptsChildren: false, platforms: ALL,
    props: {
      src: { type: "url", label: "Animation URL (.lottie or .json)", default: SAMPLE_LOTTIE },
      play: { type: "enum", label: "Plays", options: ["auto", "inView", "hover", "click"], optionLabels: { auto: "Right away", inView: "When scrolled into view", hover: "On hover", click: "On click / tap" }, default: "inView" },
      loop: { type: "boolean", label: "Loop", default: true },
      speed: { type: "number", label: "Speed", default: 1 },
      height: { type: "number", label: "Height", default: 280 },
      label: { type: "string", label: "Description (screen readers)", default: "" },
    } },
  { type: "element.rive", category: "element", label: "Rive", group: "Media", description: "An interactive Rive (.riv) animation with its state machine.", acceptsChildren: false, platforms: ALL,
    props: {
      src: { type: "url", label: "Rive file URL (.riv)", default: SAMPLE_RIVE },
      stateMachine: { type: "string", label: "State machine", default: "bumpy" },
      artboard: { type: "string", label: "Artboard (blank = default)", default: "" },
      fit: { type: "enum", label: "Fit", options: ["contain", "cover", "fill", "fitWidth", "fitHeight"], optionLabels: { contain: "Contain", cover: "Cover", fill: "Stretch", fitWidth: "Fit width", fitHeight: "Fit height" }, default: "contain" },
      height: { type: "number", label: "Height", default: 320 },
      label: { type: "string", label: "Description (screen readers)", default: "" },
    } },
];
