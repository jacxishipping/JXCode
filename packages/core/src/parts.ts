import type { CssRule, Node } from "./types.ts";
import { newId } from "./walk.ts";

/**
 * Named inner parts of composite layers (the track of a progress bar, a tab's pill, an accordion's title...). Each part
 * is a stable class the studio canvas and every exported app render identically, so styling it with a CSS rule
 * ("& .el-progress__bar") works the same everywhere. The Inspector offers these as one-tap rules, so nobody needs to
 * know the class names. tests/parts.test.ts keeps this list in step with the renderers.
 */
export interface LayerPart { id: string; label: string; selector: string; starter?: string }

const P = (id: string, label: string, cls: string, starter = ""): LayerPart => ({ id, label, selector: `& .${cls}`, starter });

export const LAYER_PARTS: Record<string, LayerPart[]> = {
  "element.progress": [P("track", "Track", "el-progress__track", "height: 12px;\nbackground: #EEE;\nborder-radius: 999px;"), P("fill", "Fill", "el-progress__bar", "background: currentColor;"), P("head", "Label row", "el-progress__head")],
  "element.rating": [P("stars", "Stars", "el-rating__stars"), P("empty", "Empty stars", "el-rating__base"), P("filled", "Filled stars", "el-rating__fill", "color: #F5B301;"), P("label", "Label", "el-rating__label")],
  "element.list": [P("icon", "Bullet icons", "el-list__icon")],
  "element.avatar": [P("image", "Photo", "el-avatar__img"), P("meta", "Name + caption", "el-avatar__meta")],
  "element.code": [P("bar", "Title bar", "el-code__bar")],
  "element.typewriter": [P("word", "Typed word", "el-typewriter__word"), P("caret", "Caret", "el-typewriter__caret")],
  "element.countdown": [P("unit", "Each unit", "el-countdown__unit"), P("number", "Numbers", "el-countdown__num"), P("label", "Unit labels", "el-countdown__label")],
  "element.gallery": [P("item", "Each picture", "el-gallery__item")],
  "layout.ticker": [P("track", "Moving row", "l-ticker__track"), P("group", "Each loop", "l-ticker__group")],
  "layout.accordion": [P("title", "Title", "l-accordion__title"), P("icon", "Open icon", "l-accordion__icon"), P("body", "Panel", "l-accordion__body")],
  "layout.tabs": [P("bar", "Tab bar", "l-tabs__bar"), P("tab", "Tabs", "l-tabs__tab"), P("pane", "Panel", "l-tabs__pane")],
  "layout.carousel": [P("track", "Track", "l-carousel__track"), P("slide", "Each slide", "l-carousel__slide")],
  "layout.form": [P("actions", "Buttons row", "l-form__actions")],
  "element.input": [P("label", "Label", "field__label")],
  "element.textarea": [P("label", "Label", "field__label")],
  "element.select": [P("label", "Label", "field__label"), P("box", "Dropdown", "field__select")],
  "element.radioGroup": [P("label", "Label", "field__label"), P("choices", "Choices", "field__choices"), P("choice", "Each choice", "field__choice")],
  "element.toggle": [P("switch", "Switch", "field__switch")],
  "element.slider": [P("label", "Label", "field__label"), P("track", "Slider", "field__slider")],
  "element.ratingInput": [P("label", "Label", "field__label"), P("star", "Each star", "field__star")],
  "element.fileUpload": [P("label", "Label", "field__label"), P("drop", "Drop zone", "field__drop")],
  "element.signature": [P("label", "Label", "field__label"), P("pad", "Signing pad", "field__sign"), P("clear", "Clear button", "field__sign-clear")],
  "block.navbar": [P("inner", "Inner row", "b-navbar__inner"), P("brand", "Brand", "b-navbar__brand"), P("links", "Links", "b-navbar__links")],
  "block.hero": [P("inner", "Inner", "b-hero__inner"), P("copy", "Copy column", "b-hero__copy"), P("title", "Title", "b-hero__title")],
  "block.features": [P("grid", "Grid", "b-features__grid")],
  "block.pricing": [P("grid", "Plans grid", "b-pricing__grid")],
  "block.testimonials": [P("grid", "Quotes grid", "b-testimonials__grid")],
  "block.cta": [P("inner", "Panel", "b-cta__inner")],
  "block.contactForm": [P("form", "Form", "b-contact__form")],
  "block.footer": [P("inner", "Inner", "b-footer__inner"), P("brand", "Brand", "b-footer__brand"), P("links", "Links", "b-footer__links"), P("copy", "Copyright", "b-footer__copy")],
  "block.productGrid": [P("grid", "Grid", "b-products__grid")],
};

export const partsOf = (type: string): LayerPart[] => LAYER_PARTS[type] ?? [];

/** A ready CSS rule that styles one part of a layer. */
export function partRule(type: string, partId: string, css?: string): CssRule | null {
  const part = partsOf(type).find((x) => x.id === partId);
  return part ? { id: newId("rule"), selector: part.selector, css: css ?? part.starter ?? "" } : null;
}

/** Style a part of a layer in code (templates, MCP tools). Returns the node for chaining. */
export function stylePart<T extends Node>(node: T, partId: string, css: string): T {
  const r = partRule(node.type, partId, css);
  if (!r) throw new Error(`${node.type} has no part "${partId}"`);
  node.rules = [...(node.rules ?? []), r];
  return node;
}
