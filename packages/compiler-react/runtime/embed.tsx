import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

type Rest = { className?: string; style?: CSSProperties; [attr: `data-${string}`]: string | undefined };

const frameDoc = (code: string, id: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}</style></head><body>${code}` +
  `<script>(function(){var s=function(){parent.postMessage({nbEmbed:${JSON.stringify(id)},h:document.documentElement.scrollHeight},"*")};` +
  `if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);addEventListener("load",s);s()})()</script></body></html>`;

/**
 * Your own HTML, CSS or script. "inline" drops it into the page (scripts run, styles apply to the page);
 * "frame" isolates it in a sandboxed iframe that grows to fit its content.
 */
export function HtmlEmbed({ code, mode = "inline", height = 0, className, style, ...rest }: { code: string; mode?: "inline" | "frame"; height?: number } & Rest) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const id = useId();
  const [fit, setFit] = useState(120);
  useEffect(() => {
    const el = box.current;
    if (mode !== "inline" || !el) return;
    el.innerHTML = code;
    // Scripts set through innerHTML never run: swap in fresh copies so they do.
    el.querySelectorAll("script").forEach((old) => {
      const s = el.ownerDocument.createElement("script");
      for (const a of Array.from(old.attributes)) s.setAttribute(a.name, a.value);
      s.text = old.text;
      old.replaceWith(s);
    });
    return () => { el.innerHTML = ""; };
  }, [code, mode]);
  useEffect(() => {
    if (mode !== "frame" || height) return;
    const win = frame.current?.ownerDocument.defaultView ?? window;
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { nbEmbed?: string; h?: number } | null;
      if (d && d.nbEmbed === id && typeof d.h === "number") setFit(Math.max(24, Math.ceil(d.h)));
    };
    win.addEventListener("message", onMsg);
    return () => win.removeEventListener("message", onMsg);
  }, [mode, height, id]);
  if (mode === "frame") {
    return <iframe ref={frame} title="Embedded content" className={["el-html-frame", className].filter(Boolean).join(" ")} style={{ ...style, height: height || fit }}
      sandbox="allow-scripts allow-forms allow-popups" srcDoc={frameDoc(code, id)} {...rest} />;
  }
  return <div ref={box} className={className} style={style} {...rest} />;
}
