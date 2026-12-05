import { Cpu } from "lucide-react";
import { Button, Switch, TextInput } from "../ui/kit.tsx";
import { checkAi } from "../ai/wren-ai.ts";
import { OLLAMA, checkOwn, setOwn, useOwn } from "../ai/own-model.ts";
import { adoptAgentModel, agentModel } from "../ai/agent-model.ts";

/** v2.5e: run JXCode AI on your own model (Ollama's wren-import by default), remembered on this device. */
export function OwnModelRow() {
  const o = useOwn();
  const flip = (on: boolean) => { setOwn({ on }); void checkAi(true); if (on) void checkOwn(); };
  return (
    <div className="own-model" data-own-model>
      <label className="own-model__top">
        <Cpu size={15} strokeWidth={2.4} />
        <span>Use my own model</span>
        <Switch checked={o.on} onChange={flip} label="Use my own model" />
      </label>
      {(() => { const a = agentModel(); return a && (!o.on || a.base !== o.base || a.model !== o.model) ? (
        <Button kind="tinted" size="sm" onClick={() => { adoptAgentModel(); void checkAi(true); void checkOwn(); }}>Use JXCode Agent's model ({a.model} · {a.name})</Button>
      ) : null; })()}
      {o.on && (
        <div className="own-model__fields">
          <TextInput ariaLabel="Model address" value={o.base} onChange={(v) => setOwn({ base: v })} placeholder={OLLAMA} mono />
          <TextInput ariaLabel="Model name" value={o.model} onChange={(v) => setOwn({ model: v })} placeholder="wren-import" mono />
          <TextInput ariaLabel="Model key (optional)" value={o.key} onChange={(v) => setOwn({ key: v })} placeholder="Key (only if it needs one)" mono />
          <div className="own-model__check">
            <Button kind="gray" size="sm" disabled={o.status === "checking" || !o.base.trim() || !o.model.trim()} onClick={() => void checkOwn()}>{o.status === "checking" ? "Checking…" : "Check"}</Button>
            {o.status === "ok" && <span className="hint" data-own-ok>Ready: {o.model}</span>}
            {o.status === "error" && <span className="hint hint--warn" data-own-error>{o.message}</span>}
          </div>
          <p className="hint">For the upstream model kit, run <code>ollama create wren-import -f Modelfile</code>. You can also use an OpenAI-compatible service such as LM Studio, llama.cpp, or vLLM.</p>
        </div>
      )}
    </div>
  );
}
