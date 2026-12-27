import type { Draft } from 'immer';
import { applyToPoint, IDENTITY as IDENTITY_MATRIX, invert, multiply } from '../model/matrix';
import { isLayer, locateLayer, locateNode, locateNodes, walkNodes } from '../model/queries';
import { frameOf, inParentSpace, parentMatricesOf, pathFrameOf } from '../geometry/world';
import { shapeSubPaths } from '../geometry/shapes';
import { deepClone } from '../model/deepClone';
import type { Anchor, Appearance, BaseNode, ClipGroupNode, CompoundNode, TextNode, Document, GroupNode, LayerChild, Matrix, Node, PathNode, ShapeNode, Space } from '../model/types';
import { combineCommands, type Command } from './command';
import { scaleStrokeWidths } from './appearance';

type DraftSpace = Draft<Space>;
type DraftNode = Draft<Node>;
type DraftChild = Draft<LayerChild>;

/** A layer or sublayer of the Space, wherever it sits in the tree. */
const findLayer = (d: Draft<Document>, spaceId: string, layerId: string) => {
  const space = findSpace(d, spaceId);
  return space ? locateLayer(space, layerId)?.layer : undefined;
};

const findSpace = (d: Draft<Document>, id: string): DraftSpace | undefined => d.spaces.find((s) => s.id === id);

/** Detaches nodes (topmost only) and returns them in their original z-order. */
function detach(space: DraftSpace, ids: readonly string[]): DraftNode[] {
  const located = locateNodes(space, ids, true);
  // Each array is rebuilt once without its taken nodes (splicing one by one is quadratic).
  const byArray = new Map<LayerChild[], Set<string>>();
  for (const l of located) {
    const set = byArray.get(l.siblings) ?? new Set<string>();
    set.add(l.node.id);
    byArray.set(l.siblings, set);
  }
  const ordered = located.map((l) => l.node as DraftNode);
  for (const [siblings, taken] of byArray) {
    const kept = siblings.filter((n) => !taken.has(n.id));
    siblings.splice(0, siblings.length, ...kept);
  }
  return ordered;
}

/** `mergeKey` (verbatim) lets the first step of a drawing gesture merge with the edits that follow it. */
export const addNode = (spaceId: string, layerId: string, node: Node, index?: number, mergeKey?: string): Command => ({
  label: 'node.add',
  spaceId,
  ...(mergeKey ? { mergeKey } : {}),
  apply: (d) => {
    const layer = findLayer(d, spaceId, layerId);
    if (layer) layer.children.splice(index ?? layer.children.length, 0, node);
  },
});

export const removeNodes = (spaceId: string, ids: readonly string[]): Command => ({
  label: 'node.remove',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (space) detach(space, ids);
  },
});

/** Applies `matrix` in Space coordinates on top of each node's current transform (move, rotate, scale…). */
export const transformNodes = (spaceId: string, ids: readonly string[], matrix: Matrix, mergeKey?: string): Command => ({
  label: 'node.transform',
  spaceId,
  ...(mergeKey ? { mergeKey: `node.transform:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    const located = locateNodes(space, ids, true);
    // Inside a rotated, scaled or flipped group the move is made in the group's own space.
    const parents = parentMatricesOf(space as Space, located.map((l) => l.node.id));
    for (const found of located) {
      found.node.transform = multiply(inParentSpace(matrix, parents.get(found.node.id)), found.node.transform);
      if (found.node.type === 'text' && (found.node.kind === 'point' || found.node.kind === 'area')) bakeTextScale(found.node as Draft<TextNode>);
      else if (found.node.type === 'shape' && found.node.shape === 'rect') bakeRectScale(found.node as Draft<ShapeNode & { shape: 'rect' }>);
      else if (found.node.type === 'shape' && (found.node.shape === 'polygon' || found.node.shape === 'star')) bakeRegularShapeScale(found.node as Draft<ShapeNode>);
      else if (found.node.type === 'path' && found.node.anchors.some((a) => (a.cornerRadius ?? 0) > 0)) bakePathScale(found.node as Draft<PathNode>);
    }
  },
});

/** Splits a matrix into axis scales when it is only rotation/reflection plus scale (no skew); null otherwise or when nothing to bake. */
function scaleOfMatrix(m: Matrix): { sx: number; sy: number } | null {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  if (sx < 1e-9 || sy < 1e-9 || (Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9)) return null;
  if (Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-9 * sx * sy) return null;
  return { sx, sy };
}

const withoutScale = (m: Matrix, sx: number, sy: number): Matrix => [m[0] / sx, m[1] / sx, m[2] / sy, m[3] / sy, m[4], m[5]];

/**
 * Polygons and stars are defined by radii only, so they can take a uniform scale into their parameters (the corner
 * radius keeps its value). A non-uniform stretch cannot be expressed: the shape becomes a path whose sharp vertices
 * are stretched and whose corners keep a circular live radius.
 */
function bakeRegularShapeScale(node: Draft<ShapeNode>): void {
  const s = scaleOfMatrix(node.transform);
  if (!s) return;
  const { sx, sy } = s;
  if (Math.abs(sx - sy) <= 1e-9 * Math.max(sx, sy)) {
    node.transform = withoutScale(node.transform, sx, sy);
    if (node.shape === 'polygon') node.params.radius *= sx;
    else if (node.shape === 'star') {
      node.params.r1 *= sx;
      node.params.r2 *= sx;
    }
    return;
  }
  const radius = (node.params as { cornerRadius: number }).cornerRadius;
  const sharp = { ...node, params: { ...node.params, cornerRadius: 0 } } as ShapeNode;
  const [contour] = shapeSubPaths(sharp);
  if (!contour) return;
  const anchors = contour.anchors.map((a): Anchor => ({ ...a, p: { x: a.p.x * sx, y: a.p.y * sy }, ...(radius > 0 ? { cornerRadius: radius } : {}) }));
  const target = node as unknown as Record<string, unknown>;
  delete target.shape;
  delete target.params;
  target.type = 'path';
  target.closed = contour.closed;
  target.anchors = anchors;
  node.transform = withoutScale(node.transform, sx, sy);
}

/** A path with live corner radii takes the scale into its anchors, so the radii stay circular. */
function bakePathScale(node: Draft<PathNode>): void {
  const s = scaleOfMatrix(node.transform);
  if (!s) return;
  const { sx, sy } = s;
  const scale = (p: { x: number; y: number } | null | undefined) => {
    if (p) {
      p.x *= sx;
      p.y *= sy;
    }
  };
  for (const a of node.anchors) {
    scale(a.p);
    scale(a.in);
    scale(a.out);
  }
  node.transform = withoutScale(node.transform, sx, sy);
}

/**
 * A rectangle takes its scale into `w`/`h` and keeps the transform free of it, so a non-uniform resize does not
 * stretch its rounded corners into ellipses (the radii keep their value, as Illustrator does by default).
 * Skewed matrices are left alone: they cannot be expressed as a size.
 */
function bakeRectScale(node: Draft<ShapeNode & { shape: 'rect' }>): void {
  const s = scaleOfMatrix(node.transform);
  if (!s) return;
  const { sx, sy } = s;
  node.transform = withoutScale(node.transform, sx, sy);
  node.params.w *= sx;
  node.params.h *= sy;
}

/**
 * Point and area text keep their transform free of scale. Point text puts it into the font size and the
 * horizontal scale; area text scales its frame instead and leaves the font alone (as Illustrator does).
 */
function bakeTextScale(node: Draft<TextNode>): void {
  const m = node.transform;
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  if (sx === 0 || sy === 0 || (Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9)) return;
  node.transform = [m[0] / sx, m[1] / sx, m[2] / sy, m[3] / sy, m[4], m[5]];
  if (node.kind === 'area' && node.frame) {
    const scale = (p: { x: number; y: number } | null) => {
      if (p) {
        p.x *= sx;
        p.y *= sy;
      }
    };
    for (const a of node.frame.anchors) {
      scale(a.p);
      scale(a.in);
      scale(a.out);
    }
    return;
  }
  for (const run of node.story) {
    run.style.size *= sy;
    if (run.style.leading !== undefined) run.style.leading *= sy;
    if (run.style.baselineShift !== undefined) run.style.baselineShift *= sy;
    if (Math.abs(sx - sy) > 1e-9) run.style.hScale = ((run.style.hScale ?? 100) * sx) / sy;
  }
}

export type NodeProps = Partial<Pick<BaseNode, 'name' | 'visible' | 'locked' | 'opacity' | 'blendMode'>>;

export const setNodeProps = (spaceId: string, ids: readonly string[], props: NodeProps, mergeKey?: string): Command => ({
  label: 'node.props',
  spaceId,
  ...(mergeKey ? { mergeKey: `node.props:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const found of locateNodes(space, ids)) Object.assign(found.node, props);
  },
});

/** Type-specific edits (anchors, shape params, text…). The patch is shallow-merged into the node. */
export const patchNode = <T extends Node>(spaceId: string, id: string, patch: Partial<T>, mergeKey?: string): Command => ({
  label: 'node.patch',
  spaceId,
  ...(mergeKey ? { mergeKey: `node.patch:${id}:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, id) : null;
    if (found) Object.assign(found.node as object, patch);
  },
});

export const setNodeAppearance = (spaceId: string, id: string, appearance: Appearance): Command => ({
  label: 'node.appearance',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, id) : null;
    if (found) found.node.appearance = appearance;
  },
});

export type ArrangeDirection = 'front' | 'back' | 'forward' | 'backward';

/** Object › Organizar. Index 0 is the bottom of the stack. */
export const arrangeNodes = (spaceId: string, ids: readonly string[], direction: ArrangeDirection): Command => ({
  label: `node.arrange.${direction}`,
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    // Each container (a layer, a group) is arranged on its own.
    const containers = new Map<DraftChild[], Set<string>>();
    for (const found of locateNodes(space, ids)) {
      const set = containers.get(found.siblings as DraftChild[]) ?? new Set<string>();
      set.add(found.node.id);
      containers.set(found.siblings as DraftChild[], set);
    }
    for (const [siblings, picked] of containers) {
      if (direction === 'front' || direction === 'back') {
        const chosen = siblings.filter((n) => picked.has(n.id));
        const rest = siblings.filter((n) => !picked.has(n.id));
        siblings.splice(0, siblings.length, ...(direction === 'front' ? [...rest, ...chosen] : [...chosen, ...rest]));
      } else if (direction === 'forward') {
        for (let i = siblings.length - 2; i >= 0; i--) {
          const a = siblings[i] as DraftChild;
          const b = siblings[i + 1] as DraftChild;
          if (picked.has(a.id) && !picked.has(b.id)) {
            siblings[i] = b;
            siblings[i + 1] = a;
          }
        }
      } else {
        for (let i = 1; i < siblings.length; i++) {
          const a = siblings[i - 1] as DraftChild;
          const b = siblings[i] as DraftChild;
          if (picked.has(b.id) && !picked.has(a.id)) {
            siblings[i - 1] = b;
            siblings[i] = a;
          }
        }
      }
    }
  },
});

/** Ctrl+G. The nodes must share one container; `group` comes from `createGroup` with no children. */
export const groupNodes = (spaceId: string, ids: readonly string[], group: GroupNode | ClipGroupNode): Command => ({
  label: group.type === 'clipGroup' ? 'node.clip' : 'node.group',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    const tops = locateNodes(space, ids, true);
    const first = tops[0];
    if (!first || tops.some((l) => l.siblings !== first.siblings)) return;
    const siblings = first.siblings as DraftChild[];
    const picked = new Set(tops.map((l) => l.node.id));
    const insertAt = tops.reduce((most, l) => Math.max(most, l.index), 0);
    let members = siblings.filter((n) => picked.has(n.id)) as DraftNode[];
    // A clipping mask: the topmost object is the mask and goes first (specs/02 · ClipGroup).
    if (group.type === 'clipGroup' && members.length > 1) members = [members[members.length - 1] as DraftNode, ...members.slice(0, -1)];
    // Like Illustrator, a clipping path starts with no fill and no stroke (it can be given them afterwards).
    if (group.type === 'clipGroup' && members.length > 1) (members[0] as DraftNode).appearance = { items: [] };
    const remainingBefore = siblings.slice(0, insertAt).filter((n) => !picked.has(n.id)).length;
    const rest = siblings.filter((n) => !picked.has(n.id));
    rest.splice(remainingBefore, 0, { ...group, children: members } as DraftChild);
    siblings.splice(0, siblings.length, ...rest);
  },
});

/** Mayús+Ctrl+G: children take the group's place and keep their look in the Space. */
export const ungroupNode = (spaceId: string, groupId: string): Command => ({
  label: 'node.ungroup',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, groupId) : null;
    if (!found || (found.node.type !== 'group' && found.node.type !== 'clipGroup')) return;
    const group = found.node;
    const freed = group.children.map((child) => ({ ...child, transform: multiply(group.transform, child.transform) }));
    found.siblings.splice(found.index, 1, ...(freed as DraftNode[]));
  },
});

/** Moves objects to another layer of the same Space (on top by default). */
export const moveNodesToLayer = (spaceId: string, ids: readonly string[], layerId: string, index?: number): Command => ({
  label: 'node.moveToLayer',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const layer = space ? locateLayer(space, layerId)?.layer : undefined;
    if (!space || !layer) return;
    const moved = detach(space, ids);
    layer.children.splice(index ?? layer.children.length, 0, ...moved);
  },
});

/** Matrix of a group in Space coordinates, walked on the draft (the frame caches may be stale while a command runs). */
function groupWorld(children: readonly LayerChild[], id: string, parent: Matrix): { group: GroupNode | ClipGroupNode; world: Matrix } | null {
  for (const child of children) {
    if (isLayer(child)) {
      const found = groupWorld(child.children, id, parent);
      if (found) return found;
      continue;
    }
    const world = multiply(parent, child.transform);
    if (child.id === id) return child.type === 'group' || child.type === 'clipGroup' ? { group: child as GroupNode | ClipGroupNode, world } : null;
    if (child.type === 'group' || child.type === 'clipGroup') {
      const found = groupWorld(child.children, id, world);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Moves objects (placed in Space coordinates, e.g. just pasted) inside a group, on top of its content, keeping
 * their look: the group's own transform is undone. A clipping group clips what is added (its mask stays first).
 */
export const moveNodesIntoGroup = (spaceId: string, ids: readonly string[], groupId: string): Command => ({
  label: 'node.moveIntoGroup',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    let target: { group: GroupNode | ClipGroupNode; world: Matrix } | null = null;
    for (const layer of space.layers) {
      target = groupWorld(layer.children, groupId, IDENTITY_MATRIX);
      if (target) break;
    }
    const inverse = target ? invert(target.world) : null;
    if (!target || !inverse) return;
    const moved = detach(space, ids);
    const group = target.group as unknown as { children: DraftNode[] };
    for (const node of moved) group.children.push({ ...node, transform: multiply(inverse, node.transform) } as DraftNode);
  },
});

/** "Mover a Espacio…": coordinates are kept (specs/04 · regla 6). The command belongs to the source Space. */
export const moveNodesToSpace = (fromSpaceId: string, ids: readonly string[], toSpaceId: string, toLayerId: string): Command => ({
  label: 'node.moveToSpace',
  spaceId: fromSpaceId,
  apply: (d) => {
    const from = findSpace(d, fromSpaceId);
    const target = findLayer(d, toSpaceId, toLayerId);
    if (!from || !target || fromSpaceId === toSpaceId) return;
    target.children.push(...detach(from, ids));
  },
});

/** "Mover a Espacio… › Nuevo Espacio…": the new Space is created and receives the objects in one step (the step belongs to the source Space). */
export const moveNodesToNewSpace = (fromSpaceId: string, ids: readonly string[], space: Space): Command => ({
  label: 'node.moveToSpace',
  spaceId: fromSpaceId,
  apply: (d) => {
    const from = findSpace(d, fromSpaceId);
    const layer = space.layers[0];
    if (!from || !layer) return;
    const draftSpace = deepClone(space) as Draft<Space>;
    d.spaces.push(draftSpace);
    d.spaces.forEach((sp, i) => (sp.order = i));
    draftSpace.layers[0]?.children.push(...detach(from, ids));
  },
});

/** Replaces the anchors of a path (or of a compound sub-path): the single command behind every node edit. */
export const setPathAnchors = (spaceId: string, pathId: string, anchors: Anchor[], mergeKey?: string): Command => ({
  label: 'path.edit',
  spaceId,
  ...(mergeKey ? { mergeKey: `path.edit:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    // Placing the nodes of a live shape (by number, with the arrows) turns it into a path in the same step.
    if (space) convertShapeInDraft(space, pathId);
    const frame = space ? pathFrameOf(space, pathId) : null;
    if (frame) frame.path.anchors = anchors;
  },
});

/** Turns the live shape `id` into a plain path in place (same id, transform and appearance). */
function convertShapeInDraft(space: DraftSpace, id: string): void {
  const found = locateNode(space, id);
  if (!found || found.node.type !== 'shape') return;
  const { shape: _shape, params: _params, type: _type, ...base } = deepClone(found.node as Node) as Node & { shape: string; params: unknown };
  void _shape;
  void _params;
  void _type;
  const [contour] = shapeSubPaths(found.node as ShapeNode);
  if (!contour) return;
  found.siblings[found.index] = { ...base, type: 'path', closed: contour.closed, anchors: contour.anchors } as PathNode as DraftChild;
}

/** Whether Objeto › Transformar › Restablecer cuadro delimitador can act on a node (its content can take the rotation). */
export const canResetBoundingBox = (node: Node): boolean =>
  node.type === 'path' || node.type === 'compound' || node.type === 'group' || node.type === 'clipGroup' || (node.type === 'shape' && node.shape === 'rect');

/**
 * A live rectangle whose world matrix is a multiple of 90° (plus scale) takes it into its own size, radii and origin
 * and stays live; its corners are circular again with the same radii. Returns false for any other angle or skew.
 */
function resetLiveRect(node: Draft<ShapeNode & { shape: 'rect' }>, k: Matrix, upright: Matrix, inverseParent: Matrix): boolean {
  const aligned = (Math.abs(k[1]) < 1e-9 && Math.abs(k[2]) < 1e-9) || (Math.abs(k[0]) < 1e-9 && Math.abs(k[3]) < 1e-9);
  if (!aligned) return false;
  const { w, h, radii } = node.params;
  const corners = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }].map((c) => applyToPoint(k, c));
  const minX = Math.min(...corners.map((c) => c.x));
  const maxX = Math.max(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  const maxY = Math.max(...corners.map((c) => c.y));
  const next: number[] = [0, 0, 0, 0];
  corners.forEach((c, i) => {
    const right = c.x > (minX + maxX) / 2;
    const bottom = c.y > (minY + maxY) / 2;
    next[bottom ? (right ? 2 : 3) : right ? 1 : 0] = radii[i] as number;
  });
  node.params.w = maxX - minX;
  node.params.h = maxY - minY;
  node.params.radii = next as [number, number, number, number];
  node.transform = multiply(inverseParent, multiply(upright, [1, 0, 0, 1, minX, minY]));
  return true;
}

/**
 * Objeto › Transformar › Restablecer cuadro delimitador (Illustrator): the object keeps its place and look, but its
 * rotation moves from its transform into its content, so the selection box lines up with the page again. The new
 * world matrix is the old origin with a uniform scale of the same area (strokes keep their width); paths and compound
 * paths take the rest in their anchors, groups in their children's transforms. Other nodes are left as they are.
 */
export const resetBoundingBox = (spaceId: string, ids: readonly string[], mergeKey?: string): Command => ({
  label: 'object.resetBoundingBox',
  spaceId,
  ...(mergeKey ? { mergeKey: `path.edit:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const id of ids) {
      const frame = frameOf(space as Space, id);
      let found = locateNode(space as Space, id);
      if (!frame || !found || !canResetBoundingBox(frame.node)) continue;
      const w = frame.world;
      const scale = Math.sqrt(Math.abs(w[0] * w[3] - w[1] * w[2])) || 1;
      const upright: Matrix = [scale, 0, 0, scale, w[4], w[5]];
      const inverseUpright = invert(upright);
      const inverseParent = invert(frame.parentWorld);
      if (!inverseUpright || !inverseParent) continue;
      // Content matrix: from the old local space to the new one (the world stays the same: upright · k = w).
      const k = multiply(inverseUpright, w);
      if (found.node.type === 'shape' && found.node.shape === 'rect') {
        if (resetLiveRect(found.node as Draft<ShapeNode & { shape: 'rect' }>, k, upright, inverseParent)) continue;
        // Any other angle cannot stay a live rectangle: it becomes a path first.
        convertShapeInDraft(space, id);
        found = locateNode(space as Space, id);
        if (!found) continue;
      }
      const mapAnchors = (anchors: Draft<Anchor>[]) => {
        for (const a of anchors) {
          a.p = applyToPoint(k, a.p);
          if (a.in) a.in = applyToPoint(k, a.in);
          if (a.out) a.out = applyToPoint(k, a.out);
        }
      };
      const node = found.node as DraftNode;
      if (node.type === 'path') mapAnchors(node.anchors);
      else if (node.type === 'compound') for (const p of node.children) mapAnchors(p.anchors);
      else if (node.type === 'group' || node.type === 'clipGroup') for (const c of node.children) c.transform = multiply(k, c.transform as Matrix);
      node.transform = multiply(inverseParent, upright);
    }
  },
});

/** Editing the nodes of a live shape turns it into a plain path (specs/02 · Shape). */
export const convertShapeToPath = (spaceId: string, id: string, mergeKey?: string): Command => ({
  label: 'shape.toPath',
  spaceId,
  ...(mergeKey ? { mergeKey: `path.edit:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (space) convertShapeInDraft(space, id);
  },
});

/** One path of an `editPaths` step: new anchors (and optionally open/closed), or null to delete the path. */
export interface PathEdit {
  pathId: string;
  anchors: Anchor[] | null;
  closed?: boolean;
}

/**
 * Several path edits as a single history step (delete anchors on many paths, convert anchors, average…).
 * Live shapes are converted first; a path left with no anchors is removed, with its object when it was alone.
 */
export const editPaths = (spaceId: string, edits: readonly PathEdit[], label = 'path.edit'): Command => ({
  label,
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const edit of edits) {
      convertShapeInDraft(space, edit.pathId);
      const frame = pathFrameOf(space, edit.pathId);
      if (!frame) continue;
      if (edit.anchors === null) {
        const owner = frame.owner;
        if (owner.type === 'compound' && owner.children.length > 1) owner.children = owner.children.filter((p) => p.id !== edit.pathId);
        else detach(space, [owner.id]);
        continue;
      }
      frame.path.anchors = edit.anchors;
      if (edit.closed !== undefined) frame.path.closed = edit.closed;
    }
  },
});

/** One cut path: the open pieces that take its place. */
export interface PathSplit {
  pathId: string;
  pieces: ReadonlyArray<{ id: string; anchors: Anchor[] }>;
}

/**
 * Replaces paths by their open pieces (Scissors, cut at anchors) as one history step. Live shapes are
 * converted first; the pieces of a compound's sub-path stay inside the compound, as in Illustrator.
 */
export const splitPaths = (spaceId: string, splits: readonly PathSplit[]): Command => ({
  label: 'path.cut',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const { pathId, pieces } of splits) {
      convertShapeInDraft(space, pathId);
      const frame = pathFrameOf(space, pathId);
      if (!frame) continue;
      const nodes: PathNode[] = pieces.map((piece) => ({ ...(deepClone(frame.path) as PathNode), id: piece.id, closed: false, anchors: piece.anchors }));
      const owner = frame.owner;
      if (owner.type === 'compound') {
        owner.children.splice(owner.children.findIndex((p) => p.id === pathId), 1, ...nodes);
      } else {
        const found = locateNode(space, pathId);
        if (found) found.siblings.splice(found.index, 1, ...(nodes as DraftChild[]));
      }
    }
  },
});

/**
 * Alt+drag: inserts each clone right above its original (same container) with `matrix` already applied.
 * `clones[i]` is the copy of `ids[i]` (made with `cloneNodes`, so it has fresh ids).
 */
export const duplicateNodes = (spaceId: string, ids: readonly string[], clones: readonly Node[], matrix: Matrix | null = null, mergeKey?: string): Command => ({
  label: 'node.duplicate',
  spaceId,
  ...(mergeKey ? { mergeKey: `node.transform:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    // Every array is rebuilt once with each copy right above its original (splicing one by one is quadratic).
    const copyOf = new Map<string, Node>();
    // The move is in Space coordinates: inside a transformed group it is made in the group's own space.
    const parents = matrix ? parentMatricesOf(space as Space, ids) : null;
    ids.forEach((id, i) => {
      const clone = clones[i];
      if (clone) copyOf.set(id, matrix ? { ...clone, transform: multiply(inParentSpace(matrix, parents?.get(id)), clone.transform) } : clone);
    });
    const arrays = new Set(locateNodes(space, copyOf.keys()).map((l) => l.siblings));
    for (const siblings of arrays) {
      const next: DraftChild[] = [];
      for (const child of siblings as DraftChild[]) {
        next.push(child);
        const copy = copyOf.get(child.id);
        if (copy && child.type !== 'layer') next.push(copy as DraftChild);
      }
      siblings.splice(0, siblings.length, ...next);
    }
  },
});

/** Objeto › Desbloquear todo / Mostrar todo: sets properties on every object of the Space (groups included). */
export const setAllNodesProps = (spaceId: string, props: NodeProps): Command => ({
  label: 'node.propsAll',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const node of walkNodes(space.layers as LayerChild[])) Object.assign(node, props);
  },
});

/** Mayús+Ctrl+G on several groups at once, as a single history step. */
export const ungroupNodes = (spaceId: string, groupIds: readonly string[]): Command => ({
  label: 'node.ungroup',
  spaceId,
  apply: (d) => {
    for (const id of groupIds) ungroupNode(spaceId, id).apply(d);
  },
});

/** Scissors: replaces a node by other nodes in the same place of the z-order (an empty list deletes it). */
export const replaceNode = (spaceId: string, id: string, replacements: readonly Node[]): Command => ({
  label: 'node.replace',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, id) : null;
    if (found) found.siblings.splice(found.index, 1, ...(replacements as DraftChild[]));
  },
});

/** Join: the path `keepId` takes the joined geometry and the other paths disappear. */
export const joinPathNodes = (spaceId: string, keepId: string, removeIds: readonly string[], anchors: Anchor[], closed: boolean): Command => ({
  label: 'path.join',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    // The path may be standalone or a sub-path of a compound path (which the node walk does not enter).
    const keep = locateNode(space, keepId)?.node ?? compoundChildOf(space, keepId)?.child;
    if (keep && keep.type === 'path') {
      keep.anchors = anchors;
      keep.closed = closed;
    }
    const plain: string[] = [];
    for (const id of removeIds) {
      const sub = compoundChildOf(space, id);
      if (sub) sub.owner.children.splice(sub.index, 1);
      else plain.push(id);
    }
    detach(space, plain);
  },
});

/**
 * Alt+drag inside an isolated compound path: `copies` (sub-paths with new ids, already moved) are put into the compound,
 * each right above the sub-path it copies (`sources`, same order). Unknown sources are skipped.
 */
export const duplicateSubPaths = (spaceId: string, sources: readonly string[], copies: readonly PathNode[], mergeKey?: string): Command => ({
  label: 'path.duplicate',
  spaceId,
  ...(mergeKey ? { mergeKey } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    // From the last so earlier indexes stay valid.
    for (let i = sources.length - 1; i >= 0; i--) {
      const found = compoundChildOf(space, sources[i] as string);
      const copy = copies[i];
      if (found && copy) found.owner.children.splice(found.index + 1, 0, deepClone(copy) as Draft<PathNode>);
    }
  },
});

/** A sub-path of a compound path anywhere in the Space, with the compound that holds it. */
function compoundChildOf(space: DraftSpace, id: string): { owner: Draft<CompoundNode>; child: Draft<PathNode>; index: number } | null {
  for (const layer of space.layers) {
    for (const node of walkNodes(layer.children as LayerChild[])) {
      if (node.type !== 'compound') continue;
      const index = node.children.findIndex((c) => c.id === id);
      if (index >= 0) return { owner: node as Draft<CompoundNode>, child: node.children[index] as Draft<PathNode>, index };
    }
  }
  return null;
}

/** Opens or closes a path and sets its anchors in one step (Pen closing, Ctrl+J on the two ends of one path). */
export const setPathGeometry = (spaceId: string, pathId: string, anchors: Anchor[], closed: boolean, mergeKey?: string): Command => ({
  label: 'path.edit',
  spaceId,
  ...(mergeKey ? { mergeKey: `path.edit:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, pathId) : null;
    if (found && found.node.type === 'path') {
      found.node.anchors = anchors;
      found.node.closed = closed;
    }
  },
});

/** While a shape is being dragged out: replaces its parameters and transform; merges with `addNode(…, `draw:${key}`)`. */
export const redrawShape = (spaceId: string, id: string, patch: Partial<ShapeNode>, key: string): Command => ({
  label: 'node.add',
  spaceId,
  mergeKey: `draw:${key}`,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    const found = space ? locateNode(space, id) : null;
    if (found) Object.assign(found.node as object, patch);
  },
});

/** Scissors on several paths at once: each node is replaced by its pieces in the same place of the z-order. */
export const replaceNodes = (spaceId: string, replacements: ReadonlyArray<{ id: string; nodes: readonly Node[] }>, label = 'node.replace', mergeKey?: string): Command => ({
  label,
  spaceId,
  ...(mergeKey ? { mergeKey: `${label}:${mergeKey}` } : {}),
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    for (const { id, nodes } of replacements) {
      const found = locateNode(space, id);
      if (found) found.siblings.splice(found.index, 1, ...(nodes as DraftChild[]));
    }
  },
});

/** Moves several objects each by its own offset (Align, Distribute, Spacing, grid) as one history step. */
export const translateNodes = (spaceId: string, deltas: ReadonlyMap<string, { x: number; y: number }>, label = 'node.align'): Command => ({
  label,
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    const located = locateNodes(space, deltas.keys());
    const parents = parentMatricesOf(space as Space, located.map((l) => l.node.id));
    for (const found of located) {
      const delta = deltas.get(found.node.id);
      if (delta) found.node.transform = multiply(inParentSpace([1, 0, 0, 1, delta.x, delta.y], parents.get(found.node.id)), found.node.transform);
    }
  },
});

/**
 * Like `transformNodes`, and with "Escalar trazos y efectos" on the stroke weights follow the scale
 * of the matrix (the square root of its determinant), in the same history step.
 */
export const transformNodesScaling = (spaceId: string, ids: readonly string[], matrix: Matrix, scaleStrokes: boolean, mergeKey?: string): Command => {
  const move = transformNodes(spaceId, ids, matrix, mergeKey);
  const factor = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
  if (!scaleStrokes || !Number.isFinite(factor) || Math.abs(factor - 1) < 1e-9) return move;
  return combineCommands('node.transform', [move, scaleStrokeWidths(spaceId, ids, factor)]);
};
