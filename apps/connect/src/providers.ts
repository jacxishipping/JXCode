/**
 * OAuth providers Wren Connect knows. A preset only becomes active when its client id + secret are set:
 *   WREN_OAUTH_GOOGLE_CLIENT_ID=…  WREN_OAUTH_GOOGLE_CLIENT_SECRET=…
 * Every field can be overridden (or a brand-new provider added) with env vars:
 *   WREN_OAUTH_<ID>_AUTHORIZE_URL  _TOKEN_URL  _REFRESH_URL  _SCOPES (comma or space)  _NAME  _PKCE=1|0
 *   _TOKEN_AUTH=body|basic  _TOKEN_FORMAT=form|json|query  _EXTRA (authorize params, a=b&c=d)  _SCOPE_SEP
 */

export interface Provider {
  id: string;
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  /** Some providers refresh on their own endpoint (Figma: /v1/oauth/refresh, body is just refresh_token). */
  refreshUrl?: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  /** Forward the PKCE challenge to the provider (Connect checks the verifier itself either way). */
  pkce: boolean;
  /** How the client secret travels to the token endpoint. */
  tokenAuth: "body" | "basic";
  tokenFormat: "form" | "json" | "query";
  /** Extra authorize parameters (offline access, consent prompts). */
  extra: Record<string, string>;
  scopeSep: string;
  /** API hosts /vault/call may reach with this provider's tokens ("*.googleapis.com" style). Empty: none. */
  apiHosts: string[];
  /** Fetched once after sign-in (Mailchimp's data centre); the answer goes back as raw.meta. */
  metaUrl?: string;
  metaAuth?: string;
  /** Extra fields for the token call (Razorpay's mode=live). */
  tokenExtra: Record<string, string>;
  /**
   * "paypal-partner": PayPal has no merchant OAuth for platforms. Sellers onboard through Partner Referrals; Connect
   * then calls PayPal with Wren's own app token plus a PayPal-Auth-Assertion for that seller (never handed out).
   */
  kind: "oauth" | "paypal-partner";
  /** paypal-partner: API base (sandbox override) + Wren's partner merchant id (binds a seller to the sign-in). */
  apiBase?: string;
  partnerId?: string;
  /** Sign-in reply field naming the seller's account (webhooks are routed by it). */
  accountField?: string;
}

type Preset = Partial<Omit<Provider, "id" | "clientId" | "clientSecret">> & { name: string; authorizeUrl: string; tokenUrl: string };
// Payments + backends (v1.0f) join the presets below: Stripe Connect, Razorpay partner OAuth, PayPal partner
// onboarding, Supabase's Management API OAuth. Firebase uses the Google preset with Firebase scopes.

export const PRESETS: Record<string, Preset> = {
  linuxdo: { name: "LINUX DO", authorizeUrl: "https://connect.linux.do/oauth2/authorize", tokenUrl: "https://connect.linux.do/oauth2/token", scopes: [], tokenAuth: "basic", apiHosts: ["connect.linux.do"] },
  google: { name: "Google", authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token", scopes: ["openid", "email", "profile"], pkce: true, extra: { access_type: "offline", prompt: "consent" }, apiHosts: ["*.googleapis.com"] },
  microsoft: { name: "Microsoft", authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token", scopes: ["openid", "email", "profile", "offline_access", "User.Read"], pkce: true, apiHosts: ["graph.microsoft.com"] },
  github: { name: "GitHub", authorizeUrl: "https://github.com/login/oauth/authorize", tokenUrl: "https://github.com/login/oauth/access_token", scopes: ["read:user"], pkce: true, apiHosts: ["api.github.com"] },
  gitlab: { name: "GitLab", authorizeUrl: "https://gitlab.com/oauth/authorize", tokenUrl: "https://gitlab.com/oauth/token", scopes: ["read_user"], pkce: true, apiHosts: ["gitlab.com"] },
  slack: { name: "Slack", authorizeUrl: "https://slack.com/oauth/v2/authorize", tokenUrl: "https://slack.com/api/oauth.v2.access", scopes: ["chat:write", "channels:read"], scopeSep: ",", apiHosts: ["slack.com"] },
  discord: { name: "Discord", authorizeUrl: "https://discord.com/oauth2/authorize", tokenUrl: "https://discord.com/api/oauth2/token", scopes: ["identify", "email"], apiHosts: ["discord.com"] },
  notion: { name: "Notion", authorizeUrl: "https://api.notion.com/v1/oauth/authorize", tokenUrl: "https://api.notion.com/v1/oauth/token", scopes: [], tokenAuth: "basic", tokenFormat: "json", extra: { owner: "user" }, apiHosts: ["api.notion.com"] },
  airtable: { name: "Airtable", authorizeUrl: "https://airtable.com/oauth2/v1/authorize", tokenUrl: "https://airtable.com/oauth2/v1/token", scopes: ["data.records:read", "data.records:write", "schema.bases:read"], pkce: true, tokenAuth: "basic", apiHosts: ["api.airtable.com"] },
  dropbox: { name: "Dropbox", authorizeUrl: "https://www.dropbox.com/oauth2/authorize", tokenUrl: "https://api.dropboxapi.com/oauth2/token", scopes: [], pkce: true, extra: { token_access_type: "offline" }, apiHosts: ["api.dropboxapi.com", "content.dropboxapi.com"] },
  box: { name: "Box", authorizeUrl: "https://account.box.com/api/oauth2/authorize", tokenUrl: "https://api.box.com/oauth2/token", scopes: [], apiHosts: ["api.box.com"] },
  spotify: { name: "Spotify", authorizeUrl: "https://accounts.spotify.com/authorize", tokenUrl: "https://accounts.spotify.com/api/token", scopes: ["user-read-email"], pkce: true, tokenAuth: "basic", apiHosts: ["api.spotify.com"] },
  hubspot: { name: "HubSpot", authorizeUrl: "https://app.hubspot.com/oauth/authorize", tokenUrl: "https://api.hubapi.com/oauth/v1/token", scopes: ["oauth"], apiHosts: ["api.hubapi.com"] },
  salesforce: { name: "Salesforce", authorizeUrl: "https://login.salesforce.com/services/oauth2/authorize", tokenUrl: "https://login.salesforce.com/services/oauth2/token", scopes: ["api", "refresh_token"], pkce: true, apiHosts: ["*.my.salesforce.com"] },
  stripe: { name: "Stripe", authorizeUrl: "https://connect.stripe.com/oauth/authorize", tokenUrl: "https://connect.stripe.com/oauth/token", scopes: ["read_write"], accountField: "stripe_user_id", apiHosts: ["api.stripe.com"] },
  razorpay: { name: "Razorpay", authorizeUrl: "https://auth.razorpay.com/authorize", tokenUrl: "https://auth.razorpay.com/token", scopes: ["read_write"], tokenFormat: "json", tokenExtra: { mode: "live" }, accountField: "razorpay_account_id", apiHosts: ["api.razorpay.com"] },
  paypal: { name: "PayPal", kind: "paypal-partner", authorizeUrl: "https://www.paypal.com/bizsignup/partner/entry", tokenUrl: "https://api-m.paypal.com/v1/oauth2/token", apiBase: "https://api-m.paypal.com", scopes: [], tokenAuth: "basic", apiHosts: ["api-m.paypal.com", "api-m.sandbox.paypal.com"] },
  supabase: { name: "Supabase", authorizeUrl: "https://api.supabase.com/v1/oauth/authorize", tokenUrl: "https://api.supabase.com/v1/oauth/token", scopes: [], pkce: true, tokenAuth: "basic", apiHosts: ["api.supabase.com"] },
  quickbooks: { name: "QuickBooks", authorizeUrl: "https://appcenter.intuit.com/connect/oauth2", tokenUrl: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", scopes: ["com.intuit.quickbooks.accounting"], tokenAuth: "basic", apiHosts: ["quickbooks.api.intuit.com"] },
  xero: { name: "Xero", authorizeUrl: "https://login.xero.com/identity/connect/authorize", tokenUrl: "https://identity.xero.com/connect/token", scopes: ["openid", "profile", "email", "offline_access", "accounting.transactions"], pkce: true, tokenAuth: "basic", apiHosts: ["api.xero.com"] },
  zoho: { name: "Zoho", authorizeUrl: "https://accounts.zoho.com/oauth/v2/auth", tokenUrl: "https://accounts.zoho.com/oauth/v2/token", scopes: ["ZohoCRM.modules.ALL", "ZohoCRM.users.READ"], scopeSep: ",", extra: { access_type: "offline", prompt: "consent" }, apiHosts: ["www.zohoapis.com", "www.zohoapis.in", "www.zohoapis.eu", "www.zohoapis.com.au", "www.zohoapis.jp", "www.zohoapis.ca", "www.zohoapis.sa"] },
  zoom: { name: "Zoom", authorizeUrl: "https://zoom.us/oauth/authorize", tokenUrl: "https://zoom.us/oauth/token", scopes: [], pkce: true, tokenAuth: "basic", apiHosts: ["api.zoom.us"] },
  calendly: { name: "Calendly", authorizeUrl: "https://auth.calendly.com/oauth/authorize", tokenUrl: "https://auth.calendly.com/oauth/token", scopes: ["users:read", "event_types:read", "scheduled_events:read"], pkce: true, apiHosts: ["api.calendly.com"] },
  figma: { name: "Figma", authorizeUrl: "https://www.figma.com/oauth", tokenUrl: "https://api.figma.com/v1/oauth/token", refreshUrl: "https://api.figma.com/v1/oauth/refresh", scopes: ["current_user:read", "file_content:read"], pkce: true, tokenAuth: "basic", apiHosts: ["api.figma.com"] },
  canva: { name: "Canva", authorizeUrl: "https://www.canva.com/api/oauth/authorize", tokenUrl: "https://api.canva.com/rest/v1/oauth/token", scopes: ["design:meta:read", "design:content:read"], pkce: true, tokenAuth: "basic", apiHosts: ["api.canva.com"] },
  linear: { name: "Linear", authorizeUrl: "https://linear.app/oauth/authorize", tokenUrl: "https://api.linear.app/oauth/token", scopes: ["read", "write"], scopeSep: ",", pkce: true, apiHosts: ["api.linear.app"] },
  asana: { name: "Asana", authorizeUrl: "https://app.asana.com/-/oauth_authorize", tokenUrl: "https://app.asana.com/-/oauth_token", scopes: [], pkce: true, apiHosts: ["app.asana.com"] },
  clickup: { name: "ClickUp", authorizeUrl: "https://app.clickup.com/api", tokenUrl: "https://api.clickup.com/api/v2/oauth/token", scopes: [], tokenFormat: "query", apiHosts: ["api.clickup.com"] },
  atlassian: { name: "Jira & Confluence", authorizeUrl: "https://auth.atlassian.com/authorize", tokenUrl: "https://auth.atlassian.com/oauth/token", scopes: ["read:jira-work", "read:jira-user", "offline_access"], tokenFormat: "json", pkce: true, extra: { audience: "api.atlassian.com", prompt: "consent" }, apiHosts: ["api.atlassian.com"] },
  monday: { name: "monday.com", authorizeUrl: "https://auth.monday.com/oauth2/authorize", tokenUrl: "https://auth.monday.com/oauth2/token", scopes: ["boards:read"], apiHosts: ["api.monday.com"] },
  miro: { name: "Miro", authorizeUrl: "https://miro.com/oauth/authorize", tokenUrl: "https://api.miro.com/v1/oauth/token", scopes: [], apiHosts: ["api.miro.com"] },
  mailchimp: { name: "Mailchimp", authorizeUrl: "https://login.mailchimp.com/oauth2/authorize", tokenUrl: "https://login.mailchimp.com/oauth2/token", scopes: [], apiHosts: ["*.api.mailchimp.com", "login.mailchimp.com"], metaUrl: "https://login.mailchimp.com/oauth2/metadata", metaAuth: "OAuth" },
  typeform: { name: "Typeform", authorizeUrl: "https://api.typeform.com/oauth/authorize", tokenUrl: "https://api.typeform.com/oauth/token", scopes: ["forms:read", "responses:read", "offline"], apiHosts: ["api.typeform.com"] },
  webflow: { name: "Webflow", authorizeUrl: "https://webflow.com/oauth/authorize", tokenUrl: "https://api.webflow.com/oauth/access_token", scopes: ["sites:read", "cms:read", "cms:write"], apiHosts: ["api.webflow.com"] },
  intercom: { name: "Intercom", authorizeUrl: "https://app.intercom.com/oauth", tokenUrl: "https://api.intercom.io/auth/eagle/token", scopes: [], apiHosts: ["api.intercom.io"] },
  linkedin: { name: "LinkedIn", authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization", tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken", scopes: ["openid", "profile", "email"], apiHosts: ["api.linkedin.com"] },
  x: { name: "X", authorizeUrl: "https://x.com/i/oauth2/authorize", tokenUrl: "https://api.x.com/2/oauth2/token", scopes: ["tweet.read", "users.read", "offline.access"], pkce: true, tokenAuth: "basic", apiHosts: ["api.x.com"] },
  facebook: { name: "Facebook & Instagram", authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth", tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token", scopes: ["public_profile", "email"], scopeSep: ",", apiHosts: ["graph.facebook.com"] },
  pinterest: { name: "Pinterest", authorizeUrl: "https://www.pinterest.com/oauth/", tokenUrl: "https://api.pinterest.com/v5/oauth/token", scopes: ["boards:read", "pins:read"], scopeSep: ",", tokenAuth: "basic", apiHosts: ["api.pinterest.com"] },
  reddit: { name: "Reddit", authorizeUrl: "https://www.reddit.com/api/v1/authorize", tokenUrl: "https://www.reddit.com/api/v1/access_token", scopes: ["identity"], tokenAuth: "basic", extra: { duration: "permanent" }, apiHosts: ["oauth.reddit.com"] },
  twitch: { name: "Twitch", authorizeUrl: "https://id.twitch.tv/oauth2/authorize", tokenUrl: "https://id.twitch.tv/oauth2/token", scopes: ["user:read:email"], apiHosts: ["api.twitch.tv"] },
  // v1.0n
  vimeo: { name: "Vimeo", authorizeUrl: "https://api.vimeo.com/oauth/authorize", tokenUrl: "https://api.vimeo.com/oauth/access_token", scopes: ["public", "private"], tokenAuth: "basic", apiHosts: ["api.vimeo.com"] },
  pipedrive: { name: "Pipedrive", authorizeUrl: "https://oauth.pipedrive.com/oauth/authorize", tokenUrl: "https://oauth.pipedrive.com/oauth/token", scopes: [], tokenAuth: "basic", apiHosts: ["*.pipedrive.com"] },
  todoist: { name: "Todoist", authorizeUrl: "https://todoist.com/oauth/authorize", tokenUrl: "https://todoist.com/oauth/access_token", scopes: ["data:read_write"], scopeSep: ",", apiHosts: ["api.todoist.com"] },
  square: { name: "Square", authorizeUrl: "https://connect.squareup.com/oauth2/authorize", tokenUrl: "https://connect.squareup.com/oauth2/token", scopes: ["MERCHANT_PROFILE_READ"], tokenFormat: "json", extra: { session: "false" }, accountField: "merchant_id", apiHosts: ["connect.squareup.com"] },
  gumroad: { name: "Gumroad", authorizeUrl: "https://gumroad.com/oauth/authorize", tokenUrl: "https://api.gumroad.com/oauth/token", scopes: ["view_sales"], apiHosts: ["api.gumroad.com"] },
  "constant-contact": { name: "Constant Contact", authorizeUrl: "https://authz.constantcontact.com/oauth2/default/v1/authorize", tokenUrl: "https://authz.constantcontact.com/oauth2/default/v1/token", scopes: ["contact_data", "offline_access"], pkce: true, tokenAuth: "basic", apiHosts: ["api.cc.email"] },
  kit: { name: "Kit", authorizeUrl: "https://app.kit.com/oauth/authorize", tokenUrl: "https://app.kit.com/oauth/token", scopes: ["public"], pkce: true, apiHosts: ["api.kit.com"] },
  klaviyo: { name: "Klaviyo", authorizeUrl: "https://www.klaviyo.com/oauth/authorize", tokenUrl: "https://a.klaviyo.com/oauth/token", scopes: ["profiles:read"], pkce: true, tokenAuth: "basic", apiHosts: ["a.klaviyo.com"] },
  ringcentral: { name: "RingCentral", authorizeUrl: "https://platform.ringcentral.com/restapi/oauth/authorize", tokenUrl: "https://platform.ringcentral.com/restapi/oauth/token", scopes: [], pkce: true, tokenAuth: "basic", apiHosts: ["platform.ringcentral.com"] },
  acuity: { name: "Acuity Scheduling", authorizeUrl: "https://acuityscheduling.com/oauth2/authorize", tokenUrl: "https://acuityscheduling.com/oauth2/token", scopes: ["api-v1"], apiHosts: ["acuityscheduling.com"] },
  huggingface: { name: "Hugging Face", authorizeUrl: "https://huggingface.co/oauth/authorize", tokenUrl: "https://huggingface.co/oauth/token", scopes: ["openid", "profile", "inference-api"], pkce: true, apiHosts: ["router.huggingface.co", "huggingface.co"] },
};
/** Does this host match one of the provider's API hosts ("*.example.com" matches sub-domains only)? */
export function hostAllowed(host: string, hosts: string[]): boolean {
  const h = host.toLowerCase();
  return hosts.some((x) => { const p = x.toLowerCase(); return p.startsWith("*.") ? h.endsWith(p.slice(1)) && h.length > p.length - 1 : h === p; });
}

const split = (v: string) => v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const flag = (v: string | undefined, d: boolean) => (v === undefined ? d : /^(1|true|yes|on)$/i.test(v));

/** Providers with credentials in the environment (presets filled in, or fully custom). */
export function providersFromEnv(env: Record<string, string | undefined>): Record<string, Provider> {
  const out: Record<string, Provider> = {};
  for (const key of Object.keys(env)) {
    const m = /^WREN_OAUTH_([A-Z0-9_]+?)_CLIENT_ID$/.exec(key);
    if (!m) continue;
    const P = `WREN_OAUTH_${m[1]}_`;
    const id = m[1]!.toLowerCase().replace(/_/g, "-");
    const preset = PRESETS[id];
    const clientId = env[key]?.trim(), clientSecret = env[`${P}CLIENT_SECRET`]?.trim();
    const authorizeUrl = env[`${P}AUTHORIZE_URL`]?.trim() || preset?.authorizeUrl;
    const tokenUrl = env[`${P}TOKEN_URL`]?.trim() || preset?.tokenUrl;
    if (!clientId || !clientSecret || !authorizeUrl || !tokenUrl) continue;
    const extra: Record<string, string> = { ...(preset?.extra ?? {}) };
    for (const [k, v] of new URLSearchParams(env[`${P}EXTRA`] ?? "")) extra[k] = v;
    const ta = env[`${P}TOKEN_AUTH`], tf = env[`${P}TOKEN_FORMAT`];
    out[id] = {
      id,
      name: env[`${P}NAME`]?.trim() || preset?.name || id,
      authorizeUrl, tokenUrl, clientId, clientSecret,
      ...((env[`${P}REFRESH_URL`]?.trim() || preset?.refreshUrl) ? { refreshUrl: env[`${P}REFRESH_URL`]?.trim() || preset!.refreshUrl! } : {}),
      scopes: env[`${P}SCOPES`] !== undefined ? split(env[`${P}SCOPES`]!) : [...(preset?.scopes ?? [])],
      pkce: flag(env[`${P}PKCE`], preset?.pkce ?? false),
      tokenAuth: ta === "basic" || ta === "body" ? ta : preset?.tokenAuth ?? "body",
      tokenFormat: tf === "json" || tf === "query" || tf === "form" ? tf : preset?.tokenFormat ?? "form",
      extra,
      scopeSep: env[`${P}SCOPE_SEP`] ?? preset?.scopeSep ?? " ",
      tokenExtra: Object.fromEntries(new URLSearchParams(env[`${P}TOKEN_EXTRA`] ?? new URLSearchParams(preset?.tokenExtra ?? {}).toString())),
      kind: env[`${P}KIND`] === "paypal-partner" || (env[`${P}KIND`] === undefined && preset?.kind === "paypal-partner") ? "paypal-partner" : "oauth",
      ...((env[`${P}API_BASE`]?.trim() || preset?.apiBase) ? { apiBase: (env[`${P}API_BASE`]?.trim() || preset!.apiBase!).replace(/\/+$/, "") } : {}),
      ...(preset?.accountField ? { accountField: preset.accountField } : {}),
      ...(env[`${P}PARTNER_ID`]?.trim() ? { partnerId: env[`${P}PARTNER_ID`]!.trim() } : {}),
      apiHosts: env[`${P}API_HOSTS`] !== undefined ? split(env[`${P}API_HOSTS`]!) : [...(preset?.apiHosts ?? [])],
      ...((env[`${P}META_URL`]?.trim() || preset?.metaUrl) ? { metaUrl: env[`${P}META_URL`]?.trim() || preset!.metaUrl!, metaAuth: env[`${P}META_AUTH`]?.trim() || preset?.metaAuth || "Bearer" } : {}),
    };
  }
  return out;
}
