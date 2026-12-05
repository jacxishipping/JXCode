import { useEffect, useState } from "react";
import { Link2, Trash2, UserPlus, Users } from "lucide-react";
import { Button, Select, Sheet } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { avatarOf, pushNow, shareAdd, shareList, shareRemove, sharedInfo, signInToJxcode, useAccount, type ShareMember, type ShareRole } from "./cloud.ts";

/**
 * v1.3a: share a project with other JXCode accounts by email. Viewers can open it, editors change it, admins also manage
 * people. Invites wait for people who haven't signed in to JXCode yet: the project shows up under "Shared with you" on
 * their Home as soon as they do.
 */
const ROLE_OPTS = [{ value: "viewer", label: "Can view" }, { value: "editor", label: "Can edit" }, { value: "admin", label: "Admin" }];

export function ShareSheet() {
  const open = useStudio((s) => s.sheet === "share");
  const project = useStudio((s) => s.project);
  const user = useAccount((s) => s.user);
  const [data, setData] = useState<{ owner: { email: string; name: string; picture: string }; members: ShareMember[]; role: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const id = project?.id ?? "";
  const load = async () => {
    setErr(""); setBusy("load");
    try {
      if (!sharedInfo(id)) await pushNow(id);
      setData(await shareList(id));
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  useEffect(() => { if (open && user && id) void load(); else setData(null); }, [open, user?.id, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => useStudio.getState().setSheet(null);
  const manage = data && (data.role === "owner" || data.role === "admin");
  const run = async (key: string, fn: () => Promise<ShareMember[] | null>) => {
    setBusy(key); setErr("");
    try {
      const m = await fn();
      if (m === null) { close(); useStudio.getState().flash("You left the project"); return; }
      setData((d) => (d ? { ...d, members: m } : d));
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const invite = () => { const e = email.trim(); if (!e) return; void run("add", () => shareAdd(id, e, role)).then(() => setEmail("")); };
  const link = `${location.origin}${location.pathname.replace(/\/(p\/[^/]+.*|profile\/?)$/, "/")}`;
  return (
    <Sheet open={open} onClose={close} title="Share">
      {!user ? (
        <div className="share pad">
          <p className="hint">Sign in to JXCode to work on this project with other people.</p>
          <Button kind="filled" onClick={() => void signInToJxcode()}>Sign in</Button>
        </div>
      ) : (
        <div className="share" data-share>
          {manage && (
            <form className="share__add" onSubmit={(e) => { e.preventDefault(); invite(); }}>
              <input className="input" type="email" aria-label="Email to invite" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Select ariaLabel="Role for the invite" value={role} onChange={(v) => setRole(v as ShareRole)} options={ROLE_OPTS.filter((o) => data!.role === "owner" || o.value !== "admin")} />
              <Button kind="filled" size="sm" icon={<UserPlus size={14} strokeWidth={2.6} />} disabled={!email.trim() || busy === "add"} onClick={invite}>{busy === "add" ? "Inviting…" : "Invite"}</Button>
            </form>
          )}
          {err && <p className="int-err" role="alert">{err}</p>}
          {busy === "load" && !data && <p className="hint">Loading people…</p>}
          {data && (
            <ul className="share__list">
              <li className="share__row" data-member="owner">
                <Avatar name={data.owner.name || data.owner.email} picture={data.owner.email === user.email ? avatarOf(user) : data.owner.picture} />
                <span className="share__who"><strong>{data.owner.name || data.owner.email}{data.owner.email === user.email ? " (you)" : ""}</strong><span className="hint">{data.owner.email}</span></span>
                <span className="share__role">Owner</span>
              </li>
              {data.members.map((m) => {
                const me = m.email === user.email.toLowerCase();
                const canChange = manage && !me && (data.role === "owner" || m.role !== "admin");
                return (
                  <li key={m.email} className="share__row" data-member={m.email}>
                    <Avatar name={m.name || m.email} picture={m.picture} />
                    <span className="share__who"><strong>{m.name || m.email}{me ? " (you)" : ""}</strong><span className="hint">{m.joined ? m.email : `${m.email} · invited, not signed in yet`}</span></span>
                    {canChange
                      ? <Select ariaLabel={`Role for ${m.email}`} value={m.role} onChange={(v) => void run(`role:${m.email}`, () => shareAdd(id, m.email, v as ShareRole))} options={ROLE_OPTS.filter((o) => data.role === "owner" || o.value !== "admin")} />
                      : <span className="share__role">{ROLE_OPTS.find((o) => o.value === m.role)?.label}</span>}
                    {(canChange || me) && <Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} title={me ? "Leave this project" : `Remove ${m.email}`} disabled={busy === `rm:${m.email}`} onClick={() => void run(`rm:${m.email}`, () => shareRemove(id, m.email))}>{me ? "Leave" : ""}</Button>}
                  </li>
                );
              })}
            </ul>
          )}
          {data && !data.members.length && <p className="hint"><Users size={13} /> People you invite will find this project under Shared with you when they sign in to JXCode.</p>}
          <div className="share__foot">
            <Button kind="tinted" size="sm" icon={<Link2 size={14} />} onClick={() => { void navigator.clipboard?.writeText(link); useStudio.getState().flash("Link copied. Invitees can open it in JXCode."); }}>Copy project link</Button>
            <span className="hint">Edits sync through JXCode Cloud. Conflicting changes are kept in Versions.</span>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Avatar({ name, picture }: { name: string; picture: string }) {
  return picture ? <img className="share__avatar" src={picture} alt="" referrerPolicy="no-referrer" /> : <span className="share__avatar share__avatar--letter">{(name || "?").slice(0, 1).toUpperCase()}</span>;
}
