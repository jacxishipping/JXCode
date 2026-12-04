import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "lucide-react";

/** Polish: what the top bar folded away, one tap off. Closes on pick, outside tap or Escape. */
export interface MoreItem { key: string; label: string; icon: ReactNode; onClick: () => void; hint?: string; pressed?: boolean; badge?: number; className?: string }
export function MoreMenu({ items, lang }: { items: MoreItem[]; lang?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; right: number }>({ top: 56, right: 12 });
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    // A tap on the canvas lands in its iframe: the window loses focus instead of seeing the pointer.
    const blur = () => setOpen(false);
    window.addEventListener("pointerdown", down, true); window.addEventListener("keydown", key, true); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true); window.removeEventListener("blur", blur); };
  }, [open]);
  if (!items.length && !lang) return null;
  const badge = items.reduce((a, i) => a + (i.badge ?? 0), 0);
  return (
    <span className="more" ref={box}>
      <button type="button" className={`icon-btn${open ? " is-active" : ""}`} title="More" aria-label="More" aria-expanded={open} data-more onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setAt({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - r.right)) }); setOpen(!open); }}>
        <Ellipsis size={18} strokeWidth={2.4} />{badge > 0 && <span className="icon-btn__badge">{badge > 99 ? "99+" : badge}</span>}
      </button>
      {open && createPortal(
        <div className="more__menu glass" role="menu" data-more-menu ref={menu} style={{ top: at.top, right: at.right }}>
          {lang && <div className="more__lang">{lang}</div>}
          {items.map((i) => (
            <button key={i.key} type="button" role="menuitem" className={`more__item${i.pressed ? " is-on" : ""}${i.className ? ` ${i.className}` : ""}`} data-more-item={i.key} onClick={() => { setOpen(false); i.onClick(); }}>
              <span className="more__icon">{i.icon}</span><span className="more__label">{i.label}</span>
              {!!i.badge && <em className="more__badge">{i.badge}</em>}
              {i.hint && <kbd>{i.hint}</kbd>}
            </button>
          ))}
        </div>, document.body)}
    </span>
  );
}
