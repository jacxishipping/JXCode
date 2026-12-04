import { randomStarter } from "../../../../packages/core/src/starter.ts";
import { useMemo, useRef, useState } from "react";
import { Check, File as FileIcon, Film, Folder, FolderPlus, Image as ImageIcon, Plus, Search, Shapes, Shuffle, Trash2, Type, Upload, X } from "lucide-react";
import { ACCEPT_ASSETS, ASSET_KINDS, assetById, assetIdOf, assetRef, assetUsage, addAssetFolder, createNode, customStack, formatBytes, removeAsset, removeAssetFolder, renameAssetFolder,
  searchAssets, setThemeFont, updateAsset, type Asset, type AssetKind, type Project } from "../../../../packages/core/src/index.ts";
import { assetText, uploadAssets, useAssetSrc } from "../assets.ts";
import { Button, Modal, Select, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { StockPanel } from "./Stock.tsx";

const KIND_ICON: Record<AssetKind, typeof ImageIcon> = { image: ImageIcon, svg: Shapes, font: Type, video: Film, file: FileIcon };

/** Upload with the studio's commit and tell the user what happened. */
export async function uploadAndReport(files: File[], folder?: string): Promise<string[]> {
  const st = useStudio.getState();
  if (!files.length) return [];
  const r = await uploadAssets(files, (fn) => st.commit(fn), { folder });
  const parts = [r.ids.length ? `Added ${r.ids.length} file${r.ids.length === 1 ? "" : "s"}` : "", r.fonts ? `${r.fonts} font${r.fonts === 1 ? "" : "s"} ready in Theme` : "", r.skipped.length ? `skipped ${r.skipped.join(", ")}` : ""].filter(Boolean);
  st.flash(parts.join(" · ") || "Nothing added");
  return r.ids;
}

function Thumb({ a, size = "md" }: { a: Asset; size?: "md" | "lg" }) {
  const src = useAssetSrc(assetRef(a.id));
  const project = useStudio((s) => s.project)!;
  const I = KIND_ICON[a.kind];
  if ((a.kind === "image" || a.kind === "svg") && src) return <img className={`asset-thumb asset-thumb--${size}${a.kind === "svg" ? " asset-thumb--svg" : ""}`} src={src} alt="" draggable={false} />;
  if (a.kind === "font") {
    const fam = (project.fonts ?? []).find((f) => f.asset === a.id)?.family;
    return <span className={`asset-thumb asset-thumb--${size} asset-thumb--font`} style={fam ? { fontFamily: `'${fam}', system-ui` } : undefined}>Aa</span>;
  }
  if (a.kind === "video" && src && size === "lg") return <video className={`asset-thumb asset-thumb--${size}`} src={src} muted controls />;
  return <span className={`asset-thumb asset-thumb--${size} asset-thumb--icon`}><I size={size === "lg" ? 34 : 22} strokeWidth={2} /></span>;
}

export function AssetsPanel({ onDone }: { onDone?: () => void }) {
  const [tab, setTab] = useState<"files" | "stock">("files");
  return (
    <>
      <div className="seg assets__tabs" role="tablist" aria-label="Assets">
        <button type="button" role="tab" aria-selected={tab === "files"} className={`seg__opt${tab === "files" ? " is-on" : ""}`} onClick={() => setTab("files")}>Your files</button>
        <button type="button" role="tab" aria-selected={tab === "stock"} className={`seg__opt${tab === "stock" ? " is-on" : ""}`} onClick={() => setTab("stock")}>Stock photos</button>
      </div>
      {tab === "stock" ? <StockPanel /> : <FilesPanel onDone={onDone} />}
    </>
  );
}

function FilesPanel({ onDone }: { onDone?: () => void }) {
  const project = useStudio((s) => s.project)!;
  const { commit, flash } = useStudio.getState();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<AssetKind | "">("");
  const [folder, setFolder] = useState<string | undefined>(undefined);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const all = project.assets ?? [];
  const list = searchAssets(project, { text: q, kind, folder });
  const counts = useMemo(() => Object.fromEntries(ASSET_KINDS.map((k) => [k.id, all.filter((a) => a.kind === k.id).length])), [all]);
  const total = all.reduce((n, a) => n + a.size, 0);
  const folders = project.assetFolders ?? [];
  const current = folders.find((f) => f.id === folder);
  const upload = async (files: File[]) => { const ids = await uploadAndReport(files, folder); if (ids.length === 1) setSel(ids[0]!); };
  const selected = sel ? assetById(project, sel) : undefined;

  return (
    <div className={`assets${drag ? " is-drag" : ""}`}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setDrag(false); void upload([...e.dataTransfer.files]); }}>
      <div className="assets__bar">
        <label className="assets__search"><Search size={14} strokeWidth={2.4} /><input aria-label="Search assets" placeholder="Search files" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <Button kind="filled" size="sm" icon={<Upload size={14} strokeWidth={2.6} />} onClick={() => input.current?.click()}>Upload</Button>
        <input ref={input} type="file" multiple hidden accept={ACCEPT_ASSETS} aria-label="Upload files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void upload(f); }} />
      </div>
      <div className="chips assets__kinds" role="tablist" aria-label="File types">
        <button type="button" className={`chip${!kind ? " is-on" : ""}`} onClick={() => setKind("")}>All <em>{all.length}</em></button>
        {ASSET_KINDS.filter((k) => counts[k.id]).map((k) => <button key={k.id} type="button" className={`chip${kind === k.id ? " is-on" : ""}`} onClick={() => setKind(kind === k.id ? "" : k.id)}>{k.plural} <em>{counts[k.id]}</em></button>)}
      </div>
      <div className="chips assets__folders" aria-label="Folders">
        <button type="button" className={`chip${folder === undefined ? " is-on" : ""}`} onClick={() => setFolder(undefined)}><Folder size={12} strokeWidth={2.6} /> All files</button>
        {folders.map((f) => <button key={f.id} type="button" className={`chip${folder === f.id ? " is-on" : ""}`} onClick={() => setFolder(folder === f.id ? undefined : f.id)}><Folder size={12} strokeWidth={2.6} /> {f.name} <em>{all.filter((a) => a.folder === f.id).length}</em></button>)}
        {newFolder === null
          ? <button type="button" className="chip chip--add" onClick={() => setNewFolder("")}><FolderPlus size={12} strokeWidth={2.6} /> Folder</button>
          : <span className="assets__newfolder"><input autoFocus aria-label="Folder name" placeholder="Folder name" value={newFolder} onChange={(e) => setNewFolder(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && newFolder.trim()) { let id = ""; commit((p) => { const r = addAssetFolder(p, newFolder); id = r.id; return r.project; }); setFolder(id); setNewFolder(null); } if (e.key === "Escape") setNewFolder(null); }} />
              <button type="button" aria-label="Create folder" disabled={!newFolder.trim()} onClick={() => { let id = ""; commit((p) => { const r = addAssetFolder(p, newFolder); id = r.id; return r.project; }); setFolder(id); setNewFolder(null); }}><Check size={13} strokeWidth={3} /></button></span>}
      </div>
      {current && (
        <div className="assets__folderbar">
          <input aria-label="Rename folder" value={current.name} onChange={(e) => commit((p) => renameAssetFolder(p, current.id, e.target.value), { coalesce: `fld:${current.id}` })} />
          <button type="button" className="link-btn danger" onClick={() => { commit((p) => removeAssetFolder(p, current.id)); setFolder(undefined); flash("Folder deleted, its files moved to the top"); }}>Delete folder</button>
        </div>
      )}
      {selected && <AssetDetails key={selected.id} a={selected} project={project} onClose={() => setSel(null)} onDone={onDone} />}
      {list.length > 0 ? (
        <div className="asset-grid" role="list">
          {list.map((a) => (
            <button key={a.id} type="button" role="listitem" className={`asset-tile${sel === a.id ? " is-on" : ""}`} onClick={() => setSel(sel === a.id ? null : a.id)} title={a.name}
              draggable={a.kind === "image" || a.kind === "svg"} onDragStart={(e) => e.dataTransfer.setData("text/nb-asset", a.id)}>
              <Thumb a={a} />
              <span className="asset-tile__name">{a.name}</span>
              <span className="asset-tile__meta">{a.width && a.height ? `${a.width}×${a.height} · ` : ""}{formatBytes(a.size)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="assets__empty">
          <span className="assets__empty-icon"><Upload size={26} strokeWidth={2} /></span>
          <strong>{all.length ? "Nothing matches" : "Drop files here"}</strong>
          <span>{all.length ? "Try another search or folder." : "Images, SVGs, fonts, videos and files. They're stored on this device and ship with your export."}</span>
          {!all.length && <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => input.current?.click()}>Choose files</Button>}
        </div>
      )}
      {all.length > 0 && <p className="hint center">{all.length} file{all.length === 1 ? "" : "s"} · {formatBytes(total)} · drop files anywhere here</p>}
    </div>
  );
}

function AssetDetails({ a, project, onClose, onDone }: { a: Asset; project: Project; onClose: () => void; onDone?: () => void }) {
  const st = useStudio.getState();
  const [confirm, setConfirm] = useState(false);
  const usage = assetUsage(project, a.id);
  const font = (project.fonts ?? []).find((f) => f.asset === a.id);
  const set = (patch: Partial<Asset>, key: string) => st.commit((p) => updateAsset(p, a.id, patch), { coalesce: `ast:${a.id}:${key}` });
  const insert = async () => {
    const ref = assetRef(a.id);
    const node = a.kind === "image" ? createNode("element.image", { props: { src: ref, alt: a.alt ?? "" } })
      : a.kind === "svg" ? createNode("element.svg", { props: { svg: await assetText(a.id), title: a.alt ?? "" } })
      : a.kind === "video" ? createNode("element.video", { props: { src: ref } })
      : createNode("element.link", { props: { label: `Download ${a.name}`, href: ref } });
    st.addNode(node);
    st.flash(`${a.name} added to the page`);
    onDone?.();
  };
  return (
    <div className="asset-details">
      <button type="button" className="asset-details__close" aria-label="Close details" onClick={onClose}><X size={14} strokeWidth={2.8} /></button>
      <div className="asset-details__preview"><Thumb a={a} size="lg" /></div>
      <div className="asset-details__body">
        <input className="asset-details__name" aria-label="File name" value={a.name} onChange={(e) => set({ name: e.target.value }, "name")} />
        <span className="asset-details__meta">{ASSET_KINDS.find((k) => k.id === a.kind)!.label} · {formatBytes(a.size)}{a.width && a.height ? ` · ${a.width}×${a.height}` : ""}</span>
        {(a.kind === "image" || a.kind === "svg") && <TextInput ariaLabel="Alt text" value={a.alt ?? ""} onChange={(v) => set({ alt: v || undefined }, "alt")} placeholder="Alt text: what's in the picture?" />}
        {(project.assetFolders ?? []).length > 0 && <Select ariaLabel="Folder" value={a.folder ?? ""} onChange={(v) => set({ folder: v || undefined }, "folder")} options={[{ value: "", label: "No folder" }, ...(project.assetFolders ?? []).map((f) => ({ value: f.id, label: f.name }))]} />}
        <div className="asset-details__actions">
          {a.kind === "font" && font ? <>
            <Button kind="tinted" size="sm" onClick={() => { st.commit((p) => setThemeFont(p, "body", customStack(font.family))); st.flash(`${font.family} is the body font`); }}>Use for body</Button>
            <Button kind="tinted" size="sm" onClick={() => { st.commit((p) => setThemeFont(p, "heading", customStack(font.family))); st.flash(`${font.family} is the heading font`); }}>Use for headings</Button>
          </> : <Button kind="filled" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => void insert()}>{a.kind === "file" ? "Add download link" : "Add to page"}</Button>}
          {confirm
            ? <Button kind="danger" size="sm" onClick={() => { st.commit((p) => removeAsset(p, a.id)); st.flash(usage.length ? `Deleted. ${usage.length} place${usage.length === 1 ? "" : "s"} now show an issue` : "Deleted"); onClose(); }}>{usage.length ? `Delete (used ${usage.length}×)` : "Delete"}</Button>
            : <button type="button" className="icon-chip danger" aria-label={`Delete ${a.name}`} onClick={() => setConfirm(true)}><Trash2 size={14} strokeWidth={2.4} /></button>}
        </div>
        {a.credit && <span className="asset-details__credit" data-credit>Photo by {a.credit.authorUrl ? <a href={a.credit.authorUrl} target="_blank" rel="noreferrer">{a.credit.author}</a> : a.credit.author} on <a href={a.credit.link} target="_blank" rel="noreferrer">{a.credit.source}</a> · {a.credit.licenseUrl ? <a href={a.credit.licenseUrl} target="_blank" rel="noreferrer">{a.credit.license}</a> : a.credit.license}</span>}
        <span className="asset-details__usage">{usage.length ? `Used in ${usage.map((u) => u.where).filter((w, i, arr) => arr.indexOf(w) === i).join(", ")}` : "Not used yet"}</span>
      </div>
    </div>
  );
}

/** Pick an uploaded file (or upload one) for an image / video / file field. */
export function AssetPickerModal({ open, onClose, onPick, kinds, title = "Choose a file" }: { open: boolean; onClose: () => void; onPick: (ref: string, a?: Asset) => void; kinds: AssetKind[]; title?: string }) {
  const project = useStudio((s) => s.project)!;
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"files" | "stock">("files");
  const photos = kinds.includes("image");
  const input = useRef<HTMLInputElement>(null);
  const list = searchAssets(project, { text: q }).filter((a) => kinds.includes(a.kind));
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {photos && (
        <div className="seg assets__tabs" role="tablist" aria-label="Pick from">
          <button type="button" role="tab" aria-selected={tab === "files"} className={`seg__opt${tab === "files" ? " is-on" : ""}`} onClick={() => setTab("files")}>Your files</button>
          <button type="button" role="tab" aria-selected={tab === "stock"} className={`seg__opt${tab === "stock" ? " is-on" : ""}`} onClick={() => setTab("stock")}>Stock photos</button>
        </div>
      )}
      {photos && tab === "stock" ? <StockPanel onPick={(src) => { onPick(src); onClose(); }} /> :
      <div className="asset-picker">
        <div className="assets__bar">
          <label className="assets__search"><Search size={14} strokeWidth={2.4} /><input aria-label="Search files" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <Button kind="tinted" size="sm" icon={<Upload size={14} strokeWidth={2.6} />} onClick={() => input.current?.click()}>Upload</Button>
          <input ref={input} type="file" hidden multiple accept={kinds.includes("font") ? ".woff2,.woff,.ttf,.otf" : kinds.includes("video") ? "video/*" : "image/*,.svg"} aria-label="Upload into picker"
            onChange={async (e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; const ids = await uploadAndReport(f); const a = ids.length === 1 ? assetById(useStudio.getState().project!, ids[0]!) : undefined; if (a && kinds.includes(a.kind)) { onPick(assetRef(a.id), a); onClose(); } }} />
        </div>
        {list.length ? (
          <div className="asset-grid asset-grid--picker">
            {list.map((a) => <button key={a.id} type="button" className="asset-tile" onClick={() => { onPick(assetRef(a.id), a); onClose(); }} title={a.name}><Thumb a={a} /><span className="asset-tile__name">{a.name}</span></button>)}
          </div>
        ) : <p className="hint center">No {kinds.map((k) => ASSET_KINDS.find((x) => x.id === k)!.plural.toLowerCase()).join(" or ")} yet. Upload one{photos ? " or pick a stock photo" : ""}.</p>}
      </div>}
    </Modal>
  );
}

/** URL field that also takes uploaded files: shows the file's name + preview instead of "asset:…". */
export function AssetField({ value, onChange, label, kinds = ["image", "svg"], random, preview = true }: { value: unknown; onChange: (v: string | undefined) => void; label: string; kinds?: AssetKind[]; random?: boolean; preview?: boolean }) {
  const project = useStudio((s) => s.project)!;
  const [open, setOpen] = useState(false);
  const src = useAssetSrc(value);
  const id = assetIdOf(value);
  const a = assetById(project, id);
  const visual = kinds.includes("image") || kinds.includes("svg");
  return (
    <div className="asset-field">
      {preview && visual && !!src && <img className="img-preview" src={src} alt="" />}
      {id ? (
        <div className={`asset-chip${a ? "" : " is-missing"}`}>
          {a ? <Thumb a={a} /> : null}
          <span className="asset-chip__name">{a?.name ?? "Deleted file"}</span>
          <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange(undefined)}><X size={13} strokeWidth={2.8} /></button>
        </div>
      ) : (
        <div className="row-inline">
          <TextInput ariaLabel={label} value={String(value ?? "")} onChange={(v) => onChange(v || undefined)} placeholder="https://" mono />
          {random && <button type="button" className="icon-chip" title="Random photo" onClick={() => onChange(randomStarter())}><Shuffle size={14} strokeWidth={2.4} /></button>}
        </div>
      )}
      <button type="button" className="link-btn" onClick={() => setOpen(true)}>{id ? "Replace" : visual ? "Choose from Assets or stock photos" : "Choose from Assets"}</button>
      <AssetPickerModal open={open} onClose={() => setOpen(false)} kinds={kinds} title={label} onPick={(ref) => onChange(ref)} />
    </div>
  );
}

