import {
  cloneNodes,
  duplicateNodes,
  locateNode,
  objectAnchorPoints,
  rectCenter,
  reflectAbout,
  rotateAbout,
  scaleAbout,
  selectOnly,
  duplicateSubPaths,
  transformNodesScaling,
  type Matrix,
  type Node,
  type Vec2,
} from '../../core';
import { angleBetween, constrainTo45, snapAngle45 } from './boxGeometry';
import { boxOf, dragged, selectedTopLevel, snapDraggedPoint, stepBetween } from './shared';
import type { Tool, ToolHost, TransformKind } from './types';
import { ANCHOR_SNAP_CURSOR, ROTATE_CURSOR } from './cursors';
import type { ToolId } from '../app/tools';
import { isolatedCompound, pickedSubPaths, subPathSelection, subPathsBounds, transformedCopies, transformSubPaths } from './subPathSelection';

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** Screen pixels around the centre mark that grab it. */
const MARK_PX = 6;
const IDS: Record<TransformKind, ToolId> = { rotate: 'tool-rotate', scale: 'tool-scale', reflect: 'tool-reflect', move: 'tool-select' };

interface Gesture {
  screen: Vec2;
  doc: Vec2;
  copy: boolean;
  alt: boolean;
  ids: string[];
  key: string;
  applied: Matrix;
  duplicated: boolean;
  running: boolean;
  /** The press was on the centre mark: the drag moves the centre instead of transforming. */
  pivot: boolean;
  /** Centre of the transform, fixed for the whole drag (the box centre moves as the objects turn). */
  around: Vec2 | null;
}

/**
 * Rotate (R), Reflect (O) and Scale (S). Click sets the origin, or drag its mark (it snaps to anchors, guides
 * and smart guides); drag elsewhere transforms around it (Alt+drag copies, Alt+click opens the dialog). Reflect: click the origin, then click or drag to give the axis.
 */
export function createTransformTool(kind: Exclude<TransformKind, 'move'>): Tool {
  let origin: Vec2 | null = null;
  let gesture: Gesture | null = null;
  let cursorPoint: Vec2 | null = null;
  let overMark = false;
  let onAnchor = false;

  /** What the tool transforms: the selected objects, or the picked sub-paths of an isolated compound path. */
  const targets = (host: ToolHost): string[] => {
    const compound = isolatedCompound(host);
    const subs = compound ? pickedSubPaths(host, compound) : [];
    return subs.length > 0 ? subs.map((p) => p.id) : selectedTopLevel(host);
  };

  const center = (host: ToolHost): Vec2 | null => {
    const compound = isolatedCompound(host);
    const subs = compound ? pickedSubPaths(host, compound) : [];
    const box = compound && subs.length > 0 ? subPathsBounds(compound, subs) : boxOf(host, selectedTopLevel(host));
    return origin ?? (box ? rectCenter(box) : null);
  };

  const atMark = (host: ToolHost, p: Vec2): boolean => {
    const c = center(host);
    return !!c && Math.hypot(c.x - p.x, c.y - p.y) * host.view.zoom <= MARK_PX;
  };

  /** Where the centre lands: on any anchor (the selection's own too), a guide or a smart guide. */
  function snapOrigin(host: ToolHost, p: Vec2): Vec2 {
    const result = snapDraggedPoint(host, p, new Set(), host.space ? objectAnchorPoints(host.space) : null);
    onAnchor = result.onAnchor;
    return result.point;
  }

  function clearSnap(host: ToolHost): void {
    onAnchor = false;
    host.setSnapLines(null);
  }

  function matrixFor(event: { doc: Vec2; shiftKey: boolean }, from: Vec2, around: Vec2): Matrix {
    if (kind === 'rotate') {
      let angle = angleBetween(around, from, event.doc);
      if (event.shiftKey) angle = snapAngle45(angle);
      return rotateAbout(angle, around);
    }
    if (kind === 'scale') {
      const start = Math.hypot(from.x - around.x, from.y - around.y);
      const now = Math.hypot(event.doc.x - around.x, event.doc.y - around.y);
      const factor = start < 1e-6 ? 1 : Math.max(0.001, now / start);
      return scaleAbout(factor, factor, around);
    }
    // Reflect: the axis runs from the origin to the pointer.
    const vector = { x: event.doc.x - around.x, y: event.doc.y - around.y };
    const v = event.shiftKey ? constrainTo45(vector) : vector;
    return reflectAbout(Math.atan2(v.y, v.x), around);
  }

  function apply(host: ToolHost, g: Gesture, next: Matrix): void {
    const { session, space } = host;
    if (!session || !space) return;
    const compound = isolatedCompound(host);
    if (compound && g.ids.every((id) => compound.node.children.some((p) => p.id === id))) {
      // Sub-paths of an isolated compound path: copies go into it, above their originals.
      if (g.copy && !g.duplicated) {
        const subs = compound.node.children.filter((p) => g.ids.includes(p.id));
        const copies = transformedCopies(compound, subs, next, session.ids);
        session.run(duplicateSubPaths(space.id, g.ids, copies, `path.edit:${g.key}`), subPathSelection(space.id, compound, copies));
        g.ids = copies.map((c) => c.id);
        g.duplicated = true;
      } else {
        const command = transformSubPaths(space.id, compound, g.ids, stepBetween(next, g.applied), g.key);
        if (command) session.run(command);
      }
      g.applied = next;
      return;
    }
    if (g.copy && !g.duplicated) {
      const nodes = g.ids.map((id) => locateNode(space, id)?.node).filter((n): n is Node => !!n);
      const clones = cloneNodes(nodes, session.ids);
      session.run(duplicateNodes(space.id, g.ids, clones, next, g.key), selectOnly(space.id, clones.map((c) => c.id)));
      g.ids = clones.map((c) => c.id);
      g.duplicated = true;
    } else {
      session.run(transformNodesScaling(space.id, g.ids, stepBetween(next, g.applied), host.scaleStrokes, g.key));
    }
    g.applied = next;
  }

  return {
    id: IDS[kind],
    ignoresGuides: true,
    cursor: () => (onAnchor ? ANCHOR_SNAP_CURSOR : overMark ? 'move' : kind === 'rotate' ? ROTATE_CURSOR : 'crosshair'),

    onPointerDown(event, host) {
      const ids = targets(host);
      gesture = { screen: event.screen, doc: event.doc, copy: event.altKey, alt: event.altKey, ids, key: host.gestureKey(), applied: IDENTITY, duplicated: false, running: false, pivot: !event.altKey && atMark(host, event.doc), around: center(host) };
    },

    onPointerMove(event, host) {
      const g = gesture;
      if (!g) {
        // Hover: show where a click would put the centre.
        overMark = atMark(host, event.doc);
        if (overMark) clearSnap(host);
        cursorPoint = overMark ? event.doc : snapOrigin(host, event.doc);
        if (kind === 'reflect' && origin) host.invalidateOverlay();
        return;
      }
      cursorPoint = event.doc;
      if (g.pivot) {
        if (!g.running && !dragged(event.screen, g.screen)) return;
        g.running = true;
        origin = snapOrigin(host, event.doc);
        host.invalidateOverlay();
        return;
      }
      if (!g.running && g.ids.length > 0 && dragged(event.screen, g.screen)) {
        g.running = true;
        clearSnap(host);
      }
      if (!g.running) return;
      // Reflect needs an axis: from the origin to the pointer. Rotate/scale compare against where the drag began.
      if (kind === 'reflect') {
        host.invalidateOverlay();
        return;
      }
      if (g.around) apply(host, g, matrixFor(event, g.doc, g.around));
    },

    onPointerUp(event, host) {
      const g = gesture;
      gesture = null;
      if (!g) return;

      if (g.running) {
        if (g.pivot) {
          clearSnap(host);
          return;
        }
        if (kind === 'reflect' && g.around) apply(host, g, matrixFor(event, g.doc, g.around));
        host.rememberTransform({ matrix: g.applied, copy: g.duplicated });
        if (kind === 'reflect') origin = null;
        host.invalidateOverlay();
        return;
      }

      // A click. On the mark it keeps the centre exactly where it is.
      if (g.pivot) {
        origin = g.around;
        host.invalidateOverlay();
        return;
      }
      const point = atMark(host, event.doc) ? (center(host) as Vec2) : snapOrigin(host, event.doc);
      clearSnap(host);
      if (g.alt) {
        origin = point;
        host.openTransformDialog(kind, origin);
      } else if (kind === 'reflect' && origin && g.ids.length > 0) {
        // Second click: reflect across the line origin → click.
        const next = matrixFor({ doc: point, shiftKey: event.shiftKey }, point, origin);
        apply(host, { ...g, doc: point }, next);
        host.rememberTransform({ matrix: next, copy: false });
        origin = null;
      } else {
        origin = point;
      }
      host.invalidateOverlay();
    },

    onKey(key, host) {
      if (key !== 'Escape') return;
      if (gesture?.running && !gesture.pivot) host.session?.rollback();
      gesture = null;
      origin = null;
      clearSnap(host);
      host.invalidateOverlay();
    },

    onLeave(host) {
      overMark = false;
      clearSnap(host);
    },

    cancel(host) {
      if (gesture?.running && !gesture.pivot) host.session?.rollback();
      gesture = null;
      origin = null;
      clearSnap(host);
      host.invalidateOverlay();
    },

    drawOverlay(ctx, host, theme) {
      const c = center(host);
      if (!c) return;
      const view = host.view;
      const sx = c.x * view.zoom + view.panX;
      const sy = c.y * view.zoom + view.panY;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.moveTo(sx - 9, sy);
      ctx.lineTo(sx + 9, sy);
      ctx.moveTo(sx, sy - 9);
      ctx.lineTo(sx, sy + 9);
      ctx.stroke();
      if (kind === 'reflect' && origin && cursorPoint) {
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(cursorPoint.x * view.zoom + view.panX, cursorPoint.y * view.zoom + view.panY);
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}
