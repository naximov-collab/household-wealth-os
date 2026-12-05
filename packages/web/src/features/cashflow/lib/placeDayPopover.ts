/** Viewport placement for the calendar day card — first paint, no second-frame jump. */

const POP_PAD = 12;
const POP_GAP = 8;
const POP_WIDTH = 340;
const POP_MIN_H = 120;

export type PopBox = {
  top: number;
  left: number;
  width: number;
  maxH: number;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Phone sheet is handled in CSS — skip desktop coords. */
export function isPhonePop(): boolean {
  return window.matchMedia("(max-width: 640px)").matches;
}

export function popWidth(): number {
  return Math.min(POP_WIDTH, window.innerWidth - POP_PAD * 2);
}

/**
 * Place a box of known size next to an anchor. Flips up/left when the
 * cell is near an edge, then clamps to padding so the box stays on-screen.
 */
export function placeDayPopover(
  anchor: DOMRect,
  size: { w: number; h: number },
): PopBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(size.w, vw - POP_PAD * 2);
  const roomH = vh - POP_PAD * 2;
  const h = clamp(size.h, POP_MIN_H, roomH);

  const spaceBelow = vh - POP_PAD - (anchor.bottom + POP_GAP);
  const spaceAbove = anchor.top - POP_GAP - POP_PAD;
  const openUp = h > spaceBelow && spaceAbove > spaceBelow;

  const maxH = clamp(
    openUp ? spaceAbove : spaceBelow,
    POP_MIN_H,
    roomH,
  );

  let left = anchor.left;
  if (left + width > vw - POP_PAD) left = anchor.right - width;
  if (left < POP_PAD) left = POP_PAD;
  if (left + width > vw - POP_PAD) left = vw - POP_PAD - width;

  let top = openUp
    ? anchor.top - POP_GAP - Math.min(h, maxH)
    : anchor.bottom + POP_GAP;
  const usedH = Math.min(h, maxH);
  if (top < POP_PAD) top = POP_PAD;
  if (top + usedH > vh - POP_PAD) top = vh - POP_PAD - usedH;

  return { top, left, width, maxH };
}
