/**
 * Wiring between the Board (infinite canvas) and the canvases inside its frames. Frame documents
 * live in iframes, so wheel/pan/space/reveal requests from inside them come through here; the Board
 * fills these in while it's mounted.
 */
export interface BoardBridge {
  /** A Board is on screen. */
  live: boolean;
  /** Wheel inside a frame's document (pans; Ctrl/Cmd or pinch zooms). */
  wheel(e: WheelEvent, frame: HTMLIFrameElement): void;
  /** Middle-button drag that started inside a frame's document. */
  panFrom(doc: Document, e: PointerEvent): void;
  /** Space held (hand tool) from inside a frame's document. */
  hand(on: boolean): void;
  /** Bring a rect of a frame's page (iframe px) into view if it's off screen. */
  reveal(frame: HTMLIFrameElement, r: { x: number; y: number; w: number; h: number }): void;
  zoomBy(f: number): void;
  /** 100% around the center. */
  actual(): void;
  /** Everything. */
  fit(): void;
  /** The frame being edited. */
  focus(): void;
}

const noop = () => {};
export const board: BoardBridge = { live: false, wheel: noop, panFrom: noop, hand: noop, reveal: noop, zoomBy: noop, actual: noop, fit: noop, focus: noop };

export function resetBoardBridge() {
  Object.assign(board, { live: false, wheel: noop, panFrom: noop, hand: noop, reveal: noop, zoomBy: noop, actual: noop, fit: noop, focus: noop });
}

/** The canvas document of a board frame (set on the frame's <html>). */
export const isBoardDoc = (doc: Document | null | undefined) => !!doc?.documentElement?.dataset.board;

// Handy for tests and debugging from the console.
if (typeof window !== "undefined") (window as unknown as { __nbBoard?: BoardBridge }).__nbBoard = board;
