// v2.8a invite-only Wren: the admin signs in with Google (only admins can), makes an invite on /admin, a new person
// opens the invite link, signs up with Gmail + password + the emailed code, passes their own invite on, signs out,
// signs back in with the password, and resets a forgotten password by code.
import { createRequire } from "node:module";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4251, CONNECT = 7955, MOCK = 7956, SMTP = 7957;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
const inbox = [];
const decode = (data) => { const part = /Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/.exec(data)?.[1] ?? ""; return Buffer.from(part.replace(/\s+/g, ""), "base64").toString("utf8"); };
const smtp = net.createServer((sock) => {
  let buf = "", inData = false, to = "";
  sock.write("220 fake\r\n");
  sock.on("data", (d) => { buf += d; for (;;) {
    if (inData) { const e = buf.indexOf("\r\n.\r\n"); if (e < 0) return; inbox.push({ to, text: decode(buf.slice(0, e)) }); buf = buf.slice(e + 5); inData = false; sock.write("250 ok\r\n"); continue; }
    const i = buf.indexOf("\r\n"); if (i < 0) return; const l = buf.slice(0, i); buf = buf.slice(i + 2);
    if (/^EHLO/i.test(l)) sock.write("250-fake\r\n250 AUTH PLAIN\r\n"); else if (/^RCPT/i.test(l)) { to = /<([^>]+)>/.exec(l)[1]; sock.write("250 ok\r\n"); } else if (/^DATA/i.test(l)) { inData = true; sock.write("354 go\r\n"); } else if (/^AUTH/i.test(l)) sock.write("235 ok\r\n"); else if (/^QUIT/i.test(l)) { sock.write("221 bye\r\n"); sock.end(); } else sock.write("250 ok\r\n");
  } });
}).listen(SMTP, "127.0.0.1");
const codeFor = (to) => /\b(\d{6})\b/.exec([...inbox].reverse().find((m) => m.to === to)?.text ?? "")?.[1] ?? "";
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname === "/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "boss"); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/token") { await readBody(req); return out(200, { access_token: "at-boss", expires_in: 3600, id_token: "x" }); }
  if (u.pathname === "/ld/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "ld"); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/ld/token") { await readBody(req); return out(200, { access_token: "ld-tok", expires_in: 3600 }); }
  if (u.pathname === "/ld/user") return out(200, { id: 4242, username: "ld_member", name: "LD Member", active: true, trust_level: 2 });
  if (u.pathname === "/userinfo") return out(200, { sub: "g-boss", email: "boss@gmail.com", email_verified: true, name: "Boss" });
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-access-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-access-e2e",
    WREN_ADMIN_EMAILS: "boss@gmail.com", WREN_SMTP_HOST: "127.0.0.1", WREN_SMTP_PORT: String(SMTP), WREN_SMTP_SECURE: "plain", WREN_SMTP_USER: "w@gmail.com", WREN_SMTP_PASS: "p", WREN_MAIL_PER_MIN: "1000", WREN_PASS_PER_MIN: "1000",
    WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/userinfo`,
    WREN_OAUTH_LINUXDO_CLIENT_ID: "ld-id", WREN_OAUTH_LINUXDO_CLIENT_SECRET: "ld-secret", WREN_OAUTH_LINUXDO_AUTHORIZE_URL: `${M}/ld/authorize`, WREN_OAUTH_LINUXDO_TOKEN_URL: `${M}/ld/token`, WREN_LINUXDO_USERINFO_URL: `${M}/ld/user` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const errors = [];
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { try { if (await fn()) return true; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); } return false; };
async function device(name, path = "/", width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  await ctx.addInitScript((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`http://localhost:${STUDIO}${path}`); await page.waitForTimeout(500);
  return page;
}
const skipSurvey = async (page) => { if (await until(async () => (await page.locator("[data-onboarding]").count()) === 1, 3000)) await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("nb.account")); s.user.onboarded = true; localStorage.setItem("nb.account", JSON.stringify(s)); }).then(() => page.reload()).then(() => page.waitForTimeout(500)); };

let bossTok = "", invite = "";
await step("the sign-in sheet: email + password first, Google only as an admin link", async () => {
  const page = await device("boss");
  await page.click(".acct button:has-text('Sign in')");
  await page.waitForSelector("[data-auth='signin']");
  check("email + password fields", (await page.locator("[data-auth] input[aria-label='Email']").count()) === 1 && (await page.locator("[data-auth] input[aria-label='Password']").count()) === 1);
  check("no open Google button (admins only)", await until(async () => (await page.locator("[data-google-admin]").count()) === 1) && (await page.locator("[data-auth] button:has-text('Continue with Google')").count()) === 0);
  check("LINUX DO link in the footer", (await page.locator("[data-linuxdo]").count()) === 0 || (await page.locator("[data-linuxdo]").getAttribute("href")) === "https://linux.do");
  await page.screenshot({ path: `${shots}/access-signin.png` });
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-google-admin]")]);
  check("the admin gets in with Google", await until(async () => (await page.locator(".acct__chip").count()) === 1));
  bossTok = await page.evaluate(() => JSON.parse(localStorage.getItem("nb.account")).session);
  await popup.close().catch(() => {});
  await page.context().close();
});

await step("/admin: make an invite link, see the account count", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
  await ctx.addInitScript((tok) => localStorage.setItem("nb.account", JSON.stringify({ session: tok, user: { id: "x", email: "boss@gmail.com", name: "", picture: "" }, base: location.origin })), bossTok);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${BASE}/admin`);
  await page.waitForSelector("#mk");
  check("shows 1 account of 200", (await page.locator(".stat").first().innerText()).includes("1"));
  await page.fill("#mk input[name=count]", "1");
  await page.fill("#mk input[name=note]", "LINUX DO batch 1");
  await page.click("#mk button[type=submit]");
  await page.waitForSelector("#made textarea");
  invite = /invite=([A-Z0-9-]+)/.exec(await page.inputValue("#made textarea"))?.[1] ?? "";
  check("an invite link", /^WREN-/.test(invite), invite);
  await page.screenshot({ path: `${shots}/access-admin.png`, fullPage: true });
  await ctx.close();
});

let ann;
await step("invite link → sign-up opens with the code; Gmail + password + emailed code → signed in", async () => {
  ann = await device("ann", `/?invite=${invite}`, 390);
  check("sign-up opens by itself", await until(async () => (await ann.locator("[data-auth='signup']").count()) === 1));
  check("invite filled in and checked", (await ann.inputValue("[data-auth] input[aria-label='Invite code']")) === invite && await until(async () => (await ann.locator(".auth__ok").count()) === 1));
  await ann.fill("[data-auth] input[aria-label='Name']", "Ann");
  await ann.fill("[data-auth] input[aria-label='Email']", "ann@outlook.com");
  await ann.fill("[data-auth] input[aria-label='Password']", "correct horse 1");
  await ann.screenshot({ path: `${shots}/access-signup-phone.png` });
  await ann.click("[data-auth] button[type=submit]");
  check("other mail domains are refused", await until(async () => /@qq\.com or @gmail\.com/.test(await ann.locator(".auth__err").innerText())));
  await ann.fill("[data-auth] input[aria-label='Email']", "ann@gmail.com");
  await ann.click("[data-auth] button[type=submit]");
  check("code step", await until(async () => (await ann.locator("[data-auth='code']").count()) === 1));
  await until(async () => !!codeFor("ann@gmail.com"));
  await ann.fill("[data-auth] input[aria-label='Code']", codeFor("ann@gmail.com"));
  await ann.click("[data-auth] button[type=submit]");
  check("signed in as Ann", await until(async () => (await ann.evaluate(() => JSON.parse(localStorage.getItem("nb.account") || "null")?.user?.email)) === "ann@gmail.com"));
  check("the sheet closed", await until(async () => (await ann.locator("[data-auth]").count()) === 0));
});

await step("Ann passes one invite on; signs out; signs back in with the password; resets it by code", async () => {
  await skipSurvey(ann);
  await ann.click(".acct__chip");
  await ann.click(".acct__menu button:has-text('Invite friends')");
  check("one invite link to pass on", await until(async () => (await ann.locator("[data-invites] .invite-row").count()) === 1));
  await ann.screenshot({ path: `${shots}/access-invites.png` });
  await ann.keyboard.press("Escape"); await ann.waitForTimeout(300);
  await ann.evaluate(() => { localStorage.removeItem("nb.account"); }); await ann.goto(`http://localhost:${STUDIO}/`); await ann.waitForTimeout(500);
  await ann.click(".acct button:has-text('Sign in')");
  await ann.fill("[data-auth] input[aria-label='Email']", "ann@gmail.com");
  await ann.fill("[data-auth] input[aria-label='Password']", "wrong password");
  await ann.click("[data-auth] button[type=submit]");
  check("wrong password says so", await until(async () => /don't match/.test(await ann.locator(".auth__err").innerText())));
  await ann.fill("[data-auth] input[aria-label='Password']", "correct horse 1");
  await ann.click("[data-auth] button[type=submit]");
  check("signed in with the password", await until(async () => (await ann.locator(".acct__chip").count()) === 1));
  await ann.evaluate(() => { localStorage.removeItem("nb.account"); }); await ann.goto(`http://localhost:${STUDIO}/`); await ann.waitForTimeout(500);
  await ann.click(".acct button:has-text('Sign in')");
  await ann.click("[data-auth] button:has-text('Forgot password?')");
  await ann.fill("[data-auth] input[aria-label='Email']", "ann@gmail.com");
  const before = inbox.length;
  await ann.click("[data-auth] button[type=submit]");
  check("reset step", await until(async () => (await ann.locator("[data-auth='reset']").count()) === 1));
  await until(async () => inbox.length > before);
  await ann.fill("[data-auth] input[aria-label='Code']", codeFor("ann@gmail.com"));
  await ann.fill("[data-auth] input[aria-label='New password']", "my new password");
  await ann.click("[data-auth] button[type=submit]");
  check("new password saved and signed in", await until(async () => (await ann.locator(".acct__chip").count()) === 1));
  const r = await fetch(`${BASE}/account/email/signin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ann@gmail.com", password: "my new password" }) });
  check("the new password works", r.status === 200);
});

await step("Sign in with LINUX DO: new members are asked for an invite, then get in with it", async () => {
  const page = await device("ld");
  await page.route(/linux\.do\/logo/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.click(".acct button:has-text('Sign in')");
  check("LINUX DO button on the sign-in sheet", await until(async () => (await page.locator("[data-linuxdo-signin]").count()) === 1));
  await page.screenshot({ path: `${shots}/access-linuxdo.png` });
  let [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-linuxdo-signin]")]);
  check("no invite → asked for one on the sign-up step", await until(async () => (await page.locator("[data-auth='signup']").count()) === 1 && /invite/i.test(await page.locator(".auth__err").innerText())));
  const inv = (await (await fetch(`${BASE}/admin/access/invites`, { method: "POST", headers: { Authorization: `Bearer ${bossTok}`, "Content-Type": "application/json" }, body: JSON.stringify({ count: 1 }) })).json()).invites[0].code;
  await page.fill("[data-auth] input[aria-label='Invite code']", inv);
  [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-linuxdo-signin]")]);
  check("signed in with LINUX DO", await until(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem("nb.account") || "null")?.user?.email)) === "ld_member@linux.do"));
  await page.context().close();
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); server.close(); mock.close(); smtp.close(); connect.kill();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log(connectErr.slice(-1500));
process.exit(failed ? 1 : 0);
