import { useState } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { addPushTopic, pushMessageProblem, pushOf, pushOn, removePushTopic, setPush, updatePushTopic, type PushMessage } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { ensurePushSecrets, sendPushNow, type SendOutcome } from "../integrations/push.ts";

/** Settings → Push notifications (v1.1k-3): switch, when phones ask, topics, Web Push, order pushes, and Send a push. */
export function PushSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const pc = pushOf(project);
  const on = pushOn(project);
  const [topic, setTopic] = useState("");
  const turnOn = (v: boolean) => {
    commit((p) => setPush(p, { enabled: v }));
    if (v) void ensurePushSecrets({ ...project, push: { ...pc, enabled: true } }, commit).catch(() => {});
  };
  return (
    <>
      <Group title="Push notifications" footer={on ? "Your server sends them: Expo for the React Native app, Apple for iPhone, Firebase for Android, Web Push for the website. People only get them after they say yes." : "Turn on to send notifications from your server, or add an Enable push step to an action."}>
        <Row label="Push notifications"><Switch checked={pc.enabled || on} label="Push notifications" onChange={turnOn} /></Row>
        {on && <>
          <Row label="Phones ask">
            <Segmented value={pc.askAt} onChange={(v) => commit((p) => setPush(p, { askAt: v }))} options={[{ value: "step", label: "With a step" }, { value: "launch", label: "On first open" }]} />
          </Row>
          <Row label="Website too (Web Push)"><Switch checked={pc.web} label="Website too (Web Push)" onChange={(v) => commit((p) => setPush(p, { web: v }))} /></Row>
          {project.store?.enabled && <>
            <Row label="Order confirmations"><Switch checked={pc.orders.enabled} label="Order confirmations" onChange={(v) => commit((p) => setPush(p, { orders: { ...pushOf(p).orders, enabled: v } }))} /></Row>
            {pc.orders.enabled && <div className="pad stack">
              <TextInput ariaLabel="Order push title" value={pc.orders.title} onChange={(v) => commit((p) => setPush(p, { orders: { ...pushOf(p).orders, title: v } }), { coalesce: "push-order-title" })} placeholder="Order confirmed" />
              <TextInput ariaLabel="Order push text" value={pc.orders.body} onChange={(v) => commit((p) => setPush(p, { orders: { ...pushOf(p).orders, body: v } }), { coalesce: "push-order-body" })} placeholder="{order}, {total}, {name}" />
            </div>}
          </>}
        </>}
      </Group>
      {on && <Group title="Topics" footer="People can join topics with an Enable push step (e.g. Deals). Auto topics: every device that says yes joins.">
        {pc.topics.map((t) => (
          <Row key={t.id} label={<span>{t.label} <code className="mono muted">{t.id}</code></span>}>
            <Switch checked={t.auto} label={`${t.label}: everyone joins`} onChange={(v) => commit((p) => updatePushTopic(p, t.id, { auto: v }))} />
            <Button kind="plain" size="sm" title={`Remove ${t.label}`} icon={<Trash2 size={14} />} onClick={() => commit((p) => removePushTopic(p, t.id))} />
          </Row>
        ))}
        <div className="pad row">
          <TextInput ariaLabel="New topic" value={topic} onChange={setTopic} placeholder="New topic, e.g. Deals" />
          <Button kind="tinted" size="sm" icon={<Plus size={14} />} disabled={!topic.trim()} onClick={() => { commit((p) => addPushTopic(p, topic)); setTopic(""); }}>Add</Button>
        </div>
      </Group>}
      {on && <SendPush />}
    </>
  );
}

/** Send a push now, through the published site's server. */
function SendPush() {
  const project = useStudio((s) => s.project)!;
  const pc = pushOf(project);
  const [m, setM] = useState<PushMessage>({ title: "", body: "", url: "" });
  const [to, setTo] = useState("all");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ ok: boolean; text: string } | null>(null);
  const problem = pushMessageProblem({ ...m, url: m.url || undefined });
  const send = async () => {
    setBusy(true); setOut(null);
    try {
      const r: SendOutcome = await sendPushNow(project, { title: m.title.trim(), ...(m.body ? { body: m.body } : {}), ...(m.url ? { url: m.url } : {}), ...(to !== "all" ? { topic: to } : {}) });
      setOut({ ok: r.failed === 0, text: r.devices === 0 ? "Nobody has turned on notifications yet." : `Sent to ${r.sent} of ${r.devices} device${r.devices === 1 ? "" : "s"}${r.removed ? ` (${r.removed} gone, removed)` : ""}${r.errors.length ? `. ${r.errors[0]}` : ""}` });
    } catch (e) { setOut({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <Group title="Send a push" footer="Goes out from your live site's server. Links are a page (/offers) or an https address.">
      <div className="pad stack">
        <TextInput ariaLabel="Push title" value={m.title} onChange={(v) => setM({ ...m, title: v })} placeholder="Title" />
        <TextInput ariaLabel="Push text" multiline rows={2} value={m.body ?? ""} onChange={(v) => setM({ ...m, body: v })} placeholder="Message (optional)" />
        <TextInput ariaLabel="Push link" mono value={m.url ?? ""} onChange={(v) => setM({ ...m, url: v })} placeholder="/page or https://… (optional)" />
        <Select ariaLabel="Send to" value={to} onChange={setTo} options={[{ value: "all", label: "Everyone who said yes" }, ...pc.topics.map((t) => ({ value: t.id, label: `Topic: ${t.label}` }))]} />
        {m.title && problem && <p className="warn">{problem}</p>}
        <Button kind="filled" wide icon={<Send size={15} />} disabled={!m.title.trim() || !!problem || busy} onClick={() => void send()}>{busy ? "Sending…" : "Send push"}</Button>
        {out && <p className={out.ok ? "ok" : "warn"} role="status">{out.text}</p>}
      </div>
    </Group>
  );
}
