import type { ToolDef } from "../../../../packages/mcp/src/protocol.ts";
import { setupDatabase, syncDatabase } from "../account/database.ts";
import { liveCollections, setCollectionStorage } from "../../../../packages/core/src/index.ts";
import { done, fail } from "../../../../packages/mcp/src/protocol.ts";
import type { Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";
import { restoredProject, saveVersion, versionsOf } from "../versions.ts";
import { testFlow } from "../integrations/flows.ts";
import { callSaved } from "../integrations/call.ts";
import { buildExport, buildFrameworkExport, buildHtmlExport, buildMarkdownExport, buildServerExport, saveFile } from "../export.ts";
import { FRAMEWORK_LABEL, type Framework } from "../export-html/frameworks.ts";
import { SERVER_LANGS, type ServerLang } from "../export-html/server-site.ts";
import { connectOneClick } from "../integrations/oneclick.ts";
import { startLive } from "../live/live.ts";
import { INTEGRATIONS, ONE_CLICK, addConnection, connectionName } from "../../../../packages/core/src/index.ts";

/**
 * v2.2b: the studio-only things (not in the Project Tree) as one tool: versions, test runs of backend workflows,
 * calling a connected service's saved request, downloading any export. Publishing, sharing, sign-ins and real
 * sends stay one click away for the person (they reach other people or the live site).
 */
const ACTIONS = ["save_version", "list_versions", "restore_version", "test_workflow", "call_request", "download_export", "connect_service", "live_preview", "undo", "redo", "database_setup", "database_sync"] as const;
const FORMATS = () => ["react", "html", "markdown", ...Object.keys(FRAMEWORK_LABEL), ...Object.keys(SERVER_LANGS)];

export function studioActions(current: () => Project, commit: (label: string, fn: (p: Project) => Project) => void, approve: (what: string) => Promise<boolean> = async () => false): ToolDef {
  return {
    name: "studio_action", title: "Studio actions", scope: "edit",
    description: `Studio things outside the project data: database_setup {collections: [names or ids]} (puts those collections in Wren Database, creates the database on Wren Connect, sends the rules and copies the records in; set rules first with set_json on data.collections[i].rules), database_sync (after changing live collections, fields or rules), connect_service {service} (one-click sign-in to Google Sheets, Stripe, Notion, Slack… the person taps once), live_preview (QR link for their phone), undo, redo, save_version {label}, list_versions, restore_version {id}, test_workflow {flow, input} (runs a backend workflow as a test: no real emails or pushes), call_request {connection, request, inputs} (calls a connected service's saved request for real), download_export {format: ${FORMATS().join(", ")}} (saves the code zip to this device).`,
    inputSchema: { type: "object", properties: { action: { type: "string", enum: [...ACTIONS] }, collections: { type: "array", items: { type: "string" }, description: "database_setup: collections to make live" }, service: { type: "string", description: "connect_service: service id or name" }, label: { type: "string" }, id: { type: "string" }, flow: { type: "string", description: "Workflow id or name" }, input: { description: "Sample input JSON for the test run" }, connection: { type: "string", description: "Connection id or name" }, request: { type: "string", description: "Saved request id or name" }, inputs: { type: "object" }, format: { type: "string" } }, required: ["action"], additionalProperties: true },
    async run(a) {
      const p = current();
      try {
        switch (String(a.action)) {
          case "save_version": { const v = await saveVersion(p, String(a.label ?? "Saved by Wren Agent")); return done(v ? `Saved version "${v.label ?? ""}"` : "Nothing new to save", v ? { id: v.id } : {}); }
          case "list_versions": { const vs = await versionsOf(p.id); return done(`${vs.length} versions`, { versions: vs.slice(0, 40).map((v) => ({ id: v.id, label: v.label ?? (v.auto ? "auto" : ""), when: new Date(v.created).toISOString(), pages: v.pages })) }); }
          case "restore_version": {
            const v = (await versionsOf(p.id)).find((x) => x.id === a.id);
            if (!v) return fail(`No version ${String(a.id)}: use list_versions`);
            commit(`Restore ${v.label ?? "version"}`, (q) => restoredProject(q, v));
            return done(`Restored ${v.label ?? new Date(v.created).toLocaleString()} (undo brings the current one back)`);
          }
          case "test_workflow": {
            const ref = String(a.flow ?? ""); const f = (p.backend?.flows ?? []).find((x) => x.id === ref || x.name.toLowerCase() === ref.toLowerCase());
            if (!f) return fail(`No workflow ${ref}`);
            const log: string[] = [];
            const r = await testFlow(p, f.id, a.input ?? {}, (l) => log.push(l));
            return done(`${f.name}: ${r.ok ? "ok" : "failed"} (${r.status})`, { status: r.status, ok: r.ok, reply: r.body, kept: r.vars, ...(r.error ? { error: r.error } : {}), log: [...r.logs, ...log].slice(-60) });
          }
          case "call_request": {
            const cref = String(a.connection ?? ""); const c = p.integrations.find((x) => x.id === cref || (x.name ?? "").toLowerCase() === cref.toLowerCase() || x.provider === cref);
            if (!c) return fail(`No connection ${cref}`);
            const eps = (c.api?.endpoints ?? []) as { id: string; name?: string }[];
            const rref = String(a.request ?? ""); const ep = eps.find((e) => e.id === rref || (e.name ?? "").toLowerCase() === rref.toLowerCase());
            if (!ep) return fail(`No request ${rref}. Requests: ${eps.map((e) => e.name ?? e.id).join(", ") || "none"}`);
            const r = await callSaved(p, c.id, ep.id, (a.inputs ?? {}) as Record<string, unknown>);
            const reply = JSON.stringify(r.reply ?? null);
            return done(`${r.ok ? "OK" : "Failed"} ${r.status} in ${r.ms} ms`, { status: r.status, reply: reply.length > 12000 ? `${reply.slice(0, 12000)}…` : r.reply });
          }
          case "download_export": {
            const f = String(a.format ?? "react").toLowerCase();
            const out = f === "react" ? await buildExport(p) : f === "html" ? await buildHtmlExport(p) : f === "markdown" ? await buildMarkdownExport(p)
              : f in FRAMEWORK_LABEL ? await buildFrameworkExport(p, f as Framework) : f in SERVER_LANGS ? await buildServerExport(p, f as ServerLang) : null;
            if (!out) return fail(`Formats: ${FORMATS().join(", ")}`);
            await saveFile(`${out.slug}-${f}.zip`, out.zip, "application/zip");
            return done(`Downloaded ${out.slug}-${f}.zip (${out.files.length} files)`, { notes: out.notes.slice(0, 20) });
          }
          case "connect_service": {
            // v2.4b: one-click sign-in to a service (Google Sheets, Stripe, Notion…): the person's tap opens the sign-in.
            const ref = String(a.service ?? a.id ?? "").toLowerCase();
            let q = current();
            let c = q.integrations.find((x) => x.id.toLowerCase() === ref || (x.provider ?? "").toLowerCase() === ref || (x.name ?? "").toLowerCase() === ref);
            if (!c) {
              const m = [...INTEGRATIONS, ...ONE_CLICK].find((x) => x.id.toLowerCase() === ref || x.name.toLowerCase() === ref || x.name.toLowerCase().includes(ref));
              if (!m) return fail(`No service "${ref}". A few: ${ONE_CLICK.slice(0, 20).map((x) => x.id).join(", ")}…`);
              let made = ""; commit(`Add ${m.name}`, (pp) => { const r = addConnection(pp, m.id); made = r.id; return r.project; });
              q = current(); c = q.integrations.find((x) => x.id === made)!;
            }
            if (!(await approve(`Sign in to ${connectionName(c)} (a sign-in window opens)`))) return fail("The person said no");
            const err = await connectOneClick(q, c, (fn) => { useStudio.getState().commit(fn); });
            return err ? fail(err) : done(`Connected ${connectionName(c)}`, { connection: c.id });
          }
          case "database_setup": case "database_sync": {
            // v2.4e: Wren Database from the agent (the Data panel switch is the same thing by hand).
            const refs = (Array.isArray(a.collections) ? a.collections : typeof a.collections === "string" ? [a.collections] : []).map((x) => String(x).toLowerCase());
            let q = current();
            if (refs.length) {
              const hits = q.data.collections.filter((c) => refs.includes(c.id.toLowerCase()) || refs.includes(c.name.toLowerCase()));
              if (!hits.length) return fail(`No collection ${refs.join(", ")}. Collections: ${q.data.collections.map((c) => c.name).join(", ") || "none"}`);
              commit(`Put ${hits.map((c) => c.name).join(", ")} in Wren Database`, (pp) => hits.reduce((acc, c) => setCollectionStorage(acc, c.id, true), pp));
              q = current();
            }
            if (!liveCollections(q).length) return fail("No collection is live yet: pass collections: [names]");
            if (!q.data.database?.id && !(await approve("Set up Wren Database for this project on your Wren Connect server"))) return fail("The person said no");
            const r = a.action === "database_sync" && q.data.database?.id ? { project: q, ...(await syncDatabase(q)) } : await setupDatabase(q);
            if (r.project !== q) commit("Set up Wren Database", () => r.project);
            return done(`Wren Database ready: ${Object.entries(r.info.counts ?? {}).map(([k, n]) => `${k} ${n}`).join(", ") || "no records yet"}${r.copied ? ` (copied ${r.copied} records in)` : ""}`, { database: r.project.data.database, counts: r.info.counts });
          }
          case "live_preview": { await startLive(); return done("Live preview is on: the QR sheet is open for the person to scan"); }
          case "undo": { const st = useStudio.getState(); const n = st.past.length; st.undo(); return done(useStudio.getState().past.length !== n ? "Undid the last change" : "Nothing to undo"); }
          case "redo": { const st = useStudio.getState(); const n = st.future.length; st.redo(); return done(useStudio.getState().future.length !== n ? "Redid it" : "Nothing to redo"); }
          default: return fail(`Actions: ${ACTIONS.join(", ")}`);
        }
      } catch (e) { return fail((e as Error).message); }
    },
  };
}
export const studioCommit = (label: string, fn: (p: Project) => Project) => {
  if (!useStudio.getState().commit(fn)) throw new Error("Wren couldn't apply that change.");
  useStudio.getState().flash(`Agent: ${label}`);
};
