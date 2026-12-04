import { useEffect, useState } from "react";

/**
 * v1.0m: questions an MCP server asks mid-call (2026-07-28 input_required, or the older server → client requests).
 * The client's onRequest puts one here; <McpAskDialog> shows it and resolves it with the person's answer.
 */
export type Ask =
  | { kind: "elicit"; server: string; message: string; schema: { properties?: Record<string, Record<string, unknown>>; required?: string[] }; resolve(v: unknown): void }
  | { kind: "sample"; server: string; messages: { role: string; content: { type?: string; text?: string } }[]; systemPrompt?: string; resolve(v: unknown): void };

let queue: Ask[] = [];
const subs = new Set<() => void>();
const ping = () => { for (const f of subs) f(); };

export function useAsk(): Ask | undefined {
  const [, n] = useState(0);
  useEffect(() => { const f = () => n((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return queue[0];
}
export function answerAsk(a: Ask, v: unknown) { queue = queue.filter((x) => x !== a); a.resolve(v); ping(); }

/** The handler a studio McpClient uses for whatever the server asks. */
export function askHandler(server: string) {
  return (method: string, params: Record<string, unknown>): Promise<unknown> => {
    if (method === "roots/list") return Promise.resolve({ roots: [] });
    if (method === "elicitation/create") {
      if (params.mode === "url") return Promise.resolve({ action: "decline" });
      return new Promise((resolve) => { queue.push({ kind: "elicit", server, message: String(params.message ?? ""), schema: (params.requestedSchema ?? {}) as { properties?: Record<string, Record<string, unknown>>; required?: string[] }, resolve }); ping(); });
    }
    if (method === "sampling/createMessage") {
      return new Promise((resolve) => { queue.push({ kind: "sample", server, messages: (params.messages ?? []) as { role: string; content: { text?: string } }[], ...(params.systemPrompt ? { systemPrompt: String(params.systemPrompt) } : {}), resolve }); ping(); });
    }
    return Promise.reject(Object.assign(new Error(`Wren can't answer ${method}`), { code: -32601 }));
  };
}

/** Typed values from the form's text fields (JSON Schema primitive types). */
export function formValues(schema: { properties?: Record<string, Record<string, unknown>> }, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(schema.properties ?? {})) {
    const v = raw[k];
    if (v === undefined || v === "") continue;
    if (p.type === "boolean") out[k] = !!v;
    else if (p.type === "number" || p.type === "integer") { const n = Number(v); if (Number.isFinite(n)) out[k] = p.type === "integer" ? Math.trunc(n) : n; }
    else if (p.type === "array") out[k] = Array.isArray(v) ? v : String(v).split(",").map((s) => s.trim()).filter(Boolean);
    else out[k] = String(v);
  }
  return out;
}
