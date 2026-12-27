import { describe, expect, it } from 'vitest';
import { cornerAnchor, type PathNode } from '../../../core';
import { ANCHOR_SNAP_CURSOR } from '../cursors';
import { createTransformTool } from '../transformTools';
import { click, createTestHost, drag, ev } from './fakeHost';

/** A selected right triangle (0,0) (100,0) (0,100): its box centre (50,50) moves when it turns. */
function setup(options = {}) {
  const t = createTestHost({ options });
  const node = t.path([[0, 0], [100, 0], [0, 100]].map(([x, y]) => cornerAnchor({ x: x!, y: y! })));
  t.session.select({ spaceId: t.spaceId(), ids: [node.id] });
  const tool = createTransformTool('rotate');
  const point = (i: number) => {
    const n = t.space().layers[0]!.children[0] as PathNode;
    const { x, y } = n.anchors[i]!.p;
    const m = n.transform;
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
  };
  const expectAt = (i: number, x: number, y: number) => {
    expect(point(i).x).toBeCloseTo(x);
    expect(point(i).y).toBeCloseTo(y);
  };
  return { t, tool, expectAt };
}

describe('Rotate · centre of rotation', () => {
  it('a click near an anchor puts the centre exactly on it', () => {
    const { t, tool, expectAt } = setup();
    click(tool, t, 102, 1);
    drag(tool, t, { x: 200, y: 0 }, { x: 100, y: 100 });
    expectAt(1, 100, 0);
    expectAt(0, 100, -100);
  });

  it('dragging the mark moves the centre, snapping to anchors, without turning anything', () => {
    const { t, tool, expectAt } = setup();
    const before = t.session.historyLength;
    drag(tool, t, { x: 50, y: 50 }, { x: 2, y: 98 });
    expect(t.session.historyLength).toBe(before);
    drag(tool, t, { x: 100, y: 100 }, { x: -100, y: 100 });
    expectAt(2, 0, 100);
  });

  it('shows the white cursor over an anchor and the move cursor over the mark', () => {
    const { t, tool } = setup();
    tool.onPointerMove(ev(99, 1), t.host);
    expect(tool.cursor(false)).toBe(ANCHOR_SNAP_CURSOR);
    tool.onPointerMove(ev(51, 51), t.host);
    expect(tool.cursor(false)).toBe('move');
  });

  it('the centre lands on a guide', () => {
    const { t, tool, expectAt } = setup();
    const host = t.host;
    host.snapSources = () => ({ guides: [{ id: 'g', orientation: 'vertical', position: 300 }] as never });
    click(tool, t, 302, 0);
    drag(tool, t, { x: 400, y: 0 }, { x: 300, y: 100 });
    expectAt(0, 300, -300);
  });

  it('turns around a fixed point when no centre was set', () => {
    const { t, tool, expectAt } = setup();
    drag(tool, t, { x: 150, y: 50 }, { x: -50, y: 50 }, {}, 6);
    expectAt(0, 100, 100);
    expectAt(1, 0, 100);
    expectAt(2, 100, 0);
  });
});
