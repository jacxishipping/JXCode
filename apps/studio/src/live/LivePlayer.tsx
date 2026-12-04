import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import type { Project } from "../../../../packages/core/src/index.ts";
import { Canvas } from "../canvas/Canvas.tsx";
import { useStudio, type Device } from "../state.ts";
import { useAssetUrls } from "../assets.ts";

/**
 * v1.1m: the phone side of live preview. Opened at <connect>/live/<id> (from the studio's QR code), it shows the
 * project full screen exactly like the studio's Preview, and follows every edit + page change through server-sent
 * events. Nothing is saved on the phone.
 */
type View = { kind: "loading" } | { kind: "on" } | { kind: "ended"; message: string };

const familyFor = (w: number): Device => (w < 600 ? "phone" : w < 1100 ? "tablet" : "desktop");

function fitScreen() {
  const w = Math.round(window.innerWidth), h = Math.round(window.innerHeight);
  const fam = familyFor(w) as "phone" | "tablet" | "desktop";
  const vp = useStudio.getState().viewports;
  useStudio.setState({ device: fam, viewports: { ...vp, [fam]: { preset: "custom", w, h } } });
}

export function LivePlayer({ id }: { id: string }) {
  const base = window.location.origin;
  const [view, setView] = useState<View>({ kind: "loading" });
  const ready = useStudio((s) => !!s.project);
  const device = useStudio((s) => s.device);

  useEffect(() => {
    let alive = true, rev = -1, follow = "";
    document.documentElement.classList.add("is-live-player");
    fitScreen();
    const onResize = () => fitScreen();
    window.addEventListener("resize", onResize);

    const load = async () => {
      const r = await fetch(`${base}/live/${id}/project`, { cache: "no-store" });
      if (!alive) return;
      if (r.status === 404) { setView({ kind: "ended", message: "Open Preview on your phone in JXCode again for a new code." }); return; }
      if (!r.ok) throw new Error(`JXCode Connect said ${r.status}`);
      const j = (await r.json()) as { rev: number; page: string; project: string | Project };
      if (!alive || j.rev <= rev) return;
      rev = j.rev;
      const project = (typeof j.project === "string" ? JSON.parse(j.project) : j.project) as Project;
      // Files come from the live session (the studio uploads each one before the version that uses it).
      const urls: Record<string, string> = {};
      for (const a of project.assets ?? []) urls[a.id] = `${base}/live/${id}/asset/${encodeURIComponent(a.id)}`;
      useAssetUrls.setState((s) => ({ urls: { ...s.urls, ...urls }, missing: {} }));
      const cur = useStudio.getState();
      // Follow the studio when it changes page; otherwise stay where the phone is (links inside the preview still work).
      const pageId = j.page && j.page !== follow && project.pages.some((p) => p.id === j.page) ? j.page
        : project.pages.some((p) => p.id === cur.pageId) ? cur.pageId : project.pages[0]!.id;
      follow = j.page;
      document.title = project.name ? `${project.name} · JXCode preview` : "JXCode preview";
      useStudio.setState({ screen: "editor", project, pageId, mode: "preview", selectedId: null, sheet: null, workspace: "design", board: false, allDevices: false, zoom: 0, realScale: false });
      setView({ kind: "on" });
    };
    const safeLoad = () => load().catch(() => { if (alive) setTimeout(() => { if (alive) void safeLoad(); }, 2000); });

    let es: EventSource | null = null;
    const listen = () => {
      es?.close();
      es = new EventSource(`${base}/live/${id}/events`);
      es.addEventListener("hello", () => void safeLoad());
      es.addEventListener("project", (e) => { const d = JSON.parse((e as MessageEvent).data || "{}") as { rev?: number }; if ((d.rev ?? 0) > rev) void safeLoad(); });
      es.addEventListener("ended", () => { es?.close(); setView({ kind: "ended", message: "The studio stopped this preview." }); });
      es.addEventListener("full", () => { es?.close(); setView({ kind: "ended", message: "Too many phones are watching this preview." }); });
      // A dropped connection (phone slept, network switch) comes back by itself; check it's still on.
      es.onerror = () => { if (es?.readyState === EventSource.CLOSED) setTimeout(() => { if (alive) { listen(); } }, 2000); };
    };
    void safeLoad(); listen();
    const onVis = () => { if (document.visibilityState === "visible") void safeLoad(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; es?.close(); window.removeEventListener("resize", onResize); document.removeEventListener("visibilitychange", onVis); };
  }, [base, id]);

  if (view.kind === "ended") {
    return <div className="live-player live-player--msg" data-live-player="ended"><span className="live-empty__icon"><Smartphone size={30} strokeWidth={2.2} /></span><strong>This preview has ended</strong><p>{view.message}</p></div>;
  }
  if (view.kind === "loading" || !ready) {
    return <div className="live-player live-player--msg" data-live-player="loading"><span className="live-spin" /><p>Opening the preview…</p></div>;
  }
  return <div className="live-player" data-live-player="on"><Canvas compact player device={device} /></div>;
}
