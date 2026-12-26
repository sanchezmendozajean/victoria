import { describe, expect, it } from 'vitest';
import { flattenSubPath } from '../geometry/path';
import { pointInFill } from '../geometry/hit';
import { boundsOfGeometry } from './util';
import { defaultParams, getModifier, listModifiers } from './registry';
import type { Matrix } from '../model/types';
import type { Geometry, ModifierContext, Params } from './types';

const corner = (x: number, y: number) => ({ p: { x, y }, in: null, out: null, kind: 'corner' as const });
const square: Geometry = { fillRule: 'nonzero', subpaths: [{ closed: true, anchors: [corner(0, 0), corner(100, 0), corner(100, 100), corner(0, 100)] }] };
const line: Geometry = { fillRule: 'nonzero', subpaths: [{ closed: false, anchors: [corner(0, 0), corner(100, 0)] }] };
const K = 0.5522847498 * 50;
const circle: Geometry = {
  fillRule: 'nonzero',
  subpaths: [
    {
      closed: true,
      anchors: [
        { p: { x: 100, y: 50 }, in: { x: 100, y: 50 - K }, out: { x: 100, y: 50 + K }, kind: 'smooth' },
        { p: { x: 50, y: 100 }, in: { x: 50 + K, y: 100 }, out: { x: 50 - K, y: 100 }, kind: 'smooth' },
        { p: { x: 0, y: 50 }, in: { x: 0, y: 50 + K }, out: { x: 0, y: 50 - K }, kind: 'smooth' },
        { p: { x: 50, y: 0 }, in: { x: 50 - K, y: 0 }, out: { x: 50 + K, y: 0 }, kind: 'smooth' },
      ],
    },
  ],
};

const ctx: ModifierContext = { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, stroke: { width: 10, cap: 'butt', join: 'miter', miterLimit: 4 } };
const r = (n: number) => Math.round(n * 1000) / 1000;

/** A stable text form of a geometry for snapshots: rounded coordinates, handles and kinds. */
function describe_(g: Geometry | undefined): string {
  if (!g) return 'none';
  return g.subpaths
    .map((s) => `${s.closed ? 'closed' : 'open'}: ${s.anchors.map((a) => `${a.kind[0]}(${r(a.p.x)},${r(a.p.y)}${a.in ? ` <${r(a.in.x)},${r(a.in.y)}` : ''}${a.out ? ` >${r(a.out.x)},${r(a.out.y)}` : ''})`).join(' ')}`)
    .join('\n') + `\n[${g.fillRule}]`;
}

function run(id: string, params: Params = {}, input: Geometry = square, c: ModifierContext = ctx) {
  const def = getModifier(id)!;
  return def.apply(input, { ...defaultParams(id), ...params }, c);
}

describe('modifier registry', () => {
  it('lists the v1 catalog with a schema and defaults for every entry', () => {
    const ids = listModifiers().map((m) => m.id);
    for (const id of ['offset-path', 'outline-stroke', 'pf-unite', 'pf-minus-front', 'pf-intersect', 'pf-exclude', 'round-corners', 'zigzag', 'pucker-bloat', 'roughen', 'transform', 'warp-arc', 'warp-flag', 'warp-wave', 'warp-inflate', 'drop-shadow', 'outer-glow', 'blur']) {
      expect(ids).toContain(id);
    }
    for (const def of listModifiers()) {
      for (const field of def.schema) expect(def.defaults[field.key]).not.toBeUndefined();
    }
  });

  it('only the appearance modifiers leave the geometry alone', () => {
    expect(listModifiers().filter((m) => !m.affectsGeometry).map((m) => m.id)).toEqual(['drop-shadow', 'outer-glow', 'blur']);
  });
});

describe('structural modifiers (geometry snapshots)', () => {
  it('round-corners rounds the four corners of a square', () => {
    const out = run('round-corners', { radius: 20 }).geometry!;
    expect(out.subpaths[0]!.anchors).toHaveLength(8);
    expect(describe_(out)).toMatchSnapshot();
  });

  it('zigzag adds alternating ridges on every span, keeping the original anchors', () => {
    const out = run('zigzag', { size: 5, ridges: 2 }, line).geometry!;
    const pts = out.subpaths[0]!.anchors.map((a) => a.p);
    expect(pts).toHaveLength(4); // 2 anchors + 2 ridges
    expect(pts[1]!.y).toBeCloseTo(5);
    expect(pts[2]!.y).toBeCloseTo(-5);
    expect(describe_(out)).toMatchSnapshot();
  });

  it('zigzag with smooth points gives handles', () => {
    const out = run('zigzag', { size: 5, ridges: 3, points: 'smooth' }, line).geometry!;
    expect(out.subpaths[0]!.anchors.some((a) => a.in || a.out)).toBe(true);
  });

  it('pucker-bloat: a bloated square keeps its centre and bulges its sides (handles appear)', () => {
    const out = run('pucker-bloat', { amount: 50 }).geometry!;
    const b = boundsOfGeometry(out)!;
    expect((b.minX + b.maxX) / 2).toBeCloseTo(50);
    expect(out.subpaths[0]!.anchors.every((a) => a.in && a.out)).toBe(true);
    expect(describe_(out)).toMatchSnapshot();
    // Zero amount is the identity.
    expect(run('pucker-bloat', { amount: 0 }).geometry).toBe(square);
  });

  it('roughen is deterministic for a seed and different for another', () => {
    const a = describe_(run('roughen', { size: 4, detail: 10, seed: 7 }).geometry);
    expect(describe_(run('roughen', { size: 4, detail: 10, seed: 7 }).geometry)).toBe(a);
    expect(describe_(run('roughen', { size: 4, detail: 10, seed: 8 }).geometry)).not.toBe(a);
    expect(a).toMatchSnapshot();
  });

  it('transform scales, moves and rotates about the centre; copies add contours', () => {
    const scaled = run('transform', { scaleX: 50, scaleY: 50, moveX: 10 }).geometry!;
    const b = boundsOfGeometry(scaled)!;
    expect([r(b.minX), r(b.maxX), r(b.minY), r(b.maxY)]).toEqual([35, 85, 25, 75]);
    const copies = run('transform', { moveX: 120, copies: 2 }).geometry!;
    expect(copies.subpaths).toHaveLength(3);
    expect(boundsOfGeometry(copies)!.maxX).toBeCloseTo(340);
    expect(describe_(scaled)).toMatchSnapshot();
  });

  for (const id of ['warp-arc', 'warp-flag', 'warp-wave', 'warp-inflate']) {
    it(`${id} bends the object and keeps it a closed Bézier contour`, () => {
      const out = run(id, { bend: 50 }, circle).geometry!;
      expect(out.subpaths[0]!.closed).toBe(true);
      expect(out.subpaths[0]!.anchors.length).toBeGreaterThan(4); // spans were split to bend smoothly
      expect(describe_(out)).toMatchSnapshot();
      // Zero bend leaves the shape where it was.
      const flat = boundsOfGeometry(run(id, { bend: 0 }, circle).geometry!)!;
      expect(flat.minX).toBeCloseTo(0, 3);
      expect(flat.maxY).toBeCloseTo(100, 3);
    });
  }

  it('warp-arc raises the middle of the object more than its sides, and vertical bends sideways', () => {
    const horizontal = boundsOfGeometry(run('warp-arc', { bend: 50 }).geometry!)!;
    expect(horizontal.minY).toBeLessThan(0);
    const vertical = boundsOfGeometry(run('warp-arc', { bend: 50, orientation: 'vertical' }).geometry!)!;
    expect(vertical.minX).toBeLessThan(0);
  });

  it('offset-path grows a square by the offset with mitred corners, and a circle stays round', () => {
    const grown = run('offset-path', { offset: 10, join: 'miter' }).geometry!;
    const b = boundsOfGeometry(grown)!;
    expect([r(b.minX), r(b.maxX)]).toEqual([-10, 110]);
    expect(grown.subpaths[0]!.anchors).toHaveLength(4);
    expect(describe_(grown)).toMatchSnapshot();
    const shrunk = boundsOfGeometry(run('offset-path', { offset: -10 }).geometry!)!;
    expect([r(shrunk.minX), r(shrunk.maxX)]).toEqual([10, 90]);
    const round = run('offset-path', { offset: 10, join: 'round' }, circle).geometry!;
    const rb = boundsOfGeometry(round)!;
    expect(rb.minX).toBeCloseTo(-10, 0);
    // A fitted circle needs a handful of Bézier anchors, not hundreds of polygon points.
    expect(round.subpaths[0]!.anchors.length).toBeLessThanOrEqual(12);
    expect(round.subpaths[0]!.anchors.some((a) => a.in || a.out)).toBe(true);
  });

  it('outline-stroke makes a closed outline of the stroke width around an open path', () => {
    const out = run('outline-stroke', {}, line);
    const b = boundsOfGeometry(out.strokeOutline!)!;
    expect([r(b.minX), r(b.maxX), r(b.minY), r(b.maxY)].map((v) => v + 0)).toEqual([0, 100, -5, 5]);
    expect(out.geometry).toBe(line);
    // A closed square becomes a ring: an outer and an inner contour.
    const ring = run('outline-stroke', {}, square).strokeOutline!;
    expect(ring.subpaths).toHaveLength(2);
    expect(describe_(ring)).toMatchSnapshot();
  });
});

describe('appearance modifiers', () => {
  it('drop-shadow and outer-glow only describe an effect', () => {
    const s = run('drop-shadow', { dx: 3, dy: 4, blur: 6, opacity: 50, color: '#ff0000' });
    expect(s.geometry).toBeUndefined();
    expect(s.effect).toMatchObject({ type: 'shadow', dx: 3, dy: 4, blur: 6, opacity: 0.5 });
    expect(s.effect && 'color' in s.effect && s.effect.color.values).toEqual([255, 0, 0]);
    expect(run('outer-glow', { blur: 12 }).effect).toMatchObject({ type: 'glow', blur: 12 });
    expect(run('blur', { radius: 7 }).effect).toEqual({ type: 'blur', blur: 7 });
    expect(run('blur', { radius: -3 }).effect).toEqual({ type: 'blur', blur: 0 });
  });
});

describe('subdivide', () => {
  it('splits spans without duplicating anchors and keeps the contour closed', async () => {
    const { subdivide } = await import('./util');
    const out = subdivide(square, 2);
    expect(out.subpaths[0]!.anchors).toHaveLength(8);
    expect(out.subpaths[0]!.closed).toBe(true);
    const c = subdivide(circle, 4);
    expect(c.subpaths[0]!.anchors).toHaveLength(16);
    const pts = c.subpaths[0]!.anchors.map((a) => `${r(a.p.x)},${r(a.p.y)}`);
    expect(new Set(pts).size).toBe(pts.length);
  });
});

describe('halftone', () => {
  const radiusOf = (a: { p: { x: number }; in: unknown }[], cx: number) => Math.abs(a[0]!.p.x - cx);
  const dots = (params: Params = {}, input: Geometry = square) => run('halftone', params, input).geometry!.subpaths;
  const center = (s: { anchors: { p: { x: number; y: number } }[] }) => ({ x: (s.anchors[0]!.p.x + s.anchors[2]!.p.x) / 2, y: (s.anchors[0]!.p.y + s.anchors[2]!.p.y) / 2 });
  const radius = (s: { anchors: { p: { x: number; y: number } }[] }) => Math.abs(s.anchors[0]!.p.x - s.anchors[2]!.p.x) / 2;

  it('is a structural modifier that outputs closed circles', () => {
    expect(getModifier('halftone')!.affectsGeometry).toBe(true);
    const out = dots();
    expect(out.length).toBeGreaterThan(20);
    expect(out.every((s) => s.closed && s.anchors.length === 4)).toBe(true);
    expect(radiusOf(out[0]!.anchors, center(out[0]!).x)).toBeCloseTo(radius(out[0]!), 6);
  });

  it('grows the dots along the gradient direction (top to bottom by default)', () => {
    const out = dots({ spacing: 10, radiusStart: 1, radiusEnd: 4 });
    const top = out.filter((s) => center(s).y < 20);
    const bottom = out.filter((s) => center(s).y > 80);
    const mean = (xs: typeof out) => xs.reduce((a, s) => a + radius(s), 0) / xs.length;
    expect(mean(bottom)).toBeGreaterThan(mean(top) * 2);
  });

  it('reversing the radii reverses the ramp', () => {
    const out = dots({ spacing: 10, radiusStart: 4, radiusEnd: 1 });
    const top = out.filter((s) => center(s).y < 20);
    const bottom = out.filter((s) => center(s).y > 80);
    expect(radius(top[0]!)).toBeGreaterThan(radius(bottom[0]!));
  });

  it('radial profile makes dots grow away from the centre', () => {
    const out = dots({ profile: 'radial', spacing: 10, radiusStart: 0.5, radiusEnd: 4 });
    const d = (s: (typeof out)[number]) => Math.hypot(center(s).x - 50, center(s).y - 50);
    const near = out.filter((s) => d(s) < 15);
    const far = out.filter((s) => d(s) > 55);
    expect(radius(far[0]!)).toBeGreaterThan(radius(near[0]!));
  });

  it('skips dots whose centre is outside the shape and, in inside mode, those that cross the edge', () => {
    const c = dots({ spacing: 10 }, circle);
    expect(c.every((s) => Math.hypot(center(s).x - 50, center(s).y - 50) <= 50)).toBe(true);
    const strict = dots({ spacing: 10, edge: 'inside', radiusEnd: 5 }, circle);
    expect(strict.every((s) => Math.hypot(center(s).x - 50, center(s).y - 50) + radius(s) <= 50.5)).toBe(true);
    expect(strict.length).toBeLessThan(c.length);
  });

  it('staggered rows are offset by half a spacing; square rows are not', () => {
    const xs = (grid: string) => {
      const rows = new Map<number, number[]>();
      for (const s of dots({ grid, spacing: 10, radiusStart: 1, radiusEnd: 1 })) {
        const { x, y } = center(s);
        const k = Math.round(y * 100) / 100;
        rows.set(k, [...(rows.get(k) ?? []), x]);
      }
      return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => Math.min(...v));
    };
    const stag = xs('staggered');
    expect(Math.abs(stag[0]! - stag[1]!) % 10).toBeCloseTo(5, 5);
    const sq = xs('square');
    expect(Math.abs(sq[0]! - sq[1]!) % 10).toBeCloseTo(0, 5);
  });

  it('caps the number of dots and is deterministic', () => {
    const big = dots({ spacing: 0.5 });
    expect(big.length).toBeLessThanOrEqual(20000 * 1.1);
    expect(describe_({ fillRule: 'nonzero', subpaths: dots() })).toBe(describe_({ fillRule: 'nonzero', subpaths: dots() }));
  });

  it('returns nothing for open contours and drops invisible dots', () => {
    expect(dots({}, line)).toHaveLength(0);
    expect(dots({ radiusStart: 0, radiusEnd: 0 })).toHaveLength(0);
  });
});

describe('outline stroke of open paths that enclose a face', () => {
  const inside = (g: Geometry | undefined, x: number, y: number): boolean => {
    const lines = g!.subpaths.map((s) => flattenSubPath(s, 0.05));
    return pointInFill(lines, { x, y }, g!.fillRule);
  };
  const stroke = { width: 4, cap: 'butt' as const, join: 'miter' as const, miterLimit: 4 };
  const outline = (g: Geometry) => getModifier('outline-stroke')!.apply(g, {}, { bounds: null, stroke }).strokeOutline;
  const open = (pts: Array<[number, number]>): Geometry => ({ fillRule: 'nonzero', subpaths: [{ closed: false, anchors: pts.map(([x, y]) => corner(x, y)) }] });

  it('an open triangle that returns to its first point keeps its inside empty', () => {
    const g = outline(open([[0, 0], [100, 0], [50, 80], [0, 0]]));
    expect(inside(g, 50, 1)).toBe(true); // on the band
    expect(inside(g, 50, 30)).toBe(false); // the face
  });

  it('the same for a path that crosses itself (a bow tie with a loop)', () => {
    const g = outline(open([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0], [100, 100]]));
    expect(inside(g, 50, 50)).toBe(true); // on the crossing diagonal
    expect(inside(g, 85, 30)).toBe(false); // a face between the diagonal and the right side
    expect(inside(g, 15, 70)).toBe(false); // the face between the left side and the diagonal
  });

  it('a plain closed triangle still leaves its inside empty', () => {
    const g = outline({ fillRule: 'nonzero', subpaths: [{ closed: true, anchors: [corner(0, 0), corner(100, 0), corner(50, 80)] }] });
    expect(inside(g, 50, 1)).toBe(true);
    expect(inside(g, 50, 30)).toBe(false);
  });

  it('contours of one compound path do not cancel each other: a band that crosses the face of another contour stays filled', () => {
    const square = { closed: true, anchors: [corner(0, 0), corner(100, 0), corner(100, 100), corner(0, 100)] };
    const line = { closed: false, anchors: [corner(10, 50), corner(90, 50)] };
    const g = outline({ fillRule: 'nonzero', subpaths: [square, line] });
    expect(inside(g, 50, 50)).toBe(true); // the line's band, inside the square's face
    expect(inside(g, 50, 52.5)).toBe(false); // just beside it: still the face
    expect(inside(g, 50, 1)).toBe(true); // the square's own band
    expect(inside(g, 50, 25)).toBe(false);
  });

  it('round joins stay true arcs: no bumps or notches where they meet the straight edges', () => {
    const src = [[0, 0], [12, 0], [0, 60], [-12, 60]] as const;
    const g = getModifier('outline-stroke')!.apply(
      { fillRule: 'nonzero', subpaths: [{ closed: true, anchors: src.map(([x, y]) => corner(x, y)) }] },
      {},
      { bounds: null, stroke: { ...stroke, join: 'round' } },
    ).strokeOutline!;
    const distance = (p: { x: number; y: number }): number =>
      Math.min(
        ...src.map(([ax, ay], i) => {
          const [bx, by] = src[(i + 1) % src.length]!;
          const t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
          return Math.hypot(p.x - ax - t * (bx - ax), p.y - ay - t * (by - ay));
        }),
      );
    for (const s of g.subpaths) {
      for (const p of flattenSubPath(s, 0.005).points) expect(Math.abs(distance(p) - 2)).toBeLessThan(0.05);
    }
  });

  it('a polyline with a sharp inner corner has no stray fill outside its band', () => {
    const g = outline(open([[0, 0], [100, 0], [10, 10]]));
    expect(inside(g, 50, 0)).toBe(true);
    expect(inside(g, 50, 20)).toBe(false);
  });
});

describe('halftone keeps its dots round under the object transform', () => {
  const dotsOf = (transform: Matrix, params: Params = {}) => {
    const out = getModifier('halftone')!.apply(square, { ...defaultParams('halftone'), spacing: 10, radiusStart: 3, radiusEnd: 3, ...params }, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, stroke: null, transform });
    return out.geometry!.subpaths;
  };
  /** Size of a dot as it ends up on the page: the object's transform applied to its anchors. */
  const onPage = (s: { anchors: Array<{ p: { x: number; y: number } }> }, m: Matrix) => {
    const pts = s.anchors.map((a) => ({ x: m[0] * a.p.x + m[2] * a.p.y + m[4], y: m[1] * a.p.x + m[3] * a.p.y + m[5] }));
    return { w: Math.hypot(pts[0]!.x - pts[2]!.x, pts[0]!.y - pts[2]!.y), h: Math.hypot(pts[1]!.x - pts[3]!.x, pts[1]!.y - pts[3]!.y) };
  };

  it('a stretched object still shows circles of the chosen size, spaced evenly on the page', () => {
    const m: Matrix = [3, 0, 0, 0.5, 20, 7];
    // The geometry the evaluator sees is the object's own, already stretched on the page by 3 × 0.5.
    const stretched: Geometry = { fillRule: 'nonzero', subpaths: [{ closed: true, anchors: [corner(0, 0), corner(100, 0), corner(100, 100), corner(0, 100)] }] };
    const out = getModifier('halftone')!.apply(stretched, { ...defaultParams('halftone'), spacing: 10, radiusStart: 3, radiusEnd: 3 }, { bounds: null, stroke: null, transform: m }).geometry!;
    expect(out.subpaths.length).toBeGreaterThan(10);
    for (const s of out.subpaths.slice(0, 20)) {
      const { w, h } = onPage(s, m);
      expect(w).toBeCloseTo(6, 3); // diameter 2 × 3 pt
      expect(h).toBeCloseTo(6, 3);
    }
  });

  it('with no transform (or the identity) nothing changes', () => {
    const a = dotsOf([1, 0, 0, 1, 0, 0]);
    const b = getModifier('halftone')!.apply(square, { ...defaultParams('halftone'), spacing: 10, radiusStart: 3, radiusEnd: 3 }, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, stroke: null }).geometry!.subpaths;
    expect(a).toEqual(b);
  });

  it('a rotated and skewed object keeps round dots too, and a singular transform falls back to the plain dots', () => {
    const m: Matrix = [2, 1, -0.5, 1.5, 0, 0];
    for (const s of dotsOf(m).slice(0, 10)) {
      const { w, h } = onPage(s, m);
      expect(w).toBeCloseTo(6, 3);
      expect(h).toBeCloseTo(6, 3);
    }
    expect(dotsOf([0, 0, 0, 0, 0, 0]).length).toBeGreaterThan(10);
  });
});
