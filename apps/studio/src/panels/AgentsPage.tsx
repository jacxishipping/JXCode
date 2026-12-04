import { useNavItem } from "../nav.ts";
import { useEffect, useState } from "react";
import { Bot, ChevronLeft, Copy, History, Link2, RefreshCw } from "lucide-react";
import { Button, Group, Row, Segmented, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import {
  agentConfigs, checkServer, clearActivity, detectHostedServer, dropAgent, nativeMcp, newLink, refreshGrants, revokeGrant, setServer, setWhere, startSharing, stopSharing, updateShare, useAgents,
  type AgentStatus, type Where,
} from "../agents/agents.ts";

/**
 * v1.0b Agents workspace: share the open project with Claude, Cursor, VS Code and any MCP client, choose what they
 * may do, copy a ready-made config, see who's connected and what they changed.
 */

type Pane = "share" | "activity";
let pane: Pane = "share";

const STATUS: Record<AgentStatus, string> = { off: "Off", starting: "Starting…", live: "Live", reconnecting: "Reconnecting…", stopped: "Stopped", error: "Needs attention" };
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`; };
const copy = (text: string, what = "Copied") => { void navigator.clipboard?.writeText(text).then(() => useStudio.getState().flash(what), () => useStudio.getState().flash("Couldn't copy: select the text instead")); };

function statusLine(status: AgentStatus, n: number) {
  if (status === "live") return n ? `Live · ${n} agent${n === 1 ? "" : "s"}` : "Live · waiting for agents";
  return STATUS[status];
}

export function AgentsPage({ compact }: { compact: boolean }) {
  const [, force] = useState(0);
  const status = useAgents((s) => s.status);
  const conns = useAgents((s) => s.conns);
  const activity = useAgents((s) => s.activity);
  useEffect(() => { void detectHostedServer(); }, []);
  const pick = (p: Pane) => { pane = p; force((n) => n + 1); };
  const list = (
    <div className="int-list">
      {([
        ["share", Bot, "#E4714A", "Share with agents", statusLine(status, conns.length)],
        ["activity", History, "#5E6A7D", "Activity", activity.length ? `${activity.length} event${activity.length === 1 ? "" : "s"} this session` : "Nothing yet"],
      ] as const).map(([id, I, color, name, sub]) => (
        <button key={id} type="button" className={`nav-row${pane === id && !compact ? " is-on" : ""}`} onClick={() => pick(id)} data-agents-pane={id}>
          <span className="tile" style={{ background: color }}><I size={15} strokeWidth={2.4} color="#fff" /></span>
          <span className="nav-row__main"><span className="nav-row__name">{name}</span><span className="nav-row__sub">{sub}</span></span>
          {id === "share" && status === "live" && <span className="agents-dot" aria-label="Live" />}
        </button>
      ))}
    </div>
  );
  const detail = pane === "activity" ? <ActivityPane /> : <SharePane />;
  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <div className="wpage__pane">
          <div className="wpage__nav"><button type="button" className="back" onClick={() => useStudio.getState().setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
          <h1 className="wpage__title">Agents</h1>
          {list}
          {detail}
        </div>
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Agents</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
    </div>
  );
}

// ---------------------------------------------------------------- sharing

type AgentTab = "claude" | "claudeDesktop" | "claudeCode" | "cursor" | "vscode" | "other";
const HOW: Record<AgentTab, string> = {
  claude: "In Claude, open Settings → Connectors → Add custom connector, and paste this address. The key is part of the address, so keep it private.",
  claudeDesktop: "In Claude Desktop, open Settings → Developer → Edit Config, add this to claude_desktop_config.json, then restart Claude.",
  claudeCode: "Run this once in a terminal.",
  cursor: "In Cursor, open Settings → MCP → Add new MCP server, or put this in ~/.cursor/mcp.json.",
  vscode: "Put this in .vscode/mcp.json in your workspace (or run “MCP: Add Server”).",
  other: "Any MCP client that speaks Streamable HTTP.",
};

function SharePane() {
  const project = useStudio((s) => s.project)!;
  const a = useAgents();
  const cfg = a.cfg;
  const [url, setUrl] = useState(a.server.url);
  const [key, setKey] = useState(a.server.relayKey);
  const [check, setCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [navTab, setNavTab] = useNavItem("agents"); // v2.5f ?item=cursor
  const tab = (["claude", "claudeDesktop", "claudeCode", "cursor", "vscode", "other"].includes(navTab ?? "") ? navTab : "claude") as AgentTab;
  const setTab = (t: AgentTab) => setNavTab(t === "claude" ? null : t);
  const [confirmNew, setConfirmNew] = useState(false);
  useEffect(() => { setUrl(a.server.url); setKey(a.server.relayKey); }, [a.server.url, a.server.relayKey]);
  if (!cfg) return null;
  const desktop = !!nativeMcp();
  const where: Where = desktop ? cfg.where : "connect";
  const on = a.status !== "off" && a.status !== "stopped";
  const saveServer = () => { if (url.trim() !== a.server.url || key.trim() !== a.server.relayKey) setServer({ url: url.trim().replace(/\/+$/, ""), relayKey: key.trim() }); };
  const live = a.status === "live" && a.mcpUrl && a.token;
  const signIn = where === "connect" && (cfg.auth ?? "signin") === "signin";
  const conf = live ? agentConfigs({ url: a.mcpUrl!, token: a.token!, ...(a.mcpUrlWithKey ? { urlWithKey: a.mcpUrlWithKey } : {}), ...(a.exe ? { exe: a.exe } : {}), signIn }) : null;
  const tabs: { value: AgentTab; label: string }[] = [
    ...(where === "connect" ? [{ value: "claude" as const, label: "Claude" }] : []),
    { value: "claudeDesktop", label: "Claude Desktop" }, { value: "claudeCode", label: "Claude Code" }, { value: "cursor", label: "Cursor" }, { value: "vscode", label: "VS Code" }, { value: "other", label: "Other" },
  ];
  const curTab = tabs.some((t) => t.value === tab) ? tab : tabs[0]!.value;
  const how = curTab === "claudeDesktop" && a.exe ? "In Claude Desktop, open Settings → Developer → Edit Config, add this, then restart Claude. Keep JXCode open while connected." : curTab === "claudeDesktop" ? `${HOW.claudeDesktop} It needs Node.js (for npx).` : HOW[curTab];
  return (
    <div className="agents">
      <h2 className="int-h">Share this project with agents</h2>
      <p className="hint">Connect Claude, Cursor, VS Code, or another agent to “{project.name}” in JXCode. Every change appears on the canvas and can be undone.</p>

      <Group title="Where agents connect" footer={where === "connect" ? "Your JXCode Connect server relays messages to this open project." : "Only apps on this computer can connect (127.0.0.1). Nothing leaves the machine."}>
        {desktop && <Row label="Through"><Segmented<Where> id="agents-where" className="agents-where" size="sm" value={where} onChange={(v) => void setWhere(v)} options={[{ value: "connect", label: "Connect server" }, { value: "local", label: "This computer" }]} /></Row>}
        {where === "connect" && <>
          <Row label="Connect server" stack><TextInput ariaLabel="Connect server address" value={url} onChange={setUrl} placeholder="https://connect.yourdomain.com" mono /></Row>
          <Row label="Relay key" stack><TextInput ariaLabel="Relay key" value={key} onChange={setKey} placeholder="Printed by the installer (if the server has one)" mono /></Row>
          <Row>
            <span className="agents-check">
              <Button kind="gray" size="sm" icon={<Link2 size={14} strokeWidth={2.6} />} disabled={!url.trim()} onClick={() => { saveServer(); void checkServer(url).then(setCheck); }}>Check</Button>
              {check && <span className={`agents-check__msg${check.ok ? " is-ok" : " is-bad"}`}>{check.text}</span>}
            </span>
          </Row>
        </>}
      </Group>

      <Group title="Sharing" footer="Agents can always read the project. Sharing turns itself back on when you open this project again, so agent configs keep working.">
        <Row label="Share with agents"><Switch label="Share with agents" checked={on} onChange={(v) => { if (v) { saveServer(); void startSharing(); } else void stopSharing(); }} /></Row>
        <Row label="Status"><span className={`agents-status agents-status--${a.status}`} data-status={a.status}>{statusLine(a.status, a.conns.length)}</span></Row>
        {a.error && a.status !== "live" && <Row><span className="agents-err">{a.error}</span></Row>}
        <Row label="Edit the project"><Switch label="Agents may edit" checked={cfg.edit} onChange={(v) => updateShare((c) => ({ ...c, edit: v }))} /></Row>
        <Row label="Export code"><Switch label="Agents may export code" checked={cfg.export} onChange={(v) => updateShare((c) => ({ ...c, export: v }))} /></Row>
      </Group>

      {conf && <Group title="Connect an agent">
        <div className="agents-connect">
          {where === "connect" && <Segmented<"signin" | "key"> id="agents-auth" className="agents-auth" size="sm" value={signIn ? "signin" : "key"} onChange={(v) => updateShare((c) => ({ ...c, auth: v }))} options={[{ value: "signin", label: "Sign in (no key)" }, { value: "key", label: "With a key" }]} />}
          <Segmented<AgentTab> id="agents-tab" className="agents-tabs" size="sm" value={curTab} onChange={setTab} options={tabs} />
          <p className="hint">{signIn ? `${how.replace(/ The key is part of the address, so keep it private\./, "")} JXCode asks you to approve the agent's access.` : how}</p>
          <pre className="int-json mono agents-snippet" data-snippet={curTab}>{conf[curTab]}</pre>
          <div className="agents-actions">
            <Button kind="tinted" size="sm" icon={<Copy size={14} strokeWidth={2.6} />} onClick={() => copy(conf[curTab], "Config copied")}>Copy</Button>
            {!confirmNew
              ? <Button kind="plain" size="sm" icon={<RefreshCw size={14} strokeWidth={2.6} />} onClick={() => setConfirmNew(true)}>New link</Button>
              : <span className="agents-confirm"><span className="hint">Agents set up with the old link stop working.</span><Button kind="danger" size="sm" onClick={() => { setConfirmNew(false); void newLink(); }}>Make a new link</Button><Button kind="plain" size="sm" onClick={() => setConfirmNew(false)}>Cancel</Button></span>}
          </div>
        </div>
      </Group>}

      {where === "connect" && on && <SignedIn />}

      <Group title={`Connected agents${a.conns.length ? ` (${a.conns.length})` : ""}`}>
        {a.conns.length
          ? a.conns.map((c) => (
            <Row key={c.conn} label={<span className="agents-conn"><strong>{c.name}</strong>{c.version && <span className="hint"> {c.version}</span>}<span className="hint"> · {ago(c.since)}</span></span>}>
              <Button kind="plain" size="sm" onClick={() => void dropAgent(c.conn)}>Disconnect</Button>
            </Row>
          ))
          : <Row><span className="hint">{on ? "No agents yet. Paste a config above into your agent." : "Turn on sharing to connect an agent."}</span></Row>}
      </Group>
    </div>
  );
}

/** v2.5c agents allowed through sign-in: they stay allowed until revoked (or a new link). */
function SignedIn() {
  const grants = useAgents((s) => s.grants);
  const status = useAgents((s) => s.status);
  useEffect(() => { if (status === "live") void refreshGrants(); }, [status]);
  return (
    <Group title={`Signed-in agents${grants.length ? ` (${grants.length})` : ""}`} footer="Agents you allowed. Revoke one and it has to ask again.">
      {grants.length
        ? grants.map((g) => (
          <Row key={g.id} label={<span className="agents-conn"><strong>{g.name}</strong><span className="hint"> · allowed {ago(g.created)}{g.lastUsed > g.created + 60_000 ? `, used ${ago(g.lastUsed)}` : ""}</span></span>}>
            <Button kind="plain" size="sm" onClick={() => void revokeGrant(g.id)} data-revoke={g.id}>Revoke</Button>
          </Row>
        ))
        : <Row><span className="hint">No connected agents. JXCode asks you to approve each new connection.</span></Row>}
    </Group>
  );
}

// ---------------------------------------------------------------- activity

function ActivityPane() {
  const activity = useAgents((s) => s.activity);
  return (
    <div className="agents">
      <h2 className="int-h">Activity</h2>
      <p className="hint">What agents read and changed in this project since it opened. Undo works on their changes like on yours.</p>
      {activity.length ? (
        <>
          <div className="agents-log" role="log">
            {activity.map((x, i) => (
              <div key={`${x.at}-${i}`} className={`agents-log__row agents-log__row--${x.kind}`}>
                <span className="agents-log__time">{time(x.at)}</span>
                <strong>{x.who}</strong>
                <span className="agents-log__text">{x.text}</span>
              </div>
            ))}
          </div>
          <div className="agents-actions"><Button kind="plain" size="sm" onClick={clearActivity}>Clear</Button></div>
        </>
      ) : <div className="wpage__empty wpage__empty--inline"><History size={28} strokeWidth={2} /><h3>Nothing yet</h3><p>When an agent reads or edits this project, it shows up here.</p></div>}
    </div>
  );
}
