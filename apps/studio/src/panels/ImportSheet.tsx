import { useMemo, useRef, useState } from "react";
import { unzipSync } from "fflate";
import { Boxes, Check, ClipboardPaste, Code2, FileArchive, FileWarning, GitBranch, Image as ImageIcon, Layers3, Palette, ScanSearch, TriangleAlert } from "lucide-react";
import { addAsset, assetKindFor, type ImportReport, type Project, type VerifyReport } from "../../../../packages/core/src/index.ts";
import { Button, Segmented, Select, Sheet, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { putBlob } from "../db.ts";
import { importReact, type ImportResult } from "../import/react-import.ts";
import { verifyImport, wrenPage } from "../import/verify.ts";
import { buildHtmlSite } from "../export-html/html.ts";
import { connectGitHub, gitAuth, listRepos, type RepoInfo } from "../git/github.ts";
import { vaultCall } from "../integrations/oneclick.ts";
import { AiImportPane } from "./AiPaste.tsx";

/**
 * v1.2a: Import React code. Paste a component, drop a zip, or pick a GitHub repo; Wren makes a new project from it
 * and shows the import report (also kept in Settings → Code).
 */
const IMPORT_VAULT = "__import";
const enc = new TextEncoder();

/** Store the imported files under their asset ids, add them to the project. */
async function finish(r: ImportResult): Promise<Project> {
  let p = r.project;
  const have = new Set((p.assets ?? []).map((a) => a.id));
  for (const a of r.assets) {
    const id = a.ref.slice(6);
    await putBlob(id, new Blob([a.bytes as BlobPart], { type: a.mime }));
    if (have.has(id)) continue;
    const name = a.path.split("/").pop()!;
    const kind = assetKindFor(a.mime, name) ?? "file";
    p = addAsset(p, { id, name, kind, mime: a.mime, size: a.bytes.length }).project;
  }
  return p;
}

/** A GitHub repo's files at the tip of a branch (source, styles, images; no build output, nothing over 2 MB). */
async function repoFiles(owner: string, repo: string, branch: string, onStep: (s: string) => void): Promise<Record<string, Uint8Array>> {
  const a = await gitAuth(IMPORT_VAULT);
  if (!a) throw new Error("Connect GitHub first");
  const gh = async <T,>(path: string): Promise<T> => {
    const r = await vaultCall(a.url, a.key, { url: `https://api.github.com${path}`, method: "GET", headers: { Accept: "application/vnd.github+json" } });
    const t = await r.text();
    if (r.vaultError) throw new Error(r.vaultError);
    if (!r.ok) throw new Error(`GitHub said ${r.status}`);
    return JSON.parse(t) as T;
  };
  const ref = await gh<{ object: { sha: string } }>(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const tree = await gh<{ tree: { path: string; type: string; sha: string; size?: number }[]; truncated?: boolean }>(`/repos/${owner}/${repo}/git/trees/${ref.object.sha}?recursive=1`);
  const want = tree.tree.filter((t) => t.type === "blob" && (t.size ?? 0) < 2_000_000 && !/(^|\/)(node_modules|dist|build|\.next|\.git|coverage)\//.test(t.path) && /\.(tsx?|jsx?|mjs|css|scss|json|html|md|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm)$/i.test(t.path) && !/package-lock\.json$|yarn\.lock$|pnpm-lock/.test(t.path));
  const out: Record<string, Uint8Array> = {};
  let n = 0;
  const queue = [...want];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const b = await gh<{ content: string; encoding: string }>(`/repos/${owner}/${repo}/git/blobs/${t.sha}`);
      const bin = atob(b.content.replace(/\n/g, ""));
      out[t.path] = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      onStep(`Reading files ${++n} / ${want.length}`);
    }
  }));
  return out;
}

export function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"paste" | "ai" | "zip" | "github">("paste");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [repos, setRepos] = useState<RepoInfo[] | null>(null);
  const [repo, setRepo] = useState("");
  const [authed, setAuthed] = useState<boolean | null>(null);
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } };
  const go = (files: Record<string, Uint8Array>, name: string, source: string) => run("Importing", async () => {
    const r = importReact({ files, name, source });
    const p = await finish(r);
    onClose();
    const st = useStudio.getState();
    st.open(p);
    setTimeout(() => useStudio.getState().setSheet("import"), 50);
  });
  const checkAuth = () => { void gitAuth(IMPORT_VAULT).then(async (a) => { setAuthed(!!a); if (a && !repos) { try { setRepos(await listRepos(a)); } catch (e) { setErr((e as Error).message); } } }); };

  return (
    <Sheet open={open} onClose={onClose} title="Import React code" tall wide>
      <div className="import-sheet">
        <p className="import-sheet__lead">Bring a React app in: pages from its routes, static markup as layers you can edit, the rest as code components that run as written. Nothing is dropped; the report says where everything went.</p>
        <Segmented<"paste" | "ai" | "zip" | "github"> id="import-tab" size="sm" value={tab} onChange={(v) => { setTab(v); if (v === "github") checkAuth(); }} options={[{ value: "paste", label: "Paste code" }, { value: "ai", label: "JXCode AI" }, { value: "zip", label: "Zip file" }, { value: "github", label: "GitHub repo" }]} />
        {tab === "paste" && (
          <div className="import-sheet__pane">
            <TextInput ariaLabel="React code" value={code} onChange={setCode} multiline rows={14} mono placeholder={"export default function App() {\n  return <main>…</main>;\n}"} />
            <Button kind="filled" icon={<ClipboardPaste size={15} strokeWidth={2.5} />} disabled={!code.trim() || !!busy} onClick={() => go({ [/:\s*\w+(\[\])?\s*[,)=]|interface |type \w+ =/.test(code) ? "src/App.tsx" : "src/App.jsx"]: enc.encode(code) }, "Pasted component", "Pasted code")}>{busy || "Import"}</Button>
          </div>
        )}
        {tab === "ai" && <AiImportPane onDone={onClose} />}
        {tab === "zip" && (
          <div className="import-sheet__pane">
            <label className="import-drop">
              <FileArchive size={26} strokeWidth={2} />
              <span>Choose a .zip of the project (with or without node_modules)</span>
              <input type="file" accept=".zip,application/zip" aria-label="Zip file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.arrayBuffer().then((b) => go(unzipSync(new Uint8Array(b), { filter: (x) => !/(^|\/)node_modules\//.test(x.name) }), f.name.replace(/\.zip$/i, ""), f.name)); }} />
            </label>
          </div>
        )}
        {tab === "github" && (
          <div className="import-sheet__pane">
            {authed === false && <Button kind="filled" icon={<GitBranch size={15} strokeWidth={2.5} />} disabled={!!busy} onClick={() => run("Signing in to GitHub", async () => { await connectGitHub(IMPORT_VAULT); setAuthed(true); const a = await gitAuth(IMPORT_VAULT); if (a) setRepos(await listRepos(a)); })}>{busy || "Connect GitHub"}</Button>}
            {authed && (
              <>
                <Select ariaLabel="Repository to import" value={repo} options={[{ value: "", label: repos ? "Pick a repository…" : "Loading…" }, ...(repos ?? []).map((r) => ({ value: r.full_name, label: `${r.full_name}${r.private ? " (private)" : ""}` }))]} onChange={setRepo} />
                <Button kind="filled" icon={<GitBranch size={15} strokeWidth={2.5} />} disabled={!repo || !!busy} onClick={() => { const r = repos!.find((x) => x.full_name === repo)!; void run("Reading the repository", async () => { const files = await repoFiles(r.owner.login, r.name, r.default_branch || "main", setBusy); await go(files, r.name, `github.com/${r.full_name}`); }); }}>{busy || "Import"}</Button>
              </>
            )}
          </div>
        )}
        {err && <p className="warn"><TriangleAlert size={14} strokeWidth={2.6} /> {err}</p>}
      </div>
    </Sheet>
  );
}

const OUTCOME: Record<ImportReport["items"][number]["outcome"], { label: string; icon: typeof Check; tone: string }> = {
  layers: { label: "Layers", icon: Layers3, tone: "green" },
  component: { label: "Component", icon: Boxes, tone: "green" },
  code: { label: "Code component", icon: Code2, tone: "orange" },
  kept: { label: "Kept as written", icon: FileWarning, tone: "gray" },
  style: { label: "Stylesheet", icon: Palette, tone: "green" },
  asset: { label: "Asset", icon: ImageIcon, tone: "green" },
  skipped: { label: "Not imported", icon: TriangleAlert, tone: "red" },
};

/** The import report: counts, then every file + component with where it went. */
export function ImportReportView({ report }: { report: ImportReport }) {
  const [filter, setFilter] = useState<string>("all");
  const groups = useMemo(() => [...new Set(report.items.map((i) => i.outcome))], [report]);
  const list = report.items.filter((i) => filter === "all" || i.outcome === filter);
  const c = report.counts;
  return (
    <div className="import-report">
      <p className="import-report__head"><Check size={15} /> {report.kind === "wren" ? "Project export restored" : `Imported from ${report.source}`}
        {report.kind === "react" && <Button kind="tinted" icon={<ScanSearch size={14} strokeWidth={2.5} />} onClick={() => useStudio.getState().setSheet("verify")}>{report.verify ? `Matches the original: ${Math.round(report.verify.score * 100)}%` : "Check against the original"}</Button>}</p>
      <div className="import-report__counts">
        {[["Pages", c.pages], ["Components", c.components], ["Code components", c.code], ["Elements", c.elements], ["Stylesheets", c.styles], ["Assets", c.assets], ["Event handlers", c.handlers], ["With state", c.state]].map(([k, v]) => <span key={k as string}><strong>{v as number}</strong>{k as string}</span>)}
      </div>
      <div className="cat-chips">
        <button type="button" className={`cat-chip${filter === "all" ? " is-on" : ""}`} onClick={() => setFilter("all")}>All {report.items.length}</button>
        {groups.map((g) => <button key={g} type="button" className={`cat-chip${filter === g ? " is-on" : ""}`} onClick={() => setFilter(g)}>{OUTCOME[g].label} {report.items.filter((i) => i.outcome === g).length}</button>)}
      </div>
      <ul className="import-report__list">
        {list.map((i, k) => { const o = OUTCOME[i.outcome]; const I = o.icon; return (
          <li key={k}><I size={15} strokeWidth={2.4} className={`tone-${o.tone}`} /><div><strong>{i.name ? `${i.name}` : i.path}</strong>{i.name && <code>{i.path}</code>}<span>{i.note}</span></div><em className={`pill pill--${o.tone}`}>{o.label}</em></li>
        ); })}
      </ul>
    </div>
  );
}

export function ImportReportSheet() {
  const sheet = useStudio((s) => s.sheet);
  const report = useStudio((s) => s.project?.importReport);
  if (!report) return null;
  return <Sheet open={sheet === "import"} onClose={() => useStudio.getState().setSheet(null)} title="Import report" tall wide><ImportReportView report={report} /></Sheet>;
}

/** Test hook: import files (path → text or bytes) as a new project, open it, show the report. */
if (typeof window !== "undefined") (window as unknown as { __wrenImport?: (files: Record<string, string | number[]>, name: string) => Promise<string> }).__wrenImport = async (files, name) => {
  const bytes = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? enc.encode(v) : Uint8Array.from(v)]));
  const r = importReact({ files: bytes, name, source: "test" });
  const p = await finish(r);
  useStudio.getState().open(p);
  setTimeout(() => useStudio.getState().setSheet("import"), 50);
  return p.id;
};

/* ---------------------------------------------------------------- v1.2d: check against the original */
const pct = (x: number) => `${Math.round(x * 100)}%`;
const toneOf = (x: number) => (x >= 0.95 ? "green" : x >= 0.8 ? "orange" : "red");

/** Run the side-by-side check on the open project and keep the result in its import report. */
export async function runVerify(stage: HTMLElement, onProgress?: (what: string, done: number, total: number) => void, signal?: { stop: boolean }, widths?: number[]): Promise<VerifyReport | null> {
  const p = useStudio.getState().project;
  if (!p?.importReport || p.importReport.kind !== "react") return null;
  const r = await verifyImport(p, { stage, onProgress, signal, widths });
  useStudio.getState().commit((x) => (x.importReport ? { ...x, importReport: { ...x.importReport, verify: r } } : x));
  return r;
}

export function VerifySheet() {
  const sheet = useStudio((s) => s.sheet);
  const report = useStudio((s) => s.project?.importReport);
  const stage = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState(0);
  const stop = useRef({ stop: false });
  const [open, setOpen] = useState<string | null>(null);
  if (!report || report.kind !== "react") return null;
  const v = report.verify;
  const fit = () => {
    const el = stage.current; if (!el) return;
    for (const f of el.querySelectorAll<HTMLIFrameElement>("iframe")) { const w = Number.parseFloat(f.style.width) || 1280; (f.style as CSSStyleDeclaration & { zoom: string }).zoom = String(Math.min(1, (el.clientWidth / 2 - 8) / w)); }
  };
  const start = async () => {
    if (!stage.current) return;
    stop.current = { stop: false };
    setBusy("Starting");
    const timer = setInterval(fit, 250);
    try { await runVerify(stage.current, (what, d, t) => { setBusy(what); setProg(t ? d / t : 0); requestAnimationFrame(fit); }, stop.current); }
    finally { clearInterval(timer); setBusy(null); }
  };
  return (
    <Sheet open={sheet === "verify"} onClose={() => { stop.current.stop = true; useStudio.getState().setSheet(null); }} title="Check against the original" tall wide>
      <div className="verify">
        <div className="verify__top">
          {v && !busy ? <span className={`verify__score tone-${toneOf(v.score)}`}>{pct(v.score)}</span> : null}
          <p className="verify__lead">{busy ? `${busy}…` : v ? `Matched the original across ${v.pages.length} page${v.pages.length === 1 ? "" : "s"} at ${v.widths.join(", ")} px (checked ${new Date(v.at).toLocaleString()}).` : "Compare your original code with the JXCode import at desktop, tablet, and phone widths. Checks cover content, accessibility, layout, styles, and interactions."}</p>
          {busy ? <Button kind="tinted" onClick={() => { stop.current.stop = true; }}>Stop</Button> : <Button kind="filled" icon={<ScanSearch size={15} strokeWidth={2.5} />} onClick={() => void start()}>{v ? "Check again" : "Run check"}</Button>}
        </div>
        {busy && <div className="verify__bar"><i style={{ width: pct(prog) }} /></div>}
        <div className="verify__labels" hidden={!busy}><span>Original</span><span>JXCode</span></div>
        <div ref={stage} className="verify__stage" hidden={!busy} />
        {v && !busy && (
          <ul className="verify__pages">
            {v.pages.map((pg) => { const ok = pg.steps.filter((s) => s.ok).length; const isOpen = open === pg.path; return (
              <li key={pg.path} className={isOpen ? "is-open" : ""}>
                <button type="button" className="verify__row" onClick={() => setOpen(isOpen ? null : pg.path)} aria-expanded={isOpen}>
                  <strong>{pg.path}</strong>
                  {pg.widths.map((w) => <em key={w.w} className={`pill pill--${toneOf((w.text + w.a11y + w.layout + w.styles) / 4)}`} title={`text ${pct(w.text)} · layout ${pct(w.layout)} · accessibility ${pct(w.a11y)} · styles ${pct(w.styles)}`}>{w.w}px {pct((w.text + w.a11y + w.layout + w.styles) / 4)}</em>)}
                  {pg.steps.length ? <em className={`pill pill--${toneOf(ok / pg.steps.length)}`}>{ok}/{pg.steps.length} actions</em> : null}
                </button>
                {isOpen && (
                  <div className="verify__detail">
                    {pg.error && <p className="warn"><TriangleAlert size={14} strokeWidth={2.6} /> The original didn't run: {pg.error}</p>}
                    {pg.widths.map((w) => (
                      <div key={w.w} className="verify__width">
                        <h4>{w.w}px</h4>
                        <p>Text {pct(w.text)} · Layout {pct(w.layout)} · Accessibility {pct(w.a11y)} · Styles {pct(w.styles)}</p>
                        {w.missing.length > 0 && <p>Missing in JXCode: {w.missing.map((x) => `"${x}"`).join(", ")}</p>}
                        {w.extra.length > 0 && <p>Only in JXCode: {w.extra.map((x) => `"${x}"`).join(", ")}</p>}
                        {w.a11yMissing.length > 0 && <p>Accessibility tree: {w.a11yMissing.join(", ")} not found in JXCode</p>}
                        {w.styleDiffs.length > 0 && <ul>{w.styleDiffs.map((d, i) => <li key={i}><code>{d}</code></li>)}</ul>}
                      </div>
                    ))}
                    {pg.steps.length > 0 && <ul className="verify__steps">{pg.steps.map((s, i) => <li key={i} className={s.ok ? "tone-green" : "tone-red"}>{s.ok ? <Check size={13} strokeWidth={3} /> : <TriangleAlert size={13} strokeWidth={2.6} />} {s.what}<span>{s.detail}</span></li>)}</ul>}
                  </div>
                )}
              </li>
            ); })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** Test hook: run the check with visible frames in a stage of our own; resolves with the report. */
if (typeof window !== "undefined") (window as unknown as { __wrenVerify?: (widths?: number[]) => Promise<VerifyReport | null> }).__wrenVerify = async (widths) => {
  const stage = document.createElement("div");
  stage.style.cssText = "position:fixed;left:0;top:0;width:1600px;height:1000px;display:flex;gap:8px;z-index:-1;opacity:0;pointer-events:none";
  document.body.appendChild(stage);
  try { return await runVerify(stage, undefined, undefined, widths); } finally { stage.remove(); }
};

if (typeof window !== "undefined") (window as unknown as { __wrenSitePage?: (path: string) => string | null }).__wrenSitePage = (path) => { const p = useStudio.getState().project; return p ? wrenPage(buildHtmlSite(p).files, path) : null; };
