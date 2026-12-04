import { test } from "node:test";
import assert from "node:assert/strict";
import { LOGO_PENDING, ONE_CLICK, ONE_CLICK_ALL } from "../packages/core/src/oneclick.ts";
import { CATEGORY_LABEL, INTEGRATIONS, addConnection, detectParams } from "../packages/core/src/integrations.ts";
import { PRESETS, hostAllowed } from "../apps/connect/src/providers.ts";
import { createProject } from "../packages/core/src/index.ts";

test("catalog: every one-click service is wired to a real provider", () => {
  const ids = INTEGRATIONS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  assert.ok(ONE_CLICK.length >= 50, `${ONE_CLICK.length} one-click services`);
  const bad: string[] = [];
  const ok = (v: unknown, m: string) => { if (!v) bad.push(m); };
  const match = (v: string, re: RegExp, m: string) => { if (!re.test(v)) bad.push(m); };
  const same = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
  const noThrow = (f: () => unknown, m: string) => { try { f(); } catch { bad.push(m); } };
  assert.equal(ONE_CLICK.length + LOGO_PENDING.length, ONE_CLICK_ALL.length, "pending ids are real services");
  for (const t of ONE_CLICK_ALL) {
    const pr = PRESETS[t.provider];
    ok(pr, `${t.id}: no Connect preset "${t.provider}"`);
    ok(CATEGORY_LABEL[t.category], `${t.id}: category ${t.category}`);
    match(t.color, /^#[0-9A-Fa-f]{6}$/, `${t.id}: colour`);
    ok(t.glyph && [...t.glyph].length <= 3, `${t.id}: glyph`);
    ok(t.description.length > 20 && (t.requests.length > 0 || !!t.role), `${t.id}: description + requests`);
    const hosts = pr!.apiHosts ?? [];
    if (!t.baseFrom) ok(hostAllowed(new URL(t.baseUrl).host, hosts), `${t.id}: ${new URL(t.baseUrl).host} not in ${hosts.join(",")}`);
    else {
      ok(t.baseFrom.pattern.startsWith("^https://"), `${t.id}: baseFrom pattern`);
      const sample = t.provider === "salesforce" ? "https://acme.my.salesforce.com" : t.provider === "pipedrive" ? "https://acme.pipedrive.com" : t.provider === "zoho" ? "https://www.zohoapis.in" : t.provider === "mailchimp" ? "https://us21.api.mailchimp.com" : "";
      if (sample) { match(sample, new RegExp(t.baseFrom.pattern), `${t.id}: sample base`); ok(hostAllowed(new URL(sample).host, hosts), `${t.id}: sample host allowed`); }
    }
    if (t.account) ok(hostAllowed(new URL(t.account.path).host, hosts), `${t.id}: account host ${new URL(t.account.path).host}`);
    for (const r of t.requests) {
      const found = detectParams({ path: r.path, query: r.query ?? [], headers: [], body: r.body ?? "", params: r.params ?? [] }).map((x) => x.key).sort();
      same(found, (r.params ?? []).map((x) => x.key).sort(), `${t.id} › ${r.name}: params`);
      if (r.body) {
        const filled = r.body.replace(/(")?\{([A-Za-z_]\w*)\}/g, (_m, q: string | undefined, k: string) => {
          const prm = r.params?.find((x) => x.key === k);
          if (q) return `"x`;
          return prm?.type === "number" ? "1" : prm?.example ?? '"x"';
        });
        noThrow(() => JSON.parse(filled), `${t.id} › ${r.name}: body JSON (${filled.slice(0, 120)})`);
      }
      ok(r.method === "GET" ? !r.body : true, `${t.id} › ${r.name}: GET has no body`);
    }
  }
  assert.deepEqual(bad, []);
});

test("catalog: new categories are filled, and adding a service gives ready requests", () => {
  const by = (c: string) => ONE_CLICK.filter((t) => t.category === c).map((t) => t.id);
  for (const c of ["social", "video", "chat", "crm", "automation", "design", "finance", "commerce", "storage", "email", "ai", "scheduling", "data"]) assert.ok(by(c).length >= 1, `${c} has services`);
  assert.ok(by("social").length >= 5 && by("email").length >= 4);
  for (const id of LOGO_PENDING) assert.ok(!INTEGRATIONS.some((m) => m.id === id), `${id} stays out of the catalog`);
  const { project, id } = addConnection(createProject("t"), "clickup");
  const c = project.integrations.find((x) => x.id === id)!;
  assert.equal(c.provider ?? c.id, "clickup");
  assert.deepEqual(c.api!.endpoints.map((e) => e.name), ["Workspaces", "Tasks in a list", "Create task"]);
  assert.equal(c.api!.baseUrl, "https://api.clickup.com/api/v2");
});
