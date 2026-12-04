// v1.0a studio flow: Integrations workspace, catalog, REST connection with a saved request (test call, fields,
// insert as a list that loads in Preview), a secret API key kept encrypted on the device (never in the project),
// a saved request inside an action, and OAuth 2 with PKCE through a sign-in popup.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { startMockApi } from "./mock-api.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4207);
const api = startMockApi(4231);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(7000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(900); };
const req = () => page.locator(".int-req");

await page.goto("http://localhost:4207/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

await step("catalog", async () => {
  check("Integrations in the workspace switcher", (await page.locator(".seg__opt[title='Integrations']").count()) === 1);
  await page.click(".seg__opt[title='Integrations']"); await wait(400);
  check("empty project opens the catalog", await page.isVisible(".int-catalog"));
  check("catalog lists REST, GraphQL, Webhook, GA4", (await page.locator(".int-card").count()) >= 4);
  await page.fill("input[aria-label='Search integrations']", "graph"); await wait(150);
  check("search narrows it", (await page.locator(".int-card").count()) === 1);
  await page.fill("input[aria-label='Search integrations']", "");
  await page.click(".int-card[data-provider='rest'] button"); await wait(400);
  check("adding opens the connection", await page.isVisible("input[aria-label='Base URL']"));
});

await step("open API + saved request", async () => {
  await page.fill("input[aria-label='Connection name']", "Catalog");
  await page.fill("input[aria-label='Base URL']", "http://localhost:4231"); await wait(200);
  await page.click("button:has-text('Add request')"); await wait(300);
  await page.fill("input[aria-label='Request name']", "Products");
  await page.fill("input[aria-label='Path']", "/products"); await wait(150);
  await page.click("button:has-text('Add query parameter')"); await wait(150);
  await page.fill("input[aria-label='Query parameter 1 name']", "q");
  await page.fill("input[aria-label='Query parameter 1 value']", "{q}"); await wait(250);
  check("{q} became a parameter", (await page.locator(".int-param[data-param='q']").count()) === 1);
  await page.click(".int-req button:has-text('Test')"); await wait(800);
  check("test call answers 200", (await page.locator(".int-status").textContent()) === "200");
  check("finds the list + its fields", ((await page.locator(".int-res__bar").textContent()) ?? "").includes("3 items at items") && (await page.locator(".int-fields .chip").count()) === 3, await page.locator(".int-res__bar").textContent());
  await page.screenshot({ path: join(shots, "v10a-01-request.png") });
  await page.click("button:has-text('Insert as a list')"); await wait(700);
  const p = await proj();
  const v = p.logic.state.find((s) => s.key === "products");
  check("list variable shaped like the reply", v?.type === "list" && v.fields?.map((x) => x.key).join(",") === "id,name,price", JSON.stringify(v));
  check("loads when the page opens", p.logic.triggers?.some?.((t) => t.kind === "load") || p.pages[0].triggers?.some((t) => t.kind === "load"), JSON.stringify(p.pages[0].triggers ?? p.logic.triggers));
  await preview(true); await wait(600);
  const names = await f.locator(".l-repeat p").allTextContents();
  check("Preview fills the list from the API", names.join("|") === "Brass lamp|Oak stool|Linen throw", names.join("|"));
  await preview(false);
});

await step("secret API key", async () => {
  await ws("integrations"); await wait(300);
  await page.click(".int-list button:has-text('Add integration')"); await wait(300);
  await page.click(".int-card[data-provider='rest'] button"); await wait(400);
  await page.fill("input[aria-label='Connection name']", "Weather");
  await page.fill("input[aria-label='Base URL']", "http://localhost:4231");
  await page.locator(".seg__opt", { hasText: /^API key$/ }).click(); await wait(250);
  check("header key by default", (await page.inputValue("input[aria-label='Key name']")) === "X-API-Key");
  await page.fill("input[aria-label='Weather API key']", "s3cret"); await wait(500);
  const p = await proj();
  const vault = await page.evaluate((id) => localStorage.getItem(`wren.vault.${id}`), p.id);
  check("key never enters the project", !JSON.stringify(p).includes("s3cret"));
  check("…and is stored encrypted on the device", !!vault && !vault.includes("s3cret") && vault.includes('"iv"'), vault?.slice(0, 60));
  check("env var names shown for the export", ((await page.locator(".int-secrets-bar").textContent()) ?? "").includes("WEATHER_API_KEY"));
  await page.click("button:has-text('Add request')"); await wait(300);
  await page.fill("input[aria-label='Request name']", "Forecast");
  await page.fill("input[aria-label='Path']", "/forecast/{city}"); await wait(250);
  await page.fill("input[aria-label='city example']", "Pune"); await wait(200);
  await page.click(".int-req button:has-text('Test')"); await wait(800);
  check("signed request works", (await page.locator(".int-status").textContent()) === "200" && ((await page.locator(".int-json").textContent()) ?? "").includes('"temp": 31'));
  check("the key went in the header", api.log.some((x) => x.path === "/forecast/Pune" && x.headers["x-api-key"] === "s3cret"));
  await page.fill("input[aria-label='Weather API key']", "wrong"); await wait(400);
  await page.click(".int-req button:has-text('Test')"); await wait(800);
  check("a bad key shows the 401", (await page.locator(".int-status.is-bad").textContent()) === "401");
  await page.fill("input[aria-label='Weather API key']", "s3cret"); await wait(400);
});

await step("saved request in an action", async () => {
  const p = await proj();
  const weather = p.integrations.find((c) => c.name === "Weather");
  const ep = weather.api.endpoints[0];
  await page.evaluate(({ conn, ep }) => {
    const st = window.__nbStudio.getState();
    st.commit((p) => {
      const key = "temp";
      const state = [...p.logic.state, { key, type: "number", initial: 0 }];
      const action = { id: "act_fc", name: "Get forecast", steps: [{ kind: "apiRequest", method: "GET", url: "", connection: conn, endpoint: ep, inputs: [{ key: "city", value: "'Pune'" }], map: [{ path: "temp", key }] }] };
      const root = p.pages[0].root;
      const btn = { id: "fc_btn", type: "element.button", props: { label: "Forecast", onClick: "act_fc" } };
      const txt = { id: "fc_txt", type: "element.text", props: { text: "" }, bind: { text: "state.temp" } };
      return { ...p, logic: { ...p.logic, state, actions: [...p.logic.actions, action] }, pages: [{ ...p.pages[0], root: { ...root, children: [...(root.children ?? []), btn, txt] } }, ...p.pages.slice(1)] };
    });
  }, { conn: weather.id, ep: ep.id });
  await ws("logic"); await wait(300);
  await page.evaluate(() => window.__nbStudio.getState().setLogicSel("act_fc")); await wait(400);
  const sel = page.locator("select[aria-label='Saved request']");
  check("step shows the saved request", (await sel.inputValue()).includes("::") && ((await sel.locator("option:checked").textContent()) ?? "").includes("Weather › Forecast"));
  check("its {city} input", (await page.inputValue("input[aria-label='Input city']")) === "'Pune'");
  await ws("design"); await wait(300);
  await preview(true);
  await f.locator("button", { hasText: "Forecast" }).click(); await wait(800);
  const shown = await f.locator("p, span, div").filter({ hasText: /^31$/ }).count();
  check("Preview runs it with the device's key", shown > 0, String(shown));
  await preview(false);
});

await step("OAuth 2 with PKCE", async () => {
  await ws("integrations"); await wait(300);
  await page.click(".int-list button:has-text('Add integration')"); await wait(300);
  await page.click(".int-card[data-provider='rest'] button"); await wait(400);
  await page.fill("input[aria-label='Connection name']", "Tasks");
  await page.fill("input[aria-label='Base URL']", "http://localhost:4231");
  await page.locator(".seg__opt", { hasText: /^OAuth 2$/ }).click(); await wait(250);
  await page.fill("input[aria-label='Authorize URL']", "http://localhost:4231/oauth/authorize");
  await page.fill("input[aria-label='Token URL']", "http://localhost:4231/oauth/token");
  await page.fill("input[aria-label='Client ID']", "wren-test");
  await page.fill("input[aria-label='Scopes']", "tasks.read");
  await page.fill("input[aria-label='Account info URL']", "http://localhost:4231/me"); await wait(300);
  check("shows the redirect URL to register", ((await page.locator(".int-detail").textContent()) ?? "").includes("http://localhost:4207/"));
  const btn = page.locator(".int-connect button", { hasText: /^Connect$/ });
  const [popup] = await Promise.all([page.waitForEvent("popup"), btn.click()]);
  await popup.waitForEvent("close", { timeout: 8000 }).catch(() => {});
  await wait(900);
  check("signed in through the popup", ((await page.locator(".int-ok").textContent()) ?? "").includes("ada@example.com"), await page.locator(".int-detail").textContent().then((t) => t?.slice(0, 200)));
  const tok = api.log.find((x) => x.path === "/oauth/token");
  check("code exchanged with a PKCE verifier", !!tok && tok.body.includes("code_verifier=") && !tok.body.includes("client_secret"));
  const p = await proj();
  check("tokens stay out of the project", !JSON.stringify(p).includes("acc1") && !JSON.stringify(p).includes("r1\""));
  await page.click("button:has-text('Add request')"); await wait(300);
  await page.fill("input[aria-label='Path']", "/tasks"); await wait(200);
  await page.click(".int-req button:has-text('Test')"); await wait(800);
  check("requests carry the access token", (await page.locator(".int-status").textContent()) === "200" && ((await page.locator(".int-json").textContent()) ?? "").includes("Ship v1.0"));
  await page.screenshot({ path: join(shots, "v10a-02-oauth.png") });
});

await step("remove", async () => {
  const before = (await proj()).integrations.length;
  await page.click("button[title='Remove integration']"); await wait(150);
  await page.click("button:has-text('Remove + forget secrets')"); await wait(400);
  check("connection removed", (await proj()).integrations.length === before - 1);
});

await step("issues", async () => {
  await page.evaluate(() => { const st = window.__nbStudio.getState(); const c = st.project.integrations.find((x) => x.name === "Weather"); st.commit((p) => ({ ...p, integrations: p.integrations.map((x) => (x.id === c.id ? { ...x, api: { ...x.api, baseUrl: "http://api.example.com" } } : x)) })); });
  await page.evaluate(() => window.__nbStudio.getState().setSheet("issues")); await wait(500);
  check("insecure base URL shows in Issues", ((await page.locator(".sheet").textContent()) ?? "").includes("base URL must start with https://"));
  await page.evaluate(() => window.__nbStudio.getState().setSheet(null)); await wait(200);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); await api.close();
process.exit(results.every(Boolean) ? 0 : 1);
