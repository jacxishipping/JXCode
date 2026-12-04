import { useEffect, useRef, useState, type PointerEvent as RPE } from "react";
import { Copy, Pause, Play, Plus, Sparkles, Trash2, X } from "lucide-react";
import {
  ANIMATION_TEMPLATES, DEFAULT_CURSOR, EASING_PRESETS, LOOP_OPTIONS, LOOP_PRESETS, easingCss, MOTION_KEYS, MOTION_VALUE_LABELS, PAGE_TRANSITIONS, SCROLL_PRESETS, SCROLL_VALUE_KEYS, SPRING_PRESETS,
  addAnimation, addKeyframe, animationById, animationUsage, duplicateAnimation, easingAt, playableAnimation, removeAnimation, removeKeyframe, resolveToken, setCursor, setPageTransition,
  setReducedMotion, sortedKeyframes, springDuration, updateAnimation, updateKeyframe,
  type CursorSettings, type Easing, type Effects, type Keyframe, type MotionAnimation, type MotionValues, type Node, type PageTransition, type Project, type ScrollFx,
} from "../../../../packages/core/src/index.ts";
import { SCENE_TYPES, SPLIT_TYPES } from "../../../../packages/compiler-react/src/css.ts";
import { PAGE_IN } from "../../../../packages/compiler-react/src/css-v09a.ts";
import { Button, Group, Row, Segmented, Select, Slider, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { ColorPicker } from "./Inspector.tsx";
import { animOptions, catalogAppearOptions, catalogLoopOptions } from "./V10eMotion.tsx";

/** v0.9a Motion: the animation library (keyframe timeline), page transitions, custom cursor + per-layer motion effects. */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
type ValueKey = (typeof MOTION_KEYS)[number];

// ---------------------------------------------------------------- small inputs

/** Number field that lets you type freely ("-", "0.") and nudges with the arrow keys. */
export function Num({ value, onChange, step = 1, min = -1e6, max = 1e6, ariaLabel, unit }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; ariaLabel: string; unit?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const emit = (n: number) => onChange(clamp(round(n, 3), min, max));
  return (
    <span className="num">
      <input aria-label={ariaLabel} inputMode="decimal" value={draft ?? String(round(value, 3))}
        onChange={(e) => { setDraft(e.target.value); const n = Number(e.target.value); if (e.target.value.trim() !== "" && Number.isFinite(n)) emit(n); }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setDraft(null); emit(value + (e.key === "ArrowUp" ? step : -step) * (e.shiftKey ? 10 : 1)); } }} />
      {unit && <em>{unit}</em>}
    </span>
  );
}

/** Tiny drawing of an easing curve (springs overshoot). */
export function Curve({ e, size = 34 }: { e: Easing | undefined; size?: number }) {
  const w = size, h = Math.round(size * 0.72);
  const pts = Array.from({ length: 33 }, (_, i) => { const t = i / 32; const y = easingAt(e, t); return `${round(t * w, 1)},${round(h - ((y + 0.25) / 1.5) * h, 1)}`; });
  return <svg className="curve" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={`M${pts.join(" L")}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg>;
}

const easeKey = (e: Easing | undefined): string => {
  if (!e) return "";
  if (typeof e === "string") return e;
  if (e.type === "bezier") return "bezier";
  const hit = SPRING_PRESETS.find((x) => x.spring.stiffness === e.stiffness && x.spring.damping === e.damping && (x.spring.mass ?? 1) === (e.mass ?? 1));
  return hit ? `spring:${hit.id}` : "spring:custom";
};

/** Presets, springs and custom curves, with a live curve preview. */
export function EasingPicker({ value, onChange, ariaLabel, defaultLabel }: { value: Easing | undefined; onChange: (e: Easing | undefined) => void; ariaLabel: string; defaultLabel?: string }) {
  const key = easeKey(value);
  const options = [
    ...(defaultLabel ? [{ value: "", label: defaultLabel }] : []),
    ...EASING_PRESETS.map((x) => ({ value: x.value, label: x.label })),
    ...SPRING_PRESETS.map((x) => ({ value: `spring:${x.id}`, label: `Spring · ${x.label}` })),
    { value: "spring:custom", label: "Spring · Custom" },
    { value: "bezier", label: "Custom curve" },
  ];
  const pick = (v: string) => {
    if (!v) return onChange(undefined);
    if (v === "bezier") return onChange(typeof value === "object" && value.type === "bezier" ? value : { type: "bezier", x1: 0.2, y1: 0.8, x2: 0.2, y2: 1 });
    if (v === "spring:custom") return onChange(typeof value === "object" && value.type === "spring" ? { ...value, damping: value.damping + 0.5 } : { type: "spring", stiffness: 200, damping: 18 });
    const sp = SPRING_PRESETS.find((x) => `spring:${x.id}` === v);
    onChange(sp ? { ...sp.spring } : (v as Easing));
  };
  const spring = typeof value === "object" && value.type === "spring" ? value : null;
  const bez = typeof value === "object" && value.type === "bezier" ? value : null;
  return (
    <div className="ease">
      <div className="ease__row"><Curve e={value} /><Select ariaLabel={ariaLabel} value={key} onChange={pick} options={options} /></div>
      {spring && key === "spring:custom" && <div className="ease__more">
        <label>Stiffness<Slider ariaLabel={`${ariaLabel} stiffness`} min={20} max={600} step={5} value={spring.stiffness} onChange={(v) => onChange({ ...spring, stiffness: v })} /></label>
        <label>Damping<Slider ariaLabel={`${ariaLabel} damping`} min={2} max={60} step={0.5} value={spring.damping} onChange={(v) => onChange({ ...spring, damping: v })} /></label>
      </div>}
      {bez && <div className="ease__bez">
        {(["x1", "y1", "x2", "y2"] as const).map((k) => <Num key={k} ariaLabel={`${ariaLabel} ${k}`} step={0.05} min={k.startsWith("x") ? 0 : -1} max={k.startsWith("x") ? 1 : 2} value={bez[k]} onChange={(v) => onChange({ ...bez, [k]: v })} />)}
      </div>}
      {spring && <p className="hint">Springs settle in about {springDuration(spring)} ms.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- the Motion sheet

export function MotionSheet() {
  const tab = useStudio((s) => s.motionTab);
  const setTab = useStudio((s) => s.setMotionTab);
  return (
    <div className="motion">
      <div className="motion__tabs"><Segmented id="motion-tabs" value={tab} onChange={setTab} options={[{ value: "animations", label: "Animations" }, { value: "pages", label: "Page transitions" }, { value: "cursor", label: "Cursor + access" }]} /></div>
      {tab === "animations" ? <AnimationsTab /> : tab === "pages" ? <PagesTab /> : <CursorTab />}
    </div>
  );
}

function AnimationsTab() {
  const project = useStudio((s) => s.project)!;
  const commit = useStudio((s) => s.commit);
  const cur = useStudio((s) => s.motionAnim);
  const setCur = useStudio((s) => s.setMotionAnim);
  const anims = project.motion?.animations ?? [];
  const sel = anims.find((a) => a.id === cur) ?? anims[0];
  const [picking, setPicking] = useState(false);
  const create = (tpl: string) => {
    let id = "";
    const t = ANIMATION_TEMPLATES.find((x) => x.id === tpl);
    commit((p) => { const r = addAnimation(p, t?.name ?? "Animation", t); id = r.id; return r.project; });
    if (id) setCur(id);
    setPicking(false);
  };
  return (
    <div className="mo">
      <aside className="mo__list" aria-label="Animations">
        {anims.map((a) => {
          const u = animationUsage(project, a.id);
          return (
            <button key={a.id} type="button" className={`mo-item${sel?.id === a.id ? " is-on" : ""}`} onClick={() => setCur(a.id)}>
              <span className="mo-item__name">{a.name}</span>
              <span className="mo-item__meta">{a.duration} ms{u.layers + u.steps ? ` · used ${u.layers + u.steps}×` : ""}</span>
            </button>
          );
        })}
        {/* No animations yet: the starting points are the first step, so they just show (no button that seems to do nothing).
            Otherwise the button opens them, and while they're open it reads Cancel. */}
        {anims.length > 0 && <Button kind="tinted" size="sm" wide icon={picking ? <X size={14} strokeWidth={2.6} /> : <Plus size={14} strokeWidth={2.6} />} onClick={() => setPicking(!picking)}>{picking ? "Cancel" : "New animation"}</Button>}
        {(picking || !anims.length) && <p className="mo-tpls__title">{anims.length ? "Start from" : "Make your first animation: start from"}</p>}
        {(picking || !anims.length) && (
          <div className="mo-tpls" role="list" aria-label="Start from">
            <button type="button" className="mo-tpl" onClick={() => create("")}>Blank</button>
            {ANIMATION_TEMPLATES.map((t) => <button key={t.id} type="button" className="mo-tpl" onClick={() => create(t.id)}>{t.name}</button>)}
          </div>
        )}
      </aside>
      <section className="mo__edit">
        {sel ? <AnimationEditor key={sel.id} anim={sel} project={project} /> : <div className="mo__empty"><Sparkles size={22} /><p>Animations you make here can play when layers appear, loop forever, or run from a Logic step.</p></div>}
      </section>
    </div>
  );
}

const REPEATS: { value: string; label: string }[] = [{ value: "1", label: "Once" }, { value: "2", label: "2 times" }, { value: "3", label: "3 times" }, { value: "5", label: "5 times" }, { value: "infinite", label: "Forever" }];

function AnimationEditor({ anim, project }: { anim: MotionAnimation; project: Project }) {
  const commit = useStudio((s) => s.commit);
  const setCur = useStudio((s) => s.setMotionAnim);
  const [sel, setSel] = useState(0);
  const [head, setHead] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const player = useRef<Animation | null>(null);
  const raf = useRef(0);
  const kfs = sortedKeyframes(anim);
  const i = Math.min(sel, kfs.length - 1);
  const k = kfs[i]!;
  const usage = animationUsage(project, anim.id);
  const set = (patch: Partial<Omit<MotionAnimation, "id">>, co?: string) => commit((p) => updateAnimation(p, anim.id, patch), co ? { coalesce: `anim:${anim.id}:${co}` } : undefined);
  const setKf = (index: number, patch: Partial<Keyframe>, co?: string) => commit((p) => updateKeyframe(p, anim.id, index, patch), co ? { coalesce: `kf:${anim.id}:${index}:${co}` } : undefined);
  const color = (v: string) => String(resolveToken(project.theme, v) ?? v);
  const pctAt = (x: number) => { const r = track.current!.getBoundingClientRect(); return clamp(Math.round(((x - r.left) / Math.max(1, r.width)) * 100), 0, 100); };

  const stop = () => { cancelAnimationFrame(raf.current); player.current?.cancel(); player.current = null; setPlaying(false); setHead(null); };
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps
  const build = () => {
    const pa = playableAnimation(anim, color);
    return box.current!.animate(pa.keyframes as globalThis.Keyframe[], { duration: pa.duration, iterations: pa.iterations === "infinite" ? Infinity : pa.iterations, direction: pa.direction, fill: "both" });
  };
  const play = () => {
    if (playing) return stop();
    stop();
    if (!box.current || typeof box.current.animate !== "function") return;
    const a = build();
    player.current = a; setPlaying(true);
    const tick = () => {
      const t = Number(a.currentTime ?? 0);
      setHead(round(((t % anim.duration) / anim.duration) * 100, 1));
      if (a.playState === "finished") { setPlaying(false); setHead(null); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  /** Shows the frame at a % of the animation (drag along the ruler). */
  const scrub = (pct: number) => {
    if (!box.current || typeof box.current.animate !== "function") return;
    cancelAnimationFrame(raf.current); setPlaying(false);
    if (!player.current || player.current.playState !== "paused") { player.current?.cancel(); player.current = build(); player.current.pause(); }
    player.current.currentTime = (pct / 100) * anim.duration;
    setHead(pct);
  };
  const onRuler = (e: RPE<HTMLDivElement>) => {
    const el = e.currentTarget; el.setPointerCapture(e.pointerId); scrub(pctAt(e.clientX));
    const move = (ev: PointerEvent) => scrub(pctAt(ev.clientX));
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };
  const onKey = (index: number) => (e: RPE<HTMLButtonElement>) => {
    e.stopPropagation(); setSel(index);
    const lo = index > 0 ? kfs[index - 1]!.at + 1 : 0, hi = index < kfs.length - 1 ? kfs[index + 1]!.at - 1 : 100;
    const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setKf(index, { at: clamp(pctAt(ev.clientX), lo, hi) }, "drag");
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };
  const addAt = (at: number) => {
    commit((p) => addKeyframe(p, anim.id, at));
    const next = sortedKeyframes({ keyframes: [...kfs.filter((f) => f.at !== Math.round(at)), { at: Math.round(at) }] }).findIndex((f) => f.at === Math.round(at));
    setSel(Math.max(0, next));
  };
  const newAt = head ?? (i < kfs.length - 1 ? Math.round((k.at + kfs[i + 1]!.at) / 2) : Math.max(1, Math.round((kfs[i - 1]?.at ?? 0) + k.at) / 2));
  const props = MOTION_KEYS.filter((key) => kfs.some((f) => f[key] !== undefined));
  const spring = typeof anim.easing === "object" && anim.easing.type === "spring" ? anim.easing : null;

  return (
    <div className="anim">
      <div className="anim__head">
        <TextInput ariaLabel="Animation name" value={anim.name} onChange={(v) => set({ name: v }, "name")} />
        <Button kind="gray" size="sm" icon={playing ? <Pause size={14} strokeWidth={2.6} /> : <Play size={14} strokeWidth={2.6} />} onClick={play}>{playing ? "Stop" : "Play"}</Button>
        <button type="button" className="icon-btn" title="Duplicate animation" aria-label="Duplicate animation" onClick={() => { let id = ""; commit((p) => { const r = duplicateAnimation(p, anim.id); id = r.id; return r.project; }); if (id) setCur(id); }}><Copy size={16} strokeWidth={2.3} /></button>
        <button type="button" className="icon-btn" title="Delete animation" aria-label="Delete animation" onClick={() => { commit((p) => removeAnimation(p, anim.id)); setCur(null); }}><Trash2 size={16} strokeWidth={2.3} /></button>
      </div>
      {usage.layers + usage.steps > 0 && <p className="hint">Used by {usage.layers ? `${usage.layers} layer${usage.layers > 1 ? "s" : ""}` : ""}{usage.layers && usage.steps ? " and " : ""}{usage.steps ? `${usage.steps} Logic step${usage.steps > 1 ? "s" : ""}` : ""}. Deleting it keeps them working with their preset.</p>}

      <div className="anim__stage"><div ref={box} className="anim__box">Aa</div></div>

      <div className="tl" aria-label="Timeline">
        <span />
        <div className="tl__ruler" onPointerDown={onRuler} title="Drag to scrub">
          {[0, 25, 50, 75, 100].map((t) => <span key={t} style={{ left: `${t}%` }}>{Math.round((anim.duration * t) / 100)}ms</span>)}
        </div>
        <span className="tl__lname">Keyframes</span>
        <div ref={track} className="tl__track" onDoubleClick={(e) => addAt(pctAt(e.clientX))} title="Double-click to add a keyframe">
          {kfs.map((f, index) => <button key={`${index}-${f.at}`} type="button" className={`tl__key${index === i ? " is-sel" : ""}`} style={{ left: `${f.at}%` }} onPointerDown={onKey(index)} aria-label={`Keyframe at ${f.at}%`} />)}
          {head !== null && <span className="tl__head" style={{ left: `${head}%` }} />}
        </div>
        {props.map((key) => (
          <div key={key} className="tl__lane" style={{ display: "contents" }}>
            <span className="tl__lname">{MOTION_VALUE_LABELS[key].label}</span>
            <div className="tl__rail">{kfs.map((f, index) => f[key] !== undefined && <button key={index} type="button" className={`tl__dot${index === i ? " is-sel" : ""}`} style={{ left: `${f.at}%` }} onClick={() => setSel(index)} aria-label={`${MOTION_VALUE_LABELS[key].label} at ${f.at}%`} />)}</div>
          </div>
        ))}
      </div>
      <div className="anim__tlbar">
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => addAt(newAt)}>Keyframe</Button>
        <span className="hint">Drag the diamonds to retime, double-click the track to add one, drag the ruler to scrub.</span>
      </div>

      <div className="anim__cols">
        <Group title={`Keyframe ${i + 1} of ${kfs.length}`}>
          <Row label="At"><Num ariaLabel="Keyframe position" unit="%" min={0} max={100} value={k.at} onChange={(v) => setKf(i, { at: clamp(Math.round(v), i > 0 ? kfs[i - 1]!.at + 1 : 0, i < kfs.length - 1 ? kfs[i + 1]!.at - 1 : 100) }, "at")} /></Row>
          {MOTION_KEYS.filter((key) => k[key] !== undefined).map((key) => <ValueRow key={key} name={key} kf={k} project={project} onChange={(v) => setKf(i, { [key]: v } as Partial<Keyframe>, key)} />)}
          <Row label="Add a value"><Select ariaLabel="Add a value" value="" onChange={(key) => key && setKf(i, { [key]: MOTION_VALUE_LABELS[key as ValueKey].rest === "" ? "#FF7A59" : MOTION_VALUE_LABELS[key as ValueKey].rest } as Partial<Keyframe>)}
            options={[{ value: "", label: "Choose…" }, ...MOTION_KEYS.filter((key) => k[key] === undefined).map((key) => ({ value: key, label: MOTION_VALUE_LABELS[key].label }))]} /></Row>
          <Row stack label="Easing to the next keyframe"><EasingPicker ariaLabel="Keyframe easing" defaultLabel="Same as the animation" value={k.easing} onChange={(e) => setKf(i, { easing: e })} /></Row>
          <div className="pad"><Button kind="plain" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} disabled={kfs.length <= 2} onClick={() => { commit((p) => removeKeyframe(p, anim.id, i)); setSel(Math.max(0, i - 1)); }}>Delete keyframe</Button></div>
        </Group>
        <Group title="Timing">
          <Row label="Duration"><Slider ariaLabel="Animation duration" min={100} max={6000} step={50} value={anim.duration} onChange={(v) => set({ duration: v }, "dur")} format={(v) => `${v}ms`} /></Row>
          <Row label="Delay"><Slider ariaLabel="Animation delay" min={0} max={3000} step={50} value={anim.delay ?? 0} onChange={(v) => set({ delay: v || undefined }, "delay")} format={(v) => `${v}ms`} /></Row>
          <Row stack label="Easing"><EasingPicker ariaLabel="Animation easing" value={anim.easing} onChange={(e) => set({ easing: e ?? "smooth" }, "ease")} /></Row>
          {spring && <div className="pad"><Button kind="plain" size="sm" onClick={() => set({ duration: springDuration(spring) })}>Match the spring ({springDuration(spring)} ms)</Button></div>}
          <Row label="Repeat"><Select ariaLabel="Repeat" value={String(anim.iterations ?? 1)} onChange={(v) => set({ iterations: v === "infinite" ? "infinite" : Number(v) })} options={REPEATS} /></Row>
          <Row label="Direction"><Segmented id={`${anim.id}-dir`} size="sm" value={anim.direction ?? "normal"} onChange={(v) => set({ direction: v })} options={[{ value: "normal", label: "Forward" }, { value: "reverse", label: "Reverse" }, { value: "alternate", label: "Back + forth" }]} /></Row>
        </Group>
      </div>
    </div>
  );
}

function ValueRow({ name, kf, project, onChange }: { name: ValueKey; kf: Keyframe; project: Project; onChange: (v: number | string | undefined) => void }) {
  const meta = MOTION_VALUE_LABELS[name];
  const remove = <button type="button" className="rule__x" aria-label={`Remove ${meta.label}`} onClick={() => onChange(undefined)}><X size={14} strokeWidth={2.6} /></button>;
  if (name === "background" || name === "color") return <Row stack label={<span className="srow-label">{meta.label}{remove}</span>}><ColorPicker label={`Keyframe ${meta.label}`} value={kf[name]} onChange={(v) => onChange(v)} project={project} /></Row>;
  return <Row label={meta.label}><span className="vrow"><Num ariaLabel={`Keyframe ${meta.label}`} unit={meta.unit} step={meta.step} min={meta.min} max={meta.max} value={Number(kf[name] ?? 0)} onChange={(v) => onChange(v)} />{remove}</span></Row>;
}

// ---------------------------------------------------------------- page transitions

const parseDecls = (css: string) => Object.fromEntries(css.split(";").filter(Boolean).map((d) => { const i = d.indexOf(":"); return [d.slice(0, i), d.slice(i + 1)]; }));

function PagesTab() {
  const project = useStudio((s) => s.project)!;
  const commit = useStudio((s) => s.commit);
  const t = project.motion?.pageTransition;
  const a = useRef<HTMLDivElement>(null), b = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState(false);
  const set = (next: PageTransition | undefined, co?: string) => commit((p) => setPageTransition(p, next), co ? { coalesce: `pt:${co}` } : undefined);
  const preview = () => {
    if (!t || t.preset === "none" || !a.current || !b.current) return;
    const pair = (PAGE_IN as Record<string, [string, string] | undefined>)[t.preset] ?? ["opacity:0", "opacity:0"];
    const [inn, out] = pair;
    const ease = easingCss(t.easing);
    const [leave, enter] = flip ? [b.current, a.current] : [a.current, b.current];
    leave.animate([{}, parseDecls(out)], { duration: t.duration * 0.6, easing: ease, fill: "forwards" });
    enter.animate([parseDecls(inn), {}], { duration: t.duration, easing: ease, delay: t.duration * 0.15, fill: "both" });
    setTimeout(() => { leave.getAnimations().forEach((x) => x.cancel()); setFlip(!flip); }, t.duration * 1.2);
  };
  return (
    <>
      <Group title="Between pages" footer="Plays when visitors move between pages, in Preview and the published app. Chrome, Edge and Safari use smooth View Transitions; other browsers get a soft entrance.">
        <Row label="Style"><Select ariaLabel="Page transition" value={t?.preset ?? "none"} onChange={(v) => set(v === "none" ? undefined : { preset: v as PageTransition["preset"], duration: t?.duration ?? 360, easing: t?.easing })} options={PAGE_TRANSITIONS.map((x) => ({ value: x.value, label: x.label, ...(x.group ? { group: x.group } : {}) }))} /></Row>
        {t?.preset === "custom" && <>
          <Row label="New page"><Select ariaLabel="Page enter animation" value={t.in ?? ""} onChange={(v) => set({ ...t, in: v || undefined })} options={animOptions(project, "page", "Fade")} /></Row>
          <Row label="Old page"><Select ariaLabel="Page leave animation" value={t.out ?? ""} onChange={(v) => set({ ...t, out: v || undefined })} options={animOptions(project, "exit", "Fade")} /></Row>
        </>}
        {t && <>
          <Row label="Duration"><Slider ariaLabel="Page transition duration" min={120} max={1200} step={20} value={t.duration} onChange={(v) => set({ ...t, duration: v }, "dur")} format={(v) => `${v}ms`} /></Row>
          <Row stack label="Easing"><EasingPicker ariaLabel="Page transition easing" defaultLabel="Smooth (default)" value={t.easing} onChange={(e) => set({ ...t, easing: e })} /></Row>
        </>}
      </Group>
      {t && <div className="pt-demo">
        <div className="pt-demo__frame">
          <div ref={a} className="pt-demo__page" style={{ display: flip ? "none" : undefined }}><b>Home</b><i /><i /><i /></div>
          <div ref={b} className="pt-demo__page pt-demo__page--b" style={{ display: flip ? undefined : "none" }}><b>About</b><i /><i /></div>
        </div>
        <Button kind="tinted" size="sm" icon={<Play size={14} strokeWidth={2.6} />} onClick={() => { const [, inn] = flip ? [b.current, a.current] : [a.current, b.current]; if (inn) inn.style.display = ""; preview(); }}>Preview</Button>
      </div>}
    </>
  );
}

// ---------------------------------------------------------------- cursor + reduced motion

const CURSORS: { value: "off" | CursorSettings["kind"]; label: string }[] = [{ value: "off", label: "Normal cursor" }, { value: "dot", label: "Dot" }, { value: "ring", label: "Ring" }, { value: "dotRing", label: "Dot + ring" }, { value: "blend", label: "Inverting dot" }];

function CursorTab() {
  const project = useStudio((s) => s.project)!;
  const commit = useStudio((s) => s.commit);
  const c = project.motion?.cursor;
  const set = (next: CursorSettings | undefined, co?: string) => commit((p) => setCursor(p, next), co ? { coalesce: `cursor:${co}` } : undefined);
  const respect = (project.motion?.reducedMotion ?? "respect") === "respect";
  return (
    <>
      <Group title="Custom cursor" footer="Desktop only: phones and tablets keep normal touch. Give layers a label (e.g. View) in Effects → Cursor.">
        <Row label="Style"><Select ariaLabel="Cursor style" value={c?.kind ?? "off"} onChange={(v) => set(v === "off" ? undefined : { ...(c ?? DEFAULT_CURSOR), kind: v as CursorSettings["kind"] })} options={CURSORS} /></Row>
        {c && <>
          <Row stack label="Color"><ColorPicker label="Cursor color" value={c.color} onChange={(v) => set({ ...c, color: v ?? DEFAULT_CURSOR.color })} project={project} /></Row>
          <Row label="Size"><Slider ariaLabel="Cursor size" min={4} max={40} value={c.size} onChange={(v) => set({ ...c, size: v }, "size")} format={(v) => `${v}px`} /></Row>
          <Row label="Grow over links"><Slider ariaLabel="Cursor hover grow" min={1} max={6} step={0.1} value={c.hoverScale} onChange={(v) => set({ ...c, hoverScale: v }, "grow")} format={(v) => `${v.toFixed(1)}×`} /></Row>
          <Row label="Hide the normal cursor"><Switch label="Hide the normal cursor" checked={!!c.hideNative} onChange={(v) => set({ ...c, hideNative: v || undefined })} /></Row>
        </>}
      </Group>
      <Group title="Accessibility" footer={respect ? "Visitors who turn on Reduce Motion get no loops, scroll or pointer effects, custom cursor or page transitions. The canvas always animates, so you can keep designing." : "Everything animates for everyone, even people who asked their device for less motion."}>
        <Row label="Respect Reduce Motion"><Switch label="Respect Reduce Motion" checked={respect} onChange={(v) => commit((p) => setReducedMotion(p, v ? "respect" : "ignore"))} /></Row>
      </Group>
    </>
  );
}

// ---------------------------------------------------------------- Inspector: per-layer motion

function insideScene(p: Project, id: string): boolean {
  const walk = (n: Node, scene: boolean): boolean | null => {
    if (n.id === id) return scene;
    for (const c of n.children ?? []) { const r = walk(c, scene || !!n.effects?.scene); if (r !== null) return r; }
    return null;
  };
  for (const pg of p.pages) { const r = walk(pg.root, false); if (r !== null) return r; }
  for (const c of p.components ?? []) { const r = walk(c.root, false); if (r !== null) return r; }
  return false;
}

const scrollKey = (fx: ScrollFx | undefined) => !fx ? "" : SCROLL_PRESETS.find((x) => JSON.stringify(x.fx) === JSON.stringify({ ...fx, source: undefined }) || JSON.stringify(x.fx) === JSON.stringify(fx))?.id ?? "custom";
const SCROLL_LABEL: Record<string, { label: string; unit: string; step: number; rest: number }> = {
  opacity: { label: "Opacity", unit: "", step: 0.05, rest: 1 }, x: { label: "Move X", unit: "px", step: 5, rest: 0 }, y: { label: "Move Y", unit: "px", step: 5, rest: 0 },
  scale: { label: "Scale", unit: "×", step: 0.05, rest: 1 }, rotate: { label: "Rotate", unit: "°", step: 1, rest: 0 }, blur: { label: "Blur", unit: "px", step: 1, rest: 0 },
};

/** Appear extras: library animations are picked in the Appear menu; text can reveal piece by piece. */
export function appearOptions(project: Project, presets: { value: string; label: string }[]) {
  const anims = project.motion?.animations ?? [];
  return [...presets, ...anims.map((a) => ({ value: `anim:${a.id}`, label: `✦ ${a.name}` })), { value: "new", label: "✦ New animation…" }, ...catalogAppearOptions()];
}

export function SplitRows({ node, fx, setFx }: { node: Node; fx: Effects; setFx: (patch: Partial<Effects>) => void }) {
  const ap = fx.appear;
  if (!ap || !SPLIT_TYPES.has(node.type)) return null;
  return <>
    <Row stack label="Reveal"><Segmented id={`${node.id}-split`} size="sm" className="seg--tight" value={ap.split ?? "all"} onChange={(v) => setFx({ appear: { ...ap, split: v === "all" ? undefined : v } })} options={[{ value: "all", label: "All at once" }, { value: "words", label: "Words" }, { value: "letters", label: "Letters" }, { value: "lines", label: "Lines" }]} /></Row>
    {ap.split && <Row label="Stagger"><Slider ariaLabel="Reveal stagger" min={5} max={250} step={5} value={ap.stagger ?? 40} onChange={(v) => setFx({ appear: { ...ap, stagger: v } })} format={(v) => `${v}ms`} /></Row>}
  </>;
}

/** Loop, scroll effects, scroll scene, pointer, drag and cursor groups for a layer. */
export function MotionEffects({ node, project, setFx }: { node: Node; project: Project; setFx: (patch: Partial<Effects>) => void }) {
  const openMotion = useStudio((s) => s.openMotion);
  const fx = node.effects ?? {};
  const anims = project.motion?.animations ?? [];
  const loop = fx.loop, sc = fx.scroll, pt = fx.pointer, dr = fx.drag, cu = fx.cursor;
  const inScene = insideScene(project, node.id);
  const loopValue = !loop ? "" : loop.preset === "custom" ? `anim:${loop.animation ?? ""}` : loop.preset;
  const setLoop = (v: string) => {
    if (!v) return setFx({ loop: undefined });
    if (v.startsWith("anim:")) { const a = animationById(project, v.slice(5)); return setFx({ loop: { preset: "custom", animation: a?.id, duration: a?.duration ?? 1600 } }); }
    const pre = LOOP_OPTIONS.find((x) => x.value === v);
    setFx({ loop: { preset: (pre?.value ?? "pulse") as NonNullable<Effects["loop"]>["preset"], duration: loop && loop.preset !== "custom" && loop.preset === v ? loop.duration : 0 } });
  };
  const sk = scrollKey(sc);
  const setScroll = (v: string) => {
    if (!v) return setFx({ scroll: undefined });
    if (v === "custom") return setFx({ scroll: sc ?? { from: { y: 60 }, to: { y: 0 }, start: 100, end: 50 } });
    const pre = SCROLL_PRESETS.find((x) => x.id === v);
    if (pre) setFx({ scroll: { ...pre.fx, ...(inScene && sc?.source === "scene" ? { source: "scene" as const, start: 0, end: 100 } : {}) } });
  };
  const setVal = (key: keyof MotionValues, side: "from" | "to", v: number | undefined) => {
    if (!sc) return;
    const next = { ...sc, from: { ...sc.from }, to: { ...sc.to } };
    if (v === undefined) { delete next.from[key]; delete next.to[key]; } else next[side][key] = v as never;
    setFx({ scroll: next });
  };
  const used = sc ? SCROLL_VALUE_KEYS.filter((key) => sc.from[key] !== undefined || sc.to[key] !== undefined) : [];
  const scene = SCENE_TYPES.has(node.type) && (node.children?.length ?? 0) > 0;
  return <>
    <Group title="Loop" footer="Plays on repeat in Preview and the published app (not while you edit).">
      <Row label="Loop"><Select ariaLabel="Loop" value={loopValue} onChange={setLoop} options={[{ value: "", label: "Off" }, ...LOOP_OPTIONS.filter((x) => x.value !== "custom").map((x) => ({ value: x.value, label: x.label })), ...anims.map((a) => ({ value: `anim:${a.id}`, label: `✦ ${a.name}` })), ...catalogLoopOptions()]} /></Row>
      {loop && <>
        <Row label="Speed"><Slider ariaLabel="Loop duration" min={200} max={8000} step={100} value={loop.duration || (loop.preset === "custom" ? animationById(project, loop.animation)?.duration : LOOP_PRESETS[loop.preset]?.duration) || 1600} onChange={(v) => setFx({ loop: { ...loop, duration: v } })} format={(v) => `${(v / 1000).toFixed(1)}s`} /></Row>
        <Row label="Delay"><Slider ariaLabel="Loop delay" min={0} max={3000} step={50} value={loop.delay ?? 0} onChange={(v) => setFx({ loop: { ...loop, delay: v || undefined } })} format={(v) => `${v}ms`} /></Row>
        <Row stack label="Easing"><EasingPicker ariaLabel="Loop easing" defaultLabel="The loop's own" value={loop.easing} onChange={(e) => setFx({ loop: { ...loop, easing: e } })} /></Row>
      </>}
    </Group>

    <Group title="While scrolling" footer={sc ? (sc.source === "scene" ? "Follows the scene's progress: 0% when the scene pins, 100% when it lets go." : "Starts when its middle reaches the first line of the screen (100% = bottom edge) and finishes at the second.") : "Parallax drifts it at a different speed. Scroll effects scrub values as it moves through the screen."}>
      <Row label="Parallax"><Slider ariaLabel="Parallax" min={-0.5} max={0.5} step={0.05} value={Number(fx.parallax ?? 0)} onChange={(v) => setFx({ parallax: v || undefined })} format={(v) => (v === 0 ? "Off" : v.toFixed(2))} /></Row>
      <Row label="Scroll effect"><Select ariaLabel="Scroll effect" value={sk} onChange={setScroll} options={[{ value: "", label: "Off" }, ...SCROLL_PRESETS.map((x) => ({ value: x.id, label: x.label })), { value: "custom", label: "Custom" }]} /></Row>
      {sc && <>
        {inScene && <Row stack label="Follows"><Segmented id={`${node.id}-src`} size="sm" value={sc.source ?? "self"} onChange={(v) => setFx({ scroll: { ...sc, source: v === "scene" ? "scene" : undefined, ...(v === "scene" ? { start: 0, end: 100 } : { start: 100, end: 50 }) } })} options={[{ value: "self", label: "Its position" }, { value: "scene", label: "The scene" }]} /></Row>}
        <Row label={sc.source === "scene" ? "From" : "Starts at"}><Slider ariaLabel="Scroll start" min={sc.source === "scene" ? 0 : -50} max={sc.source === "scene" ? 100 : 150} value={sc.start} onChange={(v) => setFx({ scroll: { ...sc, start: v } })} format={(v) => `${v}%`} /></Row>
        <Row label={sc.source === "scene" ? "To" : "Ends at"}><Slider ariaLabel="Scroll end" min={sc.source === "scene" ? 0 : -50} max={sc.source === "scene" ? 100 : 150} value={sc.end} onChange={(v) => setFx({ scroll: { ...sc, end: v } })} format={(v) => `${v}%`} /></Row>
        <div className="sv">
          <span className="sv__h" /><span className="sv__h">From</span><span className="sv__h">To</span><span />
          {used.map((key) => {
            const m = SCROLL_LABEL[key]!;
            return <ScrollValue key={key} label={m.label} unit={m.unit} step={m.step} from={Number(sc.from[key] ?? m.rest)} to={Number(sc.to[key] ?? m.rest)} onFrom={(v) => setVal(key, "from", v)} onTo={(v) => setVal(key, "to", v)} onRemove={() => setVal(key, "from", undefined)} />;
          })}
        </div>
        <Row label="Add a value"><Select ariaLabel="Add a scroll value" value="" onChange={(key) => key && setVal(key as keyof MotionValues, "from", SCROLL_LABEL[key]!.rest)} options={[{ value: "", label: "Choose…" }, ...SCROLL_VALUE_KEYS.filter((key) => !used.includes(key)).map((key) => ({ value: key, label: SCROLL_LABEL[key]!.label }))]} /></Row>
      </>}
    </Group>

    {scene && <Group title="Scroll scene" footer="Pins this section while visitors scroll through it. Children with a scroll effect that follows the scene play along.">
      <Row label="Pin while scrolling"><Switch label="Pin while scrolling" checked={!!fx.scene} onChange={(v) => setFx({ scene: v ? { length: fx.scene?.length ?? 2 } : undefined })} /></Row>
      {fx.scene && <Row label="Length"><Slider ariaLabel="Scene length" min={0.5} max={6} step={0.5} value={fx.scene.length} onChange={(v) => setFx({ scene: { length: v } })} format={(v) => `${v} screen${v === 1 ? "" : "s"}`} /></Row>}
    </Group>}

    <Group title="Pointer" footer={pt ? (pt.kind === "tilt" ? "Tilts in 3D toward the pointer." : pt.kind === "magnetic" ? "Pulls toward the pointer when it comes close." : "Drifts after the pointer anywhere on the page.") : "Reacts to the mouse or trackpad (touch screens skip it)."}>
      <Row stack label="Effect"><Segmented id={`${node.id}-ptr`} size="sm" className="seg--tight" value={pt?.kind ?? "off"} onChange={(v) => setFx({ pointer: v === "off" ? undefined : { kind: v, strength: pt?.strength ?? 0.6, ...(v === "tilt" && pt?.glare ? { glare: true } : {}) } })} options={[{ value: "off", label: "Off" }, { value: "tilt", label: "Tilt" }, { value: "magnetic", label: "Magnetic" }, { value: "follow", label: "Follow" }]} /></Row>
      {pt && <Row label="Strength"><Slider ariaLabel="Pointer strength" min={0.1} max={1.5} step={0.05} value={pt.strength} onChange={(v) => setFx({ pointer: { ...pt, strength: v } })} format={(v) => `${Math.round(v * 100)}%`} /></Row>}
      {pt?.kind === "tilt" && <Row label="Light glare"><Switch label="Light glare" checked={!!pt.glare} onChange={(v) => setFx({ pointer: { ...pt, glare: v || undefined } })} /></Row>}
    </Group>

    <Group title="Drag" footer={dr ? "Drag it in Preview and the published app (touch works too)." : undefined}>
      <Row label="Can be dragged"><Switch label="Can be dragged" checked={!!dr} onChange={(v) => setFx({ drag: v ? { axis: "both", bounds: "parent", snapBack: false } : undefined })} /></Row>
      {dr && <>
        <Row stack label="Direction"><Segmented id={`${node.id}-axis`} size="sm" value={dr.axis} onChange={(v) => setFx({ drag: { ...dr, axis: v } })} options={[{ value: "both", label: "Any" }, { value: "x", label: "Sideways" }, { value: "y", label: "Up + down" }]} /></Row>
        <Row label="Stay inside its parent"><Switch label="Stay inside its parent" checked={dr.bounds === "parent"} onChange={(v) => setFx({ drag: { ...dr, bounds: v ? "parent" : "none" } })} /></Row>
        <Row label="Snap back on release"><Switch label="Snap back on release" checked={!!dr.snapBack} onChange={(v) => setFx({ drag: { ...dr, snapBack: v || undefined } })} /></Row>
      </>}
    </Group>

    <Group title="Cursor" footer={project.motion?.cursor ? "What the custom cursor does over this layer." : undefined}>
      {project.motion?.cursor ? <>
        <Row label="Label"><TextInput ariaLabel="Cursor label" value={cu?.label ?? ""} onChange={(v) => setFx({ cursor: v || cu?.scale || cu?.hide ? { ...cu, label: v || undefined } : undefined })} placeholder="e.g. View" /></Row>
        <Row label="Grow"><Slider ariaLabel="Cursor grow" min={0} max={6} step={0.5} value={cu?.scale ?? 0} onChange={(v) => setFx({ cursor: v || cu?.label || cu?.hide ? { ...cu, scale: v || undefined } : undefined })} format={(v) => (v ? `${v}×` : "Default")} /></Row>
        <Row label="Hide the cursor"><Switch label="Hide the cursor here" checked={!!cu?.hide} onChange={(v) => setFx({ cursor: v || cu?.label || cu?.scale ? { ...cu, hide: v || undefined } : undefined })} /></Row>
      </> : <div className="pad"><Button kind="tinted" size="sm" wide onClick={() => openMotion("cursor")}>Set up a custom cursor</Button></div>}
    </Group>
  </>;
}

function ScrollValue({ label, unit, step, from, to, onFrom, onTo, onRemove }: { label: string; unit: string; step: number; from: number; to: number; onFrom: (v: number) => void; onTo: (v: number) => void; onRemove: () => void }) {
  return <>
    <span className="sv__l">{label}</span>
    <Num ariaLabel={`${label} from`} unit={unit} step={step} value={from} onChange={onFrom} />
    <Num ariaLabel={`${label} to`} unit={unit} step={step} value={to} onChange={onTo} />
    <button type="button" className="rule__x" aria-label={`Remove ${label}`} onClick={onRemove}><X size={14} strokeWidth={2.6} /></button>
  </>;
}

