import { useMemo, useState } from "react";
import { Search, Replace } from "lucide-react";
import { coreRegistry, findNode, findText, replaceText, type TextQuery } from "../../../../packages/core/src/index.ts";
import { Button, Modal, Switch, TextInput } from "./kit.tsx";
import { useStudio } from "../state.ts";

/** Find + replace text across every page and component (Ctrl+Shift+F). */
export function FindReplace() {
  const open = useStudio((s) => s.findOpen);
  const project = useStudio((s) => s.project);
  const [find, setFind] = useState("");
  const [rep, setRep] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const st = useStudio.getState();
  const q: TextQuery = { find, matchCase, wholeWord };
  const hits = useMemo(() => (project && find ? findText(project, q) : []), [project, find, matchCase, wholeWord]); // eslint-disable-line
  const where = (pageId: string) => pageId.startsWith("cmp:") ? `◆ ${project?.components?.find((c) => `cmp:${c.id}` === pageId)?.name ?? "Component"}` : project?.pages.find((p) => p.id === pageId)?.name ?? "";
  const go = (pageId: string, nodeId: string) => {
    if (pageId.startsWith("cmp:")) st.editComponent(pageId.slice(4)); else st.setPage(pageId);
    st.setWorkspace("design");
    setTimeout(() => st.select(nodeId), 30);
    st.setFindOpen(false);
  };
  const replaceAll = () => {
    let n = 0;
    if (st.commit((p) => { const r = replaceText(p, q, rep); n = r.count; return r.project; })) st.flash(`Replaced ${n} match${n === 1 ? "" : "es"}`);
  };
  const snippet = (v: string) => {
    const i = matchCase ? v.indexOf(find) : v.toLowerCase().indexOf(find.toLowerCase());
    if (i < 0) return v.slice(0, 80);
    const a = Math.max(0, i - 24);
    return <>{a > 0 && "…"}{v.slice(a, i)}<mark>{v.slice(i, i + find.length)}</mark>{v.slice(i + find.length, i + find.length + 40)}{i + find.length + 40 < v.length && "…"}</>;
  };
  return (
    <Modal open={open} onClose={() => st.setFindOpen(false)} title="Find and replace">
      <div className="find">
        <label className="search"><Search size={15} strokeWidth={2.4} /><input autoFocus placeholder="Find text on every page" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find text" /></label>
        <TextInput ariaLabel="Replace with" value={rep} onChange={setRep} placeholder="Replace with…" />
        <div className="find__opts">
          <span className="row-inline"><Switch label="Match case" checked={matchCase} onChange={setMatchCase} /> Match case</span>
          <span className="row-inline"><Switch label="Whole word" checked={wholeWord} onChange={setWholeWord} /> Whole word</span>
        </div>
        <div className="find__list" role="list">
          {hits.slice(0, 200).map((h, i) => {
            const node = project && findNode(project, h.nodeId)?.node;
            return (
              <button key={`${h.nodeId}-${h.path}-${i}`} type="button" role="listitem" className="find__hit" onClick={() => go(h.pageId, h.nodeId)}>
                <span className="find__where">{where(h.pageId)} › {node?.name ?? coreRegistry.get(node?.type ?? "")?.label}</span>
                <span className="find__text">{snippet(h.value)}</span>
              </button>
            );
          })}
          {find && !hits.length && <p className="empty-note">No text matches "{find}".</p>}
        </div>
        <Button kind="filled" size="md" wide icon={<Replace size={16} strokeWidth={2.4} />} disabled={!hits.length} onClick={replaceAll}>{hits.length ? `Replace in ${hits.length} place${hits.length === 1 ? "" : "s"}` : "Replace all"}</Button>
      </div>
    </Modal>
  );
}
