import type { ApiEndpoint, ApiParam, IntegrationRef, Project } from "./types.ts";
import type { IntegrationCategory } from "./integrations.ts";
import { newId } from "./walk.ts";

/**
 * v1.0d one-click integrations. Wren registers one OAuth app per service (client secrets live only on Wren
 * Connect), so a user presses Connect, approves, and is done: no developer portals, no keys, no env vars.
 * Each service comes with ready saved requests. Tokens: the studio keeps them on the device; published apps get
 * fresh ones from Wren Connect's token vault with one per-connection app key that the export fills in itself.
 */

export interface OneClickRequest { name: string; method: ApiEndpoint["method"]; path: string; params?: ApiParam[]; query?: { key: string; value: string }[]; body?: string; itemsPath?: string }
export interface OneClick {
  id: string;
  name: string;
  category: IntegrationCategory;
  color: string;
  glyph: string;
  description: string;
  /** Wren Connect provider preset (one OAuth app can serve several services, e.g. Google). */
  provider: string;
  scopes: string[];
  baseUrl: string;
  /** Base URL from the sign-in reply: a field (Zoho api_domain) or Connect's metadata call (Mailchimp data centre, raw.meta). Must match `pattern`. */
  baseFrom?: { field: string; suffix: string; pattern: string };
  /** Who you signed in as, straight from the sign-in reply (Slack team, Notion workspace). */
  accountFrom?: string;
  headers?: { key: string; value: string }[];
  /** Who you signed in as (shown in the studio). */
  account?: { path: string; field: string };
  requests: OneClickRequest[];
  /** Public values from the sign-in reply kept on the connection (Razorpay's public token, Stripe's account id). */
  keep?: Record<string, string>;
  /** Where it's used: payments (Store), a sign-in + database backend (Users), or a plain integration. */
  role?: "payment" | "backend";
}

const p = (key: string, type: ApiParam["type"] = "string", required = true, example?: string): ApiParam => ({ key, type, ...(required ? { required } : {}), ...(example ? { example } : {}) });
const G = "https://www.googleapis.com/auth/";

/** Every service Wren Connect can sign in to. */
export const ONE_CLICK_ALL: OneClick[] = [
  { id: "google-sheets", name: "Google Sheets", category: "data", color: "#1E8E3E", glyph: "▦", provider: "google", scopes: ["openid", "email", `${G}spreadsheets`], baseUrl: "https://sheets.googleapis.com/v4",
    description: "Read rows into lists, add rows from forms and actions.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Read rows", method: "GET", path: "/spreadsheets/{sheetId}/values/{range}", params: [p("sheetId"), p("range", "string", true, "Sheet1!A1:F100")], itemsPath: "values" },
      { name: "Add a row", method: "POST", path: "/spreadsheets/{sheetId}/values/{range}:append", params: [p("sheetId"), p("range", "string", true, "Sheet1!A1"), p("values", "string", true, '["Ada", "ada@example.com"]')], query: [{ key: "valueInputOption", value: "USER_ENTERED" }], body: '{"values": [{values}]}' },
    ] },
  { id: "google-calendar", name: "Google Calendar", category: "scheduling", color: "#1A73E8", glyph: "31", provider: "google", scopes: ["openid", "email", `${G}calendar.events`], baseUrl: "https://www.googleapis.com/calendar/v3",
    description: "Show upcoming events, book slots into your calendar.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Upcoming events", method: "GET", path: "/calendars/primary/events", query: [{ key: "singleEvents", value: "true" }, { key: "orderBy", value: "startTime" }, { key: "timeMin", value: "{from}" }, { key: "maxResults", value: "20" }], params: [p("from", "string", true, "2026-11-06T00:00:00Z")], itemsPath: "items" },
      { name: "Book an event", method: "POST", path: "/calendars/primary/events", params: [p("title"), p("start", "string", true, "2026-11-10T10:00:00+05:30"), p("end", "string", true, "2026-11-10T10:30:00+05:30"), p("email", "string", false)], body: '{"summary": "{title}", "start": {"dateTime": "{start}"}, "end": {"dateTime": "{end}"}, "attendees": [{"email": "{email}"}]}' },
    ] },
  { id: "gmail", name: "Gmail", category: "email", color: "#C5221F", glyph: "M", provider: "google", scopes: ["openid", "email", `${G}gmail.send`], baseUrl: "https://gmail.googleapis.com/gmail/v1",
    description: "Send email from your own Gmail: form notifications, receipts, replies.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "Send email", method: "POST", path: "/users/me/messages/send", params: [p("raw", "string", true, "base64url RFC 822 message")], body: '{"raw": "{raw}"}' }] },
  { id: "google-drive", name: "Google Drive", category: "storage", color: "#188038", glyph: "△", provider: "google", scopes: ["openid", "email", `${G}drive.file`], baseUrl: "https://www.googleapis.com/drive/v3",
    description: "List the files your app made, share them.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "List files", method: "GET", path: "/files", query: [{ key: "pageSize", value: "50" }, { key: "fields", value: "files(id,name,mimeType,webViewLink,modifiedTime)" }], itemsPath: "files" }] },
  { id: "ga4", name: "Google Analytics", category: "analytics", color: "#E37400", glyph: "GA", provider: "google", scopes: ["openid", "email", `${G}analytics.readonly`], baseUrl: "https://analyticsadmin.googleapis.com/v1beta",
    description: "Pick your GA4 property after signing in: page views + events go in automatically, and your app can read its own numbers.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "Properties", method: "GET", path: "/accountSummaries", itemsPath: "accountSummaries" },
      { name: "Web streams", method: "GET", path: "/{property}/dataStreams", params: [p("property", "string", true, "properties/123456789")], itemsPath: "dataStreams" },
    ] },
  { id: "outlook", name: "Outlook", category: "email", color: "#0F6CBD", glyph: "O", provider: "microsoft", scopes: ["openid", "email", "offline_access", "User.Read", "Mail.Send", "Calendars.ReadWrite"], baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Send mail and book meetings from your Microsoft 365 or Outlook.com account.", account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Send email", method: "POST", path: "/me/sendMail", params: [p("to"), p("subject"), p("text")], body: '{"message": {"subject": "{subject}", "body": {"contentType": "Text", "content": "{text}"}, "toRecipients": [{"emailAddress": {"address": "{to}"}}]}}' },
      { name: "Upcoming events", method: "GET", path: "/me/events", query: [{ key: "$top", value: "20" }, { key: "$orderby", value: "start/dateTime" }], itemsPath: "value" },
    ] },
  { id: "onedrive-excel", name: "Excel (OneDrive)", category: "data", color: "#107C41", glyph: "X", provider: "microsoft", scopes: ["openid", "email", "offline_access", "Files.ReadWrite"], baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Read and add rows to an Excel table in your OneDrive.", account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Read table rows", method: "GET", path: "/me/drive/items/{fileId}/workbook/tables/{table}/rows", params: [p("fileId"), p("table", "string", true, "Table1")], itemsPath: "value" },
      { name: "Add a row", method: "POST", path: "/me/drive/items/{fileId}/workbook/tables/{table}/rows", params: [p("fileId"), p("table", "string", true, "Table1"), p("values", "string", true, '["Ada", 3]')], body: '{"values": [{values}]}' },
    ] },
  { id: "notion", name: "Notion", category: "data", color: "#2F3437", glyph: "N", provider: "notion", scopes: [], accountFrom: "workspace_name", baseUrl: "https://api.notion.com/v1", headers: [{ key: "Notion-Version", value: "2022-06-28" }],
    description: "Use a Notion database as your CMS, add pages from forms.",
    requests: [
      { name: "Query a database", method: "POST", path: "/databases/{databaseId}/query", params: [p("databaseId")], body: "{}", itemsPath: "results" },
      { name: "Add a page", method: "POST", path: "/pages", params: [p("databaseId"), p("title")], body: '{"parent": {"database_id": "{databaseId}"}, "properties": {"Name": {"title": [{"text": {"content": "{title}"}}]}}}' },
    ] },
  { id: "slack", name: "Slack", category: "chat", color: "#4A154B", glyph: "#", provider: "slack", scopes: ["chat:write", "channels:read"], accountFrom: "team.name", baseUrl: "https://slack.com/api",
    description: "Post to a channel when someone signs up, orders or fills a form.",
    requests: [
      { name: "Post a message", method: "POST", path: "/chat.postMessage", params: [p("channel", "string", true, "#general"), p("text")], body: '{"channel": "{channel}", "text": "{text}"}' },
      { name: "Channels", method: "GET", path: "/conversations.list", itemsPath: "channels" },
    ] },
  { id: "airtable", name: "Airtable", category: "data", color: "#2D7FF9", glyph: "A", provider: "airtable", scopes: ["data.records:read", "data.records:write", "schema.bases:read"], baseUrl: "https://api.airtable.com/v0",
    description: "Records in, records out: lists, forms, dashboards.",
    requests: [
      { name: "List records", method: "GET", path: "/{baseId}/{table}", params: [p("baseId"), p("table")], query: [{ key: "pageSize", value: "100" }], itemsPath: "records" },
      { name: "Add a record", method: "POST", path: "/{baseId}/{table}", params: [p("baseId"), p("table"), p("fields", "string", true, '{"Name": "Ada"}')], body: '{"fields": {fields}}' },
    ] },
  { id: "hubspot", name: "HubSpot", category: "crm", color: "#FF5C35", glyph: "H", provider: "hubspot", scopes: ["crm.objects.contacts.read", "crm.objects.contacts.write"], baseUrl: "https://api.hubapi.com",
    description: "Every signup or lead lands in your CRM as a contact.",
    requests: [
      { name: "Add a contact", method: "POST", path: "/crm/v3/objects/contacts", params: [p("email"), p("name", "string", false)], body: '{"properties": {"email": "{email}", "firstname": "{name}"}}' },
      { name: "Contacts", method: "GET", path: "/crm/v3/objects/contacts", query: [{ key: "limit", value: "50" }], itemsPath: "results" },
    ] },
  { id: "mailchimp", name: "Mailchimp", category: "email", color: "#C99A2E", glyph: "✉", provider: "mailchimp", scopes: [], baseUrl: "https://us1.api.mailchimp.com/3.0", baseFrom: { field: "meta.api_endpoint", suffix: "/3.0", pattern: "^https://[a-z0-9]+\\.api\\.mailchimp\\.com$" }, accountFrom: "meta.login.email",
    description: "Newsletter signups go straight into your audience.",
    requests: [
      { name: "Audiences", method: "GET", path: "/lists", itemsPath: "lists" },
      { name: "Subscribe", method: "POST", path: "/lists/{listId}/members", params: [p("listId"), p("email")], body: '{"email_address": "{email}", "status": "subscribed"}' },
    ] },
  { id: "calendly", name: "Calendly", category: "scheduling", color: "#006BFF", glyph: "C", provider: "calendly", scopes: ["users:read", "event_types:read", "scheduled_events:read"], baseUrl: "https://api.calendly.com",
    description: "Show your event types and upcoming bookings.", account: { path: "https://api.calendly.com/users/me", field: "resource.email" },
    requests: [
      { name: "Me", method: "GET", path: "/users/me" },
      { name: "Event types", method: "GET", path: "/event_types", params: [p("user", "string", true, "https://api.calendly.com/users/…")], query: [{ key: "user", value: "{user}" }], itemsPath: "collection" },
      { name: "Upcoming bookings", method: "GET", path: "/scheduled_events", params: [p("user", "string", true, "https://api.calendly.com/users/…")], query: [{ key: "user", value: "{user}" }, { key: "status", value: "active" }, { key: "sort", value: "start_time:asc" }], itemsPath: "collection" },
    ] },
  { id: "zoom", name: "Zoom", category: "video", color: "#0B5CFF", glyph: "Z", provider: "zoom", scopes: ["meeting:write:meeting", "meeting:read:list_meetings"], baseUrl: "https://api.zoom.us/v2",
    description: "Create a meeting link when someone books.", account: { path: "https://api.zoom.us/v2/users/me", field: "email" },
    requests: [
      { name: "Create meeting", method: "POST", path: "/users/me/meetings", params: [p("topic"), p("start", "string", true, "2026-11-10T10:00:00Z"), p("minutes", "number", false, "30")], body: '{"topic": "{topic}", "type": 2, "start_time": "{start}", "duration": {minutes}}' },
      { name: "Meetings", method: "GET", path: "/users/me/meetings", itemsPath: "meetings" },
    ] },
  { id: "dropbox", name: "Dropbox", category: "storage", color: "#0061FE", glyph: "◆", provider: "dropbox", scopes: ["files.content.read", "files.metadata.read"], baseUrl: "https://api.dropboxapi.com/2",
    description: "List and link files from a Dropbox folder.",
    requests: [{ name: "List a folder", method: "POST", path: "/files/list_folder", params: [p("path", "string", false, "")], body: '{"path": "{path}"}', itemsPath: "entries" }] },
  { id: "github", name: "GitHub", category: "api", color: "#24292F", glyph: "GH", provider: "github", scopes: ["read:user", "repo"], baseUrl: "https://api.github.com", headers: [{ key: "Accept", value: "application/vnd.github+json" }],
    description: "Show repos and issues, file an issue from a feedback form.", account: { path: "https://api.github.com/user", field: "login" },
    requests: [
      { name: "Issues", method: "GET", path: "/repos/{owner}/{repo}/issues", params: [p("owner"), p("repo")] },
      { name: "File an issue", method: "POST", path: "/repos/{owner}/{repo}/issues", params: [p("owner"), p("repo"), p("title"), p("body", "string", false)], body: '{"title": "{title}", "body": "{body}"}' },
    ] },
  { id: "linear", name: "Linear", category: "automation", color: "#5E6AD2", glyph: "L", provider: "linear", scopes: ["read", "write"], baseUrl: "https://api.linear.app/graphql",
    description: "Bug reports and feature requests become Linear issues.",
    requests: [{ name: "Create issue", method: "POST", path: "", params: [p("teamId"), p("title"), p("description", "string", false)], body: '{"query": "mutation($t: String!, $ti: String!, $d: String) { issueCreate(input: {teamId: $t, title: $ti, description: $d}) { issue { id url } } }", "variables": {"t": "{teamId}", "ti": "{title}", "d": "{description}"}}' }] },
  { id: "typeform", name: "Typeform", category: "data", color: "#262627", glyph: "T", provider: "typeform", scopes: ["forms:read", "responses:read", "accounts:read", "offline"], baseUrl: "https://api.typeform.com", account: { path: "https://api.typeform.com/me", field: "email" },
    description: "Pull form responses into lists and dashboards.",
    requests: [
      { name: "Forms", method: "GET", path: "/forms", itemsPath: "items" },
      { name: "Responses", method: "GET", path: "/forms/{formId}/responses", params: [p("formId")], itemsPath: "items" },
    ] },
  { id: "asana", name: "Asana", category: "automation", color: "#F06A6A", glyph: "◎", provider: "asana", scopes: [], baseUrl: "https://app.asana.com/api/1.0",
    description: "Turn form entries into tasks in a project.", account: { path: "https://app.asana.com/api/1.0/users/me", field: "data.email" },
    requests: [{ name: "Create task", method: "POST", path: "/tasks", params: [p("projectId"), p("name"), p("notes", "string", false)], body: '{"data": {"projects": ["{projectId}"], "name": "{name}", "notes": "{notes}"}}' }] },
  { id: "zoho-crm", name: "Zoho CRM", category: "crm", color: "#E42527", glyph: "Zo", provider: "zoho", scopes: ["ZohoCRM.modules.ALL", "ZohoCRM.users.READ"], baseUrl: "https://www.zohoapis.in/crm/v6", baseFrom: { field: "api_domain", suffix: "/crm/v6", pattern: "^https://www\\.zohoapis\\.(com|in|eu|com\\.au|jp|ca|sa)$" },
    description: "Leads from your app go straight into Zoho CRM (India, US, EU data centres).",
    requests: [{ name: "Add a lead", method: "POST", path: "/Leads", params: [p("lastName"), p("email"), p("company", "string", false)], body: '{"data": [{"Last_Name": "{lastName}", "Email": "{email}", "Company": "{company}"}]}' }] },
  // ---- v1.0n: the catalog fills out (social, video, chat, CRM, work, design, finance, commerce, storage, dev, email marketing, SMS, AI) ----
  { id: "linkedin", name: "LinkedIn", category: "social", color: "#0A66C2", glyph: "in", provider: "linkedin", scopes: ["openid", "profile", "email", "w_member_social"], baseUrl: "https://api.linkedin.com",
    headers: [{ key: "LinkedIn-Version", value: "202410" }, { key: "X-Restli-Protocol-Version", value: "2.0.0" }],
    description: "Share launches and posts to your LinkedIn from an action.", account: { path: "https://api.linkedin.com/v2/userinfo", field: "email" },
    requests: [
      { name: "Me", method: "GET", path: "/v2/userinfo" },
      { name: "Share a post", method: "POST", path: "/rest/posts", params: [p("personId", "string", true, "the sub from Me"), p("text")], body: '{"author": "urn:li:person:{personId}", "commentary": "{text}", "visibility": "PUBLIC", "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []}, "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": false}' },
    ] },
  { id: "x", name: "X (Twitter)", category: "social", color: "#14171A", glyph: "𝕏", provider: "x", scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"], baseUrl: "https://api.x.com/2",
    description: "Post from your account, show your latest posts.", account: { path: "https://api.x.com/2/users/me", field: "data.username" },
    requests: [
      { name: "Me", method: "GET", path: "/users/me" },
      { name: "Post", method: "POST", path: "/tweets", params: [p("text")], body: '{"text": "{text}"}' },
      { name: "My posts", method: "GET", path: "/users/{userId}/tweets", params: [p("userId", "string", true, "data.id from Me")], query: [{ key: "max_results", value: "10" }, { key: "tweet.fields", value: "created_at,public_metrics" }], itemsPath: "data" },
    ] },
  { id: "instagram", name: "Instagram", category: "social", color: "#C13584", glyph: "◎", provider: "facebook", scopes: ["instagram_basic", "pages_show_list", "business_management"], baseUrl: "https://graph.facebook.com/v21.0",
    description: "Your Instagram posts as a live feed or gallery (business and creator accounts).", account: { path: "https://graph.facebook.com/v21.0/me", field: "name" },
    requests: [
      { name: "Accounts", method: "GET", path: "/me/accounts", query: [{ key: "fields", value: "name,instagram_business_account{id,username}" }], itemsPath: "data" },
      { name: "Posts", method: "GET", path: "/{igUserId}/media", params: [p("igUserId", "string", true, "instagram_business_account.id")], query: [{ key: "fields", value: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp" }, { key: "limit", value: "24" }], itemsPath: "data" },
    ] },
  { id: "facebook-pages", name: "Facebook Pages", category: "social", color: "#1877F2", glyph: "f", provider: "facebook", scopes: ["pages_show_list", "pages_read_engagement"], baseUrl: "https://graph.facebook.com/v21.0",
    description: "Find your Pages and show what they're about on your site.", account: { path: "https://graph.facebook.com/v21.0/me", field: "name" },
    requests: [{ name: "Your pages", method: "GET", path: "/me/accounts", query: [{ key: "fields", value: "id,name,category,fan_count,link,picture" }], itemsPath: "data" }] },
  { id: "pinterest", name: "Pinterest", category: "social", color: "#BD081C", glyph: "P", provider: "pinterest", scopes: ["boards:read", "pins:read", "user_accounts:read"], baseUrl: "https://api.pinterest.com/v5",
    description: "Boards and pins as galleries and mood boards.", account: { path: "https://api.pinterest.com/v5/user_account", field: "username" },
    requests: [
      { name: "Boards", method: "GET", path: "/boards", itemsPath: "items" },
      { name: "Pins on a board", method: "GET", path: "/boards/{boardId}/pins", params: [p("boardId")], itemsPath: "items" },
    ] },
  { id: "reddit", name: "Reddit", category: "social", color: "#FF4500", glyph: "r", provider: "reddit", scopes: ["identity", "read"], baseUrl: "https://oauth.reddit.com", account: { path: "https://oauth.reddit.com/api/v1/me", field: "name" },
    description: "Top posts from a community, for a news or community page.",
    requests: [{ name: "Community posts", method: "GET", path: "/r/{community}/{sort}", params: [p("community", "string", true, "webdev"), p("sort", "string", true, "hot")], query: [{ key: "limit", value: "25" }], itemsPath: "data.children" }] },
  { id: "youtube", name: "YouTube", category: "video", color: "#C4302B", glyph: "▶", provider: "google", scopes: ["openid", "email", `${G}youtube.readonly`], baseUrl: "https://www.googleapis.com/youtube/v3",
    description: "Your channel's videos and playlists as a live video grid.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [
      { name: "My channel", method: "GET", path: "/channels", query: [{ key: "part", value: "snippet,contentDetails,statistics" }, { key: "mine", value: "true" }], itemsPath: "items" },
      { name: "Playlist videos", method: "GET", path: "/playlistItems", params: [p("playlistId", "string", true, "contentDetails.relatedPlaylists.uploads")], query: [{ key: "part", value: "snippet,contentDetails" }, { key: "maxResults", value: "50" }, { key: "playlistId", value: "{playlistId}" }], itemsPath: "items" },
    ] },
  { id: "vimeo", name: "Vimeo", category: "video", color: "#1AB7EA", glyph: "V", provider: "vimeo", scopes: ["public", "private"], baseUrl: "https://api.vimeo.com", headers: [{ key: "Accept", value: "application/vnd.vimeo.*+json;version=3.4" }],
    description: "Your Vimeo videos, ready to drop into pages.", account: { path: "https://api.vimeo.com/me", field: "name" },
    requests: [{ name: "My videos", method: "GET", path: "/me/videos", query: [{ key: "per_page", value: "50" }, { key: "fields", value: "uri,name,description,link,duration,pictures.base_link,player_embed_url" }], itemsPath: "data" }] },
  { id: "teams", name: "Microsoft Teams", category: "chat", color: "#5B5FC7", glyph: "T", provider: "microsoft", scopes: ["openid", "email", "offline_access", "Team.ReadBasic.All", "Channel.ReadBasic.All", "ChannelMessage.Send"], baseUrl: "https://graph.microsoft.com/v1.0",
    description: "Post to a Teams channel when something happens in your app.", account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [
      { name: "Your teams", method: "GET", path: "/me/joinedTeams", itemsPath: "value" },
      { name: "Channels", method: "GET", path: "/teams/{teamId}/channels", params: [p("teamId")], itemsPath: "value" },
      { name: "Post to a channel", method: "POST", path: "/teams/{teamId}/channels/{channelId}/messages", params: [p("teamId"), p("channelId"), p("text")], body: '{"body": {"content": "{text}"}}' },
    ] },
  { id: "intercom", name: "Intercom", category: "chat", color: "#1F8DED", glyph: "☰", provider: "intercom", scopes: [], baseUrl: "https://api.intercom.io", headers: [{ key: "Intercom-Version", value: "2.11" }, { key: "Accept", value: "application/json" }],
    description: "Signups become Intercom leads your team can talk to.", account: { path: "https://api.intercom.io/me", field: "email" },
    requests: [
      { name: "Contacts", method: "GET", path: "/contacts", itemsPath: "data" },
      { name: "Add a lead", method: "POST", path: "/contacts", params: [p("email"), p("name", "string", false)], body: '{"role": "lead", "email": "{email}", "name": "{name}"}' },
    ] },
  { id: "salesforce", name: "Salesforce", category: "crm", color: "#00A1E0", glyph: "SF", provider: "salesforce", scopes: ["api", "refresh_token"], baseUrl: "https://login.my.salesforce.com/services/data/v61.0",
    baseFrom: { field: "instance_url", suffix: "/services/data/v61.0", pattern: "^https://[a-z0-9-]+(\\.[a-z0-9-]+)*\\.my\\.salesforce\\.com$" },
    description: "Leads from your forms land in Salesforce; show records with a query.",
    requests: [
      { name: "Add a lead", method: "POST", path: "/sobjects/Lead", params: [p("lastName"), p("company"), p("email", "string", false)], body: '{"LastName": "{lastName}", "Company": "{company}", "Email": "{email}"}' },
      { name: "Query", method: "GET", path: "/query", params: [p("soql", "string", true, "SELECT Id, Name FROM Account LIMIT 50")], query: [{ key: "q", value: "{soql}" }], itemsPath: "records" },
    ] },
  { id: "pipedrive", name: "Pipedrive", category: "crm", color: "#1A1A1A", glyph: "pd", provider: "pipedrive", scopes: [], baseUrl: "https://api.pipedrive.com/api/v1",
    baseFrom: { field: "api_domain", suffix: "/api/v1", pattern: "^https://[a-z0-9-]+\\.pipedrive\\.com$" },
    description: "New people and deals in your pipeline, straight from your app.",
    requests: [
      { name: "People", method: "GET", path: "/persons", itemsPath: "data" },
      { name: "Add a person", method: "POST", path: "/persons", params: [p("name"), p("email", "string", false)], body: '{"name": "{name}", "email": [{"value": "{email}", "primary": true}]}' },
      { name: "Add a deal", method: "POST", path: "/deals", params: [p("title"), p("value", "number", false)], body: '{"title": "{title}", "value": {value}}' },
    ] },
  { id: "clickup", name: "ClickUp", category: "automation", color: "#7B68EE", glyph: "✓", provider: "clickup", scopes: [], baseUrl: "https://api.clickup.com/api/v2",
    description: "Form entries, bug reports and orders become ClickUp tasks; show a list's tasks on a page.", account: { path: "https://api.clickup.com/api/v2/user", field: "user.email" },
    requests: [
      { name: "Workspaces", method: "GET", path: "/team", itemsPath: "teams" },
      { name: "Tasks in a list", method: "GET", path: "/list/{listId}/task", params: [p("listId")], itemsPath: "tasks" },
      { name: "Create task", method: "POST", path: "/list/{listId}/task", params: [p("listId"), p("name"), p("description", "string", false)], body: '{"name": "{name}", "description": "{description}"}' },
    ] },
  { id: "jira", name: "Jira", category: "automation", color: "#1868DB", glyph: "J", provider: "atlassian", scopes: ["read:jira-work", "write:jira-work", "read:jira-user", "offline_access"], baseUrl: "https://api.atlassian.com",
    description: "Bug reports become Jira issues; show issues from a search.",
    requests: [
      { name: "Sites", method: "GET", path: "/oauth/token/accessible-resources" },
      { name: "Create issue", method: "POST", path: "/ex/jira/{cloudId}/rest/api/3/issue", params: [p("cloudId", "string", true, "id from Sites"), p("projectKey", "string", true, "WEB"), p("summary"), p("type", "string", false, "Task")], body: '{"fields": {"project": {"key": "{projectKey}"}, "summary": "{summary}", "issuetype": {"name": "{type}"}}}' },
      { name: "Search issues", method: "GET", path: "/ex/jira/{cloudId}/rest/api/3/search/jql", params: [p("cloudId"), p("jql", "string", true, "project = WEB ORDER BY created DESC")], query: [{ key: "jql", value: "{jql}" }, { key: "fields", value: "summary,status,assignee" }], itemsPath: "issues" },
    ] },
  { id: "monday", name: "monday.com", category: "automation", color: "#FF3D57", glyph: "m", provider: "monday", scopes: ["boards:read", "boards:write"], baseUrl: "https://api.monday.com/v2", headers: [{ key: "API-Version", value: "2024-10" }],
    description: "Add items to a board from forms; show boards on a page.",
    requests: [
      { name: "Boards", method: "POST", path: "", body: '{"query": "{ boards(limit: 50) { id name items_count } }"}', itemsPath: "data.boards" },
      { name: "Add an item", method: "POST", path: "", params: [p("boardId"), p("name")], body: '{"query": "mutation ($b: ID!, $n: String!) { create_item (board_id: $b, item_name: $n) { id } }", "variables": {"b": "{boardId}", "n": "{name}"}}' },
    ] },
  { id: "todoist", name: "Todoist", category: "automation", color: "#E44332", glyph: "☑", provider: "todoist", scopes: ["data:read_write"], baseUrl: "https://api.todoist.com/api/v1",
    description: "Add tasks from your app, show what's due.",
    requests: [
      { name: "Tasks", method: "GET", path: "/tasks", itemsPath: "results" },
      { name: "Add a task", method: "POST", path: "/tasks", params: [p("content"), p("due", "string", false, "tomorrow 9am")], body: '{"content": "{content}", "due_string": "{due}"}' },
    ] },
  { id: "figma", name: "Figma", category: "design", color: "#A259FF", glyph: "F", provider: "figma", scopes: ["file_content:read", "current_user:read"], baseUrl: "https://api.figma.com/v1",
    description: "Pull frames out of a Figma file as images.", account: { path: "https://api.figma.com/v1/me", field: "email" },
    requests: [
      { name: "A file", method: "GET", path: "/files/{fileKey}", params: [p("fileKey")], query: [{ key: "depth", value: "2" }] },
      { name: "Export frames", method: "GET", path: "/images/{fileKey}", params: [p("fileKey"), p("ids", "string", true, "1:2,1:3")], query: [{ key: "ids", value: "{ids}" }, { key: "format", value: "png" }, { key: "scale", value: "2" }] },
    ] },
  { id: "canva", name: "Canva", category: "design", color: "#00C4CC", glyph: "C", provider: "canva", scopes: ["design:meta:read", "design:content:read"], baseUrl: "https://api.canva.com/rest/v1",
    description: "Your Canva designs with their thumbnails, ready to use.",
    requests: [{ name: "Your designs", method: "GET", path: "/designs", itemsPath: "items" }] },
  { id: "miro", name: "Miro", category: "design", color: "#E6B800", glyph: "M", provider: "miro", scopes: ["boards:read", "boards:write"], baseUrl: "https://api.miro.com/v2",
    description: "Ideas from a form become sticky notes on a board.",
    requests: [
      { name: "Boards", method: "GET", path: "/boards", itemsPath: "data" },
      { name: "Add a sticky note", method: "POST", path: "/boards/{boardId}/sticky_notes", params: [p("boardId"), p("text")], body: '{"data": {"content": "{text}"}}' },
    ] },
  { id: "webflow", name: "Webflow CMS", category: "data", color: "#146EF5", glyph: "W", provider: "webflow", scopes: ["sites:read", "cms:read", "cms:write"], baseUrl: "https://api.webflow.com/v2",
    description: "Read or add Webflow CMS items (handy when moving a site over).",
    requests: [
      { name: "Sites", method: "GET", path: "/sites", itemsPath: "sites" },
      { name: "Collections", method: "GET", path: "/sites/{siteId}/collections", params: [p("siteId")], itemsPath: "collections" },
      { name: "Collection items", method: "GET", path: "/collections/{collectionId}/items", params: [p("collectionId")], itemsPath: "items" },
    ] },
  { id: "quickbooks", name: "QuickBooks", category: "finance", color: "#2CA01C", glyph: "qb", provider: "quickbooks", scopes: ["com.intuit.quickbooks.accounting"], baseUrl: "https://quickbooks.api.intuit.com/v3", headers: [{ key: "Accept", value: "application/json" }],
    description: "Customers and invoices from your books, new customers from your app.",
    requests: [
      { name: "Customers", method: "GET", path: "/company/{realmId}/query", params: [p("realmId", "string", true, "your company ID")], query: [{ key: "query", value: "select * from Customer maxresults 100" }], itemsPath: "QueryResponse.Customer" },
      { name: "Invoices", method: "GET", path: "/company/{realmId}/query", params: [p("realmId")], query: [{ key: "query", value: "select * from Invoice maxresults 100" }], itemsPath: "QueryResponse.Invoice" },
      { name: "Add a customer", method: "POST", path: "/company/{realmId}/customer", params: [p("realmId"), p("name"), p("email", "string", false)], body: '{"DisplayName": "{name}", "PrimaryEmailAddr": {"Address": "{email}"}}' },
    ] },
  { id: "square", name: "Square", category: "commerce", color: "#3E4348", glyph: "▢", provider: "square", scopes: ["MERCHANT_PROFILE_READ", "ITEMS_READ", "ORDERS_READ", "CUSTOMERS_READ", "CUSTOMERS_WRITE"], baseUrl: "https://connect.squareup.com/v2", headers: [{ key: "Square-Version", value: "2024-10-17" }],
    description: "Your Square catalog and customers: show items on your site, add customers from it.",
    requests: [
      { name: "Locations", method: "GET", path: "/locations", itemsPath: "locations" },
      { name: "Catalog items", method: "GET", path: "/catalog/list", query: [{ key: "types", value: "ITEM" }], itemsPath: "objects" },
      { name: "Add a customer", method: "POST", path: "/customers", params: [p("email"), p("name", "string", false)], body: '{"email_address": "{email}", "given_name": "{name}"}' },
    ] },
  { id: "gumroad", name: "Gumroad", category: "commerce", color: "#FF90E8", glyph: "G", provider: "gumroad", scopes: ["view_sales"], baseUrl: "https://api.gumroad.com/v2",
    description: "Your Gumroad products and sales on your own site.", account: { path: "https://api.gumroad.com/v2/user", field: "user.email" },
    requests: [
      { name: "Products", method: "GET", path: "/products", itemsPath: "products" },
      { name: "Sales", method: "GET", path: "/sales", itemsPath: "sales" },
    ] },
  { id: "box", name: "Box", category: "storage", color: "#0061D5", glyph: "box", provider: "box", scopes: [], baseUrl: "https://api.box.com/2.0",
    description: "List and link files from a Box folder.", account: { path: "https://api.box.com/2.0/users/me", field: "login" },
    requests: [{ name: "Folder items", method: "GET", path: "/folders/{folderId}/items", params: [p("folderId", "string", true, "0")], query: [{ key: "fields", value: "id,name,type,size,modified_at,shared_link" }], itemsPath: "entries" }] },
  { id: "onedrive", name: "OneDrive", category: "storage", color: "#0364B8", glyph: "☁", provider: "microsoft", scopes: ["openid", "email", "offline_access", "Files.Read"], baseUrl: "https://graph.microsoft.com/v1.0",
    description: "List and link files from your OneDrive.", account: { path: "https://graph.microsoft.com/v1.0/me", field: "userPrincipalName" },
    requests: [{ name: "Files", method: "GET", path: "/me/drive/root/children", itemsPath: "value" }] },
  { id: "gitlab", name: "GitLab", category: "api", color: "#E24329", glyph: "GL", provider: "gitlab", scopes: ["read_user", "api"], baseUrl: "https://gitlab.com/api/v4",
    description: "Show projects and issues, open an issue from a feedback form.", account: { path: "https://gitlab.com/api/v4/user", field: "username" },
    requests: [
      { name: "Projects", method: "GET", path: "/projects", query: [{ key: "membership", value: "true" }, { key: "per_page", value: "50" }] },
      { name: "Open an issue", method: "POST", path: "/projects/{projectId}/issues", params: [p("projectId"), p("title"), p("description", "string", false)], body: '{"title": "{title}", "description": "{description}"}' },
    ] },
  { id: "constant-contact", name: "Constant Contact", category: "email", color: "#1856ED", glyph: "cc", provider: "constant-contact", scopes: ["contact_data", "offline_access"], baseUrl: "https://api.cc.email/v3",
    description: "Newsletter signups join your Constant Contact lists.",
    requests: [
      { name: "Lists", method: "GET", path: "/contact_lists", itemsPath: "lists" },
      { name: "Subscribe", method: "POST", path: "/contacts/sign_up_form", params: [p("email"), p("listId")], body: '{"email_address": "{email}", "list_memberships": ["{listId}"]}' },
    ] },
  { id: "kit", name: "Kit (ConvertKit)", category: "email", color: "#FB6970", glyph: "K", provider: "kit", scopes: ["public"], baseUrl: "https://api.kit.com/v4",
    description: "Grow your Kit list from any form.",
    requests: [
      { name: "Subscribers", method: "GET", path: "/subscribers", itemsPath: "subscribers" },
      { name: "Add a subscriber", method: "POST", path: "/subscribers", params: [p("email"), p("name", "string", false)], body: '{"email_address": "{email}", "first_name": "{name}"}' },
    ] },
  { id: "klaviyo", name: "Klaviyo", category: "email", color: "#232426", glyph: "k", provider: "klaviyo", scopes: ["profiles:read", "profiles:write", "lists:read", "lists:write", "subscriptions:write"], baseUrl: "https://a.klaviyo.com/api",
    headers: [{ key: "revision", value: "2024-10-15" }, { key: "Accept", value: "application/vnd.api+json" }],
    description: "Shoppers and signups become Klaviyo profiles for your flows.",
    requests: [
      { name: "Lists", method: "GET", path: "/lists", itemsPath: "data" },
      { name: "Add a profile", method: "POST", path: "/profiles", params: [p("email"), p("name", "string", false)], body: '{"data": {"type": "profile", "attributes": {"email": "{email}", "first_name": "{name}"}}}' },
    ] },
  { id: "ringcentral", name: "RingCentral SMS", category: "sms", color: "#F58220", glyph: "☎", provider: "ringcentral", scopes: [], baseUrl: "https://platform.ringcentral.com/restapi/v1.0",
    description: "Text people from your app: booking reminders, order updates, codes.",
    requests: [
      { name: "My numbers", method: "GET", path: "/account/~/extension/~/phone-number", itemsPath: "records" },
      { name: "Send SMS", method: "POST", path: "/account/~/extension/~/sms", params: [p("from", "string", true, "+14155550100"), p("to"), p("text")], body: '{"from": {"phoneNumber": "{from}"}, "to": [{"phoneNumber": "{to}"}], "text": "{text}"}' },
    ] },
  { id: "acuity", name: "Acuity Scheduling", category: "scheduling", color: "#1D2B36", glyph: "Ac", provider: "acuity", scopes: ["api-v1"], baseUrl: "https://acuityscheduling.com/api/v1",
    description: "Show appointment types and upcoming bookings.", account: { path: "https://acuityscheduling.com/api/v1/me", field: "email" },
    requests: [
      { name: "Appointment types", method: "GET", path: "/appointment-types" },
      { name: "Appointments", method: "GET", path: "/appointments", query: [{ key: "max", value: "50" }] },
    ] },
  { id: "hugging-face", name: "Hugging Face", category: "ai", color: "#E8A400", glyph: "🤗", provider: "huggingface", scopes: ["openid", "profile", "inference-api"], baseUrl: "https://router.huggingface.co/v1",
    description: "Run open models (chat, summaries, classification) on your own Hugging Face account.", account: { path: "https://huggingface.co/oauth/userinfo", field: "preferred_username" },
    requests: [{ name: "Chat", method: "POST", path: "/chat/completions", params: [p("model", "string", true, "meta-llama/Llama-3.1-8B-Instruct"), p("prompt")], body: '{"model": "{model}", "messages": [{"role": "user", "content": "{prompt}"}], "max_tokens": 400}' }] },
  // ---- v1.0f: payments (Store → Payments) ----
  { id: "stripe", name: "Stripe", category: "payments", role: "payment", color: "#635BFF", glyph: "S", provider: "stripe", scopes: ["read_write"], baseUrl: "https://api.stripe.com/v1",
    description: "Take cards, wallets and subscriptions in your own Stripe account. Sign in or create one in the same window.",
    account: { path: "https://api.stripe.com/v1/account", field: "email" }, keep: { stripe_user_id: "accountId", stripe_publishable_key: "publicKey", livemode: "live" },
    requests: [
      { name: "Balance", method: "GET", path: "/balance", itemsPath: "available" },
      { name: "Recent payments", method: "GET", path: "/payment_intents", query: [{ key: "limit", value: "20" }], itemsPath: "data" },
    ] },
  { id: "razorpay", name: "Razorpay", category: "payments", role: "payment", color: "#0C2451", glyph: "R", provider: "razorpay", scopes: ["read_write"], baseUrl: "https://api.razorpay.com/v1",
    description: "UPI, cards, netbanking and wallets for India, from your own Razorpay account.",
    accountFrom: "razorpay_account_id", keep: { public_token: "publicKey", razorpay_account_id: "accountId" },
    requests: [{ name: "Recent payments", method: "GET", path: "/payments", query: [{ key: "count", value: "20" }], itemsPath: "items" }] },
  { id: "paypal", name: "PayPal", category: "payments", role: "payment", color: "#003087", glyph: "P", provider: "paypal", scopes: [], baseUrl: "https://api-m.paypal.com",
    description: "PayPal + Pay Later, paid straight into your own PayPal business account.",
    accountFrom: "email", keep: { merchant_id: "accountId" }, requests: [] },
  // ---- v1.0f: backends (Users → Sign-in backend, Store → orders) ----
  { id: "supabase", name: "Supabase", category: "backend", role: "backend", color: "#3ECF8E", glyph: "⚡", provider: "supabase", scopes: [], baseUrl: "https://api.supabase.com/v1",
    description: "Sign-in, database and storage. Pick a project and JXCode fills in its settings and creates the tables.",
    requests: [{ name: "Projects", method: "GET", path: "/projects" }] },
  { id: "firebase", name: "Firebase", category: "backend", role: "backend", color: "#FFA000", glyph: "🔥", provider: "google", scopes: ["openid", "email", `${G}firebase`, `${G}firebase.messaging`], baseUrl: "https://firebase.googleapis.com/v1beta1",
    description: "Google's app backend: sign-in and data. Pick a project and JXCode fills in its web app settings.", account: { path: "https://openidconnect.googleapis.com/v1/userinfo", field: "email" },
    requests: [{ name: "Projects", method: "GET", path: "/projects", itemsPath: "results" }] },
];

/** Coded + wired, but held out of the catalog until we have the brand's official logo (never a drawn stand-in). */
export const LOGO_PENDING = ["canva", "klaviyo", "ringcentral", "constant-contact", "acuity"];
/** The catalog's one-click services. */
export const ONE_CLICK: OneClick[] = ONE_CLICK_ALL.filter((t) => !LOGO_PENDING.includes(t.id));

/** The one-click connection a project uses for a service (payments, backends), if it has one. */
export const oneClickConn = (q: Project, id: string): IntegrationRef | undefined => q.integrations.find((c) => c.provider === id && c.api?.auth === "connect");

/** Public values to keep from a sign-in reply (never secrets: the vault holds those). */
export function oneClickKeep(t: OneClick, raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [from, to] of Object.entries(t.keep ?? {})) { const v = dig(raw, from); if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[to] = String(v); }
  return out;
}

export const oneClickById = (id: string | undefined) => ONE_CLICK.find((x) => x.id === id);
export const isOneClick = (c: IntegrationRef | undefined) => !!c && c.api?.auth === "connect";

const bump = (q: Project): Project => ({ ...q, version: q.version + 1 });

/** A connection for a one-click service: base URL, sign-in through Wren Connect, ready saved requests. */
export function addOneClick(q: Project, id: string): { project: Project; id: string } {
  const t = oneClickById(id);
  if (!t) return { project: q, id: "" };
  const have = q.integrations.find((c) => c.provider === id);
  if (have) return { project: q, id: have.id };
  const cid = newId("conn");
  const endpoints: ApiEndpoint[] = t.requests.map((r) => ({ id: newId("ep"), name: r.name, method: r.method, path: r.path, params: r.params ?? [], ...(r.query ? { query: r.query } : {}), ...(r.body ? { body: r.body } : {}), ...(r.itemsPath !== undefined ? { itemsPath: r.itemsPath } : {}) }));
  const ref: IntegrationRef = { id: cid, provider: id, name: t.name, config: {}, api: { baseUrl: t.baseUrl, auth: "connect", ...(t.headers ? { headers: t.headers } : {}), connect: { provider: t.provider, scopes: t.scopes }, endpoints } };
  return { project: bump({ ...q, integrations: [...q.integrations, ref] }), id: cid };
}

const dig = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);

/** The API base for this account (Zoho data centre, Mailchimp server), or null to keep the default. */
export function oneClickBase(t: OneClick, raw: unknown): string | null {
  if (!t.baseFrom) return null;
  const v = dig(raw, t.baseFrom.field);
  if (typeof v !== "string") return null;
  const host = v.replace(/\/+$/, "");
  return new RegExp(t.baseFrom.pattern).test(host) ? host + t.baseFrom.suffix : null;
}

/** "Connected as …" from the sign-in reply, when the provider puts it there. */
export function oneClickAccountFrom(t: OneClick, raw: unknown): string | undefined {
  if (!t.accountFrom) return undefined;
  const v = dig(raw, t.accountFrom);
  return typeof v === "string" || typeof v === "number" ? String(v) : undefined;
}
export const digPath = dig;
