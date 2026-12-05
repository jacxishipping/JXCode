import { useEffect, useState } from "react";
import { Sparkles, TriangleAlert, Wand2 } from "lucide-react";
import { createProject, type Node, type Project } from "../../../../packages/core/src/index.ts";
import { Button, TextInput } from "../ui/kit.tsx";
import { ComingSoon } from "../ui/ComingSoon.tsx";
import { useStudio } from "../state.ts";
import { signInToJxcode } from "../account/cloud.ts";
import { checkAi, convertReact, useAi, type Progress } from "../ai/wren-ai.ts";
import { useOwn } from "../ai/own-model.ts";
import { OwnModelRow } from "./OwnModelRow.tsx";

/**
 * v2.0d: React → layers with JXCode AI. Paste a component (or a whole page) and get real Wren blocks: sections,
 * headings, buttons, grids, ready for the native app too. Code components from an import can do the same.
 */
export function AiStatus() {
  const state = useAi((s) => s.state);
  const own = useOwn((s) => (s.on ? s.model : ""));
  useEffect(() => { void checkAi(); }, [own]);
  if (own) return <span className="pill pill--ai" data-ai="own"><Sparkles size={11} strokeWidth={2.6} /> {own}</span>;
  if (state === "on") return <span className="pill pill--ai" data-ai="on">JXCode AI</span>;
  if (state === "signed-out") return <button type="button" className="link-btn" data-ai="signed-out" onClick={() => void signInToJxcode().then(() => checkAi(true))}>Sign in to use JXCode AI</button>;
  if (state === "unknown") return null;
  return <ComingSoon title="JXCode AI is not configured on this server" />;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function AiPasteSheetBody({ onDone }: { onDone: () => void }) {
  const state = useAi((s) => s.state);
  const [code, setCode] = useState("");
  const [css, setCss] = useState("");
  const [prog, setProg] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState<{ index: number; message: string }[]>([]);
  const go = async () => {
    setBusy(true); setNote(""); setFailed([]); setProg(null);
    try {
      const r = await convertReact(code, css, setProg);
      if (r.nodes.length) {
        useStudio.getState().addNodes(r.nodes);
        const fx = r.repaired.links + r.repaired.icons;
        useStudio.getState().flash(`JXCode AI added ${plural(r.nodes.length, "section")}${fx ? ` · fixed ${[r.repaired.links ? plural(r.repaired.links, "link") : "", r.repaired.icons ? plural(r.repaired.icons, "icon") : ""].filter(Boolean).join(" + ")} from the code` : ""}${r.failed.length ? ` · ${r.failed.length} didn't convert` : ""}`);
      }
      setFailed(r.failed.map(({ index, message }) => ({ index, message })));
      if (r.unknown.length) setNote(`Kept as stacks (JXCode has no ${r.unknown.slice(0, 3).join(", ")} block)`);
      if (!r.failed.length) { setCode(""); setCss(""); onDone(); }
    } catch (e) { setNote((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="ai-paste" data-ai-paste>
      <p className="hint">Paste a React component or page. JXCode AI converts JSX, Tailwind, CSS modules, and inline styles into editable layers, one section at a time. <AiStatus /></p>
      <OwnModelRow />
      <TextInput ariaLabel="React code for JXCode AI" value={code} onChange={setCode} multiline rows={12} mono placeholder={'export default function Hero() {\n  return (\n    <section className="hero">…</section>\n  );\n}'} />
      <TextInput ariaLabel="CSS for JXCode AI (optional)" value={css} onChange={setCss} multiline rows={4} mono placeholder=".hero { padding: 96px 24px; }" />
      {prog && busy && <p className="hint" data-ai-progress>Converting section {Math.min(prog.done + 1, prog.total)} of {prog.total}…</p>}
      {failed.map((f) => <p key={f.index} className="hint hint--warn" data-ai-failed><TriangleAlert size={13} strokeWidth={2.6} /> Section {f.index + 1} didn't convert: {f.message}</p>)}
      {note && <p className="hint hint--warn">{note}</p>}
      <div className="html-import__go">
        <Button kind="filled" size="md" icon={<Wand2 size={16} strokeWidth={2.4} />} disabled={!code.trim() || busy || state !== "on"} onClick={() => void go()}>{busy ? "Converting…" : failed.length ? "Try again" : "Turn into layers"}</Button>
      </div>
    </div>
  );
}

/**
 * v2.7.5: the same converter from the home screen's Import button. JXCode AI converts first (the sheet shows the
 * progress), then a new project opens with the result as real layers.
 */
export function AiImportPane({ onDone }: { onDone: () => void }) {
  const state = useAi((s) => s.state);
  const [code, setCode] = useState("");
  const [css, setCss] = useState("");
  const [name, setName] = useState("");
  const [prog, setProg] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { void checkAi(); }, []);
  const go = async () => {
    setBusy(true); setErr(""); setProg(null);
    try {
      const r = await convertReact(code, css, setProg);
      if (!r.nodes.length) throw new Error(r.failed[0]?.message ?? "Nothing came back from JXCode AI");
      const st = useStudio.getState();
      st.open(createProject(name.trim() || "Made with JXCode AI", "typescript"));
      useStudio.getState().addNodes(r.nodes);
      useStudio.getState().flash(`JXCode AI made ${plural(r.nodes.length, "section")}${r.failed.length ? ` · ${r.failed.length} didn't convert` : ""}`);
      setCode(""); setCss(""); setName(""); onDone();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="import-sheet__pane ai-paste" data-ai-import>
      <p className="hint">JXCode AI turns your code into editable sections, headings, buttons, and grids in a new project. Large pages convert one section at a time. <AiStatus /></p>
      <OwnModelRow />
      <TextInput ariaLabel="Project name" value={name} onChange={setName} placeholder="Project name (optional)" />
      <TextInput ariaLabel="React code for JXCode AI" value={code} onChange={setCode} multiline rows={12} mono placeholder={'export default function Hero() {\n  return (\n    <section className="hero">…</section>\n  );\n}'} />
      <TextInput ariaLabel="CSS for JXCode AI (optional)" value={css} onChange={setCss} multiline rows={3} mono placeholder=".hero { padding: 96px 24px; }" />
      {prog && busy && <p className="hint" data-ai-progress>Converting section {Math.min(prog.done + 1, prog.total)} of {prog.total}…</p>}
      {err && <p className="hint hint--warn"><TriangleAlert size={13} strokeWidth={2.6} /> {err}</p>}
      <Button kind="filled" disabled={!code.trim() || busy || (state !== "on" && !useOwn.getState().on)} onClick={() => void go()}>{busy ? "Converting…" : "Create project"}</Button>
    </div>
  );
}

/** Swap one layer for several, in its place (one undo step). */
export function replaceLayer(p: Project, id: string, nodes: Node[]): Project {
  const fix = (n: Node): Node => {
    if (!n.children?.some((c) => c.id === id)) return n.children ? { ...n, children: n.children.map(fix) } : n;
    return { ...n, children: n.children.flatMap((c) => (c.id === id ? nodes : [fix(c)])) };
  };
  return { ...p, version: p.version + 1, pages: p.pages.map((pg) => ({ ...pg, root: fix(pg.root) })) };
}

/** Code component → layers (keeps the code component itself, in case the layers need a look). */
export function TurnIntoLayers({ node, source }: { node: Node; source: string }) {
  const state = useAi((s) => s.state);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { void checkAi(); }, []);
  const go = async () => {
    setBusy("Converting…"); setErr("");
    try {
      const st = useStudio.getState();
      const r = await convertReact(source, st.project?.site?.css ?? "", (p) => setBusy(p.total > 1 ? `Section ${Math.min(p.done + 1, p.total)} of ${p.total}…` : "Converting…"));
      if (!r.nodes.length) throw new Error(r.failed[0]?.message ?? "Nothing came back");
      st.commit((p) => replaceLayer(p, node.id, r.nodes), { select: r.nodes[0]!.id });
      st.flash(`Turned into ${plural(r.nodes.length, "layer")}${r.failed.length ? ` · ${r.failed.length} section${r.failed.length === 1 ? "" : "s"} didn't convert` : ""}. Undo brings the code component back.`);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };
  return (
    <div className="pad ai-turn" data-ai-turn>
      <Button kind="tinted" size="sm" icon={<Sparkles size={14} strokeWidth={2.4} />} disabled={!!busy || state !== "on"} onClick={() => void go()}>{busy || "Turn into layers"}</Button>
      <AiStatus />
      {err && <p className="hint hint--warn"><TriangleAlert size={13} strokeWidth={2.6} /> {err}</p>}
    </div>
  );
}
