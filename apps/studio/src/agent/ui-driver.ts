import type { ToolDef } from "../../../../packages/mcp/src/protocol.ts";
import { done, fail } from "../../../../packages/mcp/src/protocol.ts";

/**
 * v2.4b studio_ui: the agent uses the studio itself like a person would, so nothing is "manual only": publishing,
 * Git, sharing, sign-ins to services, any sheet or setting. look lists what's on screen (buttons, fields, switches,
 * tabs, menus) with short refs; click / type / choose / press act on them; read gets the text of a panel.
 * Presses that reach people, money or the live site (publish, send, delete, pay, sign out…) wait for the person's
 * one-tap approval in the chat. The agent's own panel is never touched.
 */
const RISKY = /\b(delete|remove|erase|discard|publish|make live|go live|deploy|send|sign out|log out|disconnect|pay|checkout|revoke|reset|stop sharing|take offline|unpublish|overwrite|push now|force|delete account|empty)\b/i;
const CONTROLS = "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=tab], [role=menuitem], [role=menuitemradio], [role=radio], [role=checkbox], [role=option], [role=combobox], [role=slider], [contenteditable=true]";
interface Ctl { ref: string; role: string; label: string; value?: string; on?: boolean; off?: true; where?: string }

let refs = new Map<string, HTMLElement>();
let seq = 0;
const clean = (s: string | null | undefined, n = 80) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function shown(el: HTMLElement): boolean {
  if (el.closest("[data-agent], [hidden], [inert], [aria-hidden='true']")) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
}
function labelOf(el: HTMLElement): string {
  const by = el.getAttribute("aria-labelledby");
  const lab = el.getAttribute("aria-label") || (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ") : "")
    || (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : "") || el.closest("label")?.textContent
    || (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? "" : el.innerText) || el.getAttribute("title") || el.getAttribute("placeholder") || el.getAttribute("name") || "";
  return clean(lab);
}
function roleOf(el: HTMLElement): string {
  const r = el.getAttribute("role"); if (r) return r;
  if (el instanceof HTMLAnchorElement) return "link";
  if (el instanceof HTMLSelectElement) return "select";
  if (el instanceof HTMLTextAreaElement) return "textbox";
  if (el instanceof HTMLInputElement) return ({ checkbox: "checkbox", radio: "radio", range: "slider", button: "button", submit: "button", file: "file", color: "color" } as Record<string, string>)[el.type] ?? "textbox";
  if (el.isContentEditable) return "textbox";
  return "button";
}
function whereOf(el: HTMLElement): string {
  const box = el.closest("[role=dialog], [role=menu], [role=listbox], .sheet, aside, header, nav, section, [aria-label]") as HTMLElement | null;
  if (!box) return "";
  return clean(box.getAttribute("aria-label") || box.querySelector("h1, h2, h3, [role=heading]")?.textContent || "", 40);
}
/** The top-most open dialog / sheet / menu, if any (its controls come first). */
function topLayer(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>("[role=dialog], [aria-modal=true], [role=menu], [role=listbox], .sheet")].filter(shown);
  return all.length ? all[all.length - 1]! : null;
}
function look(filter = "", max = 120): { open?: string; controls: Ctl[]; more?: number } {
  refs = new Map(); seq = 0;
  const top = topLayer();
  const els = [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter(shown);
  const first = top ? els.filter((e) => top.contains(e)) : [];
  const ordered = [...first, ...els.filter((e) => !first.includes(e))];
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const out: Ctl[] = []; let more = 0;
  for (const el of ordered) {
    const label = labelOf(el), where = whereOf(el);
    if (!label && !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
    if (words.length && !words.every((w) => `${label} ${where} ${roleOf(el)}`.toLowerCase().includes(w))) continue;
    if (out.length >= max) { more++; continue; }
    const ref = `e${++seq}`; refs.set(ref, el);
    const role = roleOf(el);
    const value = el instanceof HTMLSelectElement ? clean(el.selectedOptions[0]?.textContent) : el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit"].includes(el.type) ? clean(el.type === "password" ? (el.value ? "••••" : "") : el.value, 60) : el instanceof HTMLTextAreaElement ? clean(el.value, 60) : undefined;
    const on = el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type) ? el.checked : el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-selected") === "true" ? true : undefined;
    out.push({ ref, role, label: label || clean(el.getAttribute("placeholder")) || role, ...(value ? { value } : {}), ...(on ? { on } : {}), ...((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true" ? { off: true as const } : {}), ...(where ? { where } : {}) });
  }
  const open = top ? clean(top.getAttribute("aria-label") || top.querySelector("h1, h2, h3")?.textContent || roleOf(top), 50) : undefined;
  return { ...(open ? { open } : {}), controls: out, ...(more ? { more } : {}) };
}
function find(a: Record<string, unknown>): HTMLElement {
  if (a.ref && refs.has(String(a.ref))) { const el = refs.get(String(a.ref))!; if (el.isConnected) return el; }
  const want = clean(String(a.label ?? a.ref ?? ""), 200).toLowerCase();
  if (!want) throw new Error("Say which control: a ref from look, or its label");
  const els = [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter(shown);
  const top = topLayer();
  const score = (e: HTMLElement) => { const l = labelOf(e).toLowerCase(); return (l === want ? 3 : l.startsWith(want) ? 2 : l.includes(want) ? 1 : 0) + (top?.contains(e) ? 0.5 : 0); };
  const hits = els.map((e) => [e, score(e)] as const).filter(([, s]) => s >= 1).sort((x, y) => y[1] - x[1]).map(([e]) => e);
  const el = hits[Math.max(0, Number(a.nth ?? 1) - 1)];
  if (!el) throw new Error(`Nothing on screen called "${String(a.label ?? a.ref)}". Use look to see what's there (open the right panel first with studio_view).`);
  return el;
}
function fire(el: HTMLElement) {
  el.scrollIntoView({ block: "center", inline: "nearest" });
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 };
  el.dispatchEvent(new PointerEvent("pointerdown", { ...o, pointerId: 1, isPrimary: true }));
  el.dispatchEvent(new MouseEvent("mousedown", o));
  el.focus?.();
  el.dispatchEvent(new PointerEvent("pointerup", { ...o, pointerId: 1, isPrimary: true }));
  el.dispatchEvent(new MouseEvent("mouseup", o));
  el.click();
}
function setValue(el: HTMLElement, v: string) {
  if (el.isContentEditable) { el.textContent = v; el.dispatchEvent(new InputEvent("input", { bubbles: true })); return; }
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
function key(spec: string, target?: HTMLElement) {
  const parts = spec.split("+").map((x) => x.trim()); const k = parts.pop() ?? "";
  const mods = new Set(parts.map((x) => x.toLowerCase()));
  const o = { key: k.length === 1 ? k.toLowerCase() : k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, bubbles: true, cancelable: true, ctrlKey: mods.has("ctrl") || mods.has("control"), metaKey: mods.has("cmd") || mods.has("meta"), shiftKey: mods.has("shift"), altKey: mods.has("alt") || mods.has("option") };
  const t = target ?? (document.activeElement as HTMLElement | null) ?? document.body;
  t.dispatchEvent(new KeyboardEvent("keydown", o)); t.dispatchEvent(new KeyboardEvent("keyup", o));
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const after = async () => { await pause(320); const l = look("", 30); return { now: l.open ? `Open: ${l.open}` : "No dialog open", controls: l.controls }; };

export function studioUiTool(approve: (what: string) => Promise<boolean>): ToolDef {
  return {
    name: "studio_ui", title: "Use the studio like a person", scope: "edit",
    description: "Use any part of the studio's own screens when no other tool does it (publish, Git, share/QR, connect a service, any sheet, setting or button). look {filter?} lists what's on screen with refs; click {ref|label, nth?}; type {ref|label, text, submit?}; choose {ref|label, option} for selects and pickers; press {key: \"Escape\" | \"Enter\" | \"Ctrl+K\"…}; read {ref|label?} gets a panel's text. Open the right place first with studio_view (panel / workspace). Presses that reach people or the live site ask the person to approve.",
    inputSchema: { type: "object", properties: {
      action: { type: "string", enum: ["look", "click", "type", "choose", "press", "read"] }, ref: { type: "string", description: "A ref from look (e3)" }, label: { type: "string", description: "The control's label instead of a ref" },
      nth: { type: "integer", description: "Which match when several share the label (1 = first)" }, text: { type: "string" }, submit: { type: "boolean", description: "type: press Enter after" }, option: { type: "string", description: "choose: the option's label or value" },
      key: { type: "string" }, filter: { type: "string", description: "look: only controls whose label or place has these words" } }, required: ["action"], additionalProperties: true },
    async run(a) {
      try {
        const act = String(a.action ?? "look");
        if (act === "look") { const l = look(String(a.filter ?? "")); return done(`${l.controls.length} controls${l.open ? ` (open: ${l.open})` : ""}${l.more ? `, ${l.more} more: use filter` : ""}`, l as unknown as Record<string, unknown>); }
        if (act === "read") {
          const el = a.ref || a.label ? find(a) : topLayer() ?? document.querySelector<HTMLElement>("main, .workspace, #root")!;
          const box = (el.closest("[role=dialog], .sheet, section, aside") as HTMLElement | null) ?? el;
          return done("Text", { text: clean(box.innerText, 6000) });
        }
        if (act === "press") {
          const k = String(a.key ?? ""); if (!k) return fail("Which key? e.g. Escape, Enter, Ctrl+K");
          const target = a.ref || a.label ? find(a) : undefined;
          if (k.toLowerCase() === "enter" && target && RISKY.test(labelOf(target)) && !(await approve(`Press Enter on "${labelOf(target)}"`))) return fail("The person said no");
          key(k, target); return done(`Pressed ${k}`, await after());
        }
        const el = find(a); const label = labelOf(el);
        if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return fail(`"${label}" is turned off right now (something before it is missing)`);
        if (act === "click") {
          if (RISKY.test(label) && !(await approve(`Press "${label}"${whereOf(el) ? ` in ${whereOf(el)}` : ""}`))) return fail("The person said no: don't try it another way");
          fire(el); return done(`Clicked "${label}"`, await after());
        }
        if (act === "type") {
          const t = String(a.text ?? "");
          if (a.submit && RISKY.test(label) && !(await approve(`Send "${t.slice(0, 60)}" in "${label}"`))) return fail("The person said no");
          el.focus(); setValue(el, t); if (a.submit) key("Enter", el);
          return done(`Typed into "${label}"`, await after());
        }
        if (act === "choose") {
          const want = String(a.option ?? "").toLowerCase();
          if (el instanceof HTMLSelectElement) {
            const o = [...el.options].find((x) => x.value.toLowerCase() === want || clean(x.textContent).toLowerCase() === want) ?? [...el.options].find((x) => clean(x.textContent).toLowerCase().includes(want));
            if (!o) return fail(`"${label}" has no option ${String(a.option)}. Options: ${[...el.options].map((x) => clean(x.textContent)).join(", ")}`);
            setValue(el, o.value); return done(`Chose ${clean(o.textContent)} in "${label}"`, await after());
          }
          fire(el); await pause(250);
          const opt = [...document.querySelectorAll<HTMLElement>("[role=option], [role=menuitem], [role=menuitemradio], li, button")].filter(shown).find((x) => labelOf(x).toLowerCase() === want) ?? [...document.querySelectorAll<HTMLElement>("[role=option], [role=menuitem], [role=menuitemradio]")].filter(shown).find((x) => labelOf(x).toLowerCase().includes(want));
          if (!opt) return fail(`Opened "${label}" but found no option ${String(a.option)}: use look to see the list`);
          fire(opt); return done(`Chose ${labelOf(opt)}`, await after());
        }
        return fail("action: look, click, type, choose, press or read");
      } catch (e) { return fail((e as Error).message); }
    },
  };
}
