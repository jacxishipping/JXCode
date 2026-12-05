import { create } from "zustand";
import { extractWrenML } from "../../../../packages/ai/src/extract.ts";
import { askFor, SYSTEM } from "../../../../packages/ai/src/prompt.ts";
import { parseNodes } from "../../../../packages/ai/src/wrenml.ts";

/**
 * v2.5e "My model": JXCode AI straight from the studio to a model you run yourself (Ollama with wren-import, LM Studio,
 * llama.cpp, vLLM, any OpenAI-compatible address). Same prompt as training, same one-retry rule as the server.
 */
export interface OwnModel { on: boolean; base: string; model: string; key: string }
const KEY = "wren.ai.own";
export const OLLAMA = "http://localhost:11434/v1";
function load(): OwnModel {
  const d: OwnModel = { on: false, base: OLLAMA, model: "wren-import", key: "" };
  try { return { ...d, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<OwnModel>) }; } catch { return d; }
}
export const useOwn = create<OwnModel & { status: "" | "checking" | "ok" | "error"; message: string }>(() => ({ ...load(), status: "", message: "" }));
export function setOwn(p: Partial<OwnModel>) {
  const { status: _s, message: _m, ...cur } = useOwn.getState();
  const next = { ...cur, ...p };
  useOwn.setState({ ...next, status: "", message: "" });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
}
const baseOf = (o: OwnModel) => o.base.trim().replace(/\/+$/, "");
const headers = (o: OwnModel): Record<string, string> => ({ "Content-Type": "application/json", ...(o.key.trim() ? { Authorization: `Bearer ${o.key.trim()}` } : {}) });

/** Why a browser can't reach a model on this computer: usually the model server doesn't allow this page's address. */
export function reachHint(o: OwnModel): string {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(o.base);
  const origin = typeof location !== "undefined" ? location.origin : "";
  if (local && /11434/.test(o.base) && /^https?:/.test(origin)) return `Couldn't reach Ollama. Is it running? From the web studio it also needs OLLAMA_ORIGINS=${origin} (set it, then restart Ollama).`;
  return "Couldn't reach that address. Check it's running and allows this page (CORS).";
}

export async function checkOwn(): Promise<boolean> {
  const o = useOwn.getState();
  useOwn.setState({ status: "checking", message: "" });
  try {
    const r = await fetch(`${baseOf(o)}/models`, { headers: headers(o) });
    if (!r.ok) throw new Error(`It answered ${r.status}`);
    const j = (await r.json().catch(() => ({}))) as { data?: { id?: string }[] };
    const ids = (j.data ?? []).map((m) => String(m.id ?? ""));
    const has = !ids.length || ids.some((id) => id === o.model || id.split(":")[0] === o.model);
    useOwn.setState({ status: has ? "ok" : "error", message: has ? "" : `No model called ${o.model} there (it has ${ids.slice(0, 4).join(", ")})` });
    return has;
  } catch (e) {
    useOwn.setState({ status: "error", message: e instanceof TypeError ? reachHint(o) : (e as Error).message });
    return false;
  }
}

async function chat(o: OwnModel, messages: { role: string; content: string }[], max: number): Promise<string> {
  let r: Response;
  try { r = await fetch(`${baseOf(o)}/chat/completions`, { method: "POST", headers: headers(o), body: JSON.stringify({ model: o.model, messages, temperature: 0, max_tokens: max, stream: false }) }); }
  catch { throw new Error(reachHint(o)); }
  if (!r.ok) throw new Error(`Your model said ${r.status}${r.status === 404 ? ` (is ${o.model} installed?)` : ""}`);
  const j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content ?? "";
}

/** One section → WrenML from your own model (checked to parse; one retry with the error, like the server). */
export async function ownConvert(jsx: string, css: string): Promise<string> {
  const o = useOwn.getState();
  const msgs = [{ role: "system", content: SYSTEM }, { role: "user", content: askFor(jsx, css) }];
  const max = Math.min(8192, Math.max(1024, Math.round((jsx.length + css.length) / 2.5)));
  let reply = await chat(o, msgs, max);
  for (let tries = 1; ; tries++) {
    const text = extractWrenML(reply);
    try {
      const roots = parseNodes(text);
      if (roots.length !== 1) throw new Error(`expected one root layer, found ${roots.length}`);
      return text;
    } catch (e) {
      if (tries >= 2) throw new Error(`The model's answer didn't load (${(e as Error).message})`);
      reply = await chat(o, [...msgs, { role: "assistant", content: reply }, { role: "user", content: `That doesn't parse: ${(e as Error).message}. Reply with the corrected WrenML only.` }], max);
    }
  }
}

