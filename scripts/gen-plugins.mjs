// Builds apps/studio/src/plugins/gallery.gen.ts from apps/studio/src/plugins/gallery/* (first-party plugins).
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL("../apps/studio/src/plugins/gallery/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), "utf8");
const icon = (paths) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const author = "Wren";
const homepage = "https://wren.osian.tech";
const plugins = [
  { wren: 1, id: "wren.contrast-checker", name: "Contrast Checker", version: "1.0.0", author, homepage, color: "#1C1C1E",
    description: "Checks your theme's text and button colors against WCAG 2.2 (AA + AAA) and keeps checking as you change them.",
    icon: icon('<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="#fff"/>'),
    permissions: ["read"],
    contributes: { panels: [{ id: "main", title: "Contrast" }], commands: [{ id: "check", title: "Check color contrast" }], tools: [{ name: "contrast_report", title: "Contrast report", description: "WCAG contrast ratio + grade for each theme color pair (text, muted, buttons, links).", inputSchema: { type: "object", properties: {} } }] },
    main: read("contrast.js") },
  { wren: 1, id: "wren.text-tools", name: "Text Tools", version: "1.0.0", author, homepage, color: "#5E5CE6",
    description: "Change case, add smart quotes and ellipses, fill placeholder text and count words on every page.",
    icon: icon('<path d="M4 7V5h16v2"/><path d="M9 19h6"/><path d="M12 5v14"/>'),
    permissions: ["read", "edit"],
    contributes: { panels: [{ id: "main", title: "Text tools" }],
      commands: [{ id: "upper", title: "Make the selected text UPPERCASE" }, { id: "lower", title: "Make the selected text lowercase" }, { id: "title", title: "Selected text to Title Case" }, { id: "sentence", title: "Selected text to Sentence case" }, { id: "tidy", title: "Smart quotes + ellipses in the selection" }, { id: "lorem", title: "Fill the selection with placeholder text" }],
      tools: [{ name: "word_count", title: "Word count", description: "Words on each page and in total.", inputSchema: { type: "object", properties: {} } }] },
    main: read("text.js") },
  { wren: 1, id: "wren.project-report", name: "Project Report", version: "1.0.0", author, homepage, color: "#34C759",
    description: "Finds images without alt text and exports a Markdown report with your pages, data and content as JSON.",
    icon: icon('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>'),
    permissions: ["read", "export"],
    contributes: { panels: [{ id: "main", title: "Report" }], exporters: [{ id: "report", title: "Project report (Markdown + JSON)", description: "REPORT.md, content.json and routes.json" }], commands: [{ id: "export", title: "How to export the report" }],
      tools: [{ name: "missing_alt_text", title: "Images missing alt text", description: "Every image layer without alt text, with its id and page.", inputSchema: { type: "object", properties: {} } }] },
    main: read("report.js") },
  { wren: 1, id: "wren.avatars", name: "Avatars", version: "1.0.0", author, homepage, color: "#FF9F0A",
    description: "Illustrated placeholder avatars from DiceBear, put straight into image layers. Check the style's license on dicebear.com before you publish.",
    icon: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    permissions: ["read", "edit", "network:api.dicebear.com"],
    contributes: { panels: [{ id: "main", title: "Avatars" }], commands: [{ id: "fill", title: "Put avatars in the selected images" }] },
    main: read("avatars.js") },
  { wren: 1, id: "wren.block-pack", name: "Block Pack", version: "1.0.0", author, homepage, color: "#0A84FF",
    description: "Countdown, star rating, progress ring and typewriter text. Placed blocks are copied into your project, so the export never needs the plugin.",
    icon: icon('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    permissions: [],
    contributes: { blocks: [
      { id: "countdown", name: "Countdown", description: "Days, hours, minutes and seconds to a date.", source: read("Countdown.jsx"),
        props: [{ key: "to", label: "Date + time", type: "string", default: "2027-01-01T00:00" }, { key: "label", label: "Label", type: "string", default: "Launching in" }, { key: "done", label: "When it's over", type: "string", default: "We're live!" }, { key: "color", label: "Color", type: "color", default: "#0A84FF" }] },
      { id: "star-rating", name: "Star Rating", description: "Stars with halves, for reviews and products.", source: read("StarRating.jsx"),
        props: [{ key: "value", label: "Rating", type: "number", default: 4.5 }, { key: "max", label: "Stars", type: "number", default: 5 }, { key: "size", label: "Size", type: "number", default: 22 }, { key: "color", label: "Color", type: "color", default: "#FF9F0A" }, { key: "showNumber", label: "Show the number", type: "boolean", default: true }] },
      { id: "progress-ring", name: "Progress Ring", description: "A circular percentage.", source: read("ProgressRing.jsx"),
        props: [{ key: "value", label: "Percent", type: "number", default: 72 }, { key: "size", label: "Size", type: "number", default: 120 }, { key: "thickness", label: "Thickness", type: "number", default: 12 }, { key: "color", label: "Color", type: "color", default: "#30D158" }, { key: "label", label: "Label", type: "string", default: "Complete" }] },
      { id: "typewriter", name: "Typewriter Text", description: "Types and deletes a list of words.", source: read("Typewriter.jsx"),
        props: [{ key: "prefix", label: "Before", type: "string", default: "Build" }, { key: "words", label: "Words (comma separated)", type: "string", default: "websites, apps, stores" }, { key: "speed", label: "Speed (ms per letter)", type: "number", default: 70 }, { key: "color", label: "Color", type: "color", default: "#5E5CE6" }] },
    ] } },
];
const out = `// Generated by scripts/gen-plugins.mjs from plugins/gallery/*. Don't edit by hand.
import type { PluginManifest } from "../../../../packages/core/src/index.ts";

export const GALLERY: PluginManifest[] = ${JSON.stringify(plugins, null, 2)};
`;
writeFileSync(new URL("../apps/studio/src/plugins/gallery.gen.ts", import.meta.url), out);
console.log(`gallery.gen.ts: ${plugins.length} plugins`);
