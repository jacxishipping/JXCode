/**
 * "Use MCP tool" steps from Wren. The browser never talks to the MCP server itself (no CORS trouble, no tokens
 * in the page): it asks the app's server function api/mcp-call, which signs in and runs the tool.
 */

export type ToolResult = { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };

/** One value to save from a tool result: structured content, else the text parsed as JSON, else the text. */
export function toolValue(r: ToolResult): unknown {
  if (r.structuredContent !== undefined && r.structuredContent !== null) return r.structuredContent;
  const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) { try { return JSON.parse(t) as unknown; } catch { /* plain text */ } }
  return text;
}

export async function callMcp(connection: string, tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const clean = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
  const res = await fetch("/api/mcp-call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ connection, tool, arguments: clean }) });
  const body = (await res.json().catch(() => ({}))) as ToolResult & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `MCP call failed (${res.status})`);
  if (body.isError) throw new Error(String(toolValue(body)).slice(0, 300) || "The tool reported an error");
  return toolValue(body);
}

/** Formula results → what the tool's schema asks for. */
export function arg(v: unknown, type: "string" | "number" | "integer" | "boolean" | "object" | "array"): unknown {
  if (v === undefined || v === null || v === "") return undefined;
  switch (type) {
    case "number": { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
    case "integer": { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? n : undefined; }
    case "boolean": return typeof v === "boolean" ? v : String(v).toLowerCase() === "true" || v === 1 || v === "1";
    case "object": case "array":
      if (typeof v === "string") { try { return JSON.parse(v) as unknown; } catch { return type === "array" ? v.split(",").map((x) => x.trim()).filter(Boolean) : undefined; } }
      return v;
    default: return typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}
