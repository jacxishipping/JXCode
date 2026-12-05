import { savedModelList } from "../agent/agent.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as React from "react";
import { ArrowUp, Check, ChevronDown, ChevronLeft, CircleAlert, Copy, Download, Eye, EyeOff, ImagePlus, KeyRound, LoaderCircle, Maximize2, Minimize2, MessageSquarePlus, Plus, Settings2, ShieldCheck, Sparkles, Square, Trash2, X } from "lucide-react";
import { useStudio } from "../state.ts";
import { Button, IconButton, Select, Stepper, TextInput } from "../ui/kit.tsx";
import { PROVIDERS, providerById } from "../agent/llm.ts";
import { QUICK, addSkill, answer, ask, chatUsage, effortFor, loadChats, loadModels, newChat, refreshKeys, removeChat, removeSkill, renameChat, saveSettings, seesPictures, setKey, signInOpenRouter, stop, switchChat, useAgent, type ChatItem } from "../agent/agent.ts";
import { makesImages } from "../agent/llm.ts";
import { assetRef, updateProps, updateStyle } from "../../../../packages/core/src/index.ts";
import { fromFile, type Pic } from "../agent/images.ts";

/** v2.2a JXCode Agent: a docked chat (a sheet on phones) where your own model builds with Wren's tools. */
export function AgentPane({ onClose }: { onClose: () => void }) {
  const project = useStudio((s) => s.project);
  const { settings, hasKey, running, chats } = useAgent();
  const items = project ? chats[project.id] ?? [] : [];
  const provider = providerById(settings.provider) ?? PROVIDERS[0]!;
  const ready = provider.auth === "none" || !!hasKey[provider.id];
  const [view, setView] = useState<"chat" | "model">("chat");
  useEffect(() => { void refreshKeys(); }, []);
  useEffect(() => { if (project) void loadChats(project.id); }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // v2.4b: drag the left edge (desktop) or the top grip (phones) to any size; remembered.
  const [w, setW] = useState(() => Number(localStorage.getItem("wren.agent.w")) || 420);
  const [h, setH] = useState(() => Number(localStorage.getItem("wren.agent.h")) || 0);
  const phone = typeof window !== "undefined" && window.innerWidth < 760;
  const maxW = () => Math.max(320, window.innerWidth - 80);
  const size = (nw: number) => { const v = Math.round(Math.max(320, Math.min(maxW(), nw))); setW(v); localStorage.setItem("wren.agent.w", String(v)); };
  const sizeH = (nh: number) => { const v = Math.round(Math.max(240, Math.min(window.innerHeight - 40, nh))); setH(v); localStorage.setItem("wren.agent.h", String(v)); };
  const grab = (e: React.PointerEvent) => {
    e.preventDefault(); const sx = e.clientX, sy = e.clientY, w0 = w, h0 = h || Math.min(window.innerHeight * 0.78, 680);
    const el = e.currentTarget as HTMLElement; const pid = e.pointerId;
    try { el.setPointerCapture(pid); } catch { /* synthetic */ }
    // Capture phase: the canvas stops some pointer events from bubbling, so listen before it can.
    const mv = (ev: PointerEvent) => { ev.preventDefault(); if (phone) sizeH(h0 + (sy - ev.clientY)); else size(w0 + (sx - ev.clientX)); };
    const up = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); try { el.releasePointerCapture(pid); } catch { /* gone */ } document.body.classList.remove("is-resizing"); };
    document.body.classList.add("is-resizing");
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  };
  const wide = w >= Math.min(maxW(), 760);
  useEffect(() => { if (!ready && Object.keys(hasKey).length) setView("model"); }, [ready, hasKey]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !running) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, running]);
  return (
    <aside className="agent glass" role="complementary" aria-label="JXCode Agent" data-agent style={phone ? (h ? { height: h } : undefined) : { width: Math.min(w, maxW()) }}>
      <div className="agent__grip" role="separator" aria-orientation={phone ? "horizontal" : "vertical"} aria-label="Resize the agent panel" title="Drag to resize (double-click: wide / narrow)" data-agent-grip
        onPointerDown={grab} onDoubleClick={() => (phone ? sizeH(h && h > window.innerHeight * 0.8 ? window.innerHeight * 0.6 : window.innerHeight - 40) : size(wide ? 420 : Math.min(maxW(), 960)))}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") size(w + 40); if (e.key === "ArrowRight") size(w - 40); }} tabIndex={0} />
      <header className="agent__head">
        {view === "model" && ready
          ? <button type="button" className="agent__back" onClick={() => setView("chat")}><ChevronLeft size={18} strokeWidth={2.6} />Chat</button>
          : <ChatPicker />}
        <div className="agent__tools">
          {view === "chat" && <button type="button" className="agent__model" title="Model + settings" onClick={() => setView("model")}>{seesPictures(settings).on ? <Eye size={12} strokeWidth={2.6} aria-label="Sees pictures" data-agent-sees /> : <EyeOff size={12} strokeWidth={2.6} aria-label="Can't see pictures" />}{provider.name.replace(/ \(.*\)$/, "")}{settings.model ? ` · ${short(settings.model)}` : ""}<Settings2 size={13} strokeWidth={2.4} /></button>}
          {view === "chat" && !running && <IconButton title="New chat" onClick={newChat}><MessageSquarePlus size={15} strokeWidth={2.3} /></IconButton>}
          {!phone && <IconButton title={wide ? "Narrower" : "Wider"} onClick={() => size(wide ? 420 : Math.min(maxW(), 960))}>{wide ? <Minimize2 size={15} strokeWidth={2.3} /> : <Maximize2 size={15} strokeWidth={2.3} />}</IconButton>}
          <IconButton title="Close (Esc)" onClick={onClose}><X size={16} strokeWidth={2.6} /></IconButton>
        </div>
      </header>
      {view === "model" ? <ModelSettings onDone={() => setView("chat")} /> : <Chat items={items} running={running} ready={ready} onSetup={() => setView("model")} />}
    </aside>
  );
}
const short = (m: string) => (m.includes("/") ? m.split("/").pop()! : m).slice(0, 26);

function Chat({ items, running, ready, onSetup }: { items: ChatItem[]; running: boolean; ready: boolean; onSetup: () => void }) {
  const [text, setText] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const [drag, setDrag] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { settings } = useAgent();
  const addFiles = async (files: Iterable<File>) => {
    const got: Pic[] = [];
    for (const f of files) { const p = await fromFile(f).catch(() => null); if (p) got.push(p); }
    if (got.length) setPics((x) => [...x, ...got].slice(0, 6));
  };
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [items.length, running]);
  const send = (t = text) => { if ((!t.trim() && !pics.length) || running) return; if (!ready) { onSetup(); return; } setText(""); const im = pics; setPics([]); void ask(t, im.length ? { images: im } : {}); };
  const groups = useMemo(() => group(items), [items]);
  return (
    <>
      <div className="agent__scroll" ref={scroller}>
        {!items.length && (
          <div className="agent__empty">
            <p className="agent__hello">Tell me what to build or change. I use the same tools you do, and every change is in Undo.</p>
            <div className="agent__chips">
              {QUICK.map((q) => <button key={q.id} type="button" className="agent__chip" onClick={() => { if (q.prompt.endsWith(": ")) { setText(q.prompt); input.current?.focus(); } else send(q.prompt); }}>{q.label}</button>)}
              {settings.skills.map((s) => <button key={s.id} type="button" className="agent__chip agent__chip--mine" title={s.prompt} onClick={() => send(s.prompt)}>{s.name}</button>)}
            </div>
          </div>
        )}
        {groups.map((g) => g.kind === "tools" ? <ToolGroup key={g.id} items={g.items} /> : <Bubble key={g.item.id} item={g.item} />)}
        {running && <div className="agent__working"><LoaderCircle size={15} className="spin" />Working…</div>}
      </div>
      <form className={`agent__compose${drag ? " is-drop" : ""}`} onSubmit={(e) => { e.preventDefault(); send(); }}
        onDragOver={(e) => { if ([...e.dataTransfer.items].some((i) => i.kind === "file")) { e.preventDefault(); setDrag(true); } }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(e.dataTransfer.files); }}>
        {pics.length > 0 && (
          <div className="agent__pics" data-agent-pics>
            {pics.map((p, i) => (
              <span key={i} className="agent__pic"><img src={`data:${p.mime};base64,${p.data}`} alt={`Picture ${i + 1}`} />
                <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => setPics((x) => x.filter((_, j) => j !== i))}><X size={11} strokeWidth={3} /></button></span>
            ))}
          </div>
        )}
        <input ref={file} type="file" accept="image/*" multiple hidden data-agent-file onChange={(e) => { void addFiles(e.target.files ?? []); e.target.value = ""; }} />
        <button type="button" className="agent__attach" title="Add a picture (or paste / drop one)" aria-label="Add a picture" onClick={() => file.current?.click()}><ImagePlus size={17} strokeWidth={2.3} /></button>
        <textarea onPaste={(e) => { const fs = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/")); if (fs.length) { e.preventDefault(); void addFiles(fs); } }} ref={input} className="agent__input" value={text} rows={2} placeholder={ready ? "Build a pricing page with three plans…" : "Pick a model first"} aria-label="Message JXCode Agent"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {running
          ? <button type="button" className="agent__send agent__send--stop" title="Stop" onClick={stop}><Square size={14} strokeWidth={3} fill="currentColor" /></button>
          : <button type="submit" className="agent__send" title="Send (Enter)" disabled={!text.trim() && !pics.length}><ArrowUp size={17} strokeWidth={2.8} /></button>}
      </form>
    </>
  );
}

type G = { kind: "one"; item: ChatItem } | { kind: "tools"; id: string; items: Extract<ChatItem, { kind: "tool" }>[] };
/** Runs of tool calls fold into one row ("Looked at 3 things, made 2 changes"). */
function group(items: ChatItem[]): G[] {
  const out: G[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.kind === "tool") { if (last?.kind === "tools") last.items.push(it); else out.push({ kind: "tools", id: it.id, items: [it] }); }
    else out.push({ kind: "one", item: it });
  }
  return out;
}

function ToolGroup({ items }: { items: Extract<ChatItem, { kind: "tool" }>[] }) {
  const [open, setOpen] = useState(false);
  const edits = items.filter((i) => i.edits).length, reads = items.length - edits;
  const failed = items.filter((i) => i.status === "error").length;
  const busy = items.some((i) => i.status === "running");
  const label = [reads && `looked at ${reads} thing${reads === 1 ? "" : "s"}`, edits && `made ${edits} change${edits === 1 ? "" : "s"}`].filter(Boolean).join(", ");
  return (
    <div className={`agent__toolgroup${failed ? " agent__toolgroup--warn" : ""}`}>
      <button type="button" className="agent__toolsum" aria-expanded={open} onClick={() => setOpen(!open)}>
        {busy ? <LoaderCircle size={13} className="spin" /> : failed ? <CircleAlert size={13} strokeWidth={2.6} /> : <Check size={13} strokeWidth={3} />}
        <span>{label.charAt(0).toUpperCase() + label.slice(1)}{failed ? ` (${failed} didn't work)` : ""}</span>
      </button>
      {open && <ul className="agent__toollist">{items.map((i) => <li key={i.id} className={`agent__tool agent__tool--${i.status}`} title={i.summary}><span className="agent__toolname">{i.edits ? "✎" : <Eye size={11} strokeWidth={2.6} />} {i.title}</span>{i.summary && <span className="agent__toolsumm">{i.summary}</span>}</li>)}</ul>}
    </div>
  );
}

/** v2.4b: saved chats for this project: switch, rename (double-click), delete. */
function ChatPicker() {
  const project = useStudio((x) => x.project);
  const { saved, current, running } = useAgent();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const list = project ? saved[project.id] ?? [] : [];
  const cur = project ? list.find((x) => x.id === current[project.id]) : undefined;
  const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  return (
    <div className="agent__chats">
      <button type="button" className="agent__title agent__title--btn" aria-expanded={open} aria-haspopup="menu" disabled={running} onClick={() => setOpen(!open)} data-agent-chats>
        <MessageSquarePlus size={16} /><span>{cur?.title ?? "JXCode Agent"}</span><ChevronDown size={14} />
      </button>
      {open && (
        <div className="agent__chatlist" role="menu" onMouseLeave={() => setEdit(null)}>
          <button type="button" role="menuitem" className="agent__chatrow agent__chatrow--new" onClick={() => { newChat(); setOpen(false); }}><Plus size={14} strokeWidth={2.6} />New chat</button>
          {!list.length && <p className="agent__hint">Chats are saved on this device, per project.</p>}
          {list.map((c) => (
            <div key={c.id} className={`agent__chatrow${c.id === cur?.id ? " is-on" : ""}`}>
              {edit === c.id
                ? <input className="agent__text" autoFocus defaultValue={c.title} aria-label="Chat name" onKeyDown={(e) => { if (e.key === "Enter") { void renameChat(c.id, (e.target as HTMLInputElement).value); setEdit(null); } if (e.key === "Escape") setEdit(null); }} onBlur={(e) => { void renameChat(c.id, e.target.value); setEdit(null); }} />
                : <button type="button" role="menuitem" className="agent__chatname" title="Double-click to rename" onDoubleClick={() => setEdit(c.id)} onClick={() => { void switchChat(c.id); setOpen(false); }}>{c.title}<span>{ago(c.updated)}</span></button>}
              <IconButton title={`Delete "${c.title}"`} onClick={() => void removeChat(c.id)}><Trash2 size={13} strokeWidth={2.3} /></IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Tiny Markdown for replies: headings, lists, code, bold, italics, inline code, links. No HTML is ever trusted. */
function Md({ text }: { text: string }) {
  const inline = (t: string, k: string): ReactNodeLike[] => {
    const out: ReactNodeLike[] = []; let i = 0, n = 0;
    const re = /(\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))/g;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      if (m.index > i) out.push(t.slice(i, m.index));
      const key = `${k}-${n++}`;
      out.push(m[2] ? <strong key={key}>{m[2]}</strong> : m[3] ? <code key={key}>{m[3]}</code> : m[4] ? <em key={key}>{m[4]}</em> : <a key={key} href={m[6]} target="_blank" rel="noreferrer">{m[5]}</a>);
      i = m.index + m[0].length;
    }
    if (i < t.length) out.push(t.slice(i));
    return out;
  };
  const blocks: ReactNodeLike[] = []; const lines = text.split("\n"); let li: string[] = [], ol = false;
  const flush = () => { if (li.length) { const L = ol ? "ol" : "ul"; blocks.push(<L key={`l${blocks.length}`}>{li.map((x, j) => <li key={j}>{inline(x, `l${blocks.length}-${j}`)}</li>)}</L>); li = []; } };
  for (let j = 0; j < lines.length; j++) {
    const ln = lines[j]!;
    if (ln.startsWith("```")) { flush(); const code: string[] = []; for (j++; j < lines.length && !lines[j]!.startsWith("```"); j++) code.push(lines[j]!); blocks.push(<pre key={`c${j}`}><code>{code.join("\n")}</code></pre>); continue; }
    const b = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(ln);
    if (b) { if (li.length && ol !== !!b[1]) flush(); ol = !!b[1]; li.push(b[2]!); continue; }
    flush();
    const hd = /^(#{1,4})\s+(.*)$/.exec(ln);
    if (hd) blocks.push(<p key={`h${j}`} className="agent__h">{inline(hd[2]!, `h${j}`)}</p>);
    else if (ln.trim()) blocks.push(<p key={`p${j}`}>{inline(ln, `p${j}`)}</p>);
  }
  flush();
  return <>{blocks}</>;
}
type ReactNodeLike = React.ReactNode;

function PictureCard({ item }: { item: Extract<ChatItem, { kind: "image" }> }) {
  const sel = useStudio((x) => x.selectedId);
  const use = () => {
    const st = useStudio.getState(); const id = st.selectedId; if (!id || !item.assetId) return;
    const find = (n: { id: string; type: string; children?: unknown[] }): { id: string; type: string } | null => n.id === id ? n : ((n.children ?? []) as typeof n[]).map(find).find(Boolean) ?? null;
    const node = st.project?.pages.map((pg) => find(pg.root as never)).find(Boolean);
    const ref = assetRef(item.assetId);
    st.commit((q) => (node?.type === "element.image" ? updateProps(q, id, { src: ref }) : updateStyle(q, id, { backgroundImage: ref })));
    st.flash(node?.type === "element.image" ? "Picture placed" : "Set as the layer's background");
  };
  return (
    <figure className="agent__picture" data-agent-picture>
      <img src={item.src} alt={item.prompt ?? "AI picture"} />
      <figcaption>
        <span>{item.assetId ? "Saved in Assets" : "Picture"}</span>
        {item.assetId && <Button kind="tinted" size="sm" disabled={!sel} onClick={use}>{sel ? "Use on selected layer" : "Select a layer to use it"}</Button>}
        <a className="agent__iconlink" href={item.src} download={`${(item.prompt ?? "ai-image").slice(0, 30).replace(/[^\w-]+/g, "-")}.png`} title="Download" aria-label="Download picture"><Download size={14} strokeWidth={2.4} /></a>
      </figcaption>
    </figure>
  );
}
const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

function Bubble({ item }: { item: ChatItem }) {
  if (item.kind === "image") return <PictureCard item={item} />;
  if (item.kind === "approve") return (
    <div className={`agent__approve agent__approve--${item.state}`} data-agent-approve>
      <span><ShieldCheck size={15} strokeWidth={2.4} />{item.text}</span>
      {item.state === "pending"
        ? <span className="agent__row"><Button kind="filled" size="sm" onClick={() => answer(item.id, true)}>Approve</Button><Button kind="plain" size="sm" onClick={() => answer(item.id, false)}>Not now</Button></span>
        : <em>{item.state === "yes" ? "Approved" : "Not done"}</em>}
    </div>
  );
  if (item.kind === "usage") return <div className="agent__usage" title="Tokens this request used (sent / written / reused from cache)">{k(item.input)} in · {k(item.output)} out{item.cached ? ` · ${k(item.cached)} cached` : ""} · {item.turns} step{item.turns === 1 ? "" : "s"}</div>;
  if (item.kind === "agent") return <div className="agent__msg agent__msg--md"><Md text={item.text} /><button type="button" className="agent__copy" title="Copy" aria-label="Copy reply" onClick={() => void navigator.clipboard?.writeText(item.text)}><Copy size={12} strokeWidth={2.4} /></button></div>;
  if (item.kind === "user") return <div className="agent__msg agent__msg--me">{item.images?.length ? <span className="agent__msgpics">{item.images.map((src, i) => <img key={i} src={src} alt={`Picture ${i + 1}`} />)}</span> : null}{item.text}</div>;
  if (item.kind === "note") return <div className={`agent__note agent__note--${item.tone}`}>{item.tone === "error" && <CircleAlert size={14} strokeWidth={2.6} />}{item.text}</div>;
  return null;
}

function ModelSettings({ onDone }: { onDone: () => void }) {
  const { settings, hasKey } = useAgent();
  const p = providerById(settings.provider) ?? PROVIDERS[0]!;
  const [key, setKeyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [models, setModels] = useState<string[]>(() => savedModelList(settings.provider));
  const [skillName, setSkillName] = useState(""), [skillPrompt, setSkillPrompt] = useState("");
  const ready = p.auth === "none" || !!hasKey[p.id];
  useEffect(() => { setModels(savedModelList(p.id)); setErr(""); setKeyText(""); }, [p.id]);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const fetchModels = () => run(async () => { const m = await loadModels(); setModels(m); if (!settings.model && m[0]) saveSettings({ model: p.suggest.find((x) => m.includes(x)) ?? m[0] }); });
  return (
    <div className="agent__scroll agent__settings">
      <p className="agent__lead">Connect your own model to build with JXCode. Keys stay encrypted on this device.</p>
      <div className="agent__label">Service</div>
      <div className="agent__providers" role="radiogroup" aria-label="AI service">
        {PROVIDERS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === p.id} className={`agent__prov${x.id === p.id ? " is-on" : ""}`} onClick={() => saveSettings({ provider: x.id })}>
            <span>{x.name}</span>{(x.auth === "none" || hasKey[x.id]) && <Check size={12} strokeWidth={3} />}
          </button>
        ))}
      </div>
      <p className="agent__hint">{p.note}</p>

      {p.auth === "oauth" && (
        <div className="agent__row">
          {hasKey[p.id]
            ? <><span className="agent__ok"><Check size={14} strokeWidth={3} />Signed in to {p.name}</span><Button kind="plain" size="sm" onClick={() => void setKey(p.id, undefined)}>Sign out</Button></>
            : <Button kind="filled" size="sm" disabled={busy} icon={<KeyRound size={14} strokeWidth={2.6} />} onClick={() => run(async () => { await signInOpenRouter(); })}>Sign in with {p.name}</Button>}
        </div>
      )}
      {(p.auth === "key" || (p.auth === "oauth" && !hasKey[p.id])) && (
        <div className="agent__field">
          <div className="agent__label">{p.auth === "oauth" ? "…or paste a key" : "API key"}{p.keyUrl && <a className="agent__link" href={p.keyUrl} target="_blank" rel="noreferrer">Get a key</a>}</div>
          <div className="agent__row">
            <input className="agent__text" type="password" autoComplete="off" spellCheck={false} placeholder={hasKey[p.id] ? "Saved on this device (paste to replace)" : "sk-…"} value={key} onChange={(e) => setKeyText(e.target.value)} aria-label={`${p.name} key`} />
            <Button kind="tinted" size="sm" disabled={!key.trim() || busy} onClick={() => run(async () => { await setKey(p.id, key); setKeyText(""); })}>Save</Button>
            {hasKey[p.id] && p.auth === "key" && <Button kind="plain" size="sm" onClick={() => void setKey(p.id, undefined)}>Remove</Button>}
          </div>
        </div>
      )}
      {(p.id === "custom" || p.local) && (
        <div className="agent__field">
          <div className="agent__label">Address</div>
          <input className="agent__text" list="agent-bases" placeholder={p.base || "https://…/v1"} value={settings.base} onChange={(e) => saveSettings({ base: e.target.value })} aria-label="API address" />
          <datalist id="agent-bases">{(settings.recentBases ?? []).map((b) => <option key={b} value={b} />)}</datalist>
          <p className="agent__hint">Saved on this device for {p.name}: it comes back every time you pick it.</p>
        </div>
      )}
      <div className="agent__field">
        <div className="agent__label">Model<button type="button" className="agent__link" disabled={busy || !ready} onClick={fetchModels}>{busy ? "Loading…" : "Load the list"}</button></div>
        {models.length
          ? <Select ariaLabel="Model" value={settings.model} onChange={(v) => saveSettings({ model: v })} options={[...new Set([...p.suggest.filter((m) => models.includes(m)), ...models])].map((m) => ({ value: m, label: m }))} />
          : <input className="agent__text" list="agent-models" placeholder={p.suggest[0] ?? "model id"} value={settings.model} onChange={(e) => saveSettings({ model: e.target.value })} aria-label="Model" />}
        <datalist id="agent-models">{p.suggest.map((m) => <option key={m} value={m} />)}</datalist>
        <p className="agent__hint">Works best with strong tool-using models (Claude Sonnet, GPT-5, Gemini Pro, DeepSeek, Qwen3 Coder). Small local models can get lost on big jobs.</p>
      </div>
      <VisionRow />
      <EffortRow />
      <PictureRow models={models} />
      <div className="agent__row agent__row--between"><div className="agent__label">Lean context (fewer tokens)</div><button type="button" role="switch" aria-checked={settings.lean !== false} aria-label="Lean context" className={`agent__switch${settings.lean !== false ? " is-on" : ""}`} onClick={() => saveSettings({ lean: settings.lean === false })}><span /></button></div>
      <p className="agent__hint">Older steps shrink and long chats drop old tool output. Claude + Gemini also reuse a cached prefix, so each step after the first costs much less.</p>
      {err && <p className="agent__note agent__note--error"><CircleAlert size={14} strokeWidth={2.6} />{err}</p>}

      <div className="agent__label">Your instructions (sent with every request)</div>
      <TextInput multiline rows={3} value={settings.instructions} onChange={(v) => saveSettings({ instructions: v })} placeholder="e.g. Our brand is calm and minimal. Always write in British English." ariaLabel="Your instructions" />
      <div className="agent__row agent__row--between"><div className="agent__label">Steps per request</div><Stepper value={settings.maxTurns} min={5} max={120} step={5} onChange={(v) => saveSettings({ maxTurns: v })} /></div>

      <div className="agent__label">Skills (your own one-tap jobs)</div>
      {settings.skills.map((s) => <div key={s.id} className="agent__skill"><strong>{s.name}</strong><span>{s.prompt}</span><IconButton title={`Remove ${s.name}`} onClick={() => removeSkill(s.id)}><Trash2 size={14} strokeWidth={2.3} /></IconButton></div>)}
      <div className="agent__skillnew">
        <input className="agent__text" placeholder="Name, e.g. Add a blog" value={skillName} onChange={(e) => setSkillName(e.target.value)} aria-label="Skill name" />
        <TextInput multiline rows={2} value={skillPrompt} onChange={setSkillPrompt} placeholder="What it should do, written like a request" ariaLabel="Skill prompt" />
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} disabled={!skillName.trim() || !skillPrompt.trim()} onClick={() => { addSkill(skillName, skillPrompt); setSkillName(""); setSkillPrompt(""); }}>Add skill</Button>
      </div>
      <div className="agent__done"><Button kind="filled" wide disabled={!ready || !settings.model && !p.suggest[0]} onClick={onDone}>Start chatting</Button></div>
    </div>
  );
}

/** v2.3d: pictures (screenshots + attachments) per model: Wren guesses, the person can say otherwise. */
function VisionRow() {
  const { settings } = useAgent();
  const now = seesPictures({ ...settings, vision: "auto" });
  return (
    <div className="agent__field">
      <div className="agent__row agent__row--between">
        <div className="agent__label">Can see pictures</div>
        <Select ariaLabel="Can see pictures" value={settings.vision ?? "auto"} onChange={(v) => saveSettings({ vision: v as "auto" | "on" | "off" })}
          options={[{ value: "auto", label: `Auto (${now.on ? "yes" : "no"})` }, { value: "on", label: "Yes" }, { value: "off", label: "No" }]} />
      </div>
      <p className="agent__hint">{now.learned ? "This model declined a picture, so JXCode stopped sending them. " : ""}Enable pictures to let the agent check its work and read screenshots you attach.</p>
    </div>
  );
}

/** v2.4b: thinking effort, only for models that can think (their service's list says so, or Wren knows the model). */
function EffortRow() {
  const { settings } = useAgent();
  const e = effortFor(settings);
  if (e.support === "no") return e.refused ? <p className="agent__hint">This model declined the reasoning setting, so JXCode stopped sending it.</p> : null;
  const gpt5 = /gpt-5/i.test(settings.model);
  return (
    <div className="agent__field">
      <div className="agent__row agent__row--between">
        <div className="agent__label">Thinking effort</div>
        <Select ariaLabel="Thinking effort" value={settings.effort ?? "auto"} onChange={(v) => saveSettings({ effort: v as typeof settings.effort })}
          options={[{ value: "auto", label: "Model default" }, ...(gpt5 ? [{ value: "minimal", label: "Minimal (fastest)" }] : []), { value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High (best, slower)" }]} />
      </div>
      <p className="agent__hint">{e.support === "yes" ? "Higher reasoning effort can help with complex tasks and uses more tokens." : "Reasoning support is unknown. JXCode will stop sending this setting if the model declines it."}</p>
    </div>
  );
}
/** v2.4f: the person picks the picture model: any connected service, any model from its own list. */
function PictureRow({ models }: { models: string[] }) {
  const { settings, hasKey } = useAgent();
  const cur = providerById(settings.provider) ?? PROVIDERS[0]!;
  const off = settings.imageModel === "none";
  const picked = settings.imageModel.includes("|") ? (settings.imageModel.split("|") as [string, string]) : null;
  const [svcPick, setSvcPick] = useState(picked?.[0] ?? cur.id);
  const [more, setMore] = useState<string[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  useEffect(() => { setSvcPick(picked?.[0] ?? cur.id); }, [picked?.[0], cur.id]);
  useEffect(() => { setMore([]); setErr(""); }, [svcPick]);
  const svc = providerById(svcPick) ?? cur;
  const ready = svc.auth === "none" || !!hasKey[svc.id];
  const usable = PROVIDERS.filter((x) => x.id === cur.id || hasKey[x.id] || x.auth === "none");
  const list = [...new Set([...(svc.id === cur.id ? models : []), ...savedModelList(svc.id), ...more])];
  const draws = list.filter((m) => makesImages(m)), rest = list.filter((m) => !makesImages(m));
  const model = picked && picked[0] === svc.id ? picked[1] : "";
  const set = (m: string) => saveSettings({ imageModel: m ? `${svc.id}|${m}` : "" });
  const load = async () => { setBusy(true); setErr(""); try { setMore(await loadModels(svc.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const chatDraws = !picked && !off && !!settings.model && makesImages(settings.model);
  return (
    <div className="agent__field" data-picture-model>
      <div className="agent__row agent__row--between">
        <div className="agent__label">Picture model</div>
        <Select ariaLabel="Picture service" value={off ? "none" : svc.id} onChange={(v) => { if (v === "none") saveSettings({ imageModel: "none" }); else { setSvcPick(v); if (off || (picked && picked[0] !== v)) saveSettings({ imageModel: "" }); } }}
          options={[...usable.map((x) => ({ value: x.id, label: x.name })), { value: "none", label: "Don't make pictures" }]} />
      </div>
      {!off && <>
        <div className="agent__row">
          {list.length
            ? <Select ariaLabel="Picture model" value={model} onChange={set}
                options={[{ value: "", label: "Choose a model…" }, ...draws.map((m) => ({ value: m, label: `🎨 ${m}` })), ...rest.map((m) => ({ value: m, label: m }))]} />
            : <input className="agent__text" placeholder={ready ? "Load the list, or type a model id" : `Connect ${svc.name} first (pick it under Service)`} value={model} onChange={(e) => set(e.target.value.trim())} aria-label="Picture model" />}
          <button type="button" className="agent__link" aria-label="Load picture models" disabled={busy || !ready} onClick={() => void load()}>{busy ? "Loading…" : list.length ? "Reload" : "Load models"}</button>
        </div>
        {err && <p className="agent__note agent__note--error"><CircleAlert size={14} strokeWidth={2.6} />{err}</p>}
      </>}
      <p className="agent__hint">{off ? "Image generation is off." : model ? `${model} generates images and saves them in Assets for export.` : chatDraws ? `${settings.model} generates images until you choose another model.` : "Choose an image model from the service's list. JXCode will ask you to choose one when needed."}</p>
    </div>
  );
}
