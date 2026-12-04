import type { Project, PushConfig, PushTopic, Step } from "./types.ts";

/**
 * v1.1k-3 push notifications. The app's own server (api/push/*) keeps device tokens and sends through
 * Expo (React Native), APNs (iOS), FCM (Android) or Web Push (websites). Nothing here holds a secret.
 */
export const PUSH_DEFAULTS: PushConfig = {
  enabled: false, askAt: "step", topics: [], web: true,
  orders: { enabled: true, title: "Order confirmed", body: "Thanks! Order {order} for {total} is paid." },
};
export const pushOf = (p: Pick<Project, "push">): PushConfig => ({ ...PUSH_DEFAULTS, ...(p.push ?? {}), orders: { ...PUSH_DEFAULTS.orders, ...(p.push?.orders ?? {}) }, topics: p.push?.topics ?? [] });
export function setPush(p: Project, patch: Partial<PushConfig>): Project { return { ...p, push: { ...pushOf(p), ...patch } }; }

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
/** Topic ids are short and URL-safe ("Weekly deals" → "weekly-deals"). */
export function addPushTopic(p: Project, label: string, auto = false): Project {
  const base = slug(label) || "topic";
  const taken = new Set(pushOf(p).topics.map((t) => t.id));
  let id = base, i = 2;
  while (taken.has(id)) id = `${base}-${i++}`;
  return setPush(p, { topics: [...pushOf(p).topics, { id, label: label.trim() || id, auto }] });
}
export const updatePushTopic = (p: Project, id: string, patch: Partial<Omit<PushTopic, "id">>): Project => setPush(p, { topics: pushOf(p).topics.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
export const removePushTopic = (p: Project, id: string): Project => setPush(p, { topics: pushOf(p).topics.filter((t) => t.id !== id) });

function stepsUse(steps: Step[] | undefined): boolean {
  for (const s of steps ?? []) {
    if (s.kind === "enablePush" || s.kind === "disablePush") return true;
    const kids = [(s as { then?: Step[] }).then, (s as { else?: Step[] }).else, (s as { steps?: Step[] }).steps, (s as { onError?: Step[] }).onError];
    if (kids.some((k) => stepsUse(k))) return true;
  }
  return false;
}
/** Push is on when switched on in Settings, or when any action has an Enable push step. */
export const pushOn = (p: Project): boolean => pushOf(p).enabled || p.logic.actions.some((a) => stepsUse(a.steps));
/** Phones ask on first open only when the setting says so (and push is on). */
export const pushAsksAtLaunch = (p: Project): boolean => pushOn(p) && pushOf(p).askAt === "launch";
/** Topics every device joins when it registers. */
export const autoTopics = (p: Project): string[] => pushOf(p).topics.filter((t) => t.auto).map((t) => t.id);

/** "{order}", "{total}", "{name}" etc. filled from plain values (server side + previews). */
export const fillPush = (tpl: string, values: Record<string, unknown>): string => tpl.replace(/\{\s*([A-Za-z0-9_]+)\s*\}/g, (_m, k: string) => (values[k] == null ? "" : String(values[k])));

/** What the native apps need inside wren-bundle.json. */
export function pushBundle(p: Project): { launch: boolean; topics: string[] } | undefined {
  return pushOn(p) ? { launch: pushAsksAtLaunch(p), topics: autoTopics(p) } : undefined;
}

/** A message someone sends from the studio, MCP or a server event. */
export interface PushMessage { title: string; body?: string; /** A page in the app ("/orders") or a full https link. */ url?: string; topic?: string; user?: string; email?: string; data?: Record<string, string> }
export function pushMessageProblem(m: Partial<PushMessage>): string | null {
  if (!String(m.title ?? "").trim()) return "Give the notification a title";
  if (String(m.title).length > 120) return "Keep the title under 120 characters";
  if (String(m.body ?? "").length > 1000) return "Keep the message under 1,000 characters";
  if (m.url && !/^\/[^\s]*$|^https:\/\/[^\s]+$/.test(m.url)) return "Links are a page (/orders) or an https address";
  return null;
}

/** The token table in your Supabase project (safe to run again). Only the server (service key) can touch it. */
export const PUSH_SQL = `-- Wren push notifications: one row per phone / browser that said yes.
create table if not exists public.wren_push_tokens (
  token text primary key,
  kind text not null check (kind in ('expo', 'apns', 'fcm', 'web')),
  platform text not null default '',
  user_id text,
  email text,
  topics text[] not null default '{}',
  sandbox boolean not null default false,
  sub jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists wren_push_tokens_user on public.wren_push_tokens (user_id);
create index if not exists wren_push_tokens_email on public.wren_push_tokens (email);
create index if not exists wren_push_tokens_topics on public.wren_push_tokens using gin (topics);
alter table public.wren_push_tokens enable row level security;
-- No policies: browsers and apps can't read or write it; api/push does, with the service key.
`;

/** Server-side settings for api/push (no secrets: those are env vars). */
export interface PushServerConfig {
  name: string; topics: string[]; auto: string[]; store: "supabase" | "connect"; connectUrl?: string;
  auth?: { backend: "supabase" | "firebase"; url?: string; anonKey?: string; apiKey?: string };
  apns?: { bundleId: string }; fcm?: { project: string; wrenKeyEnv?: string }; web?: { publicKey: string };
  orders?: { title: string; body: string };
}
