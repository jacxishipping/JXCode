import type { CustomCode, LanguageId, MobileTarget, Project } from "./types.ts";

export interface LanguageInfo {
  id: LanguageId;
  label: string;
  /** What the exported project looks like. */
  stack: string;
  web: "full" | "backend-only" | "content-only";
  /** Mobile platforms this language can produce natively. Empty = mobile locked. */
  mobile: ("ios" | "android")[];
  wave: 0 | 1 | 2; // 0 = Phase 1, 1 = languages wave 1, 2 = wave 2
  experimental?: boolean;
  frameworks?: string[];
}

export const LANGUAGES: Record<LanguageId, LanguageInfo> = {
  typescript: { id: "typescript", label: "TypeScript (React)", stack: "React + Vite/Next.js, Node backend", web: "full", mobile: [], wave: 0, frameworks: ["react", "vue", "svelte", "angular"] },
  javascript: { id: "javascript", label: "JavaScript (React)", stack: "React + Vite in plain JavaScript (.jsx), same app as the TypeScript export", web: "full", mobile: [], wave: 1, frameworks: ["react", "vue", "svelte", "angular"] },
  "react-native": { id: "react-native", label: "React Native", stack: "Expo / React Native, React Native Web for the site", web: "full", mobile: ["ios", "android"], wave: 0 },
  swift: { id: "swift", label: "Swift", stack: "SwiftUI app, optional Vapor backend", web: "backend-only", mobile: ["ios"], wave: 2 },
  kotlin: { id: "kotlin", label: "Kotlin", stack: "Jetpack Compose app, Ktor backend", web: "full", mobile: ["android"], wave: 2 },
  html: { id: "html", label: "HTML / CSS", stack: "Plain HTML + CSS pages, a small script, no build step", web: "full", mobile: [], wave: 1 },
  python: { id: "python", label: "Python", stack: "The site + its own Python server (standard library, nothing to install)", web: "full", mobile: [], wave: 1 },
  php: { id: "php", label: "PHP", stack: "The site + its own PHP 8 server (no framework, any PHP host)", web: "full", mobile: [], wave: 1 },
  ruby: { id: "ruby", label: "Ruby", stack: "The site + its own Ruby 3 server (standard library, no gems)", web: "full", mobile: [], wave: 2 },
  go: { id: "go", label: "Go", stack: "The site + its own Go server (net/http, one binary)", web: "full", mobile: [], wave: 2 },
  java: { id: "java", label: "Java", stack: "The site + its own Java 17+ server (JDK only, one file)", web: "full", mobile: [], wave: 2 },
  csharp: { id: "csharp", label: "C#", stack: "The site + its own ASP.NET Core server (.NET 8, no NuGet packages)", web: "full", mobile: [], wave: 2 },
  rust: { id: "rust", label: "Rust", stack: "The site + its own Rust server (one binary: tiny_http + ureq)", web: "full", mobile: [], wave: 2 },
  c: { id: "c", label: "C", stack: "The site + a small C server (POSIX, site + forms)", web: "full", mobile: [], wave: 2, experimental: true },
  cpp: { id: "cpp", label: "C++", stack: "The site + a small C++17 server (POSIX, site + forms)", web: "full", mobile: [], wave: 2, experimental: true },
  markdown: { id: "markdown", label: "Markdown", stack: "Every page as Markdown + front matter (GitHub Pages, docs, notes) and a one-file book", web: "content-only", mobile: [], wave: 1 },
};

export const DEFAULT_LANGUAGE: LanguageId = "typescript";

/** Which mobile targets are open for a language. */
export function mobileTargetsFor(lang: LanguageId): MobileTarget[] {
  if (lang === "react-native") return ["react-native"];
  if (lang === "swift") return ["swift"];
  if (lang === "kotlin") return ["kotlin"];
  return [];
}

export interface MobileGate {
  allowed: boolean;
  platforms: ("ios" | "android")[];
  reason?: string;
  /** What the UI should offer when locked. */
  offer?: "convert-to-react-native";
}

/** Core rule: mobile publish is locked unless the language supports mobile. */
export function mobileGate(project: Project): MobileGate {
  const info = LANGUAGES[project.targets.language];
  if (info.mobile.length > 0) return { allowed: true, platforms: info.mobile };
  return {
    allowed: false,
    platforms: [],
    reason: `${info.label} can't build native mobile apps. Convert the project to React Native to unlock iOS + Android.`,
    offer: "convert-to-react-native",
  };
}

export interface ConversionReport {
  from: LanguageId;
  to: LanguageId;
  carriedOver: string[];
  needsRewrite: Pick<CustomCode, "id" | "name" | "language">[];
  /** Publishing is blocked until every needsRewrite item is fixed. */
  publishBlocked: boolean;
}

/**
 * Convert a project to another language. Visual content (tree, theme, data, logic, integrations)
 * carries over untouched because it lives in the Project Tree. Hand-written code in a different
 * language is flagged, never silently dropped or mistranslated.
 */
export function convertLanguage(project: Project, to: LanguageId): { project: Project; report: ConversionReport } {
  const from = project.targets.language;
  const customCode = project.customCode.map((c) =>
    c.language === to ? { ...c, status: "ok" as const } : { ...c, status: "needs-rewrite" as const },
  );
  const needsRewrite = customCode.filter((c) => c.status === "needs-rewrite").map(({ id, name, language }) => ({ id, name, language }));
  const mobile = mobileTargetsFor(to)[0] ?? null;
  const next: Project = {
    ...project,
    targets: { language: to, framework: LANGUAGES[to].frameworks?.[0], mobile },
    customCode,
    version: project.version + 1,
  };
  return {
    project: next,
    report: {
      from,
      to,
      carriedOver: ["pages", "blocks & layouts", "theme", "data collections", "visual logic", "integrations"],
      needsRewrite,
      publishBlocked: needsRewrite.length > 0,
    },
  };
}

export function convertToReactNative(project: Project) {
  return convertLanguage(project, "react-native");
}
