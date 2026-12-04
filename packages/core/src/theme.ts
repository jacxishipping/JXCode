import type { StyleValue, Theme } from "./types.ts";

export const DEFAULT_THEME: Theme = {
  id: "theme_clean",
  name: "Clean",
  colors: {
    primary: "#3D5A80",
    onPrimary: "#FFFFFF",
    secondary: "#98C1D9",
    background: "#FAFAF7",
    surface: "#FFFFFF",
    text: "#1F2933",
    muted: "#6B7280",
    border: "#E5E7EB",
    accent: "#EE6C4D",
  },
  typography: {
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    headingFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    scale: { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, xxl: 40, display: 56 },
  },
  spacing: [0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128],
  radius: { none: 0, sm: 4, md: 8, lg: 16, full: 9999 },
  shadows: {
    none: "none",
    sm: "0 1px 2px rgba(0,0,0,0.06)",
    md: "0 4px 12px rgba(0,0,0,0.08)",
    lg: "0 12px 32px rgba(0,0,0,0.12)",
  },
};

export type TokenKind = "color" | "space" | "radius" | "font" | "shadow";

const TOKEN_RE = /^(color|space|radius|font|shadow)\.([A-Za-z0-9]+)$/;

export function parseToken(v: StyleValue): { kind: TokenKind; name: string } | null {
  if (typeof v !== "string") return null;
  const m = TOKEN_RE.exec(v);
  return m ? { kind: m[1] as TokenKind, name: m[2]! } : null;
}

/** Resolve a token to its concrete value (used by native compilers that can't use CSS vars). */
export function resolveToken(theme: Theme, v: StyleValue): string | number | undefined {
  const t = parseToken(v);
  if (!t) return v;
  switch (t.kind) {
    case "color": return (theme.colors as Record<string, string>)[t.name] ?? theme.swatches?.find((x) => x.id === t.name)?.value;
    case "space": return theme.spacing[Number(t.name)];
    case "radius": return (theme.radius as Record<string, number>)[t.name];
    case "font": return (theme.typography.scale as Record<string, number>)[t.name];
    case "shadow": return (theme.shadows as Record<string, string>)[t.name];
  }
}

export function tokenExists(theme: Theme, v: StyleValue): boolean {
  const t = parseToken(v);
  if (!t) return true;
  return resolveToken(theme, v) !== undefined;
}
