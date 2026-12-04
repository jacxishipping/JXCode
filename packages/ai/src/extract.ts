/** Strip a model reply down to the WrenML (it may wrap it in a code fence). */
export function extractWrenML(reply: string): string {
  const m = /```(?:wrenml|wren|text)?\n([\s\S]*?)```/.exec(reply);
  return (m ? m[1]! : reply).replace(/\s+$/, "");
}
