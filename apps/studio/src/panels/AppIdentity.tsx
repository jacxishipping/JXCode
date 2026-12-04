import { appDisplayName, appIconRef, appOf, bundleIdFor, bundleIdProblem, setApp, splashRef, versionProblem, type Project } from "../../../../packages/core/src/index.ts";
import { Group, Row, Stepper, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { AssetField } from "./Assets.tsx";
import { useAssetSrc } from "../assets.ts";

const Color = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <span className="row-inline app-color">
    <input type="color" aria-label={`${label} picker`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"} onChange={(e) => onChange(e.target.value.toUpperCase())} />
    <TextInput ariaLabel={label} mono value={value} onChange={(v) => /^#[0-9a-fA-F]{6}$/.test(v) && onChange(v.toUpperCase())} />
  </span>
);

/** Settings → App icon + launch screen (v1.1l): one square picture becomes every iOS + Android icon size. */
export function AppIdentitySettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const a = appOf(project);
  const set = (patch: Parameters<typeof setApp>[1], coalesce?: string) => commit((p) => setApp(p, patch), coalesce ? { coalesce } : undefined);
  const icon = useAssetSrc(appIconRef(project));
  const logo = useAssetSrc(splashRef(project));
  const name = appDisplayName(project);
  const pad = `${a.iconPad}%`;
  const bid = a.bundleId ?? "";
  return (
    <>
      <Group title="App icon" footer={a.icon ? "Use a square image, ideally 1024 × 1024. JXCode creates the required iOS and Android icon sizes." : "Uses the site's favicon until you choose a square image, ideally 1024 × 1024."}>
        <div className="pad app-icons" data-app-icons>
          {(["ios", "android", "round"] as const).map((k) => (
            <figure key={k} className={`app-icon app-icon--${k}`} data-icon-shape={k}>
              <span className="app-icon__tile" style={{ background: a.iconBg, padding: pad }}>{icon ? <img src={icon} alt="" /> : <b>{name.slice(0, 1)}</b>}</span>
              <figcaption>{k === "ios" ? "iPhone" : k === "android" ? "Android" : "Round"}<br /><span className="muted">{name.length > 12 ? `${name.slice(0, 11)}…` : name}</span></figcaption>
            </figure>
          ))}
        </div>
        <div className="pad"><AssetField label="App icon image" value={a.icon} onChange={(v) => set({ icon: v })} kinds={["image", "svg"]} preview={false} /></div>
        <Row label="Background"><Color label="Icon background" value={a.iconBg} onChange={(v) => set({ iconBg: v }, "app-icon-bg")} /></Row>
        <Row label="Space around"><Stepper value={a.iconPad} min={0} max={30} onChange={(v) => set({ iconPad: v }, "app-icon-pad")} /></Row>
      </Group>
      <Group title="Launch screen" footer="Shows while the app opens: the logo centred on a colour (iOS launch screen, Android 12+ splash, Expo splash).">
        <div className="pad"><div className="splash-preview" data-splash-preview style={{ background: a.splash.background }}>{logo ? <img src={logo} alt="" style={{ width: Math.round(a.splash.size / 3) }} /> : null}</div></div>
        <div className="pad"><AssetField label="Launch logo" value={a.splash.image} onChange={(v) => set({ splash: { image: v } })} kinds={["image", "svg"]} preview={false} /></div>
        <Row label="Background"><Color label="Launch background" value={a.splash.background} onChange={(v) => set({ splash: { background: v } }, "app-splash-bg")} /></Row>
        <Row label="Dark mode"><Color label="Launch background (dark)" value={a.splash.dark ?? ""} onChange={(v) => set({ splash: { dark: v } }, "app-splash-dark")} /></Row>
        <Row label="Logo size (pt)"><Stepper value={a.splash.size} min={80} max={320} step={10} onChange={(v) => set({ splash: { size: v } }, "app-splash-size")} /></Row>
      </Group>
      <Group title="Store listing" footer={`Bundle id ${bundleIdFor(project)}. Bump the build number for every upload to the App Store or Google Play.`}>
        <Row label="Home-screen name"><TextInput ariaLabel="Home-screen name" value={a.name ?? ""} placeholder={project.name} onChange={(v) => set({ name: v || undefined }, "app-name")} /></Row>
        <Row label="Version"><TextInput ariaLabel="Version" mono value={a.version} onChange={(v) => set({ version: v.trim() || "1.0.0" }, "app-version")} /></Row>
        {versionProblem(a.version) && <p className="warn pad">{versionProblem(a.version)}</p>}
        <Row label="Build number"><Stepper value={a.build} min={1} max={2100000000} onChange={(v) => set({ build: v }, "app-build")} /></Row>
        <Row label="Bundle id"><TextInput ariaLabel="Bundle id" mono value={bid} placeholder={bundleIdFor({ ...project, app: { ...a, bundleId: undefined } } as Project)} onChange={(v) => set({ bundleId: v.trim() || undefined }, "app-bundle")} /></Row>
        {bid && bundleIdProblem(bid) && <p className="warn pad">{bundleIdProblem(bid)}</p>}
      </Group>
    </>
  );
}
