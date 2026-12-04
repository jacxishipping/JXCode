import {
  addAction, addBreakpoint, addCollection, addComponentEvent, addField, addLocale, addPage, addRecord, addVariant, createComponent, createNode, createProject,
  fontStack, insertNode, setBreakpointStyle, setInstanceEvent, setTranslation, setVariantStyle, updateField, updatePageMeta, updateSite, type Project,
} from "../../packages/core/src/index.ts";

/** v0.8b fixture: custom breakpoints, every new style, component states + events, new CMS fields with drafts, two extra languages. */
export function atlasProject(): Project {
  let p = createProject("Atlas Studio");
  p = updateSite(p, { url: "https://atlas.example", lang: "en" });
  const laptop = addBreakpoint(p, { name: "Laptop", width: 1279, kind: "max" }); p = laptop.project;
  const wide = addBreakpoint(p, { name: "Wide", width: 1440, kind: "min" }); p = wide.project;
  p = { ...p, logic: { ...p.logic, state: [...p.logic.state, { key: "agree", type: "boolean", initial: false }] } };

  const home = p.pages[0]!;
  const section = createNode("layout.section", { id: "sec", style: { padding: 48, shadows: [{ x: 0, y: 12, blur: 32, spread: -8, color: "rgba(0,0,0,.25)" }, { x: 0, y: 1, blur: 0, spread: 1, color: "color.border", inset: true }], mask: "fade-bottom" } });
  p = insertNode(p, home.root.id, section);
  p = insertNode(p, "sec", createNode("element.heading", { id: "hero_h", props: { text: "Design without limits", level: "1" }, style: { fontFamily: fontStack("Inter"), fontAxes: { wght: 650, opsz: 32 }, fontSize: "fluid(32,64)" } }));
  p = setBreakpointStyle(p, "sec", laptop.id, { padding: 32 });
  p = setBreakpointStyle(p, "sec", wide.id, { maxWidth: 1600 });
  p = setBreakpointStyle(p, "hero_h", "phone", { hidden: true });
  const grid = createNode("layout.grid", { id: "areas", style: { gridAreas: "hero hero side / a b side", gap: 16 } });
  p = insertNode(p, "sec", grid);
  for (const [id, area] of [["g_hero", "hero"], ["g_side", "side"], ["g_a", "a"], ["g_b", "b"]] as const) p = insertNode(p, "areas", createNode("element.text", { id, props: { text: area }, style: { gridArea: area } }));
  const join = createNode("element.button", { id: "join", props: { label: "Join the beta" }, effects: { focus: { shadow: "0 0 0 3px #0A84FF" }, disabled: { opacity: 0.4 } } });
  p = insertNode(p, "sec", { ...join, disabledIf: [{ source: "state.agree", op: "isFalse" }] });
  p = insertNode(p, "sec", createNode("element.link", { id: "nav_about", props: { label: "About", to: "/about" }, effects: { current: { color: "color.primary" } } }));
  p = insertNode(p, "sec", createNode("element.gallery", { id: "gal" }));
  p = insertNode(p, "sec", createNode("element.localeSwitcher", { id: "langs", props: { variant: "inline", codes: true } }));
  p = addPage(p, "About", "/about");

  // Component: a nav item with states, a container size and a "select" event fired from inside.
  p = insertNode(p, home.root.id, createNode("layout.stack", { id: "pill", style: { padding: 12, radius: 12 }, children: [createNode("element.text", { id: "pill_t", props: { text: "Pricing" } }), createNode("element.button", { id: "pill_b", props: { label: "Pick" } })] }));
  const made = createComponent(p, "pill", "Nav item"); p = made.project;
  const cid = made.componentId;
  const ev = addComponentEvent(p, cid, "Select"); p = ev.project;
  const fire = addAction(p, "Fire select", [{ kind: "emitEvent", event: ev.key }]); p = fire.project;
  const masterBtn = p.components!.find((c) => c.id === cid)!.root.children!.find((c) => c.type === "element.button")!;
  p = { ...p, components: p.components!.map((c) => (c.id !== cid ? c : { ...c, root: { ...c.root, children: c.root.children!.map((n) => (n.id === masterBtn.id ? { ...n, props: { ...n.props, onClick: fire.id } } : n)) } })) };
  const active = addVariant(p, cid, "", "active"); p = active.project;
  const disabled = addVariant(p, cid, "", "disabled"); p = disabled.project;
  const narrow = addVariant(p, cid, "", "container", { maxWidth: 300 }); p = narrow.project;
  const def = p.components!.find((c) => c.id === cid)!;
  p = setVariantStyle(p, cid, active.variantId, def.root.id, { background: "color.primary" });
  p = setVariantStyle(p, cid, disabled.variantId, def.root.id, { opacity: 0.5 });
  p = setVariantStyle(p, cid, narrow.variantId, def.root.children![0]!.id, { hidden: true });
  const goHome = addAction(p, "Go home", [{ kind: "navigate", to: "/" }]); p = goHome.project;
  p = setInstanceEvent(p, made.instanceId, ev.key, goHome.id);
  p = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: { ...pg.root, children: pg.root.children!.map((n) => (n.id === made.instanceId ? { ...n, props: { ...n.props, active: true } } : n)) } })) };

  // CMS: authors, tags, posts with every new field type, plus a draft and a scheduled post.
  const authors = addCollection(p, "Authors"); p = authors.project;
  const aName = addField(p, authors.id, "Name", "text"); p = aName.project;
  const aColor = addField(p, authors.id, "Color", "color"); p = aColor.project;
  p = { ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === authors.id ? { ...c, seed: [{ id: "au1", [aName.key]: "Mira Shah", [aColor.key]: "#C2410C" }] } : c)) } };
  const tags = addCollection(p, "Tags"); p = tags.project;
  const tName = addField(p, tags.id, "Name", "text"); p = tName.project;
  p = { ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === tags.id ? { ...c, seed: [{ id: "t1", [tName.key]: "Design" }, { id: "t2", [tName.key]: "Code" }] } : c)) } };
  const posts = addCollection(p, "Posts"); p = posts.project;
  const f = (label: string, type: Parameters<typeof addField>[3]) => { const r = addField(p, posts.id, label, type); p = r.project; return r.key; };
  const title = f("Title", "text"), slug = f("Slug", "slug"), body = f("Body", "richText"), photos = f("Photos", "gallery"), file = f("Brochure", "file"),
    kind = f("Kind", "option"), author = f("Author", "reference"), tagKey = f("Tags", "multiReference");
  p = updateField(p, posts.id, slug, { from: title });
  p = updateField(p, posts.id, kind, { options: ["News", "Story"] });
  p = updateField(p, posts.id, author, { collection: authors.id });
  p = updateField(p, posts.id, tagKey, { collection: tags.id });
  p = updateField(p, posts.id, title, { localized: true });
  const rows = [
    { id: "p1", [title]: "Hello, Wörld!", [`${title}@fr`]: "Bonjour le monde", [body]: "## Hi\n\nSome **bold** text.", [photos]: ["https://picsum.photos/seed/a/600/400", "https://picsum.photos/seed/b/600/400"], [file]: "https://atlas.example/brochure.pdf", [kind]: "News", [author]: "au1", [tagKey]: ["t1", "t2"] },
    { id: "p2", [title]: "Secret draft", [slug]: "secret-draft", _status: "draft", [kind]: "Story", [author]: "au1", [tagKey]: [] },
    { id: "p3", [title]: "Coming soon", [slug]: "coming-soon", _publishAt: "2999-01-01T09:00:00Z", [kind]: "News", [author]: "au1", [tagKey]: ["t2"] },
  ];
  p = { ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === posts.id ? { ...c, seed: rows } : c)) } };
  p = addPage(p, "Post", "/blog/:slug");
  const post = p.pages.find((x) => x.route === "/blog/:slug")!;
  p = { ...p, pages: p.pages.map((pg) => (pg.id === post.id ? { ...pg, collection: posts.id } : pg)) };
  p = insertNode(p, post.root.id, createNode("element.heading", { id: "post_h", bind: { text: `item.${title}` } }));
  p = insertNode(p, post.root.id, createNode("element.text", { id: "post_by", bind: { text: `item.${author}.${aName.key}` } }));
  p = insertNode(p, post.root.id, createNode("element.gallery", { id: "post_gal", bind: { images: `item.${photos}` } }));
  p = insertNode(p, post.root.id, createNode("element.richText", { id: "post_body", bind: { source: `item.${body}` } }));
  p = insertNode(p, home.root.id, createNode("layout.collectionList", { id: "list", props: { collection: posts.id }, children: [createNode("element.text", { id: "list_t", bind: { text: `item.${title}` } })] }));
  p = updatePageMeta(p, home.id, { title: "Atlas: design studio", description: "We design products." });
  void addRecord;

  // Languages: French + Arabic (right-to-left).
  p = addLocale(addLocale(p, "fr"), "ar");
  p = setTranslation(p, "fr", "hero_h.text", "Le design sans limites");
  p = setTranslation(p, "fr", "join.label", "Rejoindre la bêta");
  p = setTranslation(p, "fr", `page.${home.id}.title`, "Atlas : studio de design");
  p = setTranslation(p, "ar", "hero_h.text", "تصميم بلا حدود");
  return p;
}
