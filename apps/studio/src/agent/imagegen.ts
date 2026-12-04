/**
 * v2.4b: pictures made by AI for the project. Two ways in, picked by the model:
 * - chat image models (OpenRouter's Gemini image / GPT image / Flux…, any service with `modalities`): the picture
 *   comes back inside the chat reply;
 * - image APIs (OpenAI gpt-image / DALL·E, Gemini Imagen, any OpenAI-compatible /images/generations).
 * The result is JPEG/PNG data the studio stores as an asset, so it ships with every export like an upload.
 */
import { fromOpenAI, headersFor, type ModelCfg, type Pic } from "./llm.ts";

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<Response>;
export type Shape = "square" | "landscape" | "portrait";
const SIZE: Record<Shape, string> = { square: "1024x1024", landscape: "1536x1024", portrait: "1024x1536" };
const RATIO: Record<Shape, string> = { square: "1:1", landscape: "3:2", portrait: "2:3" };

/** Good default picture models per service (used when the person hasn't picked one). */
export const DEFAULT_IMAGE_MODEL: Record<string, string> = {
  openrouter: "google/gemini-2.5-flash-image", openai: "gpt-image-1", gemini: "imagen-4.0-generate-001",
};
export const viaChat = (c: Pick<ModelCfg, "provider" | "model">) => c.provider.id === "openrouter" || /flash-image|image-preview|nano-banana/i.test(c.model);

async function readError(r: Response): Promise<string> {
  const t = await r.text();
  try { const j = JSON.parse(t) as { error?: { message?: string } | string }; return (typeof j.error === "string" ? j.error : j.error?.message) ?? t.slice(0, 200); } catch { return t.slice(0, 200); }
}

export async function generateImages(c: ModelCfg, prompt: string, o: { shape?: Shape; count?: number; signal?: AbortSignal }, f: Fetch): Promise<Pic[]> {
  const base = c.base.replace(/\/+$/, "");
  const shape = o.shape ?? "square", n = Math.max(1, Math.min(4, o.count ?? 1));
  if (!prompt.trim()) throw new Error("Describe the picture first");
  if (c.provider.kind === "anthropic") throw new Error("Claude doesn't make pictures: pick an image model (OpenRouter, OpenAI or Gemini) in the agent settings");
  const out: Pic[] = [];
  if (viaChat(c)) {
    for (let i = 0; i < n; i++) {
      const body = { model: c.model, messages: [{ role: "user", content: `${prompt}\n\nAspect ratio ${RATIO[shape]}. Return the image.` }], modalities: ["image", "text"], ...(c.provider.id === "openrouter" ? { image_config: { aspect_ratio: RATIO[shape] } } : {}) };
      const r = await f(`${base}/chat/completions`, { method: "POST", headers: headersFor(c), body: JSON.stringify(body), ...(o.signal ? { signal: o.signal } : {}) });
      if (!r.ok) throw new Error(`${c.provider.name} couldn't make the picture: ${await readError(r)}`);
      const rep = fromOpenAI((await r.json()) as Record<string, unknown>);
      if (!rep.images?.length) throw new Error(`"${c.model}" answered without a picture${rep.text ? `: ${rep.text.slice(0, 160)}` : ""}. Pick an image model in the agent settings.`);
      out.push(...rep.images);
    }
    return out;
  }
  const gpt = /gpt-image/i.test(c.model);
  const body = { model: c.model, prompt, n, size: SIZE[shape], ...(gpt ? {} : { response_format: "b64_json" }) };
  const r = await f(`${base}/images/generations`, { method: "POST", headers: headersFor(c), body: JSON.stringify(body), ...(o.signal ? { signal: o.signal } : {}) });
  if (!r.ok) throw new Error(`${c.provider.name} couldn't make the picture: ${await readError(r)}`);
  const j = (await r.json()) as { data?: { b64_json?: string; url?: string }[] };
  for (const d of j.data ?? []) {
    if (d.b64_json) out.push({ data: d.b64_json, mime: "image/png" });
    else if (d.url) {
      const img = await fetch(d.url).catch(() => null);
      if (img?.ok) { const b = new Uint8Array(await img.arrayBuffer()); let s = ""; for (let k = 0; k < b.length; k += 0x8000) s += String.fromCharCode(...b.subarray(k, k + 0x8000)); out.push({ data: btoa(s), mime: img.headers.get("content-type") ?? "image/png" }); }
    }
  }
  if (!out.length) throw new Error(`${c.provider.name} sent no picture back`);
  return out;
}

/** Picture data → a File the asset manager can keep. */
export function picFile(p: Pic, name: string): File {
  const bin = atob(p.data); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  const ext = p.mime.includes("jpeg") ? "jpg" : p.mime.includes("webp") ? "webp" : "png";
  return new File([b], `${name.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "ai-image"}.${ext}`, { type: p.mime });
}
