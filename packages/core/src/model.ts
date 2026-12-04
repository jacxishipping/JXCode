import { coreRegistry, type Registry } from "./registry.ts";
import { newId } from "./walk.ts";
import type { Action, Collection, Field, FieldType, Node, Project, StateType, StateVar, Step, Submission, Trigger } from "./types.ts";

/** Data + logic edits. Pure functions; removing something also cleans up every reference to it. */

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });

export function toKey(label: string, fallback = "item"): string {
  const words = label.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  const k = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join("");
  return /^[0-9]/.test(k) ? `${fallback}${k}` : k;
}

export function uniqueKey(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  let i = 2;
  while (set.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}

function mapNodes(n: Node, fn: (n: Node) => Node): Node {
  const m = fn(n);
  return m.children ? { ...m, children: m.children.map((c) => mapNodes(c, fn)) } : m;
}
function mapAllNodes(p: Project, fn: (n: Node) => Node): Project {
  return { ...p, pages: p.pages.map((pg) => ({ ...pg, root: mapNodes(pg.root, fn) })) };
}
function dropBindings(p: Project, path: string): Project {
  return mapAllNodes(p, (n) => {
    if (!n.bind || !Object.values(n.bind).includes(path)) return n;
    const bind = Object.fromEntries(Object.entries(n.bind).filter(([, v]) => v !== path));
    const out: Node = { ...n, bind };
    if (!Object.keys(bind).length) delete out.bind;
    return out;
  });
}

// ---------------- Collections ----------------

export const FIELD_TYPES: { type: FieldType; label: string }[] = [
  { type: "text", label: "Text" }, { type: "longText", label: "Long text" }, { type: "richText", label: "Rich text" }, { type: "number", label: "Number" }, { type: "currency", label: "Price" },
  { type: "boolean", label: "Yes / No" }, { type: "date", label: "Date" }, { type: "image", label: "Image" }, { type: "gallery", label: "Gallery" }, { type: "file", label: "File" },
  { type: "color", label: "Color" }, { type: "option", label: "Option" }, { type: "reference", label: "Reference" }, { type: "multiReference", label: "Multi-reference" },
  { type: "slug", label: "Slug" }, { type: "email", label: "Email" }, { type: "url", label: "Link" },
];

export function addCollection(p: Project, name: string): { project: Project; id: string } {
  const id = uniqueKey(toKey(name, "collection"), p.data.collections.map((c) => c.id));
  const col: Collection = { id, name: name.trim() || "Untitled", fields: [{ key: "name", label: "Name", type: "text", required: true }], seed: [] };
  return { project: bump({ ...p, data: { ...p.data, collections: [...p.data.collections, col] } }), id };
}

function mapCollection(p: Project, id: string, fn: (c: Collection) => Collection): Project {
  if (!p.data.collections.some((c) => c.id === id)) throw new Error(`Collection not found: ${id}`);
  return bump({ ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === id ? fn(c) : c)) } });
}

export function renameCollection(p: Project, id: string, name: string): Project {
  return mapCollection(p, id, (c) => ({ ...c, name }));
}

export function removeCollection(p: Project, id: string): Project {
  const next = { ...p, data: { ...p.data, collections: p.data.collections.filter((c) => c.id !== id) } };
  return bump(dropBindings(next, `data.${id}`));
}

export function addField(p: Project, collectionId: string, label: string, type: FieldType): { project: Project; key: string } {
  let key = "";
  const project = mapCollection(p, collectionId, (c) => {
    key = uniqueKey(toKey(label, "field"), [...c.fields.map((f) => f.key), "id"]);
    return { ...c, fields: [...c.fields, { key, label: label.trim() || key, type }] };
  });
  return { project, key };
}

export function updateField(p: Project, collectionId: string, key: string, patch: Partial<Omit<Field, "key">>): Project {
  return mapCollection(p, collectionId, (c) => ({ ...c, fields: c.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)) }));
}

export function removeField(p: Project, collectionId: string, key: string): Project {
  return mapCollection(p, collectionId, (c) => ({
    ...c,
    fields: c.fields.filter((f) => f.key !== key),
    seed: (c.seed ?? []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== key))),
  }));
}

export function moveField(p: Project, collectionId: string, key: string, dir: -1 | 1): Project {
  return mapCollection(p, collectionId, (c) => {
    const i = c.fields.findIndex((f) => f.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= c.fields.length) return c;
    const fields = [...c.fields];
    [fields[i], fields[j]] = [fields[j]!, fields[i]!];
    return { ...c, fields };
  });
}

export function emptyValue(type: FieldType): unknown {
  return type === "number" || type === "currency" ? 0 : type === "boolean" ? false : "";
}

export function addRecord(p: Project, collectionId: string, values: Record<string, unknown> = {}): Project {
  return mapCollection(p, collectionId, (c) => {
    const ids = new Set((c.seed ?? []).map((r) => String(r.id)));
    let n = (c.seed?.length ?? 0) + 1;
    while (ids.has(`${c.id}_${n}`)) n++;
    const row: Record<string, unknown> = { id: `${c.id}_${n}` };
    for (const f of c.fields) row[f.key] = values[f.key] ?? emptyValue(f.type);
    return { ...c, seed: [...(c.seed ?? []), row] };
  });
}

export function updateRecord(p: Project, collectionId: string, index: number, patch: Record<string, unknown>): Project {
  return mapCollection(p, collectionId, (c) => ({ ...c, seed: (c.seed ?? []).map((r, i) => (i === index ? { ...r, ...patch } : r)) }));
}

export function removeRecord(p: Project, collectionId: string, index: number): Project {
  return mapCollection(p, collectionId, (c) => ({ ...c, seed: (c.seed ?? []).filter((_, i) => i !== index) }));
}

/** Parse CSV (first row = headers). Unknown headers become new text/number fields. */
export function importCsv(p: Project, collectionId: string, csv: string): { project: Project; added: number } {
  const rows = parseCsv(csv).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length < 2) return { project: p, added: 0 };
  const [header, ...body] = rows as [string[], ...string[][]];
  let project = p;
  const col = () => project.data.collections.find((c) => c.id === collectionId)!;
  const keys: string[] = [];
  for (const [i, h] of header.entries()) {
    const existing = col().fields.find((f) => f.key === h.trim() || f.label.toLowerCase() === h.trim().toLowerCase());
    if (existing) { keys.push(existing.key); continue; }
    const numeric = body.every((r) => r[i] === undefined || r[i]!.trim() === "" || !Number.isNaN(Number(r[i])));
    const res = addField(project, collectionId, h, numeric ? "number" : "text");
    project = res.project; keys.push(res.key);
  }
  for (const r of body) {
    const values: Record<string, unknown> = {};
    keys.forEach((k, i) => {
      const f = col().fields.find((x) => x.key === k)!;
      const raw = (r[i] ?? "").trim();
      values[k] = f.type === "number" || f.type === "currency" ? Number(raw || 0) : f.type === "boolean" ? /^(true|yes|1)$/i.test(raw) : raw;
    });
    project = addRecord(project, collectionId, values);
  }
  return { project, added: body.length };
}

export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const sep = text.split("\n")[0]!.includes("\t") ? "\t" : ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); out.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}

// ---------------- State ----------------

export function defaultFor(type: StateType): unknown {
  return type === "number" ? 0 : type === "boolean" ? false : type === "list" ? [] : type === "object" ? {} : "";
}

export function addStateVar(p: Project, name: string, type: StateType): { project: Project; key: string } {
  const key = uniqueKey(toKey(name, "value"), p.logic.state.map((s) => s.key));
  const v: StateVar = { key, type, initial: defaultFor(type) };
  return { project: bump({ ...p, logic: { ...p.logic, state: [...p.logic.state, v] } }), key };
}

export function updateStateVar(p: Project, key: string, patch: Partial<Omit<StateVar, "key">>): Project {
  return bump({ ...p, logic: { ...p.logic, state: p.logic.state.map((s) => {
    if (s.key !== key) return s;
    const next = { ...s, ...patch };
    if (patch.type && patch.type !== s.type && !("initial" in patch)) next.initial = defaultFor(patch.type);
    return next;
  }) } });
}

/** Every step, including the ones nested in if / repeat / API error branches. */
export function* walkSteps(steps: Step[]): Generator<Step> {
  for (const s of steps) {
    yield s;
    if (s.kind === "if") { yield* walkSteps(s.then); yield* walkSteps(s.else); }
    if (s.kind === "repeat") yield* walkSteps(s.steps);
    if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout" || s.kind === "runFlow") && s.onError) yield* walkSteps(s.onError);
  }
}
/** Map over a step tree (children first), dropping steps when fn returns null. */
export function mapSteps(steps: Step[], fn: (s: Step) => Step | null): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    let x: Step = s;
    if (x.kind === "if") x = { ...x, then: mapSteps(x.then, fn), else: mapSteps(x.else, fn) };
    if (x.kind === "repeat") x = { ...x, steps: mapSteps(x.steps, fn) };
    if ((x.kind === "apiRequest" || x.kind === "mcpTool" || x.kind === "checkout" || x.kind === "runFlow") && x.onError) x = { ...x, onError: mapSteps(x.onError, fn) };
    const r = fn(x);
    if (r) out.push(r);
  }
  return out;
}
const stepUsesKey = (s: Step, key: string) =>
  ("key" in s && s.key === key) || ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "runFlow") && !!s.map?.some((m) => m.key === key)) || (s.kind === "if" && s.rules.some((r) => r.source === `state.${key}`));

export function removeStateVar(p: Project, key: string): Project {
  const next: Project = {
    ...p,
    logic: {
      state: p.logic.state.filter((s) => s.key !== key),
      actions: p.logic.actions.map((a) => ({ ...a, steps: mapSteps(a.steps, (s) => ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "runFlow") ? { ...s, map: s.map?.filter((m) => m.key !== key) } : s.kind !== "if" && stepUsesKey(s, key) ? null : s)) })),
    },
  };
  return bump(dropBindings(next, `state.${key}`));
}

// ---------------- Actions ----------------

export function addAction(p: Project, name: string, steps: Step[] = []): { project: Project; id: string } {
  const id = uniqueKey(toKey(name, "action"), p.logic.actions.map((a) => a.id));
  const a: Action = { id, name: name.trim() || "New action", steps };
  return { project: bump({ ...p, logic: { ...p.logic, actions: [...p.logic.actions, a] } }), id };
}

export function updateAction(p: Project, id: string, patch: Partial<Omit<Action, "id">>): Project {
  if (!p.logic.actions.some((a) => a.id === id)) throw new Error(`Action not found: ${id}`);
  return bump({ ...p, logic: { ...p.logic, actions: p.logic.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) } });
}

export function duplicateAction(p: Project, id: string): { project: Project; id: string } {
  const a = p.logic.actions.find((x) => x.id === id);
  if (!a) throw new Error(`Action not found: ${id}`);
  return addAction(p, `${a.name} copy`, structuredClone(a.steps));
}

export function removeAction(p: Project, id: string, registry: Registry = coreRegistry): Project {
  const next: Project = { ...p, logic: { ...p.logic, actions: p.logic.actions.filter((a) => a.id !== id) } };
  return bump(mapAllNodes(next, (n) => {
    const def = registry.get(n.type);
    if (!def) return n;
    const hits = Object.entries(def.props).filter(([k, s]) => s.type === "action" && n.props[k] === id).map(([k]) => k);
    if (!hits.length) return n;
    const props = { ...n.props };
    for (const k of hits) delete props[k];
    return { ...n, props };
  }));
}

// ---------------- Usages ----------------

export interface Usage { pageId: string; pageName: string; nodeId: string; nodeType: string; prop: string; where: "node" | "action" | "trigger"; actionName?: string }

export function findUsages(p: Project, ref: { kind: "action" | "state" | "collection"; id: string }, registry: Registry = coreRegistry): Usage[] {
  const out: Usage[] = [];
  const path = ref.kind === "state" ? `state.${ref.id}` : ref.kind === "collection" ? `data.${ref.id}` : "";
  const walk = (n: Node, pg: Project["pages"][number]) => {
    const def = registry.get(n.type);
    if (ref.kind === "action" && def) {
      for (const [k, s] of Object.entries(def.props)) if (s.type === "action" && n.props[k] === ref.id) out.push({ pageId: pg.id, pageName: pg.name, nodeId: n.id, nodeType: n.type, prop: k, where: "node" });
    } else {
      for (const [k, v] of Object.entries(n.bind ?? {})) if (v === path) out.push({ pageId: pg.id, pageName: pg.name, nodeId: n.id, nodeType: n.type, prop: k, where: "node" });
    }
    n.children?.forEach((c) => walk(c, pg));
  };
  for (const pg of p.pages) walk(pg.root, pg);
  if (ref.kind === "state") {
    for (const a of p.logic.actions) if ([...walkSteps(a.steps)].some((s) => stepUsesKey(s, ref.id))) out.push({ pageId: "", pageName: "", nodeId: "", nodeType: "", prop: "", where: "action", actionName: a.name });
  }
  if (ref.kind === "action") {
    for (const pg of p.pages) for (const t of pg.triggers ?? []) if (t.action === ref.id) out.push({ pageId: pg.id, pageName: pg.name, nodeId: "", nodeType: "", prop: t.kind, where: "trigger" });
  }
  return out;
}

// ---------------- Steps ----------------

export const STEP_KINDS: { kind: Step["kind"]; label: string; description: string }[] = [
  { kind: "navigate", label: "Go to page", description: "Open another page of the app" },
  { kind: "openUrl", label: "Open link", description: "Open a website or deep link" },
  { kind: "showToast", label: "Show message", description: "Pop a short message on screen" },
  { kind: "setState", label: "Set variable", description: "Give a variable a new value" },
  { kind: "increment", label: "Change number", description: "Add to or subtract from a number" },
  { kind: "toggleState", label: "Toggle", description: "Flip a yes/no variable" },
  { kind: "appendItem", label: "Add to list", description: "Add the tapped item to a list (cart, favourites)" },
  { kind: "clearState", label: "Reset variable", description: "Put a variable back to its starting value" },
  { kind: "submitForm", label: "Send form data", description: "Send form fields to a webhook or integration" },
  { kind: "if", label: "If / else", description: "Only do some steps when a rule passes" },
  { kind: "wait", label: "Wait", description: "Pause before the next step" },
  { kind: "repeat", label: "Repeat", description: "Run some steps several times" },
  { kind: "apiRequest", label: "API request", description: "Call any API and save parts of the reply" },
  { kind: "openModal", label: "Open modal", description: "Show a pop-up dialog" },
  { kind: "closeModal", label: "Close modal", description: "Hide the open dialog" },
  { kind: "setVariant", label: "Set variant", description: "Switch a component copy to another variant" },
  { kind: "scrollTo", label: "Scroll to", description: "Smooth-scroll to a section or the top" },
  { kind: "copyText", label: "Copy text", description: "Copy text (with formulas) to the clipboard" },
  { kind: "signIn", label: "Sign in", description: "Continue with Google, Apple, GitHub… or open the sign-in page" },
  { kind: "signOut", label: "Sign out", description: "Sign the member out" },
  { kind: "track", label: "Track event", description: "Count something in Analytics (and A/B test goals): a sign-up, a click, a download" },
  { kind: "emitEvent", label: "Fire component event", description: "Inside a component: let the page decide what happens" },
  { kind: "playAnimation", label: "Play animation", description: "Run an animation from the Motion library on a layer" },
  { kind: "addItem", label: "Add item", description: "Add a new item to a list (to-dos, cart lines, comments)" },
  { kind: "removeItem", label: "Remove item", description: "Take an item out of a list (the tapped row by default)" },
  { kind: "updateItem", label: "Change item", description: "Change one item of a list, or one of its fields" },
  { kind: "setField", label: "Set field", description: "Change one field of an object variable" },
  { kind: "element", label: "Control a layer", description: "Focus a field, play or pause a video, click or scroll to a layer" },
  { kind: "runAction", label: "Run action", description: "Run another action (reuse logic), passing it a value" },
  { kind: "mcpTool", label: "Use MCP tool", description: "Run a tool from a connected MCP server and save parts of its result" },
  { kind: "addToCart", label: "Add to cart", description: "Put a product (and its size, colour…) in the cart" },
  { kind: "updateCart", label: "Change cart line", description: "Change how many of a cart line (0 removes it)" },
  { kind: "clearCart", label: "Empty cart", description: "Remove everything from the cart" },
  { kind: "applyCoupon", label: "Apply coupon", description: "Use a discount code (blank removes it)" },
  { kind: "setShipping", label: "Set delivery", description: "Pick the country, region and shipping option for tax + shipping" },
  { kind: "checkout", label: "Checkout", description: "Pay with Stripe, Razorpay or PayPal (prices checked on your server)" },
  { kind: "loadOrders", label: "Load my orders", description: "The signed-in buyer's orders into a list (Supabase)" },
  { kind: "dbLoad", label: "Load records", description: "Load all, filtered, or owner records from a JXCode Database collection" },
  { kind: "dbAdd", label: "Add record", description: "Save a new record in a JXCode Database collection" },
  { kind: "dbUpdate", label: "Change record", description: "Change fields of a record in a JXCode Database collection" },
  { kind: "dbDelete", label: "Delete record", description: "Delete a record from a JXCode Database collection" },
  { kind: "takePhoto", label: "Take photo", description: "Open the camera or photo library and keep the picture in a variable" },
  { kind: "getLocation", label: "Get location", description: "Where the person is now (latitude, longitude, accuracy) into an object variable" },
  { kind: "haptic", label: "Haptic tap", description: "A tap people feel: light, firm, success, warning…" },
  { kind: "biometric", label: "Face ID / fingerprint", description: "Check it's really them (Face ID, Touch ID, fingerprint or passcode) before continuing" },
  { kind: "sendNotification", label: "Send notification", description: "A notification on this device, now or after a delay" },
  { kind: "share", label: "Share", description: "Open the share sheet with text and a link" },
  { kind: "enablePush", label: "Enable push", description: "Ask to send push notifications and sign this device up (optionally to topics)" },
  { kind: "disablePush", label: "Turn off push", description: "Stop push notifications to this device" },
  { kind: "runFlow", label: "Run workflow", description: "Run a backend workflow on your server (keys stay there) and save parts of its reply" },
  { kind: "flowSet", label: "Keep a value", description: "Backend: remember a value for the next steps (vars.name)" },
  { kind: "sendEmail", label: "Send email", description: "Backend: send an email with your email settings" },
  { kind: "sendPush", label: "Send push", description: "Backend: a push notification to everyone, a topic or one person" },
  { kind: "respond", label: "Reply", description: "Backend: what the webhook or call answers" },
  { kind: "log", label: "Log", description: "Backend: write a line in the workflow's log" },
];

export function newStep(kind: Step["kind"], p: Project): Step {
  const byType = (t: StateType) => p.logic.state.find((s) => s.type === t)?.key ?? p.logic.state[0]?.key ?? "";
  switch (kind) {
    case "navigate": return { kind, to: p.pages[0]?.route ?? "/" };
    case "emitEvent": return { kind, event: (p.components ?? []).flatMap((c) => c.events ?? [])[0]?.key ?? "" };
    case "openUrl": return { kind, url: "https://", newTab: true };
    case "showToast": return { kind, message: "Done!" };
    case "setState": { const key = p.logic.state[0]?.key ?? ""; const t = p.logic.state[0]?.type ?? "string"; return { kind, key, value: defaultFor(t) }; }
    case "increment": return { kind, key: byType("number"), by: 1 };
    case "toggleState": return { kind, key: byType("boolean") };
    case "appendItem": return { kind, key: byType("list"), from: "event" };
    case "clearState": return { kind, key: p.logic.state[0]?.key ?? "" };
    case "addToCart": return { kind, product: "event.id", qty: "1" };
    case "updateCart": return { kind, line: "index", qty: "item.qty + 1" };
    case "clearCart": return { kind };
    case "applyCoupon": return { kind, code: "event.coupon" };
    case "setShipping": return { kind, country: "event.country" };
    case "checkout": return { kind, ...(p.store?.payments[0] ? { provider: p.store.payments[0] } : {}) };
    case "loadOrders": return { kind, key: p.logic.state.find((s) => s.type === "list" && s.key !== "cart")?.key ?? "" };
    case "dbLoad": { const c = p.data.collections.find((x) => x.storage === "wren") ?? p.data.collections[0]; return { kind, collection: c?.id ?? "", key: p.logic.state.find((s) => s.type === "list" && s.key !== "cart")?.key ?? "" }; }
    case "dbAdd": { const c = p.data.collections.find((x) => x.storage === "wren") ?? p.data.collections[0]; return { kind, collection: c?.id ?? "", fields: (c?.fields ?? []).filter((f) => f.required).map((f) => ({ key: f.key, value: "" })) }; }
    case "dbUpdate": { const c = p.data.collections.find((x) => x.storage === "wren") ?? p.data.collections[0]; return { kind, collection: c?.id ?? "", id: "item.id", fields: [] }; }
    case "dbDelete": { const c = p.data.collections.find((x) => x.storage === "wren") ?? p.data.collections[0]; return { kind, collection: c?.id ?? "", id: "item.id" }; }
    case "mcpTool": {
      const c = p.integrations.find((x) => (x.provider ?? x.id) === "mcp");
      const t = c?.mcp?.tools[0];
      return { kind, connection: c?.id ?? "", tool: t?.name ?? "", args: (t?.params ?? []).filter((x) => x.required).map((x) => ({ key: x.key, value: "" })) };
    }
    case "submitForm": return { kind };
    case "if": return { kind, rules: [{ source: p.logic.state[0] ? `state.${p.logic.state[0].key}` : "event.value", op: "notEmpty" }], match: "all", then: [], else: [] };
    case "wait": return { kind, ms: 1000 };
    case "repeat": return { kind, times: "3", steps: [] };
    case "apiRequest": return { kind, method: "GET", url: "https://api.example.com/items", map: [] };
    case "openModal": return { kind, modal: firstOfType(p, "layout.modal") ?? "" };
    case "closeModal": return { kind };
    case "setVariant": return { kind, instance: firstOfType(p, "component.instance") ?? "", variant: "" };
    case "scrollTo": return { kind, target: "top" };
    case "copyText": return { kind, text: "" };
    case "signIn": return { kind, ...(p.auth?.providers[0] ? { provider: p.auth.providers[0] } : {}) };
    case "signOut": return { kind };
    case "track": return { kind, event: "signup" };
    case "playAnimation": return { kind, target: "", animation: p.motion?.animations[0]?.id ?? "", mode: "play" };
    case "addItem": {
      const sv = p.logic.state.find((s) => s.type === "list");
      return isRecordList(sv) ? { kind, key: sv?.key ?? "", fields: (sv?.fields ?? []).map((f) => ({ key: f.key, value: f.type === "number" ? "0" : f.type === "boolean" ? "false" : "''" })), at: "end" } : { kind, key: sv?.key ?? "", value: "''", at: "end" };
    }
    case "removeItem": return { kind, key: byType("list"), index: "index" };
    case "updateItem": { const sv = p.logic.state.find((s) => s.type === "list"); const f = isRecordList(sv) ? sv?.fields?.[0] : undefined; return { kind, key: sv?.key ?? "", index: "index", ...(f ? { field: f.key } : {}), value: f?.type === "boolean" ? `!item.${f.key}` : "''" }; }
    case "setField": { const sv = p.logic.state.find((s) => s.type === "object"); return { kind, key: sv?.key ?? "", field: sv?.fields?.[0]?.key ?? "", value: "''" }; }
    case "element": return { kind, target: firstOfType(p, "element.input") ?? firstOfType(p, "element.video") ?? "", op: firstOfType(p, "element.input") ? "focus" : "play" };
    case "runAction": return { kind, action: "", input: "" };
    case "takePhoto": return { kind, key: p.logic.state.find((s) => s.type === "string" && /photo|image|picture|avatar/i.test(s.key))?.key ?? byType("string"), source: "camera" };
    case "getLocation": return { kind, key: p.logic.state.find((s) => s.type === "object" && /loc|where|position|place/i.test(s.key))?.key ?? (p.logic.state.find((s) => s.type === "object")?.key ?? "") };
    case "haptic": return { kind, style: "light" };
    case "biometric": return { kind, reason: "Confirm it's you", then: [], else: [] };
    case "sendNotification": return { kind, title: p.name, body: "", delay: "0" };
    case "share": return { kind, text: "", url: "" };
    case "enablePush": return { kind, topics: "" };
    case "disablePush": return { kind };
    case "runFlow": return { kind, flow: (p.backend?.flows ?? []).find((f) => f.trigger.kind === "call")?.id ?? "", input: "", map: [] };
    case "flowSet": return { kind, name: "total", value: "event.amount" };
    case "sendEmail": return { kind, to: p.email?.from ?? "", subject: "New event", body: "{json(event)}" };
    case "sendPush": return { kind, title: "Heads up", body: "" };
    case "respond": return { kind, status: "200", body: '{"ok": true}', json: true };
    case "log": return { kind, message: "Got {json(event)}" };
  }
}

/** Lists hold records unless they're set to plain text / numbers / yes-no. */
export const isRecordList = (sv: StateVar | undefined) => !!sv && sv.type === "list" && (sv.item ?? "object") === "object";

function firstOfType(p: Project, type: string): string | undefined {
  const stack = p.pages.map((pg) => pg.root);
  while (stack.length) { const n = stack.shift()!; if (n.type === type) return n.id; stack.push(...(n.children ?? [])); }
  return undefined;
}

// ---------------- Triggers + submissions ----------------

export function addTrigger(p: Project, pageId: string, t: Omit<Trigger, "id">): { project: Project; id: string } {
  const id = newId("trg");
  return { id, project: bump({ ...p, pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, triggers: [...(pg.triggers ?? []), { ...t, id }] } : pg)) }) };
}
export function updateTrigger(p: Project, id: string, patch: Partial<Omit<Trigger, "id">>): Project {
  return bump({ ...p, pages: p.pages.map((pg) => (pg.triggers?.some((t) => t.id === id) ? { ...pg, triggers: pg.triggers.map((t) => (t.id === id ? { ...t, ...patch } : t)) } : pg)) });
}
export function removeTrigger(p: Project, id: string): Project {
  return bump({ ...p, pages: p.pages.map((pg) => (pg.triggers?.some((t) => t.id === id) ? { ...pg, triggers: pg.triggers.filter((t) => t.id !== id) } : pg)) });
}

const MAX_SUBMISSIONS = 500;
export function addSubmission(p: Project, s: Omit<Submission, "id" | "at"> & { at?: string }): Project {
  const sub: Submission = { id: newId("sub"), at: s.at ?? new Date().toISOString(), form: s.form, values: s.values, ...(s.page ? { page: s.page } : {}) };
  return bump({ ...p, data: { ...p.data, submissions: [sub, ...(p.data.submissions ?? [])].slice(0, MAX_SUBMISSIONS) } });
}
export function removeSubmissions(p: Project, ids: string[] | "all", form?: string): Project {
  const keep = (x: Submission) => (ids === "all" ? !!form && x.form !== form : !ids.includes(x.id));
  return bump({ ...p, data: { ...p.data, submissions: (p.data.submissions ?? []).filter(keep) } });
}
const csvCell = (v: unknown) => {
  const t = v == null ? "" : Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? String((x as { name?: unknown }).name ?? JSON.stringify(x)) : String(x))).join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
/** CSV of a form's submissions: submitted at + every field that ever appeared (in first-seen order). */
export function submissionsCsv(p: Project, form: string): string {
  const rows = (p.data.submissions ?? []).filter((x) => x.form === form).slice().reverse();
  const cols: string[] = [];
  for (const r of rows) for (const k of Object.keys(r.values)) if (!cols.includes(k)) cols.push(k);
  const head = ["submitted_at", ...cols].map(csvCell).join(",");
  return [head, ...rows.map((r) => [r.at, ...cols.map((c) => r.values[c])].map(csvCell).join(","))].join("\n") + "\n";
}
/** Form names in the project (from layout.form nodes) plus any that only exist in old submissions. */
export function formNames(p: Project): string[] {
  const out: string[] = [];
  const stack = [...p.pages.map((pg) => pg.root), ...(p.components ?? []).map((c) => c.root)];
  while (stack.length) { const n = stack.shift()!; if (n.type === "layout.form" && !out.includes(String(n.props.name ?? "Form"))) out.push(String(n.props.name ?? "Form")); stack.push(...(n.children ?? [])); }
  for (const s of p.data.submissions ?? []) if (!out.includes(s.form)) out.push(s.form);
  return out;
}
