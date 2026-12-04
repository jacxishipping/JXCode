import { ComingSoon, useServiceStatus } from "../ui/ComingSoon.tsx";
import { Lock, LockOpen, Smartphone, Download, Check, TriangleAlert, Mail } from "lucide-react";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { useState } from "react";
import { EMAIL_PROVIDERS, LANGUAGES, addConnection, mailConnection, convertLanguage, flagCustomCode, FATE_LABEL, KIND_LABEL, type CustomFlag, emailForms, emailProvider, mobileGate, updateEmail, type EmailProviderId, type LanguageId, type ConversionReport } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, TextInput } from "../ui/kit.tsx";
import { useStudio, type Appearance } from "../state.ts";
import { useVault } from "../integrations/vault.ts";
import { startOneClick, useSignIn } from "../integrations/signin.ts";
import { CodeSettings, SeoSettings, VersionSettings } from "./SiteSettings.tsx";
import { EXPORTABLE, canExport, exportProject, frameworkOf } from "../export.ts";
import { LanguagesSettings } from "./V08bLanguages.tsx";
import { AppNavSettings, OfflineSettings, PermissionSettings } from "./V11jNav.tsx";
import { PushSettings } from "./PushSettings.tsx";
import { AppIdentitySettings } from "./AppIdentity.tsx";
import { GitSettings } from "./GitSettings.tsx";

export function Settings() {
  const tab = useStudio((s) => s.settingsTab);
  const setTab = useStudio((s) => s.setSettingsTab);
  return (
    <div className="settings">
      <div className="settings__tabs">
        <Segmented<typeof tab> id="settings-tab" size="sm" value={tab} onChange={setTab} options={[{ value: "general", label: "General" }, { value: "languages", label: "Languages" }, { value: "seo", label: "SEO" }, { value: "code", label: "Code" }, { value: "git", label: "Git" }, { value: "versions", label: "Versions" }]} />
      </div>
      {tab === "general" && <GeneralSettings />}
      {tab === "seo" && <SeoSettings />}
      {tab === "code" && <CodeSettings />}
      {tab === "versions" && <VersionSettings />}
      {tab === "git" && <GitSettings />}
      {tab === "languages" && <LanguagesSettings />}
    </div>
  );
}

function GeneralSettings() {
  const project = useStudio((s) => s.project)!;
  const appearance = useStudio((s) => s.appearance);
  const { updateProject, commit, flash, setAppearance } = useStudio.getState();
  const [report, setReport] = useState<(ConversionReport & { flags: CustomFlag[] }) | null>(null);
  const gate = mobileGate(project);
  const lang = LANGUAGES[project.targets.language];

  const switchTo = (to: LanguageId) => {
    if (to === project.targets.language) return;
    const { project: next, report } = convertLanguage(project, to);
    commit(() => next);
    // v1.1v: every piece of custom code, with what the new language does with it.
    setReport({ ...report, flags: flagCustomCode(next, to) });
    flash(`Switched to ${LANGUAGES[to].label}`);
  };

  return (
    <div className="settings__general">
      <Group title="Project">
        <Row label="Name" stack><TextInput ariaLabel="Project name" value={project.name} onChange={(v) => updateProject({ name: v })} /></Row>
      </Group>

      <Group title="Mobile app" footer={gate.allowed ? "Native components, not a wrapped website." : undefined}>
        <div className={`gate${gate.allowed ? " is-open" : ""}`}>
          <span className="gate__icon">{gate.allowed ? <LockOpen size={20} strokeWidth={2.4} /> : <Lock size={20} strokeWidth={2.4} />}</span>
          <div className="gate__text">
            <strong>{gate.allowed ? `Unlocked: ${gate.platforms.map((p) => (p === "ios" ? "iOS" : "Android")).join(" + ")}` : "Mobile is locked"}</strong>
            <span>{gate.allowed ? `${lang.label} builds native apps.` : gate.reason}</span>
          </div>
        </div>
        {!gate.allowed && <div className="pad"><Button kind="filled" wide icon={<Smartphone size={16} strokeWidth={2.4} />} onClick={() => switchTo("react-native")}>Convert to React Native</Button></div>}
      </Group>

      {gate.allowed && <AppIdentitySettings />}
      {gate.allowed && <AppNavSettings />}
      {gate.allowed && <PermissionSettings />}
      <OfflineSettings />
      <PushSettings />

      {report && (
        <Group title="Last conversion">
          <div className="report">
            <p><Check size={14} strokeWidth={3} /> Carried over: {report.carriedOver.join(", ")}</p>
            {report.needsRewrite.length > 0
              ? <p className="warn"><TriangleAlert size={14} strokeWidth={2.6} /> {report.needsRewrite.length} custom code block(s) need a rewrite before publishing: {report.needsRewrite.map((c) => c.name).join(", ")}</p>
              : <p><Check size={14} strokeWidth={3} /> No custom code to rewrite. Ready to go.</p>}
            {report.flags.length > 0 && (
              <div className="report__flags" aria-label="Custom code">
                <p className={report.flags.some((f) => f.fate !== "kept") ? "warn" : ""}>{report.flags.some((f) => f.fate !== "kept") ? <TriangleAlert size={14} strokeWidth={2.6} /> : <Check size={14} strokeWidth={3} />} Custom code in {LANGUAGES[report.to].label}: {report.flags.filter((f) => f.fate === "kept").length} of {report.flags.length} kept as written</p>
                <ul>{report.flags.map((f) => (
                  <li key={f.id}>
                    <button type="button" disabled={!f.nodeId} title={f.nodeId ? "Show it on the canvas" : undefined} onClick={() => { const st = useStudio.getState(); st.setSheet(null); if (f.pageId) st.setPage(f.pageId); if (f.nodeId) setTimeout(() => st.select(f.nodeId!), 0); }}>
                      <span><strong>{f.name}</strong> <em>{KIND_LABEL[f.kind]}</em></span>
                      <span className={`pill pill--${f.fate === "kept" ? "green" : f.fate === "rewrite" ? "red" : f.fate === "left-out" ? "gray" : "orange"}`}>{FATE_LABEL[f.fate]}</span>
                    </button>
                    <small>{f.note}</small>
                  </li>
                ))}</ul>
              </div>
            )}
          </div>
        </Group>
      )}

      <Group title="Language" footer="Switching keeps every page, block, style and action. Only hand-written code needs a rewrite.">
        {(Object.values(LANGUAGES)).map((l) => (
          <button key={l.id} type="button" className={`lang-row${l.id === project.targets.language ? " is-on" : ""}`} onClick={() => switchTo(l.id)}>
            <span className="lang-row__main">
              <span className="lang-row__name">{l.label}{l.id === "typescript" && <em className="pill pill--blue">Default</em>}{l.experimental && <em className="pill pill--orange">Experimental</em>}</span>
              <span className="lang-row__stack">{l.stack}</span>
            </span>
            <span className="lang-row__badges">
              {l.mobile.length ? <em className="pill pill--green">{l.mobile.map((m) => (m === "ios" ? "iOS" : "Android")).join(" + ")}</em> : <em className="pill pill--gray"><Lock size={10} strokeWidth={3} /> Web</em>}
            </span>
            {l.id === project.targets.language && <Check className="lang-row__check" size={18} strokeWidth={3} />}
          </button>
        ))}
      </Group>

      <EmailSettings />

      {project.targets.language === "typescript" && (
        <Group title="Framework" footer={project.targets.framework === "vue" ? "Vue 3 + Vue Router + Vite: one component per page." : project.targets.framework === "svelte" ? "Svelte 5 + Vite: one component per page, a small router." : project.targets.framework === "angular" ? "Angular 19 standalone components + the Angular router." : "React 19 + TypeScript + Vite (the default)."}>
          <div className="pad" data-framework-picker><Segmented id="framework" value={(project.targets.framework as string) || "react"} onChange={(v) => commit((p) => ({ ...p, targets: { ...p.targets, framework: v === "react" ? undefined : v } }))} options={[{ value: "react", label: "React" }, { value: "vue", label: "Vue" }, { value: "svelte", label: "Svelte" }, { value: "angular", label: "Angular" }]} /></div>
        </Group>
      )}

      <Group title="Export" footer={project.targets.language === "typescript" ? "A complete React + TypeScript project. Runs without this app." : project.targets.language === "react-native" ? "An Expo app for iOS + Android (native views, not a wrapped website), plus the website in web/. MOBILE.md lists anything phones show differently." : project.targets.language === "swift" ? "A native SwiftUI app (Xcode 16 project, iOS 17+), plus the website in web/. MOBILE.md lists anything iOS shows differently." : project.targets.language === "kotlin" ? "A native Jetpack Compose app (Android Studio project, Android 8+), plus the website in web/. MOBILE.md lists anything Android shows differently." : `The ${lang.label} exporter ships in ${lang.wave === 0 ? "Phase 4 (mobile)" : `languages wave ${lang.wave}`}. Switch to TypeScript (React) to export today.`}>
        <div className="pad"><Button kind="filled" wide disabled={!canExport(project.targets.language)} icon={<Download size={16} strokeWidth={2.4} />} onClick={() => exportProject(project)}>{frameworkOf(project) ? `Export ${({ vue: "Vue", svelte: "Svelte", angular: "Angular" } as const)[frameworkOf(project)!]} project (.zip)` : EXPORTABLE[project.targets.language]?.button ?? "Export code (.zip)"}</Button></div>
      </Group>

      <Group title="Appearance">
        <Row label="Studio theme">
          <Segmented<Appearance> id="appearance" size="sm" value={appearance} onChange={setAppearance} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Auto" }]} />
        </Row>
      </Group>
    </div>
  );
}

/** How form notifications + auto-replies are sent: your own Gmail or Outlook, connected in one click. */
function EmailSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const m = project.email ?? { provider: "gmail" as EmailProviderId, from: "" };
  const info = emailProvider(m.provider);
  const forms = emailForms(project).map((f) => f.form);
  const box = mailConnection(project);
  const v = useVault(project.id, box?.id ?? "-");
  const busy = useSignIn((s) => !!box && s.busy === box.id);
  const err = useSignIn((s) => (box ? s.err[box.id] ?? "" : ""));
  const connected = !!box && !!v?.WREN_KEY;
  const mailSoon = useServiceStatus(info.auth === "oauth" ? m.provider : undefined) === "soon" && !connected;
  const set = (patch: Partial<typeof m>, key?: string) => commit((p) => updateEmail(p, patch), key ? { coalesce: `email:${key}` } : undefined);
  const connect = () => {
    let id = box?.id ?? "";
    if (!id) commit((p) => { const r = addConnection(p, m.provider); id = r.id; return r.project; });
    if (id) startOneClick(id);
  };
  const options = EMAIL_PROVIDERS.filter((e) => !e.legacy || e.id === m.provider);
  return (
    <Group title="Email" footer={forms.length ? `Used by ${forms.join(", ")}.${info.legacy ? ` ${info.label} has no OAuth: switch to Gmail or Outlook for one-click sending.` : ""}` : "Forms can email you new entries and auto-reply to senders (select a Form → Emails)."}>
      <Row label={<span className="users__lbl"><strong>Send with</strong><span>{info.note}</span></span>} icon={info.auth === "oauth" ? <IntegrationLogo id={m.provider} size={28} className="tile" /> : <span className="tile" style={{ background: "#FF2D55" }}><Mail size={14} strokeWidth={2.4} color="#fff" /></span>}>
        <Select ariaLabel="Email provider" value={m.provider} onChange={(x) => set({ provider: x as EmailProviderId })} options={options.map((e) => ({ value: e.id, label: e.legacy ? `${e.label} (no OAuth)` : e.label }))} />
      </Row>
      {info.auth === "oauth" && (
        <div className="pad int-connect" data-mailbox={m.provider}>
          {connected
            ? <span className="int-ok">Connected{box!.config.account ? ` as ${box!.config.account}` : ""}</span>
            : busy ? <span className="hint">Waiting for you to approve…</span>
            : mailSoon ? <><ComingSoon /><span className="hint">One-click {m.provider === "gmail" ? "Gmail" : "Outlook"} sending is on the way.</span></>
            : <Button kind="filled" size="sm" onClick={connect}>Connect {m.provider === "gmail" ? "Gmail" : "Outlook"}</Button>}
          {err && <span className="int-err" role="alert">{err}</span>}
        </div>
      )}
      <Row label="From" stack><TextInput ariaLabel="From address" value={m.from} onChange={(x) => set({ from: x }, "from")} placeholder={box?.config.account || (info.auth === "oauth" ? "The mailbox you connect" : "hello@yourdomain.com")} /></Row>
      <Row label="Sender name" stack><TextInput ariaLabel="Sender name" value={m.fromName ?? ""} onChange={(x) => set({ fromName: x || undefined }, "name")} placeholder={project.name} /></Row>
      <Row label="Reply-to (optional)" stack><TextInput ariaLabel="Reply-to address" value={m.replyTo ?? ""} onChange={(x) => set({ replyTo: x || undefined }, "reply")} placeholder="Defaults to the sender's email on notifications" /></Row>
    </Group>
  );
}
