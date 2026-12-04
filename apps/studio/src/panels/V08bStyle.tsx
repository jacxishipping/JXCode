import { useState } from "react";
import { Monitor, Plus, Smartphone, Tablet, Trash2, X, MonitorUp, Laptop } from "lucide-react";
import {
  BREAKPOINT_PRESETS, FONT_BODY, FONT_HEADING, addBreakpoint, areaNames, areasAt, breakpointList, breakpointProblem, breakpointRange, breakpointUsage, deviceFamily,
  findNode, gridAreaProblem, parseAreas, parseFluid, previewWidth, primaryFamily, removeBreakpoint, updateBreakpoint, variableAxes, fluid, fluidRange,
  type MaskPreset, type Node, type Project, type ShadowLayer, type StyleTokens,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Slider, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { AssetField } from "./Assets.tsx";

// ---------------------------------------------------------------- Breakpoints

/** Every device the canvas can show, widest first: big screens, desktop, then narrower ones. */
export function orderedDevices(p: Project | null | undefined): string[] {
  const list = breakpointList(p);
  const mins = list.filter((b) => b.kind === "min").sort((a, b) => b.width - a.width).map((b) => b.id);
  const maxs = list.filter((b) => b.kind === "max").sort((a, b) => b.width - a.width).map((b) => b.id);
  return [...mins, "desktop", ...maxs];
}

export function deviceName(p: Project | null | undefined, id: string): string {
  if (id === "desktop") return "Desktop";
  if (id === "tablet") return "Tablet";
  if (id === "phone") return "Phone";
  return breakpointList(p).find((b) => b.id === id)?.name ?? id;
}

export function DeviceIcon({ p, id, size = 14 }: { p: Project | null | undefined; id: string; size?: number }) {
  const b = breakpointList(p).find((x) => x.id === id);
  if (b?.kind === "min") return <MonitorUp size={size} strokeWidth={2.4} />;
  const fam = deviceFamily(p, id);
  if (fam === "phone") return <Smartphone size={size} strokeWidth={2.4} />;
  if (fam === "tablet") return <Tablet size={size} strokeWidth={2.4} />;
  if (id !== "desktop") return <Laptop size={size} strokeWidth={2.4} />;
  return <Monitor size={size} strokeWidth={2.4} />;
}

/** Chips for every breakpoint + "+" to manage them. */
export function BreakpointChips({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const project = useStudio((s) => s.project)!;
  const ids = orderedDevices(project);
  return (
    <div className="bp-chips" role="tablist" aria-label="Breakpoints">
      {ids.map((id) => {
        const b = breakpointList(project).find((x) => x.id === id);
        return (
          <button key={id} type="button" role="tab" aria-selected={id === value} className={`bp-chip${id === value ? " is-on" : ""}`} onClick={() => onChange(id)} title={b ? `${b.name} (${breakpointRange(b)})` : "Desktop: the base styles"}>
            <DeviceIcon p={project} id={id} size={13} /><span>{deviceName(project, id)}</span>
          </button>
        );
      })}
      <button type="button" className="bp-chip bp-chip--add" aria-label="Manage breakpoints" title="Add or edit breakpoints" onClick={() => useStudio.getState().setSheet("breakpoints")}><Plus size={13} strokeWidth={2.6} /></button>
    </div>
  );
}

/** What a breakpoint inherits from + what it affects, in plain words. */
export function breakpointNote(p: Project, id: string, overrides: number): string {
  if (id === "desktop") return "Base styles. Every other breakpoint inherits these.";
  const b = breakpointList(p).find((x) => x.id === id);
  if (!b) return "";
  const n = overrides ? ` (${overrides} change${overrides === 1 ? "" : "s"})` : "";
  if (b.kind === "min") return `${b.name} overrides${n}: screens ${b.width}px and wider. Inherits desktop.`;
  return `${b.name} overrides${n}: screens ${b.width}px and narrower, and every smaller breakpoint inherits them.`;
}

export function BreakpointsManager() {
  const project = useStudio((s) => s.project)!;
  const device = useStudio((s) => s.device);
  const { commit, setDevice, flash } = useStudio.getState();
  const [name, setName] = useState("");
  const [width, setWidth] = useState(767);
  const [kind, setKind] = useState<"max" | "min">("max");
  const [confirm, setConfirm] = useState<string | null>(null);
  const list = breakpointList(project);
  const problem = breakpointProblem(project, { name: name.trim() || "Custom", width, kind });
  const add = (input: { name: string; width: number; kind: "max" | "min" }) => {
    let id = "";
    if (commit((p) => { const r = addBreakpoint(p, input); id = r.id; return r.project; })) { setDevice(id); flash(`${input.name} added (${input.kind === "max" ? "≤" : "≥"} ${input.width}px). Styles you set there only apply at that size.`); }
  };
  const presets = BREAKPOINT_PRESETS.filter((b) => !list.some((x) => x.width === b.width && x.kind === b.kind));
  return (
    <div className="bp-manager">
      <p className="note">Breakpoints are screen widths where your design can change. Desktop is the base; narrower breakpoints cascade down, wider ones stack up.</p>
      <div className="bp-list" role="list">
        <div className="bp-item" role="listitem">
          <span className="bp-item__icon"><Monitor size={15} strokeWidth={2.4} /></span>
          <span className="bp-item__name">Desktop</span>
          <span className="bp-item__range">base · previews at 1280px</span>
        </div>
        {[...list].sort((a, b) => (a.kind === b.kind ? b.width - a.width : a.kind === "min" ? -1 : 1)).map((b) => {
          const builtin = b.id === "tablet" || b.id === "phone";
          const used = breakpointUsage(project, b.id);
          return (
            <div key={b.id} className={`bp-item${device === b.id ? " is-on" : ""}`} role="listitem">
              <span className="bp-item__icon"><DeviceIcon p={project} id={b.id} size={15} /></span>
              {builtin ? <span className="bp-item__name">{b.name}</span>
                : <input className="bp-item__input" aria-label={`${b.name} name`} value={b.name} onChange={(e) => commit((p) => updateBreakpoint(p, b.id, { name: e.target.value }), { coalesce: `bpname:${b.id}` })} />}
              {builtin ? <span className="bp-item__range">{breakpointRange(b)} · previews at {previewWidth(project, b.id)}px</span> : (
                <span className="bp-item__edit">
                  <Segmented<"max" | "min"> id={`bpk-${b.id}`} size="sm" value={b.kind} onChange={(k) => commit((p) => updateBreakpoint(p, b.id, { kind: k }))} options={[{ value: "max", label: "≤" }, { value: "min", label: "≥" }]} />
                  <Stepper value={b.width} min={240} max={3840} step={1} onChange={(w) => { if (!breakpointProblem(project, { name: b.name, width: w, kind: b.kind }, b.id)) commit((p) => updateBreakpoint(p, b.id, { width: w }), { coalesce: `bpw:${b.id}` }); }} />
                </span>
              )}
              <button type="button" className="bp-item__go" onClick={() => setDevice(b.id)}>Edit</button>
              {!builtin && (confirm === b.id
                ? <Button kind="danger" size="sm" onClick={() => { if (device === b.id) setDevice("desktop"); commit((p) => removeBreakpoint(p, b.id)); setConfirm(null); flash(`${b.name} removed${used ? ` with its ${used} override${used === 1 ? "" : "s"}` : ""}`); }}>Delete{used ? ` + ${used}` : ""}</Button>
                : <button type="button" className="bp-item__x" aria-label={`Delete ${b.name}`} onClick={() => (used ? setConfirm(b.id) : commit((p) => removeBreakpoint(p, b.id)))}><Trash2 size={14} strokeWidth={2.4} /></button>)}
            </div>
          );
        })}
      </div>
      {presets.length > 0 && <>
        <div className="bp-sub">Quick add</div>
        <div className="chips">{presets.map((b) => <button key={`${b.kind}${b.width}`} type="button" className="chip" onClick={() => add(b)}>{b.name} {b.kind === "max" ? "≤" : "≥"} {b.width}</button>)}</div>
      </>}
      <div className="bp-sub">Custom</div>
      <div className="bp-add">
        <TextInput ariaLabel="Breakpoint name" value={name} onChange={setName} placeholder="Name, e.g. Small laptop" />
        <Segmented<"max" | "min"> id="bp-new-kind" size="sm" value={kind} onChange={setKind} options={[{ value: "max", label: "Up to" }, { value: "min", label: "From" }]} />
        <Stepper value={width} min={240} max={3840} onChange={setWidth} />
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} disabled={!!problem} onClick={() => { add({ name: name.trim() || `${kind === "max" ? "Up to" : "From"} ${width}`, width, kind }); setName(""); }}>Add</Button>
      </div>
      {problem && <p className="hint hint--warn">{problem}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Shadows

const DEFAULT_LAYER: ShadowLayer = { x: 0, y: 8, blur: 24, spread: -6, color: "rgba(0,0,0,.22)" };

export function ShadowsEditor({ value, onChange, project }: { value: ShadowLayer[] | undefined; onChange: (v: ShadowLayer[] | undefined) => void; project: Project }) {
  const layers = value ?? [];
  const set = (i: number, patch: Partial<ShadowLayer>) => onChange(layers.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="shadow-layers" aria-label="Shadow layers">
      {layers.map((l, i) => (
        <div key={i} className="shadow-layer">
          <div className="shadow-layer__head">
            <span className="shadow-layer__swatch" style={{ boxShadow: `${l.inset ? "inset " : ""}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${String(l.color).startsWith("color.") ? "rgba(0,0,0,.3)" : l.color}` }} />
            <strong>Layer {i + 1}</strong>
            <span className="row-inline"><span className="hint">Inner</span><Switch label={`Layer ${i + 1} inner`} checked={!!l.inset} onChange={(v) => set(i, { inset: v || undefined })} /></span>
            <button type="button" className="danger" aria-label={`Remove shadow layer ${i + 1}`} onClick={() => onChange(layers.length > 1 ? layers.filter((_, j) => j !== i) : undefined)}><X size={13} strokeWidth={2.6} /></button>
          </div>
          <div className="shadow-layer__grid">
            {(["x", "y", "blur", "spread"] as const).map((k) => (
              <label key={k}><span>{k === "x" ? "X" : k === "y" ? "Y" : k === "blur" ? "Blur" : "Spread"}</span><input type="number" aria-label={`Layer ${i + 1} ${k}`} value={l[k]} onChange={(e) => set(i, { [k]: Number(e.target.value) || 0 })} /></label>
            ))}
          </div>
          <ShadowColor value={l.color} onChange={(c) => set(i, { color: c })} project={project} label={`Layer ${i + 1} color`} />
        </div>
      ))}
      <Button kind="tinted" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => onChange([...layers, layers.length ? { ...DEFAULT_LAYER, y: 2, blur: 6, spread: 0, color: "rgba(0,0,0,.12)" } : DEFAULT_LAYER])}>{layers.length ? "Add layer" : "Layered shadow"}</Button>
    </div>
  );
}

function ShadowColor({ value, onChange, project, label }: { value: unknown; onChange: (v: string) => void; project: Project; label: string }) {
  const raw = String(value ?? "");
  const m = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(raw);
  const hex = m ? "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("") : raw.startsWith("#") ? raw.slice(0, 7) : "#000000";
  const alpha = m ? Number(m[4]) : raw.startsWith("#") ? 1 : 0.25;
  const rgba = (h: string, a: number) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${Math.round(a * 100) / 100})`;
  return (
    <div className="shadow-color">
      <select aria-label={`${label} source`} value={raw.startsWith("color.") ? raw : ""} onChange={(e) => onChange(e.target.value || rgba(hex, alpha))}>
        <option value="">Custom</option>
        {Object.keys(project.theme.colors).map((k) => <option key={k} value={`color.${k}`}>Theme: {k}</option>)}
      </select>
      {!raw.startsWith("color.") && <>
        <input type="color" aria-label={label} value={hex} onChange={(e) => onChange(rgba(e.target.value, alpha))} />
        <Slider ariaLabel={`${label} opacity`} min={0} max={1} step={0.01} value={alpha} onChange={(a) => onChange(rgba(hex, a))} format={(a) => `${Math.round(a * 100)}%`} />
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- Masks

const MASKS: { value: "" | MaskPreset; label: string }[] = [
  { value: "", label: "None" }, { value: "fade-bottom", label: "Fade out at the bottom" }, { value: "fade-top", label: "Fade out at the top" },
  { value: "fade-left", label: "Fade out on the left" }, { value: "fade-right", label: "Fade out on the right" }, { value: "fade-x", label: "Fade both sides" },
  { value: "fade-y", label: "Fade top + bottom" }, { value: "vignette", label: "Vignette (soft edges)" }, { value: "circle", label: "Circle" }, { value: "image", label: "Image or SVG shape" },
];

export function MaskEditor({ s, set }: { s: StyleTokens; set: (patch: StyleTokens) => void }) {
  return (
    <>
      <Row label="Mask"><Select ariaLabel="Mask" value={s.mask ?? ""} onChange={(v) => set({ mask: (v || undefined) as MaskPreset | undefined, ...(v !== "image" ? { maskImage: undefined, maskSize: undefined } : {}) })} options={MASKS} /></Row>
      {s.mask === "image" && <>
        <Row stack label="Shape image"><AssetField label="Mask image" value={s.maskImage} onChange={(v) => set({ maskImage: v || undefined })} kinds={["svg", "image"]} /></Row>
        <Row label="Fit"><Segmented id="mask-size" size="sm" value={s.maskSize ?? "cover"} onChange={(v) => set({ maskSize: v as "cover" })} options={[{ value: "cover", label: "Cover" }, { value: "contain", label: "Contain" }]} /></Row>
        <p className="hint">Black (or opaque) parts show the layer, transparent parts hide it.</p>
      </>}
    </>
  );
}

// ---------------------------------------------------------------- Variable fonts

export function familyFor(project: Project, node: Node, s: StyleTokens): string {
  const v = s.fontFamily ?? (node.type === "element.heading" ? FONT_HEADING : FONT_BODY);
  const t = project.theme.typography;
  return primaryFamily(v === FONT_HEADING ? t.headingFamily : v === FONT_BODY ? t.fontFamily : String(v));
}

export function AxesEditor({ family, s, set }: { family: string; s: StyleTokens; set: (patch: StyleTokens) => void }) {
  const axes = variableAxes(family);
  if (!axes) return null;
  const cur = s.fontAxes ?? {};
  const put = (tag: string, v: number | undefined) => {
    const next = { ...cur };
    if (v === undefined) delete next[tag]; else next[tag] = v;
    set({ fontAxes: Object.keys(next).length ? next : undefined });
  };
  return (
    <div className="axes" aria-label={`${family} axes`}>
      <div className="axes__head"><span>{family} is variable</span>{Object.keys(cur).length > 0 && <button type="button" className="link-btn" onClick={() => set({ fontAxes: undefined })}>Reset axes</button>}</div>
      {axes.map((a) => (
        <Row key={a.tag} label={<span className="srow-label">{a.label}<em className="axes__tag">{a.tag}</em></span>}>
          <Slider ariaLabel={`${a.label} axis`} min={a.min} max={a.max} step={a.step ?? (a.max - a.min > 20 ? 1 : 0.1)} value={cur[a.tag] ?? a.default} onChange={(v) => put(a.tag, v === a.default ? undefined : v)} format={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(2))} />
        </Row>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Fluid type

export function FluidSize({ value, onChange }: { value: unknown; onChange: (v: number | string | undefined) => void }) {
  const f = parseFluid(value);
  const range = fluidRange(useStudio((s) => s.project)?.theme);
  const fixed = typeof value === "number" ? value : 0;
  return (
    <div className="fluid">
      <Segmented id="fs-mode" size="sm" value={f ? "fluid" : "fixed"} onChange={(m) => onChange(m === "fluid" ? fluid(Math.max(12, Math.round((fixed || 32) * 0.6)), fixed || 48) : f ? f.max : undefined)} options={[{ value: "fixed", label: "Fixed" }, { value: "fluid", label: "Fluid" }]} />
      {f ? (
        <span className="fluid__pair">
          <label><span>Phone</span><Stepper value={f.min} min={6} max={400} onChange={(v) => onChange(fluid(v, f.max))} /></label>
          <label><span>Desktop</span><Stepper value={f.max} min={6} max={400} onChange={(v) => onChange(fluid(f.min, v))} /></label>
        </span>
      ) : <Stepper value={fixed} min={0} max={240} onChange={(v) => onChange(v || undefined)} />}
      {f && <p className="hint">Grows smoothly from {f.min}px on a {f.from ?? range.from}px phone to {f.max}px on a {f.to ?? range.to}px screen.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Grid areas

const AREA_TEMPLATES: { name: string; areas: string }[] = [
  { name: "Sidebar left", areas: "side main main / side main main" },
  { name: "Hero + 2", areas: "hero hero / a b" },
  { name: "Bento", areas: "a a b / a a c / d e e" },
  { name: "Holy grail", areas: "head head head / nav main aside / foot foot foot" },
];
const HUES = [210, 28, 140, 280, 340, 180, 50, 100];

export function GridAreasEditor({ s, set, device }: { s: StyleTokens; set: (patch: StyleTokens) => void; device: string }) {
  const text = s.gridAreas ?? "";
  const [draft, setDraft] = useState(text.split(/\s*\/\s*/).join("\n"));
  const problem = gridAreaProblem(draft);
  const rows = parseAreas(problem ? text : draft);
  const names = areaNames(problem ? text : draft);
  const save = (v: string) => { setDraft(v); if (!gridAreaProblem(v)) set({ gridAreas: parseAreas(v).map((r) => r.join(" ")).join(" / ") || undefined }); };
  return (
    <div className="areas">
      <TextInput ariaLabel="Grid areas" mono multiline rows={3} value={draft} onChange={save} placeholder={"hero hero side\na b side"} />
      {problem ? <p className="hint hint--warn">{problem}</p> : rows.length > 0 && (
        <div className="areas__preview" style={{ gridTemplateColumns: `repeat(${rows[0]!.length}, 1fr)`, gridTemplateAreas: rows.map((r) => `"${r.join(" ")}"`).join(" ") }} aria-hidden>
          {names.map((n, i) => <span key={n} style={{ gridArea: n, background: `hsl(${HUES[i % HUES.length]} 70% 55% / .22)`, borderColor: `hsl(${HUES[i % HUES.length]} 70% 45% / .7)` }}>{n}</span>)}
        </div>
      )}
      <div className="chips">
        {AREA_TEMPLATES.map((t) => <button key={t.name} type="button" className="chip" onClick={() => save(t.areas.split(" / ").join("\n"))}>{t.name}</button>)}
        {text && <button type="button" className="chip" onClick={() => { setDraft(""); set({ gridAreas: undefined }); }}>Clear</button>}
      </div>
      <p className="hint">One line per row, a name per cell (. leaves a gap). Then pick each child's area.{device === "desktop" ? " Phones stack the areas one per row unless you set areas there." : ""}</p>
    </div>
  );
}

/** For a layer inside a grid with named areas: which area it fills. */
export function GridAreaPicker({ node, project, device, value, onChange }: { node: Node; project: Project; device: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  const parent = findNode(project, node.id)?.parent;
  if (!parent || (parent.type !== "layout.grid" && parent.type !== "layout.collectionList")) return null;
  const areas = areasAt(parent, device, project) ?? parent.style?.gridAreas;
  const names = areaNames(areas);
  if (!names.length) return null;
  return (
    <Group title="Grid area" footer="Named areas come from the parent grid (Style → Layout → Areas).">
      <Row label="Fill area"><Select ariaLabel="Grid area" value={value ?? ""} onChange={(v) => onChange(v || undefined)} options={[{ value: "", label: "Next free cell" }, ...names.map((n) => ({ value: n, label: n }))]} /></Row>
    </Group>
  );
}
