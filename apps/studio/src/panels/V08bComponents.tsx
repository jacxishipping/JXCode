import { useState } from "react";
import { BookMarked, Download, Plus, Radio, Trash2, X, Zap } from "lucide-react";
import {
  addAction, addComponentEvent, eventsFired, removeComponentEvent, removeVariant, setInstanceEvent,
  type ComponentDef, type Node, type Project,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Select, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { editedLocally, type LibraryItem } from "../../../../packages/core/src/index.ts";
import { canPublish, setTarget, useLibs } from "../account/libraries.ts";
import { LibraryManager } from "./LibraryManager.tsx";
import { useAccount } from "../account/cloud.ts";

const STATE_INFO = {
  active: { label: "Active state", hint: "Copies marked Active, or a link to the page you're on (nav items, tabs)." },
  disabled: { label: "Disabled state", hint: "Copies marked Disabled (sold out, locked, coming soon)." },
} as const;

/** Component master (nothing selected): active/disabled states, container sizes, events, shared library. */
export function ComponentExtras({ def, project }: { def: ComponentDef; project: Project }) {
  const st = useStudio.getState();
  const variantId = useStudio((s) => s.variantId);
  const library = useStudio((s) => s.library);
  const commit = useStudio((s) => s.commit);
  const [eventName, setEventName] = useState("");
  const drop = (vid: string) => { commit((p) => removeVariant(p, def.id, vid)); if (variantId === vid) st.setVariantId(""); };
  const containers = def.variants.filter((v) => v.state === "container").sort((a, b) => (b.maxWidth ?? 0) - (a.maxWidth ?? 0));
  const fired = eventsFired(project, def);
  const linked = def.library?.id ? library.find((x) => x.id === def.library!.id) : undefined;
  return (
    <>
      <Group title="More states" footer="Restyle a state in the bar above the canvas. Instances switch them on in their Props.">
        {(["active", "disabled"] as const).map((k) => {
          const v = def.variants.find((x) => x.state === k);
          if (!v) return <div key={k} className="pad"><Button kind="plain" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => st.newVariant(k)}>{STATE_INFO[k].label}</Button></div>;
          return (
            <div key={v.id} className={`cprop${variantId === v.id ? " is-on" : ""}`} onClick={() => st.setVariantId(v.id)} role="button" title={STATE_INFO[k].hint}>
              <span className="vdot vdot--s" />{v.name}
              <span className="cprop__type">{Object.keys(v.styles).length} changed</span>
              <button type="button" aria-label={`Remove ${v.name}`} onClick={(e) => { e.stopPropagation(); drop(v.id); }}><X size={13} strokeWidth={2.6} /></button>
            </div>
          );
        })}
      </Group>
      <Group title="Container sizes" footer="Like breakpoints, but for the component itself: a card can stack its layout when it's placed somewhere narrow, on any screen.">
        {containers.map((v) => (
          <div key={v.id} className={`cprop${variantId === v.id ? " is-on" : ""}`} onClick={() => st.setVariantId(v.id)} role="button">
            <span className="vdot vdot--c" />
            <span className="cq-label">Up to</span>
            <span onClick={(e) => e.stopPropagation()}><Stepper value={v.maxWidth ?? 480} min={80} max={2000} step={20} onChange={(w) => st.setContainerWidth(v.id, w)} /></span>
            <span className="cprop__type">px · {Object.keys(v.styles).length} changed</span>
            <button type="button" aria-label={`Remove ${v.name}`} onClick={(e) => { e.stopPropagation(); drop(v.id); }}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
        <div className="pad"><Button kind="plain" size="sm" wide icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => st.newVariant("container", { maxWidth: containers.length ? Math.max(120, (containers.at(-1)!.maxWidth ?? 480) - 160) : 480 })}>Add container size</Button></div>
      </Group>
      <Group title="Events" footer={def.events?.length ? "Fire an event from an action inside (Logic → Fire component event). Each copy picks what it does in its Props." : "Events let each copy decide what happens, like Selected or Closed, instead of hard-wiring an action."}>
        {(def.events ?? []).map((ev) => (
          <div key={ev.key} className="cprop">
            <Zap size={12} strokeWidth={2.8} className="diamond" />
            <input aria-label="Event name" value={ev.label} onChange={(e) => commit((p) => ({ ...p, version: p.version + 1, components: (p.components ?? []).map((c) => (c.id === def.id ? { ...c, events: (c.events ?? []).map((x) => (x.key === ev.key ? { ...x, label: e.target.value } : x)) } : c)) }), { coalesce: `evl:${def.id}:${ev.key}` })} />
            <span className="cprop__type">{fired.has(ev.key) ? "fired" : "not fired yet"}</span>
            <button type="button" aria-label={`Remove ${ev.label}`} onClick={() => commit((p) => removeComponentEvent(p, def.id, ev.key))}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
        <div className="add-row">
          <TextInput ariaLabel="New event name" value={eventName} onChange={setEventName} placeholder="New event, e.g. Selected" />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!eventName.trim()} onClick={() => { commit((p) => addComponentEvent(p, def.id, eventName).project); setEventName(""); }}>Add</Button>
        </div>
      </Group>
      <LibraryGroup def={def} linked={linked} />
    </>
  );
}

/** Instance props: active/disabled switches + what each event does here. */
export function InstanceWiring({ node, def, project }: { node: Node; def: ComponentDef; project: Project }) {
  const st = useStudio.getState();
  const commit = useStudio((s) => s.commit);
  const hasActive = def.variants.some((v) => v.state === "active");
  const hasDisabled = def.variants.some((v) => v.state === "disabled");
  const events = def.events ?? [];
  const wired = (node.props.events ?? {}) as Record<string, string>;
  if (!hasActive && !hasDisabled && !events.length) return null;
  const pick = (key: string, v: string) => {
    if (v === "__new") {
      let id = "";
      commit((p) => { const r = addAction(p, `${def.name}: ${events.find((e) => e.key === key)?.label ?? key}`); id = r.id; return setInstanceEvent(r.project, node.id, key, r.id); });
      st.setLogicSel(id); st.setWorkspace("logic");
      return;
    }
    commit((p) => setInstanceEvent(p, node.id, key, v || null));
  };
  return (
    <>
      {(hasActive || hasDisabled) && (
        <Group title="State" footer="Active also turns on by itself when the copy links to the page you're on.">
          {hasActive && <Row label="Active"><Switch label="Active" checked={node.props.active === true} onChange={(v) => st.setProps(node.id, { active: v || undefined })} /></Row>}
          {hasDisabled && <Row label="Disabled"><Switch label="Disabled" checked={node.props.disabled === true} onChange={(v) => st.setProps(node.id, { disabled: v || undefined })} /></Row>}
        </Group>
      )}
      {events.length > 0 && (
        <Group title="Events" footer="What this copy does when the component fires each event.">
          {events.map((ev) => (
            <Row key={ev.key} label={<span className="srow-label"><Radio size={11} strokeWidth={2.8} className="diamond" />{ev.label}</span>}>
              <Select ariaLabel={`On ${ev.label}`} value={wired[ev.key] ?? ""} onChange={(v) => pick(ev.key, v)} options={[{ value: "", label: "Do nothing" }, { value: "__new", label: "+ New action…" }, ...project.logic.actions.map((a) => ({ value: a.id, label: a.name }))]} />
            </Row>
          ))}
        </Group>
      )}
    </>
  );
}

/** Add panel: your libraries (Personal + team ones when signed in; this device's otherwise). v2.5f groups + Keep mine. */
export function LibraryShelf({ onAdded, q }: { onAdded?: () => void; q: string }) {
  const library = useStudio((s) => s.library);
  const project = useStudio((s) => s.project)!;
  const libs = useLibs((s) => s.libs);
  const signedIn = useAccount((s) => !!s.user);
  const [manage, setManage] = useState(false);
  const st = useStudio.getState();
  const items = library.filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
  if (!items.length && !signedIn) return null;
  const groups = [...libs.map((l) => ({ key: l.id, title: l.personal ? "Personal" : l.name, sub: l.personal ? "" : l.role === "owner" ? "team" : `team · ${l.role}`, items: items.filter((x) => x.lib === l.id) })),
    { key: "", title: signedIn ? "On this device" : "Shared library", sub: "", items: items.filter((x) => !x.lib) }].filter((g) => g.items.length);
  return (
    <section className="lib-group" data-lib-shelf>
      <h3 className="lib-group__title lib-shelf__head">Libraries{signedIn && <button type="button" className="link-btn" data-lib-manage onClick={() => setManage((v) => !v)}>{manage ? "Done" : "Manage"}</button>}</h3>
      {manage && <LibraryManager />}
      {signedIn && !items.length && !manage && <p className="hint">Publish a component (select its master → Shared library) to use it in every project, on every device, or with your team.</p>}
      {groups.map((g) => (
        <div key={g.key || "device"} className="lib-shelf__lib" data-lib={g.key || "device"}>
          {groups.length > 1 || g.key ? <p className="lib-shelf__name">{g.title}{g.sub && <span> · {g.sub}</span>}</p> : null}
          <div className="shelf">
            {g.items.map((it) => {
              const here = (project.components ?? []).find((c) => c.library?.id === it.id);
              const behind = !!here && (here.library?.version ?? 0) < it.version;
              const skipped = behind && (here!.library?.skip ?? 0) >= it.version;
              const mine = behind && editedLocally(here!);
              return (
                <div key={`${it.lib ?? ""}:${it.id}`} className="shelf__item" data-lib-item={it.name}>
                  <span className="shelf__icon"><BookMarked size={15} strokeWidth={2.4} /></span>
                  <span className="shelf__text"><strong>{it.name}</strong><span>v{it.version}{it.by ? ` · ${it.by}` : it.from ? ` · from ${it.from}` : ""}{it.components.length > 1 ? ` · +${it.components.length - 1} nested` : ""}{behind && !skipped ? ` · this project has v${here!.library!.version}${mine ? ", edited" : ""}` : ""}</span></span>
                  {behind && !skipped && <Button kind="tinted" size="sm" icon={<Download size={13} strokeWidth={2.6} />} onClick={() => st.insertFromLibrary(it.id)}>{mine ? "Update (replace mine)" : "Update"}</Button>}
                  {behind && !skipped && mine && <Button kind="plain" size="sm" onClick={() => st.keepMine(here!.id)}>Keep mine</Button>}
                  <Button kind={here ? "plain" : "filled"} size="sm" onClick={() => { if (here) st.addBlock(`component.instance:${here.id}`); else st.insertFromLibrary(it.id); onAdded?.(); }}>{here ? "Insert" : "Add"}</Button>
                  {(!it.lib || canPublish(it.lib)) && <button type="button" className="shelf__x" aria-label={`Remove ${it.name} from library`} onClick={() => st.removeFromLibrary(it.id)}><Trash2 size={13} strokeWidth={2.4} /></button>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

/** v2.5f where this component lives: Personal (every device you sign in on), a team library, or this device. */
function LibraryGroup({ def, linked }: { def: ComponentDef; linked: LibraryItem | undefined }) {
  const st = useStudio.getState();
  const signedIn = useAccount((s) => !!s.user);
  const libs = useLibs((s) => s.libs);
  const target = useLibs((s) => s.target);
  const conflict = useStudio((s) => (s.libConflict?.cid === def.id ? s.libConflict : null));
  const lib = libs.find((l) => l.id === (linked?.lib ?? def.library?.lib));
  const writable = libs.filter((l) => l.role !== "viewer");
  const pick = writable.find((l) => l.id === target) ?? writable.find((l) => l.personal);
  const readOnly = !!linked?.lib && !canPublish(linked.lib);
  const edited = editedLocally(def);
  const footer = !signedIn
    ? (linked ? `Saved in this device's library as v${linked.version}. Sign in to JXCode to sync and share it.` : "Publish to reuse this component in your projects. Sign in to JXCode to sync it across devices.")
    : linked
      ? `In ${lib?.name ?? "your library"} as v${linked.version}${linked.by ? ` (by ${linked.by})` : ""}.${edited ? " You've changed it here since." : ""} Projects using it are offered each new version.`
      : "Publish to reuse it in every project, on every device you sign in on, or with your team.";
  return (
    <Group title="Shared library" footer={footer}>
      {signedIn && !linked && writable.length > 1 && (
        <Row label="Publish to"><Select ariaLabel="Library to publish to" value={pick?.id ?? ""} onChange={setTarget} options={writable.map((l) => ({ value: l.id, label: l.personal ? "Personal" : l.name }))} /></Row>
      )}
      {conflict && (
        <div className="pad lib-conflict" data-lib-conflict>
          <p className="hint hint--warn">{conflict.message}</p>
          <div className="lib-conflict__go">
            {linked && <Button kind="tinted" size="sm" onClick={() => { useStudio.setState({ libConflict: null }); st.insertFromLibrary(linked.id); }}>Update first</Button>}
            <Button kind="gray" size="sm" onClick={() => st.publishAnyway(def.id)}>Publish anyway</Button>
          </div>
        </div>
      )}
      <div className="pad">
        <Button kind={linked ? "tinted" : "filled"} size="sm" wide disabled={readOnly} icon={<BookMarked size={14} strokeWidth={2.6} />} onClick={() => st.publishComponent(def.id)}>
          {readOnly ? `${lib?.name ?? "Library"} is view-only for you` : linked ? `Publish v${linked.version + 1}` : `Publish to ${signedIn ? (pick?.personal ? "Personal" : pick?.name ?? "library") : "library"}`}
        </Button>
      </div>
    </Group>
  );
}
