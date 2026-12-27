import { cutPath, selectOnly, splitPaths } from '../../core';
import { anchorAt, framesNear, segmentAt, selectedFrames } from './pathHits';
import type { Tool, ToolHost } from './types';

/**
 * Scissors (C): a click on a segment or an anchor cuts the path there, leaving two coincident anchors.
 * An open path becomes two; a closed one becomes one open path (specs/03 · Tijeras).
 */
export function createScissorsTool(): Tool {
  const targets = (host: ToolHost, p: { x: number; y: number }) => {
    const near = framesNear(host, p);
    const ids = new Set(near.map((f) => f.path.id));
    return [...selectedFrames(host).filter((f) => !ids.has(f.path.id)), ...near];
  };

  return {
    id: 'tool-scissors',
    cursor: () => 'crosshair',

    onPointerDown(event, host) {
      const { session, space } = host;
      if (event.button !== 0 || !session || !space) return;
      const frames = targets(host, event.doc);
      const anchor = anchorAt(host, frames, event.doc);
      const segment = anchor ? null : segmentAt(host, frames, event.doc);
      const hit = anchor?.frame ?? segment?.frame;
      if (!hit) return;
      const parts = cutPath(hit.path.anchors, hit.path.closed, anchor ? { anchor: anchor.index } : { segment: (segment as NonNullable<typeof segment>).segment, t: (segment as NonNullable<typeof segment>).t });
      if (!parts) return;
      const pieces = parts.map((anchors, i) => ({ id: i === 0 ? hit.path.id : session.ids(), anchors }));
      // A compound stays selected as one object; standalone paths select every piece.
      const picked = hit.owner.type === 'compound' ? [hit.owner.id] : pieces.map((n) => n.id);
      session.run(splitPaths(space.id, [{ pathId: hit.path.id, pieces }]), selectOnly(space.id, picked));
    },

    onPointerMove(event, host) {
      host.setHover(host.hitAt(event.doc));
    },
    onPointerUp() {},
    onLeave(host) {
      host.setHover(null);
    },
  };
}
