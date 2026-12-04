import { CompileError, compileReact } from "../../../../packages/compiler-react/src/index.ts";
import { toJavaScript } from "../../../../packages/compiler-react/src/js-export.ts";
import { compileReactNative } from "../../../../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../../../../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../../../../packages/compiler-compose/src/index.ts";
import type { Node, Page, Project } from "../../../../packages/core/src/index.ts";
import { buildHtmlSite } from "../export-html/html.ts";
import { buildMarkdownSite } from "../export-html/markdown.ts";
import { buildFrameworkSite } from "../export-html/frameworks.ts";
import { buildServerSite, isServerLang } from "../export-html/server-site.ts";

/**
 * v1.1v code view: the code the current language exports, live next to the canvas. Same compilers as Export (minus
 * uploaded files, keys + icons), the current page's file picked by what's on it, the selected layer found in it.
 */
export interface CodeFiles { files: Record<string, string>; error?: string }

export function codeFiles(project: Project): CodeFiles {
  const lang = project.targets.language;
  try {
    if ((lang === "typescript" || lang === "javascript") && (project.targets.framework === "vue" || project.targets.framework === "svelte" || project.targets.framework === "angular")) return { files: buildFrameworkSite(project, project.targets.framework).files };
    if (lang === "typescript") return { files: compileReact(project).files };
    if (lang === "javascript") return { files: toJavaScript(compileReact(project).files).files };
    if (lang === "html") return { files: buildHtmlSite(project).files };
    if (lang === "markdown") return { files: buildMarkdownSite(project).files };
    if (isServerLang(lang)) return { files: buildServerSite(project, lang).files };
    if (lang === "react-native") return { files: compileReactNative(project).files };
    if (lang === "swift") return { files: compileSwiftUI(project).files };
    if (lang === "kotlin") return { files: compileCompose(project).files };
    return { files: {}, error: "This language has no code to show yet" };
  } catch (e) {
    if (e instanceof CompileError) { const errs = e.issues.filter((i) => (i as { level?: string }).level === "error"); return { files: {}, error: `Fix ${errs.length || "the"} issue(s) first: ${errs.slice(0, 2).map((i) => `${i.message}${(i as { path?: string }).path ? ` (${(i as { path?: string }).path})` : ""}`).join("; ")}` }; }
    return { files: {}, error: (e as Error).message || "Couldn't compile" };
  }
}

/** Files people read (pages, components, styles, config); generated runtimes and lockfiles go last. */
const RUNTIME = /(^|\/)(wren-app\.js|wren\.js|wren-logic\.js|site-js\.ts|runtime\/|node_modules\/)|\.(png|jpg|webp|ico)$|package-lock\.json$/;
export function orderedFiles(files: Record<string, string>): string[] {
  const rank = (k: string) => (RUNTIME.test(k) ? 3 : /\.(tsx|jsx|vue|svelte|swift|kt|html|md|py|php|go|java|rb|cs|rs|c)$/.test(k) ? 0 : /\.(ts|js|css)$/.test(k) ? 1 : 2);
  return Object.keys(files).sort((a, b) => rank(a) - rank(b) || a.split("/").length - b.split("/").length || a.localeCompare(b));
}

function* walk(n: Node): Generator<Node> { yield n; for (const c of n.children ?? []) yield* walk(c); }

/** Bits of text a layer shows (long enough to be telling, plain enough to survive any language's escaping). */
function textsOf(n: Node): string[] {
  const out: string[] = [];
  for (const k of ["text", "label", "title", "heading", "subheading", "body", "placeholder"]) {
    const v = n.props?.[k];
    if (typeof v !== "string") continue;
    for (const m of v.matchAll(/[A-Za-z][A-Za-z ,]{5,40}[A-Za-z]/g)) out.push(m[0]);
  }
  return out;
}

/** The file that holds this page: the one with most of the page's text in it. */
export function pageFileFor(files: Record<string, string>, page: Page | undefined): string | null {
  const names = orderedFiles(files).filter((k) => !RUNTIME.test(k) && !/\.(css|json|ya?ml|toml|lock|svg|txt|xml)$|README|MOBILE\.md|book\.md|\.d\.ts$/.test(k));
  if (!page) return names[0] ?? null;
  const texts = [...new Set([...walk(page.root)].flatMap(textsOf))].slice(0, 40);
  let best: string | null = null, top = 0;
  for (const k of names) {
    const src = files[k] ?? "";
    if (src.length > 400_000) continue;
    const score = texts.filter((t) => src.includes(t)).length;
    if (score > top || (score === top && score > 0 && best && k.length < best.length)) { top = score; best = k; }
  }
  if (best) return best;
  const want = page.route === "/" ? /(^|\/)(home|index)[^/]*$/i : new RegExp(`${page.route.split("/").filter(Boolean).pop()?.replace(/[^A-Za-z0-9]/g, "") ?? "x"}`, "i");
  return names.find((k) => want.test(k)) ?? names[0] ?? null;
}

const cls = (id: string) => `n-${id.replace(/[^A-Za-z0-9_-]/g, "")}`;

/** Lines [from, to] (0-based) where the layer is written in this file, or null. */
export function locate(code: string, node: Node | undefined): [number, number] | null {
  if (!node) return null;
  const lines = code.split("\n");
  const marks = [cls(node.id), `"${node.id}"`, `'${node.id}'`, ...textsOf(node)];
  let at = -1;
  for (const m of marks) { at = lines.findIndex((l) => l.includes(m)); if (at >= 0) break; }
  if (at < 0) return null;
  // The layer's block: the lines below it indented deeper, plus the line that closes it.
  const ind = (l: string) => l.length - l.trimStart().length;
  const base = ind(lines[at]!);
  let end = at;
  for (let i = at + 1; i < Math.min(lines.length, at + 80); i++) {
    const l = lines[i]!;
    if (!l.trim()) continue;
    if (ind(l) > base) { end = i; continue; }
    if (ind(l) === base && /^\s*(<\/|\)|\}|\]|end\b)/.test(l)) end = i;
    break;
  }
  return [at, end];
}

/** The layer a line belongs to (by its n-<id> class), for clicking code to select. */
export function nodeAtLine(line: string, page: Page | undefined): string | null {
  if (!page) return null;
  const ids = new Map([...walk(page.root)].map((n) => [cls(n.id), n.id]));
  for (const m of line.matchAll(/n-[A-Za-z0-9_-]+/g)) { const id = ids.get(m[0]); if (id) return id; }
  return null;
}

/* ------------------------------------------------------------------ highlighting */
export type Tok = { t: "kw" | "str" | "com" | "num" | "tag" | "attr" | "fn" | "txt"; s: string };
const KW = new Set("import export from default const let var function return if else for while switch case break continue new class extends implements interface type enum public private protected static readonly async await try catch finally throw this super true false null undefined nil void struct func init self some any as is in of let var val fun override package object data when where guard defer def elif lambda pass None True False end module require include use mod pub impl fn match crate trait mut ref yield namespace using".split(" "));
const RX = /(\/\/[^\n]*|\/\*.*?\*\/|<!--.*?-->|#(?![0-9a-fA-F]{3,8}\b)(?=\s|!)[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?[A-Za-z][\w.:-]*|\/?>)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$-]*)(?=\s*=\s*["'{])|([A-Za-z_$][\w$]*)(?=\()|([A-Za-z_$][\w$]*)/g;
export function highlight(line: string): Tok[] {
  const out: Tok[] = [];
  let at = 0;
  for (const m of line.matchAll(RX)) {
    if (m.index! > at) out.push({ t: "txt", s: line.slice(at, m.index) });
    const s = m[0];
    out.push({ t: m[1] ? "com" : m[2] ? "str" : m[3] ? "tag" : m[4] ? "num" : m[5] ? "attr" : m[6] ? (KW.has(s) ? "kw" : "fn") : KW.has(s) ? "kw" : "txt", s });
    at = m.index! + s.length;
  }
  if (at < line.length) out.push({ t: "txt", s: line.slice(at) });
  return out;
}

/** Test hook: the code an export would hold, without zipping. */
if (typeof window !== "undefined") (window as unknown as { __wrenCodeFilesFor?: (p: Project) => CodeFiles }).__wrenCodeFilesFor = codeFiles;
