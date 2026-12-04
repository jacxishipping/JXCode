// v2.6e: interactive imported code runs in the phone's JS engine (JavaScriptCore / QuickJS) and hands back native parts.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createNode, type Project } from "../packages/core/src/index.ts";
import { codeEngine } from "../packages/core/src/code-engine.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { nativeCodeProject } from "./fixtures/native-code.ts";

const TICKER = `import { useEffect, useState } from "react";
export default function Ticker({ every = 1000 }) {
  const [n, setN] = useState(0);
  const [joke, setJoke] = useState("loading");
  useEffect(() => { const id = setInterval(() => setN((x) => x + 1), every); return () => clearInterval(id); }, [every]);
  useEffect(() => { fetch("/api/joke").then((r) => r.json()).then((j) => setJoke(j.text)).catch(() => setJoke("offline")); }, []);
  return <div className="card"><p>Ticks: {n}</p><p>{joke}</p></div>;
}
`;
const TODO = `import { useReducer, useRef, createContext, useContext } from "react";
const Theme = createContext("light");
function reducer(s, a) { return a.type === "add" ? [...s, a.text] : s.filter((_, i) => i !== a.i); }
function Item({ text, onDone }) { const t = useContext(Theme); return <li className={t}>{text} <button type="button" onClick={onDone}>x</button></li>; }
export default function Todo() {
  const [items, dispatch] = useReducer(reducer, ["Milk"]);
  const input = useRef(null);
  let draft = "";
  return (
    <Theme.Provider value="dark">
      <form onSubmit={(e) => { e.preventDefault(); if (input.current && input.current.$v) dispatch({ type: "add", text: input.current.$v }); }}>
        <input ref={input} placeholder="New" onChange={(e) => { input.current.$v = e.target.value; }} />
        <button>Add</button>
      </form>
      <ul>{items.map((t, i) => <Item key={t} text={t} onDone={() => dispatch({ type: "del", i })} />)}</ul>
      <a href="/about">About</a>
    </Theme.Provider>
  );
}
`;

function project(): Project {
  const p = nativeCodeProject();
  p.codeComponents = [...p.codeComponents!, { id: "cc-tick", name: "Ticker", source: TICKER, props: [{ key: "every", type: "number", default: 1000 }] }, { id: "cc-todo", name: "Todo", source: TODO, props: [] }];
  p.pages[0]!.root.children!.push(createNode("code.component", { props: { component: "cc-tick", values: { every: 500 } } }), createNode("code.component", { props: { component: "cc-todo", values: {} } }));
  return p;
}

/** A fake phone: timers you run by hand, a fetch that answers, navigation that's recorded. */
function phone(js: string) {
  const timers: { ms: number; done: () => void }[] = [], went: string[] = [], changed: number[] = [], logs: string[] = [];
  const host = {
    timer: (ms: number, done: () => void) => { timers.push({ ms, done }); },
    fetch: (method: string, url: string, _h: string, _b: string | null, done: (s: number, t: string) => void) => { queueMicrotask(() => done(url.endsWith("/api/joke") ? 200 : 404, JSON.stringify({ text: `${method} ${url}` }))); },
    go: (r: string) => went.push(r), openUrl: (u: string) => went.push(u), log: (m: string) => logs.push(m), codeChanged: (id: number) => changed.push(id),
  };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(js, ctx);
  const W = (ctx as { WrenCode: { mount(n: string, p: string): number; tree(id: number): string; event(id: number, fn: number, p: string): void; unmount(id: number): void } }).WrenCode;
  const tick = async () => { const due = timers.splice(0); due.forEach((t) => t.done()); await new Promise((r) => setTimeout(r, 5)); };
  return { W, timers, went, changed, logs, tick, tree: (id: number) => JSON.parse(W.tree(id)) };
}
type N = { k: string; c?: N[]; runs?: { x: string }[]; on?: Record<string, number>; v?: string; s?: Record<string, unknown>; t?: Record<string, unknown>; opts?: { v: string; l: string }[]; role?: string };
const all = (n: N): N[] => [n, ...(n.c ?? []).flatMap(all)];
const text = (n: N) => all(n).filter((x) => x.k === "text").map((x) => x.runs!.map((r) => r.x).join("")).join(" | ");
const find = (n: N, f: (x: N) => boolean) => all(n).find(f)!;

test("bundle: only React-only components go to the phone engine", () => {
  const e = codeEngine(project(), "https://cafe.example.com");
  assert.deepEqual([...e.ids].sort(), ["cc-counter", "cc-tick", "cc-todo"]);
  assert.match(e.js, /WrenCode\.component\("Counter", "src\/components\/Counter\.tsx", "Counter"\)/);
  assert.match(e.js, /WrenCode\.define\("src\/components\/Badge\.tsx"/);
  assert.doesNotMatch(e.js, /recharts/);
  assert.match(e.js, /WrenCode\.api = "https:\/\/cafe\.example\.com"/);
  assert.match(e.js, /"btn":\{"background-color":"#7a2e0e"/);
  assert.match(e.js, /"card":\{"background":"#fdf2e9","border-radius":"8px"\}/); // phone media query applied
});

test("Counter: taps, typing and the picker change state; site classes become native looks", async () => {
  const ph = phone(codeEngine(project()).js);
  const id = ph.W.mount("Counter", JSON.stringify({ label: "Cups" }));
  let t = ph.tree(id) as N;
  assert.match(text(t), /Cups: 0/);
  assert.match(text(t), /Tap the button below\./);
  const card = find(t, (x) => x.s?.bg === "#fdf2e9");
  assert.equal(card.s!.r, 8);
  const btn = find(t, (x) => x.role === "button");
  assert.equal(btn.s!.bg, "#7a2e0e");
  assert.equal(find(btn, (x) => x.k === "text").t!.c, "#ffffff");
  for (let i = 0; i < 3; i++) { ph.W.event(id, btn.on!.press, "{}"); btn.on = find(ph.tree(id), (x) => x.role === "button").on; }
  t = ph.tree(id);
  assert.match(text(t), /Cups: 3/);
  assert.match(text(t), /On a roll/);
  const input = find(t, (x) => x.k === "input");
  ph.W.event(id, input.on!.change, JSON.stringify({ value: "Ada" }));
  t = ph.tree(id);
  assert.equal(find(t, (x) => x.k === "input").v, "Ada");
  assert.match(text(t), /Hi Ada/);
  const sel = find(t, (x) => x.k === "select");
  assert.deepEqual(sel.opts!.map((o) => o.l), ["Small", "Medium", "Large"]);
  assert.equal(sel.v, "m");
  ph.W.event(id, sel.on!.change, JSON.stringify({ value: "l" }));
  t = ph.tree(id);
  assert.match(text(t), /Size l/);
  const link = find(t, (x) => x.role === "link");
  ph.W.event(id, link.on!.press, "{}");
  assert.deepEqual(ph.went, ["/about"]);
  assert.equal(ph.logs.length, 0, ph.logs.join("\n"));
});

test("Ticker: intervals tick, fetch answers (relative to the site), cleanup on unmount", async () => {
  const ph = phone(codeEngine(project(), "https://cafe.example.com").js);
  const id = ph.W.mount("Ticker", JSON.stringify({ every: 500 }));
  assert.match(text(ph.tree(id)), /Ticks: 0/);
  await new Promise((r) => setTimeout(r, 10));
  assert.match(text(ph.tree(id)), /GET https:\/\/cafe\.example\.com\/api\/joke/);
  assert.equal(ph.timers[0]!.ms, 500);
  await ph.tick(); await ph.tick();
  assert.match(text(ph.tree(id)), /Ticks: 2/);
  ph.W.unmount(id);
  await ph.tick();
  assert.equal(ph.timers.length, 0, "interval stopped after unmount");
});

test("Todo: reducer, context, keyed list, form submit from a button and from Enter", async () => {
  const ph = phone(codeEngine(project()).js);
  const id = ph.W.mount("Todo", "{}");
  let t = ph.tree(id) as N;
  assert.match(text(t), /•.*Milk/);
  const input = find(t, (x) => x.k === "input");
  ph.W.event(id, input.on!.change, JSON.stringify({ value: "Eggs" }));
  ph.W.event(id, find(ph.tree(id), (x) => x.role === "button" && text(x) === "Add").on!.press, "{}");
  t = ph.tree(id);
  assert.match(text(t), /Milk.*Eggs/);
  ph.W.event(id, find(t, (x) => x.k === "input").on!.change, JSON.stringify({ value: "Jam" }));
  ph.W.event(id, find(ph.tree(id), (x) => x.k === "input").on!.submit, "{}");
  t = ph.tree(id);
  assert.match(text(t), /Jam/);
  const dels = all(t).filter((x) => x.role === "button" && text(x) === "x");
  assert.equal(dels.length, 3);
  ph.W.event(id, dels[0]!.on!.press, "{}");
  t = ph.tree(id);
  assert.doesNotMatch(text(t), /Milk/);
  assert.match(text(t), /Eggs/);
  assert.equal(ph.logs.length, 0, ph.logs.join("\n"));
});

test("a component that throws shows an error part, not a crash", () => {
  const p = project();
  p.codeComponents!.push({ id: "cc-bad", name: "Bad", source: `export default function Bad() { const x = null; return <p>{x.y}</p>; }`, props: [] });
  p.pages[0]!.root.children!.push(createNode("code.component", { props: { component: "cc-bad", values: {} } }));
  const ph = phone(codeEngine(p).js);
  const id = ph.W.mount("Bad", "{}");
  assert.equal(ph.tree(id).k, "error");
  assert.equal(ph.logs.length, 1);
});

test("exports: iOS + Android ship wren-code.js and draw WCodeComponent; apps without code ship none", () => {
  const p = project();
  const sw = compileSwiftUI(p, undefined, { apiUrl: "https://cafe.example.com" });
  assert.ok(sw.files["App/wren-code.js"]?.includes('WrenCode.component("Todo"'));
  assert.match(Object.values(sw.files).join("\n"), /WCodeComponent\(name: "Ticker", props: "\{\\"every\\":500\}"\)/);
  assert.ok(sw.files["App/Wren/Code.swift"]?.includes("struct WCodeComponent"));
  assert.match(sw.files["App/Wren/Engine.swift"]!, /forResource: "wren-code"/);
  const kt = compileCompose(p, undefined, { apiUrl: "https://cafe.example.com" });
  const asset = Object.keys(kt.files).find((f) => f.endsWith("assets/wren-code.js"));
  assert.ok(asset && kt.files[asset]!.includes('WrenCode.component("Ticker"'));
  assert.match(Object.values(kt.files).join("\n"), /WCodeComponent\(name = "Todo", props = "\{\}"\)/);
  const plain = nativeCodeProject();
  plain.codeComponents = []; plain.pages[0]!.root.children = [];
  assert.equal(compileSwiftUI(plain).files["App/wren-code.js"], undefined);
});

test("the shipped engine string matches packages/native-logic/code/wren-code.js (run scripts/gen-code-engine.mjs)", async () => {
  const { readFileSync } = await import("node:fs");
  const { WREN_CODE_JS } = await import("../packages/native-logic/src/code-bundle.ts");
  assert.equal(WREN_CODE_JS, readFileSync(new URL("../packages/native-logic/code/wren-code.js", import.meta.url), "utf8"));
});
