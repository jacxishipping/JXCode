import { motion } from "framer-motion";
import { Check, Component as ComponentIcon, Database, Plus, Minus, Ruler, Lock, UserRound } from "lucide-react";
import { accessLabel } from "../../../../packages/core/src/index.ts";
import { useStudio, currentPage, editingComponent, cmsRows } from "../state.ts";
import { DeviceSizePicker } from "./DeviceSize.tsx";

/** Floating bar while editing a component master: variants + done. */
export function ComponentBar() {
  const comp = useStudio((s) => editingComponent(s));
  const variantId = useStudio((s) => s.variantId);
  const st = useStudio.getState();
  if (!comp) return null;
  return (
    <motion.div className="stage-bar glass" initial={{ y: -12, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }} transition={{ type: "spring", stiffness: 500, damping: 38 }}>
      <span className="stage-bar__title"><span className="cmp-dot"><ComponentIcon size={13} strokeWidth={2.6} /></span>{comp.name}</span>
      <span className="stage-bar__sep" />
      <div className="variant-chips" role="tablist" aria-label="Variants">
        <button type="button" role="tab" aria-selected={!variantId} className={`vchip${!variantId ? " is-on" : ""}`} onClick={() => st.setVariantId("")}>Default</button>
        {comp.variants.map((v) => (
          <button key={v.id} type="button" role="tab" aria-selected={variantId === v.id} className={`vchip${v.state ? " vchip--state" : ""}${variantId === v.id ? " is-on" : ""}`} onClick={() => st.setVariantId(v.id)}>{v.state ? ({ hover: "◐ ", pressed: "● ", active: "★ ", disabled: "⊘ ", container: "⇔ " } as Record<string, string>)[v.state] ?? "" : ""}{v.name}</button>
        ))}
        <button type="button" className="vchip vchip--add" onClick={() => st.newVariant()} title="Add variant"><Plus size={14} strokeWidth={2.6} /></button>
      </div>
      <span className="stage-bar__sep" />
      <button type="button" className="stage-bar__done" onClick={st.exitComponent}><Check size={15} strokeWidth={2.8} />Done</button>
    </motion.div>
  );
}

/** CMS page: pick which item the canvas shows. */
export function CmsBar() {
  const project = useStudio((s) => s.project)!;
  const page = useStudio((s) => currentPage(s));
  const previewItems = useStudio((s) => s.previewItems);
  const mode = useStudio((s) => s.mode);
  if (!page?.collection || mode !== "edit") return null;
  const rows = cmsRows(project, page);
  const col = project.data.collections.find((c) => c.id === page.collection);
  const titleKey = col?.fields.find((f) => f.type === "text")?.key ?? "id";
  const cur = previewItems[page.id] ?? rows[0]?.id ?? "";
  return (
    <motion.div className="stage-bar stage-bar--cms glass" initial={{ y: -12, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }}>
      <span className="stage-bar__title"><span className="cmp-dot cmp-dot--cms"><Database size={12} strokeWidth={2.6} /></span>{col?.name ?? "CMS"} page</span>
      <span className="stage-bar__sep" />
      <label className="stage-bar__pick">
        <span>Showing</span>
        <select aria-label="Preview item" value={cur} onChange={(e) => useStudio.getState().setPreviewItem(page.id, e.target.value)}>
          {rows.map((r) => <option key={r.id} value={r.id}>{String(r[titleKey] ?? r.id)}</option>)}
        </select>
      </label>
      {!rows.length && <span className="stage-bar__hint">Add records in Data to preview</span>}
    </motion.div>
  );
}

/** Sign-in on: preview the app as a test account (or signed out). Shows who can open the current page. */
export function AuthBar() {
  const project = useStudio((s) => s.project)!;
  const page = useStudio((s) => currentPage(s));
  const previewUser = useStudio((s) => s.previewUser);
  const comp = useStudio((s) => editingComponent(s));
  const a = project.auth;
  if (!a?.enabled || comp) return null;
  const cur = a.testUsers.some((u) => u.id === previewUser) ? previewUser! : "";
  return (
    <div className="auth-bar glass">
      <UserRound size={14} strokeWidth={2.6} />
      <label className="auth-bar__pick">
        <span>Viewing as</span>
        <select aria-label="Preview as" value={cur} onChange={(e) => useStudio.getState().setPreviewUser(e.target.value || null)}>
          <option value="">Signed out</option>
          {a.testUsers.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}
        </select>
      </label>
      {page?.access && <span className="auth-bar__lock" title="Who can open this page"><Lock size={11} strokeWidth={2.8} />{accessLabel(page)}</span>}
    </div>
  );
}

/** Zoom: − / level (tap = fit) / +. Ctrl+wheel, Ctrl +/−, Ctrl 0 = 100%, Shift 1 = fit. */
export function ZoomPill() {
  const zoom = useStudio((s) => s.zoom);
  const rulers = useStudio((s) => s.rulers);
  const device = useStudio((s) => s.device);
  const allDevices = useStudio((s) => s.allDevices);
  const board = useStudio((s) => s.board);
  const sized = !allDevices && !board && (device === "desktop" || device === "tablet" || device === "phone");
  const st = useStudio.getState();
  return (
    <div className="zoom-pill glass" role="group" aria-label="Zoom">
      <button type="button" aria-label="Zoom out" onClick={() => st.zoomBy(0.8)}><Minus size={14} strokeWidth={2.6} /></button>
      <button type="button" className="zoom-pill__level" title="Zoom to fit (Shift+1)" onClick={() => st.setZoom(zoom ? 0 : 1)}>{zoom ? `${Math.round(zoom * 100)}%` : "Fit"}</button>
      <button type="button" aria-label="Zoom in" onClick={() => st.zoomBy(1.25)}><Plus size={14} strokeWidth={2.6} /></button>
      <span className="zoom-pill__sep" />
      {sized && <DeviceSizePicker family={device as "desktop" | "tablet" | "phone"} />}
      {sized && <span className="zoom-pill__sep" />}
      <button type="button" aria-label="Rulers" aria-pressed={rulers} title="Rulers (Shift+R)" className={rulers ? "is-on" : undefined} onClick={st.toggleRulers}><Ruler size={14} strokeWidth={2.4} /></button>
    </div>
  );
}
