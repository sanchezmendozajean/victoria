/** Curved double arrow shown just outside the bounding-box corners (rotate). */
const ROTATE_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'>" +
  "<path d='M5 15a8 8 0 0 1 14 0' stroke='white' stroke-width='4'/><path d='M3 14l2 4 4-2M21 14l-2 4-4-2' stroke='white' stroke-width='4'/>" +
  "<path d='M5 15a8 8 0 0 1 14 0' stroke='black' stroke-width='1.6'/><path d='M3 14l2 4 4-2M21 14l-2 4-4-2' stroke='black' stroke-width='1.6'/></svg>";

export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(ROTATE_SVG)}") 12 12, crosshair`;

/**
 * Pixel maps of Illustrator's pointers, tip at the upper left (the hotspot is the pixel at 0, 0): `#` white, `o` black,
 * `.` transparent. They are drawn crisp at their own size, one pixel per cursor pixel.
 */
const SELECT_PIXELS = [
  '##............',
  '###...........',
  '#o##..........',
  '#oo##.........',
  '#ooo##........',
  '#oooo##.......',
  '#ooooo##......',
  '#oooooo##.....',
  '#ooooooo##....',
  '#oooooooo##...',
  '#ooooooooo##..',
  '#oooooooooo##.',
  '#oooo########.',
  '#ooo##........',
  '#oo##.........',
  '#o##..........',
  '###...........',
  '##............',
];
const DIRECT_PIXELS = [
  '##............',
  '###...........',
  '#o##..........',
  '#oo##.........',
  '#ooo##........',
  '#o#oo##.......',
  '#o##oo##......',
  '#o###oo##.....',
  '#o####oo##....',
  '#o#####oo##...',
  '#o######oo##..',
  '#o##ooooooo##.',
  '#o#oo########.',
  '#ooo##........',
  '#oo##.........',
  '#o##..........',
  '###...........',
  '##............',
];

/** Pixels written into rows (`at` = column, row of the pixel at the badge's upper left). */
function stamp(rows: readonly string[], badge: readonly string[], at: { x: number; y: number }, width: number, height: number): string[] {
  const grid = Array.from({ length: height }, (_, y) => (rows[y] ?? '').padEnd(width, '.').split(''));
  badge.forEach((line, dy) => [...line].forEach((c, dx) => (grid[at.y + dy]![at.x + dx] = c)));
  return grid.map((r) => r.join(''));
}

function pixelCursor(rows: readonly string[]): string {
  const runs = (ch: string, fill: string) => {
    let d = '';
    rows.forEach((row, y) => {
      for (const m of row.matchAll(new RegExp(`\\${ch}+`, 'g'))) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    return d ? `<path fill='${fill}' d='${d}'/>` : '';
  };
  const w = rows[0]!.length;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${rows.length}' viewBox='0 0 ${w} ${rows.length}' shape-rendering='crispEdges'>${runs('o', 'black')}${runs('#', 'white')}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0, default`;
}

/** Selection tool: black arrowhead with a white edge. */
export const SELECT_CURSOR = pixelCursor(SELECT_PIXELS);

/**
 * Direct Selection tool: white arrowhead with a black ring. It is also the arrow of the Selection tool while the pointer of
 * a dragged object is over an anchor of another object, so releasing leaves the grabbed point exactly there (Illustrator's
 * "Snap to Point").
 */
export const DIRECT_CURSOR = pixelCursor(DIRECT_PIXELS);
export const ANCHOR_SNAP_CURSOR = DIRECT_CURSOR;

/** The white arrowhead with a small square: Direct Selection over an anchor (or about to land on one). */
export const DIRECT_ANCHOR_CURSOR = pixelCursor(stamp(DIRECT_PIXELS, ['#####', '#ooo#', '#ooo#', '#ooo#', '#####'], { x: 11, y: 14 }, 17, 19));

/** A dot in the open notch under the arrow: the pointer is over something a click would select. */
const DOT = ['.###.', '#ooo#', '#ooo#', '#ooo#', '.###.'];
const withDot = (rows: readonly string[]) => pixelCursor(stamp(rows, DOT, { x: 5, y: 14 }, 14, 19));
export const SELECT_OVER_CURSOR = withDot(SELECT_PIXELS);
export const DIRECT_OVER_CURSOR = withDot(DIRECT_PIXELS);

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
