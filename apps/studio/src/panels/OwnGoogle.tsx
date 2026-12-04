import { useRef, useState } from "react";
import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { oneClickConn, ownGoogle, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Group } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { finishOwnGoogle, startOwnGoogle, useWrensGoogle, type OwnGoogleDone, type OwnGoogleSession } from "../integrations/ownGoogle.ts";

type Phase = { at: "idle" } | { at: "starting" } | { at: "waiting"; s: OwnGoogleSession } | { at: "redirect"; d: OwnGoogleDone } | { at: "error"; msg: string };

function CopyChip({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="copy-chip" aria-label={`Copy ${label}`} onClick={() => { void navigator.clipboard?.writeText(text).catch(() => undefined); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      <code>{text}</code>{ok ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}

/** Users → "Use my own Google login": visitors see the app's name on Google's screen instead of "Wren". */
export function OwnGoogleRow({ project }: { project: Project }) {
  const a = project.auth!;
  const { commit, flash } = useStudio.getState();
  const [ph, setPh] = useState<Phase>({ at: "idle" });
  const stop = useRef<AbortController | null>(null);
  const conn = oneClickConn(project, a.backend);
  const own = ownGoogle(project);
  if (!a.providers.includes("google") || !conn?.config.projectRef) return null;

  const begin = async () => {
    setPh({ at: "starting" });
    try {
      const s = await startOwnGoogle(useStudio.getState().project!);
      setPh({ at: "waiting", s });
      stop.current = new AbortController();
      const d = await finishOwnGoogle(useStudio.getState().project!, s, (fn) => commit(fn), { signal: stop.current.signal });
      if (d.redirect) setPh({ at: "redirect", d });
      else { setPh({ at: "idle" }); flash(`Google sign-in now shows ${project.name}`); }
    } catch (e) { if ((e as Error).message !== "Stopped") setPh({ at: "error", msg: (e as Error).message }); else setPh({ at: "idle" }); }
  };

  const footer = own
    ? `Visitors see ${project.name} on Google's sign-in screen (Google project ${own.project}).`
    : "Use your own Google login to show your app's name on the sign-in screen. JXCode helps configure the Firebase settings.";
  return (
    <Group title="Google sign-in screen" footer={footer}>
      <div className="own-google" data-own-google={ph.at}>
        {own && ph.at !== "redirect" && (
          <div className="own-google__row">
            <span className="pill pill--green">Your own login</span>
            <Button kind="gray" size="sm" onClick={() => void useWrensGoogle(useStudio.getState().project!, (fn) => commit(fn)).then(() => flash("Google sign-in uses your JXCode server again"))}>Use the server's login</Button>
          </div>
        )}
        {!own && ph.at === "idle" && <Button kind="filled" size="sm" onClick={() => void begin()}>Use my own Google login</Button>}
        {ph.at === "starting" && <p className="hint"><Loader2 size={14} className="spin" /> Getting a Google project ready{a.backend === "supabase" ? ` (“${project.name} login”)` : ""}…</p>}
        {ph.at === "waiting" && (
          <ol className="own-google__steps">
            <li>Open Firebase: <a href={ph.s.firebaseUrl} target="_blank" rel="noreferrer" className="own-google__open">Google sign-in page <ExternalLink size={13} /></a> → click <b>Google</b>.</li>
            <li>Flip <b>Enable</b>. For <b>Public-facing name</b>, paste <CopyChip text={project.name} label="app name" /></li>
            <li>Pick your <b>support email</b>, then <b>Save</b>.</li>
            <li className="hint"><Loader2 size={14} className="spin" /> Waiting for Firebase… <button type="button" className="acct__link" onClick={() => stop.current?.abort()}>Cancel</button></li>
          </ol>
        )}
        {ph.at === "redirect" && (
          <ol className="own-google__steps">
            <li>Last bit, because Google has no button for it: open <a href={ph.d.clientsUrl} target="_blank" rel="noreferrer" className="own-google__open">your Google login <ExternalLink size={13} /></a> → <b>Web client (auto created by Google Service)</b>.</li>
            <li>Under <b>Authorized redirect URIs</b>, click <b>Add URI</b> and paste <CopyChip text={ph.d.redirect!} label="redirect address" /> then <b>Save</b>.</li>
            <li><Button kind="filled" size="sm" onClick={() => { setPh({ at: "idle" }); flash(`Google sign-in now shows ${project.name}`); }}>Done</Button></li>
          </ol>
        )}
        {ph.at === "error" && (
          <>
            <p className="int-err" role="alert">{ph.msg}</p>
            <Button kind="tinted" size="sm" onClick={() => void begin()}>Try again</Button>
          </>
        )}
      </div>
    </Group>
  );
}
