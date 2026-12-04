import { useState } from "react";
import { firebaseProjects, setupStoreTables, supabaseProjects, useFirebaseProject, useSupabaseProject, type BackendProject } from "../integrations/backends.ts";
import { addConnection, connectionName, oneClickById, oneClickConn, type Project } from "../../../../packages/core/src/index.ts";
import { Button } from "../ui/kit.tsx";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { useStudio } from "../state.ts";
import { useVault } from "../integrations/vault.ts";
import { startOneClick, useSignIn } from "../integrations/signin.ts";
import { cancelOneClick, disconnectOneClick } from "../integrations/oneclick.ts";
import { ComingSoon, useServiceStatus } from "../ui/ComingSoon.tsx";

/**
 * One service, one button: "Connect Stripe" / "Connect Supabase". Adds the connection when the project doesn't have
 * it yet and starts the sign-in straight from the click (so the window isn't blocked). Used by Store, Users, Email.
 */
export function OneClickRow({ project, service, hint, children }: { project: Project; service: string; hint?: string; children?: React.ReactNode }) {
  const t = oneClickById(service);
  const c = oneClickConn(project, service);
  const v = useVault(project.id, c?.id ?? "-");
  const busy = useSignIn((s) => !!c && s.busy === c.id);
  const err = useSignIn((s) => (c ? s.err[c.id] ?? "" : ""));
  const connected = !!c && !!v?.WREN_KEY;
  const name = t?.name ?? service;
  const soon = useServiceStatus(service) === "soon" && !connected;
  const connect = () => {
    let id = c?.id ?? "";
    if (!id) useStudio.getState().commit((p) => { const r = addConnection(p, service); id = r.id; return r.project; });
    if (id) startOneClick(id);
  };
  return (
    <div className="oneclick-row" data-oneclick-service={service}>
      <div className="oneclick-row__main">
        <IntegrationLogo id={service} size={30} />
        <span className="oneclick-row__text">
          <strong>{name}</strong>
          <span className="hint">{connected ? `Connected${c!.config.account ? ` as ${c!.config.account}` : ""}` : hint ?? t?.description ?? ""}</span>
        </span>
        {connected
          ? <Button kind="gray" size="sm" onClick={() => void disconnectOneClick(project, c!, (fn) => useStudio.getState().commit(fn)).then(() => useStudio.getState().flash(`${connectionName(c!)} disconnected everywhere`))}>Disconnect</Button>
          : busy ? <Button kind="gray" size="sm" onClick={() => cancelOneClick()}>Cancel</Button>
          : soon ? <ComingSoon />
          : <Button kind="filled" size="sm" onClick={connect}>Connect {name}</Button>}
      </div>
      {busy && <p className="hint pad">Waiting for you to approve in the {name} window…</p>}
      {err && <p className="int-err pad" role="alert">{err}</p>}
      {connected && children}
    </div>
  );
}


/** After connecting Supabase / Firebase: pick the project, Wren does the rest. */
export function BackendPicker({ project, service }: { project: Project; service: "supabase" | "firebase" }) {
  const c = oneClickConn(project, service)!;
  const [list, setList] = useState<BackendProject[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const load = async () => {
    setBusy("load"); setErr("");
    try { setList(await (service === "supabase" ? supabaseProjects(project, c) : firebaseProjects(project, c))); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const pick = async (p: BackendProject) => {
    setBusy(p.id); setErr("");
    try {
      const commit = (fn: (q: Project) => Project) => useStudio.getState().commit(fn);
      const cur = useStudio.getState().project!;
      const done = await (service === "supabase" ? useSupabaseProject(cur, c, p, commit) : useFirebaseProject(cur, c, p, commit));
      useStudio.getState().flash(`${p.name}: ${done.join(", ")}`);
      setList(null);
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const tables = async () => {
    setBusy("tables"); setErr("");
    try { await setupStoreTables(useStudio.getState().project!, c); useStudio.getState().flash("Order + stock tables are ready"); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const chosen = c.config.projectName;
  return (
    <div className="oneclick-pick" data-backend-picker={service}>
      <span className="hint">{chosen ? `Using ${chosen}.` : "Pick the project this app uses."}</span>
      {list
        ? <div className="oneclick-pick__list">{list.length ? list.map((p) => <Button key={p.id} kind={p.id === c.config.projectRef ? "filled" : "tinted"} size="sm" disabled={!!busy} onClick={() => void pick(p)}>{busy === p.id ? "Setting up…" : p.name}</Button>) : <span className="hint">No projects in this account yet: make one on {service === "supabase" ? "supabase.com" : "console.firebase.google.com"}, then look again.</span>}</div>
        : <div className="oneclick-pick__list">
            <Button kind="tinted" size="sm" disabled={!!busy} onClick={() => void load()}>{busy === "load" ? "Looking…" : chosen ? "Change project" : "Choose project"}</Button>
            {service === "supabase" && chosen && project.store?.enabled && <Button kind="tinted" size="sm" disabled={!!busy} onClick={() => void tables()}>{busy === "tables" ? "Setting up…" : "Set up order tables"}</Button>}
          </div>}
      {err && <p className="int-err" role="alert">{err}</p>}
    </div>
  );
}
