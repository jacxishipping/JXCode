/** Shared drag payload: dataTransfer contents aren't readable during dragover, so we keep it here. */
export type DragPayload = { kind: "new"; type: string } | { kind: "move"; id: string };
let payload: DragPayload | null = null;
export const setDrag = (p: DragPayload | null) => { payload = p; };
export const getDrag = () => payload;
