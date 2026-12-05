import { useEffect, useRef, useState } from "react";
import { CircleAlert, Cloud, CloudCheck, Loader2, RefreshCw } from "lucide-react";
import { DB_WHO_LABEL, dbSlugs, isLive, rulesOf, setCollectionRule, setCollectionStorage, type Collection, type DbRule, type DbRules, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { databaseInfo, replaceRecords, setupDatabase, syncDatabase, type DbInfo } from "../account/database.ts";
import { useAccount } from "../account/cloud.ts";

/**
 * v2.4g Data → a collection → JXCode Database: keep its records on JXCode Connect (live, shared by everyone using the app)
 * with who may read, add, change and delete them. Rule changes are sent by themselves.
 */
const ACTIONS: { key: keyof DbRules; label: string }[] = [
  { key: "read", label: "Who can see records" },
  { key: "create", label: "Who can add" },
  { key: "update", label: "Who can change" },
  { key: "delete", label: "Who can delete" },
];
const WHO_OPTIONS = (Object.keys(DB_WHO_LABEL) as DbRule["who"][]).map((w) => ({ value: w, label: DB_WHO_LABEL[w] }));

export function JxcodeDbGroup({ project, col }: { project: Project; col: Collection }) {
  const { commit, flash } = useStudio.getState();
  const signedIn = !!useAccount((s) => s.user);
  const live = isLive(col);
  const db = project.data.database;
  const [busy, setBusy] = useState(""), [err, setErr] = useState(""), [info, setInfo] = useState<DbInfo | null>(null), [sent, setSent] = useState<"" | "sending" | "sent">("");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const slug = dbSlugs(project)[col.id] ?? col.id;
  const rules = rulesOf(col);
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } };

  // Counts when it opens (and after changes)
  useEffect(() => { if (live && db?.id && signedIn) void databaseInfo(project).then(setInfo).catch(() => setInfo(null)); }, [live, db?.id, signedIn, col.id]);

  // Rules, fields + which collections are live: sent by themselves (a moment after the last change)
  const cfgKey = live && db?.id ? JSON.stringify([project.data.collections.filter(isLive).map((c) => [c.id, c.rules, c.fields.map((f) => [f.key, f.type, f.required, f.options])]), project.auth?.roles, project.auth?.enabled, project.auth?.backend]) : "";
  const first = useRef(cfgKey);
  useEffect(() => {
    if (!cfgKey || !signedIn || cfgKey === first.current) return;
    setSent("sending");
    const t = setTimeout(() => { void syncDatabase(useStudio.getState().project!).then((r) => { setInfo(r.info); setSent("sent"); }).catch((e) => { setErr((e as Error).message); setSent(""); }); }, 900);
    return () => clearTimeout(t);
  }, [cfgKey, signedIn]);

  const setup = () => run("setup", async () => {
    const r = await setupDatabase(useStudio.getState().project!);
    if (r.project !== useStudio.getState().project) commit(() => r.project);
    first.current = "";
    setInfo(r.info);
    flash(r.copied ? `JXCode Database is ready: copied ${r.copied} record${r.copied === 1 ? "" : "s"}` : "JXCode Database is ready");
  });
  const roles = project.auth?.roles?.length ? project.auth.roles : ["member"];
  const count = info?.counts?.[slug];

  return (
    <Group title="JXCode Database" footer={live
      ? "Records live on your JXCode Connect server. Every request follows the access rules above. Bind a collection list or use Load, Add, Change, and Delete record steps."
      : "Store shared records on your JXCode server, with rules for who can read and change them. The records here become the starting copy."}>
      <Row label="Live in JXCode Database"><Switch label="Live in JXCode Database" checked={live} onChange={(v) => commit((p) => setCollectionStorage(p, col.id, v))} /></Row>
      {live && <>
        {ACTIONS.map((a) => (
          <div key={a.key} className="wdb__rule" data-wdb-rule={a.key}>
            <Row label={a.label}>
              <Select ariaLabel={a.label} value={rules[a.key].who} options={WHO_OPTIONS}
                onChange={(v) => commit((p) => setCollectionRule(p, col.id, a.key, { who: v as DbRule["who"], roles: rules[a.key].roles ?? [roles[0]!] }), { coalesce: `wdbrule:${col.id}:${a.key}` })} />
            </Row>
            {rules[a.key].who === "roles" && (
              <div className="wdb__roles">
                {roles.map((r) => {
                  const on = (rules[a.key].roles ?? []).includes(r);
                  return <button key={r} type="button" className={`chip${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => commit((p) => setCollectionRule(p, col.id, a.key, { who: "roles", roles: on ? (rules[a.key].roles ?? []).filter((x) => x !== r) : [...(rules[a.key].roles ?? []), r] }))}>{r}</button>;
                })}
              </div>
            )}
          </div>
        ))}
        {!db?.id
          ? <div className="pad wdb__setup">
              <p className="hint">{signedIn ? "JXCode creates the database, applies these rules, and copies this collection's records." : "Sign in to JXCode to create a database for your account."}</p>
              <Button kind="filled" size="sm" icon={busy === "setup" ? <Loader2 size={14} className="spin" /> : <Cloud size={14} strokeWidth={2.4} />} disabled={!!busy} onClick={setup}>{signedIn ? "Set up database" : "Sign in + set up"}</Button>
            </div>
          : <div className="pad wdb__status" data-wdb-status>
              <span className="wdb__state">{sent === "sending" ? <><Loader2 size={14} className="spin" />Sending changes…</> : <><CloudCheck size={14} strokeWidth={2.4} />{count === undefined ? "Connected" : `${count} record${count === 1 ? "" : "s"} in the database`}{sent === "sent" ? " · rules sent" : ""}</>}</span>
              <span className="wdb__actions">
                <Button kind="plain" size="sm" icon={<RefreshCw size={13} strokeWidth={2.4} />} disabled={!!busy || !signedIn} onClick={() => run("sync", async () => { const r = await syncDatabase(useStudio.getState().project!); setInfo(r.info); setSent("sent"); if (r.copied) flash(`Copied ${r.copied} records in`); })}>Sync</Button>
                {confirmReplace
                  ? <Button kind="danger" size="sm" disabled={!!busy} onClick={() => run("replace", async () => { const n = await replaceRecords(useStudio.getState().project!, col.id); setConfirmReplace(false); setInfo(await databaseInfo(useStudio.getState().project!)); flash(`The database now has this collection's ${n} records`); })}>Replace for real</Button>
                  : <Button kind="plain" size="sm" disabled={!!busy || !signedIn} title="Swap the database's records for the ones here (people's own additions are lost)" onClick={() => setConfirmReplace(true)}>Replace records</Button>}
              </span>
            </div>}
        {err && <p className="pad wdb__err"><CircleAlert size={14} strokeWidth={2.6} />{err}</p>}
        {(["read", "create", "update", "delete"] as const).some((k) => ["signedIn", "owner", "roles"].includes(rules[k].who)) && !project.auth?.enabled && (
          <p className="pad hint wdb__warn">These rules need people signed in: turn on sign-in in Users.</p>
        )}
      </>}
    </Group>
  );
}
