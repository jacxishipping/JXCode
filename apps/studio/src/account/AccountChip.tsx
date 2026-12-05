import { useState } from "react";
import { Cloud, CloudOff, KeyRound, LogOut, RefreshCw, Ticket, UserRound, Users } from "lucide-react";
import { InvitesModal, PasswordModal } from "./SignInSheet.tsx";
import { Button } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { avatarOf, openFromCloud, openShared, signInToJxcode, signOutOfJxcode, syncAll, useAccount } from "./cloud.ts";

const STATUS: Record<string, string> = { "signing-in": "Signing in…", syncing: "Syncing…", synced: "Synced", offline: "Offline: saved on this device", error: "Couldn't sync" };

/** Home → top right: "Sign in" (Google) or who you are + sync state. */
export function AccountChip() {
  const { user, status, error } = useAccount();
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<"" | "invites" | "password">("");
  if (!user) {
    return (
      <span className="acct">
        <Button kind="tinted" size="md" disabled={status === "signing-in"} onClick={() => void signInToJxcode()}>{status === "signing-in" ? "Signing in…" : "Sign in"}</Button>
        {error && <span className="acct__err" role="alert" title={error}>{error}</span>}
      </span>
    );
  }
  return (
    <span className="acct">
      <button type="button" className="acct__chip" aria-label={`JXCode account ${user.email}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {avatarOf(user) ? <img src={avatarOf(user)} alt="" referrerPolicy="no-referrer" /> : <span className="acct__initial">{(user.name || user.email)[0]!.toUpperCase()}</span>}
        <span className={`acct__dot acct__dot--${status}`} aria-hidden />
      </button>
      {open && (
        <div className="acct__menu glass" role="menu">
          <strong>{user.name || user.email}</strong>
          <span className="hint">{user.username ? `@${user.username} · ` : ""}{user.email}</span>
          <Button kind="tinted" size="sm" icon={<UserRound size={13} />} onClick={() => { setOpen(false); useAccount.setState({ view: "profile" }); }}>Your profile</Button>
          <span className={`acct__state acct__state--${status}`}>{status === "offline" || status === "error" ? <CloudOff size={14} /> : <Cloud size={14} />} {STATUS[status] ?? ""}</span>
          {error && status === "error" && <span className="hint">{error}</span>}
          <Button kind="tinted" size="sm" icon={<RefreshCw size={13} />} onClick={() => void syncAll()}>Sync now</Button>
          <Button kind="tinted" size="sm" icon={<Ticket size={13} />} onClick={() => { setOpen(false); setModal("invites"); }}>Invite friends</Button>
          {user.id && <Button kind="gray" size="sm" icon={<KeyRound size={13} />} onClick={() => { setOpen(false); setModal("password"); }}>Change password</Button>}
          <Button kind="gray" size="sm" icon={<LogOut size={13} />} onClick={() => { setOpen(false); void signOutOfJxcode(); }}>Sign out</Button>
          <button type="button" className="acct__link" onClick={() => void signOutOfJxcode(true)}>Sign out on every device</button>
        </div>
      )}
      <InvitesModal open={modal === "invites"} onClose={() => setModal("")} />
      <PasswordModal open={modal === "password"} onClose={() => setModal("")} />
    </span>
  );
}

/** v1.3a: projects other people shared with this account. */
export function SharedProjects() {
  const list = useAccount((s) => s.sharedOnly);
  const [busy, setBusy] = useState("");
  if (!list.length) return null;
  return (
    <>
      <h2 className="section-title">Shared with you <span className="count">{list.length}</span></h2>
      <div className="cloud-list">
        {list.map((c) => (
          <button key={`${c.owner}/${c.id}`} type="button" className="cloud-item" data-shared-project={c.id} disabled={!!busy} onClick={() => { setBusy(c.id); void openShared(c).catch((e: Error) => useStudio.getState().flash(e.message)).finally(() => setBusy("")); }}>
            <Users size={16} strokeWidth={2.2} />
            <span className="cloud-item__name">{c.name}</span>
            <span className="hint">{busy === c.id ? "Downloading…" : `${c.ownerName || c.ownerEmail} · ${c.role === "viewer" ? "can view" : c.role === "admin" ? "admin" : "can edit"}`}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Projects saved on another device: open downloads them. */
export function CloudProjects() {
  const list = useAccount((s) => s.cloudOnly);
  const [busy, setBusy] = useState("");
  if (!list.length) return null;
  return (
    <>
      <h2 className="section-title">In JXCode Cloud <span className="count">{list.length}</span></h2>
      <div className="cloud-list">
        {list.map((c) => (
          <button key={c.id} type="button" className="cloud-item" data-cloud-project={c.id} disabled={!!busy} onClick={() => { setBusy(c.id); void openFromCloud(c.id).catch((e: Error) => useStudio.getState().flash(e.message)).finally(() => setBusy("")); }}>
            <Cloud size={16} strokeWidth={2.2} />
            <span className="cloud-item__name">{c.name}</span>
            <span className="hint">{busy === c.id ? "Downloading…" : `saved ${new Date(c.updated).toLocaleDateString()}`}</span>
          </button>
        ))}
      </div>
    </>
  );
}
