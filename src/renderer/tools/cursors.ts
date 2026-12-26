/** Curved double arrow shown just outside the bounding-box corners (rotate). */
const ROTATE_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'>" +
  "<path d='M5 15a8 8 0 0 1 14 0' stroke='white' stroke-width='4'/><path d='M3 14l2 4 4-2M21 14l-2 4-4-2' stroke='white' stroke-width='4'/>" +
  "<path d='M5 15a8 8 0 0 1 14 0' stroke='black' stroke-width='1.6'/><path d='M3 14l2 4 4-2M21 14l-2 4-4-2' stroke='black' stroke-width='1.6'/></svg>";

export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(ROTATE_SVG)}") 12 12, crosshair`;

/** The pointer arrow, tip at (4, 3) of a 28×28 box (same shape for Selection and Direct Selection, as in Illustrator). */
const POINTER = "<path d='M4 3v19l5-4.6 3.4 7.6 3.2-1.4-3.4-7.4H19z'/>";
const pointerSvg = (layers: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'>${layers}</svg>`)}") 4 3, default`;
const pointerLayer = (stroke: string, width: number, fill: string) => `<g stroke='${stroke}' stroke-width='${width}' fill='${fill}' stroke-linejoin='round'>${POINTER}</g>`;

/** Selection tool: black arrow with a white edge. */
export const SELECT_CURSOR = pointerSvg(pointerLayer('white', 2.4, 'black') + pointerLayer('black', 0.1, 'black'));

/**
 * Direct Selection tool: white arrow with a black edge (and a thin white one outside, to read on dark artwork). It is also
 * the arrow of the Selection tool while the pointer of a dragged object is over an anchor of another object, so releasing
 * leaves the grabbed point exactly there (Illustrator's "Snap to Point").
 */
export const DIRECT_CURSOR = pointerSvg(pointerLayer('white', 3.6, 'white') + pointerLayer('black', 1.4, 'white'));
export const ANCHOR_SNAP_CURSOR = DIRECT_CURSOR;

/** The white arrow with a small square: Direct Selection over an anchor (or about to land on one). */
export const DIRECT_ANCHOR_CURSOR = pointerSvg(
  pointerLayer('white', 3.6, 'white') + pointerLayer('black', 1.4, 'white') + "<rect x='17' y='18' width='6' height='6' fill='black' stroke='white' stroke-width='1.2'/>",
);

export type PenBadge = 'new' | 'continue' | 'close' | 'add' | 'delete' | 'convert' | 'none';

const BADGES: Record<PenBadge, string> = {
  none: '',
  new: "<path d='M20 5v8M16.5 7l7 4M23.5 7l-7 4'/>",
  continue: "<path d='M17 14l6-9'/>",
  close: "<circle cx='20' cy='9' r='3.2'/>",
  add: "<path d='M20 5v8M16 9h8'/>",
  delete: "<path d='M16 9h8'/>",
  convert: "<path d='M16.5 12l3.5-7 3.5 7'/>",
};

/** Nib drawn tip-down-left, turned 90° clockwise about the cursor centre: the tip ends up at the upper left. */
const NIB = "<path transform='rotate(90 14 14)' d='M3 25l2-8 8-5 3 3-5 8z M5 17l4 4'/>";

/** Pen-nib cursors of the Pen family (specs/03 · Pluma · 11): the badge says what a click will do. Tip at the upper left. */
export function penCursor(badge: PenBadge): string {
  const layer = (stroke: string, width: number) =>
    `<g stroke='${stroke}' stroke-width='${width}' fill='none' stroke-linecap='round' stroke-linejoin='round'>${NIB}${BADGES[badge]}</g>`;
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'>" + layer('white', 4) + layer('black', 1.5) + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 3 3, crosshair`;
}

/** Arrow with a badge: "+" merges regions (click or drag), "−" deletes them (Alt). Tip at the upper left. */
export function shapeBuilderCursor(mode: 'merge' | 'delete'): string {
  const arrow = "<path d='M4 3l0 15 4-4 3 7 3-1.5-3-6.5 6 0z'/>";
  const badge = mode === 'merge' ? "<path d='M20 6v8M16 10h8'/>" : "<path d='M16 10h8'/>";
  const layer = (stroke: string, width: number) => `<g stroke='${stroke}' stroke-width='${width}' fill='${stroke === 'black' ? 'white' : 'none'}' stroke-linecap='round' stroke-linejoin='round'>${arrow}${badge}</g>`;
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'>" + layer('white', 4) + layer('black', 1.4) + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 4 3, crosshair`;
}
