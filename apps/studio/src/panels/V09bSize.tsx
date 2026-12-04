import { useState } from "react";
import { LENGTH_UNITS, UNIT_HELP, asCssMath, fluid, fluidRange, fluidSpaceMin, fluidTypeMin, lengthAt, parseLength, resolveToken, setFluidScale, type Project, type StyleValue } from "../../../../packages/core/src/index.ts";
import { Group, Row, Slider, Stepper, Switch } from "../ui/kit.tsx";
import { deviceWidth, useStudio } from "../state.ts";

/**
 * v0.9b-6: one size control for every length. A number + any CSS unit, "fluid" (grows from a phone size to a
 * desktop size between the theme's screen widths) or "calc" (CSS math: calc / min / max / clamp).
 */

type Mode = (typeof LENGTH_UNITS)[number] | "fluid" | "css";
const modeOf = (v: unknown): Mode => {
  const l = parseLength(v);
  return l?.kind === "fluid" ? "fluid" : l?.kind === "math" ? "css" : l?.kind === "unit" ? l.unit : "px";
};
const numOf = (v: unknown): number | null => {
  const l = parseLength(v);
  return l?.kind === "px" || l?.kind === "unit" ? l.n : l?.kind === "fluid" ? l.max : null;
};

/** The screen width the canvas previews at (fluid hints say what the size is right now). */
export function usePreviewWidth(): number {
  const project = useStudio((s) => s.project);
  const device = useStudio((s) => s.device);
  return deviceWidth(project, device);
}

export function SizeInput({ value, onChange, ariaLabel, placeholder = "Auto", units = LENGTH_UNITS as readonly string[], fluidOk = true, mathOk = true, min = -9999 }: {
  value: unknown; onChange: (v: StyleValue | undefined) => void; ariaLabel: string; placeholder?: string; units?: readonly string[]; fluidOk?: boolean; mathOk?: boolean; min?: number;
}) {
  const project = useStudio((s) => s.project);
  const width = usePreviewWidth();
  const mode = modeOf(value);
  const l = parseLength(value);
  // What's typed into the CSS box stays as typed while focused (it commits whenever it's valid).
  const [draft, setDraft] = useState<string | null>(null);

  const pick = (m: Mode) => {
    const n = numOf(value);
    if (m === "fluid") { const max = n ?? 48; onChange(fluid(Math.max(min, Math.round(max * 0.5)), max)); }
    else if (m === "css") onChange(asCssMath(l?.kind === "unit" ? `${l.n}${l.unit}` : n !== null ? `${n}px` : "100% - 32px") ?? "calc(100% - 32px)");
    else { const x = n ?? 0; onChange(m === "px" ? x : `${x}${m}`); }
  };
  const num = (raw: string) => {
    if (raw.trim() === "" || Number.isNaN(Number(raw))) return onChange(undefined);
    const n = Math.max(min, Number(raw));
    onChange(mode === "px" || mode === "fluid" || mode === "css" ? n : `${n}${mode}`);
  };
  const r = fluidRange(project?.theme);
  return (
    <span className={`size-in size-in--${mode}`} data-mode={mode}>
      {l?.kind === "fluid" ? (
        <span className="size-in__pair">
          <label title={`At ${l.from ?? r.from}px wide`}><span>Phone</span><input aria-label={`${ariaLabel} on phones`} inputMode="decimal" value={l.min} onChange={(e) => { const n = Number(e.target.value); if (!Number.isNaN(n)) onChange(fluid(n, l.max, l.from, l.to)); }} /></label>
          <span className="size-in__arrow" aria-hidden>→</span>
          <label title={`At ${l.to ?? r.to}px wide`}><span>Desktop</span><input aria-label={`${ariaLabel} on desktop`} inputMode="decimal" value={l.max} onChange={(e) => { const n = Number(e.target.value); if (!Number.isNaN(n)) onChange(fluid(l.min, n, l.from, l.to)); }} /></label>
        </span>
      ) : mode === "css" ? (
        <input className={`size-in__css mono${draft !== null && !asCssMath(draft) ? " is-bad" : ""}`} aria-label={`${ariaLabel} CSS`} spellCheck={false} value={draft ?? (l?.kind === "math" ? l.expr : "")} placeholder="100vh - 64px"
          onBlur={() => setDraft(null)} onChange={(e) => { const t = e.target.value; setDraft(t); const ok = asCssMath(t); if (ok) onChange(ok); }} />
      ) : (
        <input aria-label={ariaLabel} inputMode="decimal" value={numOf(value) ?? ""} placeholder={placeholder} onChange={(e) => num(e.target.value)} />
      )}
      <select aria-label={`${ariaLabel} unit`} value={mode} title={mode === "fluid" ? "Grows with the screen" : mode === "css" ? "CSS math" : UNIT_HELP[mode as keyof typeof UNIT_HELP]} onChange={(e) => pick(e.target.value as Mode)}>
        {units.map((u) => <option key={u} value={u}>{u}</option>)}
        {fluidOk && <option value="fluid">fluid</option>}
        {mathOk && <option value="css">calc</option>}
      </select>
      {l?.kind === "fluid" && <span className="size-in__now" aria-live="polite">{lengthAt(value, width, project?.theme)}px at {width}</span>}
      {draft !== null && !asCssMath(draft) && <span className="size-in__err" role="alert">Numbers, units, + − × ÷ and var(--x) only</span>}
    </span>
  );
}

/** Spacing: the theme's scale as chips, or any custom size (units, fluid, calc). */
export function SpaceField({ value, onChange, project, label }: { value: unknown; onChange: (v: StyleValue | undefined) => void; project: Project; label: string }) {
  const token = typeof value === "string" && value.startsWith("space.");
  const [open, setOpen] = useState(false);
  const custom = value !== undefined && !token;
  const width = usePreviewWidth();
  return (
    <div className="space-field">
      <div className="chips" role="radiogroup" aria-label={label}>
        <button type="button" className={`chip${value === undefined && !open ? " is-on" : ""}`} onClick={() => { setOpen(false); onChange(undefined); }}>—</button>
        {project.theme.spacing.map((px, i) => (
          <button key={i} type="button" className={`chip${value === `space.${i}` ? " is-on" : ""}`} title={project.theme.fluid?.space && px > 8 ? `${lengthAt(`space.${i}`, width, project.theme)}px at ${width}px wide (fluid)` : undefined} onClick={() => { setOpen(false); onChange(`space.${i}`); }}>{px}</button>
        ))}
        <button type="button" className={`chip chip--custom${custom || open ? " is-on" : ""}`} aria-label={`${label}: custom size`} onClick={() => {
          setOpen(true);
          if (token) onChange(Number(resolveToken(project.theme, value as string)) || 0);
          else if (value === undefined) onChange(16);
        }}>Custom</button>
      </div>
      {(custom || open) && <SizeInput ariaLabel={label} value={value} onChange={onChange} placeholder="0" min={-999} />}
    </div>
  );
}

/** Theme → Fluid scaling: the screen widths fluid sizes grow between + fluid spacing and type scales. */
export function FluidScaleGroup() {
  const project = useStudio((s) => s.project)!;
  const theme = project.theme;
  const r = fluidRange(theme);
  const set = (patch: Parameters<typeof setFluidScale>[1]) => useStudio.getState().commit((p) => setFluidScale(p, patch), { coalesce: `fluid:${Object.keys(patch).join(",")}` });
  const space = theme.fluid?.space, type = theme.fluid?.type;
  const big = theme.spacing.filter((v) => v > 8);
  const sample = (vals: number[], f: (v: number) => number) => vals.slice(-3).reverse().map((v) => `${v} → ${f(v)}px`).join(" · ");
  return (
    <Group title="Fluid scaling" footer={`Fluid sizes grow smoothly from ${r.from}px wide phones to ${r.to}px wide screens, so nothing jumps between breakpoints.`}>
      <Row label="Phone width"><Stepper value={r.from} min={240} max={900} step={10} onChange={(v) => set({ from: v })} /></Row>
      <Row label="Desktop width"><Stepper value={r.to} min={600} max={3840} step={10} onChange={(v) => set({ to: v })} /></Row>
      <Row label="Fluid spacing"><Switch label="Fluid spacing" checked={!!space} onChange={(v) => set({ space: v ? 0.6 : undefined })} /></Row>
      {!!space && <>
        <Row label="Phones keep"><Slider ariaLabel="Spacing on phones" min={0.2} max={1} step={0.05} value={space} onChange={(v) => set({ space: Math.round(v * 100) / 100 })} format={(v) => `${Math.round(v * 100)}%`} /></Row>
        <p className="hint pad fluid-sample">{sample(big, (v) => fluidSpaceMin(v, space))}</p>
      </>}
      <Row label="Fluid text"><Switch label="Fluid text" checked={!!type} onChange={(v) => set({ type: v ? 0.65 : undefined })} /></Row>
      {!!type && <>
        <Row label="Phones keep"><Slider ariaLabel="Headlines on phones" min={0.2} max={1} step={0.05} value={type} onChange={(v) => set({ type: Math.round(v * 100) / 100 })} format={(v) => `${Math.round(v * 100)}%`} /></Row>
        <p className="hint pad fluid-sample">{sample(Object.values(theme.typography.scale).filter((v) => v > 16).sort((a, b) => a - b), (v) => fluidTypeMin(v, type))}</p>
      </>}
    </Group>
  );
}
