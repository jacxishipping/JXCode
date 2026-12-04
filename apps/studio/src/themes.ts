import type { Theme } from "../../../packages/core/src/index.ts";
import { DEFAULT_THEME } from "../../../packages/core/src/index.ts";

const t = (id: string, name: string, colors: Partial<Theme["colors"]>, extra: Partial<Theme> = {}): Theme => ({
  ...structuredClone(DEFAULT_THEME), id, name, colors: { ...DEFAULT_THEME.colors, ...colors }, ...extra,
});

export const FONT_STACKS: { id: string; label: string; stack: string }[] = [
  { id: "system", label: "System", stack: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI Variable', 'Segoe UI', Inter, Roboto, system-ui, sans-serif" },
  { id: "rounded", label: "Rounded", stack: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', system-ui, sans-serif" },
  { id: "serif", label: "Editorial", stack: "'New York', 'Iowan Old Style', 'Palatino Linotype', Georgia, 'Times New Roman', serif" },
  { id: "grotesk", label: "Grotesk", stack: "'Helvetica Neue', Helvetica, Arial, 'Segoe UI', sans-serif" },
  { id: "mono", label: "Mono", stack: "ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace" },
];

export const THEME_PRESETS: Theme[] = [
  t("theme_clean", "Clean", {}),
  t("theme_warm", "Warm matte", { primary: "#7A4E2D", secondary: "#E9D8C4", background: "#FBF7F2", accent: "#C2563A", text: "#2A211C", muted: "#7A6E66", border: "#E8DED3" }),
  t("theme_matte", "Matte", { primary: "#2F3A34", onPrimary: "#F3F0EA", secondary: "#E6E1D7", background: "#F1EEE8", surface: "#F8F6F2", text: "#1D1E1C", muted: "#6E6A62", border: "#DFD9CF", accent: "#B0603F" }, {
    radius: { none: 0, sm: 6, md: 10, lg: 18, full: 9999 },
    shadows: { none: "none", sm: "0 1px 2px rgba(29,30,28,.05)", md: "0 10px 30px rgba(29,30,28,.07)", lg: "0 28px 70px rgba(29,30,28,.10)" },
  }),
  t("theme_editorial", "Editorial", { primary: "#0E4A3F", onPrimary: "#FBF8EE", secondary: "#DCE5D3", background: "#FBF8EE", surface: "#FBF8EE", text: "#1B1B19", muted: "#77746B", border: "#1B1B19", accent: "#F6D7C3" }, {
    radius: { none: 0, sm: 8, md: 12, lg: 28, full: 9999 },
    shadows: { none: "none", sm: "3px 3px 0 0 #1B1B19", md: "5px 5px 0 0 #1B1B19", lg: "8px 8px 0 0 #1B1B19" },
  }),
  t("theme_midnight", "Midnight", { primary: "#7C9CFF", onPrimary: "#0B1020", secondary: "#232B45", background: "#0B1020", surface: "#141B30", text: "#E8ECF8", muted: "#9AA3BD", border: "#26304D", accent: "#FF8FAB" }),
  t("theme_forest", "Forest", { primary: "#2F5D50", secondary: "#CFE3D6", background: "#F4F7F3", surface: "#FFFFFF", text: "#1C2B25", muted: "#5F7069", border: "#DCE6DF", accent: "#E09F3E" }),
  t("theme_mono", "Mono", { primary: "#111111", secondary: "#EDEDED", background: "#FFFFFF", surface: "#FAFAFA", text: "#111111", muted: "#6B6B6B", border: "#E6E6E6", accent: "#FF3B30" }),
  t("theme_coral", "Coral pop", { primary: "#E4572E", secondary: "#FFE3D8", background: "#FFF8F4", surface: "#FFFFFF", text: "#2B1B17", muted: "#8A6D63", border: "#F3DED5", accent: "#2E86AB" }),
  t("theme_lavender", "Lavender", { primary: "#6D5BD0", secondary: "#E6E1FA", background: "#F8F7FD", surface: "#FFFFFF", text: "#211C3A", muted: "#6E6893", border: "#E4E0F5", accent: "#F2A541" }),
  t("theme_ocean", "Ocean", { primary: "#0E7490", secondary: "#D7F1F5", background: "#F5FBFC", surface: "#FFFFFF", text: "#0F2830", muted: "#5B7480", border: "#DCEBEF", accent: "#F59E0B" }),
  t("theme_sand", "Sand", { primary: "#9C5B3B", secondary: "#F1E4D3", background: "#FBF7F1", surface: "#FFFFFF", text: "#2E2219", muted: "#84776A", border: "#EADFD0", accent: "#4E7D6B" }),
  t("theme_mint", "Mint", { primary: "#0F9F7A", secondary: "#D9F5EC", background: "#F6FCFA", surface: "#FFFFFF", text: "#10291F", muted: "#5E7A70", border: "#DDEEE7", accent: "#3B82F6" }),
  t("theme_rose", "Rose", { primary: "#BE3A62", secondary: "#FBE3EA", background: "#FFF8FA", surface: "#FFFFFF", text: "#2D1520", muted: "#8C6B77", border: "#F3DCE3", accent: "#C9A15B" }),
  t("theme_grape", "Grape night", { primary: "#A78BFA", onPrimary: "#140F24", secondary: "#2A2240", background: "#0E0B18", surface: "#171226", text: "#EEEAFB", muted: "#A59DC2", border: "#2B2442", accent: "#F472B6" }),
  t("theme_slate", "Slate", { primary: "#1F4FD8", secondary: "#E3EAFB", background: "#F7F8FA", surface: "#FFFFFF", text: "#111827", muted: "#64748B", border: "#E2E8F0", accent: "#0EA5E9" }),
];
