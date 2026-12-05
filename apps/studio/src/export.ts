import { zipSync, strToU8 } from "fflate";
import { ICON_SIZES, pushOn, appIconRef, splashRef, type AppImage, assetIdOf, assetPaths, collectAssetRefs, connectionName, envPrefix, siteOf, variantPath, variantWidths, type Project } from "../../../packages/core/src/index.ts";
import { vaultGet } from "./integrations/vault.ts";
import { firebaseAndroidConfig, setupPushTable, supabaseServerEnv } from "./integrations/backends.ts";
import { ensurePushSecrets, pushConnectUrl, pushEnv } from "./integrations/push.ts";
import { compileReact, CompileError } from "../../../packages/compiler-react/src/index.ts";
import { toJavaScript } from "../../../packages/compiler-react/src/js-export.ts";
import { appAssetPath, compileReactNative } from "../../../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../../../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../../../packages/compiler-compose/src/index.ts";
import type { LanguageId } from "../../../packages/core/src/types.ts";

/** Languages with a working exporter today, and what the Export button says for each. */
export const EXPORTABLE: Partial<Record<LanguageId, { button: string; title: string; palette: string }>> = {
  typescript: { button: "Export code (.zip)", title: "Export React code", palette: "Export React code (.zip)" },
  javascript: { button: "Export code (.zip)", title: "Export React code in plain JavaScript", palette: "Export React code, JavaScript (.zip)" },
  "react-native": { button: "Export app + website (.zip)", title: "Export the iOS + Android app (Expo) and the website", palette: "Export iOS + Android app (.zip)" },
  swift: { button: "Export iOS app + website (.zip)", title: "Export the native iOS app (Xcode project) and the website", palette: "Export iOS app (.zip)" },
  kotlin: { button: "Export Android app + website (.zip)", title: "Export the native Android app (Android Studio project) and the website", palette: "Export Android app (.zip)" },
  html: { button: "Export HTML / CSS site (.zip)", title: "Export a plain HTML / CSS site (no build step)", palette: "Export plain HTML / CSS site (.zip)" },
  python: { button: "Export Python site + server (.zip)", title: "Export the website with its own Python server", palette: "Export Python site + server (.zip)" },
  php: { button: "Export PHP site + server (.zip)", title: "Export the website with its own PHP server", palette: "Export PHP site + server (.zip)" },
  go: { button: "Export Go site + server (.zip)", title: "Export the website with its own Go server", palette: "Export Go site + server (.zip)" },
  java: { button: "Export Java site + server (.zip)", title: "Export the website with its own Java server", palette: "Export Java site + server (.zip)" },
  ruby: { button: "Export Ruby site + server (.zip)", title: "Export the website with its own Ruby server", palette: "Export Ruby site + server (.zip)" },
  csharp: { button: "Export C# site + server (.zip)", title: "Export the website with its own ASP.NET Core (C#) server", palette: "Export C# site + server (.zip)" },
  rust: { button: "Export Rust site + server (.zip)", title: "Export the website with its own Rust server", palette: "Export Rust site + server (.zip)" },
  c: { button: "Export C site + server (.zip)", title: "Export the website with a small C server (experimental: site + forms)", palette: "Export C site + server (.zip)" },
  markdown: { button: "Export Markdown (.zip)", title: "Export every page as Markdown with front matter (GitHub Pages, docs, notes)", palette: "Export Markdown pages (.zip)" },
  cpp: { button: "Export C++ site + server (.zip)", title: "Export the website with a small C++ server (experimental: site + forms)", palette: "Export C++ site + server (.zip)" },
};
export const canExport = (lang: LanguageId) => !!EXPORTABLE[lang];
import { getBlob } from "./db.ts";
import { connectBase } from "./integrations/oneclick.ts";
import { buildHtmlSite } from "./export-html/html.ts";
import { buildMarkdownSite } from "./export-html/markdown.ts";
import { FRAMEWORK_LABEL, buildFrameworkSite, type Framework } from "./export-html/frameworks.ts";
import { SERVER_LANGS, buildServerSite, isServerLang, type ServerLang } from "./export-html/server-site.ts";
import { hostApi } from "./account/cloud.ts";
import { useStudio } from "./state.ts";

type Cap = { isNativePlatform?: () => boolean; Plugins?: Record<string, Record<string, (o: unknown) => Promise<unknown>>>; nativePromise?: (plugin: string, method: string, o: unknown) => Promise<unknown> };
const cap = () => (window as unknown as { Capacitor?: Cap }).Capacitor;
export const isNativeApp = () => !!cap()?.isNativePlatform?.();

/** Call a native Capacitor plugin without bundling its JS (works with any plugin the Android shell includes). */
async function native(plugin: string, method: string, options: unknown): Promise<unknown> {
  const c = cap();
  const fn = c?.Plugins?.[plugin]?.[method];
  if (fn) return fn(options);
  if (c?.nativePromise) return c.nativePromise(plugin, method, options);
  throw new Error(`${plugin} isn't available in this app version`);
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Save a file: a normal download on desktop/web, the share sheet (Save to Files, Drive, send…) in the Android app. */
export async function saveFile(name: string, data: Blob | Uint8Array, type = "application/octet-stream"): Promise<void> {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type });
  if (isNativeApp()) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = (await native("Filesystem", "writeFile", { path: `exports/${name}`, data: toBase64(bytes), directory: "CACHE", recursive: true })) as { uri?: string };
    if (!res?.uri) throw new Error("Couldn't save the file");
    await native("Share", "share", { title: name, files: [res.uri], dialogTitle: `Save ${name}` });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function bitmap(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function" && blob.type !== "image/svg+xml") return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("bad image")); img.src = url; });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/** Draw an image at a width (keeping the ratio, or square for icons) and encode it. null when the browser can't. */
async function resized(src: ImageBitmap | HTMLImageElement, w: number, type: string, square = false): Promise<Uint8Array | null> {
  const iw = "naturalWidth" in src ? src.naturalWidth || 512 : src.width, ih = "naturalHeight" in src ? src.naturalHeight || 512 : src.height;
  const h = square ? w : Math.max(1, Math.round((ih / iw) * w));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  if (square) { const s = Math.min(w / iw, h / ih); g.drawImage(src, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); }
  else g.drawImage(src, 0, 0, w, h);
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  if (!out || out.type !== type) return null;
  return new Uint8Array(await out.arrayBuffer());
}

/** v1.1l: the app's icon + splash pictures at every size the native project asks for (PNG, drawn here). */
async function renderAppImages(project: Project, images: AppImage[], notes: string[]): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  if (!images.length) return out;
  const load = async (ref: string | undefined) => {
    const id = ref ? assetIdOf(ref) : undefined;
    const fromData = (u: string) => { const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(u); if (!m) return undefined; const raw = m[2] ? atob(m[3]!) : decodeURIComponent(m[3]!); return new Blob([Uint8Array.from(raw, (ch) => ch.charCodeAt(0))], { type: m[1] || "image/png" }); };
    const blob = id ? await getBlob(id).catch(() => undefined) : ref?.startsWith("data:") ? fromData(ref) : ref && /^https?:/.test(ref) ? await fetch(ref).then((r) => r.blob()).catch(() => undefined) : undefined;
    return blob ? bitmap(blob).catch(() => undefined) : undefined;
  };
  const icon = await load(appIconRef(project)), splash = splashRef(project) === appIconRef(project) ? icon : await load(splashRef(project));
  for (const im of images) {
    const src = im.kind === "splash" ? splash : icon;
    if (!src) { notes.push(`Couldn't read the ${im.kind === "splash" ? "launch screen" : "app icon"} image`); return out; }
    const c = document.createElement("canvas");
    c.width = c.height = im.size;
    const g = c.getContext("2d");
    if (!g) return out;
    g.imageSmoothingQuality = "high";
    if (im.kind === "icon-round") { g.beginPath(); g.arc(im.size / 2, im.size / 2, im.size / 2, 0, Math.PI * 2); g.clip(); }
    if (im.bg) { g.fillStyle = im.bg; g.fillRect(0, 0, im.size, im.size); }
    const iw = "naturalWidth" in src ? src.naturalWidth || 512 : src.width, ih = "naturalHeight" in src ? src.naturalHeight || 512 : src.height;
    const box = im.size * (1 - (2 * Math.min(40, Math.max(0, im.pad))) / 100);
    const k = Math.min(box / iw, box / ih);
    g.drawImage(src, (im.size - iw * k) / 2, (im.size - ih * k) / 2, iw * k, ih * k);
    const png = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (png) out[im.path] = new Uint8Array(await png.arrayBuffer());
  }
  (window as unknown as { __lastAppImages?: Record<string, number> }).__lastAppImages = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
  return out;
}

/** Everything in the zip: generated code, uploaded files, WebP copies for big photos, icons from the favicon. */
/** v1.1n: a plain HTML / CSS site (any project's website, no build step): pages, styles.css, jxcode.js, assets. */
export async function buildHtmlExport(project: Project): Promise<{ zip: Uint8Array; files: string[]; slug: string; notes: string[] }> {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const paths = assetPaths(project);
  const site = buildHtmlSite(project);
  const tree: Record<string, Uint8Array> = {};
  const notes = [...site.notes];
  for (const [path, content] of Object.entries(site.files)) tree[`${slug}/${path}`] = strToU8(content);
  for (const a of project.assets ?? []) {
    const blob = await getBlob(a.id).catch(() => undefined);
    const at = paths[a.id];
    if (!blob || !at) { notes.push(`${a.name} is missing on this device`); continue; }
    tree[`${slug}/${at.replace(/^\/+/, "")}`] = new Uint8Array(await blob.arrayBuffer());
  }
  const files = Object.keys(tree).map((k) => k.slice(slug.length + 1)).sort();
  (window as unknown as { __lastHtmlSite?: Record<string, string> }).__lastHtmlSite = site.files;
  return { zip: zipSync(tree, { level: 6 }), files, slug, notes };
}

/** v1.1r: every page as Markdown (front matter, book.md, assets/), for any project from the palette. */
export async function buildMarkdownExport(project: Project): Promise<{ zip: Uint8Array; files: string[]; slug: string; notes: string[] }> {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const paths = assetPaths(project);
  const site = buildMarkdownSite(project);
  const tree: Record<string, Uint8Array> = {};
  const notes = [...site.notes];
  for (const [path, content] of Object.entries(site.files)) tree[`${slug}/${path}`] = strToU8(content);
  for (const a of project.assets ?? []) {
    if (a.kind === "font") continue; // no stylesheet to use them
    const blob = await getBlob(a.id).catch(() => undefined);
    const at = paths[a.id];
    if (!blob || !at) { notes.push(`${a.name} is missing on this device`); continue; }
    tree[`${slug}/${at.replace(/^\/+/, "")}`] = new Uint8Array(await blob.arrayBuffer());
  }
  (window as unknown as { __lastMarkdownSite?: Record<string, string> }).__lastMarkdownSite = site.files;
  return { zip: zipSync(tree, { level: 6 }), files: Object.keys(tree).map((k) => k.slice(slug.length + 1)).sort(), slug, notes };
}

export async function exportMarkdown(project: Project) {
  const flash = useStudio.getState().flash;
  try {
    const { zip, files, slug, notes } = await buildMarkdownExport(project);
    (window as unknown as { __lastExport?: string[] }).__lastExport = files;
    await saveFile(`${slug}-markdown.zip`, zip, "application/zip");
    const pages = files.filter((f) => f.endsWith(".md") && f !== "README.md" && f !== "book.md").length;
    flash(`Exported ${pages} page${pages === 1 ? "" : "s"} as Markdown${notes.length ? `. ${notes[0]}` : ""}`);
  } catch (e) { flash(`Export failed: ${(e as Error).message}`); }
}

/** Plain HTML / CSS for any website project (also from the palette, whatever the project's language). */
export async function exportHtml(project: Project) {
  const flash = useStudio.getState().flash;
  try {
    const { zip, files, slug, notes } = await buildHtmlExport(project);
    (window as unknown as { __lastExport?: string[] }).__lastExport = files;
    await saveFile(`${slug}-html.zip`, zip, "application/zip");
    const pages = files.filter((f) => f.endsWith("index.html")).length;
    flash(`Exported a plain HTML site: ${pages} page${pages === 1 ? "" : "s"}, ${files.length} files${notes.length ? `. ${notes[0]}` : ""}`);
  } catch (e) { flash(`Export failed: ${(e as Error).message}`); }
}

/** The framework a TypeScript project exports as (React unless Settings → Export picks Vue, Svelte or Angular). */
export const frameworkOf = (p: Project): Framework | null => (p.targets.language === "typescript" && (p.targets.framework === "vue" || p.targets.framework === "svelte" || p.targets.framework === "angular") ? p.targets.framework : null);

/** v1.1o: a Vue, Svelte or Angular project (pages as components + routes, JXCode's site runtime, public/assets). */
/**
 * A React / Vue / Svelte / Angular project only runs after `npm install && npm run dev`: opened straight from the
 * folder its index.html is blank. So the zip also carries the finished site in preview/ (plain HTML, opens with a
 * double-click), and the root index.html jumps there when it's opened from disk (on a server it's the real app).
 */
function addPreview(tree: Record<string, Uint8Array>, base: string, project: Project, assetBytes: Record<string, Uint8Array>, files: Record<string, string>, listed: string[], notes: string[]) {
  try {
    const site = buildHtmlSite(project);
    const rel = base.split("/").slice(1).join("/");
    for (const [path, content] of Object.entries(site.files)) { tree[`${base}preview/${path}`] = strToU8(content); listed.push(`${rel}preview/${path}`); }
    for (const [at, bytes] of Object.entries(assetBytes)) { tree[`${base}preview/${at.replace(/^\/+/, "")}`] = bytes; listed.push(`${rel}preview/${at.replace(/^\/+/, "")}`); }
    const ix = files["index.html"];
    if (ix) tree[`${base}index.html`] = strToU8(ix.replace(/<head([^>]*)>/, `<head$1>\n    <script>if (location.protocol === "file:") location.replace("./preview/index.html");</script>`));
    const rd = files["README.md"];
    if (rd !== undefined) tree[`${base}README.md`] = strToU8(`${rd.trimEnd()}\n\n## Just want to look?\n\nDouble-click \`${ix ? "index.html" : "preview/index.html"}\` to see the finished site as plain HTML, no install needed. To work on the code, run \`npm install\` then \`npm run dev\`.\n`);
  } catch (e) { notes.push(`No double-click preview this time: ${(e as Error).message}`); }
}

export async function buildFrameworkExport(project: Project, fw: Framework): Promise<{ zip: Uint8Array; files: string[]; slug: string; notes: string[] }> {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const paths = assetPaths(project);
  const site = buildFrameworkSite(project, fw);
  const tree: Record<string, Uint8Array> = {};
  const notes = [...site.notes];
  const assetBytes: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(site.files)) tree[`${slug}/${path}`] = strToU8(content);
  for (const a of project.assets ?? []) {
    const blob = await getBlob(a.id).catch(() => undefined);
    const at = paths[a.id];
    if (!blob || !at) { notes.push(`${a.name} is missing on this device`); continue; }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    tree[`${slug}/public/${at.replace(/^\/+/, "")}`] = bytes;
    assetBytes[at] = bytes;
  }
  addPreview(tree, `${slug}/`, project, assetBytes, site.files, [], notes);
  (window as unknown as { __lastFrameworkSite?: Record<string, string> }).__lastFrameworkSite = site.files;
  return { zip: zipSync(tree, { level: 6 }), files: Object.keys(tree).map((k) => k.slice(slug.length + 1)).sort(), slug, notes };
}

export async function exportFramework(project: Project, fw: Framework) {
  const flash = useStudio.getState().flash;
  try {
    const { zip, files, slug, notes } = await buildFrameworkExport(project, fw);
    (window as unknown as { __lastExport?: string[] }).__lastExport = files;
    await saveFile(`${slug}-${fw}.zip`, zip, "application/zip");
    flash(`Exported a ${FRAMEWORK_LABEL[fw]} project, ${files.length} files${notes.length ? `. ${notes[0]}` : ""}`);
  } catch (e) { flash(`Export failed: ${(e as Error).message}`); }
}

/** v1.1p: the website + its own server (Python, PHP, Go, Java): site/, jxcode-server.json, the server, .env for one-click keys. */
export async function buildServerExport(project: Project, lang: ServerLang): Promise<{ zip: Uint8Array; files: string[]; slug: string; notes: string[] }> {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const notes: string[] = [];
  const env: string[] = [];
  let connectUrl = "";
  for (const c of project.integrations) {
    if (c.api?.auth !== "connect") continue;
    const key = (await vaultGet(project.id, c.id)).JXCODE_KEY;
    if (!key) { notes.push(`${connectionName(c)} isn't connected yet`); continue; }
    connectUrl ||= c.config.connectUrl ?? "";
    env.push(`${envPrefix(project, c)}_JXCODE_KEY=${key}`);
  }
  if (env.length) { env.unshift(`JXCODE_CONNECT_URL=${connectUrl || connectBase()}`); notes.push("One-click keys are already in .env"); }
  const site = buildServerSite(project, lang, env);
  notes.push(...site.notes);
  const paths = assetPaths(project);
  const tree: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(site.files)) tree[`${slug}/${path}`] = strToU8(content);
  for (const a of project.assets ?? []) {
    const blob = await getBlob(a.id).catch(() => undefined);
    const at = paths[a.id];
    if (!blob || !at) { notes.push(`${a.name} is missing on this device`); continue; }
    tree[`${slug}/site/${at.replace(/^\/+/, "")}`] = new Uint8Array(await blob.arrayBuffer());
  }
  (window as unknown as { __lastServerSite?: Record<string, string> }).__lastServerSite = site.files;
  return { zip: zipSync(tree, { level: 6 }), files: Object.keys(tree).map((k) => k.slice(slug.length + 1)).sort(), slug, notes };
}

export async function buildExport(input: Project): Promise<{ zip: Uint8Array; files: string[]; slug: string; notes: string[] }> {
  if (input.targets.language === "html") return buildHtmlExport(input);
  if (isServerLang(input.targets.language)) return buildServerExport(input, input.targets.language);
  const fw = frameworkOf(input);
  if (fw) return buildFrameworkExport(input, fw);
  // Push: the Web Push key pair + admin token are made once and kept in the vault (the public key goes in the project).
  const project = pushOn(input) ? (await ensurePushSecrets(input).catch(() => ({ project: input }))).project : input;
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
  const paths = assetPaths(project);
  const used = collectAssetRefs({ pages: project.pages, components: project.components, styles: project.styles, data: project.data.collections, site: project.site });
  const binaries: Record<string, Uint8Array> = {};
  const variants: Record<string, { w: number; path: string }[]> = {};
  const icons: Record<number, string> = {};
  const notes: string[] = [];
  for (const a of project.assets ?? []) {
    const blob = await getBlob(a.id).catch(() => undefined);
    if (!blob) { notes.push(`${a.name} is missing on this device`); continue; }
    binaries[`public${paths[a.id]}`] = new Uint8Array(await blob.arrayBuffer());
    const widths = used.has(a.id) ? variantWidths(a) : [];
    if (widths.length) {
      try {
        const src = await bitmap(blob);
        for (const w of widths) {
          const bytes = await resized(src, w, "image/webp");
          if (!bytes) break;
          const path = variantPath(paths[a.id]!, w);
          binaries[`public${path}`] = bytes;
          (variants[a.id] ??= []).push({ w, path });
        }
      } catch { notes.push(`Couldn't make smaller copies of ${a.name}`); }
    }
  }
  const fav = assetIdOf(siteOf(project).favicon);
  const favAsset = fav ? (project.assets ?? []).find((a) => a.id === fav) : undefined;
  if (favAsset && (favAsset.kind === "image" || favAsset.kind === "svg")) {
    try {
      const blob = await getBlob(favAsset.id);
      if (blob) {
        const src = await bitmap(blob);
        for (const size of ICON_SIZES) { const bytes = await resized(src, size, "image/png", true); if (bytes) { binaries[`public/icons/icon-${size}.png`] = bytes; icons[size] = `/icons/icon-${size}.png`; } }
      }
    } catch { notes.push("Couldn't make app icons from the favicon"); }
  }
  const compiled = compileReact(project, undefined, { variants, icons }).files;
  // v1.1s: JavaScript (React) projects get the same app with the types taken out.
  const files = project.targets.language === "javascript" ? (() => { const js = toJavaScript(compiled); notes.push(...js.notes); return js.files; })() : compiled;
  // One-click connections: their app keys go into .env.local, so the exported app works with no setup.
  const local: string[] = [];
  let connectUrl = "";
  for (const c of project.integrations) {
    if (c.api?.auth !== "connect") continue;
    const key = (await vaultGet(project.id, c.id)).JXCODE_KEY;
    if (!key) { notes.push(`${connectionName(c)} isn't connected yet`); continue; }
    connectUrl ||= c.config.connectUrl ?? "";
    local.push(`${envPrefix(project, c)}_JXCODE_KEY=${key}`);
  }
  // One-click Supabase for the store: its server key goes straight into .env.local (fetched now, never saved in the project).
  try { local.push(...(await supabaseServerEnv(project))); } catch (e) { notes.push(`Couldn't get the Supabase server key: ${(e as Error).message}`); }
  // Push: who may send, the Web Push private key, the push token store key (+ the token table in a connected Supabase).
  if (pushOn(project)) {
    try { local.push(...(await pushEnv(project, notes))); connectUrl ||= pushConnectUrl(); } catch (e) { notes.push(`Push keys: ${(e as Error).message}`); }
    try { if (await setupPushTable(project)) notes.push("Push tokens are kept in your Supabase project"); } catch (e) { notes.push(`Couldn't set up the push table in Supabase: ${(e as Error).message}`); }
  }
  if (local.length) {
    files[".env.local"] = ["# Filled in by JXCode for your one-click connections. Copy these into your host's env vars when you deploy.", "# They're keys to your accounts: keep this file private (it's in .gitignore).", `JXCODE_CONNECT_URL=${connectUrl}`, ...local, ""].join("\n");
    notes.push("One-click keys are already in .env.local");
  }
  (window as unknown as { __lastEnvLocal?: string }).__lastEnvLocal = files[".env.local"] ?? "";

  const tree: Record<string, Uint8Array> = {};
  // React Native projects: the Expo app at the top, the website next to it in web/ (same pages, data + logic).
  const native = project.targets.language === "react-native" || project.targets.language === "swift" || project.targets.language === "kotlin";
  const webDir = native ? "web/" : "";
  for (const [path, content] of Object.entries(files)) tree[`${slug}/${webDir}${path}`] = strToU8(content);
  for (const [path, bytes] of Object.entries(binaries)) tree[`${slug}/${webDir}${path}`] = bytes;
  const listed = [...Object.keys(files), ...Object.keys(binaries)].map((f) => webDir + f);
  const assetBytes: Record<string, Uint8Array> = {};
  for (const a of project.assets ?? []) { const at = paths[a.id]; const b = at ? binaries[`public${at}`] : undefined; if (at && b) assetBytes[at] = b; }
  addPreview(tree, `${slug}/${webDir}`, project, assetBytes, files, listed, notes);
  if (native) {
    // The app's server features (saved requests, MCP tools, form emails, checkout) run on the published website.
    let apiUrl = "";
    try {
      const r = await hostApi<{ sites: { url: string; live: string | null; primary?: string | null }[] }>(`/sites?project=${encodeURIComponent(project.id)}`);
      const site = r.sites[0];
      if (site?.live) apiUrl = site.primary ? `https://${site.primary}` : site.url;
    } catch { /* not signed in or hosting off: EXPO_PUBLIC_API_URL can be set later */ }
    if (project.targets.language === "swift") {
      // v1.1f: a native SwiftUI app (Xcode project at the top), images copied into App/Resources.
      const names: Record<string, string> = {};
      for (const a of project.assets ?? []) { const web = paths[a.id]; if (web) names[`asset:${a.id}`] = names[web] = web.split("/").pop()!; }
      const ios = compileSwiftUI(project, undefined, { apiUrl, assets: (ref) => names[ref] ?? ref });
      for (const [path, content] of Object.entries(ios.files)) { tree[`${slug}/${path}`] = strToU8(content); listed.push(path); }
      for (const [path, bytes] of Object.entries(await renderAppImages(project, ios.images, notes))) { tree[`${slug}/${path}`] = bytes; listed.push(path); }
      for (const a of project.assets ?? []) { const web = paths[a.id]; const bytes = web ? binaries[`public${web}`] : undefined; if (web && bytes) { tree[`${slug}/App/Resources/${names[web]}`] = bytes; listed.push(`App/Resources/${names[web]}`); } }
      if (apiUrl) notes.push(`The app uses ${apiUrl} for its server features`);
      if (ios.notes.length) notes.push(`${ios.notes.length} thing${ios.notes.length === 1 ? "" : "s"} show differently on iOS (MOBILE.md)`);
      return { zip: zipSync(tree, { level: 6 }), files: listed.sort(), slug, notes };
    }
    if (project.targets.language === "kotlin") {
      // v1.1g: a native Compose app (Android Studio project at the top); images in assets/img, audio in assets/media.
      const names: Record<string, string> = {};
      for (const a of project.assets ?? []) { const web = paths[a.id]; if (web) names[`asset:${a.id}`] = names[web] = web.split("/").pop()!; }
      let android = compileCompose(project, undefined, { apiUrl, assets: (ref) => names[ref] ?? ref });
      if (pushOn(project)) {
        try {
          const gs = await firebaseAndroidConfig(project, android.packageName);
          if (gs) { android = compileCompose(project, undefined, { apiUrl, assets: (ref) => names[ref] ?? ref, googleServices: gs }); notes.push("Android push: google-services.json came from your Firebase project"); }
        } catch (e) { notes.push(`Android push: ${(e as Error).message}`); }
      }
      for (const [path, content] of Object.entries(android.files)) { tree[`${slug}/${path}`] = strToU8(content); listed.push(path); }
      for (const [path, bytes] of Object.entries(await renderAppImages(project, android.images, notes))) { tree[`${slug}/${path}`] = bytes; listed.push(path); }
      for (const a of project.assets ?? []) {
        const web = paths[a.id]; const bytes = web ? binaries[`public${web}`] : undefined;
        if (!web || !bytes) continue;
        const dir = /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(web) ? "media" : /\.(ttf|otf)$/i.test(web) ? "fonts" : "img";
        const at = `app/src/main/assets/${dir}/${names[web]}`;
        tree[`${slug}/${at}`] = bytes; listed.push(at);
      }
      if (apiUrl) notes.push(`The app uses ${apiUrl} for its server features`);
      if (android.notes.length) notes.push(`${android.notes.length} thing${android.notes.length === 1 ? "" : "s"} show differently on Android (MOBILE.md)`);
      (window as unknown as { __lastAppFiles?: Record<string, string> }).__lastAppFiles = android.files;
      return { zip: zipSync(tree, { level: 6 }), files: listed.sort(), slug, notes };
    }
    let app = compileReactNative(project, undefined, { apiUrl });
    if (pushOn(project)) {
      try {
        const pkg = String((JSON.parse(app.files["app.json"]!) as { expo: { android: { package: string } } }).expo.android.package);
        const gs = await firebaseAndroidConfig(project, pkg);
        if (gs) app = compileReactNative(project, undefined, { apiUrl, googleServices: gs });
      } catch (e) { notes.push(`Android push: ${(e as Error).message}`); }
    }
    if (apiUrl) notes.push(`The app uses ${apiUrl} for its server features`);
    for (const [path, content] of Object.entries(app.files)) { tree[`${slug}/${path}`] = strToU8(content); listed.push(path); }
    for (const [path, bytes] of Object.entries(await renderAppImages(project, app.images, notes))) { tree[`${slug}/${path}`] = bytes; listed.push(path); }
    for (const a of project.assets ?? []) {
      const web = paths[a.id];
      const bytes = web ? binaries[`public${web}`] : undefined;
      if (web && bytes) { tree[`${slug}/${appAssetPath(web)}`] = bytes; listed.push(appAssetPath(web)); }
    }
    if (app.notes.length) notes.push(`${app.notes.length} thing${app.notes.length === 1 ? "" : "s"} show differently on phones (MOBILE.md)`);
    (window as unknown as { __lastAppFiles?: Record<string, string> }).__lastAppFiles = app.files;
  }
  return { zip: zipSync(tree, { level: 6 }), files: listed.sort(), slug, notes };
}

/** Test hook: the app pictures an export would contain (path → PNG width × height). */
(window as unknown as { __jxcodeAppImages?: (p: Project) => Promise<Record<string, number>> }).__jxcodeAppImages = async (p: Project) => {
  (window as unknown as { __lastAppImages?: Record<string, number> }).__lastAppImages = {};
  await buildExport(p);
  return (window as unknown as { __lastAppImages?: Record<string, number> }).__lastAppImages ?? {};
};
/** Test hook: build an export and return its .env.local (no download). */
(window as unknown as { __jxcodeBuildExport?: (p: Project) => Promise<string> }).__jxcodeBuildExport = async (p: Project) => { await buildExport(p); return (window as unknown as { __lastEnvLocal?: string }).__lastEnvLocal ?? ""; };

export async function exportProject(project: Project) {
  const flash = useStudio.getState().flash;
  if (project.targets.language === "html") return exportHtml(project);
  if (project.targets.language === "markdown") return exportMarkdown(project);
  if (isServerLang(project.targets.language)) {
    const lang = project.targets.language;
    try {
      const { zip, files, slug, notes } = await buildServerExport(project, lang);
      (window as unknown as { __lastExport?: string[] }).__lastExport = files;
      await saveFile(`${slug}-${lang}.zip`, zip, "application/zip");
      useStudio.getState().flash(`Exported the site + a ${SERVER_LANGS[lang].label} server, ${files.length} files${notes.length ? `. ${notes[0]}` : ""}`);
    } catch (e) { useStudio.getState().flash(`Export failed: ${(e as Error).message}`); }
    return;
  }
  const fw = frameworkOf(project);
  if (fw) return exportFramework(project, fw);
  try {
    const { zip, files, slug, notes } = await buildExport(project);
    (window as unknown as { __lastExport?: string[] }).__lastExport = files;
    const native = project.targets.language === "react-native";
    const ios = project.targets.language === "swift";
    const android = project.targets.language === "kotlin";
    const js = project.targets.language === "javascript";
    await saveFile(`${slug}-${ios ? "ios" : android ? "android" : native ? "app" : js ? "react-js" : "react"}.zip`, zip, "application/zip");
    const assets = files.filter((f) => f.startsWith("public/assets/") || f.startsWith("public/icons/")).length;
    flash(`Exported ${ios ? "the iOS app (Xcode project) and website, " : android ? "the Android app (Android Studio project) and website, " : native ? "the iOS + Android app and website, " : ""}${files.length} files${assets ? ` (${assets} images, fonts + icons)` : ""}${notes.length ? `. ${notes[0]}` : ""}`);
  } catch (e) {
    flash(e instanceof CompileError ? `Fix ${e.issues.filter((i) => i.level === "error").length} issue(s) first` : `Export failed: ${(e as Error).message}`);
  }
}

/** Test hook: the plain HTML site's text files (path → contents). */
(window as unknown as { __jxcodeHtmlSite?: (p: Project) => Record<string, string> }).__jxcodeHtmlSite = (p: Project) => buildHtmlSite(p).files;
/** Test hook: a framework project's text files. */
(window as unknown as { __jxcodeFrameworkSite?: (p: Project, fw: Framework) => Record<string, string> }).__jxcodeFrameworkSite = (p: Project, fw: Framework) => {
  const site = buildFrameworkSite(p, fw);
  const w = window as unknown as { __lastFrameworkNotes?: Record<string, string[]> };
  (w.__lastFrameworkNotes ??= {})[fw] = site.notes;
  return site.files;
};
/** Test hook: a server export's text files. */
(window as unknown as { __jxcodeServerSite?: (p: Project, lang: ServerLang) => Record<string, string> }).__jxcodeServerSite = (p: Project, lang: ServerLang) => buildServerSite(p, lang).files;

/** Test hook: the JavaScript (React) export's files for a project (no download). */
(window as unknown as { __jxcodeJsFiles?: (p: Project) => Record<string, string> }).__jxcodeJsFiles = (p: Project) => toJavaScript(compileReact(p).files).files;
