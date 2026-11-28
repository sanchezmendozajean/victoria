import type { Draft } from 'immer';
import { copyArtboard } from '../model/artboardLayout';
import { createLayer, createSpace } from '../model/factory';
import { arrangeBoards, artworkBounds, artworkOnBoard, topLevelNodes, type ArrangeOptions } from '../model/artboardLayout';
import { frameOf } from '../geometry/world';
import { cloneNodes } from '../model/clone';
import type { IdGenerator } from '../model/ids';
import { multiply, translation } from '../model/matrix';
import type { Artboard, Document, Node, Space } from '../model/types';
import { deepClone } from '../model/deepClone';
import { combineCommands, type Command } from './command';
import { addNode, duplicateNodes, moveNodesToNewSpace, moveNodesToSpace, transformNodes, translateNodes } from './node';

const findSpace = (d: Draft<Document>, id: string) => d.spaces.find((s) => s.id === id);

export const addArtboard = (spaceId: string, artboard: Artboard, index?: number): Command => ({
  label: 'artboard.add',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    space.artboards.splice(index ?? space.artboards.length, 0, artboard);
  },
});

/** A Space keeps at least one artboard (as in Illustrator): removing the last one does nothing. */
export const removeArtboard = (spaceId: string, artboardId: string): Command => ({
  label: 'artboard.remove',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space || space.artboards.length <= 1) return;
    space.artboards = space.artboards.filter((a) => a.id !== artboardId);
  },
});

export type ArtboardPatch = Partial<Omit<Artboard, 'id'>>;

/** Moves, resizes, renames… Pass `mergeKey` while dragging so the gesture is a single undo step. */
export const updateArtboard = (spaceId: string, artboardId: string, patch: ArtboardPatch, mergeKey?: string): Command => ({
  label: 'artboard.update',
  spaceId,
  ...(mergeKey ? { mergeKey: `artboard.update:${artboardId}:${mergeKey}` } : {}),
  apply: (d) => {
    const artboard = findSpace(d, spaceId)?.artboards.find((a) => a.id === artboardId);
    if (artboard) Object.assign(artboard, patch);
  },
});

/** The order of artboards drives export and print order. */
export const reorderArtboard = (spaceId: string, artboardId: string, toIndex: number): Command => ({
  label: 'artboard.reorder',
  spaceId,
  apply: (d) => {
    const space = findSpace(d, spaceId);
    if (!space) return;
    const from = space.artboards.findIndex((a) => a.id === artboardId);
    if (from === -1) return;
    const target = Math.max(0, Math.min(toIndex, space.artboards.length - 1));
    if (target === from) return;
    const [moved] = space.artboards.splice(from, 1);
    space.artboards.splice(target, 0, moved as Draft<Artboard>);
  },
});

/**
 * Lays the artboards of a Space out in a grid (list order). With `moveArtwork` each board carries the objects
 * on it, as the Artboard tool does. Null when nothing would move.
 */
export const arrangeArtboards = (space: Space, options: ArrangeOptions, moveArtwork: boolean): Command | null => {
  const targets = arrangeBoards(space.artboards, options);
  // Decide who owns each object before anything moves, so overlapping boards never move it twice.
  const taken = new Set<string>();
  const commands: Command[] = [];
  for (const board of space.artboards) {
    const to = targets.get(board.id);
    if (!to || (to.x === board.x && to.y === board.y)) continue;
    commands.push(updateArtboard(space.id, board.id, { x: to.x, y: to.y }));
    if (!moveArtwork) continue;
    const ids = artworkOnBoard(space, board).filter((id) => !taken.has(id));
    for (const id of ids) taken.add(id);
    if (ids.length > 0) commands.push(transformNodes(space.id, ids, translation(to.x - board.x, to.y - board.y)));
  }
  return commands.length > 0 ? combineCommands('artboard.arrange', commands) : null;
};

/** Resizes an artboard to the visual bounds of the given objects (all visible artwork when `nodes` is null). */
export const fitArtboardToArtwork = (space: Space, artboardId: string, nodes: readonly Node[] | null): Command | null => {
  const b = artworkBounds(space, nodes ?? topLevelNodes(space));
  if (!b) return null;
  const w = Math.max(1, b.maxX - b.minX);
  const h = Math.max(1, b.maxY - b.minY);
  return combineCommands('artboard.fit', [updateArtboard(space.id, artboardId, { x: b.minX, y: b.minY, w, h })]);
};

/**
 * Adds `copy` as a duplicate of the artboard `sourceId` (right after it, or at `index`) and, with `withArtwork`,
 * a clone of the objects on the source moved by the offset between both boards. One undoable command;
 * `artworkIds` are the ids of the clones (top level), so a gesture can keep moving them.
 */
export function duplicateArtboard(space: Space, sourceId: string, copy: Artboard, ids: IdGenerator, withArtwork: boolean, index?: number): { command: Command; artworkIds: string[] } | null {
  const source = space.artboards.find((a) => a.id === sourceId);
  if (!source) return null;
  const commands: Command[] = [addArtboard(space.id, copy, index ?? space.artboards.indexOf(source) + 1)];
  let artworkIds: string[] = [];
  if (withArtwork) {
    const originals = artworkOnBoard(space, source);
    const nodes = originals.flatMap((id): Node[] => {
      const node = frameOf(space, id)?.node;
      return node ? [node] : [];
    });
    if (nodes.length > 0) {
      const clones = cloneNodes(nodes, ids);
      artworkIds = clones.map((c) => c.id);
      commands.push(duplicateNodes(space.id, nodes.map((n) => n.id), clones, translation(copy.x - source.x, copy.y - source.y)));
    }
  }
  return { command: combineCommands('artboard.duplicate', commands), artworkIds };
}

/** Where an artboard is sent: another Space of the document, or a new one (named and numbered by the caller). */
export type ArtboardTarget = { spaceId: string } | { newSpace: { name: string; layerName: string; order: number } };

/**
 * "Enviar a un Espacio": copies or moves an artboard (with the artwork on it when `withArtwork`) to another Space, as one
 * undoable step. In an existing Space the board lands to the right of its last board (the artwork keeps its place on it);
 * in a new Space it keeps its coordinates. A Space keeps at least one artboard, so the last board cannot be moved away.
 * Moving takes the board and its artwork out of the source Space; copying leaves them there.
 */
export function sendArtboardToSpace(
  document: { spaces: readonly Space[] },
  fromSpaceId: string,
  artboardId: string,
  target: ArtboardTarget,
  mode: 'copy' | 'move',
  withArtwork: boolean,
  ids: IdGenerator,
): { command: Command; artboardId: string; spaceId: string | null } | null {
  const source = document.spaces.find((s) => s.id === fromSpaceId);
  const board = source?.artboards.find((a) => a.id === artboardId);
  if (!source || !board) return null;
  if (mode === 'move' && source.artboards.length <= 1) return null;
  const existing = 'spaceId' in target ? document.spaces.find((s) => s.id === target.spaceId) : null;
  if ('spaceId' in target && (!existing || existing.id === source.id)) return null;
  const last = existing?.artboards[existing.artboards.length - 1];
  const at = existing ? { x: (last ? last.x + last.w : board.x) + (last ? 40 : 0), y: board.y } : { x: board.x, y: board.y };
  const placed: Artboard = mode === 'copy' ? copyArtboard(board, ids(), board.name, at) : { ...deepClone(board), x: at.x, y: at.y };
  const dx = at.x - board.x;
  const dy = at.y - board.y;
  const artworkIds = withArtwork ? artworkOnBoard(source, board) : [];
  const nodes = artworkIds.flatMap((id): Node[] => {
    const node = frameOf(source, id)?.node;
    return node ? [node] : [];
  });
  const clones = mode === 'copy' ? cloneNodes(nodes, ids).map((c) => (dx || dy ? { ...c, transform: multiply(translation(dx, dy), c.transform) } : c)) : [];
  const commands: Command[] = [];

  if (existing) {
    const layer = existing.layers[0];
    if (!layer) return null;
    if (mode === 'move') {
      commands.push(moveNodesToSpace(source.id, artworkIds, existing.id, layer.id));
      if (dx || dy) commands.push(translateNodes(existing.id, new Map(artworkIds.map((id) => [id, { x: dx, y: dy }])), 'artboard.send'));
      commands.push(removeArtboard(source.id, board.id));
    }
    commands.push(addArtboard(existing.id, placed));
    if (mode === 'copy') for (const clone of clones) commands.push(addNode(existing.id, layer.id, clone));
    return { command: combineCommands('artboard.send', commands), artboardId: placed.id, spaceId: existing.id };
  }

  if (!('newSpace' in target)) return null;
  const space = createSpace(ids, { name: target.newSpace.name, order: target.newSpace.order, artboards: [placed], layers: [createLayer(ids, target.newSpace.layerName)] });
  if (mode === 'move') {
    commands.push(moveNodesToNewSpace(source.id, artworkIds, space), removeArtboard(source.id, board.id));
  } else {
    // The new Space is added without becoming the active one, as "Mover a Espacio… › Nuevo Espacio…" does.
    commands.push({
      label: 'space.add',
      spaceId: space.id,
      apply: (d) => {
        const draft = deepClone({ ...space, layers: space.layers.map((l, i) => (i === 0 ? { ...l, children: clones } : l)) }) as Draft<Space>;
        d.spaces.push(draft);
        d.spaces.forEach((sp, i) => (sp.order = i));
      },
    });
  }
  return { command: combineCommands('artboard.send', commands), artboardId: placed.id, spaceId: space.id };
}
