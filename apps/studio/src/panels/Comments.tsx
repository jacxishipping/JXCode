import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CornerDownRight, MessageSquare, RotateCcw, Trash2 } from "lucide-react";
import { create } from "zustand";
import { findNode, type CommentAuthor, type CommentThread, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Sheet } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { avatarOf, useAccount } from "../account/cloud.ts";

/**
 * v1.3c comments. Threads pinned to a layer (or a whole page), with replies, @mentions (by email) and resolve.
 * They live in the project, so they sync through Wren Cloud and live editing like everything else, viewers can
 * comment too, and exports leave them out.
 */
export const useCommentsUI = create<{ focus: string | null }>(() => ({ focus: null }));
export const openComments = (focus: string | null = null) => { useCommentsUI.setState({ focus }); useStudio.getState().setSheet("comments"); };

const uid = () => `cm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const MENTION = /@([^\s@,;]+@[^\s@,;]+\.[A-Za-z]{2,})/g;
const mentionsIn = (t: string) => [...t.matchAll(MENTION)].map((m) => m[1]!.toLowerCase());
export const openThreads = (p: Project | null | undefined) => (p?.comments ?? []).filter((c) => !c.resolved);

function me(): CommentAuthor {
  const u = useAccount.getState().user;
  return u ? { uid: u.id, name: u.name || u.email, email: u.email, ...(avatarOf(u) ? { picture: avatarOf(u) } : {}) } : { uid: "local", name: "You", email: "" };
}
const edit = (fn: (list: CommentThread[]) => CommentThread[]) => useStudio.getState().commit((p) => ({ ...p, comments: fn(p.comments ?? []) }));
const withMentions = (t: CommentThread): CommentThread => {
  const m = [...new Set([t.text, ...t.replies.map((r) => r.text)].flatMap(mentionsIn))];
  return m.length ? { ...t, mentions: m } : { ...t, mentions: undefined };
};
export function addThread(page: string, node: string | null, text: string): string {
  const id = uid();
  edit((l) => [...l, withMentions({ id, page, ...(node ? { node } : {}), author: me(), text: text.trim(), created: Date.now(), replies: [] })]);
  return id;
}
export const replyTo = (id: string, text: string) => edit((l) => l.map((t) => (t.id === id ? withMentions({ ...t, replies: [...t.replies, { id: uid(), author: me(), text: text.trim(), created: Date.now() }], resolved: undefined }) : t)));
export const setResolved = (id: string, on: boolean) => edit((l) => l.map((t) => (t.id === id ? { ...t, resolved: on ? { by: me().name, at: Date.now() } : undefined } : t)));
export const deleteThread = (id: string) => edit((l) => l.filter((t) => t.id !== id));
export const deleteReply = (id: string, rid: string) => edit((l) => l.map((t) => (t.id === id ? { ...t, replies: t.replies.filter((r) => r.id !== rid) } : t)));

const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : new Date(t).toLocaleDateString(); };
const mine = (a: CommentAuthor) => { const m = me(); return a.uid === m.uid || (!!a.email && a.email === m.email); };

export function CommentsSheet() {
  const open = useStudio((s) => s.sheet === "comments");
  const project = useStudio((s) => s.project);
  const pageId = useStudio((s) => s.pageId);
  const selectedId = useStudio((s) => s.selectedId);
  const focus = useCommentsUI((s) => s.focus);
  const [show, setShow] = useState<"open" | "resolved" | "all">("open");
  const [here, setHere] = useState(false);
  const [text, setText] = useState("");
  const list = useMemo(() => (project?.comments ?? []).filter((t) => (show === "all" || (show === "open" ? !t.resolved : !!t.resolved)) && (!here || t.page === pageId)).sort((a, b) => b.created - a.created), [project, show, here, pageId]);
  if (!project) return null;
  const page = project.pages.find((p) => p.id === pageId);
  const target = selectedId && page && findNode(project, selectedId) ? selectedId : null;
  const targetLabel = target ? labelOf(project, target) : `the ${page?.name ?? "page"} page`;
  const post = () => { if (!text.trim() || !page) return; const id = addThread(page.id, target, text); setText(""); useCommentsUI.setState({ focus: id }); };
  return (
    <Sheet open={open} onClose={() => useStudio.getState().setSheet(null)} title="Comments" tall>
      <div className="cmts" data-comments>
        <div className="cmts__new">
          <span className="hint">On {targetLabel}</span>
          <textarea className="input" rows={2} aria-label="New comment" placeholder="Add a comment… @name@email.com to mention someone" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) post(); }} />
          <Button kind="filled" size="sm" icon={<MessageSquare size={14} strokeWidth={2.6} />} disabled={!text.trim()} onClick={post}>Comment</Button>
        </div>
        <div className="chips" role="radiogroup" aria-label="Show">
          {(["open", "resolved", "all"] as const).map((k) => <button key={k} type="button" className={`chip${show === k ? " is-on" : ""}`} onClick={() => setShow(k)}>{k === "open" ? `Open ${openThreads(project).length}` : k === "resolved" ? "Resolved" : "All"}</button>)}
          <button type="button" className={`chip${here ? " is-on" : ""}`} onClick={() => setHere(!here)}>This page</button>
        </div>
        {!list.length && <p className="hint pad">{show === "open" ? "No open comments. Select a layer and write one: it's pinned there for everyone in the project." : "Nothing here."}</p>}
        {list.map((t) => <Thread key={t.id} t={t} project={project} focused={focus === t.id} />)}
      </div>
    </Sheet>
  );
}

function labelOf(p: Project, id: string): string {
  const hit = findNode(p, id);
  if (!hit) return "a layer that was removed";
  const n = hit.node;
  const txt = typeof n.props.text === "string" ? n.props.text.replace(/<[^>]+>/g, "").slice(0, 28) : "";
  return txt ? `“${txt}”` : n.name || (n.type === "html.element" ? `<${String(n.props.tag ?? "div")}>` : n.type.split(".").pop() ?? "layer");
}

function Thread({ t, project, focused }: { t: CommentThread; project: Project; focused: boolean }) {
  const [reply, setReply] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [focused]);
  const page = project.pages.find((p) => p.id === t.page);
  const go = () => { if (!page) return; useStudio.setState({ pageId: page.id, selectedId: t.node && findNode(project, t.node) ? t.node : null }); useCommentsUI.setState({ focus: t.id }); };
  const me0 = me();
  const mentioned = !!me0.email && (t.mentions ?? []).includes(me0.email.toLowerCase());
  return (
    <div ref={ref} className={`cmt${focused ? " is-focus" : ""}${t.resolved ? " is-resolved" : ""}`} data-thread={t.id}>
      <div className="cmt__head">
        <Face a={t.author} />
        <span className="cmt__who"><strong>{t.author.name}</strong><span className="hint">{ago(t.created)}</span></span>
        {mentioned && <em className="pill pill--blue">Mentions you</em>}
        <button type="button" className="cmt__where" onClick={go} title="Show it on the canvas">{page?.name ?? "Removed page"}{t.node ? ` · ${labelOf(project, t.node)}` : ""}</button>
      </div>
      <p className="cmt__text">{highlight(t.text)}</p>
      {t.replies.map((r) => (
        <div key={r.id} className="cmt__reply" data-reply={r.id}>
          <CornerDownRight size={13} strokeWidth={2.2} />
          <Face a={r.author} small />
          <span className="cmt__body"><strong>{r.author.name}</strong> <span className="hint">{ago(r.created)}</span><span className="cmt__text">{highlight(r.text)}</span></span>
          {mine(r.author) && <button type="button" className="cmt__x" title="Delete reply" onClick={() => deleteReply(t.id, r.id)}><Trash2 size={12} /></button>}
        </div>
      ))}
      <form className="cmt__replybox" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) { replyTo(t.id, reply); setReply(""); } }}>
        <input className="input" aria-label={`Reply to ${t.author.name}`} placeholder="Reply…" value={reply} onChange={(e) => setReply(e.target.value)} />
        {t.resolved
          ? <Button kind="gray" size="sm" icon={<RotateCcw size={13} strokeWidth={2.4} />} onClick={() => setResolved(t.id, false)}>Reopen</Button>
          : <Button kind="tinted" size="sm" icon={<Check size={13} strokeWidth={2.6} />} onClick={() => setResolved(t.id, true)}>Resolve</Button>}
        {mine(t.author) && <Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} title="Delete thread" onClick={() => deleteThread(t.id)} />}
      </form>
      {t.resolved && <p className="hint">Resolved by {t.resolved.by} · {ago(t.resolved.at)}</p>}
    </div>
  );
}
const highlight = (text: string) => text.split(MENTION).map((part, i) => (i % 2 ? <span key={i} className="cmt__at">@{part}</span> : part));
function Face({ a, small }: { a: CommentAuthor; small?: boolean }) {
  return a.picture ? <img className={`cmt__face${small ? " cmt__face--s" : ""}`} src={a.picture} alt="" referrerPolicy="no-referrer" /> : <span className={`cmt__face cmt__face--l${small ? " cmt__face--s" : ""}`}>{(a.name || "?").slice(0, 1).toUpperCase()}</span>;
}
