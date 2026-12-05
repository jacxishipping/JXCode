import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { useStudio } from "../state.ts";
import { answerAsk, useAgents } from "./agents.ts";

/**
 * v2.5c an agent is signing in to this project (OAuth): an iOS-style alert, wherever you are in JXCode. One tap allows
 * it (the agent's browser page then finishes by itself); Don't Allow sends it away.
 */
export function AgentAsk() {
  const asks = useAgents((s) => s.asks);
  const project = useStudio((s) => s.project?.name ?? "this project");
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  const ask = asks.find((a) => a.expires > Date.now());
  if (!ask) return null;
  const go = (allow: boolean) => void answerAsk(ask.request, allow).then((ok) => useStudio.getState().flash(ok ? (allow ? `${ask.client} can work on ${project} now` : "Not allowed") : "That sign-in timed out: start again from the agent"));
  return (
    <div className="ask-dim" role="presentation">
      <div className="ask-alert" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text" data-ask={ask.request}>
        <span className="ask-alert__icon"><Bot size={22} strokeWidth={2.4} color="#fff" /></span>
        <h2 id="ask-title" className="ask-alert__title">Allow “{ask.client}” to work on {project}?</h2>
        <p id="ask-text" className="ask-alert__text">It will be able to read and {useAgents.getState().cfg?.edit === false ? "export" : "edit"} this project while it's open in JXCode{ask.host ? ` (signing in from ${ask.host})` : ""}. You can revoke access in Agents.</p>
        <div className="ask-alert__buttons">
          <button type="button" className="ask-alert__btn" onClick={() => go(false)}>Don't Allow</button>
          <button type="button" className="ask-alert__btn ask-alert__btn--main" onClick={() => go(true)} autoFocus>Allow</button>
        </div>
      </div>
    </div>
  );
}
