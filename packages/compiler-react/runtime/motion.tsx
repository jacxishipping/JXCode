import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/** Motion elements: count-up numbers, typewriter words, live countdowns, split text. Shared by the builder canvas and exported apps. */

type Rest = { className?: string; id?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export interface CounterProps { to: number; from?: number; duration?: number; decimals?: number; prefix?: string; suffix?: string; animate?: boolean }

export function Counter({ to, from = 0, duration = 1600, decimals = 0, prefix = "", suffix = "", animate = true, className, ...rest }: CounterProps & Rest) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(animate ? from : to);
  useEffect(() => {
    const el = ref.current;
    if (!animate || !el) { setValue(to); return; }
    const win = el.ownerDocument.defaultView ?? window;
    let raf = 0;
    const start = () => {
      const t0 = win.performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / Math.max(1, duration));
        setValue(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = win.requestAnimationFrame(tick);
      };
      raf = win.requestAnimationFrame(tick);
    };
    const io = new win.IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); start(); }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); win.cancelAnimationFrame(raf); };
  }, [to, from, duration, animate]);
  const text = value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span ref={ref} className={cx("el-counter", className)} {...rest}>{prefix}{text}{suffix}</span>;
}

export interface TypewriterProps { words: string[]; prefix?: string; suffix?: string; speed?: number; pause?: number; as?: "h1" | "h2" | "h3" | "p"; animate?: boolean }

export function Typewriter({ words, prefix = "", suffix = "", speed = 70, pause = 1500, as = "h2", animate = true, className, ...rest }: TypewriterProps & Rest) {
  const list = words.length ? words : [""];
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(animate ? 0 : (list[0] ?? "").length);
  const [deleting, setDeleting] = useState(false);
  const word = list[index % list.length] ?? "";
  useEffect(() => {
    if (!animate) { setCount(word.length); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!deleting && count < word.length) timer = setTimeout(() => setCount(count + 1), speed);
    else if (!deleting) timer = setTimeout(() => setDeleting(true), pause);
    else if (count > 0) timer = setTimeout(() => setCount(count - 1), Math.max(18, speed / 2));
    else { setDeleting(false); setIndex((i) => (i + 1) % list.length); }
    return () => clearTimeout(timer);
  }, [count, deleting, word, animate, speed, pause, list.length]);
  const Tag = as;
  return <Tag className={cx("el-typewriter", className)} {...rest}>{prefix}<span className="el-typewriter__word">{word.slice(0, count)}</span><span className="el-typewriter__caret" aria-hidden="true" />{suffix}</Tag>;
}

export interface CountdownProps { to: string; labels?: boolean; doneText?: string }

export function Countdown({ to, labels = true, doneText = "", className, ...rest }: CountdownProps & Rest) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, (Number.isFinite(target) ? target : 0) - now);
  if (left === 0 && doneText) return <div className={cx("el-countdown is-done", className)} {...rest}>{doneText}</div>;
  const units: [string, number][] = [["Days", 86400000], ["Hours", 3600000], ["Minutes", 60000], ["Seconds", 1000]];
  let rest2 = left;
  return (
    <div className={cx("el-countdown", className)} {...rest}>
      {units.map(([label, ms]) => {
        const v = Math.floor(rest2 / ms);
        rest2 -= v * ms;
        return (
          <div key={label} className="el-countdown__unit">
            <span className="el-countdown__num">{String(v).padStart(2, "0")}</span>
            {labels && <span className="el-countdown__label">{label}</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Text revealed word by word, letter by letter or line by line: pieces get .nb-w + --i (their order), which the
 * appear CSS staggers. Screen readers get the plain sentence.
 */
export type StaggerFrom = "start" | "end" | "center" | "edges" | "random";
/** Reveal order of piece i of n (start, end, centre out, edges in, or a stable shuffle). */
export function orderOf(i: number, n: number, from: StaggerFrom = "start"): number {
  const mid = (n - 1) / 2;
  if (from === "end") return n - 1 - i;
  if (from === "center") return Math.round(Math.abs(i - mid));
  if (from === "edges") return Math.round(mid - Math.abs(i - mid));
  if (from === "random") return ((i + 1) * 7919) % Math.max(1, n);
  return i;
}

export function SplitText({ text, by = "words", from = "start" }: { text: string; by?: "words" | "letters" | "lines"; from?: StaggerFrom }) {
  const ref = useRef<HTMLSpanElement>(null);
  const tokens = String(text ?? "").split(/(\s+)/).filter((t) => t !== "");
  const total = by === "letters" ? tokens.filter((t) => !/^\s+$/.test(t)).reduce((n, t) => n + Array.from(t).length, 0) : tokens.filter((t) => !/^\s+$/.test(t)).length;
  let i = 0;
  const piece = (t: string, key: string | number) => <span key={key} className="nb-w" style={{ "--i": orderOf(i++, total, from) } as CSSProperties}>{t}</span>;
  const pieces = tokens.map((t, ti) => {
    if (/^\s+$/.test(t)) return t;
    if (by === "letters") return <span key={ti} className="nb-wd">{Array.from(t).map((ch, ci) => piece(ch, ci))}</span>;
    return piece(t, ti);
  });
  const count = i;
  // Lines: words on the same row share an index.
  useLayoutEffect(() => {
    const host = ref.current;
    if (by !== "lines" || !host) return;
    const place = () => {
      const words = Array.from(host.querySelectorAll<HTMLElement>(".nb-w"));
      let line = -1, top = -Infinity;
      const at: number[] = [];
      for (const w of words) {
        if (Math.abs(w.offsetTop - top) > 2) { line++; top = w.offsetTop; }
        at.push(line);
      }
      words.forEach((w, k) => w.style.setProperty("--i", String(orderOf(at[k]!, line + 1, from))));
      host.setAttribute("data-count", String(line + 1));
    };
    place();
    const win = host.ownerDocument.defaultView ?? window;
    const ro = new win.ResizeObserver(place);
    ro.observe(host.parentElement ?? host);
    return () => ro.disconnect();
  }, [by, text, from]);
  return (
    <span ref={ref} className="nb-split" data-count={count}>
      <span className="nb-sr">{text}</span>
      <span aria-hidden="true">{pieces}</span>
    </span>
  );
}
