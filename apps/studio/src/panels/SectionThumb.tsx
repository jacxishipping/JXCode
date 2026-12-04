import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { Node, Project, Theme } from "../../../../packages/core/src/index.ts";
import { BASE_CSS, BLOCK_TEMPLATES } from "../../../../packages/compiler-react/src/blocks.ts";
import { AUTH_CSS } from "../../../../packages/compiler-react/src/css-v07b.ts";
import { themeCss } from "../../../../packages/compiler-react/src/style.ts";
import { nodeRules } from "../../../../packages/compiler-react/src/css.ts";
import { RenderNode, RuntimeProvider } from "../runtime/Renderer.tsx";

/** Live thumbnails: the real section rendered with the project's theme, scaled down. */

const ALL_BLOCK_CSS = Object.values(BLOCK_TEMPLATES).map((t) => t.css).join("\n");
const cache = new Map<string, string>();
const W = 1280;

function* walk(n: Node): Generator<Node> { yield n; for (const c of n.children ?? []) yield* walk(c); }

export function sectionHtml(key: string, node: Node, project: Project): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const host = document.createElement("div");
  const root = createRoot(host);
  const rt = { project, editing: true, noText: true, state: {}, run: () => {}, go: () => {}, ui: { modals: [], variants: {} }, closeModal: () => {} };
  flushSync(() => root.render(<RuntimeProvider value={rt}><RenderNode node={node} /></RuntimeProvider>));
  const html = host.innerHTML;
  root.unmount();
  const css = [...walk(node)].map((n) => nodeRules(n)).filter(Boolean).join("\n");
  const doc = `<!doctype html><html><head><style>${themeCss(project.theme)}${BASE_CSS}${AUTH_CSS}${ALL_BLOCK_CSS}${css}
html,body{margin:0;overflow:hidden;pointer-events:none}.nb-empty,.nb-placeholder{display:none}</style></head><body>${html}</body></html>`;
  cache.set(key, doc);
  return doc;
}

export const themeKey = (t: Theme) => JSON.stringify([t.colors, t.typography, t.radius]);

export function SectionThumb({ id, node, project }: { id: string; node: Node; project: Project; width?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState("");
  const [width, setWidth] = useState(220);
  const [height, setHeight] = useState(0);
  const key = `${id}:${themeKey(project.theme)}`;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth || 220);
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      // Render outside React's render phase (flushSync is not allowed while rendering).
      setDoc(sectionHtml(key, node, project));
    }, { rootMargin: "240px" });
    io.observe(el);
    return () => io.disconnect();
  }, [key]); // eslint-disable-line
  const scale = width / W;
  const shown = Math.min(Math.max(height * scale, 64), 180);
  return (
    <div ref={box} className="sec-thumb" style={{ height: height ? shown : 104 }}>
      {doc && (
        <iframe
          title="" aria-hidden="true" tabIndex={-1} srcDoc={doc}
          style={{ width: W, height: height || 900, transform: `scale(${scale})` }}
          onLoad={(e) => { const d = (e.target as HTMLIFrameElement).contentDocument; if (d) setHeight(d.body.scrollHeight); }}
        />
      )}
    </div>
  );
}

/** Generic lazy live preview (used for template tiles). `make` runs only once the tile scrolls into view. */
export function LiveThumb({ cacheKey, make, height }: { cacheKey: string; make: () => { node: Node; project: Project }; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState(() => cache.get(cacheKey) ?? "");
  const [width, setWidth] = useState(300);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth || 300);
    if (doc) return;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const { node, project } = make();
      setDoc(sectionHtml(cacheKey, node, project));
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [cacheKey]); // eslint-disable-line
  const scale = width / W;
  return (
    <div ref={box} className="live-thumb" style={{ height }}>
      {doc && <iframe title="" aria-hidden="true" tabIndex={-1} srcDoc={doc} style={{ width: W, height: Math.ceil(height / scale) + 2, transform: `scale(${scale})` }} />}
    </div>
  );
}
