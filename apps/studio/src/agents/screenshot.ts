import { useStudio } from "../state.ts";

/**
 * v1.0m: preview_screenshot for agents. Shows the page on the canvas (switching page/device for a moment), copies
 * the canvas document with images + fonts inlined, draws it through an SVG foreignObject into a PNG, then puts
 * the studio back the way it was. Edit-mode outlines are hidden in the copy.
 */

const MAX_H = 6000;
const MAX_FONT_BYTES = 3_000_000;
let chain: Promise<unknown> = Promise.resolve();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

async function toDataUrl(url: string): Promise<string | null> {
  if (url.startsWith("data:")) return url;
  try {
    const r = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!r.ok) return null;
    const b = await r.blob();
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(null); fr.readAsDataURL(b); });
  } catch { return null; }
}

/** url(...) inside CSS text → data URLs (best effort). */
async function inlineCssUrls(css: string, base: string, budget: { left: number }): Promise<string> {
  const urls = [...new Set([...css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map((m) => m[2]!).filter((u) => !u.startsWith("data:") && !u.startsWith("#")))];
  let out = css;
  for (const u of urls) {
    if (budget.left <= 0) break;
    let abs: string;
    try { abs = new URL(u, base).toString(); } catch { continue; }
    const d = await toDataUrl(abs);
    if (!d) continue;
    budget.left -= d.length;
    out = out.split(u).join(d);
  }
  return out;
}

function findFrame(pageId: string, device: string): HTMLIFrameElement | null {
  return document.querySelector<HTMLIFrameElement>(`.bframe[data-page="${CSS.escape(pageId)}"][data-device="${CSS.escape(device)}"] iframe`)
    ?? document.querySelector<HTMLIFrameElement>(`.device[data-breakpoint="${CSS.escape(device)}"] iframe[title="Canvas"]`)
    ?? document.querySelector<HTMLIFrameElement>(`iframe[title="Canvas"]`);
}

export async function snapshotFrame(frame: HTMLIFrameElement): Promise<{ data: string; mimeType: string; width: number; height: number }> {
  const doc = frame.contentDocument;
  if (!doc?.documentElement) throw new Error("The canvas isn't ready yet");
  const w = Math.max(1, Math.round(doc.documentElement.clientWidth || frame.clientWidth));
  const h = Math.min(MAX_H, Math.max(1, Math.round(Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0))));
  const clone = doc.documentElement.cloneNode(true) as HTMLElement;
  // Editor-only hints (empty-page drop zone, embed tags) aren't what visitors see.
  clone.querySelectorAll("#nb-label, #nb-drop, script, .nb-empty, .nb-embed-tag").forEach((n) => n.remove());
  clone.querySelectorAll(".nb-hover, .nb-selected, .nb-editing").forEach((n) => n.classList.remove("nb-hover", "nb-selected", "nb-editing"));
  // Inputs keep what's typed in them.
  const live = doc.querySelectorAll("input, textarea, select");
  clone.querySelectorAll("input, textarea, select").forEach((n, i) => { const src = live[i] as HTMLInputElement | undefined; if (!src) return; if (n instanceof HTMLTextAreaElement) n.textContent = src.value; else if (n instanceof HTMLInputElement) { n.setAttribute("value", src.value); if (src.checked) n.setAttribute("checked", ""); } });
  // Canvases (charts, signatures) become pictures.
  const liveCanvases = doc.querySelectorAll("canvas");
  clone.querySelectorAll("canvas").forEach((n, i) => { try { const img = doc.createElement("img"); img.src = (liveCanvases[i] as HTMLCanvasElement).toDataURL(); img.style.cssText = (liveCanvases[i] as HTMLCanvasElement).style.cssText; img.width = (liveCanvases[i] as HTMLCanvasElement).clientWidth; n.replaceWith(img); } catch { /* tainted */ } });
  // Iframes (embeds, maps) can't be drawn: a grey box with the same size.
  const liveFrames = doc.querySelectorAll("iframe");
  clone.querySelectorAll("iframe").forEach((n, i) => { const r = (liveFrames[i] as HTMLElement | undefined)?.getBoundingClientRect(); const d = doc.createElement("div"); d.style.cssText = `width:${r?.width ?? 300}px;height:${r?.height ?? 150}px;background:rgba(120,120,128,.18);border-radius:8px`; n.replaceWith(d); });
  const budget = { left: MAX_FONT_BYTES };
  const base = doc.baseURI && doc.baseURI !== "about:srcdoc" ? doc.baseURI : location.href;
  await Promise.all([...clone.querySelectorAll("img")].map(async (img) => {
    const src = img.getAttribute("src");
    img.removeAttribute("srcset"); img.removeAttribute("loading");
    if (!src) return;
    const d = await toDataUrl(new URL(src, base).toString());
    if (d && /^data:image\//.test(d)) img.setAttribute("src", d);
    else { img.removeAttribute("src"); img.removeAttribute("alt"); img.style.background = "rgba(120,120,128,.18)"; }
  }));
  for (const el of clone.querySelectorAll<HTMLElement>("[style*='url(']")) el.setAttribute("style", await inlineCssUrls(el.getAttribute("style") ?? "", base, budget));
  for (const st of clone.querySelectorAll("style")) st.textContent = await inlineCssUrls(st.textContent ?? "", base, budget);
  // Linked stylesheets (Google Fonts…) are pulled in as <style>, their font files inlined while the budget lasts.
  for (const link of [...clone.querySelectorAll<HTMLLinkElement>("link[rel~='stylesheet']")]) {
    const href = link.getAttribute("href");
    let css = "";
    if (href) { try { const r = await fetch(new URL(href, base).toString()); if (r.ok) css = await inlineCssUrls(await r.text(), new URL(href, base).toString(), budget); } catch { /* skip */ } }
    const st = doc.createElement("style"); st.textContent = css; link.replaceWith(st);
  }
  const fix = doc.createElement("style");
  fix.textContent = `.nb-hover,.nb-selected,.nb-editing,[data-slot]{outline:none!important}#nb-label,#nb-drop,.nb-empty,.nb-embed-tag{display:none!important}.nb-spacer{background:none!important}.code-comp::after{display:none!important}html,body{overflow:hidden!important}html{width:${w}px;height:${h}px}`;
  clone.querySelector("head")?.appendChild(fix);
  const xml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`;
  const img = new Image();
  img.decoding = "sync";
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("The page couldn't be drawn")); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
  const scale = w > 1600 ? 1600 / w : 1;
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const g = c.getContext("2d")!;
  g.fillStyle = getComputedStyle(doc.body ?? doc.documentElement).backgroundColor || "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.scale(scale, scale);
  g.drawImage(img, 0, 0);
  let url: string;
  try { url = c.toDataURL("image/png"); } catch { throw new Error("This browser won't export the picture (an image blocked it)"); }
  return { data: url.slice(url.indexOf(",") + 1), mimeType: "image/png", width: c.width, height: c.height };
}

/** The host's screenshot(): one at a time, studio restored afterwards. */
export function screenshot(o: { page?: string; device?: string }): Promise<{ data: string; mimeType: string }> {
  const run = async () => {
    const st = useStudio.getState();
    const p = st.project;
    if (!p) throw new Error("No project is open");
    const want = (o.page ?? "").trim().toLowerCase();
    const page = want ? p.pages.find((pg) => pg.id.toLowerCase() === want || pg.route.toLowerCase() === want || pg.name.toLowerCase() === want) : p.pages.find((pg) => pg.id === st.pageId) ?? p.pages[0];
    if (!page) throw new Error(`No page "${o.page}". Pages: ${p.pages.map((pg) => pg.route).join(", ")}`);
    const device = o.device && ["desktop", "tablet", "phone"].includes(o.device) ? o.device : "desktop";
    const before = { workspace: st.workspace, pageId: st.pageId, device: st.device, selectedId: st.selectedId, mode: st.mode };
    const moved = before.workspace !== "design" || before.pageId !== page.id || before.device !== device || before.mode !== "edit";
    if (moved) useStudio.setState({ workspace: "design", pageId: page.id, device: device as typeof st.device, mode: "edit" });
    try {
      // Let the canvas render (and its images load).
      for (let i = 0; i < 20; i++) {
        await frames();
        const f = findFrame(page.id, device);
        const d = f?.contentDocument;
        if (d?.querySelector("#nb-root [data-nid]") && [...d.images].every((im) => im.complete)) break;
        await wait(100);
      }
      await wait(moved ? 250 : 50);
      const f = findFrame(page.id, device);
      if (!f) throw new Error("Couldn't find the canvas");
      const shot = await snapshotFrame(f);
      return { data: shot.data, mimeType: shot.mimeType };
    } finally {
      if (moved) useStudio.setState({ workspace: before.workspace, pageId: before.pageId, device: before.device, selectedId: before.selectedId, mode: before.mode });
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
