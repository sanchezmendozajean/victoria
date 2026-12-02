import { distanceToOutline, pointInFill } from '../geometry/hit';
import { flattenSubPath } from '../geometry/path';
import { applyToPoint, IDENTITY, invert } from '../model/matrix';
import type { Anchor, Matrix, Vec2 } from '../model/types';
import type { Geometry, ModifierDef, Params } from './types';
import { boundsOfGeometry, mapGeometry, num } from './util';

// Halftone: replaces a shape with a grid of dots whose size follows a ramp (the "dot gradient").
// The ramp has its own parameters; paint the dots with the same gradient to get a matching colour.

/** Hard cap on dots: past it the spacing grows so the modifier stays responsive. */
export const HALFTONE_MAX_DOTS = 20000;
const MIN_RADIUS = 0.05;
const KAPPA = 0.5522847498;
const ROW_FACTOR = Math.sqrt(3) / 2;

const circleAnchors = (c: Vec2, r: number): Anchor[] => {
  const k = r * KAPPA;
  return [
    { p: { x: c.x + r, y: c.y }, in: { x: c.x + r, y: c.y - k }, out: { x: c.x + r, y: c.y + k }, kind: 'smooth' },
    { p: { x: c.x, y: c.y + r }, in: { x: c.x + k, y: c.y + r }, out: { x: c.x - k, y: c.y + r }, kind: 'smooth' },
    { p: { x: c.x - r, y: c.y }, in: { x: c.x - r, y: c.y + k }, out: { x: c.x - r, y: c.y - k }, kind: 'smooth' },
    { p: { x: c.x, y: c.y - r }, in: { x: c.x - k, y: c.y - r }, out: { x: c.x + k, y: c.y - r }, kind: 'smooth' },
  ];
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

type Box = { minX: number; minY: number; maxX: number; maxY: number };
const isIdentity = (m: Matrix) => m.every((v, i) => Math.abs(v - (IDENTITY[i] as number)) < 1e-12);

/**
 * The dots, made in the space the object's transform leads to (so they are round and evenly spaced there, whatever the scale or
 * skew of the object) and mapped back to the object's own space, where the transform will turn them into circles again.
 */
export function halftoneGeometry(input: Geometry, params: Params, boundsHint: Box | null, transform?: Matrix): Geometry {
  const inverse = transform && !isIdentity(transform) ? invert(transform) : null;
  if (!transform || !inverse) return dotsOf(input, params, boundsHint);
  const visual = mapGeometry(input, (p) => applyToPoint(transform, p));
  return mapGeometry(dotsOf(visual, params, boundsOfGeometry(visual)), (p) => applyToPoint(inverse, p));
}

function dotsOf(input: Geometry, params: Params, boundsHint: Box | null): Geometry {
  const bounds = boundsHint ?? boundsOfGeometry(input);
  const closed = input.subpaths.filter((s) => s.closed && s.anchors.length > 1);
  if (!bounds || closed.length === 0) return { fillRule: 'nonzero', subpaths: [] };

  const staggered = params.grid !== 'square';
  const radial = params.profile === 'radial';
  const inside = params.edge === 'inside';
  const gridAngle = (num(params, 'gridAngle', 0) * Math.PI) / 180;
  const dir = (num(params, 'angle', 90) * Math.PI) / 180;
  const r0 = Math.max(0, num(params, 'radiusStart', 0.5));
  const r1 = Math.max(0, num(params, 'radiusEnd', 5));
  const from = clamp01(num(params, 'from', 0) / 100);
  const to = clamp01(num(params, 'to', 100) / 100);

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const half = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2;

  let spacing = Math.max(0.5, num(params, 'spacing', 12));
  const rowStep = (s: number) => (staggered ? s * ROW_FACTOR : s);
  const estimate = ((2 * half) / spacing) * ((2 * half) / rowStep(spacing));
  if (estimate > HALFTONE_MAX_DOTS) spacing *= Math.sqrt(estimate / HALFTONE_MAX_DOTS);
  const step = rowStep(spacing);

  // Ramp position t (0..1) of a point: along the gradient axis (linear) or from the centre (radial).
  const dx = Math.cos(dir);
  const dy = Math.sin(dir);
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const reach = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  const tAt = (p: Vec2): number => {
    if (radial) return half === 0 ? 0 : Math.hypot(p.x - cx, p.y - cy) / half;
    return reach === 0 ? 0 : ((p.x - cx) * dx + (p.y - cy) * dy) / (2 * reach) + 0.5;
  };
  const span = to - from;

  const lines = closed.map((s) => flattenSubPath(s, 0.1));
  const ux = Math.cos(gridAngle);
  const uy = Math.sin(gridAngle);
  const rows = Math.ceil(half / step) + 1;
  const cols = Math.ceil(half / spacing) + 1;
  const subpaths: Geometry['subpaths'] = [];

  for (let j = -rows; j <= rows; j++) {
    const shift = staggered && Math.abs(j) % 2 === 1 ? spacing / 2 : 0;
    for (let i = -cols; i <= cols; i++) {
      const a = i * spacing + shift;
      const b = j * step;
      const p = { x: cx + a * ux - b * uy, y: cy + a * uy + b * ux };
      if (p.x < bounds.minX - 1e-6 || p.x > bounds.maxX + 1e-6 || p.y < bounds.minY - 1e-6 || p.y > bounds.maxY + 1e-6) continue;
      const u = span === 0 ? (tAt(p) >= to ? 1 : 0) : clamp01((tAt(p) - from) / span);
      const r = r0 + (r1 - r0) * u;
      if (r < MIN_RADIUS) continue;
      if (!pointInFill(lines, p, input.fillRule)) continue;
      if (inside && distanceToOutline(lines, p) < r) continue;
      subpaths.push({ closed: true, anchors: circleAnchors(p, r) });
    }
  }
  // Every dot winds the same way, so overlapping dots (radius > spacing / 2) merge under non-zero.
  return { fillRule: 'nonzero', subpaths };
}

export const halftone: ModifierDef = {
  id: 'halftone',
  icon: 'halftone',
  category: 'convert',
  affectsGeometry: true,
  defaults: { grid: 'staggered', spacing: 12, gridAngle: 0, profile: 'linear', angle: 90, from: 0, to: 100, radiusStart: 0.5, radiusEnd: 5, edge: 'center' },
  schema: [
    { type: 'select', key: 'grid', options: ['staggered', 'square'] },
    { type: 'number', key: 'spacing', unit: 'length', min: 0.5, step: 1, decimals: 2 },
    { type: 'number', key: 'gridAngle', unit: 'angle', min: -180, max: 180, step: 1, decimals: 1 },
    { type: 'select', key: 'profile', options: ['linear', 'radial'] },
    { type: 'number', key: 'angle', unit: 'angle', min: -180, max: 180, step: 1, decimals: 1 },
    { type: 'number', key: 'from', unit: 'percent', min: 0, max: 100, step: 1, decimals: 1, slider: true },
    { type: 'number', key: 'to', unit: 'percent', min: 0, max: 100, step: 1, decimals: 1, slider: true },
    { type: 'number', key: 'radiusStart', unit: 'length', min: 0, step: 0.5, decimals: 2 },
    { type: 'number', key: 'radiusEnd', unit: 'length', min: 0, step: 0.5, decimals: 2 },
    { type: 'select', key: 'edge', options: ['center', 'inside'] },
  ],
  apply: (input, params, ctx) => ({ geometry: halftoneGeometry(input, params, ctx.bounds, ctx.transform) }),
};
