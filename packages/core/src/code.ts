import type { CodeComponent, CodeProp, Node, Project } from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId } from "./walk.ts";

/** v0.9b code components: your own React (JSX) placed like any layer. The source ships as-is in the export. */

export const CODE_STARTER = (name: string) => `import { useState } from "react";

export default function ${name}({ label = "Clicks", start = 0 }) {
  const [count, setCount] = useState(start);
  return (
    <button className="code-counter" onClick={() => setCount(count + 1)}>
      {label}: {count}
    </button>
  );
}
`;
export const CODE_STARTER_PROPS: CodeProp[] = [{ key: "label", type: "string", default: "Clicks" }, { key: "start", type: "number", default: 0 }];

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
export const codeComponentsOf = (p: Project): CodeComponent[] => p.codeComponents ?? [];
export const codeComponentById = (p: Project, id: unknown) => codeComponentsOf(p).find((c) => c.id === id);

/** "price tag" → "PriceTag", unique among code components, pages and design components. */
export function codeName(p: Project, wanted: string, except?: string): string {
  const raw = wanted.replace(/[^A-Za-z0-9 _]/g, " ").trim().split(/[\s_]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("").replace(/^[^A-Za-z]+/, "");
  const base = raw ? raw[0]!.toUpperCase() + raw.slice(1) : "Widget";
  const taken = new Set([...codeComponentsOf(p).filter((c) => c.id !== except).map((c) => c.name), ...(p.components ?? []).map((c) => c.name.replace(/\W/g, ""))]);
  let name = base, n = 2;
  while (taken.has(name)) name = `${base}${n++}`;
  return name;
}

export function addCodeComponent(p: Project, wanted = "Counter", source?: string, props?: CodeProp[]): { project: Project; id: string } {
  const id = newId("code");
  const name = codeName(p, wanted);
  const c: CodeComponent = { id, name, source: source ?? CODE_STARTER(name), props: props ?? (source ? [] : CODE_STARTER_PROPS) };
  return { id, project: bump({ ...p, codeComponents: [...codeComponentsOf(p), c] }) };
}

export function updateCodeComponent(p: Project, id: string, patch: Partial<Omit<CodeComponent, "id">>): Project {
  return bump({ ...p, codeComponents: codeComponentsOf(p).map((c) => (c.id === id ? { ...c, ...patch, ...(patch.name !== undefined ? { name: codeName(p, patch.name, id) } : {}) } : c)) });
}

/** Deleting a code component removes its copies from every page too. */
export function removeCodeComponent(p: Project, id: string): Project {
  const strip = (n: Node): Node => ({ ...n, ...(n.children ? { children: n.children.filter((c) => !(c.type === "code.component" && c.props.component === id)).map(strip) } : {}) });
  return bump({ ...p, codeComponents: codeComponentsOf(p).filter((c) => c.id !== id), pages: p.pages.map((pg) => ({ ...pg, root: strip(pg.root) })), ...(p.components ? { components: p.components.map((c) => ({ ...c, root: strip(c.root) })) } : {}) });
}

/** Modules a source imports (only "react" works today). */
export function codeImports(source: string): string[] {
  return [...source.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/gm)].map((m) => m[1]!);
}

/** A prop's value for one copy: its own value, else the prop's default. */
export const codePropValue = (prop: CodeProp, values: Record<string, unknown> | undefined) => (values && values[prop.key] !== undefined ? values[prop.key] : prop.default);

export function codeIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const names = new Set<string>();
  codeComponentsOf(p).forEach((c, i) => {
    const path = `codeComponents[${i}]`;
    if (!/^[A-Z][A-Za-z0-9]*$/.test(c.name)) out.push({ level: "error", path, message: `"${c.name}" needs a PascalCase name (like PriceTag)` });
    if (names.has(c.name)) out.push({ level: "error", path, message: `Two code components are called ${c.name}` });
    names.add(c.name);
    if (c.module) { if (!p.codeFiles?.[c.module] && !c.source) out.push({ level: "error", path, message: `${c.name}: its imported file ${c.module} is missing` }); return; }
    if (!/export\s+default\b/.test(c.source)) out.push({ level: "error", path, message: `${c.name}: export the component as the default (export default function ${c.name}…)` });
    for (const m of codeImports(c.source)) if (m !== "react") out.push({ level: "error", path, message: `${c.name} imports "${m}": code components can only import react for now` });
    const keys = new Set<string>();
    for (const prop of c.props) {
      if (!/^[A-Za-z_$][\w$]*$/.test(prop.key)) out.push({ level: "error", path, message: `${c.name}: prop "${prop.key}" isn't a valid name` });
      if (keys.has(prop.key)) out.push({ level: "error", path, message: `${c.name}: two props are called "${prop.key}"` });
      keys.add(prop.key);
    }
  });
  return out;
}
