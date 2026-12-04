import { assetPaths, defaultLocale, findNode, localesOf, pageDescription, pageTitle, siteOf, translateProject, type Project } from "../../../../packages/core/src/index.ts";
import { withPaths } from "./html.ts";
import { renderSite, type StaticRoute } from "./render.tsx";

/**
 * v1.1r: the project as Markdown. Every page (every CMS item, every language) drawn with the canvas renderer, then
 * read back as Markdown: headings, text, links, images, lists, quotes, tables, FAQs, tabs, cards, forms (listed).
 * One .md file per address with YAML front matter (title, description, permalink, CMS fields), so it's a GitHub
 * Pages / Jekyll site as-is and drops into Eleventy, Astro, Hugo, Docusaurus, Obsidian or Notion. Plus book.md: the
 * whole site in one file (a README-style export).
 */
export interface MarkdownSite { files: Record<string, string>; notes: string[]; pages: string[] }

/** "/" → index.md, "/work" → work.md, "/blog/hello" → blog/hello.md */
export function mdFileFor(path: string): string {
  const segs = path.split(/[?#]/)[0]!.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).map((s) => s.replace(/[\\/:*?"<>|]/g, "-"));
  return segs.length ? `${segs.join("/")}.md` : "index.md";
}

/** Relative link from one file to another ("blog/a.md" → "work.md" = "../work.md"). */
export function relPath(from: string, to: string): string {
  const a = from.split("/").slice(0, -1), b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join("/") || to;
}

const norm = (p: string) => (p.replace(/\/+$/, "") || "/");
const BLOCK = new Set(["ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DETAILS", "DIALOG", "DIV", "DL", "DT", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "SUMMARY", "TABLE", "UL", "VIDEO", "IFRAME", "AUDIO", "WREN-IF"]);
const SKIP = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "SVG", "INPUT", "TEXTAREA", "SELECT", "OPTION", "CANVAS", "OBJECT", "LINK", "META"]);

interface Ctx {
  from: string;
  /** Internal address → its file, relative to `from`. */
  link: (href: string) => string;
  /** A button's action → where it goes (navigate / open URL). */
  buttonHref: (el: Element) => string | undefined;
  /** Widgets whose markup is only their starting frame (counters start at 0): their real text. */
  special: (el: Element) => string | undefined;
  /** Set while drawing a card that is one big link: the first heading inside becomes the link. */
  card?: { href: string; used: boolean };
  forms: number;
}

const escText = (s: string) => s.replace(/([\\`*_[\]<])/g, "\\$1");
const escLineStart = (s: string) => s.replace(/^(\s*)(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/gm, (_m, sp: string, mk: string) => `${sp}\\${mk}`);
const squash = (s: string) => s.replace(/[ \t\r\n\f]+/g, " ");

const tagOf = (el: Element) => el.tagName.toUpperCase();

function hidden(el: Element): boolean {
  return el.getAttribute("aria-hidden") === "true" || el.classList.contains("b-navbar") || el.classList.contains("l-carousel__arrow") || el.classList.contains("l-carousel__dots") || el.getAttribute("role") === "tablist";
}

function hasBlock(el: Element): boolean {
  for (const c of Array.from(el.children)) {
    if (SKIP.has(tagOf(c)) || hidden(c)) continue;
    if (BLOCK.has(tagOf(c)) || hasBlock(c)) return true;
  }
  return false;
}

/** Link-ish: a link or button (maybe wrapped in spans), so neighbours get a " · " between them. */
const linkish = (el: Element): boolean => el.tagName === "A" || el.tagName === "BUTTON" || (el.children.length === 1 && !squash(Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join("")).trim() && linkish(el.children[0]!));

function inline(node: ChildNode, ctx: Ctx): string {
  if (node.nodeType === 3) return escText(squash(node.textContent ?? ""));
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  if (SKIP.has(tagOf(el)) || hidden(el)) return "";
  const live = ctx.special(el);
  if (live !== undefined) return live;
  const kids = () => inlineKids(el, ctx);
  const wrap = (mark: string, s: string) => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!; return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s; };
  switch (el.tagName) {
    case "BR": return "  \n";
    case "STRONG": case "B": return wrap("**", kids());
    case "EM": case "I": return wrap("*", kids());
    case "S": case "DEL": case "STRIKE": return wrap("~~", kids());
    case "CODE": case "KBD": { const t = el.textContent ?? ""; const fence = t.includes("`") ? "``" : "`"; return t ? `${fence}${t}${fence}` : ""; }
    case "IMG": {
      const w = Number(el.getAttribute("width") ?? 0);
      if (w && w <= 64) return ""; // icons + avatars: the name sits next to them
      const src = el.getAttribute("src") ?? "";
      return src ? `![${escText(squash(el.getAttribute("alt") ?? ""))}](${ctx.link(src)})` : "";
    }
    case "A": {
      const href = el.getAttribute("href") ?? "";
      const text = kids().trim() || escText(el.getAttribute("aria-label") ?? el.getAttribute("title") ?? "");
      if (!href || href.startsWith("javascript:")) return text;
      return text ? `[${text}](${ctx.link(href)})` : "";
    }
    case "BUTTON": {
      const text = kids().trim();
      if (!text) return "";
      const href = ctx.buttonHref(el);
      return href ? `[${text}](${ctx.link(href)})` : el.getAttribute("type") === "submit" ? "" : `**${text}**`;
    }
    default: return kids();
  }
}

function inlineKids(el: Element, ctx: Ctx): string {
  let out = "";
  let prevEl: Element | null = null;
  for (const c of Array.from(el.childNodes)) {
    const piece = inline(c, ctx);
    if (!piece) continue;
    if (c.nodeType === 1 && prevEl && out && !/\s$/.test(out) && !/^\s/.test(piece)) {
      out += linkish(prevEl) && linkish(c as Element) ? " · " : /^[.,;:!?)\]]/.test(piece) ? "" : " ";
    }
    out += piece;
    prevEl = c.nodeType === 1 ? (c as Element) : null;
  }
  return out;
}

const tidy = (s: string) => escLineStart(s.replace(/[ \t]+\n/g, (m) => (m.startsWith("  ") ? "  \n" : "\n")).replace(/ {2,}(?!\n)/g, " ").trim());

/** A block element's Markdown blocks. */
function blocks(el: Element, ctx: Ctx): string[] {
  const out: string[] = [];
  let run = "";
  let prevEl: Element | null = null;
  const flush = () => { const t = tidy(run); if (t) out.push(t); run = ""; prevEl = null; };
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 1) {
      const e = c as Element;
      if (SKIP.has(tagOf(e)) || hidden(e)) continue;
      if (ctx.special(e) === undefined && (BLOCK.has(tagOf(e)) || hasBlock(e)) || e.getAttribute("role") === "tabpanel" || e.classList.contains("l-ticker__group")) { flush(); out.push(...block(e, ctx)); continue; }
      const piece = inline(e, ctx);
      if (!piece) continue;
      if (prevEl && run && !/\s$/.test(run) && !/^\s/.test(piece)) run += linkish(prevEl) && linkish(e) ? " · " : /^[.,;:!?)\]]/.test(piece) ? "" : " ";
      run += piece;
      prevEl = e;
    } else if (c.nodeType === 3) {
      run += inline(c, ctx);
      if (/\S/.test(c.textContent ?? "")) prevEl = null;
    }
  }
  flush();
  return out;
}

/** Text of a heading / summary: block children joined like words. */
function lineOf(el: Element, ctx: Ctx): string {
  const parts: string[] = [];
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 1 && (BLOCK.has((c as Element).tagName) || hasBlock(c as Element))) parts.push(lineOf(c as Element, ctx));
    else parts.push(inline(c, ctx));
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function block(el: Element, ctx: Ctx): string[] {
  const live = ctx.special(el);
  if (live !== undefined) return live ? [live] : [];
  const tag = tagOf(el);
  if (/^H[1-6]$/.test(tag)) {
    const text = lineOf(el, ctx);
    if (!text) return [];
    if (ctx.card && !ctx.card.used) { ctx.card.used = true; return [`${"#".repeat(Number(tag[1]))} [${text.replace(/^\[(.*)\]\(.*\)$/, "$1")}](${ctx.link(ctx.card.href)})`]; }
    return [`${"#".repeat(Number(tag[1]))} ${text}`];
  }
  if (el.getAttribute("role") === "tabpanel") {
    const parent = el.parentElement;
    const panes = parent ? Array.from(parent.children).filter((c) => c.getAttribute("role") === "tabpanel") : [el];
    const tabs = parent?.querySelector("[role=tablist]") ?? parent?.parentElement?.querySelector("[role=tablist]");
    const label = tabs ? squash(tabs.querySelectorAll("[role=tab]")[panes.indexOf(el)]?.textContent ?? "").trim() : "";
    const inner = blocks(el, ctx);
    return label && inner.length ? [`**${escText(label)}**`, ...inner] : inner;
  }
  if (el.classList.contains("l-ticker__group")) {
    const items = Array.from(el.children).map((c) => escText(squash(c.textContent ?? "").trim())).filter(Boolean);
    return items.length ? [items.join(" · ")] : [];
  }
  switch (tag) {
    case "P": case "DT": case "DD": case "FIGCAPTION": case "ADDRESS": { const t = tidy(inlineKids(el, ctx)); return t ? [tag === "FIGCAPTION" ? `*${t}*` : t] : (hasBlock(el) ? blocks(el, ctx) : []); }
    case "HR": return ["---"];
    case "PRE": { const t = (el.textContent ?? "").replace(/\n$/, ""); const fence = t.includes("```") ? "````" : "```"; return t ? [`${fence}\n${t}\n${fence}`] : []; }
    case "BLOCKQUOTE": return [blocks(el, ctx).join("\n\n").split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n")].filter((s) => s.replace(/>/g, "").trim());
    case "UL": case "OL": return [list(el, ctx, 0)].filter(Boolean);
    case "TABLE": return [table(el, ctx)].filter(Boolean);
    case "DETAILS": {
      const summary = Array.from(el.children).find((c) => c.tagName === "SUMMARY");
      const title = summary ? lineOf(summary, ctx) : "";
      const rest = Array.from(el.children).filter((c) => c !== summary);
      const body = rest.flatMap((c) => (BLOCK.has(c.tagName) || hasBlock(c) ? block(c, ctx) : [tidy(inline(c, ctx))].filter(Boolean)));
      return [...(title ? [`**${title.replace(/^\*\*(.*)\*\*$/, "$1")}**`] : []), ...body];
    }
    case "FORM": return [formLine(el, ctx)];
    case "VIDEO": case "AUDIO": case "IFRAME": {
      const src = el.getAttribute("src") ?? el.querySelector("source")?.getAttribute("src") ?? "";
      const name = tag === "IFRAME" ? el.getAttribute("title") || "Embedded content" : tag === "VIDEO" ? "Video" : "Audio";
      return src ? [`[▶ ${escText(name)}](${ctx.link(src)})`] : [];
    }
    case "WREN-IF": return []; // shown only when a condition holds (state, sign-in): not part of the written page
    case "A": {
      // A card that's one big link: its blocks, with the first heading as the link (or a link line at the end).
      const href = el.getAttribute("href") ?? "";
      const saved = ctx.card;
      ctx.card = href ? { href, used: false } : undefined;
      const inner = blocks(el, ctx);
      const used = ctx.card?.used;
      ctx.card = saved;
      if (href && !used) { const text = squash(el.textContent ?? "").trim().slice(0, 80); inner.push(`[${escText(text || href)}](${ctx.link(href)})`); }
      return inner;
    }
    default: return blocks(el, ctx);
  }
}

function list(el: Element, ctx: Ctx, depth: number): string {
  const ordered = el.tagName === "OL";
  const pad = "   ".repeat(depth);
  let n = Number(el.getAttribute("start") ?? 1) || 1;
  const lines: string[] = [];
  for (const li of Array.from(el.children).filter((c) => c.tagName === "LI")) {
    const marker = ordered ? `${n++}.` : "-";
    const nested = Array.from(li.children).filter((c) => c.tagName === "UL" || c.tagName === "OL");
    const clone = li.cloneNode(true) as Element;
    for (const c of Array.from(clone.children)) if (c.tagName === "UL" || c.tagName === "OL") c.remove();
    const text = (hasBlock(clone) ? blocks(clone, ctx).join(" ") : tidy(inlineKids(clone, ctx))).replace(/\n+/g, " ");
    lines.push(`${pad}${marker} ${text}`.trimEnd());
    for (const sub of nested) lines.push(list(sub, ctx, depth + 1));
  }
  return lines.join("\n");
}

function table(el: Element, ctx: Ctx): string {
  const rows = Array.from(el.querySelectorAll("tr")).map((tr) => Array.from(tr.children).filter((c) => c.tagName === "TD" || c.tagName === "TH").map((c) => tidy(inlineKids(c, ctx)).replace(/\n+/g, " ").replace(/\|/g, "\\|")));
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [line(rows[0]!), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
}

function formLine(el: Element, ctx: Ctx): string {
  ctx.forms++;
  const fields = Array.from(el.querySelectorAll("input, textarea, select")).filter((f) => !["hidden", "submit", "button"].includes(f.getAttribute("type") ?? "")).map((f) => {
    const label = f.closest("label");
    const text = label ? squash(Array.from(label.childNodes).filter((n) => n !== f && !(n.nodeType === 1 && ["INPUT", "TEXTAREA", "SELECT"].includes((n as Element).tagName))).map((n) => n.textContent).join(" ")).trim() : "";
    return text || f.getAttribute("placeholder") || f.getAttribute("aria-label") || f.getAttribute("name") || "Field";
  });
  const submit = squash(el.querySelector("button[type=submit], button:not([type])")?.textContent ?? "").trim();
  return `> **Form**: ${fields.map(escText).join(" · ") || "no fields"}${submit ? ` → ${escText(submit)}` : ""}`;
}

const yaml = (v: unknown) => (typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(String(v ?? "")));

export function buildMarkdownSite(input: Project): MarkdownSite {
  const notes: string[] = [];
  const paths = assetPaths(input);
  const project = withPaths(input, paths);
  const site = siteOf(input);
  const g = globalThis as { __wrenStatic?: { ids: Set<string> } };
  g.__wrenStatic = { ids: new Set() };
  let routes: StaticRoute[];
  try { routes = renderSite(project); } finally { delete g.__wrenStatic; }
  const nf = site.notFound;
  routes = routes.filter((r) => r.page.id !== nf);
  const byPath = new Map(routes.map((r) => [norm(r.path), mdFileFor(r.path)]));
  const langs = localesOf(project);
  const lang0 = defaultLocale(project);
  const translated = new Map<string, Project>();
  const projectFor = (lang: string) => { if (lang === lang0 || langs.length < 2) return project; if (!translated.has(lang)) translated.set(lang, translateProject(project, lang)); return translated.get(lang)!; };
  const actions = new Map(project.logic.actions.map((a) => [a.id, a]));
  const buttonHref = (el: Element) => {
    const id = el.getAttribute("data-wid");
    const n = id ? findNode(project, id)?.node : undefined;
    const act = typeof n?.props?.onClick === "string" ? actions.get(n.props.onClick as string) : undefined;
    const step = act?.steps.find((s) => s.kind === "navigate" || s.kind === "openUrl");
    return step ? (step.kind === "navigate" ? step.to : step.kind === "openUrl" ? step.url : undefined) : (typeof n?.props?.href === "string" ? (n.props.href as string) : undefined);
  };
  const special = (el: Element): string | undefined => {
    const id = el.getAttribute("data-wid");
    const n = id ? findNode(project, id)?.node : undefined;
    if (n?.type !== "element.counter") return undefined;
    const pr = n.props as { to?: unknown; decimals?: unknown; prefix?: unknown; suffix?: unknown };
    const v = Number(pr.to ?? 0);
    return escText(`${String(pr.prefix ?? "")}${Number.isFinite(v) ? v.toFixed(Math.max(0, Math.min(6, Number(pr.decimals ?? 0) || 0))) : "0"}${String(pr.suffix ?? "")}`);
  };
  const ctxFor = (from: string): Ctx => ({
    from, forms: 0, buttonHref, special,
    link: (href: string) => {
      if (!href.startsWith("/") || href.startsWith("//")) return href.replace(/ /g, "%20").replace(/\)/g, "%29");
      const m = /^([^?#]*)([?#].*)?$/.exec(href)!;
      const hash = m[2]?.startsWith("#") ? m[2] : (m[2] ?? "").replace(/^[^#]*/, "");
      const target = byPath.get(norm(m[1]!));
      if (target) return `${relPath(from, target)}${hash}`;
      return relPath(from, m[1]!.replace(/^\/+/, "")).replace(/ /g, "%20").replace(/\)/g, "%29") + hash; // a file: assets/…
    },
  });
  const files: Record<string, string> = {};
  const pages: string[] = [];
  const book: string[] = [];
  let forms = 0;
  const parse = (html: string) => { const d = document.implementation.createHTMLDocument(""); d.body.innerHTML = html; return d.body; };
  for (const r of routes) {
    const file = mdFileFor(r.path);
    const p = projectFor(r.lang);
    const title = pageTitle(p, r.page, r.item);
    const description = pageDescription(p, r.page, r.item);
    const body = parse(r.html);
    const ctx = ctxFor(file);
    const md = blocks(body, ctx).join("\n\n");
    forms += ctx.forms;
    const fm: string[] = [`title: ${yaml(title)}`];
    if (description) fm.push(`description: ${yaml(description)}`);
    fm.push(`permalink: ${yaml(r.path === "/" ? "/" : `${norm(r.path)}/`)}`);
    if (langs.length > 1) fm.push(`lang: ${yaml(r.lang)}`);
    if (r.item) {
      const col = project.data.collections.find((c) => c.id === r.page.collection);
      for (const f of col?.fields ?? []) {
        const v = r.item[f.key];
        if (v == null || v === "" || ["title", "description", "permalink", "lang", "layout"].includes(f.key)) continue;
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fm.push(`${/^[A-Za-z_][\w-]*$/.test(f.key) ? f.key : JSON.stringify(f.key)}: ${yaml(f.type === "image" || f.type === "file" ? ctx.link(String(v)) : f.type === "richText" || f.type === "longText" ? String(v).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) : v)}`);
      }
    }
    files[file] = `---\n${fm.join("\n")}\n---\n\n${md}\n`;
    pages.push(r.path);
    // The book: every page in one file, headings one level down under the page's own.
    const bctx = ctxFor("book.md");
    const bmd = blocks(parse(r.html), bctx).join("\n\n").replace(/^(#{1,6}) /gm, (_m, h: string) => `${"#".repeat(Math.min(6, h.length + 2))} `);
    book.push(`## ${title || r.path}\n\n*${r.path}*\n\n${bmd}`);
  }
  const anchor = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");
  const bookTitles = routes.map((r) => pageTitle(projectFor(r.lang), r.page, r.item) || r.path);
  files["book.md"] = `# ${input.name}\n\n${site.description ? `${site.description}\n\n` : ""}## Contents\n\n${bookTitles.map((t) => `- [${escText(t)}](#${anchor(t)})`).join("\n")}\n\n${book.join("\n\n---\n\n")}\n`;
  files["_config.yml"] = `# GitHub Pages (Jekyll): push this folder to a repo and turn on Pages, the .md files become the site.\ntitle: ${yaml(input.name)}\n${site.description ? `description: ${yaml(site.description)}\n` : ""}markdown: kramdown\nexclude: [README.md, book.md]\n`;
  if (forms) notes.push("Forms are written as a list of their fields: export the website (HTML or a server language) to collect sends");
  if (project.logic.actions.length) notes.push("Buttons that go to a page or a URL became links; other actions (variables, toasts, API calls) need the website export");
  if (input.store?.enabled) notes.push("The store's cart + checkout aren't part of a Markdown export");
  files["README.md"] = readme(input, pages, notes);
  return { files, notes, pages };
}

function readme(p: Project, pages: string[], notes: string[]): string {
  return `# ${p.name}

Exported from Wren as Markdown: ${pages.length} page${pages.length === 1 ? "" : "s"}, one \`.md\` file per address, with your images in \`assets/\`.

## What's inside
- \`index.md\` and one file per page (CMS items too, e.g. \`blog/my-post.md\`), each starting with front matter: \`title\`, \`description\`, \`permalink\`${p.data.collections.length ? " and the item's fields" : ""}.
- \`book.md\`: the whole site in one file with a contents list (handy as a README, a doc or a printout).
- \`assets/\`: your uploaded images and files. Links between pages point at the right \`.md\` file.
- \`_config.yml\`: makes the folder a GitHub Pages (Jekyll) site as-is.

## Use it
- **GitHub**: push the folder; every page reads nicely on GitHub, and turning on Pages publishes it.
- **Eleventy, Astro, Hugo, Docusaurus, VitePress**: drop the files in the content folder; the front matter is the usual one.
- **Obsidian, Notion, Bear**: import the folder (Notion: Import → Markdown).
${notes.length ? `\n## Notes\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}`;
}

if (typeof window !== "undefined") (window as unknown as { __wrenMarkdownSite?: (p: Project) => Record<string, string> }).__wrenMarkdownSite = (p) => buildMarkdownSite(p).files;
