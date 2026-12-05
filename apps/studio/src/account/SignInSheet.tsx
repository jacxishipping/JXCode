import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Copy, KeyRound, Mail, Ticket, UserPlus } from "lucide-react";
import { Button, Modal } from "../ui/kit.tsx";
import { accessConfig, changePassword, checkInvite, closeSignIn, emailStep, myInvites, signInWithGoogle, signInWithProvider, useSignIn, type AccessConfig, type MyInvites } from "./cloud.ts";

/**
 * v2.8a: JXCode's sign-in sheet. Email + password (qq.com / gmail.com), a 6-digit code by email to make the account
 * or reset the password, invite codes while JXCode is invite-only. Google stays for admins (or everyone, if the admin
 * page says so).
 */
type Step = "signin" | "signup" | "code" | "forgot" | "reset";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="auth__field"><span>{label}</span>{children}</label>;
}

export function SignInSheet() {
  const { open, mode, invite: urlInvite } = useSignIn();
  const [step, setStep] = useState<Step>("signin");
  const [cfg, setCfg] = useState<AccessConfig | null>(null);
  const [cfgErr, setCfgErr] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [invite, setInvite] = useState("");
  const [inviteOk, setInviteOk] = useState<boolean | null>(null);
  const [inviteMsg, setInviteMsg] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep(mode); setErr(""); setNote(""); setCode("");
    if (urlInvite) setInvite(urlInvite);
    setCfgErr("");
    void accessConfig().then(setCfg).catch((e: Error) => setCfgErr(e.message));
  }, [open, mode, urlInvite]);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => {
    if (step !== "signup" || !cfg?.inviteOnly) return;
    const c = invite.trim();
    if (c.length < 6) { setInviteOk(null); setInviteMsg(""); return; }
    const t = setTimeout(() => { void checkInvite(c).then((r) => { setInviteOk(r.ok); setInviteMsg(r.ok ? "" : r.message ?? "That invite doesn't work"); }); }, 350);
    return () => clearTimeout(t);
  }, [invite, step, cfg?.inviteOnly]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); setNote(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === "signin") return void run(() => emailStep("signin", { email, password }));
    if (step === "signup") return void run(async () => { await emailStep("signup", { email, password, name, invite }); setStep("code"); setWait(60); setNote(`We emailed a 6-digit code to ${email.trim()}. Check spam too. 验证码已发送，请查收（含垃圾邮件）。`); });
    if (step === "code") return void run(() => emailStep("verify", { email, code }));
    if (step === "forgot") return void run(async () => { await emailStep("forgot", { email }); setStep("reset"); setWait(60); setPassword(""); setNote(`If ${email.trim()} has a JXCode account, a reset code is on its way.`); });
    if (step === "reset") return void run(() => emailStep("reset", { email, code, password }));
  };
  const resend = () => void run(async () => { await emailStep(step === "code" ? "signup" : "forgot", step === "code" ? { email, password, name, invite } : { email }); setWait(60); setNote("Sent a new code."); });
  const domains = cfg?.domains.map((d) => `@${d}`).join(" or ") ?? "@qq.com or @gmail.com";
  const title = step === "signin" ? "Sign in to JXCode" : step === "signup" ? "Create your JXCode account" : step === "code" ? "Check your email" : step === "forgot" ? "Reset your password" : "Pick a new password";
  const google = cfg && (cfg.google === "everyone"
    ? <Button kind="gray" wide onClick={() => void signInWithGoogle().catch((e: Error) => setErr(e.message))}>Continue with Google</Button>
    : <button type="button" className="auth__link auth__admin" data-google-admin onClick={() => void signInWithGoogle().catch((e: Error) => setErr(e.message))}>Admin? Sign in with Google</button>);

  const linuxdo = cfg?.linuxdo && (
    <button type="button" className="auth__ld" data-linuxdo-signin onClick={() => {
      setErr("");
      void signInWithProvider("linuxdo", invite.trim()).catch((e: Error & { code?: string }) => {
        if (e.code === "invite_needed" || e.code === "invite_bad" || e.code === "invite_used" || e.code === "invite_expired") { setStep("signup"); setErr(`${e.message} Then tap Sign in with LINUX DO again.`); }
        else setErr(e.message);
      });
    }}><img src="https://linux.do/logo-128.svg" alt="" width="20" height="20" onError={(ev) => { (ev.target as HTMLImageElement).style.display = "none"; }} /><span>Sign in with LINUX DO</span></button>
  );
  return (
    <Modal open={open} onClose={closeSignIn} title={title}>
      <form className="auth" data-auth={step} onSubmit={submit} noValidate>
        {step === "signin" && cfg?.inviteOnly && <p className="auth__lead">JXCode is currently invite-only</p>}
        {step === "signup" && <p className="auth__lead">Use a {domains} address. 请使用 QQ 邮箱或 Gmail 注册。</p>}
        {cfgErr && <p className="auth__err" role="alert">{cfgErr}</p>}
        {step === "signup" && cfg?.full && <p className="auth__warn">JXCode has reached its account limit. Please try again later.</p>}
        {step === "signup" && cfg && !cfg.mail && <p className="auth__warn">Email codes aren't switched on on this server yet.</p>}
        {(step === "signin" || step === "signup" || step === "forgot") && (
          <>
            {step === "signup" && cfg?.inviteOnly && (
              <Field label="Invite code · 邀请码">
                <span className="auth__invite"><Ticket size={15} strokeWidth={2.4} /><input aria-label="Invite code" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="JXCD-XXXX-XXXX" autoComplete="off" spellCheck={false} />{inviteOk === true && <span className="auth__ok">✓</span>}</span>
                {inviteMsg && <small className="auth__err">{inviteMsg}</small>}
              </Field>
            )}
            {step === "signup" && <Field label="Name"><input className="input" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="What should we call you?" /></Field>}
            <Field label="Email · 邮箱"><input className="input" aria-label="Email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete={step === "signup" ? "email" : "username"} placeholder={step === "signup" ? `you${cfg?.domains[0] ? `@${cfg.domains[0]}` : "@qq.com"}` : "you@qq.com"} /></Field>
            {step !== "forgot" && <Field label="Password · 密码"><input className="input" aria-label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={step === "signup" ? "new-password" : "current-password"} placeholder={step === "signup" ? "At least 8 characters" : ""} /></Field>}
          </>
        )}
        {(step === "code" || step === "reset") && (
          <>
            <Field label="6-digit code · 验证码"><input className="input auth__code" aria-label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" /></Field>
            {step === "reset" && <Field label="New password · 新密码"><input className="input" aria-label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" /></Field>}
          </>
        )}
        {note && <p className="auth__note">{note}</p>}
        {err && <p className="auth__err" role="alert">{err}</p>}
        <button type="submit" className="btn-ui btn-ui--filled btn-ui--md btn-ui--wide auth__go" disabled={busy || (step === "signup" && (!!cfg?.full || (cfg?.inviteOnly && inviteOk === false))) || ((step === "code" || step === "reset") && code.length !== 6)}>
          {step === "signup" ? <UserPlus size={15} strokeWidth={2.5} /> : step === "signin" ? <KeyRound size={15} strokeWidth={2.5} /> : <Mail size={15} strokeWidth={2.5} />}
          <span>{busy ? "One moment…" : step === "signin" ? "Sign in" : step === "signup" ? "Email me a code" : step === "code" ? "Create account" : step === "forgot" ? "Email me a reset code" : "Save password and sign in"}</span>
        </button>
        <div className="auth__links">
          {step === "signin" && <><button type="button" className="auth__link" onClick={() => { setStep("signup"); setErr(""); }}>New here? Create an account</button><button type="button" className="auth__link" onClick={() => { setStep("forgot"); setErr(""); }}>Forgot password?</button></>}
          {step === "signup" && <button type="button" className="auth__link" onClick={() => { setStep("signin"); setErr(""); }}>Have an account? Sign in</button>}
          {(step === "code" || step === "reset") && <button type="button" className="auth__link" disabled={wait > 0 || busy} onClick={resend}>{wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}</button>}
          {(step === "forgot" || step === "reset" || step === "code") && <button type="button" className="auth__link" onClick={() => { setStep("signin"); setErr(""); setNote(""); }}>Back to sign in</button>}
        </div>
        {(step === "signin" || step === "signup") && linuxdo && <div className="auth__or"><span>or</span></div>}
        {(step === "signin" || step === "signup") && linuxdo}
        {step === "signup" && cfg?.linuxdo && cfg.inviteOnly && !cfg.linuxdoNoInvite && <p className="auth__hint">New with LINUX DO? Paste your invite code above first. 新用户请先填写邀请码。</p>}
        {(step === "signin" || step === "signup") && google}
      </form>
    </Modal>
  );
}

/** Account menu → Invite friends: the signed-in person's own invite links. */
export function InvitesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data, setData] = useState<MyInvites | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  useEffect(() => { if (open) { setErr(""); void myInvites().then(setData).catch((e: Error) => setErr(e.message)); } }, [open]);
  const copy = (t: string) => { void navigator.clipboard?.writeText(t); setCopied(t); setTimeout(() => setCopied(""), 1400); };
  const left = data?.invites.filter((i) => !i.used) ?? [];
  return (
    <Modal open={open} onClose={onClose} title="Invite friends">
      <div className="auth" data-invites>
        {err && <p className="auth__err">{err}</p>}
        {data && !data.invites.length && <p className="auth__lead">You don't have invite links to pass on yet.</p>}
        {data && !!data.invites.length && <p className="auth__lead">{left.length ? `You can bring in ${left.length} more ${left.length === 1 ? "person" : "people"}. Each link works once.` : "Your invite links have all been used. Thanks for spreading the word!"} 每个邀请链接只能使用一次。</p>}
        {data?.invites.map((i) => (
          <div key={i.code} className={`invite-row${i.used ? " is-used" : ""}`}>
            <code>{i.code}</code>
            {i.used ? <span className="hint">used</span> : <Button kind="tinted" size="sm" icon={<Copy size={13} />} onClick={() => copy(i.link)}>{copied === i.link ? "Copied" : "Copy link"}</Button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** Account menu → Change password (email accounts). */
export function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cur, setCur] = useState(""), [next, setNext] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [ok, setOk] = useState(false);
  useEffect(() => { if (open) { setCur(""); setNext(""); setErr(""); setOk(false); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Change password">
      <form className="auth" onSubmit={(e) => { e.preventDefault(); setBusy(true); setErr(""); void changePassword(cur, next).then(() => setOk(true)).catch((x: Error) => setErr(x.message)).finally(() => setBusy(false)); }}>
        <Field label="Current password"><input className="input" aria-label="Current password" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password"><input className="input" aria-label="New password" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" /></Field>
        {err && <p className="auth__err" role="alert">{err}</p>}
        {ok && <p className="auth__note">Password changed.</p>}
        <button type="submit" className="btn-ui btn-ui--filled btn-ui--md btn-ui--wide auth__go" disabled={busy || !cur || !next}><span>{busy ? "One moment…" : "Change password"}</span></button>
      </form>
    </Modal>
  );
}
