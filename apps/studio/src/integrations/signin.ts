import { create } from "zustand";
import { connectionName, type Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";
import { connectOneClick } from "./oneclick.ts";

/** Who is signing in right now + the last error per connection (shared by Integrations, Email, Store). */
export const useSignIn = create<{ busy: string | null; err: Record<string, string> }>(() => ({ busy: null, err: {} }));

/** Must run straight from a click (the sign-in window opens before anything is awaited). */
export function startOneClick(connId: string) {
  const project = useStudio.getState().project!;
  const c = project.integrations.find((x) => x.id === connId);
  if (!c || useSignIn.getState().busy) return;
  useSignIn.setState((s) => ({ busy: connId, err: { ...s.err, [connId]: "" } }));
  connectOneClick(project, c, (fn: (p: Project) => Project) => useStudio.getState().commit(fn))
    .then((account) => useStudio.getState().flash(`${connectionName(c)} connected${account ? ` as ${account}` : ""}`))
    .catch((e: unknown) => useSignIn.setState((s) => ({ err: { ...s.err, [connId]: e instanceof Error ? e.message : String(e) } })))
    .finally(() => useSignIn.setState({ busy: null }));
}

