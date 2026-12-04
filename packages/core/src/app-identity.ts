import type { AppIdentity, LanguageId, Project } from "./types.ts";
import { appScheme } from "./commerce.ts";

/**
 * v1.1l: what a store listing needs from the app itself: the home-screen icon (one square image, Wren makes every
 * size + the Android adaptive layers), the launch screen, the home-screen name, version + build number and the
 * bundle id / package name. Images are asset refs; nothing here is a secret.
 */
export const APP_DEFAULTS: AppIdentity = { iconBg: "#FFFFFF", iconPad: 12, splash: { background: "#FFFFFF", size: 180 }, version: "1.0.0", build: 1 };
export const appOf = (p: Pick<Project, "app">): AppIdentity => ({ ...APP_DEFAULTS, ...(p.app ?? {}), splash: { ...APP_DEFAULTS.splash, ...(p.app?.splash ?? {}) } });
export function setApp(p: Project, patch: Partial<Omit<AppIdentity, "splash">> & { splash?: Partial<AppIdentity["splash"]> }): Project {
  const cur = appOf(p);
  return { ...p, app: { ...cur, ...patch, splash: { ...cur.splash, ...(patch.splash ?? {}) } } };
}
/** The icon image: its own, else the site favicon. */
export const appIconRef = (p: Project): string | undefined => appOf(p).icon || p.site?.favicon || undefined;
/** The launch-screen logo: its own, else the icon. */
export const splashRef = (p: Project): string | undefined => appOf(p).splash.image || appIconRef(p);
/** Home-screen name (iOS shows ~12 characters before it cuts off). */
export const appDisplayName = (p: Project): string => (appOf(p).name?.trim() || p.name || "App").slice(0, 30);

const slugOf = (p: Pick<Project, "name">) => p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
/** Bundle id (iOS) / application id (Android): your own, or app.wren.<name>. Same rules work for both stores. */
export function bundleIdFor(p: Project, lang: LanguageId = p.targets.language): string {
  const own = appOf(p).bundleId?.trim();
  if (own && !bundleIdProblem(own)) return own;
  if (lang === "swift") return `app.wren.${appScheme(p)}`;
  return `app.wren.${slugOf(p).replace(/-/g, "")}` || "app.wren.app";
}
const JAVA_WORDS = new Set("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null".split(" "));
export function bundleIdProblem(id: string): string | null {
  if (!id.trim()) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(id)) return "Use reverse-domain form with letters, numbers and _ (e.g. com.yourname.app)";
  if (id.length > 155) return "Keep it under 155 characters";
  const bad = id.split(".").find((x) => JAVA_WORDS.has(x));
  if (bad) return `"${bad}" can't be part of an Android package name`;
  return null;
}
export function versionProblem(v: string): string | null {
  return /^\d{1,4}(\.\d{1,4}){0,2}$/.test(v.trim()) ? null : "Versions look like 1.0 or 1.2.3";
}
/** Android's versionCode / iOS build: a whole number that goes up with every store upload. */
export const buildNumber = (p: Project): number => Math.max(1, Math.min(2_100_000_000, Math.floor(appOf(p).build || 1)));

/** One picture the studio renders at export (compilers only say where it goes and how big). */
export interface AppImage { path: string; kind: "icon" | "icon-round" | "foreground" | "splash"; size: number; /** Background colour baked in (icons must be opaque on iOS). */ bg?: string; /** Inset (%) around the image. */ pad: number }
/** Android's adaptive icon: 108dp canvas, the inner 66dp always shows. */
export const ADAPTIVE_PAD = 18;
