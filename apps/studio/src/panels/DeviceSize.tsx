import { Fragment, useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DEVICE_LIMITS, DEVICE_PRESETS } from "../../../../packages/core/src/index.ts";
import { useStudio, type Family } from "../state.ts";

const FAMILY_NAME: Record<Family, string> = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };

/** Topbar pill: the screen size the canvas shows (real device presets or a custom width × height). */
export function DeviceSizePicker({ family }: { family: Family }) {
  const vp = useStudio((s) => s.viewports[family]);
  const setViewport = useStudio((s) => s.setViewport);
  const realScale = useStudio((s) => s.realScale);
  const setRealScale = useStudio((s) => s.setRealScale);
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(String(vp.w));
  const [h, setH] = useState(String(vp.h));
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { setW(String(vp.w)); setH(String(vp.h)); }, [vp.w, vp.h, open]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const lim = DEVICE_LIMITS[family];
  const presets = DEVICE_PRESETS.filter((d) => d.family === family);
  const current = presets.find((d) => d.id === vp.preset);
  const apply = () => { setViewport(family, { preset: "custom", w: Number(w), h: Number(h) }); };
  return (
    <span className="size-pick" ref={ref}>
      <button type="button" className="size-pick__btn" aria-haspopup="menu" aria-expanded={open} title={`${FAMILY_NAME[family]} screen size: ${current?.name ?? "Custom"}`} onClick={() => setOpen(!open)}>
        <span className="size-pick__dim">{vp.w} × {vp.h}</span><ChevronDown size={13} strokeWidth={2.6} />
      </button>
      {open && (
        <div className="size-pick__menu" role="menu" aria-label={`${FAMILY_NAME[family]} screen size`}>
          <div className="size-pick__head">{FAMILY_NAME[family]} size</div>
          {presets.map((d, i) => (<Fragment key={d.id}>
            {family !== "desktop" && (i === 0 || presets[i - 1]!.os !== d.os) && <div key={`g-${d.os}`} className="size-pick__group">{d.os === "ios" ? "iPhone" : d.os === "ipados" ? "iPad" : "Android"}</div>}
            <button key={d.id} type="button" role="menuitemradio" aria-checked={vp.preset === d.id} className={`size-pick__item${vp.preset === d.id ? " is-on" : ""}`}
              onClick={() => { setViewport(family, { preset: d.id }); setOpen(false); }}>
              <span className="size-pick__check">{vp.preset === d.id && <Check size={14} strokeWidth={3} />}</span>
              <span className="size-pick__name">{d.name}{d.note ? <small>{d.note}</small> : null}</span><span className="size-pick__px">{d.w} × {d.h}<small>{d.inch}"</small></span>
            </button>
          </Fragment>))}
          <label className="size-pick__real">
            <input type="checkbox" role="switch" aria-label="Real-world scale" checked={realScale} onChange={(e) => setRealScale(e.target.checked)} />
            <span><b>Real-world scale</b><small>Phones, tablets + laptops keep their true sizes next to each other. Off: each fills the canvas.</small></span>
          </label>
          <div className="size-pick__custom">
            <div className="size-pick__head">Custom{vp.preset === "custom" ? " (in use)" : ""}</div>
            <div className="size-pick__inputs">
              <label>W<input aria-label="Custom width" inputMode="numeric" value={w} onChange={(e) => setW(e.target.value.replace(/[^\d]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} /></label>
              <span>×</span>
              <label>H<input aria-label="Custom height" inputMode="numeric" value={h} onChange={(e) => setH(e.target.value.replace(/[^\d]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} /></label>
              <button type="button" className="size-pick__apply" onClick={apply}>Set</button>
            </div>
            <p className="size-pick__hint">Width {lim.minW}–{lim.maxW}px keeps {FAMILY_NAME[family].toLowerCase()} styles in charge. Formulas can read <code>screen.width</code>, <code>screen.height</code> and <code>screen.device</code>.</p>
          </div>
        </div>
      )}
    </span>
  );
}
