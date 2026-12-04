import { useEffect, useState } from "react";
import { CircleAlert, ExternalLink, Loader2, Plus, Search } from "lucide-react";
import { createNode } from "../../../../packages/core/src/index.ts";
import { Button } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { SOURCE_NAME, creditLine, searchStock, stockSources, useStockPhoto, type StockPhoto, type StockSource } from "../integrations/stock.ts";

/**
 * Stock photos (v1.0k): search Unsplash, Pexels and Openverse at once, nothing to set up. Click a photo to see who
 * took it and its licence, then add it to the page (or pick it for an image field). Pexels + Openverse photos are
 * saved into Assets with their credit; Unsplash photos stay linked from Unsplash, as their rules ask.
 */

const IDEAS = ["coffee shop", "office", "nature", "city at night", "team", "abstract", "food", "travel"];

export function StockPanel({ onPick }: { onPick?: (src: string, alt: string) => void }) {
  const st = useStudio.getState();
  const [q, setQ] = useState("");
  const [ran, setRan] = useState("");
  const [source, setSource] = useState<StockSource | "all">("all");
  const [sources, setSources] = useState<StockSource[] | null>(null);
  const [items, setItems] = useState<StockPhoto[]>([]);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<StockPhoto | null>(null);
  useEffect(() => { stockSources().then(setSources).catch(() => setSources([])); }, []);

  const run = async (text: string, pg = 1, src = source) => {
    const t = text.trim();
    if (!t) return;
    setBusy(pg === 1 ? "search" : "more"); setErr("");
    try {
      const r = await searchStock(t, pg, src);
      setItems((x) => (pg === 1 ? r.results : [...x, ...r.results.filter((p) => !x.some((y) => y.id === p.id))]));
      setSources(r.sources); setRan(t); setPage(pg);
      if (pg === 1) setSel(null);
      if (!r.results.length && r.errors.length) setErr("Stock photos aren't answering right now. Try again in a minute.");
    } catch (e) { setErr((e as Error).message === "Failed to fetch" ? "Can't reach JXCode Connect for stock photos." : (e as Error).message); }
    setBusy("");
  };
  const use = async (p: StockPhoto) => {
    setBusy(p.id);
    const r = await useStockPhoto(p);
    setBusy("");
    if (onPick) { onPick(r.src, r.alt); st.flash(`${creditLine(p)}${r.saved ? " · saved to Assets" : ""}`); return; }
    st.addNode(createNode("element.image", { props: { src: r.src, alt: r.alt } }));
    st.flash(`Added: ${creditLine(p)}${r.saved ? " · saved to Assets" : ""}`);
  };

  return (
    <div className="stock" data-stock>
      <form className="assets__bar" onSubmit={(e) => { e.preventDefault(); void run(q, 1); }}>
        <label className="assets__search"><Search size={14} strokeWidth={2.4} /><input aria-label="Search stock photos" placeholder="Search free photos" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <Button kind="filled" size="sm" disabled={!q.trim() || busy === "search"} onClick={() => void run(q, 1)}>{busy === "search" ? "Searching…" : "Search"}</Button>
      </form>
      {sources && !sources.includes("unsplash") && !sources.includes("pexels") && <p className="hint stock__soon" data-coming-soon>Unsplash + Pexels <em className="pill pill--soon">Coming soon</em></p>}
      {sources && sources.length > 1 && (
        <div className="chips" role="tablist" aria-label="Photo sources">
          <button type="button" className={`chip${source === "all" ? " is-on" : ""}`} onClick={() => { setSource("all"); if (ran) void run(ran, 1, "all"); }}>All</button>
          {sources.map((s) => <button key={s} type="button" className={`chip${source === s ? " is-on" : ""}`} data-source={s} onClick={() => { setSource(s); if (ran) void run(ran, 1, s); }}>{SOURCE_NAME[s]}</button>)}
        </div>
      )}
      {err && <p className="int-err" role="alert"><CircleAlert size={14} /> {err}</p>}
      {sel && (
        <div className="stock__detail" data-stock-detail={sel.id}>
          <img src={sel.src} alt={sel.title} />
          <div className="stock__credit">
            <strong>{sel.title}</strong>
            <span>Photo by {sel.authorUrl ? <a href={sel.authorUrl} target="_blank" rel="noreferrer">{sel.author}</a> : sel.author} on <a href={sel.link} target="_blank" rel="noreferrer">{SOURCE_NAME[sel.source]} <ExternalLink size={11} /></a></span>
            <span className="hint">{sel.licenseUrl ? <a href={sel.licenseUrl} target="_blank" rel="noreferrer">{sel.license}</a> : sel.license}{sel.width ? ` · ${sel.width}×${sel.height}` : ""} · {sel.hotlink ? "shown from Unsplash" : "saved into Assets"}</span>
            <div className="row-inline">
              <Button kind="filled" size="sm" icon={busy === sel.id ? <Loader2 size={14} className="spin" /> : <Plus size={14} strokeWidth={2.6} />} disabled={!!busy} onClick={() => void use(sel)}>{onPick ? "Use this photo" : "Add to page"}</Button>
              <button type="button" className="link-btn" onClick={() => setSel(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
      {items.length ? (
        <>
          <div className="stock__grid" role="list">
            {items.map((p) => (
              <button key={p.id} type="button" role="listitem" className={`stock__tile${sel?.id === p.id ? " is-on" : ""}`} data-photo={p.id} title={creditLine(p)} onClick={() => setSel(p)}
                style={p.width && p.height ? { aspectRatio: `${p.width} / ${p.height}` } : undefined}>
                <img src={p.thumb} alt={p.title} loading="lazy" draggable={false} />
                <span className="stock__by">{p.author} · {SOURCE_NAME[p.source]}</span>
              </button>
            ))}
          </div>
          <Button kind="tinted" size="sm" disabled={!!busy} onClick={() => void run(ran, page + 1)}>{busy === "more" ? "Loading…" : "More photos"}</Button>
        </>
      ) : (
        <div className="assets__empty">
          <strong>{ran ? `Nothing for “${ran}”` : "Free photos for your pages"}</strong>
          <span>{sources?.length ? `From ${sources.map((s) => SOURCE_NAME[s]).join(", ")}. Free to use, credited for you.` : "Search millions of free photos."}</span>
          <div className="chips stock__ideas">{IDEAS.map((t) => <button key={t} type="button" className="chip" onClick={() => { setQ(t); void run(t, 1); }}>{t}</button>)}</div>
        </div>
      )}
    </div>
  );
}
