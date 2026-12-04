import { RotateCcw } from "lucide-react";
import {
  CSS_PROPS, CSS_PROP_GROUPS, MOTION_CATALOG, catalogOptions, catalogRef, effectsAt, overriddenFx, resetBreakpointEffects,
  type AnimRef, type CssProp, type Effects, type Node, type Project, type StyleTokens, type StyleValue,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Slider, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { ColorPicker } from "./Inspector.tsx";

/**
 * v1.0e motion controls: catalog pickers, animations played by states, show / hide, staggered children,
 * layout glide, scroll timelines, page morphs, appear extras, per-breakpoint effects and every other CSS property.
 */

type Use = Parameters<typeof catalogOptions>[0];
/** Library animations first, then the catalog grouped by kind. */
export function animOptions(project: Project, use: Use, none = "None"): { value: string; label: string; group?: string }[] {
  const lib = (project.motion?.animations ?? []).map((a) => ({ value: a.id, label: `✦ ${a.name}`, group: "Your animations" }));
  const cat = catalogOptions(use).flatMap((g) => g.options.map((o) => ({ ...o, group: g.group })));
  return [{ value: "", label: none }, ...lib, ...cat];
}
export const CATALOG_COUNT = MOTION_CATALOG.length;

function RefPicker({ label, value, use, project, onChange }: { label: string; value: AnimRef | undefined; use: Use; project: Project; onChange: (r: AnimRef | undefined) => void }) {
  return <>
    <Row label={label}><Select ariaLabel={label} value={value?.animation ?? ""} onChange={(v) => onChange(v ? { ...(value ?? {}), animation: v } : undefined)} options={animOptions(project, use)} /></Row>
    {value && <Row label="Duration"><Slider ariaLabel={`${label} duration`} min={0} max={4000} step={50} value={value.duration ?? 0} onChange={(v) => onChange({ ...value, duration: v || undefined })} format={(v) => (v ? `${v}ms` : "Its own")} /></Row>}
  </>;
}

/** Effects banner on tablet / phone: effects you change here apply on this breakpoint (and narrower). */
export function BreakpointFxBanner({ node }: { node: Node }) {
  const device = useStudio((s) => s.device);
  const commit = useStudio((s) => s.commit);
  if (device === "desktop") return null;
  const changed = overriddenFx(node, device);
  const keys = Object.keys(changed) as (keyof Effects)[];
  return <div className="pad bp-fx" data-testid="bp-fx">
    <p className="hint">Effects you change here apply on <b>{device}</b> and narrower screens. Turn something off to drop it there.{keys.length ? ` Changed here: ${keys.map((k) => `${k}${changed[k] === "off" ? " (off)" : ""}`).join(", ")}.` : ""}</p>
    {keys.length > 0 && <Button kind="plain" size="sm" icon={<RotateCcw size={13} />} onClick={() => commit((p) => resetBreakpointEffects(p, node.id, device))}>Follow the wider screen again</Button>}
  </div>;
}

/** Effects as they are on the device being edited. */
export function useFxView(node: Node, project: Project): Node {
  const device = useStudio((s) => s.device);
  return device === "desktop" || !node.responsiveEffects ? node : { ...node, effects: effectsAt(node, device, project) };
}

export function MotionPlus({ node, project, setFx }: { node: Node; project: Project; setFx: (patch: Partial<Effects>) => void }) {
  const fx = node.effects ?? {};
  const ap = fx.appear;
  const kids = (node.children?.length ?? 0) > 0 || /repeat|collection/.test(node.type);
  const st = fx.stagger;
  const tl = fx.scrollTimeline;
  return <>
    {ap && <Group title="Appear: more" footer="Replays and scroll-out exits play every time it comes back into view.">
      <Row label="Play again on return"><Switch label="Replay on return" checked={!!ap.repeat} onChange={(v) => setFx({ appear: { ...ap, repeat: v || undefined } })} /></Row>
      <Row label="When it scrolls out"><Select ariaLabel="Scroll-out animation" value={ap.exit ?? ""} onChange={(v) => setFx({ appear: { ...ap, exit: v || undefined } })} options={animOptions(project, "exit", "Nothing")} /></Row>
      <Row stack label="Starts"><Segmented id={`${node.id}-trig`} size="sm" value={ap.trigger ?? "view"} onChange={(v) => setFx({ appear: { ...ap, trigger: v === "load" ? "load" : undefined } })} options={[{ value: "view", label: "In view" }, { value: "load", label: "On page load" }]} /></Row>
      {ap.trigger !== "load" && <Row label="How much in view"><Slider ariaLabel="Appear threshold" min={0} max={1} step={0.05} value={ap.threshold ?? 0.12} onChange={(v) => setFx({ appear: { ...ap, threshold: v === 0.12 ? undefined : v } })} format={(v) => `${Math.round(v * 100)}%`} /></Row>}
      {ap.split && <Row stack label="Reveal order"><Segmented id={`${node.id}-sfrom`} size="sm" className="seg--tight" value={ap.staggerFrom ?? "start"} onChange={(v) => setFx({ appear: { ...ap, staggerFrom: v === "start" ? undefined : v } })} options={[{ value: "start", label: "Start" }, { value: "end", label: "End" }, { value: "center", label: "Centre" }, { value: "edges", label: "Edges" }, { value: "random", label: "Random" }]} /></Row>}
    </Group>}

    {kids && <Group title="Children one by one" footer="Each layer inside plays the animation a little after the one before it.">
      <Row label="Stagger children"><Switch label="Stagger children" checked={!!st} onChange={(v) => setFx({ stagger: v ? { gap: 80 } : undefined })} /></Row>
      {st && <>
        <Row label="Animation"><Select ariaLabel="Stagger animation" value={st.animation ?? ""} onChange={(v) => setFx({ stagger: { ...st, animation: v || undefined } })} options={animOptions(project, "appear", "Fade up (soft)")} /></Row>
        <Row label="Gap"><Slider ariaLabel="Stagger gap" min={10} max={600} step={10} value={st.gap} onChange={(v) => setFx({ stagger: { ...st, gap: v } })} format={(v) => `${v}ms`} /></Row>
        <Row stack label="Order"><Segmented id={`${node.id}-stf`} size="sm" className="seg--tight" value={st.from ?? "start"} onChange={(v) => setFx({ stagger: { ...st, from: v === "start" ? undefined : v } })} options={[{ value: "start", label: "Start" }, { value: "end", label: "End" }, { value: "center", label: "Centre" }, { value: "edges", label: "Edges" }, { value: "random", label: "Random" }]} /></Row>
      </>}
    </Group>}

    <Group title="Play on hover, press + focus" footer="Any animation, played while the state lasts (stacks with the Interactions styles above).">
      <RefPicker label="On hover" value={fx.hoverAnimation} use="hover" project={project} onChange={(r) => setFx({ hoverAnimation: r })} />
      <RefPicker label="On press" value={fx.pressAnimation} use="hover" project={project} onChange={(r) => setFx({ pressAnimation: r })} />
      <RefPicker label="On keyboard focus" value={fx.focusAnimation} use="hover" project={project} onChange={(r) => setFx({ focusAnimation: r })} />
    </Group>

    <Group title="Show + hide" footer="Plays when a Show / Hide step (Logic) shows or hides this layer.">
      <RefPicker label="When shown" value={fx.enter} use="appear" project={project} onChange={(r) => setFx({ enter: r })} />
      <RefPicker label="When hidden" value={fx.exit} use="exit" project={project} onChange={(r) => setFx({ exit: r })} />
    </Group>

    <Group title="Scroll-linked animation" footer={tl ? (tl.source === "page" ? "Scrubs through the animation as the whole page scrolls. Pure CSS: Chrome, Edge and Safari 26+." : "Scrubs through the animation as this layer moves into view. Pure CSS: Chrome, Edge and Safari 26+.") : "Any animation, scrubbed by scrolling instead of time."}>
      <Row label="Animation"><Select ariaLabel="Scroll-linked animation" value={tl?.animation ?? ""} onChange={(v) => setFx({ scrollTimeline: v ? { source: tl?.source ?? "view", animation: v, ...(tl?.range ? { range: tl.range } : {}) } : undefined })} options={animOptions(project, "scroll", "Off")} /></Row>
      {tl && <>
        <Row stack label="Follows"><Segmented id={`${node.id}-tls`} size="sm" value={tl.source} onChange={(v) => setFx({ scrollTimeline: { ...tl, source: v } })} options={[{ value: "view", label: "Coming into view" }, { value: "page", label: "The whole page" }]} /></Row>
        <Row label="Range"><TextInput ariaLabel="Scroll range" value={tl.range ?? ""} onChange={(v) => setFx({ scrollTimeline: { ...tl, range: v || undefined } })} placeholder={tl.source === "page" ? "0% 100%" : "entry 0% cover 50%"} /></Row>
      </>}
    </Group>

    <Group title="Layout + pages" footer="Glide: size and position changes animate instead of jumping. Morph name: a layer with the same name on the next page morphs into this one.">
      <Row label="Glide when it moves"><Switch label="Layout animation" checked={!!fx.layout} onChange={(v) => setFx({ layout: v ? { duration: 450 } : undefined })} /></Row>
      {fx.layout && <Row label="Glide time"><Slider ariaLabel="Layout duration" min={100} max={1500} step={50} value={fx.layout.duration} onChange={(v) => setFx({ layout: { ...fx.layout!, duration: v } })} format={(v) => `${v}ms`} /></Row>}
      <Row label="Morph name"><TextInput ariaLabel="Morph name" value={fx.morphName ?? ""} onChange={(v) => setFx({ morphName: v.replace(/[^A-Za-z0-9_-]/g, "-") || undefined })} placeholder="e.g. hero-image" /></Row>
    </Group>
  </>;
}

/** Catalog loops (in the Loop menu): custom loops point at "cat:<id>". */
export const catalogLoopOptions = () => catalogOptions("loop").flatMap((g) => g.options.map((o) => ({ value: `anim:${o.value}`, label: o.label, group: g.group })));
export const catalogAppearOptions = () => catalogOptions("appear").flatMap((g) => g.options.map((o) => ({ value: `anim:${o.value}`, label: o.label, group: g.group })));
export { catalogRef };

// ---------------------------------------------------------------- every other CSS property

function CssField({ prop, value, project, onChange }: { prop: CssProp; value: StyleValue | undefined; project: Project; onChange: (v: StyleValue | undefined) => void }) {
  const label = prop.label;
  if (prop.kind === "enum") return <Select ariaLabel={label} value={value === undefined ? "" : String(value)} onChange={(v) => onChange(v || undefined)} options={[{ value: "", label: "—" }, ...(prop.options ?? []).map((o) => ({ value: o, label: o }))]} />;
  if (prop.kind === "color") return <ColorPicker label={label} value={value} onChange={(v) => onChange(v || undefined)} project={project} />;
  if (prop.kind === "number") return <TextInput ariaLabel={label} value={value === undefined ? "" : String(value)} onChange={(v) => { const n = Number(v); onChange(v.trim() === "" || !Number.isFinite(n) ? undefined : n); }} placeholder={prop.unit ? `0 ${prop.unit}` : "0"} />;
  return <TextInput ariaLabel={label} mono={prop.kind === "text"} value={value === undefined ? "" : String(value)} onChange={(v) => onChange(v.trim() === "" ? undefined : prop.kind === "length" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : v)} placeholder={prop.placeholder ?? (prop.kind === "length" ? "px, %, rem, auto…" : "")} />;
}

/** Every remaining CSS property, grouped and searchable; values follow breakpoints, classes and variants. */
export function AllCssGroup({ s, set, project }: { s: StyleTokens; set: (patch: StyleTokens) => void; project: Project }) {
  const vals = s as Record<string, StyleValue | undefined>;
  const used = CSS_PROPS.filter((p) => vals[p.key] !== undefined).length;
  return <Group title={`All CSS${used ? ` · ${used} set` : ""}`} footer={`${CSS_PROPS.length} more properties, each with its own control. They change per breakpoint like everything else.`}>
    {CSS_PROP_GROUPS.map((g) => {
      const props = CSS_PROPS.filter((p) => p.group === g);
      const n = props.filter((p) => vals[p.key] !== undefined).length;
      return <details key={g} className="allcss" open={n > 0}>
        <summary>{g}{n ? <em className="hint"> · {n}</em> : null}</summary>
        {props.map((p) => <Row key={p.key} stack={p.kind === "text" || p.kind === "color"} label={p.label}><CssField prop={p} value={vals[p.key]} project={project} onChange={(v) => set({ [p.key]: v } as StyleTokens)} /></Row>)}
      </details>;
    })}
  </Group>;
}
