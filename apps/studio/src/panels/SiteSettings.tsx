import { useEffect, useState } from "react";
import { ArrowRight, Check, History, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DESCRIPTION_MAX, TITLE_MAX, absoluteUrl, addRedirect, pageTitle, removeRedirect, siteOf, sitemapRoutes, updateRedirect, updateSite, formatBytes, type SiteSettings } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { AssetField } from "./Assets.tsx";
import { ProjectBackupButton } from "../ui/ProjectRecovery.tsx";
import { SiteStylesheet } from "./V09bParity.tsx";
import { useAssetSrc } from "../assets.ts";
import { removeVersion, renameVersion, restoredProject, saveVersion, useVersionTick, versionsOf } from "../versions.ts";
import type { VersionRec } from "../db.ts";
import { isRecoveryVersion, projectRecovery, useProjectRecovery } from "../project-recovery.ts";

export const projectSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";

/** How the page shows up in Google. */
export function SearchPreview({ title, url, description }: { title: string; url: string; description: string }) {
  const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  return (
    <div className="serp" aria-label="Search result preview">
      <span className="serp__url">{url.replace(/^https?:\/\//, "").replace(/\/$/, "") || url}</span>
      <span className="serp__title">{cut(title, TITLE_MAX + 4)}</span>
      <span className={`serp__desc${description ? "" : " is-empty"}`}>{description ? cut(description, DESCRIPTION_MAX + 4) : "Add a description so search results say what this page is about."}</span>
    </div>
  );
}

/** How a shared link looks in WhatsApp, X, LinkedIn, Slack… */
export function SharePreview({ image, title, description, domain }: { image: string; title: string; description: string; domain: string }) {
  const src = useAssetSrc(/^\{\w+\}$/.test(image) ? "" : image);
  return (
    <div className="share-card" aria-label="Share card preview">
      {src ? <img src={src} alt="" /> : <div className="share-card__noimg">{image ? "Image from each item" : "No share image"}</div>}
      <div className="share-card__text"><span className="share-card__domain">{domain}</span><strong>{title}</strong>{description && <span>{description}</span>}</div>
    </div>
  );
}

export function Counter({ n, max }: { n: number; max: number }) {
  return <span className={`counter${n > max ? " is-over" : ""}`}>{n}/{max}</span>;
}

export function SeoSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const site = siteOf(project);
  const set = (patch: Partial<SiteSettings>, key?: string) => commit((p) => updateSite(p, patch), key ? { coalesce: `site:${key}` } : undefined);
  const sample = project.pages.find((p) => p.route !== "/" && !p.collection) ?? project.pages[0]!;
  const redirects = site.redirects ?? [];
  const nfOptions = project.pages.filter((p) => p.route !== "/" && !p.collection);
  const indexed = sitemapRoutes(project).length;
  return (
    <>
      <Group title="Site" footer={site.url ? `Share links + the sitemap use ${site.url}.` : "Add the address your site will live at. It's used for the sitemap, canonical links and share previews."}>
        <Row label="Site URL" stack><TextInput ariaLabel="Site URL" value={site.url ?? ""} onChange={(v) => set({ url: v.trim() || undefined }, "url")} placeholder="https://www.example.com" mono /></Row>
        <Row label={<span className="users__lbl"><strong>Title template</strong><span>{site.titleTemplate ? `e.g. ${pageTitle(project, sample)}` : `Pages are titled "<page> | ${project.name}"`}</span></span>} stack>
          <TextInput ariaLabel="Title template" value={site.titleTemplate ?? ""} onChange={(v) => set({ titleTemplate: v || undefined }, "tpl")} placeholder={`%s | ${project.name}`} />
        </Row>
        <Row label={<span className="srow-label">Default description<Counter n={(site.description ?? "").length} max={DESCRIPTION_MAX} /></span>} stack>
          <TextInput ariaLabel="Default description" multiline rows={2} value={site.description ?? ""} onChange={(v) => set({ description: v || undefined }, "desc")} placeholder="Used by pages that don't have their own" />
        </Row>
        <Row label="Default share image" stack><AssetField label="Default share image" kinds={["image"]} value={site.ogImage} onChange={(v) => set({ ogImage: v })} /></Row>
        <Row label="Language"><TextInput ariaLabel="Site language" value={site.lang ?? ""} onChange={(v) => set({ lang: v.trim() || undefined }, "lang")} placeholder="en" /></Row>
      </Group>
      <Group title="Icon" footer="Upload a square PNG or SVG. The export makes the browser, iPhone and Android icon sizes from it.">
        <Row label="Favicon + app icon" stack><AssetField label="Favicon" kinds={["image", "svg"]} value={site.favicon} onChange={(v) => set({ favicon: v })} /></Row>
        <Row label="Browser bar color">
          <label className="color-field"><span className="color-field__hex">{(site.themeColor ?? project.theme.colors.background).toUpperCase()}</span><span className="color-field__dot" style={{ background: site.themeColor ?? project.theme.colors.background }} />
            <input type="color" aria-label="Browser bar color" value={site.themeColor ?? project.theme.colors.background} onChange={(e) => set({ themeColor: e.target.value }, "theme")} /></label>
        </Row>
      </Group>
      <Group title="Search engines" footer={site.url ? `${indexed} page${indexed === 1 ? "" : "s"} in sitemap.xml. Members-only and hidden pages stay out.` : "sitemap.xml needs the site URL."}>
        <Row label="Sitemap"><Switch label="Sitemap" checked={site.sitemap !== false} onChange={(v) => set({ sitemap: v ? undefined : false })} /></Row>
        <Row label="404 page">
          <Select ariaLabel="404 page" value={site.notFound ?? ""} onChange={(v) => set({ notFound: v || undefined })} options={[{ value: "", label: "Built-in \"Page not found\"" }, ...nfOptions.map((p) => ({ value: p.id, label: p.name }))]} />
        </Row>
        <Row label="robots.txt extra lines" stack><TextInput ariaLabel="robots.txt lines" mono multiline rows={2} value={site.robots ?? ""} onChange={(v) => set({ robots: v || undefined }, "robots")} placeholder="Disallow: /drafts" /></Row>
      </Group>
      <Group title="Redirects" footer="Send old links somewhere new. /blog/* matches everything under /blog. Exported for Vercel + Netlify.">
        {redirects.map((r, i) => (
          <div key={i} className="redirect-row">
            <TextInput ariaLabel={`Redirect ${i + 1} from`} mono value={r.from} onChange={(v) => commit((p) => updateRedirect(p, i, { from: v }), { coalesce: `rd:${i}:from` })} placeholder="/old-page" />
            <ArrowRight size={14} strokeWidth={2.6} className="redirect-row__arrow" />
            <TextInput ariaLabel={`Redirect ${i + 1} to`} mono value={r.to} onChange={(v) => commit((p) => updateRedirect(p, i, { to: v }), { coalesce: `rd:${i}:to` })} placeholder="/new-page" />
            <button type="button" className={`pill-toggle${r.permanent === false ? "" : " is-on"}`} title={r.permanent === false ? "Temporary (302)" : "Permanent (301)"} onClick={() => commit((p) => updateRedirect(p, i, { permanent: r.permanent === false }))}>{r.permanent === false ? "302" : "301"}</button>
            <button type="button" className="icon-chip danger" aria-label={`Remove redirect ${i + 1}`} onClick={() => commit((p) => removeRedirect(p, i))}><Trash2 size={13} strokeWidth={2.4} /></button>
          </div>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => commit((p) => addRedirect(p, { from: "/old-page", to: "/", permanent: true }))}>Add redirect</Button></div>
      </Group>
    </>
  );
}

export function CodeSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const site = siteOf(project);
  const set = (patch: Partial<SiteSettings>, key: string) => commit((p) => updateSite(p, patch), { coalesce: `site:${key}` });
  return (
    <>
      <SiteStylesheet />
      <Group title="Inside <head> on every page" footer="Verification tags, analytics, fonts, pixels. Runs in the exported site, not on the canvas.">
        <TextInput ariaLabel="Head code" mono multiline rows={6} value={site.headCode ?? ""} onChange={(v) => set({ headCode: v || undefined }, "head")} placeholder={'<meta name="google-site-verification" content="…" />'} />
      </Group>
      <Group title="End of <body> on every page" footer="Chat widgets and scripts that should load last. For one spot on a page, use the HTML embed element.">
        <TextInput ariaLabel="Body code" mono multiline rows={6} value={site.bodyCode ?? ""} onChange={(v) => set({ bodyCode: v || undefined }, "body")} placeholder={"<script src=\"https://widget.example.com/chat.js\" defer></script>"} />
      </Group>
    </>
  );
}

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

export function VersionSettings() {
  const project = useStudio((s) => s.project)!;
  const tick = useVersionTick((s) => s.tick);
  const recoveryCopies = useProjectRecovery((state) => state.copies);
  const [list, setList] = useState<VersionRec[] | null>(null);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => { let live = true; void versionsOf(project.id).then((v) => { if (live) setList(v); }); return () => { live = false; }; }, [project.id, tick, recoveryCopies]);
  const st = useStudio.getState();
  const restore = async (v: VersionRec) => {
    const cur = useStudio.getState().project!;
    await saveVersion(cur, `Before restoring ${v.label ?? ago(v.created)}`, true);
    st.commit(() => restoredProject(cur, v), { select: null });
    const pg = useStudio.getState().project!.pages[0];
    if (pg) st.setPage(pg.id);
    st.flash(`Restored ${v.label ? `"${v.label}"` : `the version from ${ago(v.created)}`}. Undo brings your work back.`);
    setConfirm(null);
    setList(await versionsOf(useStudio.getState().project!.id));
  };
  return (
    <>
      <Group title="Portable backup" footer="Includes project data and uploaded files available on this device. Restore with Import → Zip file on Projects. Connection credentials stay outside the backup.">
        <div className="pad"><ProjectBackupButton project={project} /></div>
      </Group>
      <Group title="Save this version" footer="Name the versions you want to keep. Automatic snapshots happen every 5 minutes of editing, when you open the project, and before any restore (the newest 30 are kept). Recovery copies update after failed saves and are kept separately.">
        <div className="new-page">
          <TextInput ariaLabel="Version name" value={name} onChange={setName} placeholder="e.g. Before the redesign" />
          <Button kind="filled" size="md" icon={<History size={15} strokeWidth={2.6} />} disabled={!name.trim()} onClick={async () => { const r = await saveVersion(useStudio.getState().project!, name); setName(""); setList(await versionsOf(project.id)); st.flash(r ? `Saved "${r.label}"` : "Couldn't save the version on this device"); }}>Save</Button>
        </div>
      </Group>
      <Group title={list ? `${list.length} version${list.length === 1 ? "" : "s"}` : "Versions"}>
        {list === null ? <p className="hint center">Loading…</p> : !list.length ? <p className="hint center">No versions yet.</p> : list.map((v) => (
          <div key={v.id} className={`version-row${v.auto ? " is-auto" : ""}`}>
            <span className="version-row__icon">{v.auto ? <History size={14} strokeWidth={2.4} /> : <Check size={14} strokeWidth={3} />}</span>
            <span className="version-row__main">
              {v.auto ? <span className="version-row__name">{v.label ?? "Auto-save"}</span>
                : <input className="version-row__name" aria-label="Rename version" defaultValue={v.label} onBlur={(e) => { if (e.target.value !== v.label) void renameVersion(v, e.target.value); }} />}
              <span className="version-row__meta">{ago(v.created)} · {v.pages} page{v.pages === 1 ? "" : "s"} · {formatBytes(v.size)}{v.projectVersion === project.version ? " · current" : ""}</span>
            </span>
            {confirm === v.id
              ? <span className="row-inline"><Button kind="filled" size="sm" onClick={() => void restore(v)}>Restore</Button><Button kind="gray" size="sm" onClick={() => setConfirm(null)}>Cancel</Button></span>
              : <span className="row-inline">
                  <button type="button" className="icon-chip" aria-label={`Restore ${v.label ?? "auto-save"} from ${ago(v.created)}`} title="Restore" onClick={() => setConfirm(v.id)}><RotateCcw size={14} strokeWidth={2.4} /></button>
                  <button type="button" className="icon-chip danger" aria-label={`Delete version ${v.label ?? ago(v.created)}`} title="Delete" onClick={() => { if (isRecoveryVersion(v)) void projectRecovery.discard(v.projectId); else void removeVersion(v.id); }}><Trash2 size={13} strokeWidth={2.4} /></button>
                </span>}
          </div>
        ))}
      </Group>
    </>
  );
}


export const shareDomain = (site: SiteSettings, name: string) => (site.url ? site.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : `${projectSlug(name)}.app`);
export const pageUrl = (site: SiteSettings, name: string, path: string) => absoluteUrl(site.url || `https://${projectSlug(name)}.app`, path);
