import { friendlyHtml } from "./Layers.tsx";
import { geocode } from "../../../../packages/compiler-react/runtime/map.tsx";
import { randomStarter } from "../../../../packages/core/src/starter.ts";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Shuffle, Trash2, X, MousePointer2, Monitor, Tablet, Smartphone, Play, Component as ComponentIcon, Unlink, PencilRuler, Diamond, Database,
  Group as GroupIcon, CopyPlus, Search, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter } from "lucide-react";
import { OPTION_PROPS, pickableVariants, stateVariant, classStyle, classUsage, type StyleClass, ICON_NAMES, emailProvider,
  addAction, coreRegistry, effectiveStyle, findNode, componentOf, propDefault, itemCollectionFor, itemSourceFor, setBinding, instancesOf, renameComponent, renameVariant, removeVariant,
  updateComponentProp, removeComponentProp, deleteComponent, enclosingForm, fieldsIn, isFieldType, setVisibility,
  type AppearPreset, type Breakpoint, type ComponentDef, type ComponentPropType, type Node, type Project, type StyleValue, type PropSpec, type StyleTokens, type Action,
} from "../../../../packages/core/src/index.ts";
import { BlockIcon } from "../ui/icons.tsx";
import { Button, Group, Row, Segmented, Select, Slider, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { SizeInput, SpaceField } from "./V09bSize.tsx";
import { SvgIcon } from "../runtime/Renderer.tsx";
import { useStudio, editingComponent } from "../state.ts";
import { RulesEditor, type RuleSource } from "./RulesEditor.tsx";
import { userSources } from "./LogicPage.tsx";
import { AssetField, AssetPickerModal } from "./Assets.tsx";
import { FontPicker } from "./FontPicker.tsx";
import { assetText } from "../assets.ts";
import { sanitizeSvg, svgColors, type AssetKind } from "../../../../packages/core/src/index.ts";
import { cascadeStyle, setDisabledRules, translateProject, type ShadowLayer } from "../../../../packages/core/src/index.ts";
import { ComponentExtras, InstanceWiring } from "./V08bComponents.tsx";
import { EasingPicker, MotionEffects, SplitRows, appearOptions } from "./V09aMotion.tsx";
import { AllCssGroup, BreakpointFxBanner, MotionPlus, useFxView } from "./V10eMotion.tsx";
import { AttrsEditor, CssRulesEditor, HtmlChildAdder, TagField, insideSvg } from "./V09bParity.tsx";
import { FormulaBinding, StyleFormulas, formulaSeed } from "./V09bLogic.tsx";
import { CodeValues } from "./V09bCode.tsx";
import { VOID_TAGS } from "../../../../packages/core/src/index.ts";
import { ANIMATION_TEMPLATES, addAnimation, animationById, setEffects } from "../../../../packages/core/src/index.ts";
import { setComponentMotion, setVariantTransition, springDuration } from "../../../../packages/core/src/index.ts";
import { SPLIT_TYPES } from "../../../../packages/compiler-react/src/css.ts";
import { AxesEditor, BreakpointChips, FluidSize, GridAreaPicker, GridAreasEditor, MaskEditor, ShadowsEditor, breakpointNote, deviceName, familyFor } from "./V08bStyle.tsx";

/** URL props that can take an uploaded file. */
const URL_ASSETS: Record<string, AssetKind[]> = { "element.video:src": ["video"], "element.link:href": ["file", "image", "svg", "video"] };

/** SVG code with a "pick from Assets" shortcut. */
function SvgCodeField({ label, value, onChange }: { label: string; value: string; onChange: (v: unknown) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Row label={label} stack>
      <TextInput ariaLabel={label} value={value} onChange={onChange} multiline rows={5} mono />
      <button type="button" className="link-btn" onClick={() => setOpen(true)}>Replace with an uploaded SVG</button>
      <AssetPickerModal open={open} onClose={() => setOpen(false)} kinds={["svg"]} title="Choose an SVG" onPick={async (ref) => { const t = await assetText(ref.slice(6)); if (t) onChange(t); }} />
    </Row>
  );
}

/** One color picker per color the SVG uses. */
function SvgColors({ node, project, onChange }: { node: Node; project: Project; onChange: (v: unknown) => void }) {
  const found = svgColors(sanitizeSvg(String(node.props.svg ?? "")));
  const map = (node.props.colors && typeof node.props.colors === "object" ? node.props.colors : {}) as Record<string, string>;
  if (node.props.useTextColor) return <p className="hint">Painted with the layer's text color (Style → Typography → Color).</p>;
  if (!found.length) return <p className="hint">This SVG has no colors to change.</p>;
  return (
    <div className="svg-colors" aria-label="SVG colors">
      {found.map((c) => (
        <Row key={c} label={<span className="svg-colors__from"><span className="color-field__dot" style={{ background: c }} />{c.toUpperCase()}</span>} stack>
          <ColorPicker label={`Replace ${c}`} value={map[c] ?? c} project={project} onChange={(to) => { const next = { ...map }; if (!to || to === c) delete next[c]; else next[c] = to; onChange(next); }} />
        </Row>
      ))}
      {Object.keys(map).length > 0 && <button type="button" className="link-btn" onClick={() => onChange({})}>Reset colors</button>}
    </div>
  );
}

const COLOR_KEYS = ["primary", "secondary", "accent", "background", "surface", "text", "muted", "border", "onPrimary"] as const;

export function Inspector() {
  const raw = useStudio((s) => s.project)!;
  const editLocale = useStudio((s) => s.editLocale);
  // Translating: show that language's text (edits save as translations); everything else is shared.
  const project = useMemo(() => (editLocale ? translateProject(raw, editLocale) : raw), [raw, editLocale]);
  const selectedId = useStudio((s) => s.selectedId);
  const hit = selectedId ? findNode(project, selectedId) : undefined;
  const comp = useStudio((s) => editingComponent(s));
  const extra = useStudio((s) => s.extra);
  if (!hit && comp) return <ComponentSettings def={comp} project={project} />;
  if (!hit) {
    return (
      <div className="inspector-empty">
        <div className="inspector-empty__icon"><MousePointer2 size={26} strokeWidth={2} /></div>
        <h3>Nothing selected</h3>
        <p>Tap anything on the canvas to edit it. Add new blocks from the library.</p>
      </div>
    );
  }
  const multi = extra.length > 0 ? <MultiBar /> : null;
  if (hit.node.type === "component.slot") return <SlotInspector key={hit.node.id} node={hit.node} project={project} />;
  const lang = editLocale ? <p className="insp-lang">Editing <strong>{project.i18n?.locales.find((l) => l.code === editLocale)?.name ?? editLocale}</strong>: text you change here is saved as a translation. Layout, styles and settings are shared by every language.</p> : null;
  if (hit.node.type === "component.instance") return <>{multi}{lang}<InstanceInspector key={hit.node.id} node={hit.node} project={project} /></>;
  return <>{multi}{lang}<NodeInspector key={hit.node.id} node={hit.node} project={project} isRootChild={!!hit.parent} /></>;
}

type Edge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hdist" | "vdist";
const align = (edge: Edge) => window.dispatchEvent(new CustomEvent("nb-align", { detail: { edge } }));

function AlignRow({ distribute }: { distribute?: boolean }) {
  const b = (edge: Edge, title: string, I: typeof AlignStartVertical) => <button key={edge} type="button" title={title} aria-label={title} onClick={() => align(edge)}><I size={16} strokeWidth={2.2} /></button>;
  return (
    <div className="align-row" role="toolbar" aria-label="Align">
      {b("left", "Align left", AlignStartVertical)}{b("hcenter", "Align center", AlignCenterVertical)}{b("right", "Align right", AlignEndVertical)}
      <span className="align-row__sep" />
      {b("top", "Align top", AlignStartHorizontal)}{b("vcenter", "Align middle", AlignCenterHorizontal)}{b("bottom", "Align bottom", AlignEndHorizontal)}
      {distribute && <><span className="align-row__sep" />{b("hdist", "Distribute horizontally", AlignHorizontalDistributeCenter)}{b("vdist", "Distribute vertically", AlignVerticalDistributeCenter)}</>}
    </div>
  );
}

function MultiBar() {
  const extra = useStudio((s) => s.extra);
  const st = useStudio.getState();
  return (
    <div className="multi-bar">
      <div className="multi-bar__head"><strong>{extra.length + 1} layers selected</strong><span>Style and effects edits apply to all of them.</span></div>
      <div className="insp-actions">
        <button type="button" onClick={st.groupSelection} title="Group in a stack (Ctrl+G)"><GroupIcon size={16} strokeWidth={2.4} /><span>Group</span></button>
        <button type="button" onClick={st.duplicateSelection} title="Duplicate (Ctrl+D)"><CopyPlus size={16} strokeWidth={2.4} /><span>Duplicate</span></button>
        <button type="button" onClick={() => st.select(st.selectedId)} title="Keep only the last one"><X size={16} strokeWidth={2.4} /><span>Just one</span></button>
        <button type="button" className="danger" onClick={st.removeSelection} title="Delete all"><Trash2 size={16} strokeWidth={2.4} /><span>Delete</span></button>
      </div>
      <AlignRow distribute />
    </div>
  );
}

type Tab = "content" | "style" | "effects";
let lastTab: Tab = "content";

function NodeInspector({ node, project }: { node: Node; project: Project; isRootChild: boolean }) {
  const def = coreRegistry.get(node.type)!;
  const { setProps, setBind, nudge, duplicate, remove, rename } = useStudio.getState();
  const props = Object.entries(def.props);
  const [tab, setTabState] = useState<Tab>(props.length ? lastTab : "style");
  const setTab = (t: Tab) => { lastTab = t; setTabState(t); };

  return (
    <div className="inspector">
      <header className="insp-head">
        <BlockIcon type={node.type} size={20} />
        <div className="insp-head__text">
          <input className="insp-name" aria-label="Layer name" value={node.name ?? def.label} onChange={(e) => rename(node.id, e.target.value === def.label ? "" : e.target.value)} />
          <p>{node.type === "html.element" || node.type === "html.svg" ? `${friendlyHtml(node.type === "html.svg" ? "svg" : String(node.props.tag ?? "div"), node.props.attrs as Record<string, string> | undefined)} · <${node.type === "html.svg" ? "svg" : String(node.props.tag ?? "div")}>` : def.description}</p>
        </div>
      </header>
      <div className="insp-actions">
        <button type="button" onClick={() => nudge(node.id, -1)} title="Move up"><ArrowUp size={16} strokeWidth={2.4} /><span>Up</span></button>
        <button type="button" onClick={() => nudge(node.id, 1)} title="Move down"><ArrowDown size={16} strokeWidth={2.4} /><span>Down</span></button>
        <button type="button" onClick={() => duplicate(node.id)} title="Duplicate"><Copy size={16} strokeWidth={2.4} /><span>Copy</span></button>
        <button type="button" className="danger" onClick={() => remove(node.id)} title="Delete"><Trash2 size={16} strokeWidth={2.4} /><span>Delete</span></button>
      </div>
      <div className="insp-tabs">
        <Segmented<Tab> id="insp-tab" value={tab} onChange={setTab} options={[
          ...(props.length ? [{ value: "content" as Tab, label: "Content" }] : []),
          { value: "style", label: "Style" },
          { value: "effects", label: "Effects" },
        ]} />
      </div>

      {tab === "content" && props.length > 0 && (() => {
        const shown = props.filter(([, spec]) => !spec.dependsOn || !!node.props[spec.dependsOn]);
        const editor = ([key, spec]: (typeof props)[number]) => (
          <PropEditor key={key} name={key} spec={spec} node={node} project={project}
            onChange={(v) => setProps(node.id, { [key]: v })}
            onBind={(path) => setBind(node.id, key, path)} />
        );
        const sections = [...new Set(shown.map(([, sp]) => sp.group).filter(Boolean) as string[])];
        return <>
          <Group>{shown.filter(([, sp]) => !sp.group).map(editor)}</Group>
          {sections.map((g) => <Group key={g} title={g} footer={g === "Emails" ? <EmailFooter project={project} /> : undefined}>{shown.filter(([, sp]) => sp.group === g).map(editor)}</Group>)}
        </>;
      })()}
      {tab === "content" && node.type === "layout.form" && <FormInbox node={node} project={project} />}
      {tab === "content" && node.type === "element.button" && <DisabledRules node={node} project={project} />}
      {tab === "content" && <VisibilityRules node={node} project={project} />}
      {tab === "content" && <ExposeVisibility node={node} />}
      {tab === "content" && <p className="hint center">Tip: double-click text on the canvas to edit it in place.</p>}
      {tab === "style" && !props.length && <VisibilityRules node={node} project={project} />}
      {tab === "style" && !props.length && <ExposeVisibility node={node} />}
      {tab === "style" && <StyleEditor node={node} project={project} />}
      {tab === "effects" && <EffectsEditor node={node} project={project} />}

      <div className="insp-meta">{node.type} · {node.id}</div>
    </div>
  );
}

/** What a layer's "Show when" rules can test: fields of its form, CMS item fields, variables. */
function nodeRuleSources(project: Project, node: Node): RuleSource[] {
  const out: RuleSource[] = [];
  const form = enclosingForm(project, node.id);
  if (form) for (const f of fieldsIn(form)) if (!(isFieldType(node.type) && String(node.props.name ?? "") === f.name)) out.push({ value: `field.${f.name}`, label: `Field · ${f.label}`, options: f.options, boolish: f.type === "element.checkbox" || f.type === "element.toggle" });
  const src = itemSourceFor(project, node.id);
  if (src?.kind === "var") for (const fl of src.sv.fields ?? []) out.push({ value: `item.${fl.key}`, label: `Item · ${fl.label ?? fl.key}`, boolish: fl.type === "boolean" });
  const col = src?.kind === "var" ? undefined : itemCollectionFor(project, node.id);
  if (col) for (const fl of col.fields) out.push({ value: `item.${fl.key}`, label: `${col.name} · ${fl.label}`, boolish: fl.type === "boolean" });
  for (const v of project.logic.state) {
    if (v.type === "object") for (const fl of v.fields ?? []) out.push({ value: `state.${v.key}.${fl.key}`, label: `Variable · ${v.key}.${fl.key}`, boolish: fl.type === "boolean" });
    else out.push({ value: `state.${v.key}`, label: `Variable · ${v.key}`, boolish: v.type === "boolean" });
  }
  out.push(...userSources(project));
  // v1.0l A/B tests: show a layer only for one variant.
  for (const e of project.analytics?.experiments ?? []) out.push({ value: `ab.${e.key}`, label: `Experiment · ${e.name}`, options: e.variants.map((v) => v.key) });
  return out;
}

/** Form → Emails: who sends them + the template tips. */
function EmailFooter({ project }: { project: Project }) {
  const m = project.email;
  const info = m ? emailProvider(m.provider) : undefined;
  return (
    <span>
      {m?.from && info ? `Sent with ${info.label}${info.auth === "oauth" ? " (OAuth)" : ""} from ${m.from}. ` : "Pick how emails are sent: "}
      <button type="button" className="link-btn" onClick={() => useStudio.getState().setSheet("settings")}>{m?.from ? "Change" : "Email settings"}</button>
      {". Use {name} for an answer, {fields} for all of them."}
    </span>
  );
}

function VisibilityRules({ node, project }: { node: Node; project: Project }) {
  const pageId = useStudio((s) => s.pageId);
  const root = pageId.startsWith("cmp:") ? componentOf(project, pageId.slice(4))?.root.id : project.pages.find((p) => p.id === pageId)?.root.id;
  if (node.id === root) return null;
  const rules = node.visibleIf ?? [];
  const set = (r: typeof rules, m: "all" | "any", c?: boolean) => useStudio.getState().commit((p) => setVisibility(p, node.id, r, m), c ? { coalesce: `vis:${node.id}` } : undefined);
  return (
    <Group title="Show when" footer={rules.length ? "Rules run in Preview and the published app. The canvas keeps showing the layer so you can edit it." : "Show this layer only when a form answer, a variable or a CMS field matches."}>
      <div className="pad"><RulesEditor id={`vis-${node.id}`} rules={rules} match={node.visibleMatch ?? "all"} sources={nodeRuleSources(project, node)} onChange={set} empty="Always shown." /></div>
    </Group>
  );
}

function DisabledRules({ node, project }: { node: Node; project: Project }) {
  const rules = node.disabledIf ?? [];
  const set = (r: typeof rules, m: "all" | "any", c?: boolean) => useStudio.getState().commit((p) => setDisabledRules(p, node.id, r, m), c ? { coalesce: `dis:${node.id}` } : undefined);
  return (
    <Group title="Disabled when" footer={rules.length ? "In Preview and the published app the button greys out (Effects → Disabled styles it) while these match." : "Grey the button out until something is true, like a checkbox ticked or a cart not empty."}>
      <div className="pad"><RulesEditor id={`dis-${node.id}`} rules={rules} match={node.disabledMatch ?? "all"} sources={nodeRuleSources(project, node)} onChange={set} empty="Always clickable." /></div>
    </Group>
  );
}

function FormInbox({ node, project }: { node: Node; project: Project }) {
  const name = String(node.props.name ?? "Form") || "Form";
  const n = (project.data.submissions ?? []).filter((x) => x.form === name).length;
  const fields = fieldsIn(node).length;
  return (
    <Group title="Submissions" footer={node.props.multiStep === true ? "Multi-step: each child layer is one step. Select something inside a step to open that step on the canvas." : "Every field inside the form is sent together. Fields hidden by rules are skipped."}>
      <Row label={`${fields} field${fields === 1 ? "" : "s"} · ${n} entr${n === 1 ? "y" : "ies"}`}>
        <Button kind="tinted" size="sm" onClick={() => { const st = useStudio.getState(); st.setDataSel({ kind: "form", id: name }); st.setWorkspace("data"); }}>Open inbox</Button>
      </Row>
    </Group>
  );
}

/** Data a prop can connect to: CMS item fields (inside a Collection list / on a CMS page), state, collections. */
function bindSources(project: Project, spec: PropSpec, nodeId?: string) {
  const out: { value: string; label: string }[] = [];
  if (spec.type === "binding") {
    for (const c of project.data.collections) out.push({ value: `data.${c.id}`, label: `Collection: ${c.name}` });
    for (const s of project.logic.state.filter((s) => s.type === "list")) out.push({ value: `state.${s.key}`, label: `State: ${s.key}` });
    return out;
  }
  // Repeater rows: the item's fields (or the item itself) + its row number.
  const fits = (t: string | undefined) => (spec.type === "number" ? t === "number" : spec.type === "boolean" ? t === "boolean" : spec.type === "image" || spec.type === "url" ? t === "string" : true);
  const src = nodeId ? itemSourceFor(project, nodeId) : undefined;
  if (src?.kind === "var") {
    const sv = src.sv;
    if ((sv.item ?? "object") === "object") { for (const f of sv.fields ?? []) if (fits(f.type)) out.push({ value: `item.${f.key}`, label: `Item: ${f.label ?? f.key}` }); }
    else if (fits(sv.item)) out.push({ value: "item", label: `Item (${sv.key})` });
    if (spec.type === "string" || spec.type === "text" || spec.type === "number") out.push({ value: "index", label: "Row number (from 0)" });
  }
  const col = nodeId && src?.kind !== "var" ? itemCollectionFor(project, nodeId) : undefined;
  if (col) {
    const want = spec.type === "image" ? ["image", "url"] : spec.type === "number" ? ["number", "currency"] : null;
    for (const f of col.fields) if (!want || want.includes(f.type)) out.push({ value: `item.${f.key}`, label: `${col.name.replace(/s$/, "")}: ${f.label}` });
  }
  for (const s of project.logic.state.filter((s) => s.type !== "list")) {
    if (s.type === "object") { for (const f of s.fields ?? []) if (fits(f.type)) out.push({ value: `state.${s.key}.${f.key}`, label: `State: ${s.key}.${f.key}` }); }
    else out.push({ value: `state.${s.key}`, label: `State: ${s.key}` });
  }
  return out;
}

const EXPOSABLE: Partial<Record<PropSpec["type"], ComponentPropType>> = { string: "text", text: "text", image: "image", route: "link", number: "number", icon: "icon" };

/** "◆" button: turn a master's prop into a component prop. */
function ExposeButton({ node, name, spec }: { node: Node; name: string; spec: PropSpec }) {
  const project = useStudio((s) => s.project)!;
  const pageId = useStudio((s) => s.pageId);
  const def = pageId.startsWith("cmp:") ? componentOf(project, pageId.slice(4)) : undefined;
  const type = spec.type === "enum" ? (OPTION_PROPS[node.type]?.includes(name) ? "option" : undefined) : EXPOSABLE[spec.type];
  if (!def || !type || findNode(project, node.id)?.pageId !== pageId) return null;
  const prop = def.props.find((x) => x.targets.some((t) => t.nodeId === node.id && t.path === name && t.kind === "prop"));
  if (prop) return <span className="expose expose--on" title={`Component prop: ${prop.key}`}><Diamond size={11} strokeWidth={2.8} />{prop.label}</span>;
  return <button type="button" className="expose" title="Make this a component prop" onClick={() => useStudio.getState().exposeProp(node.id, name, spec.label === "Text" || spec.label === "Source" ? (node.name ?? coreRegistry.get(node.type)?.label ?? spec.label) : spec.label, type, type === "option" ? spec.options : undefined)}><Diamond size={11} strokeWidth={2.8} />Prop</button>;
}

/** "◆" next to a style color: each copy can pick its own fill / text / border color. */
function ColorExpose({ node, path }: { node: Node; path: "background" | "color" | "borderColor" }) {
  const project = useStudio((s) => s.project)!;
  const pageId = useStudio((s) => s.pageId);
  const variantId = useStudio((s) => s.variantId);
  const styleTarget = useStudio((s) => s.styleTarget);
  const def = pageId.startsWith("cmp:") ? componentOf(project, pageId.slice(4)) : undefined;
  if (!def || variantId || styleTarget || findNode(project, node.id)?.pageId !== pageId) return null;
  const prop = def.props.find((x) => x.type === "color" && x.targets.some((t) => t.nodeId === node.id && t.path === path));
  if (prop) return <span className="expose expose--on" title={`Component prop: ${prop.key}`}><Diamond size={11} strokeWidth={2.8} />{prop.label}</span>;
  return <button type="button" className="expose" title="Let each copy pick this color" onClick={() => useStudio.getState().exposeColor(node.id, path)}><Diamond size={11} strokeWidth={2.8} />Prop</button>;
}

/** Slot layer selected (instance content area). */
function SlotInspector({ node, project }: { node: Node; project: Project }) {
  const st = useStudio.getState();
  const owner = findNode(project, node.id)?.parent;
  const def = owner ? componentOf(project, owner.props.component as string) : undefined;
  const prop = def?.props.find((x) => x.key === node.props.slot);
  const n = node.children?.length ?? 0;
  return (
    <div className="inspector">
      <header className="insp-head">
        <span className="block-icon" style={{ background: "#5E5CE6", width: 32, height: 32, borderRadius: 9 }}><ComponentIcon size={18} strokeWidth={2.4} color="#fff" /></span>
        <div className="insp-head__text">
          <input className="insp-name" readOnly aria-label="Slot" value={`Slot: ${prop?.label ?? String(node.props.slot)}`} />
          <p>Part of {def?.name ?? "a component"}. Drop layers here; they replace its default content.</p>
        </div>
      </header>
      <Group title="Slot" footer="Layers in a slot are normal layers: select and edit them right on the canvas.">
        <Row label="Layers"><span className="ts-row__meta">{n ? `${n} from this page` : "None, showing the default"}</span></Row>
        <div className="pad row-inline">
          {owner && <Button kind="plain" size="sm" onClick={() => st.select(owner.id)}>Select instance</Button>}
          {n > 0 && <Button kind="danger" size="sm" onClick={() => st.remove(node.id)}>Clear slot</Button>}
        </div>
      </Group>
    </div>
  );
}

function ExposeVisibility({ node }: { node: Node }) {
  const project = useStudio((s) => s.project)!;
  const pageId = useStudio((s) => s.pageId);
  const def = pageId.startsWith("cmp:") ? componentOf(project, pageId.slice(4)) : undefined;
  if (!def || node.id === def.root.id || findNode(project, node.id)?.pageId !== pageId) return null;
  const prop = def.props.find((x) => x.targets.some((t) => t.nodeId === node.id && t.kind === "visible"));
  const container = !!coreRegistry.get(node.type)?.acceptsChildren && !node.type.startsWith("component.");
  const slot = def.props.find((x) => x.type === "slot" && x.targets.some((t) => t.nodeId === node.id));
  return (
    <Group title="Component" footer="Props show up on every instance, so each copy can change them. A slot lets each copy drop in its own layers.">
      <Row label="Visibility prop">
        {prop ? <span className="expose expose--on"><Diamond size={11} strokeWidth={2.8} />{prop.label}</span>
          : <button type="button" className="expose" onClick={() => useStudio.getState().exposeProp(node.id, "", `Show ${(node.name ?? coreRegistry.get(node.type)?.label ?? "layer").toLowerCase()}`, "boolean")}><Diamond size={11} strokeWidth={2.8} />Make toggle</button>}
      </Row>
      {container && (
        <Row label="Slot">
          {slot ? <span className="expose expose--on"><Diamond size={11} strokeWidth={2.8} />{slot.label}</span>
            : <button type="button" className="expose" onClick={() => useStudio.getState().exposeProp(node.id, "", def.props.some((x) => x.type === "slot") ? `Content ${def.props.filter((x) => x.type === "slot").length + 1}` : "Content", "slot")}><Diamond size={11} strokeWidth={2.8} />Make slot</button>}
        </Row>
      )}
    </Group>
  );
}

function actionLabel(a: Action) { return a.name; }

function PropEditor({ name, spec, node, project, onChange, onBind }: { name: string; spec: PropSpec; node: Node; project: Project; onChange: (v: unknown) => void; onBind: (p: string | null) => void }) {
  const v = node.props[name];
  const bound = node.bind?.[name];
  const commit = useStudio((s) => s.commit);
  // Code components: one editor per declared prop.
  if (node.type === "code.component") return name === "values" ? <CodeValues node={node} /> : null;
  // Any HTML / SVG element: tag, attributes + what goes inside.
  if (node.type === "html.element" || node.type === "html.svg") {
    const inSvg = insideSvg(project, node.id);
    if (name === "tag") return node.type === "html.svg" ? null : <TagField value={String(v ?? "div")} onChange={onChange} inSvg={inSvg} />;
    if (name === "attrs") return <><AttrsEditor node={node} value={(v ?? {}) as Record<string, string>} onChange={onChange} inSvg={inSvg} /><HtmlChildAdder node={node} inSvg={inSvg} /></>;
    if (name === "text" && (node.children?.length || VOID_TAGS.has(String(node.props.tag ?? "")))) return null;
  }

  // "=…" bindings are formulas.
  if (bound?.startsWith("=")) return <FormulaBinding label={spec.label} src={bound.slice(1)} onChange={(v) => commit((p) => setBinding(p, node.id, name, `=${v}`), { coalesce: `fx:${node.id}:${name}` })} onClear={() => onBind(null)} />;
  if (spec.type === "binding" || (spec.bindable && bound)) {
    const sources = bindSources(project, spec, node.id);
    return (
      <Row label={spec.label}>
        <Select ariaLabel={spec.label} value={bound ?? ""} onChange={(x) => onBind(x || null)} options={[{ value: "", label: spec.type === "binding" ? "Choose data…" : "Fixed value" }, ...sources]} />
      </Row>
    );
  }
  switch (spec.type) {
    case "string":
    case "text":
      return (
        <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>} stack>
          <TextInput ariaLabel={spec.label} value={String(v ?? "")} onChange={onChange} multiline={spec.type === "text"} rows={3} />
          <span className="row-inline">
            {spec.bindable && bindSources(project, spec, node.id).length > 0 && (
              <button type="button" className="link-btn" onClick={() => onBind(bindSources(project, spec, node.id)[0]!.value)}>Connect to data</button>
            )}
            {spec.bindable && <button type="button" className="link-btn" onClick={() => onBind(formulaSeed(v))}>ƒ Formula</button>}
            {node.type === "element.map" && name === "address" && <MapFind node={node} address={String(v ?? "")} />}
          </span>
        </Row>
      );
    case "collection":
      return (
        <Row label={spec.label}>
          <Select ariaLabel={spec.label} value={String(v ?? "")} onChange={(x) => onChange(x || undefined)} options={[{ value: "", label: project.data.collections.length ? "Choose…" : "No collections yet" }, ...project.data.collections.map((c) => ({ value: c.id, label: c.name }))]} />
        </Row>
      );
    case "field": {
      const col = project.data.collections.find((c) => c.id === node.props[spec.fieldOf ?? "collection"]);
      return (
        <Row label={spec.label}>
          <Select ariaLabel={spec.label} value={String(v ?? "")} onChange={onChange} options={[{ value: "", label: "None" }, ...(col?.fields ?? []).map((f) => ({ value: f.key, label: f.label }))]} />
        </Row>
      );
    }
    case "number":
      return (
        <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>}>
          {spec.bindable && bindSources(project, spec).length > 0
            ? <span className="row-inline"><Stepper value={Number(v ?? 0)} onChange={onChange} /><button type="button" className="link-btn" onClick={() => onBind(bindSources(project, spec)[0]!.value)}>Bind</button></span>
            : <Stepper value={Number(v ?? 0)} onChange={onChange} step={(name === "height" && node.type !== "element.map") || (name === "size" && node.type === "element.spacer") ? 8 : node.type === "element.rating" && name === "value" ? 0.5 : name === "duration" ? 100 : 1} max={name === "columns" ? 6 : 1e9} min={name === "columns" || name === "perView" ? 1 : 0} />}
        </Row>
      );
    case "boolean":
      return <Row label={spec.label}><Switch label={spec.label} checked={!!v} onChange={onChange} /></Row>;
    case "enum": {
      const SIZE: Record<string, string> = { xs: "XS", sm: "S", md: "M", lg: "L", xl: "XL" };
      const opts = (spec.options ?? []).map((o) => ({ value: o, label: spec.optionLabels?.[o] ?? (name === "level" ? `H${o}` : SIZE[o] ?? cap(o)) }));
      return (
        <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>} stack={opts.length > 3 || !!spec.optionLabels}>
          {opts.length <= 4
            ? <Segmented id={`${node.id}-${name}`} size="sm" value={String(v ?? spec.default ?? "")} onChange={onChange} options={opts} />
            : <Select ariaLabel={spec.label} value={String(v ?? spec.default ?? "")} onChange={onChange} options={opts} />}
        </Row>
      );
    }
    case "image":
    case "url": {
      const kinds = spec.type === "image" ? (["image", "svg"] as AssetKind[]) : URL_ASSETS[`${node.type}:${name}`];
      return (
        <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>} stack>
          {kinds
            ? <AssetField label={spec.label} value={v} onChange={onChange} kinds={kinds} random={spec.type === "image"} />
            : <TextInput ariaLabel={spec.label} value={String(v ?? "")} onChange={onChange} placeholder="https://" mono />}
          {spec.bindable && bindSources(project, spec, node.id).length > 0 && (
            <button type="button" className="link-btn" onClick={() => onBind(bindSources(project, spec, node.id)[0]!.value)}>Connect to data</button>
          )}
        </Row>
      );
    }
    case "code":
      return <Row label={spec.label} stack><TextInput ariaLabel={spec.label} value={String(v ?? "")} onChange={onChange} multiline rows={7} mono /><p className="hint">{node.type === "element.html" ? "Runs for real in the exported site. The canvas shows it in a safe frame." : ""}</p></Row>;
    case "svg":
      return <SvgCodeField label={spec.label} value={String(v ?? "")} onChange={onChange} />;
    case "object":
      return node.type === "element.svg" && name === "colors" ? <SvgColors node={node} project={project} onChange={onChange} /> : null;
    case "route": {
      const optional = !spec.default;
      return (
        <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>}>
          <Select ariaLabel={spec.label} value={String(v ?? (optional ? "" : "/"))} onChange={(x) => onChange(x || undefined)} options={[...(optional ? [{ value: "", label: "No link" }] : []), ...project.pages.map((p) => ({ value: p.route, label: p.collection ? `${p.name} (each item)` : `${p.name} (${p.route})` }))]} />
        </Row>
      );
    }
    case "action": {
      const options = [
        { value: "", label: "Do nothing" },
        { value: "__new", label: "+ New action…" },
        ...project.logic.actions.map((a) => ({ value: a.id, label: actionLabel(a) })),
        ...project.pages.filter((p) => !project.logic.actions.some((a) => a.steps.length === 1 && a.steps[0]!.kind === "navigate" && (a.steps[0] as { to: string }).to === p.route)).map((p) => ({ value: `__nav:${p.route}`, label: `+ Go to ${p.name}` })),
      ];
      return (
        <Row label={spec.label}>
          <Select ariaLabel={spec.label} value={typeof v === "string" ? v : ""} options={options} onChange={(x) => {
            if (x === "__new") {
              const st = useStudio.getState();
              let id = "";
              commit((p) => { const r = addAction(p, `${coreRegistry.get(node.type)?.label ?? "Button"} action`); id = r.id; return r.project; });
              onChange(id);
              st.setLogicSel(id); st.setWorkspace("logic");
              return;
            }
            if (x.startsWith("__nav:")) {
              const route = x.slice(6);
              const pg = project.pages.find((p) => p.route === route)!;
              const id = `goTo${pg.name.replace(/[^A-Za-z0-9]/g, "")}${Math.random().toString(36).slice(2, 5)}`;
              commit((p) => ({ ...p, version: p.version + 1, logic: { ...p.logic, actions: [...p.logic.actions, { id, name: `Go to ${pg.name}`, steps: [{ kind: "navigate", to: route }] }] } }));
              onChange(id);
            } else onChange(x || undefined);
          }} />
          {typeof v === "string" && project.logic.actions.some((a) => a.id === v) && (
            <button type="button" className="link-btn" onClick={() => { const st = useStudio.getState(); st.setLogicSel(v); st.setWorkspace("logic"); }}>Edit</button>
          )}
        </Row>
      );
    }
    case "list":
      return <ListEditor spec={spec} value={(v as Record<string, unknown>[]) ?? []} onChange={onChange} project={project} />;
    case "icon":
      return <Row label={<span className="srow-label">{spec.label}<ExposeButton node={node} name={name} spec={spec} /></span>} stack><IconField label={spec.label} value={String(v ?? spec.default ?? "sparkles")} onChange={onChange} /></Row>;
    case "date":
      return <Row label={spec.label} stack><input className="date-input" type="datetime-local" aria-label={spec.label} value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} /></Row>;
    case "color":
      return <Row label={spec.label} stack><ColorPicker label={spec.label} value={v} onChange={onChange} project={project} /></Row>;
  }
  return null;
}

/** Searchable grid over the 330+ built-in icons. */
export function IconField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const names = query ? ICON_NAMES.filter((n) => n.includes(query)) : ICON_NAMES;
  return (
    <div className="icon-field">
      <button type="button" className="icon-field__current" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${label}: ${value}`}>
        <SvgIcon name={value} size={18} /><span>{value}</span><span className="icon-field__chev">{open ? "Done" : "Change"}</span>
      </button>
      {open && (
        <div className="icon-field__panel">
          <label className="search"><Search size={14} strokeWidth={2.4} /><input autoFocus placeholder={`Search ${ICON_NAMES.length} icons`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search icons" /></label>
          <div className="icon-grid" role="listbox" aria-label="Icons">
            {names.map((n) => (
              <button key={n} type="button" role="option" aria-selected={n === value} title={n} className={`icon-grid__cell${n === value ? " is-on" : ""}`} onClick={() => { onChange(n); setOpen(false); setQ(""); }}><SvgIcon name={n} size={18} /></button>
            ))}
            {!names.length && <p className="empty-note">No icon called "{q}".</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function ListEditor({ spec, value, onChange, project }: { spec: PropSpec; value: Record<string, unknown>[]; onChange: (v: unknown) => void; project: Project }) {
  const fields = Object.entries(spec.item ?? {});
  const set = (i: number, k: string, x: unknown) => onChange(value.map((it, j) => (j === i ? { ...it, [k]: x } : it)));
  const move = (i: number, d: number) => { const n = [...value]; const [it] = n.splice(i, 1); n.splice(i + d, 0, it!); onChange(n); };
  const blank = () => Object.fromEntries(fields.map(([k, s]) => [k, s.type === "boolean" ? false : s.type === "route" ? project.pages[0]!.route : ""]));
  return (
    <div className="list-editor">
      <div className="list-editor__head"><span>{spec.label}</span><span className="count">{value.length}</span></div>
      {value.map((it, i) => (
        <div key={i} className="list-item">
          <div className="list-item__bar">
            <span className="list-item__n">{i + 1}</span>
            <span className="list-item__title">{String(it[fields[0]?.[0] ?? ""] || "Untitled")}</span>
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={13} strokeWidth={2.4} /></button>
            <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={13} strokeWidth={2.4} /></button>
            <button type="button" className="danger" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove"><X size={13} strokeWidth={2.6} /></button>
          </div>
          {fields.map(([k, s]) => (
            <label key={k} className="list-item__field">
              <span>{s.label}</span>
              {s.type === "boolean" ? <Switch label={s.label} checked={!!it[k]} onChange={(x) => set(i, k, x)} />
                : s.type === "route" ? <Select ariaLabel={s.label} value={String(it[k] ?? "/")} onChange={(x) => set(i, k, x)} options={project.pages.map((p) => ({ value: p.route, label: p.name }))} />
                : <TextInput ariaLabel={s.label} value={String(it[k] ?? "")} onChange={(x) => set(i, k, x)} multiline={s.type === "text"} rows={2} />}
            </label>
          ))}
        </div>
      ))}
      <Button kind="tinted" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => onChange([...value, blank()])}>Add item</Button>
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Spacing chips from the theme + a custom size (any unit, fluid, calc). */
export function SpacePicker({ value, onChange, project, label }: { value: unknown; onChange: (v: StyleValue | undefined) => void; project: Project; label: string }) {
  return <SpaceField value={value} onChange={onChange} project={project} label={label} />;
}

export function ColorPicker({ value, onChange, project, label }: { value: unknown; onChange: (v: string | undefined) => void; project: Project; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      <button type="button" className={`swatch swatch--none${value === undefined ? " is-on" : ""}`} onClick={() => onChange(undefined)} title="None" />
      {COLOR_KEYS.map((k) => (
        <button key={k} type="button" title={k} className={`swatch${value === `color.${k}` ? " is-on" : ""}`} style={{ background: project.theme.colors[k] }} onClick={() => onChange(`color.${k}`)} />
      ))}
      {(project.theme.swatches ?? []).map((sw) => (
        <button key={sw.id} type="button" title={sw.name} className={`swatch swatch--style${value === `color.${sw.id}` ? " is-on" : ""}`} style={{ background: sw.value }} onClick={() => onChange(`color.${sw.id}`)} />
      ))}
      <label className={`swatch swatch--custom${typeof value === "string" && value.startsWith("#") ? " is-on" : ""}`} title="Custom color" style={typeof value === "string" && value.startsWith("#") ? { background: value } : undefined}>
        <input type="color" aria-label={`${label} custom`} value={typeof value === "string" && value.startsWith("#") ? value : "#0A84FF"} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}

const INNER = "inset 0 2px 8px rgba(0,0,0,.14)";
const BP_LABEL: Record<Breakpoint, string> = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" };

/** What the Style tab edits: a breakpoint layer, or a component variant when one is active. */
function useStyleView(node: Node) {
  const device = useStudio((s) => s.device);
  const variantId = useStudio((s) => s.variantId);
  const pageId = useStudio((s) => s.pageId);
  const project = useStudio((s) => s.project)!;
  const def = pageId.startsWith("cmp:") && variantId ? componentOf(project, pageId.slice(4)) : undefined;
  const variant = def?.variants.find((v) => v.id === variantId);
  const styleTarget = useStudio((s) => s.styleTarget);
  if (variant && findNode(project, node.id)?.pageId === pageId) {
    const layer = variant.styles[node.id];
    return { s: { ...effectiveStyle(node, "desktop", project), ...(layer ?? {}) } as StyleTokens, layer, variant: variant.name, device, cls: undefined as StyleClass | undefined };
  }
  const cls = styleTarget && node.classes?.includes(styleTarget) ? project.styles?.find((c) => c.id === styleTarget) : undefined;
  if (cls) {
    const eff = cascadeStyle({ style: cls.style, responsive: cls.responsive as Node["responsive"] }, device, project);
    return { s: eff as StyleTokens, layer: device === "desktop" ? cls.style : (cls.responsive as Record<string, StyleTokens> | undefined)?.[device], variant: undefined as string | undefined, device, cls };
  }
  return { s: { ...classStyle(project, node, device), ...effectiveStyle(node, device, project) } as StyleTokens, layer: device === "desktop" ? node.style : node.responsive?.[device], variant: undefined as string | undefined, device, cls: undefined as StyleClass | undefined };
}

/** Reusable classes on this layer: apply, create from the layer, edit (edits hit every layer using it). */
function ClassBar({ node, project }: { node: Node; project: Project }) {
  const target = useStudio((s) => s.styleTarget);
  const st = useStudio.getState();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const applied = (node.classes ?? []).map((id) => project.styles?.find((c) => c.id === id)).filter(Boolean) as StyleClass[];
  const others = (project.styles ?? []).filter((c) => !node.classes?.includes(c.id));
  const editing = applied.find((c) => c.id === target);
  const create = () => { st.classFromSelection(name.trim() || `Style ${(project.styles?.length ?? 0) + 1}`); setName(""); setAdding(false); };
  return (
    <div className="class-bar">
      <div className="class-bar__row">
        <span className="class-bar__label">Classes</span>
        {applied.map((c) => (
          <span key={c.id} className={`class-chip${c.id === target ? " is-on" : ""}${c.kind === "text" ? " is-text" : ""}`}>
            <button type="button" onClick={() => st.setStyleTarget(c.id === target ? null : c.id)} title={c.id === target ? "Stop editing this class" : "Edit this class"}>{c.kind === "text" ? "Aa · " : ""}{c.name}</button>
            <button type="button" className="class-chip__x" aria-label={`Remove ${c.name}`} onClick={() => st.removeClassFrom(node.id, c.id)}>×</button>
          </span>
        ))}
        <button type="button" className="class-chip class-chip--add" aria-expanded={adding} onClick={() => setAdding(!adding)}>+ Class</button>
      </div>
      {adding && (
        <div className="class-menu">
          <div className="row-inline">
            <TextInput ariaLabel="New class name" value={name} onChange={setName} placeholder="Name, e.g. Card" />
            <button type="button" className="class-menu__create" onClick={create}>Create</button>
          </div>
          <p className="hint">Creating a class moves this layer's styles into it so you can reuse them anywhere.</p>
          {others.length > 0 && (
            <div className="class-menu__list" role="list">
              {others.map((c) => (
                <button key={c.id} type="button" role="listitem" onClick={() => { st.applyClassTo(node.id, c.id, c.kind === "text" ? "text" : undefined); setAdding(false); }}>
                  <span>{c.kind === "text" ? "Aa" : "◇"}</span>{c.name}<em>{classUsage(project, c.id)}</em>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {editing && (
        <p className="class-bar__note">Editing <strong>{editing.name}</strong>, used on {classUsage(project, editing.id)} layer{classUsage(project, editing.id) === 1 ? "" : "s"}. Changes update all of them. <button type="button" className="link-btn" onClick={() => st.setStyleTarget(null)}>Done</button></p>
      )}
    </div>
  );
}

function BreakpointBar({ node }: { node: Node }) {
  const device = useStudio((s) => s.device);
  const setDevice = useStudio((s) => s.setDevice);
  const view = useStyleView(node);
  if (view.variant) {
    const n = Object.values(view.layer ?? {}).filter((v) => v !== undefined).length;
    return (
      <div className="bp-bar bp-bar--variant">
        <p><strong>Variant: {view.variant}</strong>{n ? ` (${n} change${n > 1 ? "s" : ""})` : ""}. Changes here only apply to this variant. Switch to Default in the bar above the canvas to edit the base.</p>
      </div>
    );
  }
  const project = useStudio((s) => s.project)!;
  const overrides = device === "desktop" ? 0 : Object.values(node.responsive?.[device] ?? {}).filter((v) => v !== undefined).length;
  const builtinNote = device === "desktop" ? "Base styles. Tablet and phone inherit these." : device === "tablet" || device === "phone" ? `${BP_LABEL[device as Breakpoint]} overrides${overrides ? ` (${overrides})` : ""}. Changes here only affect ${device === "tablet" ? "tablet and phone" : "phone"}.` : "";
  return (
    <div className={`bp-bar bp-bar--${["desktop", "tablet", "phone"].includes(device) ? device : "custom"}`}>
      <div className="bp-bar__row"><BreakpointChips value={device} onChange={setDevice} /></div>
      <p>{(project.breakpoints?.length ? "" : builtinNote) || breakpointNote(project, device, overrides)}</p>
    </div>
  );
}

/** Row that shows an override dot + reset when the value is set on the current (non-desktop) breakpoint. */
/** v2.7: per-side spacing tucks behind one row (opens by itself when any of it is set), iOS-style progressive disclosure. */
const MORE_SPACING: (keyof StyleTokens)[] = ["paddingY", "paddingX", "marginX", "paddingTop", "paddingBottom"];
function MoreSpacing({ node, children }: { node: Node; children: ReactNode }) {
  const { layer } = useStyleView(node);
  const used = MORE_SPACING.some((k) => layer?.[k] !== undefined);
  const [open, setOpen] = useState(used);
  const shown = open || used;
  return (
    <>
      <button type="button" className="row row--tap more-spacing" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        <span className="row__label">Per-side spacing</span>
        <span className="row__chev" aria-hidden style={{ transform: shown ? "rotate(90deg)" : undefined }}>›</span>
      </button>
      {shown && children}
    </>
  );
}

function SRow({ node, k, label, stack, children, extra }: { node: Node; k: (keyof StyleTokens)[]; label: string; stack?: boolean; children: ReactNode; extra?: ReactNode }) {
  const setStyle = useStudio((s) => s.setStyle);
  const { layer, variant, device: dev } = useStyleView(node);
  const device = variant ? "variant" : dev;
  const own = k.some((x) => layer?.[x] !== undefined);
  const reset = () => setStyle(node.id, Object.fromEntries(k.map((x) => [x, undefined])) as StyleTokens);
  return (
    <Row stack={stack} label={<span className="srow-label">{label}{extra}{own && <span className={`ovr ovr--${device}`} title={device === "desktop" ? "Set" : `Overridden on ${device}`} />}{own && <button type="button" className="srow-reset" onClick={reset} aria-label={`Reset ${label}`}>Reset</button>}</span>}>
      {children}
    </Row>
  );
}

function StyleEditor({ node, project }: { node: Node; project: Project }) {
  const setStyle = useStudio((s) => s.setStyle);
  const view = useStyleView(node);
  const s = view.s;
  const device = view.variant ? "this variant" : view.device;
  /** "desktop" / "phone" or a custom breakpoint's name, for labels. */
  const where = view.variant ? "this variant" : ["desktop", "tablet", "phone"].includes(view.device) ? view.device : deviceName(project, view.device);
  const layout = node.type.startsWith("layout.");
  const gridLike = node.type === "layout.grid" || node.type === "layout.collectionList";
  const parentType = findNode(project, node.id)?.parent?.type;
  const inGrid = parentType === "layout.grid" || parentType === "layout.collectionList";
  const texty = ["element.text", "element.heading", "element.button", "element.badge", "element.link"].includes(node.type) || layout || node.type.startsWith("block.");
  const set = (patch: StyleTokens) => setStyle(node.id, patch);
  const fill = s.gradient ? "gradient" : s.backgroundImage ? "image" : s.background !== undefined ? "color" : "none";
  const pos = s.position ?? "static";
  const textStyles = (project.styles ?? []).filter((c) => c.kind === "text");
  const curText = node.classes?.find((id) => textStyles.some((t) => t.id === id));
  const st = useStudio.getState();
  return (
    <>
      {!view.variant && <ClassBar node={node} project={project} />}
      <BreakpointBar node={node} />
      {!view.cls && <Group title="Visibility">
        <SRow node={node} k={["hidden"]} label={`Show on ${where}`}><Switch label={`Show on ${where}`} checked={!s.hidden} onChange={(v) => set({ hidden: v ? (device === "desktop" || view.variant ? undefined : false) : true })} /></SRow>
      </Group>}
      {layout && (
        <Group title="Layout">
          {!gridLike && <SRow node={node} k={["direction"]} label="Direction"><Segmented id={`${node.id}-dir`} size="sm" value={s.direction ?? "column"} onChange={(v) => set({ direction: v as "row" })} options={[{ value: "column", label: "Vertical" }, { value: "row", label: "Horizontal" }]} /></SRow>}
          {gridLike && <>
            <SRow node={node} k={["gridMin"]} label="Columns" stack>
              <Segmented id={`${node.id}-gm`} size="sm" value={s.gridMin ? "fit" : "fixed"} onChange={(m) => set({ gridMin: m === "fit" ? 240 : undefined })} options={[{ value: "fixed", label: "Fixed count" }, { value: "fit", label: "Auto-fit" }]} />
            </SRow>
            {!s.gridMin && !s.gridAreas?.trim() && <SRow node={node} k={["columns"]} label={device === "desktop" || view.cls ? "Columns" : `Columns on ${where}`}><Stepper value={Number(s.columns ?? 3)} min={1} max={12} onChange={(v) => set({ columns: v })} /></SRow>}
            {!s.gridMin && <SRow node={node} k={["gridAreas"]} label={s.gridAreas?.trim() ? `Areas (${s.columns ?? "?"} columns)` : "Named areas"} stack><GridAreasEditor key={`${node.id}:${view.device}`} s={s} set={set} device={view.device} /></SRow>}
            {!!s.gridMin && <SRow node={node} k={["gridMin"]} label="Min column width"><Stepper value={Number(s.gridMin)} min={80} max={800} step={20} onChange={(v) => set({ gridMin: v })} /></SRow>}
            <SRow node={node} k={["rowHeight"]} label="Row height" stack>
              <div className="row-inline">
                <Segmented id={`${node.id}-rh`} size="sm" value={s.rowHeight === undefined ? "auto" : "fixed"} onChange={(m) => set({ rowHeight: m === "auto" ? undefined : 200 })} options={[{ value: "auto", label: "Auto" }, { value: "fixed", label: "Fixed" }]} />
                {s.rowHeight !== undefined && <SizeInput ariaLabel="Row height" value={s.rowHeight} onChange={(v) => set({ rowHeight: v })} />}
              </div>
            </SRow>
            <SRow node={node} k={["dense"]} label="Fill gaps (dense)"><Switch label="Dense packing" checked={!!s.dense} onChange={(v) => set({ dense: v || undefined })} /></SRow>
          </>}
          <SRow node={node} k={["align"]} label="Align" stack><Segmented id={`${node.id}-al`} size="sm" value={s.align ?? "stretch"} onChange={(v) => set({ align: v as "start" })} options={[{ value: "start", label: "Start" }, { value: "center", label: "Center" }, { value: "end", label: "End" }, { value: "stretch", label: "Fill" }]} /></SRow>
          {!gridLike && <SRow node={node} k={["justify"]} label="Distribute"><Select ariaLabel="Distribute" value={s.justify ?? "start"} onChange={(v) => set({ justify: v as "start" })} options={[{ value: "start", label: "Start" }, { value: "center", label: "Center" }, { value: "end", label: "End" }, { value: "between", label: "Space between" }, { value: "around", label: "Space around" }]} /></SRow>}
          <SRow node={node} k={["wrap"]} label="Wrap"><Switch label="Wrap" checked={!!s.wrap} onChange={(v) => set({ wrap: v })} /></SRow>
          <SRow node={node} k={["gap"]} label="Gap" stack><SpacePicker label="Gap" value={s.gap} onChange={(v) => set({ gap: v })} project={project} /></SRow>
        </Group>
      )}
      <Group title="Size">
        <SRow node={node} k={["width"]} label="Width" stack>
          <div className="row-inline">
            <Segmented id={`${node.id}-wm`} size="sm" value={s.width === undefined ? "auto" : s.width === "fill" ? "fill" : s.width === "fit" ? "fit" : "fixed"} onChange={(m) => set({ width: m === "auto" ? undefined : m === "fill" ? "fill" : m === "fit" ? "fit" : 320 })} options={[{ value: "auto", label: "Auto" }, { value: "fill", label: "Fill" }, { value: "fit", label: "Fit" }, { value: "fixed", label: "Fixed" }]} />
            {s.width !== undefined && s.width !== "fill" && s.width !== "fit" && <SizeInput ariaLabel="Width" value={s.width} onChange={(v) => set({ width: v })} />}
          </div>
        </SRow>
        <SRow node={node} k={["height"]} label="Height" stack>
          <div className="row-inline">
            <Segmented id={`${node.id}-hm`} size="sm" value={s.height === undefined ? "auto" : s.height === "screen" ? "screen" : "fixed"} onChange={(m) => set({ height: m === "auto" ? undefined : m === "screen" ? "screen" : 240 })} options={[{ value: "auto", label: "Auto" }, { value: "screen", label: "Screen" }, { value: "fixed", label: "Fixed" }]} />
            {s.height !== undefined && s.height !== "screen" && <SizeInput ariaLabel="Height" value={s.height} onChange={(v) => set({ height: v })} />}
          </div>
        </SRow>
        <SRow node={node} k={["minWidth"]} label="Min width"><SizeInput ariaLabel="Min width" value={s.minWidth} onChange={(v) => set({ minWidth: v })} placeholder="None" /></SRow>
        <SRow node={node} k={["maxWidth"]} label="Max width"><SizeInput ariaLabel="Max width" value={s.maxWidth} onChange={(v) => set({ maxWidth: v })} placeholder="None" /></SRow>
        <SRow node={node} k={["minHeight"]} label="Min height"><SizeInput ariaLabel="Min height" value={s.minHeight} onChange={(v) => set({ minHeight: v })} placeholder="None" /></SRow>
        <SRow node={node} k={["maxHeight"]} label="Max height"><SizeInput ariaLabel="Max height" value={s.maxHeight} onChange={(v) => set({ maxHeight: v })} placeholder="None" /></SRow>
        {!node.type.startsWith("element.text") && node.type !== "element.heading" && <SRow node={node} k={["aspectRatio"]} label="Aspect ratio"><Select ariaLabel="Aspect ratio" value={s.aspectRatio ?? ""} onChange={(v) => set({ aspectRatio: v || undefined })} options={[{ value: "", label: "Free" }, { value: "1 / 1", label: "1:1" }, { value: "4 / 3", label: "4:3" }, { value: "16 / 9", label: "16:9" }, { value: "3 / 4", label: "3:4" }, { value: "9 / 16", label: "9:16" }]} /></SRow>}
      </Group>
      <Group title="Spacing">
        <SRow node={node} k={["padding"]} label="Padding" stack><SpacePicker label="Padding" value={s.padding} onChange={(v) => set({ padding: v })} project={project} /></SRow>
        <SRow node={node} k={["marginTop"]} label="Space above" stack><SpacePicker label="Space above" value={s.marginTop} onChange={(v) => set({ marginTop: v })} project={project} /></SRow>
        <SRow node={node} k={["marginBottom"]} label="Space below" stack><SpacePicker label="Space below" value={s.marginBottom} onChange={(v) => set({ marginBottom: v })} project={project} /></SRow>
        <MoreSpacing node={node}>
          <SRow node={node} k={["paddingY"]} label="Top + bottom" stack><SpacePicker label="Vertical padding" value={s.paddingY} onChange={(v) => set({ paddingY: v })} project={project} /></SRow>
          <SRow node={node} k={["paddingX"]} label="Left + right" stack><SpacePicker label="Side padding" value={s.paddingX} onChange={(v) => set({ paddingX: v })} project={project} /></SRow>
          <SRow node={node} k={["marginX"]} label="Space at the sides" stack><SpacePicker label="Side margin" value={s.marginX} onChange={(v) => set({ marginX: v })} project={project} /></SRow>
          <SRow node={node} k={["paddingTop"]} label="Padding top" stack><SpacePicker label="Padding top" value={s.paddingTop} onChange={(v) => set({ paddingTop: v })} project={project} /></SRow>
          <SRow node={node} k={["paddingBottom"]} label="Padding bottom" stack><SpacePicker label="Padding bottom" value={s.paddingBottom} onChange={(v) => set({ paddingBottom: v })} project={project} /></SRow>
        </MoreSpacing>
        {gridLike && <SRow node={node} k={["rowGap"]} label="Row gap" stack><SpacePicker label="Row gap" value={s.rowGap} onChange={(v) => set({ rowGap: v })} project={project} /></SRow>}
        {gridLike && <SRow node={node} k={["columnGap"]} label="Column gap" stack><SpacePicker label="Column gap" value={s.columnGap} onChange={(v) => set({ columnGap: v })} project={project} /></SRow>}
        <SRow node={node} k={["clickThrough"]} label="Clicks pass through"><Switch label="Clicks pass through" checked={!!s.clickThrough} onChange={(v) => set({ clickThrough: v || undefined })} /></SRow>
      </Group>
      {inGrid && (
        <Group title="Grid span" footer={device === "desktop" || view.cls ? "Spans apply on desktop. Set tablet or phone spans on those breakpoints." : `Span on ${where} only.`}>
          <SRow node={node} k={["colSpan"]} label="Columns"><Stepper value={Number(s.colSpan ?? 1)} min={1} max={12} onChange={(v) => set({ colSpan: v > 1 ? v : undefined })} /></SRow>
          <SRow node={node} k={["rowSpan"]} label="Rows"><Stepper value={Number(s.rowSpan ?? 1)} min={1} max={12} onChange={(v) => set({ rowSpan: v > 1 ? v : undefined })} /></SRow>
        </Group>
      )}
      {inGrid && !view.cls && <GridAreaPicker node={node} project={project} device={view.device} value={s.gridArea} onChange={(v) => set({ gridArea: v })} />}
      <Group title="Position" footer={pos === "absolute" || pos === "fixed" ? "Drag it on the canvas: it snaps to edges and centers. Arrow keys nudge (Shift = 10px)." : "Align buttons set how this layer sits in its parent."}>
        <div className="pad"><AlignRow /></div>
        <SRow node={node} k={["position"]} label="Type" stack><Segmented id={`${node.id}-pos`} size="sm" value={pos} onChange={(v) => set({ position: v === "static" ? undefined : (v as "sticky") })} options={[{ value: "static", label: "Flow" }, { value: "relative", label: "Relative" }, { value: "sticky", label: "Sticky" }, { value: "absolute", label: "Absolute" }, { value: "fixed", label: "Fixed" }]} /></SRow>
        {pos !== "static" && (
          <div className="offsets">
            {(["top", "right", "bottom", "left"] as const).map((k) => (
              <label key={k} className="offset"><span>{k[0]!.toUpperCase()}</span><SizeInput ariaLabel={k} value={s[k]} onChange={(v) => set({ [k]: v })} placeholder="–" units={["px", "%", "vw", "vh", "rem"]} /></label>
            ))}
          </div>
        )}
        {pos !== "static" && <SRow node={node} k={["zIndex"]} label="Layer order (z)"><Stepper value={Number(s.zIndex ?? 0)} min={-10} max={999} onChange={(v) => set({ zIndex: v })} /></SRow>}
        <SRow node={node} k={["overflow"]} label="Overflow"><Segmented id={`${node.id}-ov`} size="sm" value={s.overflow ?? "visible"} onChange={(v) => set({ overflow: v === "visible" ? undefined : (v as "hidden") })} options={[{ value: "visible", label: "Show" }, { value: "hidden", label: "Clip" }, { value: "auto", label: "Scroll" }]} /></SRow>
      </Group>
      {texty && (
        <Group title="Typography">
          {!view.cls && <Row label="Text style"><Select ariaLabel="Text style" value={curText ?? ""} onChange={(v) => {
            if (v === "__new") st.classFromSelection(`Text style ${textStyles.length + 1}`, "text");
            else if (v === "__starter") st.addTextStyles();
            else if (v) st.applyClassTo(node.id, v, "text");
            else if (curText) st.removeClassFrom(node.id, curText);
          }} options={[{ value: "", label: "None" }, ...textStyles.map((t) => ({ value: t.id, label: t.name })), { value: "__new", label: "+ Save these settings as a text style" }, ...(textStyles.length ? [] : [{ value: "__starter", label: "+ Add 6 starter text styles" }])]} /></Row>}
          <SRow node={node} k={["fontFamily"]} label="Font" stack><FontPicker label="Font" value={s.fontFamily} onChange={(v) => set({ fontFamily: v })} themeOptions /></SRow>
          <SRow node={node} k={["fontAxes"]} label="Variable axes" stack><AxesEditor family={familyFor(project, node, s)} s={s} set={set} /></SRow>
          <SRow node={node} k={["fontSize"]} label="Size" stack><FluidSize value={s.fontSize} onChange={(v) => set({ fontSize: v })} /></SRow>
          <SRow node={node} k={["fontWeight"]} label="Weight"><Select ariaLabel="Weight" value={String(s.fontWeight ?? "")} onChange={(v) => set({ fontWeight: v ? Number(v) : undefined })} options={[{ value: "", label: "Default" }, ...[300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: { 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Heavy", 900: "Black" }[w]! }))]} /></SRow>
          <SRow node={node} k={["lineHeight"]} label="Line height"><Slider ariaLabel="Line height" min={0.8} max={2.4} step={0.05} value={Number(s.lineHeight ?? 1.4)} onChange={(v) => set({ lineHeight: v })} format={(v) => v.toFixed(2)} /></SRow>
          <SRow node={node} k={["letterSpacing"]} label="Letter spacing"><Slider ariaLabel="Letter spacing" min={-4} max={12} step={0.1} value={Number(s.letterSpacing ?? 0)} onChange={(v) => set({ letterSpacing: v })} format={(v) => `${v.toFixed(1)}px`} /></SRow>
          <SRow node={node} k={["textAlign"]} label="Align"><Segmented id={`${node.id}-ta`} size="sm" value={s.textAlign ?? "left"} onChange={(v) => set({ textAlign: v as "left" })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }]} /></SRow>
          <SRow node={node} k={["textTransform"]} label="Case"><Segmented id={`${node.id}-tt`} size="sm" value={s.textTransform ?? "none"} onChange={(v) => set({ textTransform: v === "none" ? undefined : (v as "uppercase") })} options={[{ value: "none", label: "Aa" }, { value: "uppercase", label: "AA" }, { value: "lowercase", label: "aa" }, { value: "capitalize", label: "Ab" }]} /></SRow>
          <SRow node={node} k={["textWrap"]} label="Wrapping"><Select ariaLabel="Text wrapping" value={s.textWrap ?? ""} onChange={(v) => set({ textWrap: (v || undefined) as "balance" })} options={[{ value: "", label: "Normal" }, { value: "balance", label: "Balanced lines" }, { value: "pretty", label: "No lonely words" }, { value: "nowrap", label: "One line" }]} /></SRow>
          <SRow node={node} k={["lineClamp"]} label="Max lines"><Stepper value={Number(s.lineClamp ?? 0)} min={0} max={12} onChange={(v) => set({ lineClamp: v > 0 ? v : undefined })} /></SRow>
          <SRow node={node} k={["fontStyle", "textDecoration"]} label="Italic · underline">
            <span className="row-inline"><Switch label="Italic" checked={s.fontStyle === "italic"} onChange={(v) => set({ fontStyle: v ? "italic" : undefined })} /><Switch label="Underline" checked={s.textDecoration === "underline"} onChange={(v) => set({ textDecoration: v ? "underline" : undefined })} /></span>
          </SRow>
          <SRow node={node} k={["color"]} label="Text color" stack extra={<ColorExpose node={node} path="color" />}><ColorPicker label="Text color" value={s.color} onChange={(v) => set({ color: v })} project={project} /></SRow>
          <SRow node={node} k={["textShadow"]} label="Text shadow"><Segmented id={`${node.id}-tsh`} size="sm" value={s.textShadow && ["soft", "strong", "glow"].includes(s.textShadow) ? s.textShadow : s.textShadow ? "custom" : ""} onChange={(v) => set({ textShadow: v === "custom" ? "0 2px 8px rgba(0,0,0,.3)" : v || undefined })} options={[{ value: "", label: "—" }, { value: "soft", label: "Soft" }, { value: "strong", label: "Deep" }, { value: "glow", label: "Glow" }]} /></SRow>
          <SRow node={node} k={["textStroke", "textStrokeColor"]} label="Outline"><Stepper value={Number(s.textStroke ?? 0)} min={0} max={12} onChange={(v) => set({ textStroke: v || undefined })} /></SRow>
          {!!s.textStroke && <SRow node={node} k={["textStrokeColor"]} label="Outline color" stack><ColorPicker label="Outline color" value={s.textStrokeColor} onChange={(v) => set({ textStrokeColor: v })} project={project} /></SRow>}
          {!!s.gradient && <SRow node={node} k={["gradientText"]} label="Gradient text"><Switch label="Gradient text" checked={!!s.gradientText} onChange={(v) => set({ gradientText: v || undefined })} /></SRow>}
        </Group>
      )}
      <Group title="Fill">
        <SRow node={node} k={["background", "gradient", "backgroundImage"]} label="Type" stack>
          <Segmented id={`${node.id}-fill`} size="sm" value={fill} onChange={(m) => set({ background: m === "color" ? "color.surface" : undefined, gradient: m === "gradient" ? { angle: 135, from: "color.primary", to: "color.accent" } : undefined, backgroundImage: m === "image" ? randomStarter() : undefined })} options={[{ value: "none", label: "None" }, { value: "color", label: "Color" }, { value: "gradient", label: "Gradient" }, { value: "image", label: "Image" }]} />
        </SRow>
        {fill === "color" && <Row stack label={<span className="srow-label">Color<ColorExpose node={node} path="background" /></span>}><ColorPicker label="Background" value={s.background} onChange={(v) => set({ background: v })} project={project} /></Row>}
        {fill === "gradient" && s.gradient && <>
          <Row label="Angle"><Slider ariaLabel="Gradient angle" min={0} max={360} value={s.gradient.angle} onChange={(v) => set({ gradient: { ...s.gradient!, angle: v } })} format={(v) => `${v}°`} /></Row>
          <Row stack label="From"><ColorPicker label="Gradient from" value={s.gradient.from} onChange={(v) => set({ gradient: { ...s.gradient!, from: v ?? "color.primary" } })} project={project} /></Row>
          <Row stack label="To"><ColorPicker label="Gradient to" value={s.gradient.to} onChange={(v) => set({ gradient: { ...s.gradient!, to: v ?? "color.accent" } })} project={project} /></Row>
        </>}
        {fill === "image" && <>
          <Row stack label="Image"><AssetField label="Background image" value={s.backgroundImage} onChange={(v) => set({ backgroundImage: v || undefined })} kinds={["image", "svg"]} random /></Row>
          <Row label="Fit"><Segmented id={`${node.id}-bgs`} size="sm" value={s.backgroundSize ?? "cover"} onChange={(v) => set({ backgroundSize: v as "cover" })} options={[{ value: "cover", label: "Cover" }, { value: "contain", label: "Contain" }]} /></Row>
        </>}
      </Group>
      <Group title="Border + corners">
        <SRow node={node} k={["borderWidth"]} label="Border"><Stepper value={Number(s.borderWidth ?? 0)} min={0} max={24} onChange={(v) => set({ borderWidth: v || undefined, borderColor: v && !s.borderColor ? "color.border" : s.borderColor })} /></SRow>
        {!!s.borderWidth && <SRow node={node} k={["borderStyle"]} label="Style"><Segmented id={`${node.id}-bs`} size="sm" value={s.borderStyle ?? "solid"} onChange={(v) => set({ borderStyle: v as "solid" })} options={[{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }]} /></SRow>}
        {!!s.borderWidth && <SRow node={node} k={["borderColor"]} label="Border color" stack extra={<ColorExpose node={node} path="borderColor" />}><ColorPicker label="Border color" value={s.borderColor} onChange={(v) => set({ borderColor: v })} project={project} /></SRow>}
        <SRow node={node} k={["radius"]} label="Corners"><Segmented id={`${node.id}-rad`} size="sm" value={typeof s.radius === "string" ? s.radius : s.radius === undefined ? "" : "custom"} onChange={(x) => set({ radius: x === "custom" ? 20 : x || undefined })} options={[{ value: "", label: "—" }, { value: "radius.sm", label: "S" }, { value: "radius.md", label: "M" }, { value: "radius.lg", label: "L" }, { value: "radius.full", label: "Pill" }, { value: "custom", label: "px" }]} /></SRow>
        {typeof s.radius === "number" && <Row label="Radius"><Slider ariaLabel="Radius" min={0} max={80} value={s.radius} onChange={(v) => set({ radius: v })} format={(v) => `${v}px`} /></Row>}
        <SRow node={node} k={["shadow"]} label="Shadow"><Segmented id={`${node.id}-sh`} size="sm" value={["", "shadow.sm", "shadow.md", "shadow.lg", INNER].includes(String(s.shadow ?? "")) ? String(s.shadow ?? "") : "custom"} onChange={(x) => set({ shadow: x === "custom" ? "0 20px 50px -12px rgba(0,0,0,.35)" : x || undefined })} options={[{ value: "", label: "—" }, { value: "shadow.sm", label: "S" }, { value: "shadow.md", label: "M" }, { value: "shadow.lg", label: "L" }, { value: INNER, label: "Inner" }, { value: "custom", label: "Custom" }]} /></SRow>
        {typeof s.shadow === "string" && !["", "shadow.sm", "shadow.md", "shadow.lg", INNER].includes(s.shadow) && <Row stack label="Custom shadow (CSS)"><TextInput ariaLabel="Custom shadow" mono value={s.shadow} onChange={(v) => set({ shadow: v || undefined })} /></Row>}
        <SRow node={node} k={["shadows"]} label={s.shadows?.length ? `Shadow layers (${s.shadows.length})` : "Shadow layers"} stack><ShadowsEditor value={s.shadows as ShadowLayer[] | undefined} onChange={(v) => set({ shadows: v })} project={project} /></SRow>
        {!!s.shadows?.length && <p className="hint pad">Layers replace the single shadow above.</p>}
      </Group>
      <Group title="Mask" footer="Fade edges or cut the layer into a shape. Works on images, videos and whole sections.">
        <MaskEditor s={s} set={set} />
      </Group>
      {node.type === "element.image" && (
        <Group title="Image focus">
          <SRow node={node} k={["objectPosition"]} label="Focus on" stack><Segmented id={`${node.id}-op`} size="sm" value={s.objectPosition ?? "center"} onChange={(v) => set({ objectPosition: v === "center" ? undefined : (v as "top") })} options={[{ value: "top", label: "Top" }, { value: "center", label: "Center" }, { value: "bottom", label: "Bottom" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }]} /></SRow>
        </Group>
      )}
      <Group title="Filters + blend">
        {([["brightness", "Brightness", 0, 200, 100], ["contrast", "Contrast", 0, 200, 100], ["saturate", "Saturation", 0, 300, 100], ["grayscale", "Grayscale", 0, 100, 0], ["hueRotate", "Hue shift", -180, 180, 0]] as const).map(([k, label, min, max, def]) => (
          <SRow key={k} node={node} k={[k]} label={label}><Slider ariaLabel={label} min={min} max={max} value={Number(s[k] ?? def)} onChange={(v) => set({ [k]: v === def ? undefined : v } as StyleTokens)} format={(v) => (k === "hueRotate" ? `${v}°` : `${v}%`)} /></SRow>
        ))}
        <SRow node={node} k={["blend"]} label="Blend mode"><Select ariaLabel="Blend mode" value={s.blend ?? "normal"} onChange={(v) => set({ blend: v === "normal" ? undefined : (v as "multiply") })} options={["normal", "multiply", "screen", "overlay", "darken", "lighten", "difference", "luminosity"].map((m) => ({ value: m, label: m[0]!.toUpperCase() + m.slice(1) }))} /></SRow>
      </Group>
      <Group title="Custom CSS" footer="Advanced: extra CSS declarations, e.g. clip-path: circle(50%); cursor: zoom-in">
        <SRow node={node} k={["css"]} label="Declarations" stack><TextInput ariaLabel="Custom CSS" mono multiline rows={3} value={s.css ?? ""} onChange={(v) => set({ css: v || undefined })} placeholder="property: value;" /></SRow>
      </Group>
      <AllCssGroup s={s} set={set} project={project} />
      <CssRulesEditor node={node} />
      <StyleFormulas node={node} />
    </>
  );
}

const APPEAR_OPTS: { value: "" | AppearPreset; label: string }[] = [
  { value: "", label: "None" }, { value: "fade", label: "Fade in" }, { value: "slideUp", label: "Slide up" }, { value: "slideDown", label: "Slide down" },
  { value: "slideLeft", label: "Slide in from right" }, { value: "slideRight", label: "Slide in from left" }, { value: "scale", label: "Zoom in" }, { value: "blur", label: "Blur in" },
];

function EffectsEditor({ node: raw, project }: { node: Node; project: Project }) {
  const device = useStudio((s) => s.device);
  const node = useFxView(raw, project);
  const setStyle = useStudio((s) => s.setStyle);
  const setFx = useStudio((s) => s.setFx);
  const [state, setStateRaw] = useState<"hover" | "press" | "focus" | "disabled" | "current">("hover");
  const forced = useStudio((s) => s.forceState);
  const setState = (v: typeof state) => { setStateRaw(v); if (v === "hover" || v === "press") { if (forced?.id === node.id) useStudio.getState().setForceState(null); } else if (forced?.id === node.id) useStudio.getState().setForceState({ id: node.id, state: v }); };
  const s = useStyleView(node).s;
  const fx = node.effects ?? {};
  const inter = fx[state] ?? {};
  const setInter = (patch: Partial<NonNullable<typeof fx.hover>>) => {
    const next = { ...inter, ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    setFx(node.id, { [state]: Object.keys(next).length ? next : undefined });
  };
  const ap = fx.appear;
  const replay = () => ap && window.dispatchEvent(new CustomEvent("nb-replay", { detail: { id: node.id, ms: ap.duration + ap.delay, split: SPLIT_TYPES.has(node.type) ? ap.split : undefined, stagger: ap.stagger ?? 40 } }));
  const anims = project.motion?.animations ?? [];
  const pickAppear = (v: string) => {
    if (!v) return setFx(node.id, { appear: undefined });
    const keep = { delay: ap?.delay ?? 0, distance: ap?.distance ?? 32, split: ap?.split, stagger: ap?.stagger };
    if (v === "new") {
      let id = "";
      const tpl = ANIMATION_TEMPLATES[0]!;
      useStudio.getState().commit((p) => { const r = addAnimation(p, tpl.name, tpl); id = r.id; return setEffects(r.project, node.id, { appear: { preset: ap?.preset ?? "fade", duration: tpl.duration, ...keep, animation: r.id } }); });
      if (id) useStudio.getState().openMotion("animations", id);
      return;
    }
    if (v.startsWith("anim:")) { const id = v.slice(5); const a = animationById(project, id); return setFx(node.id, { appear: { preset: ap?.preset ?? "fade", duration: a?.duration ?? ap?.duration ?? 700, ...keep, animation: a?.id } }); }
    setFx(node.id, { appear: { preset: v as AppearPreset, duration: ap?.duration ?? 700, ...keep } });
  };
  return (
    <>
      <BreakpointFxBanner node={raw} />
      <Group title="Look" footer={device !== "desktop" ? `These apply on ${device} (they're styles).` : undefined}>
        <SRow node={node} k={["opacity"]} label="Opacity"><Slider ariaLabel="Opacity" min={0} max={1} step={0.01} value={Number(s.opacity ?? 1)} onChange={(v) => setStyle(node.id, { opacity: v === 1 ? undefined : v })} format={(v) => `${Math.round(v * 100)}%`} /></SRow>
        <SRow node={node} k={["rotate"]} label="Rotate"><Slider ariaLabel="Rotate" min={-180} max={180} value={Number(s.rotate ?? 0)} onChange={(v) => setStyle(node.id, { rotate: v || undefined })} format={(v) => `${v}°`} /></SRow>
        <SRow node={node} k={["scale"]} label="Scale"><Slider ariaLabel="Scale" min={0.5} max={1.5} step={0.01} value={Number(s.scale ?? 1)} onChange={(v) => setStyle(node.id, { scale: v === 1 ? undefined : v })} format={(v) => `${v.toFixed(2)}×`} /></SRow>
        <SRow node={node} k={["blur"]} label="Blur"><Slider ariaLabel="Blur" min={0} max={40} value={Number(s.blur ?? 0)} onChange={(v) => setStyle(node.id, { blur: v || undefined })} format={(v) => `${v}px`} /></SRow>
        <SRow node={node} k={["backdropBlur"]} label="Glass blur"><Slider ariaLabel="Backdrop blur" min={0} max={60} value={Number(s.backdropBlur ?? 0)} onChange={(v) => setStyle(node.id, { backdropBlur: v || undefined })} format={(v) => `${v}px`} /></SRow>
        <SRow node={node} k={["cursor"]} label="Pointer cursor"><Switch label="Pointer cursor" checked={s.cursor === "pointer"} onChange={(v) => setStyle(node.id, { cursor: v ? "pointer" : undefined })} /></SRow>
      </Group>
      <ThreeDGroup node={node} />
      <Group title="Interactions">
        <div className="pad"><Segmented<typeof state> id={`${node.id}-st`} size="sm" className="seg--tight" value={state} onChange={setState} options={[{ value: "hover", label: "Hover", title: "While the pointer is over it" }, { value: "press", label: "Press", title: "While it's pressed" }, { value: "focus", label: "Focus", title: "Keyboard focus" }, { value: "disabled", label: "Disabled", title: "While disabled" }, { value: "current", label: "Current", title: "Links: on the page they point to" }]} /></div>
        {(state === "focus" || state === "disabled" || state === "current") && (
          <Row label={<span className="srow-label">Show on canvas<em className="hint">{state === "focus" ? " keyboard focus" : state === "disabled" ? " when it can't be used" : " link to the page you're on"}</em></span>}>
            <Switch label="Show state on canvas" checked={forced?.id === node.id && forced.state === state} onChange={(v) => useStudio.getState().setForceState(v ? { id: node.id, state } : null)} />
          </Row>
        )}
        <Row label="Scale"><Slider ariaLabel={`${state} scale`} min={0.8} max={1.2} step={0.01} value={Number(inter.scale ?? 1)} onChange={(v) => setInter({ scale: v === 1 ? undefined : v })} format={(v) => `${v.toFixed(2)}×`} /></Row>
        <Row label="Lift"><Slider ariaLabel={`${state} lift`} min={-20} max={20} value={Number(inter.y ?? 0)} onChange={(v) => setInter({ y: v || undefined })} format={(v) => `${v}px`} /></Row>
        <Row label="Nudge sideways"><Slider ariaLabel={`${state} nudge`} min={-20} max={20} value={Number(inter.x ?? 0)} onChange={(v) => setInter({ x: v || undefined })} format={(v) => `${v}px`} /></Row>
        <Row label="Rotate"><Slider ariaLabel={`${state} rotate`} min={-20} max={20} value={Number(inter.rotate ?? 0)} onChange={(v) => setInter({ rotate: v || undefined })} format={(v) => `${v}°`} /></Row>
        <Row label="Opacity"><Slider ariaLabel={`${state} opacity`} min={0} max={1} step={0.01} value={Number(inter.opacity ?? 1)} onChange={(v) => setInter({ opacity: v === 1 ? undefined : v })} format={(v) => `${Math.round(v * 100)}%`} /></Row>
        <Row label="Shadow"><Segmented id={`${node.id}-${state}-sh`} size="sm" value={String(inter.shadow ?? "")} onChange={(x) => setInter({ shadow: x || undefined })} options={[{ value: "", label: "—" }, { value: "shadow.sm", label: "S" }, { value: "shadow.md", label: "M" }, { value: "shadow.lg", label: "L" }]} /></Row>
        <Row stack label="Background"><ColorPicker label={`${state} background`} value={inter.background} onChange={(v) => setInter({ background: v })} project={project} /></Row>
        <Row stack label="Text color"><ColorPicker label={`${state} text color`} value={inter.color} onChange={(v) => setInter({ color: v })} project={project} /></Row>
        <Row label="Speed"><Slider ariaLabel="Transition speed" min={60} max={800} step={10} value={fx.transition ?? 200} onChange={(v) => setFx(node.id, { transition: v })} format={(v) => `${v}ms`} /></Row>
        <Row stack label="Easing"><EasingPicker ariaLabel="Interaction easing" defaultLabel="Smooth (default)" value={fx.easing} onChange={(e) => setFx(node.id, { easing: e })} /></Row>
      </Group>
      <Group title="Appear on scroll" footer="Plays when it scrolls into view in Preview and the published site.">
        <Row label="Animation"><Select ariaLabel="Appear animation" value={ap?.animation && animationById(project, ap.animation) ? `anim:${ap.animation}` : ap?.preset ?? ""} onChange={pickAppear} options={appearOptions(project, APPEAR_OPTS)} /></Row>
        {ap && <>
          <Row label="Duration"><Slider ariaLabel="Appear duration" min={150} max={2000} step={50} value={ap.duration} onChange={(v) => setFx(node.id, { appear: { ...ap, duration: v } })} format={(v) => `${v}ms`} /></Row>
          <Row label="Delay"><Slider ariaLabel="Appear delay" min={0} max={1500} step={50} value={ap.delay} onChange={(v) => setFx(node.id, { appear: { ...ap, delay: v } })} format={(v) => `${v}ms`} /></Row>
          <SplitRows node={node} fx={fx} setFx={(patch) => setFx(node.id, patch)} />
          {ap.animation && anims.some((a) => a.id === ap.animation) && <div className="pad"><Button kind="plain" size="sm" wide onClick={() => useStudio.getState().openMotion("animations", ap.animation)}>Edit this animation in Motion</Button></div>}
          {!ap.animation && ap.preset.startsWith("slide") && <Row label="Distance"><Slider ariaLabel="Appear distance" min={8} max={200} value={ap.distance ?? 32} onChange={(v) => setFx(node.id, { appear: { ...ap, distance: v } })} format={(v) => `${v}px`} /></Row>}
          <div className="pad"><Button kind="tinted" size="sm" wide icon={<Play size={14} strokeWidth={2.6} />} onClick={replay}>Play animation</Button></div>
        </>}
      </Group>
      <MotionPlus node={node} project={project} setFx={(patch) => setFx(node.id, patch)} />
      <MotionEffects node={node} project={project} setFx={(patch) => setFx(node.id, patch)} />
    </>
  );
}


const ORIGINS = ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"] as const;
/** 3D transform (styles, so they can change per breakpoint). */
function ThreeDGroup({ node }: { node: Node }) {
  const setStyle = useStudio((s) => s.setStyle);
  const s = useStyleView(node).s;
  const deg = (v: number) => `${v}°`;
  return (
    <Group title="3D" footer="Give the parent some Depth to make 3D turns look closer or further away.">
      <SRow node={node} k={["rotateX"]} label="Turn X"><Slider ariaLabel="Rotate X" min={-180} max={180} value={Number(s.rotateX ?? 0)} onChange={(v) => setStyle(node.id, { rotateX: v || undefined })} format={deg} /></SRow>
      <SRow node={node} k={["rotateY"]} label="Turn Y"><Slider ariaLabel="Rotate Y" min={-180} max={180} value={Number(s.rotateY ?? 0)} onChange={(v) => setStyle(node.id, { rotateY: v || undefined })} format={deg} /></SRow>
      <SRow node={node} k={["skewX"]} label="Skew X"><Slider ariaLabel="Skew X" min={-45} max={45} value={Number(s.skewX ?? 0)} onChange={(v) => setStyle(node.id, { skewX: v || undefined })} format={deg} /></SRow>
      <SRow node={node} k={["skewY"]} label="Skew Y"><Slider ariaLabel="Skew Y" min={-45} max={45} value={Number(s.skewY ?? 0)} onChange={(v) => setStyle(node.id, { skewY: v || undefined })} format={deg} /></SRow>
      <SRow node={node} k={["perspective"]} label="3D depth"><Slider ariaLabel="Perspective" min={0} max={3000} step={50} value={Number(s.perspective ?? 0)} onChange={(v) => setStyle(node.id, { perspective: v || undefined })} format={(v) => (v ? `${v}px` : "Off")} /></SRow>
      <SRow node={node} k={["transformOrigin"]} label="Turn around"><Select ariaLabel="Transform origin" value={s.transformOrigin ?? "center"} onChange={(v) => setStyle(node.id, { transformOrigin: v === "center" ? undefined : (v as StyleTokens["transformOrigin"]) })} options={ORIGINS.map((o) => ({ value: o, label: o[0]!.toUpperCase() + o.slice(1) }))} /></SRow>
      <SRow node={node} k={["preserve3d"]} label="Keep children in 3D"><Switch label="Keep children in 3D" checked={!!s.preserve3d} onChange={(v) => setStyle(node.id, { preserve3d: v || undefined })} /></SRow>
      <SRow node={node} k={["backfaceHidden"]} label="Hide the back"><Switch label="Hide the back" checked={!!s.backfaceHidden} onChange={(v) => setStyle(node.id, { backfaceHidden: v || undefined })} /></SRow>
    </Group>
  );
}

// ---------------------------------------------------------------- Components

function InstanceInspector({ node, project }: { node: Node; project: Project }) {
  const def = componentOf(project, node.props.component as string);
  const st = useStudio.getState();
  const [tab, setTab] = useState<"props" | "style" | "effects">("props");
  if (!def) return <div className="inspector"><p className="empty-note">This component was deleted.</p></div>;
  const values = (node.props.values ?? {}) as Record<string, unknown>;
  const count = instancesOf(project, def.id).length;
  const variant = String(node.props.variant ?? "");
  return (
    <div className="inspector">
      <header className="insp-head">
        <span className="block-icon" style={{ background: "#5E5CE6", width: 32, height: 32, borderRadius: 9 }}><ComponentIcon size={18} strokeWidth={2.4} color="#fff" /></span>
        <div className="insp-head__text">
          <input className="insp-name" aria-label="Layer name" value={node.name ?? def.name} onChange={(e) => st.rename(node.id, e.target.value === def.name ? "" : e.target.value)} />
          <p>Instance of {def.name} · used {count}×</p>
        </div>
      </header>
      <div className="insp-actions">
        <button type="button" onClick={() => st.editComponent(def.id, variant)} title="Edit component"><PencilRuler size={16} strokeWidth={2.4} /><span>Edit</span></button>
        <button type="button" onClick={() => st.detach(node.id)} title="Detach instance"><Unlink size={16} strokeWidth={2.4} /><span>Detach</span></button>
        <button type="button" onClick={() => st.duplicate(node.id)} title="Duplicate"><Copy size={16} strokeWidth={2.4} /><span>Copy</span></button>
        <button type="button" className="danger" onClick={() => st.remove(node.id)} title="Delete"><Trash2 size={16} strokeWidth={2.4} /><span>Delete</span></button>
      </div>
      <div className="insp-tabs">
        <Segmented id="inst-tab" value={tab} onChange={setTab} options={[{ value: "props", label: "Props" }, { value: "style", label: "Style" }, { value: "effects", label: "Effects" }]} />
      </div>
      {tab === "props" && <>
        {(project.components?.length ?? 0) > 1 && (
          <Group title="Component" footer="Swap keeps every prop, slot and variant that the other component also has.">
            <Row label="Instance of"><Select ariaLabel="Swap component" value={def.id} onChange={(x) => { if (x !== def.id) st.swap(node.id, x); }} options={(project.components ?? []).map((c) => ({ value: c.id, label: c.name }))} /></Row>
          </Group>
        )}
        {pickableVariants(def).length > 0 && (
          <Group title="Variant">
            <Row label="Look" stack>
              <Segmented id={`${node.id}-variant`} size="sm" value={variant} onChange={(x) => st.setProps(node.id, { variant: x })} options={[{ value: "", label: "Default" }, ...pickableVariants(def).map((v) => ({ value: v.id, label: v.name }))]} />
            </Row>
          </Group>
        )}
        <Group title="Props" footer={def.props.length ? "Leave a prop empty to use the component's own value." : "No props yet. Edit the component and tap ◆ Prop next to any text, image or link."}>
          {def.props.map((prop) => <InstanceProp key={prop.key} node={node} def={def} prop={prop} value={values[prop.key]} project={project} />)}
        </Group>
        {Object.keys(values).length > 0 && <div className="pad"><Button kind="plain" size="sm" wide onClick={() => st.setProps(node.id, { values: {} })}>Reset all overrides</Button></div>}
        <InstanceWiring node={node} def={def} project={project} />
      </>}
      {tab === "props" && <VisibilityRules node={node} project={project} />}
      {tab === "style" && <StyleEditor node={node} project={project} />}
      {tab === "effects" && <EffectsEditor node={node} project={project} />}
      <div className="insp-meta">component.instance · {def.name}</div>
    </div>
  );
}

function InstanceProp({ node, def, prop, value, project }: { node: Node; def: ComponentDef; prop: ComponentDef["props"][number]; value: unknown; project: Project }) {
  const st = useStudio.getState();
  const bound = node.bind?.[`values.${prop.key}`];
  const fallback = propDefault(def, prop);
  const spec: PropSpec = { type: prop.type === "text" ? "text" : prop.type === "image" ? "image" : prop.type === "number" ? "number" : "string", label: prop.label };
  const sources = ["boolean", "link", "option", "icon", "color", "slot"].includes(prop.type) ? [] : bindSources(project, spec, node.id);
  const label = <span className="srow-label"><Diamond size={11} strokeWidth={2.8} className="diamond" />{prop.label}{value !== undefined && <button type="button" className="srow-reset" onClick={() => st.setInstanceValue(node.id, prop.key, undefined)}>Reset</button>}</span>;
  if (bound) {
    return (
      <Row label={label}>
        <Select ariaLabel={prop.label} value={bound} onChange={(x) => st.setInstanceBind(node.id, prop.key, x || null)} options={[{ value: "", label: "Fixed value" }, ...sources]} />
      </Row>
    );
  }
  switch (prop.type) {
    case "boolean":
      return <Row label={label}><Switch label={prop.label} checked={(value ?? fallback) !== false} onChange={(x) => st.setInstanceValue(node.id, prop.key, x)} /></Row>;
    case "number":
      return <Row label={label}><Stepper value={Number(value ?? fallback ?? 0)} onChange={(x) => st.setInstanceValue(node.id, prop.key, x)} /></Row>;
    case "link":
      return <Row label={label}><Select ariaLabel={prop.label} value={String(value ?? fallback ?? "/")} onChange={(x) => st.setInstanceValue(node.id, prop.key, x)} options={project.pages.map((p) => ({ value: p.route, label: p.collection ? `${p.name} (each item)` : p.name }))} /></Row>;
    case "option": {
      const opts = (prop.options ?? []).map((o) => ({ value: o, label: cap(o) }));
      const cur = String(value ?? fallback ?? opts[0]?.value ?? "");
      const pick = (x: string) => st.setInstanceValue(node.id, prop.key, x === fallback ? undefined : x);
      return <Row label={label} stack={opts.length > 3}>{opts.length <= 4 ? <Segmented id={`${node.id}-${prop.key}`} size="sm" value={cur} onChange={pick} options={opts} /> : <Select ariaLabel={prop.label} value={cur} onChange={pick} options={opts} />}</Row>;
    }
    case "icon":
      return <Row label={label} stack><IconField label={prop.label} value={String(value ?? fallback ?? "sparkles")} onChange={(x) => st.setInstanceValue(node.id, prop.key, x === fallback ? undefined : x)} /></Row>;
    case "color":
      return <Row label={label} stack><ColorPicker label={prop.label} value={value ?? fallback} onChange={(x) => st.setInstanceValue(node.id, prop.key, x || undefined)} project={project} /></Row>;
    case "slot": {
      const fillNode = (node.children ?? []).find((c) => c.type === "component.slot" && c.props.slot === prop.key);
      const n = fillNode?.children?.length ?? 0;
      return (
        <Row label={<span className="srow-label"><Diamond size={11} strokeWidth={2.8} className="diamond" />{prop.label}</span>} stack>
          <div className="slot-row">
            <span>{n ? `${n} layer${n === 1 ? "" : "s"} from this page` : "Default content"}</span>
            {fillNode && <button type="button" className="link-btn" onClick={() => st.select(fillNode.id)}>Select slot</button>}
            {n > 0 && <button type="button" className="link-btn" onClick={() => st.remove(fillNode!.id)}>Clear</button>}
          </div>
          <p className="hint">Drag layers onto this area on the canvas.</p>
        </Row>
      );
    }
    default:
      return (
        <Row label={label} stack>
          <TextInput ariaLabel={prop.label} value={String(value ?? "")} placeholder={String(fallback ?? "")} onChange={(x) => st.setInstanceValue(node.id, prop.key, x === "" ? undefined : x)} multiline={prop.type === "text" && String(fallback ?? "").length > 40} rows={2} mono={prop.type === "image"} />
          {sources.length > 0 && <button type="button" className="link-btn" onClick={() => st.setInstanceBind(node.id, prop.key, sources[0]!.value)}><Database size={12} strokeWidth={2.6} /> Connect to data</button>}
        </Row>
      );
  }
}

function ComponentSettings({ def, project }: { def: ComponentDef; project: Project }) {
  const st = useStudio.getState();
  const variantId = useStudio((s) => s.variantId);
  const commit = useStudio((s) => s.commit);
  const [confirm, setConfirm] = useState(false);
  const count = instancesOf(project, def.id).length;
  return (
    <div className="inspector">
      <header className="insp-head">
        <span className="block-icon" style={{ background: "#5E5CE6", width: 32, height: 32, borderRadius: 9 }}><ComponentIcon size={18} strokeWidth={2.4} color="#fff" /></span>
        <div className="insp-head__text">
          <input className="insp-name" aria-label="Component name" value={def.name} onChange={(e) => commit((p) => renameComponent(p, def.id, e.target.value), { coalesce: `cname:${def.id}` })} />
          <p>Component · used {count}× · edits update every instance</p>
        </div>
      </header>
      <Group title="Props" footer="Select a layer and tap ◆ Prop to add more.">
        {!def.props.length && <p className="empty-note">No props yet.</p>}
        {def.props.map((prop) => (
          <div key={prop.key} className="cprop">
            <Diamond size={12} strokeWidth={2.8} className="diamond" />
            <input aria-label="Prop label" value={prop.label} onChange={(e) => commit((p) => updateComponentProp(p, def.id, prop.key, { label: e.target.value }), { coalesce: `plabel:${prop.key}` })} />
            <span className="cprop__type">{prop.type}</span>
            <button type="button" aria-label={`Remove ${prop.label}`} onClick={() => commit((p) => removeComponentProp(p, def.id, prop.key))}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
      </Group>
      <Group title="Variants" footer="Pick a variant in the bar above the canvas, then restyle layers. Only the differences are saved.">
        <div className={`cprop${!variantId ? " is-on" : ""}`} onClick={() => st.setVariantId("")} role="button"><span className="vdot" />Default<span className="cprop__type">base</span></div>
        {pickableVariants(def).map((v) => (
          <div key={v.id} className={`cprop${variantId === v.id ? " is-on" : ""}`} onClick={() => st.setVariantId(v.id)} role="button">
            <span className="vdot vdot--v" />
            <input aria-label="Variant name" value={v.name} onClick={(e) => e.stopPropagation()} onChange={(e) => commit((p) => renameVariant(p, def.id, v.id, e.target.value), { coalesce: `vname:${v.id}` })} />
            <span className="cprop__type">{Object.keys(v.styles).length} changed</span>
            <button type="button" aria-label={`Remove ${v.name}`} onClick={(e) => { e.stopPropagation(); commit((p) => removeVariant(p, def.id, v.id)); if (variantId === v.id) st.setVariantId(""); }}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => st.newVariant()}>Add variant</Button></div>
      </Group>
      <Group title="Interactive states" footer="Restyle a state and every copy animates into it when people hover or press it.">
        {(["hover", "pressed"] as const).map((stt) => {
          const v = stateVariant(def, stt);
          if (!v) return <div key={stt} className="pad"><Button kind="plain" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => st.newVariant(stt)}>{stt === "hover" ? "Hover state" : "Pressed state"}</Button></div>;
          return (
            <div key={v.id} className={`cprop${variantId === v.id ? " is-on" : ""}`} onClick={() => st.setVariantId(v.id)} role="button">
              <span className="vdot vdot--s" />{v.name}
              <span className="cprop__type">{Object.keys(v.styles).length} changed</span>
              <button type="button" aria-label={`Remove ${v.name}`} onClick={(e) => { e.stopPropagation(); commit((p) => removeVariant(p, def.id, v.id)); if (variantId === v.id) st.setVariantId(""); }}><X size={13} strokeWidth={2.6} /></button>
            </div>
          );
        })}
      </Group>
      <VariantMotion def={def} variantId={variantId} />
      <ComponentExtras def={def} project={project} />
      <Group>
        {confirm
          ? <div className="pad row-inline"><Button kind="plain" size="sm" onClick={() => setConfirm(false)}>Cancel</Button><Button kind="danger" size="sm" onClick={() => { const id = def.id; st.exitComponent(); commit((p) => deleteComponent(p, id)); }}>Delete + detach {count}</Button></div>
          : <div className="pad"><Button kind="plain" size="sm" wide onClick={() => setConfirm(true)}>Delete component…</Button></div>}
      </Group>
    </div>
  );
}

/** How copies move between variants + states: duration, easing, gliding layers, and a per-variant override. */
function VariantMotion({ def, variantId }: { def: ComponentDef; variantId: string }) {
  const st = useStudio.getState();
  const commit = st.commit;
  const on = def.variantMotion !== "off";
  const sel = variantId ? def.variants.find((v) => v.id === variantId) : undefined;
  const spring = def.easing && typeof def.easing === "object" && def.easing.type === "spring" ? def.easing : null;
  const own = sel?.transition;
  return (
    <Group title="Transitions" footer={on ? "Copies animate whenever their variant changes: picked in the inspector, switched by an action, or hovered and pressed. Glide moves layers that sit somewhere else in the new variant smoothly to their spot." : "Copies jump straight to the new variant."}>
      <Row label="Animate variant changes"><Switch label="Animate variant changes" checked={on} onChange={(v) => commit((p) => setComponentMotion(p, def.id, { variantMotion: v ? null : "off" }))} /></Row>
      {on && (
        <>
          <Row label="Duration"><Stepper value={def.transition ?? 200} min={0} max={2000} step={50} onChange={(v) => st.setTransition(v)} /></Row>
          <Row label="Easing" stack><EasingPicker ariaLabel="Variant easing" value={def.easing} defaultLabel="Smooth" onChange={(e) => commit((p) => setComponentMotion(p, def.id, { easing: e ?? null }))} /></Row>
          {spring && <div className="pad"><Button kind="plain" size="sm" wide onClick={() => st.setTransition(Math.round(springDuration(spring)))}>Match the spring ({Math.round(springDuration(spring))}ms)</Button></div>}
          <Row label="Glide layers"><Switch label="Glide layers" checked={!!def.layoutMotion} onChange={(v) => commit((p) => setComponentMotion(p, def.id, { layoutMotion: v || null }))} /></Row>
          {sel && sel.state !== "container" && (
            <>
              <Row label={`Into “${sel.name}”`}><Segmented id="vt-own" size="sm" value={own ? "own" : "same"} onChange={(v) => commit((p) => setVariantTransition(p, def.id, sel.id, v === "own" ? { duration: def.transition ?? 200, easing: def.easing } : null))} options={[{ value: "same", label: "Same" }, { value: "own", label: "Own" }]} /></Row>
              {own && (
                <>
                  <Row label="Its duration"><Stepper value={own.duration ?? def.transition ?? 200} min={0} max={3000} step={50} onChange={(v) => commit((p) => setVariantTransition(p, def.id, sel.id, { ...own, duration: v }), { coalesce: `vtd:${sel.id}` })} /></Row>
                  <Row label="Its easing" stack><EasingPicker ariaLabel="Easing into this variant" value={own.easing} defaultLabel="Smooth" onChange={(e) => commit((p) => setVariantTransition(p, def.id, sel.id, { ...own, easing: e }))} /></Row>
                </>
              )}
            </>
          )}
        </>
      )}
    </Group>
  );
}

/** v2.3c: put a map on an address (free OpenStreetMap search), moving its centre + first pin there. */
function MapFind({ node, address }: { node: Node; address: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="link-btn" disabled={busy || !address.trim()} data-map-find onClick={async () => {
      const st = useStudio.getState(); setBusy(true);
      try {
        const hit = await geocode(address);
        if (!hit) { st.flash(`Couldn't find "${address}"`); return; }
        const pins = Array.isArray(node.props.pins) ? [...(node.props.pins as Record<string, unknown>[])] : [];
        const title = address.split(",")[0]!.trim();
        if (pins.length) pins[0] = { ...pins[0], lat: hit.lat, lng: hit.lng, title: pins.length === 1 || !pins[0]!.title ? title : pins[0]!.title }; else pins.push({ title, lat: hit.lat, lng: hit.lng });
        st.setProps(node.id, { lat: Math.round(hit.lat * 1e6) / 1e6, lng: Math.round(hit.lng * 1e6) / 1e6, pins });
        st.flash(`Map moved to ${hit.label.split(",").slice(0, 2).join(",")}`);
      } catch (e) { st.flash((e as Error).message); } finally { setBusy(false); }
    }}>{busy ? "Finding…" : "Find on map"}</button>
  );
}
