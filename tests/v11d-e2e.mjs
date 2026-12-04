// v1.1d phones use the website's server: saved API requests (secrets stay on the server), open APIs straight from the
// phone, form emails through api/form-email, and the store (buy box, cart, coupon, checkout in the phone's browser
// that hands the buyer back to the app). Runs the generated Expo apps through the React Native → DOM test shim.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { addShopPages, createNode, insertNode, updateStore } from "../packages/core/src/index.ts";
import { shopProject } from "./fixtures/v10c.ts";
import { connectProject } from "./fixtures/v10a.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const build = (p, name, apiUrl) => { const dir = `/tmp/wren-rn-v11d-${name}`; const r = compileReactNative(p, undefined, { apiUrl }); writeApp(r.files, dir); const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" }); if (b.status) throw new Error(b.stderr); return { html: `${dir}.html`, files: r.files }; };

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const SITE = "https://kiln.sites.test";
const calls = [];
const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
await phone.route(/^(?!file:)/, async (r) => {
  const u = new URL(r.request().url());
  const body = r.request().postData();
  if (u.origin === SITE || u.origin === "https://api.test") calls.push({ url: u.href, body: body ? JSON.parse(body) : null });
  const json = (o, s = 200) => r.fulfill({ status: s, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  if (u.href === `${SITE}/api/checkout`) return JSON.parse(body).provider === "razorpay" || globalThis.__rzpMode ? json({ razorpay: { key: "rzp_test_1", order: "order_9", amount: 159800, currency: "INR", name: "Kiln Co" }, total: 159800 }) : json({ url: "https://checkout.stripe.test/pay/cs_1", total: 79900 });
  if (u.href === `${SITE}/api/checkout/verify`) return json({ ok: true });
  if (u.href === `${SITE}/api/connect`) { const b = JSON.parse(body); return json(b.inputs?.city ? { temp: 31, city: b.inputs.city } : { data: { users: [{ id: 1, name: "Asha" }, { id: 2, name: "Ravi" }] } }); }
  if (u.href === `${SITE}/api/form-email`) return json({ ok: true });
  if (u.origin === "https://api.test" && u.pathname === "/products") return json({ items: [{ id: 1, name: "Bowl" }, { id: 2, name: "Vase" }] });
  return r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#c9c4b5"/></svg>` });
});
const page = await phone.newPage(); page.setDefaultTimeout(4000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const go = async (html, path = "/") => { await page.goto(`file://${html}#${path}`); await page.reload(); await page.waitForTimeout(500); };
const tap = (label) => page.locator(`[role=button][aria-label="${label}"]`).first().click();

await step("store on the phone", async () => {
  const shop = build(addShopPages(shopProject().project), "shop", SITE);
  check("app talks to the published site", shop.files["src/api.ts"].includes(`"${SITE}"`) && shop.files["src/runtime/commerce.ts"].includes("openAuthSessionAsync"));
  await page.addInitScript(() => { window.__payReturn = "kilnco://checkout?result=paid"; });
  await go(shop.html, "/shop/studio-tee");
  check("product screen with the buy box", (await page.locator("text=Add to cart").count()) > 0, (await page.locator('[role=heading]').allTextContents()).slice(0, 3).join(" | "));
  const chips = page.locator("[role=radio]");
  check("option chips", (await chips.count()) >= 2);
  await chips.nth(1).click(); await page.waitForTimeout(100);
  await tap("One more"); await tap("Add to cart"); await page.waitForTimeout(200);
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem("kilnco:cart") ?? localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith(":cart")) ?? "") ?? "null"));
  check("cart line with the chosen variant + quantity", Array.isArray(cart) && cart.length === 1 && cart[0].qty === 2 && !!cart[0].variant, JSON.stringify(cart)?.slice(0, 160));
  await go(shop.html, "/cart");
  check("cart screen lists the line", (await page.locator("text=Studio Tee").count()) > 0);
  await page.screenshot({ path: `${shots}/cart-phone.png` });
  await tap("Checkout"); await page.waitForTimeout(500);
  const co = calls.find((c) => c.url.endsWith("/api/checkout"));
  check("checkout asks the site's server (repriced there)", !!co && co.body.app === "kilnco" && co.body.lines?.[0]?.qty === 2, JSON.stringify(co?.body ?? {}).slice(0, 200));
  const opened = await page.evaluate(() => window.__payOpened);
  check("payment page opens in the phone's browser, returns to the app", opened?.url === "https://checkout.stripe.test/pay/cs_1" && opened?.redirect === "kilnco://checkout", JSON.stringify(opened));
  check("paid: goes to the thank-you screen", (await page.evaluate(() => window.__path)) === "/thank-you", await page.evaluate(() => window.__path));
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith(":cart")) ?? "") ?? "null"));
  check("cart emptied after paying", Array.isArray(after) && after.length === 0, JSON.stringify(after));
  await page.screenshot({ path: `${shots}/thanks-phone.png` });
});

await step("Razorpay pays inside the app", async () => {
  globalThis.__rzpMode = true;
  const rz = build(updateStore(addShopPages(shopProject().project), { payments: ["razorpay"] }), "rzp", SITE);
  check("native Razorpay SDK in the app", rz.files["src/runtime/commerce.ts"].includes('import RazorpayCheckout from "react-native-razorpay"') && JSON.parse(rz.files["package.json"]).dependencies["react-native-razorpay"]);
  calls.length = 0;
  await go(rz.html, "/shop/studio-tee");
  await tap("Add to cart"); await page.waitForTimeout(150);
  await go(rz.html, "/cart");
  await tap("Checkout"); await page.waitForTimeout(500);
  const opts = await page.evaluate(() => window.__rzp);
  check("Razorpay sheet opens with the server's order", opts?.key === "rzp_test_1" && opts?.order_id === "order_9" && opts?.amount === 159800, JSON.stringify(opts));
  const v = calls.find((c) => c.url.endsWith("/api/checkout/verify"));
  check("payment signature checked on the site's server", v?.body?.provider === "razorpay" && v?.body?.razorpay_payment_id === "pay_1" && v?.body?.razorpay_order_id === "order_9", JSON.stringify(v?.body ?? {}));
  check("paid: thank-you screen", (await page.evaluate(() => window.__path)) === "/thank-you");
  globalThis.__rzpMode = false;
});

await step("saved requests + form emails", async () => {
  let p = connectProject("https://api.test");
  const form = createNode("layout.form", { props: { name: "Contact", submitLabel: "Send", successText: "Thanks, we'll reply soon.", notifyTo: "studio@kiln.test" }, children: [createNode("element.input", { props: { name: "email", label: "Email", inputType: "email", required: true } })] });
  p = insertNode(p, p.pages[0].root.id, form);
  const app = build(p, "connect", SITE);
  check("no secret request goes straight from the phone", !/X-API-Key/.test(app.files["src/connections.ts"] ?? "") || !/"key"/.test(app.files["src/connections.ts"]));
  calls.length = 0;
  await go(app.html);
  check("open API: data source loads straight from the phone", (await page.locator("text=Bowl").count()) === 1 && calls.some((c) => c.url.startsWith("https://api.test/products")), calls.map((c) => c.url).join(", "));
  await tap("Get forecast"); await page.waitForTimeout(300);
  const conn = calls.find((c) => c.url === `${SITE}/api/connect`);
  check("secret API runs through the site's api/connect", !!conn && conn.body.inputs?.city === "Pune", JSON.stringify(conn?.body ?? {}).slice(0, 160));
  check("reply mapped into a variable", (await page.locator("text=Temp: 31").count()) === 1);
  await tap("Load users"); await page.waitForTimeout(300);
  check("GraphQL (token) through the server too, list filled", (await page.locator("text=Asha").count()) === 1);
  await page.locator("input[aria-label=Email]").fill("buyer@kiln.test");
  await tap("Send"); await page.waitForTimeout(300);
  const mail = calls.find((c) => c.url === `${SITE}/api/form-email`);
  check("form email goes out from the site's server", mail?.body?.form === "Contact" && mail?.body?.values?.email === "buyer@kiln.test", JSON.stringify(mail?.body ?? {}));
  check("form shows its thank-you", (await page.locator("text=Thanks, we'll reply soon.").count()) === 1);
  await page.screenshot({ path: `${shots}/connect-phone.png` });
});
await step("motion on phones", async () => {
  const { TEMPLATES } = await import("../apps/studio/src/templates.ts");
  const mer = build(TEMPLATES.find((t) => t.id === "meridian").build("Studio", "react-native"), "meridian", "");
  await go(mer.html);
  const op = (sel) => page.locator(sel).first().evaluate((el) => { let x = el; while (x && x !== document.body) { const o = getComputedStyle(x).opacity; if (o !== "1") return Number(o); x = x.parentElement; } return 1; });
  await page.waitForTimeout(900);
  check("headline appears (animates in) on open", (await op("[role=heading]")) === 1);
  const hidden = () => page.evaluate(() => [...document.querySelectorAll("div")].filter((d) => d.style.opacity === "0").length);
  const before = await hidden();
  check("layers further down wait until they're scrolled to", before > 0, `${before} waiting`);
  await page.locator("[data-scroll]").first().evaluate((el) => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event("scroll")); });
  await page.waitForTimeout(1800);
  const after = await hidden();
  check("…and play once they're on screen", after < before, `${before} → ${after}`);
});
check("no app errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
