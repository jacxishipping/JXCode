import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, Globe, Lock, RotateCcw, Rocket, Eye, Server, Trash2 } from "lucide-react";
import { Button, Group, Row, Sheet, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { buildExport } from "../export.ts";
import { hostApi, signInToJxcode, useAccount } from "../account/cloud.ts";

/**
 * v1.1a Publish: one click puts the project on JXCode Hosting (your Connect server) at <address>.<domain>.
 * Publish = live; Preview = its own private address to check first; every publish is kept, and any of them can go
 * live again (rollback). Sites can have a password.
 */

export interface HostSite { id: string; project: string; name: string; slug: string; url: string; live: string | null; protected: boolean; created: number; updated: number; primary?: string | null }
export interface HostDomain { domain: string; verified: boolean; primary: boolean; created: number; checked: number | null; records: { type: string; name: string; value: string }[] }
interface HostEnv { keys: { key: string; updated: number }[]; needs: string[]; fromExport: string[]; missing: string[] }
export interface HostDeploy { id: string; status: "building" | "ready" | "failed"; production: boolean; message: string; created: number; finished: number | null; files: number; bytes: number; url: string; log: string; notes: string[]; functions?: string[]; needs?: string[]; provided?: string[] }

let openSet: ((v: boolean) => void) | null = null;
export const openPublish = () => openSet?.(true);

const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString(); };
const kb = (b: number) => (b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);

export function PublishSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => { openSet = setOpen; return () => { openSet = null; }; }, []);
  return <Sheet open={open} onClose={() => setOpen(false)} title="Publish" tall>{open && <PublishBody />}</Sheet>;
}

function PublishBody() {
  const project = useStudio((s) => s.project)!;
  const user = useAccount((s) => s.user);
  const [cfg, setCfg] = useState<{ enabled: boolean; domain: string } | null>(null);
  const [site, setSite] = useState<HostSite | null | undefined>(undefined);
  const [deploys, setDeploys] = useState<HostDeploy[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [slug, setSlug] = useState("");
  const [slugMsg, setSlugMsg] = useState<{ ok: boolean; message?: string } | null>(null);
  const [pw, setPw] = useState("");
  const [showLog, setShowLog] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const c = await hostApi<{ enabled: boolean; domain: string }>("/config");
      setCfg(c);
      if (!c.enabled) return;
      const r = await hostApi<{ sites: HostSite[] }>(`/sites?project=${encodeURIComponent(project.id)}`);
      const s = r.sites[0] ?? null;
      setSite(s);
      if (s) { setSlug(s.slug); setDeploys((await hostApi<{ deploys: HostDeploy[] }>(`/sites/${s.id}/deploys`)).deploys); }
      else setSlug(project.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "my-site");
      setError("");
    } catch (e) { setError((e as Error).message); }
  }, [project.id, project.name]);
  useEffect(() => { if (user) void load(); }, [user?.id, load]); // eslint-disable-line
  useEffect(() => () => { if (poll.current) clearTimeout(poll.current); }, []);
  useEffect(() => {
    if (!cfg?.enabled || site || !slug) return;
    const t = setTimeout(() => { void hostApi<{ ok: boolean; message?: string }>(`/slug?slug=${encodeURIComponent(slug)}`).then(setSlugMsg, () => setSlugMsg(null)); }, 300);
    return () => clearTimeout(t);
  }, [slug, site, cfg?.enabled]);

  const watch = (s: HostSite, depId: string) => {
    const tick = async () => {
      try {
        const d = await hostApi<HostDeploy>(`/sites/${s.id}/deploys/${depId}`);
        setDeploys((list) => [d, ...list.filter((x) => x.id !== d.id)]);
        if (d.status === "building") { poll.current = setTimeout(() => void tick(), 900); return; }
        setBusy("");
        if (d.status === "ready") {
          const fresh = (await hostApi<{ sites: HostSite[] }>(`/sites?project=${encodeURIComponent(project.id)}`)).sites[0] ?? s;
          setSite(fresh);
          useStudio.getState().flash(d.production ? `Live at ${fresh.url.replace(/^https:\/\//, "")}` : "Preview ready");
        } else { setShowLog(d.id); useStudio.getState().flash("The publish failed: see the log"); }
      } catch (e) { setBusy(""); setError((e as Error).message); }
    };
    void tick();
  };

  const publish = async (production: boolean) => {
    setError(""); setBusy(production ? "live" : "preview");
    try {
      let s = site;
      if (!s) s = await hostApi<HostSite>("/sites", { method: "POST", body: { project: project.id, name: project.name, slug } });
      setSite(s);
      const { zip, notes } = await buildExport(project);
      const d = await hostApi<HostDeploy>(`/sites/${s.id}/deploys?production=${production ? 1 : 0}&message=${encodeURIComponent(notes[0] ?? "")}`, { method: "POST", raw: zip });
      setDeploys((list) => [d, ...list]);
      watch(s, d.id);
    } catch (e) { setBusy(""); setError((e as Error).message); }
  };
  const act = async (label: string, fn: () => Promise<unknown>) => { setBusy(label); setError(""); try { await fn(); await load(); } catch (e) { setError((e as Error).message); } setBusy(""); };

  if (!user) return (
    <div className="publish" data-publish="signed-out">
      <div className="publish__hero"><span className="tile" style={{ background: "#2563EB" }}><Globe size={18} color="#fff" /></span><div><strong>Publish {project.name}</strong><span className="hint">Use your JXCode account and Connect server to publish.</span></div></div>
      <Button wide onClick={() => void signInToJxcode()}>Sign in to JXCode</Button>
    </div>
  );
  if (error && !cfg) return <div className="publish"><p className="publish__err" data-publish-error>{error}</p></div>;
  if (!cfg) return <div className="publish"><p className="hint">Checking your server…</p></div>;
  if (!cfg.enabled) return (
    <div className="publish" data-publish="off">
      <p className="hint">Publishing is not configured on this JXCode server. You can export the project and deploy it to your own host.</p>
    </div>
  );
  if (site === undefined) return <div className="publish"><p className="hint">Loading…</p></div>;
  const live = site?.live ? deploys.find((d) => d.id === site.live) : undefined;
  const building = deploys.find((d) => d.status === "building");
  return (
    <div className="publish" data-publish={site ? "site" : "new"}>
      {site ? (
        <div className="publish__live">
          <span className={`publish__dot${site.live ? " is-on" : ""}`} />
          <div className="publish__addr">
            {site.live ? <a href={site.url} target="_blank" rel="noreferrer" data-publish-url>{site.url.replace(/^https:\/\//, "")} <ExternalLink size={13} strokeWidth={2.6} /></a> : <strong>{site.url.replace(/^https:\/\//, "")}</strong>}
            <span className="hint">{site.live ? `Live${live ? ` · published ${ago(live.created)}` : ""}${site.protected ? " · password" : ""}` : "Not live"}</span>
          </div>
        </div>
      ) : (
        <Group title="Address" footer={slugMsg && !slugMsg.ok ? <span className="publish__err">{slugMsg.message}</span> : "You can change it later. Custom domains are coming next."}>
          <Row stack><span className="publish__slug"><TextInput ariaLabel="Site address" value={slug} onChange={(v) => setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, ""))} mono /><span className="publish__domain">.{cfg.domain}</span></span></Row>
        </Group>
      )}
      <div className="publish__btns">
        <Button icon={<Rocket size={15} strokeWidth={2.6} />} disabled={!!busy || !!building || (!site && slugMsg?.ok === false)} onClick={() => void publish(true)}>{busy === "live" || (building?.production && busy) ? "Publishing…" : site?.live ? "Publish changes" : "Publish"}</Button>
        <Button kind="gray" icon={<Eye size={15} strokeWidth={2.6} />} disabled={!!busy || !!building || (!site && slugMsg?.ok === false)} onClick={() => void publish(false)}>{busy === "preview" ? "Building preview…" : "Preview first"}</Button>
      </div>
      {building && <div className="publish__building" data-building><span className="publish__spin" />Building {building.production ? "the live site" : "a preview"}…<pre>{building.log.split("\n").slice(-3).join("\n")}</pre></div>}
      {error && <p className="publish__err" data-publish-error>{error}</p>}

      {site && deploys.length > 0 && (
        <Group title="Publishes" footer="Every publish is kept (the newest 20). Previews have their own address and aren't shown to search engines.">
          {deploys.map((d) => (
            <div key={d.id} className="publish__dep" data-deploy={d.id} data-status={d.status}>
              <div className="publish__dep-main">
                <strong>{d.id === site.live ? "Live" : d.production ? "Published" : "Preview"}{d.status === "failed" ? " · failed" : d.status === "building" ? " · building" : ""}</strong>
                <span className="hint">{ago(d.created)}{d.status === "ready" ? ` · ${d.files} files · ${kb(d.bytes)}` : ""}</span>
                {d.notes.map((n) => <span key={n} className="publish__note">{n}</span>)}
              </div>
              <div className="publish__dep-act">
                {d.status === "ready" && <a className="publish__link" href={d.url} target="_blank" rel="noreferrer">Open</a>}
                {d.status === "ready" && d.id !== site.live && <Button kind="gray" size="sm" icon={<RotateCcw size={13} strokeWidth={2.6} />} disabled={!!busy} onClick={() => void act("promote", () => hostApi(`/sites/${site.id}/deploys/${d.id}/promote`, { method: "POST" }))}>Make live</Button>}
                {d.status === "failed" && <Button kind="plain" size="sm" onClick={() => setShowLog(showLog === d.id ? null : d.id)}>Log</Button>}
              </div>
              {showLog === d.id && <pre className="publish__log" data-deploy-log>{d.log}</pre>}
            </div>
          ))}
        </Group>
      )}

      {site && <DomainsGroup site={site} domain={cfg.domain} onChange={() => void load()} />}
      {site && (live?.functions?.length || deploys.some((d) => d.functions?.length)) ? <ServerGroup site={site} functions={(live ?? deploys.find((d) => d.functions?.length))?.functions ?? []} /> : null}

      {site && (
        <Group title="Settings">
          <Row label="Address" stack><span className="publish__slug"><TextInput ariaLabel="Change address" value={slug} onChange={(v) => setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, ""))} mono /><span className="publish__domain">.{cfg.domain}</span></span></Row>
          {slug !== site.slug && <Row><Button kind="gray" size="sm" disabled={!!busy} onClick={() => void act("slug", () => hostApi(`/sites/${site.id}`, { method: "PATCH", body: { slug } }))}>Change address</Button></Row>}
          <Row label={<span className="publish__row"><Lock size={14} strokeWidth={2.6} />Password</span>}><Switch label="Password protect" checked={site.protected} onChange={(v) => { if (!v) void act("pw", () => hostApi(`/sites/${site.id}`, { method: "PATCH", body: { password: "" } })); else setPw(" "); }} /></Row>
          {(pw !== "" && !site.protected) && <>
            <Row stack><TextInput ariaLabel="Site password" value={pw.trim()} onChange={setPw} placeholder="At least 6 characters" /></Row>
            <Row><Button size="sm" disabled={!!busy || pw.trim().length < 6} onClick={() => void act("pw", async () => { await hostApi(`/sites/${site.id}`, { method: "PATCH", body: { password: pw.trim() } }); setPw(""); })}>Set password</Button></Row>
          </>}
          {site.live && <Row><Button kind="plain" size="sm" disabled={!!busy} onClick={() => void act("off", () => hostApi(`/sites/${site.id}/unpublish`, { method: "POST" }))}>Take the site offline</Button></Row>}
          <Row><Button kind="danger" size="sm" icon={<Trash2 size={13} strokeWidth={2.6} />} disabled={!!busy} onClick={() => { if (confirm(`Delete ${site.url.replace(/^https:\/\//, "")} and every publish?`)) void act("del", () => hostApi(`/sites/${site.id}`, { method: "DELETE" })); }}>Delete the site</Button></Row>
        </Group>
      )}
    </div>
  );
}

const copyText = (t: string) => { void navigator.clipboard?.writeText(t).then(() => useStudio.getState().flash("Copied"), () => useStudio.getState().flash("Couldn't copy: select it instead")); };

/** v1.1b: the site on your own domain (CNAME / A + TXT, checked by Wren, certificates issued automatically). */
function DomainsGroup({ site, domain, onChange }: { site: HostSite; domain: string; onChange: () => void }) {
  const [list, setList] = useState<HostDomain[] | null>(null);
  const [add, setAdd] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { try { setList((await hostApi<{ domains: HostDomain[] }>(`/sites/${site.id}/domains`)).domains); } catch (e) { setMsg((e as Error).message); } }, [site.id]);
  useEffect(() => { void load(); }, [load]);
  const act = async (label: string, fn: () => Promise<unknown>, after?: (r: unknown) => void) => { setBusy(label); setMsg(""); try { const r = await fn(); after?.(r); await load(); onChange(); } catch (e) { setMsg((e as Error).message); } setBusy(""); };
  return (
    <Group title="Your domain" footer={`Add the records below at your DNS provider to point your domain at ${site.slug}.${domain}. JXCode verifies them and enables HTTPS.`}>
      {(list ?? []).map((d) => (
        <div key={d.domain} className="publish__domainrow" data-domain={d.domain} data-verified={d.verified ? "yes" : "no"}>
          <div className="publish__domainhead">
            <span className={`publish__dot${d.verified ? " is-on" : ""}`} />
            <strong>{d.domain}</strong>
            <span className={`publish__chip${d.verified ? " is-ok" : ""}`}>{d.verified ? (d.primary ? "Connected · main address" : "Connected") : "Waiting for DNS"}</span>
          </div>
          {!d.verified && (
            <table className="publish__dns"><thead><tr><th>Type</th><th>Name</th><th>Value</th><th /></tr></thead><tbody>
              {d.records.map((r) => <tr key={r.type + r.name}><td>{r.type}</td><td><code>{r.name}</code></td><td><code>{r.value}</code></td><td><button type="button" className="publish__copy" aria-label={`Copy ${r.type} value`} onClick={() => copyText(r.value)}><Copy size={13} strokeWidth={2.6} /></button></td></tr>)}
            </tbody></table>
          )}
          {!d.verified && <p className="hint publish__dnshint">Add the {d.records[0]?.type} record (or just the TXT one to prove it's yours first). DNS changes can take a few minutes.{d.checked ? ` Last checked ${new Date(d.checked).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : ""}</p>}
          <div className="publish__domainact">
            {!d.verified && <Button size="sm" disabled={!!busy} onClick={() => void act(`check:${d.domain}`, () => hostApi<HostDomain>(`/sites/${site.id}/domains/${encodeURIComponent(d.domain)}/check`, { method: "POST" }), (r) => { if (!(r as HostDomain).verified) setMsg(`${d.domain} doesn't point here yet`); else useStudio.getState().flash(`${d.domain} is connected`); })}>{busy === `check:${d.domain}` ? "Checking…" : "Check now"}</Button>}
            {d.verified && !d.primary && <Button kind="gray" size="sm" disabled={!!busy} onClick={() => void act("primary", () => hostApi(`/sites/${site.id}/domains/${encodeURIComponent(d.domain)}/primary`, { method: "POST" }))}>Make main address</Button>}
            {d.verified && d.primary && <Button kind="plain" size="sm" disabled={!!busy} onClick={() => void act("primary", () => hostApi(`/sites/${site.id}/primary`, { method: "DELETE" }))}>Use {site.slug}.{domain} as the main address</Button>}
            <Button kind="plain" size="sm" disabled={!!busy} onClick={() => void act("rm", () => hostApi(`/sites/${site.id}/domains/${encodeURIComponent(d.domain)}`, { method: "DELETE" }))}>Remove</Button>
          </div>
        </div>
      ))}
      <Row stack><span className="publish__slug"><TextInput ariaLabel="Add a domain" value={add} onChange={setAdd} placeholder="www.yourdomain.com" mono /><Button size="sm" disabled={!!busy || !add.trim()} onClick={() => void act("add", () => hostApi<HostDomain>(`/sites/${site.id}/domains`, { method: "POST", body: { domain: add } }), () => setAdd(""))}>Add</Button></span></Row>
      {msg && <Row><span className="publish__err" data-domain-msg>{msg}</span></Row>}
    </Group>
  );
}

/** v1.1b: server functions (form emails, checkout, MCP) run on JXCode Hosting; their secrets + log live here. */
function ServerGroup({ site, functions }: { site: HostSite; functions: string[] }) {
  const [env, setEnv] = useState<HostEnv | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState("");
  const [logs, setLogs] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { try { setEnv(await hostApi<HostEnv>(`/sites/${site.id}/env`)); } catch (e) { setMsg((e as Error).message); } }, [site.id]);
  useEffect(() => { void load(); }, [load]);
  const save = async (vars: Record<string, string | null>) => { setBusy(true); setMsg(""); try { setEnv(await hostApi<HostEnv>(`/sites/${site.id}/env`, { method: "PUT", body: { vars } })); setVals({}); useStudio.getState().flash("Saved: functions restart with it"); } catch (e) { setMsg((e as Error).message); } setBusy(false); };
  const set = env?.keys.map((k) => k.key) ?? [];
  return (
    <Group title={<span className="publish__row"><Server size={14} strokeWidth={2.6} />Server functions</span>} footer="Secrets from your connections ship inside each publish (sealed on the server). Values set here win over them and never leave the server.">
      <Row label={<span className="publish__fns" data-functions>{functions.map((f) => <code key={f}>/api/{f}</code>)}</span>} />
      {(env?.missing ?? []).map((k) => (
        <Row key={k} label={<span className="publish__row"><strong>{k}</strong><span className="publish__need">needed</span></span>} stack>
          <span className="publish__slug"><TextInput ariaLabel={`Value for ${k}`} value={vals[k] ?? ""} onChange={(v) => setVals({ ...vals, [k]: v })} mono /><Button size="sm" disabled={busy || !vals[k]} onClick={() => void save({ [k]: vals[k]! })}>Save</Button></span>
        </Row>
      ))}
      {set.map((k) => <Row key={k} label={<code>{k}</code>}><span className="hint">set</span><Button kind="plain" size="sm" disabled={busy} onClick={() => void save({ [k]: null })}>Remove</Button></Row>)}
      {(env?.fromExport ?? []).filter((k) => !set.includes(k)).map((k) => <Row key={k} label={<code>{k}</code>}><span className="hint">from your connections</span></Row>)}
      <Row stack><span className="publish__slug"><TextInput ariaLabel="New variable name" value={newKey} onChange={(v) => setNewKey(v.toUpperCase().replace(/[^A-Z0-9_]/g, ""))} placeholder="ANOTHER_SECRET" mono /><TextInput ariaLabel="New variable value" value={vals.__new ?? ""} onChange={(v) => setVals({ ...vals, __new: v })} placeholder="value" mono /><Button kind="gray" size="sm" disabled={busy || !newKey || !vals.__new} onClick={() => void save({ [newKey]: vals.__new! }).then(() => setNewKey(""))}>Add</Button></span></Row>
      <Row><Button kind="gray" size="sm" onClick={() => void hostApi<{ lines: string[] }>(`/sites/${site.id}/logs`).then((r) => setLogs(r.lines), (e: Error) => setMsg(e.message))}>{logs ? "Refresh log" : "Show function log"}</Button></Row>
      {logs && <pre className="publish__log" data-fn-log>{logs.length ? logs.slice(-80).join("\n") : "Nothing yet: requests and errors from your functions show up here."}</pre>}
      {msg && <Row><span className="publish__err">{msg}</span></Row>}
    </Group>
  );
}
