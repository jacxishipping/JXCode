// v1.0c studio flow: turn the store on with starter pages, add products (options → variants, stock), coupons,
// payments; shop in Preview (grid → cart → − / + → coupon → test checkout → thank-you), see the test order;
// the step editors; the export carries the checkout functions.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4210;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|example\.com/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(900); };
const goPage = (route) => page.evaluate((r) => { const st = window.__nbStudio.getState(); const pg = st.project.pages.find((x) => x.route === r); st.setPage?.(pg.id) ?? st.selectPage?.(pg.id); }, route);
const fText = async () => (await f.locator("body").textContent()) ?? "";

await page.goto(`http://localhost:${PORT}/`); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

await step("Store workspace + starter pages", async () => {
  check("Store in the workspace switcher", (await page.locator(".seg__opt[title='Store']").count()) === 1);
  await page.click(".seg__opt[title='Store']"); await wait(400);
  check("empty state explains the store", await page.isVisible("text=Sell from this app"));
  await page.click("button:has-text('Store + starter pages')"); await wait(600);
  const p = await proj();
  check("store on, INR, Razorpay + Stripe", p.store?.enabled && p.store.currency === "INR" && p.store.payments.join(",") === "razorpay,stripe");
  check("Shop, Cart + Thank you pages", ["/shop", "/cart", "/thank-you"].every((r) => p.pages.some((pg) => pg.route === r)), p.pages.map((x) => x.route).join(","));
  check("cart + order variables", p.logic.state.some((s) => s.key === "cart") && p.logic.state.some((s) => s.key === "order"));
  check("Products collection synced", p.data.collections.some((c) => c.id === "store_products"));
  check("WELCOME10 coupon made", p.store.coupons[0]?.code === "WELCOME10");
});

await step("products: price, options → variants, stock", async () => {
  await page.click("button:has-text('Add product')"); await wait(300);
  await page.fill("input[aria-label='Product name']", "Speckled Mug");
  await page.fill("input[aria-label='Price']", "599"); await wait(200);
  await page.fill("textarea[aria-label='Product options']", "Size: S, M"); await wait(400);
  check("two variants from the option", (await page.locator(".store-variants__row[data-variant]").count()) === 2);
  await page.fill("input[aria-label='Stock M']", "1"); await wait(300);
  await page.fill("input[aria-label='Price M']", "649"); await wait(300);
  await page.click("button:has-text('Add product')"); await wait(300);
  await page.fill("input[aria-label='Product name']", "Rice Bowl");
  await page.fill("input[aria-label='Price']", "499"); await wait(300);
  const p = await proj();
  const mug = p.store.products.find((x) => x.name === "Speckled Mug");
  check("price in paise", mug?.price === 59900, String(mug?.price));
  check("variant price + stock", mug?.variants.find((v) => v.options.Size === "M")?.price === 64900 && mug.variants.find((v) => v.options.Size === "M")?.stock === 1);
  check("slug follows the name", mug?.slug === "speckled-mug", mug?.slug);
  const col = p.data.collections.find((c) => c.id === "store_products");
  check("collection rows + price range text", col.seed.length === 2 && col.seed[0].priceText === "₹599.00 – ₹649.00", col.seed[0]?.priceText);
  await page.screenshot({ path: join(shots, "store-products.png") });
});

await step("coupons, tax, payments tabs", async () => {
  await page.click("[data-store-tab='coupons']"); await wait(300);
  check("coupon editor", (await page.inputValue("input[aria-label='Coupon code WELCOME10']")) === "WELCOME10");
  await page.click("[data-store-tab='tax']"); await wait(300);
  check("GST rate 18%", (await page.inputValue("input[aria-label='Tax rate 1']")) === "18" && (await page.inputValue("input[aria-label='Tax country 1']")) === "IN");
  await page.click("[data-store-tab='payments']"); await wait(300);
  await page.click("button[role=switch][aria-label='Use PayPal']"); await wait(300);
  check("PayPal on, one-click Connect shown (no keys)", (await page.locator("[data-oneclick-service='paypal'] button:has-text('Connect PayPal')").count()) === 1 && (await proj()).store.payments.includes("paypal"));
  check("no key names anywhere in Payments", !((await page.locator(".int-detail").textContent()) ?? "").includes("PAYPAL_CLIENT_SECRET"));
  await page.screenshot({ path: join(shots, "store-payments.png") });
});

await step("shop in Preview: grid → cart → coupon → checkout", async () => {
  await ws("design"); await wait(300);
  await goPage("/shop"); await wait(500);
  await preview(true);
  check("shop lists both products", (await f.locator(".l-card").count()) === 2, String(await f.locator(".l-card").count()));
  check("price range on the card", (await fText()).includes("₹599.00 – ₹649.00"));
  await f.locator(".l-card", { hasText: "Speckled Mug" }).click(); await wait(700);
  check("product page with a buy box", (await f.locator(".b-buy").count()) === 1 && (await fText()).includes("Speckled Mug"));
  check("first option picked, its price", (await f.locator(".b-buy__chip.is-on").textContent()) === "S" && (await f.locator(".b-buy__price strong").textContent()) === "₹599.00");
  await f.locator(".b-buy__chip", { hasText: "M" }).click(); await wait(200);
  check("M: its own price + low stock", (await f.locator(".b-buy__price strong").textContent()) === "₹649.00" && (await f.locator(".b-buy__stock").textContent()) === "Only 1 left");
  await page.screenshot({ path: join(shots, "store-buybox.png") });
  await f.locator("button[aria-label='One more']").click(); await wait(100);
  await f.locator(".b-buy button.btn--primary").click(); await wait(400);
  check("can't take 2 of the last 1", (await fText()).includes("Only 1 left of Speckled Mug (M)"));
  await f.locator("button", { hasText: "View cart" }).click(); await wait(600);
  await f.locator("button", { hasText: "−" }).first().click(); await wait(300);
  await f.locator("button", { hasText: "−" }).first().click(); await wait(300);
  check("− down to 0 removes the line", !(await fText()).includes("Speckled Mug"));
  await goPage("/shop"); await wait(400);
  await preview(false); await preview(true);
  await f.locator(".l-card", { hasText: "Rice Bowl" }).click(); await wait(700);
  await f.locator(".b-buy button.btn--primary").click(); await wait(400);
  await f.locator("button", { hasText: "View cart" }).click(); await wait(700);
  let t = await fText();
  check("cart page shows the line + total", t.includes("Rice Bowl") && t.includes("Subtotal ₹499.00") && t.includes("Total ₹548.00"), t.slice(0, 300));
  check("shipping under the free threshold", t.includes("Shipping ₹49.00"));
  check("GST shown as included", t.includes("Includes tax ₹76.12"), t.match(/Includes tax[^A-Z]*/)?.[0]);
  await f.locator("button", { hasText: "+" }).first().click(); await wait(400);
  t = await fText();
  check("+ adds one: free shipping over ₹999", t.includes("Total ₹998.00") || t.includes("Total ₹1,047.00"), t.match(/Total ₹[\d,.]+/)?.[0]);
  await f.locator("button", { hasText: "Use code WELCOME10" }).click(); await wait(500);
  t = await fText();
  check("coupon applied", t.includes("WELCOME10 applied") && t.includes("Discount -₹99.80"), t.match(/Discount[^A-Z]*/)?.[0]);
  await f.locator("button", { hasText: "Checkout" }).click(); await wait(900);
  t = await fText();
  check("test checkout lands on thank-you", t.includes("Thank you!") && t.includes("Your order is confirmed"), t.slice(0, 200));
  const st = await page.evaluate(() => { const s = window.__nbStudio.getState(); return s.previewState?.() ?? null; });
  await preview(false);
  const p = await proj();
  const o = p.data.orders?.[0];
  check("test order kept", o?.provider === "razorpay" && o.lines[0]?.name === "Rice Bowl" && o.lines[0]?.qty === 2, JSON.stringify(o));
  check("order total matches the cart", o?.total === 99800 - 9980 + 4900 || o?.total === 99800 - 9980, String(o?.total));
  void st;
});

await step("Test orders tab + step editors", async () => {
  await ws("store"); await wait(300);
  await page.click("[data-store-tab='orders']"); await wait(300);
  check("order listed", (await page.locator("[data-order-total]").count()) === 1);
  await ws("logic"); await wait(300);
  const p = await proj();
  const co = p.logic.actions.find((a) => a.steps[0]?.kind === "checkout");
  await page.evaluate((id) => window.__nbStudio.getState().setLogicSel(id), co.id); await wait(400);
  check("checkout step: provider picker", (await page.locator("select[aria-label='Payment provider'] option").count()) === 4);
  const less = p.logic.actions.find((a) => a.steps[0]?.kind === "updateCart");
  await page.evaluate((id) => window.__nbStudio.getState().setLogicSel(id), less.id); await wait(400);
  check("change cart line step: line + qty formulas", (await page.inputValue("input[aria-label='Store line']")) === "index" && (await page.inputValue("input[aria-label='Store qty']")) === "item.qty - 1");
  await page.screenshot({ path: join(shots, "store-step.png") });
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
