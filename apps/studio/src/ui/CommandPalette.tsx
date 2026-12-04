import { openAgent } from "../agent/agent.ts";
import { openLive } from "../live/LiveSheet.tsx";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search, CornerDownLeft, FileText, Pencil, FolderCog, Eye, LayoutGrid, Palette, Component, Puzzle, Sparkles, Settings2, Plus, Command } from "lucide-react";
import { coreRegistry, findNode } from "../../../../packages/core/src/index.ts";
import { BlockIcon } from "./icons.tsx";
import { useStudio } from "../state.ts";
import { board } from "../canvas/board-bridge.ts";
import { THEME_PRESETS } from "../themes.ts";
import { EXPORTABLE, exportFramework, exportHtml, exportMarkdown, exportProject } from "../export.ts";
import { pluginCommands } from "../plugins/plugins.ts";

interface Cmd { id: string; label: string; group: string; hint?: string; icon?: JSX.Element; run: () => void }

/** Commands without their own icon show their group's (no empty boxes). */
const GROUP_ICON: Record<string, typeof Command> = { Pages: FileText, Edit: Pencil, Project: FolderCog, View: Eye, Workspace: LayoutGrid, Theme: Palette, Components: Component, Plugins: Puzzle, AI: Sparkles, Studio: Settings2, Insert: Plus };

export function CommandPalette() {
  const open = useStudio((s) => s.palette);
  const project = useStudio((s) => s.project);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const st = useStudio.getState();
  useEffect(() => { if (open) { setQ(typeof open === "string" ? open : ""); setI(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);

  const cmds = useMemo<Cmd[]>(() => {
    if (!project) return [];
    const sel = st.selectedId;
    const list: Cmd[] = [
      ...coreRegistry.all().filter((d) => !d.hidden).map((d) => ({ id: `add-${d.type}`, label: `Add ${d.label}`, group: "Insert", hint: d.group, icon: <BlockIcon type={d.type} size={11} />, run: () => { st.setWorkspace("design"); st.addBlock(d.type); } })),
      ...project.pages.map((p) => ({ id: `page-${p.id}`, label: `Go to page: ${p.name}`, group: "Pages", hint: p.route, run: () => { st.setWorkspace("design"); st.setPage(p.id); } })),
      ...(project.components ?? []).flatMap((c) => [
        { id: `cmp-edit-${c.id}`, label: `Edit component: ${c.name}`, group: "Components", run: () => st.editComponent(c.id) },
        { id: `cmp-add-${c.id}`, label: `Insert component: ${c.name}`, group: "Components", run: () => { st.setWorkspace("design"); st.addBlock(`component.instance:${c.id}`); } },
      ]),
      ...project.data.collections.filter((c) => !project.pages.some((p) => p.collection === c.id)).map((c) => ({ id: `cms-${c.id}`, label: `New CMS page for ${c.name}`, group: "Pages", run: () => { st.setWorkspace("design"); st.newCmsPage(c.id); } })),
      { id: "ws-design", label: "Open Design", group: "Workspace", run: () => st.setWorkspace("design") },
      { id: "ws-data", label: "Open Data (collections + variables)", group: "Workspace", run: () => st.setWorkspace("data") },
      { id: "ws-logic", label: "Open Logic (actions)", group: "Workspace", run: () => st.setWorkspace("logic") },
      { id: "preview", label: "Toggle preview", group: "View", hint: "P", run: () => st.setMode(st.mode === "edit" ? "preview" : "edit") },
      { id: "live-phone", label: "Preview on your phone (QR code, live edits)", group: "View", run: () => openLive() },
      { id: "zin", label: "Zoom in", group: "View", hint: "Ctrl +", run: () => st.zoomBy(1.25) },
      { id: "zout", label: "Zoom out", group: "View", hint: "Ctrl −", run: () => st.zoomBy(0.8) },
      { id: "zfit", label: "Zoom to fit", group: "View", hint: "⇧1", run: () => st.setZoom(0) },
      { id: "z100", label: "Zoom to 100%", group: "View", hint: "Ctrl 0", run: () => st.setZoom(1) },
      { id: "dev-all", label: "Show all breakpoints side by side", group: "View", run: () => st.setAllDevices(!st.allDevices) },
      { id: "board", label: st.board ? "Leave the board (one canvas)" : "Board: every page and breakpoint on one infinite canvas", group: "View", hint: "⇧B", run: () => { st.setWorkspace("design"); st.setBoard(!st.board); } },
      ...(st.board ? [
        { id: "board-fit", label: "Board: fit everything", group: "View", hint: "⇧1", run: () => setTimeout(() => board.fit(), 0) },
        { id: "board-focus", label: "Board: focus the frame you're editing", group: "View", hint: "⇧2", run: () => setTimeout(() => board.focus(), 0) },
      ] : []),
      { id: "find", label: "Find and replace text", group: "Edit", hint: "Ctrl+Shift+F", run: () => st.setFindOpen(true) },
      { id: "paste-html", label: "Paste HTML or SVG as layers", group: "Edit", run: () => { st.setWorkspace("design"); st.setSheet("html"); } },
      { id: "react-layers-ai", label: "React → layers (AI): paste React, get real layers", group: "Edit", run: () => { st.setWorkspace("design"); st.setSheet("aipaste"); } },
      ...(project.importReport ? [{ id: "import-report", label: "Show the import report", group: "Project", run: () => st.setSheet("import") }, ...(project.importReport.kind === "react" ? [{ id: "import-verify", label: "Check the import against the original", group: "Project", run: () => st.setSheet("verify") }] : [])] : []),
      { id: "git-push", label: project.git?.repo ? `Push to GitHub (${project.git.owner}/${project.git.repo})` : "Git sync: keep this project in GitHub", group: "Project", run: () => { if (!project.git?.repo) { st.setSettingsTab("git"); st.setSheet("settings"); return; } void import("../panels/GitSettings.tsx").then((m) => m.pushNow()).then((m) => st.flash(m)).catch((e) => st.flash((e as Error).message)); } },
      ...(project.git?.repo ? [{ id: "git-pull", label: `Pull from GitHub (${project.git.owner}/${project.git.repo})`, group: "Project", run: () => { void import("../panels/GitSettings.tsx").then((m) => m.pullNow()).then((m) => st.flash(m)).catch((e) => st.flash((e as Error).message)); } }] : []),
      { id: "agent", label: "JXCode Agent", group: "AI", hint: "Ctrl+J", run: () => { st.setWorkspace("design"); openAgent(true); } },
      { id: "code-view", label: useStudio.getState().codeView ? "Hide the code view" : "Show the code view (the exported code next to the canvas)", group: "View", hint: "Shift+C", run: () => { st.setWorkspace("design"); st.setCodeView(!useStudio.getState().codeView); } },
      { id: "code-components", label: "Code components (write React)", group: "Edit", run: () => { st.setWorkspace("design"); st.setSheet("code"); } },
      { id: "ws-integrations", label: "Open Integrations (APIs, OAuth, webhooks)", group: "Workspace", run: () => st.setWorkspace("integrations") },
      { id: "ws-agents", label: "Open Agents (MCP: Claude, Cursor, VS Code)", group: "Workspace", run: () => st.setWorkspace("agents") },
      { id: "ws-plugins", label: "Open Plugins (get, manage + make plugins)", group: "Workspace", run: () => st.setWorkspace("plugins") },
      ...pluginCommands().map((c) => ({ ...c, group: "Plugins" })),
      { id: "dev-desktop", label: "Device: Desktop", group: "View", run: () => st.setDevice("desktop") },
      { id: "dev-tablet", label: "Device: Tablet", group: "View", run: () => st.setDevice("tablet") },
      { id: "dev-phone", label: "Device: Phone", group: "View", run: () => st.setDevice("phone") },
      ...THEME_PRESETS.map((t) => ({ id: `theme-${t.id}`, label: `Theme: ${t.name}`, group: "Theme", run: () => st.updateProject({ theme: { ...t, typography: project.theme.typography, radius: project.theme.radius } }) })),
      { id: "undo", label: "Undo", group: "Edit", hint: "Ctrl+Z", run: st.undo },
      { id: "redo", label: "Redo", group: "Edit", hint: "Ctrl+Shift+Z", run: st.redo },
      { id: "paste", label: "Paste", group: "Edit", hint: "Ctrl+V", run: st.paste },
      ...(sel ? [
        { id: "dup", label: "Duplicate selection", group: "Edit", hint: "Ctrl+D", run: () => st.duplicate(sel) },
        { id: "wrap", label: "Wrap selection in stack", group: "Edit", hint: "Ctrl+G", run: () => st.wrap(sel) },
        { id: "mkcmp", label: "Create component from selection", group: "Edit", hint: "Ctrl+Alt+K", run: () => st.makeComponent(sel) },
        { id: "selall", label: "Select all siblings", group: "Edit", hint: "Ctrl+A", run: st.selectSiblings },
        { id: "cstyle", label: "Copy style", group: "Edit", hint: "Ctrl+Alt+C", run: () => st.copyStyle(sel) },
        { id: "pstyle", label: "Paste style", group: "Edit", hint: "Ctrl+Alt+V", run: () => st.pasteStyleTo([sel]) },
        { id: "lock", label: "Lock / unlock selection", group: "Edit", hint: "Ctrl+Shift+L", run: () => st.lock([sel], !findNode(project, sel)?.node.locked) },
        { id: "hide", label: "Hide/show selection on this device", group: "Edit", hint: "H", run: () => st.toggleHidden(sel) },
        { id: "del", label: "Delete selection", group: "Edit", hint: "⌫", run: () => st.remove(sel) },
      ] : []),
      { id: "settings", label: "Project settings", group: "Project", run: () => st.setSheet("settings") },
      { id: "issues", label: "Show issues", group: "Project", run: () => st.setSheet("issues") },
      { id: "export", label: EXPORTABLE[project.targets.language]?.palette ?? "Export React code (.zip)", group: "Project", run: () => exportProject(project) },
      ...(project.targets.language !== "html" ? [{ id: "export-html", label: "Export as plain HTML / CSS site (.zip)", group: "Project", run: () => exportHtml(project) }] : []),
      ...(project.targets.language !== "markdown" ? [{ id: "export-markdown", label: "Export as Markdown pages (.zip)", group: "Project", run: () => exportMarkdown(project) }] : []),
      ...(["typescript", "javascript", "html"].includes(project.targets.language) ? (["vue", "svelte", "angular"] as const).map((fw) => ({ id: `export-${fw}`, label: `Export as ${fw === "vue" ? "Vue" : fw === "svelte" ? "Svelte" : "Angular"} project (.zip)`, group: "Project", run: () => exportFramework(project, fw) })) : []),
      { id: "dark", label: "Toggle dark studio", group: "Studio", run: () => st.setAppearance(document.documentElement.dataset.theme === "dark" ? "light" : "dark") },
      { id: "home", label: "Back to all projects", group: "Studio", run: st.goHome },
    ];
    return list;
  }, [project, open]); // eslint-disable-line

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return cmds.filter((c) => c.group !== "Insert" || ["block.hero", "block.navbar", "layout.section", "element.text", "element.button"].includes(c.id.slice(4))).slice(0, 40);
    const words = t.split(/\s+/);
    return cmds
      .map((c) => { const hay = `${c.label} ${c.group} ${c.hint ?? ""}`.toLowerCase(); const ok = words.every((w) => hay.includes(w)); return ok ? { c, score: hay.indexOf(words[0]!) } : null; })
      .filter(Boolean).sort((a, b) => a!.score - b!.score).map((x) => x!.c).slice(0, 60);
  }, [q, cmds]);

  // Ignore clicks that land on the palette while it animates closed.
  const run = (c?: Cmd) => { if (!c || !useStudio.getState().palette) return; st.setPalette(false); setTimeout(c.run, 10); };
  const onKey = (e: RKeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, results.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); run(results[i]); }
    if (e.key === "Escape") st.setPalette(false);
  };
  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => st.setPalette(false)} />
          <motion.div className="palette" role="dialog" aria-label="Command palette" initial={{ opacity: 0, y: -12, scale: 0.98, x: "-50%" }} animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }} exit={{ opacity: 0, y: -8, x: "-50%" }} transition={{ type: "spring", stiffness: 520, damping: 38 }}>
            <label className="palette__search"><Search size={18} strokeWidth={2.4} /><input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} onKeyDown={onKey} placeholder="Search blocks, pages, actions…" aria-label="Search commands" /><kbd>esc</kbd></label>
            <div className="palette__list" role="listbox">
              {results.map((c, k) => {
                const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
                return (
                  <div key={c.id}>
                    {head && <div className="palette__group">{head}</div>}
                    <button type="button" role="option" aria-selected={k === i} className={`palette__item${k === i ? " is-on" : ""}`} onMouseEnter={() => setI(k)} onClick={() => run(c)}>
                      {c.icon ?? (() => { const G = GROUP_ICON[c.group] ?? Command; return <span className="palette__glyph"><G size={14} strokeWidth={2.4} /></span>; })()}<span className="palette__label">{c.label}</span>{c.hint && <span className="palette__hint">{c.hint}</span>}{k === i && <CornerDownLeft size={14} strokeWidth={2.4} className="palette__enter" />}
                    </button>
                  </div>
                );
              })}
              {!results.length && <p className="empty-note">No commands match "{q}".</p>}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
