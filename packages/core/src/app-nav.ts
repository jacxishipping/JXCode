import type { AppNavConfig, AppNavItem, Page, Project } from "./types.ts";
import { newId } from "./walk.ts";

/**
 * v1.1j native app navigation: tabs (each with its own history), a drawer, sheets and native title bars.
 * Compiled by React Native, SwiftUI and Compose; the studio's phone + tablet frames preview it.
 */
export const APP_NAV_STYLES: { id: AppNavConfig["style"]; label: string; description: string }[] = [
  { id: "stack", label: "Screens", description: "One screen at a time. Your navbar and links move people around, Back goes back." },
  { id: "tabs", label: "Tab bar", description: "A bottom tab bar for up to 5 main screens. Each tab remembers where you were." },
  { id: "drawer", label: "Side menu", description: "A menu that slides in from the side, for apps with many sections." },
];
export const APP_NAV_MAX_TABS = 5;

/** Icons that read well in a tab bar, with their SF Symbol (iOS) + Material (Android) twins. */
export const NAV_ICONS: Record<string, { sf: string; material: string }> = {
  house: { sf: "house", material: "Home" },
  search: { sf: "magnifyingglass", material: "Search" },
  "layout-grid": { sf: "square.grid.2x2", material: "GridView" },
  briefcase: { sf: "briefcase", material: "Work" },
  "shopping-bag": { sf: "bag", material: "ShoppingBag" },
  "shopping-cart": { sf: "cart", material: "ShoppingCart" },
  user: { sf: "person", material: "Person" },
  users: { sf: "person.2", material: "Group" },
  settings: { sf: "gearshape", material: "Settings" },
  heart: { sf: "heart", material: "Favorite" },
  star: { sf: "star", material: "Star" },
  bell: { sf: "bell", material: "Notifications" },
  "message-circle": { sf: "bubble.left", material: "Chat" },
  mail: { sf: "envelope", material: "Email" },
  calendar: { sf: "calendar", material: "CalendarMonth" },
  "book-open": { sf: "book", material: "MenuBook" },
  newspaper: { sf: "newspaper", material: "Article" },
  image: { sf: "photo", material: "Image" },
  "circle-play": { sf: "play.circle", material: "PlayCircle" },
  music: { sf: "music.note", material: "MusicNote" },
  "map-pin": { sf: "mappin.and.ellipse", material: "Place" },
  info: { sf: "info.circle", material: "Info" },
  phone: { sf: "phone", material: "Phone" },
  "circle-help": { sf: "questionmark.circle", material: "Help" },
  tag: { sf: "tag", material: "LocalOffer" },
  "chart-column": { sf: "chart.bar", material: "BarChart" },
  folder: { sf: "folder", material: "Folder" },
  bookmark: { sf: "bookmark", material: "Bookmark" },
  compass: { sf: "safari", material: "Explore" },
  sparkles: { sf: "sparkles", material: "AutoAwesome" },
};
export const navIcon = (name: string) => NAV_ICONS[name] ?? NAV_ICONS.house!;

export function defaultAppNav(): AppNavConfig { return { style: "stack", items: [], header: false, hideSiteNav: true, present: {} }; }
export const appNavOf = (p: Pick<Project, "appNav">): AppNavConfig => ({ ...defaultAppNav(), ...(p.appNav ?? {}) });

/** A good icon for a page from its route / name. */
export function guessNavIcon(pg: Pick<Page, "route" | "name">): string {
  const t = `${pg.route} ${pg.name}`.toLowerCase();
  const rules: [RegExp, string][] = [
    [/^\/ |home/, "house"], [/search|find/, "search"], [/shop|store|product/, "shopping-bag"], [/cart|checkout|bag/, "shopping-cart"],
    [/account|profile|me\b|sign/, "user"], [/team|people|about|studio/, "users"], [/setting/, "settings"], [/blog|news|journal|post/, "newspaper"],
    [/work|project|portfolio|case/, "briefcase"], [/contact|support/, "message-circle"], [/event|calendar|book/, "calendar"], [/gallery|photo/, "image"],
    [/video|watch/, "circle-play"], [/music|listen/, "music"], [/location|map|visit/, "map-pin"], [/help|faq/, "circle-help"], [/pricing|plan/, "tag"],
    [/dashboard|stats|analytics/, "chart-column"], [/saved|favou?rite|wish/, "heart"], [/docs|guide|learn/, "book-open"],
  ];
  if (pg.route === "/") return "house";
  return rules.find(([r]) => r.test(t))?.[1] ?? "layout-grid";
}

/** Main screens worth a tab: static pages, not sign-in / reset / cart-checkout plumbing, home first. */
export function navCandidates(p: Project): Page[] {
  const skip = new Set([p.auth?.signInRoute, p.auth?.resetRoute].filter(Boolean) as string[]);
  return p.pages
    .filter((pg) => !pg.route.includes(":") && !skip.has(pg.route) && !/\/(sign-?in|sign-?up|reset|thanks|thank-you|checkout|404)/.test(pg.route))
    .sort((a, b) => (a.route === "/" ? -1 : b.route === "/" ? 1 : a.route.split("/").length - b.route.split("/").length))
    // Sub-pages (/studio/team) live under their section's tab, not as their own.
    .filter((pg, _i, all) => !all.some((o) => o !== pg && o.route !== "/" && pg.route.startsWith(`${o.route}/`)));
}

/** Switch style; tabs + drawer fill themselves from the main pages when empty. */
export function setAppNavStyle(p: Project, style: AppNavConfig["style"]): Project {
  const cur = appNavOf(p);
  let items = cur.items.filter((i) => p.pages.some((pg) => pg.id === i.pageId));
  if (style !== "stack" && !items.length) items = navCandidates(p).slice(0, style === "tabs" ? 4 : 8).map((pg) => ({ id: newId("nav"), pageId: pg.id, label: shortLabel(pg.name), icon: guessNavIcon(pg) }));
  if (style === "tabs") items = items.slice(0, APP_NAV_MAX_TABS);
  return { ...p, appNav: { ...cur, style, items } };
}
const shortLabel = (name: string) => (name.length > 12 ? name.split(/\s+/)[0]! : name) || "Screen";

export function updateAppNav(p: Project, patch: Partial<Omit<AppNavConfig, "items" | "present">>): Project { return { ...p, appNav: { ...appNavOf(p), ...patch } }; }
export function addNavItem(p: Project, pageId: string): Project {
  const cur = appNavOf(p), pg = p.pages.find((x) => x.id === pageId);
  if (!pg || (cur.style === "tabs" && cur.items.length >= APP_NAV_MAX_TABS)) return p;
  return { ...p, appNav: { ...cur, items: [...cur.items, { id: newId("nav"), pageId, label: shortLabel(pg.name), icon: guessNavIcon(pg) }] } };
}
export function updateNavItem(p: Project, id: string, patch: Partial<Omit<AppNavItem, "id">>): Project {
  const cur = appNavOf(p);
  return { ...p, appNav: { ...cur, items: cur.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) } };
}
export function removeNavItem(p: Project, id: string): Project { const cur = appNavOf(p); return { ...p, appNav: { ...cur, items: cur.items.filter((i) => i.id !== id) } }; }
export function moveNavItem(p: Project, id: string, to: number): Project {
  const cur = appNavOf(p), items = [...cur.items], from = items.findIndex((i) => i.id === id);
  if (from < 0) return p;
  const [it] = items.splice(from, 1); items.splice(Math.max(0, Math.min(items.length, to)), 0, it!);
  return { ...p, appNav: { ...cur, items } };
}
export function setPagePresent(p: Project, pageId: string, how: "push" | "sheet" | "full"): Project {
  const cur = appNavOf(p), present = { ...cur.present };
  if (how === "push") delete present[pageId]; else present[pageId] = how;
  return { ...p, appNav: { ...cur, present } };
}

/** What the compilers need: routes instead of page ids, dead items dropped. */
export interface AppNavPlan {
  style: AppNavConfig["style"]; header: boolean; hideSiteNav: boolean;
  items: { route: string; label: string; icon: string; sf: string; material: string; members: boolean }[];
  /** route → sheet | full */
  present: Record<string, "sheet" | "full">;
  /** Page id → title (native title bars). */
  titles: Record<string, string>;
}
export function appNavPlan(p: Project): AppNavPlan {
  const c = appNavOf(p);
  const items = c.style === "stack" ? [] : c.items.flatMap((i) => {
    const pg = p.pages.find((x) => x.id === i.pageId);
    if (!pg || pg.route.includes(":")) return [];
    const ic = navIcon(i.icon);
    return [{ route: pg.route, label: i.label || pg.name, icon: NAV_ICONS[i.icon] ? i.icon : "house", sf: ic.sf, material: ic.material, members: !!i.members }];
  }).slice(0, c.style === "tabs" ? APP_NAV_MAX_TABS : 50);
  const style = items.length ? c.style : "stack";
  const present: Record<string, "sheet" | "full"> = {};
  for (const [id, how] of Object.entries(c.present)) { const pg = p.pages.find((x) => x.id === id); if (pg && how !== "push" && !items.some((i) => i.route === pg.route)) present[pg.route] = how; }
  return { style, header: c.header, hideSiteNav: style !== "stack" && c.hideSiteNav, items, present, titles: Object.fromEntries(p.pages.map((pg) => [pg.id, pg.name])) };
}
/** Website navbar + footer blocks that the apps hide when tabs / a drawer take over. */
export const SITE_NAV_TYPES = new Set(["block.navbar", "block.footer"]);

/** The project without website navbars + footers (the apps' tab bar / side menu replaces them). */
export function withoutSiteNav(p: Project): Project {
  type N = Project["pages"][number]["root"];
  const strip = (n: N): N => (n.children ? { ...n, children: n.children.filter((c) => !SITE_NAV_TYPES.has(c.type)).map(strip) } : n);
  return { ...p, pages: p.pages.map((pg) => ({ ...pg, root: strip(pg.root) })), components: p.components?.map((c) => ({ ...c, root: strip(c.root) })) };
}
