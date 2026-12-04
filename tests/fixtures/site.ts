import { addAsset, addCustomFont, addPage, assetRef, createNode, createProject, customStack, fontStack, insertNode, setThemeFont, updatePageMeta, updateSite, type Project } from "../../packages/core/src/index.ts";

/** v0.8 fixture: uploaded assets, a Google + a custom font, SEO on every page, a blog with item pages, a 404 page, redirects. */
export function siteProject(): Project {
  let p = createProject("Saffron Studio");
  const add = (a: Parameters<typeof addAsset>[1]) => { const r = addAsset(p, a); p = r.project; return r.id; };
  const hero = add({ id: "ast_hero", name: "Hero Photo.JPG", kind: "image", mime: "image/jpeg", size: 812_000, width: 2400, height: 1600, alt: "Our kitchen", created: 1 });
  const phone = add({ id: "ast_phone", name: "hero-phone.jpg", kind: "image", mime: "image/jpeg", size: 120_000, width: 900, height: 1400, created: 2 });
  const logo = add({ id: "ast_logo", name: "logo.svg", kind: "svg", mime: "image/svg+xml", size: 900, width: 64, height: 64, created: 3 });
  const font = add({ id: "ast_font", name: "BrandSans-Bold.woff2", kind: "font", mime: "font/woff2", size: 40_000, created: 4 });
  add({ id: "ast_menu", name: "Menu 2026.pdf", kind: "file", mime: "application/pdf", size: 300_000, created: 5 });
  const post1 = add({ id: "ast_post1", name: "post one.webp", kind: "image", mime: "image/webp", size: 90_000, width: 1200, height: 800, created: 6 });
  p = addCustomFont(p, { family: "Brand Sans", asset: font, weight: 700, style: "normal" }).project;
  p = setThemeFont(p, "heading", fontStack("Playfair Display"));
  p = setThemeFont(p, "body", customStack("Brand Sans"));

  const home = p.pages[0]!;
  const section = createNode("layout.section", { style: { backgroundImage: assetRef(hero), padding: 48 } });
  p = insertNode(p, home.root.id, section);
  p = insertNode(p, section.id, createNode("element.heading", { props: { text: "Slow food, fast site", level: "1" }, style: { fontFamily: "family.heading" } }));
  p = insertNode(p, section.id, createNode("element.image", { props: { src: assetRef(hero), alt: "Our kitchen", srcPhone: assetRef(phone), priority: true } }));
  p = insertNode(p, section.id, createNode("element.svg", { props: { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" onload="alert(1)"><script>alert(2)</script><rect width="64" height="64" fill="#FF0000"/><circle cx="32" cy="32" r="10" style="fill:#00f"/></svg>`, title: "Logo", colors: { "#ff0000": "color.primary" } } }));
  p = insertNode(p, section.id, createNode("element.html", { props: { code: `<div id="widget">Widget</div><script>document.getElementById("widget").textContent = "Widget ran";</script>`, mode: "inline" } }));
  p = insertNode(p, section.id, createNode("element.text", { props: { text: "Plain body text" }, style: { fontFamily: "'Space Mono', monospace" } }));
  p = updatePageMeta(p, home.id, { title: "Saffron Studio: modern Indian kitchen", description: "Seasonal plates cooked over charcoal.", head: `<meta name="home-only" content="1" />` });

  p = addPage(p, "About", "/about");
  const about = p.pages.find((x) => x.route === "/about")!;
  p = updatePageMeta(p, about.id, { title: "About us", description: "Ten years of slow cooking.", ogImage: assetRef(hero), schema: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "Saffron Studio", logo: "https://saffron.example/logo.svg" }) });

  // Blog collection + item pages
  p = {
    ...p,
    data: {
      ...p.data,
      collections: [{
        id: "posts", name: "Posts",
        fields: [{ key: "slug", label: "Slug", type: "text" }, { key: "title", label: "Title", type: "text" }, { key: "image", label: "Image", type: "image" }, { key: "date", label: "Date", type: "date" }],
        seed: [
          { id: "p1", slug: "first-post", title: 'Charcoal & "smoke"', image: assetRef(post1), date: "2026-11-01" },
          { id: "p2", slug: "second-post", title: "Monsoon menu", image: "https://picsum.photos/seed/x/800/600", date: "2026-11-03" },
        ],
      }],
    },
  };
  p = addPage(p, "Post", "/blog/:slug");
  const post = p.pages.find((x) => x.route === "/blog/:slug")!;
  p = { ...p, pages: p.pages.map((pg) => (pg.id === post.id ? { ...pg, collection: "posts" } : pg)) };
  p = updatePageMeta(p, post.id, { title: "{title}", description: "Read {title} on our blog", ogImage: "{image}", schema: `{"@context":"https://schema.org","@type":"BlogPosting","headline":"{title}","datePublished":"{date}"}` });

  p = addPage(p, "Lost", "/lost");
  const lost = p.pages.find((x) => x.route === "/lost")!;
  p = addPage(p, "Private", "/private");
  p = { ...p, pages: p.pages.map((pg) => (pg.route === "/private" ? { ...pg, meta: { ...pg.meta, noindex: true } } : pg)) };

  p = updateSite(p, {
    url: "https://saffron.example", titleTemplate: "%s | Saffron", description: "Modern Indian kitchen in Mumbai", ogImage: assetRef(hero), favicon: assetRef(logo),
    themeColor: "#C2410C", lang: "en-IN", robots: "Disallow: /private", notFound: lost.id,
    redirects: [{ from: "/old-menu", to: "/about", permanent: true }, { from: "/docs/*", to: "https://docs.saffron.example/*", permanent: false }],
    headCode: `<meta name="verify" content="abc123" />`, bodyCode: `<script>window.__bodyCode = true;</script>`,
  });
  return p;
}
