import { useCollab, type Peer } from "./collab.ts";
import { useStudio } from "../state.ts";

/** v1.3b: who else is in this project right now (top bar). Click someone to jump to the page they're on. */
export function PeerStack() {
  const peers = useCollab((s) => s.peers);
  const status = useCollab((s) => s.status);
  if (status !== "live" || !peers.length) return null;
  const shown = peers.slice(0, 4);
  return (
    <div className="peers" data-peers={peers.length} aria-label={`${peers.length} other ${peers.length === 1 ? "person" : "people"} here`}>
      {shown.map((p) => <PeerDot key={p.client} p={p} />)}
      {peers.length > shown.length && <span className="peers__more">+{peers.length - shown.length}</span>}
    </div>
  );
}
function PeerDot({ p }: { p: Peer }) {
  const page = useStudio((s) => s.project?.pages.find((x) => x.id === p.page)?.name);
  const go = () => { const st = useStudio.getState(); if (st.project?.pages.some((x) => x.id === p.page)) useStudio.setState({ pageId: p.page, selectedId: p.selected && st.project ? p.selected : null }); };
  return (
    <button type="button" className="peers__dot" style={{ ["--peer" as string]: p.color }} title={`${p.name}${p.role === "viewer" ? " (viewing)" : ""}${page ? ` · on ${page}` : ""}`} data-peer={p.email} onClick={go}>
      {p.picture ? <img src={p.picture} alt="" referrerPolicy="no-referrer" /> : <span>{(p.name || p.email || "?").slice(0, 1).toUpperCase()}</span>}
    </button>
  );
}
