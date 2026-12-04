import { ICON_PATHS } from "./icon-data.ts";
export { ICON_PATHS };
export const ICON_NAMES = Object.keys(ICON_PATHS);
export const hasIcon = (name: unknown) => typeof name === "string" && name in ICON_PATHS;
/** Inner SVG markup for a 24x24 Lucide-style icon (stroke = currentColor). */
export const iconInner = (name: unknown) => ICON_PATHS[String(name)] ?? ICON_PATHS["circle"]!;
