import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { legalFromEnv, privacyHtml, termsHtml } from "../apps/connect/src/legal.ts";
import { createVault } from "../apps/connect/src/vault.ts";

test("privacy + terms: Google's required disclosures, operator details, no injection", () => {
  const info = legalFromEnv({ LEGAL_NAME: "Dhyanam <b>Shah</b>", LEGAL_EMAIL: "privacy@example.com", LEGAL_COUNTRY: "India" }, "https://wren.osian.tech");
  const p = privacyHtml(info), t = termsHtml(info);
  for (const must of ["Limited Use", "Google API Services User Data Policy", "AI or machine-learning models", "advertising", "myaccount.google.com/permissions",
    "spreadsheets", "calendar.events", "gmail.send", "drive.file", "analytics.readonly", "AES-256-GCM", "mailto:privacy@example.com", "Children"]) assert.ok(p.includes(must), must);
  for (const must of ["Acceptable use", "Governing law", "laws of India", 'href="/privacy"', "Limitation of liability"]) assert.ok(t.includes(must), must);
  assert.ok(!p.includes("<b>Shah</b>") && p.includes("Dhyanam &lt;b&gt;Shah&lt;/b&gt;"), "operator name is escaped");
  assert.ok(!p.includes("{{contact}}") && !t.includes("{{contact}}"));
  assert.match(p, /<title>Privacy Policy · JXCode<\/title>/);
  assert.ok(p.includes("<svg") && p.includes("#18222F") && t.includes("#18222F"), "JXCode mark in the header");
  assert.ok(p.includes("Based on Wren by Osian Enterprise") && t.includes("Based on Wren by Osian Enterprise"), "upstream attribution is retained");
  const operator = privacyHtml({ ...info, name: "Wren <b>Operator</b>" });
  assert.ok(operator.includes("Wren &lt;b&gt;Operator&lt;/b&gt;"), "operator details are not rebranded");
  assert.ok(p.includes("rel=\"icon\"") && p.includes("data:image/svg+xml"), "favicon");
});

test("vault: revoked sign-ins and long-idle connections are deleted (as the privacy policy says)", async () => {
  let clock = Date.now();
  const dir = mkdtempSync(join(tmpdir(), "vault-"));
  const refresh = async () => { throw Object.assign(new Error("Google refused the refresh"), { status: 401, detail: { error: "invalid_grant" } }); };
  const v = createVault({ dir, refresh, now: () => clock });
  const a = await v.store("google", { access_token: "a1", refresh_token: "r1", expires_in: 1 });
  assert.equal(v.size(), 1);
  await assert.rejects(v.token(a.key, true));
  assert.equal(v.size(), 0, "revoked at Google → gone");
  await v.store("google", { access_token: "a2", refresh_token: "r2", expires_in: 3600 });
  clock += 181 * 86_400_000; v.sweep();
  assert.equal(v.size(), 0, "unused for 180+ days → gone");
});
