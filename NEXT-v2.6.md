# v2.6 plan (Dhyanam, 21 Nov): only (2) app MCP server upgrade + (3) native answers for imported elements

## (2) Exported app's MCP server: forms as tools + member sign-in (OAuth 2.1)
Code today: packages/compiler-react/server/mcp-app.ts (handleAppMcp, AppSite), packages/core/src/mcp.ts
(AppMcpServer, appMcpToolNames), export wiring packages/compiler-react/src/index.ts ~2129, studio panel
apps/studio/src/panels/McpPanels.tsx AppMcpDetail.
- AppMcpServer += forms: string[] (form names) and access: "token" | "members" | "both" | "open" (requireToken kept for
  old projects), memberRoles?: string[].
- Forms as tools submit_<form>: schema from core/src/forms.ts fieldsIn (select/radio -> enum, checkbox/toggle ->
  boolean, slider/rating -> number, required from props.required; fileUpload/signature skipped). Call = POST the
  website's JSON {form, values, at} to props.endpoint + form emails via server/mailer.ts buildEmails/sendMail.
- Members OAuth, stateless (serverless-safe), HMAC with MCP_AUTH_SECRET (Wren Hosting: auto per site like
  cronSecret in apps/connect/src/hosting.ts fnEnv):
  api/mcp-auth/{metadata,register,authorize,approve,token}.ts + shared api/_mcp-auth.ts.
  DCR -> signed client_id; authorize -> 302 to SPA page /mcp/authorize?req=<signed>; page (auth.tsx useAuth +
  adapter.token()) shows Allow / Don't allow, POSTs approve {req, token}; server verifies the member
  (Supabase GET {url}/auth/v1/user with apikey; Firebase identitytoolkit accounts:lookup?key=, role from
  customAttributes), returns redirect with signed code (PKCE S256, 5 min); token endpoint -> access 1 h + refresh
  30 d (signed). api/mcp: 401 + WWW-Authenticate resource_metadata=<site>/.well-known/oauth-protected-resource.
  Root /.well-known/oauth-protected-resource + oauth-authorization-server (+ openid-configuration): vercel.json
  rewrites (core/src/seo.ts vercelConfig, patch like crons at index.ts ~2325), Netlify function config.path array,
  Wren Hosting: map those paths to function mcp-auth/metadata in hosting.ts before the /api/ check.
  Extra SPA route added in App.tsx auth branch (careful: gates index project.pages[i]).
- Reuse ideas from apps/connect/src/mcp-oauth.ts (redirectOk, redirectMatches).

## (3) Native answers for every imported element + library adapter (RN, SwiftUI, Compose)
Audit what imports leave as code components / web views on phones (v1.2g/h/j adapters: Radix/shadcn primitives,
Recharts, Framer Motion, Lucide, MUI/Chakra components, RHF, Redux, Zustand, TanStack Query) and give each a native
mapping in packages/compiler-rn, compiler-swift, compiler-kotlin; tests like v12e/v12f/v12j.

## Notes
- tests/connect-vault-v10d.test.ts: reset the mock's rotating refresh token at the start of the server test.
- Kill stray `node .../connect/dist` processes before reruns (a leftover server on port 7891 fakes failures).

## Status 21 Nov 9:30 PM
- (2) DONE, not pushed: core/src/mcp.ts (appForms, appFormSpec, appMcpAccess, usesMembers/usesToken, form tools),
  types.ts (forms/access/memberRoles), server/mcp-auth.ts (stateless OAuth 2.1), server/mcp-app.ts (form tools,
  checkForm, member access), runtime/mcp-authorize.tsx (Allow page), compiler-react index.ts (files, routes,
  vercel rewrites after seoFiles, netlify paths, env, README), apps/connect/src/hosting.ts (/.well-known → 
  mcp-auth/metadata when built, MCP_AUTH_SECRET per site), studio McpPanels.tsx (forms group, Who can connect).
  tests/app-mcp-v26a.test.ts 4/4; unit 445/446 (accounts-share-v13a is a timing flake, passes alone).
  Next: run e2e regress, build + push Connect (studio + hosting change) with the one-tap confirm.
- (3) audit: library pieces already snap into html.element layers that render natively on all 3 platforms; maps
  are native with coordinates/pins. Still web views: code.component (RN CodeView; SwiftUI/Compose WWeb from the
  published site) and element.html (raw HTML). Plan: (a) static element.html (no script/iframe/style/object/
  canvas/on* handlers) → htmlTreeToNodes at compile time → each platform's htmlElement path; (b) RN code
  components natively via a per-file @jsxImportSource DOM→native shim (fallback to CodeView when the module
  touches window/document/react-dom or DOM-only libs); (c) SwiftUI/Compose code components: native-logic engine
  or keep web view; (d) importer: fewer NotStatic cases (lists from .map, local useState toggles).

## Status 22 Nov
- 2.6.0 live: app MCP forms + member sign-in; plain HTML blocks native (withNativeHtml).
- 2.6.1: React Native runs React-only code components natively (compiler-rn/src/native-code.ts + runtime dom*.tsx,
  @jsxImportSource pragma → src/dom, site class rules → src/dom/classes.ts). Browser APIs / npm packages → web view
  with the reason. tests: native-code-v26c (3/3), native-code-e2e (11/11), v11e updated; regress 96/96.
- Left for (b): SwiftUI + Compose code components still use the website in a web view (needs the native-logic JS
  engine to render a tree, or a code→layers pass); select is a tap-to-cycle picker on RN.

## Status 22 Nov, 6:40 PM
- 2.6.1 live (build 202611221800).
- 2.6.2 (build 202611221834): SwiftUI + Compose draw non-interactive code components natively: core/src/code-static.ts
  (planStaticCode, drawCodeComponent with a stand-in React, withNativeCode before withNativeHtml); compileJsx moved
  to core/src/jsx.ts (studio code/jsx.ts re-exports). Data-bound copies, handlers/effects/timers/fetch, browser APIs,
  npm packages, throws -> web view with a note. RN <select> opens a sheet (dom.tsx Select).
  tests: native-code-v26d (5/5), native-code-e2e 13/13, regress 96/96, unit green.
- Next for interactive code on iOS/Android: JavaScriptCore (built into iOS) + QuickJS on Android running the
  component with a tiny reconciler that sends the tree to SwiftUI/Compose. Big; ask Dhyanam before starting.

## Status 22 Nov, late evening
- 2.6.2 live (202611221834).
- 2.6.3 (build 202611221956): interactive code components native on iOS + Android. packages/native-logic/code/wren-code.js
  (small React with real state/effects + CSS→native look + tree of parts; gen: scripts/gen-code-engine.mjs →
  native-logic/src/code-bundle.ts), core/src/code-engine.ts (codeEngine: bundles module graphs, phone classes,
  :root vars), runtime Code.swift / Code.kt (WCodeComponent, WCNode, WCText, WCInput, WCSelect), Engine.swift/kt
  (codeChanged host fn, codeTrees, codeCall, wren-code.js loaded after logic). withNativeCode(..., {engine:true})
  keeps static drawing for non-interactive ones. Data-bound copies still WWeb. Not compiled on a real Xcode /
  Gradle here (no toolchain in the sandbox): swift + kotlin lints clean.
  tests: code-engine-v26e (7/7), native-code-v26d updated, regress 96/96 (unit flake accounts-share passes alone).
