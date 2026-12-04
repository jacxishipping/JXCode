import { useEffect, useState, type CSSProperties } from "react";
import { useAuth } from "./auth";

/**
 * v2.6a /mcp/authorize: an agent (Claude, ChatGPT, Cursor…) asks to use this app as the signed-in member. Signed-out
 * people go through the app's normal sign-in first and come back here. Allow sends the member's session to the
 * app's server, which checks it with the sign-in backend and hands the agent a one-time code.
 */
export function McpAuthorize({ app }: { app: string }) {
  const a = useAuth();
  const req = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("req") ?? "";
  const [client, setClient] = useState("");
  const [err, setErr] = useState(req ? "" : "This link is missing its request. Start again from the agent.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!req || a.inert) return;
    fetch(`/api/mcp-auth/approve?req=${encodeURIComponent(req)}`)
      .then(async (r) => { const j = (await r.json()) as { client?: string; error?: string }; if (r.ok && j.client) setClient(j.client); else setErr(j.error ?? "This request expired. Start again from the agent."); })
      .catch(() => setErr("Can't reach the app's server. Check your connection."));
  }, [req, a.inert]);
  useEffect(() => {
    if (a.ready && !a.user && !a.inert && req) a.requireSignIn(window.location.pathname + window.location.search);
  }, [a.ready, a.user, a.inert, req]);

  const answer = async (allow: boolean) => {
    setBusy(true); setErr("");
    try {
      const token = allow ? (await a.adapter.token?.()) ?? "" : "";
      if (allow && !token) throw new Error("Sign in to the app first.");
      const r = await fetch("/api/mcp-auth/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ req, allow, token }) });
      const j = (await r.json()) as { redirect?: string; error?: string };
      if (!j.redirect) throw new Error(j.error ?? "Couldn't finish. Try again.");
      window.location.href = j.redirect;
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  const card: CSSProperties = { maxWidth: 420, margin: "12vh auto", padding: 28, borderRadius: 20, background: "var(--color-surface, #fff)", boxShadow: "0 10px 40px rgba(0,0,0,.12)", font: "16px/1.5 system-ui, sans-serif", color: "var(--color-text, #111)" };
  const btn = (primary: boolean): CSSProperties => ({ flex: 1, padding: "12px 16px", borderRadius: 12, border: primary ? "none" : "1px solid rgba(0,0,0,.15)", background: primary ? "var(--color-primary, #111)" : "transparent", color: primary ? "var(--color-on-primary, #fff)" : "inherit", font: "600 15px system-ui, sans-serif", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 });
  return (
    <main style={card} data-wren="mcp-authorize">
      <h1 style={{ font: "700 22px system-ui, sans-serif", margin: "0 0 8px" }}>Connect {client || "an agent"}?</h1>
      {a.user ? (
        <p style={{ margin: "0 0 20px", opacity: 0.8 }}>
          <strong>{client || "An agent"}</strong> wants to use <strong>{app}</strong> as you ({a.user.email || a.user.name}). It can do what this app's MCP server allows, and nothing else. You can sign it out any time by asking the app's owner to reset agent access.
        </p>
      ) : (
        <p style={{ margin: "0 0 20px", opacity: 0.8 }}>Sign in to {app} first.</p>
      )}
      {err && <p role="alert" style={{ margin: "0 0 16px", color: "#c0392b" }}>{err}</p>}
      {a.user && client && (
        <div style={{ display: "flex", gap: 12 }}>
          <button type="button" style={btn(false)} disabled={busy} onClick={() => void answer(false)}>Don't allow</button>
          <button type="button" style={btn(true)} disabled={busy} onClick={() => void answer(true)}>Allow</button>
        </div>
      )}
    </main>
  );
}
