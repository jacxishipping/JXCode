import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Blocks, ChevronLeft, Download, FileUp, Flag, Hammer, Link2, Play, Puzzle, RefreshCw, Search, Store, Trash2, UploadCloud } from "lucide-react";
import { Button, Group, Modal, Row, Segmented, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import {
  PLUGIN_API_DOC, PLUGIN_STARTER, describePermissions, parsePlugin, pluginToolName, pluginsUsed,
  type PluginManifest,
} from "../../../../packages/core/src/index.ts";
import {
  clearLogs, downloadPlugin, dropFrame, fetchPlugin, install, installPlan, installedById, makeFrame, openPlugin, placePluginBlock, restart,
  runCommand, runExporter, setEnabled, setPane, uninstall, usePlugins, type Installed, type PluginSource,
} from "../plugins/plugins.ts";
import { GALLERY } from "../plugins/gallery.gen.ts";
import { checkMarketUpdates, marketFetch, marketList, myPlugins, publishPlugin, removeFromMarket, reportPlugin, yankVersion, marketGet, type Listing, type ListingFull } from "../plugins/market.ts";
import { signInToJxcode, useAccount } from "../account/cloud.ts";

/**
 * v1.0o Plugins workspace: what's installed (with each plugin's panels), the Wren plugin gallery, install from a
 * file or an address, and "Make a plugin" (write one here and run it live).
 */

export function PluginIcon({ m, size = 30 }: { m: Pick<PluginManifest, "icon" | "color" | "name">; size?: number }) {
  const src = m.icon ? (m.icon.startsWith("data:image/") ? m.icon : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.icon)}`) : "";
  return (
    <span className="tile plugin-tile" style={{ background: m.color ?? "#8E8E93", width: size, height: size, borderRadius: size * 0.28 }}>
      {src ? <img src={src} alt="" width={size * 0.6} height={size * 0.6} draggable={false} /> : <Puzzle size={size * 0.55} strokeWidth={2.4} color="#fff" />}
    </span>
  );
}

const adds = (m: PluginManifest) => {
  const c = m.contributes ?? {};
  const bits = [
    c.panels?.length ? `${c.panels.length} panel${c.panels.length === 1 ? "" : "s"}` : "",
    c.commands?.length ? `${c.commands.length} command${c.commands.length === 1 ? "" : "s"}` : "",
    c.blocks?.length ? `${c.blocks.length} block${c.blocks.length === 1 ? "" : "s"}` : "",
    c.tools?.length ? `${c.tools.length} agent tool${c.tools.length === 1 ? "" : "s"}` : "",
    c.exporters?.length ? `${c.exporters.length} export${c.exporters.length === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return bits.join(" · ") || "Nothing yet";
};

/* ---------------------------------------------------------------- install dialog */

interface Pending { m: PluginManifest; source: PluginSource; url?: string }
let pendingSet: ((p: Pending | null) => void) | null = null;
export const askInstall = (p: Pending) => pendingSet?.(p);

function InstallDialog() {
  const [p, setP] = useState<Pending | null>(null);
  useEffect(() => { pendingSet = setP; return () => { pendingSet = null; }; }, []);
  if (!p) return null;
  const plan = installPlan(p.m);
  const perms = describePermissions(p.m.permissions);
  const go = () => {
    try { install(p.m, p.source, p.url); useStudio.getState().flash(plan.kind === "update" ? `Updated ${p.m.name} to ${p.m.version}` : `Installed ${p.m.name}`); openPlugin(p.m.id); }
    catch (e) { useStudio.getState().flash((e as Error).message); }
    setP(null);
  };
  return (
    <Modal open onClose={() => setP(null)} title={plan.kind === "update" ? `Update ${p.m.name}?` : plan.kind === "same" ? `Reinstall ${p.m.name}?` : plan.kind === "older" ? `Go back to ${p.m.name} ${p.m.version}?` : `Install ${p.m.name}?`}>
      <div className="plugin-ask" data-plugin-ask={p.m.id}>
        <div className="plugin-ask__head"><PluginIcon m={p.m} size={44} /><div><strong>{p.m.name}</strong><span>{p.m.version}{p.m.author ? ` · ${p.m.author}` : ""}{plan.from ? ` (you have ${plan.from})` : ""}</span></div></div>
        {p.m.description && <p className="hint">{p.m.description}</p>}
        <h4>It can</h4>
        {perms.length ? (
          <ul className="plugin-perms">
            {perms.map((x) => <li key={x.perm} className={x.risky ? "is-risky" : ""} data-perm={x.perm}>{x.text}{plan.kind !== "new" && plan.added.includes(x.perm) && <span className="plugin-new">new</span>}</li>)}
          </ul>
        ) : <p className="hint">Nothing in your project: it only adds {adds(p.m).toLowerCase()}.</p>}
        <p className="hint">Adds {adds(p.m).toLowerCase()}. It runs in a sandbox: it can't see your other projects, your sign-ins or anything else on this device.</p>
        <div className="plugin-ask__btns">
          <Button kind="gray" onClick={() => setP(null)}>Cancel</Button>
          <Button onClick={go}>{plan.kind === "update" ? "Update" : plan.kind === "new" ? "Install" : "Reinstall"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- page */

export function PluginsPage({ compact }: { compact: boolean }) {
  const installed = usePlugins((s) => s.installed);
  const open = usePlugins((s) => s.open);
  const updates = usePlugins((s) => s.updates);
  useEffect(() => { void checkMarketUpdates(); }, []);
  const selected = open.pane === "installed" && open.plugin ? installed.find((x) => x.manifest.id === open.plugin) : undefined;
  const list = (
    <div className="int-list">
      {([
        ["gallery", Store, "#2563EB", "Get plugins", `${GALLERY.length} included · or add a file / address`],
        ["make", Hammer, "#E4714A", "Make a plugin", "Write one and run it live"],
      ] as const).map(([id, I, color, name, sub]) => (
        <button key={id} type="button" className={`nav-row${open.pane === id && !compact ? " is-on" : ""}`} onClick={() => setPane(id)} data-plugins-pane={id}>
          <span className="tile" style={{ background: color }}><I size={15} strokeWidth={2.4} color="#fff" /></span>
          <span className="nav-row__main"><span className="nav-row__name">{name}</span><span className="nav-row__sub">{sub}</span></span>
        </button>
      ))}
      {installed.length > 0 && <h3 className="int-list__sec">Installed</h3>}
      {installed.map((x) => (
        <button key={x.manifest.id} type="button" className={`nav-row${selected?.manifest.id === x.manifest.id && !compact ? " is-on" : ""}${x.enabled ? "" : " is-off"}`} onClick={() => openPlugin(x.manifest.id)} data-plugin-row={x.manifest.id}>
          <PluginIcon m={x.manifest} />
          <span className="nav-row__main"><span className="nav-row__name">{x.manifest.name}{x.source === "dev" && <span className="plugin-badge">dev</span>}</span><span className="nav-row__sub">{updates[x.manifest.id] ? <span className="plugin-upd">Update to {updates[x.manifest.id]}</span> : x.enabled ? adds(x.manifest) : "Off"}</span></span>
        </button>
      ))}
      {!installed.length && <p className="hint plugin-empty">No plugins yet. Get one from the gallery, or make your own.</p>}
    </div>
  );
  const detail = open.pane === "gallery" ? <GalleryPane /> : open.pane === "make" ? <MakePane /> : selected ? <PluginPane ins={selected} panel={open.panel} /> : <GalleryPane />;
  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <div className="wpage__pane">
          <div className="wpage__nav"><button type="button" className="back" onClick={() => useStudio.getState().setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
          <h1 className="wpage__title">Plugins</h1>
          {list}
          {detail}
        </div>
        <InstallDialog />
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Plugins</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
      <InstallDialog />
    </div>
  );
}

/* ---------------------------------------------------------------- one plugin */

export function PluginFrame({ plugin, panel }: { plugin: string; panel: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === plugin) setGen((n) => n + 1); };
    window.addEventListener("wren-plugin-reload", on);
    return () => window.removeEventListener("wren-plugin-reload", on);
  }, [plugin]);
  useEffect(() => {
    const el = makeFrame(plugin, `panel:${panel}`);
    box.current?.appendChild(el);
    return () => dropFrame(el);
  }, [plugin, panel, gen]);
  return <div ref={box} className="plugin-panel" data-plugin-panel={`${plugin}:${panel}`} />;
}

function PluginPane({ ins, panel }: { ins: Installed; panel: string | null }) {
  const m = ins.manifest;
  const c = m.contributes ?? {};
  const logs = usePlugins((s) => s.logs).filter((l) => l.plugin === m.id);
  const project = useStudio((s) => s.project);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [checking, setChecking] = useState(false);
  const panelId = panel && c.panels?.some((p) => p.id === panel) ? panel : c.panels?.[0]?.id ?? null;
  const usedHere = project ? pluginsUsed(project).find((u) => u.plugin === m.id) : undefined;
  const checkUpdate = async () => {
    if (!ins.url) return;
    setChecking(true);
    const r = ins.source === "market" ? await marketFetch(m.id) : await fetchPlugin(ins.url);
    setChecking(false);
    if (!r.manifest) { useStudio.getState().flash(r.problems[0] ?? "Couldn't check"); return; }
    if (r.manifest.id !== m.id) { useStudio.getState().flash("That address now has a different plugin"); return; }
    if (installPlan(r.manifest).kind !== "update") { useStudio.getState().flash(`${m.name} is up to date (${m.version})`); return; }
    askInstall({ m: r.manifest, source: ins.source === "market" ? "market" : "url", url: ins.url });
  };
  const update = usePlugins((s) => s.updates[m.id]);
  return (
    <div className="plugin" data-plugin={m.id}>
      <div className="plugin__head">
        <PluginIcon m={m} size={52} />
        <div className="plugin__title"><h2 className="int-h">{m.name}</h2><span className="hint">{m.version}{m.author ? ` · ${m.author}` : ""}{ins.source === "dev" ? " · made here" : ins.source === "gallery" ? " · included plugin" : ins.source === "market" ? " · from the marketplace" : ins.source === "url" ? " · from an address" : " · from a file"}</span></div>
        <Switch label={`${m.name} on`} checked={ins.enabled} onChange={(v) => setEnabled(m.id, v)} />
      </div>
      {m.description && <p className="hint">{m.description}</p>}

      {ins.enabled && panelId && (
        <div className="plugin__panels">
          {(c.panels?.length ?? 0) > 1 && <Segmented<string> id={`plugin-panels-${m.id}`} size="sm" value={panelId} onChange={(v) => openPlugin(m.id, v)} options={c.panels!.map((p) => ({ value: p.id, label: p.title }))} />}
          <PluginFrame plugin={m.id} panel={panelId} />
        </div>
      )}
      {!ins.enabled && <p className="hint plugin-offnote">Turned off: its panels, commands, blocks and agent tools are hidden. Blocks you already placed keep working.</p>}

      {ins.enabled && !!c.commands?.length && (
        <Group title="Commands" footer="Also in the command palette (Ctrl/⌘ K).">
          {c.commands.map((x) => <Row key={x.id} label={x.title}><Button kind="gray" size="sm" icon={<Play size={13} strokeWidth={2.6} />} onClick={() => void runCommand(m.id, x.id)}>Run</Button></Row>)}
        </Group>
      )}
      {ins.enabled && !!c.blocks?.length && (
        <Group title="Blocks" footer="Also in Add → Elements. Each block you place is copied into the project as a code component, so exports work without this plugin.">
          {c.blocks.map((b) => <Row key={b.id} label={<span className="plugin-row"><strong>{b.name}</strong>{b.description && <span className="hint">{b.description}</span>}</span>}><Button kind="gray" size="sm" icon={<Blocks size={13} strokeWidth={2.6} />} disabled={!project} onClick={() => { useStudio.getState().setWorkspace("design"); try { placePluginBlock(m.id, b.id); } catch (e) { useStudio.getState().flash((e as Error).message); } }}>Place</Button></Row>)}
        </Group>
      )}
      {ins.enabled && !!c.exporters?.length && (
        <Group title="Exports">
          {c.exporters.map((x) => <Row key={x.id} label={<span className="plugin-row"><strong>{x.title}</strong>{x.description && <span className="hint">{x.description}</span>}</span>}><Button kind="gray" size="sm" icon={<Download size={13} strokeWidth={2.6} />} disabled={!project} onClick={() => void runExporter(m.id, x.id)}>Export</Button></Row>)}
        </Group>
      )}
      {!!c.tools?.length && (
        <Group title="Agent tools" footer="While this plugin is on, AI agents connected in Agents get these tools too.">
          {c.tools.map((t) => <Row key={t.name} label={<span className="plugin-row"><code>{pluginToolName(m.id, t.name)}</code><span className="hint">{t.description}</span></span>} />)}
        </Group>
      )}

      <Group title="Permissions">
        {describePermissions(ins.granted).map((x) => <Row key={x.perm} label={x.text} />)}
        {!ins.granted.length && <Row label="Nothing in your project" />}
      </Group>

      {update && <div className="plugin-updbar" data-plugin-update={m.id}><span>Version {update} is on the marketplace</span><Button size="sm" onClick={() => void checkUpdate()}>Update…</Button></div>}
      <MarketGroup ins={ins} />

      {usedHere && <p className="hint">This project uses {usedHere.blocks.length} of its block{usedHere.blocks.length === 1 ? "" : "s"} (copied in at {usedHere.version}).</p>}

      <Group title="Log" footer={logs.length ? undefined : "Messages and errors from the plugin show up here."}>
        {logs.length > 0 && <div className="plugin-log" data-plugin-log={m.id}>{logs.slice(-60).map((l, i) => <div key={i} className={`plugin-log__l is-${l.level}`}><span>{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>{l.text}</div>)}</div>}
        {logs.length > 0 && <Row><Button kind="plain" size="sm" onClick={() => clearLogs(m.id)}>Clear</Button></Row>}
      </Group>

      <div className="plugin__actions">
        <Button kind="gray" size="sm" icon={<RefreshCw size={13} strokeWidth={2.6} />} onClick={() => { restart(m.id); useStudio.getState().flash(`Restarted ${m.name}`); }}>Restart</Button>
        {ins.url && <Button kind="gray" size="sm" icon={<Link2 size={13} strokeWidth={2.6} />} disabled={checking} onClick={() => void checkUpdate()}>{checking ? "Checking…" : "Check for update"}</Button>}
        <Button kind="gray" size="sm" icon={<Download size={13} strokeWidth={2.6} />} onClick={() => downloadPlugin(m)}>Save .wrenplugin</Button>
        {!confirmRemove ? <Button kind="danger" size="sm" icon={<Trash2 size={13} strokeWidth={2.6} />} onClick={() => setConfirmRemove(true)}>Remove</Button>
          : <><Button kind="danger" size="sm" onClick={() => { uninstall(m.id); useStudio.getState().flash(`Removed ${m.name}`); }}>Remove {m.name} + its data</Button><Button kind="plain" size="sm" onClick={() => setConfirmRemove(false)}>Keep</Button></>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- gallery + install */

function GalleryPane() {
  const installed = usePlugins((s) => s.installed);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const fromText = (text: string, source: PluginSource, u?: string) => {
    const r = parsePlugin(text);
    setProblems(r.problems);
    if (r.manifest) askInstall({ m: r.manifest, source, ...(u ? { url: u } : {}) });
  };
  return (
    <div className="plugins-gallery">
      <h2 className="int-h">Get plugins</h2>
      <p className="hint">Plugins add panels, commands, blocks, agent tools and export formats. Each one runs in a sandbox and only does what you allow.</p>
      <h3 className="plugins-sec">Included plugins</h3>
      <div className="plugin-cards">
        {GALLERY.map((m) => {
          const have = installed.find((x) => x.manifest.id === m.id);
          const plan = installPlan(m);
          return (
            <motion.div key={m.id} className="plugin-card glass" data-gallery={m.id} whileHover={{ y: -2 }}>
              <div className="plugin-card__top"><PluginIcon m={m} size={40} /><div><strong>{m.name}</strong><span className="hint">{adds(m)}</span></div></div>
              <p className="hint">{m.description}</p>
              <div className="plugin-card__btns">
                {have && plan.kind !== "update" ? <Button kind="gray" size="sm" onClick={() => openPlugin(m.id)}>Open</Button>
                  : <Button size="sm" onClick={() => askInstall({ m, source: "gallery" })}>{plan.kind === "update" ? "Update" : "Install"}</Button>}
              </div>
            </motion.div>
          );
        })}
      </div>
      <Community />
      <Group title="Install from a file or an address" footer="A plugin is one .wrenplugin file (JSON). You'll see what it can do before it's installed.">
        <Row><Button kind="gray" size="sm" icon={<FileUp size={13} strokeWidth={2.6} />} onClick={() => file.current?.click()}>Choose a .wrenplugin file…</Button>
          <input ref={file} type="file" accept=".wrenplugin,.json,application/json" hidden data-plugin-file onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((t) => fromText(t, "file")); }} /></Row>
        <Row label="Address" stack><TextInput ariaLabel="Plugin address" value={url} onChange={setUrl} placeholder="https://example.com/my-plugin.wrenplugin" mono /></Row>
        <Row><Button kind="gray" size="sm" icon={<Link2 size={13} strokeWidth={2.6} />} disabled={busy || !url.trim()} onClick={async () => { setBusy(true); const r = await fetchPlugin(url); setBusy(false); setProblems(r.problems); if (r.manifest) askInstall({ m: r.manifest, source: "url", url: url.trim() }); }}>{busy ? "Getting it…" : "Install from address"}</Button></Row>
        {problems.length > 0 && <Row><ul className="plugin-problems" data-plugin-problems>{problems.map((p) => <li key={p}>{p}</li>)}</ul></Row>}
      </Group>
    </div>
  );
}

/* ---------------------------------------------------------------- make a plugin */

const DRAFT = "wren.plugin.draft";
interface Draft { manifest: string; main: string }
function loadDraft(): Draft {
  try { const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as Draft | null; if (d && typeof d.manifest === "string" && typeof d.main === "string") return d; } catch { /* new */ }
  const { main, ...rest } = PLUGIN_STARTER;
  return { manifest: JSON.stringify(rest, null, 2), main: main ?? "" };
}

function MakePane() {
  const [d, setD] = useState<Draft>(loadDraft);
  const [problems, setProblems] = useState<string[]>([]);
  useEffect(() => { try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* full */ } }, [d]);
  const built = useMemo((): { m?: PluginManifest; problems: string[] } => {
    let raw: Record<string, unknown>;
    try { raw = JSON.parse(d.manifest) as Record<string, unknown>; } catch (e) { return { problems: [`Manifest isn't JSON: ${(e as Error).message}`] }; }
    const r = parsePlugin(JSON.stringify({ ...raw, main: d.main }));
    return r.manifest ? { m: r.manifest, problems: [] } : { problems: r.problems };
  }, [d]);
  const logs = usePlugins((s) => s.logs).filter((l) => built.m && l.plugin === built.m.id);
  const run = () => {
    if (!built.m) { setProblems(built.problems); return; }
    setProblems([]);
    const have = installedById(built.m.id);
    if (have && have.source !== "dev") { setProblems([`"${built.m.id}" is an installed plugin: give yours another id`]); return; }
    install(built.m, "dev");
    useStudio.getState().flash(`Running ${built.m.name}`);
  };
  const shown = problems.length ? problems : built.problems;
  return (
    <div className="plugin-make">
      <h2 className="int-h">Make a plugin</h2>
      <p className="hint">Write the manifest and the code, press Run, and it's installed here as a dev plugin (open it from the list). Save it as a .wrenplugin file to share it.</p>
      <Group title="Manifest (JSON)"><Row stack><TextInput ariaLabel="Plugin manifest" value={d.manifest} onChange={(v) => setD({ ...d, manifest: v })} multiline rows={14} mono /></Row></Group>
      <Group title="Code (JavaScript)"><Row stack><TextInput ariaLabel="Plugin code" value={d.main} onChange={(v) => setD({ ...d, main: v })} multiline rows={18} mono /></Row></Group>
      {shown.length > 0 && <ul className="plugin-problems" data-plugin-problems>{shown.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="plugin__actions">
        <Button icon={<Play size={13} strokeWidth={2.6} />} onClick={run}>Run</Button>
        <Button kind="gray" icon={<Download size={13} strokeWidth={2.6} />} disabled={!built.m} onClick={() => built.m && downloadPlugin(built.m)}>Save .wrenplugin</Button>
        {built.m && installedById(built.m.id)?.source === "dev" && <Button kind="gray" onClick={() => openPlugin(built.m!.id)}>Open it</Button>}
        <Button kind="plain" onClick={() => { const { main, ...rest } = PLUGIN_STARTER; setD({ manifest: JSON.stringify(rest, null, 2), main: main ?? "" }); setProblems([]); }}>Start over</Button>
      </div>
      {logs.length > 0 && <Group title="Log"><div className="plugin-log">{logs.slice(-40).map((l, i) => <div key={i} className={`plugin-log__l is-${l.level}`}><span>{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>{l.text}</div>)}</div></Group>}
      <Group title="The plugin API" footer="Panels, commands, tools and exporters are listed in the manifest's contributes; the code registers what each one does.">
        <Row stack><pre className="plugin-doc">{PLUGIN_API_DOC}</pre></Row>
      </Group>
    </div>
  );
}

/** Add → Elements shelf: blocks from the plugins that are on. */
export function PluginShelf({ q, onAdded }: { q: string; onAdded?: () => void }) {
  const installed = usePlugins((s) => s.installed);
  const blocks = installed.filter((x) => x.enabled).flatMap((x) => (x.manifest.contributes?.blocks ?? []).map((b) => ({ m: x.manifest, b })))
    .filter(({ m, b }) => `${b.name} ${b.description ?? ""} ${m.name}`.toLowerCase().includes(q.toLowerCase()));
  if (!blocks.length) return null;
  return (
    <section className="lib-group" data-plugin-shelf>
      <h3 className="lib-group__title">From plugins<button type="button" className="lib-group__act" onClick={() => useStudio.getState().setWorkspace("plugins")}>Plugins…</button></h3>
      <div className="lib-grid">
        {blocks.map(({ m, b }) => (
          <motion.button key={`${m.id}:${b.id}`} type="button" className="lib-tile" title={`${b.description ?? b.name} (${m.name})`} data-plugin-block={`${m.id}:${b.id}`} whileTap={{ scale: 0.94 }} whileHover={{ y: -2 }}
            onClick={() => { try { placePluginBlock(m.id, b.id); onAdded?.(); } catch (e) { useStudio.getState().flash((e as Error).message); } }}>
            <PluginIcon m={m} size={30} />
            <span className="lib-tile__label">{b.name}</span>
          </motion.button>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- v1.0p marketplace */

function Community() {
  const installed = usePlugins((s) => s.installed);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"popular" | "new">("popular");
  const [res, setRes] = useState<{ plugins: Listing[]; total: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => { marketList(q.trim(), sort).then((r) => { if (live) { setRes(r); setError(""); } }, (e: Error) => { if (live) setError(e.message); }); }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, sort]);
  const get = async (l: Listing) => {
    setBusy(l.id);
    const r = await marketFetch(l.id);
    setBusy("");
    if (!r.manifest) { useStudio.getState().flash(r.problems[0] ?? "Couldn't get it"); return; }
    askInstall({ m: r.manifest, source: "market", url: r.url });
  };
  return (
    <section className="plugins-market" data-market>
      <div className="plugins-market__head">
        <h3 className="plugins-sec">Community</h3>
        <Segmented<"popular" | "new"> id="market-sort" size="sm" value={sort} onChange={setSort} options={[{ value: "popular", label: "Popular" }, { value: "new", label: "New" }]} />
      </div>
      <label className="search plugins-market__search"><Search size={15} strokeWidth={2.4} /><input placeholder="Search the marketplace" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the marketplace" /></label>
      {error ? <p className="hint" data-market-error>{error}</p> : !res ? <p className="hint">Loading…</p> : !res.plugins.length ? <p className="hint" data-market-empty>{q ? "Nothing matches that." : "No community plugins yet. Make one and publish it."}</p> : (
        <div className="plugin-cards">
          {res.plugins.map((l) => {
            const have = installed.find((x) => x.manifest.id === l.id);
            const newer = have && compareVer(l.version, have.manifest.version) > 0;
            return (
              <motion.div key={l.id} className="plugin-card glass" data-market-card={l.id} whileHover={{ y: -2 }}>
                <div className="plugin-card__top"><PluginIcon m={{ icon: l.icon || undefined, color: l.color || undefined, name: l.name }} size={40} /><div><strong>{l.name}</strong><span className="hint">@{l.author} · {l.version} · {l.downloads} install{l.downloads === 1 ? "" : "s"}</span></div></div>
                <p className="hint">{l.description}</p>
                <span className="plugin-card__perms">{l.permissions.length ? describePermissions(l.permissions).map((x) => x.perm.startsWith("network:") ? x.perm.slice(8) : x.perm).join(" · ") : "No access to your project"}</span>
                <div className="plugin-card__btns">
                  {have && !newer ? <Button kind="gray" size="sm" onClick={() => openPlugin(l.id)}>Open</Button>
                    : <Button size="sm" disabled={busy === l.id} onClick={() => void get(l)}>{busy === l.id ? "Getting it…" : newer ? "Update" : "Install"}</Button>}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}
const compareVer = (a: string, b: string) => { const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1; return 0; };

/** Publish / manage / report, for one installed plugin. */
function MarketGroup({ ins }: { ins: Installed }) {
  const m = ins.manifest;
  const user = useAccount((s) => s.user);
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [mine, setMine] = useState<Listing | null>(null);
  const [full, setFull] = useState<ListingFull | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setMine(null); setFull(null);
    if (user && ins.source !== "gallery") myPlugins().then((r) => { if (!live) return; const l = r.plugins.find((x) => x.id === m.id) ?? null; setMine(l); if (l && !l.hidden) void marketGet(m.id).then((f) => live && setFull(f), () => {}); }, () => {});
    return () => { live = false; };
  }, [user?.id, m.id, m.version, n]); // eslint-disable-line
  if (ins.source === "gallery") return null;
  const act = async (fn: () => Promise<string>) => { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: await fn() }); setN((x) => x + 1); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(false); };
  const published = full?.versions.find((v) => v.version === m.version);
  const canPublish = ins.source !== "market" || !!mine;
  return (
    <Group title="Marketplace" footer={canPublish ? "People using this JXCode server can find and install your plugins after reviewing their permissions." : undefined}>
      {!user ? <Row label="Sign in to JXCode to publish or report plugins"><Button kind="gray" size="sm" onClick={() => void signInToJxcode()}>Sign in</Button></Row> : <>
        {canPublish && (published ? <Row label={`${m.version} is published${published.yanked ? " (yanked)" : ""}`}><span className="hint">Bump the version to publish changes</span></Row> : <>
          <Row label="What's new" stack><TextInput ariaLabel="Release notes" value={notes} onChange={setNotes} placeholder="Optional: shown with this version" /></Row>
          <Row><Button size="sm" icon={<UploadCloud size={13} strokeWidth={2.6} />} disabled={busy} onClick={() => void act(async () => { const r = await publishPlugin(m, notes); setNotes(""); return r.created ? `Published ${m.name} ${r.version} as @${user.username ?? ""}` : `Published ${r.version}`; })} >{busy ? "Publishing…" : mine ? `Publish ${m.version}` : "Publish to the marketplace"}</Button></Row>
        </>)}
        {mine && full && full.versions.map((v) => (
          <Row key={v.version} label={<span className="plugin-row"><strong>{v.version}{v.yanked ? " · yanked" : v.version === full.version ? " · latest" : ""}</strong><span className="hint">{new Date(v.created).toLocaleDateString()}{v.notes ? ` · ${v.notes}` : ""}</span></span>}>
            <Button kind="plain" size="sm" disabled={busy} onClick={() => void act(async () => { await yankVersion(m.id, v.version, !v.yanked); return v.yanked ? `Restored ${v.version}` : `Yanked ${v.version}: new installs get the newest other version`; })}>{v.yanked ? "Restore" : "Yank"}</Button>
          </Row>
        ))}
        {mine && !mine.hidden && <Row><Button kind="danger" size="sm" disabled={busy} onClick={() => void act(async () => { await removeFromMarket(m.id); return `Removed ${m.name} from the marketplace (the id stays yours)`; })}>Remove from the marketplace</Button></Row>}
        {ins.source === "market" && !mine && <>
          <Row label="Report a problem" stack><TextInput ariaLabel="Report reason" value={reason} onChange={setReason} placeholder="What's wrong with it?" /></Row>
          <Row><Button kind="gray" size="sm" icon={<Flag size={13} />} disabled={busy || !reason.trim()} onClick={() => void act(async () => { await reportPlugin(m.id, reason.trim()); setReason(""); return "Report submitted for review"; })}>Report</Button></Row>
        </>}
      </>}
      {msg && <Row><span className={`agents-check__msg${msg.ok ? " is-ok" : " is-bad"}`} data-market-msg>{msg.text}</span></Row>}
    </Group>
  );
}
