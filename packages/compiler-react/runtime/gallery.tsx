import { useEffect, useState, type CSSProperties } from "react";

type Img = { src: string; alt: string };
const RATIO: Record<string, string> = { square: "1 / 1", "4:3": "4 / 3", "3:2": "3 / 2", "16:9": "16 / 9", portrait: "3 / 4" };

/** Photos from a list or a CMS gallery field: strings ("/assets/a.jpg") or { src, alt }. */
export function toImages(list: unknown): Img[] {
  if (!Array.isArray(list)) return [];
  return list.map((x) => {
    if (typeof x === "string") return { src: x, alt: "" };
    if (x && typeof x === "object") { const o = x as Record<string, unknown>; return { src: String(o.src ?? o.url ?? o.image ?? ""), alt: String(o.alt ?? "") }; }
    return { src: "", alt: "" };
  }).filter((x) => x.src);
}

/** Photo grid with a full-screen viewer (arrows + Escape). */
export function Gallery({ images, columns = 3, gap = 12, aspect = "square", lightbox = true, className, style, ...rest }: {
  images: unknown; columns?: number; gap?: number; aspect?: string; lightbox?: boolean; className?: string; style?: CSSProperties; [attr: `data-${string}`]: string | undefined;
}) {
  const list = toImages(images);
  const [open, setOpen] = useState(-1);
  useEffect(() => {
    if (open < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(-1);
      if (e.key === "ArrowRight") setOpen((i) => (i + 1) % list.length);
      if (e.key === "ArrowLeft") setOpen((i) => (i - 1 + list.length) % list.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, list.length]);
  const ratio = RATIO[aspect];
  const shown = open >= 0 ? list[open] : undefined;
  return (
    <div className={["el-gallery", className].filter(Boolean).join(" ")} style={{ ...style, "--g-cols": String(Math.max(1, columns)), "--g-cols-sm": String(Math.min(Math.max(1, columns), 2)), "--g-gap": `${Math.max(0, gap)}px` } as CSSProperties} {...rest}>
      {list.map((img, i) => (
        <button key={i} type="button" className="el-gallery__item" style={ratio ? { aspectRatio: ratio } : undefined} aria-label={img.alt || `Photo ${i + 1}`} onClick={() => { if (lightbox) setOpen(i); }}>
          <img src={img.src} alt={img.alt} loading="lazy" decoding="async" />
        </button>
      ))}
      {shown && (
        <div className="el-gallery__viewer" role="dialog" aria-label="Photo viewer" onClick={() => setOpen(-1)}>
          <img src={shown.src} alt={shown.alt} />
          {list.length > 1 && <>
            <button type="button" className="el-gallery__nav is-prev" aria-label="Previous photo" onClick={(e: { stopPropagation(): void }) => { e.stopPropagation(); setOpen((open - 1 + list.length) % list.length); }}>‹</button>
            <button type="button" className="el-gallery__nav is-next" aria-label="Next photo" onClick={(e: { stopPropagation(): void }) => { e.stopPropagation(); setOpen((open + 1) % list.length); }}>›</button>
          </>}
          <span className="el-gallery__count">{open + 1} / {list.length}</span>
        </div>
      )}
    </div>
  );
}
