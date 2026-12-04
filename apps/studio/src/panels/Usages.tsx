import { Link2 } from "lucide-react";
import { coreRegistry, findUsages, type Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";

export function Usages({ project, refId, kind, hideTriggers }: { project: Project; refId: string; kind: "action" | "state" | "collection"; hideTriggers?: boolean }) {
  const uses = findUsages(project, { kind, id: refId }).filter((u) => !hideTriggers || u.where !== "trigger");
  const { setWorkspace, setPage, select, setLogicSel } = useStudio.getState();
  if (!uses.length) return <p className="usage-none">{hideTriggers ? "No buttons or forms run it yet." : "Not used anywhere yet."}</p>;
  return (
    <div className="usages">
      {uses.map((u, i) => u.where === "node" ? (
        <button key={i} type="button" className="usage" onClick={() => { setWorkspace("design"); setPage(u.pageId); select(u.nodeId); }}>
          <Link2 size={12} strokeWidth={2.6} /> {coreRegistry.get(u.nodeType)?.label} on {u.pageName}
        </button>
      ) : (
        <button key={i} type="button" className="usage usage--logic" onClick={() => { const a = project.logic.actions.find((x) => x.name === u.actionName); if (a) { setLogicSel(a.id); setWorkspace("logic"); } }}>
          <Link2 size={12} strokeWidth={2.6} /> {u.where === "trigger" ? `${u.prop === "load" ? "Page opens" : u.prop === "timer" ? "Timer" : "Scroll"} on ${u.pageName}` : `Action: ${u.actionName}`}
        </button>
      ))}
    </div>
  );
}
