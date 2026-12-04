// v1.1e sign-in on phones: members-only screens, demo sign-in (password + provider chooser), user menu, account,
// sign out; Supabase OAuth in the system browser (PKCE code back through the app's scheme), passwords, reset links.
// Runs the generated Expo apps through the React Native → DOM test shim (Supabase faked offline).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { updateAuth } from "../packages/core/src/index.ts";
import { membersProject } from "./fixtures/members.ts";
import { parityProject } from "./fixtures/v09b.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 12).join(" / ")); } };
const build = (p, name) => { const dir = `/tmp/wren-rn-v11e-${name}`; const r = compileReactNative(p, undefined, { apiUrl: "https://club.sites.test" }); writeApp(r.files, dir); const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" }); if (b.status) throw new Error(b.stderr); return { html: `${dir}.html`, files: r.files, notes: r.notes }; };

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/^(?!file:)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c9c4b5"/></svg>` }));
const page = await ctx.newPage(); page.setDefaultTimeout(4000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const go = async (html, path = "/") => { await page.goto(`file://${html}#${path}`); await page.reload(); await page.waitForTimeout(400); };
const tap = (label) => page.locator(`[role=button][aria-label="${label}"]`).first().click();
const path = () => page.evaluate(() => window.__path);
const heads = async () => (await page.locator("[role=heading]").allTextContents()).join(" | ");

await step("demo sign-in", async () => {
  const app = build(membersProject(), "demo");
  check("layout wraps the app in sign-in", app.files["app/_layout.tsx"].includes("<AuthProvider adapter={adapter} settings={AUTH}>"));
  check("members-only screen is gated by role", /<RequireAuth from="\/admin" roles=\{\["admin"\]\}>/.test(app.files["app/admin.tsx"]));
  await go(app.html, "/");
  await page.evaluate(() => window.__router.push("/admin")); await page.waitForTimeout(300);
  check("signed out: members-only screen sends you to sign-in", (await path()) === "/sign-in", await path());
  check("native sign-in panel with providers + password", (await page.locator("text=Continue with Google").count()) === 1 && (await page.locator("input[aria-label=Password]").count()) === 1, await heads());
  await page.screenshot({ path: `${shots}/signin-phone.png` });
  await page.locator("input[aria-label=Email]").fill("ada@example.com");
  await page.locator("input[aria-label=Password]").fill("anything");
  await tap("Sign in"); await page.waitForTimeout(400);
  check("signed in: back to the screen you wanted", (await path()) === "/admin" && /Admin dashboard/.test(await heads()), `${await path()} ${await heads()} ${JSON.stringify(await page.evaluate(() => window.__pushes))}`);
  await go(app.html, "/"); await page.waitForTimeout(200);
  // A fresh page load is a fresh app launch: demo accounts live in memory, so sign in again from the chooser.
  await tap("Google sign-in"); await page.waitForTimeout(200);
  check("demo provider chooser sheet", (await page.locator("text=Continue with Google").count()) >= 1 && (await page.locator('[aria-label="Alan alan@example.com"], [aria-label^="Alan"]').count()) >= 1);
  await page.locator('[role=button][aria-label^="Alan"]').first().click(); await page.waitForTimeout(400);
  await go(app.html, "/"); 
});

await step("phone codes (demo)", async () => {
  const app = build(updateAuth(membersProject(), { fallback: { password: true, magicLink: false, emailCode: true, phone: true } }), "phone");
  await go(app.html, "/sign-in");
  check("phone button on the sign-in panel", (await page.locator('[role=button][aria-label="Sign in with your phone"]').count()) === 1);
  await tap("Sign in with your phone"); await page.waitForTimeout(200);
  check("phone number step with a phone keyboard", (await page.locator("input[aria-label='Phone number']").count()) === 1, await heads());
  await page.locator("input[aria-label='Phone number']").fill("+91 98765 43210");
  await tap("Text me a code"); await page.waitForTimeout(400);
  const hintText = (await page.locator("text=/Demo mode: your code is/").allTextContents()).join("");
  const code = (hintText.match(/\d{6}/) || [""])[0];
  check("code step shows the demo code", code.length === 6, hintText);
  await page.locator("input[aria-label=Code]").fill("000000".slice(0, 6) === code ? "111111" : "000000");
  await tap("Sign in"); await page.waitForTimeout(300);
  check("wrong code is refused", (await page.locator("text=/Invalid code|code/i").count()) >= 1 && (await path()) === "/sign-in");
  await page.locator("input[aria-label=Code]").fill(code);
  await tap("Sign in"); await page.waitForTimeout(400);
  check("right code signs you in", (await path()) !== "/sign-in", await path());
  await page.screenshot({ path: `${shots}/phone-signin.png` });
});

await step("rules, menu, account, sign out (one session)", async () => {
  const app = { html: "/tmp/wren-rn-v11e-demo.html" };
  await go(app.html, "/sign-in");
  await page.locator("input[aria-label=Email]").fill("alan@example.com");
  await page.locator("input[aria-label=Password]").fill("x");
  await tap("Sign in"); await page.waitForTimeout(400);
  check("member-only layer shows once signed in", (await page.locator("text=Welcome back, member").count()) === 1);
  check("admin-only layer stays hidden for a member", (await page.locator("text=Admins see this").count()) === 0);
  const menu = page.locator('[role=button][aria-label^="Account:"]').first();
  check("user menu shows the member", (await menu.count()) === 1);
  await menu.click(); await page.waitForTimeout(150);
  await page.locator('[role=button][aria-label="Account"]').last().click(); await page.waitForTimeout(300);
  check("account screen", (await path()) === "/account" && (await page.locator("text=alan@example.com · member").count()) === 1, await path());
  await page.screenshot({ path: `${shots}/account-phone.png` });
  await page.locator("input[aria-label=Name]").fill("Alan T.");
  await tap("Save name"); await page.waitForTimeout(300);
  check("profile saved", (await page.locator("text=Alan T.").count()) >= 1);
  check("stays on the account screen", (await path()) === "/account", await path());
  await page.evaluate(() => window.__router.push("/admin")); await page.waitForTimeout(300);
  check("wrong role sees Members only", (await page.locator("text=Members only").count()) === 1);
  await tap("Use another account"); await page.waitForTimeout(400);
  check("signed out", (await page.locator('[role=button][aria-label="Sign in"]').count()) >= 1 || (await path()) === "/", await path());
});

await step("Supabase on the phone", async () => {
  const p = updateAuth(membersProject(), { backend: "supabase", config: { url: "https://abc.supabase.co", anonKey: "anon-key" } });
  const app = build(p, "supabase");
  check("Supabase adapter keeps the session on the device", app.files["src/auth/supabase.ts"].includes("storage: AsyncStorage") && app.files["src/auth/supabase.ts"].includes("detectSessionInUrl: false"));
  check("note: add the app's redirect address in Supabase", app.notes.some((n) => /membersclub:\/\/auth/.test(n.what)), app.notes.map((n) => n.what).join(" / "));
  await page.addInitScript(() => { window.__authReturn = (url, redirect) => url.includes("/auth/v1/authorize") ? `${redirect}?code=good-code` : null; });
  await go(app.html, "/sign-in");
  check("client made with the project's keys", (await page.evaluate(() => window.__sb?.url)) === "https://abc.supabase.co");
  await tap("Continue with GitHub"); await page.waitForTimeout(500);
  const trip = await page.evaluate(() => ({ browser: window.__browser, calls: window.__sb.calls }));
  const oauth = trip.calls.find((c) => c[0] === "oauth")?.[1];
  check("OAuth opens in the system browser, back to the app's scheme", oauth?.provider === "github" && oauth?.options.skipBrowserRedirect === true && trip.browser?.[0]?.redirect === "membersclub://auth", JSON.stringify(trip.browser));
  check("code swapped for a session (PKCE)", trip.calls.some((c) => c[0] === "exchange" && c[1] === "good-code"));
  check("signed in → after sign-in screen", (await path()) === "/" && (await page.locator("text=Admins see this").count()) === 1, await path());
  await tap("Sign me out"); await page.waitForTimeout(300);
  check("sign out step", (await page.evaluate(() => window.__sb.calls.some((c) => c[0] === "signOut"))) && (await page.locator("text=Welcome back, member").count()) === 0);
  await go(app.html, "/sign-in");
  await page.locator("input[aria-label=Email]").fill("pat@club.test");
  await page.locator("input[aria-label=Password]").fill("wrong");
  await tap("Sign in"); await page.waitForTimeout(300);
  check("wrong password: friendly message", (await page.locator("text=That email and password don't match.").count()) === 1);
  await page.locator("input[aria-label=Password]").fill("right-pass");
  await tap("Sign in"); await page.waitForTimeout(400);
  check("password sign-in", (await page.locator("text=Welcome back, member").count()) === 1);
  await go(app.html, "/reset-password");
  await page.locator("input[aria-label=Email]").fill("pat@club.test");
  await tap("Send reset link"); await page.waitForTimeout(300);
  const reset = await page.evaluate(() => window.__sb.calls.find((c) => c[0] === "reset")?.[1]);
  check("reset link opens the app", reset?.redirectTo === "membersclub://auth?type=recovery", JSON.stringify(reset));
  await page.evaluate(() => window.__openLink("membersclub://auth?type=recovery&code=good-code")); await page.waitForTimeout(500);
  check("reset link: signed in + choose a new password", (await path()) === "/reset-password" && (await page.locator("text=Choose a new password").count()) === 1, await path());
});
await step("code components on phones", async () => {
  // The website: /?__wren_code=Name&p={props} shows just that component and reports its height.
  const { build: esb } = require("esbuild");
  const dir = "/tmp/wren-v11e-codehost"; rmSync(dir, { recursive: true, force: true });
  for (const [f, c] of Object.entries(compileReact(parityProject()).files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
  const r = await esb({ entryPoints: [join(dir, "src/main.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", loader: { ".css": "empty" }, define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' }, nodePaths: ["/opt/sd-artifact/node_modules"], logLevel: "error" });
  writeFileSync(`${dir}.html`, `<!doctype html><html><body><div id="root"></div><script>${r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script></body></html>`);
  const web = await ctx.newPage();
  await web.addInitScript(() => { window.__posted = []; window.ReactNativeWebView = { postMessage: (m) => window.__posted.push(m) }; });
  await web.goto(`file://${dir}.html?__wren_code=Counter&p=${encodeURIComponent(JSON.stringify({ label: "Taps", start: 5 }))}`); await web.waitForTimeout(500);
  const body = await web.locator("body").innerText();
  check("website shows just the code component with the app's props", /Taps/.test(body) && /5/.test(body) && !/Greeting|Hello/.test(body), body.slice(0, 120));
  const posted = await web.evaluate(() => window.__posted.map((m) => JSON.parse(m)));
  check("…and tells the app its height", posted.some((m) => m.wrenHeight > 0), JSON.stringify(posted.slice(0, 2)));
  await web.close();
  // v2.6c React-only code components now run natively on the phone (no web view).
  const nat = build(parityProject(), "parity-native");
  check("React-only code components run natively", /<CodeCounter \{\.\.\.\{ "label": "Taps", "start": 0 \}\} \/>/.test(nat.files["app/index.tsx"]) && /<CodeGreeting \{\.\.\.\{ "name": state\.profile\?\.name/.test(nat.files["app/index.tsx"]) && !/<CodeView /.test(nat.files["app/index.tsx"]));
  await go(nat.html);
  check("…and draw in the app itself", (await page.locator("text=/Taps/").count()) > 0 && (await page.locator("[data-webview*='__wren_code=']").count()) === 0);
  // Code that needs the browser (window, document…) still gets a web view pointed at the published site, sized by the component.
  const browserOnly = (() => { const p = parityProject(); p.codeComponents = (p.codeComponents ?? []).map((c) => (c.source ? { ...c, source: `${c.source}\nexport const __width = () => window.innerWidth;\n` } : c)); return p; })();
  const app = build(browserOnly, "parity");
  check("code component becomes a web view of the site", /<CodeView name="Counter" props=\{\{ "label": "Taps", "start": 0 \}\} \/>/.test(app.files["app/index.tsx"]) && /<CodeView name="Greeting" props=\{\{ "name": state\.profile\?\.name/.test(app.files["app/index.tsx"]));
  await go(app.html);
  const src = await page.locator("[data-webview*='__wren_code=Counter']").first().getAttribute("data-webview");
  check("web view loads the site's code host", src?.startsWith("https://club.sites.test/?__wren_code=Counter&p=") && JSON.parse(decodeURIComponent(src.split("&p=")[1])).label === "Taps", src);
  const before = await page.locator("[data-webview*='__wren_code=Counter']").first().evaluate((el) => el.parentElement.getBoundingClientRect().height);
  await page.evaluate(() => window.postMessage(JSON.stringify({ wrenHeight: 260 }), "*")); await page.waitForTimeout(200);
  const after = await page.locator("[data-webview*='__wren_code=Counter']").first().evaluate((el) => el.parentElement.getBoundingClientRect().height);
  check("web view grows to the component's height", after === 260 && before !== 260, `${before} → ${after}`);
});
check("no app errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
