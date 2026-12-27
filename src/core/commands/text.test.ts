import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addNode,
  convertTextKind,
  createDocument,
  createOutlines,
  distortNodes,
  editWarpedText,
  removeTextWarp,
  quadMapper,
  replaceNodes,
  createText,
  createRect,
  resetBoundingBox,
  rotateAbout,
  createPolygon,
  createStar,
  type ShapeNode,
  type Anchor,
  cornerAnchor,
  DocumentSession,
  getActiveSpace,
  insertText,
  setFontProvider,
  setPathTextOptions,
  setTextContent,
  setTextFrame,
  sequentialIds,
  styleParagraphs,
  styleText,
  transformNodes,
  translation,
  scaling,
  textGeometry,
  type CompoundNode,
  type FontFace,
  type GroupNode,
  type PathCmd,
  type TextNode,
  type TextPath,
  type TextStyle,
} from '..';

const square = (x0: number, y0: number, x1: number, y1: number, reverse = false): PathCmd[] => {
  const pts: Array<[number, number]> = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  if (reverse) pts.reverse();
  return [{ t: 'M', x: pts[0]![0], y: pts[0]![1] }, ...pts.slice(1).map(([x, y]): PathCmd => ({ t: 'L', x, y })), { t: 'Z' }];
};
const FONT: FontFace = {
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  has: () => true,
  // 'o' has a hole (two contours); other letters are solid boxes; spaces are empty.
  glyph: (ch) => ({ advance: 500, commands: ch === ' ' ? [] : ch === 'o' ? [...square(0, 0, 400, 600), ...square(100, 100, 300, 500, true)] : square(0, 0, 400, 600) }),
  kerning: () => 0,
};
beforeEach(() => setFontProvider({ resolve: () => FONT }));
afterEach(() => setFontProvider(null));

const style = (patch: Partial<TextStyle> = {}): TextStyle => ({ fontFamily: 'F', fontStyle: 'Regular', size: 10, ...patch });

function setup(kind: 'point' | 'area' | 'onPath' = 'point', text = 'foo bar') {
  const ids = sequentialIds('x');
  const doc = createDocument({ name: 'T', spaceName: 'S', artboardName: 'B', layerName: 'L', ids, now: '2026-01-01T00:00:00.000Z' });
  const session = new DocumentSession(doc, { ids, historyLimit: 100 });
  const space = () => getActiveSpace(session.document);
  const spec =
    kind === 'point'
      ? { kind: 'point' as const }
      : kind === 'area'
        ? { kind: 'area' as const, frame: { anchors: [cornerAnchor({ x: 0, y: 0 }), cornerAnchor({ x: 40, y: 0 }), cornerAnchor({ x: 40, y: 60 }), cornerAnchor({ x: 0, y: 60 })], closed: true } as TextPath }
        : { kind: 'onPath' as const, path: { anchors: [cornerAnchor({ x: 0, y: 0 }), cornerAnchor({ x: 100, y: 0 })], closed: false } as TextPath };
  const node = createText(ids, spec, [{ text, style: style() }]);
  session.run(addNode(space().id, space().layers[0]!.id, node));
  const get = () => space().layers[0]!.children[0] as TextNode;
  return { ids, session, space, node, get };
}

describe('text commands', () => {
  it('new text has a black fill and no stroke', () => {
    const { node } = setup();
    expect(node.appearance.items).toHaveLength(1);
    expect(node.appearance.items[0]).toMatchObject({ kind: 'fill', paint: { type: 'solid', color: { values: [0, 0, 0] } } });
  });

  it('typing merges into one history step per burst', () => {
    const { session, space, get } = setup();
    const before = session.historyLength;
    let story = get().story;
    for (const [i, ch] of ['!', '?', '.'].entries()) {
      story = insertText(story, 7 + i, ch);
      session.run(setTextContent(space().id, get().id, story, { from: 7 + i, to: 7 + i, inserted: ch }, 'burst1'));
    }
    expect(session.historyLength).toBe(before + 1);
    expect(get().story[0]!.text).toBe('foo bar!?.');
    session.undo();
    expect(get().story[0]!.text).toBe('foo bar');
  });

  it('styles the whole object or a range', () => {
    const { session, space, get } = setup();
    session.run(styleText(space().id, [get().id], { size: 20 }));
    expect(get().story).toEqual([{ text: 'foo bar', style: style({ size: 20 }) }]);
    session.run(styleText(space().id, [get().id], { fontStyle: 'Bold' }, new Map([[get().id, [0, 3] as const]])));
    expect(get().story.map((r) => [r.text, r.style.fontStyle])).toEqual([['foo', 'Bold'], [' bar', 'Regular']]);
  });

  it('aligning point text moves the lines inside its box, not the object', () => {
    const { session, space, get } = setup('point', 'foo bar\nfoo');
    session.run(transformNodes(space().id, [get().id], scaling(2, 2)));
    const box = () => {
      const { minX, maxX } = textGeometry(get()).layout!.bounds;
      const [a, , , , x] = get().transform;
      return [a * minX + x, a * maxX + x];
    };
    const start = box();
    const lineStarts = () => textGeometry(get()).layout!.lines.map((l) => get().transform[0] * l.x + get().transform[4] - start[0]!);
    for (const align of ['center', 'right', 'left'] as const) {
      session.run(styleParagraphs(space().id, [get().id], { align }));
      expect(box()[0]).toBeCloseTo(start[0]!, 6);
      expect(box()[1]).toBeCloseTo(start[1]!, 6);
    }
    session.run(styleParagraphs(space().id, [get().id], { align: 'right' }, new Map([[get().id, [1]]])));
    expect(box()[1]).toBeCloseTo(start[1]!, 6);
    const [first, second] = lineStarts();
    expect(first).toBeCloseTo(0, 6);
    expect(second).toBeGreaterThan(0);
  });

  it('paragraph attributes go to the chosen paragraphs, and follow breaks typed later', () => {
    const { session, space, get } = setup('area', 'one\ntwo\nthree');
    session.run(styleParagraphs(space().id, [get().id], { align: 'center' }, new Map([[get().id, [1]]])));
    expect(get().paragraphs!.map((p) => p.align)).toEqual([undefined, 'center', undefined]);
    session.run(styleParagraphs(space().id, [get().id], { align: 'right', spaceAfter: 4 }));
    expect(get().paragraphs!.every((p) => p.align === 'right' && p.spaceAfter === 4)).toBe(true);
    session.run(styleParagraphs(space().id, [get().id], { spaceAfter: undefined }));
    expect('spaceAfter' in get().paragraphs![0]!).toBe(false);
    const story = insertText(get().story, 3, '\n');
    session.run(setTextContent(space().id, get().id, story, { from: 3, to: 3, inserted: '\n' }));
    expect(get().paragraphs).toHaveLength(4);
  });

  it('edits the options of text on a path and the frame of area text', () => {
    const p = setup('onPath');
    p.session.run(setPathTextOptions(p.space().id, p.get().id, { effect: 'skew', flip: true, start: 0.25 }));
    expect(p.get().pathOptions).toMatchObject({ effect: 'skew', flip: true, start: 0.25, end: 1 });
    const a = setup('area');
    const frame: TextPath = { anchors: [cornerAnchor({ x: 0, y: 0 }), cornerAnchor({ x: 90, y: 0 }), cornerAnchor({ x: 90, y: 20 }), cornerAnchor({ x: 0, y: 20 })], closed: true };
    a.session.run(setTextFrame(a.space().id, a.get().id, frame));
    expect(a.get().frame!.anchors[1]!.p.x).toBe(90);
  });

  it('converts point text to area text (a frame as large as the text) and back, keeping the text where it was', () => {
    const { session, space, get } = setup('point', 'foo bar');
    const before = textGeometry(get()).bounds!;
    session.run(convertTextKind(space().id, get().id, 'area'));
    expect(get().kind).toBe('area');
    expect(get().frame).toBeDefined();
    const b = textGeometry(get()).bounds!;
    expect(b.minX).toBeCloseTo(before.minX, 6);
    expect(b.maxX - b.minX).toBeGreaterThanOrEqual(before.maxX - before.minX);
    session.run(convertTextKind(space().id, get().id, 'point'));
    expect(get().kind).toBe('point');
    expect(get().frame).toBeUndefined();
    const first = textGeometry(get()).layout!.lines[0]!;
    expect(first.y).toBeCloseTo(0, 6); // the first baseline is the origin again
    session.run(convertTextKind(space().id, get().id, 'point')); // already point: nothing
  });
});

describe('scaling point text changes the font size', () => {
  it('bakes uniform and non-uniform scales into the style and keeps the matrix scale-free', () => {
    const { session, space, get } = setup();
    session.run(transformNodes(space().id, [get().id], scaling(2, 2)));
    expect(get().story[0]!.style.size).toBe(20);
    expect(get().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
    session.run(transformNodes(space().id, [get().id], scaling(3, 1)));
    expect(get().story[0]!.style.size).toBe(20);
    expect(get().story[0]!.style.hScale).toBeCloseTo(300, 6);
    session.run(transformNodes(space().id, [get().id], translation(5, 5)));
    expect(get().transform.slice(4)).toEqual([5 * 1 + 0, 5]);
  });

  it('scales the frame of area text and leaves the font and the matrix alone', () => {
    const { session, space, get } = setup('area');
    session.run(transformNodes(space().id, [get().id], scaling(2, 3)));
    expect(get().story[0]!.style.size).toBe(10);
    expect(get().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
    const xs = get().frame!.anchors.map((a) => a.p.x);
    const ys = get().frame!.anchors.map((a) => a.p.y);
    expect(Math.max(...xs)).toBe(80);
    expect(Math.max(...ys)).toBe(180);
  });
});

describe('Distorted text', () => {
  it('becomes outlines that keep its id and source, and editing the words rebuilds them through the same distortion', () => {
    const { ids, session, space, get } = setup('point', 'ab');
    const id = get().id;
    const rect = { minX: 0, minY: -10, maxX: 10, maxY: 10 };
    const quad = { nw: { x: 0, y: -10 }, ne: { x: 20, y: -10 }, se: { x: 20, y: 10 }, sw: { x: 0, y: 10 } };
    const map = quadMapper(rect, quad, 'free')!;
    const out = distortNodes(space(), [id], map, { step: { rect, quad, mode: 'free' }, newIds: ids })!;
    session.run(replaceNodes(space().id, [{ id, nodes: out }], 'node.distort'));
    const group = space().layers[0]!.children[0] as GroupNode;
    expect(group.id).toBe(id);
    expect(group.children).toHaveLength(2);
    expect(group.warpedText?.warps).toHaveLength(1);
    expect(group.appearance.items.length).toBeGreaterThan(0); // the effects live on the group
    expect((group.children[0] as CompoundNode).appearance.items).toHaveLength(0);
    const before = (group.children[1] as CompoundNode).children[0]!.anchors[0]!.p.x;
    expect(before).toBeCloseTo(10, 5); // 5 → 10: the box doubled in width

    const command = editWarpedText(space().id, group, 'abc', ids)!;
    session.run(command);
    const edited = space().layers[0]!.children[0] as GroupNode;
    expect(edited.children).toHaveLength(3);
    expect(edited.warpedText?.source.story[0]!.text).toBe('abc');
    expect((edited.children[1] as CompoundNode).children[0]!.anchors[0]!.p.x).toBeCloseTo(10, 5);

    session.run(removeTextWarp(space().id, edited)!);
    const back = space().layers[0]!.children[0] as TextNode;
    expect(back.type).toBe('text');
    expect(back.id).toBe(id);
    expect(back.story[0]!.text).toBe('abc');
    expect(back.appearance.items.length).toBeGreaterThan(0);
  });
});

describe('Create Outlines', () => {
  it('turns each character into a compound path in a group, holes included, painted like the text', () => {
    const { ids, session, space, get } = setup('point', 'fo o');
    session.run(createOutlines(space().id, [get().id], ids));
    const group = space().layers[0]!.children[0] as GroupNode;
    expect(group.type).toBe('group');
    expect(group.children).toHaveLength(3); // f, o, o — the space has no outline
    const o = group.children[1] as CompoundNode;
    expect(o.type).toBe('compound');
    expect(o.children).toHaveLength(2); // outer and counter
    expect(o.appearance.items[0]).toMatchObject({ kind: 'fill' });
    expect(new Set(group.children.map((c) => c.id)).size).toBe(3);
    session.undo();
    expect(get().type).toBe('text');
  });

  it('keeps the transform and the position of every character', () => {
    const { ids, session, space, get } = setup('point', 'ab');
    session.run(transformNodes(space().id, [get().id], translation(30, 40)));
    session.run(createOutlines(space().id, [get().id], ids));
    const group = space().layers[0]!.children[0] as GroupNode;
    expect(group.transform.slice(4)).toEqual([30, 40]);
    const second = group.children[1] as CompoundNode;
    expect(second.children[0]!.anchors[0]!.p.x).toBeCloseTo(5, 6); // advance of the first glyph (500/1000 × 10)
  });

  it('works on text on a path, and draws underlines as rectangles', () => {
    const p = setup('onPath', 'ab');
    p.session.run(createOutlines(p.space().id, [p.get().id], p.ids));
    expect((p.space().layers[0]!.children[0] as GroupNode).children).toHaveLength(2);
    const u = setup('point', 'ab');
    u.session.run(styleText(u.space().id, [u.get().id], { underline: true }));
    u.session.run(createOutlines(u.space().id, [u.get().id], u.ids));
    expect((u.space().layers[0]!.children[0] as GroupNode).children).toHaveLength(3);
  });

  it('ignores objects that are not text', () => {
    const { ids, session, space } = setup();
    expect(session.run(createOutlines(space().id, ['nope'], ids))).toBe(false);
  });
});

describe('scaling a rectangle keeps its corners round', () => {
  it('bakes the scale into w/h, keeps the radii and leaves the matrix scale-free', () => {
    const { session, space } = setup();
    const rect = createRect(session.ids, 100, 50);
    if (rect.shape !== 'rect') throw new Error('expected a rect');
    rect.params.radii = [8, 8, 8, 8];
    session.run(addNode(space().id, space().layers[0]!.id, rect));
    const get = () => space().layers[0]!.children[1] as typeof rect;
    session.run(transformNodes(space().id, [rect.id], scaling(2, 3)));
    expect(get().params.w).toBeCloseTo(200, 6);
    expect(get().params.h).toBeCloseTo(150, 6);
    expect(get().params.radii).toEqual([8, 8, 8, 8]);
    expect(get().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
  });
});

/** What these tests read of a node whose type the command under test may change. */
interface AnyShape {
  type: string;
  shape?: string;
  transform: number[];
  params: { w: number; h: number; radius: number; cornerRadius: number; radii: number[] };
  anchors: Anchor[];
}

describe('scaling polygons, stars and rounded paths', () => {
  const put = (make: (ids: ReturnType<typeof sequentialIds>) => ShapeNode) => {
    const t = setup();
    const node = make(t.ids);
    t.session.run(addNode(t.space().id, t.space().layers[0]!.id, node));
    return { ...t, node, at: () => t.space().layers[0]!.children[1] as unknown as AnyShape };
  };

  it('a uniform scale goes into the polygon radius and keeps the corner radius', () => {
    const { session, space, node, at } = put((ids) => createPolygon(ids, 50, 5, 4));
    session.run(transformNodes(space().id, [node.id], scaling(2, 2)));
    expect(at().params.radius).toBeCloseTo(100, 6);
    expect(at().params.cornerRadius).toBe(4);
    expect(at().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
  });

  it('a stretch turns the star into a path with circular live corners', () => {
    const { session, space, node, at } = put((ids) => createStar(ids, 50, 25, 5, 3));
    session.run(transformNodes(space().id, [node.id], scaling(2, 1)));
    expect(at().type).toBe('path');
    expect(at().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
    expect(at().anchors.every((a) => a.cornerRadius === 3)).toBe(true);
    expect(Math.max(...at().anchors.map((a) => a.p.x))).toBeGreaterThan(60);
    session.run(transformNodes(space().id, [node.id], scaling(1, 2)));
    expect(at().transform.slice(0, 4)).toEqual([1, 0, 0, 1]);
    expect(at().anchors.every((a) => a.cornerRadius === 3)).toBe(true);
  });
});

describe('Restablecer cuadro delimitador on a live rectangle', () => {
  it('a 90° rectangle with a stretch stays live, upright, with circular corners', () => {
    const t = setup();
    const rect = createRect(t.ids, 100, 50);
    if (rect.shape !== 'rect') throw new Error('expected a rect');
    rect.params.radii = [8, 0, 0, 0];
    rect.transform = [0, 2, -1, 0, 300, 200]; // 90° turn, x scaled 2, y scaled 1 (columns: (0,2), (-1,0))
    t.session.run(addNode(t.space().id, t.space().layers[0]!.id, rect));
    t.session.run(resetBoundingBox(t.space().id, [rect.id]));
    const got = t.space().layers[0]!.children[1] as unknown as AnyShape;
    expect(got.shape).toBe('rect');
    expect(got.transform.slice(0, 4).map((v: number) => Math.abs(v) < 1e-9 ? 0 : v)).toEqual([Math.sqrt(2), 0, 0, Math.sqrt(2)]);
    expect(got.params.w * got.params.h).toBeCloseTo(100 * 50 * 2 / 2, 6);
    expect(got.params.radii.filter((r: number) => r === 8)).toHaveLength(1);
  });
  it('a rectangle at another angle becomes a path', () => {
    const t = setup();
    const rect = createRect(t.ids, 100, 50);
    rect.transform = rotateAbout(0.5, { x: 0, y: 0 });
    t.session.run(addNode(t.space().id, t.space().layers[0]!.id, rect));
    t.session.run(resetBoundingBox(t.space().id, [rect.id]));
    expect((t.space().layers[0]!.children[1] as unknown as AnyShape).type).toBe('path');
  });
});
