import { useMemo, useState, type ReactElement } from "react";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { Check, Copy, KeyRound, Play, RefreshCw, Search, ShieldAlert, Sparkles } from "lucide-react";
import {
  apiConnections, appForms, appMcpAccess, appMcpOf, appMcpToolNames, connectionName, emailForms, membersPossible, setAppMcp, setMcpTools, slugTool, toolLabel, updateApi,
  type ApiAuth, type IntegrationRef, type McpTool, type Project,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { useVault } from "../integrations/vault.ts";
import { oauthMode, redirectUri } from "../integrations/oauth.ts";
import { discoverOAuth, forgetSession, loadTools, routeFor, runMcpTool, type ToolRun } from "../integrations/mcp.ts";

/**
 * v1.0b-2 screens: an MCP server connection (address, sign-in, its tools, try one) and "This app as an MCP
 * server" (what agents may read + do in the published app).
 */

const commit = (fn: (p: Project) => Project, coalesce?: string) => useStudio.getState().commit(fn, coalesce ? { coalesce } : undefined);
const flash = (m: string) => useStudio.getState().flash(m);
const AUTH: { value: string; label: string }[] = [{ value: "none", label: "None" }, { value: "oauth2", label: "OAuth" }, { value: "bearer", label: "Token" }, { value: "key", label: "API key" }];
const ROUTE_NOTE = { desktop: "Calls go through the JXCode desktop app.", connect: "Calls go through your Connect server, so servers that block browsers work too.", direct: "Calls go straight from this browser. If a server blocks that, add your Connect server in Agents." };

export function McpDetail({ project, c, OAuthSettings, Secrets }: { project: Project; c: IntegrationRef; OAuthSettings: (p: { project: Project; c: IntegrationRef }) => ReactElement; Secrets: (p: { project: Project; c: IntegrationRef }) => ReactElement | null }) {
  const api = c.api!;
  const tools = c.mcp?.tools ?? [];
  const [busy, setBusy] = useState<"" | "load" | "find">("");
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const authUi = api.auth === "header" || api.auth === "query" ? "key" : api.auth;
  const urlOk = /^https:\/\/[^/\s]+|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(api.baseUrl);
  const load = async () => {
    setBusy("load"); setErr("");
    try {
      const r = await loadTools(useStudio.getState().project!, c.id);
      commit((p) => setMcpTools(p, c.id, r.tools, r.server));
      flash(`${r.tools.length} tool${r.tools.length === 1 ? "" : "s"} from ${r.server?.name ?? connectionName(c)}`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy("");
  };
  const find = async () => {
    setBusy("find"); setErr("");
    try {
      const uris = [...(oauthMode() === "popup" ? [redirectUri()] : []), "http://127.0.0.1/callback"];
      const o = await discoverOAuth(api.baseUrl, uris);
      commit((p) => updateApi(p, c.id, { auth: "oauth2", oauth: { ...o } }));
      flash("Found the server's sign-in: press Connect");
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy("");
  };
  const shown = tools.filter((t) => `${t.name} ${t.title ?? ""} ${t.description ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const cur = tools.find((t) => t.name === sel);
  return (
    <>
      <Group title="Server address" footer={urlOk ? ROUTE_NOTE[routeFor()] : "The MCP endpoint, e.g. https://mcp.linear.app/mcp (http only for localhost)."}>
        <div className="pad"><TextInput ariaLabel="MCP server URL" mono value={api.baseUrl} placeholder="https://mcp.example.com/mcp" onChange={(v) => { forgetSession(c.id); commit((p) => updateApi(p, c.id, { baseUrl: v.trim() }), `base:${c.id}`); }} /></div>
      </Group>
      <Group title="Sign-in" footer="OAuth first: most hosted MCP servers sign you in with their own OAuth, no app to create. Secrets stay on this device; exported apps read them from env vars on their server.">
        <div className="pad"><Segmented id={`mauth-${c.id}`} size="sm" value={authUi} onChange={(v) => { forgetSession(c.id); commit((p) => updateApi(p, c.id, v === "key" ? { auth: "header", keyName: api.keyName || "X-API-Key" } : v === "oauth2" ? { auth: "oauth2", oauth: api.oauth ?? { authorizeUrl: "https://", tokenUrl: "https://", clientId: "", scopes: "", pkce: true } } : { auth: v as ApiAuth })); }} options={AUTH} /></div>
        {authUi === "key" && <Row label="Header"><TextInput ariaLabel="Key header" mono value={api.keyName ?? ""} onChange={(v) => commit((p) => updateApi(p, c.id, { keyName: v.trim() }), `kn:${c.id}`)} /></Row>}
        {api.auth === "oauth2" && <>
          <div className="pad int-connect">
            <Button kind="tinted" size="sm" icon={<Search size={14} strokeWidth={2.6} />} disabled={!urlOk || busy !== ""} onClick={() => void find()}>{busy === "find" ? "Looking…" : "Find sign-in"}</Button>
            <span className="hint">Reads the server's OAuth details and registers JXCode with it.</span>
          </div>
          <OAuthSettings project={project} c={c} />
        </>}
        <Secrets project={project} c={c} />
      </Group>
      <Group title={`Tools${tools.length ? ` · ${tools.length}` : ""}`} footer={c.mcp?.loadedAt ? `${c.mcp.server?.name ?? "Server"}${c.mcp.server?.version ? ` ${c.mcp.server.version}` : ""} · loaded ${c.mcp.loadedAt.slice(0, 10)}. Use them with the "Use MCP tool" step in Logic.` : "Load the tools to use them in Logic."}>
        <div className="pad int-connect">
          <Button kind="filled" size="sm" icon={<RefreshCw size={14} strokeWidth={2.6} />} disabled={!urlOk || busy !== ""} onClick={() => void load()}>{busy === "load" ? "Connecting…" : tools.length ? "Reload tools" : "Load tools"}</Button>
          {tools.length > 8 && <label className="int-search mcp-search"><Search size={14} strokeWidth={2.4} /><input aria-label="Search tools" placeholder="Search tools" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
        </div>
        {err && <p className="int-err pad" role="alert">{err}</p>}
        {tools.length > 0 && <div className="int-eps mcp-tools">
          {shown.map((t) => (
            <button key={t.name} type="button" className={`int-ep mcp-tool${sel === t.name ? " is-on" : ""}`} data-tool={t.name} onClick={() => setSel(sel === t.name ? null : t.name)}>
              <span className="mcp-tool__main"><span className="int-ep__name">{toolLabel(t)}</span><span className="mcp-tool__desc">{t.description ?? t.name}</span></span>
              {t.destructive ? <span className="int-badge mcp-badge--bad"><ShieldAlert size={11} strokeWidth={2.6} /> Deletes</span> : t.readOnly ? <span className="int-badge">Reads</span> : <span className="int-badge mcp-badge--write">Changes</span>}
            </button>
          ))}
        </div>}
      </Group>
      {cur && <ToolTester key={cur.name} c={c} t={cur} />}
    </>
  );
}

function ToolTester({ c, t }: { c: IntegrationRef; t: McpTool }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [res, setRes] = useState<ToolRun | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setErr(""); setRes(null);
    try { setRes(await runMcpTool(useStudio.getState().project!, c.id, t.name, Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim())))); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const preview = useMemo(() => (res ? (typeof res.value === "string" ? res.value : JSON.stringify(res.value, null, 2)) : ""), [res]);
  const missing = t.params.some((p) => p.required && !vals[p.key]?.trim());
  return (
    <Group title={`Try ${toolLabel(t)}`} footer={t.destructive ? "This tool can delete things on the server. Testing runs it for real." : "Testing runs the tool for real on the server."}>
      {t.params.map((p) => (
        <Row key={p.key} label={<span className="srow-label">{p.key}{p.required ? " *" : ""}</span>} stack>
          <TextInput ariaLabel={`Tool input ${p.key}`} mono value={vals[p.key] ?? ""} placeholder={p.enum ? p.enum.slice(0, 4).join(" · ") : p.description ?? p.type} onChange={(v) => setVals((x) => ({ ...x, [p.key]: v }))} />
        </Row>
      ))}
      {!t.params.length && <p className="hint pad">No inputs.</p>}
      <div className="pad int-connect">
        <Button kind={t.destructive ? "danger" : "filled"} size="sm" icon={<Play size={14} strokeWidth={2.6} />} disabled={busy || missing} onClick={() => void run()}>{busy ? "Running…" : "Run tool"}</Button>
      </div>
      {err && <p className="int-err pad" role="alert">{err}</p>}
      {res && <div className="int-res pad" data-ok={res.ok}>
        <div className="int-res__bar">{res.ok ? <span className="int-ok"><Check size={15} strokeWidth={2.6} /> Done</span> : <span className="int-err">The tool reported an error</span>}<span className="hint">{res.ms} ms</span></div>
        <pre className="int-json mono">{preview.length > 6000 ? `${preview.slice(0, 6000)}\n…` : preview}</pre>
      </div>}
    </Group>
  );
}

// ---------------------------------------------------------------- This app as an MCP server

export function AppMcpRow({ project, on, pick }: { project: Project; on: boolean; pick: () => void }) {
  const a = appMcpOf(project);
  const n = appMcpToolNames(project).length;
  return (
    <button type="button" className={`nav-row${on ? " is-on" : ""}`} onClick={pick} data-conn="app-mcp">
      <IntegrationLogo id="mcp" size={32} />
      <span className="nav-row__main"><span className="nav-row__name">This app for agents</span><span className="nav-row__sub">{a.enabled ? `MCP server · ${n} tool${n === 1 ? "" : "s"}` : "Off"}</span></span>
    </button>
  );
}

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

export function AppMcpDetail({ project }: { project: Project }) {
  const a = appMcpOf(project);
  const set = (patch: Partial<typeof a>) => commit((p) => setAppMcp(p, patch));
  const tools = appMcpToolNames(project);
  const eps = apiConnections(project).flatMap((c) => c.api!.endpoints.map((e) => ({ ref: `${c.id}:${e.id}`, label: `${connectionName(c)} › ${e.name}`, method: e.method })));
  const [copied, setCopied] = useState("");
  const copy = (what: string, text: string) => void navigator.clipboard?.writeText(text).then(() => { setCopied(what); flash("Copied"); setTimeout(() => setCopied(""), 1500); }, () => flash("Couldn't copy"));
  // v2.6a forms as tools + who may connect.
  const access = appMcpAccess(a);
  const canMembers = membersPossible(project);
  const forms = appForms(project);
  const mailed = new Set(emailForms(project).map((f) => f.form));
  const roles = project.auth?.roles ?? [];
  const setAccess = (v: typeof access) => set({ access: v, requireToken: v !== "open" });
  const tokenUsed = access === "token" || access === "both" || (access === "members" && !canMembers);
  const config = JSON.stringify({ mcpServers: { [slugTool(project.name)]: { url: "https://<your-domain>/api/mcp", ...(tokenUsed && access !== "both" ? { headers: { Authorization: "Bearer <MCP_TOKEN>" } } : {}) } } }, null, 2);
  return (
    <div className="int-detail">
      <div className="int-head">
        <IntegrationLogo id="mcp" size={40} />
        <h2 className="int-h">This app for agents</h2>
        <Switch label="MCP server on" checked={a.enabled} onChange={(v) => set({ enabled: v })} />
      </div>
      <p className="hint">Your published app gets its own MCP server at <code className="mono">/api/mcp</code>, so Claude, ChatGPT, Cursor and other agents can read its content and use what you allow. It runs on your app's server, and keys never leave it.</p>
      {a.enabled && <>
        <Group title="Agents can read">
          <Row label="Pages (names, paths, descriptions)"><Switch label="Pages" checked={a.pages} onChange={(v) => set({ pages: v })} /></Row>
          {project.data.collections.map((col) => (
            <Row key={col.id} label={`${col.name} · ${(col.seed ?? []).length} item${(col.seed ?? []).length === 1 ? "" : "s"}`}>
              <Switch label={`Collection ${col.name}`} checked={a.collections.includes(col.id)} onChange={(v) => set({ collections: v ? [...a.collections, col.id] : a.collections.filter((x) => x !== col.id) })} />
            </Row>
          ))}
          {!project.data.collections.length && <p className="hint pad">Add a collection (Data) to share its items.</p>}
        </Group>
        <Group title="Agents can run" footer="Saved requests run on your app's server with its secrets. Agents only see the inputs you declared.">
          {eps.map((e) => (
            <Row key={e.ref} label={<span className="srow-label"><span className={`int-method int-method--${e.method.toLowerCase()}`}>{e.method}</span> {e.label}</span>}>
              <Switch label={`Expose ${e.label}`} checked={a.endpoints.includes(e.ref)} onChange={(v) => set({ endpoints: v ? [...a.endpoints, e.ref] : a.endpoints.filter((x) => x !== e.ref) })} />
            </Row>
          ))}
          {!eps.length && <p className="hint pad">Save a request in an API integration to let agents run it.</p>}
        </Group>
        <Group title="Agents can send forms" footer="Agents fill the form in with the same checks as your site; it goes to the form's webhook and emails. File and signature fields stay on the site.">
          {forms.map((f) => {
            const sends = !!f.endpoint || mailed.has(f.name);
            return (
              <Row key={f.name} label={<span className="srow-label">{f.name} · {f.fields.length} field{f.fields.length === 1 ? "" : "s"}{sends ? "" : <span className="hint"> · add a webhook or emails first</span>}</span>}>
                <Switch label={`Form ${f.name}`} checked={(a.forms ?? []).includes(f.name)} disabled={!sends && !(a.forms ?? []).includes(f.name)} onChange={(v) => set({ forms: v ? [...(a.forms ?? []), f.name] : (a.forms ?? []).filter((x) => x !== f.name) })} />
              </Row>
            );
          })}
          {!forms.length && <p className="hint pad">Add a Form block to let agents send it.</p>}
        </Group>
        <Group title="Who can connect" footer={access === "open" ? "Anyone who knows the address can read what you shared." : access === "token" ? "Agents send Authorization: Bearer <MCP_TOKEN>. Set MCP_TOKEN in your host's env vars." : canMembers ? `Members sign in on your site and tap Allow (OAuth 2.1, nothing to copy).${access === "both" ? " A token still works for your own scripts." : ""} JXCode Hosting sets MCP_AUTH_SECRET for you; on Vercel or Netlify add it yourself.` : "Turn on sign-in (Members) so members can connect their agents. Until then a token is used."}>
          <div className="pad"><Segmented id="app-mcp-access" size="sm" value={access} onChange={(v) => setAccess(v)} options={[{ value: "members", label: "Members", title: "Members sign in as themselves" }, { value: "token", label: "Token", title: "One shared MCP_TOKEN" }, { value: "both", label: "Both" }, { value: "open", label: "Anyone" }]} /></div>
          {(access === "members" || access === "both") && canMembers && roles.length > 1 && (
            <div className="pad mcp-chips">{roles.map((r) => { const on = (a.memberRoles ?? []).includes(r); return <Button key={r} kind={on ? "tinted" : "plain"} size="sm" onClick={() => set({ memberRoles: on ? (a.memberRoles ?? []).filter((x) => x !== r) : [...(a.memberRoles ?? []), r] })}>{on ? <Check size={13} strokeWidth={2.6} /> : null} {r}</Button>; })}<span className="hint">{(a.memberRoles ?? []).length ? "Only these roles can connect." : "Any signed-in member can connect. Pick roles to limit it."}</span></div>
          )}
          {tokenUsed && <div className="pad int-connect"><Button kind="tinted" size="sm" icon={copied === "token" ? <Check size={14} strokeWidth={2.6} /> : <KeyRound size={14} strokeWidth={2.4} />} onClick={() => copy("token", `MCP_TOKEN=${randomToken()}`)}>Make a token</Button><span className="hint">Copies a fresh MCP_TOKEN line for your host.</span></div>}
          {access === "open" && tools.some((t) => t.kind === "call" || t.kind === "form") && <p className="int-err pad"><ShieldAlert size={13} strokeWidth={2.6} /> Saved requests and forms are open to anyone.</p>}
        </Group>
        <Group title={`Tools agents get · ${tools.length}`}>
          <div className="mcp-chips pad">{tools.map((t) => <code key={t.name} className="mono mcp-chip" title={t.label}>{t.name}</code>)}{!tools.length && <span className="hint">Pick something above.</span>}</div>
        </Group>
        <Group title="Connect an agent" footer="Swap in your domain once the app is published. Works with any client that speaks MCP over HTTP.">
          <pre className="int-json mono pad">{config}</pre>
          <div className="pad"><Button kind="tinted" size="sm" icon={copied === "cfg" ? <Check size={14} strokeWidth={2.6} /> : <Copy size={14} strokeWidth={2.4} />} onClick={() => copy("cfg", config)}>Copy config</Button></div>
        </Group>
      </>}
      {!a.enabled && <div className="mcp-empty pad"><Sparkles size={18} strokeWidth={2.2} /><span>Turn it on to pick what agents can see.</span></div>}
    </div>
  );
}
