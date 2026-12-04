import * as ReactNS from "react";
import { createRoot, type Root } from "react-dom/client";
import { fillRoute, rowsOf, type Project, type VerifyReport, type VerifyPage, type VerifyWidth, type VerifyStep } from "../../../../packages/core/src/index.ts";
import { loadModuleComponent } from "../code/jsx.ts";
import { matchRoute, setShimRoute } from "../code/shims.ts";
import { assetSrc } from "../assets.ts";
import { buildHtmlSite } from "../export-html/html.ts";

/**
 * v1.2d: check an import against the original. The original app's own code runs in one frame (React Router / Next
 * stand-ins, its stylesheets), Wren's version (the site as Wren publishes it, with its runtime) in the other, side by
 * side at every width. Compared: the text in reading order, the accessibility tree (roles + names), where every
 * text / image / control sits (layout boxes) and its key styles. Then each button, link, field and checkbox of the
 * original is used in both, and what happens is compared (the text after, or the page a link opens).
 */
export interface VerifyOpts { widths?: number[]; maxPages?: number; maxSteps?: number; stage: HTMLElement; onProgress?: (what: string, done: number, total: number) => void; signal?: { stop: boolean } }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
/** Wait until the page stops changing (data loading, effects): its text is the same twice in a row. */
async function settle(docs: (() => Document)[], max = 3000): Promise<void> {
  let last = "", same = 0;
  for (let t = 0; t < max; t += 200) {
    await wait(200);
    const now = docs.map((d) => { try { return d().body?.innerText ?? ""; } catch { return ""; } }).join("");
    if (now === last) { if (++same >= 2) return; } else { same = 0; last = now; }
  }
}

/** The original's entry: the app component (React Router apps) or the page module (Next). */
export function originalEntry(p: Project, route: string): { module: string; exportName: string; layout?: string; params: Record<string, string> } | null {
  const files = p.codeFiles ?? {};
  const keys = Object.keys(files);
  if (p.codePackages?.next) {
    const params: Record<string, string> = {};
    for (const k of keys) {
      const m = /^(?:src\/)?(?:pages\/(.+?)|app\/(?:(.*)\/)?page)\.(tsx|jsx|ts|js)$/.exec(k);
      if (!m || /^(_app|_document|_error|api\/)/.test(m[1] ?? "")) continue;
      const pattern = `/${(m[1] ?? m[2] ?? "").replace(/(^|\/)index$/, "").split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/")}`.replace(/\[([^\]]+)\]/g, ":$1");
      const hit = matchRoute(pattern, route);
      if (hit) { Object.assign(params, hit); const layout = keys.find((x) => /^(?:src\/)?app\/layout\.(tsx|jsx|ts|js)$/.test(x)); return { module: k, exportName: "default", params, ...(layout && k.includes("app/") ? { layout } : {}) }; }
    }
    return null;
  }
  const app = keys.find((k) => /^(src\/)?App\.(tsx|jsx|js|ts)$/.test(k)) ?? keys.find((k) => /(^|\/)App\.(tsx|jsx|js|ts)$/.test(k));
  if (app) return { module: app, exportName: "default", params: {} };
  const main = keys.find((k) => /^(src\/)?(main|index)\.(tsx|jsx)$/.test(k));
  return main ? { module: main, exportName: "default", params: {} } : null;
}

/** Concrete addresses to check: every page, CMS pages for their first two items. */
export function pathsToCheck(p: Project, max = 12): { route: string; path: string }[] {
  const out: { route: string; path: string }[] = [];
  for (const pg of p.pages) {
    if (pg.collection) for (const r of rowsOf(p.data.collections.find((c) => c.id === pg.collection)).slice(0, 2)) out.push({ route: pg.route, path: fillRoute(pg.route, r) });
    else out.push({ route: pg.route, path: pg.route });
  }
  return out.slice(0, max);
}

/* ---------------------------------------------------------------- snapshots */
interface Box { key: string; tag: string; text: string; x: number; y: number; w: number; h: number; style: Record<string, string> }
interface Snap { words: string[]; a11y: string[]; boxes: Box[]; text: string }
const ROLE: Record<string, string> = { a: "link", button: "button", h1: "heading", h2: "heading", h3: "heading", h4: "heading", h5: "heading", h6: "heading", img: "img", nav: "navigation", header: "banner", footer: "contentinfo", main: "main", ul: "list", ol: "list", li: "listitem", textarea: "textbox", select: "combobox", form: "form", table: "table", dialog: "dialog" };
const STYLE_KEYS = ["color", "background-color", "font-size", "font-weight", "text-align", "display"] as const;
const skip = (el: Element) => /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|HEAD|META|LINK)$/.test(el.tagName) || el.closest("[aria-hidden='true'],.nb-toasts,.wren-toasts,wren-empty") !== null;
function visible(el: Element, win: Window): boolean {
  const cs = win.getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0 || cs.display === "contents";
}
function roleOf(el: Element): string {
  const own = el.getAttribute("role");
  if (own) return own;
  const t = el.tagName.toLowerCase();
  if (t === "a") return el.hasAttribute("href") ? "link" : "";
  if (t === "input") { const ty = (el.getAttribute("type") ?? "text").toLowerCase(); return ty === "checkbox" ? "checkbox" : ty === "radio" ? "radio" : ty === "submit" || ty === "button" ? "button" : ty === "hidden" ? "" : "textbox"; }
  return ROLE[t] ?? "";
}
const nameOf = (el: Element) => norm(el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? (el.textContent || el.getAttribute("placeholder") || el.getAttribute("title") || "")).slice(0, 60);
// v1.2i: <wren-t> (a live text run on Wren's site) reads as part of its parent's text.
const ownText = (el: Element) => norm([...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && (n as Element).localName === "wren-t")).map((n) => n.textContent ?? "").join(""));

export function snapshot(doc: Document): Snap {
  const win = doc.defaultView!;
  const words: string[] = [], a11y: string[] = [], boxes: Box[] = [];
  const body = doc.body;
  const walker = doc.createTreeWalker(body, 1 /* elements */);
  const seen = new Map<string, number>();
  for (let el = walker.currentNode as Element | null; el; el = walker.nextNode() as Element | null) {
    if (el === body) continue;
    if (skip(el) || !visible(el, win) || el.localName === "wren-t") continue;
    const role = roleOf(el);
    if (role) a11y.push(`${role}:${nameOf(el).toLowerCase()}`);
    const t = el.tagName.toLowerCase();
    const text = ownText(el);
    if (text || /^(img|input|textarea|select|button|svg|video)$/.test(t)) {
      const r = el.getBoundingClientRect();
      const label = (text || nameOf(el) || (el.getAttribute("src") ?? "").split("/").pop() || "").slice(0, 40).toLowerCase();
      const base = `${/^h[1-6]$/.test(t) ? "h" : t === "button" || (t === "a" && el.closest("nav")) ? t : /^(img|input|textarea|select|svg|video)$/.test(t) ? t : "text"}:${label}`;
      const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
      const cs = win.getComputedStyle(el);
      boxes.push({ key: `${base}#${n}`, tag: t, text: label, x: r.left + win.scrollX, y: r.top + win.scrollY, w: r.width, h: r.height, style: Object.fromEntries(STYLE_KEYS.map((k) => [k, cs.getPropertyValue(k)])) });
    }
  }
  for (const n of textNodes(doc)) words.push(...norm(n).toLowerCase().split(" ").filter(Boolean));
  return { words: words.slice(0, 3000), a11y, boxes, text: words.join(" ") };
}
function textNodes(doc: Document): string[] {
  const out: string[] = [];
  const win = doc.defaultView!;
  const w = doc.createTreeWalker(doc.body, 4 /* text */);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement;
    if (!p || skip(p) || !visible(p, win) || !n.textContent?.trim()) continue;
    out.push(n.textContent);
  }
  return out;
}

/** 2·LCS / (a + b): 1 = the same sequence. */
export function similarity(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  if (!a.length || !b.length) return 0;
  const A = a.slice(0, 1500), B = b.slice(0, 1500);
  let prev = new Uint16Array(B.length + 1), cur = new Uint16Array(B.length + 1);
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) cur[j] = A[i - 1] === B[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!);
    [prev, cur] = [cur, prev];
  }
  return (2 * prev[B.length]!) / (A.length + B.length);
}
/** What one side has that the other doesn't (multiset difference, first few). */
function missing(a: string[], b: string[], n = 6): string[] {
  const left = new Map<string, number>();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  const out: string[] = [];
  for (const x of a) { const k = left.get(x) ?? 0; if (k) left.set(x, k - 1); else if (!out.includes(x)) out.push(x); if (out.length >= n) break; }
  return out;
}
const cssNum = (v: string) => Number.parseFloat(v);
function compareBoxes(orig: Box[], wren: Box[]): { layout: number; styles: number; diffs: string[] } {
  const byKey = new Map(wren.map((b) => [b.key, b]));
  const o0 = orig.reduce((m, b) => Math.min(m, b.y), Infinity), w0 = wren.reduce((m, b) => Math.min(m, b.y), Infinity);
  let near = 0, same = 0, total = 0;
  const diffs: string[] = [];
  for (const b of orig) {
    const m = byKey.get(b.key);
    total++;
    if (!m) { if (diffs.length < 10) diffs.push(`not found on Wren: ${b.key.replace(/#\d+$/, "")}`); continue; }
    const tol = (v: number) => Math.max(6, Math.abs(v) * 0.04);
    if (Math.abs((b.y - o0) - (m.y - w0)) <= Math.max(12, Math.abs(b.y - o0) * 0.04) && Math.abs(b.x - m.x) <= tol(b.x) && Math.abs(b.w - m.w) <= tol(b.w) && Math.abs(b.h - m.h) <= tol(b.h)) near++;
    const off = STYLE_KEYS.filter((k) => (k === "font-size" ? Math.abs(cssNum(b.style[k]!) - cssNum(m.style[k]!)) > 0.5 : b.style[k] !== m.style[k]));
    if (!off.length) same++;
    else if (diffs.length < 10) diffs.push(`${b.text ? `"${b.text}"` : b.tag}: ${off.map((k) => `${k} ${b.style[k]} → ${m.style[k]}`).join(", ")}`);
  }
  return { layout: total ? near / total : 1, styles: total ? same / total : 1, diffs };
}

/* ---------------------------------------------------------------- the two frames */
function frame(stage: HTMLElement, label: string): HTMLIFrameElement {
  const f = document.createElement("iframe");
  f.title = label;
  f.setAttribute("data-verify", label.toLowerCase().startsWith("original") ? "original" : "wren");
  stage.appendChild(f);
  return f;
}
const loaded = (f: HTMLIFrameElement) => new Promise<void>((res) => { f.addEventListener("load", () => res(), { once: true }); });

/** Wren's side: the site as Wren publishes it (same renderer + wren.js), one page inlined into a frame. */
export function wrenPage(files: Record<string, string>, path: string): string | null {
  const key = path === "/" ? "index.html" : `${path.replace(/^\/|\/$/g, "")}/index.html`;
  const html = files[key];
  if (!html) return null;
  const inline = (name: string) => (files[name] ?? "").replace(/<\/script/gi, "<\\/script");
  return html
    .replace(/<link rel="stylesheet" href="[./]*styles\.css" \/>/, () => `<style>${(files["styles.css"] ?? "").replace(/<\/style/gi, "<\\/style")}</style>`)
    .replace(/<script src="[./]*wren-logic\.js" defer><\/script>/, () => `<script>${inline("wren-logic.js")}</script>`)
    .replace(/<script src="[./]*wren\.js" defer><\/script>/, () => `<script>${inline("wren.js")}</script>`);
}
/** "./blog/hello/" from /blog → "/blog/hello". */
function routeOfHref(href: string, from: string): string {
  if (/^[a-z]+:|^\/\//i.test(href)) return href;
  const base = from.split("/").filter(Boolean);
  const parts = href.startsWith("/") ? [] : [...base];
  for (const seg of href.split(/[?#]/)[0]!.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== "." && seg !== "index.html") parts.push(seg); }
  return `/${parts.join("/")}`;
}

interface Side { doc: () => Document; reset: () => Promise<void>; went: () => string | null; dispose: () => void }

async function originalSide(f: HTMLIFrameElement, p: Project, path: string, w: number): Promise<Side> {
  const entry = originalEntry(p, path);
  let root: Root | null = null;
  let went: string | null = null;
  const css = p.site?.css ?? "";
  const head = p.site?.headCode ?? "";
  f.style.width = `${w}px`;
  const mount = async () => {
    root?.unmount(); root = null; went = null;
    f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}<style>${css.replace(/<\/style/gi, "<\\/style")}</style></head><body><div id="root"></div></body></html>`;
    await loaded(f);
    const d = f.contentDocument!;
    if (!entry) { d.body.innerHTML = `<p data-verify-error>No app entry found (App.tsx or a Next page)</p>`; return; }
    setShimRoute(path, (to) => { went = to; }, entry.params);
    const assetUrl = (k: string) => { const id = p.codeAssets?.[k]; return id ? assetSrc(`asset:${id}`) : k; };
    const app = loadModuleComponent(p.codeFiles ?? {}, entry.module, entry.exportName, ReactNS, assetUrl);
    const lay = entry.layout ? loadModuleComponent(p.codeFiles ?? {}, entry.layout, "default", ReactNS, assetUrl) : null;
    if (!app.ok) { d.body.innerHTML = `<p data-verify-error>${app.error.replace(/</g, "&lt;")}</p>`; return; }
    root = createRoot(d.getElementById("root")!);
    const el = ReactNS.createElement(app.Component as never);
    // Next's app/layout renders <html><body>: its children go in as they are.
    root.render(lay?.ok ? ReactNS.createElement(Frag, null, el) : el);
    await settle([() => f.contentDocument!]);
  };
  await mount();
  return { doc: () => f.contentDocument!, reset: mount, went: () => went, dispose: () => { root?.unmount(); } };
}
function Frag({ children }: { children?: ReactNS.ReactNode }) { return ReactNS.createElement(ReactNS.Fragment, null, children); }

async function wrenSide(f: HTMLIFrameElement, files: Record<string, string>, path: string, w: number): Promise<Side> {
  let went: string | null = null;
  f.style.width = `${w}px`;
  const html = wrenPage(files, path);
  const mount = async () => {
    went = null;
    f.srcdoc = html ?? `<!doctype html><p data-verify-error>Wren has no page at ${path}</p>`;
    await loaded(f);
    // Links are reported, not followed (the frame stays on this page).
    f.contentDocument!.addEventListener("click", (e) => { const a = (e.target as Element).closest?.("a[href]"); if (!a) return; e.preventDefault(); went = routeOfHref(a.getAttribute("href") ?? "", path); }, true);
    await settle([() => f.contentDocument!]);
  };
  await mount();
  return { doc: () => f.contentDocument!, reset: mount, went: () => went, dispose: () => {} };
}

/* ---------------------------------------------------------------- behaviour */
interface Target { kind: "click" | "type" | "check"; key: string; label: string }
function targets(doc: Document, max: number): Target[] {
  const out: Target[] = [];
  const seen = new Map<string, number>();
  const win = doc.defaultView!;
  for (const el of doc.querySelectorAll<HTMLElement>("button, a[href], input, textarea, [role=button]")) {
    if (!visible(el, win) || skip(el) || (el as HTMLButtonElement).disabled) continue;
    const t = el.tagName.toLowerCase();
    const ty = (el.getAttribute("type") ?? "").toLowerCase();
    if (t === "input" && /^(hidden|submit|file|radio|range|color|date|time)$/.test(ty)) continue;
    const label = nameOf(el).toLowerCase() || (el.getAttribute("placeholder") ?? "").toLowerCase() || t;
    const base = `${t}:${label}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    out.push({ kind: t === "input" && ty === "checkbox" ? "check" : t === "input" || t === "textarea" ? "type" : "click", key: `${base}#${n}`, label });
    if (out.length >= max) break;
  }
  return out;
}
function find(doc: Document, key: string): HTMLElement | null {
  const [base, nth] = key.split("#") as [string, string];
  const [tag, ...rest] = base.split(":");
  const label = rest.join(":");
  const sel = tag === "[role=button]" ? "[role=button]" : tag!;
  const all = [...doc.querySelectorAll<HTMLElement>(`${sel}, [role=button]`)].filter((el) => el.tagName.toLowerCase() === tag && (nameOf(el).toLowerCase() || (el.getAttribute("placeholder") ?? "").toLowerCase() || el.tagName.toLowerCase()) === label);
  return all[Number(nth) - 1] ?? null;
}
function act(el: HTMLElement, t: Target): void {
  const win = el.ownerDocument.defaultView as Window & typeof globalThis;
  if (t.kind === "type") {
    const proto = el.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    const v = (el.getAttribute("type") ?? "") === "number" ? "42" : "Wren 42";
    setter?.call(el, v);
    el.dispatchEvent(new win.Event("input", { bubbles: true }));
    el.dispatchEvent(new win.Event("change", { bubbles: true }));
  } else el.click();
}

/* ---------------------------------------------------------------- the run */
export async function verifyImport(p: Project, o: VerifyOpts): Promise<VerifyReport> {
  const widths = o.widths ?? [1280, 820, 390];
  const files = buildHtmlSite(p).files;
  const list = pathsToCheck(p, o.maxPages ?? 12);
  o.stage.innerHTML = "";
  const fo = frame(o.stage, "Original"), fw = frame(o.stage, "Wren");
  const pages: VerifyPage[] = [];
  const total = list.length * (widths.length + 1);
  let done = 0;
  try {
    for (const { route, path } of list) {
      if (o.signal?.stop) break;
      const page: VerifyPage = { route, path, widths: [], steps: [] };
      for (const w of widths) {
        if (o.signal?.stop) break;
        o.onProgress?.(`${path} at ${w}px`, done++, total);
        const a = await originalSide(fo, p, path, w), b = await wrenSide(fw, files, path, w);
        const err = a.doc().querySelector("[data-verify-error]")?.textContent;
        if (err) page.error = err;
        const sa = snapshot(a.doc()), sb = snapshot(b.doc());
        const bx = compareBoxes(sa.boxes, sb.boxes);
        const row: VerifyWidth = { w, text: similarity(sa.words, sb.words), a11y: similarity(sa.a11y, sb.a11y), layout: bx.layout, styles: bx.styles, missing: missing(sa.words, sb.words), extra: missing(sb.words, sa.words), styleDiffs: bx.diffs, a11yMissing: missing(sa.a11y, sb.a11y, 4) };
        page.widths.push(row);
        a.dispose();
      }
      // Behaviour at the widest size: every control of the original, used in both.
      if (!o.signal?.stop && !page.error) {
        o.onProgress?.(`${path}: clicking + typing`, done++, total);
        const w = widths[0]!;
        const a = await originalSide(fo, p, path, w), b = await wrenSide(fw, files, path, w);
        for (const t of targets(a.doc(), o.maxSteps ?? 10)) {
          if (o.signal?.stop) break;
          await a.reset(); await b.reset();
          const ea = find(a.doc(), t.key), eb = find(b.doc(), t.key);
          const step: VerifyStep = { what: `${t.kind === "type" ? "Type in" : t.kind === "check" ? "Tick" : "Click"} ${t.label}`, ok: false };
          if (!ea) continue;
          if (!eb) { step.detail = "Wren's page has no such control"; page.steps.push(step); continue; }
          act(ea, t); act(eb, t);
          await settle([a.doc, b.doc], 2000);
          const ga = a.went(), gb = b.went();
          if (ga || gb) { step.ok = (ga ?? "").replace(/\/$/, "") === (gb ?? "").replace(/\/$/, ""); step.detail = step.ok ? `opens ${ga}` : `original opens ${ga ?? "nothing"}, Wren ${gb ?? "nothing"}`; }
          else {
            const ta = snapshot(a.doc()), tb = snapshot(b.doc());
            const s = similarity(ta.words, tb.words);
            const before = page.widths[0]?.text ?? 1;
            step.ok = s >= Math.min(0.98, before - 0.005);
            step.detail = step.ok ? "same result" : `after it: ${missing(ta.words, tb.words, 4).map((x) => `"${x}"`).join(", ") || "different text"} missing on Wren`;
          }
          page.steps.push(step);
        }
        a.dispose();
      }
      pages.push(page);
    }
  } finally { setShimRoute("/", null); }
  o.onProgress?.("Done", total, total);
  const parts = pages.flatMap((pg) => [...pg.widths.map((x) => (x.text + x.a11y + x.layout + x.styles) / 4), ...(pg.steps.length ? [pg.steps.filter((s) => s.ok).length / pg.steps.length] : [])]);
  const score = parts.length ? parts.reduce((t, x) => t + x, 0) / parts.length : 0;
  return { at: new Date().toISOString(), widths, score, pages };
}
