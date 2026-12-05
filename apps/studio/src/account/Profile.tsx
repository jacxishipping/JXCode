import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronLeft, Cloud, LogOut, Trash2 } from "lucide-react";
import { Button } from "../ui/kit.tsx";
import { JXCodeMark } from "../ui/brand.tsx";
import { useStudio } from "../state.ts";
import { avatarOf, deleteJxcodeAccount, photoToText, refreshMe, saveProfile, signOutOfJxcode, useAccount, usernameFree, type CloudUser, type ProfileInput } from "./cloud.ts";

/**
 * v1.0i JXCode profiles. First sign-in: a welcome survey that can't be skipped (name, username, what describes you,
 * what you want to build, experience; photo, country + bio optional). After that, a profile page with the same
 * fields to edit, storage numbers and the account controls. Photos are stored as text (a small JPEG data URL).
 */

export const ROLES: { id: string; label: string }[] = [
  { id: "student", label: "Student" }, { id: "creator", label: "Creator" }, { id: "freelancer", label: "Freelancer" }, { id: "startup", label: "Startup" },
  { id: "business", label: "Business owner" }, { id: "agency", label: "Agency" }, { id: "developer", label: "Developer" }, { id: "other", label: "Something else" },
];
export const GOALS: { id: string; label: string }[] = [
  { id: "website", label: "Website" }, { id: "mobile-app", label: "Mobile app" }, { id: "store", label: "Online store" }, { id: "portfolio", label: "Portfolio" },
  { id: "blog", label: "Blog" }, { id: "landing-page", label: "Landing page" }, { id: "internal-tool", label: "Internal tool" }, { id: "community", label: "Community" },
];
export const EXPERIENCE: { id: string; label: string }[] = [{ id: "new", label: "New to this" }, { id: "some", label: "Built a few" }, { id: "pro", label: "Pro" }];

const COUNTRIES = (() => {
  const codes = "AE AR AT AU BD BE BR CA CH CL CN CO CZ DE DK EG ES FI FR GB GH GR HK ID IE IL IN IT JP KE KR LK MX MY NG NL NO NP NZ PE PH PK PL PT QA RO RU SA SE SG TH TR TW UA US VN ZA".split(" ");
  let dn: Intl.DisplayNames | null = null;
  try { dn = new Intl.DisplayNames(["en"], { type: "region" }); } catch { dn = null; }
  return codes.map((c) => ({ id: c, label: dn?.of(c) ?? c })).sort((a, b) => a.label.localeCompare(b.label));
})();
const label = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? id;
const suggest = (u: CloudUser) => (u.username || (u.name || u.email.split("@")[0] || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").slice(0, 20)) || "";
const initialOf = (u: CloudUser, name: string) => (name || u.email)[0]?.toUpperCase() ?? "?";

function blank(u: CloudUser): ProfileInput {
  const p = u.profile;
  return { name: u.name ?? "", username: suggest(u), photo: p?.photo ?? "", role: p?.role ?? "", goals: p?.goals ?? [], experience: p?.experience || "new", country: p?.country ?? "", bio: p?.bio ?? "" };
}

function Avatar({ src, letter, size }: { src: string; letter: string; size: number }) {
  return src ? <img className="pf-avatar" src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" style={{ width: size, height: size }} />
    : <span className="pf-avatar pf-avatar--letter" style={{ width: size, height: size, fontSize: size * 0.42 }}>{letter}</span>;
}

/** The fields, shared by the welcome survey and the profile page. */
function ProfileFields({ user, v, set, step }: { user: CloudUser; v: ProfileInput; set: (p: Partial<ProfileInput>) => void; step?: 1 | 2 | 3 }) {
  const file = useRef<HTMLInputElement>(null);
  const [uname, setUname] = useState<{ ok: boolean; message?: string } | null>(null);
  const [photoErr, setPhotoErr] = useState("");
  useEffect(() => {
    const u = v.username.trim();
    if (!u) { setUname(null); return; }
    const t = setTimeout(() => void usernameFree(u).then(setUname), 350);
    return () => clearTimeout(t);
  }, [v.username]);
  const show = (n: 1 | 2 | 3) => !step || step === n;
  const shown = v.photo || user.picture;
  return (
    <div className="pf-fields">
      {show(1) && (
        <>
          <div className="pf-photo">
            <Avatar src={shown} letter={initialOf(user, v.name)} size={96} />
            <div className="pf-photo__actions">
              <Button kind="tinted" size="sm" icon={<Camera size={14} />} onClick={() => file.current?.click()}>{v.photo ? "Change photo" : "Upload a photo"}</Button>
              {v.photo && <button type="button" className="acct__link" onClick={() => set({ photo: "" })}>{user.picture ? "Use my Google photo" : "Remove photo"}</button>}
              {photoErr && <span className="int-err">{photoErr}</span>}
            </div>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Profile photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setPhotoErr(""); void photoToText(f).then((photo) => set({ photo }), (er: Error) => setPhotoErr(er.message)); } }} />
          </div>
          <label className="pf-field"><span>Full name</span><input className="input" aria-label="Full name" value={v.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="pf-field"><span>Username</span>
            <span className="pf-at"><b>@</b><input className="input" aria-label="Username" value={v.username} maxLength={24} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "") })} /></span>
            {uname && <em className={uname.ok ? "pf-ok" : "int-err"} data-username-state={uname.ok ? "ok" : "bad"}>{uname.ok ? "Available" : uname.message}</em>}
          </label>
        </>
      )}
      {show(2) && (
        <>
          <div className="pf-field"><span>What describes you?</span>
            <div className="pf-chips" role="radiogroup" aria-label="What describes you">
              {ROLES.map((r) => <button key={r.id} type="button" role="radio" aria-checked={v.role === r.id} className={`cat-chip${v.role === r.id ? " is-on" : ""}`} onClick={() => set({ role: r.id })}>{r.label}</button>)}
            </div>
          </div>
          <div className="pf-field"><span>What do you want to build? <i>Pick any</i></span>
            <div className="pf-chips" aria-label="What you want to build">
              {GOALS.map((g) => { const on = v.goals.includes(g.id); return <button key={g.id} type="button" aria-pressed={on} className={`cat-chip${on ? " is-on" : ""}`} onClick={() => set({ goals: on ? v.goals.filter((x) => x !== g.id) : [...v.goals, g.id] })}>{g.label}</button>; })}
            </div>
          </div>
          <div className="pf-field"><span>How much have you built before?</span>
            <div className="pf-chips" role="radiogroup" aria-label="Experience">
              {EXPERIENCE.map((x) => <button key={x.id} type="button" role="radio" aria-checked={v.experience === x.id} className={`cat-chip${v.experience === x.id ? " is-on" : ""}`} onClick={() => set({ experience: x.id })}>{x.label}</button>)}
            </div>
          </div>
        </>
      )}
      {show(3) && (
        <>
          <label className="pf-field"><span>Country <i>Optional</i></span>
            <select className="input" aria-label="Country" value={v.country} onChange={(e) => set({ country: e.target.value })}>
              <option value="">Choose…</option>
              {COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="pf-field"><span>About you <i>Optional</i></span>
            <textarea className="input" aria-label="About you" rows={3} maxLength={280} placeholder="A line or two about you or what you're making" value={v.bio} onChange={(e) => set({ bio: e.target.value })} />
            <em className="hint">{v.bio.length}/280</em>
          </label>
        </>
      )}
    </div>
  );
}

const stepOk = (v: ProfileInput, n: number) => (n === 1 ? v.name.trim().length >= 2 && /^[a-z0-9][a-z0-9_.]{1,22}[a-z0-9]$/.test(v.username) : n === 2 ? !!v.role && v.goals.length > 0 : true);

/** First sign-in: three short steps, no way around them (signing out is the only other door). */
export function Onboarding() {
  const user = useAccount((s) => s.user);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [v, setV] = useState<ProfileInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (user && !v) setV(blank(user)); }, [user, v]);
  useEffect(() => {
    // Unskippable: Escape and clicks outside do nothing.
    const stop = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener("keydown", stop, true);
    return () => window.removeEventListener("keydown", stop, true);
  }, []);
  if (!user || !v) return null;
  const set = (p: Partial<ProfileInput>) => setV({ ...v, ...p });
  const finish = async () => {
    setBusy(true); setErr("");
    try {
      const free = await usernameFree(v.username);
      if (!free.ok) { setStep(1); throw new Error(free.message ?? "Pick another username"); }
      await saveProfile(v);
      useStudio.getState().flash("Your JXCode profile is ready");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const titles = { 1: ["Your JXCode profile", "A few details to set up your workspace"], 2: ["What will you build?", "Choose what you want to work on"], 3: ["Make it yours", "These details are optional"] } as const;
  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label="Set up your JXCode profile" data-onboarding={step}>
      <div className="onboard__card glass">
        <div className="onboard__head"><JXCodeMark size={34} /><span className="onboard__dots">{[1, 2, 3].map((n) => <i key={n} className={n <= step ? "is-on" : ""} />)}</span></div>
        <h2>{titles[step][0]}</h2>
        <p className="hint">{titles[step][1]}</p>
        <ProfileFields user={user} v={v} set={set} step={step} />
        {err && <p className="int-err" role="alert">{err}</p>}
        <div className="onboard__nav">
          {step > 1 ? <Button kind="gray" onClick={() => setStep((step - 1) as 1 | 2)}>Back</Button> : <button type="button" className="acct__link" onClick={() => void signOutOfJxcode()}>Sign out</button>}
          {step < 3
            ? <Button kind="filled" disabled={!stepOk(v, step)} onClick={() => setStep((step + 1) as 2 | 3)}>Continue</Button>
            : <Button kind="filled" disabled={busy} onClick={() => void finish()}>{busy ? "Saving…" : "Start building"}</Button>}
        </div>
      </div>
    </div>
  );
}

const fmtBytes = (n: number) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(2)} GB`);

/** The profile page (Home → your photo → Your profile). */
export function ProfilePage() {
  const user = useAccount((s) => s.user);
  const usage = useAccount((s) => s.usage);
  const [edit, setEdit] = useState<ProfileInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [del, setDel] = useState("");
  useEffect(() => { void refreshMe(); }, []);
  const joined = useMemo(() => (user?.created ? new Date(user.created).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : ""), [user?.created]);
  // Signed out / deleted while this page animates away.
  if (!user) return null;
  const p = user.profile;
  const back = () => useAccount.setState({ view: "" });
  const save = async () => {
    if (!edit) return;
    setBusy(true); setErr("");
    try { await saveProfile(edit); setEdit(null); useStudio.getState().flash("Profile saved"); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="pf-page" data-profile-page>
      <header className="home__bar">
        <button type="button" className="back" onClick={back}><ChevronLeft size={22} strokeWidth={2.6} /><span>Projects</span></button>
      </header>
      <main className="pf-main">
        <section className="pf-hero">
          <Avatar src={avatarOf(user)} letter={initialOf(user, user.name)} size={112} />
          <div>
            <h1 className="large-title">{user.name || user.email}</h1>
            {user.username && <p className="pf-handle">@{user.username}</p>}
            <p className="pf-meta">{[p?.role && label(ROLES, p.role), p?.country && label(COUNTRIES, p.country), joined && `Joined ${joined}`].filter(Boolean).join(" · ")}</p>
            {p?.bio && <p className="pf-bio">{p.bio}</p>}
            {!!p?.goals?.length && <div className="pf-tags">{p.goals.map((g) => <span key={g} className="pill pill--blue">{label(GOALS, g)}</span>)}</div>}
          </div>
        </section>

        {edit ? (
          <section className="pf-card">
            <h2 className="section-title">Edit profile</h2>
            <ProfileFields user={user} v={edit} set={(x) => setEdit({ ...edit, ...x })} />
            {err && <p className="int-err" role="alert">{err}</p>}
            <div className="onboard__nav">
              <Button kind="gray" onClick={() => { setEdit(null); setErr(""); }}>Cancel</Button>
              <Button kind="filled" disabled={busy || !stepOk(edit, 1) || !stepOk(edit, 2)} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button>
            </div>
          </section>
        ) : <Button kind="tinted" onClick={() => setEdit(blank(user))}>Edit profile</Button>}

        <section className="pf-card">
          <h2 className="section-title"><Cloud size={16} /> JXCode Cloud</h2>
          <p>{usage ? `${usage.projects} project${usage.projects === 1 ? "" : "s"} · ${fmtBytes(usage.bytes)} of ${fmtBytes(usage.limit)} used` : "Loading…"}</p>
          <p className="hint">Signed in as {user.email}</p>
        </section>

        <section className="pf-card">
          <h2 className="section-title">Account</h2>
          <div className="pf-row">
            <Button kind="gray" size="sm" icon={<LogOut size={13} />} onClick={() => void signOutOfJxcode()}>Sign out</Button>
            <Button kind="gray" size="sm" onClick={() => void signOutOfJxcode(true)}>Sign out on every device</Button>
          </div>
          <details className="acct__danger">
            <summary>Delete my JXCode account</summary>
            <p className="hint">Permanently deletes your profile, projects on this device and in JXCode Cloud, branches, versions, files, published sites, databases, analytics, connected services, notifications, plugins, and agent chats.</p>
            <input className="input" aria-label="Type your email to confirm" placeholder={user.email} value={del} onChange={(e) => setDel(e.target.value)} />
            <Button kind="danger" size="sm" icon={<Trash2 size={13} />} disabled={del !== user.email} onClick={() => void deleteJxcodeAccount(del).then(() => { useAccount.setState({ view: "" }); useStudio.getState().flash("Your JXCode account is deleted"); }, (e: Error) => useStudio.getState().flash(e.message))}>Delete account</Button>
          </details>
        </section>
      </main>
    </div>
  );
}
