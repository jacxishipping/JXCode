import { useNavItem } from "../nav.ts";
import { useEffect, useMemo, useState } from "react";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { ChevronLeft, Copy, Database, KeyRound, LayoutList, Link2, Plug, Plus, Search, Send, ShieldCheck, Trash2, X } from "lucide-react";
import {
  CATEGORY_LABEL, INTEGRATIONS, addConnection, addEndpoint, connectionName, createNode, envPrefix, envVarsOf, fieldsFromSample, getPath, insertNode, isGraphql,
  manifestOf, oneClickById, providerOf, removeConnection, removeEndpoint, secretFields, setBinding, updateApi, updateConnection, updateEndpoint, urlOk, useAsDataSource,
  type ApiAuth, type ApiEndpoint, type HttpMethod, type IntegrationManifest, type IntegrationRef, type Project,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { currentPage, useStudio } from "../state.ts";
import { useVault, vaultForget, vaultSet } from "../integrations/vault.ts";
import { cancelOAuth, oauthMode, redirectUri, runOAuth } from "../integrations/oauth.ts";
import { callSaved, oauthAppOf, type CallResult } from "../integrations/call.ts";
import { AppMcpDetail, AppMcpRow, McpDetail } from "./McpPanels.tsx";
import { cancelOneClick, connectBase, connectProviders, disconnectOneClick, serviceStatus } from "../integrations/oneclick.ts";
import { ComingSoon, useProviderInfo, useServiceStatus } from "../ui/ComingSoon.tsx";
import { startOneClick, useSignIn } from "../integrations/signin.ts";

/**
 * v1.0a Integrations: the catalog, your connections, saved requests (test them, load lists from them, call them
 * from actions). OAuth first; keys + tokens only when an API has no OAuth. Secrets never enter the project.
 */

const commit = (fn: (p: Project) => Project, coalesce?: string) => useStudio.getState().commit(fn, coalesce ? { coalesce } : undefined);
const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const AUTH_OPTS: { value: ApiAuth | "key"; label: string }[] = [{ value: "none", label: "None" }, { value: "key", label: "API key" }, { value: "bearer", label: "Token" }, { value: "basic", label: "Basic" }, { value: "oauth2", label: "OAuth 2" }];

function Tile({ m, size = 32 }: { m?: IntegrationManifest; size?: number }) {
  return <IntegrationLogo id={m?.id} size={size} />;
}

function useStatus(project: Project, c: IntegrationRef): string {
  const v = useVault(project.id, c.id);
  const m = manifestOf(providerOf(c));
  if (!c.api) return m?.settings?.every((s) => !s.required || c.config[s.key]?.trim()) ? "Set up" : "Needs settings";
  const n = c.mcp ? c.mcp.tools.length : c.api.endpoints.length;
  const reqs = c.mcp ? (n ? `${n} tool${n === 1 ? "" : "s"}` : "MCP · no tools yet") : `${n} request${n === 1 ? "" : "s"}`;
  if (c.api.auth === "none") return `${reqs} · no sign-in`;
  if (!v) return reqs;
  if (c.api.auth === "connect") return v.WREN_KEY ? `Connected${c.config.account ? ` as ${c.config.account}` : ""} · ${reqs}` : `Not connected · ${reqs}`;
  if (c.api.auth === "oauth2") return v.ACCESS_TOKEN ? `${reqs} · connected${c.config.account ? ` as ${c.config.account}` : ""}` : `${reqs} · not connected`;
  return secretFields(c).every((f) => f.optional || v[f.field]) ? `${reqs} · key on this device` : `${reqs} · needs a key`;
}

function ConnRow({ project, c, on, pick }: { project: Project; c: IntegrationRef; on: boolean; pick: () => void }) {
  const status = useStatus(project, c);
  return (
    <button type="button" className={`nav-row${on ? " is-on" : ""}`} onClick={pick} data-conn={c.id}>
      <Tile m={manifestOf(providerOf(c))} />
      <span className="nav-row__main"><span className="nav-row__name">{connectionName(c)}</span><span className="nav-row__sub">{status}</span></span>
    </button>
  );
}

export function IntegrationsPage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  // v2.5f the open connection lives in the address (?item=<connection>, ?item=add, ?item=app-mcp).
  const [item, setItem] = useNavItem("integrations");
  const adding = item === "add" || (!item && !project.integrations.length);
  const setAdding = (v: boolean) => setItem(v ? "add" : null);
  const selected = item === "add" ? null : item;
  const appOn = !adding && selected === "app-mcp";
  const cur = appOn ? undefined : project.integrations.find((c) => c.id === selected) ?? (adding ? undefined : project.integrations[0]);
  const pick = (id: string | null) => setItem(id);
  const list = (
    <div className="int-list">
      <AppMcpRow project={project} on={appOn} pick={() => pick("app-mcp")} />
      {project.integrations.map((c) => <ConnRow key={c.id} project={project} c={c} on={!adding && cur?.id === c.id} pick={() => pick(c.id)} />)}
      <div className="pad"><Button kind={adding ? "filled" : "tinted"} size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => setAdding(true)}>Add integration</Button></div>
    </div>
  );
  const detail = appOn ? <AppMcpDetail project={project} /> : adding || !cur ? <Catalog project={project} onAdded={(id) => pick(id)} /> : <ConnDetail key={cur.id} project={project} c={cur} onRemoved={() => pick(null)} />;
  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <div className="wpage__pane">
          <div className="wpage__nav"><button type="button" className="back" onClick={() => useStudio.getState().setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
          <h1 className="wpage__title">Integrations</h1>
          {list}
          {detail}
        </div>
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Integrations</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
    </div>
  );
}

// ---------------------------------------------------------------- One-click sign-in

function useAvailable(provider: string | undefined): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { let live = true; void connectProviders().then((ids) => { if (live) setOn(ids ? !!provider && ids.has(provider) : null); }); return () => { live = false; }; }, [provider]);
  return on;
}

function OneClickSignIn({ project, c }: { project: Project; c: IntegrationRef }) {
  const t = oneClickById(c.provider);
  const v = useVault(project.id, c.id);
  const busy = useSignIn((s) => s.busy === c.id);
  const err = useSignIn((s) => s.err[c.id] ?? "");
  const available = useAvailable(c.api?.connect?.provider ?? t?.provider);
  const host = (() => { try { return new URL(c.config.connectUrl || connectBase()).host; } catch { return "JXCode Connect"; } })();
  const name = t?.name ?? connectionName(c);
  const connected = !!v?.WREN_KEY;
  const soon = useServiceStatus(c.provider) === "soon" && !connected;
  return (
    <Group title="Sign-in" footer={connected ? `Tokens stay on ${host}, refreshed for you. Your exported app gets its own key in .env.local, so it keeps working with no setup.` : `One click: approve ${name} and you're done. No developer portals, no keys.`}>
      <div className="pad int-connect int-oneclick" data-oneclick={c.id}>
        {connected
          ? <><span className="int-ok"><ShieldCheck size={15} strokeWidth={2.4} /> Connected{c.config.account ? ` as ${c.config.account}` : ""}</span>
              <Button kind="tinted" size="sm" onClick={() => startOneClick(c.id)} disabled={busy}>Switch account</Button>
              <Button kind="gray" size="sm" onClick={() => void disconnectOneClick(project, c, (fn) => commit(fn)).then(() => useStudio.getState().flash(`${name} disconnected everywhere`))}>Disconnect</Button></>
          : busy ? <><span className="hint">Waiting for you to approve in the {name} window…</span><Button kind="gray" size="sm" onClick={() => cancelOneClick()}>Cancel</Button></>
          : soon ? <><ComingSoon /><span className="hint">{name} sign-in is on the way. It'll work here with one click once it's switched on.</span></>
          : <Button kind="filled" size="sm" icon={<Link2 size={14} strokeWidth={2.6} />} onClick={() => startOneClick(c.id)}>Connect {name}</Button>}
      </div>
      {available === false && !connected && !soon && <p className="hint pad">{name} sign-in isn't switched on at {host} yet.</p>}
      {err && <p className="int-err pad" role="alert">{err}</p>}
    </Group>
  );
}

// ---------------------------------------------------------------- Catalog

function Catalog({ project, onAdded }: { project: Project; onAdded: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const cats = [...new Set(INTEGRATIONS.map((m) => m.category))];
  const info = useProviderInfo();
  const items = INTEGRATIONS.filter((m) => (cat === "all" || m.category === cat) && `${m.name} ${m.description} ${CATEGORY_LABEL[m.category]}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="int-catalog">
      <h2 className="int-h">Add an integration</h2>
      <p className="hint">Connect a service once. JXCode handles its tokens for the editor and your published app.</p>
      <label className="int-search"><Search size={15} strokeWidth={2.4} /><input aria-label="Search integrations" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chips chips--wrap" role="radiogroup" aria-label="Category">
        {["all", ...cats].map((c) => <button key={c} type="button" className={`chip${cat === c ? " is-on" : ""}`} onClick={() => setCat(c)}>{c === "all" ? "All" : CATEGORY_LABEL[c as keyof typeof CATEGORY_LABEL]}</button>)}
      </div>
      <div className="int-grid">
        {items.map((m) => {
          const have = !m.multiple && project.integrations.some((c) => providerOf(c) === m.id);
          const soon = !!m.oneClick && !have && serviceStatus(info, m.id) === "soon";
          return (
            <div key={m.id} className={`int-card${soon ? " is-soon" : ""}`} data-provider={m.id}>
              <Tile m={m} size={38} />
              <div className="int-card__main">
                <strong>{m.name}</strong>
                <span className="int-badges"><span className="int-badge">{CATEGORY_LABEL[m.category]}</span><span className={`int-badge int-badge--${m.oneClick ? "oauth" : m.auth}`}>{m.oneClick ? "One click" : m.auth === "oauth" ? "OAuth" : m.auth === "apiKey" ? "API key" : m.auth === "custom" ? "Advanced" : "No sign-in"}</span>{soon && <ComingSoon />}</span>
                <p>{m.description}</p>
                {m.whyNoOAuth && <p className="hint">{m.whyNoOAuth}</p>}
              </div>
              {soon ? <Button kind="gray" size="sm" disabled title="Coming soon">Soon</Button> : <Button kind={have ? "plain" : "filled"} size="sm" onClick={() => {
                let id = "";
                commit((p) => { const r = addConnection(p, m.id); id = r.id; return r.project; });
                if (m.oneClick && !have && id) startOneClick(id);
                onAdded(id);
              }}>{have ? "Open" : m.oneClick ? "Connect" : "Add"}</Button>}
            </div>
          );
        })}
        {!items.length && <p className="hint pad">Nothing matches. Custom API + GraphQL reach anything else.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- One connection

function ConnDetail({ project, c, onRemoved }: { project: Project; c: IntegrationRef; onRemoved: () => void }) {
  const m = manifestOf(providerOf(c));
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="int-detail">
      <div className="int-head">
        <Tile m={m} size={40} />
        {c.api ? <input className="input int-head__name" aria-label="Connection name" value={c.name ?? ""} onChange={(e) => commit((p) => updateConnection(p, c.id, { name: e.target.value }), `cname:${c.id}`)} /> : <h2 className="int-h">{m?.name ?? c.id}</h2>}
        {confirm
          ? <Button kind="danger" size="sm" onClick={() => { void (c.api?.auth === "connect" ? disconnectOneClick(project, c, () => undefined) : Promise.resolve()).finally(() => vaultForget(project.id, c.id)); commit((p) => removeConnection(p, c.id)); onRemoved(); }}>{c.api?.auth === "connect" ? "Remove + disconnect" : "Remove + forget secrets"}</Button>
          : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} title="Remove integration" onClick={() => setConfirm(true)} />}
      </div>
      {m && <p className="hint">{m.description}</p>}
      {c.api && c.mcp ? <McpDetail project={project} c={c} OAuthSettings={OAuthSettings} Secrets={Secrets} /> : c.api ? <ApiDetail project={project} c={c} /> : (
        <Group title="Settings">
          {(m?.settings ?? []).map((s) => (
            <Row key={s.key} label={s.label} stack>
              <TextInput ariaLabel={s.label} mono value={c.config[s.key] ?? ""} placeholder={s.placeholder} onChange={(v) => commit((p) => updateConnection(p, c.id, { config: { ...c.config, [s.key]: v.trim() } }), `cfg:${c.id}:${s.key}`)} />
            </Row>
          ))}
        </Group>
      )}
    </div>
  );
}

function ApiDetail({ project, c }: { project: Project; c: IntegrationRef }) {
  const api = c.api!;
  const gql = isGraphql(c);
  const [epSel, setEpSel] = useState<string | null>(api.endpoints[0]?.id ?? null);
  const ep = api.endpoints.find((e) => e.id === epSel) ?? api.endpoints[0];
  const authUi = api.auth === "header" || api.auth === "query" ? "key" : api.auth;
  const oneClick = api.auth === "connect";
  return (
    <>
      {oneClick && <OneClickSignIn project={project} c={c} />}
      {!oneClick && <>
      <Group title={gql ? "GraphQL endpoint" : "Base URL"} footer={urlOk(api.baseUrl) ? undefined : "Use https:// (http only for localhost)."}>
        <div className="pad"><TextInput ariaLabel="Base URL" mono value={api.baseUrl} placeholder={gql ? "https://api.example.com/graphql" : "https://api.example.com/v1"} onChange={(v) => commit((p) => updateApi(p, c.id, { baseUrl: v.trim() }), `base:${c.id}`)} /></div>
      </Group>
      <Group title="Sign-in" footer={api.auth === "none" ? "Open APIs are called straight from the browser." : "Secrets stay on this device. Exported apps read them from env vars in their server function, so they never reach the browser."}>
        <div className="pad"><Segmented id={`auth-${c.id}`} size="sm" value={authUi} onChange={(v) => commit((p) => updateApi(p, c.id, v === "key" ? { auth: "header", keyName: api.keyName || "X-API-Key" } : v === "oauth2" ? { auth: "oauth2", oauth: api.oauth ?? { authorizeUrl: "https://", tokenUrl: "https://", clientId: "", scopes: "", pkce: true } } : { auth: v as ApiAuth }))} options={AUTH_OPTS} /></div>
        {authUi === "key" && <>
          <Row label="Send it in"><Segmented id={`kin-${c.id}`} size="sm" value={api.auth} onChange={(v) => commit((p) => updateApi(p, c.id, { auth: v as ApiAuth, keyName: v === "query" ? (api.keyName === "X-API-Key" ? "api_key" : api.keyName) : api.keyName === "api_key" ? "X-API-Key" : api.keyName }))} options={[{ value: "header", label: "Header" }, { value: "query", label: "Query" }]} /></Row>
          <Row label={api.auth === "query" ? "Parameter" : "Header"}><TextInput ariaLabel="Key name" mono value={api.keyName ?? ""} onChange={(v) => commit((p) => updateApi(p, c.id, { keyName: v.trim() }), `kn:${c.id}`)} /></Row>
        </>}
        {api.auth === "oauth2" && <OAuthSettings project={project} c={c} />}
        <Secrets project={project} c={c} />
      </Group>
      <Group title="Headers" footer="Sent with every request. For keys use Sign-in above, so they stay secret.">
        <KvRows label="Header" rows={api.headers ?? []} onChange={(rows) => commit((p) => updateApi(p, c.id, { headers: rows }), `hdr:${c.id}`)} />
      </Group>
      </>}
      <Group title={gql ? "Queries + mutations" : "Requests"}>
        <div className="int-eps">
          {api.endpoints.map((e) => (
            <button key={e.id} type="button" className={`int-ep${ep?.id === e.id ? " is-on" : ""}`} onClick={() => setEpSel(e.id)}>
              {!gql && <span className={`int-method int-method--${e.method.toLowerCase()}`}>{e.method}</span>}
              <span className="int-ep__name">{e.name}</span>
              {!gql && <span className="int-ep__path mono">{e.path}</span>}
            </button>
          ))}
          <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => { let id = ""; commit((p) => { const r = addEndpoint(p, c.id, gql ? "Query" : "Get items"); id = r.id; return r.project; }); setEpSel(id); }}>{gql ? "Add query" : "Add request"}</Button></div>
        </div>
      </Group>
      {ep && <RequestEditor key={ep.id} project={project} c={c} ep={ep} onRemoved={() => setEpSel(null)} />}
    </>
  );
}

function OAuthSettings({ project, c }: { project: Project; c: IntegrationRef }) {
  const o = c.api!.oauth!;
  const set = (patch: Partial<typeof o>, key: string) => commit((p) => updateApi(p, c.id, { oauth: { ...o, ...patch } }), `oa:${c.id}:${key}`);
  const v = useVault(project.id, c.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const mode = oauthMode();
  const connect = async () => {
    setBusy(true); setErr("");
    try {
      const t = await runOAuth({ ...o, ...(v?.CLIENT_SECRET ? { clientSecret: v.CLIENT_SECRET } : {}) });
      const { account, ...tokens } = t;
      await vaultSet(project.id, c.id, tokens);
      commit((p) => updateConnection(p, c.id, { config: { ...c.config, ...(account ? { account } : {}), connectedAt: new Date().toISOString().slice(0, 10) } }));
      useStudio.getState().flash(`Connected${account ? ` as ${account}` : ""}`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const connected = !!v?.ACCESS_TOKEN;
  return <>
    <Row label="Authorize URL" stack><TextInput ariaLabel="Authorize URL" mono value={o.authorizeUrl} onChange={(x) => set({ authorizeUrl: x.trim() }, "au")} /></Row>
    <Row label="Token URL" stack><TextInput ariaLabel="Token URL" mono value={o.tokenUrl} onChange={(x) => set({ tokenUrl: x.trim() }, "tu")} /></Row>
    <Row label="Client ID" stack><TextInput ariaLabel="Client ID" mono value={o.clientId} onChange={(x) => set({ clientId: x.trim() }, "ci")} /></Row>
    <Row label="Scopes" stack><TextInput ariaLabel="Scopes" mono value={o.scopes} placeholder="read write" onChange={(x) => set({ scopes: x }, "sc")} /></Row>
    <Row label="PKCE"><Switch label="PKCE" checked={o.pkce} onChange={(x) => set({ pkce: x }, "pk")} /></Row>
    <Row label="Account info URL" stack><TextInput ariaLabel="Account info URL" mono value={o.userInfoUrl ?? ""} placeholder="https://api.example.com/me (optional)" onChange={(x) => set({ userInfoUrl: x.trim() || undefined }, "ui")} /></Row>
    <p className="hint pad">Redirect URL for your OAuth app: <code className="mono">{mode === "desktop" ? "http://127.0.0.1 (any port)" : mode === "popup" ? redirectUri() : "open JXCode in the desktop app or a browser"}</code></p>
    <div className="pad int-connect">
      {connected
        ? <><span className="int-ok"><ShieldCheck size={15} strokeWidth={2.4} /> Connected{c.config.account ? ` as ${c.config.account}` : ""}</span><Button kind="gray" size="sm" onClick={() => { void vaultSet(project.id, c.id, { ACCESS_TOKEN: undefined, REFRESH_TOKEN: undefined, EXPIRES_AT: undefined, SCOPE: undefined }); commit((p) => updateConnection(p, c.id, { config: Object.fromEntries(Object.entries(c.config).filter(([k]) => k !== "account" && k !== "connectedAt")) })); }}>Disconnect</Button></>
        : busy ? <><span className="hint">Waiting for you to sign in…</span><Button kind="gray" size="sm" onClick={() => cancelOAuth()}>Cancel</Button></>
        : <Button kind="filled" size="sm" icon={<Link2 size={14} strokeWidth={2.6} />} disabled={!mode || !o.clientId || !urlOk(o.authorizeUrl) || !urlOk(o.tokenUrl)} onClick={() => void connect()}>Connect</Button>}
    </div>
    {err && <p className="int-err pad" role="alert">{err}</p>}
  </>;
}

function Secrets({ project, c }: { project: Project; c: IntegrationRef }) {
  const v = useVault(project.id, c.id);
  const fields = secretFields(c);
  const [shown, setShown] = useState(false);
  if (!fields.length) return null;
  const env = envVarsOf(project, c);
  const pre = envPrefix(project, c);
  const copy = () => {
    const lines = env.map((e) => `${e.key}=${v?.[e.key.slice(pre.length + 1)] ?? ""}`).join("\n");
    void navigator.clipboard?.writeText(lines).then(() => useStudio.getState().flash("Env vars copied: paste them into your host's settings"), () => useStudio.getState().flash("Couldn't copy"));
  };
  return <>
    {fields.map((f) => (
      <Row key={f.field} label={<span className="srow-label"><KeyRound size={13} strokeWidth={2.4} /> {f.label}</span>} stack>
        <input className="input mono" type={shown ? "text" : "password"} aria-label={`${connectionName(c)} ${f.label}`} autoComplete="off" spellCheck={false} placeholder={f.optional ? "Optional" : "Stored on this device only"}
          value={v?.[f.field] ?? ""} onChange={(e) => void vaultSet(project.id, c.id, { [f.field]: e.target.value })} />
      </Row>
    ))}
    <div className="pad int-secrets-bar">
      <Switch label="Show secrets" checked={shown} onChange={setShown} /><span className="hint">Show</span>
      <Button kind="tinted" size="sm" icon={<Copy size={13} strokeWidth={2.4} />} onClick={copy}>Copy env vars</Button>
      <span className="hint mono">{env.map((e) => e.key).join(" · ")}</span>
    </div>
  </>;
}

function KvRows({ label, rows, onChange }: { label: string; rows: { key: string; value: string }[]; onChange: (rows: { key: string; value: string }[]) => void }) {
  return (
    <div className="kv pad">
      {rows.map((r, i) => (
        <div key={i} className="kv__row">
          <TextInput ariaLabel={`${label} ${i + 1} name`} mono value={r.key} onChange={(v) => onChange(rows.map((x, j) => (j === i ? { ...x, key: v } : x)))} />
          <TextInput ariaLabel={`${label} ${i + 1} value`} mono value={r.value} onChange={(v) => onChange(rows.map((x, j) => (j === i ? { ...x, value: v } : x)))} />
          <button type="button" className="rule__x" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><X size={14} strokeWidth={2.6} /></button>
        </div>
      ))}
      <button type="button" className="rules__add" onClick={() => onChange([...rows, { key: "", value: "" }])}><Plus size={14} strokeWidth={2.8} /> Add {label.toLowerCase()}</button>
    </div>
  );
}

// ---------------------------------------------------------------- One saved request

function RequestEditor({ project, c, ep, onRemoved }: { project: Project; c: IntegrationRef; ep: ApiEndpoint; onRemoved: () => void }) {
  const gql = isGraphql(c);
  const set = (patch: Partial<ApiEndpoint>, key: string) => commit((p) => updateEndpoint(p, c.id, ep.id, patch), `ep:${ep.id}:${key}`);
  const [res, setRes] = useState<CallResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const hasBody = gql || (ep.method !== "GET" && ep.method !== "DELETE");
  const test = async () => {
    setBusy(true); setErr(""); setRes(null);
    try {
      const inputs = Object.fromEntries(ep.params.map((x) => [x.key, x.example ?? ""]));
      const r = await callSaved(useStudio.getState().project!, c.id, ep.id, inputs);
      setRes(r);
      if (r.ok && r.reply && typeof r.reply === "object") { const f = fieldsFromSample(r.reply, ep.itemsPath || undefined); set({ itemsPath: f.itemsPath, fields: f.fields }, "sample"); }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const preview = useMemo(() => (res ? JSON.stringify(res.reply, null, 2) ?? String(res.reply) : ""), [res]);
  const list = res?.ok ? getPath(res.reply, ep.itemsPath ?? "") : undefined;
  const asSource = () => {
    const st = useStudio.getState();
    const page = currentPage(st);
    if (!page || page.id.startsWith("cmp:")) { st.flash("Open a page first"); return; }
    let out: ReturnType<typeof useAsDataSource> = null;
    commit((p) => { out = useAsDataSource(p, c.id, ep.id, page.id); return out?.project ?? p; });
    const r = out as ReturnType<typeof useAsDataSource>;
    if (r) st.flash(`"${r.key}" fills from ${ep.name} when ${page.name} opens`);
    return r;
  };
  const insertList = () => {
    const r = asSource();
    if (!r) return;
    const st = useStudio.getState(), page = currentPage(st)!;
    const field = ep.fields?.find((f) => f.type === "string")?.key ?? ep.fields?.[0]?.key;
    const rep = createNode("layout.repeat", { children: [createNode("element.text", { props: { text: "" }, ...(field ? { bind: { text: `item.${field}` } } : {}) })] });
    commit((p) => setBinding(insertNode(p, page.root.id, rep), rep.id, "source", `state.${r.key}`), undefined);
    st.setWorkspace("design");
    st.select(rep.id);
  };
  return (
    <section className="int-req" aria-label={`Request ${ep.name}`}>
      <div className="int-req__head">
        <input className="input int-req__name" aria-label="Request name" value={ep.name} onChange={(e) => set({ name: e.target.value }, "name")} />
        <button type="button" className="rule__x" aria-label="Delete request" title="Delete request" onClick={() => { commit((p) => removeEndpoint(p, c.id, ep.id)); onRemoved(); }}><Trash2 size={14} strokeWidth={2.4} /></button>
      </div>
      {!gql && <div className="kv__row">
        <Select ariaLabel="Method" value={ep.method} onChange={(v) => set({ method: v as HttpMethod }, "m")} options={METHODS.map((x) => ({ value: x, label: x }))} />
        <TextInput ariaLabel="Path" mono value={ep.path} placeholder="/items/{id}" onChange={(v) => set({ path: v }, "path")} />
      </div>}
      {gql && <TextInput ariaLabel="GraphQL query" mono multiline rows={6} value={ep.graphql ?? ""} onChange={(v) => set({ graphql: v }, "gql")} />}
      {!gql && <><span className="kv__title">Query</span><KvRows label="Query parameter" rows={ep.query ?? []} onChange={(rows) => set({ query: rows }, "q")} /></>}
      {!gql && <><span className="kv__title">Headers</span><KvRows label="Request header" rows={ep.headers ?? []} onChange={(rows) => set({ headers: rows }, "h")} /></>}
      {hasBody && <><span className="kv__title">{gql ? "Variables (JSON)" : "Body (JSON)"}</span><TextInput ariaLabel={gql ? "Variables" : "Body"} mono multiline rows={4} value={ep.body ?? ""} placeholder={'{"name": "{name}", "count": {count}}'} onChange={(v) => set({ body: v }, "b")} /></>}
      <p className="hint">Write <code className="mono">{"{param}"}</code> anywhere: actions fill it in (a formula), the Test button uses the example.</p>
      {!!ep.params.length && (
        <div className="int-params">
          {ep.params.map((x, i) => (
            <div key={x.key} className="int-param" data-param={x.key}>
              <code className="mono">{`{${x.key}}`}</code>
              <Select ariaLabel={`${x.key} type`} value={x.type} onChange={(v) => set({ params: ep.params.map((y, j) => (j === i ? { ...y, type: v as "string" } : y)) }, `pt${i}`)} options={[{ value: "string", label: "Text" }, { value: "number", label: "Number" }, { value: "boolean", label: "Yes / No" }]} />
              <TextInput ariaLabel={`${x.key} example`} value={x.example ?? ""} placeholder="Example for Test" onChange={(v) => set({ params: ep.params.map((y, j) => (j === i ? { ...y, example: v } : y)) }, `pe${i}`)} />
              <Switch label={`${x.key} required`} checked={!!x.required} onChange={(v) => set({ params: ep.params.map((y, j) => (j === i ? { ...y, required: v || undefined } : y)) }, `pr${i}`)} />
            </div>
          ))}
        </div>
      )}
      <div className="int-req__actions">
        <Button kind="filled" size="sm" icon={<Send size={14} strokeWidth={2.6} />} disabled={busy} onClick={() => void test()}>{busy ? "Sending…" : "Test"}</Button>
        <Button kind="tinted" size="sm" icon={<Database size={14} />} disabled={!ep.fields?.length} title={ep.fields?.length ? undefined : "Test the request to discover its fields"} onClick={() => void asSource()}>Use as data source</Button>
        <Button kind="tinted" size="sm" icon={<LayoutList size={14} strokeWidth={2.4} />} disabled={!ep.fields?.length} onClick={insertList}>Insert as a list</Button>
      </div>
      {err && <p className="int-err" role="alert">{err}</p>}
      {res && (
        <div className="int-res" data-status={res.status}>
          <div className="int-res__bar">
            <span className={`int-status${res.ok ? "" : " is-bad"}`}>{res.status}</span><span className="hint">{res.ms} ms</span>
            {Array.isArray(list) && <span className="hint">· {list.length} item{list.length === 1 ? "" : "s"} at <code className="mono">{ep.itemsPath || "(reply)"}</code></span>}
          </div>
          <Row label="List at" stack><TextInput ariaLabel="List path" mono value={ep.itemsPath ?? ""} placeholder="data.items (blank = the reply)" onChange={(v) => { const f = fieldsFromSample(res.reply, v.trim()); set({ itemsPath: v.trim(), fields: f.fields }, "ip"); }} /></Row>
          {!!ep.fields?.length && <div className="chips chips--fields int-fields">{ep.fields.map((f) => <span key={f.key} className="chip">{f.key}<em>{f.type === "number" ? "#" : f.type === "boolean" ? "y/n" : "Aa"}</em></span>)}</div>}
          <pre className="int-json mono">{preview.length > 6000 ? `${preview.slice(0, 6000)}\n…` : preview}</pre>
        </div>
      )}
    </section>
  );
}

export const INTEGRATIONS_ICON = Plug;
