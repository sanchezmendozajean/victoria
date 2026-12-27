import { describe, expect, it } from 'vitest';
import { addNode, createDocument, createRect, DocumentSession, getActiveSpace, scaling, sequentialIds, defaultStroke, importSvg, type Matrix, type Node } from '..';
import { writeDocumentSvg } from '../io/svg/save';
import { buildScene, type SceneOp } from './scene';

/** A 100 × 100 rectangle shown through `transform`, with a 6 pt white stroke dashed 8/4. */
function setup(transform: Matrix) {
  const ids = sequentialIds('s');
  const doc = createDocument({ name: 'T', spaceName: 'S', artboardName: 'B', layerName: 'L', ids, now: '2026-01-01T00:00:00.000Z' });
  const session = new DocumentSession(doc, { ids, historyLimit: 100 });
  const space = () => getActiveSpace(session.document);
  const rect = createRect(ids, 100, 100);
  rect.transform = transform;
  rect.appearance = { items: [{ kind: 'stroke', paint: { type: 'solid', color: { model: 'rgb', values: [255, 255, 255] } }, stroke: { ...defaultStroke(), width: 6, dash: [8, 4] }, opacity: 1, modifiers: [] }] };
  session.run(addNode(space().id, space().layers[0]!.id, rect));
  const scene = () => buildScene(space(), { region: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, resources: session.document.resources });
  return { session, scene };
}

/** Every stroke of the scene with the matrix it is drawn under. */
function strokes(ops: readonly SceneOp[], m: Matrix = [1, 0, 0, 1, 0, 0]): Array<{ op: Extract<SceneOp, { kind: 'stroke' }>; m: Matrix }> {
  return ops.flatMap((op) => {
    if (op.kind === 'stroke') return [{ op, m }];
    if (op.kind !== 'group') return [];
    const c = op.matrix;
    const next: Matrix = [m[0] * c[0] + m[2] * c[1], m[1] * c[0] + m[3] * c[1], m[0] * c[2] + m[2] * c[3], m[1] * c[2] + m[3] * c[3], m[0] * c[4] + m[2] * c[5] + m[4], m[1] * c[4] + m[3] * c[5] + m[5]];
    return strokes(op.children, next);
  });
}

describe('stroke weights of scaled objects are page measures in the export, as on the canvas', () => {
  it('writes a uniformly scaled stroke in the object coordinates that give its weight on the page', () => {
    const [s] = strokes(setup(scaling(0.25, 0.25)).scene().ops);
    expect(s!.op.width).toBe(24);
    expect(s!.op.dash).toEqual([32, 16]);
  });

  it('draws a stretched object with an even weight', () => {
    const [s] = strokes(setup(scaling(2, 0.5)).scene().ops);
    expect(s!.m).toEqual([1, 0, 0, 1, 0, 0]);
    expect(s!.op.width).toBe(6);
    expect(s!.op.dash).toEqual([8, 4]);
    const xs = s!.op.path.contours.flatMap((c) => c.segments.map((g) => g.p0.x));
    expect(Math.max(...xs)).toBeCloseTo(200);
  });

  it('keeps the weight when an SVG is saved and opened again', () => {
    for (const transform of [scaling(0.25, 0.25), scaling(2, 0.5)]) {
      const t = setup(transform);
      const { svg } = writeDocumentSvg(t.session.document, { get: () => undefined } as never);
      const found: Node[] = [];
      const walk = (n: Node) => {
        found.push(n);
        if ('children' in n) (n.children as Node[]).forEach(walk);
      };
      importSvg(svg, sequentialIds('i')).nodes.forEach(walk);
      const stroke = found.flatMap((n) => n.appearance.items).find((i) => i.kind === 'stroke');
      expect(stroke?.kind === 'stroke' && stroke.stroke.width).toBeCloseTo(6, 1);
    }
  });
});
