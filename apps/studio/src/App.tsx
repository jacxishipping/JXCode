import { useEffect, useMemo, useState } from "react";
import { LanguagePicker, TranslateBar, TranslationsPanel } from "./panels/V08bLanguages.tsx";
import { MotionSheet } from "./panels/V09aMotion.tsx";
import { CodePane } from "./panels/CodePane.tsx";
import { GitAutoPush } from "./panels/GitSettings.tsx";
import { ImportReportSheet, ImportSheet, VerifySheet } from "./panels/ImportSheet.tsx";
import { JXCodeMark } from "./ui/brand.tsx";
import { AccountChip, CloudProjects, SharedProjects } from "./account/AccountChip.tsx";
import { SignInSheet } from "./account/SignInSheet.tsx";
import { signInToJxcode, useSignIn } from "./account/cloud.ts";
import { ShareSheet } from "./account/ShareSheet.tsx";
import { PeerStack } from "./account/Peers.tsx";
import { CommentsSheet, openComments, openThreads } from "./panels/Comments.tsx";
import { BranchPill, BranchesSheet } from "./panels/Branches.tsx";
import { AiPasteSheetBody } from "./panels/AiPaste.tsx";
import { sharedInfo } from "./account/cloud.ts";
import { viewOnly } from "./state.ts";
import { Onboarding, ProfilePage } from "./account/Profile.tsx";
import { McpAskDialog } from "./panels/McpAskDialog.tsx";
import { useAccount } from "./account/cloud.ts";
import { BRAND } from "../../../packages/core/src/brand.ts";
import { BreakpointsManager, DeviceIcon, deviceName, orderedDevices } from "./panels/V08bStyle.tsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft, Undo2, Redo2, Monitor, Tablet, Smartphone, Play, PencilRuler, Settings2, Download, Plus, Layers3, FileStack, Palette,
  SlidersHorizontal, CircleAlert, ChevronDown, Trash2, Moon, Sun, ArrowUp, ArrowDown, Copy, X, LayoutTemplate,
  Database, Workflow, Brush, Ellipsis, ChevronRight, Command, Columns3, UsersRound, ImagePlus, WandSparkles, InfinityIcon, ShoppingBag, CodeXml } from "lucide-react";
import { LANGUAGES, coreRegistry, findNode, validateProject, type LanguageId } from "../../../packages/core/src/index.ts";
import { Canvas } from "./canvas/Canvas.tsx";
import { Board } from "./canvas/Board.tsx";
import { HtmlImportSheet } from "./panels/V09bParity.tsx";
import { CodeSheet } from "./panels/V09bCode.tsx";
import { Library } from "./panels/Library.tsx";
import { Layers } from "./panels/Layers.tsx";
import { Pages } from "./panels/Pages.tsx";
import { Inspector } from "./panels/Inspector.tsx";
import { ThemePanel } from "./panels/ThemePanel.tsx";
import { Settings } from "./panels/Settings.tsx";
import { AssetsPanel } from "./panels/Assets.tsx";
import { PageSettings } from "./panels/PageSettings.tsx";
import { useFontLinks } from "./panels/FontPicker.tsx";
import { useAssetLoader, useCustomFontCss } from "./assets.ts";
import { googleFontUrls } from "../../../packages/core/src/index.ts";
import { Issues } from "./panels/Issues.tsx";
import { DataPage } from "./panels/DataPage.tsx";
import { LogicPage } from "./panels/LogicPage.tsx";
import { UsersPage } from "./panels/UsersPage.tsx";
import { IntegrationsPage } from "./panels/IntegrationsPage.tsx";
import { StorePage } from "./panels/StorePage.tsx";
import { AgentsPage } from "./panels/AgentsPage.tsx";
import { AnalyticsPage } from "./panels/AnalyticsPage.tsx";
import { useAgents } from "./agents/agents.ts";
import { Bot, Plug, BarChart3, Puzzle } from "lucide-react";
import { PluginsPage } from "./panels/PluginsPage.tsx";
import { PublishSheet, openPublish } from "./publish/PublishSheet.tsx";
import { LiveSheet, openLive } from "./live/LiveSheet.tsx";
import { useLive } from "./live/live.ts";
import { QrCode, Sparkles } from "lucide-react";
import { AgentPane } from "./panels/AgentPane.tsx";
import { openAgent, toggleAgent, useAgent } from "./agent/agent.ts";
import { Rocket, Heart, Users, MessageSquare } from "lucide-react";
import { useFit } from "./ui/fit.ts";
import { isMultilingual } from "../../../packages/core/src/v08b.ts";
import { MoreMenu, type MoreItem } from "./ui/MoreMenu.tsx";
/** Wren is free: the projects page links to Dhyanam's GitHub Sponsors page. */
const SPONSOR_URL = "https://github.com/sponsors/dhyanamgit";
import { usePlugins } from "./plugins/plugins.ts";
import { Button, IconButton, Modal, Segmented, Select, Sheet, TextInput } from "./ui/kit.tsx";
import { BlockIcon } from "./ui/icons.tsx";
import { currentPage, loadProjects, useStudio, type Device, type Workspace } from "./state.ts";
import { TEMPLATES } from "./templates.ts";
import { LiveThumb } from "./panels/SectionThumb.tsx";

const TEMPLATE_CATS = ["All", ...new Set(TEMPLATES.map((t) => t.category).filter(Boolean) as string[])];
import { EXPORTABLE, canExport, exportProject } from "./export.ts";
import { handleShortcut } from "./shortcuts.ts";
import { ProjectSaveWarning, RecoveryProjects } from "./ui/ProjectRecovery.tsx";
import { ContextMenu } from "./ui/ContextMenu.tsx";
import { AuthBar, CmsBar, ComponentBar, ZoomPill } from "./panels/StageBars.tsx";
import { FindReplace } from "./ui/FindReplace.tsx";
import { CommandPalette } from "./ui/CommandPalette.tsx";
import { AgentAsk } from "./agents/AgentAsk.tsx";

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); }, [q]);
  return m;
}

/** Is the studio dark right now? Read from state (not the DOM, which only updates after render). */
function useIsDark() {
  const appearance = useStudio((s) => s.appearance);
  const sysDark = useMedia("(prefers-color-scheme: dark)");
  return appearance === "dark" || (appearance === "system" && sysDark);
}

function useAppearance() {
  const dark = useIsDark();
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#15181D" : "#F5F6F8");
  }, [dark]);
  return dark;
}

function usePluginCount() { return usePlugins((s) => s.installed.filter((x) => x.enabled).length); }

export default function App() {
  useAppearance();
  const screen = useStudio((s) => s.screen);
  const toast = useStudio((s) => s.toast);
  const acct = useAccount((s) => s.user);
  const view = useAccount((s) => s.view);
  useEffect(() => { const on = (e: KeyboardEvent) => handleShortcut(e); window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, []);
  // v2.8a: an invite link (?invite=…) opens sign-up straight away.
  useEffect(() => { if (!useAccount.getState().user && useSignIn.getState().invite) void signInToJxcode("signup"); }, []);
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {screen === "home" && view === "profile" && acct
          ? <motion.div key="profile" className="screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><ProfilePage /></motion.div>
          : screen === "home"
          ? <motion.div key="home" className="screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Home /></motion.div>
          : <motion.div key="editor" className="screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Editor /></motion.div>}
      </AnimatePresence>
      {acct && acct.onboarded === false && <Onboarding />}
      <ProjectSaveWarning />
      <McpAskDialog />
      <SignInSheet />
      <AnimatePresence>
        {toast && <motion.div className="hud" role="status" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>{toast}</motion.div>}
      </AnimatePresence>
    </>
  );
}

// ---------------------------------------------------------------- Home

function timeAgo(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function Home() {
  const projects = useStudio((s) => s.projects);
  // v2.5d the count is what's listed: branches show inside their project, and a branch whose project is gone shows on its own.
  const shown = projects.filter((sp) => !sp.project.branch || !projects.some((m) => m.id === sp.project.branch!.of));
  const appearance = useStudio((s) => s.appearance);
  const { open, deleteProject, setAppearance } = useStudio.getState();
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [cat, setCat] = useState("All");
  const dark = useIsDark();
  return (
    <div className="home">
      <header className="home__bar">
        <div className="home__brand"><JXCodeMark size={32} /><span>{BRAND.name}</span></div>
        <div className="home__bar-actions">
          <IconButton title={dark ? "Light mode" : "Dark mode"} onClick={() => setAppearance(dark ? "light" : "dark")}>{dark ? <Sun size={18} strokeWidth={2.2} /> : <Moon size={18} strokeWidth={2.2} />}</IconButton>
          <Button kind="plain" size="md" className="home__support" icon={<Heart size={16} />} title="Support the original open-source authors" onClick={() => window.open(SPONSOR_URL, "_blank", "noopener")}><span className="home__donate-label">Support</span></Button>
          <Button kind="gray" size="md" icon={<CodeXml size={17} strokeWidth={2.6} />} title="Import React code: paste, a zip or a GitHub repo" aria-label="Import" onClick={() => setImporting(true)}><span className="home__donate-label">Import</span></Button>
          <Button kind="filled" size="md" icon={<Plus size={16} />} onClick={() => setCreating(true)}>New project</Button>
          <AccountChip />
        </div>
      </header>
      <main className="home__main">
        <h1 className="large-title">Projects</h1>
        <p className="home__sub">Your workspace for websites and apps. Design visually, then export the code.</p>

        <h2 className="section-title">Start from a template <span className="count">{TEMPLATES.length}</span></h2>
        {TEMPLATE_CATS.length > 1 && <div className="cat-chips cat-chips--home" role="tablist" aria-label="Template categories">
          {TEMPLATE_CATS.map((c) => <button key={c} type="button" role="tab" aria-selected={cat === c} className={`cat-chip${cat === c ? " is-on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
        </div>}
        <div className="templates">
          {TEMPLATES.filter((t) => cat === "All" || t.id === "blank" || t.category === cat).map((t) => (
            <button key={t.id} type="button" className={`tpl tpl--${t.id}`}
              onClick={() => open(t.build(t.id === "blank" ? "Untitled project" : t.name, "typescript"))}>
              {t.id === "blank"
                ? <span className="tpl__blank" aria-hidden>
                    <span className="tpl-wire"><i /><i /><i /></span>
                    <span className="tpl-blank-mark"><Plus size={12} strokeWidth={2.6} />Start here</span>
                  </span>
                : <LiveThumb cacheKey={`tpl:${t.id}`} height={176} make={() => { const p = t.build(t.name, "typescript"); return { node: p.pages[0]!.root, project: p }; }} />}
              <span className="tpl__meta">
                <span className="tpl__name">{t.name}</span>
                <span className="tpl__tag">{t.tagline}</span>
              </span>
            </button>
          ))}
        </div>

        <RecoveryProjects />
        <h2 className="section-title">Recent {shown.length > 0 && <span className="count">{shown.length}</span>}</h2>
        {shown.length === 0 ? (
          <div className="home-empty"><LayoutTemplate size={24} /><div><strong>A place for your next idea</strong><p>Start with a template or create a blank project. Your work saves on this device.</p></div></div>
        ) : (
          <div className="projects">
            {shown.map((sp) => {
              return (
                <div key={sp.id} className="proj">
                  <button type="button" className="proj__open" onClick={() => open(sp.project)}>
                    <span className="proj__art"><LiveThumb cacheKey={`project:${sp.id}:${sp.updated}`} height={176} make={() => ({ node: sp.project.pages[0]!.root, project: sp.project })} /></span>
                    <span className="proj__meta">
                      <span className="proj__name">{sp.name}</span>
                      <span className="proj__info">{sp.project.pages.length} page{sp.project.pages.length === 1 ? "" : "s"} · {LANGUAGES[sp.project.targets.language].label} · {timeAgo(sp.updated)}</span>
                    </span>
                  </button>
                  {confirm === sp.id
                    ? <button type="button" className="proj__confirm" onClick={() => { deleteProject(sp.id); setConfirm(null); }}>Delete?</button>
                    : <button type="button" className="proj__del" aria-label={`Delete ${sp.name}`} onClick={() => setConfirm(sp.id)}><Trash2 size={14} strokeWidth={2.4} /></button>}
                </div>
              );
            })}
          </div>
        )}
        <SharedProjects />
        <CloudProjects />
      </main>
      <footer className="home__foot">
        <a href="https://github.com/dhyanamgit/wren" target="_blank" rel="noopener" data-upstream>{BRAND.credit}</a>
        <span>{BRAND.modified}</span>
        {/^https?:$/.test(location.protocol) && <><a href="/source.tar.gz" data-source>Source code</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></>}
        <a href="https://linux.do" target="_blank" rel="noopener" data-linuxdo>LINUX DO</a>
      </footer>
      <NewProject open={creating} onClose={() => setCreating(false)} />
      <ImportSheet open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}

function NewProject({ open: isOpen, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [tpl, setTpl] = useState("blank");
  const [lang, setLang] = useState<LanguageId>("typescript");
  const openProject = useStudio((s) => s.open);
  const wide = useMedia("(min-width: 760px)");
  const body = (
    <div className="new-proj">
      <label className="field-ui"><span>Name</span><TextInput ariaLabel="Project name" value={name} onChange={setName} placeholder="Project name" /></label>
      <div className="field-ui"><span>Template</span>
        <div className="tpl-pick">{TEMPLATES.map((t) => (
          <button key={t.id} type="button" aria-pressed={tpl === t.id} className={`tpl-pick__opt${tpl === t.id ? " is-on" : ""}`} onClick={() => setTpl(t.id)}>{t.id === "blank" ? <Plus size={20} /> : <LayoutTemplate size={20} />}{t.name}</button>
        ))}</div>
      </div>
      <label className="field-ui"><span>Language</span>
        <Select ariaLabel="Language" value={lang} onChange={(v) => setLang(v as LanguageId)} options={Object.values(LANGUAGES).map((l) => ({ value: l.id, label: `${l.label}${l.id === "typescript" ? " (default)" : ""}${l.mobile.length ? "  ·  mobile" : ""}` }))} />
      </label>
      <p className="note">{LANGUAGES[lang].mobile.length ? `${LANGUAGES[lang].label} builds native ${LANGUAGES[lang].mobile.map((m) => (m === "ios" ? "iOS" : "Android")).join(" + ")} apps.` : "Mobile stays locked for this language until you convert to React Native (anytime)."}</p>
      <Button kind="filled" size="lg" wide onClick={() => { const t = TEMPLATES.find((x) => x.id === tpl)!; openProject(t.build(name.trim() || (tpl === "blank" ? "Untitled project" : t.name), lang)); onClose(); setName(""); }}>Create project</Button>
    </div>
  );
  return wide ? <Modal open={isOpen} onClose={onClose} title="New project">{body}</Modal> : <Sheet open={isOpen} onClose={onClose} title="New project">{body}</Sheet>;
}

// ---------------------------------------------------------------- Editor

const DEVICE_OPTS: { value: Device | "all"; label: JSX.Element; title: string }[] = [
  { value: "desktop", label: <Monitor size={16} strokeWidth={2.3} />, title: "Desktop" },
  { value: "tablet", label: <Tablet size={16} strokeWidth={2.3} />, title: "Tablet" },
  { value: "phone", label: <Smartphone size={16} strokeWidth={2.3} />, title: "Phone" },
  { value: "all", label: <Columns3 size={16} strokeWidth={2.3} />, title: "All breakpoints side by side" },
];

function Editor() {
  const project = useStudio((s) => s.project)!;
  const page = useStudio((s) => currentPage(s))!;
  const device = useStudio((s) => s.device);
  const mode = useStudio((s) => s.mode);
  const sheet = useStudio((s) => s.sheet);
  const leftTab = useStudio((s) => s.leftTab);
  const rightTab = useStudio((s) => s.rightTab);
  const openProject = useStudio((s) => s.project);
  useAssetLoader(openProject);
  // The studio itself shows the project's fonts too (theme previews, font picker).
  const studioFonts = useMemo(() => (openProject ? googleFontUrls(openProject) : []), [openProject?.theme.typography, openProject?.fonts]); // eslint-disable-line
  useFontLinks(studioFonts, useCustomFontCss(openProject), typeof document === "undefined" ? null : document);
  const selectedId = useStudio((s) => s.selectedId);
  const canUndo = useStudio((s) => s.past.length > 0);
  const agentOpen = useAgent((s) => s.open);
  const canRedo = useStudio((s) => s.future.length > 0);
  const workspace = useStudio((s) => s.workspace);
  const agentStatus = useAgents((s) => s.status);
  const agentConns = useAgents((s) => s.conns.length);
  const allDevices = useStudio((s) => s.allDevices);
  const board = useStudio((s) => s.board);
  const codeView = useStudio((s) => s.codeView);
  const [codeW, setCodeWRaw] = useState(() => { try { return Number(localStorage.getItem("nb.codeW")) || 560; } catch { return 560; } });
  const setCodeW = (w: number) => { setCodeWRaw(w); try { localStorage.setItem("nb.codeW", String(Math.round(w))); } catch { /* */ } };
  const st = useStudio.getState();
  const compact = useMedia("(max-width: 759px)");
  const medium = useMedia("(max-width: 1179px)");
  const issues = useMemo(() => validateProject(project), [project]);
  const errorCount = issues.filter((i) => i.level === "error").length;
  const signedIn = !!useAccount((s) => s.user);
  const liveOn = useLive((l) => l.status === "on");
  // Polish: the top bar folds itself to fit (see ui/fit.ts), power tools first, navigation last. Levels:
  // 1 shorter title, 2 workspace icons only, 3 board/code/breakpoints → More, 4 palette/motion/phone preview → More,
  // 5 language → More, 6 workspaces → a menu, 7 publish/settings → More, 8 issues/comments → More, 9 no title,
  // 10 icon-only Edit/Preview.
  const fit = useFit(10, [workspace, mode, project.name, project.branch?.name, signedIn, compact]);
  const lv = compact ? 0 : fit.level;
  /** Polish B: phones keep Agent, Undo, Redo + Edit/Preview in the bar; everything else goes into More. */
  const rv = compact ? 8 : lv;
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { if (medium && !compact && selectedId) setDrawer(true); }, [selectedId, medium, compact]);
  useEffect(() => { if (compact && device !== "phone") st.setDevice("phone"); }, [compact]); // eslint-disable-line

  const pageSelect = (
    <span className="page-pill">
      <select aria-label="Page" value={page.id} onChange={(e) => (e.target.value.startsWith("cmp:") ? st.editComponent(e.target.value.slice(4)) : st.setPage(e.target.value))}>
        <optgroup label="Pages">{project.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.collection ? " (CMS)" : ""}</option>)}</optgroup>
        {!!project.components?.length && <optgroup label="Components">{project.components.map((c) => <option key={c.id} value={`cmp:${c.id}`}>◆ {c.name}</option>)}</optgroup>}
      </select>
      <span className="page-pill__label">{page.id.startsWith("cmp:") ? `◆ ${page.name}` : page.name}</span>
      <ChevronDown size={14} strokeWidth={2.6} />
    </span>
  );
  const modeToggle = (
    <Segmented id="mode" size="sm" value={mode} onChange={st.setMode} options={[
      { value: "edit", label: <span className="mode-l"><PencilRuler size={14} strokeWidth={2.4} />{!compact && lv < 10 && <span className="mode-t">Edit</span>}</span>, title: "Edit (P)" },
      { value: "preview", label: <span className="mode-l"><Play size={14} strokeWidth={2.4} />{!compact && lv < 10 && <span className="mode-t">Preview</span>}</span>, title: "Preview (P)" },
    ]} />
  );
  const sel = selectedId ? findNode(project, selectedId) : undefined;
  const pluginCount = usePluginCount();
  const agentsLive = agentStatus === "live";
  const wsToggleFull = (
    <Segmented<Workspace> id="ws" size="sm" value={workspace} onChange={st.setWorkspace} options={[
      { value: "design", label: <span className="mode-l"><Brush size={14} strokeWidth={2.4} /><span className="mode-t">Design</span></span>, title: "Design" },
      { value: "data", label: <span className="mode-l"><Database size={14} strokeWidth={2.4} /><span className="mode-t">Data</span></span>, title: "Data" },
      { value: "logic", label: <span className="mode-l"><Workflow size={14} strokeWidth={2.4} /><span className="mode-t">Logic</span></span>, title: "Logic" },
      { value: "users", label: <span className="mode-l"><UsersRound size={14} strokeWidth={2.4} /><span className="mode-t">Users</span></span>, title: "Users" },
      { value: "store", label: <span className="mode-l"><ShoppingBag size={14} strokeWidth={2.4} /><span className="mode-t">Store</span></span>, title: "Store" },
      { value: "integrations", label: <span className="mode-l"><Plug size={14} strokeWidth={2.4} /><span className="mode-t">Integrations</span></span>, title: "Integrations" },
      { value: "analytics", label: <span className="mode-l"><BarChart3 size={14} strokeWidth={2.4} /><span className="mode-t">Analytics</span></span>, title: "Analytics + A/B tests" },
      { value: "agents", label: <span className="mode-l"><Bot size={14} strokeWidth={2.4} /><span className="mode-t">Agents</span>{agentsLive && <span className="agents-dot agents-dot--ws" aria-label="Sharing with agents" />}</span>, title: agentsLive ? "Agents: sharing is live" : "Agents (MCP): Claude, Cursor, VS Code" },
      { value: "plugins", label: <span className="mode-l"><Puzzle size={14} strokeWidth={2.4} /><span className="mode-t">Plugins</span></span>, title: "Plugins" },
    ]} />
  );
  const WS_NAMES: Record<string, string> = { design: "Design", data: "Data", logic: "Logic", users: "Users", store: "Store", integrations: "Integrations", analytics: "Analytics", agents: "Agents", plugins: "Plugins" };
  const WS_ICONS: Record<string, typeof Brush> = { design: Brush, data: Database, logic: Workflow, users: UsersRound, store: ShoppingBag, integrations: Plug, analytics: BarChart3, agents: Bot, plugins: Puzzle };
  // Nine workspaces as labels don't fit at laptop widths, and nine unlabeled icons are guesswork. Below the
  // labeled bar, collapse to one labeled menu that always shows where you are.
  const CurWsIcon = WS_ICONS[workspace] ?? Brush;
  const wsToggle = lv >= 2 ? (
    <span className="ws-pill" data-ws-menu>
      <select aria-label="Workspace" value={workspace} onChange={(e) => st.setWorkspace(e.target.value as Workspace)}>
        {Object.entries(WS_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <CurWsIcon size={14} strokeWidth={2.4} className="ws-pill__icon" />
      <span className="ws-pill__label">{WS_NAMES[workspace]}</span>
      <ChevronDown size={14} strokeWidth={2.6} />
    </span>
  ) : wsToggleFull;
  const inDesign = workspace === "design";
  /** The board is an editing surface: Preview and component editing use the single canvas. */
  const boardOn = board && !compact && mode === "edit" && !page.id.startsWith("cmp:");
  const codeOn = codeView && !compact;
  const leftPanel = leftTab === "add" ? <Library /> : leftTab === "layers" ? <Layers /> : leftTab === "assets" ? <AssetsPanel /> : <Pages />;
  const rightPanel = rightTab === "inspect" ? <Inspector /> : <ThemePanel />;

  const moreItems: MoreItem[] = [
    // Phones: Share lives here so the page picker keeps room in the top bar.
    // Smallest phones (320pt): Redo moves here (CSS hides the top bar one).
    ...(compact ? [{ key: "redo", label: "Redo", icon: <Redo2 size={16} strokeWidth={2.3} />, onClick: () => { if (canRedo) st.redo(); }, className: "more-redo" }] : []),
    ...(compact && signedIn ? [{ key: "share", label: "Share with people", icon: <Users size={16} strokeWidth={2.3} />, onClick: () => st.setSheet("share") }] : []),
    ...(inDesign && rv >= 3 ? [
      ...(compact ? [] : [{ key: "board", label: board ? "Leave the board" : "Board", hint: "Shift+B", icon: <InfinityIcon size={16} strokeWidth={2.3} />, pressed: board, onClick: () => st.setBoard(!board) }]),
      { key: "code", label: codeView ? "Hide the code" : "Code view", hint: "Shift+C", icon: <CodeXml size={16} strokeWidth={2.3} />, pressed: codeView, onClick: () => st.setCodeView(!codeView) },
      { key: "bp", label: "Breakpoints", icon: <Plus size={16} strokeWidth={2.3} />, onClick: () => st.setSheet("breakpoints") },
    ] : []),
    ...(rv >= 4 ? [
      { key: "cmd", label: "Command palette", hint: "Ctrl+K", icon: <Command size={16} strokeWidth={2.3} />, onClick: () => st.setPalette(true) },
      { key: "motion", label: "Motion", icon: <WandSparkles size={16} strokeWidth={2.3} />, onClick: () => st.openMotion() },
      { key: "live", label: liveOn ? "Phone preview (live)" : "Preview on your phone", icon: <QrCode size={16} strokeWidth={2.3} />, pressed: liveOn, onClick: openLive },
    ] : []),
    ...(rv >= 7 ? [
      { key: "settings", label: "Project settings", icon: <Settings2 size={16} strokeWidth={2.3} />, onClick: () => st.setSheet("settings") },
      { key: "publish", label: "Publish", icon: <Rocket size={16} strokeWidth={2.3} />, onClick: openPublish },
    ] : []),
    ...(rv >= 8 ? [
      { key: "issues", label: errorCount ? `${errorCount} issue${errorCount === 1 ? "" : "s"}` : "No issues", icon: <CircleAlert size={16} strokeWidth={2.3} />, badge: errorCount, onClick: () => st.setSheet("issues") },
      { key: "comments", label: "Comments", icon: <MessageSquare size={16} strokeWidth={2.3} />, badge: openThreads(project).length, onClick: () => openComments(null) },
    ] : []),
  ];
  return (
    <div className={`editor${compact ? " editor--compact" : medium ? " editor--medium" : ""}${inDesign ? "" : " editor--ws"}`}>
      <header className={`topbar glass topbar--fit-${lv}`} ref={(el) => { fit.ref.current = el; }} data-fit={lv}>
        <div className="topbar__left">
          <button type="button" className="back" onClick={st.goHome} title="Projects" aria-label="Back to projects"><ChevronLeft size={22} strokeWidth={2.6} aria-hidden />{!compact && lv < 1 && <span>Projects</span>}</button>
          {!compact && <div className={`topbar__title${lv >= 9 ? " topbar__title--pill" : ""}`}>{lv < 9 && <strong>{project.branch ? project.branch.name : project.name}</strong>}<BranchPill /></div>}
          {compact && pageSelect}
        </div>
        {!compact && (
          <div className="topbar__center">
            {wsToggle}
            {inDesign && pageSelect}
            {inDesign && <span className="device-pick">
              <Segmented<Device | "all"> id="device" size="sm" value={allDevices ? "all" : device} onChange={(v) => { if (v === "all") st.setAllDevices(true); else { st.setAllDevices(false); st.setDevice(v); } }} options={project.breakpoints?.length
                ? [...orderedDevices(project).map((d) => ({ value: d, label: <span className="mode-l"><DeviceIcon p={project} id={d} size={15} />{!["desktop", "tablet", "phone"].includes(d) && <span className="mode-t">{deviceName(project, d)}</span>}</span>, title: deviceName(project, d) })), DEVICE_OPTS[3]!]
                : DEVICE_OPTS} />
              {lv < 3 && <>
              <IconButton title={board ? "Leave the board (Shift+B)" : "Board: every page and breakpoint on one infinite canvas (Shift+B)"} pressed={board} className="board-toggle" onClick={() => st.setBoard(!board)}><InfinityIcon size={17} strokeWidth={2.3} /></IconButton>
              <IconButton title={codeView ? "Hide the code (Shift+C)" : "Code view: the exported code next to the canvas (Shift+C)"} pressed={codeView} className="code-toggle" onClick={() => st.setCodeView(!codeView)}><CodeXml size={17} strokeWidth={2.3} /></IconButton>
              <IconButton title="Breakpoints" onClick={() => st.setSheet("breakpoints")}><Plus size={15} strokeWidth={2.4} /></IconButton>
              </>}
            </span>}
            {inDesign && lv < 5 && <LanguagePicker />}
          </div>
        )}
        <div className="topbar__right">
          {!compact && lv < 4 && <IconButton className="tb-cmd" title="Command palette (Ctrl+K)" onClick={() => st.setPalette(true)}><Command size={17} strokeWidth={2.3} /></IconButton>}
          <IconButton title="JXCode Agent (Ctrl+J)" pressed={agentOpen} className="tb-agent" onClick={toggleAgent}><Bot size={18} /></IconButton>
          <IconButton title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={st.undo}><Undo2 size={18} strokeWidth={2.3} /></IconButton>
          <IconButton className="tb-redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={st.redo}><Redo2 size={18} strokeWidth={2.3} /></IconButton>
          {!compact && lv < 8 && <IconButton title={errorCount ? `${errorCount} issue(s)` : "No issues"} onClick={() => st.setSheet("issues")} badge={errorCount}><CircleAlert size={18} strokeWidth={2.3} /></IconButton>}
          {inDesign && (compact
            ? <IconButton className="tb-mode" title={mode === "edit" ? "Preview (P)" : "Back to editing (P)"} pressed={mode === "preview"} onClick={() => st.setMode(mode === "edit" ? "preview" : "edit")}>{mode === "edit" ? <Play size={18} strokeWidth={2.4} /> : <PencilRuler size={18} strokeWidth={2.4} />}</IconButton>
            : modeToggle)}
          {rv < 4 && <IconButton title="Motion: animations, page transitions, cursor" onClick={() => st.openMotion()}><WandSparkles size={18} strokeWidth={2.3} /></IconButton>}
          {rv < 4 && <IconButton title={liveOn ? "Preview on your phone (live)" : "Preview on your phone (QR code)"} pressed={liveOn} className="live-btn" onClick={openLive}><QrCode size={18} strokeWidth={2.3} /></IconButton>}
          {rv < 7 && <IconButton title="Project settings" onClick={() => st.setSheet("settings")}><Settings2 size={18} strokeWidth={2.3} /></IconButton>}
          {viewOnly.check(project.id) && <span className="pill pill--soon view-only" data-view-only title={sharedInfo(project.id)?.role === "gone" ? "This project isn't shared with you any more" : "You can view this project. Ask the owner for edit access."}>View only</span>}
          <PeerStack />
          {rv < 8 && <IconButton title="Comments" className="tb-comments" badge={openThreads(project).length} onClick={() => openComments(null)}><MessageSquare size={18} strokeWidth={2.3} /></IconButton>}
          {signedIn && !compact && <IconButton title="Share with people" onClick={() => st.setSheet("share")}><Users size={18} strokeWidth={2.3} /></IconButton>}
          {rv >= 3 && <MoreMenu items={moreItems} lang={inDesign && lv >= 5 && isMultilingual(project) ? <LanguagePicker /> : null} />}
          {!compact && lv < 7 && <span className="tb-publish"><Button kind="gray" size="sm" icon={<Rocket size={15} />} title="Publish to the web (JXCode Hosting)" onClick={openPublish}>Publish</Button></span>}
          {!compact && <Button kind="filled" size="sm" icon={<Download size={15} strokeWidth={2.6} />} disabled={!canExport(project.targets.language)} title={EXPORTABLE[project.targets.language]?.title ?? "Exporter for this language is coming"} onClick={() => exportProject(project)}>Export</Button>}
        </div>
      </header>

      {!inDesign && (
        <div className="workspace-area">{workspace === "data" ? <DataPage compact={compact} /> : workspace === "users" ? <UsersPage compact={compact} /> : workspace === "integrations" ? <IntegrationsPage compact={compact} /> : workspace === "store" ? <StorePage compact={compact} /> : workspace === "agents" ? <AgentsPage compact={compact} /> : workspace === "analytics" ? <AnalyticsPage compact={compact} /> : workspace === "plugins" ? <PluginsPage compact={compact} /> : <LogicPage compact={compact} />}</div>
      )}

      {!compact && inDesign && (
        <aside className="sidebar sidebar--left glass">
          <div className="sidebar__tabs">
            <Segmented id="left" size="sm" value={leftTab} onChange={st.setLeftTab} options={[
              { value: "add", label: "Add" }, { value: "layers", label: "Layers" }, { value: "pages", label: "Pages" }, { value: "assets", label: "Assets" },
            ]} />
          </div>
          <div className="sidebar__scroll">{leftPanel}</div>
        </aside>
      )}

      <main className={`stage${boardOn ? " stage--board" : ""}${codeOn ? " stage--code" : ""}`} style={inDesign ? (codeOn ? { ["--code-w" as string]: `${codeW}px` } : undefined) : { display: "none" }}>
        <div className="stage__main">
        {boardOn ? <Board /> : allDevices && !compact ? (
          <div className="canvas-row">
            {orderedDevices(project).map((d) => <div key={d} className={`canvas-col canvas-col--${["desktop", "tablet", "phone"].includes(d) ? d : "custom"}`}><Canvas compact={false} device={d} mini /></div>)}
          </div>
        ) : <Canvas compact={compact} />}
        <ComponentBar />
        <TranslateBar />
        <CmsBar />
        <AuthBar />
        {!compact && !allDevices && !boardOn && <ZoomPill />}
        {mode === "preview" && <div className="preview-badge"><Play size={12} strokeWidth={3} /> Preview: buttons, cart and links work. Press P to edit.</div>}
        {mode === "preview" && <AbPreviewBar />}
        </div>
        {codeOn && <>
          <div className="codepane__grip" role="separator" aria-orientation="vertical" aria-label="Resize the code view" onPointerDown={(e) => {
            const x0 = e.clientX, w0 = codeW; (e.target as HTMLElement).setPointerCapture(e.pointerId);
            const move = (ev: PointerEvent) => setCodeW(Math.max(320, Math.min(window.innerWidth - 520, w0 + x0 - ev.clientX)));
            const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
          }} />
          <CodePane />
        </>}
      </main>

      {!compact && !medium && inDesign && (
        <aside className="sidebar sidebar--right glass">
          <div className="sidebar__tabs">
            <Segmented id="right" size="sm" value={rightTab} onChange={st.setRightTab} options={[{ value: "inspect", label: "Inspect" }, { value: "theme", label: "Theme" }]} />
          </div>
          <div className="sidebar__scroll">{rightPanel}</div>
        </aside>
      )}

      {medium && !compact && inDesign && (
        <>
          {!drawer && <button type="button" className="drawer-toggle glass" onClick={() => setDrawer(true)} aria-label="Open inspector"><SlidersHorizontal size={18} strokeWidth={2.3} /></button>}
          <AnimatePresence>
            {drawer && (
              <motion.aside className="drawer glass" initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }}>
                <div className="sidebar__tabs">
                  <Segmented id="right-m" size="sm" value={rightTab} onChange={st.setRightTab} options={[{ value: "inspect", label: "Inspect" }, { value: "theme", label: "Theme" }]} />
                  <button type="button" className="sheet__close" aria-label="Close" onClick={() => setDrawer(false)}><X size={16} strokeWidth={2.6} /></button>
                </div>
                <div className="sidebar__scroll">{rightPanel}</div>
              </motion.aside>
            )}
          </AnimatePresence>
        </>
      )}

      {compact && inDesign && (
        <>
          <AnimatePresence>
            {sel && mode === "edit" && !sheet && (
              <motion.div className="sel-pill glass" initial={{ y: 4, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }} exit={{ y: 4, opacity: 0, x: "-50%" }}>
                <BlockIcon type={sel.node.type} size={12} />
                <span className="sel-pill__name">{coreRegistry.get(sel.node.type)?.label}</span>
                <button type="button" className="sel-pill__edit" onClick={() => st.setSheet("inspect")}>Edit</button>
                <button type="button" aria-label="Move up" onClick={() => st.nudge(sel.node.id, -1)}><ArrowUp size={16} strokeWidth={2.4} /></button>
                <button type="button" aria-label="Move down" onClick={() => st.nudge(sel.node.id, 1)}><ArrowDown size={16} strokeWidth={2.4} /></button>
                <button type="button" aria-label="Duplicate" onClick={() => st.duplicate(sel.node.id)}><Copy size={16} strokeWidth={2.4} /></button>
                <button type="button" aria-label="Delete" className="danger" onClick={() => st.remove(sel.node.id)}><Trash2 size={16} strokeWidth={2.4} /></button>
              </motion.div>
            )}
          </AnimatePresence>
          <nav className="tabbar glass" aria-label="Editor tools">
            {([
              ["add", Plus, "Add"], ["layers", Layers3, "Layers"], ["inspect", SlidersHorizontal, "Edit"], ["theme", Palette, "Theme"], ["more", Ellipsis, "More"],
            ] as const).map(([k, I, label]) => (
              <button key={k} type="button" className={`tab${sheet === k ? " is-on" : ""}`} onClick={() => st.setSheet(sheet === k ? null : k)}>
                <I size={22} strokeWidth={2.1} /><span>{label}</span>
              </button>
            ))}
          </nav>
          <Sheet open={sheet === "add"} onClose={() => st.setSheet(null)} title="Add" tall><Library onAdded={() => st.setSheet(null)} /></Sheet>
          <Sheet open={sheet === "layers"} onClose={() => st.setSheet(null)} title="Layers"><Layers /></Sheet>
          <Sheet open={sheet === "inspect"} onClose={() => st.setSheet(null)} title={sel ? coreRegistry.get(sel.node.type)?.label ?? "Edit" : "Edit"} tall><Inspector /></Sheet>
          <Sheet open={sheet === "pages"} onClose={() => st.setSheet(null)} title="Pages"><Pages onPick={() => st.setSheet(null)} /></Sheet>
          <Sheet open={sheet === "theme"} onClose={() => st.setSheet(null)} title="Theme" tall><ThemePanel /></Sheet>
          <Sheet open={sheet === "more"} onClose={() => st.setSheet(null)} title="More">
            <div className="more">
              {([
                [FileStack, "#0A84FF", "Pages", `${project.pages.length} pages`, () => st.setSheet("pages")],
                [ImagePlus, "#FF2D55", "Assets", project.assets?.length ? `${project.assets.length} file${project.assets.length === 1 ? "" : "s"}` : "Upload images, fonts, files", () => st.setSheet("assets")],
                [Database, "#FF9F0A", "Data", `${project.data.collections.length} collections · ${project.logic.state.length} variables`, () => st.setWorkspace("data")],
                [Workflow, "#5E5CE6", "Logic", `${project.logic.actions.length} actions`, () => st.setWorkspace("logic")],
                [UsersRound, "#30D158", "Users", project.auth?.enabled ? `${project.auth.providers.length} sign-in options · ${project.auth.roles.length} roles` : "Sign-in is off", () => st.setWorkspace("users")],
                [ShoppingBag, "#C9733C", "Store", project.store ? `${project.store.products.length} products · ${project.store.payments.length} payment${project.store.payments.length === 1 ? "" : "s"}` : "Products, cart, checkout", () => st.setWorkspace("store")],
                [Plug, "#3B6E8F", "Integrations", project.integrations.length ? `${project.integrations.length} connected` : "APIs, analytics, webhooks", () => st.setWorkspace("integrations")],
                [BarChart3, "#0A84FF", "Analytics", (project.analytics?.experiments ?? []).some((e) => e.status === "running") ? "A/B test running" : project.analytics?.jxcode ? "Visitors, events, A/B tests" : "Visitors + A/B tests", () => st.setWorkspace("analytics")],
                [Bot, "#E4714A", "Agents", agentStatus === "live" ? `Sharing · ${agentConns} agent${agentConns === 1 ? "" : "s"}` : "Claude, Cursor, VS Code (MCP)", () => st.setWorkspace("agents")],
                [Puzzle, "#AF52DE", "Plugins", pluginCount ? `${pluginCount} on` : "Panels, blocks, agent tools, exports", () => st.setWorkspace("plugins")],
                [CircleAlert, errorCount ? "#FF3B30" : "#34C759", "Issues", errorCount ? `${errorCount} to fix` : "All good", () => st.setSheet("issues")],
                [WandSparkles, "#FF6B3D", "Motion", "Animations, page transitions, cursor", () => st.openMotion()],
                [Rocket, "#2563EB", "Publish", "Put it online with JXCode Hosting", () => { st.setSheet(null); openPublish(); }],
                [Bot, "#2563EB", "JXCode Agent", "Build and edit with your model", () => { st.setSheet(null); openAgent(true); }],
                [QrCode, "#34C759", "Preview on your phone", liveOn ? "Live now: scan the QR code" : "Scan a QR code, see edits live", () => { st.setSheet(null); openLive(); }],
                [Settings2, "#8E8E93", "Project settings", "Name, language, mobile, export", () => st.setSheet("settings")],
              ] as const).map(([I, color, label, sub, go]) => (
                <button key={label} type="button" className="nav-row" onClick={go}>
                  <span className="tile" style={{ background: color }}><I size={15} strokeWidth={2.4} color="#fff" /></span>
                  <span className="nav-row__main"><span className="nav-row__name">{label}</span><span className="nav-row__sub">{sub}</span></span>
                  <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
                </button>
              ))}
            </div>
          </Sheet>
        </>
      )}

      <ContextMenu />
      <PublishSheet /><ShareSheet /><CommentsSheet /><BranchesSheet /><LiveSheet /><CommandPalette /><GitAutoPush /><ImportReportSheet /><VerifySheet /><AgentAsk />
      <FindReplace />
      <Sheet open={sheet === "settings"} onClose={() => st.setSheet(null)} title="Project settings" tall><Settings /></Sheet>
      <Sheet open={sheet === "motion"} onClose={() => st.setSheet(null)} title="Motion" tall wide><MotionSheet /></Sheet>
      <Sheet open={sheet === "assets"} onClose={() => st.setSheet(null)} title="Assets" tall><AssetsPanel onDone={() => st.setSheet(null)} /></Sheet>
      <Sheet open={sheet === "page"} onClose={() => st.openPageSettings(null)} title="Page settings" tall><PageSettings /></Sheet>
      <Sheet open={sheet === "issues"} onClose={() => st.setSheet(null)} title={errorCount ? `${errorCount} issue${errorCount > 1 ? "s" : ""}` : "Issues"}><Issues issues={issues} onPick={() => st.setSheet(null)} /></Sheet>
      <Sheet open={sheet === "breakpoints"} onClose={() => st.setSheet(null)} title="Breakpoints"><BreakpointsManager /></Sheet>
      <Sheet open={sheet === "html"} onClose={() => st.setSheet(null)} title="Paste HTML or SVG" tall><HtmlImportSheet onDone={() => st.setSheet(null)} /></Sheet>
      <Sheet open={sheet === "aipaste"} onClose={() => st.setSheet(null)} title="React to layers (JXCode AI)" tall><AiPasteSheetBody onDone={() => st.setSheet(null)} /></Sheet>
      {agentOpen && <AgentPane onClose={() => openAgent(false)} />}
      {compact && <Sheet open={codeView && workspace === "design"} onClose={() => st.setCodeView(false)} title="Code" tall wide><CodePane inSheet /></Sheet>}
      <Sheet open={sheet === "code"} onClose={() => st.setSheet(null)} title="Code components" tall wide><CodeSheet /></Sheet>
      <Sheet open={sheet === "translations"} onClose={() => st.setSheet(null)} title="Translations" tall><TranslationsPanel /></Sheet>
    </div>
  );
}

export { loadProjects };

/** Preview of an A/B test: which variant is showing, switch or stop. */
function AbPreviewBar() {
  const project = useStudio((s) => s.project);
  const pick = useStudio((s) => s.abPreview);
  const tests = (project?.analytics?.experiments ?? []).filter((e) => pick[e.key]);
  if (!tests.length) return null;
  return (
    <div className="ab-bar" data-ab-preview>
      {tests.map((e) => (
        <span key={e.id} className="ab-bar__test"><b>{e.name}</b>
          {e.variants.map((v) => <button key={v.key} type="button" className={`chip${pick[e.key] === v.key ? " is-on" : ""}`} onClick={() => useStudio.getState().setAbPreview(e.key, v.key)}>{v.name}</button>)}
          <button type="button" className="link-btn" onClick={() => useStudio.getState().setAbPreview(e.key, null)}>Done</button>
        </span>
      ))}
    </div>
  );
}
