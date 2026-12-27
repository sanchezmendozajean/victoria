import { shapeOperation, type BooleanShape } from '../geometry/booleans';
import { geometryBounds, nodeGeometry, setRenderOverride, type NodeGeometry } from '../geometry/geometry';
import { applyToPoint, multiply } from '../model/matrix';
import { fontEpoch } from '../text/font';
import type { Matrix, ModifierInstance, Node } from '../model/types';
import { getModifier } from './registry';
import type { AppearanceEffect, Geometry, ModifierContext, Params } from './types';
import { mapGeometry } from './util';

// Evaluation of an object's modifier stack (specs/05): structural modifiers run first, in order, on the base
// contours (for a group with a live pathfinder, on the combined children); appearance modifiers describe effects.
// Cached per node: nodes are immutable, so a change of the node or of the stack makes a new key.

/** What one fill or stroke is painted with when it has modifiers of its own. */
export interface ItemEvaluated {
  geometry: Geometry;
  /** The geometry as a shape (one shared instance, so caches can key on it). */
  shape: NodeGeometry;
  /** Outline Stroke on this item: the stroke is painted as a fill of this contour. */
  strokeOutline: Geometry | null;
  /** Shadows and glows of this item alone. */
  effects: AppearanceEffect[];
}

export interface Evaluated {
  /** The contours of the object as a whole (its own modifiers applied). */
  geometry: Geometry;
  /** Same, as a shape: what the items without modifiers of their own are painted with. */
  paintShape: NodeGeometry;
  /** Everything the object covers (object and items together): what is picked and measured. */
  shape: NodeGeometry;
  /** Set by Outline Stroke on the whole object: strokes are painted as fills of this contour. */
  strokeOutline: Geometry | null;
  /** Shadows and glows of the object as a whole (fills and strokes together). */
  effects: AppearanceEffect[];
  /** Fills and strokes that have modifiers of their own, by position in the appearance list. */
  items: Map<number, ItemEvaluated>;
  /** True for a group drawn as one shape (live pathfinder) instead of through its children. */
  groupAsShape: boolean;
}

let cache = new WeakMap<Node, Evaluated | null>();
let groupPaintCache = new WeakMap<Node, GroupPaint | null>();
let cacheEpoch = -1;

/** Text outlines depend on the loaded fonts: results computed with placeholder box glyphs must not outlive them. */
function syncFontEpoch(): void {
  const epoch = fontEpoch();
  if (epoch === cacheEpoch) return;
  cacheEpoch = epoch;
  cache = new WeakMap();
  groupPaintCache = new WeakMap();
}

/** The enabled modifiers of the object itself (the ones of its fills and strokes are listed by the items). */
export function objectModifiers(node: Node): ModifierInstance[] {
  const out: ModifierInstance[] = [];
  for (const item of node.appearance.items) if (item.kind === 'modifier' && item.mod.enabled) out.push(item.mod);
  return out;
}

const paramsOf = (mod: ModifierInstance): Params => {
  const def = getModifier(mod.modifierId);
  const out: Params = { ...(def?.defaults ?? {}) };
  for (const [k, v] of Object.entries(mod.params)) if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') out[k] = v;
  return out;
};

/** Contours of the leaves under a group, in the group's own coordinates. */
function leafShapes(node: Node, matrix: Matrix, out: BooleanShape[]): void {
  if (node.type === 'group' || node.type === 'clipGroup') {
    for (const child of node.children) leafShapes(child, multiply(matrix, child.transform), out);
    return;
  }
  const g = nodeGeometry(node);
  if (!g || g.subpaths.length === 0) return;
  const mapped = mapGeometry({ subpaths: g.subpaths, fillRule: g.fillRule }, (p) => applyToPoint(matrix, p));
  out.push({ subpaths: mapped.subpaths.map((s) => ({ closed: true, anchors: s.anchors })), fillRule: g.fillRule });
}

type StrokeContext = ModifierContext['stroke'];
const strokeContext = (stroke: { width: number; cap: 'butt' | 'round' | 'square'; join: 'miter' | 'round' | 'bevel'; miterLimit: number }): StrokeContext => ({ width: stroke.width, cap: stroke.cap, join: stroke.join, miterLimit: stroke.miterLimit });

function firstStroke(node: Node): StrokeContext {
  for (const item of node.appearance.items) if (item.kind === 'stroke' && item.visible !== false && item.paint.type !== 'none' && item.opacity > 0) return strokeContext(item.stroke);
  return null;
}

/** The enabled, known modifiers of a list. */
const enabled = (list: readonly ModifierInstance[]): ModifierInstance[] => list.filter((m) => m.enabled && getModifier(m.modifierId));

/** The enabled modifiers of one fill or stroke. */
export const itemModifiers = (item: { kind: string; modifiers?: ModifierInstance[] }): ModifierInstance[] => (item.kind === 'modifier' ? [] : enabled(item.modifiers ?? []));

interface Run {
  geometry: Geometry;
  strokeOutline: Geometry | null;
  effects: AppearanceEffect[];
}

/** Runs a list of modifiers over a geometry, in order (live pathfinders were already consumed by the caller). */
function run(start: Geometry, mods: readonly ModifierInstance[], stroke: StrokeContext, transform: Matrix): Run {
  let geometry = start;
  let strokeOutline: Geometry | null = null;
  const effects: AppearanceEffect[] = [];
  for (const mod of mods) {
    const def = getModifier(mod.modifierId);
    if (!def || def.groupOp) continue;
    const out = def.apply(geometry, paramsOf(mod), { bounds: geometryBounds(geometry as NodeGeometry), stroke, transform });
    if (out.geometry) geometry = out.geometry;
    if (out.strokeOutline) strokeOutline = out.strokeOutline;
    if (out.effect) effects.push(out.effect);
  }
  return { geometry, strokeOutline, effects };
}

const asShape = (g: Geometry): NodeGeometry => ({ subpaths: g.subpaths, fillRule: g.fillRule });

/** The evaluated geometry and effects of an object, or null when it has no enabled modifier (use the base). */
export function evaluateNode(node: Node): Evaluated | null {
  syncFontEpoch();
  if (cache.has(node)) return cache.get(node) ?? null;
  const result = compute(node);
  cache.set(node, result);
  return result;
}

function compute(node: Node): Evaluated | null {
  const mods = enabled(objectModifiers(node));
  const itemIndexes: number[] = [];
  node.appearance.items.forEach((item, i) => {
    if (itemModifiers(item).length > 0) itemIndexes.push(i);
  });
  if (mods.length === 0 && itemIndexes.length === 0) return null;

  let base: Geometry | null = null;
  let groupAsShape = false;
  const isGroup = node.type === 'group' || node.type === 'clipGroup';
  const liveOp = isGroup ? mods.map((m) => getModifier(m.modifierId)?.groupOp).find((op) => op !== undefined) : undefined;
  if (isGroup && liveOp) {
    const shapes: BooleanShape[] = [];
    leafShapes(node, [1, 0, 0, 1, 0, 0], shapes);
    try {
      const pieces = shapes.length > 0 ? shapeOperation(liveOp, shapes) : [];
      base = { fillRule: 'evenodd', subpaths: pieces.flatMap((p) => p.subpaths) };
    } catch {
      base = { fillRule: 'nonzero', subpaths: [] };
    }
    groupAsShape = true;
  } else {
    const g = nodeGeometry(node);
    if (g) base = { fillRule: g.fillRule, subpaths: g.subpaths };
  }
  if (!base) return null;

  const whole = run(base, mods, firstStroke(node), node.transform);
  const items = new Map<number, ItemEvaluated>();
  for (const i of itemIndexes) {
    const item = node.appearance.items[i] as Extract<(typeof node.appearance.items)[number], { kind: 'fill' | 'stroke' }>;
    const stroke = item.kind === 'stroke' ? strokeContext(item.stroke) : firstStroke(node);
    // The modifiers of an item run first; those of the whole object then act on the result.
    const own = run(base, itemModifiers(item), stroke, node.transform);
    const final = run(own.geometry, mods, stroke, node.transform);
    items.set(i, { geometry: final.geometry, shape: asShape(final.geometry), strokeOutline: own.strokeOutline ?? final.strokeOutline, effects: own.effects });
  }
  const subpaths = [...whole.geometry.subpaths, ...[...items.values()].flatMap((it) => it.geometry.subpaths)];
  return {
    geometry: whole.geometry,
    paintShape: asShape(whole.geometry),
    shape: items.size === 0 ? asShape(whole.geometry) : { subpaths, fillRule: 'nonzero' },
    strokeOutline: whole.strokeOutline,
    effects: whole.effects,
    items,
    groupAsShape,
  };
}

/** Contours of the visible leaves under a group (a clip group counts only its mask), in the group's coordinates. */
function visibleLeafShapes(node: Node, matrix: Matrix, out: BooleanShape[]): void {
  if (node.type === 'group' || node.type === 'clipGroup') {
    const members = node.type === 'clipGroup' ? node.children.slice(0, 1) : node.children;
    for (const child of members) if (child.visible) visibleLeafShapes(child, multiply(matrix, child.transform), out);
    return;
  }
  leafShapes(node, matrix, out);
}

/** Modifiers that cast something behind the object (the others change its shape or blur it). */
const CAST_MODIFIERS = new Set(['drop-shadow', 'outer-glow']);

export interface GroupPaint {
  /** Fills and strokes painted behind the group's content, as an object to paint. */
  below: Node | null;
  /** Fills and strokes painted over the group's content. */
  above: Node | null;
}

/**
 * The fill and stroke of a group (Illustrator style): painted on the united silhouette of everything inside,
 * the ones listed below "Contenido" behind the content and the rest over it. Each side is a synthetic object
 * (identity transform) in the group's own coordinates; null when the group has nothing to paint.
 */
export function groupPaint(node: Node): GroupPaint | null {
  if (node.type !== 'group' && node.type !== 'clipGroup') return null;
  syncFontEpoch();
  if (groupPaintCache.has(node)) return groupPaintCache.get(node) ?? null;
  const result = computeGroupPaint(node);
  groupPaintCache.set(node, result);
  return result;
}

function computeGroupPaint(node: Node & { type: 'group' | 'clipGroup' }): GroupPaint | null {
  const items = node.appearance.items;
  if (items.length === 0) return null;
  if (evaluateNode(node)?.groupAsShape === true) return null;
  const shapes: BooleanShape[] = [];
  visibleLeafShapes(node, [1, 0, 0, 1, 0, 0], shapes);
  if (shapes.length === 0) return null;
  let subpaths: NodeGeometry['subpaths'];
  const fillRule: NodeGeometry['fillRule'] = 'evenodd';
  try {
    subpaths = shapeOperation('unite', shapes).flatMap((p) => p.subpaths);
  } catch {
    return null;
  }
  if (subpaths.length === 0) return null;
  const split = Math.max(0, Math.min(items.length, node.appearance.contentIndex ?? items.length));
  /** The silhouette of the content, never painted: something for effects to cast from. */
  const content: (typeof items)[number] = { kind: 'fill', paint: { type: 'solid', color: { model: 'rgb', values: [0, 0, 0] } }, opacity: 1, modifiers: [], castOnly: true };
  const side = (kind: 'below' | 'above', part: typeof items): Node | null => {
    if (part.length === 0) return null;
    const painted = part.some((i) => i.kind !== 'modifier');
    const base = { ...node, id: `${node.id}:${kind}`, transform: [1, 0, 0, 1, 0, 0] as Matrix, opacity: 1, blendMode: 'normal' as const, trace: undefined, appearance: { items: painted ? part : [...part, content] } };
    const children = subpaths.map((s, i) => ({ ...base, id: `${base.id}:${i}`, type: 'path' as const, closed: true, anchors: s.anchors }));
    return { ...base, type: 'compound', children, fillRule } as unknown as Node;
  };
  // Shadows and glows of the group belong to all of it, wherever they are listed: cast once, under everything,
  // by the content together with every fill and stroke (those over the content only lend their silhouette here).
  const isCast = (i: (typeof items)[number]) => i.kind === 'modifier' && CAST_MODIFIERS.has(i.mod.modifierId);
  const casts = items.filter(isCast);
  let behind = items.slice(0, split).filter((i) => !isCast(i));
  const over = items.slice(split).filter((i) => !isCast(i));
  if (casts.length > 0) {
    const silhouettes = over.map((i) => (i.kind === 'modifier' ? i : { ...i, castOnly: true }));
    behind = [content, ...behind, ...silhouettes, ...casts];
  }
  const below = side('below', behind);
  const above = side('above', over);
  return below || above ? { below, above } : null;
}

/** Geometry to paint and hit-test: the evaluated one when the object has modifiers, else the base contours. */
export const evaluatedGeometry = (node: Node): NodeGeometry | null => evaluateNode(node)?.shape ?? nodeGeometry(node);

/** Room an object's shadows and glows need around its geometry. */
function effectMargin(node: Node): number {
  let m = 0;
  const e = evaluateNode(node);
  const all = [...(e?.effects ?? []), ...[...(e?.items.values() ?? [])].flatMap((it) => it.effects)];
  for (const fx of all) m = Math.max(m, fx.type === 'shadow' ? Math.hypot(fx.dx, fx.dy) + fx.blur * 2 + fx.spread : fx.blur * 2 + (fx.type === 'glow' ? fx.spread : 0));
  return m;
}

setRenderOverride({
  geometry: (node) => evaluateNode(node)?.shape ?? null,
  groupAsShape: (node) => evaluateNode(node)?.groupAsShape === true,
  margin: effectMargin,
});
