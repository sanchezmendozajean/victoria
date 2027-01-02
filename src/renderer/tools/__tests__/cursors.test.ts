import { describe, expect, it } from 'vitest';
import { ANCHOR_SNAP_CURSOR, DIRECT_ANCHOR_CURSOR, DIRECT_CURSOR, DIRECT_OVER_CURSOR, SELECT_CURSOR, SELECT_OVER_CURSOR } from '../cursors';

const svgOf = (cursor: string): string => decodeURIComponent(cursor.slice(cursor.indexOf(',') + 1, cursor.indexOf('")')));

describe('pointer cursors', () => {
  it('are crisp pixel pictures with the tip as the hotspot', () => {
    for (const c of [SELECT_CURSOR, DIRECT_CURSOR, DIRECT_ANCHOR_CURSOR]) {
      expect(c).toMatch(/^url\("data:image\/svg\+xml,.+"\) 0 0, default$/);
      expect(svgOf(c)).toContain("shape-rendering='crispEdges'");
    }
  });

  it('are 14 px wide and 18 tall (the badge one a little bigger), and the snap cursor is the white arrow', () => {
    expect(svgOf(SELECT_CURSOR)).toContain("width='14' height='18'");
    expect(svgOf(DIRECT_CURSOR)).toContain("width='14' height='18'");
    expect(svgOf(DIRECT_ANCHOR_CURSOR)).toContain("width='17' height='19'");
    expect(ANCHOR_SNAP_CURSOR).toBe(DIRECT_CURSOR);
  });

  it('the over-an-object arrows add a dot under the arrow, keeping its width', () => {
    for (const [plain, over] of [[SELECT_CURSOR, SELECT_OVER_CURSOR], [DIRECT_CURSOR, DIRECT_OVER_CURSOR]] as const) {
      expect(over).not.toBe(plain);
      expect(svgOf(over)).toContain("width='14' height='19'");
    }
  });

  it('the Selection arrow is black inside and the Direct one has a white core', () => {
    const select = svgOf(SELECT_CURSOR);
    const direct = svgOf(DIRECT_CURSOR);
    expect(select).toContain("fill='black'");
    expect(direct).toContain("fill='black'");
    expect(direct.split("fill='white'")[1]!.length).toBeGreaterThan(select.split("fill='white'")[1]!.length);
  });
});
