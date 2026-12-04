import type { CssRule, Node, Project } from "./types.ts";
import { mapAll } from "./ops.ts";
import { newId } from "./walk.ts";

/**
 * v0.9b: per-layer CSS rules + the site stylesheet. Small, careful helpers: rules can't break out of their
 * block (braces are rejected), "&" is the layer, at-rules are limited to the ones that wrap rules.
 */

const AT_OK = /^@(media|container|supports|layer)\b[^{};]*$/i;

/** Split "a, b:is(c, d)" at top-level commas only. */
export function splitSelectors(sel: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "", quote = "";
  for (const ch of sel) {
    if (quote) { cur += ch; if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The rule's selector with "&" swapped for the layer's own selector (no "&" = something inside it). */
export function resolveSelector(rule: Pick<CssRule, "selector">, self: string): string {
  const parts = splitSelectors(rule.selector.trim() || "&");
  return parts.map((p) => (p.includes("&") ? p.replace(/&/g, self) : `${self} ${p}`)).join(",");
}

/** Declarations that are safe inside one rule block (comments + braces removed). */
export function cleanDeclarations(css: string): string {
  return String(css ?? "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/[{}]/g, "").split(";").map((d) => d.trim()).filter((d) => /^-{0,2}[A-Za-z_][\w-]*\s*:/.test(d)).join(";");
}

/** CSS text for one rule, or "" when it's empty / not usable. */
export function ruleCss(rule: CssRule, self: string): string {
  const decl = cleanDeclarations(rule.css);
  if (!decl || /[{}<]/.test(rule.selector)) return "";
  const block = `${resolveSelector(rule, self)}{${decl}}`;
  const at = rule.at?.trim();
  if (!at) return block;
  return AT_OK.test(at) ? `${at}{${block}}` : "";
}

/** Problems with one layer rule. */
export function cssRuleIssues(rule: CssRule): string[] {
  const out: string[] = [];
  if (/[{}<]/.test(rule.selector)) out.push(`Selector "${rule.selector}" can't contain { } or <`);
  if (rule.at?.trim() && !AT_OK.test(rule.at.trim())) out.push(`"${rule.at}" isn't a wrapper at-rule (use @media, @container, @supports or @layer)`);
  if (/[{}]/.test(rule.css)) out.push("Declarations can't contain { } (one rule per block: add another rule)");
  else if (rule.css.trim() && !cleanDeclarations(rule.css)) out.push("No declarations found (write property: value;)");
  return out;
}

/** Problems with the site stylesheet: unbalanced braces, unclosed comments/strings, insecure imports. */
export function stylesheetIssues(css: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = "", comment = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]!, next = css[i + 1];
    if (comment) { if (ch === "*" && next === "/") { comment = false; i++; } continue; }
    if (quote) { if (ch === "\\") { i++; continue; } if (ch === quote) quote = ""; continue; }
    if (ch === "/" && next === "*") { comment = true; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}") { depth--; if (depth < 0) { out.push("A } closes more than was opened"); depth = 0; } }
  }
  if (comment) out.push("A /* comment */ isn't closed");
  if (quote) out.push("A quoted string isn't closed");
  if (depth > 0) out.push(`${depth} block${depth === 1 ? " isn't" : "s aren't"} closed (missing })`);
  if (/@import\s+(url\()?\s*["']?http:/i.test(css)) out.push("@import over http:// is blocked on https sites (use https://)");
  if (/<\/?style/i.test(css)) out.push("Leave out <style> tags: this is plain CSS");
  return out;
}

/** Keep the stylesheet from closing its own <style> tag in prerendered HTML. */
export const safeStylesheet = (css: string) => String(css ?? "").replace(/<\/style/gi, "<\\/style");

/** A fresh rule (selector defaults to the layer itself). */
export const newCssRule = (r: Partial<Omit<CssRule, "id">> = {}): CssRule => ({ id: newId("rule"), selector: r.selector ?? "&", ...(r.at ? { at: r.at } : {}), css: r.css ?? "" });

/** Replace a layer's CSS rules (an empty list removes the field). */
export function setNodeRules(p: Project, id: string, rules: CssRule[]): Project {
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    // An empty condition means "always": drop it instead of storing "".
    const out: Node = { ...n, rules: rules.map(({ at, ...r }) => (at?.trim() ? { ...r, at } : r)) };
    if (!rules.length) delete out.rules;
    return out;
  });
}
