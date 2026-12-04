import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Lottie + Rive players. The libraries load on demand: exported apps register the npm packages
 * (see main.tsx), the Wren canvas loads them from a CDN. Shared by the canvas and exported apps.
 */

type Rest = { className?: string; id?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

interface LottieInstance { play(): void; pause(): void; stop(): void; destroy(): void; addEventListener(ev: string, fn: () => void): void }
interface LottieModule { DotLottie: new (cfg: { canvas: HTMLCanvasElement; src: string; autoplay?: boolean; loop?: boolean; speed?: number }) => LottieInstance }
interface RiveInstance { play(): void; pause(): void; cleanup(): void; resizeDrawingSurfaceToCanvas(): void }
interface RiveModule {
  Rive: new (cfg: { src: string; canvas: HTMLCanvasElement; autoplay?: boolean; stateMachine?: string; artboard?: string; layout?: unknown; onLoad?: () => void; onLoadError?: () => void }) => RiveInstance;
  Layout: new (cfg: { fit: unknown; alignment?: unknown }) => unknown;
  Fit: Record<string, unknown>;
  Alignment: Record<string, unknown>;
}
export interface PlayerLoaders { lottie?: () => Promise<unknown>; rive?: () => Promise<unknown> }
const loaders: PlayerLoaders = {};
/** Registers how the player libraries are loaded (npm imports in apps, CDN in the canvas). */
export function setPlayerLoaders(l: PlayerLoaders) { Object.assign(loaders, l); }

function useInView(ref: { current: Element | null }, enabled: boolean): boolean {
  const [seen, setSeen] = useState(!enabled);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const win = el.ownerDocument.defaultView ?? window;
    const io = new win.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [enabled, ref]);
  return seen;
}

export interface LottieProps { src: string; play?: "auto" | "inView" | "hover" | "click"; loop?: boolean; speed?: number; height?: number; label?: string }

export function LottiePlayer({ src, play = "inView", loop = true, speed = 1, height = 280, label, className, ...rest }: LottieProps & Rest) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const inst = useRef<LottieInstance | null>(null);
  const [failed, setFailed] = useState(false);
  const visible = useInView(box, play === "inView");
  const want = useRef(play === "auto");
  useEffect(() => { if (play === "inView" && visible) { want.current = true; inst.current?.play(); } }, [visible, play]);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !src || !loaders.lottie) { if (!loaders.lottie) setFailed(true); return; }
    let gone = false;
    setFailed(false);
    want.current = play === "auto" || (play === "inView" && want.current);
    loaders.lottie().then((m) => {
      if (gone) return;
      const lib = ((m as { DotLottie?: unknown }).DotLottie ? m : (m as { default?: unknown }).default) as LottieModule;
      const p = new lib.DotLottie({ canvas: el, src, autoplay: want.current, loop, speed: speed > 0 ? speed : 1 });
      p.addEventListener("loadError", () => setFailed(true));
      inst.current = p;
    }).catch(() => setFailed(true));
    return () => { gone = true; inst.current?.destroy(); inst.current = null; };
  }, [src, loop, speed, play]);
  const hover = play === "hover" ? { onPointerEnter: () => inst.current?.play(), onPointerLeave: () => inst.current?.pause() } : {};
  const click = play === "click" ? { onClick: () => inst.current?.play(), role: "button", tabIndex: 0, "aria-label": label || "Play animation" } : label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <div ref={box} className={cx("el-player el-lottie", className)} style={{ "--pl-h": `${height}px` } as CSSProperties} {...hover} {...click} {...rest}>
      <canvas ref={canvas} />
      {failed && <div className="el-player__fail">Couldn't load this animation</div>}
    </div>
  );
}

export interface RiveProps { src: string; stateMachine?: string; artboard?: string; fit?: "contain" | "cover" | "fill" | "fitWidth" | "fitHeight"; height?: number; label?: string }

export function RivePlayer({ src, stateMachine, artboard, fit = "contain", height = 320, label, className, ...rest }: RiveProps & Rest) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !src || !loaders.rive) { if (!loaders.rive) setFailed(true); return; }
    let gone = false, r: RiveInstance | null = null;
    setFailed(false);
    loaders.rive().then((m) => {
      if (gone) return;
      const lib = ((m as { Rive?: unknown }).Rive ? m : (m as { default?: unknown }).default) as RiveModule;
      const FIT: Record<string, string> = { contain: "Contain", cover: "Cover", fill: "Fill", fitWidth: "FitWidth", fitHeight: "FitHeight" };
      r = new lib.Rive({
        src, canvas: el, autoplay: true, ...(stateMachine ? { stateMachine } : {}), ...(artboard ? { artboard } : {}),
        layout: new lib.Layout({ fit: lib.Fit[FIT[fit] ?? "Contain"], alignment: lib.Alignment.Center }),
        onLoad: () => r?.resizeDrawingSurfaceToCanvas(),
        onLoadError: () => setFailed(true),
      });
    }).catch(() => setFailed(true));
    const win = el.ownerDocument.defaultView ?? window;
    const ro = new win.ResizeObserver(() => r?.resizeDrawingSurfaceToCanvas());
    ro.observe(el);
    return () => { gone = true; ro.disconnect(); r?.cleanup(); };
  }, [src, stateMachine, artboard, fit]);
  return (
    <div className={cx("el-player el-rive", className)} style={{ "--pl-h": `${height}px` } as CSSProperties} role={label ? "img" : undefined} aria-label={label || undefined} {...rest}>
      <canvas ref={canvas} />
      {failed && <div className="el-player__fail">Couldn't load this Rive file</div>}
    </div>
  );
}
