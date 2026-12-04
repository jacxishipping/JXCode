import { ComingSoon, useProviderInfo } from "../ui/ComingSoon.tsx";
import { useState } from "react";
import { ChevronLeft, Crown, KeyRound, Lock, Plus, ShieldCheck, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import {
  AUTH_BACKENDS, AUTH_PROVIDERS, FALLBACKS, accessLabel, addAuthPages, addRole, addTestUser, authConnected, backendInfo, brokerRoute, brokered, oneClickConn, providerBlocked, removeRole, removeTestUser,
  renameRole, routeWith, setAuthConfigValue, setAuthEnabled, setFallback, setPageAccess, toggleProvider, updateAuth, updateTestUser,
  type AuthBackend, type Page, type Project,
} from "../../../../packages/core/src/index.ts";
import { ProviderIcon } from "../../../../packages/compiler-react/runtime/auth.tsx";
import { initialsOf } from "../../../../packages/compiler-react/runtime/auth-core.ts";
import { Button, Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { BackendPicker, OneClickRow } from "./OneClickRow.tsx";
import { setupWrenSignin } from "../integrations/backends.ts";
import { OwnGoogleRow } from "./OwnGoogle.tsx";

/** Users workspace: sign-in methods (OAuth first), roles, members-only pages, backend + test accounts. */
export function UsersPage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  const { commit, setWorkspace, flash } = useStudio.getState();
  const a = project.auth;
  const on = !!a?.enabled;
  const turnOn = () => {
    let added: string[] = [];
    commit((p) => { if (routeWith(p, "block.signIn")) return setAuthEnabled(p, true); const r = addAuthPages(p); added = r.added; return r.project; });
    flash(added.length ? `Sign-in is on · added ${added.join(", ")}` : "Sign-in is on");
  };
  const gated = project.pages.filter((p) => p.access).length;
  return (
    <div className="wscroll">
      {compact && <div className="wpage__nav"><button type="button" className="back" onClick={() => setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>}
      <div className="detail users">
        <header className="detail__head">
          <span className="tile tile--lg" style={{ background: "#30D158" }}><UsersRound size={22} strokeWidth={2.2} color="#fff" /></span>
          <div className="detail__titles">
            <h2 className="detail__title">Users &amp; sign-in</h2>
            <span className="detail__sub">{on && a ? `${a.providers.length} sign-in option${a.providers.length === 1 ? "" : "s"} · ${a.roles.length} roles · ${gated} members-only page${gated === 1 ? "" : "s"}` : "Accounts, roles and members-only pages"}</span>
          </div>
          <div className="detail__actions"><span className="users__switch">{on ? "On" : "Off"}<Switch label="Sign-in" checked={on} onChange={(v) => (v ? turnOn() : (commit((p) => setAuthEnabled(p, false)), flash("Sign-in is off")))} /></span></div>
        </header>
        {!on || !a ? (
          <div className="wpage__empty wpage__empty--inline">
            <ShieldCheck size={34} strokeWidth={1.8} />
            <h3>Let people sign in</h3>
            <p>Continue with Google, Apple, GitHub or Microsoft first, with magic links, codes or passwords as fallbacks. Add roles, make pages members-only and preview as any test account.</p>
            <div style={{ height: 6 }} />
            <Button kind="filled" icon={<KeyRound size={15} strokeWidth={2.6} />} onClick={turnOn}>Turn on sign-in</Button>
          </div>
        ) : <Setup project={project} />}
      </div>
    </div>
  );
}

function Setup({ project }: { project: Project }) {
  const a = project.auth!;
  const { commit, flash } = useStudio.getState();
  const c = (fn: (p: Project) => Project, coalesce?: string) => commit(fn, coalesce ? { coalesce } : undefined);
  const be = backendInfo(a.backend);
  const conn = authConnected(project);
  const [role, setRole] = useState("");
  const missingPages = !routeWith(project, "block.signIn") || !routeWith(project, "block.account") || !routeWith(project, "block.resetPassword");
  const routes = project.pages.filter((p) => !p.collection).map((p) => ({ value: p.route, label: `${p.name} (${p.route})` }));
  const open = routes.filter((r) => !project.pages.find((p) => p.route === r.value)?.access);
  const via = brokered(project);
  const pinfo = useProviderInfo();
  const providerLabel = (id: string) => AUTH_PROVIDERS.find((x) => x.id === id)?.label ?? id;
  /** Switching a button on: if Wren can sign it in for this backend, tell the backend to accept it. */
  const toggle = (id: (typeof AUTH_PROVIDERS)[number]["id"], v: boolean) => {
    c((p) => toggleProvider(p, id, v));
    const conn = oneClickConn(project, a.backend);
    if (v && conn?.config.projectRef && brokerRoute(a.backend, id)) {
      const next = useStudio.getState().project!;
      void setupWrenSignin(next, conn, (fn) => commit(fn)).then((d) => { if (d.length) flash(d.join(", ")); }, () => undefined);
    }
  };
  return (
    <>
      <Group title="Sign in with" footer={via.length ? `${via.map((id) => providerLabel(id)).join(", ")} sign in through JXCode. Enable other providers in ${be.console}.` : `People use an account they already have. Enable the same providers in ${be.console}.`}>
        <div className="prov-grid">
          {AUTH_PROVIDERS.map((pv) => {
            const isOn = a.providers.includes(pv.id);
            const blocked = providerBlocked(a.backend, pv.id);
            const wren = via.includes(pv.id);
            return (
              <label key={pv.id} className={`prov${isOn ? " is-on" : ""}${blocked ? " is-blocked" : ""}`} title={blocked ?? undefined} data-provider={pv.id}>
                <span className="prov__icon"><ProviderIcon id={pv.id} size={20} /></span>
                <span className="prov__name">{pv.label}
                  {wren && (pinfo && !pinfo.has(pv.id) ? <ComingSoon title={`${pv.label} sign-in is not configured on JXCode`} /> : <em className="pill pill--gray" title="Signs in through JXCode">Via JXCode</em>)}
                  {blocked && <em className="pill pill--gray">Not on Firebase</em>}
                  {!blocked && !wren && a.backend === "firebase" && pv.firebase === "oidc" && <em className="pill pill--orange" title="Firebase needs a custom OIDC provider for this one">OIDC</em>}
                </span>
                <Switch label={`Sign in with ${pv.label}`} checked={isOn} disabled={!!blocked} onChange={(v) => toggle(pv.id, v)} />
              </label>
            );
          })}
        </div>
        {a.backend === "firebase" && a.providers.length === 0 && <p className="hint">Microsoft isn't available with Firebase.</p>}
      </Group>

      <OwnGoogleRow project={project} />

      <Group title="Fallbacks" footer="Only for people who can't use one of the accounts above.">
        {FALLBACKS.map((f) => (
          <Row key={f.id} label={<span className="users__lbl"><strong>{f.label}</strong><span>{f.description}</span></span>}>
            {be.supports[f.id] ? <Switch label={f.label} checked={a.fallback[f.id]} onChange={(v) => c((p) => setFallback(p, f.id, v))} /> : <em className="pill pill--gray">Not on {be.label}</em>}
          </Row>
        ))}
        <Row label={<span className="users__lbl"><strong>New accounts</strong><span>Let anyone sign up (off = invite only)</span></span>}>
          <Switch label="Allow sign-ups" checked={a.allowSignUp} onChange={(v) => c((p) => updateAuth(p, { allowSignUp: v }))} />
        </Row>
      </Group>

      <Group title="Roles" footer="New members get the default role. Give people other roles in your backend (README explains how).">
        {a.roles.map((r) => <RoleRow key={r} project={project} role={r} />)}
        <div className="add-row">
          <TextInput ariaLabel="New role name" value={role} onChange={setRole} placeholder="New role, e.g. Editor" />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!role.trim()} onClick={() => { c((p) => addRole(p, role).project); setRole(""); }}>Add</Button>
        </div>
      </Group>

      <Group title="Who can open each page" footer="Members-only pages send signed-out visitors to sign in, then back. Other roles see “Members only”.">
        {project.pages.map((pg) => <AccessRow key={pg.id} project={project} page={pg} />)}
        {missingPages && <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => { let added: string[] = []; commit((p) => { const r = addAuthPages(p); added = r.added; return r.project; }); flash(added.length ? `Added ${added.join(", ")}` : "Pages are already there"); }}>Add sign-in pages</Button></div>}
      </Group>

      <Group title="Where people go">
        <Row label="Sign-in page"><Select ariaLabel="Sign-in page" value={a.signInRoute} onChange={(v) => c((p) => updateAuth(p, { signInRoute: v }))} options={withMissing(open, a.signInRoute)} /></Row>
        <Row label="After signing in"><Select ariaLabel="After sign-in page" value={a.afterSignIn} onChange={(v) => c((p) => updateAuth(p, { afterSignIn: v }))} options={withMissing(routes, a.afterSignIn)} /></Row>
        <Row label="After signing out"><Select ariaLabel="After sign-out page" value={a.afterSignOut} onChange={(v) => c((p) => updateAuth(p, { afterSignOut: v }))} options={withMissing(open, a.afterSignOut)} /></Row>
        <Row label="Reset password page"><Select ariaLabel="Reset password page" value={a.resetRoute} onChange={(v) => c((p) => updateAuth(p, { resetRoute: v }))} options={[{ value: "", label: "None" }, ...withMissing(open, a.resetRoute).filter((o) => o.value)]} /></Row>
      </Group>

      <Group title="Backend" footer={conn.connected ? `Connected: published apps sign in with ${be.label} for real.` : `Not connected yet (${conn.missing.join(", ")}). Preview and exported apps use demo sign-in until you fill these in.`}>
        <div className="pad"><Segmented<AuthBackend> id="auth-backend" value={a.backend} onChange={(v) => c((p) => updateAuth(p, { backend: v }))} options={AUTH_BACKENDS.map((b) => ({ value: b.id, label: b.label }))} /></div>
        <OneClickRow project={project} service={a.backend} hint={a.backend === "supabase" ? "Sign in to Supabase and pick a project. JXCode fills in its settings." : "Sign in with Google and pick a Firebase project. JXCode fills in its settings."}>
          <BackendPicker project={project} service={a.backend} />
        </OneClickRow>
        <details className="users__manual">
          <summary className="hint">Filled in for you · show settings</summary>
          {be.fields.map((f) => (
            <Row key={f.key} label={f.label} stack>
              <TextInput ariaLabel={f.label} mono value={a.config[f.key] ?? ""} placeholder={f.placeholder} onChange={(v) => c((p) => setAuthConfigValue(p, f.key, v), `authcfg:${f.key}`)} />
            </Row>
          ))}
        </details>
        <p className="hint users__hint">Public client settings only, they're safe in the browser. Secrets stay in your {be.label} project.</p>
      </Group>

      <Group title="Test accounts" footer="Preview as any of these from the canvas (Viewing as). Exported demo apps start with them too.">
        {a.testUsers.map((u) => (
          <div key={u.id} className="tuser">
            <span className="tuser__av" aria-hidden>{initialsOf(u.name)}</span>
            <input className="tuser__in" aria-label="Test account name" value={u.name} onChange={(e) => c((p) => updateTestUser(p, u.id, { name: e.target.value }), `tu:${u.id}:n`)} />
            <input className="tuser__in tuser__in--mail" aria-label="Test account email" value={u.email} onChange={(e) => c((p) => updateTestUser(p, u.id, { email: e.target.value }), `tu:${u.id}:e`)} />
            <Select ariaLabel="Test account role" value={u.role} onChange={(v) => c((p) => updateTestUser(p, u.id, { role: v }))} options={withMissing(a.roles.map((r) => ({ value: r, label: r })), u.role)} />
            <button type="button" className="tuser__x" aria-label={`Remove ${u.name}`} onClick={() => c((p) => removeTestUser(p, u.id))}><X size={14} strokeWidth={2.6} /></button>
          </div>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" icon={<UserPlus size={14} strokeWidth={2.6} />} onClick={() => c((p) => addTestUser(p).project)}>Add test account</Button></div>
      </Group>
    </>
  );
}

const withMissing = (opts: { value: string; label: string }[], cur: string) => (cur && !opts.some((o) => o.value === cur) ? [{ value: cur, label: `${cur} (missing)` }, ...opts] : opts);

function RoleRow({ project, role }: { project: Project; role: string }) {
  const a = project.auth!;
  const { commit } = useStudio.getState();
  const [name, setName] = useState(role);
  const save = () => { if (name.trim() && name !== role) commit((p) => renameRole(p, role, name)); else setName(role); };
  const isDefault = a.defaultRole === role;
  const pages = project.pages.filter((p) => p.access?.roles?.includes(role)).length;
  const people = a.testUsers.filter((u) => u.role === role).length;
  return (
    <div className="role-row">
      <span className="role-row__icon">{isDefault ? <Crown size={14} strokeWidth={2.4} /> : <ShieldCheck size={14} strokeWidth={2.4} />}</span>
      <input className="role-row__name" aria-label={`Role ${role}`} value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      <span className="role-row__meta">{pages ? `${pages} page${pages === 1 ? "" : "s"}` : ""}{pages && people ? " · " : ""}{people ? `${people} tester${people === 1 ? "" : "s"}` : ""}</span>
      {isDefault ? <em className="pill pill--blue">Default</em> : <button type="button" className="link-btn" onClick={() => commit((p) => updateAuth(p, { defaultRole: role }))}>Make default</button>}
      <button type="button" className="role-row__x" aria-label={`Remove role ${role}`} disabled={a.roles.length <= 1} onClick={() => commit((p) => removeRole(p, role))}><Trash2 size={14} strokeWidth={2.4} /></button>
    </div>
  );
}

function AccessRow({ project, page }: { project: Project; page: Page }) {
  const a = project.auth!;
  const { commit } = useStudio.getState();
  const set = (access: Page["access"]) => commit((p) => setPageAccess(p, page.id, access));
  const roles = page.access?.roles ?? [];
  const isSignIn = page.route === a.signInRoute;
  const toggle = (r: string) => { const next = roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r]; set({ roles: next }); };
  return (
    <div className="access-row">
      <span className="access-row__name">{page.access && <Lock size={12} strokeWidth={2.6} />}{page.name}<em className="mono">{page.route}</em></span>
      {isSignIn ? <span className="access-row__note">Sign-in page · everyone</span> : (
        <div className="chips" role="group" aria-label={`Who can open ${page.name}`}>
          <button type="button" className={`chip${!page.access ? " is-on" : ""}`} onClick={() => set(undefined)}>Everyone</button>
          <button type="button" className={`chip${page.access && !roles.length ? " is-on" : ""}`} onClick={() => set({ roles: [] })}>Members</button>
          {a.roles.map((r) => <button key={r} type="button" className={`chip${roles.includes(r) ? " is-on" : ""}`} onClick={() => toggle(r)}>{r}</button>)}
        </div>
      )}
      <span className="sr-only">{accessLabel(page)}</span>
    </div>
  );
}
