import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { useId, type ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";

export function Segmented<T extends string>({ value, options, onChange, size = "md", id, className }: {
  value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; size?: "sm" | "md"; id?: string; className?: string;
}) {
  const auto = useId();
  const layoutId = `seg-${id ?? auto}`;
  return (
    <div className={`seg seg--${size}${className ? ` ${className}` : ""}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} title={o.title}
          className={`seg__opt${o.value === value ? " is-on" : ""}`} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={layoutId} className="seg__thumb" transition={{ type: "tween", duration: 0.14, ease: [0.2, 0, 0, 1] }} />}
          <span className="seg__label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={`switch${checked ? " is-on" : ""}`} onClick={() => { if (!disabled) onChange(!checked); }}>
      <span className="switch__knob" />
    </button>
  );
}

export function Group({ title, children, footer }: { title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="group">
      {title && <div className="group__title">{title}</div>}
      <div className="group__body">{children}</div>
      {footer && <div className="group__footer">{footer}</div>}
    </section>
  );
}

export function Row({ label, children, stack, onClick, icon, chevron }: { label?: ReactNode; children?: ReactNode; stack?: boolean; onClick?: () => void; icon?: ReactNode; chevron?: boolean }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className={`row${stack ? " row--stack" : ""}${onClick ? " row--tap" : ""}`} onClick={onClick}>
      {icon && <span className="row__icon">{icon}</span>}
      {label !== undefined && <span className="row__label">{label}</span>}
      {children !== undefined && <span className="row__value">{children}</span>}
      {chevron && <span className="row__chev" aria-hidden>›</span>}
    </Tag>
  );
}

export function TextInput({ value, onChange, placeholder, multiline, rows = 3, mono, ariaLabel }: { value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; rows?: number; mono?: boolean; ariaLabel?: string }) {
  return multiline
    ? <textarea aria-label={ariaLabel} className={`input input--area${mono ? " mono" : ""}`} value={value} rows={rows} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    : <input aria-label={ariaLabel} className={`input${mono ? " mono" : ""}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function Stepper({ value, onChange, min = 0, max = 9999, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="stepper">
      <button type="button" aria-label="Decrease" onClick={() => onChange(clamp(value - step))}>−</button>
      <input inputMode="numeric" value={value} onChange={(e) => { const n = Number(e.target.value); if (!Number.isNaN(n)) onChange(clamp(n)); }} />
      <button type="button" aria-label="Increase" onClick={() => onChange(clamp(value + step))}>+</button>
    </div>
  );
}

export function Select({ value, options, onChange, ariaLabel }: { value: string; options: { value: string; label: string; group?: string }[]; onChange: (v: string) => void; ariaLabel?: string }) {
  // Options with a `group` render inside <optgroup>s (in order of first appearance); the rest stay on top.
  const plain = options.filter((o) => !o.group);
  const groups = [...new Set(options.filter((o) => o.group).map((o) => o.group!))];
  return (
    <span className="select">
      <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
        {plain.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {groups.map((g) => <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}
      </select>
      <span className="select__chev" aria-hidden>⌄</span>
    </span>
  );
}

export function Button({ children, onClick, kind = "filled", size = "md", disabled, icon, title, wide, className }: { children?: ReactNode; onClick?: () => void; kind?: "filled" | "tinted" | "plain" | "gray" | "danger"; size?: "sm" | "md" | "lg"; disabled?: boolean; icon?: ReactNode; title?: string; wide?: boolean; className?: string }) {
  return (
    <button type="button" title={title} disabled={disabled} className={`btn-ui btn-ui--${kind} btn-ui--${size}${wide ? " btn-ui--wide" : ""}${className ? ` ${className}` : ""}`} onClick={onClick}>
      {icon}{children && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ children, onClick, title, active, disabled, badge, pressed, className }: { children: ReactNode; onClick?: () => void; title: string; active?: boolean; disabled?: boolean; badge?: number; pressed?: boolean; className?: string }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={pressed} disabled={disabled} className={`icon-btn${active || pressed ? " is-active" : ""}${className ? ` ${className}` : ""}`} onClick={onClick}>
      {children}
      {!!badge && <span className="icon-btn__badge">{badge}</span>}
    </button>
  );
}

/** iOS bottom sheet with grabber; drag down to dismiss. */
/** Open sheets, newest last: Escape closes only the top one, even while typing in it. */
const openSheets: { close: () => void }[] = [];
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || !openSheets.length) return;
  // A native picker or an IME composition owns Escape first.
  if ((e as KeyboardEvent & { isComposing?: boolean }).isComposing) return;
  e.preventDefault(); e.stopImmediatePropagation();
  openSheets[openSheets.length - 1]!.close();
}, true);
function useSheetEscape(open: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    if (!open) return;
    const entry = { close: () => latest.current() };
    openSheets.push(entry);
    return () => { const i = openSheets.indexOf(entry); if (i >= 0) openSheets.splice(i, 1); };
  }, [open]);
}
export function Sheet({ open, onClose, title, children, tall, actions, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; tall?: boolean; actions?: ReactNode; wide?: boolean }) {
  const controls = useDragControls();
  useSheetEscape(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className={`sheet${tall ? " sheet--tall" : ""}${wide ? " sheet--wide" : ""}`} role="dialog" aria-label={typeof title === "string" ? title : undefined}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "tween", duration: 0.18, ease: [0.2, 0, 0, 1] }}
            drag="y" dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 600) onClose(); }}
          >
            <div className="sheet__head" onPointerDown={(e) => controls.start(e)}>
              <div className="sheet__grabber" />
              <div className="sheet__bar">
                <h2 className="sheet__title">{title}</h2>
                <div className="sheet__actions">{actions}<button type="button" className="sheet__close" aria-label="Close" onClick={onClose}><X size={16} strokeWidth={2.6} /></button></div>
              </div>
            </div>
            <div className="sheet__body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useSheetEscape(open, onClose);
  // Portaled to <body>: a modal opened from a sidebar (transformed / blurred) would otherwise be trapped inside it.
  const tree = (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div className="modal" role="dialog" aria-label={title} initial={{ opacity: 0, x: "-50%", y: "-49%" }} animate={{ opacity: 1, x: "-50%", y: "-50%" }} exit={{ opacity: 0, x: "-50%", y: "-49%" }} transition={{ type: "tween", duration: 0.16, ease: [0.2, 0, 0, 1] }}>
            <div className="modal__bar"><h2>{title}</h2><button type="button" className="sheet__close" aria-label="Close" onClick={onClose}><X size={16} strokeWidth={2.6} /></button></div>
            <div className="modal__body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
  return typeof document === "undefined" ? tree : createPortal(tree, document.body);
}

export function Slider({ value, min, max, step = 1, onChange, format, ariaLabel }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; ariaLabel: string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <span className="slider">
      <input type="range" aria-label={ariaLabel} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ ["--pct" as string]: `${pct}%` }} />
      <span className="slider__val">{format ? format(value) : value}</span>
    </span>
  );
}

/** Number + unit (px / % / vw / vh) or a keyword. Emits numbers for px, strings otherwise. */
export function LengthInput({ value, onChange, units = ["px", "%", "vw", "vh"], ariaLabel, placeholder = "Auto" }: { value: unknown; onChange: (v: string | number | undefined) => void; units?: string[]; ariaLabel: string; placeholder?: string }) {
  const m = typeof value === "number" ? { n: String(value), u: "px" } : typeof value === "string" ? (/^(-?[\d.]+)(px|%|vw|vh|em|rem)$/.exec(value) ? { n: /^(-?[\d.]+)/.exec(value)![1]!, u: /(px|%|vw|vh|em|rem)$/.exec(value)![1]! } : { n: "", u: "px" }) : { n: "", u: "px" };
  const emit = (n: string, u: string) => { if (n.trim() === "" || Number.isNaN(Number(n))) return onChange(undefined); onChange(u === "px" ? Number(n) : `${n}${u}`); };
  return (
    <span className="length">
      <input aria-label={ariaLabel} inputMode="decimal" value={m.n} placeholder={placeholder} onChange={(e) => emit(e.target.value, m.u)} />
      <select aria-label={`${ariaLabel} unit`} value={m.u} onChange={(e) => emit(m.n || "0", e.target.value)}>{units.map((u) => <option key={u}>{u}</option>)}</select>
    </span>
  );
}
