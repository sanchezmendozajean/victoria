import { spreadStroke } from '../model/appearance';
import type { FillRule } from '../geometry/booleans';
import { evaluateNode, groupPaint, type Evaluated } from '../modifiers/evaluate';
import type { AppearanceEffect } from '../modifiers/types';
import { clipGeometry, isGroupShape, renderGeometry, boundsInParent, type NodeGeometry } from '../geometry/geometry';
import { segmentsOf, type Segment, type SubPath } from '../geometry/path';
import { intersects, transformRect, type Rect } from '../geometry/rect';
import { alignedDash, arrowheadAt, subPathLength, trimSegments, variableWidthOutline, WIDTH_PROFILES } from '../geometry/stroke';
import { colorBetween, sortStops } from '../model/gradient';
import { colorToRgb } from '../model/color';
import { IDENTITY, invert, isIdentity, translation, applyToPoint, linearScale, multiply } from '../model/matrix';
import { isLayer } from '../model/queries';
import type { Appearance, BlendMode, Layer, LayerChild, Matrix, Node, Paint, Resources, Space, StrokeStyle, TextNode, TextStyle, Vec2 } from '../model/types';
import { textGeometry } from '../text/geometry';

// The scene is what an export draws: the evaluated geometry of every visible object, already resolved into
// plain fills, strokes, images and groups. SVG and PDF writers read the same scene, so they cannot disagree
// with each other (specs/12 · Riesgos: un único pipeline de geometría evaluada). It follows the canvas painter
// step by step: modifiers, Outline Stroke, width profiles, arrowheads, aligned dashes and effects.

export interface SceneContour {
  segments: Segment[];
  closed: boolean;
}

/** What a path was before it became curves: a live rectangle or ellipse, so a semantic SVG can write `<rect>` / `<ellipse>`. */
export type ScenePrimitive = { kind: 'rect'; w: number; h: number; radius: number } | { kind: 'ellipse'; w: number; h: number };

export interface ScenePath {
  contours: SceneContour[];
  rule: FillRule;
  /** Only when the path is exactly that shape, with no modifier applied (local coordinates, rect from (0,0)). */
  primitive?: ScenePrimitive;
}

export type RGB = [number, number, number];

export interface SceneStop {
  offset: number;
  rgb: RGB;
  alpha: number;
}

export type ScenePaint =
  | { kind: 'solid'; rgb: RGB; alpha: number }
  /** The gradient lives in its own unit space (axis (0,0)→(1,0), unit circle); `transform` takes it to the local space. */
  | { kind: 'gradient'; type: 'linear' | 'radial'; transform: Matrix; stops: SceneStop[] };

/** A shadow or glow: the group's children are its black silhouette, and only the shadow is drawn (the object follows). */
export interface SceneEffect {
  type: AppearanceEffect['type'];
  rgb: RGB;
  opacity: number;
  dx: number;
  dy: number;
  blur: number;
}

/** One line of live text: its baseline, how it is anchored at x = 0 and its pieces, each with its own style. */
export interface SceneTextLine {
  y: number;
  anchor: 'start' | 'middle' | 'end';
  spans: { text: string; style: TextStyle }[];
}

export type SceneOp =
  /** Live point text (only when `SceneOptions.liveText` is set and the object can be written as text). */
  | { kind: 'text'; lines: SceneTextLine[]; paint: ScenePaint; opacity: number }
  | { kind: 'fill'; path: ScenePath; paint: ScenePaint; opacity: number }
  | {
      kind: 'stroke';
      path: ScenePath;
      paint: ScenePaint;
      opacity: number;
      width: number;
      cap: StrokeStyle['cap'];
      join: StrokeStyle['join'];
      miterLimit: number;
      dash: number[] | null;
      /** Inside and outside strokes are drawn twice as wide and clipped to one side of `path`. */
      align: StrokeStyle['align'];
    }
  | { kind: 'image'; hash: string; width: number; height: number }
  | {
      kind: 'group';
      /** A group or clipping group of the document (not the wrapper of one object): a semantic SVG always writes its `<g>`. */
      structural?: boolean;
      matrix: Matrix;
      opacity: number;
      blend: BlendMode;
      clip: { path: ScenePath; matrix: Matrix } | null;
      effect: SceneEffect | null;
      children: SceneOp[];
    };

export interface Scene {
  /** Size of the drawing in pt. */
  width: number;
  height: number;
  /** 'transparent' or an RGB colour painted behind everything. */
  background: 'transparent' | RGB;
  ops: SceneOp[];
}

// ── Paths ───────────────────────────────────────────────────────────────────────

const isStraight = (s: Segment): boolean =>
  s.c1.x === s.p0.x && s.c1.y === s.p0.y && s.c2.x === s.p3.x && s.c2.y === s.p3.y;
export const segmentIsStraight = isStraight;

export function pathOfSubPaths(subpaths: readonly SubPath[], rule: FillRule): ScenePath {
  const contours: SceneContour[] = [];
  for (const sub of subpaths) {
    const segments = segmentsOf(sub);
    if (segments.length > 0) contours.push({ segments, closed: sub.closed });
  }
  return { contours, rule };
}

function pathOfSegments(segments: readonly Segment[], closed: boolean, rule: FillRule): ScenePath {
  return { contours: segments.length > 0 ? [{ segments: [...segments], closed }] : [], rule };
}

export function pathOfPolygons(polygons: readonly (readonly Vec2[])[], closed: boolean, rule: FillRule): ScenePath {
  const contours: SceneContour[] = [];
  for (const points of polygons) {
    const segments: Segment[] = [];
    const n = closed ? points.length : points.length - 1;
    for (let i = 0; i < n; i++) {
      const a = points[i] as Vec2;
      const b = points[(i + 1) % points.length] as Vec2;
      segments.push({ p0: a, c1: a, c2: b, p3: b });
    }
    if (segments.length > 0) contours.push({ segments, closed });
  }
  return { contours, rule };
}

const BIG = 1e7;
/** Outside strokes keep what is outside the shape: a huge rectangle with the shape cut out of it (even-odd). */
export function outsideClipPath(path: ScenePath): ScenePath {
  const corners: Vec2[] = [{ x: -BIG, y: -BIG }, { x: BIG, y: -BIG }, { x: BIG, y: BIG }, { x: -BIG, y: BIG }];
  const frame = pathOfPolygons([corners], true, 'evenodd');
  return { contours: [...frame.contours, ...path.contours], rule: 'evenodd' };
}

// ── Paint ───────────────────────────────────────────────────────────────────────

function solid(color: Parameters<typeof colorToRgb>[0], alpha = 1): ScenePaint {
  return { kind: 'solid', rgb: colorToRgb(color), alpha: Math.min(1, Math.max(0, (color.alpha ?? 1) * alpha)) };
}

const BLACK: ScenePaint = { kind: 'solid', rgb: [0, 0, 0], alpha: 1 };

/** Stops with each midpoint turned into one more stop, as the canvas does. */
function resolveStops(resource: Resources['gradients'][number]): SceneStop[] {
  const sorted = sortStops(resource.stops);
  const out: SceneStop[] = [];
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  sorted.forEach((stop, i) => {
    out.push({ offset: clamp(stop.offset), rgb: colorToRgb(stop.color), alpha: stop.opacity * (stop.color.alpha ?? 1) });
    const next = sorted[i + 1];
    if (next && stop.midpoint !== undefined && Math.abs(stop.midpoint - 0.5) > 0.001) {
      const offset = stop.offset + (next.offset - stop.offset) * stop.midpoint;
      const mid = colorBetween(stop, next, stop.offset + (next.offset - stop.offset) * 0.5);
      out.push({ offset: clamp(offset), rgb: colorToRgb(mid.color), alpha: mid.opacity * (mid.color.alpha ?? 1) });
    }
  });
  return out;
}

function paintOf(paint: Paint, resources: Resources): ScenePaint | null {
  switch (paint.type) {
    case 'none':
      return null;
    case 'solid':
      return solid(paint.color);
    case 'swatch': {
      const swatch = resources.swatches.find((s) => s.id === paint.swatchId);
      return swatch ? solid(swatch.color) : null;
    }
    default: {
      const resource = resources.gradients.find((g) => g.id === paint.gradientId);
      if (!resource || resource.stops.length === 0 || !invert(paint.transform)) return null;
      return { kind: 'gradient', type: paint.type, transform: paint.transform, stops: resolveStops(resource) };
    }
  }
}

// ── Objects ─────────────────────────────────────────────────────────────────────

interface Context {
  resources: Resources;
  liveText: boolean;
  /** Object coordinates → page, to keep effects and stroke weights at their size on the page. */
  world: Matrix;
  /** Stretched or skewed strokes are redrawn with an even weight; off where the objects must stay editable. */
  bakeStrokes: boolean;
}

const group = (matrix: Matrix, opacity: number, blend: BlendMode, children: SceneOp[], clip: { path: ScenePath; matrix: Matrix } | null = null, effect: SceneEffect | null = null): SceneOp => ({
  kind: 'group',
  matrix,
  opacity,
  blend,
  clip,
  effect,
  children,
});

type Item = Extract<Appearance['items'][number], { kind: 'fill' | 'stroke' }>;

type StrokeOp = Extract<SceneOp, { kind: 'stroke' }>;

const mapPath = (path: ScenePath, m: Matrix): ScenePath => ({
  rule: path.rule,
  contours: path.contours.map((c) => ({ closed: c.closed, segments: c.segments.map((s) => ({ p0: applyToPoint(m, s.p0), c1: applyToPoint(m, s.c1), c2: applyToPoint(m, s.c2), p3: applyToPoint(m, s.p3) })) })),
});

/**
 * A stroke given with its weight and dashes as page measures, written for the inside of the object's matrix (the
 * canvas does the same). Under a stretched or skewed matrix no single width is right there, so the contour is
 * drawn outside the matrix instead.
 */
function pageStroke(op: StrokeOp, ctx: Context): SceneOp {
  const [a, b, c, d] = ctx.world;
  const sx = Math.hypot(a, b);
  const sy = Math.hypot(c, d);
  const even = Math.abs(a * c + b * d) <= 1e-6 * sx * sy && Math.abs(sx - sy) <= 1e-6 * sx;
  const linear: Matrix = [a, b, c, d, 0, 0];
  const inverse = invert(linear);
  if (!even && ctx.bakeStrokes && inverse) return group(inverse, 1, 'normal', [{ ...op, path: mapPath(op.path, linear) }]);
  const scale = linearScale(ctx.world);
  if (Math.abs(scale - 1) <= 1e-9) return op;
  return { ...op, width: op.width / scale, dash: op.dash ? op.dash.map((v) => v / scale) : null };
}

interface ItemShape {
  path: ScenePath;
  rule: FillRule;
  subpaths: readonly SubPath[];
  outline: ScenePath | null;
  effects: readonly AppearanceEffect[];
}

function strokeOps(item: Extract<Item, { kind: 'stroke' }>, paint: ScenePaint, sh: ItemShape, ctx: Context): SceneOp[] {
  const stroke = item.stroke;
  const ops: SceneOp[] = [];
  if (sh.outline) {
    // Outline Stroke: the stroke is a filled contour painted with the stroke's paint.
    return [{ kind: 'fill', path: sh.outline, paint, opacity: item.opacity }];
  }
  const profile = stroke.profile ? WIDTH_PROFILES[stroke.profile] : undefined;
  const customDash = !!stroke.dash && stroke.dash.length > 0 && stroke.dashAlignToCorners;
  const heads = sh.subpaths.map((sub) => ({ start: arrowheadAt(sub, stroke, 'start'), end: arrowheadAt(sub, stroke, 'end') }));
  const hasHeads = heads.some((h) => h.start || h.end);
  const plain = (path: ScenePath, dash: number[] | null): SceneOp => {
    const op: StrokeOp = { kind: 'stroke', path, paint, opacity: item.opacity, width: stroke.width, cap: stroke.cap, join: stroke.join, miterLimit: stroke.miterLimit, dash, align: stroke.align };
    // As on the canvas, a gradient stroke scales with its object.
    return paint.kind === 'solid' ? pageStroke(op, ctx) : op;
  };

  if (profile && stroke.profile !== 'uniform') {
    for (const sub of sh.subpaths) {
      const polygons = variableWidthOutline(sub, stroke.width, profile, stroke.profileFlip === true);
      if (polygons.length > 0) ops.push({ kind: 'fill', path: pathOfPolygons(polygons, true, sub.closed ? 'evenodd' : 'nonzero'), paint, opacity: item.opacity });
    }
  } else if (hasHeads || customDash) {
    sh.subpaths.forEach((sub, i) => {
      const segs = segmentsOf(sub);
      const head = heads[i];
      const trimmed = head && (head.start || head.end) ? trimSegments(segs, head.start?.trim ?? 0, head.end?.trim ?? 0) : segs;
      const dash = customDash && stroke.dash ? alignedDash(stroke.dash, subPathLength(sub)) : stroke.dash;
      ops.push(plain(pathOfSegments(trimmed, sub.closed, sh.rule), dash ? [...dash] : null));
    });
  } else {
    ops.push(plain(sh.path, stroke.dash ? [...stroke.dash] : null));
  }

  if (hasHeads) {
    for (const head of heads) {
      for (const h of [head.start, head.end]) {
        if (!h) continue;
        if (h.fills.length > 0) ops.push({ kind: 'fill', path: pathOfPolygons(h.fills, true, 'nonzero'), paint, opacity: item.opacity });
        if (h.lines.length > 0) {
          ops.push({
            kind: 'stroke',
            path: pathOfPolygons(h.lines, false, 'nonzero'),
            paint,
            opacity: item.opacity,
            width: Math.max(stroke.width, 0.5),
            cap: 'round',
            join: 'miter',
            miterLimit: stroke.miterLimit,
            dash: null,
            align: 'center',
          });
        }
      }
    }
  }
  return ops;
}

/** A fill or stroke as a solid black silhouette (what a shadow is cast from), thickened by the effect's spread. */
function silhouetteOps(item: Item, sh: ItemShape, spread: number, ctx: Context): SceneOp[] {
  const plain = plainSilhouetteOps(item, sh, ctx);
  if (spread <= 0 || plain.length === 0) return plain;
  const { width } = spreadStroke(item, sh.outline, spread);
  const path = item.kind === 'stroke' && sh.outline ? sh.outline : sh.path;
  return [...plain, pageStroke({ kind: 'stroke', path, paint: BLACK, opacity: 1, width, cap: 'round', join: 'round', miterLimit: 4, dash: null, align: 'center' }, ctx)];
}

function plainSilhouetteOps(item: Item, sh: ItemShape, ctx: Context): SceneOp[] {
  if (item.paint.type === 'none' || item.opacity <= 0 || item.visible === false) return [];
  if (item.kind === 'fill') return [{ kind: 'fill', path: sh.path, paint: BLACK, opacity: 1 }];
  if (sh.outline) return [{ kind: 'fill', path: sh.outline, paint: BLACK, opacity: 1 }];
  const { width, cap, join, miterLimit } = item.stroke;
  return [pageStroke({ kind: 'stroke', path: sh.path, paint: BLACK, opacity: 1, width, cap, join, miterLimit, dash: null, align: 'center' }, ctx)];
}

type CastEffect = Exclude<AppearanceEffect, { type: 'blur' }>;
const isCast = (e: AppearanceEffect): e is CastEffect => e.type !== 'blur';
const blurOf = (effects: readonly AppearanceEffect[]): number => effects.reduce((m, e) => (e.type === 'blur' ? Math.max(m, e.blur) : m), 0);
const blurGroup = (radius: number, children: SceneOp[]): SceneOp[] =>
  radius > 0 && children.length > 0 ? [group(IDENTITY, 1, 'normal', children, null, { type: 'blur', rgb: [0, 0, 0], opacity: 1, dx: 0, dy: 0, blur: radius })] : children;

const localOffset = (dx: number, dy: number, world: Matrix): { dx: number; dy: number } => {
  const inverse = invert([world[0], world[1], world[2], world[3], 0, 0]);
  if (!inverse) return { dx, dy };
  const p = applyToPoint(inverse, { x: dx, y: dy });
  return { dx: p.x, dy: p.y };
};

/** An effect's distances are page measures; the filter lives inside the object's matrix, so they are taken there. */
const effectOf = (effect: CastEffect, opacity: number, world: Matrix): SceneEffect => ({
  type: effect.type,
  rgb: colorToRgb(effect.color),
  opacity: Math.min(1, Math.max(0, effect.opacity * (effect.color.alpha ?? 1) * opacity)),
  ...localOffset(effect.type === 'shadow' ? effect.dx : 0, effect.type === 'shadow' ? effect.dy : 0, world),
  blur: effect.blur / linearScale(world),
});

/** A live rectangle (equal round corners) or a whole ellipse; anything else is just a path. */
function primitiveOf(node: Node): ScenePrimitive | null {
  if (node.type !== 'shape') return null;
  if (node.shape === 'rect') {
    const { w, h, radii, cornerType } = node.params;
    const r = radii[0];
    if (cornerType !== 'round' || !radii.every((v) => v === r) || r > Math.min(w, h) / 2) return null;
    return { kind: 'rect', w, h, radius: r };
  }
  if (node.shape === 'ellipse') {
    const { w, h, startAngle, endAngle } = node.params;
    return endAngle - startAngle === 360 ? { kind: 'ellipse', w, h } : null;
  }
  return null;
}

/** Style keys a live `<text>` can hold. The rest only count when they are at their neutral value. */
const LIVE_STYLE_KEYS = new Set(['fontFamily', 'fontStyle', 'size', 'leading', 'tracking', 'underline', 'strikethrough', 'language']);
const NEUTRAL_STYLE_VALUES: Record<string, unknown> = { kerning: 'auto', hScale: 100, vScale: 100, baselineShift: 0, charRotation: 0, caps: false, smallCaps: false, superscript: false, subscript: false };
const LIVE_FONT_STYLES = new Set(['Regular', 'Bold', 'Italic', 'Bold Italic']);

export function isLiveTextStyle(style: TextStyle): boolean {
  if (!LIVE_FONT_STYLES.has(style.fontStyle)) return false;
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || LIVE_STYLE_KEYS.has(key)) continue;
    if (key in NEUTRAL_STYLE_VALUES && value === NEUTRAL_STYLE_VALUES[key]) continue;
    return false;
  }
  return true;
}

/** Plain point text: what a live `<text>` can hold (one shown fill, left/centre/right paragraphs, simple styles). */
export function isPlainPointText(node: TextNode): boolean {
  const only = node.appearance.items.length === 1 ? node.appearance.items[0] : undefined;
  if (node.kind !== 'point' || !only || only.kind !== 'fill' || only.modifiers.length > 0 || only.visible === false) return false;
  const plainParagraphs = (node.paragraphs ?? []).every((p) => !p || Object.entries(p).every(([k, v]) => v === undefined || (k === 'align' && (v === 'left' || v === 'center' || v === 'right')) || (k === 'hyphenate' && v === false) || ((k === 'indentLeft' || k === 'indentRight' || k === 'indentFirst' || k === 'spaceBefore' || k === 'spaceAfter') && v === 0)));
  // A live <text> hangs every line from one x, so it cannot hold lines with different alignments.
  const lineCount = node.story.map((r) => r.text).join('').split('\n').length;
  const oneAlignment = new Set(Array.from({ length: lineCount }, (_, i) => node.paragraphs?.[i]?.align ?? 'left')).size === 1;
  return plainParagraphs && oneAlignment && node.story.every((r) => isLiveTextStyle(r.style));
}

/** The text as `<text>` lines when it is plain point text; null when only outlines can draw it faithfully. */
function liveTextOp(node: TextNode, ctx: Context): SceneOp | null {
  const only = node.appearance.items[0];
  if (!isPlainPointText(node) || !only || only.kind !== 'fill' || only.opacity <= 0) return null;
  const paint = paintOf(only.paint, ctx.resources);
  if (!paint) return null;
  const aligns = (node.paragraphs ?? []).map((p) => p?.align ?? 'left');
  const layout = textGeometry(node).layout;
  const lines: SceneTextLine[] = [{ y: 0, anchor: 'start', spans: [] }];
  for (const run of node.story) {
    run.text.split('\n').forEach((piece, i) => {
      if (i > 0) lines.push({ y: 0, anchor: 'start', spans: [] });
      if (piece.length > 0) (lines[lines.length - 1] as SceneTextLine).spans.push({ text: piece, style: run.style });
    });
  }
  if (!layout || layout.lines.length !== lines.length) return null;
  lines.forEach((line, i) => {
    line.y = (layout.lines[i] as { y: number }).y;
    const align = aligns[i] ?? 'left';
    line.anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
  });
  return { kind: 'text', lines, paint, opacity: only.opacity };
}

function geometryOps(node: Node, ctx: Context): SceneOp[] {
  if (ctx.liveText && node.type === 'text') {
    const live = liveTextOp(node, ctx);
    if (live) return [live];
  }
  const evaluated: Evaluated | null = evaluateNode(node);
  const shape: NodeGeometry | null = evaluated ? evaluated.paintShape : renderGeometry(node);
  if (!shape) return [];
  const basePath = pathOfSubPaths(shape.subpaths, shape.fillRule);
  const primitive = evaluated ? null : primitiveOf(node);
  if (primitive) basePath.primitive = primitive;
  const wholeOutline = evaluated?.strokeOutline ? pathOfSubPaths(evaluated.strokeOutline.subpaths, 'nonzero') : null;
  const shapeOf = (index: number): ItemShape => {
    const own = evaluated?.items.get(index);
    return {
      path: own ? pathOfSubPaths(own.shape.subpaths, own.shape.fillRule) : basePath,
      rule: own ? own.shape.fillRule : shape.fillRule,
      subpaths: own ? own.geometry.subpaths : shape.subpaths,
      outline: own?.strokeOutline ? pathOfSubPaths(own.strokeOutline.subpaths, 'nonzero') : wholeOutline,
      effects: own?.effects ?? [],
    };
  };

  const ops: SceneOp[] = [];
  // Effects of the object as a whole come first, cast by every fill and stroke together.
  const casts = evaluated?.effects.filter(isCast) ?? [];
  if (evaluated && casts.length > 0) {
    for (const effect of casts) {
      const silhouette: SceneOp[] = [];
      node.appearance.items.forEach((item, index) => {
        if (item.kind !== 'modifier') silhouette.push(...silhouetteOps(item, shapeOf(index), effect.spread, ctx));
      });
      ops.push(group(IDENTITY, 1, 'normal', silhouette, null, effectOf(effect, 1, ctx.world)));
    }
  }

  node.appearance.items.forEach((item, index) => {
    if (item.kind === 'modifier' || item.opacity <= 0 || item.visible === false || item.castOnly) return;
    const sh = shapeOf(index);
    const own: SceneOp[] = [];
    for (const effect of sh.effects.filter(isCast)) own.push(group(IDENTITY, 1, 'normal', silhouetteOps(item, sh, effect.spread, ctx), null, effectOf(effect, item.opacity, ctx.world)));
    const paint = paintOf(item.paint, ctx.resources);
    if (paint) {
      if (item.kind === 'fill') own.push({ kind: 'fill', path: sh.path, paint, opacity: item.opacity });
      else own.push(...strokeOps(item, paint, sh, ctx));
    }
    ops.push(...blurGroup(blurOf(sh.effects) / linearScale(ctx.world), own));
  });
  return blurGroup(blurOf(evaluated?.effects ?? []) / linearScale(ctx.world), ops);
}

function nodeOps(node: Node, cull: Rect, parent: Context): SceneOp | null {
  if (!node.visible) return null;
  const inverse = invert(node.transform);
  const localCull = inverse ? transformRect(inverse, cull) : cull;
  const ctx: Context = { ...parent, world: multiply(parent.world, node.transform) };
  let children: SceneOp[];
  let clip: { path: ScenePath; matrix: Matrix } | null = null;
  switch (node.type) {
    case 'group':
      if (isGroupShape(node)) children = geometryOps(node, ctx);
      else {
        // The group's own fill and stroke: behind the content or over it, on the silhouette of everything inside.
        const own = groupPaint(node);
        children = [...(own?.below ? geometryOps(own.below, ctx) : []), ...childOps(node.children, localCull, ctx), ...(own?.above ? geometryOps(own.above, ctx) : [])];
      }
      break;
    case 'clipGroup': {
      const [mask, ...rest] = node.children;
      const geometry = mask ? clipGeometry(mask) : null;
      if (!mask || !geometry) return null;
      const clipPath = { path: pathOfSubPaths(geometry.subpaths, geometry.fillRule), matrix: mask.transform };
      // The clipping path can be given a fill (behind the content) and a stroke (over it), as the canvas draws them.
      const plain = mask.appearance.items.every((i) => i.kind === 'fill' || i.kind === 'stroke');
      const maskOps = (kinds: readonly string[]): SceneOp[] => {
        const items = mask.appearance.items.filter((i) => kinds.includes(i.kind));
        const ops = items.length > 0 ? geometryOps({ ...mask, appearance: { items } }, { ...ctx, world: multiply(ctx.world, mask.transform) }) : [];
        return ops.length > 0 ? [group(mask.transform, 1, 'normal', ops)] : [];
      };
      // The group's own appearance (fill, stroke, glow...) goes on the silhouette of the clipped result.
      const own = groupPaint(node);
      const behind = [...(own?.below ? geometryOps(own.below, ctx) : []), ...maskOps(plain ? ['fill'] : [])];
      const over = [...maskOps(plain ? ['stroke'] : ['fill', 'stroke', 'modifier']), ...(own?.above ? geometryOps(own.above, ctx) : [])];
      if (behind.length === 0 && over.length === 0) {
        clip = clipPath;
        children = childOps(rest, localCull, ctx);
      } else {
        children = [...behind, group(IDENTITY, 1, 'normal', childOps(rest, localCull, ctx), clipPath), ...over];
      }
      break;
    }
    case 'image':
      children = [{ kind: 'image', hash: node.resourceId, width: node.width, height: node.height }];
      break;
    default:
      children = geometryOps(node, ctx);
  }
  if (children.length === 0) return null;
  const op = group(node.transform, node.opacity, node.blendMode, children, clip);
  if (op.kind === 'group' && (node.type === 'clipGroup' || (node.type === 'group' && !isGroupShape(node)))) op.structural = true;
  return op;
}

function childOps(children: readonly LayerChild[], cull: Rect, ctx: Context): SceneOp[] {
  const out: SceneOp[] = [];
  for (const child of children) {
    if (isLayer(child)) {
      if (child.visible) out.push(...childOps(child.children, cull, ctx));
      continue;
    }
    if (!child.visible) continue;
    const bounds = boundsInParent(child);
    if (!bounds || !intersects(bounds, cull)) continue;
    const op = nodeOps(child, cull, ctx);
    if (op) out.push(op);
  }
  return out;
}

export interface SceneOptions {
  resources: Resources;
  /** False keeps every stroke inside its object's matrix, at the closest even weight (saving an SVG document). */
  bakeStrokes?: boolean;
  /** What to draw, in Space coordinates (an artboard, with its bleed if asked). */
  region: Rect;
  background?: 'transparent' | RGB;
  /** Point text as live text lines instead of glyph outlines (the SVG mode's way of saving). */
  liveText?: boolean;
}

/** Drawing of one rectangle of a Space: the region's top-left corner becomes (0, 0). */
export function buildScene(space: Space, options: SceneOptions): Scene {
  const { region } = options;
  const ctx: Context = { resources: options.resources, liveText: options.liveText === true, world: IDENTITY, bakeStrokes: options.bakeStrokes !== false };
  const layers: readonly Layer[] = space.layers;
  const ops: SceneOp[] = [];
  for (const layer of layers) {
    if (layer.visible) ops.push(...childOps(layer.children, region, ctx));
  }
  const shift = translation(-region.minX, -region.minY);
  return {
    width: region.maxX - region.minX,
    height: region.maxY - region.minY,
    background: options.background ?? 'transparent',
    ops: isIdentity(shift) ? ops : [group(shift, 1, 'normal', ops)],
  };
}
