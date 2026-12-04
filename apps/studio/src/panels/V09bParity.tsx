import { useMemo, useState } from "react";
import { Plus, X, TriangleAlert, ClipboardPaste } from "lucide-react";
import { TAG_GROUPS, createNode, cssRuleIssues, partRule, partsOf, htmlTreeToNodes, newCssRule, setNodeRules, siteOf, stylesheetIssues, tagInfo, toReactAttrs, updateSite, VOID_TAGS, type CssRule, type HtmlTree, type Node, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";

/** Is this layer drawn inside an <svg>? (decides which tags + attributes make sense) */
export function insideSvg(project: Project, id: string): boolean {
  const walk = (n: Node, svg: boolean): boolean | null => {
    if (n.id === id) return svg;
    const tag = n.type === "html.svg" ? "svg" : n.type === "html.element" ? String(n.props.tag ?? "") : "";
    const next = tag === "svg" ? true : tag === "foreignObject" ? false : svg;
    for (const c of n.children ?? []) { const r = walk(c, next); if (r !== null) return r; }
    return null;
  };
  for (const pg of project.pages) { const r = walk(pg.root, false); if (r !== null) return r; }
  for (const c of project.components ?? []) { const r = walk(c.root, false); if (r !== null) return r; }
  return false;
}

/** Tag: type any tag (custom elements too) or pick one. */
export function TagField({ value, onChange, inSvg }: { value: string; onChange: (v: string) => void; inSvg: boolean }) {
  const info = tagInfo(value, inSvg);
  const listId = inSvg ? "nb-svg-tags" : "nb-html-tags";
  const groups = inSvg ? TAG_GROUPS.filter((g) => g.label === "SVG") : TAG_GROUPS.filter((g) => g.label !== "SVG");
  return (
    <Row label="Tag" stack>
      <input className="input mono" aria-label="Tag" list={listId} value={value} spellCheck={false} onChange={(e) => onChange(e.target.value.trim())} />
      <datalist id={listId}>{groups.flatMap((g) => g.tags).map((t) => <option key={t} value={t} />)}</datalist>
      <p className="hint">{info.kind === "invalid" ? `“${value}” can't be used as a tag.` : info.kind === "custom" ? "Custom element: it renders as written (web components, <model-viewer>…)." : info.kind === "text" ? "A text run: just text, no element around it." : VOID_TAGS.has(info.tag) ? `<${info.tag}> never has content inside.` : `<${info.tag}>${inSvg ? " (SVG)" : ""}`}</p>
    </Row>
  );
}

/** Attributes as name/value rows. Anything goes; what can't be kept says why. */
export function AttrsEditor({ node, value, onChange, inSvg }: { node: Node; value: Record<string, string>; onChange: (v: Record<string, string>) => void; inSvg: boolean }) {
  const rows = Object.entries(value);
  const [name, setName] = useState("");
  const tag = node.type === "html.svg" ? "svg" : String(node.props.tag ?? "div");
  const info = tagInfo(tag, inSvg);
  const dropped = useMemo(() => new Map(toReactAttrs(info.tag, info.kind, value).dropped.map((d) => [d.name, d.why])), [info.tag, info.kind, value]);
  const set = (k: string, v: string) => onChange({ ...value, [k]: v });
  const rename = (from: string, to: string) => { const next: Record<string, string> = {}; for (const [k, v] of rows) next[k === from ? to : k] = v; onChange(next); };
  const remove = (k: string) => { const next = { ...value }; delete next[k]; onChange(next); };
  const add = () => { const k = name.trim(); if (!k) return; if (!(k in value)) set(k, ""); setName(""); };
  const hints = inSvg ? ["fill", "stroke", "stroke-width", "d", "transform", "opacity"] : ["id", "class", "href", "title", "role", "aria-label", "data-", "style"];
  return (
    <div className="attrs">
      <div className="attrs__title">Attributes</div>
      {rows.map(([k, v]) => (
        <div key={k} className={`attr-row${dropped.has(k) ? " is-dropped" : ""}`}>
          <input className="input mono attr-row__k" aria-label={`Attribute name ${k}`} defaultValue={k} spellCheck={false} onBlur={(e) => { const to = e.target.value.trim(); if (to && to !== k) rename(k, to); }} />
          <input className="input mono attr-row__v" aria-label={`Attribute ${k}`} value={v} spellCheck={false} onChange={(e) => set(k, e.target.value)} />
          <button type="button" className="attr-row__x" aria-label={`Remove ${k}`} onClick={() => remove(k)}><X size={13} strokeWidth={2.6} /></button>
          {dropped.has(k) && <p className="attr-row__why"><TriangleAlert size={12} strokeWidth={2.4} /> Skipped: {dropped.get(k)}</p>}
        </div>
      ))}
      <div className="attr-add">
        <input className="input mono" aria-label="New attribute" placeholder={inSvg ? "fill, d, stroke…" : "id, href, aria-label…"} value={name} spellCheck={false} list="nb-attr-hints" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <datalist id="nb-attr-hints">{hints.map((h) => <option key={h} value={h} />)}</datalist>
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={add} disabled={!name.trim()}>Add</Button>
      </div>
      <p className="hint attrs__hint">Any attribute works: id, class, href, aria-*, data-*, style, SVG paths. Events go through actions instead of onclick.</p>
    </div>
  );
}

/** Add an element inside this one (SVG shapes inside an <svg>). */
export function HtmlChildAdder({ node, inSvg }: { node: Node; inSvg: boolean }) {
  const tag = node.type === "html.svg" ? "svg" : String(node.props.tag ?? "div");
  const childSvg = tag === "svg" ? true : tag === "foreignObject" ? false : inSvg;
  const info = tagInfo(tag, inSvg);
  const [pick, setPick] = useState(childSvg ? "circle" : "div");
  if (VOID_TAGS.has(info.tag) || info.kind === "text") return null;
  const seeds: Record<string, Record<string, string>> = {
    circle: { cx: "60", cy: "60", r: "30", fill: "#FF9F0A" }, rect: { x: "20", y: "20", width: "80", height: "50", rx: "10", fill: "#34C759" },
    ellipse: { cx: "60", cy: "60", rx: "40", ry: "24", fill: "#AF52DE" }, line: { x1: "10", y1: "10", x2: "110", y2: "110", stroke: "#1C1E26", "stroke-width": "4" },
    path: { d: "M10 80 Q 60 10 110 80", stroke: "#0A84FF", "stroke-width": "6", fill: "none", "stroke-linecap": "round" },
    polygon: { points: "60,10 110,100 10,100", fill: "#FF2D55" }, text: { x: "60", y: "66", "text-anchor": "middle", fill: "#1C1E26" }, g: {},
  };
  const options = childSvg ? ["circle", "rect", "ellipse", "line", "path", "polygon", "text", "g", "linearGradient", "defs"] : ["div", "p", "span", "a", "h2", "ul", "li", "img", "button", "table", "details", "#text"];
  const add = () => {
    const kid = createNode("html.element", { props: { tag: pick, attrs: seeds[pick] ?? {}, text: pick === "text" ? "Text" : pick === "#text" ? "Text" : !childSvg && !VOID_TAGS.has(pick) && pick !== "ul" && pick !== "table" ? "New element" : "" } });
    const st = useStudio.getState();
    st.commit((p) => insertNodeAt(p, node.id, kid), { select: kid.id });
  };
  return (
    <Row label="Insert">
      <span className="row-inline">
        <select className="input mono" aria-label="Element to add inside" value={pick} onChange={(e) => setPick(e.target.value)}>{options.map((o) => <option key={o} value={o}>{o === "#text" ? "text run" : `<${o}>`}</option>)}</select>
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={add}>Add</Button>
      </span>
    </Row>
  );
}

function insertNodeAt(p: Project, parentId: string, kid: Node): Project {
  const map = (n: Node): Node => (n.id === parentId ? { ...n, children: [...(n.children ?? []), kid] } : n.children ? { ...n, children: n.children.map(map) } : n);
  return { ...p, pages: p.pages.map((pg) => ({ ...pg, root: map(pg.root) })), components: p.components?.map((c) => ({ ...c, root: map(c.root) })) };
}

// ---------------------------------------------------------------- paste HTML / SVG

/** DOM (from DOMParser) → the plain tree the importer reads. Templates bring their content along. */
function domTree(el: Element): HtmlTree {
  const kids = el.localName === "template" ? [...(el as HTMLTemplateElement).content.childNodes] : [...el.childNodes];
  return {
    tag: el.localName,
    attrs: Object.fromEntries([...el.attributes].map((a) => [a.name, a.value])),
    children: kids.flatMap((n) => (n.nodeType === 1 ? [domTree(n as Element)] : n.nodeType === 3 ? [n.nodeValue ?? ""] : [])),
  };
}

/** Markup → the plain trees the importer reads (head styles come along as a <style> element). Agents use it too. */
export function markupRoots(src: string): { roots: (HtmlTree | string)[]; headScripts: number } {
  const doc = new DOMParser().parseFromString(/<html[\s>]|<body[\s>]|<head[\s>]/i.test(src) ? src : `<!doctype html><body>${src}</body>`, "text/html");
  const roots: (HtmlTree | string)[] = [];
  const headCss = [...doc.head.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n").trim();
  if (headCss) roots.push({ tag: "style", attrs: {}, children: [headCss] });
  for (const n of doc.body.childNodes) {
    if (n.nodeType === 1) roots.push(domTree(n as Element));
    else if (n.nodeType === 3 && (n.nodeValue ?? "").trim()) roots.push(n.nodeValue ?? "");
  }
  return { roots, headScripts: doc.head.querySelectorAll("script").length };
}

/** Parse markup into layers. */
export function importMarkup(src: string): { nodes: Node[]; skipped: string[] } {
  const { roots, headScripts } = markupRoots(src);
  // Body scripts are reported by the importer; head ones never reach it.
  const skipped = Array.from({ length: headScripts }, () => "<script>");
  const res = htmlTreeToNodes(roots, (type, props, children) => createNode(type, { props, children }));
  return { nodes: res.nodes, skipped: [...skipped, ...res.skipped] };
}

export function HtmlImportSheet({ onDone }: { onDone: () => void }) {
  const [src, setSrc] = useState("");
  const [note, setNote] = useState("");
  const go = () => {
    const { nodes, skipped } = importMarkup(src);
    if (!nodes.length) { setNote("Nothing to add: paste some HTML or SVG markup."); return; }
    useStudio.getState().addNodes(nodes);
    setNote("");
    setSrc("");
    useStudio.getState().flash(`Added ${nodes.length} layer${nodes.length === 1 ? "" : "s"} from HTML${skipped.length ? ` · skipped ${skipped.length} (${[...new Set(skipped)].slice(0, 3).join(", ")})` : ""}`);
    onDone();
  };
  return (
    <div className="html-import">
      <p className="hint">Paste HTML or SVG: a snippet, a whole page, or SVG copied from a design tool. Every element becomes a layer you can edit, with its tags, attributes and text kept as they are. Scripts and onclick-style handlers are left out (use actions).</p>
      <TextInput ariaLabel="HTML to import" value={src} onChange={setSrc} multiline rows={12} mono placeholder={'<section class="hero">\n  <h1>Hello</h1>\n  <p>Paste anything…</p>\n</section>'} />
      {note && <p className="hint hint--warn">{note}</p>}
      <div className="html-import__go"><Button kind="filled" size="md" icon={<ClipboardPaste size={16} strokeWidth={2.4} />} disabled={!src.trim()} onClick={go}>Add to page</Button></div>
    </div>
  );
}

// ---------------------------------------------------------------- CSS rules (per layer) + site stylesheet

const RULE_PRESETS: { label: string; rule: Partial<Omit<CssRule, "id">> }[] = [
  { label: ":hover", rule: { selector: "&:hover", css: "" } },
  { label: ":focus-visible", rule: { selector: "&:focus-visible", css: "outline: 2px solid currentColor;\noutline-offset: 3px;" } },
  { label: "::before", rule: { selector: "&::before", css: 'content: "";\nposition: absolute;\ninset: 0;' } },
  { label: "::after", rule: { selector: "&::after", css: 'content: "";' } },
  { label: "Children", rule: { selector: "& > *", css: "" } },
  { label: "Odd rows", rule: { selector: "& > :nth-child(odd)", css: "background: rgba(0, 0, 0, .04);" } },
  { label: "Phone", rule: { selector: "&", at: "@media (max-width: 599px)", css: "" } },
  { label: "Dark mode", rule: { selector: "&", at: "@media (prefers-color-scheme: dark)", css: "" } },
  { label: "Empty", rule: { selector: "&", css: "" } },
];
const SELECTOR_HINTS = ["&:hover", "&:active", "&:focus-within", "&::before", "&::after", "&::placeholder", "&::selection", "& > *", "& > :first-child", "& > :last-child", "& p", "& a:hover", ".dark &", "&[aria-expanded=true]", "&:not(:last-child)"];
const AT_HINTS = ["@media (max-width: 599px)", "@media (max-width: 1023px)", "@media (min-width: 1200px)", "@media (prefers-color-scheme: dark)", "@media (prefers-reduced-motion: reduce)", "@media (hover: hover)", "@container (min-width: 480px)", "@supports (backdrop-filter: blur(1px))"];

/** Extra CSS rules off this layer: states, pseudo-elements, children, at-rules. */
export function CssRulesEditor({ node }: { node: Node }) {
  const rules = node.rules ?? [];
  const save = (next: CssRule[], key: string) => useStudio.getState().commit((p) => setNodeRules(p, node.id, next), { coalesce: `rules:${node.id}:${key}` });
  const patch = (id: string, field: "selector" | "at" | "css", v: string) => save(rules.map((r) => (r.id === id ? { ...r, [field]: v } : r)), `${id}:${field}`);
  return (
    <Group title="CSS rules" footer={<>“&amp;” is this layer: <code>&amp;:hover</code>, <code>&amp;::before</code>, <code>&amp; &gt; p</code>, <code>.dark &amp;</code>. A selector without &amp; targets what's inside. Rules come last, so they win.</>}>
      <datalist id="nb-css-sel">{SELECTOR_HINTS.map((h) => <option key={h} value={h} />)}</datalist>
      <datalist id="nb-css-at">{AT_HINTS.map((h) => <option key={h} value={h} />)}</datalist>
      {rules.map((r) => {
        const issues = cssRuleIssues(r);
        return (
          <div key={r.id} className={`css-rule${issues.length ? " has-issue" : ""}`} data-rule={r.id}>
            <div className="css-rule__head">
              <input className="input mono" aria-label="Rule selector" list="nb-css-sel" spellCheck={false} value={r.selector} onChange={(e) => patch(r.id, "selector", e.target.value)} />
              <button type="button" className="attr-row__x" aria-label="Remove rule" onClick={() => save(rules.filter((x) => x.id !== r.id), `rm:${r.id}`)}><X size={13} strokeWidth={2.6} /></button>
            </div>
            <input className="input mono css-rule__at" aria-label="Rule condition" list="nb-css-at" spellCheck={false} placeholder="Always (or @media …, @container …)" value={r.at ?? ""} onChange={(e) => patch(r.id, "at", e.target.value)} />
            <textarea className="input input--area mono" aria-label="Rule declarations" rows={3} spellCheck={false} placeholder="property: value;" value={r.css} onChange={(e) => patch(r.id, "css", e.target.value)} />
            {issues.map((m) => <p key={m} className="hint hint--warn"><TriangleAlert size={12} strokeWidth={2.4} /> {m}</p>)}
          </div>
        );
      })}
      {partsOf(node.type).length > 0 && (
        <div className="css-rule__add css-rule__parts" role="group" aria-label="Style a part of this layer">
          <span className="hint">Style a part:</span>
          {partsOf(node.type).map((x) => (
            <button key={x.id} type="button" className="chip" data-part={x.id} title={x.selector} onClick={() => { const r = partRule(node.type, x.id); if (r) save([...rules, r], `part:${x.id}:${rules.length}`); }}>{x.label}</button>
          ))}
        </div>
      )}
      <div className="css-rule__add" role="group" aria-label="Add a CSS rule">
        {RULE_PRESETS.map((x) => (
          <button key={x.label} type="button" className="chip" onClick={() => save([...rules, newCssRule(x.rule)], `add:${rules.length}`)}>{x.label === "Empty" ? "+ Rule" : x.label}</button>
        ))}
      </div>
    </Group>
  );
}

/** Project settings → Code: one stylesheet for the whole site. */
export function SiteStylesheet() {
  const project = useStudio((s) => s.project)!;
  const css = siteOf(project).css ?? "";
  const issues = useMemo(() => stylesheetIssues(css), [css]);
  return (
    <Group title="Site stylesheet" footer="Plain CSS for the whole site: selectors, @keyframes, @font-face, @layer, @media. It loads after everything else, on the canvas and in the export (src/styles/site.css).">
      <TextInput ariaLabel="Site stylesheet" mono multiline rows={10} value={css} onChange={(v) => useStudio.getState().commit((p) => updateSite(p, { css: v || undefined }), { coalesce: "site:css" })} placeholder={".hero h1 {\n  text-wrap: balance;\n}\n\n@keyframes float {\n  50% { translate: 0 -6px; }\n}"} />
      {issues.map((m) => <p key={m} className="hint hint--warn css-issue"><TriangleAlert size={12} strokeWidth={2.4} /> {m}</p>)}
    </Group>
  );
}
