import { useState } from "react";
import type { AppNavPlan } from "../../../../packages/core/src/index.ts";
import { NavIcon } from "../panels/V11jNav.tsx";

/** Tab bar height in points: iPhone 49 + home indicator, iPhone SE 49, iPad 65, Android 80dp. */
export function tabBarPt(os: string, family: string, home: boolean): number {
  if (os === "android") return 80;
  if (family === "tablet") return 65;
  return home ? 49 : 83;
}

const clean = (p: string) => (p.split("?")[0] || "/").replace(/\/+$/, "") || "/";
const tabOf = (plan: AppNavPlan, path: string) => [...plan.items].sort((a, b) => b.route.length - a.route.length).find((i) => (i.route === "/" ? clean(path) === "/" : clean(path) === i.route || clean(path).startsWith(`${i.route}/`)));

/** The app's own navigation drawn inside the phone / tablet frame, so you see what the app will look like. */
export function AppChrome({ plan, route, scale, os, family, home, statusH, width, colors, go }: {
  plan: AppNavPlan; route: string; scale: number; os: string; family: string; home: boolean; statusH: number; width: number;
  colors: { primary: string; muted: string; surface: string; text: string }; go: (to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = tabOf(plan, route)?.route;
  const android = os === "android";
  if (plan.style === "tabs") {
    const h = Math.round(tabBarPt(os, family, home) * scale);
    return (
      <nav className="appchrome-tabs" aria-label="App tab bar" style={{ height: h, paddingTop: Math.round((android ? 12 : 7) * scale), background: `${colors.surface}ee` }}>
        {plan.items.map((i) => {
          const on = i.route === active;
          return (
            <button key={i.route} type="button" className="appchrome-tab" aria-label={`Tab ${i.label}`} aria-pressed={on} onClick={() => go(i.route)} style={{ color: on ? colors.primary : colors.muted }}>
              <span style={android && on ? { background: `${colors.primary}24`, borderRadius: 16 * scale, padding: `${4 * scale}px ${20 * scale}px`, display: "grid" } : { display: "grid" }}><NavIcon name={i.icon} size={Math.max(10, Math.round(24 * scale))} /></span>
              <span style={{ fontSize: Math.max(6, Math.round((android ? 12 : 10) * scale)), fontWeight: on ? 700 : 500 }}>{i.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }
  if (plan.style !== "drawer") return null;
  const b = Math.round(40 * scale), w = Math.round(Math.min(320, width * 0.82) * scale);
  return (
    <>
      {!plan.header && (
        <button type="button" className="appchrome-menu-btn" aria-label="Open app menu" onClick={() => setOpen(true)}
          style={{ top: statusH + Math.round(6 * scale), left: Math.round(12 * scale), width: b, height: b, background: colors.surface, color: colors.text }}>
          <NavIcon name="menu" size={Math.max(10, Math.round(20 * scale))} />
        </button>
      )}
      {open && <button type="button" className="appchrome-scrim" aria-label="Close app menu" onClick={() => setOpen(false)} />}
      {open && (
        <div className="appchrome-menu" role="menu" style={{ width: w, background: colors.surface, paddingTop: statusH + Math.round(16 * scale), paddingLeft: Math.round(12 * scale), paddingRight: Math.round(12 * scale) }}>
          {plan.items.map((i) => {
            const on = i.route === active;
            return (
              <button key={i.route} type="button" role="menuitem" onClick={() => { setOpen(false); go(i.route); }}
                style={{ gap: Math.round(14 * scale), padding: `${Math.round(12 * scale)}px`, borderRadius: Math.round(12 * scale), fontSize: Math.max(7, Math.round(16 * scale)), fontWeight: on ? 700 : 500, color: on ? colors.primary : colors.text, background: on ? `${colors.primary}1f` : "transparent" }}>
                <NavIcon name={i.icon} size={Math.max(9, Math.round(22 * scale))} />{i.label}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
