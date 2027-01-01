import { invert, multiply, rotation } from '../model/matrix';
import { childrenOf, isLayer } from '../model/queries';
import type { Anchor, Layer, LayerChild, Matrix, Node, PathNode, Space, Vec2 } from '../model/types';
import { applyToPoint } from '../model/matrix';
import { boundsInParent, geometricBoundsInParent, geometryBounds, nodeGeometry } from './geometry';
import { subPathBounds } from './path';
import { shapeSubPaths } from './shapes';
import { transformRect, unionRect, type Rect } from './rect';

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** Where a node sits in the Space: everything needed to go between its local space and the Space's. */
export interface NodeFrame {
  node: Node;
  /** Local → Space (all ancestor groups and the node's own transform). */
  world: Matrix;
  /** Space ← the node's parent (ancestor groups only). */
  parentWorld: Matrix;
  /** Containing groups, outermost first. */
  ancestors: Node[];
  layer: Layer;
}

function search(children: readonly LayerChild[], id: string, parentWorld: Matrix, ancestors: Node[], layer: Layer): NodeFrame | null {
  for (const child of children) {
    if (isLayer(child)) {
      const found = search(child.children, id, parentWorld, ancestors, child);
      if (found) return found;
      continue;
    }
    const world = multiply(parentWorld, child.transform);
    if (child.id === id) return { node: child, world, parentWorld, ancestors, layer };
    if (child.type === 'group' || child.type === 'clipGroup') {
      const found = search(child.children, id, world, [...ancestors, child], layer);
      if (found) return found;
    }
  }
  return null;
}

/** Like `locateNode`: after a few searches, a frozen Space answers from a frame index built once per version. */
const INDEX_AFTER = 8;
const frameIndexes = new WeakMap<Space, { lookups: number; index: Map<string, NodeFrame> | null }>();

function frameIndexFor(space: Space): Map<string, NodeFrame> | null {
  if (!Object.isFrozen(space)) return null;
  let entry = frameIndexes.get(space);
  if (!entry) {
    entry = { lookups: 0, index: null };
    frameIndexes.set(space, entry);
  }
  if (!entry.index && ++entry.lookups > INDEX_AFTER) entry.index = framesOf(space, null);
  return entry.index;
}

/** Position of any node (also inside groups and sublayers) in its Space. */
export function frameOf(space: Space, id: string): NodeFrame | null {
  const index = frameIndexFor(space);
  if (index) return index.get(id) ?? null;
  for (const layer of space.layers) {
    const found = search(layer.children, id, IDENTITY, [], layer);
    if (found) return found;
  }
  return null;
}

function searchMany(children: readonly LayerChild[], wanted: ReadonlySet<string> | null, parentWorld: Matrix, ancestors: Node[], layer: Layer, out: Map<string, NodeFrame>): void {
  for (const child of children) {
    if (isLayer(child)) {
      searchMany(child.children, wanted, parentWorld, ancestors, child, out);
      continue;
    }
    const world = multiply(parentWorld, child.transform);
    if (!wanted || wanted.has(child.id)) out.set(child.id, { node: child, world, parentWorld, ancestors, layer });
    if (child.type === 'group' || child.type === 'clipGroup') searchMany(child.children, wanted, world, [...ancestors, child], layer, out);
  }
}

/** The frames of several nodes from one walk of the Space (`frameOf` per id is quadratic with big selections). */
export function framesOf(space: Space, ids: Iterable<string> | null): Map<string, NodeFrame> {
  const out = new Map<string, NodeFrame>();
  const wanted = ids ? new Set(ids) : null;
  if (wanted && wanted.size === 0) return out;
  for (const layer of space.layers) searchMany(layer.children, wanted, IDENTITY, [], layer, out);
  return out;
}

/**
 * For each of `ids` that sits inside a transformed group, the matrix of its parent (Space ← parent). Nodes whose
 * parents are all untransformed are left out, so callers can skip the conversion for them. One walk of the Space.
 */
export function parentMatricesOf(space: Space, ids: Iterable<string>): Map<string, Matrix> {
  const wanted = new Set(ids);
  const out = new Map<string, Matrix>();
  const isIdentity = (m: Matrix) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
  let pending = wanted.size;
  const walk = (children: readonly LayerChild[], parent: Matrix | null): void => {
    for (const child of children) {
      // Once all are found the rest is left alone: in a command this walks a draft, and reading it is not free.
      if (pending === 0) return;
      if (isLayer(child)) {
        walk(child.children, parent);
        continue;
      }
      if (wanted.has(child.id)) {
        pending--;
        if (parent) out.set(child.id, parent);
      }
      if (child.type === 'group' || child.type === 'clipGroup') {
        const own = isIdentity(child.transform) ? parent : parent ? multiply(parent, child.transform) : child.transform;
        walk(child.children, own);
      }
    }
  };
  if (wanted.size > 0) for (const layer of space.layers) walk(layer.children, null);
  return out;
}

/** `matrix` (in Space coordinates) expressed in the space of a parent whose Space ← parent matrix is `parent`. */
export function inParentSpace(matrix: Matrix, parent: Matrix | undefined): Matrix {
  const inverse = parent ? invert(parent) : null;
  return parent && inverse ? multiply(inverse, multiply(matrix, parent)) : matrix;
}

const virtualPaths = new WeakMap<Node, PathNode | null>();

/** The contour of a live shape as a path (same id, so selected anchors keep pointing at it after conversion). */
function virtualPath(shape: Node): PathNode | null {
  if (shape.type !== 'shape') return null;
  if (virtualPaths.has(shape)) return virtualPaths.get(shape) ?? null;
  const [contour] = shapeSubPaths(shape);
  const { shape: _kind, params: _params, type: _type, ...base } = shape;
  void _kind;
  void _params;
  void _type;
  const path = contour ? ({ ...base, type: 'path', closed: contour.closed, anchors: contour.anchors } as PathNode) : null;
  virtualPaths.set(shape, path);
  return path;
}

/** A path anywhere in the Space: standalone, or a sub-path of a compound path (whose transform it shares). */
export interface PathFrame {
  /** For a live shape this is a virtual path with the same id (its contour), editable only after conversion. */
  path: PathNode;
  /** True for live shapes (rectangle, ellipse…): editing their nodes converts them to a path first. */
  live: boolean;
  /** The object the path belongs to (the path itself, or its compound parent). */
  owner: Node;
  world: Matrix;
  layer: Layer;
}

export function pathFrameOf(space: Space, id: string): PathFrame | null {
  const direct = frameOf(space, id);
  if (direct?.node.type === 'path') return { path: direct.node, live: false, owner: direct.node, world: direct.world, layer: direct.layer };
  if (direct?.node.type === 'shape') {
    const path = virtualPath(direct.node);
    return path ? { path, live: true, owner: direct.node, world: direct.world, layer: direct.layer } : null;
  }
  for (const layer of space.layers) {
    const found = searchCompound(layer.children, id, IDENTITY, layer);
    if (found) return found;
  }
  return null;
}

function searchCompound(children: readonly LayerChild[], id: string, parentWorld: Matrix, layer: Layer): PathFrame | null {
  for (const child of children) {
    if (isLayer(child)) {
      const found = searchCompound(child.children, id, parentWorld, child);
      if (found) return found;
      continue;
    }
    const world = multiply(parentWorld, child.transform);
    if (child.type === 'compound') {
      const path = child.children.find((p) => p.id === id);
      if (path) return { path, live: false, owner: child, world, layer };
    } else if ((child.type === 'group' && !child.warpedText) || child.type === 'clipGroup') {
      const found = searchCompound(child.children, id, world, layer);
      if (found) return found;
    }
  }
  return null;
}

/** Path objects (and compound sub-paths) of the given objects, with the frame of their owner. */
export function pathsOfNodes(space: Space, ids: readonly string[]): PathFrame[] {
  const out: PathFrame[] = [];
  const frames = framesOf(space, ids);
  for (const id of ids) {
    const frame = frames.get(id);
    if (!frame) continue;
    collectPaths(frame.node, frame.world, frame.layer, out);
  }
  return out;
}

function collectPaths(node: Node, world: Matrix, layer: Layer, out: PathFrame[]): void {
  if (node.type === 'path') out.push({ path: node, live: false, owner: node, world, layer });
  else if (node.type === 'shape') {
    const path = virtualPath(node);
    if (path) out.push({ path, live: true, owner: node, world, layer });
  } else if (node.type === 'compound') for (const path of node.children) out.push({ path, live: false, owner: node, world, layer });
  else if (node.type === 'group' && node.warpedText) return; // distorted text is edited as text, never by its anchors
  else if (node.type === 'group' || node.type === 'clipGroup') {
    // The generated steps of a live blend are not editable: only its key objects are.
    const blend = node.type === 'group' ? node.blend : undefined;
    for (const child of node.children) if (!blend || blend.keys.includes(child.id)) collectPaths(child, multiply(world, child.transform), layer, out);
  }
}

/** World position of an anchor (or of one of its handles). */
export const anchorToWorld = (world: Matrix, p: Vec2): Vec2 => applyToPoint(world, p);

export function worldToLocal(world: Matrix, p: Vec2): Vec2 {
  const inv = invert(world);
  return inv ? applyToPoint(inv, p) : p;
}

export interface BoundsOptions {
  /** Include strokes ("preview bounds"). Default false, like Illustrator. */
  stroke?: boolean;
  /** Text counts by the ink of its letters, not by its line box (the box a distortion should wrap). */
  ink?: boolean;
}

/** Geometric bounds in the parent, with text measured by its glyph ink. */
function inkBoundsInParent(node: Node): Rect | null {
  if (node.type === 'text' && !(node.kind === 'area' && node.frame)) {
    const geometry = nodeGeometry(node);
    const ink = geometry && geometry.subpaths.length > 0 ? geometryBounds(geometry) : null;
    return ink ? transformRect(node.transform, ink) : geometricBoundsInParent(node);
  }
  const inner = node.type === 'group' && !node.warpedText ? childrenOf(node) : null;
  if (!inner) return geometricBoundsInParent(node);
  let rect: Rect | null = null;
  for (const child of inner) {
    const box = inkBoundsInParent(child);
    if (box) rect = unionRect(rect, transformRect(node.transform, box));
  }
  return rect ?? geometricBoundsInParent(node);
}

const boundsFn = (options: BoundsOptions) => (options.stroke ? boundsInParent : options.ink ? inkBoundsInParent : geometricBoundsInParent);

/** Bounds in Space coordinates of one node. */
export function nodeWorldBounds(space: Space, id: string, options: BoundsOptions = {}): Rect | null {
  const frame = frameOf(space, id);
  if (!frame) return null;
  const local = boundsFn(options)(frame.node);
  return local ? transformRect(frame.parentWorld, local) : null;
}

/** Union of the bounds of several nodes, in Space coordinates (the selection's bounding box). */
export function selectionBounds(space: Space, ids: readonly string[], options: BoundsOptions = {}): Rect | null {
  let rect: Rect | null = null;
  const frames = framesOf(space, ids);
  for (const id of ids) {
    const frame = frames.get(id);
    if (!frame) continue;
    const local = boundsFn(options)(frame.node);
    if (local) rect = unionRect(rect, transformRect(frame.parentWorld, local));
  }
  return rect;
}

export const rectCenter = (r: Rect): Vec2 => ({ x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 });

/** The position of one anchor in Space coordinates. */
export const worldAnchor = (frame: PathFrame, anchor: Anchor): Vec2 => applyToPoint(frame.world, anchor.p);

/**
 * Bounds of the objects measured along axes turned by `theta` radians: the rectangle is returned in
 * the rotated space (a point `p` of the Space is `rotate(-theta)·p` there). With `theta` = the rotation of a
 * single rotated object this is the box Illustrator draws around it, which turns together with the object.
 */
export function orientedBounds(space: Space, ids: readonly string[], theta: number): Rect | null {
  const q = rotation(-theta);
  let rect: Rect | null = null;
  const visit = (node: Node, world: Matrix): void => {
    if (node.type === 'group' || node.type === 'clipGroup') {
      const members = node.type === 'clipGroup' ? node.children.slice(0, 1) : node.children;
      for (const child of members) visit(child, multiply(world, child.transform));
      return;
    }
    const geometry = nodeGeometry(node);
    if (!geometry) return;
    const m = multiply(q, world);
    // Without rotation or skew (quarter turns included) the box of the contour maps straight to the box of the result.
    if ((m[1] === 0 && m[2] === 0) || (m[0] === 0 && m[3] === 0)) {
      const local = geometryBounds(geometry);
      if (local) rect = unionRect(rect, transformRect(m, local));
      return;
    }
    for (const sub of geometry.subpaths) {
      const anchors = sub.anchors.map((a) => ({ ...a, p: applyToPoint(m, a.p), in: a.in && applyToPoint(m, a.in), out: a.out && applyToPoint(m, a.out) }));
      rect = unionRect(rect, subPathBounds({ anchors, closed: sub.closed }));
    }
  };
  for (const id of ids) {
    const frame = frameOf(space, id);
    if (frame) visit(frame.node, frame.world);
  }
  return rect;
}

/** Rotation of an object's X axis in the Space (radians): the angle its bounding box turns by. */
export function worldRotationOf(space: Space, id: string): number {
  const frame = frameOf(space, id);
  return frame ? Math.atan2(frame.world[1], frame.world[0]) : 0;
}
