import { useState } from "react";
import { Check, ChevronLeft, CircleAlert, Loader2, Radio } from "lucide-react";
import { DATA_SERVICES, addDataSource, oneClickConn, type DataService, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Group, Select, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { BackendPicker, OneClickRow } from "./OneClickRow.tsx";
import {
  airtableBases, airtablePreview, airtableTables, firestoreCollections, firestorePreview, notionDatabases, notionPreview, sheetPreview, sheetTabs, supabasePreview, supabaseTables,
  type Choice, type Preview,
} from "../integrations/datasources.ts";

/**
 * Data → Add live data (v1.0j): pick a service, sign in once, pick the table, see the first records, add it.
 * The records land in a list (bind it to any repeater) that loads when the chosen page opens.
 */

type Step = { at: "service" } | { at: "pick"; service: DataService };

export function LiveDataPanel({ project }: { project: Project }) {
  const [step, setStep] = useState<Step>({ at: "service" });
  return (
    <div className="detail live-data" data-live-data={step.at === "service" ? "service" : step.service}>
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#0A84FF" }}><Radio size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles">
          <h2 className="detail__title">Add live data</h2>
          <span className="detail__sub">Records from a sheet, a base or a database, in your app's lists. They load fresh every time the page opens.</span>
        </div>
      </header>
      {step.at === "service" ? (
        <Group title="Where's your data?">
          <div className="live-data__services">
            {DATA_SERVICES.map((s) => (
              <button key={s.id} type="button" className="live-data__service" data-service={s.id} onClick={() => setStep({ at: "pick", service: s.id })}>
                <IntegrationLogo id={s.id} size={40} />
                <span><strong>{s.name}</strong><em>{s.what}</em></span>
              </button>
            ))}
          </div>
        </Group>
      ) : (
        <>
          <button type="button" className="back" onClick={() => setStep({ at: "service" })}><ChevronLeft size={20} strokeWidth={2.6} /><span>All sources</span></button>
          <ServicePicker project={project} service={step.service} />
        </>
      )}
    </div>
  );
}

function ServicePicker({ project, service }: { project: Project; service: DataService }) {
  const info = DATA_SERVICES.find((s) => s.id === service)!;
  const ready = info.needs === "oneclick" ? !!oneClickConn(project, service) : !!oneClickConn(project, service)?.config.projectRef;
  return (
    <>
      <Group title={`1. ${info.needs === "oneclick" ? "Connect" : "Your project"}`}>
        <OneClickRow project={project} service={service} hint={info.needs === "oneclick" ? `Sign in to ${info.name} once. JXCode keeps the credentials on its server, outside your app.` : `Sign in to ${service === "supabase" ? "Supabase" : "Firebase"} and pick the project.`}>
          {info.needs === "backend" && <BackendPicker project={project} service={service as "supabase" | "firebase"} />}
        </OneClickRow>
      </Group>
      {ready && <PickTable project={project} service={service} />}
    </>
  );
}

function PickTable({ project, service }: { project: Project; service: DataService }) {
  const { commit, flash, setDataSel } = useStudio.getState();
  const pageId = useStudio((s) => s.pageId);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [link, setLink] = useState("");
  const [list, setList] = useState<(Choice & Record<string, unknown>)[] | null>(null);
  const [parent, setParent] = useState<{ id: string; name: string; title?: string } | null>(null);
  const [children, setChildren] = useState<(Choice & Record<string, unknown>)[] | null>(null);
  const [typed, setTyped] = useState("");
  const [pv, setPv] = useState<Preview | null>(null);
  const [page, setPage] = useState(project.pages.find((p) => p.id === pageId)?.id ?? project.pages[0]!.id);
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } setBusy(""); };

  const load = () => run("list", async () => {
    if (service === "airtable") setList(await airtableBases(project));
    else if (service === "notion") setList(await notionDatabases(project));
    else if (service === "supabase") setList(await supabaseTables(project));
    else if (service === "firebase") setList(await firestoreCollections(project));
  });
  const pick = (c: Choice & Record<string, unknown>) => run(c.id, async () => {
    setPv(null);
    if (service === "airtable") { setParent(c); setChildren(await airtableTables(project, c.id)); return; }
    if (service === "notion") setPv(await notionPreview(project, c));
    if (service === "supabase") setPv(await supabasePreview(project, c as never));
    if (service === "firebase") setPv(await firestorePreview(project, c.id));
  });
  const pickChild = (c: Choice & Record<string, unknown>) => run(c.id, async () => {
    if (service === "airtable" && parent) setPv(await airtablePreview(project, parent, c as never));
    if (service === "google-sheets" && parent) setPv(await sheetPreview(project, { id: parent.id, title: parent.title ?? "" }, c.id));
  });
  const add = () => {
    if (!pv) return;
    let key = "";
    commit((p) => { const r = addDataSource(p, { ...pv.pick, pageId: page }); key = r?.key ?? ""; return r?.project ?? p; });
    if (key) { flash(`${pv.pick.name} is in your app: bind “${key}” to a list`); setDataSel({ kind: "state", id: key }); }
    else setErr("Couldn't add it");
  };

  const options = (items: (Choice & Record<string, unknown>)[], onPick: (c: Choice & Record<string, unknown>) => void) => (
    <div className="oneclick-pick__list">
      {items.length ? items.map((c) => <Button key={c.id} kind="tinted" size="sm" disabled={!!busy} onClick={() => onPick(c)}>{busy === c.id ? "Reading…" : c.name}{c.hint ? <em className="live-data__hint"> {c.hint}</em> : null}</Button>)
        : <span className="hint">Nothing here yet.</span>}
    </div>
  );

  return (
    <>
      <Group title="2. Pick the data">
        <div className="pad live-data__pick">
          {service === "google-sheets" ? (
            <>
              <span className="hint">Paste the sheet's link to connect it without granting access to the rest of your Drive.</span>
              <div className="add-row">
                <TextInput ariaLabel="Sheet link" value={link} onChange={setLink} placeholder="https://docs.google.com/spreadsheets/d/…" mono />
                <Button kind="filled" size="sm" disabled={!link.trim() || !!busy} onClick={() => void run("tabs", async () => { const r = await sheetTabs(project, link); setParent({ id: r.id, name: r.title, title: r.title }); setChildren(r.tabs); })}>{busy === "tabs" ? "Opening…" : "Open"}</Button>
              </div>
              {parent && children && <><span className="hint">Tabs in <b>{parent.name}</b>:</span>{options(children, pickChild)}</>}
            </>
          ) : (
            <>
              {!list && <Button kind="filled" size="sm" disabled={!!busy} onClick={() => void load()}>{busy === "list" ? "Looking…" : service === "airtable" ? "Show my bases" : service === "notion" ? "Show my databases" : service === "supabase" ? "Show my tables" : "Show my collections"}</Button>}
              {list && options(list, pick)}
              {service === "notion" && list && <span className="hint">Missing a database? In Notion, open its menu, choose Connections, and add the app registered for your JXCode server.</span>}
              {service === "firebase" && list && (
                <div className="add-row">
                  <TextInput ariaLabel="Collection name" value={typed} onChange={setTyped} placeholder={list.length ? "Or type a collection name" : "Collection name, e.g. posts"} mono />
                  <Button kind="tinted" size="sm" disabled={!typed.trim() || !!busy} onClick={() => void pick({ id: typed.trim(), name: typed.trim() })}>Read</Button>
                </div>
              )}
              {service === "airtable" && parent && children && <><span className="hint">Tables in <b>{parent.name}</b>:</span>{options(children, pickChild)}</>}
            </>
          )}
          {err && <p className="int-err" role="alert"><CircleAlert size={14} /> {err}</p>}
        </div>
      </Group>

      {pv && (
        <Group title={`3. ${pv.pick.name}: ${pv.pick.fields.length} fields`} footer={pv.rows.length ? `First ${Math.min(pv.rows.length, 5)} records. Your app reads up to 100 when the page opens.` : "No records yet: the list fills in once there are some."}>
          <div className="pad live-data__preview" data-preview={pv.pick.name}>
            <div className="live-data__table-wrap">
              <table className="live-data__table">
                <thead><tr>{pv.pick.fields.slice(0, 8).map((f) => <th key={f.key}><span className="mono">{f.key}</span><em>{f.type === "string" ? "text" : f.type === "boolean" ? "yes/no" : f.type}</em></th>)}</tr></thead>
                <tbody>{pv.rows.slice(0, 5).map((r, i) => <tr key={i}>{pv.pick.fields.slice(0, 8).map((f) => <td key={f.key}>{String(r[f.key] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {pv.warning && <p className="int-err live-data__warn" role="alert"><CircleAlert size={14} /> {pv.warning}</p>}
            {pv.fix && <Button kind="tinted" size="sm" disabled={!!busy} onClick={() => void run("fix", async () => { await pv.fix!.run(); setPv({ ...pv, warning: undefined, fix: undefined }); flash("Visitors can read it now"); })}>{busy === "fix" ? "Fixing…" : pv.fix.label}</Button>}
            <div className="add-row">
              <Select ariaLabel="Load on page" value={page} onChange={setPage} options={project.pages.filter((p) => !p.id.startsWith("cmp:")).map((p) => ({ value: p.id, label: `Load on ${p.name}` }))} />
              <Button kind="filled" icon={<Check size={15} strokeWidth={2.8} />} onClick={add}>Add to my app</Button>
            </div>
          </div>
        </Group>
      )}
      {busy && busy !== "list" && !pv && <p className="hint pad"><Loader2 size={14} className="spin" /> Working…</p>}
    </>
  );
}
