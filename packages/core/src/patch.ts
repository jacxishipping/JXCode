/**
 * v1.3b live edits as small JSON patches. diff(a, b) walks two project snapshots and emits the smallest changed
 * subtrees; arrays of things with ids (pages, layers, variables, products…) are matched by id, so two people editing
 * different layers of the same page never clash, and a layer moved or deleted by someone else is simply skipped.
 * Last writer wins per changed value.
 */
export type Seg = string | number | { id: string };
export type Op = { p: Seg[]; v?: unknown; d?: true } | { p: Seg[]; ids: string[]; rm: string[] };

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const idOf = (x: unknown): string | null => (isObj(x) && typeof x.id === "string" ? x.id : null);
const idList = (a: unknown[]): string[] | null => { const ids = a.map(idOf); return ids.every((x): x is string => x !== null) && new Set(ids).size === ids.length ? ids : null; };
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function diff(a: unknown, b: unknown, path: Seg[] = [], out: Op[] = []): Op[] {
  if (a === b) return out;
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(b)) if (!(k in a) || !same(a[k], b[k])) diff(a[k], b[k], [...path, k], out);
    for (const k of Object.keys(a)) if (!(k in b)) out.push({ p: [...path, k], d: true });
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const ia = idList(a), ib = idList(b);
    if (ia && ib && (ia.length || ib.length)) {
      // Items by id: changed ones patched in place; adds / removes / reorders as one "ids" op with the new items.
      const byA = new Map(a.map((x) => [idOf(x)!, x]));
      const orderChanged = ia.length !== ib.length || ia.some((x, i) => x !== ib[i]);
      if (orderChanged) out.push({ p: path, ids: ib, rm: ia.filter((x) => !ib.includes(x)) });
      for (const x of b) {
        const id = idOf(x)!;
        if (!byA.has(id)) out.push({ p: [...path, { id }], v: x });
        else if (!same(byA.get(id), x)) diff(byA.get(id), x, [...path, { id }], out);
      }
      return out;
    }
    if (a.length === b.length && a.length <= 200 && a.every((x, i) => typeof x === typeof b[i] && isObj(x) === isObj(b[i]))) {
      for (let i = 0; i < b.length; i++) if (!same(a[i], b[i])) diff(a[i], b[i], [...path, i], out);
      return out;
    }
  }
  if (!same(a, b)) out.push({ p: path, v: b === undefined ? null : b });
  return out;
}

const clone = <T,>(x: T): T => (x === undefined ? x : (JSON.parse(JSON.stringify(x)) as T));
/** Apply ops to a copy of `doc` (the original isn't touched). Ops whose target is gone are skipped. */
export function apply<T>(doc: T, ops: Op[]): T {
  const root = { v: clone(doc) as unknown };
  for (const op of ops) {
    const segs: Seg[] = ["v", ...op.p];
    let parent: unknown = root;
    let ok = true;
    for (let i = 0; i < segs.length - 1 && ok; i++) parent = step(parent, segs[i]!, false), ok = parent !== undefined && parent !== null && typeof parent === "object";
    if (!ok) continue;
    const last = segs[segs.length - 1]!;
    if ("ids" in op) {
      const arr = step(parent, last, false);
      if (!Array.isArray(arr)) continue;
      const by = new Map(arr.map((x) => [idOf(x), x]));
      const next: unknown[] = [];
      for (const id of op.ids) if (by.has(id)) next.push(by.get(id)); else next.push({ id, __pending: true });
      // Items only this side has (added here meanwhile) stay, right after the item they followed.
      const listed = new Set(op.ids), gone = new Set(op.rm);
      arr.forEach((x, i) => {
        const id = idOf(x);
        if (id === null || listed.has(id) || gone.has(id)) return;
        let at = next.length;
        for (let j = i - 1; j >= 0; j--) { const k = next.findIndex((y) => idOf(y) === idOf(arr[j])); if (k >= 0) { at = k + 1; break; } if (j === 0) at = 0; }
        if (i === 0) at = 0;
        next.splice(at, 0, x);
      });
      arr.splice(0, arr.length, ...next);
      continue;
    }
    if (typeof last === "object") {
      if (!Array.isArray(parent)) continue;
      const i = parent.findIndex((x) => idOf(x) === last.id);
      if (op.d) { if (i >= 0) parent.splice(i, 1); continue; }
      if (i >= 0) parent[i] = clone(op.v); else continue;
      continue;
    }
    if (Array.isArray(parent) && typeof last === "number") { if (op.d) parent.splice(last, 1); else parent[last] = clone(op.v); continue; }
    if (!isObj(parent)) continue;
    if (op.d) delete parent[String(last)]; else parent[String(last)] = clone(op.v);
  }
  // Placeholders from an "ids" op get filled by the add op that follows; any left over (add lost) are dropped.
  const sweep = (x: unknown): void => {
    if (Array.isArray(x)) { for (let i = x.length - 1; i >= 0; i--) if (isObj(x[i]) && (x[i] as Record<string, unknown>).__pending) x.splice(i, 1); x.forEach(sweep); }
    else if (isObj(x)) Object.values(x).forEach(sweep);
  };
  sweep(root.v);
  return root.v as T;
}
function step(parent: unknown, seg: Seg, _create: boolean): unknown {
  if (typeof seg === "object") return Array.isArray(parent) ? parent.find((x) => idOf(x) === seg.id) : undefined;
  if (Array.isArray(parent)) return parent[seg as number];
  return isObj(parent) ? parent[String(seg)] : undefined;
}
