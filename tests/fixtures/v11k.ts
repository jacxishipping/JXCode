import { addAction, addStateVar, createNode, createProject, insertNode, type Project, type Step } from "../../packages/core/src/index.ts";

/** v1.1k: one button per device step (photo, library, location, haptic, Face ID, notification, share). */
export function deviceProject(lang: "typescript" | "react-native" | "swift" | "kotlin" = "react-native", only?: Step["kind"][]): Project {
  let p = createProject("Field Notes", lang);
  ({ project: p } = addStateVar(p, "photo", "string"));
  ({ project: p } = addStateVar(p, "place", "object"));
  ({ project: p } = addStateVar(p, "status", "string"));
  p = { ...p, logic: { ...p.logic, state: p.logic.state.map((v) => (v.key === "place" ? { ...v, fields: [{ key: "lat", type: "number" }, { key: "lng", type: "number" }, { key: "accuracy", type: "number" }], initial: { lat: 0, lng: 0, accuracy: 0 } } : v)) } };
  const set = (v: string): Step => ({ kind: "setState", key: "status", value: v });
  const all: [string, Step[]][] = [
    ["Snap", [set("snapped"), { kind: "takePhoto", key: "photo", source: "camera", onError: [set("photo failed")] }]],
    ["Pick", [{ kind: "takePhoto", key: "photo", source: "library" }]],
    ["Where", [{ kind: "getLocation", key: "place", onError: [set("no location")] }]],
    ["Say where", [{ kind: "setState", key: "status", value: "concat('at ', state.place.lat)", formula: true }]],
    ["Buzz", [{ kind: "haptic", style: "success" }]],
    ["Unlock", [{ kind: "biometric", reason: "Unlock your notes", then: [set("unlocked")], else: [set("locked")] }]],
    ["Remind", [{ kind: "sendNotification", title: "Field Notes", body: "Check {state.status}", delay: "60" }]],
    ["Share", [{ kind: "share", text: "My spot", url: "https://notes.test/p/1" }]],
  ];
  const kinds = (steps: Step[]) => steps.map((s) => s.kind);
  const home = p.pages[0]!;
  for (const [name, steps] of all) {
    if (only && !kinds(steps).some((k) => only.includes(k))) continue;
    let id: string;
    ({ project: p, id } = addAction(p, name, steps));
    p = insertNode(p, home.root.id, createNode("element.button", { id: `btn_${id}`, props: { label: name, onClick: id } }));
  }
  p = insertNode(p, home.root.id, createNode("element.text", { id: "status_text", props: { text: "" }, bind: { text: "state.status" } }));
  p = insertNode(p, home.root.id, createNode("element.image", { id: "shot", props: { src: "", alt: "Photo" }, bind: { src: "state.photo" } }));
  return p;
}

/** v1.1k-2: offline mode: a read (GET), a write (POST) and a JSON form, with offline mode on. */
export function offlineProject(lang: "typescript" | "react-native" | "swift" | "kotlin" = "react-native", on = true): Project {
  let p = createProject("Menu Board", lang);
  ({ project: p } = addStateVar(p, "dish", "string"));
  ({ project: p } = addStateVar(p, "note", "string"));
  let id: string;
  ({ project: p, id } = addAction(p, "Load", [{ kind: "apiRequest", method: "GET", url: "https://api.test/today?d={state.note}", map: [{ path: "dish", key: "dish" }], onError: [{ kind: "setState", key: "note", value: "offline" }] }]));
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.button", { id: "btn_load", props: { label: "Load", onClick: id } }));
  ({ project: p, id } = addAction(p, "Order", [{ kind: "apiRequest", method: "POST", url: "https://api.test/order", body: "{}", onError: [{ kind: "setState", key: "note", value: "order failed" }] }]));
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.button", { id: "btn_order", props: { label: "Order", onClick: id } }));
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.text", { id: "dish_text", props: { text: "" }, bind: { text: "=concat('Dish: ', state.dish, ' ', state.note)" } }));
  const form = createNode("layout.form", { id: "fb", props: { name: "Feedback", submitLabel: "Send feedback", successText: "Thanks!", endpoint: "https://hooks.test/feedback" } });
  p = insertNode(p, p.pages[0]!.root.id, form);
  p = insertNode(p, "fb", createNode("element.input", { id: "msg", props: { name: "message", label: "Message", required: true } }));
  return on ? { ...p, offline: { cache: true, queue: true } } : p;
}

/** v1.1k-3: push on, a "news" topic everyone joins + an opt-in "deals" topic, buttons to turn alerts on / off. */
export function pushProject(lang: "typescript" | "react-native" | "swift" | "kotlin" = "react-native", o: { launch?: boolean; webKey?: string } = {}): Project {
  let p = createProject("Daily Bake", lang);
  p = { ...p, push: { enabled: true, askAt: o.launch ? "launch" : "step", web: true, ...(o.webKey ? { webKey: o.webKey } : {}), topics: [{ id: "news", label: "News", auto: true }, { id: "deals", label: "Deals", auto: false }], orders: { enabled: true, title: "Order confirmed", body: "Order {order} is paid." } } };
  const home = p.pages[0]!;
  let id: string;
  ({ project: p, id } = addAction(p, "Get alerts", [{ kind: "enablePush", topics: "deals" }, { kind: "showToast", message: "Alerts on" }]));
  p = insertNode(p, home.root.id, createNode("element.button", { id: "btn_on", props: { label: "Get alerts", onClick: id } }));
  ({ project: p, id } = addAction(p, "Stop alerts", [{ kind: "disablePush" }, { kind: "showToast", message: "Alerts off" }]));
  p = insertNode(p, home.root.id, createNode("element.button", { id: "btn_off", props: { label: "Stop alerts", onClick: id } }));
  return p;
}
