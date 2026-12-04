import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Tabs + carousel. Shared by the builder canvas and exported apps. */

type Rest = { className?: string; id?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export interface TabsProps { labels: string[]; variant?: "pills" | "underline"; children?: ReactNode; active?: number }

export function Tabs({ labels, variant = "pills", children, active, className, ...rest }: TabsProps & Rest) {
  const panes = Children.toArray(children);
  const count = Math.max(labels.length, panes.length, 1);
  const [index, setIndex] = useState(0);
  useEffect(() => { if (active !== undefined && active >= 0) setIndex(active); }, [active]);
  const i = Math.min(index, count - 1);
  return (
    <div className={cx(`l-tabs l-tabs--${variant}`, className)} {...rest}>
      <div className="l-tabs__bar" role="tablist">
        {Array.from({ length: count }, (_, k) => (
          <button key={k} type="button" role="tab" aria-selected={k === i} className={cx("l-tabs__tab", k === i && "is-on")} onClick={() => setIndex(k)}>{labels[k] || `Tab ${k + 1}`}</button>
        ))}
      </div>
      {(globalThis as { __wrenStatic?: unknown }).__wrenStatic
        ? panes.map((pane, k) => <div key={k} className="l-tabs__pane" role="tabpanel" hidden={k !== i || undefined}>{pane}</div>)
        : <div className="l-tabs__pane" role="tabpanel">{panes[i]}</div>}
    </div>
  );
}

export interface CarouselProps { perView?: number; gap?: number; autoplay?: number; arrows?: boolean; dots?: boolean; children?: ReactNode }

const Chevron = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function Carousel({ perView = 1, gap = 16, autoplay = 0, arrows = true, dots = true, children, className, ...rest }: CarouselProps & Rest) {
  const track = useRef<HTMLDivElement>(null);
  const slides = Children.toArray(children);
  const per = Math.max(1, Math.round(perView));
  const pages = Math.max(1, slides.length - per + 1);
  const [index, setIndex] = useState(0);
  const go = (k: number) => {
    const el = track.current;
    if (!el) return;
    const n = ((k % pages) + pages) % pages;
    const slide = el.children[n] as HTMLElement | undefined;
    el.scrollTo({ left: slide ? slide.offsetLeft : 0, behavior: "smooth" });
    setIndex(n);
  };
  useEffect(() => {
    if (!autoplay || pages < 2) return;
    const timer = setInterval(() => go(index + 1), autoplay * 1000);
    return () => clearInterval(timer);
  });
  const onScroll = () => {
    const el = track.current;
    const first = el?.children[0] as HTMLElement | undefined;
    if (!el || !first) return;
    setIndex(Math.min(pages - 1, Math.round(el.scrollLeft / Math.max(1, first.offsetWidth + gap))));
  };
  const style = { "--per": String(per), "--gap": `${gap}px` } as CSSProperties;
  return (
    <div className={cx("l-carousel", className)} style={style} {...rest}>
      <div className="l-carousel__track" ref={track} onScroll={onScroll}>
        {slides.map((s, k) => <div key={k} className="l-carousel__slide">{s}</div>)}
      </div>
      {arrows && pages > 1 && (
        <>
          <button type="button" className="l-carousel__arrow l-carousel__arrow--prev" aria-label="Previous slide" onClick={() => go(index - 1)}><Chevron d="m15 18-6-6 6-6" /></button>
          <button type="button" className="l-carousel__arrow l-carousel__arrow--next" aria-label="Next slide" onClick={() => go(index + 1)}><Chevron d="m9 18 6-6-6-6" /></button>
        </>
      )}
      {dots && pages > 1 && (
        <div className="l-carousel__dots">
          {Array.from({ length: pages }, (_, k) => <button key={k} type="button" aria-label={`Go to slide ${k + 1}`} className={cx(k === index && "is-on")} onClick={() => go(k)} />)}
        </div>
      )}
    </div>
  );
}

export interface ModalProps { open: boolean; onClose?: () => void; dismissable?: boolean; width?: number; label?: string; inline?: boolean; children?: ReactNode }

/** Pop-up dialog. `inline` renders it in the page flow (the builder canvas, so it can be edited). */
export function Modal({ open, onClose, dismissable = true, width = 520, label, inline = false, children, className, ...rest }: ModalProps & Rest) {
  useEffect(() => {
    if (!open || inline) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && dismissable) onClose?.(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, inline, dismissable, onClose]);
  if (inline) return <div className={cx("l-modal l-modal--inline", className)} data-label={label} style={{ maxWidth: width } as CSSProperties} {...rest}>{children}</div>;
  // Plain HTML export: every modal is in the page, hidden, for wren.js to open.
  const pre = !open && !!(globalThis as { __wrenStatic?: unknown }).__wrenStatic;
  if (!open && !pre) return null;
  return (
    <div className="l-modal__backdrop" hidden={pre || undefined} onClick={(e: { target: unknown; currentTarget: unknown }) => { if (dismissable && e.target === e.currentTarget) onClose?.(); }}>
      <div role="dialog" aria-modal="true" aria-label={label} className={cx("l-modal", className)} style={{ maxWidth: width } as CSSProperties} {...rest}>
        {dismissable && <button type="button" className="l-modal__x" aria-label="Close" onClick={onClose}>×</button>}
        {children}
      </div>
    </div>
  );
}
