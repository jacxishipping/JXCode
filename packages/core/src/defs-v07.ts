import type { BlockDefinition, PropSpec, Support } from "./registry.ts";
import type { Platform } from "./types.ts";

/** v0.7: form builder (container + 9 field types) and modals. */

const WEBBY: Record<Platform, Support> = { web: "native", "react-native": "fallback", swift: "fallback", kotlin: "fallback" };
const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
const s = (label: string, d = "", extra: Partial<PropSpec> = {}): PropSpec => ({ type: "string", label, default: d, ...extra });
const num = (label: string, d: number, extra: Partial<PropSpec> = {}): PropSpec => ({ type: "number", label, default: d, ...extra });
const bool = (label: string, d = false, extra: Partial<PropSpec> = {}): PropSpec => ({ type: "boolean", label, default: d, ...extra });
const field = (name: string, label: string) => ({ name: s("Field name", name, { required: true }), label: s("Label", label) });
const common = { help: s("Help text"), errorText: s("Custom error message") };

export const V07_DEFS: BlockDefinition[] = [
  { type: "layout.form", category: "layout", label: "Form", group: "Forms", description: "Collects its fields, validates them and sends them. Turn on steps for a multi-step form.", acceptsChildren: true, platforms: ALL,
    props: {
      name: s("Form name", "Contact", { required: true }),
      submitLabel: s("Submit button", "Send"),
      submitVariant: { type: "enum", label: "Button style", options: ["primary", "secondary", "outline"], default: "primary" },
      successText: { type: "text", label: "Success message", default: "Thanks! We got your message." },
      onSubmit: { type: "action", label: "When sent, run" },
      endpoint: { type: "url", label: "Webhook URL (optional)", default: "" },
      multiStep: bool("Multi-step (each child is a step)"),
      progress: { type: "enum", label: "Progress", options: ["bar", "steps", "none"], optionLabels: { bar: "Bar", steps: "Step dots", none: "None" }, default: "bar", dependsOn: "multiStep" },
      nextLabel: s("Next button", "Next", { dependsOn: "multiStep" }),
      backLabel: s("Back button", "Back", { dependsOn: "multiStep" }),
      honeypot: bool("Spam protection", true),
    },
    defaultStyle: { gap: "space.4" } },
  { type: "layout.modal", category: "layout", label: "Modal", group: "Layout", description: "Pop-up dialog. Open and close it with actions.", acceptsChildren: true, platforms: ALL,
    props: { name: s("Modal name", "Modal", { required: true }), dismissable: bool("Close on backdrop / Esc", true), width: num("Max width (px)", 520) },
    defaultStyle: { padding: "space.6", gap: "space.4", radius: "radius.lg", background: "color.surface" } },

  { type: "element.select", category: "element", label: "Dropdown", group: "Forms", description: "Pick one option from a list.", acceptsChildren: false, platforms: ALL,
    props: { ...field("choice", "Choose one"), options: { type: "text", label: "Options (one per line)", default: "Option A\nOption B\nOption C" }, placeholder: s("Placeholder", "Select…"), required: bool("Required"), ...common } },
  { type: "element.checkbox", category: "element", label: "Checkbox", group: "Forms", description: "Single yes/no box, e.g. accept terms.", acceptsChildren: false, platforms: ALL,
    props: { ...field("agree", "I agree to the terms"), checked: bool("Checked by default"), required: bool("Must be checked"), ...common } },
  { type: "element.radioGroup", category: "element", label: "Radio group", group: "Forms", description: "Pick one of a few options.", acceptsChildren: false, platforms: ALL,
    props: { ...field("plan", "Pick one"), options: { type: "text", label: "Options (one per line)", default: "Basic\nPro\nTeam" }, layout: { type: "enum", label: "Layout", options: ["column", "row"], default: "column" }, required: bool("Required"), ...common } },
  { type: "element.toggle", category: "element", label: "Toggle", group: "Forms", description: "On/off switch.", acceptsChildren: false, platforms: ALL,
    props: { ...field("subscribe", "Send me updates"), checked: bool("On by default"), help: s("Help text") } },
  { type: "element.slider", category: "element", label: "Slider", group: "Forms", description: "Pick a number by dragging.", acceptsChildren: false, platforms: ALL,
    props: { ...field("budget", "Budget"), min: num("Min", 0), max: num("Max", 100), step: num("Step", 1), value: num("Starts at", 50), unit: s("Unit", ""), help: s("Help text") } },
  { type: "element.ratingInput", category: "element", label: "Star rating", group: "Forms", description: "Tap a star rating.", acceptsChildren: false, platforms: ALL,
    props: { ...field("rating", "How was it?"), max: num("Stars", 5), required: bool("Required"), ...common } },
  { type: "element.fileUpload", category: "element", label: "File upload", group: "Forms", description: "Attach files (type + size limits).", acceptsChildren: false, platforms: WEBBY,
    props: { ...field("files", "Attachments"), accept: s("Allowed types", "image/*,.pdf"), multiple: bool("Multiple files", true), maxMb: num("Max size (MB)", 10), required: bool("Required"), ...common } },
  { type: "element.signature", category: "element", label: "Signature", group: "Forms", description: "Draw a signature with mouse or finger.", acceptsChildren: false, platforms: WEBBY,
    props: { ...field("signature", "Sign here"), height: num("Height (px)", 160), required: bool("Required"), ...common } },
];

/** Extra props on the v0.1 input + text area. */
export const INPUT_EXTRA: Record<string, PropSpec> = {
  minLength: num("Min length", 0), maxLength: num("Max length", 0), pattern: s("Pattern (regex)", ""), ...common,
};
export const INPUT_TYPES = ["text", "email", "number", "password", "tel", "url", "date", "time", "datetime-local"];
