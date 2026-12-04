import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  APP_NAV_MAX_TABS, APP_NAV_STYLES, NAV_ICONS, addNavItem, appNavOf, iconInner, moveNavItem, navCandidates, removeNavItem, setAppNavStyle, setPagePresent,
  updateAppNav, updateNavItem, type AppNavConfig, type Page, PERMISSION_LABEL, permissionText, permissionsNeeded, setPermissionText, offlineOf, setOffline,
} from "../../../../packages/core/src/index.ts";
import { Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";

const ICON_LABEL = (k: string) => k.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const NavIcon = ({ name, size = 18 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: iconInner(name).replace(/'/g, '"') }} />
);

/** Settings → General → App navigation: tab bar / side menu / screens, title bars, the website navbar in the apps. */
export function AppNavSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const nav = appNavOf(project);
  const pageName = (id: string) => project.pages.find((p) => p.id === id)?.name ?? "Missing page";
  const free = navCandidates(project).filter((pg) => !nav.items.some((i) => i.pageId === pg.id));
  const full = nav.style === "tabs" && nav.items.length >= APP_NAV_MAX_TABS;
  const style = APP_NAV_STYLES.find((s) => s.id === nav.style)!;
  return (
    <Group title="App navigation" footer={`${style.description} iPhone, iPad and Android each get their own native version.`}>
      <div className="pad">
        <Segmented<AppNavConfig["style"]> id="app-nav-style" size="sm" value={nav.style} onChange={(v) => commit((p) => setAppNavStyle(p, v))}
          options={APP_NAV_STYLES.map((s) => ({ value: s.id, label: s.label }))} />
      </div>
      {nav.style !== "stack" && (
        <>
          <ul className="navitems" aria-label={nav.style === "tabs" ? "Tabs" : "Menu items"}>
            {nav.items.map((it, i) => (
              <li key={it.id} className="navitem">
                <span className="navitem__icon"><NavIcon name={it.icon} /></span>
                <div className="navitem__main">
                  <TextInput ariaLabel={`Label for ${pageName(it.pageId)}`} value={it.label} onChange={(v) => commit((p) => updateNavItem(p, it.id, { label: v }), { coalesce: `navlabel:${it.id}` })} />
                  <div className="navitem__row">
                    <Select ariaLabel={`Page for ${it.label}`} value={it.pageId} onChange={(v) => commit((p) => updateNavItem(p, it.id, { pageId: v }))}
                      options={project.pages.filter((pg) => !pg.route.includes(":")).map((pg: Page) => ({ value: pg.id, label: `${pg.name} · ${pg.route}` }))} />
                    <Select ariaLabel={`Icon for ${it.label}`} value={it.icon} onChange={(v) => commit((p) => updateNavItem(p, it.id, { icon: v }))}
                      options={Object.keys(NAV_ICONS).map((k) => ({ value: k, label: ICON_LABEL(k) }))} />
                  </div>
                  {project.auth?.enabled && <label className="navitem__members"><Switch checked={!!it.members} label={`Only members see ${it.label}`} onChange={(v) => commit((p) => updateNavItem(p, it.id, { members: v }))} /> Members only</label>}
                </div>
                <div className="navitem__tools">
                  <button type="button" className="icon-btn" aria-label={`Move ${it.label} up`} disabled={i === 0} onClick={() => commit((p) => moveNavItem(p, it.id, i - 1))}><ArrowUp size={14} /></button>
                  <button type="button" className="icon-btn" aria-label={`Move ${it.label} down`} disabled={i === nav.items.length - 1} onClick={() => commit((p) => moveNavItem(p, it.id, i + 1))}><ArrowDown size={14} /></button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${it.label}`} onClick={() => commit((p) => removeNavItem(p, it.id))}><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
          {free.length > 0 && !full && (
            <Row label={<span className="srow-label"><Plus size={14} /> Add a screen</span>}>
              <Select ariaLabel="Add a screen" value="" onChange={(v) => v && commit((p) => addNavItem(p, v))} options={[{ value: "", label: "Choose…" }, ...free.map((pg) => ({ value: pg.id, label: pg.name }))]} />
            </Row>
          )}
          {full && <p className="hint pad">Tab bars hold up to {APP_NAV_MAX_TABS} screens. Use the side menu for more.</p>}
          <Row label="Hide the website navbar + footer in the apps"><Switch checked={nav.hideSiteNav} label="Hide the website navbar + footer in the apps" onChange={(v) => commit((p) => updateAppNav(p, { hideSiteNav: v }))} /></Row>
        </>
      )}
      <Row label="Title bars with Back"><Switch checked={nav.header} label="Title bars with Back" onChange={(v) => commit((p) => updateAppNav(p, { header: v }))} /></Row>
    </Group>
  );
}

/** Page settings: how this page opens in the apps. */
export function PagePresentSetting({ pageId }: { pageId: string }) {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const nav = appNavOf(project);
  const isMain = nav.style !== "stack" && nav.items.some((i) => i.pageId === pageId);
  const how = nav.present[pageId] ?? "push";
  return (
    <Group title="In the app" footer={isMain ? `This is one of the ${nav.style === "tabs" ? "tabs" : "menu screens"}, so it always opens in place.` : "Sheets slide up and close with a swipe down, like Apple Maps or Google Maps details."}>
      <Row label="Opens as">
        <Segmented<"push" | "sheet" | "full"> id="page-present" size="sm" value={isMain ? "push" : how} onChange={(v) => { if (!isMain) commit((p) => setPagePresent(p, pageId, v)); }}
          options={[{ value: "push", label: "Screen" }, { value: "sheet", label: "Sheet" }, { value: "full", label: "Full screen" }]} />
      </Row>
    </Group>
  );
}

/** Settings → General: the words iOS + Android show when the app asks for the camera, location, Face ID… */
export function PermissionSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const need = permissionsNeeded(project);
  if (!need.length) return null;
  return (
    <Group title="Permission prompts" footer="Your actions use these. Apple and Google check that each one says why, in plain words.">
      {need.map((w) => (
        <Row key={w} label={PERMISSION_LABEL[w]} stack>
          <TextInput ariaLabel={`${PERMISSION_LABEL[w]} prompt`} value={project.permissions?.[w] ?? ""} placeholder={permissionText({ name: project.name }, w)}
            onChange={(v) => commit((p) => setPermissionText(p, w, v), { coalesce: `perm:${w}` })} />
        </Row>
      ))}
    </Group>
  );
}

/** Settings → General: keep working without a connection (website + every app). */
export function OfflineSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit } = useStudio.getState();
  const o = offlineOf(project);
  return (
    <Group title="Offline" footer="Remembered replies fill screens from the last time they loaded. Waiting forms send on their own once the connection is back (forms with files still need a connection).">
      <Row label="Remember replies"><Switch checked={o.cache} label="Remember replies" onChange={(v) => commit((p) => setOffline(p, { cache: v }))} /></Row>
      <Row label="Forms wait for a connection"><Switch checked={o.queue} label="Forms wait for a connection" onChange={(v) => commit((p) => setOffline(p, { queue: v }))} /></Row>
    </Group>
  );
}
