import { Check, Plus, Trash2 } from "lucide-react";
import { classUsage, resolveToken, setThemeFont, type StyleClass, type Theme } from "../../../../packages/core/src/index.ts";
import { FontPicker } from "./FontPicker.tsx";
import { Group, Row, Segmented, Select } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { FONT_STACKS, THEME_PRESETS } from "../themes.ts";
import { FluidScaleGroup } from "./V09bSize.tsx";

const COLOR_LABELS: Record<keyof Theme["colors"], string> = {
  primary: "Primary", onPrimary: "On primary", secondary: "Secondary", accent: "Accent", background: "Background", surface: "Surface", text: "Text", muted: "Muted text", border: "Borders",
};

export function ThemePanel() {
  const project = useStudio((s) => s.project)!;
  const updateProject = useStudio((s) => s.updateProject);
  const theme = project.theme;
  const setTheme = (patch: Partial<Theme>) => updateProject({ theme: { ...theme, ...patch } });
  const font = FONT_STACKS.find((f) => f.stack === theme.typography.fontFamily)?.id ?? "custom";
  const roundness = theme.radius.lg >= 24 ? "round" : theme.radius.lg <= 6 ? "sharp" : "soft";

  return (
    <div className="theme-panel">
      <Group title="Presets">
        <div className="presets">
          {THEME_PRESETS.map((p) => {
            const on = p.colors.primary === theme.colors.primary && p.colors.background === theme.colors.background;
            return (
              <button key={p.id} type="button" className={`preset${on ? " is-on" : ""}`} onClick={() => setTheme({ ...p, typography: theme.typography, radius: theme.radius, swatches: theme.swatches, id: p.id, name: p.name })}>
                <span className="preset__art" style={{ background: p.colors.background }}>
                  <span style={{ background: p.colors.primary }} /><span style={{ background: p.colors.accent }} /><span style={{ background: p.colors.secondary }} />
                </span>
                <span className="preset__name">{p.name}</span>
                {on && <span className="preset__check"><Check size={11} strokeWidth={3.2} /></span>}
              </button>
            );
          })}
        </div>
      </Group>
      <Group title="Colors">
        {(Object.keys(COLOR_LABELS) as (keyof Theme["colors"])[]).map((k) => (
          <Row key={k} label={COLOR_LABELS[k]}>
            <label className="color-field">
              <span className="color-field__hex">{theme.colors[k].toUpperCase()}</span>
              <span className="color-field__dot" style={{ background: theme.colors[k] }} />
              <input type="color" aria-label={COLOR_LABELS[k]} value={theme.colors[k]} onChange={(e) => setTheme({ colors: { ...theme.colors, [k]: e.target.value } })} />
            </label>
          </Row>
        ))}
      </Group>
      <ColorStyles />
      <Group title="Typography">
        <Row label="Font">
          <Select ariaLabel="Font" value={font} onChange={(id) => { const f = FONT_STACKS.find((x) => x.id === id); if (f) setTheme({ typography: { ...theme.typography, fontFamily: f.stack, headingFamily: f.stack } }); }}
            options={[...FONT_STACKS.map((f) => ({ value: f.id, label: f.label })), ...(font === "custom" ? [{ value: "custom", label: "Custom" }] : [])]} />
        </Row>
        <Row label="Heading font" stack><FontPicker label="Heading font" value={theme.typography.headingFamily} onChange={(v) => v && useStudio.getState().commit((p) => setThemeFont(p, "heading", v))} /></Row>
        <Row label="Body font" stack><FontPicker label="Body font" value={theme.typography.fontFamily} onChange={(v) => v && useStudio.getState().commit((p) => setThemeFont(p, "body", v))} /></Row>
        <Row label="Headline size">
          <Segmented id="theme-display" size="sm" value={String(theme.typography.scale.display)} onChange={(v) => setTheme({ typography: { ...theme.typography, scale: { ...theme.typography.scale, display: Number(v), xxl: Math.round(Number(v) * 0.72) } } })}
            options={[{ value: "44", label: "S" }, { value: "56", label: "M" }, { value: "68", label: "L" }]} />
        </Row>
      </Group>
      <FluidScaleGroup />
      <TextStyles />
      <ClassList />
      <Group title="Shape">
        <Row label="Corners">
          <Segmented id="theme-corners" size="sm" value={roundness} onChange={(v) => setTheme({ radius: v === "sharp" ? { none: 0, sm: 2, md: 4, lg: 6, full: 9999 } : v === "round" ? { none: 0, sm: 8, md: 14, lg: 28, full: 9999 } : { none: 0, sm: 4, md: 8, lg: 16, full: 9999 } })}
            options={[{ value: "sharp", label: "Sharp" }, { value: "soft", label: "Soft" }, { value: "round", label: "Round" }]} />
        </Row>
      </Group>
    </div>
  );
}

function ColorStyles() {
  const project = useStudio((s) => s.project)!;
  const st = useStudio.getState();
  const list = project.theme.swatches ?? [];
  return (
    <Group title="Color styles" footer="Reusable colors. Change one here and every layer using it updates.">
      {list.map((sw) => (
        <Row key={sw.id} label={<input className="inline-name" aria-label="Color name" value={sw.name} onChange={(e) => st.editSwatch(sw.id, { name: e.target.value })} />}>
          <span className="row-inline">
            <label className="color-field">
              <span className="color-field__hex">{sw.value.toUpperCase()}</span>
              <span className="color-field__dot" style={{ background: sw.value }} />
              <input type="color" aria-label={`${sw.name} color`} value={sw.value} onChange={(e) => st.editSwatch(sw.id, { value: e.target.value })} />
            </label>
            <button type="button" className="icon-chip" aria-label={`Delete ${sw.name}`} onClick={() => st.removeSwatch(sw.id)}><Trash2 size={13} strokeWidth={2.4} /></button>
          </span>
        </Row>
      ))}
      <div className="pad"><button type="button" className="add-row" onClick={() => st.newSwatch(`Color ${list.length + 1}`, ["#FF6B6B", "#4ECDC4", "#FFD166", "#6C5CE7", "#00B894"][list.length % 5]!)}><Plus size={14} strokeWidth={2.6} /> Add color style</button></div>
    </Group>
  );
}

const previewCss = (c: StyleClass, theme: Theme) => {
  const v = (x: unknown) => (typeof x === "string" ? (resolveToken(theme, x) as string) ?? x : x);
  const s = c.style;
  return { fontSize: Math.min(Number(s.fontSize ?? 16), 30), fontWeight: s.fontWeight, lineHeight: 1.15, letterSpacing: s.letterSpacing, textTransform: s.textTransform, fontStyle: s.fontStyle, color: v(s.color) as string | undefined, fontFamily: Number(s.fontSize ?? 16) >= 24 ? theme.typography.headingFamily : theme.typography.fontFamily };
};

function TextStyles() {
  const project = useStudio((s) => s.project)!;
  const st = useStudio.getState();
  const list = (project.styles ?? []).filter((c) => c.kind === "text");
  return (
    <Group title="Text styles" footer="Apply from Style > Typography on any text layer.">
      {list.map((c) => (
        <div key={c.id} className="ts-row">
          <span className="ts-row__preview" style={previewCss(c, project.theme)}>{c.name}</span>
          <span className="ts-row__meta">{c.style.fontSize ?? "–"}px · {classUsage(project, c.id)} used</span>
          <button type="button" className="icon-chip" aria-label={`Delete ${c.name}`} onClick={() => st.deleteClass(c.id)}><Trash2 size={13} strokeWidth={2.4} /></button>
        </div>
      ))}
      {!list.length && <div className="pad"><button type="button" className="add-row" onClick={() => st.addTextStyles()}><Plus size={14} strokeWidth={2.6} /> Add starter text styles</button></div>}
    </Group>
  );
}

function ClassList() {
  const project = useStudio((s) => s.project)!;
  const st = useStudio.getState();
  const list = (project.styles ?? []).filter((c) => c.kind !== "text");
  if (!list.length) return null;
  return (
    <Group title="Classes" footer="Create classes from Style > Classes on any layer.">
      {list.map((c) => (
        <Row key={c.id} label={<input className="inline-name" aria-label="Class name" value={c.name} onChange={(e) => st.renameClass(c.id, e.target.value)} />}>
          <span className="row-inline"><span className="ts-row__meta">{classUsage(project, c.id)} layers</span><button type="button" className="icon-chip" aria-label={`Delete ${c.name}`} onClick={() => st.deleteClass(c.id)}><Trash2 size={13} strokeWidth={2.4} /></button></span>
        </Row>
      ))}
    </Group>
  );
}
