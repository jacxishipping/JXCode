import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addAction, addStateVar, addTrigger, addSubmission, createNode, createProject, formNames, insertNode, submissionsCsv, updateAction, validateProject, walkSteps,
  removeStateVar, findUsages, type Project, type Step,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error");

/** A sign-up page: 2-step form with conditional field + every field type, a modal, and an action using every v0.7 step. */
export function formsProject(): Project {
  let p = createProject("Signup");
  for (const [key, type] of [["count", "number"], ["name", "string"], ["status", "string"], ["items", "list"], ["joke", "string"]] as const) p = addStateVar(p, key, type).project;
  const root = p.pages[0]!.root.id;
  const step1 = createNode("layout.stack", { id: "s1", children: [
    createNode("element.input", { id: "f_name", props: { name: "name", label: "Your name", required: true, minLength: 2 } }),
    createNode("element.input", { id: "f_email", props: { name: "email", label: "Email", inputType: "email", required: true } }),
    createNode("element.radioGroup", { id: "f_plan", props: { name: "plan", label: "Plan", options: "Basic\nPro\nOther", required: true } }),
    { ...createNode("element.input", { id: "f_other", props: { name: "otherPlan", label: "Which plan?", required: true } }), visibleIf: [{ source: "field.plan", op: "is", value: "Other" }] },
  ] });
  const step2 = createNode("layout.stack", { id: "s2", children: [
    createNode("element.select", { id: "f_size", props: { name: "team", label: "Team size", options: "1\n2-10\n11+" } }),
    createNode("element.slider", { id: "f_budget", props: { name: "budget", label: "Budget", min: 0, max: 1000, step: 50, value: 200, unit: "$" } }),
    createNode("element.ratingInput", { id: "f_rate", props: { name: "rating", label: "Rate us" } }),
    createNode("element.toggle", { id: "f_news", props: { name: "news", label: "Newsletter", checked: true } }),
    createNode("element.fileUpload", { id: "f_file", props: { name: "files", label: "Logo" } }),
    createNode("element.signature", { id: "f_sign", props: { name: "signature", label: "Sign" } }),
    createNode("element.checkbox", { id: "f_terms", props: { name: "terms", label: "I accept the terms", required: true } }),
    createNode("element.textarea", { id: "f_msg", props: { name: "message", label: "Anything else?", maxLength: 500 } }),
  ] });
  const form = createNode("layout.form", { id: "form", props: { name: "Signup", multiStep: true, progress: "bar", submitLabel: "Create account", endpoint: "" }, children: [step1, step2] });
  const modal = createNode("layout.modal", { id: "modal", props: { name: "Welcome" }, children: [
    createNode("element.heading", { id: "m_h", props: { text: "Welcome aboard", level: "3" } }),
    createNode("element.button", { id: "m_close", props: { label: "Close" } }),
  ] });
  const shown = { ...createNode("element.text", { id: "big", props: { text: "Big count!" } }), visibleIf: [{ source: "state.count", op: "gt" as const, value: "2" }] };
  const jokeText = createNode("element.text", { id: "joke_t", bind: { text: "state.joke" } });
  for (const n of [form, modal, shown, jokeText, createNode("element.button", { id: "go", props: { label: "Go" } })]) p = insertNode(p, root, n);
  let a = addAction(p, "After signup"); p = a.project; const signup = a.id;
  a = addAction(p, "Go"); p = a.project; const go = a.id;
  a = addAction(p, "Close modal"); p = a.project; const close = a.id;
  const steps: Step[] = [
    { kind: "setState", key: "count", value: "count + 1", formula: true },
    { kind: "if", rules: [{ source: "state.count", op: "gt", value: "2" }], then: [{ kind: "showToast", message: "Count is {count}" }], else: [{ kind: "showToast", message: "Keep going ({3 - count} to go)" }] },
    { kind: "wait", ms: 10 },
    { kind: "repeat", times: "2", steps: [{ kind: "appendItem", key: "items", from: "event" }] },
    { kind: "apiRequest", method: "GET", url: "https://api.example.com/joke?n={count}", map: [{ path: "joke", key: "joke" }], onError: [{ kind: "setState", key: "status", value: "failed" }] },
    { kind: "copyText", text: "Count {count}" },
    { kind: "scrollTo", target: "top" },
    { kind: "openModal", modal: "modal" },
  ];
  p = updateAction(p, go, { steps });
  p = updateAction(p, signup, { steps: [{ kind: "setState", key: "name", value: "event.name", formula: true }, { kind: "showToast", message: "Welcome, {event.name}!" }, { kind: "openModal", modal: "modal" }] });
  p = updateAction(p, close, { steps: [{ kind: "closeModal", modal: "modal" }] });
  const set = (id: string, patch: Record<string, unknown>) => { const walk = (n: typeof p.pages[0]["root"]): typeof n => (n.id === id ? { ...n, props: { ...n.props, ...patch } } : { ...n, children: n.children?.map(walk) }); p = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: walk(pg.root) })) }; };
  set("form", { onSubmit: signup });
  set("go", { onClick: go });
  set("m_close", { onClick: close });
  p = addTrigger(p, p.pages[0]!.id, { kind: "load", action: close }).project;
  return p;
}

test("v0.7 project validates", () => {
  const p = formsProject();
  assert.deepEqual(errors(p), []);
  assert.equal([...walkSteps(p.logic.actions.find((a) => a.name === "Go")!.steps)].length, 12, "nested steps are walked");
});

test("validator catches broken v0.7 references", () => {
  const p = formsProject();
  const go = p.logic.actions.find((a) => a.name === "Go")!;
  const bad = updateAction(p, go.id, { steps: [
    { kind: "openModal", modal: "nope" },
    { kind: "apiRequest", method: "GET", url: "", map: [{ path: "x", key: "missing" }] },
    { kind: "if", rules: [{ source: "state.ghost", op: "isTrue" }], then: [{ kind: "navigate", to: "/nowhere" }], else: [] },
    { kind: "setVariant", instance: "go", variant: "" },
  ] });
  const msgs = errors(bad).map((e) => e.message).join(" | ");
  for (const want of ["modal was removed", "needs a URL", "\"missing\"", "\"ghost\" doesn't exist", "\"/nowhere\" doesn't exist", "component copy"]) assert.match(msgs, new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), want);
});

test("state usages see nested steps; removing a var cleans them", () => {
  const p = formsProject();
  assert.ok(findUsages(p, { kind: "state", id: "joke" }).some((u) => u.where === "action"));
  const q = removeStateVar(p, "items");
  assert.ok(![...walkSteps(q.logic.actions.flatMap((a) => a.steps))].some((s) => s.kind === "appendItem"));
  assert.ok(findUsages(p, { kind: "action", id: p.logic.actions.find((a) => a.name === "Close modal")!.id }).some((u) => u.where === "trigger"));
});

test("submissions inbox + CSV", () => {
  let p = formsProject();
  assert.deepEqual(formNames(p), ["Signup"]);
  p = addSubmission(p, { form: "Signup", values: { name: "Ada", email: "ada@x.io", files: [{ name: "logo.png", size: 10 }] } });
  p = addSubmission(p, { form: "Signup", values: { name: "Grace, \"Amazing\"", email: "g@x.io", plan: "Pro" } });
  const csv = submissionsCsv(p, "Signup").trim().split("\n");
  assert.equal(csv[0], "submitted_at,name,email,files,plan");
  assert.match(csv[1]!, /,Ada,ada@x\.io,logo\.png,$/);
  assert.match(csv[2]!, /,"Grace, ""Amazing""",g@x\.io,,Pro$/);
});

test("React export: forms, rules, modal, triggers and async actions", () => {
  const { files, issues } = compileReact(formsProject());
  assert.deepEqual(issues.filter((i) => i.level === "error"), []);
  const page = files["src/pages/HomePage.tsx"]!;
  assert.match(page, /<Form name="Signup" multiStep submitLabel="Create account"[^>]*onSubmit=\{actions\.\w+\}/);
  assert.match(page, /<When rules=\{\[\{"source":"field\.plan","op":"is","value":"Other"\}\]\}>/);
  assert.match(page, /<When rules=\{\[\{"source":"state\.count","op":"gt","value":"2"\}\]\} state=\{state\}>/);
  assert.match(page, /<TextField name="email" label="Email" required type="email"/);
  for (const tagName of ["RadioField", "SelectField", "SliderField", "RatingField", "ToggleField", "FileField", "SignatureField", "CheckboxField"]) assert.match(page, new RegExp(`<${tagName}`), tagName);
  assert.match(page, /<Modal open=\{ui\.modals\.includes\("modal"\)\} onClose=\{\(\) => closeModal\("modal"\)\}/);
  assert.match(page, /const \{ state, closeModal, ui \} = useStore\(\);/);
  assert.match(page, /useTriggers\(\[\n\s+\{ kind: "load", run: \(\) => void actions\.\w+\(\) \},/);
  const acts = files["src/logic/actions.ts"]!;
  assert.match(acts, /async \(event\?: unknown, at\?: At\) => \{\n\s+const scope = \(\) => \(\{ state: getState\(\), event, item: at\?\.item, index: at\?\.index \}\);/);
  assert.match(acts, /update\(\(s\) => \(\{ \.\.\.s, count: asType\(formula\("count \+ 1", scope\(\)\), "number"\) as AppState\["count"\] \}\)\);/);
  assert.match(acts, /if \(checkRules\(\[\{"source":"state\.count","op":"gt","value":"2"\}\], scope\(\)\)\) \{/);
  assert.match(acts, /await sleep\(10\);/);
  assert.match(acts, /for \(let i = 0; i < 2; i\+\+\) \{/);
  assert.match(acts, /const response = await request\("GET", fill\("https:\/\/api\.example\.com\/joke\?n=\{count\}", scope\(\)\)\);/);
  assert.match(acts, /joke: asType\(pick\(response, "joke"\), "string"\) as AppState\["joke"\],/);
  assert.match(acts, /\} catch \{\n\s+update\(\(s\) => \(\{ \.\.\.s, status: "failed" \}\)\);/);
  assert.match(acts, /openModal\("modal"\);/);
  assert.match(acts, /import \{ asType, checkRules, fill, formula, pick, request, scrollToTarget, sleep \} from "\.\.\/runtime\/logic";/);
  assert.ok(files["src/runtime/forms.tsx"] && files["src/runtime/logic.tsx"] && files["src/runtime/widgets.tsx"]);
  assert.match(files["src/runtime/store.tsx"]!, /getState: \(\) => AppState;/);
});
