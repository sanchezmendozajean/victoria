import { describe, expect, it } from 'vitest';
import { cornerAnchor, createCompound, createPath, type CompoundNode, type PathNode } from '../../../core';
import { createAnchorDeleteTool } from '../anchorTools';
import { createPenTool } from '../penTool';
import { createScissorsTool } from '../scissorsTool';
import { click, createTestHost, selectedIds, type TestHost } from './fakeHost';

/** A compound of two squares (or a square and a two-anchor open path), selected. */
function setup(secondSize = 4) {
  const t = createTestHost();
  const square = (x: number, n: number) =>
    createPath(t.ids, [[x, 0], [x + 100, 0], [x + 100, 100], [x, 100]].slice(0, n).map(([px, py]) => cornerAnchor({ x: px!, y: py! })), n > 2) as PathNode;
  const node = t.add(createCompound(t.ids, [square(0, 4), square(200, secondSize)]));
  t.session.select({ spaceId: t.spaceId(), ids: [node.id] });
  return { t, node };
}

const children = (t: TestHost) => t.space().layers[0]!.children;
const compound = (t: TestHost) => children(t)[0] as CompoundNode;

describe('Pen · auto add/delete on a selected compound path', () => {
  it('a click on a segment adds the anchor to that sub-path', () => {
    const { t, node } = setup();
    click(createPenTool(), t, 250, 0);
    expect(children(t)).toHaveLength(1);
    expect(compound(t).children.map((p) => p.anchors.length)).toEqual([4, 5]);
    expect(selectedIds(t)).toEqual([node.id]);
  });

  it('a click on an anchor removes it from that sub-path', () => {
    const { t } = setup();
    click(createPenTool(), t, 300, 0);
    expect(children(t)).toHaveLength(1);
    expect(compound(t).children.map((p) => p.anchors.length)).toEqual([4, 3]);
  });
});

describe('deleting from a sub-path with too few anchors left', () => {
  for (const [name, create] of [['Pen', createPenTool], ['Delete Anchor', createAnchorDeleteTool]] as const) {
    it(`${name} removes only that sub-path, not the whole compound`, () => {
      const { t, node } = setup(2);
      click(create(), t, 300, 0);
      expect(compound(t).id).toBe(node.id);
      expect(compound(t).children).toHaveLength(1);
      expect(selectedIds(t)).toEqual([node.id]);
    });
  }
});

describe('Scissors on a compound path', () => {
  it('a click on a segment opens that sub-path and the compound stays whole', () => {
    const { t, node } = setup();
    click(createScissorsTool(), t, 250, 0);
    expect(children(t)).toHaveLength(1);
    expect(compound(t).children.map((p) => [p.closed, p.anchors.length])).toEqual([
      [true, 4],
      [false, 6],
    ]);
    expect(selectedIds(t)).toEqual([node.id]);
  });

  it('cutting an open sub-path leaves both pieces in the compound', () => {
    const { t } = setup(2);
    click(createScissorsTool(), t, 250, 0);
    expect(children(t)).toHaveLength(1);
    expect(compound(t).children.map((p) => p.anchors.length)).toEqual([4, 2, 2]);
  });
});
