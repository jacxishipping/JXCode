import { useEffect, useState } from "react";
import { Button, Modal, Select, Switch, TextInput } from "../ui/kit.tsx";
import { answerAsk, formValues, useAsk } from "../integrations/mcpAsk.ts";

/** A connected MCP server needs something from you mid-call: a form to fill in, or a reply in place of a model. */
export function McpAskDialog() {
  const ask = useAsk();
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [reply, setReply] = useState("");
  useEffect(() => {
    setReply("");
    if (ask?.kind === "elicit") setVals(Object.fromEntries(Object.entries(ask.schema.properties ?? {}).filter(([, p]) => p.default !== undefined).map(([k, p]) => [k, p.default])));
  }, [ask]);
  if (!ask) return null;
  const cancel = () => answerAsk(ask, ask.kind === "elicit" ? { action: "cancel" } : { role: "assistant", content: { type: "text", text: "" }, model: "declined", stopReason: "declined" });
  if (ask.kind === "elicit") {
    const props = Object.entries(ask.schema.properties ?? {});
    const missing = (ask.schema.required ?? []).filter((k) => { const v = vals[k]; return v === undefined || v === ""; });
    return (
      <Modal open onClose={cancel} title={`${ask.server} is asking`}>
        <div className="mcpask">
          <p className="mcpask__msg">{ask.message}</p>
          {props.map(([k, p]) => {
            const label = String(p.title ?? k) + ((ask.schema.required ?? []).includes(k) ? "" : " (optional)");
            const en = (p.enum ?? (p.oneOf as { const: string; title?: string }[] | undefined)?.map((o) => o.const)) as string[] | undefined;
            return (
              <label key={k} className="mcpask__field" data-field={k}>
                {p.type === "boolean" ? <Switch checked={!!vals[k]} onChange={(v) => setVals({ ...vals, [k]: v })} label={label} /> : <>
                  <span>{label}</span>
                  {en ? <Select ariaLabel={label} value={String(vals[k] ?? "")} options={[{ value: "", label: "Pick one" }, ...en.map((e, i) => ({ value: e, label: String((p.enumNames as string[] | undefined)?.[i] ?? (p.oneOf as { const: string; title?: string }[] | undefined)?.find((o) => o.const === e)?.title ?? e) }))]} onChange={(v) => setVals({ ...vals, [k]: v })} />
                    : <TextInput ariaLabel={label} value={String(vals[k] ?? "")} onChange={(v) => setVals({ ...vals, [k]: v })} placeholder={String(p.description ?? "")} />}
                </>}
              </label>
            );
          })}
          <div className="mcpask__actions">
            <Button kind="gray" onClick={() => answerAsk(ask, { action: "decline" })}>Decline</Button>
            <Button disabled={missing.length > 0} onClick={() => answerAsk(ask, { action: "accept", content: formValues(ask.schema, vals) })}>Send</Button>
          </div>
          <p className="mcpask__note">Only what you type here goes back to the server.</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={cancel} title={`${ask.server} wants a model reply`}>
      <div className="mcpask">
        <p className="mcpask__msg">This server asked to use an AI model. JXCode does not provide one automatically. Write a reply or decline.</p>
        <div className="mcpask__convo">
          {ask.systemPrompt && <div className="mcpask__line mcpask__line--sys">{ask.systemPrompt}</div>}
          {ask.messages.map((m, i) => <div key={i} className={`mcpask__line mcpask__line--${m.role}`}>{m.content?.text ?? ""}</div>)}
        </div>
        <TextInput multiline rows={4} ariaLabel="Your reply" value={reply} onChange={setReply} placeholder="Your reply" />
        <div className="mcpask__actions">
          <Button kind="gray" onClick={cancel}>Decline</Button>
          <Button disabled={!reply.trim()} onClick={() => answerAsk(ask, { role: "assistant", content: { type: "text", text: reply.trim() }, model: "wren-person", stopReason: "endTurn" })}>Send reply</Button>
        </div>
      </div>
    </Modal>
  );
}
