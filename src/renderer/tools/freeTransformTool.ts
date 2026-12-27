import {
  applyToPoint,
  distortNodes,
  invert,
  isDistortable,
  locateNode,
  multiply,
  quadMapper,
  rectQuad,
  replaceNodes,
  rotation,
  transformNodesScaling,
  type Matrix,
  type Node,
  type Quad,
  type Rect,
  type Space,
  selectionBounds,
  type Vec2,
} from '../../core';
import { t } from '../i18n';
import { constrainTo45, cursorForHandle, handleAt, HANDLE_IDS, HANDLE_SIZE, toScreenRect, type HandleId } from './boxGeometry';
import { dragQuad, skewFromHandle, type FreeTransformMode } from './freeTransformGeometry';
import { boxScreenRect, orientedBoxOf, toBoxScreen, toBoxSpace, type OrientedBox } from './orientedBox';
import { createSelectionTool } from './selectionTool';
import { dragged, selectedTopLevel, stepBetween } from './shared';
import type { CanvasPointerEvent, Tool, ToolHost } from './types';

/** Remembered between uses, like the other tool preferences (Illustrator keeps the widget mode). */
let currentMode: FreeTransformMode = 'free';
export const freeTransformMode = (): FreeTransformMode => currentMode;
export const setFreeTransformMode = (mode: FreeTransformMode): void => {
  currentMode = mode;
};

const MODES: readonly FreeTransformMode[] = ['constrain', 'free', 'perspective', 'distort', 'skew'];
const BUTTON = 22;
const GAP = 4;
/** How many distorted boxes are remembered (one per drag, so that undo finds the previous one). */
const MAX_CAGES = 50;

/**
 * The box as a distortion or a slant left it: it stays that shape while the tool is in use and the objects
 * are as that drag left them (or only moved). Leaving the tool forgets it.
 */
type Cage = { ids: string[]; nodes: Node[]; bounds: Rect } & (
  /** `quad` is where the corners of `rect` went; every new drag distorts the originals in `frozen` again. */
  | { kind: 'distort' | 'perspective'; rect: Rect; quad: Quad; frozen: Space }
  /** `matrix` takes the upright `rect` to the slanted box. */
  | { kind: 'skew'; rect: Rect; matrix: Matrix }
);

type Gesture =
  | { kind: 'widget' }
  | { kind: 'delegate'; forceShift: boolean }
  | { kind: 'quad'; mode: 'distort' | 'perspective'; handle: HandleId; rect: Rect; ids: string[]; frozen: Space; key: string; start: Vec2; screen: Vec2; started: boolean; from: Quad; quad: Quad }
  | { kind: 'tilt'; handle: HandleId; rect: Rect; ids: string[]; key: string; start: Vec2; screen: Vec2; started: boolean; from: Matrix; matrix: Matrix; applied: Matrix }
  | { kind: 'skew'; handle: HandleId; box: OrientedBox; ids: string[]; key: string; start: Vec2; screen: Vec2; started: boolean; applied: Matrix };

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The box the widget sits beside and distorts: the ink of text, so it stays put between modes and hugs the letters, not their line box. */
function workBox(host: ToolHost, ids: readonly string[]): Rect | null {
  if (!host.space || ids.length === 0) return null;
  return selectionBounds(host.space, ids, { ink: true });
}

/** Where the four mode buttons sit: a column to the right of the selection's box, in screen pixels. */
function widgetRects(host: ToolHost, bounds: Rect): Array<{ mode: FreeTransformMode; x: number; y: number }> {
  const s = toScreenRect(bounds, host.view.zoom, host.view.panX, host.view.panY);
  return MODES.map((mode, i) => ({ mode, x: s.maxX + 16, y: s.minY + i * (BUTTON + GAP) }));
}

const quadCorners = (q: Quad): [Vec2, Vec2, Vec2, Vec2] => [q.nw, q.ne, q.se, q.sw];

const mapRect = (rect: Rect, m: Matrix): Quad => {
  const q = rectQuad(rect);
  return { nw: applyToPoint(m, q.nw), ne: applyToPoint(m, q.ne), se: applyToPoint(m, q.se), sw: applyToPoint(m, q.sw) };
};

const quadBounds = (q: Quad): Rect => {
  const xs = quadCorners(q).map((p) => p.x);
  const ys = quadCorners(q).map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
};

const toScreen = (host: ToolHost, p: Vec2): Vec2 => ({ x: p.x * host.view.zoom + host.view.panX, y: p.y * host.view.zoom + host.view.panY });

/** The handles of a distorted box, on screen: its corners and the middle of its sides. */
function quadHandles(host: ToolHost, quad: Quad): Record<HandleId, Vec2> {
  const [nw, ne, se, sw] = quadCorners(quad).map((p) => toScreen(host, p)) as [Vec2, Vec2, Vec2, Vec2];
  const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return { nw, n: mid(nw, ne), ne, e: mid(ne, se), se, s: mid(sw, se), sw, w: mid(nw, sw) };
}

/** Perspective works on corners, the slant on sides, Free Distort on both. */
const usesHandle = (mode: FreeTransformMode, handle: HandleId): boolean => mode === 'distort' || (mode === 'perspective' ? handle.length === 2 : handle.length === 1);

function quadHandleAt(host: ToolHost, quad: Quad, mode: FreeTransformMode, screen: Vec2): HandleId | null {
  const points = quadHandles(host, quad);
  const reach = HANDLE_SIZE / 2 + 1.5;
  return HANDLE_IDS.filter((id) => usesHandle(mode, id))
    .sort((a, b) => b.length - a.length) // corners win on tiny boxes
    .find((id) => Math.abs(screen.x - points[id].x) <= reach && Math.abs(screen.y - points[id].y) <= reach) ?? null;
}

const nodesOf = (space: Space, ids: readonly string[]): Node[] => ids.map((id) => locateNode(space, id)?.node).filter((n): n is Node => !!n);

/** Same object, at most moved. */
function onlyMoved(before: Node, now: Node): boolean {
  if (before === now) return true;
  if ([0, 1, 2, 3].some((i) => before.transform[i] !== now.transform[i])) return false;
  const a = before as unknown as Record<string, unknown>;
  const b = now as unknown as Record<string, unknown>;
  return Object.keys({ ...a, ...b }).every((k) => k === 'transform' || a[k] === b[k]);
}

/** The newest remembered box that still describes the objects, carried along if they were moved since. */
function findCage(cages: readonly Cage[], space: Space, ids: readonly string[], mode: FreeTransformMode): Cage | null {
  const nodes = nodesOf(space, ids);
  if (nodes.length !== ids.length) return null;
  for (let i = cages.length - 1; i >= 0; i--) {
    const cage = cages[i] as Cage;
    if (cage.kind !== mode || cage.ids.join() !== ids.join() || !cage.nodes.every((n, k) => onlyMoved(n, nodes[k] as Node))) continue;
    if (cage.nodes.every((n, k) => n === nodes[k])) return cage;
    const bounds = selectionBounds(space, [...ids], { ink: true });
    if (!bounds) return null;
    const dx = bounds.minX - cage.bounds.minX;
    const dy = bounds.minY - cage.bounds.minY;
    const shift: Matrix = [1, 0, 0, 1, dx, dy];
    const carried = { ...cage, nodes, bounds };
    if (carried.kind === 'skew') return { ...carried, matrix: multiply(shift, carried.matrix) };
    const q = carried.quad;
    const move = (p: Vec2) => applyToPoint(shift, p);
    return { ...carried, quad: { nw: move(q.nw), ne: move(q.ne), se: move(q.se), sw: move(q.sw) } };
  }
  return null;
}

function widgetAt(host: ToolHost, bounds: Rect, screen: Vec2): FreeTransformMode | null {
  for (const b of widgetRects(host, bounds)) {
    if (screen.x >= b.x && screen.x <= b.x + BUTTON && screen.y >= b.y && screen.y <= b.y + BUTTON) return b.mode;
  }
  return null;
}

function drawGlyph(ctx: CanvasRenderingContext2D, mode: FreeTransformMode, x: number, y: number, color: string): void {
  const c = { x: x + BUTTON / 2, y: y + BUTTON / 2 };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (mode === 'constrain') {
    ctx.rect(c.x - 5, c.y - 5, 10, 10);
    ctx.moveTo(c.x - 5, c.y + 5);
    ctx.lineTo(c.x + 5, c.y - 5);
    ctx.stroke();
  } else if (mode === 'free') {
    ctx.rect(c.x - 5, c.y - 5, 10, 10);
    ctx.stroke();
    for (const [dx, dy] of [[-5, -5], [5, -5], [5, 5], [-5, 5]] as const) ctx.fillRect(c.x + dx - 1.5, c.y + dy - 1.5, 3, 3);
  } else if (mode === 'skew') {
    ctx.moveTo(c.x - 2, c.y - 5);
    ctx.lineTo(c.x + 6, c.y - 5);
    ctx.lineTo(c.x + 2, c.y + 5);
    ctx.lineTo(c.x - 6, c.y + 5);
    ctx.closePath();
    ctx.stroke();
  } else if (mode === 'perspective') {
    ctx.moveTo(c.x - 2.5, c.y - 5);
    ctx.lineTo(c.x + 2.5, c.y - 5);
    ctx.lineTo(c.x + 6, c.y + 5);
    ctx.lineTo(c.x - 6, c.y + 5);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.moveTo(c.x - 4, c.y - 6);
    ctx.lineTo(c.x + 6, c.y - 3);
    ctx.lineTo(c.x + 3, c.y + 6);
    ctx.lineTo(c.x - 6, c.y + 4);
    ctx.closePath();
    ctx.stroke();
    for (const [dx, dy] of [[-4, -6], [6, -3], [3, 6], [-6, 4]] as const) ctx.fillRect(c.x + dx - 1.5, c.y + dy - 1.5, 3, 3);
  }
  ctx.restore();
}

/**
 * Free Transform (E): the Selection's box (move, scale, rotate) plus a widget with five modes. In Free Transform
 * Ctrl on a side handle skews and Ctrl on a corner distorts; Perspective and Free Distort move the corners of the
 * box and change the geometry itself (live shapes become paths), as one undo step per drag; Slant drags a side
 * along itself. The box those three leave stays as it is until the tool is left.
 */
export function createFreeTransformTool(): Tool {
  const inner = createSelectionTool('tool-free-transform');
  let gesture: Gesture | null = null;
  let hoverCursor: string | null = null;
  const cages: Cage[] = [];
  const remember = (cage: Cage): void => {
    cages.push(cage);
    if (cages.length > MAX_CAGES) cages.shift();
  };

  /** What the current mode shows: the box its handles sit on (null in the two plain modes) and where the widget goes. */
  function shown(host: ToolHost, ids: string[]): { cage: Cage | null; quad: Quad | null; bounds: Rect } | null {
    const bounds = workBox(host, ids);
    const { space } = host;
    if (!bounds || !space) return null;
    if (currentMode === 'free' || currentMode === 'constrain') return { cage: null, quad: null, bounds };
    const cage = findCage(cages, space, ids, currentMode);
    let quad: Quad = rectQuad(bounds);
    if (cage) quad = cage.kind === 'skew' ? mapRect(cage.rect, cage.matrix) : cage.quad;
    else if (currentMode === 'skew') {
      const box = orientedBoxOf(space, ids, 0);
      if (box && box.theta !== 0) quad = mapRect(box.rect, rotation(box.theta));
    }
    if (gesture?.kind === 'quad') quad = gesture.quad;
    if (gesture?.kind === 'tilt') quad = mapRect(gesture.rect, gesture.matrix);
    return { cage, quad, bounds: quadBounds(quad) };
  }

  /** Remembers the box the drag that just ended left behind. */
  function keep(host: ToolHost, g: Extract<Gesture, { kind: 'quad' | 'tilt' }>): void {
    const { space } = host;
    const bounds = space && selectionBounds(space, g.ids, { ink: true });
    if (!space || !bounds || !g.started) return;
    const base = { ids: g.ids, nodes: nodesOf(space, g.ids), bounds };
    remember(g.kind === 'quad' ? { ...base, kind: g.mode, rect: g.rect, quad: g.quad, frozen: g.frozen } : { ...base, kind: 'skew', rect: g.rect, matrix: g.matrix });
  }

  const adjusted = (event: CanvasPointerEvent, forceShift: boolean): CanvasPointerEvent => (forceShift ? { ...event, shiftKey: true } : event);

  function startTilt(event: CanvasPointerEvent, host: ToolHost, ids: string[], bounds: Rect, handle: HandleId, cage: Cage | null): void {
    const { space } = host;
    if (!space) return;
    let rect = bounds;
    let from: Matrix = IDENTITY;
    if (cage?.kind === 'skew') ({ rect, matrix: from } = cage);
    else {
      const box = orientedBoxOf(space, ids, 0);
      if (box && box.theta !== 0) [rect, from] = [box.rect, rotation(box.theta)];
    }
    gesture = { kind: 'tilt', handle, rect, ids, key: host.gestureKey(), start: event.doc, screen: event.screen, started: false, from, matrix: from, applied: IDENTITY };
  }

  function dragTilt(event: CanvasPointerEvent, host: ToolHost, g: Extract<Gesture, { kind: 'tilt' }>): void {
    const { session, space } = host;
    if (!session || !space) return;
    if (!g.started && dragged(event.screen, g.screen)) g.started = true;
    if (!g.started) return;
    // The drag is read in the box's own axes, where the slant is a plain shear of its upright rectangle.
    const back = invert(g.from);
    const linear = invert([g.from[0], g.from[1], g.from[2], g.from[3], 0, 0]);
    if (!back || !linear) return;
    const local = applyToPoint(linear, { x: event.doc.x - g.start.x, y: event.doc.y - g.start.y });
    const shear = skewFromHandle(g.handle, g.rect, local, 0);
    if (!shear) return;
    g.matrix = multiply(g.from, shear);
    const total = multiply(g.matrix, back);
    session.run(transformNodesScaling(space.id, g.ids, stepBetween(total, g.applied), host.scaleStrokes, g.key));
    g.applied = total;
  }

  function startDistort(event: CanvasPointerEvent, host: ToolHost, mode: 'distort' | 'perspective', ids: string[], bounds: Rect, handle: HandleId, cage: Cage | null = null): void {
    const { space } = host;
    if (!space) return;
    // A remembered box goes on from its corners, distorting the same originals.
    const previous = cage?.kind === mode ? cage : null;
    if (!previous && !isDistortable(nodesOf(space, ids))) {
      void host.confirm({ title: t('freeTransform.cannotDistort'), buttons: [{ id: 'ok', label: t('dialog.ok'), variant: 'primary' }] });
      gesture = { kind: 'widget' };
      return;
    }
    const rect = previous && previous.kind !== 'skew' ? previous.rect : (selectionBounds(space, ids, { ink: true }) ?? bounds);
    const frozen = previous && previous.kind !== 'skew' ? previous.frozen : space;
    const from = previous && previous.kind !== 'skew' ? previous.quad : rectQuad(rect);
    gesture = { kind: 'quad', mode, handle, rect, ids, frozen, key: host.gestureKey(), start: event.doc, screen: event.screen, started: false, from, quad: from };
  }

  function dragDistort(event: CanvasPointerEvent, host: ToolHost, g: Extract<Gesture, { kind: 'quad' }>): void {
    const { session, space } = host;
    if (!session || !space) return;
    if (!g.started && dragged(event.screen, g.screen)) g.started = true;
    if (!g.started) return;
    let delta: Vec2 = { x: event.doc.x - g.start.x, y: event.doc.y - g.start.y };
    if (event.shiftKey && g.mode === 'distort') delta = constrainTo45(delta);
    g.quad = dragQuad(g.mode, g.handle, g.from, delta);
    const map = quadMapper(g.rect, g.quad, g.mode === 'perspective' ? 'perspective' : 'free');
    // Always distort from the objects as they were when the drag began, never step by step.
    const mode = g.mode === 'perspective' ? 'perspective' : 'free';
    const nodes = map ? distortNodes(g.frozen, g.ids, map, { step: { rect: g.rect, quad: g.quad, mode }, newIds: session.ids }) : null;
    if (nodes) session.run(replaceNodes(space.id, nodes.map((n) => ({ id: n.id, nodes: [n] })), 'node.distort', g.key));
    host.invalidateOverlay();
  }

  function dragSkew(event: CanvasPointerEvent, host: ToolHost, g: Extract<Gesture, { kind: 'skew' }>): void {
    const { session, space } = host;
    if (!session || !space) return;
    if (!g.started && dragged(event.screen, g.screen)) g.started = true;
    if (!g.started) return;
    const from = toBoxSpace(g.box, g.start);
    const to = toBoxSpace(g.box, event.doc);
    const total = skewFromHandle(g.handle, g.box.rect, { x: to.x - from.x, y: to.y - from.y }, g.box.theta);
    if (!total) return;
    session.run(transformNodesScaling(space.id, g.ids, stepBetween(total, g.applied), host.scaleStrokes, g.key));
    g.applied = total;
  }

  function updateHover(event: CanvasPointerEvent, host: ToolHost): boolean {
    const view = shown(host, selectedTopLevel(host));
    hoverCursor = null;
    if (!view || host.options.hideEdges) return false;
    const over = widgetAt(host, view.bounds, event.screen);
    if (over) {
      hoverCursor = 'pointer';
      host.setMeasure(t(`freeTransform.${over}` as const), { x: event.screen.x + 14, y: event.screen.y + 14 });
      host.setHover(null);
      return true;
    }
    host.setMeasure(null);
    const handle = view.quad && quadHandleAt(host, view.quad, currentMode, event.screen);
    if (handle) {
      // A slanting side slides along itself.
      hoverCursor = currentMode === 'skew' ? (handle === 'n' || handle === 's' ? 'ew-resize' : 'ns-resize') : cursorForHandle(handle);
      host.setHover(null);
      return true;
    }
    return false;
  }

  return {
    id: 'tool-free-transform',
    cursor: (altKey) => (gesture?.kind === 'quad' ? 'crosshair' : gesture?.kind === 'skew' ? 'ew-resize' : (hoverCursor ?? inner.cursor(altKey))),
    wantsSpace: () => gesture?.kind === 'delegate' && (inner.wantsSpace?.() ?? false),
    gestureKeys: true,

    onActivate(host) {
      gesture = null;
      inner.onActivate?.(host);
    },

    onPointerDown(event, host) {
      const { space } = host;
      if (!space || !host.session) return;
      const ids = selectedTopLevel(host);
      const view = shown(host, ids);
      const bounds = view?.bounds;

      if (view && bounds && !host.options.hideEdges && event.clickCount < 2) {
        const over = widgetAt(host, bounds, event.screen);
        if (over) {
          currentMode = over;
          gesture = { kind: 'widget' };
          host.invalidateOverlay();
          return;
        }

        // Perspective, Free Distort and Slant have handles of their own, on the box as it was left.
        const grabbed = view.quad && quadHandleAt(host, view.quad, currentMode, event.screen);
        if (grabbed && (currentMode === 'perspective' || currentMode === 'distort')) {
          startDistort(event, host, currentMode, ids, bounds, grabbed, view.cage);
          return;
        }
        if (grabbed && currentMode === 'skew') {
          startTilt(event, host, ids, workBox(host, ids) ?? bounds, grabbed, view.cage);
          return;
        }

        const box = orientedBoxOf(space, ids, 0);
        if (box) {
          const handle = handleAt(boxScreenRect(box, host.view), toBoxScreen(box, event.screen));
          if (handle && currentMode === 'free' && event.ctrlKey) {
            if (handle.length === 1) {
              gesture = { kind: 'skew', handle, box, ids, key: host.gestureKey(), start: event.doc, screen: event.screen, started: false, applied: IDENTITY };
              return;
            }
            if (box.theta === 0) {
              startDistort(event, host, event.altKey && event.shiftKey ? 'perspective' : 'distort', ids, bounds, handle);
              return;
            }
          }
          if (handle && currentMode === 'constrain') {
            gesture = { kind: 'delegate', forceShift: true };
            inner.onPointerDown(adjusted(event, true), host);
            return;
          }
        }
      }
      gesture = { kind: 'delegate', forceShift: false };
      inner.onPointerDown(event, host);
    },

    onPointerMove(event, host) {
      const g = gesture;
      if (!g) {
        if (!updateHover(event, host)) inner.onPointerMove(event, host);
        return;
      }
      if (g.kind === 'widget') return;
      if (g.kind === 'quad') dragDistort(event, host, g);
      else if (g.kind === 'skew') dragSkew(event, host, g);
      else if (g.kind === 'tilt') dragTilt(event, host, g);
      else inner.onPointerMove(adjusted(event, g.forceShift), host);
    },

    onPointerUp(event, host) {
      const g = gesture;
      gesture = null;
      if (!g || g.kind === 'widget') return;
      if (g.kind === 'quad' || g.kind === 'tilt') {
        keep(host, g);
        host.invalidateOverlay();
      } else if (g.kind === 'skew') {
        if (g.started) host.rememberTransform({ matrix: g.applied, copy: false });
      } else {
        inner.onPointerUp(adjusted(event, g.forceShift), host);
      }
    },

    onKey(key, host) {
      const g = gesture;
      if (key === 'Escape' && g && (g.kind === 'quad' || g.kind === 'skew' || g.kind === 'tilt')) {
        if (g.started) host.session?.rollback();
        gesture = null;
        host.invalidateOverlay();
        return;
      }
      inner.onKey?.(key, host);
    },

    onKeyDown: (event, host) => inner.onKeyDown?.(event, host) ?? false,
    onKeyUp: (key, host) => inner.onKeyUp?.(key, host),
    onLeave(host) {
      hoverCursor = null;
      inner.onLeave?.(host);
    },

    cancel(host) {
      const g = gesture;
      if (g && (g.kind === 'quad' || g.kind === 'skew' || g.kind === 'tilt') && g.started) host.session?.rollback();
      gesture = null;
      hoverCursor = null;
      inner.cancel?.(host);
    },

    drawOverlay(ctx, host, theme) {
      const view = shown(host, selectedTopLevel(host));
      if (!view?.quad) inner.drawOverlay?.(ctx, host, theme);
      if (!view || host.options.hideEdges) return;
      const { quad, bounds } = view;

      if (quad) {
        const crisp = (p: Vec2): Vec2 => ({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 });
        const handles = quadHandles(host, quad);
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = theme.accent;
        ctx.beginPath();
        [handles.nw, handles.ne, handles.se, handles.sw].map(crisp).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (const id of HANDLE_IDS.filter((h) => usesHandle(currentMode, h))) {
          const p = crisp(handles[id]);
          ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
          ctx.strokeRect(p.x - 3, p.y - 3, 6, 6);
        }
        ctx.restore();
      }

      for (const b of widgetRects(host, bounds)) {
        const active = b.mode === currentMode;
        ctx.save();
        ctx.fillStyle = active ? theme.accent : 'rgba(30,30,32,0.92)';
        ctx.strokeStyle = active ? theme.accent : 'rgba(160,160,165,0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(b.x + 0.5, b.y + 0.5, BUTTON, BUTTON, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawGlyph(ctx, b.mode, b.x, b.y, '#ffffff');
      }
    },
  };
}
