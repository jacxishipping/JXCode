import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Crosshair, FileCode2, TriangleAlert, X } from "lucide-react";
import { FATE_LABEL, KIND_LABEL, LANGUAGES, findNode, flagCustomCode, type Project } from "../../../../packages/core/src/index.ts";
import { codeFiles, highlight, locate, nodeAtLine, orderedFiles, pageFileFor, type CodeFiles } from "../code/codeview.ts";
import { currentPage, useStudio } from "../state.ts";

/**
 * v1.1v: the code next to the canvas. The current language's export of the open page, rebuilt a moment after every
 * edit; the selected layer's lines lit up (click a line to select its layer); custom code flagged with what this
 * language does with it.
 */
const MAX_LINES = 6000;

function useCompiled(project: Project): CodeFiles & { ms: number } {
  const [out, setOut] = useState<CodeFiles & { ms: number }>({ files: {}, ms: 0 });
  useEffect(() => {
    const t = setTimeout(() => { const t0 = performance.now(); const r = codeFiles(project); setOut({ ...r, ms: Math.round(performance.now() - t0) }); }, out.ms ? 350 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);
  return out;
}

export function CodePane({ inSheet = false }: { inSheet?: boolean }) {
  const project = useStudio((s) => s.project)!;
  const page = useStudio((s) => currentPage(s));
  const selectedId = useStudio((s) => s.selectedId);
  const st = useStudio.getState();
  const { files, error, ms } = useCompiled(project);
  const [picked, setPicked] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [copied, setCopied] = useState(false);
  const [flagsOpen, setFlagsOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const names = useMemo(() => orderedFiles(files), [files]);
  const pageFile = useMemo(() => pageFileFor(files, page), [files, page]);
  // Following: the open page's file; a file you pick stays until the page changes.
  useEffect(() => { setPicked(null); }, [page?.id]);
  const file = picked && files[picked] !== undefined ? picked : pageFile;
  const code = file ? files[file] ?? "" : "";
  const lines = useMemo(() => code.split("\n"), [code]);
  const node = selectedId ? findNode(project, selectedId)?.node : undefined;
  const range = useMemo(() => (follow ? locate(code, node) : null), [code, node, follow]);
  const flags = useMemo(() => flagCustomCode(project), [project]);
  const attention = flags.filter((f) => f.fate !== "kept");

  useEffect(() => {
    if (!range || !body.current) return;
    const el = body.current.querySelector<HTMLElement>(`[data-line="${range[0]}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [range?.[0], file]);

  const copy = () => { void navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }).catch(() => st.flash("Copy blocked by the browser")); };
  const pickLine = (i: number) => { const id = nodeAtLine(lines[i] ?? "", page); if (id) st.select(id); };
  const lang = LANGUAGES[project.targets.language];
  const fw = project.targets.framework && project.targets.framework !== "react" && (project.targets.language === "typescript" || project.targets.language === "javascript") ? ` · ${project.targets.framework.charAt(0).toUpperCase()}${project.targets.framework.slice(1)}` : "";

  const langName = fw ? `${lang.label.replace(/ \(React\)$/, "")}${fw}` : lang.label;
  return (
    <section className={`codepane${inSheet ? " codepane--sheet" : " glass"}`} aria-label="Code view">
      <header className="codepane__bar">
        <span className="codepane__lang"><FileCode2 size={14} strokeWidth={2.5} />{langName}</span>
        <select className="codepane__file" aria-label="File" value={file ?? ""} onChange={(e) => setPicked(e.target.value)}>
          {names.map((k) => <option key={k} value={k}>{k}{k === pageFile ? "  (this page)" : ""}</option>)}
        </select>
        <button type="button" className={`codepane__btn${follow ? " is-on" : ""}`} title={follow ? "Following the selected layer" : "Follow the selected layer"} aria-pressed={follow} onClick={() => setFollow(!follow)}><Crosshair size={15} strokeWidth={2.4} /></button>
        <button type="button" className="codepane__btn" title="Copy this file" onClick={copy}>{copied ? <Check size={15} strokeWidth={3} /> : <Copy size={15} strokeWidth={2.4} />}</button>
        {!inSheet && <button type="button" className="codepane__btn" title="Close the code view (Shift+C)" onClick={() => st.setCodeView(false)}><X size={15} strokeWidth={2.6} /></button>}
      </header>
      {flags.length > 0 && (
        <div className={`codepane__flags${attention.length ? " is-warn" : ""}`}>
          <button type="button" className="codepane__flags-head" aria-expanded={flagsOpen} onClick={() => setFlagsOpen(!flagsOpen)}>
            {attention.length ? <TriangleAlert size={13} strokeWidth={2.6} /> : <Check size={13} strokeWidth={3} />}
            <span>{flags.length} piece{flags.length === 1 ? "" : "s"} of custom code{attention.length ? ` · ${attention.length} not kept as written in ${langName}` : ` · all kept as written`}</span>
          </button>
          {flagsOpen && <ul className="codepane__flag-list">{flags.map((f) => (
            <li key={f.id}>
              <button type="button" disabled={!f.nodeId} onClick={() => { if (f.pageId && f.pageId !== page?.id) st.setPage(f.pageId); if (f.nodeId) setTimeout(() => st.select(f.nodeId!), 0); }}>
                <span className="codepane__flag-name">{f.name}<em>{KIND_LABEL[f.kind]} · {f.lines} line{f.lines === 1 ? "" : "s"}</em></span>
                <span className={`pill pill--${f.fate === "kept" ? "green" : f.fate === "rewrite" ? "red" : f.fate === "left-out" ? "gray" : "orange"}`}>{FATE_LABEL[f.fate]}</span>
              </button>
              <p>{f.note}</p>
            </li>
          ))}</ul>}
        </div>
      )}
      {error ? <div className="codepane__empty"><TriangleAlert size={18} strokeWidth={2.4} /><p>{error}</p></div> : !file ? <div className="codepane__empty"><p>Building the code…</p></div> : (
        <div className="codepane__code" ref={body} role="region" aria-label={file}>
          {lines.slice(0, MAX_LINES).map((l, i) => {
            const lit = range && i >= range[0] && i <= range[1];
            return (
              <div key={i} data-line={i} className={`cl${lit ? " is-lit" : ""}${lit && i === range![0] ? " is-first" : ""}`} onClick={() => pickLine(i)}>
                <span className="cl__n">{i + 1}</span>
                <span className="cl__c">{highlight(l).map((t, k) => (t.t === "txt" ? t.s : <span key={k} className={`tk-${t.t}`}>{t.s}</span>))}</span>
              </div>
            );
          })}
          {lines.length > MAX_LINES && <div className="codepane__more">{lines.length - MAX_LINES} more lines: copy the file or export to see them all</div>}
        </div>
      )}
      <footer className="codepane__foot">{file ? `${lines.length} lines · ` : ""}{names.length} files · rebuilt in {ms} ms{range ? ` · layer at line ${range[0] + 1}` : node && follow ? " · this layer isn't in this file" : ""}</footer>
    </section>
  );
}
