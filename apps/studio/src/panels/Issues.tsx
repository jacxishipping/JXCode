import { CircleCheck, CircleAlert, TriangleAlert } from "lucide-react";
import type { Issue, Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";

function nodeFromPath(project: Project, path: string): { pageId: string; nodeId: string } | null {
  const m = /^pages\[(\d+)\]\.root((?:\.children\[\d+\])*)/.exec(path);
  if (!m) return null;
  const page = project.pages[Number(m[1])];
  if (!page) return null;
  let node = page.root;
  for (const k of m[2]!.matchAll(/\[(\d+)\]/g)) node = node.children?.[Number(k[1])] ?? node;
  return { pageId: page.id, nodeId: node.id };
}

export function Issues({ issues, onPick }: { issues: Issue[]; onPick?: () => void }) {
  const project = useStudio((s) => s.project)!;
  const { setPage, select } = useStudio.getState();
  if (!issues.length) return <div className="issues-ok"><CircleCheck size={34} strokeWidth={2} /><h3>All good</h3><p>No problems found. This project is ready to export.</p></div>;
  return (
    <div className="issues">
      {issues.map((i, k) => {
        const target = nodeFromPath(project, i.path);
        return (
          <button key={k} type="button" className={`issue issue--${i.level}`} onClick={() => { if (target) { setPage(target.pageId); select(target.nodeId); onPick?.(); } }}>
            {i.level === "error" ? <CircleAlert size={16} strokeWidth={2.6} /> : <TriangleAlert size={16} strokeWidth={2.6} />}
            <span>{i.message}</span>
          </button>
        );
      })}
    </div>
  );
}
