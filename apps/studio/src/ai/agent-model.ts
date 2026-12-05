import { useAgent } from "../agent/agent.ts";
import { providerById } from "../agent/llm.ts";
import { setOwn } from "./own-model.ts";

/**
 * v2.5f one place for your model: the service JXCode AI (the agent) is set to, when it's OpenAI-compatible
 * (Ollama, LM Studio, llama.cpp, any custom address). Its key stays in JXCode AI's vault, so only keyless local
 * services are copied automatically; others copy the address + model and ask for the key here.
 */
export function agentModel(): { base: string; model: string; name: string; local: boolean } | null {
  const s = useAgent.getState().settings;
  const p = providerById(s.provider);
  if (!p || p.kind !== "openai") return null;
  const base = (s.bases?.[p.id] || (p.id === s.provider ? s.base : "") || p.base || "").trim();
  const model = (s.models?.[p.id] || s.model || "").trim();
  if (!base || !model) return null;
  return { base, model, name: p.name, local: !!p.local || /localhost|127\.0\.0\.1/.test(base) };
}
/** Use JXCode AI's model for React → layers (first time: automatically, when it's a local one). */
export function adoptAgentModel(): boolean {
  const a = agentModel();
  if (!a) return false;
  setOwn({ on: true, base: a.base, model: a.model, ...(a.local ? { key: "" } : {}) });
  return true;
}
if (typeof localStorage !== "undefined" && !localStorage.getItem("wren.ai.own")) { const a = agentModel(); if (a?.local) setOwn({ base: a.base, model: a.model }); }
