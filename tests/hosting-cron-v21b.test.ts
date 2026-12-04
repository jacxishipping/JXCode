import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { createHosting } from "../apps/connect/src/hosting.ts";
import { cleanJobs, cronMatches, parseCron } from "../apps/connect/src/cron.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { addFlow, createProject, updateFlow } from "../packages/core/src/index.ts";

const TOOLCHAIN = "/opt/sd-artifact/node_modules";
const at = (h: number, m: number, day = 16) => new Date(Date.UTC(2026, 10, day, h, m)); // Mon 16 Nov 2026

test("cron: fields, lists, ranges, steps, weekdays", () => {
  assert.ok(cronMatches("*/5 * * * *", at(3, 10)) && !cronMatches("*/5 * * * *", at(3, 11)));
  assert.ok(cronMatches("0 */6 * * *", at(12, 0)) && !cronMatches("0 */6 * * *", at(13, 0)));
  assert.ok(cronMatches("30 7 * * 1", at(7, 30)), "Monday");
  assert.ok(!cronMatches("30 7 * * 5", at(7, 30)), "not Friday");
  assert.ok(cronMatches("30 7 * * 5", at(7, 30, 20)), "Friday the 20th");
  assert.ok(cronMatches("0 0 * * 7", at(0, 0, 22)) && cronMatches("0 0 * * 0", at(0, 0, 22)), "Sunday as 0 or 7");
  assert.ok(cronMatches("0 9 1,16 * *", at(9, 0)) && cronMatches("0 9 1-3 * *", at(9, 0, 2)));
  assert.equal(parseCron("61 * * * *"), null); assert.equal(parseCron("* * *"), null); assert.equal(parseCron("a b c d e"), null);
  assert.deepEqual(cleanJobs([{ path: "/api/cron/nightly", schedule: "0 9 * * *" }, { path: "/etc/passwd", schedule: "* * * * *" }, { path: "/api/cron/x", schedule: "bad" }, 5]), [{ path: "/api/cron/nightly", schedule: "0 9 * * *" }]);
});

test("Wren Hosting runs scheduled workflows itself, with its own key", async () => {
  let p = createProject("Cron Site");
  const r = addFlow(p, "schedule", "Nightly report"); p = r.project;
  p = updateFlow(p, r.id, (f) => ({ ...f, steps: [{ kind: "log", message: "ran nightly" }, { kind: "respond", status: "200", body: '{"done": true}', json: true }] }));
  const files = compileReact(p).files;
  assert.ok(files["wren-crons.json"], "export lists the schedule");
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  const dir = mkdtempSync(join(tmpdir(), "cron-"));
  const h = await createHosting({ dir, domain: "sites.test", toolchain: TOOLCHAIN, cron: false, functions: { timeoutMs: 8000, idleMs: 60_000 } });
  const srv = http.createServer((q, s) => { void h.serve(q, s).then((done) => { if (!done) { s.writeHead(418); s.end(); } }); }).listen(0);
  const port = (srv.address() as { port: number }).port;
  try {
    const site = h.create("u1", { project: "p", name: "Cron Site" });
    const d = h.deploy("u1", site.id, zip, { production: true });
    await h.idle();
    const dep = h.deploys("u1", site.id).find((x) => x.id === d.id)!;
    assert.equal(dep.status, "ready", dep.log);
    assert.match(dep.log, /Scheduled 1 job: \/api\/cron\/nightly-report \(0 9 \* \* \* UTC\)/, dep.log);
    // Not due: nothing runs. Due: it runs and the workflow answers.
    assert.deepEqual(await h.runDue(at(8, 59)), []);
    const ran = await h.runDue(at(9, 0));
    assert.deepEqual(ran.map((x) => [x.path, x.status]), [["/api/cron/nightly-report", 200]], JSON.stringify(ran));
    // From outside, without the scheduler's key, it's refused.
    const out = await new Promise<number>((ok, bad) => { const q = http.request({ host: "127.0.0.1", port, path: "/api/cron/nightly-report", method: "POST", headers: { Host: "cron-site.sites.test" } }, (res) => { res.resume(); ok(res.statusCode!); }); q.on("error", bad); q.end(); });
    assert.equal(out, 401);
  } finally { h.close(); srv.close(); }
});
