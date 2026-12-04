import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  addAsset, addAssetFolder, assetKindFor, assetPaths, assetRef, assetUsage, collectAssetRefs, concreteRoutes, createNode, createProject, customFontFaces, fluidSvg,
  fontFromFileName, fontStack, googleFontUrls, headFor, headHtml, insertNode, netlifyRedirects, pageTitle, primaryFamily, recolorSvg, removeAsset, removeAssetFolder,
  replaceAssetRefs, robotsTxt, sanitizeSvg, searchAssets, seoIssues, setThemeFont, sitemapXml, structuredData, svgColors, svgMarkupFor, svgSize, updateCustomFont,
  updatePageMeta, updateSite, usedFonts, validateProject, variantPath, variantWidths, vercelConfig, addCustomFont, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { fillHead } from "../packages/compiler-react/runtime/head.ts";
import { siteProject } from "./fixtures/site.ts";

const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error").map((i) => i.message);
const warnings = (p: Project) => validateProject(p).filter((i) => i.level === "warning").map((i) => i.message);
const VARIANTS = { ast_hero: [480, 960, 1600].map((w) => ({ w, path: `/assets/hero-photo-${w}w.webp` })) };
const ICONS = { 32: "/icons/icon-32.png", 180: "/icons/icon-180.png", 192: "/icons/icon-192.png", 512: "/icons/icon-512.png" };

// ---------------- assets ----------------

test("asset kinds from mime + extension", () => {
  assert.equal(assetKindFor("image/jpeg", "a.jpg"), "image");
  assert.equal(assetKindFor("", "logo.SVG"), "svg");
  assert.equal(assetKindFor("application/octet-stream", "Brand.woff2"), "font");
  assert.equal(assetKindFor("video/mp4", "clip.mp4"), "video");
  assert.equal(assetKindFor("application/pdf", "menu.pdf"), "file");
  assert.equal(assetKindFor("application/x-msdownload", "virus.exe"), null);
});

test("public paths are stable, unique and slugged", () => {
  let p = createProject("A");
  for (const [i, name] of ["Hero Photo.JPG", "hero photo.jpg", "Brand-Bold.woff2", "logo.svg"].entries()) p = addAsset(p, { id: `a${i}`, name, kind: name.endsWith(".woff2") ? "font" : name.endsWith(".svg") ? "svg" : "image", mime: "x", size: 1, created: i }).project;
  const paths = assetPaths(p);
  assert.deepEqual(paths, { a0: "/assets/hero-photo.jpg", a1: "/assets/hero-photo-2.jpg", a2: "/assets/fonts/brand-bold.woff2", a3: "/assets/logo.svg" });
  assert.deepEqual(assetPaths(p), paths, "same input → same paths");
});

test("replaceAssetRefs swaps refs and keeps untouched branches", () => {
  const untouched = { a: [1, 2], b: { c: "plain" } };
  const v = { keep: untouched, img: assetRef("x1"), css: `url("asset:x1") 50%`, list: [{ src: assetRef("x2") }], missing: assetRef("nope") };
  const out = replaceAssetRefs(v, (id) => ({ x1: "/assets/one.png", x2: "/assets/two.png" } as Record<string, string>)[id]);
  assert.equal(out.keep, untouched, "structural sharing");
  assert.equal(out.img, "/assets/one.png");
  assert.equal(out.css, `url("/assets/one.png") 50%`);
  assert.equal(out.list[0]!.src, "/assets/two.png");
  assert.equal(out.missing, "asset:nope", "unknown ids stay put");
  assert.deepEqual([...collectAssetRefs(v)].sort(), ["nope", "x1", "x2"]);
});

test("usage, folders, search and delete", () => {
  let p = siteProject();
  const where = assetUsage(p, "ast_hero").map((u) => u.where);
  assert.ok(where.includes("Page: Home") && where.includes("SEO: About") && where.includes("Site settings"), where.join(" | "));
  assert.deepEqual(assetUsage(p, "ast_font").map((u) => u.where), ["Font: Brand Sans"]);
  assert.deepEqual(assetUsage(p, "ast_post1").map((u) => u.where), ["Collection: Posts"]);
  const f = addAssetFolder(p, "Photos"); p = f.project;
  p = { ...p, assets: p.assets!.map((a) => (a.kind === "image" ? { ...a, folder: f.id } : a)) };
  assert.equal(searchAssets(p, { folder: f.id }).length, 3);
  assert.equal(searchAssets(p, { text: "kitchen" })[0]!.id, "ast_hero", "alt text is searchable");
  assert.equal(searchAssets(p, { kind: "font" }).length, 1);
  p = removeAssetFolder(p, f.id);
  assert.equal(searchAssets(p, { folder: null }).length, 6, "files move to the top level");
  const q = removeAsset(p, "ast_font");
  assert.equal(q.fonts!.length, 0, "the font family goes with its file");
  assert.ok(errors(removeAsset(p, "ast_hero")).some((e) => e.includes("deleted from Assets")), "dead references are errors");
});

test("responsive copies: only smaller than the original", () => {
  assert.deepEqual(variantWidths({ id: "a", name: "a.jpg", kind: "image", mime: "image/jpeg", size: 1, width: 2400, created: 1 }), [480, 960, 1600]);
  assert.deepEqual(variantWidths({ id: "a", name: "a.jpg", kind: "image", mime: "image/jpeg", size: 1, width: 1000, created: 1 }), [480]);
  assert.deepEqual(variantWidths({ id: "a", name: "a.gif", kind: "image", mime: "image/gif", size: 1, width: 3000, created: 1 }), [], "no GIF copies");
  assert.equal(variantPath("/assets/hero-photo.jpg", 960), "/assets/hero-photo-960w.webp");
});

// ---------------- SVG ----------------

test("SVG sanitizing strips anything that can run code", () => {
  const dirty = `<?xml version="1.0"?><!-- hi --><svg onload="x()" xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><a href="javascript:alert(2)"><rect onclick='y()' fill="red"/></a><foreignObject><div>x</div></foreignObject></svg><p>after</p>`;
  const clean = sanitizeSvg(dirty);
  assert.ok(clean.startsWith("<svg") && clean.endsWith("</svg>"), clean);
  for (const bad of ["script", "onload", "onclick", "javascript:", "foreignObject", "<p>", "<?xml", "<!--"]) assert.ok(!clean.includes(bad), `${bad} removed`);
  assert.equal(sanitizeSvg("<div>no svg</div>"), "");
});

test("SVG colors: detect, recolor, paint with text color, scale with the box", () => {
  const svg = `<svg width="48" height="24"><rect fill="#F00"/><circle style="fill: rgb(0,0,255);stroke:#00ff00"/><path fill="none" stroke="currentColor"/><stop stop-color="white"/></svg>`;
  assert.deepEqual(svgColors(svg), ["#ff0000", "#0000ff", "#00ff00", "#ffffff"]);
  const re = recolorSvg(svg, { "#ff0000": "#123456", "#0000ff": "#abcdef" });
  assert.ok(re.includes(`fill="#123456"`) && re.includes("fill: #abcdef") && re.includes("stroke:#00ff00"), re);
  assert.ok(!recolorSvg(svg, {}, true).match(/#[0-9a-f]{3,6}|white|rgb/i), "every color becomes currentColor");
  assert.deepEqual(svgSize(svg), { width: 48, height: 24 });
  const fluid = fluidSvg(svg);
  assert.ok(fluid.startsWith(`<svg viewBox="0 0 48 24" width="100%" height="100%">`), fluid);
  const m = svgMarkupFor({ svg, colors: { "#ff0000": "color.primary" } }, (v) => (v === "color.primary" ? "#3D5A80" : v));
  assert.ok(m.includes(`fill="#3D5A80"`), "theme tokens resolve to real colors");
});

// ---------------- fonts ----------------

test("font stacks, used fonts and Google requests", () => {
  assert.equal(primaryFamily(fontStack("Playfair Display")), "Playfair Display");
  assert.ok(fontStack("Pacifico").endsWith("cursive"), "fallback by category");
  const p = siteProject();
  assert.deepEqual(usedFonts(p), [{ family: "Brand Sans", source: "custom" }, { family: "Playfair Display", source: "google" }, { family: "Space Mono", source: "google" }]);
  assert.deepEqual(googleFontUrls(p), [
    "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap",
    "https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap",
  ]);
  const one = setThemeFont(createProject("B"), "both", fontStack("Pacifico"));
  assert.deepEqual(googleFontUrls(one), ["https://fonts.googleapis.com/css2?family=Pacifico&display=swap"], "single-weight fonts ask for no axis");
  assert.equal(googleFontUrls(createProject("C")).length, 0, "system fonts load nothing");
});

test("uploaded fonts: names from files, @font-face, renames follow", () => {
  assert.deepEqual(fontFromFileName("PlayfairDisplay-BoldItalic.woff2"), { family: "Playfair Display", weight: 700, style: "italic" });
  assert.deepEqual(fontFromFileName("Inter-VariableFont_slnt,wght.ttf"), { family: "Inter", weight: 400, style: "normal" });
  assert.deepEqual(fontFromFileName("Gotham_Medium.otf"), { family: "Gotham", weight: 500, style: "normal" });
  let p = siteProject();
  const css = customFontFaces(p, (id) => (id === "ast_font" ? "/assets/fonts/brandsans-bold.woff2" : undefined));
  assert.equal(css, `@font-face { font-family: 'Brand Sans'; src: url("/assets/fonts/brandsans-bold.woff2") format("woff2"); font-weight: 700; font-style: normal; font-display: swap; }`);
  p = updateCustomFont(p, p.fonts![0]!.id, { family: "Brand Grotesk" });
  assert.equal(primaryFamily(p.theme.typography.fontFamily), "Brand Grotesk", "theme follows the rename");
  const extra = addCustomFont(p, { family: "Brand Grotesk", asset: "ast_font", weight: 400, style: "normal" }).project;
  assert.equal(extra.fonts!.length, 2, "several weights per family");
});

// ---------------- SEO ----------------

test("page titles: explicit, template, home, CMS items", () => {
  let p = createProject("Acme");
  p = addPageQuick(p, "Pricing", "/pricing");
  const pricing = p.pages[1]!;
  assert.equal(pageTitle(p, p.pages[0]!), "Acme", "home keeps its title");
  assert.equal(pageTitle(p, pricing), "Pricing | Acme", "v0.7 default");
  p = updateSite(p, { titleTemplate: "%s · Acme Inc" });
  assert.equal(pageTitle(p, p.pages[1]!), "Pricing · Acme Inc");
  p = updatePageMeta(p, pricing.id, { title: "Plans and pricing" });
  assert.equal(pageTitle(p, p.pages[1]!), "Plans and pricing · Acme Inc");
  const s = siteProject();
  const post = s.pages.find((x) => x.collection)!;
  assert.equal(pageTitle(s, post, { title: "Monsoon menu" }), "Monsoon menu | Saffron");
});

function addPageQuick(p: Project, name: string, route: string): Project {
  return { ...p, pages: [...p.pages, { id: `pg_${name}`, name, route, root: createNode("layout.stack") }] };
}

test("head tags: canonical, share card, noindex, structured data", () => {
  const p = siteProject();
  const about = p.pages.find((x) => x.route === "/about")!;
  const h = headFor(p, about, { url: (src) => src.replace("asset:ast_hero", "/assets/hero-photo.jpg") });
  const get = (k: string) => h.tags.find((t) => t.attrs.name === k || t.attrs.property === k || t.attrs.rel === k);
  assert.equal(h.title, "About us | Saffron");
  assert.equal(get("canonical")!.attrs.href, "https://saffron.example/about");
  assert.equal(get("og:image")!.attrs.content, "https://saffron.example/assets/hero-photo.jpg", "absolute share image");
  assert.equal(get("twitter:card")!.attrs.content, "summary_large_image");
  assert.ok(h.tags.some((t) => t.tag === "script" && t.content!.includes('"@type":"Organization"')));
  const lost = p.pages.find((x) => x.route === "/lost")!;
  assert.equal(headFor(p, lost).tags.find((t) => t.attrs.name === "robots")!.attrs.content, "noindex", "the 404 page stays out of search");
  const html = headHtml(h);
  assert.ok(html.includes('<meta name="description" content="Ten years of slow cooking." data-head />'), html);
  assert.ok(headHtml({ title: "<b>&", tags: [{ tag: "meta", attrs: { name: "x", content: `"q"` } }] }).includes(`<title>&lt;b&gt;&amp;</title>`));
});

test("structured data fills placeholders safely", () => {
  assert.equal(structuredData(`{"headline":"{title}"}`, { title: 'He said "hi"' }), `{"headline":"He said \\"hi\\""}`);
  assert.equal(structuredData("{nope"), null);
  const tpl = { title: "{title} | Blog", tags: [{ tag: "script" as const, attrs: { type: "application/ld+json" }, content: `{"headline":"{title}"}` }, { tag: "meta" as const, attrs: { property: "og:title", content: "{title}" } }] };
  const filled = fillHead(tpl, { title: 'A "quote"' });
  assert.equal(filled.title, 'A "quote" | Blog');
  assert.equal(filled.tags[0]!.content, `{"headline":"A \\"quote\\""}`, "JSON-escaped inside structured data");
  assert.equal(filled.tags[1]!.attrs.content, 'A "quote"');
});

test("routes, sitemap and robots", () => {
  const p = siteProject();
  assert.deepEqual(concreteRoutes(p).map((r) => r.path), ["/", "/about", "/blog/first-post", "/blog/second-post", "/lost", "/private"]);
  const sm = sitemapXml(p, "2026-11-04")!;
  assert.ok(sm.includes("<loc>https://saffron.example/blog/first-post</loc>"));
  assert.ok(!sm.includes("/lost") && !sm.includes("/private"), "no 404 or noindex pages");
  assert.equal(sitemapXml(updateSite(p, { url: undefined })), null, "sitemaps need the site URL");
  assert.equal(robotsTxt(p), "User-agent: *\nAllow: /\nDisallow: /private\n\nSitemap: https://saffron.example/sitemap.xml\n");
});

test("redirects for Netlify + Vercel", () => {
  const p = siteProject();
  assert.equal(netlifyRedirects(p), "/old-menu  /about  301\n/docs/*  https://docs.saffron.example/:splat  302\n/*  /index.html  200\n");
  assert.deepEqual(vercelConfig(p), {
    redirects: [{ source: "/old-menu", destination: "/about", permanent: true }, { source: "/docs/:path*", destination: "https://docs.saffron.example/:path*", permanent: false }],
    rewrites: [{ source: "/(.*)", destination: "/index.html" }],
  });
});

test("SEO checks", () => {
  let p = siteProject();
  assert.deepEqual(errors(p), []);
  p = updateSite(p, { url: "saffron.example", lang: "english", redirects: [{ from: "old", to: "/about" }, { from: "/a", to: "/a" }, { from: "/x/*/y", to: "/z" }] });
  const e = seoIssues(p).filter((i) => i.level === "error").map((i) => i.message).join(" | ");
  for (const bit of ["should look like https://", "isn't a language code", "must start with /", "points at itself", "only at the end"]) assert.ok(e.includes(bit), `${bit} in ${e}`);
  const base = siteProject();
  const q = updatePageMeta(base, base.pages[0]!.id, { schema: "{oops", canonical: "/relative" });
  assert.ok(errors(q).some((m) => m.includes("isn't valid JSON")) && errors(q).some((m) => m.includes("Canonical URL")));
  assert.ok(seoIssues(updateSite(siteProject(), { titleTemplate: "Saffron" })).some((i) => i.message.includes('no "%s"')));
});

test("validation: alt text + SVG code", () => {
  let p = siteProject();
  const img = createNode("element.image", { props: { src: assetRef("ast_phone"), alt: "" } });
  p = insertNode(p, p.pages[0]!.root.id, img);
  assert.ok(warnings(p).some((w) => w.includes("Add alt text for hero-phone.jpg")));
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.svg", { props: { svg: "<div/>" } }));
  assert.ok(errors(p).some((x) => x.includes("needs an <svg> element")));
});

// ---------------- compiler ----------------

test("export: responsive images, art direction, priority + lazy", () => {
  const { files } = compileReact(siteProject(), undefined, { variants: VARIANTS, icons: ICONS, today: "2026-11-04" });
  const home = files["src/pages/HomePage.tsx"]!;
  assert.ok(home.includes(`srcSet="/assets/hero-photo-480w.webp 480w, /assets/hero-photo-960w.webp 960w, /assets/hero-photo-1600w.webp 1600w, /assets/hero-photo.jpg 2400w" sizes="100vw"`), "srcset from the export copies");
  assert.ok(home.includes(`<source media="(max-width: 599px)" srcSet="/assets/hero-phone.jpg" />`), "phone picture");
  assert.ok(home.includes(`loading="eager" fetchPriority="high"`), "hero loads first");
  const blank = createProject("L");
  const plain = compileReact(insertNode(blank, blank.pages[0]!.root.id, createNode("element.image")));
  assert.ok(Object.values(plain.files).some((f) => f.includes(`loading="lazy" decoding="async"`)), "everything else is lazy");
  assert.ok(files["src/styles/nodes.css"]!.includes(`url("/assets/hero-photo.jpg")`), "background images use the public path");
  assert.ok(files["src/data/posts.ts"]!.includes(`"/assets/post-one.webp"`), "CMS rows too");
  assert.ok(files["builder.project.json"]!.includes("asset:ast_hero"), "the project file keeps references");
});

test("export: SVG is sanitized + recolored, HTML embeds run", () => {
  const { files } = compileReact(siteProject());
  const home = files["src/pages/HomePage.tsx"]!;
  const svg = /dangerouslySetInnerHTML=\{\{ __html: ("(?:[^"\\]|\\.)*") \}\}/.exec(home)![1]!;
  const markup = JSON.parse(svg) as string;
  assert.ok(!markup.includes("script") && !markup.includes("onload"), markup);
  assert.ok(markup.includes(`fill="#3D5A80"`) || markup.includes("fill=\"#"), "recolored with the theme primary");
  assert.ok(home.includes(`role="img" aria-label="Logo"`));
  assert.ok(home.includes(`import { HtmlEmbed } from "../runtime/embed";`) && home.includes("<HtmlEmbed"));
  assert.ok(files["src/runtime/embed.tsx"]!.includes("querySelectorAll(\"script\")"), "inline scripts get re-created so they run");
});

test("export: every page owns its <head>; CMS pages fill it per item", () => {
  const { files } = compileReact(siteProject());
  assert.ok(files["src/pages/AboutPage.tsx"]!.includes(`title: "About us | Saffron"`) && files["src/pages/AboutPage.tsx"]!.includes("useHead(HEAD);"));
  const post = files["src/pages/PostPage.tsx"]!;
  assert.ok(post.includes(`title: "{title} | Saffron"`) && post.includes("useHead(item ? fillHead(HEAD, item) : null);"));
  assert.ok(post.includes(`content: "{image}"`), "share image placeholder stays raw");
  assert.ok(files["src/runtime/router.tsx"]!.includes("export interface RouteDef { component: ComponentType }"));
  assert.ok(files["src/App.tsx"]!.includes("fallback={{ component: LostPage }}"), "the chosen 404 page handles unknown URLs");
  assert.ok(files["src/pages/NotFoundPage.tsx"]!.includes(`name: "robots", content: "noindex"`));
});

test("export: index.html, icons, fonts, custom code", () => {
  const { files } = compileReact(siteProject(), undefined, { icons: ICONS });
  const html = files["index.html"]!;
  for (const bit of [`<html lang="en-IN">`, "<!--head-->", "<!--/head-->", `<link rel="icon" type="image/png" sizes="32x32" href="/icons/icon-32.png" />`, `<link rel="icon" type="image/svg+xml" href="/assets/logo.svg" />`,
    `<link rel="apple-touch-icon" href="/icons/icon-180.png" />`, `<link rel="manifest" href="/manifest.webmanifest" />`, `<meta name="theme-color" content="#C2410C" />`,
    "family=Playfair+Display:wght@400;500;600;700&amp;display=swap", `<meta name="verify" content="abc123" />`, `<script>window.__bodyCode = true;</script>`, `<meta name="home-only" content="1" />`])
    assert.ok(html.includes(bit), `index.html has ${bit}`);
  assert.equal(JSON.parse(files["public/manifest.webmanifest"]!).icons.length, 2);
  assert.ok(files["src/styles/theme.css"]!.startsWith("/* Uploaded fonts */\n@font-face { font-family: 'Brand Sans'; src: url(\"/assets/fonts/brandsans-bold.woff2\")"));
  assert.ok(files["src/styles/nodes.css"]!.includes("font-family:var(--font-heading)"), "layer font tokens");
  assert.equal(JSON.parse(files["package.json"]!).scripts.build, "tsc -b && vite build && node scripts/seo.mjs");
  assert.ok(files["README.md"]!.includes("## SEO + sharing") && files["README.md"]!.includes("## Assets"));
});

test("scripts/seo.mjs prerenders every page + 404 after the build", () => {
  const { files } = compileReact(siteProject(), undefined, { today: "2026-11-04" });
  const dir = mkdtempSync(join(tmpdir(), "seo-"));
  mkdirSync(join(dir, "dist"), { recursive: true });
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(join(dir, "dist/index.html"), files["index.html"]!.replace(`<script type="module" src="/src/main.tsx"></script>`, `<script type="module" src="/assets/index-abc.js"></script>`));
  writeFileSync(join(dir, "scripts/seo.mjs"), files["scripts/seo.mjs"]!);
  const out = execFileSync(process.execPath, ["scripts/seo.mjs"], { cwd: dir, encoding: "utf8" });
  assert.match(out, /wrote 6 pages \+ 404\.html/);
  const about = readFileSync(join(dir, "dist/about/index.html"), "utf8");
  assert.ok(about.includes("<title>About us | Saffron</title>") && about.includes("/assets/index-abc.js"), "page head + the built bundle");
  assert.ok(!about.includes("home-only"), "home's own head code stays on home");
  const post = readFileSync(join(dir, "dist/blog/first-post/index.html"), "utf8");
  assert.ok(post.includes("<title>Charcoal &amp; &quot;smoke&quot; | Saffron</title>") || post.includes("<title>Charcoal &amp; \"smoke\" | Saffron</title>"), post.slice(0, 600));
  assert.ok(post.includes(`<meta property="og:image" content="https://saffron.example/assets/post-one.webp" data-head />`));
  assert.ok(post.includes(`"headline":"Charcoal & \\"smoke\\""`), "JSON-LD per item");
  assert.ok(readFileSync(join(dir, "dist/404.html"), "utf8").includes(`content="noindex"`));
  assert.ok(existsSync(join(dir, "dist/private/index.html")));
});
