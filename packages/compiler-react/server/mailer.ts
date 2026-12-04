/**
 * Form emails: notifications to you + auto-replies to the sender. Runs server-side (api/form-email), so recipients,
 * templates and credentials never reach the browser. OAuth first (Gmail, Outlook); API keys / SMTP only as fallbacks.
 */

export interface FormEmail {
  notifyTo: string[];
  notifySubject: string;
  notifyBody: string;
  autoReply: boolean;
  autoReplyTo: string;
  autoReplySubject: string;
  autoReplyBody: string;
  labels: Record<string, string>;
}
export type MailProvider = "gmail" | "outlook" | "resend" | "sendgrid" | "postmark" | "mailgun" | "smtp";
export interface MailConfig {
  provider: MailProvider; from: string; fromName?: string; replyTo?: string;
  /** One-click Gmail / Outlook (v1.0d): env var holding the Wren app key, and the Connect server that has the tokens. */
  wrenKey?: string; connectUrl?: string;
}
export interface Mail { to: string; subject: string; text: string; replyTo?: string }
export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<unknown> }>;

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim().slice(0, 300);

const show = (v: unknown): string => {
  if (v == null || v === "") return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? String((x as { name?: unknown }).name ?? "file") : String(x))).join(", ");
  if (typeof v === "string" && v.startsWith("data:")) return "(attached)";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

/** "{name}" -> the name field, "{form}" -> form name, "{fields}" -> every answer as "Label: value" lines. */
export function fill(tpl: string, form: string, labels: Record<string, string>, values: Record<string, unknown>): string {
  return tpl.replace(/\{\s*([A-Za-z0-9_.]+)\s*\}/g, (_m, key: string) => {
    const k = key.replace(/^field\./, "");
    if (k === "form") return form;
    if (k === "fields") return Object.keys(values).filter((n) => n !== "company_website").map((n) => `${labels[n] ?? n}: ${show(values[n])}`).join("\n");
    return show(values[k]);
  });
}

export function buildEmails(form: string, f: FormEmail, values: Record<string, unknown>): Mail[] {
  const out: Mail[] = [];
  const sender = String(values[f.autoReplyTo] ?? "").trim();
  const okSender = EMAIL.test(sender) ? sender : "";
  for (const to of f.notifyTo) out.push({ to, subject: oneLine(fill(f.notifySubject, form, f.labels, values)), text: fill(f.notifyBody, form, f.labels, values), ...(okSender ? { replyTo: okSender } : {}) });
  if (f.autoReply && okSender) out.push({ to: okSender, subject: oneLine(fill(f.autoReplySubject, form, f.labels, values)), text: fill(f.autoReplyBody, form, f.labels, values) });
  return out;
}

// ---------------- transports ----------------

const b64 = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
const b64url = (s: string) => b64(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const need = (env: Env, ...keys: string[]) => keys.map((k) => { const v = env[k]; if (!v) throw new Error(`Missing env var ${k}`); return v; });
const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

async function call(f: Fetch, url: string, init: { method?: string; headers?: Record<string, string>; body?: string }): Promise<unknown> {
  const res = await f(url, { method: "POST", ...init });
  const raw = await res.text();
  if (!res.ok) throw new Error(`${url.split("/")[2]} said ${res.status}: ${raw.slice(0, 200)}`);
  try { return raw ? JSON.parse(raw) : {}; } catch { return raw; }
}

async function oauthToken(f: Fetch, url: string, body: Record<string, string>): Promise<string> {
  const r = (await call(f, url, { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ grant_type: "refresh_token", ...body }) })) as { access_token?: string };
  if (!r.access_token) throw new Error("OAuth token refresh failed");
  return r.access_token;
}

const fromHeader = (c: MailConfig) => (c.fromName ? `"${oneLine(c.fromName).replace(/"/g, "'")}" <${c.from}>` : c.from);

/** RFC 822 message for the Gmail API. */
export function rfc822(c: MailConfig, m: Mail): string {
  const replyTo = m.replyTo ?? c.replyTo;
  return [
    `From: ${fromHeader(c)}`,
    `To: ${m.to}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: =?UTF-8?B?${b64(m.subject)}?=`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(m.text),
  ].join("\r\n");
}

/** One-click mailbox: a fresh access token from Wren Connect's vault (null when this app isn't set up that way). */
async function vaultToken(f: Fetch, c: MailConfig, env: Env): Promise<string | null> {
  const key = c.wrenKey ? env[c.wrenKey] : undefined;
  if (!c.wrenKey || (!key && (env.GOOGLE_REFRESH_TOKEN || env.MS_REFRESH_TOKEN))) return null;
  if (!key) throw new Error(`Missing ${c.wrenKey}`);
  const base = (env.WREN_CONNECT_URL || c.connectUrl || "").replace(/\/+$/, "");
  if (!base) throw new Error("Missing WREN_CONNECT_URL");
  const r = (await call(f, `${base}/vault/token`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) })) as { access_token?: string };
  if (!r.access_token) throw new Error("Wren Connect didn't send a token: connect the mailbox again in Wren");
  return r.access_token;
}

export async function sendMail(c: MailConfig, m: Mail, env: Env, f: Fetch = fetch as unknown as Fetch): Promise<void> {
  if (!EMAIL.test(m.to)) throw new Error(`Bad recipient ${m.to}`);
  const replyTo = m.replyTo ?? c.replyTo;
  switch (c.provider) {
    case "gmail": {
      let token = await vaultToken(f, c, env);
      if (!token) {
        const [id, secret, refresh] = need(env, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN");
        token = await oauthToken(f, "https://oauth2.googleapis.com/token", { client_id: id!, client_secret: secret!, refresh_token: refresh! });
      }
      await call(f, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ raw: b64url(rfc822(c, m)) }) });
      return;
    }
    case "outlook": {
      let token = await vaultToken(f, c, env);
      if (!token) {
        const [id, secret, refresh] = need(env, "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_REFRESH_TOKEN");
        const tenant = env.MS_TENANT || "common";
        token = await oauthToken(f, `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, { client_id: id!, client_secret: secret!, refresh_token: refresh!, scope: "https://graph.microsoft.com/Mail.Send offline_access" });
      }
      await call(f, "https://graph.microsoft.com/v1.0/me/sendMail", { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({
        message: { subject: m.subject, body: { contentType: "Text", content: m.text }, toRecipients: [{ emailAddress: { address: m.to } }], ...(replyTo ? { replyTo: [{ emailAddress: { address: replyTo } }] } : {}) },
        saveToSentItems: true,
      }) });
      return;
    }
    case "resend": {
      const [key] = need(env, "RESEND_API_KEY");
      await call(f, "https://api.resend.com/emails", { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: fromHeader(c), to: [m.to], subject: m.subject, text: m.text, ...(replyTo ? { reply_to: replyTo } : {}) }) });
      return;
    }
    case "sendgrid": {
      const [key] = need(env, "SENDGRID_API_KEY");
      await call(f, "https://api.sendgrid.com/v3/mail/send", { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({
        personalizations: [{ to: [{ email: m.to }] }], from: { email: c.from, ...(c.fromName ? { name: c.fromName } : {}) }, ...(replyTo ? { reply_to: { email: replyTo } } : {}),
        subject: m.subject, content: [{ type: "text/plain", value: m.text }],
      }) });
      return;
    }
    case "postmark": {
      const [token] = need(env, "POSTMARK_SERVER_TOKEN");
      await call(f, "https://api.postmarkapp.com/email", { headers: { "X-Postmark-Server-Token": token!, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ From: fromHeader(c), To: m.to, Subject: m.subject, TextBody: m.text, MessageStream: "outbound", ...(replyTo ? { ReplyTo: replyTo } : {}) }) });
      return;
    }
    case "mailgun": {
      const [key, domain] = need(env, "MAILGUN_API_KEY", "MAILGUN_DOMAIN");
      const host = env.MAILGUN_REGION === "eu" ? "api.eu.mailgun.net" : "api.mailgun.net";
      await call(f, `https://${host}/v3/${domain}/messages`, { headers: { Authorization: `Basic ${b64(`api:${key}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form({ from: fromHeader(c), to: m.to, subject: m.subject, text: m.text, ...(replyTo ? { "h:Reply-To": replyTo } : {}) }) });
      return;
    }
    case "smtp": {
      const [host, user, pass] = need(env, "SMTP_HOST", "SMTP_USER", "SMTP_PASS");
      const port = Number(env.SMTP_PORT || 587);
      const nodemailer = await import("nodemailer");
      await nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } }).sendMail({ from: fromHeader(c), to: m.to, subject: m.subject, text: m.text, ...(replyTo ? { replyTo } : {}) });
      return;
    }
  }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** POST { form, values } -> sends that form's emails. */
export async function handleFormEmail(req: Request, forms: Record<string, FormEmail>, cfg: MailConfig, env: Env, f?: Fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST" });
  const raw = await req.text();
  if (raw.length > 100_000) return json(413, { ok: false, error: "Too big" });
  let body: { form?: unknown; values?: unknown };
  try { body = JSON.parse(raw); } catch { return json(400, { ok: false, error: "Send JSON" }); }
  const name = String(body.form ?? "");
  const conf = forms[name];
  if (!conf) return json(404, { ok: false, error: `No emails set up for form "${name}"` });
  const values = body.values && typeof body.values === "object" ? (body.values as Record<string, unknown>) : {};
  if (values.company_website) return json(200, { ok: true, sent: 0 }); // spam trap filled in: pretend it worked
  const mails = buildEmails(name, conf, values);
  try {
    await Promise.all(mails.map((m) => sendMail(cfg, m, env, f)));
    return json(200, { ok: true, sent: mails.length });
  } catch (e) {
    console.error("form-email:", e);
    return json(502, { ok: false, error: "Couldn't send the email" });
  }
}
