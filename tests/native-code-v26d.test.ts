// v2.6d: SwiftUI + Compose draw imported code components that don't react to taps as native layers.
import test from "node:test";
import assert from "node:assert/strict";
import { createNode, type Project, type Node } from "../packages/core/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { drawCodeComponent, planStaticCode, serialize, withNativeCode } from "../packages/core/src/code-static.ts";
import { nativeCodeProject } from "./fixtures/native-code.ts";

const MENU = `import { createContext, useContext, useMemo, useState, forwardRef, Component } from "react";
import clsx from "clsx";
import styles from "./Menu.module.css";
import "./menu.css";
import data from "./items.json";

type Item = { name: string; price: number; hot?: boolean };
const Currency = createContext<string>("$");
function Price({ value }: { value: number }) {
  const c = useContext(Currency);
  return <b className="price">{c}{value.toFixed(2)}</b>;
}
const Row = forwardRef<HTMLLIElement, { item: Item }>(({ item }, ref) => (
  <li ref={ref} className={clsx("row", { hot: item.hot })} style={{ paddingTop: 4, opacity: 0.9 }}>
    {item.name} <Price value={item.price} />
  </li>
));
class Footer extends Component<{ note: string }> {
  render() { return <small>{this.props.note}</small>; }
}
export default function Menu({ title = "Menu", currency = "₹" }) {
  const [open] = useState(true);
  const items: Item[] = useMemo(() => data.items, []);
  return (
    <Currency.Provider value={currency}>
      <section className={styles.wrap} aria-label="menu">
        <h2>{title}</h2>
        {open && <ul>{items.map((it) => <Row key={it.name} item={it} />)}</ul>}
        {items.length === 0 ? <p>Nothing yet</p> : null}
        <Footer note="Prices include tax" />
        <a href="/order">Order</a>
      </section>
    </Currency.Provider>
  );
}
`;

function project(): Project {
  const p = nativeCodeProject();
  p.codeFiles = { ...p.codeFiles, "src/Menu.tsx": MENU, "src/Menu.module.css": ".wrap { padding: 16px; }", "src/menu.css": ".row { color: #333; }", "src/items.json": JSON.stringify({ items: [{ name: "Latte", price: 3.5, hot: true }, { name: "Cold brew", price: 4 }] }) };
  p.codeComponents = [...p.codeComponents!, { id: "cc-menu", name: "Menu", source: "", props: [{ key: "title", type: "string", default: "Menu" }, { key: "currency", type: "string", default: "₹" }], module: "src/Menu.tsx", exportName: "default" }];
  p.pages[0]!.root.children!.push(createNode("code.component", { props: { component: "cc-menu", values: { title: "Drinks" } } }));
  return p;
}

test("plan: static components draw, tap/timer/npm ones keep the web view with a reason", () => {
  const plan = planStaticCode(project());
  assert.ok(plan.draw.has("cc-menu"));
  assert.ok(!plan.draw.has("cc-counter") && !plan.draw.has("cc-clock") && !plan.draw.has("cc-chart"));
  const why = Object.fromEntries(plan.web.map((w) => [w.name, w.why]));
  assert.match(why.Counter!, /taps \(onClick\)/);
  assert.match(why.Clock!, /window|useEffect|setInterval/);
  assert.match(why.Chart!, /recharts/);
});

test("drawing runs hooks, context, forwardRef, class components, clsx, CSS modules, JSON", () => {
  const p = project();
  const tree = drawCodeComponent(p, p.codeComponents!.find((c) => c.id === "cc-menu")!, { title: "Drinks" });
  assert.notEqual(typeof tree, "string", String(tree));
  const html = serialize(tree as never);
  assert.match(html, /<section class="m_Menu_wrap" aria-label="menu">/);
  assert.match(html, /<h2>Drinks<\/h2>/);
  assert.match(html, /<li class="row hot" style="padding-top: 4px; opacity: 0.9">Latte <b class="price">₹3.50<\/b><\/li>/);
  assert.match(html, /Cold brew/);
  assert.doesNotMatch(html, /Nothing yet/);
  assert.match(html, /<small>Prices include tax<\/small>/);
  assert.match(html, /<a href="\/order">Order<\/a>/);
});

test("withNativeCode swaps only the drawable layer and keeps its look", () => {
  const p = project();
  const notes: string[] = [];
  const out = withNativeCode(p, (n, w) => notes.push(`${n}: ${w}`));
  const kids = out.pages[0]!.root.children as Node[];
  assert.deepEqual(kids.map((k) => k.type), ["code.component", "code.component", "code.component", "html.element"]);
  assert.equal(kids[3]!.props.tag, "div");
  assert.equal((kids[3]!.props.attrs as Record<string, string>)["data-code"], "Menu");
  assert.ok(JSON.stringify(kids[3]).includes("Drinks"));
  assert.equal(notes.length, 3);
  // Wren-written source (not imported) draws too.
  const q = project();
  q.codeComponents!.push({ id: "cc-hello", name: "Hello", source: `export default function Hello({ who = "you" }) { return <p className="hi">Hello {who}</p>; }`, props: [{ key: "who", type: "string", default: "you" }] });
  q.pages[0]!.root.children = [createNode("code.component", { props: { component: "cc-hello", values: { who: "Asha" } } })];
  const k = withNativeCode(q).pages[0]!.root.children![0]!;
  assert.equal(k.type, "html.element");
  assert.ok(JSON.stringify(k).includes("Asha"));
});

test("SwiftUI + Compose: Menu drawn ahead of time, Counter runs in the engine, the rest web views with reasons", () => {
  const p = project();
  const sw = compileSwiftUI(p, undefined, { apiUrl: "https://cafe.example.com" });
  const swAll = Object.values(sw.files).join("\n");
  assert.match(swAll, /Drinks/);
  assert.match(swAll, /Cold brew/);
  assert.match(swAll, /WCodeComponent\(name: "Counter", props: "\{\\"label\\":\\"Cups\\"\}"\)/);
  assert.equal((swAll.match(/__wren_code=/g) ?? []).length, 2);
  assert.ok(!sw.notes.some((n) => /Code component Counter/.test(n.what)), JSON.stringify(sw.notes));
  assert.ok(sw.notes.some((n) => /Code component Chart uses recharts/.test(n.what)));
  const kt = compileCompose(p, undefined, { apiUrl: "https://cafe.example.com" });
  const ktAll = Object.values(kt.files).join("\n");
  assert.match(ktAll, /Drinks/);
  assert.match(ktAll, /Latte/);
  assert.match(ktAll, /WCodeComponent\(name = "Counter"/);
  assert.equal((ktAll.match(/__wren_code=/g) ?? []).length, 2);
});

test("a component that throws keeps the web view and says so", () => {
  const p = project();
  p.codeComponents!.push({ id: "cc-bad", name: "Bad", source: `export default function Bad() { const x = null; return <p>{x.y}</p>; }`, props: [] });
  p.pages[0]!.root.children = [createNode("code.component", { props: { component: "cc-bad", values: {} } })];
  const notes: string[] = [];
  const out = withNativeCode(p, (n, w) => notes.push(`${n}: ${w}`));
  assert.equal(out.pages[0]!.root.children![0]!.type, "code.component");
  assert.match(notes.join("\n"), /Bad: couldn't be drawn ahead of time/);
});
