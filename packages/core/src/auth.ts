import { createNode } from "./ops.ts";
import { toKey, uniqueKey } from "./model.ts";
import type { AuthBackend, AuthConfig, AuthProviderId, Node, Page, PageAccess, Project, Step, TestUser } from "./types.ts";

/**
 * Users + sign-in (v0.7b). OAuth first: people sign in with an account they already have
 * (Google, Apple, GitHub, Microsoft…). Email + password, magic links, email codes and phone codes are fallbacks.
 */

export interface ProviderInfo {
  id: AuthProviderId;
  label: string;
  /** Supabase provider id. */
  supabase: string;
  /** Firebase: built-in provider, or a custom OIDC provider ("oidc.<id>", needs Identity Platform). */
  firebase: "native" | "oidc";
}

export const AUTH_PROVIDERS: ProviderInfo[] = [
  { id: "google", label: "Google", supabase: "google", firebase: "native" },
  { id: "apple", label: "Apple", supabase: "apple", firebase: "native" },
  { id: "github", label: "GitHub", supabase: "github", firebase: "native" },
  { id: "microsoft", label: "Microsoft", supabase: "azure", firebase: "native" },
  { id: "facebook", label: "Facebook", supabase: "facebook", firebase: "native" },
  { id: "x", label: "X", supabase: "twitter", firebase: "native" },
  { id: "discord", label: "Discord", supabase: "discord", firebase: "oidc" },
  { id: "linkedin", label: "LinkedIn", supabase: "linkedin_oidc", firebase: "oidc" },
  { id: "slack", label: "Slack", supabase: "slack_oidc", firebase: "oidc" },
  { id: "gitlab", label: "GitLab", supabase: "gitlab", firebase: "oidc" },
  { id: "spotify", label: "Spotify", supabase: "spotify", firebase: "oidc" },
  { id: "twitch", label: "Twitch", supabase: "twitch", firebase: "oidc" },
];
export const providerInfo = (id: string) => AUTH_PROVIDERS.find((p) => p.id === id);

/**
 * Wren Sign-in (v1.0g-2): with a one-click Supabase / Firebase connection, these sign in through Wren Connect with
 * no provider setup. "idtoken": the backend takes the provider's ID token itself; "server": the app's server swaps
 * Wren's identity token for a session (GitHub on Supabase). null: that backend can't take it from outside.
 */
export type BrokerRoute = "idtoken" | "server";
const BROKER: Record<AuthBackend, Partial<Record<AuthProviderId, BrokerRoute>>> = {
  supabase: { google: "idtoken", microsoft: "idtoken", github: "server" },
  firebase: { google: "idtoken" },
};
export const brokerRoute = (backend: AuthBackend, id: AuthProviderId): BrokerRoute | null => BROKER[backend]?.[id] ?? null;

/** Combinations that can't work at all (Firebase won't take Microsoft sign-ins from outside it). */
export function providerBlocked(backend: AuthBackend, id: AuthProviderId): string | null {
  if (backend === "firebase" && id === "microsoft") return "Firebase doesn't accept Microsoft sign-ins from JXCode Connect. Use Supabase for Microsoft.";
  return null;
}

/**
 * The builder's own Google login (v1.0h): the Google Cloud project holding it, once it's set up. Firebase apps use
 * their Firebase project; Supabase apps get a small Google project of their own ("<App> login").
 */
export function ownGoogle(p: Project): { project: string; client: string } | null {
  const c = p.auth?.config;
  return c?.ownGoogle && c.ownGoogleClient ? { project: c.ownGoogle, client: c.ownGoogleClient } : null;
}

/** Sign-in buttons that go through Wren for this project (empty when the backend isn't one-click). */
export function brokered(p: Project): AuthProviderId[] {
  const a = p.auth;
  if (!a?.config.connectUrl) return [];
  // wrenSignin: the buttons Wren set up in the backend (absent = all it can do).
  const ok = a.config.wrenSignin !== undefined ? new Set(a.config.wrenSignin.split(",")) : null;
  // "Use my own Google login": Google signs in with the builder's own Google project (their app's name on the screen).
  return a.providers.filter((id) => brokerRoute(a.backend, id) && (!ok || ok.has(id)) && !(id === "google" && ownGoogle(p)));
}

export type FallbackMethod = keyof AuthConfig["fallback"];
export const FALLBACKS: { id: FallbackMethod; label: string; description: string }[] = [
  { id: "password", label: "Email + password", description: "Classic sign up and sign in, with password reset." },
  { id: "magicLink", label: "Magic link", description: "We email a one-tap sign-in link. No password." },
  { id: "emailCode", label: "Email code", description: "We email a 6-digit code to type in." },
  { id: "phone", label: "Phone code", description: "We text a 6-digit code (SMS)." },
];

export interface BackendInfo {
  id: AuthBackend;
  label: string;
  /** Public client settings the app needs. */
  fields: { key: string; label: string; placeholder: string; env: string }[];
  supports: Record<FallbackMethod, boolean>;
  /** Where OAuth providers are switched on. */
  console: string;
}

export const AUTH_BACKENDS: BackendInfo[] = [
  { id: "supabase", label: "Supabase", console: "Supabase dashboard → Authentication → Providers",
    fields: [
      { key: "url", label: "Project URL", placeholder: "https://abcd1234.supabase.co", env: "VITE_SUPABASE_URL" },
      { key: "anonKey", label: "Anon public key", placeholder: "eyJhbGciOi…", env: "VITE_SUPABASE_ANON_KEY" },
    ],
    supports: { password: true, magicLink: true, emailCode: true, phone: true } },
  { id: "firebase", label: "Firebase", console: "Firebase console → Authentication → Sign-in method",
    fields: [
      { key: "apiKey", label: "API key", placeholder: "AIzaSy…", env: "VITE_FIREBASE_API_KEY" },
      { key: "authDomain", label: "Auth domain", placeholder: "my-app.firebaseapp.com", env: "VITE_FIREBASE_AUTH_DOMAIN" },
      { key: "projectId", label: "Project ID", placeholder: "my-app", env: "VITE_FIREBASE_PROJECT_ID" },
      { key: "appId", label: "App ID", placeholder: "1:123:web:abc", env: "VITE_FIREBASE_APP_ID" },
    ],
    supports: { password: true, magicLink: true, emailCode: false, phone: true } },
];
export const backendInfo = (id: AuthBackend) => AUTH_BACKENDS.find((b) => b.id === id)!;

export function defaultAuth(): AuthConfig {
  return {
    enabled: true,
    backend: "supabase",
    config: {},
    providers: ["google", "github", "microsoft"],
    fallback: { password: false, magicLink: true, emailCode: false, phone: false },
    allowSignUp: true,
    roles: ["member", "admin"],
    defaultRole: "member",
    signInRoute: "/sign-in",
    afterSignIn: "/",
    afterSignOut: "/",
    resetRoute: "",
    testUsers: [
      { id: "u-ada", name: "Ada Lovelace", email: "ada@example.com", role: "admin" },
      { id: "u-alan", name: "Alan Turing", email: "alan@example.com", role: "member" },
    ],
  };
}

export const authOn = (p: Project) => !!p.auth?.enabled;

/** Turn sign-in on/off. Turning it on the first time sets sensible defaults. */
export function setAuthEnabled(p: Project, enabled: boolean): Project {
  return { ...p, auth: { ...(p.auth ?? defaultAuth()), enabled } };
}

export function updateAuth(p: Project, patch: Partial<AuthConfig>): Project {
  const next = { ...(p.auth ?? defaultAuth()), ...patch };
  // Switching backends drops buttons the new one can't do (Microsoft on Firebase).
  next.providers = next.providers.filter((id) => !providerBlocked(next.backend, id));
  return { ...p, auth: next };
}

export function setAuthConfigValue(p: Project, key: string, value: string): Project {
  const a = p.auth ?? defaultAuth();
  const config = { ...a.config };
  if (value.trim()) config[key] = value.trim(); else delete config[key];
  return { ...p, auth: { ...a, config } };
}

/** Keeps the canonical provider order. */
export function toggleProvider(p: Project, id: AuthProviderId, on: boolean): Project {
  const a = p.auth ?? defaultAuth();
  const set = new Set(a.providers);
  if (on && providerBlocked(a.backend, id)) return p;
  if (on) set.add(id); else set.delete(id);
  return { ...p, auth: { ...a, providers: AUTH_PROVIDERS.map((x) => x.id).filter((x) => set.has(x)) } };
}

export function setFallback(p: Project, id: FallbackMethod, on: boolean): Project {
  const a = p.auth ?? defaultAuth();
  return { ...p, auth: { ...a, fallback: { ...a.fallback, [id]: on } } };
}

/** Public settings filled in? Otherwise exported apps run demo sign-in. */
export function authConnected(p: Project): { connected: boolean; missing: string[] } {
  const a = p.auth;
  if (!a) return { connected: false, missing: [] };
  const missing = backendInfo(a.backend).fields.filter((f) => !a.config[f.key]?.trim()).map((f) => f.label);
  return { connected: missing.length === 0, missing };
}

/** Fallbacks the chosen backend can actually do. */
export function activeFallbacks(a: AuthConfig): FallbackMethod[] {
  const sup = backendInfo(a.backend).supports;
  return FALLBACKS.map((f) => f.id).filter((m) => a.fallback[m] && sup[m]);
}

// ---------------- roles ----------------

/** "Content editor" -> "content-editor" */
export const roleKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);

export function addRole(p: Project, name: string): { project: Project; role: string } {
  const a = p.auth ?? defaultAuth();
  const role = uniqueKey(roleKey(name) || "role", a.roles);
  return { project: { ...p, auth: { ...a, roles: [...a.roles, role] } }, role };
}

const renameInRules = (rules: { source: string; op: string; value?: string }[] | undefined, from: string, to: string) =>
  rules?.map((r) => (r.source === "user.role" && r.value === from ? { ...r, value: to } : r));

function mapNodes(n: Node, fn: (n: Node) => Node): Node {
  const m = fn(n);
  return m.children ? { ...m, children: m.children.map((c) => mapNodes(c, fn)) } : m;
}
function mapStepsDeep(steps: Step[], fn: (s: Step) => Step): Step[] {
  return steps.map((s) => {
    const x = fn(s);
    if (x.kind === "if") return { ...x, then: mapStepsDeep(x.then, fn), else: mapStepsDeep(x.else, fn) };
    if (x.kind === "repeat") return { ...x, steps: mapStepsDeep(x.steps, fn) };
    if ((x.kind === "apiRequest" || x.kind === "mcpTool" || x.kind === "checkout") && x.onError) return { ...x, onError: mapStepsDeep(x.onError, fn) };
    return x;
  });
}

/** Renames a role everywhere: page access, test users, default role and "user.role is …" rules. */
export function renameRole(p: Project, from: string, toName: string): Project {
  const a = p.auth;
  if (!a || !a.roles.includes(from)) return p;
  const to = roleKey(toName);
  if (!to || to === from || a.roles.includes(to)) return p;
  const pages = p.pages.map((pg) => ({
    ...pg,
    access: pg.access ? { ...pg.access, roles: pg.access.roles?.map((r) => (r === from ? to : r)) } : undefined,
    root: mapNodes(pg.root, (n) => (n.visibleIf ? { ...n, visibleIf: renameInRules(n.visibleIf, from, to) as Node["visibleIf"] } : n)),
  }));
  const actions = p.logic.actions.map((ac) => ({ ...ac, steps: mapStepsDeep(ac.steps, (s) => (s.kind === "if" ? { ...s, rules: renameInRules(s.rules, from, to) as typeof s.rules } : s)) }));
  return {
    ...p, pages, logic: { ...p.logic, actions },
    components: p.components?.map((c) => ({ ...c, root: mapNodes(c.root, (n) => (n.visibleIf ? { ...n, visibleIf: renameInRules(n.visibleIf, from, to) as Node["visibleIf"] } : n)) })),
    auth: {
      ...a,
      roles: a.roles.map((r) => (r === from ? to : r)),
      defaultRole: a.defaultRole === from ? to : a.defaultRole,
      testUsers: a.testUsers.map((u) => (u.role === from ? { ...u, role: to } : u)),
    },
  };
}

/** Removes a role: pages only that role could open become members-only, its test users fall back to the default role. */
export function removeRole(p: Project, role: string): Project {
  const a = p.auth;
  if (!a || !a.roles.includes(role) || a.roles.length <= 1) return p;
  const roles = a.roles.filter((r) => r !== role);
  const defaultRole = a.defaultRole === role ? roles[0]! : a.defaultRole;
  return {
    ...p,
    pages: p.pages.map((pg) => (pg.access?.roles?.includes(role) ? { ...pg, access: { roles: pg.access.roles.filter((r) => r !== role) } } : pg)),
    auth: { ...a, roles, defaultRole, testUsers: a.testUsers.map((u) => (u.role === role ? { ...u, role: defaultRole } : u)) },
  };
}

// ---------------- pages ----------------

/** undefined = everyone; {} / {roles: []} = any signed-in member; {roles: [...]} = only those roles. */
export function setPageAccess(p: Project, pageId: string, access: PageAccess | undefined): Project {
  return { ...p, pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, access: access ? { roles: access.roles?.length ? [...access.roles] : [] } : undefined } : pg)) };
}

export function accessLabel(pg: Page): string {
  if (!pg.access) return "Everyone";
  return pg.access.roles?.length ? `Only ${pg.access.roles.join(", ")}` : "Signed-in members";
}

/** Same rule the runtime uses: can this person open the page? */
export function canOpenPage(pg: Page, user: { role: string } | null): boolean {
  if (!pg.access) return true;
  if (!user) return false;
  return !pg.access.roles?.length || pg.access.roles.includes(user.role);
}

// ---------------- test users ----------------

export function addTestUser(p: Project, u: Partial<Omit<TestUser, "id">> = {}): { project: Project; id: string } {
  const a = p.auth ?? defaultAuth();
  const n = a.testUsers.length + 1;
  const id = uniqueKey(`u-${toKey(u.name ?? `tester ${n}`, "user")}`, a.testUsers.map((x) => x.id));
  const user: TestUser = { id, name: u.name ?? `Tester ${n}`, email: u.email ?? `tester${n}@example.com`, role: u.role && a.roles.includes(u.role) ? u.role : a.defaultRole, ...(u.avatar ? { avatar: u.avatar } : {}) };
  return { project: { ...p, auth: { ...a, testUsers: [...a.testUsers, user] } }, id };
}

export function updateTestUser(p: Project, id: string, patch: Partial<Omit<TestUser, "id">>): Project {
  const a = p.auth;
  if (!a) return p;
  return { ...p, auth: { ...a, testUsers: a.testUsers.map((u) => (u.id === id ? { ...u, ...patch } : u)) } };
}

export function removeTestUser(p: Project, id: string): Project {
  const a = p.auth;
  if (!a) return p;
  return { ...p, auth: { ...a, testUsers: a.testUsers.filter((u) => u.id !== id) } };
}

// ---------------- blocks + pages ----------------

export const AUTH_BLOCK_TYPES = new Set(["block.signIn", "block.account", "block.resetPassword", "element.userMenu"]);

function* nodesOf(p: Project): Generator<{ node: Node; page?: Page }> {
  for (const pg of p.pages) { const st = [pg.root]; while (st.length) { const n = st.pop()!; yield { node: n, page: pg }; st.push(...(n.children ?? [])); } }
  for (const c of p.components ?? []) { const st = [c.root]; while (st.length) { const n = st.pop()!; yield { node: n }; st.push(...(n.children ?? [])); } }
}

/** Layers that need sign-in turned on (auth blocks + navbars showing the user menu). */
export function authLayers(p: Project): Node[] {
  return [...nodesOf(p)].map((x) => x.node).filter((n) => AUTH_BLOCK_TYPES.has(n.type) || (n.type === "block.navbar" && n.props.showAccount === true));
}

/** Page that holds a block of this type (its route), if any. */
export function routeWith(p: Project, type: string): string | undefined {
  return p.pages.find((pg) => { const st = [pg.root]; while (st.length) { const n = st.pop()!; if (n.type === type) return true; st.push(...(n.children ?? [])); } return false; })?.route;
}

const authSection = (name: string, child: Node): Node => {
  const card = createNode("layout.stack", { style: { direction: "column", align: "stretch", maxWidth: 440, width: "100%", alignSelf: "center" }, children: [child] });
  const sec = createNode("layout.section", { style: { paddingY: "space.8", paddingX: "space.5", minHeight: "70vh", justify: "center" }, children: [card] });
  sec.name = name;
  return sec;
};

const pageOf = (name: string, route: string, child: Node, title: string): Page => {
  const root = createNode("layout.stack", { style: { direction: "column", gap: "space.0" }, children: [authSection(name, child)] });
  root.name = name;
  return { id: `page-${toKey(name, "page").replace(/_/g, "-")}-${Math.random().toString(36).slice(2, 7)}`, name, route, root, meta: { title } };
};

/**
 * Adds Sign in, Account and Reset password pages (skipping ones that already exist),
 * points the sign-in settings at them and makes Account members-only.
 */
export function addAuthPages(p: Project): { project: Project; added: string[] } {
  let next: Project = p.auth?.enabled ? p : setAuthEnabled(p, true);
  const a = next.auth!;
  const added: string[] = [];
  const taken = new Set(next.pages.map((pg) => pg.route));
  const pages = [...next.pages];
  const free = (r: string) => { let route = r, i = 2; while (taken.has(route)) route = `${r}-${i++}`; taken.add(route); return route; };
  let signIn = routeWith(next, "block.signIn");
  if (!signIn) {
    signIn = free("/sign-in");
    pages.push(pageOf("Sign in", signIn, createNode("block.signIn", {}), `Sign in | ${next.name}`));
    added.push("Sign in");
  }
  let reset = routeWith(next, "block.resetPassword");
  if (!reset) {
    reset = free("/reset-password");
    pages.push(pageOf("Reset password", reset, createNode("block.resetPassword", {}), `Reset password | ${next.name}`));
    added.push("Reset password");
  }
  let account = routeWith(next, "block.account");
  if (!account) {
    account = free("/account");
    const pg = pageOf("Account", account, createNode("block.account", {}), `Your account | ${next.name}`);
    pg.access = { roles: [] };
    pages.push(pg);
    added.push("Account");
  }
  next = { ...next, pages, auth: { ...a, signInRoute: signIn, resetRoute: reset } };
  return { project: next, added };
}
