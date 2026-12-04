/**
 * v2.3d: pictures for the model. Screenshots of long pages are 1600 × 6000 PNGs (several MB): too big for some APIs
 * (Anthropic stops at 5 MB) and blurry once a model shrinks them. Here every picture becomes JPEG tiles, at most
 * 1280 wide and 1400 tall (up to 4, top to bottom), so each reads sharp and stays well under every limit.
 */
export interface Pic { data: string; mime: string }
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That picture couldn't be read")); i.src = src; });

export async function forModel(pics: Pic[], o: { maxW?: number; tileH?: number; maxTiles?: number } = {}): Promise<Pic[]> {
  const maxW = o.maxW ?? 1280, tileH = o.tileH ?? 1400, maxTiles = o.maxTiles ?? 4;
  const out: Pic[] = [];
  for (const p of pics) {
    let img: HTMLImageElement;
    try { img = await load(`data:${p.mime};base64,${p.data}`); } catch { continue; }
    let scale = Math.min(1, maxW / img.naturalWidth);
    // Too tall for the tiles we allow: shrink the whole page to fit them.
    if (img.naturalHeight * scale > tileH * maxTiles) scale = (tileH * maxTiles) / img.naturalHeight;
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    for (let y = 0; y < h; y += tileH) {
      const th = Math.min(tileH, h - y);
      if (th < 24 && y > 0) break;
      const c = document.createElement("canvas"); c.width = w; c.height = th;
      const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, th);
      g.drawImage(img, 0, -y, w, h);
      const url = c.toDataURL("image/jpeg", 0.82);
      out.push({ data: url.slice(url.indexOf(",") + 1), mime: "image/jpeg" });
    }
  }
  return out;
}

/** A file the person attached or pasted → one picture for the model (photos come in big). */
export async function fromFile(f: File): Promise<Pic | null> {
  if (!/^image\//.test(f.type) || f.size > 25_000_000) return null;
  const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  const [first] = await forModel([{ data: url.slice(url.indexOf(",") + 1), mime: f.type }], { maxW: 1568, tileH: 1568, maxTiles: 1 });
  return first ?? null;
}
