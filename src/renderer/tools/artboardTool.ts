import {
  addArtboard,
  combineCommands,
  copyArtboard,
  createArtboard,
  duplicateArtboard,
  artworkOnBoard,
  artworkRect,
  removeArtboard,
  transformNodes,
  translation,
  updateArtboard,
  type Artboard,
  type Command,
  type Space,
  type Vec2,
} from '../../core';
import { useUi } from '../app/store';
import { getPreferences } from '../prefs/preferences';
import { t } from '../i18n';
import { HANDLE_IDS, type HandleId } from './boxGeometry';
import { snapDraggedEdges } from './shared';
import type { Tool, ToolHost } from './types';

const GRAB = 7; // screen px
const SQUARE = 6;
const MIN_SIZE = 1; // pt
const MIN_NEW = 4; // screen px: smaller drags are clicks

const CURSORS: Record<HandleId, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

type Rect = Pick<Artboard, 'x' | 'y' | 'w' | 'h'>;

function spots(r: Rect): Record<HandleId, Vec2> {
  const { x, y, w, h } = r;
  return {
    nw: { x, y },
    n: { x: x + w / 2, y },
    ne: { x: x + w, y },
    e: { x: x + w, y: y + h / 2 },
    se: { x: x + w, y: y + h },
    s: { x: x + w / 2, y: y + h },
    sw: { x, y: y + h },
    w: { x, y: y + h / 2 },
  };
}

/** The rectangle after pulling `handle` to `p` (Shift keeps the proportions of the starting one). */
export function resizeRect(start: Rect, handle: HandleId, p: Vec2, keepRatio: boolean): Rect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (handle.includes('w')) left = Math.min(p.x, right - MIN_SIZE);
  if (handle.includes('e')) right = Math.max(p.x, left + MIN_SIZE);
  if (handle.includes('n')) top = Math.min(p.y, bottom - MIN_SIZE);
  if (handle.includes('s')) bottom = Math.max(p.y, top + MIN_SIZE);
  if (keepRatio && handle.length === 2) {
    const ratio = start.w / start.h;
    const w = right - left;
    const h = bottom - top;
    const scale = Math.max(w / start.w, h / start.h);
    const nw = start.w * scale;
    const nh = nw / ratio;
    if (handle.includes('w')) left = right - nw;
    else right = left + nw;
    if (handle.includes('n')) top = bottom - nh;
    else bottom = top + nh;
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

const toScreen = (host: ToolHost, p: Vec2): Vec2 => ({ x: p.x * host.view.zoom + host.view.panX, y: p.y * host.view.zoom + host.view.panY });

function activeBoard(host: ToolHost): Artboard | null {
  const space = host.space;
  if (!space) return null;
  const id = useUi.getState().activeArtboard[space.id];
  return space.artboards.find((a) => a.id === id) ?? space.artboards[0] ?? null;
}

function handleUnder(host: ToolHost, board: Artboard, screen: Vec2): HandleId | null {
  const all = spots(board);
  for (const id of HANDLE_IDS) {
    const p = toScreen(host, all[id]);
    if (Math.abs(p.x - screen.x) <= GRAB && Math.abs(p.y - screen.y) <= GRAB) return id;
  }
  return null;
}

/** Topmost artboard under a point (later boards are drawn over earlier ones). */
export function boardAt(space: Space, p: Vec2): Artboard | null {
  for (let i = space.artboards.length - 1; i >= 0; i--) {
    const a = space.artboards[i] as Artboard;
    if (p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h) return a;
  }
  return null;
}

type State =
  | { kind: 'move'; id: string; start: Rect; from: Vec2; content: string[]; applied: Vec2; key: string; fit: Rect | null; copied: boolean; moved: boolean }
  | { kind: 'resize'; id: string; handle: HandleId; start: Rect; key: string }
  | { kind: 'create'; id: string; from: Vec2; fromScreen: Vec2; key: string; fit: Rect | null }
  | null;

/** Visual bounds (stroke included) of the top-level object under the cursor, as Illustrator fits an artboard to it. */
function objectBoundsAt(host: ToolHost, p: Vec2): Rect | null {
  const space = host.space;
  const hit = host.hitTest(p)[0];
  if (!space || !hit) return null;
  const b = artworkRect(space, hit.ancestors[0] ?? hit.node);
  return b ? { x: b.minX, y: b.minY, w: Math.max(MIN_SIZE, b.maxX - b.minX), h: Math.max(MIN_SIZE, b.maxY - b.minY) } : null;
}

/** The next free name "Mesa n". */
const nextName = (space: Space) => t('doc.defaultArtboard', { n: space.artboards.length + 1 });

/** Adds a copy of `board` (with its artwork when the toggle is on), makes it the active one and returns it with the clones to keep dragging. */
function copyBoard(host: ToolHost, board: Artboard): { board: Artboard; content: string[] } | null {
  const { session, space } = host;
  if (!session || !space) return null;
  const copy = copyArtboard(board, session.ids(), nextName(space));
  const duplicated = duplicateArtboard(space, board.id, copy, session.ids, getPreferences().moveArtworkWithArtboard);
  if (!duplicated) return null;
  session.run(duplicated.command);
  useUi.getState().setActiveArtboard(space.id, copy.id);
  return { board: copy, content: duplicated.artworkIds };
}

/**
 * Mesa de trabajo (Mayús+O): drag on empty canvas draws a new artboard, a click on an object makes an artboard fitted to it (stroke included), a click on an artboard activates it, handles resize the
 * active one, dragging inside moves it with the artwork on it unless the "move artwork with artboard" toggle is off (Alt copies the artboard, with its artwork under the same toggle), Delete removes it, Escape leaves.
 */
export function createArtboardTool(): Tool {
  let state: State = null;
  let hover: string | null = null;

  return {
    id: 'tool-artboard',
    cursor: () => hover ?? 'crosshair',

    onPointerDown(event, host) {
      const { session, space } = host;
      if (!session || !space || event.button !== 0) return;
      const ui = useUi.getState();
      const current = activeBoard(host);
      const handle = current ? handleUnder(host, current, event.screen) : null;
      if (current && handle) {
        state = { kind: 'resize', id: current.id, handle, start: { x: current.x, y: current.y, w: current.w, h: current.h }, key: host.gestureKey() };
        return;
      }
      const hit = boardAt(space, event.doc);
      if (hit) {
        ui.setActiveArtboard(space.id, hit.id);
        let target = hit;
        // The artwork that travels with the board: the clones for Alt (a copy), the objects on it for a plain move.
        let content: string[] = getPreferences().moveArtworkWithArtboard && !event.altKey ? artworkOnBoard(space, hit) : [];
        let copied = false;
        if (event.altKey) {
          const copy = copyBoard(host, hit);
          if (copy) {
            content = copy.content;
            target = copy.board;
            copied = true;
          }
        }
        const start = { x: target.x, y: target.y, w: target.w, h: target.h };
        state = { kind: 'move', id: target.id, start, from: event.doc, content, applied: { x: 0, y: 0 }, key: host.gestureKey(), fit: event.altKey ? null : objectBoundsAt(host, event.doc), copied, moved: false };
        host.invalidateOverlay();
        return;
      }
      state = { kind: 'create', id: '', from: event.doc, fromScreen: event.screen, key: host.gestureKey(), fit: objectBoundsAt(host, event.doc) };
    },

    onPointerMove(event, host) {
      const { session, space } = host;
      if (!session || !space) return;
      if (!state) {
        const current = activeBoard(host);
        const over = current ? handleUnder(host, current, event.screen) : null;
        hover = over ? CURSORS[over] : boardAt(space, event.doc) ? 'move' : null;
        return;
      }
      if (state.kind === 'resize') {
        // The edge the handle drags snaps to guides, the grid, other artboards and the artwork (not to this artboard's own old edges).
        const axes = { x: state.handle.includes('e') || state.handle.includes('w'), y: state.handle.includes('n') || state.handle.includes('s') };
        const to = snapDraggedEdges(host, event.doc, axes, new Set(), state.id);
        const next = resizeRect(state.start, state.handle, to, event.shiftKey);
        session.run(updateArtboard(space.id, state.id, next, state.key));
      } else if (state.kind === 'move') {
        // Alt pressed in the middle of the drag: the board goes back to where it was and a copy is dragged instead (as in Illustrator).
        if (event.altKey && !state.copied) {
          const movedId = state.id;
          const original = space.artboards.find((a) => a.id === movedId);
          if (state.moved) session.rollback();
          const fresh = host.space?.artboards.find((a) => a.id === movedId) ?? original;
          const copy = fresh ? copyBoard(host, fresh) : null;
          if (copy) {
            state = { ...state, id: copy.board.id, start: { x: copy.board.x, y: copy.board.y, w: copy.board.w, h: copy.board.h }, content: copy.content, applied: { x: 0, y: 0 }, key: host.gestureKey(), fit: null, copied: true, moved: false };
          }
        }
        const dx = event.doc.x - state.from.x;
        const dy = event.doc.y - state.from.y;
        const commands: Command[] = [updateArtboard(space.id, state.id, { x: state.start.x + dx, y: state.start.y + dy }, state.key)];
        const step = { x: dx - state.applied.x, y: dy - state.applied.y };
        if (state.content.length > 0 && (step.x !== 0 || step.y !== 0)) commands.push(transformNodes(space.id, state.content, translation(step.x, step.y)));
        session.run(combineCommands('artboard.update', commands));
        state.applied = { x: dx, y: dy };
        state.moved = true;
      } else {
        const dragged = Math.hypot(event.screen.x - state.fromScreen.x, event.screen.y - state.fromScreen.y) >= MIN_NEW;
        if (!dragged && !state.id) return;
        const x = Math.min(state.from.x, event.doc.x);
        const y = Math.min(state.from.y, event.doc.y);
        const w = Math.max(MIN_SIZE, Math.abs(event.doc.x - state.from.x));
        const h = Math.max(MIN_SIZE, Math.abs(event.doc.y - state.from.y));
        if (!state.id) {
          const board = createArtboard(session.ids, { name: nextName(space), x, y, w, h });
          session.run(addArtboard(space.id, board));
          state.id = board.id;
          useUi.getState().setActiveArtboard(space.id, board.id);
        } else {
          session.run(updateArtboard(space.id, state.id, { x, y, w, h }, state.key));
        }
      }
      host.invalidateOverlay();
    },

    onPointerUp(_event, host) {
      // A plain click on an object (no drag) makes an artboard that fits it.
      const { session, space } = host;
      const clicked = state && state.kind !== 'resize' && state.fit && ((state.kind === 'create' && !state.id) || (state.kind === 'move' && state.applied.x === 0 && state.applied.y === 0)) ? state.fit : null;
      if (session && space && clicked) {
        const board = createArtboard(session.ids, { name: nextName(space), ...clicked });
        session.run(addArtboard(space.id, board));
        useUi.getState().setActiveArtboard(space.id, board.id);
      }
      state = null;
      host.invalidateOverlay();
    },

    onKey(key, host) {
      if (key === 'Escape') {
        if (state) host.session?.rollback();
        state = null;
        host.switchTool('tool-select');
      }
    },

    onKeyDown(event, host) {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
      const { session, space } = host;
      const board = activeBoard(host);
      if (!session || !space || !board || space.artboards.length <= 1) return false;
      session.run(removeArtboard(space.id, board.id));
      useUi.getState().setActiveArtboard(space.id, space.artboards.find((a) => a.id !== board.id)?.id ?? '');
      host.invalidateOverlay();
      return true;
    },

    cancel(host) {
      if (state) host.session?.rollback();
      state = null;
    },

    drawOverlay(ctx, host, theme) {
      const board = activeBoard(host);
      if (!board) return;
      const a = toScreen(host, { x: board.x, y: board.y });
      const b = toScreen(host, { x: board.x + board.w, y: board.y + board.h });
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = theme.accent;
      ctx.fillStyle = '#ffffff';
      ctx.strokeRect(Math.floor(a.x) + 0.5, Math.floor(a.y) + 0.5, Math.round(b.x - a.x), Math.round(b.y - a.y));
      for (const id of HANDLE_IDS) {
        const p = toScreen(host, spots(board)[id]);
        ctx.fillRect(Math.floor(p.x) - SQUARE / 2 + 0.5, Math.floor(p.y) - SQUARE / 2 + 0.5, SQUARE, SQUARE);
        ctx.strokeRect(Math.floor(p.x) - SQUARE / 2 + 0.5, Math.floor(p.y) - SQUARE / 2 + 0.5, SQUARE, SQUARE);
      }
      ctx.restore();
    },
  };
}
