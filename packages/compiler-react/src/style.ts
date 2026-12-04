import { parseToken } from "../../core/src/theme.ts";
import { fluidRange, fluidSpaceMin, fluidTypeMin } from "../../core/src/length.ts";
import { fluidCss } from "../../core/src/v08b.ts";
import type { StyleTokens, StyleValue, Theme } from "../../core/src/types.ts";

const ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const JUSTIFY: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around" };

/** Token -> CSS var reference, raw numbers stay numbers (React appends px). */
export function cssValue(v: StyleValue): string | number {
  const t = parseToken(v);
  if (!t) return v;
  return `var(--${t.kind}-${t.name})`;
}

export function styleToCss(style: StyleTokens | undefined): Record<string, string | number> {
  const css: Record<string, string | number> = {};
  if (!style) return css;
  const set = (k: string, v: StyleValue | undefined) => { if (v !== undefined) css[k] = cssValue(v); };
  if (style.direction) css.flexDirection = style.direction;
  if (style.wrap) css.flexWrap = "wrap";
  if (style.align) css.alignItems = ALIGN[style.align]!;
  if (style.justify) css.justifyContent = JUSTIFY[style.justify]!;
  set("gap", style.gap);
  set("padding", style.padding);
  if (style.paddingX !== undefined) { set("paddingLeft", style.paddingX); set("paddingRight", style.paddingX); }
  if (style.paddingY !== undefined) { set("paddingTop", style.paddingY); set("paddingBottom", style.paddingY); }
  set("margin", style.margin);
  set("width", style.width);
  set("maxWidth", style.maxWidth);
  set("minHeight", style.minHeight);
  set("background", style.background);
  set("color", style.color);
  set("borderRadius", style.radius);
  if (style.border !== undefined) { const v = cssValue(style.border); css.border = typeof v === "string" && v.startsWith("var(--color") ? `1px solid ${v}` : v; }
  set("boxShadow", style.shadow);
  set("fontSize", style.fontSize);
  if (style.fontWeight !== undefined) css.fontWeight = style.fontWeight;
  if (style.textAlign) css.textAlign = style.textAlign;
  return css;
}

export function styleAttr(style: StyleTokens | undefined): string {
  const css = styleToCss(style);
  const entries = Object.entries(css);
  if (!entries.length) return "";
  return ` style={{ ${entries.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")} }}`;
}

export function themeCss(theme: Theme): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(theme.colors)) lines.push(`  --color-${k}: ${v};`);
  for (const sw of theme.swatches ?? []) lines.push(`  --color-${sw.id}: ${sw.value};`);
  // Fluid scale (v0.9b): spacing + type tokens grow between the theme's screen widths instead of jumping.
  const r = fluidRange(theme), fs = theme.fluid?.space, ft = theme.fluid?.type;
  theme.spacing.forEach((v, i) => lines.push(`  --space-${i}: ${fs && v > 8 ? fluidCss(fluidSpaceMin(v, fs), v, r.from, r.to) : `${v}px`};`));
  for (const [k, v] of Object.entries(theme.radius)) lines.push(`  --radius-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(theme.typography.scale)) lines.push(`  --font-${k}: ${ft && v > 16 ? fluidCss(fluidTypeMin(v, ft), v, r.from, r.to) : `${v}px`};`);
  for (const [k, v] of Object.entries(theme.shadows)) lines.push(`  --shadow-${k}: ${v};`);
  lines.push(`  --font-body: ${theme.typography.fontFamily};`);
  lines.push(`  --font-heading: ${theme.typography.headingFamily};`);
  return `/* Generated from theme "${theme.name}". Edit tokens in the builder, not here. */\n:root {\n${lines.join("\n")}\n}\n`;
}
