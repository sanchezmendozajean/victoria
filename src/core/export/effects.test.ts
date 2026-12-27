import { describe, expect, it } from 'vitest';
import {
  addModifier,
  addNode,
  boundsInParent,
  createDocument,
  createRect,
  DocumentSession,
  expandModifiers,
  getActiveSpace,
  newModifier,
  scaleStrokeWidths,
  scaling,
  sequentialIds,
  updateModifier,
  type Node,
} from '..';
import { buildScene, type SceneOp } from './scene';

/** A 100 × 100 square shown at a quarter of its size, with a shadow of 20 pt and 8 pt of blur. */
function setup() {
  const ids = sequentialIds('e');
  const doc = createDocument({ name: 'T', spaceName: 'S', artboardName: 'B', layerName: 'L', ids, now: '2026-01-01T00:00:00.000Z' });
  const session = new DocumentSession(doc, { ids, historyLimit: 100 });
  const space = () => getActiveSpace(session.document);
  const rect = createRect(ids, 100, 100);
  rect.transform = scaling(0.25, 0.25);
  session.run(addNode(space().id, space().layers[0]!.id, rect));
  session.run(addModifier(space().id, [{ nodeId: rect.id, mod: newModifier(ids, 'drop-shadow', { dx: 20, dy: 20, blur: 8 }) }]));
  const get = () => space().layers[0]!.children.find((c) => c.id === rect.id) as Node;
  return { ids, session, space, rect, get };
}

const effects = (ops: readonly SceneOp[]): Array<{ dx: number; dy: number; blur: number }> =>
  ops.flatMap((op) => (op.kind === 'group' ? [...(op.effect ? [op.effect] : []), ...effects(op.children)] : []));

describe('effects of a scaled object are measured on the page, as stroke weights are', () => {
  it('the exported shadow is written in the object coordinates that give that size on the page', () => {
    const t = setup();
    const scene = buildScene(t.space(), { region: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, resources: t.session.document.resources });
    // Inside a 0.25 scale, 20 pt on the page are 80 units.
    expect(effects(scene.ops)).toEqual([expect.objectContaining({ dx: 80, dy: 80, blur: 32 })]);
  });

  it('the visible bounds leave the whole room the shadow needs', () => {
    const t = setup();
    expect(boundsInParent(t.get(), true)!.maxX).toBeGreaterThanOrEqual(25 + 20);
  });

  it('"Escalar trazos y efectos" scales the shadow', () => {
    const t = setup();
    t.session.run(scaleStrokeWidths(t.space().id, [t.rect.id], 2));
    const item = t.get().appearance.items.find((i) => i.kind === 'modifier');
    expect(item?.kind === 'modifier' && item.mod.params).toMatchObject({ dx: 40, dy: 40, blur: 16 });
  });

  it('the spread thickens the silhouette the effect is cast from, and counts in the bounds', () => {
    const t = setup();
    const item = t.get().appearance.items.find((i) => i.kind === 'modifier');
    const modId = item?.kind === 'modifier' ? item.mod.id : '';
    t.session.run(updateModifier(t.space().id, t.rect.id, modId, { params: { spread: 5 } }));
    const scene = buildScene(t.space(), { region: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, resources: t.session.document.resources });
    const casts = (ops: readonly SceneOp[]): SceneOp[] => ops.flatMap((op) => (op.kind === 'group' ? (op.effect ? op.children : casts(op.children)) : []));
    // 5 pt on each side of the edge, on the page: a stroke of 40 units inside the 0.25 scale.
    expect(casts(scene.ops)).toContainEqual(expect.objectContaining({ kind: 'stroke', width: 40, join: 'round' }));
    expect(boundsInParent(t.get(), true)!.maxX).toBeGreaterThanOrEqual(25 + 20 + 5);
  });

  it('applying the modifier leaves the shadow object where the shadow was drawn', () => {
    const t = setup();
    const result = expandModifiers(t.space(), [t.rect.id], t.ids)!;
    t.session.run(result.command);
    const [shadow] = t.space().layers[0]!.children as Node[];
    expect(shadow!.transform.slice(4)).toEqual([20, 20]);
  });
});
