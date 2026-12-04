import type { EmailConfig, EmailProviderId, IntegrationRef, Node, OutboxEmail, Project } from "./types.ts";
import { fieldsIn } from "./forms.ts";

/**
 * Form emails (v0.7b): "email me new entries" + auto-replies to the sender.
 * Transports are OAuth first (Gmail, Outlook send as your own mailbox). API keys / SMTP only when OAuth isn't an option.
 * Secrets never live in the project: exported apps read them from env vars in api/form-email.
 */

export interface EmailProviderInfo {
  id: EmailProviderId;
  label: string;
  auth: "oauth" | "apiKey" | "smtp";
  /** No OAuth exists: only kept so older projects keep sending; not offered any more. */
  legacy?: boolean;
  env: { key: string; label: string }[];
  note: string;
}

export const EMAIL_PROVIDERS: EmailProviderInfo[] = [
  { id: "gmail", label: "Gmail / Google Workspace", auth: "oauth", note: "Sends as your Gmail: connect it once, nothing to set up.",
    env: [{ key: "GOOGLE_CLIENT_ID", label: "OAuth client ID" }, { key: "GOOGLE_CLIENT_SECRET", label: "OAuth client secret" }, { key: "GOOGLE_REFRESH_TOKEN", label: "Refresh token (npm run email:connect)" }] },
  { id: "outlook", label: "Outlook / Microsoft 365", auth: "oauth", note: "Sends as your Outlook: connect it once, nothing to set up.",
    env: [{ key: "MS_CLIENT_ID", label: "App (client) ID" }, { key: "MS_CLIENT_SECRET", label: "Client secret" }, { key: "MS_REFRESH_TOKEN", label: "Refresh token (npm run email:connect)" }, { key: "MS_TENANT", label: "Tenant (common)" }] },
  { id: "resend", legacy: true, label: "Resend", auth: "apiKey", note: "No OAuth available: uses an API key.", env: [{ key: "RESEND_API_KEY", label: "API key" }] },
  { id: "sendgrid", legacy: true, label: "SendGrid", auth: "apiKey", note: "No OAuth available: uses an API key.", env: [{ key: "SENDGRID_API_KEY", label: "API key" }] },
  { id: "postmark", legacy: true, label: "Postmark", auth: "apiKey", note: "No OAuth available: uses a server token.", env: [{ key: "POSTMARK_SERVER_TOKEN", label: "Server token" }] },
  { id: "mailgun", legacy: true, label: "Mailgun", auth: "apiKey", note: "No OAuth available: uses an API key.", env: [{ key: "MAILGUN_API_KEY", label: "API key" }, { key: "MAILGUN_DOMAIN", label: "Sending domain" }, { key: "MAILGUN_REGION", label: "Region (us / eu)" }] },
  { id: "smtp", legacy: true, label: "SMTP server", auth: "smtp", note: "Any mail server. Last resort: needs a password.", env: [{ key: "SMTP_HOST", label: "Host" }, { key: "SMTP_PORT", label: "Port" }, { key: "SMTP_USER", label: "User" }, { key: "SMTP_PASS", label: "Password" }] },
];
export const emailProvider = (id: EmailProviderId) => EMAIL_PROVIDERS.find((e) => e.id === id)!;

/** The one-click connection a Gmail / Outlook mailbox sends through (integration "gmail" / "outlook"). */
export function mailConnection(p: Project): IntegrationRef | undefined {
  const id = (p.email ?? defaultEmail()).provider;
  return id === "gmail" || id === "outlook" ? p.integrations.find((c) => c.provider === id && c.api?.auth === "connect") : undefined;
}

export const defaultEmail = (): EmailConfig => ({ provider: "gmail", from: "" });

export function updateEmail(p: Project, patch: Partial<EmailConfig>): Project {
  return { ...p, email: { ...(p.email ?? defaultEmail()), ...patch } };
}

export interface FormEmailSettings {
  form: string;
  notifyTo: string[];
  notifySubject: string;
  notifyBody: string;
  autoReply: boolean;
  /** Field holding the sender's email. */
  autoReplyTo: string;
  autoReplySubject: string;
  autoReplyBody: string;
  /** Field name -> label (for the "{fields}" summary). */
  labels: Record<string, string>;
}

export const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const splitEmails = (v: unknown) => String(v ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

export const DEFAULT_NOTIFY_BODY = "New entry from the {form} form:\n\n{fields}";

export function formEmailSettings(form: Node): FormEmailSettings {
  const p = form.props;
  const labels: Record<string, string> = {};
  for (const f of fieldsIn(form)) labels[f.name] = f.label || f.name;
  return {
    form: String(p.name ?? "Form") || "Form",
    notifyTo: splitEmails(p.notifyTo),
    notifySubject: String(p.notifySubject ?? "") || "New {form} entry",
    notifyBody: String(p.notifyBody ?? "") || DEFAULT_NOTIFY_BODY,
    autoReply: p.autoReply === true,
    autoReplyTo: String(p.autoReplyTo ?? "") || "email",
    autoReplySubject: String(p.autoReplySubject ?? "") || "Thanks for getting in touch",
    autoReplyBody: String(p.autoReplyBody ?? "") || "Hi {name},\n\nThanks for reaching out. We got your message and will reply soon.",
    labels,
  };
}

export const sendsEmail = (s: FormEmailSettings) => s.notifyTo.length > 0 || s.autoReply;

/** Every form node in the project (pages + component masters). */
export function formNodes(p: Project): Node[] {
  const out: Node[] = [];
  const st = [...p.pages.map((pg) => pg.root), ...(p.components ?? []).map((c) => c.root)];
  while (st.length) { const n = st.pop()!; if (n.type === "layout.form") out.push(n); st.push(...(n.children ?? [])); }
  return out.reverse();
}

export function emailForms(p: Project): FormEmailSettings[] {
  const seen = new Set<string>();
  return formNodes(p).map(formEmailSettings).filter((s) => sendsEmail(s) && !seen.has(s.form) && (seen.add(s.form), true));
}

const show = (v: unknown): string => {
  if (v == null || v === "") return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? String((x as { name?: unknown }).name ?? "file") : String(x))).join(", ");
  if (typeof v === "string" && v.startsWith("data:")) return "(attached)";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

/** "{name}" -> the name field, "{form}" -> form name, "{fields}" -> every answer as "Label: value" lines. Same rules as api/form-email. */
export function fillEmail(tpl: string, s: Pick<FormEmailSettings, "form" | "labels">, values: Record<string, unknown>): string {
  return tpl.replace(/\{\s*([A-Za-z0-9_.]+)\s*\}/g, (_m, key: string) => {
    const k = key.replace(/^field\./, "");
    if (k === "form") return s.form;
    if (k === "fields") return Object.keys(values).filter((n) => n !== "company_website").map((n) => `${s.labels[n] ?? n}: ${show(values[n])}`).join("\n");
    return show(values[k]);
  });
}

/** The emails a submission sends (studio preview outbox + tests; the export builds the same ones server-side). */
export function emailsFor(s: FormEmailSettings, values: Record<string, unknown>, at = new Date().toISOString()): Omit<OutboxEmail, "id">[] {
  const out: Omit<OutboxEmail, "id">[] = [];
  for (const to of s.notifyTo) out.push({ at, form: s.form, kind: "notify", to, subject: fillEmail(s.notifySubject, s, values), body: fillEmail(s.notifyBody, s, values) });
  const sender = String(values[s.autoReplyTo] ?? "").trim();
  if (s.autoReply && EMAIL_RE.test(sender)) out.push({ at, form: s.form, kind: "autoReply", to: sender, subject: fillEmail(s.autoReplySubject, s, values), body: fillEmail(s.autoReplyBody, s, values) });
  return out;
}

export function emailsForForm(p: Project, form: string, values: Record<string, unknown>): Omit<OutboxEmail, "id">[] {
  const node = formNodes(p).find((n) => (String(n.props.name ?? "Form") || "Form") === form);
  return node ? emailsFor(formEmailSettings(node), values) : [];
}

const OUTBOX_MAX = 300;
export function addOutbox(p: Project, emails: Omit<OutboxEmail, "id">[]): Project {
  if (!emails.length) return p;
  const fresh = emails.map((e) => ({ id: `mail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, ...e }));
  return { ...p, data: { ...p.data, outbox: [...fresh.reverse(), ...(p.data.outbox ?? [])].slice(0, OUTBOX_MAX) } };
}

export function clearOutbox(p: Project, form?: string): Project {
  return { ...p, data: { ...p.data, outbox: form ? (p.data.outbox ?? []).filter((e) => e.form !== form) : [] } };
}
