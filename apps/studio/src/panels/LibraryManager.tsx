import { useEffect, useState } from "react";
import { Plus, Trash2, UserMinus, Users } from "lucide-react";
import { Button, Select, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { createLibrary, listMembers, removeLibrary, renameLibrary, shareLibrary, syncLibraries, unshareLibrary, useLibs, type CloudLib, type LibMember, type LibRole } from "../account/libraries.ts";
import { useAccount } from "../account/cloud.ts";

/** v2.5f team libraries: make one, share it by email (viewer / editor / admin), rename, leave or delete. */
export function LibraryManager() {
  const libs = useLibs((s) => s.libs);
  const status = useLibs((s) => s.status);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const flash = (m: string) => useStudio.getState().flash(m);
  useEffect(() => { void syncLibraries(); }, []);
  const make = async () => {
    try { const l = await createLibrary(name.trim()); setName(""); setOpen(l.id); flash(`Made "${l.name}": share it with your team`); }
    catch (e) { flash((e as Error).message); }
  };
  return (
    <div className="lib-manage" data-lib-manager>
      {libs.map((l) => <LibRow key={l.id} lib={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />)}
      <div className="lib-manage__new">
        <TextInput ariaLabel="New team library name" value={name} onChange={setName} placeholder="New team library (e.g. Design system)" />
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} disabled={!name.trim()} onClick={() => void make()}>Create</Button>
      </div>
      {status === "syncing" && <p className="hint">Syncing…</p>}
    </div>
  );
}

const ROLE_LABEL: Record<LibRole, string> = { owner: "Owner", admin: "Admin", editor: "Can publish", viewer: "Can use" };

function LibRow({ lib, open, onToggle }: { lib: CloudLib; open: boolean; onToggle: () => void }) {
  const me = useAccount((s) => s.user?.email ?? "");
  const [members, setMembers] = useState<LibMember[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Exclude<LibRole, "owner">>("editor");
  const [rename, setRename] = useState(lib.name);
  const admin = lib.role === "owner" || lib.role === "admin";
  const flash = (m: string) => useStudio.getState().flash(m);
  useEffect(() => { if (open && !lib.personal) void listMembers(lib.id).then(setMembers, (e: Error) => flash(e.message)); }, [open, lib.id, lib.personal]);
  const run = async (fn: () => Promise<LibMember[]>) => { try { setMembers(await fn()); } catch (e) { flash((e as Error).message); } };
  return (
    <div className="lib-manage__lib" data-lib-row={lib.name}>
      <button type="button" className="lib-manage__head" onClick={onToggle} aria-expanded={open}>
        <strong>{lib.personal ? "Personal" : lib.name}</strong>
        <span>{lib.items} component{lib.items === 1 ? "" : "s"}{lib.personal ? " · every device you sign in on" : ` · ${ROLE_LABEL[lib.role]}${lib.role !== "owner" ? ` · ${lib.owner.name || lib.owner.email}'s` : ""}`}</span>
      </button>
      {open && !lib.personal && (
        <div className="lib-manage__body">
          {admin && (
            <div className="lib-manage__line">
              <TextInput ariaLabel="Library name" value={rename} onChange={setRename} />
              <Button kind="gray" size="sm" disabled={!rename.trim() || rename === lib.name} onClick={() => void renameLibrary(lib.id, rename.trim()).catch((e: Error) => flash(e.message))}>Rename</Button>
            </div>
          )}
          <p className="lib-manage__label"><Users size={13} strokeWidth={2.4} /> People</p>
          {(members ?? []).map((m) => (
            <div key={m.email} className="lib-manage__member" data-lib-member={m.email}>
              <span>{m.email}{m.email === me ? " (you)" : ""}</span>
              {admin && m.role !== "owner"
                ? <Select ariaLabel={`Role for ${m.email}`} value={m.role} onChange={(v) => void run(() => shareLibrary(lib.id, m.email, v as Exclude<LibRole, "owner">))} options={[{ value: "viewer", label: "Can use" }, { value: "editor", label: "Can publish" }, { value: "admin", label: "Admin" }]} />
                : <span className="hint">{ROLE_LABEL[m.role]}</span>}
              {admin && m.role !== "owner" && <button type="button" className="shelf__x" aria-label={`Remove ${m.email}`} onClick={() => void run(() => unshareLibrary(lib.id, m.email))}><UserMinus size={13} strokeWidth={2.4} /></button>}
            </div>
          ))}
          {admin && (
            <div className="lib-manage__line">
              <TextInput ariaLabel="Email to share with" value={email} onChange={setEmail} placeholder="teammate@company.com" />
              <Select ariaLabel="Their role" value={role} onChange={(v) => setRole(v as Exclude<LibRole, "owner">)} options={[{ value: "viewer", label: "Can use" }, { value: "editor", label: "Can publish" }, { value: "admin", label: "Admin" }]} />
              <Button kind="tinted" size="sm" disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={() => void run(async () => { const m = await shareLibrary(lib.id, email.trim(), role); setEmail(""); return m; })}>Share</Button>
            </div>
          )}
          <div className="lib-manage__line">
            {lib.role === "owner"
              ? <Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} onClick={() => { if (confirm(`Delete "${lib.name}" for everyone? Projects keep their copies.`)) void removeLibrary(lib.id).then(() => flash(`Deleted "${lib.name}"`), (e: Error) => flash(e.message)); }}>Delete library</Button>
              : <Button kind="gray" size="sm" icon={<UserMinus size={13} strokeWidth={2.4} />} onClick={() => void removeLibrary(lib.id).then(() => flash(`Left "${lib.name}"`), (e: Error) => flash(e.message))}>Leave</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
