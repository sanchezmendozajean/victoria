import { describe, expect, it } from 'vitest';
import { groupNodes } from '../commands';
import { DocumentSession } from '../commands/session';
import { createClipGroup, createRect } from '../model/factory';
import { sampleDocument, sequentialIds } from '../testing/random-ops';
import { addNode } from '../commands';
import { clipGeometry } from './geometry';
import { hitTest } from './hit-test';
import { marqueeTargets } from './marquee';

describe('a clipping group used as a clipping mask', () => {
  const setup = () => {
    const ids = sequentialIds('clip');
    const session = new DocumentSession(sampleDocument(ids), { ids });
    const space = () => session.document.spaces[0]!;
    const rect = (x: number, size: number) => {
      const node = createRect(ids, size, size);
      node.transform = [1, 0, 0, 1, x, 0];
      session.run(addNode(space().id, space().layers[0]!.id, node));
      return node;
    };
    const picture = rect(0, 300);
    const outline = rect(100, 100);
    const paint = rect(100, 100);
    const shirt = createClipGroup(ids, []);
    session.run(groupNodes(space().id, [paint.id, outline.id], shirt));
    const outer = createClipGroup(ids, []);
    session.run(groupNodes(space().id, [picture.id, shirt.id], outer));
    const mask = () => {
      const node = space().layers[0]!.children[0]!;
      if (node.type !== 'clipGroup') throw new Error('not clipped');
      return node.children[0]!;
    };
    return { session, space, picture, mask };
  };

  it('cuts with the contour of the inner mask', () => {
    const { mask } = setup();
    expect(mask().type).toBe('clipGroup');
    const geometry = clipGeometry(mask());
    expect(geometry?.subpaths).toHaveLength(1);
    expect(Math.min(...geometry!.subpaths[0]!.anchors.map((a) => a.p.x))).toBe(100);
  });

  it('a marquee over the hidden part of the content selects nothing', () => {
    const { space } = setup();
    const marquee = (minX: number, maxX: number) => marqueeTargets(space(), { minX, minY: 20, maxX, maxY: 60 });
    expect(marquee(20, 60)).toEqual([]);
    expect(marquee(80, 120)).toHaveLength(1); // across the contour
    expect(marquee(130, 170)).toHaveLength(1); // inside it
  });

  it('picks the clipped content only inside that contour', () => {
    const { space, picture } = setup();
    const at = (x: number) => hitTest(space(), { x, y: 50 }, { tolerance: 1 }).map((h) => h.node.id);
    expect(at(150)).toContain(picture.id);
    expect(at(50)).toEqual([]);
  });
});
