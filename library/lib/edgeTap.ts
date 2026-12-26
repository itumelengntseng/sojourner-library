// L58: in the Paged layout, a tap on the right edge of the text turns to the next page and on the left edge back,
// as in an e-reader. Only a touch or pen tap (never a mouse), not a drag, not on a highlight, note, link or button,
// and not with text selected (that's a highlight being made). Nothing is stored.

export type EdgeTap = {
  pointerType: string;
  /** Where the tap landed, measured from the left of the text box. */
  x: number;
  /** The text box's width. */
  width: number;
  /** How far the finger moved between down and up, in pixels. */
  moved: number;
  onControl: boolean;
  hasSelection: boolean;
};

/** The edge's width: a little over a quarter of the text, at most 140px, so the middle stays for reading and selecting. */
export const edgeWidth = (width: number) => Math.min(width * 0.28, 140);

/** 1 for the next page, -1 for the one before, 0 for no turn. */
export function edgeTapDirection(t: EdgeTap): 1 | -1 | 0 {
  if (t.pointerType === "mouse" || t.moved > 12 || t.onControl || t.hasSelection || !(t.width > 0)) return 0;
  const edge = edgeWidth(t.width);
  if (t.x >= t.width - edge) return 1;
  if (t.x <= edge) return -1;
  return 0;
}

/** The parts of the page a tap leaves alone. */
export const TAP_CONTROLS = "a, button, input, textarea, select, label, mark, aside";
