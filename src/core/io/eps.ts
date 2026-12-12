import { createClipGroup, createCompound, createGroup, createPath, defaultStroke } from '../model/factory';
import { cloneNode } from '../model/clone';
import { gradientTransform } from '../model/gradient';
import type { IdGenerator } from '../model/ids';
import { applyToPoint, IDENTITY, invert, multiply, rotation, scaling, translation } from '../model/matrix';
import { zstdDecompress } from './zstd';
import type { Anchor, AppearanceItem, ClipGroupNode, Color, Gradient, GradientStop, Matrix, Node, PathNode, StrokeStyle, Vec2 } from '../model/types';

// Reader of simple EPS files (specs/08 · Formatos EPS y AI). It is a small PostScript interpreter that
// understands what vector EPS files are made of: paths, solid colours, strokes, dashes, clipping, procedures,
// axial and radial shadings (`shfill`, as Illustrator writes its gradients) and the compact operators of
// Adobe Illustrator's own EPS dialect (AI3–AI8). Images, text, patterns, fonts and binary sections are not
// supported: they are skipped and reported.

export interface EpsResult {
  /** Size of the bounding box, pt. */
  width: number;
  height: number;
  /** Gradients the nodes' paints refer to (to be added to the document's resources). */
  gradients: Gradient[];
  /** Set when the file records an artboard larger than the artwork's box (the nodes are already centred in it). */
  page?: { width: number; height: number };
  /** Every artboard of an Illustrator file (when its native data is readable), positioned in the nodes' coordinates. */
  artboards?: EpsArtboard[];
  /** Top-level objects, bottom to top, in artboard coordinates (Y down, origin at the box corner). */
  nodes: Node[];
  /** What was skipped or approximated (already-translated strings are the caller's job: these are codes + detail). */
  warnings: EpsWarning[];
}

export type EpsWarning = { code: 'text' | 'image' | 'gradient' | 'pattern' | 'operator' | 'halted' | 'limit'; detail?: string };

export class EpsFormatError extends Error {}

/**
 * The short operators that the procset Adobe_AGM_Core defines in EPS files saved by recent Illustrator versions ("AI11EPS",
 * Illustrator 11+ with PostScript level 2/3 output): each one is an alias of standard operators. The prolog that defines
 * them is not run, so they are mapped here.
 */
// TextDecoder exists in every runtime (Node, Electron, browsers) but not in this project's DOM-free lib set.
declare const TextDecoder: new (label: string) => { decode(input: Uint8Array): string };

const AGM_ALIASES: Record<string, readonly string[]> = {
  np: ['newpath'], mo: ['moveto'], li: ['lineto'], cv: ['curveto'], cp: ['closepath'],
  clp: ['clip', 'newpath'], eclp: ['eoclip', 'newpath'], nclp: ['newpath', 'clip'],
  f: ['fill'], ef: ['eofill'], '@': ['stroke'], ct: ['concat'],
  lw: ['setlinewidth'], lc: ['setlinecap'], lj: ['setlinejoin'], ml: ['setmiterlimit'], dsh: ['setdash'],
  gry: ['setgray'], rgb: ['setrgbcolor'], cmyk: ['setcmykcolor'], nzopmsc: ['setcmykcolor'],
  sop: ['setoverprint'], sadj: ['setstrokeadjust'], pgsv: [], pgrs: [], gset: [], gcln: [],
};
/** AGM operators for fonts and text (not supported: skipped with a warning). */
const AGM_TEXT = new Set(['nf', 'msf', 'xsh', 'sh', 'ash', 'wsh', 'awsh', 'ct_VMDictPut', 'xshw', 'tr']);

type Str = { k: 'str'; v: string };
type Lit = { k: 'lit'; v: string };
type Op = { k: 'op'; v: string };
type Proc = { k: 'proc'; v: Item[] };
type Arr = { k: 'arr'; v: Val[] };
type Dict = { k: 'dict'; v: Map<string, Val> };
type Mark = { k: 'mark' };
type Val = number | boolean | Str | Lit | Proc | Arr | Dict | Mark;
type Item = Val | Op;

const MAX_STEPS = 4_000_000;
const MAX_NODES = 200_000;

// ── Text decoding ──

function latin1(bytes: Uint8Array): string {
  // Chunks are joined once: appending to one string a chunk at a time takes seconds on a 100 MB file.
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 32768) as unknown as number[]));
  return parts.join('');
}

const XMP_UNIT_PT: Record<string, number> = { points: 1, pixels: 1, inches: 72, centimeters: 72 / 2.54, millimeters: 72 / 25.4, picas: 12 };

/** The page size Illustrator records in the XMP packet (`xmpTPg:MaxPageSize`), in pt. */
function xmpPageSize(text: string): { width: number; height: number } | null {
  const block = /<xmpTPg:MaxPageSize[^>]*>([\s\S]*?)<\/xmpTPg:MaxPageSize>/.exec(text)?.[1];
  if (!block) return null;
  const w = Number(/<stDim:w>\s*([\d.]+)\s*</.exec(block)?.[1]);
  const h = Number(/<stDim:h>\s*([\d.]+)\s*</.exec(block)?.[1]);
  const k = XMP_UNIT_PT[(/<stDim:unit>\s*(\w+)\s*</.exec(block)?.[1] ?? '').toLowerCase()];
  return k && w > 0 && h > 0 ? { width: w * k, height: h * k } : null;
}

/** An artboard of the drawing: position of its top-left corner and size, pt, in the coordinates of the result's nodes. */
export interface EpsArtboard {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface IllustratorBoard {
  /** Size of the area the artboards cover together. */
  width: number;
  height: number;
  padX: number;
  padY: number;
  /** Every artboard of the file, in Illustrator's order. */
  artboards: EpsArtboard[];
  /** Paths with neither fill nor stroke, in artboard coordinates: the PostScript never draws them, only the native data has them. */
  unpainted: Array<{ closed: boolean; anchors: Anchor[] }>;
}

const toBoard = (p: Vec2, left: number, top: number, round: (v: number) => number): Vec2 => ({ x: round(p.x - left), y: round(top - p.y) });

/**
 * The paths of Illustrator's native data (AI3–AI8 operators) that are not painted (`n`, `N`) and lie within the artwork's
 * bounds (patterns and symbols keep their own coordinates elsewhere). Native coordinates: Y up.
 */
function unpaintedPaths(native: string, bounds: [number, number, number, number]): Array<{ closed: boolean; anchors: Anchor[] }> {
  const [x0, y0, x1, y1] = bounds;
  const out: Array<{ closed: boolean; anchors: Anchor[] }> = [];
  let anchors: Anchor[] | null = null;
  let closed = false;
  const corner = (p: Vec2): Anchor => ({ p, in: null, out: null, kind: 'corner' });
  const inside = (p: Vec2 | null) => !p || (p.x >= x0 - 1 && p.x <= x1 + 1 && p.y >= y0 - 1 && p.y <= y1 + 1);
  for (const line of native.split(/\r\n|\r|\n/)) {
    const m = /^((?:[-+\d.eE]+ )+)(m|l|L|c|C|v|V|y|Y)$/.exec(line);
    if (m) {
      const n = (m[1] as string).trim().split(' ').map(Number);
      const op = m[2] as string;
      const pt = (i: number): Vec2 => ({ x: n[i] as number, y: n[i + 1] as number });
      if (op === 'm') {
        anchors = [corner(pt(0))];
        closed = false;
      } else if (anchors) {
        const last = anchors[anchors.length - 1] as Anchor;
        if (op === 'l' || op === 'L') anchors.push(corner(pt(0)));
        else if (op === 'c' || op === 'C') {
          last.out = pt(0);
          anchors.push({ p: pt(4), in: pt(2), out: null, kind: 'corner' });
        } else if (op === 'v' || op === 'V') anchors.push({ p: pt(2), in: pt(0), out: null, kind: 'corner' });
        else {
          last.out = pt(0);
          anchors.push(corner(pt(2)));
        }
      }
      continue;
    }
    if (!anchors) continue;
    if (line === 'h') closed = true;
    else if (line === 'n' || line === 'N') {
      const isClosed = closed || line === 'n';
      if (anchors.length > 1 && anchors.every((a) => inside(a.p) && inside(a.in) && inside(a.out))) {
        const first = anchors[0] as Anchor;
        const last = anchors[anchors.length - 1] as Anchor;
        if (isClosed && anchors.length > 2 && last.p.x === first.p.x && last.p.y === first.p.y) {
          first.in = last.in;
          anchors = anchors.slice(0, -1);
        }
        out.push({ closed: isClosed, anchors });
      }
      anchors = null;
    } else if (/^(f|F|s|S|b|B|W)$/.test(line)) anchors = null;
  }
  return out;
}

/** The artboards in Illustrator's native data (one dictionary each, with two corner points; older files carry no UUID, so the points are what identifies it), Y up, in file order. */
function nativeArtboards(native: string): Array<{ name: string; x0: number; y0: number; x1: number; y1: number }> {
  const out: Array<{ name: string; x0: number; y0: number; x1: number; y1: number }> = [];
  const number = '([-+\\d.eE]+)';
  for (const chunk of native.split('%_/Dictionary :')) {
    if (!chunk.includes('(PositionPoint1)')) continue;
    const point = (n: 1 | 2) => new RegExp(`${number} ${number} /RealPointRelToROrigin\\s*%_\\s*\\(PositionPoint${n}\\)`).exec(chunk);
    const p1 = point(1);
    const p2 = point(2);
    if (!p1 || !p2) continue;
    const [a, b, c, d] = [Number(p1[1]), Number(p1[2]), Number(p2[1]), Number(p2[2])];
    if (![a, b, c, d].every(Number.isFinite) || a === c || b === d) continue;
    const name = /\(((?:[^()\\]|\\.)*)\) \/UnicodeString \(Name\)/.exec(chunk)?.[1]?.replace(/\\(.)/g, '$1') ?? '';
    out.push({ name, x0: Math.min(a, c), y0: Math.min(b, d), x1: Math.max(a, c), y1: Math.max(b, d) });
  }
  return out;
}

/**
 * Illustrator stores its native data inside the EPS (`%AI24_DataStream`: ASCII85 of a Zstandard stream). Among it are the
 * artboard and the artwork's bounds in the same space, which give the artboard's true size and where the artwork sits on it.
 * Returns the artboard size and the offset of the artwork's top-left corner from the artboard's, in pt; null when the data
 * is missing or unreadable.
 */
function illustratorArtboard(text: string): IllustratorBoard | null {
  try {
    const at = text.indexOf('%AI24_DataStream');
    if (at < 0) return null;
    const end = text.indexOf('%AI9_PrivateDataEnd', at);
    const joined = text
      .slice(at + 16, end < 0 ? undefined : end)
      .split(/\r\n|\r|\n/)
      .map((l) => (l.startsWith('%') ? l.slice(1) : l))
      .join('');
    const stop = joined.indexOf('~>');
    // The native data holds ASCII operators and is over 100 MB with images: the built-in decoder is far faster than latin1().
    const native = new TextDecoder('latin1').decode(zstdDecompress(ascii85Bytes(stop < 0 ? joined : joined.slice(0, stop))));
    const box = /^%%HiResBoundingBox:\s*(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/m.exec(native);
    const rects = nativeArtboards(native);
    if (!box || rects.length === 0) return null;
    const [, nx0, ny0, nx1, ny1] = box.map(Number) as [number, number, number, number, number];
    if (![nx0, ny0, nx1, ny1].every(Number.isFinite)) return null;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    // The origin is the top-left corner of the area the artboards cover together (the only artboard's, in the usual case).
    const left = Math.min(...rects.map((r) => r.x0));
    const top = Math.max(...rects.map((r) => r.y1));
    const width = Math.max(...rects.map((r) => r.x1)) - left;
    const height = top - Math.min(...rects.map((r) => r.y0));
    return {
      width: r3(width),
      height: r3(height),
      padX: nx0 - left,
      padY: top - ny1,
      artboards: rects.map((r) => ({ name: r.name, x: r3(r.x0 - left), y: r3(top - r.y1), width: r3(r.x1 - r.x0), height: r3(r.y1 - r.y0) })),
      unpainted: unpaintedPaths(native, [nx0, ny0, nx1, ny1]).map((p) => ({
        closed: p.closed,
        anchors: p.anchors.map((a) => ({ ...a, p: toBoard(a.p, left, top, r3), in: a.in && toBoard(a.in, left, top, r3), out: a.out && toBoard(a.out, left, top, r3) })),
      })),
    };
  } catch {
    return null;
  }
}

/** Unwraps a DOS EPS binary header (preview + PostScript sections) and returns the PostScript text. */
function postscriptOf(bytes: Uint8Array): string {
  if (bytes.length > 30 && bytes[0] === 0xc5 && bytes[1] === 0xd0 && bytes[2] === 0xd3 && bytes[3] === 0xc6) {
    const u32 = (o: number) => (bytes[o] as number) + (bytes[o + 1] as number) * 256 + (bytes[o + 2] as number) * 65536 + (bytes[o + 3] as number) * 16777216;
    return latin1(bytes.subarray(u32(4), u32(4) + u32(8)));
  }
  return latin1(bytes);
}

function boundingBox(text: string): [number, number, number, number] {
  const find = (name: string): [number, number, number, number] | null => {
    const re = new RegExp(`^%%${name}:\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`, 'gm');
    let last: RegExpExecArray | null = null;
    for (let m = re.exec(text); m; m = re.exec(text)) last = m;
    return last ? [Number(last[1]), Number(last[2]), Number(last[3]), Number(last[4])] : null;
  };
  const box = find('HiResBoundingBox') ?? find('BoundingBox');
  if (!box || box[2] <= box[0] || box[3] <= box[1]) throw new EpsFormatError('missing bounding box');
  return box;
}

/** Removes the regions an Illustrator EPS fills with its own prolog and with gradient/pattern definitions. */
function stripIllustrator(text: string, warnings: EpsWarning[]): string {
  const agmFile = /^%%BeginResource: procset Adobe_AGM_Core/m.test(text); // before the prolog (where it is declared) is cut
  const cut = (from: string, to: string, warning?: EpsWarning['code'], throughLine = false) => {
    let out = '';
    let at = 0;
    for (;;) {
      const a = text.indexOf(from, at);
      if (a < 0) break;
      const b = text.indexOf(to, a);
      if (b < 0) break;
      out += text.slice(at, a);
      at = b + to.length;
      if (throughLine) while (at < text.length && text[at] !== '\n' && text[at] !== '\r') at++;
      if (warning && !warnings.some((w) => w.code === warning)) warnings.push({ code: warning });
    }
    text = out + text.slice(at);
  };
  // Raster data (Illustrator embeds placed images as ASCII85 between these markers, often tens of MB): images are not
  // imported, and tokenizing it would take minutes and fill the warnings with garbage.
  cut('%%BeginBinary', '%%EndBinary', 'image', true);
  cut('%%BeginProlog', '%%EndProlog');
  cut('%ADOBeginClientInjection', '%ADOEndClientInjection', undefined, true);
  if (agmFile) {
    // Page setup and trailer only drive Adobe's procsets (which are not run); the drawing sits between them.
    cut('%%BeginPageSetup', '%%EndPageSetup');
    // Subset fonts embedded in the drawing (Type 1 programs, not drawing operators); the text that uses them is reported by its own operators.
    cut('%ADOBeginSubsetFont', '%ADOEndSubsetFont', undefined, true);
    const trailer = text.indexOf('%%PageTrailer');
    if (trailer >= 0) text = text.slice(0, trailer);
  }
  cut('%%BeginSetup', '%%EndSetup');
  cut('%AI5_BeginGradient', '%AI5_EndGradient', 'gradient');
  cut('%AI5_BeginPattern', '%AI5_EndPattern', 'pattern');
  return text;
}

// ── Tokenizer ──

/** Decodes ASCII85 text into bytes (anything outside the alphabet, such as whitespace, is skipped). */
function ascii85Bytes(data: string): Uint8Array {
  // 'z' stands for four zero bytes in one character, so the output can exceed 4/5 of the input: count them first.
  let zeros = 0;
  for (let i = 0; i < data.length; i++) if (data.charCodeAt(i) === 122) zeros++;
  const out = new Uint8Array(Math.ceil((data.length - zeros) / 5) * 4 + zeros * 4 + 4);
  let n = 0;
  let v = 0;
  let count = 0;
  const flush = (size: number) => {
    for (let k = count; k < 5; k++) v = v * 85 + 84;
    for (let k = 0; k < size - 1; k++) out[n++] = Math.floor(v / 256 ** (3 - k)) % 256;
    v = 0;
    count = 0;
  };
  for (let i = 0; i < data.length; i++) {
    const c = data.charCodeAt(i);
    if (c === 122 && count === 0) {
      n += 4; // 'z' is four zero bytes
      continue;
    }
    const code = c - 33;
    if (code < 0 || code > 84) continue;
    v = v * 85 + code;
    if (++count === 5) flush(5);
  }
  if (count > 1) flush(count);
  return out.subarray(0, n);
}

/** Decodes ASCII85 text into a binary (latin-1) string. */
const ascii85 = (data: string): string => latin1(ascii85Bytes(data));

const WS = new Set([' ', '\t', '\n', '\r', '\f', '\0']);
const DELIM = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

function tokenize(text: string): Item[] {
  const root: Item[] = [];
  const stack: Item[][] = [root];
  const push = (item: Item) => (stack[stack.length - 1] as Item[]).push(item);
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i] as string;
    if (WS.has(c)) {
      i++;
    } else if (c === '%') {
      while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
    } else if (c === '(') {
      let depth = 1;
      let v = '';
      i++;
      while (i < n && depth > 0) {
        const d = text[i] as string;
        if (d === '\\') {
          v += text[i + 1] ?? '';
          i += 2;
          continue;
        }
        if (d === '(') depth++;
        else if (d === ')') depth--;
        if (depth > 0) v += d;
        i++;
      }
      push({ k: 'str', v });
    } else if (c === '<' && text[i + 1] === '<') {
      push({ k: 'op', v: '<<' });
      i += 2;
    } else if (c === '>' && text[i + 1] === '>') {
      push({ k: 'op', v: '>>' });
      i += 2;
    } else if (c === '<' && text[i + 1] === '~') {
      // ASCII85 data (shading samples): it may hold any delimiter, so it is read up to its own terminator.
      const end = text.indexOf('~>', i + 2);
      if (end < 0) break;
      push({ k: 'str', v: ascii85(text.slice(i + 2, end)) });
      i = end + 2;
    } else if (c === '<') {
      const end = text.indexOf('>', i);
      if (end < 0) break;
      push({ k: 'str', v: text.slice(i + 1, end).replace(/\s+/g, '') });
      i = end + 1;
    } else if (c === '{') {
      stack.push([]);
      i++;
    } else if (c === '}') {
      if (stack.length > 1) {
        const body = stack.pop() as Item[];
        push({ k: 'proc', v: body });
      }
      i++;
    } else if (c === '[' || c === ']') {
      push({ k: 'op', v: c });
      i++;
    } else if (c === ')' || c === '>') {
      i++;
    } else if (c === '/') {
      let j = i + 1;
      while (j < n && !WS.has(text[j] as string) && !DELIM.has(text[j] as string)) j++;
      push({ k: 'lit', v: text.slice(i + 1, j) });
      i = j;
    } else {
      let j = i;
      while (j < n && !WS.has(text[j] as string) && !DELIM.has(text[j] as string)) j++;
      const word = text.slice(i, j);
      i = j;
      if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(word)) push(Number(word));
      else if (/^\d+#[0-9a-zA-Z]+$/.test(word)) {
        const [radix, digits] = word.split('#') as [string, string];
        push(parseInt(digits, Number(radix)));
      } else push({ k: 'op', v: word });
    }
  }
  while (stack.length > 1) {
    const body = stack.pop() as Item[];
    (stack[stack.length - 1] as Item[]).push({ k: 'proc', v: body });
  }
  return root;
}

// ── Interpreter ──

interface SubPath {
  anchors: Anchor[];
  closed: boolean;
}

interface GState {
  ctm: Matrix;
  fill: Color;
  stroke: Color;
  width: number;
  cap: StrokeStyle['cap'];
  join: StrokeStyle['join'];
  miter: number;
  dash: number[] | null;
  evenOdd: boolean;
  /** Outline of the current clip (the area a `shfill` paints). */
  clipMask: Node | null;
  /** Depth of the container stack when this state was saved (a `clip` opens containers that `grestore` closes). */
  depth: number;
}

const BLACK: Color = { model: 'gray', values: [100] };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rgb = (r: number, g: number, b: number): Color => ({ model: 'rgb', values: [clamp01(r) * 255, clamp01(g) * 255, clamp01(b) * 255].map((v) => Math.round(v * 100) / 100) });
const gray = (g: number): Color => ({ model: 'gray', values: [(1 - clamp01(g)) * 100] });
const cmyk = (c: number, m: number, y: number, k: number): Color => ({ model: 'cmyk', values: [c, m, y, k].map((v) => Math.round(clamp01(v) * 10000) / 100) });

class Halt extends Error {}
class ExitLoop extends Error {}

// ── Shadings ──

type Fn = (t: number) => number[];
const nums_ = (v: Val | undefined): number[] => (typeof v === 'object' && v.k === 'arr' ? v.v.filter((x): x is number => typeof x === 'number') : []);
const dictOf = (v: Val | undefined): Map<string, Val> | null => (typeof v === 'object' && v.k === 'dict' ? v.v : null);
const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A PostScript function dictionary (types 0 sampled, 2 exponential, 3 stitching) as a JS function; null when unsupported. */
function buildFunction(v: Val | undefined, depth = 0): Fn | null {
  const d = dictOf(v);
  if (!d || depth > 8) return null;
  const domain = nums_(d.get('Domain'));
  const d0 = domain[0] ?? 0;
  const d1 = domain[1] ?? 1;
  const type = d.get('FunctionType');
  if (type === 0) {
    const size = nums_(d.get('Size'))[0] ?? 0;
    const range = nums_(d.get('Range'));
    const m = Math.floor(range.length / 2);
    const src = d.get('DataSource');
    const bits = d.get('BitsPerSample');
    if (size < 1 || m < 1 || typeof src !== 'object' || src.k !== 'str' || (bits !== undefined && bits !== 8) || src.v.length < size * m) return null;
    const enc = nums_(d.get('Encode'));
    const dec = nums_(d.get('Decode'));
    const e0 = enc[0] ?? 0;
    const e1 = enc[1] ?? size - 1;
    return (t) => {
      const e = clampTo(e0 + ((t - d0) / (d1 - d0 || 1)) * (e1 - e0), 0, size - 1);
      const i = Math.floor(e);
      const j = Math.min(i + 1, size - 1);
      const f = e - i;
      const out: number[] = [];
      for (let c = 0; c < m; c++) {
        const s = (src.v.charCodeAt(i * m + c) * (1 - f) + src.v.charCodeAt(j * m + c) * f) / 255;
        const lo = dec[2 * c] ?? (range[2 * c] as number);
        const hi = dec[2 * c + 1] ?? (range[2 * c + 1] as number);
        out.push(clampTo(lo + s * (hi - lo), range[2 * c] as number, range[2 * c + 1] as number));
      }
      return out;
    };
  }
  if (type === 2) {
    const c0 = nums_(d.get('C0'));
    const c1 = nums_(d.get('C1'));
    const a = c0.length > 0 ? c0 : [0];
    const b = c1.length > 0 ? c1 : [1];
    const n = typeof d.get('N') === 'number' ? (d.get('N') as number) : 1;
    return (t) => a.map((x, i) => x + ((t - d0) / (d1 - d0 || 1)) ** n * ((b[i] ?? x) - x));
  }
  if (type === 3) {
    const fnsVal = d.get('Functions');
    const fns = typeof fnsVal === 'object' && fnsVal.k === 'arr' ? fnsVal.v.map((f) => buildFunction(f, depth + 1)) : [];
    if (fns.length === 0 || fns.some((f) => f === null)) return null;
    const bounds = nums_(d.get('Bounds'));
    const enc = nums_(d.get('Encode'));
    return (t) => {
      let k = 0;
      while (k < bounds.length && t >= (bounds[k] as number)) k++;
      const lo = k === 0 ? d0 : (bounds[k - 1] as number);
      const hi = k === bounds.length ? d1 : (bounds[k] as number);
      const e0 = enc[2 * k] ?? 0;
      const e1 = enc[2 * k + 1] ?? 1;
      return (fns[k] as Fn)(e0 + ((clampTo(t, d0, d1) - lo) / (hi - lo || 1)) * (e1 - e0));
    };
  }
  return null;
}

/** Samples a function along 0..1 and keeps only the stops that a straight blend between neighbours does not reproduce. */
function sampledStops(fn: Fn, toColor: (c: number[]) => Color | null): GradientStop[] | null {
  const N = 64;
  const samples = Array.from({ length: N }, (_, i) => fn(i / (N - 1)));
  const keep = new Set([0, N - 1]);
  const split = (a: number, b: number) => {
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const f = (i - a) / (b - a);
      const dev = Math.max(...(samples[i] as number[]).map((v, c) => Math.abs(v - ((samples[a] as number[])[c] as number) * (1 - f) - ((samples[b] as number[])[c] as number) * f)));
      if (dev > worst) {
        worst = dev;
        at = i;
      }
    }
    if (at >= 0 && worst > 0.005) {
      keep.add(at);
      split(a, at);
      split(at, b);
    }
  };
  split(0, N - 1);
  const stops: GradientStop[] = [];
  for (const i of [...keep].sort((a, b) => a - b)) {
    const color = toColor(samples[i] as number[]);
    if (!color) return null;
    stops.push({ offset: i / (N - 1), color, opacity: 1 });
  }
  return stops;
}

export function readEps(bytes: Uint8Array, ids: IdGenerator): EpsResult {
  let text = postscriptOf(bytes);
  if (!text.startsWith('%!')) throw new EpsFormatError('not a PostScript file');
  const [llx, lly, urx, ury] = boundingBox(text);
  // The EPS box is only the artwork's bounds. With a larger artboard in the XMP, keep its size and centre the artwork in it
  // (the exact position is not in the PostScript).
  // Illustrator's own data has the exact artboard and the artwork's position on it; it wins when it is readable.
  const board = /^%%Creator:.*Illustrator/m.test(text) ? illustratorArtboard(text) : null;
  const xmp = xmpPageSize(text);
  const bw = urx - llx;
  const bh = ury - lly;
  const page = board ? { width: board.width, height: board.height } : xmp && (xmp.width > bw + 1 || xmp.height > bh + 1) ? { width: Math.max(xmp.width, bw), height: Math.max(xmp.height, bh) } : undefined;
  const padX = board ? board.padX : page ? (page.width - bw) / 2 : 0;
  const padY = board ? board.padY : page ? (page.height - bh) / 2 : 0;
  const warnings: EpsWarning[] = [];
  const gradients: Gradient[] = [];
  /** Shading dictionaries stored by `add_res` (Illustrator names them and fills with `/name /Gradient get_res … shfill`). */
  const shadings = new Map<string, Val>();
  const agm = /^%%BeginResource: procset Adobe_AGM_Core/m.test(text);
  const illustrator = /^%%Creator:.*Illustrator/m.test(text) || /^%AI\d*_/m.test(text);
  if (illustrator) text = stripIllustrator(text, warnings);
  const program = tokenize(text);

  // Output containers: where finished objects go. A clip opens a container that `grestore` (or `Q`) closes.
  const root: Node[] = [];
  const containers: Node[][] = [root];
  const top = () => containers[containers.length - 1] as Node[];
  let nodeCount = 0;

  const stack: Val[] = [];
  const dicts: Dict[] = [{ k: 'dict', v: new Map() }];
  const gstack: GState[] = [];
  let gs: GState = { ctm: IDENTITY, fill: BLACK, stroke: BLACK, width: 1, cap: 'butt', join: 'miter', miter: 10, dash: null, evenOdd: false, clipMask: null, depth: 1 };
  let subpaths: SubPath[] = [];
  let open: SubPath | null = null;
  let cur: Vec2 | null = null;
  let start: Vec2 | null = null;
  /** AI compound path in progress: subpaths painted so far plus the appearance of the last one. */
  let compound: { paths: PathNode[]; items: AppearanceItem[]; evenOdd: boolean } | null = null;
  /** AI `q … Q` clipping groups waiting for their mask (`W`). */
  const aiClips: Array<{ group: ClipGroupNode; depth: number }> = [];
  const aiGroups: number[] = [];
  let steps = 0;
  let halted = false;

  const warn = (code: EpsWarning['code'], detail?: string) => {
    if (!warnings.some((w) => w.code === code && w.detail === detail)) warnings.push({ code, detail });
  };

  /** The last operators run, to say where a malformed file went wrong. */
  const trail: string[] = [];
  const pop = (): Val => {
    if (stack.length === 0) throw new EpsFormatError(`stack underflow after: ${trail.join(' ')}`);
    return stack.pop() as Val;
  };
  const num = (): number => {
    const v = pop();
    if (typeof v !== 'number') throw new EpsFormatError('number expected');
    return v;
  };
  const nums = (count: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.unshift(num());
    return out;
  };

  const toDevice = (x: number, y: number): Vec2 => applyToPoint(gs.ctm, { x, y });
  const userOf = (p: Vec2): Vec2 => {
    const inv = invert(gs.ctm);
    return inv ? applyToPoint(inv, p) : p;
  };
  const scaleFactor = () => Math.sqrt(Math.abs(gs.ctm[0] * gs.ctm[3] - gs.ctm[1] * gs.ctm[2])) || 1;

  // ── Paths ──
  const corner = (p: Vec2): Anchor => ({ p, in: null, out: null, kind: 'corner' });
  const moveTo = (p: Vec2) => {
    open = { anchors: [corner(p)], closed: false };
    subpaths.push(open);
    cur = p;
    start = p;
  };
  const ensure = (): SubPath | null => {
    if (open && !open.closed) return open;
    if (!cur) return null; // PostScript raises nocurrentpoint
    open = { anchors: [corner(start ?? cur)], closed: false };
    subpaths.push(open);
    return open;
  };
  const lineTo = (p: Vec2) => {
    const sp = ensure();
    if (!sp) return;
    sp.anchors.push(corner(p));
    cur = p;
  };
  const curveTo = (c1: Vec2, c2: Vec2, p: Vec2) => {
    const sp = ensure();
    if (!sp) return;
    (sp.anchors[sp.anchors.length - 1] as Anchor).out = c1;
    sp.anchors.push({ p, in: c2, out: null, kind: 'corner' });
    cur = p;
  };
  const closePath = () => {
    if (open && !open.closed) {
      open.closed = true;
      cur = start;
    }
  };
  const newPath = () => {
    subpaths = [];
    open = null;
    cur = null;
    start = null;
  };

  const toArtboard = (p: Vec2): Vec2 => ({ x: Math.round((p.x - llx + padX) * 1000) / 1000, y: Math.round((ury - p.y + padY) * 1000) / 1000 });

  /** Subpaths in artboard space (Y flipped), a closing duplicate of the first point folded into it. */
  const finishedPaths = (): PathNode[] => {
    const out: PathNode[] = [];
    for (const sp of subpaths) {
      if (sp.anchors.length === 0 || (sp.anchors.length === 1 && !sp.closed)) continue;
      const flip = toArtboard;
      let anchors: Anchor[] = sp.anchors.map((a) => ({ p: flip(a.p), in: a.in ? flip(a.in) : null, out: a.out ? flip(a.out) : null, kind: 'corner' as const }));
      if (sp.closed && anchors.length > 2) {
        const first = anchors[0] as Anchor;
        const last = anchors[anchors.length - 1] as Anchor;
        if (Math.abs(first.p.x - last.p.x) < 1e-6 && Math.abs(first.p.y - last.p.y) < 1e-6) {
          first.in = last.in;
          anchors = anchors.slice(0, -1);
        }
      }
      out.push(createPath(ids, anchors, sp.closed));
    }
    return out;
  };

  const strokeStyle = (): StrokeStyle => {
    const k = scaleFactor();
    return { ...defaultStroke(), width: Math.max(0, gs.width * k), cap: gs.cap, join: gs.join, miterLimit: gs.miter, dash: gs.dash && gs.dash.length > 0 ? gs.dash.map((d) => d * k) : null };
  };
  const itemsFor = (fill: boolean, stroke: boolean): AppearanceItem[] => {
    const items: AppearanceItem[] = [];
    if (fill) items.push({ kind: 'fill', paint: { type: 'solid', color: gs.fill }, opacity: 1, modifiers: [] });
    if (stroke) items.push({ kind: 'stroke', paint: { type: 'solid', color: gs.stroke }, stroke: strokeStyle(), opacity: 1, modifiers: [] });
    return items;
  };

  const emit = (node: Node) => {
    if (++nodeCount > MAX_NODES) {
      warn('limit');
      throw new Halt();
    }
    top().push(node);
  };

  /** Paints the current path; `evenOdd` is the fill rule for this operation. */
  const paint = (fill: boolean, stroke: boolean, evenOdd = gs.evenOdd) => {
    const paths = finishedPaths();
    if (paths.length === 0) return;
    const items = itemsFor(fill, stroke);
    if (compound) {
      compound.paths.push(...paths);
      compound.items = items;
      compound.evenOdd = evenOdd;
      return;
    }
    if (paths.length === 1) {
      const node = paths[0] as PathNode;
      node.appearance = { items };
      emit(node);
    } else {
      const node = createCompound(ids, paths, evenOdd ? 'evenodd' : 'nonzero');
      node.appearance = { items };
      emit(node);
    }
  };

  /** The current path becomes a clip: a clip group opens and the following objects go inside it. */
  const clip = (evenOdd: boolean, group?: ClipGroupNode) => {
    const paths = finishedPaths();
    if (paths.length === 0) return;
    const mask: Node = paths.length === 1 ? (paths[0] as PathNode) : createCompound(ids, paths, evenOdd ? 'evenodd' : 'nonzero');
    mask.appearance = { items: [] };
    gs = { ...gs, clipMask: mask };
    const target = group ?? createClipGroup(ids, []);
    target.children = [mask] as ClipGroupNode['children'];
    if (!group) emit(target);
    containers.push(target.children as unknown as Node[]);
  };

  const grestoreTo = (depth: number) => {
    while (containers.length > depth) containers.pop();
  };

  /** `shfill`: paints the current clip area with an axial (2) or radial (3) shading as a gradient fill. Returns false when unsupported. */
  const shade = (dict: Val | undefined): boolean => {
    const d = dictOf(dict);
    const mask = gs.clipMask;
    if (!d || !mask) return false;
    const type = d.get('ShadingType');
    const coords = nums_(d.get('Coords'));
    const fn = buildFunction(d.get('Function'));
    if (!fn || (type !== 2 && type !== 3) || coords.length < (type === 2 ? 4 : 6)) return false;
    const probe = fn(0);
    const toColor = (c: number[]): Color | null => (c.length === 4 ? cmyk(c[0] as number, c[1] as number, c[2] as number, c[3] as number) : c.length === 3 ? rgb(c[0] as number, c[1] as number, c[2] as number) : c.length === 1 ? gray(c[0] as number) : null);
    if (!toColor(probe)) return false;
    let stops = sampledStops(fn, toColor);
    if (!stops) return false;
    const point = (x: number, y: number): Vec2 => toArtboard(toDevice(x, y));
    let transform: Matrix;
    if (type === 2) {
      transform = gradientTransform(point(coords[0] as number, coords[1] as number), point(coords[2] as number, coords[3] as number));
    } else {
      // Radial: the outer circle is the unit circle; an inner radius becomes the start of the ramp.
      const [, , r0, x1, y1, r1] = coords as [number, number, number, number, number, number];
      if (r1 <= 0) return false;
      const k = clamp01(r0 / r1);
      if (k > 0) stops = [{ ...(stops[0] as GradientStop), offset: 0 }, ...stops.map((s) => ({ ...s, offset: k + (1 - k) * s.offset }))];
      const [a, b, c, dd] = gs.ctm;
      const aspect = Math.hypot(c, dd) / (Math.hypot(a, b) || 1);
      transform = gradientTransform(point(x1, y1), point(x1 + r1, y1), aspect);
    }
    const gradient: Gradient = { id: ids(), name: '', type: type === 2 ? 'linear' : 'radial', stops };
    gradients.push(gradient);
    const fill = cloneNode(mask, ids, new Map());
    fill.appearance = { items: [{ kind: 'fill', paint: { type: gradient.type, gradientId: gradient.id, transform }, opacity: 1, modifiers: [] }] };
    emit(fill);
    return true;
  };

  // ── Execution ──
  const lookup = (name: string): Val | undefined => {
    for (let i = dicts.length - 1; i >= 0; i--) {
      const v = (dicts[i] as Dict).v.get(name);
      if (v !== undefined) return v;
    }
    return undefined;
  };

  const run = (items: readonly Item[], depth: number) => {
    if (depth > 200) throw new EpsFormatError('recursion too deep');
    for (let i = 0; i < items.length; i++) {
      if (halted) return;
      if (++steps > MAX_STEPS) {
        warn('limit');
        throw new Halt();
      }
      const item = items[i] as Item;
      if (typeof item === 'number' || typeof item === 'boolean') {
        stack.push(item);
        continue;
      }
      if (item.k === 'op') {
        exec(item.v, depth);
        continue;
      }
      // Procedures in the program are pushed, not run, unless the next operator runs them.
      stack.push(item);
    }
  };

  const runVal = (v: Val, depth: number) => {
    if (typeof v === 'object' && v.k === 'proc') run(v.v, depth + 1);
    else stack.push(v);
  };

  const ARITH: Record<string, (a: number, b: number) => number> = {
    add: (a, b) => a + b,
    sub: (a, b) => a - b,
    mul: (a, b) => a * b,
    div: (a, b) => (b === 0 ? 0 : a / b),
    idiv: (a, b) => (b === 0 ? 0 : Math.trunc(a / b)),
    mod: (a, b) => (b === 0 ? 0 : a % b),
    exp: (a, b) => a ** b,
    atan: (a, b) => ((Math.atan2(a, b) * 180) / Math.PI + 360) % 360,
  };
  const UNARY: Record<string, (a: number) => number> = {
    neg: (a) => -a,
    abs: Math.abs,
    sqrt: Math.sqrt,
    sin: (a) => Math.sin((a * Math.PI) / 180),
    cos: (a) => Math.cos((a * Math.PI) / 180),
    round: (a) => Math.round(a),
    floor: Math.floor,
    ceiling: Math.ceil,
    truncate: Math.trunc,
    cvi: Math.trunc,
    cvr: (a) => a,
    ln: Math.log,
    log: Math.log10,
  };
  const COMPARE: Record<string, (a: number, b: number) => boolean> = {
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    gt: (a, b) => a > b,
    ge: (a, b) => a >= b,
    lt: (a, b) => a < b,
    le: (a, b) => a <= b,
  };
  const IGNORE_POP: Record<string, number> = {
    setflat: 1, i: 1, O: 1, R: 1, A: 1, XR: 1, setoverprint: 1, setstrokeadjust: 1, Xw: 1,
  };
  const IGNORED = new Set(['showpage', 'save', 'restore', 'initgraphics', 'initclip', 'clippath', 'flattenpath', 'bind', 'readonly', 'executeonly', 'LB', 'Lb', 'Ln', 'Bb', 'BB', 'Bg', 'Bc', 'Bh', 'Bm', 'Bd', 'BD', 'Bs', 'BS', 'Bn', 'Bf', 'XI', 'Xz', 'Xs', 'Np', 'Ns', 'TE', 'Tc', 'Pb', 'PB', 'Pn', 'Pc', 'Pe', 'Pr', 'Pt', 'PS', 'xt', 'Z', 'ps', 'gb', 'ge', 'Ap', 'AP', 'Ar', 'AR', 'Ac', 'AC']);
  const TEXT_OPS = new Set(['show', 'ashow', 'widthshow', 'awidthshow', 'kshow', 'xshow', 'yshow', 'xyshow', 'findfont', 'scalefont', 'setfont', 'selectfont', 'makefont', 'To', 'TO', 'Tp', 'TP', 'Tx', 'TX', 'Tj', 'Tr', 'Tf', 'Tl', 'Tm', 'Td', 'Ts', 'Tt', 'Tz', 'Ta', 'Tw', 'TA', 'TC', 'TW', 'TV', 'Tk', 'TL', 'TR', 'Tq', 'XT', 'Xt']);
  const IMAGE_OPS = new Set(['image', 'imagemask', 'colorimage', 'currentfile', 'eexec', 'readhexstring', 'readstring', 'filter', 'shfill', 'setpattern', 'makepattern', 'sethalftone', 'settransfer', 'Xh', 'XH', 'Xm', 'XM', 'XG', 'XF', 'XE', 'XD']);

  function exec(name: string, depth: number): void {
    trail.push(name);
    if (trail.length > 8) trail.shift();
    // User definitions win over built-ins (PostScript prologs redefine `m`, `l`, …).
    const user = lookup(name);
    if (user !== undefined) {
      runVal(user, depth);
      return;
    }
    if (agm) {
      const alias = AGM_ALIASES[name];
      if (alias) {
        for (const op of alias) exec(op, depth);
        return;
      }
      if (name === 'level2' || name === 'level3') { stack.push(true); return; } // the prolog that sets them is not run
      if (name === 'add_res') {
        const kind = pop();
        const value = pop();
        const key = pop();
        if (typeof kind === 'object' && kind.k === 'lit' && kind.v === 'Gradient' && typeof key === 'object' && key.k === 'lit') shadings.set(key.v, value);
        return;
      }
      if (name === 'get_res') {
        const kind = pop();
        const key = pop();
        const found = typeof kind === 'object' && kind.k === 'lit' && kind.v === 'Gradient' && typeof key === 'object' && key.k === 'lit' ? shadings.get(key.v) : undefined;
        stack.push(found ?? { k: 'lit', v: 'resource' });
        return;
      }
      if (name === 'clonedict') return;
      if (name === 'rp') return; // repeat-encoding shorthand inside font encodings
      if (/^[A-Z]{6}[+]/.test(name)) return; // an embedded font's name, operand of nf / msf
      if (AGM_TEXT.has(name)) { warn('text'); stack.length = 0; return; }
    }
    const ai = illustrator && !agm;
    switch (name) {
      // Stack
      case 'pop': pop(); return;
      case 'exch': { const b = pop(); const a = pop(); stack.push(b, a); return; }
      case 'dup': { const a = pop(); stack.push(a, a); return; }
      case 'clear': stack.length = 0; return;
      case 'count': stack.push(stack.length); return;
      case 'copy': { const n = num(); stack.push(...stack.slice(stack.length - n)); return; }
      case 'index': { const n = num(); stack.push(stack[stack.length - 1 - n] as Val); return; }
      case 'roll': {
        const j = num();
        const n = num();
        if (n <= 0 || n > stack.length) return;
        const part = stack.splice(stack.length - n, n);
        const k = ((j % n) + n) % n;
        stack.push(...part.slice(n - k), ...part.slice(0, n - k));
        return;
      }
      case 'mark': case '[': case '<<': stack.push({ k: 'mark' }); return;
      case ']': case '>>': {
        const at = stack.map((v) => typeof v === 'object' && v.k === 'mark').lastIndexOf(true);
        const items = stack.splice(at < 0 ? 0 : at + 1);
        if (at >= 0) stack.pop();
        if (name === ']') {
          stack.push({ k: 'arr', v: items });
          return;
        }
        const entries = new Map<string, Val>();
        for (let k = 0; k + 1 < items.length; k += 2) {
          const key = items[k] as Val;
          if (typeof key === 'object' && key.k === 'lit') entries.set(key.v, items[k + 1] as Val);
        }
        stack.push({ k: 'dict', v: entries });
        return;
      }
      case 'true': stack.push(true); return;
      case 'false': stack.push(false); return;
      case 'matrix': stack.push({ k: 'arr', v: [1, 0, 0, 1, 0, 0] }); return;
      // Dictionaries and definitions
      case 'dict': pop(); stack.push({ k: 'dict', v: new Map() }); return;
      case 'begin': { const d = pop(); if (typeof d === 'object' && d.k === 'dict') dicts.push(d); return; }
      case 'end': if (dicts.length > 1) dicts.pop(); return;
      case 'userdict': case 'systemdict': case 'currentdict': case 'globaldict': stack.push(dicts[dicts.length - 1] as Dict); return;
      case 'def': { const v = pop(); const key = pop(); if (typeof key === 'object' && key.k === 'lit') (dicts[dicts.length - 1] as Dict).v.set(key.v, v); return; }
      case 'store': { const v = pop(); const key = pop(); if (typeof key === 'object' && key.k === 'lit') (dicts[dicts.length - 1] as Dict).v.set(key.v, v); return; }
      case 'load': { const key = pop(); if (typeof key === 'object' && key.k === 'lit') stack.push(lookup(key.v) ?? 0); return; }
      case 'known': { const key = pop(); const d = pop(); stack.push(typeof key === 'object' && key.k === 'lit' && typeof d === 'object' && d.k === 'dict' ? d.v.has(key.v) : false); return; }
      // Control
      case 'if': { const p = pop(); const c = pop(); if (c === true) runVal(p, depth); return; }
      case 'ifelse': { const b = pop(); const a = pop(); const c = pop(); runVal(c === true ? a : b, depth); return; }
      case 'repeat': { const p = pop(); const n = num(); try { for (let i = 0; i < n; i++) runVal(p, depth); } catch (e) { if (!(e instanceof ExitLoop)) throw e; } return; }
      case 'for': {
        const p = pop(); const limit = num(); const inc = num(); const init = num();
        try { for (let v = init; inc > 0 ? v <= limit : v >= limit; v += inc) { stack.push(v); runVal(p, depth); if (inc === 0) break; } } catch (e) { if (!(e instanceof ExitLoop)) throw e; }
        return;
      }
      case 'loop': { const p = pop(); try { for (;;) runVal(p, depth); } catch (e) { if (!(e instanceof ExitLoop)) throw e; } return; }
      case 'exit': throw new ExitLoop();
      case 'exec': runVal(pop(), depth); return;
      case 'and': { const b = pop(); const a = pop(); stack.push(typeof a === 'boolean' && typeof b === 'boolean' ? a && b : (a as number) & (b as number)); return; }
      case 'or': { const b = pop(); const a = pop(); stack.push(typeof a === 'boolean' && typeof b === 'boolean' ? a || b : (a as number) | (b as number)); return; }
      case 'not': { const a = pop(); stack.push(typeof a === 'boolean' ? !a : ~(a as number)); return; }
      // Graphics state
      case 'gsave': gstack.push({ ...gs, depth: containers.length }); return;
      case 'grestore': { const saved = gstack.pop(); if (saved) { gs = saved; grestoreTo(saved.depth); } return; }
      case 'translate': { const [x, y] = nums(2) as [number, number]; gs = { ...gs, ctm: multiply(gs.ctm, translation(x, y)) }; return; }
      case 'scale': { const [x, y] = nums(2) as [number, number]; gs = { ...gs, ctm: multiply(gs.ctm, scaling(x, y)) }; return; }
      case 'rotate': { const a = num(); gs = { ...gs, ctm: multiply(gs.ctm, rotation((a * Math.PI) / 180)) }; return; }
      case 'concat': { const m = pop(); if (typeof m === 'object' && m.k === 'arr' && m.v.length === 6) gs = { ...gs, ctm: multiply(gs.ctm, m.v as Matrix) }; return; }
      case 'setmatrix': { const m = pop(); if (typeof m === 'object' && m.k === 'arr' && m.v.length === 6) gs = { ...gs, ctm: m.v as Matrix }; return; }
      case 'currentmatrix': case 'defaultmatrix': { pop(); stack.push({ k: 'arr', v: [...(name === 'defaultmatrix' ? IDENTITY : gs.ctm)] }); return; }
      case 'setlinewidth': case 'w': gs = { ...gs, width: num() }; return;
      case 'setlinecap': case 'J': gs = { ...gs, cap: (['butt', 'round', 'square'] as const)[num()] ?? 'butt' }; return;
      case 'setlinejoin': case 'j': gs = { ...gs, join: (['miter', 'round', 'bevel'] as const)[num()] ?? 'miter' }; return;
      case 'setmiterlimit': gs = { ...gs, miter: num() }; return;
      case 'setdash': case 'd': {
        pop(); // phase
        const a = pop();
        const d = typeof a === 'object' && a.k === 'arr' ? (a.v.filter((x): x is number => typeof x === 'number')) : [];
        gs = { ...gs, dash: d.length === 0 || d.every((x) => x === 0) ? null : d };
        return;
      }
      case 'setgray': { const g = gray(num()); gs = { ...gs, fill: g, stroke: g }; return; }
      case 'setrgbcolor': { const [r, g, b] = nums(3) as [number, number, number]; gs = { ...gs, fill: rgb(r, g, b), stroke: rgb(r, g, b) }; return; }
      case 'setcmykcolor': { const [c, m, y, k] = nums(4) as [number, number, number, number]; gs = { ...gs, fill: cmyk(c, m, y, k), stroke: cmyk(c, m, y, k) }; return; }
      // Paths and painting
      case 'newpath': newPath(); return;
      case 'moveto': { const [x, y] = nums(2) as [number, number]; moveTo(toDevice(x, y)); return; }
      case 'lineto': { const [x, y] = nums(2) as [number, number]; lineTo(toDevice(x, y)); return; }
      case 'curveto': { const [a, b, c, d, e, f] = nums(6) as [number, number, number, number, number, number]; curveTo(toDevice(a, b), toDevice(c, d), toDevice(e, f)); return; }
      case 'rmoveto': case 'rlineto': {
        const [dx, dy] = nums(2) as [number, number];
        const u = userOf(cur ?? { x: 0, y: 0 });
        const p = toDevice(u.x + dx, u.y + dy);
        if (name === 'rmoveto') moveTo(p); else lineTo(p);
        return;
      }
      case 'rcurveto': {
        const [a, b, c, d, e, f] = nums(6) as [number, number, number, number, number, number];
        const u = userOf(cur ?? { x: 0, y: 0 });
        curveTo(toDevice(u.x + a, u.y + b), toDevice(u.x + c, u.y + d), toDevice(u.x + e, u.y + f));
        return;
      }
      case 'closepath': closePath(); return;
      case 'currentpoint': { const u = userOf(cur ?? { x: 0, y: 0 }); stack.push(u.x, u.y); return; }
      case 'fill': paint(true, false, false); newPath(); return;
      case 'eofill': paint(true, false, true); newPath(); return;
      case 'stroke': paint(false, true); newPath(); return;
      case 'clip': clip(false); return;
      case 'eoclip': clip(true); return;
      case 'shfill': {
        if (!shade(stack.pop())) warn('gradient');
        return;
      }
      case 'rectfill': case 'rectstroke': case 'rectclip': {
        const [x, y, w, h] = nums(4) as [number, number, number, number];
        newPath();
        moveTo(toDevice(x, y)); lineTo(toDevice(x + w, y)); lineTo(toDevice(x + w, y + h)); lineTo(toDevice(x, y + h)); closePath();
        if (name === 'rectfill') paint(true, false, false); else if (name === 'rectstroke') paint(false, true); else clip(false);
        if (name !== 'rectclip') newPath();
        return;
      }
      default:
    }

    if (ai) {
      switch (name) {
        // Illustrator's compact path operators
        case 'm': { const [x, y] = nums(2) as [number, number]; moveTo({ x, y }); return; }
        case 'l': case 'L': { const [x, y] = nums(2) as [number, number]; lineTo({ x, y }); return; }
        case 'c': case 'C': { const [a, b, c, d, e, f] = nums(6) as [number, number, number, number, number, number]; curveTo({ x: a, y: b }, { x: c, y: d }, { x: e, y: f }); return; }
        case 'v': case 'V': { const [c, d, e, f] = nums(4) as [number, number, number, number]; curveTo(cur ?? { x: c, y: d }, { x: c, y: d }, { x: e, y: f }); return; }
        case 'y': case 'Y': { const [a, b, e, f] = nums(4) as [number, number, number, number]; curveTo({ x: a, y: b }, { x: e, y: f }, { x: e, y: f }); return; }
        case 'h': closePath(); return;
        case 'H': return;
        case 'f': closePath(); paint(true, false); newPath(); return;
        case 'F': paint(true, false); newPath(); return;
        case 's': closePath(); paint(false, true); newPath(); return;
        case 'S': paint(false, true); newPath(); return;
        case 'b': closePath(); paint(true, true); newPath(); return;
        case 'B': paint(true, true); newPath(); return;
        // Inside a compound path, `n` / `N` end a subpath that is painted by the group's last operator.
        case 'n': case 'N': { if (name === 'n') closePath(); if (compound) compound.paths.push(...finishedPaths()); newPath(); return; }
        case 'W': {
          const pending = aiClips[aiClips.length - 1];
          if (pending) clip(gs.evenOdd, pending.group);
          return;
        }
        // Colours
        case 'g': gs = { ...gs, fill: gray(num()) }; return;
        case 'G': gs = { ...gs, stroke: gray(num()) }; return;
        case 'k': { const [c, m, y, k] = nums(4) as [number, number, number, number]; gs = { ...gs, fill: cmyk(c, m, y, k) }; return; }
        case 'K': { const [c, m, y, k] = nums(4) as [number, number, number, number]; gs = { ...gs, stroke: cmyk(c, m, y, k) }; return; }
        case 'Xa': { const [r, g, b] = nums(3) as [number, number, number]; gs = { ...gs, fill: rgb(r, g, b) }; return; }
        case 'XA': { const [r, g, b] = nums(3) as [number, number, number]; gs = { ...gs, stroke: rgb(r, g, b) }; return; }
        case 'x': case 'X': {
          const tint = num();
          pop(); // colour name
          const [c, m, y, k] = nums(4) as [number, number, number, number];
          const t = clamp01(1 - tint);
          const color = cmyk(c * t, m * t, y * t, k * t);
          gs = name === 'x' ? { ...gs, fill: color } : { ...gs, stroke: color };
          return;
        }
        case 'M': gs = { ...gs, miter: num() }; return;
        case 'D': gs = { ...gs, evenOdd: num() === 1 }; return;
        // Groups, compound paths and clipping groups
        case 'u': { const g = createGroup(ids, []); emit(g); aiGroups.push(containers.length); containers.push(g.children as unknown as Node[]); return; }
        case 'U': { const depth = aiGroups.pop(); if (depth !== undefined) grestoreTo(depth); return; }
        case '*u': compound = { paths: [], items: [], evenOdd: gs.evenOdd }; return;
        case '*U': {
          const c = compound;
          compound = null;
          if (c && c.paths.length > 0) {
            const node = c.paths.length === 1 ? (c.paths[0] as PathNode) : createCompound(ids, c.paths, c.evenOdd ? 'evenodd' : 'nonzero');
            node.appearance = { items: c.items };
            emit(node);
          }
          return;
        }
        case 'q': { const g = createClipGroup(ids, []); emit(g); aiClips.push({ group: g, depth: containers.length }); return; }
        case 'Q': { const c = aiClips.pop(); if (c) grestoreTo(c.depth); return; }
        default:
      }
    }

    if (name in ARITH) { const b = num(); const a = num(); stack.push((ARITH[name] as (a: number, b: number) => number)(a, b)); return; }
    if (name in UNARY) { stack.push((UNARY[name] as (a: number) => number)(num())); return; }
    if (name in COMPARE) { const b = num(); const a = num(); stack.push((COMPARE[name] as (a: number, b: number) => boolean)(a, b)); return; }
    if (name in IGNORE_POP) { for (let i = 0; i < (IGNORE_POP[name] as number); i++) pop(); return; }
    if (IGNORED.has(name)) { if (ai) stack.length = 0; return; }
    if (TEXT_OPS.has(name)) { warn('text'); stack.length = 0; return; }
    if (IMAGE_OPS.has(name)) {
      warn(/^(image|imagemask|colorimage|currentfile|readhexstring|readstring|filter|eexec)$/.test(name) ? 'image' : name === 'shfill' || name.startsWith('X') ? 'gradient' : 'pattern');
      // Data that follows an image or a filter cannot be tokenized safely: stop here and keep what was drawn.
      if (/^(image|imagemask|colorimage|currentfile|eexec)$/.test(name)) {
        warn('halted');
        halted = true;
        throw new Halt();
      }
      stack.length = 0;
      return;
    }
    warn('operator', name);
    stack.length = 0;
  }

  try {
    run(program, 0);
  } catch (error) {
    if (!(error instanceof Halt)) {
      // A malformed or unsupported program keeps what was drawn before the failure.
      if (nodeCount === 0) throw error instanceof EpsFormatError ? error : new EpsFormatError(String(error));
      warn('halted', error instanceof Error ? error.message : String(error));
    }
  }
  // Paths with no fill or stroke (outlines, guides, masks' shapes) are not drawn by the PostScript: take them from the native data.
  for (const path of board?.unpainted ?? []) {
    const node = createPath(ids, path.anchors, path.closed);
    node.appearance = { items: [] };
    root.push(node);
  }
  return { width: page?.width ?? bw, height: page?.height ?? bh, ...(page ? { page } : {}), ...(board ? { artboards: board.artboards } : {}), gradients, nodes: root, warnings };
}
