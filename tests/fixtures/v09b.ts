import {
  addAction, addCodeComponent, addStartingItem, setFluidScale, addStateVar, addTrigger, addVarField, createNode, createProject, htmlTreeToNodes, insertNode, setBinding, setListItemKind, setNodeRules,
  setObjectStart, setStyleBind, updateSite, updateStartingItem, updateStateVar, type HtmlTree, type Project, type Step,
} from "../../packages/core/src/index.ts";

/** v0.9b fixture "Parity": HTML + SVG layers, layer CSS rules, a site stylesheet, list + object variables, repeaters, list steps and code components. */
export function parityProject(): Project {
  let p = createProject("Parity");
  p = updateSite(p, { url: "https://parity.example", lang: "en", css: ".site-note { color: rgb(0, 128, 0); }\n@keyframes nudge { 50% { translate: 0 -2px; } }" });
  const root = p.pages[0]!.root.id;
  const mk = (type: string, props: Record<string, unknown>, children?: any[]) => createNode(type, { props, children });

  // ---------- HTML + SVG pasted as layers ----------
  const tree: (HtmlTree | string)[] = [
    { tag: "style", attrs: {}, children: [".hero h1 { letter-spacing: 2px; }"] },
    { tag: "section", attrs: { class: "hero", id: "top", "data-kind": "promo" }, children: [
      { tag: "h1", attrs: {}, children: ["Hello {world}"] },
      { tag: "p", attrs: { class: "site-note" }, children: ["Mixed ", { tag: "b", attrs: {}, children: ["bold"] }, " text"] },
      { tag: "details", attrs: { open: "" }, children: [{ tag: "summary", attrs: {}, children: ["More"] }, "Inside details"] },
      { tag: "button", attrs: { type: "button", onclick: "steal()" }, children: ["Plain"] },
    ] },
    { tag: "model-viewer", attrs: { src: "a.glb", "camera-controls": "" }, children: [] },
    { tag: "table", attrs: {}, children: [{ tag: "tbody", attrs: {}, children: [{ tag: "tr", attrs: {}, children: [{ tag: "td", attrs: { colspan: "2" }, children: ["Wide cell"] }] }] }] },
    { tag: "svg", attrs: { viewBox: "0 0 10 10", width: "40", id: "logo" }, children: [{ tag: "circle", attrs: { cx: "5", cy: "5", r: "4", fill: "rgb(255, 0, 0)", "stroke-width": "1" }, children: [] }] },
    { tag: "input", attrs: { value: "prefilled", "aria-label": "Prefilled" }, children: [] },
    { tag: "div", attrs: { style: "--accent: rgb(0, 0, 255); color: var(--accent)", id: "vars" }, children: ["Custom property"] },
  ];
  for (const n of htmlTreeToNodes(tree, mk).nodes) p = insertNode(p, root, n);

  // ---------- CSS rules on a list ----------
  const ul = mk("html.element", { tag: "ul", attrs: { id: "rules" }, text: "" }, [mk("html.element", { tag: "li", attrs: {}, text: "One" }), mk("html.element", { tag: "li", attrs: {}, text: "Two" })]);
  p = insertNode(p, root, ul);
  p = setNodeRules(p, ul.id, [
    { id: "r1", selector: "& > li", css: "letter-spacing: 3px" },
    { id: "r2", selector: "&::before", css: 'content: "★"' },
    { id: "r3", selector: "&", at: "@media (max-width: 599px)", css: "background-color: rgb(255, 0, 0)" },
  ]);

  // ---------- Variables ----------
  let v = addStateVar(p, "Todos", "list"); p = v.project;
  p = addVarField(p, "todos", "Title", "string").project;
  p = addVarField(p, "todos", "Done", "boolean").project;
  p = addStartingItem(p, "todos"); p = updateStartingItem(p, "todos", 0, "Buy milk", "title");
  p = addStartingItem(p, "todos"); p = updateStartingItem(p, "todos", 1, "Ship Wren", "title"); p = updateStartingItem(p, "todos", 1, true, "done");
  v = addStateVar(p, "Tags", "list"); p = v.project;
  p = setListItemKind(p, "tags", "string");
  p = addStartingItem(p, "tags"); p = updateStartingItem(p, "tags", 0, "react");
  v = addStateVar(p, "Profile", "object"); p = v.project;
  p = addVarField(p, "profile", "Name", "string").project;
  p = setObjectStart(p, "profile", "name", "Ada");
  v = addStateVar(p, "Count", "number"); p = v.project;
  p = updateStateVar(p, "count", { persist: "local" });

  // ---------- Actions ----------
  const act = (name: string, steps: Step[]) => { const a = addAction(p, name); p = { ...a.project, logic: { ...a.project.logic, actions: a.project.logic.actions.map((x) => (x.id === a.id ? { ...x, steps } : x)) } }; return a.id; };
  const remove = act("Remove todo", [{ kind: "removeItem", key: "todos", index: "index" }]);
  const toggle = act("Toggle todo", [{ kind: "updateItem", key: "todos", index: "index", field: "done", value: "!item.done" }]);
  const addTodo = act("Add todo", [{ kind: "addItem", key: "todos", fields: [{ key: "title", value: "concat('Task ', len(todos) + 1)" }, { key: "done", value: "false" }], at: "end" }, { kind: "setField", key: "profile", field: "name", value: "'Grace'" }]);
  const addTag = act("Add tag", [{ kind: "addItem", key: "tags", value: "concat('tag', len(tags) + 1)", at: "start" }, { kind: "showToast", message: "Tags: {join(tags, '/')}" }]);
  const bump = act("Bump", [{ kind: "increment", key: "count", by: 1 }]);
  const bumpTwice = act("Bump twice", [{ kind: "runAction", action: bump }, { kind: "runAction", action: bump }]);
  const focus = act("Focus field", [{ kind: "element", target: "field", op: "focus" }]);
  const say = act("Say count", [{ kind: "showToast", message: "Count is {count}" }]);

  // ---------- Repeaters ----------
  const rep = createNode("layout.repeat", { id: "todo_list", children: [
    createNode("element.text", { id: "todo_title", props: { text: "" }, bind: { text: "item.title" } }),
    createNode("element.text", { id: "todo_n", props: { text: "" }, bind: { text: "index" } }),
    createNode("html.element", { id: "todo_toggle", props: { tag: "button", attrs: { type: "button", class: "toggle" }, text: "", onClick: toggle }, bind: { text: "item.done" } }),
    createNode("element.button", { id: "todo_remove", props: { label: "Remove", onClick: remove } }),
  ] });
  p = insertNode(p, root, rep);
  p = setBinding(p, "todo_list", "source", "state.todos");
  p = insertNode(p, root, createNode("element.button", { id: "add_todo", props: { label: "Add todo", onClick: addTodo } }));
  p = insertNode(p, root, createNode("element.text", { id: "who", props: { text: "" }, bind: { text: "state.profile.name" } }));
  const tags = createNode("layout.repeat", { id: "tag_list", props: { limit: 3, emptyText: "No tags" }, children: [createNode("element.badge", { id: "tag", props: { text: "" }, bind: { text: "item" } })] });
  p = insertNode(p, root, tags);
  p = setBinding(p, "tag_list", "source", "state.tags");
  p = insertNode(p, root, createNode("element.button", { id: "add_tag", props: { label: "Add tag", onClick: addTag } }));

  // ---------- Formulas, reusable logic, layer control, change trigger, remembered count ----------
  p = setStyleBind(p, "todo_title", { textDecoration: "item.done ? 'line-through' : 'none'", opacity: "item.done ? 0.45 : 1" });
  p = insertNode(p, root, createNode("element.text", { id: "count_text", props: { text: "" }, bind: { text: "=concat('Count: ', count)" } }));
  p = insertNode(p, root, createNode("element.input", { id: "field", props: { name: "q", label: "Search", placeholder: "Search" } }));
  p = insertNode(p, root, createNode("element.button", { id: "bump2", props: { label: "Bump twice", onClick: bumpTwice } }));
  p = insertNode(p, root, createNode("element.button", { id: "focus_btn", props: { label: "Focus", onClick: focus } }));
  p = addTrigger(p, p.pages[0]!.id, { kind: "change", watch: "count", action: say }).project;

  // ---------- Fluid sizes, any CSS unit, CSS math, fluid spacing + type scale ----------
  p = setFluidScale(p, { space: 0.6, type: 0.65 });
  p = insertNode(p, root, createNode("layout.stack", { id: "fluid_box", style: { padding: "fluid(10,40)", width: "50vw", height: "calc(100px + 10vh)", maxWidth: "min(100%, 900px)" } }));
  p = insertNode(p, root, createNode("layout.stack", { id: "token_box", style: { paddingY: "space.10" } }));
  p = insertNode(p, root, createNode("layout.stack", { id: "screen_box", style: { minHeight: "screen" } }));

  // ---------- Code components: the starter counter + a Greeting bound to a variable ----------
  let cc = addCodeComponent(p, "Counter"); p = cc.project;
  p = insertNode(p, root, createNode("code.component", { id: "counter", props: { component: cc.id, values: { label: "Taps" } } }));
  const greet = `export default function Greeting({ name = "you", shout = false }) {
  const text = "Hello, " + name;
  return <p className="greet">{shout ? text.toUpperCase() : text}</p>;
}
`;
  cc = addCodeComponent(p, "Greeting", greet, [{ key: "name", type: "string", default: "you" }, { key: "shout", type: "boolean", default: false }]); p = cc.project;
  p = insertNode(p, root, createNode("code.component", { id: "greeting", props: { component: cc.id, values: { shout: true } }, bind: { "values.name": "state.profile.name" } }));
  return p;
}
