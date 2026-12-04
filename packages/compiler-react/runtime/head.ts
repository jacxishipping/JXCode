import { useEffect } from "react";

/** Page <head>: title, description, share cards, canonical, structured data. Pages call useHead; the build also prerenders the same tags for crawlers. */
export interface HeadTag { tag: "meta" | "link" | "script"; attrs: Record<string, string>; content?: string }
export interface HeadData { title: string; tags: HeadTag[] }

const fill = (s: string, item: Record<string, unknown>, json = false) =>
  s.replace(/\{([a-zA-Z_]\w*)\}/g, (_m, k: string) => {
    const v = item[k] === undefined || item[k] === null ? "" : String(item[k]);
    return json ? JSON.stringify(v).slice(1, -1) : v;
  });

/** CMS pages: fill {field} placeholders from the item (JSON-escaped inside structured data). */
export function fillHead(h: HeadData, item: Record<string, unknown>): HeadData {
  return {
    title: fill(h.title, item),
    tags: h.tags.map((t) => ({
      ...t,
      attrs: Object.fromEntries(Object.entries(t.attrs).map(([k, v]) => [k, fill(v, item)])),
      ...(t.content === undefined ? {} : { content: fill(t.content, item, true) }),
    })),
  };
}

/** Share links need absolute URLs: "/assets/x.jpg" becomes "https://your-site/assets/x.jpg". */
function absolute(t: HeadTag): HeadTag {
  const attr = t.tag === "link" ? "href" : "content";
  const v = t.attrs[attr];
  const wants = t.attrs.property === "og:image" || t.attrs.property === "og:url" || t.attrs.rel === "canonical";
  return wants && v && v.startsWith("/") ? { ...t, attrs: { ...t.attrs, [attr]: window.location.origin + v } } : t;
}

export function applyHead(h: HeadData) {
  document.title = h.title;
  document.head.querySelectorAll("[data-head]").forEach((el) => el.remove());
  for (const raw of h.tags) {
    const t = absolute(raw);
    const el = document.createElement(t.tag);
    for (const [k, v] of Object.entries(t.attrs)) el.setAttribute(k, v);
    el.setAttribute("data-head", "");
    if (t.content !== undefined) el.textContent = t.content;
    document.head.appendChild(el);
  }
}

/** null = leave the head alone (e.g. a CMS page whose item wasn't found renders the 404 page instead). */
export function useHead(h: HeadData | null) {
  const key = h ? JSON.stringify(h) : "";
  useEffect(() => { if (key) applyHead(JSON.parse(key) as HeadData); }, [key]);
}
