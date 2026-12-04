import { Fragment, type ReactNode } from "react";

/** One copy of its children per item (a list variable, a list inside an item); `empty` shows when there's nothing. */
export function Repeat<T>({ items, limit, empty, children }: { items: readonly T[] | null | undefined; limit?: number; empty?: ReactNode; children: (item: T, index: number) => ReactNode }) {
  const list = Array.isArray(items) ? (limit && limit > 0 ? items.slice(0, limit) : items) : [];
  if (!list.length) return <>{empty}</>;
  return <>{list.map((it, i) => <Fragment key={i}>{children(it, i)}</Fragment>)}</>;
}
