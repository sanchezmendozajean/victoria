import {
  cloneNodes,
  duplicateSubPaths,
  duplicateNodes,
  emptySelection,
  locateNode,
  marqueeTargets,
  nodeWorldBounds,
  rectCenter,
  rotateAbout,
  scaleAbout,
  selectionTarget,
  selectOnly,
  toggleInSelection,
  transformNodes,
  transformNodesScaling,
  translation,
  rotation,
  multiply,
  objectAnchorPoints,
  pathsOfNodes,
  withAnchors,
  hasAnchorSelection,
  addToSelection,
  isSelected,
  hitUnpainted,
  type Hit,
  type Matrix,
  type Node,
  type Rect,
  type Space,
  type Vec2,
} from '../../core';
import { t } from '../i18n';
import { formatLength } from '../canvas/units';
import {
  angleBetween,
  constrainTo45,
  handleAt,
  handlePoints,
  rotateCornerAt,
  scaleFromHandle,
  snapAngle45,
  toScreenRect,
  type HandleId,
} from './boxGeometry';
import { boxOf, currentSelection, dragged, selectedTopLevel, snapDelta, snapDraggedEdges, stepBetween } from './shared';
import type { CanvasPointerEvent, Tool, ToolHost, ToolKeyEvent } from './types';
import { ANCHOR_SNAP_CURSOR, DIRECT_ANCHOR_CURSOR, ROTATE_CURSOR, SELECT_CURSOR, SELECT_OVER_CURSOR } from './cursors';
import { createWidgetDrag } from './widgetDrag';
import { drawLinkedImageMarks } from './linkedImageMark';
import { createDirectSelectionTool } from './directSelectionTool';
import { createTextWidgets } from './textWidgets';
import { boxScreenRect, cursorForTurnedHandle, fromBoxSpace, orientedBoxOf, rotatePoint, toBoxScreen, toBoxSpace, type OrientedBox } from './orientedBox';
import type { ToolId } from '../app/tools';
import { isolatedCompound, pickedSubPaths, subPathAt, subPathSelection, subPathsBounds, subPathsInRect, transformedCopies, transformSubPaths } from './subPathSelection';

type State =
  | { kind: 'idle' }
  | { kind: 'press'; screen: Vec2; doc: Vec2; target: Node | null; wasSelected: boolean; shift: boolean; alt: boolean }
  | { kind: 'move'; doc: Vec2; ids: string[]; bounds: Rect; key: string; applied: Vec2; /** The move the document already has; behind `applied` while a heavy drag only shows a preview. */ committed: Vec2; ran: boolean; preview: boolean; originals: string[]; duplicated: boolean; /** Anchors to snap to, read once: those of the other objects, and for a copy also the originals'. */ anchorPoints?: Vec2[]; copyAnchorPoints?: Vec2[] }
  | { kind: 'scale'; handle: HandleId; box: OrientedBox; start: Vec2; ids: string[]; key: string; applied: Matrix }
  | { kind: 'rotate'; center: Vec2; start: Vec2; ids: string[]; key: string; applied: Matrix; angle: number; baseTheta: number }
  | { kind: 'marquee'; screen: Vec2; doc: Vec2; current: Vec2; shift: boolean };

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const ARROW_STEP = 1;
const ARROW_STEP_SHIFT = 10;

/** Selection (V): click, Shift+click, marquee, move (Alt duplicates, Shift constrains), box scale/rotate, arrows, isolation. */
export function createSelectionTool(id: ToolId = 'tool-select'): Tool {
  let state: State = { kind: 'idle' };
  // Ctrl turns this tool into Direct Selection for as long as it is held (as in Illustrator).
  const direct = createDirectSelectionTool();
  let forwarded: Tool | null = null;
  let ctrlHeld = false;
  /** The pointer of a dragged object is on an anchor of another object (the cursor turns white). */
  let anchorSnapped = false;
  const ctrlDown = (e: { ctrlKey: boolean; metaKey: boolean }) => e.ctrlKey || e.metaKey;
  const asDirect = () => forwarded !== null || (ctrlHeld && state.kind === 'idle');
  /** Entering the Direct Selection mode with objects selected: every anchor of them starts selected. */
  const selectAllAnchors = (host: ToolHost) => {
    const { session, space } = host;
    const selection = currentSelection(host);
    if (!session || !space || !selection || selection.ids.length === 0) return;
    const anchors: { [pathId: string]: number[] } = {};
    for (const frame of pathsOfNodes(space, selection.ids)) anchors[frame.path.id] = frame.path.anchors.map((_, i) => i);
    session.select(withAnchors(selection, anchors));
  };
  /** Leaving the Direct Selection mode: the anchors stop being selected, so they are no longer painted (they cost time on big selections). */
  const clearAnchors = (host: ToolHost) => {
    const { session } = host;
    const selection = currentSelection(host);
    if (session && selection && hasAnchorSelection(selection)) session.select(withAnchors(selection, {}));
  };
  const widgets = createWidgetDrag(false);
  const textWidgets = createTextWidgets();
  let hoverCursor = 'default';
  /** Several objects rotated together keep their turned box until the selection changes (as in Illustrator). */
  let sticky: { key: string; theta: number } | null = null;
  const idsKey = (ids: readonly string[]) => [...ids].sort().join('|');

  /** Measuring walks every object in the selection, and the box is asked for on every repaint. */
  let measured: { space: Space; key: string; box: OrientedBox | null } | null = null;

  /** The oriented box of the current selection (turning live while a rotation drags several objects). */
  const boxFor = (host: ToolHost, ids: string[]): OrientedBox | null => {
    if (!host.space) return null;
    const compound = isolatedCompound(host);
    if (compound) {
      const rect = subPathsBounds(compound, compound.node.children.filter((p) => ids.includes(p.id)));
      return rect ? { rect, theta: 0 } : null;
    }
    let theta = sticky && sticky.key === idsKey(ids) ? sticky.theta : 0;
    if (state.kind === 'rotate' && ids.length > 1) theta = state.baseTheta + state.angle;
    const key = `${theta}|${ids.join('|')}`;
    if (measured?.space !== host.space || measured.key !== key || !Object.isFrozen(host.space)) measured = { space: host.space, key, box: orientedBoxOf(host.space, ids, theta) };
    return measured.box;
  };

  /** What the box holds and transforms: the top-level selected objects, or the picked sub-paths of an isolated compound path. */
  const units = (host: ToolHost): string[] => {
    const compound = isolatedCompound(host);
    return compound ? pickedSubPaths(host, compound).map((p) => p.id) : selectedTopLevel(host);
  };
  /** Objects smart guides ignore while `ids` move (an isolated compound path ignores itself). */
  const excluded = (host: ToolHost, ids: readonly string[]): Set<string> => {
    const compound = isolatedCompound(host);
    return new Set(compound ? [compound.node.id] : ids);
  };
  /** Runs a Space transform on `ids` (objects, or sub-paths of the isolated compound path). */
  const runTransform = (host: ToolHost, ids: string[], m: Matrix, key: string, scaling: boolean): void => {
    const { session, space } = host;
    if (!session || !space) return;
    const compound = isolatedCompound(host);
    if (compound) {
      const command = transformSubPaths(space.id, compound, ids, m, key);
      if (command) session.run(command);
      return;
    }
    session.run(scaling ? transformNodesScaling(space.id, ids, m, host.scaleStrokes, key) : transformNodes(space.id, ids, m, key));
  };

  const size = (r: Rect, units: Parameters<typeof formatLength>[1]) => `${t('measure.width')}: ${formatLength(r.maxX - r.minX, units)}  ${t('measure.height')}: ${formatLength(r.maxY - r.minY, units)}`;


  function startMove(host: ToolHost, press: Extract<State, { kind: 'press' }>): void {
    const ids = units(host);
    const compound = isolatedCompound(host);
    const bounds = compound ? subPathsBounds(compound, compound.node.children.filter((p) => ids.includes(p.id))) : boxOf(host, ids);
    if (!bounds || ids.length === 0) {
      state = { kind: 'idle' };
      return;
    }
    anchorSnapped = false;
    state = { kind: 'move', doc: press.doc, ids, bounds, key: host.gestureKey(), applied: { x: 0, y: 0 }, committed: { x: 0, y: 0 }, ran: false, preview: false, originals: ids, duplicated: false };
  }

  function move(event: CanvasPointerEvent, host: ToolHost, s: Extract<State, { kind: 'move' }>): void {
    const { session } = host;
    if (!session || !host.space) return;
    // Alt is read on every move, so it can be pressed or released mid-drag (as in Illustrator).
    const copy = event.altKey;
    if (copy !== s.duplicated && (s.duplicated || s.ran)) {
      // The gesture so far is undone: the originals go back to where they were pressed.
      host.endMovePreview();
      session.rollback();
      const compound = isolatedCompound(host);
      session.select(compound ? subPathSelection(host.space.id, compound, compound.node.children.filter((p) => s.originals.includes(p.id))) : selectOnly(host.space.id, s.originals));
      s.ids = s.originals;
      s.duplicated = false;
      s.ran = false;
      s.preview = false;
      s.applied = { x: 0, y: 0 };
      s.committed = { x: 0, y: 0 };
    }
    const space = host.space; // read again: the rollback may have replaced the document
    if (!space) return;
    let delta: Vec2 = { x: event.doc.x - s.doc.x, y: event.doc.y - s.doc.y };
    if (event.shiftKey) delta = constrainTo45(delta);
    const rawDelta = delta;
    delta = snapDelta(host, s.bounds, delta, excluded(host, s.ids));
    // Snap to Point (always on, smart guides or not): the point grabbed lands exactly on an anchor of another object when the
    // pointer is over it, and the cursor turns white to say so. Shift (constrained angle) leaves it out.
    anchorSnapped = false;
    if (!event.shiftKey) {
      // With Alt the originals stay where they are, so their anchors are targets too (read before the copies exist).
      const targets = copy ? (s.copyAnchorPoints ??= objectAnchorPoints(space, new Set())) : (s.anchorPoints ??= objectAnchorPoints(space, excluded(host, s.ids)));
      let best = host.pickTolerance;
      for (const q of targets) {
        const d = Math.hypot(q.x - (s.doc.x + rawDelta.x), q.y - (s.doc.y + rawDelta.y));
        if (d <= best) {
          best = d;
          delta = { x: q.x - s.doc.x, y: q.y - s.doc.y };
          anchorSnapped = true;
        }
      }
      if (anchorSnapped) host.setSnapLines(null);
    }
    if (delta.x === s.applied.x && delta.y === s.applied.y && s.duplicated === copy) return;

    const compound = isolatedCompound(host);
    if (copy && !s.duplicated && compound) {
      // Alt+drag of sub-paths: copies go into the compound, each right above its original, and take the move.
      const subs = compound.node.children.filter((p) => s.ids.includes(p.id));
      const copies = transformedCopies(compound, subs, translation(delta.x, delta.y), session.ids);
      session.run(duplicateSubPaths(space.id, subs.map((p) => p.id), copies, `path.edit:${s.key}`), subPathSelection(space.id, compound, copies));
      s.ids = copies.map((c) => c.id);
      s.duplicated = true;
    } else if (copy && !s.duplicated) {
      // Alt+drag: copies stay above their originals and take the move; the originals stay put.
      const nodes = s.ids.map((id) => locateNode(space, id)?.node).filter((n): n is Node => !!n);
      const clones = cloneNodes(nodes, session.ids);
      session.run(duplicateNodes(space.id, s.ids, clones, translation(delta.x, delta.y), `${s.key}`), selectOnly(space.id, clones.map((c) => c.id)));
      s.ids = clones.map((c) => c.id);
      s.duplicated = true;
    }
    const added = copy && !s.ran;
    if (added) {
      // The copies were just made, already in place.
      s.committed = delta;
      s.ran = true;
    }
    s.applied = delta;
    s.preview = !compound && host.beginMovePreview(s.ids);
    if (s.preview) host.offsetMovePreview({ x: delta.x - s.committed.x, y: delta.y - s.committed.y });
    else if (!added) commitMove(host, s);
    host.setMeasure(`Δx: ${formatLength(delta.x, host.units)}  Δy: ${formatLength(delta.y, host.units)}`, event.screen);
  }

  /** Brings the document up to where the dragged objects are shown. */
  function commitMove(host: ToolHost, s: Extract<State, { kind: 'move' }>): void {
    const step = { x: s.applied.x - s.committed.x, y: s.applied.y - s.committed.y };
    if (step.x === 0 && step.y === 0) return;
    runTransform(host, s.ids, translation(step.x, step.y), s.key, false);
    s.committed = s.applied;
    s.ran = true;
  }

  function transformStep(host: ToolHost, ids: string[], key: string, next: Matrix, applied: Matrix): void {
    runTransform(host, ids, stepBetween(next, applied), key, true);
  }

  function scale(event: CanvasPointerEvent, host: ToolHost, s: Extract<State, { kind: 'scale' }>): void {
    // Everything is computed in the box's own (turned) space, then turned back.
    let start = toBoxSpace(s.box, s.start);
    let current = toBoxSpace(s.box, event.doc);
    // Smart guides react to the edge being dragged. A box turned by a multiple of 90° still has edges along the guides' axes
    // (the box axes just swap on odd turns); any other angle has none.
    const turns = s.box.theta / (Math.PI / 2);
    if (Math.abs(turns - Math.round(turns)) < 1e-9) {
      const grab = handlePoints(s.box.rect)[s.handle];
      const swapped = Math.abs(Math.round(turns)) % 2 === 1;
      const rawDoc = fromBoxSpace(s.box, { x: grab.x + current.x - start.x, y: grab.y + current.y - start.y });
      const boxAxes = { x: s.handle.includes('e') || s.handle.includes('w'), y: s.handle.includes('n') || s.handle.includes('s') };
      const axes = swapped ? { x: boxAxes.y, y: boxAxes.x } : boxAxes;
      // The handle follows the pointer by the distance it travelled, so the edge lands exactly on what it snapped to.
      current = toBoxSpace(s.box, snapDraggedEdges(host, rawDoc, axes, excluded(host, s.ids)));
      start = grab;
    } else {
      host.setSnapLines(null);
    }
    const { sx, sy, pivot } = scaleFromHandle(s.box.rect, s.handle, start, current, { proportional: event.shiftKey, fromCenter: event.altKey });
    const clamp = (v: number) => (Math.abs(v) < 0.001 ? (v < 0 ? -0.001 : 0.001) : v);
    const next = multiply(rotation(s.box.theta), multiply(scaleAbout(clamp(sx), clamp(sy), pivot), rotation(-s.box.theta)));
    transformStep(host, s.ids, s.key, next, s.applied);
    s.applied = next;
    host.setMeasure(size({ minX: 0, minY: 0, maxX: Math.abs((s.box.rect.maxX - s.box.rect.minX) * sx), maxY: Math.abs((s.box.rect.maxY - s.box.rect.minY) * sy) }, host.units), event.screen);
  }

  function rotate(event: CanvasPointerEvent, host: ToolHost, s: Extract<State, { kind: 'rotate' }>): void {
    let angle = angleBetween(s.center, s.start, event.doc);
    if (event.shiftKey) angle = snapAngle45(angle);
    const next = rotateAbout(angle, s.center);
    transformStep(host, s.ids, s.key, next, s.applied);
    s.applied = next;
    s.angle = angle;
    host.setMeasure(`${Math.round(-angle * (180 / Math.PI) * 100) / 100}°`, event.screen);
  }

  /** Double click: isolate the object (a group, or a single path like Illustrator), or leave by double-clicking outside. */
  function doubleClick(event: CanvasPointerEvent, host: ToolHost): boolean {
    const { session, space } = host;
    if (!session || !space) return false;
    const hits = host.hitTest(event.doc);
    // Distorted text that is already selected wins over whatever is drawn above it at that point.
    const chosen = new Set(currentSelection(host)?.ids ?? []);
    const warped = hits.map((h) => h.ancestors.find((a) => a.type === 'group' && !!a.warpedText && chosen.has(a.id))).find((a) => !!a);
    if (warped) {
      void host.editWarpedText(warped.id);
      return true;
    }
    const hit = hits[0];
    if (!hit) {
      if (host.isolation) {
        host.setIsolation(null);
        return true;
      }
      return false;
    }
    const target = selectionTarget(hit, host.isolation);
    if (!target) {
      if (host.isolation) host.setIsolation(null);
      return true;
    }
    if (target.type === 'text') {
      session.select(selectOnly(space.id, [target.id]));
      host.requestTextEdit({ id: target.id, at: event.doc });
      host.switchTool('tool-type');
      return true;
    }
    if (target.type === 'group' && target.warpedText) {
      void host.editWarpedText(target.id);
      return true;
    }
    if (target.id === host.isolation) return true; // already isolated (a single path)
    // Inside a group the unit becomes its child; an isolated path stays selected itself.
    host.setIsolation(target.id);
    const inner = selectionTarget(hit, target.id);
    session.select(selectOnly(space.id, inner ? [inner.id] : []));
    return true;
  }

  /**
   * The object under the cursor. One that has no fill and no stroke (so no body to click) is still picked by its path;
   * with several objects selected also by its area when nothing painted is there, which lets it become the key object.
   */
  function pickAt(host: ToolHost, doc: Vec2): Hit | null {
    const space = host.space;
    if (!space) return null;
    const options = { tolerance: host.pickTolerance, isolation: host.isolation };
    // Any object without paint is found by its path (so it can be clicked), even under painted ones.
    const edge = host.outlineView ? null : hitUnpainted(space, doc, null, { ...options, edgeOnly: true })[0];
    if (edge) return edge;
    const hit = host.hitTest(doc)[0];
    if (hit) return hit;
    const selected = selectedTopLevel(host);
    return selected.length < 2 ? null : (hitUnpainted(space, doc, new Set(selected), options)[0] ?? null);
  }

  function updateHover(event: CanvasPointerEvent, host: ToolHost): void {
    const ids = units(host);
    const box = boxFor(host, ids);
    hoverCursor = 'default';
    if (widgets.hover(event.doc, host) || textWidgets.hover(event.doc, host)) {
      hoverCursor = 'pointer';
      return;
    }
    if (box && !host.options.hideEdges) {
      const sbox = boxScreenRect(box, host.view);
      const pointer = toBoxScreen(box, event.screen);
      const handle = handleAt(sbox, pointer);
      if (handle) hoverCursor = cursorForTurnedHandle(handle, box.theta);
      else if (rotateCornerAt(sbox, pointer)) hoverCursor = ROTATE_CURSOR;
    }
    if (hoverCursor !== 'default') return;
    const hit = pickAt(host, event.doc);
    if (hit && selectionTarget(hit, host.isolation)) hoverCursor = SELECT_OVER_CURSOR;
  }

  return {
    id,
    cursor: (altKey) =>
      forwarded && !ctrlHeld
        ? // Ctrl let go mid-drag: back to the Selection arrow (white only while the grabbed point is on an anchor), the drag goes on.
          forwarded.cursor(altKey) === DIRECT_ANCHOR_CURSOR
          ? ANCHOR_SNAP_CURSOR
          : SELECT_CURSOR
        : (asDirect() ? (forwarded ?? direct).cursor(altKey) : state.kind === 'move' ? (anchorSnapped ? ANCHOR_SNAP_CURSOR : SELECT_CURSOR) : state.kind === 'rotate' ? ROTATE_CURSOR : state.kind === 'scale' ? cursorForTurnedHandle(state.handle, state.box.theta) : hoverCursor === 'default' ? SELECT_CURSOR : hoverCursor),

    onPointerDown(event, host) {
      const { session, space } = host;
      if (!session || !space) return;
      if (event.button === 0 && ctrlDown(event) && state.kind === 'idle') {
        ctrlHeld = true;
        forwarded = direct;
        direct.onPointerDown(event, host);
        return;
      }
      const selection = currentSelection(host) ?? emptySelection(space.id);

      // 0. Corner and pie widgets of live shapes.
      if (event.clickCount < 2 && (widgets.press(event, host) || textWidgets.press(event, host))) return;
      if (event.clickCount >= 2 && textWidgets.doubleClick(event, host)) {
        state = { kind: 'idle' };
        return;
      }

      // 1. Bounding box handles (scale) and the rotate zone just outside the corners.
      const ids = units(host);
      const box = boxFor(host, ids);
      if (box && !host.options.hideEdges && event.clickCount < 2) {
        const sbox = boxScreenRect(box, host.view);
        const pointer = toBoxScreen(box, event.screen);
        const handle = handleAt(sbox, pointer);
        if (handle) {
          state = { kind: 'scale', handle, box, start: event.doc, ids, key: host.gestureKey(), applied: IDENTITY };
          return;
        }
        if (rotateCornerAt(sbox, pointer)) {
          state = { kind: 'rotate', center: fromBoxSpace(box, rectCenter(box.rect)), start: event.doc, ids, key: host.gestureKey(), applied: IDENTITY, angle: 0, baseTheta: box.theta };
          return;
        }
      }

      if (event.clickCount >= 2 && doubleClick(event, host)) {
        state = { kind: 'idle' };
        return;
      }

      // 2. An object: select it (Shift toggles) and prepare to move.
      const hit = pickAt(host, event.doc);
      const target = hit ? selectionTarget(hit, host.isolation) : null;
      // An isolated compound path: its sub-paths are picked one by one, like separate objects.
      const compound = isolatedCompound(host);
      const sub = compound && target?.id === compound.node.id ? subPathAt(compound, event.doc, host.pickTolerance) : null;
      if (compound && target && sub) {
        const picked = pickedSubPaths(host, compound);
        const was = picked.some((p) => p.id === sub.id);
        const next = event.shiftKey ? (was ? picked.filter((p) => p.id !== sub.id) : [...picked, sub]) : was ? picked : [sub];
        session.select(subPathSelection(space.id, compound, next));
        state = { kind: 'press', screen: event.screen, doc: event.doc, target, wasSelected: event.shiftKey ? !was : was, shift: event.shiftKey, alt: event.altKey };
        return;
      }
      if (target) {
        if (event.shiftKey) {
          const next = toggleInSelection(selection, target.id);
          session.select(next);
          state = { kind: 'press', screen: event.screen, doc: event.doc, target, wasSelected: isSelected(next, target.id), shift: true, alt: event.altKey };
        } else if (!isSelected(selection, target.id)) {
          session.select(selectOnly(space.id, [target.id]));
          state = { kind: 'press', screen: event.screen, doc: event.doc, target, wasSelected: false, shift: false, alt: event.altKey };
        } else {
          state = { kind: 'press', screen: event.screen, doc: event.doc, target, wasSelected: true, shift: false, alt: event.altKey };
        }
        return;
      }

      // 3. Empty space: deselect (unless Shift) and start a marquee.
      if (!event.shiftKey) session.select(emptySelection(space.id));
      state = { kind: 'marquee', screen: event.screen, doc: event.doc, current: event.screen, shift: event.shiftKey };
    },

    onPointerMove(event, host) {
      if (forwarded) {
        // The pointer events carry the Ctrl state too: Ctrl let go mid-drag hides the anchors even if the key event was missed.
        const held = ctrlDown(event);
        if (held !== ctrlHeld) {
          ctrlHeld = held;
          host.invalidateOverlay();
        }
        forwarded.onPointerMove(event, host);
        return;
      }
      const wasCtrl = ctrlHeld;
      ctrlHeld = ctrlDown(event);
      if (ctrlHeld && !wasCtrl && state.kind === 'idle') selectAllAnchors(host);
      if (ctrlHeld && state.kind === 'idle') {
        direct.onPointerMove(event, host);
        return;
      }
      if (wasCtrl && !ctrlHeld) host.invalidateOverlay();
      if (widgets.move(event, host) || textWidgets.move(event, host)) return;
      switch (state.kind) {
        case 'idle':
          updateHover(event, host);
          break;
        case 'press':
          if (dragged(event.screen, state.screen)) {
            if (state.shift && !state.wasSelected) {
              state = { kind: 'idle' }; // Shift+click removed it: nothing to drag
              break;
            }
            startMove(host, state);
            const started = state as State;
            if (started.kind === 'move') move(event, host, started);
          }
          break;
        case 'move':
          move(event, host, state);
          break;
        case 'scale':
          scale(event, host, state);
          break;
        case 'rotate':
          rotate(event, host, state);
          break;
        case 'marquee':
          state.current = event.screen;
          host.invalidateOverlay();
          break;
      }
    },

    onPointerUp(event, host) {
      if (forwarded) {
        const tool = forwarded;
        forwarded = null;
        tool.onPointerUp(event, host);
        // Ctrl was let go during the drag: the temporary Direct Selection ends with it.
        if (!ctrlDown(event) && !ctrlHeld) clearAnchors(host);
        return;
      }
      if (widgets.release(event, host) || textWidgets.release(event, host)) return;
      const { session, space } = host;
      const finished = state;
      state = { kind: 'idle' };
      host.setSnapLines(null);
      host.setMeasure(null);
      host.endMovePreview();
      if (!session || !space) return;

      if (finished.kind === 'press') {
        // A plain click on one of several selected objects makes it the key object (again: lets go of it).
        const selection = currentSelection(host);
        if (finished.wasSelected && !finished.shift && finished.target && selection && selection.ids.length > 1) {
          host.setKeyObject(host.keyObject === finished.target.id ? null : finished.target.id);
          host.invalidateOverlay();
        }
      } else if (finished.kind === 'move') {
        commitMove(host, finished);
        host.rememberTransform({ matrix: translation(finished.applied.x, finished.applied.y), copy: finished.duplicated });
      } else if (finished.kind === 'scale' || finished.kind === 'rotate') {
        host.rememberTransform({ matrix: finished.applied, copy: false });
        if (finished.kind === 'rotate' && finished.ids.length > 1) sticky = { key: idsKey(finished.ids), theta: finished.baseTheta + finished.angle };
      } else if (finished.kind === 'marquee') {
        if (dragged(event.screen, finished.screen)) {
          const rect: Rect = {
            minX: Math.min(finished.doc.x, event.doc.x),
            minY: Math.min(finished.doc.y, event.doc.y),
            maxX: Math.max(finished.doc.x, event.doc.x),
            maxY: Math.max(finished.doc.y, event.doc.y),
          };
          const compound = isolatedCompound(host);
          if (compound) {
            const found = subPathsInRect(compound, rect);
            const picked = finished.shift ? pickedSubPaths(host, compound) : [];
            session.select(subPathSelection(space.id, compound, [...picked, ...found.filter((p) => !picked.includes(p))]));
          } else {
            const found = marqueeTargets(space, rect, { isolation: host.isolation, tolerance: host.pickTolerance, outlineOnly: host.outlineView }).map((n) => n.id);
            const base = currentSelection(host) ?? emptySelection(space.id);
            session.select(finished.shift ? addToSelection(base, found) : selectOnly(space.id, found));
          }
        }
        host.invalidateOverlay();
      }
    },

    onKey(key, host) {
      if (key === 'Enter') {
        // Like Illustrator: Enter on a selection opens the Mover dialog.
        const ids = host.session?.selection.ids ?? [];
        if (state.kind === 'idle' && ids.length > 0 && !widgets.active && !textWidgets.active) host.openTransformDialog('move', null);
        return;
      }
      if (key !== 'Escape') return;
      if (widgets.active || textWidgets.active) {
        widgets.cancel(host);
        textWidgets.cancel(host);
        host.invalidateOverlay();
        return;
      }
      const s = state;
      host.endMovePreview();
      if ((s.kind === 'move' && s.ran) || s.kind === 'scale' || s.kind === 'rotate') {
        host.session?.rollback();
      }
      if (s.kind !== 'idle') {
        state = { kind: 'idle' };
        host.setSnapLines(null);
        host.setMeasure(null);
        host.invalidateOverlay();
      } else if (host.isolation) {
        host.setIsolation(null);
      }
    },

    onKeyDown(event: ToolKeyEvent, host) {
      if (event.key === 'Control' || event.key === 'Meta') {
        if (!ctrlHeld && state.kind === 'idle') selectAllAnchors(host);
        ctrlHeld = true;
        host.invalidateOverlay();
        return false;
      }
      const { session, space } = host;
      const arrows: Record<string, Vec2> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
      const dir = arrows[event.key];
      if (!dir || !session || !space || event.ctrlKey || event.metaKey) return false;
      const ids = units(host);
      if (ids.length === 0) return false;
      const step = event.shiftKey ? ARROW_STEP_SHIFT : ARROW_STEP;
      runTransform(host, ids, translation(dir.x * step, dir.y * step), 'arrows', false);
      return true;
    },

    onKeyUp(key, host) {
      if (key === 'Control' || key === 'Meta') {
        ctrlHeld = false;
        // Mid-drag the gesture still owns the anchors; its pointer-up clears them.
        if (forwarded === null) clearAnchors(host);
        host.invalidateOverlay();
      }
    },

    onLeave(host) {
      direct.onLeave?.(host);
    },

    cancel(host) {
      forwarded?.cancel?.(host);
      forwarded = null;
      ctrlHeld = false;
      widgets.cancel(host);
      textWidgets.cancel(host);
      if ((state.kind === 'move' && state.ran) || state.kind === 'scale' || state.kind === 'rotate') host.session?.rollback();
      state = { kind: 'idle' };
      host.setSnapLines(null);
      host.setMeasure(null);
      host.endMovePreview();
    },

    drawOverlay(ctx, host, theme) {
      if (asDirect()) {
        // Ctrl let go mid-drag: the drag goes on, but without painting every anchor (slow on big selections).
        if (forwarded && !ctrlHeld) return;
        (forwarded ?? direct).drawOverlay?.(ctx, host, theme);
        return;
      }
      ctx.save();
      // A previewed move is not in the document yet: the box is drawn where the objects are shown.
      if (state.kind === 'move' && state.preview) ctx.translate((state.applied.x - state.committed.x) * host.view.zoom, (state.applied.y - state.committed.y) * host.view.zoom);
      widgets.draw(ctx, host, theme);
      textWidgets.draw(ctx, host, theme);
      if (host.keyObject && host.space && selectedTopLevel(host).includes(host.keyObject)) {
        const rect = nodeWorldBounds(host.space, host.keyObject);
        if (rect) {
          const s = toScreenRect(rect, host.view.zoom, host.view.panX, host.view.panY);
          ctx.save();
          ctx.lineWidth = 3;
          ctx.strokeStyle = theme.accent;
          ctx.strokeRect(s.minX, s.minY, s.maxX - s.minX, s.maxY - s.minY);
          ctx.restore();
        }
      }
      const ids = units(host);
      const box = boxFor(host, ids);
      if (box && !host.options.hideEdges) {
        const s = boxScreenRect(box, host.view);
        const corners = [
          { x: s.minX, y: s.minY },
          { x: s.maxX, y: s.minY },
          { x: s.maxX, y: s.maxY },
          { x: s.minX, y: s.maxY },
        ].map((p) => rotatePoint(p, box.theta)).map((p) => ({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 })); // pixel centres: crisp line, handles share its centre
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = theme.accent;
        ctx.beginPath();
        corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (const h of Object.values(handlePoints(s))) {
          const p = rotatePoint(h, box.theta);
          const x = Math.floor(p.x) + 0.5 - 3;
          const y = Math.floor(p.y) + 0.5 - 3;
          ctx.fillRect(x, y, 6, 6);
          ctx.strokeRect(x, y, 6, 6);
        }
        ctx.restore();
        drawLinkedImageMarks(ctx, host, ids, theme.accent);
      }
      ctx.restore();
      if (state.kind === 'marquee' && dragged(state.current, state.screen)) {
        const r = { x: Math.min(state.screen.x, state.current.x), y: Math.min(state.screen.y, state.current.y), w: Math.abs(state.current.x - state.screen.x), h: Math.abs(state.current.y - state.screen.y) };
        ctx.save();
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = theme.accent;
        ctx.fillStyle = theme.accentSoft;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, r.w, r.h);
        ctx.restore();
      }
    },
  };
}

