import { coreRegistry, createNode, createProject } from "../../packages/core/src/index.ts";
import type { Node, Project } from "../../packages/core/src/types.ts";
export function sink(): Project {
  const p = createProject("Kitchen Sink", "react-native" as never) as Project;
  const kids: Node[] = [];
  for (const d of coreRegistry.all()) {
    if (d.hidden || ["block.signIn","block.account","block.resetPassword","element.userMenu","block.buyBox","block.productGrid","block.cart","code.component"].includes(d.type) || d.type.startsWith("component.") || d.type === "layout.collectionList" || d.type === "layout.repeat") continue;
    const n = createNode(d.type);
    if (d.acceptsChildren) n.children = [createNode("element.text", { props: { text: `inside ${d.type}`, size: "md" } }), createNode("element.button", { props: { label: "Tap", variant: "primary", size: "md", onClick: "act1" } })];
    kids.push(n);
  }
  p.data.collections.push({ id: "posts", name: "Posts", fields: [{ key: "title", label: "Title", type: "text", required: true }, { key: "slug", label: "Slug", type: "slug" }, { key: "body", label: "Body", type: "richText" }], seed: [{ id: "r1", title: "Hello", slug: "hello", body: "# Hi\n\nSome **bold** text" }, { id: "r2", title: "World", slug: "world", body: "<p>Para</p>" }] } as never);
  const list = createNode("layout.collectionList", { props: { collection: "posts", limit: 0 }, style: { columns: 2, gap: 16 }, children: [createNode("layout.card", { props: { to: "/blog/:slug" }, children: [createNode("element.heading", { props: { text: "x", level: "3" }, bind: { text: "item.title" } })] })] });
  const rep = createNode("layout.repeat", { bind: { source: "state.todos" }, children: [createNode("element.text", { props: { text: "" }, bind: { text: "item.label" } }), createNode("element.button", { props: { label: "Remove", onClick: "act1" } })] });
  p.logic.state.push({ key: "count", type: "number", initial: 0, persist: "local" }, { key: "todos", type: "list", initial: [{ label: "One" }], item: "object", fields: [{ key: "label", label: "Label", type: "string" }] } as never);
  p.logic.actions.push({ id: "act1", name: "Do things", steps: [{ kind: "increment", key: "count" }, { kind: "showToast", message: "Count {count}" }, { kind: "openUrl", url: "https://wren.app", newTab: true }, { kind: "copyText", text: "hi" }, { kind: "if", rules: [{ source: "state.count", op: "gt", value: "3" }], then: [{ kind: "navigate", to: "/about" }], else: [{ kind: "showToast", message: "small" }] }, { kind: "scrollTo", target: "top" }, { kind: "track", event: "tap" }] } as never);
  const counter = createNode("element.text", { props: { text: "" }, bind: { text: "=concat('Count: ', count)" }, visibleIf: [{ source: "state.count", op: "gt", value: "-1" }], responsive: { phone: { fontSize: 14, hidden: false }, tablet: { fontSize: "clamp(16px, 4vw, 30px)" } }, style: { fontSize: "font.xl", color: "color.primary", padding: "space.4", lineHeight: 1.4 } });
  const row = createNode("layout.stack", { style: { direction: "row", gap: 12, align: "center", background: "color.surface", radius: "radius.lg", shadow: "shadow.md", width: "50vw" }, responsive: { phone: { direction: "column" } }, children: [createNode("element.text", { props: { text: "fill" }, style: { width: "fill" } }), createNode("element.image", { props: { src: "https://picsum.photos/400" }, style: { width: 120, height: 80 } })] });
  p.pages[0]!.root.children = [counter, row, list, rep, ...kids];
  p.pages[0]!.triggers = [{ id: "t1", kind: "load", action: "act1" }];
  p.pages.push({ id: "pg2", name: "About", route: "/about", root: createNode("layout.stack", { children: [createNode("element.heading", { props: { text: "About", level: "1" } })] }) } as never);
  p.pages.push({ id: "pg3", name: "Post", route: "/blog/:slug", collection: "posts", root: createNode("layout.stack", { children: [createNode("element.heading", { props: { text: "" }, bind: { text: "item.title" } }), createNode("element.richText", { props: { source: "" }, bind: { source: "item.body" } })] }) } as never);
  p.pages.push({ id: "pg4", name: "Blog", route: "/blog", root: createNode("layout.stack", {}) } as never);
  return p;
}
