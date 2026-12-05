import { useNavItem } from "../nav.ts";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BarChart3, ChevronLeft, ChevronRight, CircleAlert, FlaskConical, Play, Plus, Settings2, Square, Trash2, Trophy } from "lucide-react";
import {
  abResults, addExpVariant, addExperiment, analyticsOf, experimentById, experimentUses, experimentsOf, finishExperiment, oneClickConn, removeExpVariant, removeExperiment,
  setAnalytics, startExperiment, trackedEvents, updateExpVariant, updateExperiment, type Experiment, type Project, type VariantResult,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { analyticsApi, cloudBase, signInToJxcode, useAccount } from "../account/cloud.ts";
import { previewEventListeners, previewEvents } from "../runtime/Renderer.tsx";
import { OneClickRow } from "./OneClickRow.tsx";
import { connectBase, vaultCall } from "../integrations/oneclick.ts";
import { vaultGet } from "../integrations/vault.ts";

/**
 * Analytics workspace (v1.0l): JXCode Analytics numbers for the published app, A/B tests (variants, goal, start,
 * results with the chance each variant beats the original, pick a winner) and where events also go (GA4, Plausible).
 */

type Sel = { kind: "overview" } | { kind: "settings" } | { kind: "test"; id: string };
interface Stats {
  totals: { visitors: number; pageviews: number; events: number };
  daily: { day: string; visitors: number; pageviews: number }[];
  pages: { path: string; views: number; visitors: number }[];
  sources: { host: string; visitors: number }[];
  events: { name: string; count: number; visitors: number }[];
  devices: { device: string; visitors: number }[];
}

export function AnalyticsPage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  const { setWorkspace } = useStudio.getState();
  // v2.5f ?item=settings / ?item=test:<id> (overview is the default)
  const [navSel, setNavSel] = useNavItem("analytics");
  const sel: Sel | null = navSel === "settings" ? { kind: "settings" } : navSel?.startsWith("test:") ? { kind: "test", id: navSel.slice(5) } : navSel === "overview" || !compact ? { kind: "overview" } : null;
  const setSel = (v: Sel | null) => setNavSel(!v ? null : v.kind === "test" ? `test:${v.id}` : v.kind === "overview" ? (compact ? "overview" : null) : v.kind);
  const exp = sel?.kind === "test" ? experimentById(project, sel.id) : undefined;
  const list = <AnalyticsList project={project} sel={sel} setSel={setSel} />;
  const detail = sel?.kind === "settings" ? <AnalyticsSettings project={project} /> : exp ? <ExperimentDetail key={exp.id} project={project} e={exp} onGone={() => setSel({ kind: "overview" })} /> : <Overview project={project} />;
  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <AnimatePresence initial={false} mode="popLayout">
          {!sel ? (
            <motion.div key="list" className="wpage__pane" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -60, opacity: 0 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
              <h1 className="wpage__title">Analytics</h1>
              {list}
            </motion.div>
          ) : (
            <motion.div key="detail" className="wpage__pane" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 80, opacity: 0 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setSel(null)}><ChevronLeft size={22} strokeWidth={2.6} /><span>Analytics</span></button></div>
              {detail}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Analytics</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
    </div>
  );
}

function NavRow({ on, color, icon, name, sub, onClick, data }: { on: boolean; color: string; icon: React.ReactNode; name: string; sub: string; onClick: () => void; data?: string }) {
  return (
    <button type="button" className={`nav-row${on ? " is-on" : ""}`} onClick={onClick} data-nav={data}>
      <span className="tile" style={{ background: color }}>{icon}</span>
      <span className="nav-row__main"><span className="nav-row__name">{name}</span><span className="nav-row__sub">{sub}</span></span>
      <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
    </button>
  );
}

const STATUS: Record<Experiment["status"], string> = { draft: "Draft", running: "Running", done: "Finished" };

function AnalyticsList({ project, sel, setSel }: { project: Project; sel: Sel | null; setSel: (s: Sel) => void }) {
  const { commit } = useStudio.getState();
  const a = analyticsOf(project);
  const on = [a.wren && "JXCode Analytics", a.ga4?.measurementId && "Google Analytics", a.plausible?.domain && "Plausible"].filter(Boolean).join(" · ");
  return (
    <div className="dlist">
      <Group title="Your app">
        <NavRow on={sel?.kind === "overview"} color="#2563EB" icon={<BarChart3 size={15} color="#fff" />} name="Overview" sub={a.wren ? "Visitors, pages, sources, events" : "Enable JXCode Analytics"} onClick={() => setSel({ kind: "overview" })} data="overview" />
        <NavRow on={sel?.kind === "settings"} color="#8E8E93" icon={<Settings2 size={15} strokeWidth={2.4} color="#fff" />} name="Where data goes" sub={on || "Nothing on yet"} onClick={() => setSel({ kind: "settings" })} data="settings" />
      </Group>
      <Group title="A/B tests" footer="Show visitors different versions of a layer, then keep the one that wins.">
        {experimentsOf(project).map((e) => (
          <NavRow key={e.id} on={sel?.kind === "test" && sel.id === e.id} color={e.status === "running" ? "#30D158" : e.status === "done" ? "#FF9F0A" : "#5E5CE6"} icon={<FlaskConical size={15} strokeWidth={2.4} color="#fff" />}
            name={e.name} sub={`${STATUS[e.status]} · ${e.variants.length} variants${e.goal.value ? ` · goal ${e.goal.value}` : ""}`} onClick={() => setSel({ kind: "test", id: e.id })} data={`test-${e.key}`} />
        ))}
        <NavRow on={false} color="#5E5CE6" icon={<Plus size={15} strokeWidth={2.8} color="#fff" />} name="New A/B test" sub="Split visitors between versions" onClick={() => { let id = ""; commit((p) => { const r = addExperiment(p, "Hero test"); id = r.id; return r.project; }); setSel({ kind: "test", id }); }} data="new-test" />
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------- Overview

/** Turns JXCode Analytics on: makes this project's site on the Wren server (owner = your Wren account). */
async function enableWren(project: Project) {
  const { site } = await analyticsApi<{ site: string }>("/sites", { method: "POST", body: { project: project.id, name: project.name } });
  useStudio.getState().commit((p) => setAnalytics(p, { wren: true, siteId: site, endpoint: cloudBase() }));
}

function WrenSwitch({ project }: { project: Project }) {
  const user = useAccount((s) => s.user);
  const a = analyticsOf(project);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (a.wren && a.siteId) return <Row label="JXCode Analytics"><Switch label="JXCode Analytics" checked onChange={() => useStudio.getState().commit((p) => setAnalytics(p, { wren: false }))} /></Row>;
  return (
    <div className="pad analytics__on" data-wren-analytics="off">
      <p className="hint">First-party analytics on your JXCode server: page views, events, sources, and A/B test results. Visitors stay anonymous and no analytics cookies are set.</p>
      {user
        ? <Button kind="filled" size="sm" disabled={busy} onClick={() => { setBusy(true); setErr(""); enableWren(project).catch((e) => setErr((e as Error).message)).finally(() => setBusy(false)); }}>{busy ? "Enabling…" : "Enable JXCode Analytics"}</Button>
        : <Button kind="filled" size="sm" onClick={() => void signInToJxcode().catch((e) => setErr((e as Error).message))}>Sign in to enable analytics</Button>}
      {err && <p className="int-err" role="alert"><CircleAlert size={14} /> {err}</p>}
    </div>
  );
}

const fmt = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString());

function Chart({ daily }: { daily: Stats["daily"] }) {
  const W = 640, H = 140, max = Math.max(1, ...daily.map((d) => d.visitors));
  const pts = daily.map((d, i) => [daily.length === 1 ? W / 2 : (i / (daily.length - 1)) * W, H - 8 - (d.visitors / max) * (H - 24)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg className="analytics__chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Visitors per day, up to ${max}`}>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="var(--tint, #0A84FF)" opacity="0.14" />
      <path d={line} fill="none" stroke="var(--tint, #0A84FF)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function TopList({ title, rows, empty }: { title: string; rows: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Group title={title}>
      <div className="pad analytics__top" data-top={title}>
        {rows.length ? rows.map((r) => (
          <div key={r.label} className="analytics__bar"><span className="analytics__fill" style={{ width: `${(r.value / max) * 100}%` }} /><span className="analytics__label">{r.label}</span><b>{fmt(r.value)}</b></div>
        )) : <span className="hint">{empty}</span>}
      </div>
    </Group>
  );
}

function usePreviewEvents() {
  return useSyncExternalStore((f) => { previewEventListeners.add(f); return () => previewEventListeners.delete(f); }, () => previewEvents[0]?.at ?? 0);
}

function Overview({ project }: { project: Project }) {
  const a = analyticsOf(project);
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  usePreviewEvents();
  useEffect(() => {
    if (!a.wren || !a.siteId) return;
    let live = true;
    setErr("");
    analyticsApi<Stats>(`/stats?site=${encodeURIComponent(a.siteId)}&days=${days}`).then((s) => { if (live) setStats(s); }).catch((e) => { if (live) setErr((e as Error).message); });
    return () => { live = false; };
  }, [a.wren, a.siteId, days]);
  return (
    <div className="detail analytics" data-analytics="overview">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#0A84FF" }}><BarChart3 size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles"><h2 className="detail__title">Overview</h2><span className="detail__sub">{a.wren ? "Your published app's visitors. Preview visits don't count." : "See who visits your published app."}</span></div>
        {a.wren && <div className="detail__actions"><Segmented<"7" | "30" | "90"> id="an-days" size="sm" value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} /></div>}
      </header>
      {!a.wren || !a.siteId ? <Group title="JXCode Analytics"><WrenSwitch project={project} /></Group> : (
        <>
          {err && <p className="int-err pad" role="alert"><CircleAlert size={14} /> {err}</p>}
          <div className="analytics__tiles">
            {([["Visitors", stats?.totals.visitors], ["Page views", stats?.totals.pageviews], ["Events", stats?.totals.events]] as const).map(([k, v]) => (
              <div key={k} className="analytics__tile" data-tile={k}><span>{k}</span><b>{v === undefined ? "…" : fmt(v)}</b></div>
            ))}
          </div>
          {stats && <Group title="Visitors per day"><div className="pad"><Chart daily={stats.daily} /></div></Group>}
          {stats && (
            <div className="analytics__grid">
              <TopList title="Top pages" rows={stats.pages.map((r) => ({ label: r.path, value: r.views }))} empty="No page views yet." />
              <TopList title="Sources" rows={stats.sources.map((r) => ({ label: r.host, value: r.visitors }))} empty="Direct visits only so far." />
              <TopList title="Events" rows={stats.events.map((r) => ({ label: r.name, value: r.count }))} empty="Add a Track event step to count clicks, sign-ups and more." />
              <TopList title="Devices" rows={stats.devices.map((r) => ({ label: r.device, value: r.visitors }))} empty="No visitors yet." />
            </div>
          )}
        </>
      )}
      <Group title="Live from Preview" footer="Track event steps you trigger in Preview. They stay in the builder.">
        <div className="pad analytics__live" data-preview-events>
          {previewEvents.length ? previewEvents.slice(0, 8).map((e, i) => (
            <div key={e.at + i} className="analytics__ev"><b className="mono">{e.name}</b>{Object.keys(e.props).length ? <span className="mono">{JSON.stringify(e.props)}</span> : null}{Object.keys(e.ab).length ? <em>{Object.entries(e.ab).map(([k, v]) => `${k}: ${v}`).join(", ")}</em> : null}</div>
          )) : <span className="hint">Nothing yet. Open Preview and use a button with a Track event step.</span>}
        </div>
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------- settings

async function gaCall(project: Project, url: string): Promise<any> {
  const c = oneClickConn(project, "ga4");
  const key = c ? (await vaultGet(project.id, c.id)).WREN_KEY : "";
  if (!c || !key) throw new Error("Connect Google Analytics first");
  const r = await vaultCall(c.config.connectUrl || connectBase(), key, { url, method: "GET", headers: { Accept: "application/json" } });
  if (r.vaultError) throw new Error(r.vaultError);
  let j: any = {};
  try { j = JSON.parse(await r.text()); } catch { j = {}; }
  if (!r.ok) throw new Error(j.error?.message ?? `Google answered ${r.status}`);
  return j;
}

function AnalyticsSettings({ project }: { project: Project }) {
  const { commit } = useStudio.getState();
  const a = analyticsOf(project);
  const ga = oneClickConn(project, "ga4");
  const [streams, setStreams] = useState<{ id: string; name: string; property: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const loadStreams = async () => {
    setBusy(true); setErr("");
    try {
      const sums = await gaCall(project, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries");
      const props: { property: string; displayName: string }[] = (sums.accountSummaries ?? []).flatMap((x: any) => x.propertySummaries ?? []);
      const out: { id: string; name: string; property: string }[] = [];
      for (const pr of props.slice(0, 20)) {
        const ds = await gaCall(project, `https://analyticsadmin.googleapis.com/v1beta/${pr.property}/dataStreams`);
        for (const s of ds.dataStreams ?? []) if (s.webStreamData?.measurementId) out.push({ id: s.webStreamData.measurementId, name: `${pr.displayName} · ${s.displayName ?? s.webStreamData.defaultUri ?? "web"}`, property: pr.property });
      }
      setStreams(out);
      if (!out.length) setErr("No web streams in your Google Analytics yet: add one in GA (Admin → Data streams → Web)");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="detail analytics" data-analytics="settings">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#8E8E93" }}><Settings2 size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles"><h2 className="detail__title">Where data goes</h2><span className="detail__sub">Page views, Track event steps and A/B tests go to every destination that's on.</span></div>
      </header>
      <Group title="JXCode Analytics" footer="Enable analytics to collect A/B test results."><WrenSwitch project={project} /></Group>
      <Group title="Google Analytics 4" footer={a.ga4?.measurementId ? "Exported apps load GA4 and send every page view + event to it." : "Optional: also send everything to your GA4 property."}>
        <OneClickRow project={project} service="ga4" hint="Sign in with Google, then pick the web stream. No ID to copy.">
          {ga && (
            <div className="pad live-data__pick" data-ga4-pick>
              {a.ga4?.measurementId && <span className="hint">Sending to <b className="mono">{a.ga4.measurementId}</b>{a.ga4.name ? ` (${a.ga4.name})` : ""}</span>}
              {!streams ? <Button kind="tinted" size="sm" disabled={busy} onClick={() => void loadStreams()}>{busy ? "Looking…" : a.ga4?.measurementId ? "Change stream" : "Pick a web stream"}</Button>
                : <div className="oneclick-pick__list">{streams.map((s) => <Button key={s.id} kind="tinted" size="sm" onClick={() => { commit((p) => setAnalytics(p, { ga4: { measurementId: s.id, property: s.property, name: s.name } })); setStreams(null); }}>{s.name} <em className="live-data__hint">{s.id}</em></Button>)}</div>}
              {err && <p className="int-err" role="alert"><CircleAlert size={14} /> {err}</p>}
            </div>
          )}
        </OneClickRow>
        {a.ga4?.measurementId && <Row label=""><button type="button" className="link-btn danger" onClick={() => commit((p) => setAnalytics(p, { ga4: undefined }))}>Stop sending to Google Analytics</button></Row>}
      </Group>
      <Group title="Plausible" footer="Optional: your Plausible site's domain (self-hosted? add its address too).">
        <Row label="Domain" stack><TextInput ariaLabel="Plausible domain" value={a.plausible?.domain ?? ""} onChange={(v) => commit((p) => setAnalytics(p, { plausible: v.trim() ? { ...(a.plausible ?? {}), domain: v.trim().toLowerCase() } : undefined }), { coalesce: "plausible" })} placeholder="kiln.cafe" mono /></Row>
        {a.plausible?.domain && <Row label="Server" stack><TextInput ariaLabel="Plausible server" value={a.plausible.host ?? ""} onChange={(v) => commit((p) => setAnalytics(p, { plausible: { ...a.plausible!, host: v.trim() || undefined } }), { coalesce: "plausible-host" })} placeholder="https://plausible.io" mono /></Row>}
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------- A/B tests

function ExperimentDetail({ project, e, onGone }: { project: Project; e: Experiment; onGone: () => void }) {
  const st = useStudio.getState();
  const a = analyticsOf(project);
  const set = (patch: Partial<Experiment>, c?: string) => st.commit((p) => updateExperiment(p, e.id, patch), c ? { coalesce: c } : undefined);
  const uses = experimentUses(project, e);
  const events = trackedEvents(project);
  const [results, setResults] = useState<ReturnType<typeof abResults> | null>(null);
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const total = e.variants.reduce((t, v) => t + Math.max(0, v.weight), 0) || 1;
  const draft = e.status === "draft";
  useEffect(() => {
    if (draft || !a.wren || !a.siteId || !e.goal.value) return;
    let live = true;
    analyticsApi<{ variants: { key: string; visitors: number; conversions: number }[] }>(`/ab?site=${encodeURIComponent(a.siteId)}&key=${e.key}&goal=${encodeURIComponent(`${e.goal.kind}:${e.goal.value}`)}&from=${e.started ?? 0}`)
      .then((r) => { if (live) setResults(abResults(e.variants.map((v) => r.variants.find((x) => x.key === v.key) ?? { key: v.key, visitors: 0, conversions: 0 }))); })
      .catch((x) => { if (live) setErr((x as Error).message); });
    return () => { live = false; };
  }, [draft, a.wren, a.siteId, e.key, e.goal.kind, e.goal.value, e.started, e.variants.length]);
  const preview = (key: string) => { st.setAbPreview(e.key, key); st.setWorkspace("design"); st.setMode?.("preview"); st.flash(`Previewing ${e.name}: ${e.variants.find((v) => v.key === key)?.name ?? key}`); };
  const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
  const row = (v: VariantResult) => {
    const meta = e.variants.find((x) => x.key === v.key);
    return (
      <tr key={v.key} className={results?.leader === v.key ? "is-lead" : ""} data-result={v.key}>
        <td><b>{meta?.name ?? v.key}</b></td><td>{v.visitors}</td><td>{v.conversions}</td><td>{pct(v.rate)}</td>
        <td>{v.lift === null ? "–" : `${v.lift >= 0 ? "+" : ""}${(v.lift * 100).toFixed(0)}%`}</td>
        <td>{v.chanceToBeat === null ? "original" : pct(v.chanceToBeat)}</td>
      </tr>
    );
  };
  return (
    <div className="detail analytics" data-test={e.key}>
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: e.status === "running" ? "#30D158" : e.status === "done" ? "#FF9F0A" : "#5E5CE6" }}><FlaskConical size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles">
          <input className="detail__title detail__title--input" aria-label="Test name" value={e.name} onChange={(x) => set({ name: x.target.value }, `exp:${e.id}`)} />
          <span className="detail__sub">{STATUS[e.status]} · rules read it as <span className="mono">ab.{e.key}</span></span>
        </div>
        <div className="detail__actions">
          {confirmDel ? <Button kind="danger" size="sm" onClick={() => { st.commit((p) => removeExperiment(p, e.id)); onGone(); }}>Delete test</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirmDel(true)} title="Delete test" />}
        </div>
      </header>

      <Group title="Variants" footer={draft ? "Traffic splits by these weights. Each visitor keeps their variant." : "Variants are locked while the test runs."}>
        {e.variants.map((v, i) => (
          <div key={v.key} className="pad analytics__variant" data-variant={v.key}>
            <span className="analytics__vkey mono">{v.key}</span>
            <TextInput ariaLabel={`Variant ${v.key} name`} value={v.name} onChange={(x) => st.commit((p) => updateExpVariant(p, e.id, v.key, { name: x }), { coalesce: `var:${e.id}:${v.key}` })} placeholder={i === 0 ? "Original" : "New version"} />
            <TextInput ariaLabel={`Variant ${v.key} weight`} value={String(v.weight)} onChange={(x) => draft && st.commit((p) => updateExpVariant(p, e.id, v.key, { weight: Math.max(0, Math.min(100, Number(x.replace(/\D/g, "")) || 0)) }), { coalesce: `w:${e.id}:${v.key}` })} mono />
            <span className="hint">{Math.round((Math.max(0, v.weight) / total) * 100)}%</span>
            <Button kind="tinted" size="sm" onClick={() => preview(v.key)}>Preview</Button>
            {draft && e.variants.length > 2 && <button type="button" className="icon-chip" aria-label={`Remove variant ${v.key}`} onClick={() => st.commit((p) => removeExpVariant(p, e.id, v.key))}><Trash2 size={13} /></button>}
          </div>
        ))}
        {draft && e.variants.length < 6 && <Row label=""><button type="button" className="link-btn" onClick={() => st.commit((p) => addExpVariant(p, e.id))}><Plus size={12} strokeWidth={2.8} /> Add a variant</button></Row>}
      </Group>

      <Group title="Goal" footer="A visitor converts when this happens after they saw their variant.">
        <div className="pad analytics__goal">
          <Segmented<"event" | "page"> id={`goal-${e.id}`} size="sm" value={e.goal.kind} onChange={(k) => draft && set({ goal: { kind: k, value: "" } })} options={[{ value: "event", label: "An event" }, { value: "page", label: "Visits a page" }]} />
          {e.goal.kind === "event"
            ? <Select ariaLabel="Goal event" value={e.goal.value} onChange={(v) => set({ goal: { kind: "event", value: v } })} options={[{ value: "", label: events.length ? "Pick an event" : "Add a Track event step first" }, ...events.map((x) => ({ value: x, label: x }))]} />
            : <Select ariaLabel="Goal page" value={e.goal.value} onChange={(v) => set({ goal: { kind: "page", value: v } })} options={[{ value: "", label: "Pick a page" }, ...project.pages.filter((p) => !p.route.includes(":")).map((p) => ({ value: p.route, label: `${p.name} (${p.route})` }))]} />}
        </div>
      </Group>

      <Group title={`Shown by ${uses.length} layer${uses.length === 1 ? "" : "s"}`} footer="Select a layer → Inspector → Show when → Experiment · this test is a variant. Layers without a rule show to everyone.">
        <div className="pad">{uses.length ? uses.map((n) => <button key={n.id} type="button" className="chip" onClick={() => { st.setWorkspace("design"); st.select(n.id); }}>{n.name || n.type.split(".").pop()}</button>) : <span className="hint">No layer uses this test yet.</span>}</div>
      </Group>

      <Group title="Results" footer={e.status === "draft" ? "Start the test to collect results." : results && !results.enough ? "Keep it running: each variant needs at least 100 visitors before a winner is called." : undefined}>
        <div className="pad analytics__results">
          {!a.wren ? <span className="hint">Enable JXCode Analytics in Overview to see results.</span> : err ? <p className="int-err"><CircleAlert size={14} /> {err}</p> : results ? (
            <>
              {results.leader && <p className="analytics__lead" data-leader={results.leader}><Trophy size={14} /> {e.variants.find((v) => v.key === results.leader)?.name} is winning ({results.leader === e.variants[0]?.key ? "the original holds up" : "95%+ likely to beat the original"}).</p>}
              <table className="live-data__table"><thead><tr><th>Variant</th><th>Visitors</th><th>Converted</th><th>Rate</th><th>Lift</th><th>Beats original</th></tr></thead><tbody>{results.variants.map(row)}</tbody></table>
            </>
          ) : e.status !== "draft" ? <span className="hint">Loading…</span> : null}
          <div className="row-inline">
            {e.status === "draft" && <Button kind="filled" size="sm" icon={<Play size={14} />} disabled={!e.goal.value} onClick={() => { st.commit((p) => startExperiment(p, e.id)); st.flash(`${e.name} starts with your next publish`); }}>Start test</Button>}
            {e.status === "running" && e.variants.map((v) => <Button key={v.key} kind={results?.leader === v.key ? "filled" : "tinted"} size="sm" icon={<Square size={12} />} onClick={() => { st.commit((p) => finishExperiment(p, e.id, v.key)); st.flash(`Everyone sees ${v.name} from your next publish`); }}>{`End: keep ${v.name}`}</Button>)}
            {e.status === "done" && <span className="hint">Everyone sees <b>{e.variants.find((v) => v.key === e.winner)?.name}</b>. <button type="button" className="link-btn" onClick={() => set({ status: "draft", winner: undefined, started: undefined, ended: undefined })}>Run it again</button></span>}
          </div>
        </div>
      </Group>
    </div>
  );
}
