import { Check, TriangleAlert } from "lucide-react";
import { PagePresentSetting } from "./V11jNav.tsx";
import { mobileGate } from "../../../../packages/core/src/index.ts";
import { DESCRIPTION_MAX, SCHEMA_PRESETS, TITLE_MAX, fillRoute, pageDescription, pageImage, pageTitle, placeholderFields, recordForPage, siteOf, structuredData, updatePageMeta, updateSite,
  type PageMeta } from "../../../../packages/core/src/index.ts";
import { Group, Row, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { AssetField } from "./Assets.tsx";
import { Counter, SearchPreview, SharePreview, pageUrl, shareDomain } from "./SiteSettings.tsx";

/** SEO + sharing for one page. CMS pages use {field} placeholders, previewed with their first item. */
export function PageSettings() {
  const project = useStudio((s) => s.project)!;
  const id = useStudio((s) => s.pageSettings);
  const pg = project.pages.find((p) => p.id === id);
  if (!pg) return <p className="hint center">That page is gone.</p>;
  const st = useStudio.getState();
  const m: PageMeta = pg.meta ?? {};
  const set = (patch: Partial<PageMeta>, key: string) => st.commit((p) => updatePageMeta(p, pg.id, patch), { coalesce: `meta:${pg.id}:${key}` });
  const site = siteOf(project);
  const fields = placeholderFields(project, pg);
  const item = pg.collection ? recordForPage(project, pg.id, null) : null;
  const title = pageTitle(project, pg, item);
  const desc = pageDescription(project, pg, item);
  const image = pageImage(project, pg, item);
  const url = pageUrl(site, project.name, fillRoute(pg.route, item));
  const schemaOk = !m.schema?.trim() || !!structuredData(m.schema);
  const isNotFound = site.notFound === pg.id;
  const chips = (key: "title" | "description") => fields.length > 0 && (
    <div className="chips chips--fields" aria-label={`Insert a field into the ${key}`}>
      {fields.filter((f) => f.type !== "image" && f.type !== "boolean").map((f) => (
        <button key={f.key} type="button" className="chip" onClick={() => set({ [key]: `${(m[key] ?? "").trimEnd()}${m[key] ? " " : ""}{${f.key}}` }, `${key}-chip`)}>{`{${f.key}}`}</button>
      ))}
    </div>
  );
  return (
    <div className="page-settings">
      <Group title={`${pg.name} · ${pg.route}`} footer={pg.collection ? `One page per ${project.data.collections.find((c) => c.id === pg.collection)?.name ?? "item"}. Tap a field to drop it in; previews use the first item.` : undefined}>
        <SearchPreview title={title} url={url} description={desc} />
      </Group>
      {mobileGate(project).allowed && <PagePresentSetting pageId={pg.id} />}
      <Group title="Search">
        <Row label={<span className="srow-label">Title<Counter n={title.length} max={TITLE_MAX} /></span>} stack>
          <TextInput ariaLabel="Page title" value={m.title ?? ""} onChange={(v) => set({ title: v || undefined }, "title")} placeholder={pg.collection ? `{${fields.find((f) => f.type === "text")?.key ?? "title"}}` : pg.name} />
          {chips("title")}
        </Row>
        <Row label={<span className="srow-label">Description<Counter n={desc.length} max={DESCRIPTION_MAX} /></span>} stack>
          <TextInput ariaLabel="Page description" multiline rows={3} value={m.description ?? ""} onChange={(v) => set({ description: v || undefined }, "desc")} placeholder={site.description ? `Default: ${site.description}` : "One or two sentences about this page"} />
          {chips("description")}
        </Row>
        <Row label="Hide from search engines"><Switch label="Hide from search engines" checked={!!m.noindex} onChange={(v) => set({ noindex: v || undefined }, "noindex")} /></Row>
        {!pg.collection && pg.route !== "/" && (
          <Row label="Use as the 404 page"><Switch label="Use as the 404 page" checked={isNotFound} onChange={(v) => st.commit((p) => updateSite(p, { notFound: v ? pg.id : undefined }))} /></Row>
        )}
      </Group>
      <Group title="Share card" footer="What WhatsApp, X, LinkedIn and Slack show when someone shares this page.">
        <SharePreview image={image} title={title} description={desc} domain={shareDomain(site, project.name)} />
        {pg.collection && fields.some((f) => f.type === "image") && (
          <Row label="Image from each item">
            <Select ariaLabel="Share image field" value={/^\{\w+\}$/.test(m.ogImage ?? "") ? m.ogImage!.slice(1, -1) : ""} onChange={(v) => set({ ogImage: v ? `{${v}}` : undefined }, "og-field")}
              options={[{ value: "", label: "None" }, ...fields.filter((f) => f.type === "image").map((f) => ({ value: f.key, label: f.label }))]} />
          </Row>
        )}
        {!/^\{\w+\}$/.test(m.ogImage ?? "") && <Row label="Share image" stack><AssetField label="Share image" kinds={["image"]} value={m.ogImage} onChange={(v) => set({ ogImage: v }, "og")} /></Row>}
      </Group>
      <Group title="Structured data" footer="JSON-LD helps Google show rich results (ratings, events, FAQs). Pick a starter, then fill it in.">
        <Row label="Start from">
          <Select ariaLabel="Structured data starter" value="" onChange={(v) => { const pre = SCHEMA_PRESETS.find((x) => x.id === v); if (pre) set({ schema: JSON.stringify(pre.build(project, pg), null, 2) }, "schema-pre"); }}
            options={[{ value: "", label: m.schema ? "Replace with…" : "Choose…" }, ...SCHEMA_PRESETS.map((x) => ({ value: x.id, label: x.label }))]} />
        </Row>
        <TextInput ariaLabel="Structured data JSON" mono multiline rows={6} value={m.schema ?? ""} onChange={(v) => set({ schema: v || undefined }, "schema")} placeholder='{ "@context": "https://schema.org", "@type": "Organization" }' />
        {m.schema?.trim() && <p className={`schema-status${schemaOk ? " is-ok" : ""}`}>{schemaOk ? <><Check size={13} strokeWidth={3} /> Valid JSON</> : <><TriangleAlert size={13} strokeWidth={2.6} /> Not valid JSON yet</>}</p>}
      </Group>
      <Group title="Advanced" footer="Page code goes into this page's own HTML (it runs when someone lands here directly).">
        <Row label="Canonical URL" stack><TextInput ariaLabel="Canonical URL" mono value={m.canonical ?? ""} onChange={(v) => set({ canonical: v.trim() || undefined }, "canonical")} placeholder={url} /></Row>
        <Row label="Code in this page's <head>" stack><TextInput ariaLabel="Page head code" mono multiline rows={3} value={m.head ?? ""} onChange={(v) => set({ head: v || undefined }, "head")} placeholder={'<meta name="…" content="…" />'} /></Row>
      </Group>
    </div>
  );
}
