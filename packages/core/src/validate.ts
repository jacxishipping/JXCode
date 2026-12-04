import { hasIcon } from "./icons.ts";
import { v09bIssues } from "./v09b.ts";
import { integrationIssues } from "./integrations.ts";
import { databaseIssues } from "./database.ts";
import { analyticsIssues } from "./analytics.ts";
import { flowIssues } from "./flows.ts";
import { storeIssues } from "./commerce.ts";
import { coreRegistry, type Registry } from "./registry.ts";
import { LANGUAGES } from "./languages.ts";
import { tokenExists } from "./theme.ts";
import type { Condition, Node, Project, Step } from "./types.ts";
import { SCHEMA_VERSION } from "./types.ts";
import { walkNode, walkProject } from "./walk.ts";
import { isParamRoute, itemContexts, routeParams } from "./cms.ts";
import { AUTH_PROVIDERS, activeFallbacks, authConnected, authLayers, backendInfo, providerBlocked, providerInfo } from "./auth.ts";
import { EMAIL_RE, formEmailSettings, sendsEmail, splitEmails } from "./email.ts";
import { fieldsIn } from "./forms.ts";
import { assetById, collectAssetRefs, isAssetRef, sanitizeSvg } from "./assets.ts";
import { seoIssues } from "./seo.ts";
import { breakpointList } from "./breakpoints.ts";
import { gridAreaProblem, v08bIssues } from "./v08b.ts";
import { motionIssues } from "./motion.ts";

export interface Issue { level: "error" | "warning"; path: string; message: string }

export function validateProject(p: Project, registry: Registry = coreRegistry): Issue[] {
  const issues: Issue[] = [];
  const err = (path: string, message: string) => issues.push({ level: "error", path, message });
  const warn = (path: string, message: string) => issues.push({ level: "warning", path, message });
  const knownBps = new Set(breakpointList(p).map((b) => b.id));

  if (p.schemaVersion !== SCHEMA_VERSION) err("schemaVersion", `Unsupported schema version ${p.schemaVersion} (expected ${SCHEMA_VERSION})`);
  if (!LANGUAGES[p.targets.language]) err("targets.language", `Unknown language ${p.targets.language}`);
  if (!p.pages.length) err("pages", "Project needs at least one page");

  // Pages & routes
  const routes = new Set<string>();
  const pageIds = new Set<string>();
  const paramRouteCollection = new Map<string, string>();
  for (const [i, pg] of p.pages.entries()) {
    if (!/^\/([a-z0-9\-]+|:[a-zA-Z][a-zA-Z0-9_]*)?(\/([a-z0-9\-]+|:[a-zA-Z][a-zA-Z0-9_]*))*$/.test(pg.route)) err(`pages[${i}].route`, `Route "${pg.route}" must start with / and use lowercase letters, numbers, - or / (CMS pages use one :field segment)`);
    if (routes.has(pg.route)) err(`pages[${i}].route`, `Duplicate route ${pg.route}`);
    if (pageIds.has(pg.id)) err(`pages[${i}].id`, `Duplicate page id ${pg.id}`);
    routes.add(pg.route); pageIds.add(pg.id);
    const params = routeParams(pg.route);
    if (pg.collection) {
      const col = p.data.collections.find((c) => c.id === pg.collection);
      if (!col) err(`pages[${i}].collection`, `CMS page "${pg.name}" uses a collection that doesn't exist`);
      if (params.length !== 1) err(`pages[${i}].route`, `CMS page "${pg.name}" needs exactly one :field in its route, e.g. /blog/:slug`);
      else if (col && params[0] !== "id" && !col.fields.some((f) => f.key === params[0])) err(`pages[${i}].route`, `":${params[0]}" isn't a field of ${col.name}`);
      else paramRouteCollection.set(pg.route, pg.collection);
    } else if (params.length) err(`pages[${i}].route`, `Only CMS pages can have :params in the route`);
  }
  if (p.pages.length && !routes.has("/")) warn("pages", "No home page at route /");

  const collections = new Set(p.data.collections.map((c) => c.id));
  const state = new Map(p.logic.state.map((s) => [s.key, s]));
  const actions = new Set(p.logic.actions.map((a) => a.id));
  const authOn = !!p.auth?.enabled;

  const itemCtx = itemContexts(p);
  const colById = new Map(p.data.collections.map((c) => [c.id, c]));
  const checkBinding = (path: string, b: string, nodeId?: string) => {
    // "=…" bindings are formulas (checked as you type in the studio).
    if (b.startsWith("=")) { if (!b.slice(1).trim()) err(path, `Write a formula`); return; }
    const [ns, key] = b.split(".");
    if (ns === "data" && key && collections.has(key)) return;
    if (ns === "state" && key && state.has(key)) return;
    if ((ns === "item" && key) || b === "item" || b === "index") {
      const cid = nodeId ? itemCtx.get(nodeId) : undefined;
      if (cid?.startsWith("repeat:")) {
        const sv = state.get(cid.slice(7));
        if (b === "item" || b === "index" || !sv) return;
        const fields = sv.fields ?? [];
        if ((sv.item ?? "object") === "object" && fields.length && !fields.some((f) => f.key === key)) err(path, `Items of "${sv.key}" have no field "${key}"`);
        return;
      }
      if (b === "index") return err(path, `"index" only works inside a Repeater`);
      if (b === "item") return err(path, `"item" only works inside a Repeater over a plain list`);
      const col = cid ? colById.get(cid) : undefined;
      if (!col) return err(path, `"${b}" only works inside a Collection list, a Repeater or on a CMS page`);
      if (key !== "id" && !col.fields.some((f) => f.key === key)) err(path, `${col.name} has no field "${key}"`);
      return;
    }
    err(path, `Binding "${b}" doesn't point at an existing collection or state value`);
  };
  /** Links to CMS pages (/blog/:slug) need an item to fill in the slug. */
  const inMaster = new Set<string>();
  for (const c of p.components ?? []) for (const v of walkNode(c.root, "", "")) inMaster.add(v.node.id);
  const checkParamLink = (path: string, route: string, nodeId: string) => {
    if (!isParamRoute(route) || inMaster.has(nodeId)) return;
    const need = paramRouteCollection.get(route);
    const have = itemCtx.get(nodeId);
    if (!need) return;
    if (have !== need) err(path, `Links to "${route}" need to sit inside a Collection list of ${colById.get(need)?.name ?? need}`);
  };

  // Nodes
  const nodeIds = new Set<string>();
  for (const { node, path, parent } of walkProject(p)) {
    if (nodeIds.has(node.id)) err(`${path}.id`, `Duplicate node id ${node.id}`);
    nodeIds.add(node.id);
    const def = registry.get(node.type);
    if (!def) { err(`${path}.type`, `Unknown block type ${node.type}`); continue; }
    if (node.type === "component.instance") {
      const cdef = (p.components ?? []).find((c) => c.id === node.props.component);
      const keys = new Set((cdef?.props ?? []).filter((x) => x.type === "slot").map((x) => x.key));
      for (const c of node.children ?? []) {
        if (c.type !== "component.slot") err(`${path}.children`, `Put layers into one of the component's slots, not straight into the instance`);
        else if (!keys.has(String(c.props.slot))) err(`${path}.children`, `${cdef?.name ?? "This component"} has no slot "${String(c.props.slot)}"`);
      }
    } else if (node.children?.length && !def.acceptsChildren) err(`${path}.children`, `${def.label} can't contain children`);
    if (node.type === "component.slot" && parent?.type !== "component.instance") err(path, `Slot layers only live inside component instances`);

    for (const c of node.classes ?? []) if (!(p.styles ?? []).some((x) => x.id === c)) warn(`${path}.classes`, `Style class "${c}" doesn't exist`);
    for (const [k, v] of Object.entries(node.props)) {
      const spec = def.props[k];
      if (!spec) { warn(`${path}.props.${k}`, `${def.label} has no prop "${k}"`); continue; }
      if (spec.dependsOn && !node.props[spec.dependsOn]) continue;
      const t = spec.type;
      if (t === "number" && typeof v !== "number") err(`${path}.props.${k}`, `"${k}" must be a number`);
      if (t === "boolean" && typeof v !== "boolean") err(`${path}.props.${k}`, `"${k}" must be true/false`);
      if (["string", "text", "image", "url", "code", "svg"].includes(t) && typeof v !== "string") err(`${path}.props.${k}`, `"${k}" must be text`);
      if (t === "enum" && !spec.options?.includes(String(v))) err(`${path}.props.${k}`, `"${k}" must be one of ${spec.options?.join(", ")}`);
      if (t === "list" && !Array.isArray(v)) err(`${path}.props.${k}`, `"${k}" must be a list`);
      if (t === "icon" && !hasIcon(v)) warn(`${path}.props.${k}`, `Unknown icon "${String(v)}"`);
      if (t === "date" && (typeof v !== "string" || Number.isNaN(new Date(v).getTime()))) err(`${path}.props.${k}`, `"${k}" must be a date`);
      if (t === "color" && typeof v !== "string") err(`${path}.props.${k}`, `"${k}" must be a color`);
      if (t === "object" && (typeof v !== "object" || v === null || Array.isArray(v))) err(`${path}.props.${k}`, `"${k}" must be an object`);
      if (t === "action" && typeof v === "string" && !actions.has(v)) err(`${path}.props.${k}`, `Action "${v}" doesn't exist`);
      if (t === "route" && typeof v === "string" && !routes.has(v)) err(`${path}.props.${k}`, `Page route "${v}" doesn't exist`);
      if (t === "route" && typeof v === "string" && routes.has(v)) checkParamLink(`${path}.props.${k}`, v, node.id);
      // Optional collection props (a Map's pins) may stay empty; a set one must still exist.
      if (t === "collection" && (typeof v !== "string" || !collections.has(v)) && !(!v && spec.required === false)) err(`${path}.props.${k}`, `Pick a collection for the ${def.label}`);
      if (t === "field" && typeof v === "string" && v) {
        const col = colById.get(String(node.props[spec.fieldOf ?? "collection"] ?? ""));
        if (col && v !== "id" && !col.fields.some((f) => f.key === v)) err(`${path}.props.${k}`, `${col.name} has no field "${v}"`);
      }
    }
    for (const [k, spec] of Object.entries(def.props)) {
      if (spec.required && node.props[k] === undefined && !node.bind?.[k]) err(`${path}.props.${k}`, `${def.label} needs "${spec.label}"`);
      if (spec.type === "list" && Array.isArray(node.props[k]) && spec.item) {
        for (const [j, it] of (node.props[k] as Record<string, unknown>[]).entries()) {
          for (const [ik, ispec] of Object.entries(spec.item)) {
            if (ispec.type === "route" && typeof it[ik] === "string" && !routes.has(it[ik] as string)) err(`${path}.props.${k}[${j}].${ik}`, `Page route "${it[ik]}" doesn't exist`);
            else if (ispec.type === "route" && typeof it[ik] === "string" && isParamRoute(it[ik] as string)) err(`${path}.props.${k}[${j}].${ik}`, `Menu links can't point at a CMS page ("${it[ik]}"); link from a Collection list instead`);
          }
        }
      }
    }
    for (const [k, b] of Object.entries(node.bind ?? {})) {
      if (node.type === "component.instance") {
        const cdef = (p.components ?? []).find((c) => c.id === node.props.component);
        const key = k.startsWith("values.") ? k.slice(7) : "";
        if (!cdef?.props.some((x) => x.key === key)) err(`${path}.bind.${k}`, `Component has no prop "${key || k}" to bind`);
        checkBinding(`${path}.bind.${k}`, b, node.id);
        continue;
      }
      if (node.type === "code.component") {
        const cdef = (p.codeComponents ?? []).find((c) => c.id === node.props.component);
        const key = k.startsWith("values.") ? k.slice(7) : "";
        if (!cdef?.props.some((x) => x.key === key)) err(`${path}.bind.${k}`, `${cdef?.name ?? "Code component"} has no prop "${key || k}" to bind`);
        if (inMaster.has(node.id) && b.startsWith("item.")) { err(`${path}.bind.${k}`, `Inside a component, connect data on the instance instead`); continue; }
        checkBinding(`${path}.bind.${k}`, b, node.id);
        continue;
      }
      // v1.2c: HTML layers bind attributes (attr.href, attr.src…) and inputs save to variables (value / checked).
      if ((node.type === "html.element" || node.type === "html.svg") && (k.startsWith("attr.") || k === "value" || k === "checked")) { checkBinding(`${path}.bind.${k}`, b, node.id); continue; }
      const spec = def.props[k];
      if (!spec) err(`${path}.bind.${k}`, `${def.label} has no prop "${k}" to bind`);
      else if (!spec.bindable) err(`${path}.bind.${k}`, `"${k}" can't be bound to data`);
      if (inMaster.has(node.id) && b.startsWith("item.")) { err(`${path}.bind.${k}`, `Inside a component, connect data on the instance instead (expose "${spec?.label ?? k}" as a prop)`); continue; }
      checkBinding(`${path}.bind.${k}`, b, node.id);
    }
    if (node.type === "component.instance") {
      const cdef = (p.components ?? []).find((c) => c.id === node.props.component);
      if (!cdef) err(`${path}.props.component`, `This component was deleted`);
      else {
        const vid = String(node.props.variant ?? "");
        if (vid && !cdef.variants.some((v) => v.id === vid)) err(`${path}.props.variant`, `Variant doesn't exist on ${cdef.name}`);
        else if (vid && cdef.variants.find((v) => v.id === vid)?.state) err(`${path}.props.variant`, `Hover and pressed states apply on their own; pick a regular variant`);
        const values = (node.props.values ?? {}) as Record<string, unknown>;
        for (const [key, val] of Object.entries(values)) {
          const prop = cdef.props.find((x) => x.key === key);
          if (!prop) { warn(`${path}.props.values.${key}`, `${cdef.name} has no prop "${key}"`); continue; }
          if (prop.type === "number" && typeof val !== "number") err(`${path}.props.values.${key}`, `"${prop.label}" must be a number`);
          if (prop.type === "boolean" && typeof val !== "boolean") err(`${path}.props.values.${key}`, `"${prop.label}" must be on/off`);
          if (["text", "image", "link", "option", "icon", "color"].includes(prop.type) && typeof val !== "string") err(`${path}.props.values.${key}`, `"${prop.label}" must be text`);
          if (prop.type === "option" && typeof val === "string" && prop.options && !prop.options.includes(val)) err(`${path}.props.values.${key}`, `"${prop.label}" must be one of ${prop.options.join(", ")}`);
          if (prop.type === "icon" && !hasIcon(val)) warn(`${path}.props.values.${key}`, `Unknown icon "${String(val)}"`);
          if (prop.type === "color" && typeof val === "string" && !tokenExists(p.theme, val)) err(`${path}.props.values.${key}`, `Unknown design token "${val}"`);
          if (prop.type === "slot") err(`${path}.props.values.${key}`, `"${prop.label}" is a slot: drop layers into it instead`);
          if (prop.type === "link" && typeof val === "string") { if (!routes.has(val)) err(`${path}.props.values.${key}`, `Page route "${val}" doesn't exist`); else checkParamLink(`${path}.props.values.${key}`, val, node.id); }
        }
        // Master default links that point at CMS pages are checked per instance.
        for (const prop of cdef.props.filter((x) => x.type === "link" && values[x.key] === undefined)) {
          for (const v of walkNode(cdef.root, "", "")) for (const t of prop.targets) if (v.node.id === t.nodeId && typeof v.node.props[t.path] === "string") checkParamLink(`${path}.props.values.${prop.key}`, v.node.props[t.path] as string, node.id);
        }
      }
    }
    const styleSets: [string, object][] = [["style", node.style ?? {}], ...Object.entries(node.responsive ?? {}).map(([k, v]) => [`responsive.${k}`, v ?? {}] as [string, object]),
      ["effects.hover", node.effects?.hover ?? {}], ["effects.press", node.effects?.press ?? {}], ["effects.focus", node.effects?.focus ?? {}], ["effects.disabled", node.effects?.disabled ?? {}], ["effects.current", node.effects?.current ?? {}]];
    for (const k of Object.keys(node.responsive ?? {})) if (!knownBps.has(k)) warn(`${path}.responsive.${k}`, `Styles for a breakpoint that was deleted`);
    for (const [where, set] of styleSets) {
      for (const [k, v] of Object.entries(set)) {
        if ((typeof v === "string" || typeof v === "number") && !tokenExists(p.theme, v)) err(`${path}.${where}.${k}`, `Unknown design token "${v}"`);
        if (k === "shadows" && Array.isArray(v)) for (const sh of v as { color?: unknown }[]) if (typeof sh?.color === "string" && !tokenExists(p.theme, sh.color)) err(`${path}.${where}.shadows`, `Unknown design token "${sh.color}"`);
        if (k === "gridAreas" && typeof v === "string") { const e = gridAreaProblem(v); if (e) err(`${path}.${where}.gridAreas`, e); }
        if (k === "gradient" && v && typeof v === "object") for (const c of [(v as { from: string }).from, (v as { to: string }).to]) if (!tokenExists(p.theme, c)) err(`${path}.${where}.gradient`, `Unknown design token "${c}"`);
      }
    }
  }

  // Components
  const cids = new Set<string>();
  const uses = new Map<string, Set<string>>();
  for (const [i, c] of (p.components ?? []).entries()) {
    const at = `components[${i}]`;
    if (cids.has(c.id)) err(`${at}.id`, `Duplicate component id ${c.id}`);
    cids.add(c.id);
    const ids = new Set<string>();
    const used = new Set<string>();
    for (const v of walkNode(c.root, "", "")) { ids.add(v.node.id); if (v.node.type === "component.instance") used.add(String(v.node.props.component)); }
    uses.set(c.id, used);
    const keys = new Set<string>();
    for (const [j, prop] of c.props.entries()) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(prop.key)) err(`${at}.props[${j}].key`, `Prop key "${prop.key}" must be camelCase`);
      if (keys.has(prop.key)) err(`${at}.props[${j}].key`, `Duplicate prop "${prop.key}" on ${c.name}`);
      keys.add(prop.key);
      for (const t of prop.targets) if (!ids.has(t.nodeId)) err(`${at}.props[${j}]`, `Prop "${prop.label}" points at a layer that was removed`);
      if (prop.type === "option" && !prop.options?.length) err(`${at}.props[${j}]`, `Option prop "${prop.label}" has no options`);
      for (const t of prop.targets) {
        const tn = [...walkNode(c.root, "", "")].find((v) => v.node.id === t.nodeId)?.node;
        if (!tn) continue;
        if (prop.type === "slot" && (t.kind !== "slot" || tn.id === c.root.id || !registry.get(tn.type)?.acceptsChildren)) err(`${at}.props[${j}]`, `Slot "${prop.label}" must point at a container inside ${c.name}`);
        if (prop.type === "color" && (t.kind !== "style" || !["background", "color", "borderColor"].includes(t.path))) err(`${at}.props[${j}]`, `Color prop "${prop.label}" must drive a fill, text or border color`);
      }
    }
    const vnames = new Set<string>();
    const states = new Set<string>();
    for (const [j, v] of c.variants.entries()) {
      if (vnames.has(v.name)) err(`${at}.variants[${j}]`, `Duplicate variant name "${v.name}"`);
      vnames.add(v.name);
      if (v.state && v.state !== "container") { if (states.has(v.state)) err(`${at}.variants[${j}]`, `${c.name} has two ${v.state} states`); states.add(v.state); }
      if (v.state === "container" && !(Number(v.maxWidth) > 0)) err(`${at}.variants[${j}]`, `Container size "${v.name}" needs a width`);
      for (const [nid, st] of Object.entries(v.styles)) {
        if (!ids.has(nid)) warn(`${at}.variants[${j}]`, `Variant "${v.name}" styles a removed layer`);
        for (const [k, val] of Object.entries(st)) if ((typeof val === "string" || typeof val === "number") && !tokenExists(p.theme, val)) err(`${at}.variants[${j}].styles.${k}`, `Unknown design token "${val}"`);
      }
    }
  }
  // Cycles: a component can't contain itself (directly or through others).
  const seen = new Set<string>();
  const cyc = (id: string, stack: string[]): boolean => {
    if (stack.includes(id)) return true;
    if (seen.has(id)) return false;
    const r = [...(uses.get(id) ?? [])].some((u) => cyc(u, [...stack, id]));
    if (!r) seen.add(id);
    return r;
  };
  for (const c of p.components ?? []) if (cyc(c.id, [])) err(`components.${c.id}`, `${c.name} contains itself (through an instance)`);

  // Logic
  const actionIds = new Set(p.logic.actions.map((a) => a.id));
  let currentAction = "";
  const checkStep = (path: string, s: Step, owner?: string) => {
    if (s.kind === "runAction") {
      if (!s.action || !actionIds.has(s.action)) err(path, `Pick an action to run`);
      else if (s.action === owner) err(path, `An action can't run itself`);
    }
    if (s.kind === "element" && (!s.target || !nodeById.has(s.target))) err(path, `Pick the layer this step controls`);
    if (s.kind === "navigate" && !routes.has(s.to)) err(path, `Navigate target "${s.to}" doesn't exist`);
    if (s.kind === "navigate" && isParamRoute(s.to)) err(path, `Actions can't open a CMS page directly; use a link inside a Collection list`);
    if ("key" in s && typeof s.key === "string" && (s.kind !== "dbAdd" || s.key)) {
      const sv = state.get(s.key);
      if (!sv) err(path, `State "${s.key}" doesn't exist`);
      else if ((s.kind === "increment") && sv.type !== "number") err(path, `Can't increment non-number state "${s.key}"`);
      else if ((s.kind === "appendItem") && sv.type !== "list") err(path, `Can't append to non-list state "${s.key}"`);
      else if (s.kind === "toggleState" && sv.type !== "boolean") err(path, `Can't toggle non-boolean state "${s.key}"`);
      else if ((s.kind === "addItem" || s.kind === "removeItem" || s.kind === "updateItem") && sv.type !== "list") err(path, `"${s.key}" isn't a list`);
      else if (s.kind === "setField" && sv.type !== "object") err(path, `"${s.key}" isn't an object variable`);
      else if ((s.kind === "setField" || (s.kind === "updateItem" && s.field)) && !(sv.fields ?? []).some((f) => f.key === s.field)) err(path, `"${s.key}" has no field "${s.field}"`);
    }
  };
  const nodeById = new Map<string, Node>();
  for (const v of walkProject(p)) nodeById.set(v.node.id, v.node);
  const checkRulesAt = (path: string, rules: Condition[]) => {
    for (const r of rules) {
      if (r.op === "formula") { if (!String(r.value ?? "").trim()) err(path, `Write a formula for the rule`); continue; }
      if (r.source.startsWith("state.") && !state.has(r.source.slice(6).split(".")[0]!)) err(path, `State "${r.source.slice(6)}" doesn't exist`);
      if (!/^(state|field|item|event|response|user|ab)\./.test(r.source)) err(path, `Rule source "${r.source}" should start with state., field., item., event., user. or ab.`);
      else if (r.source.startsWith("ab.")) {
        const e = (p.analytics?.experiments ?? []).find((x) => `ab.${x.key}` === r.source);
        if (!e) err(path, `This rule reads A/B test "${r.source.slice(3)}", which was deleted`);
        else if ((r.op === "is" || r.op === "isNot") && r.value && !e.variants.some((v) => v.key === r.value)) err(path, `${e.name} has no variant "${r.value}"`);
      }
      if (r.source.startsWith("user.") && !authOn) warn(path, `"${r.source}" rules need sign-in turned on (Users)`);
      if (r.source === "user.role" && authOn && r.value && (r.op === "is" || r.op === "isNot") && !p.auth!.roles.includes(r.value)) warn(path, `There's no "${r.value}" role`);
    }
  };
  const walkStepList = (base: string, list: Step[]) => list.forEach((s, j) => {
    const path = `${base}[${j}]`;
    checkStep(path, s, currentAction);
    switch (s.kind) {
      case "if": checkRulesAt(path, s.rules); walkStepList(`${path}.then`, s.then); walkStepList(`${path}.else`, s.else); break;
      case "repeat": if (!String(s.times).trim()) err(path, `Repeat needs a count`); walkStepList(`${path}.steps`, s.steps); break;
      case "wait": if (!(s.ms >= 0)) err(path, `Wait needs a time`); break;
      case "biometric": walkStepList(`${path}.then`, s.then); walkStepList(`${path}.else`, s.else); break;
      case "takePhoto": case "getLocation": {
        if (!s.key) { err(path, s.kind === "takePhoto" ? `Pick the text variable that keeps the photo` : `Pick the object variable that keeps the location`); break; }
        const sv = p.logic.state.find((x) => x.key === s.key);
        if (sv && s.kind === "takePhoto" && sv.type !== "string") err(path, `"${s.key}" needs to be a text variable to hold the photo`);
        if (sv && s.kind === "getLocation" && sv.type !== "object") err(path, `"${s.key}" needs to be an object variable to hold the location`);
        if (s.onError) walkStepList(`${path}.onError`, s.onError);
        break;
      }
      case "sendNotification": if (!s.title.trim()) err(path, `Notifications need a title`); break;
      case "share": if (!s.text?.trim() && !s.url?.trim()) err(path, `Share needs text or a link`); break;
      case "enablePush": if (s.onError) walkStepList(`${path}.onError`, s.onError); break;
      case "apiRequest":
        if (!s.connection && !s.url.trim()) err(path, `API request needs a URL (or pick a saved request)`);
        for (const m of s.map ?? []) if (!state.has(m.key)) err(path, `Response goes into "${m.key}", which doesn't exist`);
        if (s.onError) walkStepList(`${path}.onError`, s.onError);
        break;
      case "dbLoad": case "dbAdd": case "dbUpdate": case "dbDelete": {
        const c = p.data.collections.find((x) => x.id === s.collection);
        const label = s.kind === "dbLoad" ? "Load records" : s.kind === "dbAdd" ? "Add record" : s.kind === "dbUpdate" ? "Change record" : "Delete record";
        if (!c) { err(path, `${label}: pick a collection`); break; }
        if (c.storage !== "wren") err(path, `${label}: "${c.name}" isn't in Wren Database yet (ask Wren Agent to make it live)`);
        const keys = new Set(c.fields.map((f) => f.key));
        if (s.kind === "dbLoad") {
          if (!state.has(s.key) || state.get(s.key)!.type !== "list") err(path, `${label}: pick a list variable for the records`);
          for (const w of s.where ?? []) if (w.field && !keys.has(w.field) && !w.field.startsWith("_")) err(path, `${label}: "${c.name}" has no field "${w.field}"`);
          if (s.sort && !keys.has(s.sort) && !["_created", "_updated"].includes(s.sort)) err(path, `${label}: "${c.name}" has no field "${s.sort}" to sort by`);
        } else if (s.kind === "dbAdd" || s.kind === "dbUpdate") {
          for (const f of s.fields) if (f.key && !keys.has(f.key)) err(path, `${label}: "${c.name}" has no field "${f.key}"`);
          if (s.kind === "dbAdd") for (const f of c.fields.filter((x) => x.required)) if (!s.fields.some((x) => x.key === f.key && x.value.trim())) err(path, `${label}: "${f.label}" is required`);
          if (s.kind === "dbAdd" && s.key && (!state.has(s.key) || state.get(s.key)!.type !== "object")) err(path, `${label}: the new record goes into "${s.key}", which isn't an object variable`);
          if (s.kind === "dbUpdate" && !s.id.trim()) err(path, `${label}: say which record (item.id in a list)`);
        } else if (!s.id.trim()) err(path, `${label}: say which record (item.id in a list)`);
        if (s.onError) walkStepList(`${path}.onError`, s.onError);
        break;
      }
      case "loadOrders":
        if (!p.store?.enabled) { err(path, `Turn the store on (Store) to load orders`); break; }
        if (p.store.orders === "firebase" ? (!authOn || p.auth!.backend !== "firebase") : (!authOn || p.auth!.backend !== "supabase")) err(path, p.store.orders === "firebase" ? `Load my orders with Firebase orders needs Firebase sign-in (Users)` : `Load my orders needs Supabase sign-in (Users)`);
        if (!state.has(s.key) || state.get(s.key)!.type !== "list") err(path, `Pick a list variable for the orders`);
        break;
      case "addToCart": case "updateCart": case "clearCart": case "applyCoupon": case "setShipping": case "checkout":
        if (!p.store?.enabled) { err(path, `Turn the store on (Store) to use ${s.kind === "checkout" ? "Checkout" : "cart steps"}`); break; }
        if (s.kind === "addToCart" && !s.product.trim()) err(path, `Add to cart needs the product (event.id in a product grid)`);
        if (s.kind === "updateCart" && (!s.line.trim() || !s.qty.trim())) err(path, `Change cart line needs the line and how many`);
        if (s.kind === "checkout") {
          if (!p.store.payments.length) err(path, `Switch on a payment provider in Store → Payments`);
          else if (s.provider && !p.store.payments.includes(s.provider)) err(path, `${s.provider} isn't switched on in Store → Payments`);
          if (s.onError) walkStepList(`${path}.onError`, s.onError);
        }
        break;
      case "mcpTool": {
        const c = p.integrations.find((x) => x.id === s.connection && (x.provider ?? x.id) === "mcp");
        if (!c) err(path, `Pick an MCP server for this step`);
        else if (!s.tool) err(path, `Pick a tool from ${c.name ?? "the MCP server"}`);
        else {
          const t = c.mcp?.tools.find((x) => x.name === s.tool);
          if (!t) warn(path, `${c.name ?? "The MCP server"} doesn't list "${s.tool}" any more (Reload tools in Integrations)`);
          else for (const q of t.params) if (q.required && !(s.args ?? []).some((a) => a.key === q.key && a.value.trim())) err(path, `"${s.tool}" needs ${q.key}`);
        }
        for (const m of s.map ?? []) if (m.key && !state.has(m.key)) err(path, `Result goes into "${m.key}", which doesn't exist`);
        if (s.onError) walkStepList(`${path}.onError`, s.onError);
        break;
      }
      case "openModal": case "closeModal":
        if (s.modal && nodeById.get(s.modal)?.type !== "layout.modal") err(path, `That modal was removed`);
        else if (s.kind === "openModal" && !s.modal) err(path, `Pick a modal to open`);
        break;
      case "signIn":
        if (!authOn) err(path, `Sign in needs sign-in turned on (Users)`);
        else if (s.provider && !p.auth!.providers.includes(s.provider)) warn(path, `${providerInfo(s.provider)?.label ?? s.provider} isn't switched on in Users`);
        break;
      case "signOut":
        if (!authOn) err(path, `Sign out needs sign-in turned on (Users)`);
        break;
      case "emitEvent":
        if (!s.event) err(path, `Pick the event to fire`);
        else if (!(p.components ?? []).some((c) => (c.events ?? []).some((e) => e.key === s.event))) warn(path, `No component has a "${s.event}" event`);
        break;
      case "setVariant": {
        const inst = nodeById.get(s.instance);
        const def = inst?.type === "component.instance" ? (p.components ?? []).find((c) => c.id === inst.props.component) : undefined;
        if (!def) err(path, `Pick a component copy to switch`);
        else if (s.variant && !def.variants.some((v) => v.id === s.variant && !v.state)) err(path, `${def.name} has no such variant`);
        break;
      }
    }
  });
  for (const [i, a] of p.logic.actions.entries()) { currentAction = a.id; walkStepList(`logic.actions[${i}].steps`, a.steps); }
  currentAction = "";
  // Triggers
  for (const [i, pg] of p.pages.entries()) for (const [j, t] of (pg.triggers ?? []).entries()) {
    const at = `pages[${i}].triggers[${j}]`;
    if (t.kind === "change" && !String(t.watch ?? "").trim()) warn(at, `Pick what this trigger watches (a variable or a formula)`);
    if (!actions.has(t.action)) err(at, `Trigger runs an action that doesn't exist`);
    if (t.kind === "timer" && !(Number(t.ms) > 0)) err(at, `Timer needs a delay`);
    if (t.kind === "scroll" && !(Number(t.percent) >= 0 && Number(t.percent) <= 100)) err(at, `Scroll depth must be 0-100%`);
  }
  // Visibility rules + form fields
  const FIELD_TYPES = new Set(["element.input", "element.textarea", "element.select", "element.checkbox", "element.radioGroup", "element.toggle", "element.slider", "element.ratingInput", "element.fileUpload", "element.signature"]);
  for (const { node, path } of walkProject(p)) {
    if (node.visibleIf?.length) checkRulesAt(`${path}.visibleIf`, node.visibleIf);
    if (node.type === "layout.form") {
      const seen = new Map<string, number>();
      const stack = [...(node.children ?? [])];
      while (stack.length) {
        const n = stack.shift()!;
        if (n.type === "layout.form") { err(`${path}`, `Forms can't sit inside forms`); continue; }
        if (FIELD_TYPES.has(n.type)) seen.set(String(n.props.name ?? ""), (seen.get(String(n.props.name ?? "")) ?? 0) + 1);
        stack.push(...(n.children ?? []));
      }
      for (const [name, c] of seen) if (c > 1 && name) warn(`${path}`, `${c} fields are called "${name}" in form "${String(node.props.name)}"; only the last one is kept (unless the others are hidden by rules)`);
      if (node.props.multiStep === true && (node.children?.length ?? 0) < 2) warn(`${path}`, `Multi-step forms need at least 2 steps (one child layer per step)`);
    }
  }

  // Users + sign-in
  const a = p.auth;
  if (!authOn) {
    for (const n of authLayers(p)) err(`node.${n.id}`, `${n.type === "block.navbar" ? "The navbar's user menu" : registry.get(n.type)?.label ?? n.type} needs sign-in turned on (Users)`);
    for (const [i, pg] of p.pages.entries()) if (pg.access) err(`pages[${i}].access`, `"${pg.name}" is members-only, but sign-in is off (Users)`);
  } else if (a) {
    const roles = new Set(a.roles);
    if (!a.roles.length) err("auth.roles", "Add at least one role");
    if (roles.size !== a.roles.length) err("auth.roles", "Two roles have the same name");
    if (!roles.has(a.defaultRole)) err("auth.defaultRole", `New members get the "${a.defaultRole}" role, which doesn't exist`);
    const methods = activeFallbacks(a);
    if (!a.providers.length && !methods.length) err("auth.providers", "Pick at least one way to sign in");
    for (const id of a.providers) { const why = providerBlocked(a.backend, id); if (why) err("auth.providers", why); }
    const be = backendInfo(a.backend);
    if (a.backend === "firebase") for (const id of a.providers) if (providerInfo(id)?.firebase === "oidc") warn(`auth.providers.${id}`, `Firebase signs in with ${providerInfo(id)!.label} through a custom OIDC provider ("oidc.${id}", needs Identity Platform). Supabase supports it out of the box.`);
    for (const m of ["password", "magicLink", "emailCode", "phone"] as const) if (a.fallback[m] && !be.supports[m]) warn(`auth.fallback.${m}`, `${be.label} can't do ${m === "emailCode" ? "email codes" : m}, so that option stays hidden`);
    for (const id of a.providers) if (!AUTH_PROVIDERS.some((x) => x.id === id)) err(`auth.providers`, `Unknown sign-in provider "${id}"`);
    const pageAt = (r: string) => p.pages.find((pg) => pg.route === r);
    const sign = pageAt(a.signInRoute);
    if (!sign) err("auth.signInRoute", `Sign-in page "${a.signInRoute}" doesn't exist (Users → Add sign-in pages)`);
    else if (sign.access) err("auth.signInRoute", `The sign-in page can't be members-only`);
    if (!pageAt(a.afterSignIn)) err("auth.afterSignIn", `After sign-in page "${a.afterSignIn}" doesn't exist`);
    if (!pageAt(a.afterSignOut)) err("auth.afterSignOut", `After sign-out page "${a.afterSignOut}" doesn't exist`);
    else if (pageAt(a.afterSignOut)!.access) warn("auth.afterSignOut", `People land on a members-only page after signing out`);
    if (a.resetRoute && !pageAt(a.resetRoute)) err("auth.resetRoute", `Reset page "${a.resetRoute}" doesn't exist`);
    if (methods.includes("password") && !a.resetRoute) warn("auth.resetRoute", `Passwords are on but there's no Reset password page`);
    for (const [i, pg] of p.pages.entries()) for (const r of pg.access?.roles ?? []) if (!roles.has(r)) err(`pages[${i}].access`, `"${pg.name}" is limited to "${r}", which isn't a role`);
    const emails = new Set<string>();
    for (const u of a.testUsers) {
      if (!roles.has(u.role)) warn(`auth.testUsers.${u.id}`, `Test account ${u.name} has the "${u.role}" role, which doesn't exist`);
      if (emails.has(u.email.toLowerCase())) warn(`auth.testUsers.${u.id}`, `Two test accounts use ${u.email}`);
      emails.add(u.email.toLowerCase());
    }
    const conn = authConnected(p);
    if (!conn.connected) warn("auth.backend", `Sign-in isn't connected to ${be.label} yet (${conn.missing.join(", ")}): exported apps run demo sign-in`);
  }

  // Form emails
  let mailing = false;
  for (const { node, path } of walkProject(p)) {
    if (node.type !== "layout.form") continue;
    const st = formEmailSettings(node);
    if (!sendsEmail(st)) continue;
    mailing = true;
    for (const to of splitEmails(node.props.notifyTo)) if (!EMAIL_RE.test(to)) err(`${path}.props.notifyTo`, `"${to}" isn't an email address`);
    if (st.autoReply) {
      const f = fieldsIn(node).find((x) => x.name === st.autoReplyTo);
      if (!f) err(`${path}.props.autoReplyTo`, `Auto-reply goes to the "${st.autoReplyTo}" field, which isn't in form "${st.form}"`);
      else if (f.type !== "element.input") warn(`${path}.props.autoReplyTo`, `Auto-reply field "${st.autoReplyTo}" should be an email input`);
    }
  }
  if (mailing && !p.email?.from?.trim()) warn("email", "Forms send emails: pick a sender in Project settings → Email");
  else if (mailing && p.email && !EMAIL_RE.test(p.email.from.trim())) err("email.from", `"${p.email.from}" isn't an email address`);

  // Assets (v0.8): every "asset:<id>" must still exist
  const assetIds = new Set((p.assets ?? []).map((a) => a.id));
  const missing = (v: unknown) => [...collectAssetRefs(v)].filter((id) => !assetIds.has(id));
  for (const { node, path } of walkProject(p)) {
    if (missing([node.props, node.style, node.responsive]).length) err(path, `${registry.get(node.type)?.label ?? node.type} uses a file that was deleted from Assets`);
    if (node.type === "element.image" && isAssetRef(node.props.src) && !String(node.props.alt ?? "").trim()) warn(`${path}.props.alt`, `Add alt text for ${assetById(p, String(node.props.src).slice(6))?.name ?? "this image"} (screen readers + SEO)`);
    if (node.type === "element.svg" && !sanitizeSvg(String(node.props.svg ?? ""))) err(`${path}.props.svg`, "SVG code needs an <svg> element");
  }
  for (const [i, c] of p.data.collections.entries()) if (missing(c.seed).length) err(`data.collections[${i}]`, `${c.name} has records pointing at deleted files`);
  for (const [i, s] of (p.styles ?? []).entries()) if (missing(s).length) err(`styles[${i}]`, `Class "${s.name}" uses a deleted image`);
  if (missing(p.site).length) err("site", "Site settings point at a deleted file (share image or favicon)");
  for (const [i, pg] of p.pages.entries()) if (missing(pg.meta).length) err(`pages[${i}].meta`, `"${pg.name}" share image was deleted`);
  for (const [i, f] of (p.fonts ?? []).entries()) {
    if (!assetIds.has(f.asset)) err(`fonts[${i}]`, `Font "${f.family}" lost its file`);
    if (!f.family.trim()) err(`fonts[${i}]`, "A font needs a family name");
  }
  for (const i of seoIssues(p)) issues.push(i);
  for (const i of v08bIssues(p)) issues.push(i);
  for (const i of motionIssues(p)) issues.push(i);
  for (const i of v09bIssues(p)) issues.push(i);
  for (const i of storeIssues(p)) issues.push(i);
  for (const i of integrationIssues(p)) issues.push(i);
  for (const i of databaseIssues(p)) issues.push(i);
  for (const i of analyticsIssues(p)) issues.push(i);
  for (const i of flowIssues(p)) issues.push({ level: i.level, path: i.flow ? `backend.${i.flow}` : "logic", message: i.message });

  // Custom code
  for (const [i, c] of p.customCode.entries()) {
    if (c.status === "needs-rewrite") err(`customCode[${i}]`, `Custom code "${c.name}" is written in ${LANGUAGES[c.language]?.label ?? c.language} and needs a rewrite for ${LANGUAGES[p.targets.language].label} before publishing`);
  }
  return issues;
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.level === "error");
