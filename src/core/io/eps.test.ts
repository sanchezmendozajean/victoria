import { zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readEps, sequentialIds, type AppearanceItem, type ClipGroupNode, type CompoundNode, type Node, type PathNode } from '..';

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const read = (s: string) => readEps(bytes(s), sequentialIds('e'));
const fillOf = (n: Node) => n.appearance.items.find((i) => i.kind === 'fill');
const strokeOf = (n: Node) => n.appearance.items.find((i) => i.kind === 'stroke');
const solid = (item: AppearanceItem | undefined) => (item && item.kind !== 'modifier' && item.paint.type === 'solid' ? item.paint.color : null);

const HEADER = '%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 10 20 110 220\n%%EndComments\n';

describe('generic PostScript EPS', () => {
  it('reads the bounding box and flips Y into artboard space', () => {
    const r = read(`${HEADER}newpath 10 20 moveto 110 20 lineto 110 220 lineto closepath fill\n`);
    expect([r.width, r.height]).toEqual([100, 200]);
    const p = r.nodes[0] as PathNode;
    expect(p.closed).toBe(true);
    expect(p.anchors.map((a) => [a.p.x, a.p.y])).toEqual([[0, 200], [100, 200], [100, 0]]);
  });

  it('honours the transformation matrix, colours, line width and dashes', () => {
    const r = read(`${HEADER}gsave 10 20 translate 2 2 scale 1 0 0 setrgbcolor 3 setlinewidth [4 2] 0 setdash newpath 0 0 moveto 10 0 lineto stroke grestore\n`);
    const n = r.nodes[0] as PathNode;
    expect(n.anchors[1]!.p.x).toBeCloseTo(20);
    const s = strokeOf(n)!;
    expect(s.kind === 'stroke' && s.stroke.width).toBe(6);
    expect(s.kind === 'stroke' && s.stroke.dash).toEqual([8, 4]);
    expect(solid(s)?.values).toEqual([255, 0, 0]);
  });

  it('runs procedures defined in the prolog (as Cairo and Inkscape write them)', () => {
    const r = read(
      `${HEADER}/m { moveto } bind def /l { lineto } bind def /f { fill } bind def\n/box { 4 dict begin /h exch def /w exch def /y exch def /x exch def newpath x y m x w add y l x w add y h add l closepath f end } def\n0.5 setgray 20 30 40 50 box\n`,
    );
    const n = r.nodes[0] as PathNode;
    expect(n.anchors).toHaveLength(3);
    expect(solid(fillOf(n))).toEqual({ model: 'gray', values: [50] });
  });

  it('makes a compound path from several subpaths and uses the even-odd rule for eofill', () => {
    const r = read(`${HEADER}newpath 10 20 moveto 60 20 lineto 60 70 lineto closepath 20 30 moveto 30 30 lineto 30 40 lineto closepath eofill\n`);
    const c = r.nodes[0] as CompoundNode;
    expect(c.type).toBe('compound');
    expect(c.children).toHaveLength(2);
    expect(c.fillRule).toBe('evenodd');
  });

  it('clip opens a clip group that closes with grestore', () => {
    const r = read(
      `${HEADER}gsave newpath 10 20 moveto 60 20 lineto 60 70 lineto closepath clip newpath 0 0 moveto 100 0 lineto 100 100 lineto fill grestore newpath 10 20 moveto 20 20 lineto 20 30 lineto fill\n`,
    );
    expect(r.nodes).toHaveLength(2);
    const g = r.nodes[0] as ClipGroupNode;
    expect(g.type).toBe('clipGroup');
    expect(g.children).toHaveLength(2);
    expect(r.nodes[1]!.type).toBe('path');
  });

  it('loops and arithmetic work', () => {
    const r = read(`${HEADER}0 1 2 { 20 mul 10 add dup 20 moveto 5 add 20 lineto 0 setgray stroke } for\n`);
    expect(r.nodes).toHaveLength(3);
  });

  it('skips text and images and says so', () => {
    const text = read(`${HEADER}newpath 10 20 moveto 50 20 lineto 50 50 lineto fill /Helvetica findfont 12 scalefont setfont 10 10 moveto (Hi) show\n`);
    expect(text.nodes).toHaveLength(1);
    expect(text.warnings.map((w) => w.code)).toContain('text');
    const image = read(`${HEADER}newpath 10 20 moveto 50 20 lineto 50 50 lineto fill 8 8 8 [1 0 0 1 0 0] currentfile image\nFFFF00\n`);
    expect(image.nodes).toHaveLength(1);
    expect(image.warnings.map((w) => w.code)).toContain('image');
  });

  it('rejects files that are not EPS', () => {
    expect(() => read('hello')).toThrow();
    expect(() => read('%!PS-Adobe-3.0\nnewpath')).toThrow(/bounding box/);
  });

  it('reads the PostScript section of a DOS EPS binary', () => {
    const ps = `${HEADER}newpath 10 20 moveto 50 20 lineto 50 50 lineto fill\n`;
    const head = new Uint8Array(30);
    head.set([0xc5, 0xd0, 0xd3, 0xc6]);
    new DataView(head.buffer).setUint32(4, 30, true);
    new DataView(head.buffer).setUint32(8, ps.length, true);
    const all = new Uint8Array([...head, ...bytes(ps), 0, 0, 0]);
    expect(readEps(all, sequentialIds('e')).nodes).toHaveLength(1);
  });

  it('stops runaway programs and keeps what was drawn', () => {
    const r = read(`${HEADER}newpath 10 20 moveto 50 20 lineto 50 50 lineto fill /x { x } def x\n`);
    expect(r.nodes).toHaveLength(1);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

const AI = [
  '%!PS-Adobe-3.0 EPSF-3.0',
  '%%Creator: Adobe Illustrator(R) 8.0',
  '%%BoundingBox: 0 0 200 100',
  '%%EndComments',
  '%%BeginProlog',
  '/m {moveto} def',
  '%%EndProlog',
  '%%BeginSetup',
  '%%EndSetup',
  '%AI5_BeginLayer',
  '1 1 1 1 0 0 0 79 128 255 Lb',
  '(Layer 1) Ln',
  '0 A',
  'u',
  '0 0 0 1 k',
  '0 J 0 j 2 w 4 M []0 d',
  '0 D',
  '10 10 m',
  '90 10 l',
  '90 60 L',
  '60 90 90 90 90 60 c',
  '30 80 10 60 v',
  'h',
  'f',
  'U',
  '0 0 1 0 (PANTONE Yellow) 0 X',
  '0 1 1 0 K',
  '100 50 m',
  '150 50 150 90 120 90 c',
  'S',
  '*u',
  '0 g',
  '20 20 m',
  '40 20 l',
  '40 40 l',
  'n',
  '25 25 m',
  '30 25 l',
  '30 30 l',
  'f',
  '*U',
  'LB',
  '%AI5_EndLayer',
  '%%Trailer',
  '%%EOF',
  '',
].join('\n');

describe('Illustrator EPS', () => {
  it('reads groups, compact operators, colours and compound paths', () => {
    const r = read(AI);
    expect([r.width, r.height]).toEqual([200, 100]);
    expect(r.nodes.map((n) => n.type)).toEqual(['group', 'path', 'compound']);
    const group = r.nodes[0] as unknown as { children: PathNode[] };
    const shape = group.children[0]!;
    expect(shape.closed).toBe(true);
    expect(shape.anchors).toHaveLength(5);
    expect(shape.anchors[0]!.p).toEqual({ x: 10, y: 90 }); // Y flipped
    expect(solid(fillOf(shape))).toEqual({ model: 'cmyk', values: [0, 0, 0, 100] });
    const curve = r.nodes[1] as PathNode;
    expect(solid(strokeOf(curve))).toEqual({ model: 'cmyk', values: [0, 100, 100, 0] });
    expect(curve.anchors[0]!.out).toEqual({ x: 150, y: 50 });
    expect((r.nodes[2] as CompoundNode).children).toHaveLength(2);
  });

  it('reports gradients as unsupported instead of failing', () => {
    const r = read(AI.replace('%AI5_BeginLayer', '%AI5_BeginGradient: (G)\n0 0 0 1 0 0 0 0 0 0 Bd\n%AI5_EndGradient\n%AI5_BeginLayer'));
    expect(r.warnings.map((w) => w.code)).toContain('gradient');
    expect(r.nodes).toHaveLength(3);
  });
});

describe('Illustrator EPS saved with the Adobe_AGM procsets ("AI11EPS")', () => {
  // The shape of what Illustrator 11+ writes: a big PostScript prolog and setup that only drive Adobe's own procedures,
  // injected helpers, and a page whose drawing uses the short operators the prolog defines (np, mo, li, cv, cp, clp, f, cmyk…).
  const AGM = [
    '%!PS-Adobe-3.1 EPSF-3.0',
    '%%Creator: Adobe Illustrator(R) 22.0',
    '%%BoundingBox: 0 0 100 50',
    '%ADOBeginClientInjection: DocumentHeader "AI11EPS"',
    '%AI9_PrintingDataBegin',
    '%ADOEndClientInjection: DocumentHeader "AI11EPS"',
    '%%EndComments',
    '%%BeginProlog',
    '%%BeginResource: procset Adobe_AGM_Core 2.0 0',
    '/Adobe_AGM_Utils 10 dict def',
    '%%EndResource',
    '%%EndProlog',
    '%%BeginSetup',
    'Adobe_AGM_Utils begin 2 2010 Adobe_AGM_Core/ds gx',
    '%%EndSetup',
    '%%Page: 1 1',
    '%%BeginPageSetup',
    '%ADOBeginClientInjection: PageSetup Start "AI11EPS"',
    '%ADOEndClientInjection: PageSetup Start "AI11EPS"',
    'Adobe_AGM_Utils begin Adobe_AGM_Core/ps gx',
    '%%EndPageSetup',
    '1 -1 scale 0 -50 translate',
    'pgsv [1 0 0 1 0 0 ]ct gsave np',
    'gsave 0 0 mo 0 50 li 100 50 li 100 0 li cp clp',
    'false sop /0 [/DeviceCMYK] /CSA add_res',
    '0 0 0 1 cmyk 10 10 mo 40 10 li 40 40 li cp f',
    '10 lw 1 lc 0 1 1 0 cmyk 50 10 mo 60 0 80 0 90 10 cv @',
    '%%IncludeResource: font Foo',
    '/ABCDEF+Foo /Foo findfont ct_VMDictPut',
    'ABCDEF+Foo nf',
    '20 20 mo (Hi) [5 5 0 ]xsh',
    'grestore grestore pgrs',
    '%%PageTrailer',
    'Adobe_AGM_Image/pt gx currentdict Adobe_AGM_Utils eq {end} if',
    '%%EOF',
  ].join('\r');

  it('opens it: the prolog is skipped and the short operators draw', () => {
    const r = read(AGM);
    expect([r.width, r.height]).toEqual([100, 50]);
    expect(r.warnings.map((w) => w.code)).toEqual(['text']);
    const clip = r.nodes[0] as ClipGroupNode;
    expect(clip.type).toBe('clipGroup');
    const [mask, shape, curve] = clip.children as PathNode[];
    expect(mask!.anchors).toHaveLength(4);
    expect(shape!.closed).toBe(true);
    expect(shape!.anchors.map((a) => [a.p.x, a.p.y])).toEqual([[10, 10], [40, 10], [40, 40]]); // already Y-down: scale -1 undone by the flip
    expect(solid(fillOf(shape!))).toEqual({ model: 'cmyk', values: [0, 0, 0, 100] });
    expect(solid(strokeOf(curve!))).toEqual({ model: 'cmyk', values: [0, 100, 100, 0] });
    expect(curve!.anchors[0]!.out).toEqual({ x: 60, y: 0 });
    const stroke = strokeOf(curve!)!;
    expect(stroke.kind === 'stroke' && stroke.stroke.width).toBe(10);
  });

  it('a malformed program says where it failed', () => {
    expect(() => read(`${HEADER}0 0 moveto add add add\n`)).toThrow(/stack underflow after: .*add/);
  });

  /** ASCII85 of a byte list (what Illustrator writes sampled shading functions as). */
  const a85 = (data: number[]): string => {
    let out = '';
    for (let i = 0; i < data.length; i += 4) {
      const chunk = data.slice(i, i + 4);
      let v = 0;
      for (let k = 0; k < 4; k++) v = v * 256 + (chunk[k] ?? 0);
      const digits: number[] = [];
      for (let k = 0; k < 5; k++) {
        digits.unshift((v % 85) + 33);
        v = Math.floor(v / 85);
      }
      out += String.fromCharCode(...digits.slice(0, chunk.length + 1));
    }
    return `<~${out}~>`;
  };

  const withShading = (kind: 2 | 3, data: number[]) =>
    AGM.replace(
      'grestore grestore pgrs',
      [
        'level3{ gsave clp [2 0 0 2 10 10 ]ct /0 <<',
        `/ShadingType ${kind} /ColorSpace /0 /CSA get_res`,
        `/Coords ${kind === 2 ? '[0 0 1 0 ]' : '[0 0 0 0 0 1 ]'} /Domain [0 1 ] /Extend[ true true]`,
        '/Function << /Domain[0 1 ] /FunctionType 3 /Functions [ << /Domain[0 1 ] /Range[0 1 0 1 0 1 0 1 ] /FunctionType 0 /Order 1',
        `/DataSource ${a85(data)} /BitsPerSample 8 /Encode [0 1 ] /Decode [0 1 0 1 0 1 0 1 ] /Size [2 ] >> ] /Bounds [] /Encode [0 1 ] >>`,
        '>>/Gradient add_res /0 /Gradient get_res clonedict shfill grestore }if',
        'level3 not{ gsave 1 2 3 bogus grestore }if',
        'grestore grestore pgrs',
      ].join('\r'),
    );
  const GRADIENT_DATA = [0, 0, 0, 0, 255, 0, 255, 0]; // CMYK 0 0 0 0 → 1 0 1 0

  it('reads an axial gradient from shfill (level3 branch, ASCII85 samples) as a gradient fill of the clip', () => {
    const r = read(withShading(2, GRADIENT_DATA));
    expect(r.warnings.map((w) => w.code)).toEqual(['text']);
    expect(r.gradients).toHaveLength(1);
    const g = r.gradients[0]!;
    expect(g.type).toBe('linear');
    expect(g.stops.map((s) => s.offset)).toEqual([0, 1]);
    expect(g.stops[0]!.color).toEqual({ model: 'cmyk', values: [0, 0, 0, 0] });
    expect(g.stops[1]!.color).toEqual({ model: 'cmyk', values: [100, 0, 100, 0] });
    const clip = r.nodes[0] as ClipGroupNode;
    const painted = (clip.children as PathNode[]).find((c) => (fillOf(c) as { paint: { type: string } } | undefined)?.paint.type === 'linear')!;
    const paint = (fillOf(painted) as unknown as { paint: { gradientId: string; transform: number[] } }).paint;
    expect(paint.gradientId).toBe(g.id);
    // The axis (0,0)→(1,0) scaled by 2 and moved by (10,10), already in Y-down artboard space.
    expect(paint.transform.map((v) => Math.abs(Math.round(v * 1000) / 1000))).toEqual([2, 0, 0, 2, 10, 10]);
    expect(painted.anchors).toHaveLength(4); // the clip area
  });

  it('reads a radial shading as a radial gradient', () => {
    const r = read(withShading(3, GRADIENT_DATA));
    expect(r.gradients[0]!.type).toBe('radial');
  });

  it('skips the subset fonts that Illustrator embeds in the page', () => {
    const font = ['%ADOBeginSubsetFont: Foo Initial', '/Encoding 256 array', '0 1 255 {1 index exch /.notdef put} for', 'dup 65 /A put def', '%ADOEndSubsetFont'].join('\r');
    const r = read(AGM.replace('%%IncludeResource: font Foo', `${font}\r%%IncludeResource: font Foo`));
    expect(r.warnings.map((w) => w.code)).toEqual(['text']);
  });

  it("takes the artboard's size and the artwork's position from Illustrator's native data (Zstandard inside ASCII85)", () => {
    // Native data: the artwork's bounds and a 200 × 100 artboard that starts 10 pt left of the artwork and ends 10 pt above it.
    const native = ['%%BoundingBox: 110 20 210 70', '%%HiResBoundingBox: 110 20 210 70', '%_100 80 /RealPointRelToROrigin', '%_ (PositionPoint1) ,', '%_300 -20 /RealPointRelToROrigin', '%_ (PositionPoint2) ,', '120 30 m', '160 30 l', '160 60 l', 'h', 'n', '1000 30 m', '1010 30 l', 'N'].join('\r\n');
    const packed = a85([...zstdCompressSync(Buffer.from(native))]).slice(2, -2);
    const lines = packed.match(/.{1,70}/g)!.map((l) => `%${l}`);
    const eps = [AGM, '%AI9_PrivateDataBegin', '%AI24_DataStream', ...lines, '%AI9_PrivateDataEnd'].join('\r');
    const r = read(eps);
    expect([r.width, r.height]).toEqual([200, 100]);
    const [, shape] = (r.nodes[0] as ClipGroupNode).children as PathNode[];
    expect(shape!.anchors.map((a) => [a.p.x, a.p.y])).toEqual([[20, 20], [50, 20], [50, 50]]); // the artwork moved by (10, 10)
    // An unpainted path of the native data (the PostScript never draws it) comes back unpainted; one outside the artwork's bounds does not.
    expect(r.nodes).toHaveLength(2);
    const hidden = r.nodes[1] as PathNode;
    expect(hidden.appearance.items).toEqual([]);
    expect(hidden.closed).toBe(true);
    expect(hidden.anchors.map((a) => [a.p.x, a.p.y])).toEqual([[20, 50], [60, 50], [60, 20]]);
  });

  it('keeps every artboard of a file with several, and reads native data whose ASCII85 uses the `z` shorthand', () => {
    const board = (name: string, x0: number, y0: number, x1: number, y1: number) => [
      '%_/Dictionary :',
      `%_${x0} ${y0} /RealPointRelToROrigin`,
      '%_ (PositionPoint1) ,',
      '%_(00000000-0000-0000-0000-000000000000) /String (ArtboardUUID) ,',
      `%_${x1} ${y1} /RealPointRelToROrigin`,
      '%_ (PositionPoint2) ,',
      `%_(${name}) /UnicodeString (Name) ,`,
      '%_; ,',
    ];
    // Two artboards side by side (Y up); the second one is taller and sits lower. The artwork lies inside the first one.
    const native = ['%%BoundingBox: 20 -90 60 -50', '%%HiResBoundingBox: 20 -90 60 -50', ...board('first', 0, 0, 100, -100), ...board('second', 150, 20, 250, -150), '30 -60 m', '50 -60 l', '50 -80 l', 'h', 'n'].join('\r\n');
    // A skippable frame of zeros before the data: its all-zero groups are written as `z`, which expands to four bytes per character.
    const skippable = Buffer.concat([Buffer.from([0x50, 0x2a, 0x4d, 0x18, 20, 0, 0, 0]), Buffer.alloc(20)]);
    const bytesOut = [...skippable, ...zstdCompressSync(Buffer.from(native))];
    let packed = '';
    for (let i = 0; i < bytesOut.length; i += 4) {
      const chunk = bytesOut.slice(i, i + 4);
      if (chunk.length === 4 && chunk.every((b) => b === 0)) {
        packed += 'z';
        continue;
      }
      let v = 0;
      for (let k = 0; k < 4; k++) v = v * 256 + (chunk[k] ?? 0);
      const digits: number[] = [];
      for (let k = 0; k < 5; k++) {
        digits.unshift((v % 85) + 33);
        v = Math.floor(v / 85);
      }
      packed += String.fromCharCode(...digits.slice(0, chunk.length + 1));
    }
    expect(packed).toContain('zzzzz');
    const lines = (packed + '~>').match(/.{1,70}/g)!.map((l) => `%${l}`);
    const eps = [AGM, '%AI9_PrivateDataBegin', '%AI24_DataStream', ...lines, '%AI9_PrivateDataEnd'].join('\r');
    const r = read(eps);
    expect(r.artboards).toEqual([
      { name: 'first', x: 0, y: 20, width: 100, height: 100 },
      { name: 'second', x: 150, y: 0, width: 100, height: 170 },
    ]);
    // The origin is the top-left corner of the area the boards cover together (the second board reaches 20 pt higher than the first).
    expect([r.width, r.height]).toEqual([250, 170]);
  });
});
