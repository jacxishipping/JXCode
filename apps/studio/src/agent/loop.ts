/**
 * v2.2a JXCode Agent, the loop: model → tool calls → Wren's own tools (the same ones outside agents use over MCP)
 * → results back → … until the model answers in words, the person stops it, or the turn budget runs out.
 * Pure: the model and the tools come in as functions, so the loop is tested without a browser.
 */
import type { ModelReply, Msg, ToolCall, ToolSpec } from "./llm.ts";

export interface AgentTool extends ToolSpec {
  /** Changes the project (shown as an edit chip; read-only tools are folded away). */
  edits: boolean;
  run(args: Record<string, unknown>, signal: AbortSignal): Promise<{ text: string; images?: { data: string; mime: string }[]; error?: boolean }>;
}
export type AgentEvent =
  | { type: "thinking"; turn: number }
  | { type: "text"; text: string }
  | { type: "call"; call: ToolCall; tool?: AgentTool }
  | { type: "result"; call: ToolCall; ok: boolean; summary: string; ms: number }
  | { type: "done"; reason: "answered" | "stopped" | "budget" | "error"; error?: string; turns: number; usage: { input: number; output: number } };

export interface LoopOpts {
  system: string;
  tools: AgentTool[];
  model(system: string, msgs: Msg[], tools: ToolSpec[], signal: AbortSignal): Promise<ModelReply>;
  onEvent(e: AgentEvent): void;
  signal: AbortSignal;
  /** Model turns per request (each can call several tools). */
  maxTurns?: number;
  /** Characters of tool output kept in the conversation (older results get trimmed further). */
  maxResult?: number;
  /** v2.4b lean context: older steps shrink harder and long chats drop their oldest tool output. */
  lean?: boolean;
}

const firstLine = (t: string) => t.split("\n")[0]!.slice(0, 160);

/** Keep the conversation small enough: older tool results shrink to their first line, old screenshots go. */
export function compact(msgs: Msg[], keepRecent = 8, max = 1500, budget = 0): Msg[] {
  const toolIdx = msgs.map((m, i) => (m.role === "tool" ? i : -1)).filter((i) => i >= 0);
  const old = new Set(toolIdx.slice(0, Math.max(0, toolIdx.length - keepRecent)));
  let out = msgs.map((m, i) => {
    if (m.role !== "tool" || !old.has(i)) return m;
    const { images: _drop, ...rest } = m;
    return { ...rest, text: m.text.length > max ? `${m.text.slice(0, max)}… (trimmed)` : m.text };
  });
  // v2.4b: a long chat over its budget (characters) keeps only the first line of its oldest tool results.
  if (budget > 0) {
    const size = () => out.reduce((n, m) => n + m.text.length + (m.role === "assistant" ? JSON.stringify(m.calls ?? []).length : 0), 0);
    for (let i = 0; i < out.length && size() > budget; i++) {
      const m = out[i]!;
      if (m.role === "tool" && m.text.length > 160) out[i] = { ...m, text: `${m.text.split("\n")[0]!.slice(0, 160)} (older result dropped to save tokens)` };
    }
    out = out.map((m, i) => (m.role === "assistant" && m.raw && i < out.length - 6 ? (({ raw: _r, ...rest }) => rest)(m) as Msg : m));
  }
  return out;
}

/** Run one request. `history` is changed in place (the chat keeps it), the new messages are appended. */
export async function runAgent(history: Msg[], o: LoopOpts): Promise<void> {
  const maxTurns = o.maxTurns ?? 40, maxResult = o.maxResult ?? 12_000;
  const byName = new Map(o.tools.map((t) => [t.name, t]));
  const usage = { input: 0, output: 0 };
  let turn = 0;
  try {
    while (turn < maxTurns) {
      if (o.signal.aborted) { o.onEvent({ type: "done", reason: "stopped", turns: turn, usage }); return; }
      turn++;
      o.onEvent({ type: "thinking", turn });
      const reply = await o.model(o.system, o.lean ? compact(history, 6, 700, 160_000) : compact(history), o.tools, o.signal);
      if (reply.usage) { usage.input += reply.usage.input; usage.output += reply.usage.output; }
      history.push({ role: "assistant", text: reply.text, ...(reply.calls.length ? { calls: reply.calls } : {}), ...(reply.raw ? { raw: reply.raw } : {}) });
      if (reply.text.trim()) o.onEvent({ type: "text", text: reply.text.trim() });
      if (!reply.calls.length) { o.onEvent({ type: "done", reason: "answered", turns: turn, usage }); return; }
      for (const call of reply.calls) {
        const tool = byName.get(call.name);
        o.onEvent({ type: "call", call, ...(tool ? { tool } : {}) });
        const t0 = Date.now();
        let res: { text: string; images?: { data: string; mime: string }[]; error?: boolean };
        if (o.signal.aborted) res = { text: "Stopped by the person before this ran.", error: true };
        else if (!tool) res = { text: `There's no tool called ${call.name}. Use one of: ${[...byName.keys()].join(", ")}`, error: true };
        else if ("_raw" in call.args) res = { text: `Your arguments for ${call.name} weren't valid JSON: ${String(call.args._raw).slice(0, 200)}`, error: true };
        else {
          try { res = await tool.run(call.args, o.signal); }
          catch (e) { res = { text: `${call.name} failed: ${(e as Error).message}`, error: true }; }
        }
        const text = res.text.length > maxResult ? `${res.text.slice(0, maxResult)}… (cut: ${res.text.length - maxResult} more characters)` : res.text;
        history.push({ role: "tool", callId: call.id, name: call.name, text, ...(res.images?.length ? { images: res.images } : {}), ...(res.error ? { error: true } : {}) });
        o.onEvent({ type: "result", call, ok: !res.error, summary: firstLine(res.text), ms: Date.now() - t0 });
      }
    }
    o.onEvent({ type: "done", reason: "budget", turns: turn, usage });
  } catch (e) {
    if ((e as Error).name === "AbortError" || o.signal.aborted) { o.onEvent({ type: "done", reason: "stopped", turns: turn, usage }); return; }
    o.onEvent({ type: "done", reason: "error", error: (e as Error).message, turns: turn, usage });
  }
}

/** What JXCode tells the model about itself. */
export function systemPrompt(o: { projectName: string; instructions?: string; vision: boolean; extra?: string }): string {
  return [
    `You are JXCode Agent, built into JXCode, a visual builder for websites and native iOS + Android apps. You work on the person's open project "${o.projectName}" through JXCode's tools; every edit you make is one undo step they can take back.`,
    o.instructions ?? "",
    "How to work:",
    "- Start with get_project (and get_page for the page you change). Use real ids from tool results, never guess them.",
    "- Prefer add_section for whole sections (heroes, features, pricing, footers…) and then adjust text + styles with update_layer; use add_layer for single elements and insert_html when markup is the fastest way.",
    "- Styles can differ per breakpoint (desktop, tablet, phone): check phones whenever you change a layout.",
    "- You can reach EVERYTHING in JXCode, not only the named tools: list_operations searches every operation (backend workflows, store + products, sign-in, SEO, languages, motion, app settings, push, plugins, branches, data, logic…) and run_operation runs it; get_schema shows the exact shape of any type; get_json / set_json read or change any part of the project by path. Use those whenever the named tools don't cover the job, instead of saying you can't.",
    "- studio_view switches what the person sees (workspace, page, selected layer, device, preview, panels): use it to show them the result.",
    "- After a batch of edits, run check_project and fix the errors you caused.",
    o.vision ? "- Use preview_screenshot to look at your work before you say you're done." : "- You can't see screenshots with this model: rely on get_page + check_project.",
    "- You can do anything a person can do in JXCode, so never say you can't, and never tell the person to do it by hand. If no named tool fits, use list_operations + run_operation, get_json + set_json, studio_action, or studio_ui (look, then click / type / choose: it uses the studio's own screens, e.g. Publish, Git, Share, Settings, any panel; open the place first with studio_view). Things that reach people, money or the live site ask the person to approve with one tap: just call the tool and wait.",
    "- Pictures: generate_image makes them (kept in Assets, put on a layer with layer + as). Use them for heroes, cards, backgrounds, avatars when the person wants images.",
    "- Do what was asked, completely, without asking for permission for each step. Ask only when something important is truly unclear.",
    "- Save tokens: read narrow (get_layer, get_json with a path) instead of whole pages again and again; batch related edits; don't repeat results back.",
    "- When you're done, reply in 1-3 short sentences: what you changed and anything the person should check. No tool talk, no ids.",
    o.extra ? `\nThe person's own instructions:\n${o.extra}` : "",
  ].filter(Boolean).join("\n");
}
