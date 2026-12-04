import {
  addComponentProp, addPage, addVariant, createComponent, createNode as n, createProject, findNode, insertNode, setBinding,
  setInstanceValue, setVariantStyle, type LanguageId, type Project,
} from "../packages/core/src/index.ts";

/** Blog starter: posts collection, Post card component (with Featured variant), list + CMS detail page. */
export function buildBlog(name = "Field Notes", lang: LanguageId = "typescript"): Project {
  let p = createProject(name, lang);
  p = addPage(p, "About", "/about");
  p = addPage(p, "Post", "/blog/:slug");
  p.pages[2]!.collection = "posts";
  p.data.collections.push({
    id: "posts", name: "Posts",
    fields: [
      { key: "title", label: "Title", type: "text", required: true }, { key: "slug", label: "Slug", type: "text", required: true },
      { key: "excerpt", label: "Excerpt", type: "longText" }, { key: "cover", label: "Cover", type: "image" }, { key: "body", label: "Body", type: "longText" },
      { key: "tag", label: "Tag", type: "text" }, { key: "date", label: "Date", type: "date" }, { key: "readTime", label: "Read time (min)", type: "number" },
    ],
    seed: [
      { id: "posts_1", title: "Designing for thumbs first", slug: "designing-for-thumbs", excerpt: "Why every layout we ship now starts at 390px wide.", cover: "https://picsum.photos/seed/thumbs/1200/800", body: "Most visitors arrive on a phone. So we sketch the phone layout first, then let it grow. The result: fewer surprises, faster pages and buttons you can actually hit.", tag: "Design", date: "2026-10-28", readTime: 4 },
      { id: "posts_2", title: "Shipping a site in an afternoon", slug: "site-in-an-afternoon", excerpt: "Blocks, a theme, one collection. Done before dinner.", cover: "https://picsum.photos/seed/afternoon/1200/800", body: "Start from a template, swap the copy, connect a collection and publish. The trick is deciding less: one font pair, one accent color, one call to action.", tag: "Guides", date: "2026-10-21", readTime: 6 },
      { id: "posts_3", title: "Motion that earns its keep", slug: "motion-that-earns", excerpt: "Animations should explain, not decorate.", cover: "https://picsum.photos/seed/motion/1200/800", body: "Use appear effects to guide the eye down the page and hover states to signal what is clickable. If an animation doesn't help someone understand, cut it.", tag: "Design", date: "2026-10-14", readTime: 5 },
      { id: "posts_4", title: "Components without the ceremony", slug: "components", excerpt: "Make it once, use it everywhere, change it in one place.", cover: "https://picsum.photos/seed/components/1200/800", body: "Turn any card into a component, expose the bits that change as props and add a variant for the featured look. Every instance updates when you edit the master.", tag: "Guides", date: "2026-10-07", readTime: 3 },
      { id: "posts_5", title: "A CMS your client can live with", slug: "cms-for-clients", excerpt: "Spreadsheet simple, still structured.", cover: "https://picsum.photos/seed/cms/1200/800", body: "Fields with types, a table to edit them and pages that build themselves from every row. Your client edits words, not layouts.", tag: "Product", date: "2026-09-30", readTime: 7 },
      { id: "posts_6", title: "Export the code, keep your options", slug: "export-the-code", excerpt: "No lock-in, ever.", cover: "https://picsum.photos/seed/export/1200/800", body: "Every project compiles to real code you can run anywhere. Start visual, finish in your editor if you want to.", tag: "Product", date: "2026-09-23", readTime: 4 },
    ],
  });
  const links = [{ label: "About", to: "/about" }];
  const nav = () => n("block.navbar", { props: { brand: name, links } });
  const foot = () => n("block.footer", { props: { brand: name, text: "Notes on design, building and shipping.", links } });
  const root = (route: string) => p.pages.find((x) => x.route === route)!.root.id;

  // ---- Post card (built on the home page, then turned into a component) ----
  const card = n("layout.card", {
    name: "Post card",
    props: { to: "/blog/:slug" },
    style: { padding: 0, gap: 0, overflow: "hidden", radius: "radius.lg", background: "color.surface", shadow: "shadow.sm" },
    children: [
      n("element.image", { id: "pc_cover", props: { src: "https://picsum.photos/seed/card/1200/800", alt: "", height: 200 } }),
      n("layout.stack", { id: "pc_body", style: { padding: "space.5", gap: "space.2" }, children: [
        n("element.badge", { id: "pc_tag", props: { text: "Tag" } }),
        n("element.heading", { id: "pc_title", props: { text: "Post title", level: "3" } }),
        n("element.text", { id: "pc_excerpt", props: { text: "A short summary of the post.", tone: "muted", size: "sm" } }),
        n("element.text", { id: "pc_date", props: { text: "2026-01-01", tone: "muted", size: "xs" } }),
      ] }),
    ],
  });
  card.effects = { hover: { y: -4, shadow: "shadow.lg" }, transition: 220 };
  const list = n("layout.collectionList", { id: "home_list", props: { collection: "posts", sortBy: "date", sortDir: "desc", limit: 6, emptyText: "No posts yet." }, style: { columns: 3, gap: "space.5" }, children: [card] });
  list.responsive = { tablet: { columns: 2 }, phone: { columns: 1 } };
  const pick = n("layout.collectionList", { id: "pick_list", props: { collection: "posts", filterField: "tag", filterOp: "is", filterValue: "Design", limit: 1 }, style: { columns: 1 } });

  for (const x of [
    nav(),
    n("block.hero", { props: { eyebrow: name, title: "Stories about building things people love", subtitle: "Short, practical notes on design, motion and shipping fast.", ctaLabel: "", align: "center" } }),
    n("layout.section", { props: { anchor: "posts" }, children: [n("layout.container", { children: [
      n("element.heading", { props: { text: "Latest posts", level: "2" }, style: { marginBottom: "space.5" } }),
      list,
    ] })] }),
    n("layout.section", { style: { paddingY: "space.6", paddingX: "space.5" }, children: [n("layout.container", { children: [
      n("element.heading", { props: { text: "Editor's pick", level: "2" }, style: { marginBottom: "space.5" } }),
      pick,
    ] })] }),
    foot(),
  ]) p = insertNode(p, root("/"), x);

  // Card -> component with props + Featured variant
  const made = createComponent(p, card.id, "Post card");
  p = made.project;
  const cid = made.componentId;
  const props: [string, string, "text" | "image" | "link", string][] = [
    ["pc_title", "text", "text", "Title"], ["pc_excerpt", "text", "text", "Excerpt"], ["pc_cover", "src", "image", "Cover"],
    ["pc_tag", "text", "text", "Tag"], ["pc_date", "text", "text", "Date"], [card.id, "to", "link", "Link"],
  ];
  for (const [nodeId, path, type, label] of props) p = addComponentProp(p, cid, { nodeId, kind: "prop", path }, label, type).project;
  p = addComponentProp(p, cid, { nodeId: "pc_tag", kind: "visible", path: "" }, "Show tag", "boolean").project;
  const fv = addVariant(p, cid, "Featured");
  p = fv.project;
  p = setVariantStyle(p, cid, fv.variantId, card.id, { direction: "row", background: "color.primary", color: "color.onPrimary" });
  p = setVariantStyle(p, cid, fv.variantId, "pc_cover", { width: "50%", height: 360 });
  p = setVariantStyle(p, cid, fv.variantId, "pc_body", { padding: "space.7", justify: "center", width: "50%" });
  p = setVariantStyle(p, cid, fv.variantId, "pc_title", { fontSize: 34, color: "color.onPrimary" });
  for (const id of ["pc_excerpt", "pc_date"]) p = setVariantStyle(p, cid, fv.variantId, id, { color: "color.onPrimary" });
  const bindAll = (instId: string) => { for (const k of ["title", "excerpt", "cover", "tag", "date"]) p = setBinding(p, instId, `values.${k}`, `item.${k}`); };
  bindAll(made.instanceId);
  // Editor's pick uses the Featured variant
  const pickInst = n("component.instance", { props: { component: cid, variant: fv.variantId, values: {} } });
  p = insertNode(p, "pick_list", pickInst);
  bindAll(pickInst.id);
  p = setInstanceValue(p, pickInst.id, "showTag", false);
  if (!findNode(p, pickInst.id)) throw new Error("pick instance missing");

  // ---- Post page (one per post) ----
  for (const x of [
    nav(),
    n("layout.section", { children: [n("layout.container", { style: { maxWidth: 760, gap: "space.4" }, children: [
      n("element.link", { props: { label: "← All posts", to: "/" } }),
      n("element.badge", { bind: { text: "item.tag" } }),
      n("element.heading", { props: { level: "1" }, bind: { text: "item.title" } }),
      n("element.text", { props: { tone: "muted", size: "sm" }, bind: { text: "item.date" } }),
      n("element.image", { props: { height: 420, alt: "" }, bind: { src: "item.cover" } }),
      n("element.text", { props: { size: "lg" }, bind: { text: "item.body" } }),
    ] })] }),
    n("layout.section", { style: { paddingY: "space.6", paddingX: "space.5" }, children: [n("layout.container", { children: [
      n("element.heading", { props: { text: "Keep reading", level: "2" }, style: { marginBottom: "space.5" } }),
      (() => {
        const more = n("layout.collectionList", { props: { collection: "posts", sortBy: "date", sortDir: "desc", limit: 3 }, style: { columns: 3, gap: "space.5" } });
        more.responsive = { phone: { columns: 1 } };
        return more;
      })(),
    ] })] }),
    foot(),
  ]) p = insertNode(p, root("/blog/:slug"), x);
  const moreList = [...p.pages[2]!.root.children![2]!.children![0]!.children!][1]!;
  const moreInst = n("component.instance", { props: { component: cid, variant: "", values: {} } });
  p = insertNode(p, moreList.id, moreInst);
  bindAll(moreInst.id);

  // ---- About ----
  for (const x of [nav(), n("layout.section", { children: [n("layout.container", { style: { maxWidth: 760, gap: "space.4" }, children: [
    n("element.heading", { props: { text: "About", level: "1" } }),
    n("element.text", { props: { text: `${name} is a small publication about building websites and apps people enjoy using.`, size: "lg" } }),
  ] })] }), foot()]) p = insertNode(p, root("/about"), x);
  return p;
}
