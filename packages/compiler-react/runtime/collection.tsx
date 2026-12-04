import { Fragment, useState, type ReactNode } from "react";

/** Collection list paging + search. Shared by the builder canvas and exported apps. */

export interface PagedProps<T> {
  items: T[];
  /** Items per page; 0 shows everything. */
  perPage?: number;
  /** "pages": numbered pages; "more": a Load more button. */
  paging?: "pages" | "more";
  /** Fields the search box looks in (leave out for no search box). */
  search?: string[];
  placeholder?: string;
  empty?: ReactNode;
  children: (item: T, index: number) => ReactNode;
}

export function Paged<T extends { id: string }>({ items, perPage = 0, paging = "pages", search, placeholder = "Search…", empty, children }: PagedProps<T>) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const needle = q.trim().toLowerCase();
  const rows = needle && search?.length
    ? items.filter((it) => search.some((f) => String((it as unknown as Record<string, unknown>)[f] ?? "").toLowerCase().includes(needle)))
    : items;
  const per = perPage > 0 ? perPage : Math.max(1, rows.length);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages - 1);
  const shown = perPage > 0 ? (paging === "more" ? rows.slice(0, (cur + 1) * per) : rows.slice(cur * per, (cur + 1) * per)) : rows;
  return (
    <>
      {!!search?.length && (
        <div className="l-collection__tools">
          <label className="l-collection__search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={q} placeholder={placeholder} aria-label={placeholder} onChange={(e: { target: { value: string } }) => { setQ(e.target.value); setPage(0); }} />
          </label>
        </div>
      )}
      {shown.length ? shown.map((it, i) => <Fragment key={it.id}>{children(it, i)}</Fragment>) : empty}
      {perPage > 0 && pages > 1 && paging === "more" && cur < pages - 1 && (
        <div className="l-collection__pager"><button type="button" className="btn btn--secondary btn--md" onClick={() => setPage(cur + 1)}>Load more</button></div>
      )}
      {perPage > 0 && pages > 1 && paging !== "more" && (
        <nav className="l-collection__pager" aria-label="Pages">
          <button type="button" className="l-pager__btn" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="Previous page">‹</button>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" className={`l-pager__btn${i === cur ? " is-on" : ""}`} aria-current={i === cur ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button>
          ))}
          <button type="button" className="l-pager__btn" disabled={cur === pages - 1} onClick={() => setPage(cur + 1)} aria-label="Next page">›</button>
        </nav>
      )}
    </>
  );
}
