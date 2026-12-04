import { useEffect, useMemo, useState } from "react";
import { Copy, QrCode, RefreshCw, Smartphone, Square } from "lucide-react";
import { Button, Group, Row, Sheet } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { qrSvg } from "./qr.ts";
import { startLive, stopLive, useLive } from "./live.ts";

/**
 * v1.1m "Preview on your phone": a QR code for the live link. Scan it with the phone's camera: the project opens
 * full screen and follows every edit and page change while this session is on.
 */
let openSet: ((v: boolean) => void) | null = null;
export const openLive = () => { openSet?.(true); void startLive(); };

export function LiveSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => { openSet = setOpen; return () => { openSet = null; }; }, []);
  return <Sheet open={open} onClose={() => setOpen(false)} title="Preview on your phone">{open && <LiveBody />}</Sheet>;
}

const ago = (t: number, now: number) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`; };

function LiveBody() {
  const l = useLive();
  const name = useStudio((s) => s.project?.name ?? "");
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const svg = useMemo(() => (l.status === "on" && l.url ? qrSvg(l.url, { dark: "#1C1C1E", light: "#FFFFFF" }) : ""), [l.status, l.url]);
  const copy = async () => { try { await navigator.clipboard.writeText(l.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* */ } };

  if (l.status === "error" || l.status === "ended" || l.status === "off") {
    return (
      <div className="live-sheet" data-live={l.status}>
        <div className="live-empty">
          <span className="live-empty__icon"><Smartphone size={28} strokeWidth={2.2} /></span>
          <strong>{l.status === "ended" ? "This preview has ended" : l.status === "error" ? "Couldn't start the preview" : "Preview is off"}</strong>
          {l.error && <p className="live-error" role="alert">{l.error}</p>}
          <Button icon={<RefreshCw size={15} strokeWidth={2.6} />} onClick={() => void startLive()}>{l.status === "off" ? "Start" : "Try again"}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="live-sheet" data-live={l.status}>
      <div className="live-qr" aria-label="QR code for the live preview" role="img">
        {svg ? <div className="live-qr__code" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="live-qr__wait"><QrCode size={42} strokeWidth={1.8} /><span>Starting…</span></div>}
      </div>
      <p className="live-hint">Point your phone's camera at the code. <b>{name || "This project"}</b> opens full screen and changes as you edit.</p>
      <Group footer="Anyone with the link can look while it's on (they can't edit). Stop ends it for every phone.">
        <Row label="Phones watching"><span className="live-count" data-phones={l.phones}><i className={l.phones ? "is-on" : ""} />{l.phones}</span></Row>
        <Row label="Last sent">{l.synced ? ago(l.synced, now) : "…"}</Row>
        {l.url && <Row label="Link" stack><div className="live-link"><code>{l.url.replace(/^https?:\/\//, "")}</code><Button kind="plain" size="sm" icon={<Copy size={14} strokeWidth={2.4} />} onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button></div></Row>}
      </Group>
      {l.error && <p className="live-error" role="alert">{l.error}</p>}
      <div className="live-actions"><Button kind="danger" icon={<Square size={14} strokeWidth={2.6} />} onClick={() => void stopLive()}>Stop preview</Button></div>
    </div>
  );
}
