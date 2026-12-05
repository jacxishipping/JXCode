/**
 * v2.2a JXCode Agent, model side: bring your own model. One message format inside Wren, two wire formats outside
 * (OpenAI-style chat completions, which nearly every provider speaks, and Anthropic's Messages API), tool calls
 * and screenshots both ways. No studio imports here, so it runs (and is tested) anywhere.
 */

export type ProviderKind = "openai" | "anthropic";
export interface ProviderDef {
  id: string;
  name: string;
  kind: ProviderKind;
  /** API base, e.g. https://api.openai.com/v1 ("" = the person types it: custom). */
  base: string;
  auth: "oauth" | "key" | "none";
  /** Where people get a key. */
  keyUrl?: string;
  /** Shown under the picker. */
  note: string;
  /** Suggested model ids (the full list comes from the provider's /models when it has one). */
  suggest: string[];
  /** Runs on this computer (Ollama, LM Studio). */
  local?: boolean;
  /** Sends screenshots to the model. */
  vision?: boolean;
}

export const PROVIDERS: ProviderDef[] = [
  { id: "openrouter", name: "OpenRouter", kind: "openai", base: "https://openrouter.ai/api/v1", auth: "oauth", keyUrl: "https://openrouter.ai/keys", vision: true,
    note: "One sign-in, hundreds of models (Claude, GPT, Gemini, DeepSeek, Qwen…), some free. Recommended.", suggest: ["anthropic/claude-sonnet-4.5", "openai/gpt-5", "google/gemini-2.5-pro", "deepseek/deepseek-chat", "qwen/qwen3-coder:free"] },
  { id: "anthropic", name: "Anthropic (Claude)", kind: "anthropic", base: "https://api.anthropic.com/v1", auth: "key", keyUrl: "https://console.anthropic.com/settings/keys", vision: true,
    note: "Claude models with your Anthropic key. Excellent at building with tools.", suggest: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5"] },
  { id: "openai", name: "OpenAI", kind: "openai", base: "https://api.openai.com/v1", auth: "key", keyUrl: "https://platform.openai.com/api-keys", vision: true,
    note: "GPT models with your OpenAI key.", suggest: ["gpt-5", "gpt-5-mini", "gpt-4.1"] },
  { id: "gemini", name: "Google Gemini", kind: "openai", base: "https://generativelanguage.googleapis.com/v1beta/openai", auth: "key", keyUrl: "https://aistudio.google.com/apikey", vision: true,
    note: "Gemini with a key from Google AI Studio (it has a free tier; Google may use free-tier prompts to improve its products).", suggest: ["gemini-2.5-flash", "gemini-2.5-pro"] },
  { id: "groq", name: "Groq", kind: "openai", base: "https://api.groq.com/openai/v1", auth: "key", keyUrl: "https://console.groq.com/keys",
    note: "Very fast open models, with a free plan (daily limits).", suggest: ["openai/gpt-oss-120b", "qwen/qwen3-32b"] },
  { id: "mistral", name: "Mistral", kind: "openai", base: "https://api.mistral.ai/v1", auth: "key", keyUrl: "https://console.mistral.ai/api-keys",
    note: "Mistral and Codestral models.", suggest: ["mistral-large-latest", "codestral-latest"] },
  { id: "deepseek", name: "DeepSeek", kind: "openai", base: "https://api.deepseek.com/v1", auth: "key", keyUrl: "https://platform.deepseek.com/api_keys",
    note: "DeepSeek's own API (cheap, strong at code).", suggest: ["deepseek-chat", "deepseek-reasoner"] },
  { id: "hcnsec", name: "HCNSEC (relay)", kind: "openai", base: "https://api.hcnsec.cn/v1", auth: "key", keyUrl: "https://api.hcnsec.cn/console",
    note: "A third-party relay to DeepSeek, Kimi, Qwen, GLM… with free credits. Your prompts pass through it.", suggest: ["DeepSeek-V4-Pro", "kimi-k3", "qwen3.8-27b"] },
  { id: "ollama", name: "Ollama (this computer)", kind: "openai", base: "http://localhost:11434/v1", auth: "none", local: true,
    note: "Free models on your own computer. Start Ollama with OLLAMA_ORIGINS=* so the browser may call it.", suggest: ["qwen3-coder:30b", "qwen2.5-coder:7b", "llama3.1:8b"] },
  { id: "lmstudio", name: "LM Studio (this computer)", kind: "openai", base: "http://localhost:1234/v1", auth: "none", local: true,
    note: "Free models on your own computer: turn on the local server (and CORS) in LM Studio.", suggest: [] },
  { id: "custom", name: "Other (OpenAI-compatible)", kind: "openai", base: "", auth: "key",
    note: "Any service that speaks the OpenAI chat API: paste its address (ending in /v1) and a key.", suggest: [] },
];
export const providerById = (id: string | undefined) => PROVIDERS.find((p) => p.id === id);

/**
 * v2.3d: can this model take pictures? Decided per model, not per service: OpenRouter has text-only models too, and
 * OpenAI-compatible services (relays, arenas, local servers) host vision models. People can override it in settings.
 */
const SEES = /claude|gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-4-vision|gpt-5|chatgpt-4o|(^|\/)o[134](-|$)|gemini|gemma-3|vision|[-_.]vl([-_.:]|$)|(^|[-_/])vl[-_]|qvq|llava|pixtral|mistral-(small|medium)-(3|2505|2506|latest)|llama-4|llama-3\.2-(11|90)b|grok-(4|2-vision|vision)|kimi-(k2\.5|k3|vl|latest)|glm-(4\.[156]v|\d(\.\d)?v)|minicpm-v|internvl|phi-(3\.5|4)-(vision|multimodal)|nova-(lite|pro|premier)|moondream|step-?1v|step-3|doubao.*(vision|seed)|seed-1\.[6-9]|ui-tars|qwen3\.5|qwen-?omni|qwen.*-?vl/i;
const BLIND = /deepseek|gpt-oss|codestral|devstral|coder|(^|\/)text-|embed|whisper|tts|instruct-v0|mixtral|llama-3(\.1|\.3)?-|llama3(\.1|\.3)?:|phi-[34]-mini|o3-mini|o1-mini/i;
/** v2.4b: what model lists say about thinking + making pictures (OpenRouter: supported_parameters, output_modalities). */
export const KNOWN_REASONING = new Map<string, boolean>();
export const KNOWN_IMAGE_OUT = new Map<string, boolean>();
const REASONS = /(^|\/)(o[134](-mini|-pro)?|gpt-5)|claude-(opus|sonnet)-4|claude-3-7|claude-(opus|sonnet|haiku)-4|gemini-(2\.5|3)|deepseek-(r1|reasoner)|qwen3(?!-coder)|qwq|grok-(3-mini|4)|kimi-k2-thinking|glm-4\.[56]|gpt-oss|magistral|sonar-reasoning|-thinking/i;
/** Can this model think harder when asked (an effort setting)? */
export function effortSupport(provider: ProviderDef, model: string): "yes" | "no" | "unknown" {
  const m = model.trim(); if (!m) return "unknown";
  const k = KNOWN_REASONING.get(m); if (k !== undefined) return k ? "yes" : "no";
  if (REASONS.test(m)) return "yes";
  return provider.id === "openrouter" ? "no" : "unknown";
}
/** Does this model make pictures (image generation)? */
export function makesImages(model: string): boolean {
  const k = KNOWN_IMAGE_OUT.get(model.trim()); if (k !== undefined) return k;
  return /gpt-image|dall-e|imagen|flash-image|-image(-preview)?$|image-preview|flux|seedream|stable-diffusion|sdxl|ideogram|recraft|nano-banana|hidream|qwen-image|riverflow/i.test(model);
}
/** What a service's model list said about pictures (model id → takes images). */
export const KNOWN_SEES = new Map<string, boolean>();
export function modelSees(provider: ProviderDef, model: string): boolean {
  const known = KNOWN_SEES.get(model.trim());
  if (known !== undefined) return known;
  const m = model.trim().toLowerCase();
  if (!m) return !!provider.vision;
  if (!SEES.test(m)) return false;
  return !BLIND.test(m) || /vl|vision|qvq|omni/.test(m);
}
/** v2.4f: known NOT to see pictures (its service's model list says text-only, or a text-only family). Unknown = can. */
export function modelBlind(_provider: ProviderDef, model: string): boolean {
  const known = KNOWN_SEES.get(model.trim());
  if (known !== undefined) return !known;
  const m = model.trim().toLowerCase();
  if (!m) return false;
  return BLIND.test(m) && !/vl|vision|qvq|omni/.test(m);
}
/** A model's error that means "no pictures here". */
export const NO_PICTURES = /image|vision|multimodal|multi-modal|modalit|does not support (this )?(content|input)|unsupported content|content type .* not supported|invalid content type/i;


/* ---------------------------------------------------------------- Wren's own message format */

export interface ToolCall { id: string; name: string; args: Record<string, unknown> }
export type Msg =
  | { role: "user"; text: string; images?: { data: string; mime: string }[] }
  | { role: "assistant"; text: string; calls?: ToolCall[]; /** Anthropic's own blocks (thinking must go back as it came). */ raw?: unknown[]; images?: { data: string; mime: string }[] }
  | { role: "tool"; callId: string; name: string; text: string; images?: { data: string; mime: string }[]; error?: boolean };
export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }
export interface Pic { data: string; mime: string }
export interface ModelReply { text: string; calls: ToolCall[]; usage?: { input: number; output: number; cached?: number }; stop?: string; images?: Pic[]; raw?: unknown[]; /** Settings the service turned down (dropped + retried; remember them). */ learned?: string[] }
export type Effort = "minimal" | "low" | "medium" | "high";
export interface ModelCfg { provider: ProviderDef; base: string; model: string; key?: string; maxTokens?: number; vision?: boolean; /** v2.4b thinking effort (models that reason). */ effort?: Effort; /** Settings this model refused before (temperature, max_tokens, reasoning…). */ drop?: string[] }

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<Response>;

/** Tool names travel as they are; schemas get the shape the stricter APIs want (an object with properties). */
const cleanSchema = (s: Record<string, unknown>) => ({ type: "object", properties: {}, ...s });

export function toOpenAI(system: string, msgs: Msg[], tools: ToolSpec[], cfg: ModelCfg): Record<string, unknown> {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  const pending: { data: string; mime: string }[] = [];
  const flushImages = () => {
    if (!pending.length) return;
    // Tool replies can't carry pictures in this format: they follow as a user turn (vision models only).
    if (cfg.vision) out.push({ role: "user", content: [{ type: "text", text: "Picture from the tool above:" }, ...pending.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } }))] });
    pending.length = 0;
  };
  for (const m of msgs) {
    if (m.role !== "tool") flushImages();
    if (m.role === "user") out.push({ role: "user", content: m.images?.length && cfg.vision ? [{ type: "text", text: m.text }, ...m.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } }))] : `${m.text}${m.images?.length ? "\n(They attached a picture, but this model can't see pictures.)" : ""}` });
    else if (m.role === "assistant") out.push({ role: "assistant", content: m.text || (m.calls?.length ? null : ""), ...(m.calls?.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
    else { out.push({ role: "tool", tool_call_id: m.callId, content: `${m.text || "(no output)"}${m.images?.length && !cfg.vision ? "\n(A picture came back, but this model can't see pictures.)" : ""}` }); if (m.images) pending.push(...m.images); }
  }
  flushImages();
  // v2.4b: OpenRouter passes cache marks on to Claude + Gemini (OpenAI, DeepSeek + most others cache a stable prefix by themselves).
  const marks = cfg.provider.id === "openrouter" && /anthropic\/|claude|gemini/i.test(cfg.model);
  if (marks) {
    out[0] = { role: "system", content: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] };
    const last = [...out].reverse().find((m) => m.role === "user" || m.role === "tool");
    if (last && typeof last.content === "string" && last.content) last.content = [{ type: "text", text: last.content, cache_control: { type: "ephemeral" } }];
  }
  const reasoner = /(^|\/)(o[134]|gpt-5)/i.test(cfg.model);
  const body: Record<string, unknown> = { model: cfg.model, messages: out, ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description.slice(0, 600), parameters: cleanSchema(t.schema) } })), tool_choice: "auto" } : {}) };
  body[cfg.provider.id === "openai" || cfg.drop?.includes("max_tokens") ? "max_completion_tokens" : "max_tokens"] = cfg.maxTokens ?? 8192;
  if (!reasoner) body.temperature = 0.3;
  if (cfg.effort) { if (cfg.provider.id === "openrouter") body.reasoning = { effort: cfg.effort === "minimal" ? "low" : cfg.effort }; else body.reasoning_effort = cfg.effort; }
  for (const k of cfg.drop ?? []) if (k !== "max_tokens") delete body[k];
  return body;
}

export function fromOpenAI(j: Record<string, unknown>): ModelReply {
  const ch = (j.choices as { message?: { content?: unknown; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string }[] | undefined)?.[0];
  const msg = ch?.message ?? {};
  const text = typeof msg.content === "string" ? msg.content : Array.isArray(msg.content) ? (msg.content as { text?: string }[]).map((c) => c.text ?? "").join("") : "";
  const calls = (msg.tool_calls ?? []).map((c, i) => ({ id: c.id || `call_${i}`, name: c.function?.name ?? "", args: parseArgs(c.function?.arguments) })).filter((c) => c.name);
  const u = j.usage as { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number }; prompt_cache_hit_tokens?: number } | undefined;
  // Image models (OpenRouter's modalities, Gemini image, GPT image): pictures come back as data URLs.
  const imgs = ((msg as { images?: { image_url?: { url?: string } }[] }).images ?? []).map((i) => i.image_url?.url ?? "").filter((x) => x.startsWith("data:")).map((url) => ({ mime: url.slice(5, url.indexOf(";")), data: url.slice(url.indexOf(",") + 1) }));
  const cached = u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens;
  return { text: stripThinking(text), calls, ...(u ? { usage: { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0, ...(cached ? { cached } : {}) } } : {}), ...(ch?.finish_reason ? { stop: ch.finish_reason } : {}), ...(imgs.length ? { images: imgs } : {}) };
}

export function toAnthropic(system: string, msgs: Msg[], tools: ToolSpec[], cfg: ModelCfg): Record<string, unknown> {
  const out: { role: "user" | "assistant"; content: unknown[] }[] = [];
  const push = (role: "user" | "assistant", block: unknown) => { const last = out[out.length - 1]; if (last && last.role === role) last.content.push(block); else out.push({ role, content: [block] }); };
  for (const m of msgs) {
    if (m.role === "user") { push("user", { type: "text", text: m.text || "…" }); for (const i of cfg.vision === false ? [] : m.images ?? []) push("user", { type: "image", source: { type: "base64", media_type: i.mime, data: i.data } }); }
    else if (m.role === "assistant" && m.raw?.length) for (const b of m.raw) push("assistant", b);
    else if (m.role === "assistant") { if (m.text) push("assistant", { type: "text", text: m.text }); for (const c of m.calls ?? []) push("assistant", { type: "tool_use", id: c.id, name: c.name, input: c.args }); if (!m.text && !m.calls?.length) push("assistant", { type: "text", text: "…" }); }
    else push("user", { type: "tool_result", tool_use_id: m.callId, is_error: !!m.error, content: [{ type: "text", text: m.text || "(no output)" }, ...(cfg.vision === false ? [] : m.images ?? []).map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } }))] });
  }
  // v2.4b: prompt caching (system, tools, and the conversation so far) and extended thinking for the effort setting.
  const lastMsg = out[out.length - 1]; const lastBlock = lastMsg?.content[lastMsg.content.length - 1] as Record<string, unknown> | undefined;
  if (lastBlock && typeof lastBlock === "object" && !("cache_control" in lastBlock) && lastBlock.type !== "thinking" && lastBlock.type !== "redacted_thinking") lastMsg!.content[lastMsg!.content.length - 1] = { ...lastBlock, cache_control: { type: "ephemeral" } };
  const budget = cfg.effort ? { minimal: 1024, low: 2048, medium: 8000, high: 24000 }[cfg.effort] : 0;
  const ts = tools.map((t) => ({ name: t.name, description: t.description.slice(0, 600), input_schema: cleanSchema(t.schema) }));
  if (ts.length) (ts[ts.length - 1] as Record<string, unknown>).cache_control = { type: "ephemeral" };
  const body: Record<string, unknown> = { model: cfg.model, system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages: out, max_tokens: (cfg.maxTokens ?? 8192) + budget, ...(ts.length ? { tools: ts } : {}) };
  if (budget) body.thinking = { type: "enabled", budget_tokens: budget }; else body.temperature = 0.3;
  for (const k of cfg.drop ?? []) delete body[k];
  return body;
}

export function fromAnthropic(j: Record<string, unknown>): ModelReply {
  const blocks = (j.content as { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] | undefined) ?? [];
  const u = j.usage as { input_tokens?: number; output_tokens?: number } | undefined;
  return {
    text: blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join(""),
    calls: blocks.filter((b) => b.type === "tool_use" && b.name).map((b) => ({ id: b.id!, name: b.name!, args: b.input ?? {} })),
    ...(blocks.some((b) => b.type === "thinking" || b.type === "redacted_thinking") ? { raw: blocks.map(({ cache_control: _c, ...b }: Record<string, unknown>) => b) } : {}),
    ...(u ? { usage: { input: (u.input_tokens ?? 0) + ((u as { cache_read_input_tokens?: number }).cache_read_input_tokens ?? 0) + ((u as { cache_creation_input_tokens?: number }).cache_creation_input_tokens ?? 0), output: u.output_tokens ?? 0, ...((u as { cache_read_input_tokens?: number }).cache_read_input_tokens ? { cached: (u as { cache_read_input_tokens?: number }).cache_read_input_tokens } : {}) } } : {}),
    ...(typeof j.stop_reason === "string" ? { stop: j.stop_reason } : {}),
  };
}

function parseArgs(s: string | undefined): Record<string, unknown> {
  if (!s?.trim()) return {};
  try { const v = JSON.parse(s) as unknown; return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : { value: v }; }
  catch { return { _raw: s }; }
}
/** Reasoning models that put <think>…</think> in the answer. */
const stripThinking = (t: string) => t.replace(/<think>[\s\S]*?<\/think>\s*/g, "").trim();

export function headersFor(cfg: ModelCfg): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.provider.kind === "anthropic") {
    if (cfg.key) h["x-api-key"] = cfg.key;
    h["anthropic-version"] = "2023-06-01";
    h["anthropic-dangerous-direct-browser-access"] = "true";
  } else if (cfg.key) h.Authorization = `Bearer ${cfg.key}`;
  if (cfg.provider.id === "openrouter") {
    if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) h["HTTP-Referer"] = location.origin;
    h["X-Title"] = "JXCode";
  }
  return h;
}

/** Turn an API error into something a person can act on. */
export function explainError(status: number, body: string, cfg: ModelCfg): string {
  let msg = body.slice(0, 300);
  try { const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string }; msg = (typeof j.error === "string" ? j.error : j.error?.message) ?? j.message ?? msg; } catch { /* text */ }
  if (status === 401 || status === 403) return `${cfg.provider.name} didn't accept the key (${status}). Check it in the model settings.`;
  if (status === 402) return `${cfg.provider.name} says the account is out of credit.`;
  if (status === 404) return `${cfg.provider.name} doesn't know the model "${cfg.model}" (or the address is wrong).`;
  if (status === 429) return `${cfg.provider.name} is rate-limiting you (too many requests or the free quota is used up). Wait a bit or switch models.`;
  if (/tool|function/i.test(msg) && status === 400) return `"${cfg.model}" doesn't seem to support tools, which the agent needs. Pick another model. (${msg})`;
  return `${cfg.provider.name} answered ${status}: ${msg}`;
}

/** One model turn. */
export async function callModel(cfg: ModelCfg, system: string, msgs: Msg[], tools: ToolSpec[], f: Fetch, signal?: AbortSignal): Promise<ModelReply> {
  const base = cfg.base.replace(/\/+$/, "");
  if (!base) throw new Error("Add the service's address first");
  if (!cfg.model.trim()) throw new Error("Pick a model first");
  const anth = cfg.provider.kind === "anthropic";
  // v2.4b: a service that turns a setting down (temperature on reasoning models, max_tokens vs max_completion_tokens,
  // effort on models that don't think) gets the same request again without it, and the reply says what to remember.
  const learned: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const c2 = { ...cfg, drop: [...(cfg.drop ?? []), ...learned], ...(learned.includes("reasoning") ? { effort: undefined } : {}) } as ModelCfg;
    const r = await sendOnce(c2, anth, base, system, msgs, tools, f, signal);
    if (r.ok) return learned.length ? { ...r.reply, learned } : r.reply;
    const drop = refusedSetting(r.status, r.text);
    if (!drop || learned.includes(drop)) throw new Error(explainError(r.status, r.text, cfg));
    learned.push(drop);
  }
  throw new Error(`${cfg.provider.name} kept turning the request down`);
}
/** Which setting a 400 complains about (null = something else). */
export function refusedSetting(status: number, text: string): string | null {
  if (status !== 400 && status !== 422) return null;
  if (/max_completion_tokens|'max_tokens'|"max_tokens"|max_tokens is not supported/i.test(text)) return "max_tokens";
  if (/temperature/i.test(text)) return "temperature";
  if (/reasoning|thinking|effort/i.test(text)) return "reasoning";
  const m = /(?:Unsupported parameter|Unrecognized request argument supplied|Unknown (?:parameter|field|name))[:\s]*['"]?([a-z_]+)/i.exec(text);
  return m ? m[1]!.toLowerCase() : null;
}
async function sendOnce(cfg: ModelCfg, anth: boolean, base: string, system: string, msgs: Msg[], tools: ToolSpec[], f: Fetch, signal?: AbortSignal): Promise<{ ok: true; reply: ModelReply } | { ok: false; status: number; text: string }> {
  const body = anth ? toAnthropic(system, msgs, tools, cfg) : toOpenAI(system, msgs, tools, cfg);
  if (cfg.drop?.includes("reasoning")) { delete body.reasoning; delete body.reasoning_effort; delete body.thinking; }
  let r: Response;
  try { r = await f(`${base}${anth ? "/messages" : "/chat/completions"}`, { method: "POST", headers: headersFor(cfg), body: JSON.stringify(body), ...(signal ? { signal } : {}) }); }
  catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error(cfg.provider.local ? `Can't reach ${cfg.provider.name} at ${base}. Is it running, with browser access (CORS) allowed?` : `Can't reach ${cfg.provider.name}. It may block browser calls. Add your JXCode Connect server in Agents or use the desktop app.`);
  }
  const text = await r.text();
  if (!r.ok) return { ok: false, status: r.status, text };
  let j: Record<string, unknown>;
  try { j = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error(`${cfg.provider.name} sent back something that isn't JSON`); }
  if (j.error) return { ok: false, status: 400, text };
  return { ok: true, reply: anth ? fromAnthropic(j) : fromOpenAI(j) };
}

/** The provider's model list (ids), when it has one. */
export async function listModels(cfg: Omit<ModelCfg, "model">, f: (url: string, init: { method: string; headers: Record<string, string> }) => Promise<Response>): Promise<string[]> {
  const base = cfg.base.replace(/\/+$/, "");
  const h = headersFor({ ...cfg, model: "" });
  delete h["Content-Type"];
  const r = await f(`${base}/models`, { method: "GET", headers: h });
  if (!r.ok) throw new Error(explainError(r.status, await r.text(), { ...cfg, model: "" }));
  const j = (await r.json()) as { data?: { id?: string }[]; models?: { name?: string; id?: string }[] };
  // OpenRouter (and some others) say what each model takes: trust that over the name.
  for (const m of (j.data ?? []) as { id?: string; architecture?: { input_modalities?: string[]; output_modalities?: string[]; modality?: string }; supported_parameters?: string[] }[]) {
    if (!m.id) continue;
    const mods = m.architecture?.input_modalities ?? (m.architecture?.modality ? m.architecture.modality.split("->")[0]!.split("+") : null);
    if (mods) KNOWN_SEES.set(m.id, mods.includes("image"));
    const outs = m.architecture?.output_modalities ?? (m.architecture?.modality ? (m.architecture.modality.split("->")[1] ?? "").split("+") : null);
    if (outs?.length) KNOWN_IMAGE_OUT.set(m.id, outs.includes("image"));
    if (Array.isArray(m.supported_parameters)) KNOWN_REASONING.set(m.id, m.supported_parameters.some((x) => /^(reasoning|reasoning_effort|include_reasoning|thinking)$/.test(x)));
  }
  const ids = (j.data ?? j.models ?? []).map((m) => (m as { id?: string }).id ?? (m as { name?: string }).name ?? "").map((x) => x.replace(/^models\//, "")).filter(Boolean);
  return [...new Set(ids)].sort();
}

/* ---------------------------------------------------------------- OpenRouter one-click sign-in (PKCE) */

const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}
export const openRouterAuthUrl = (callback: string, challenge: string) => `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callback)}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`;
export async function openRouterKey(code: string, verifier: string, f: Fetch): Promise<string> {
  const r = await f("https://openrouter.ai/api/v1/auth/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }) });
  const j = (await r.json().catch(() => ({}))) as { key?: string; error?: { message?: string } };
  if (!r.ok || !j.key) throw new Error(`OpenRouter sign-in failed${j.error?.message ? `: ${j.error.message}` : ` (${r.status})`}`);
  return j.key;
}
