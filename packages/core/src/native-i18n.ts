/**
 * Languages in native apps (React Native, SwiftUI, Compose). Each screen is compiled once per language from the
 * translated project (so lists, component copies, CMS lists and page titles are all covered), and the app picks the
 * body for the current language at runtime. Translated CMS rows ship per language for formulas + item screens.
 */
import type { Project } from "./types.ts";
import { coreRegistry, type Registry } from "./registry.ts";
import { rowsOf } from "./cms.ts";
import { defaultLocale, isMultilingual, localeDir, localesOf, translateProject } from "./v08b.ts";

export interface LocaleBuild { code: string; /** Identifier suffix for generated names ("Fr", "ZhCn"); "" when there's one language. */ ident: string; project: Project; isDefault: boolean }

const identOf = (code: string) => code.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join("") || "L";

/** One build per language (default first); just the project itself when it has one language. */
export function localeBuilds(p: Project, registry: Registry = coreRegistry): LocaleBuild[] {
  if (!isMultilingual(p)) return [{ code: defaultLocale(p), ident: "", project: p, isDefault: true }];
  const def = defaultLocale(p);
  return localesOf(p).map((l) => ({ code: l.code, ident: identOf(l.code), project: l.code === def ? p : translateProject(p, l.code, registry), isDefault: l.code === def }));
}

/** Locales for the app bundle (code, name, direction), or undefined with one language. */
export function bundleLocales(p: Project): { code: string; name: string; dir: "ltr" | "rtl" }[] | undefined {
  if (!isMultilingual(p)) return undefined;
  return localesOf(p).map((l) => ({ code: l.code, name: l.name, dir: localeDir(p, l.code) }));
}

/** A language's collections (translated rows), keyed like the bundle's data. */
export const localeData = (tp: Project): Record<string, Record<string, unknown>[]> => Object.fromEntries(tp.data.collections.map((c) => [c.id, rowsOf(c) as Record<string, unknown>[]]));
