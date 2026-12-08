import { createGroup } from '../model/factory';
import type { IdGenerator } from '../model/ids';
import type { CompoundNode, GroupNode, Node, PathNode, TextNode } from '../model/types';
import { glyphSubPaths, textGeometry } from './geometry';

type TextMatrix = [number, number, number, number, number, number];

/**
 * The text as shapes: a group with one compound path per character (the counters of "o", "a"… are holes),
 * painted like the text, plus underline/strikethrough as rectangles. The group takes the text's transform.
 */
export function outlineText(source: TextNode, newIds: IdGenerator): GroupNode {
  const node = JSON.parse(JSON.stringify(source)) as TextNode;
  const geometry = textGeometry(node);
  const placed = geometry.pathGlyphs ?? (geometry.layout?.glyphs ?? []).map((glyph) => ({ glyph, matrix: undefined as TextMatrix | undefined }));
  const children: Node[] = [];
  for (const { glyph, matrix } of placed) {
    const subs = glyphSubPaths(glyph, matrix);
    if (subs.length === 0) continue;
    const paths: PathNode[] = subs.map((sp) => ({
      id: newIds(),
      type: 'path',
      visible: true,
      locked: false,
      transform: [1, 0, 0, 1, 0, 0],
      appearance: { items: [] },
      opacity: 1,
      blendMode: 'normal',
      closed: sp.closed,
      anchors: sp.anchors,
    }));
    const compound: CompoundNode = {
      id: newIds(),
      type: 'compound',
      visible: true,
      locked: false,
      transform: [1, 0, 0, 1, 0, 0],
      appearance: JSON.parse(JSON.stringify(node.appearance)) as CompoundNode['appearance'],
      opacity: 1,
      blendMode: 'normal',
      children: paths,
      fillRule: 'nonzero',
    };
    children.push(compound);
  }
  // Decorations (underline, strikethrough) follow the glyphs as plain filled rectangles.
  if (!geometry.pathGlyphs) {
    for (const deco of geometry.layout?.decorations ?? []) {
      const y0 = deco.y - deco.thickness / 2;
      const y1 = deco.y + deco.thickness / 2;
      const corner = (x: number, y: number) => ({ p: { x, y }, in: null, out: null, kind: 'corner' as const });
      children.push({
        id: newIds(),
        type: 'path',
        visible: true,
        locked: false,
        transform: [1, 0, 0, 1, 0, 0],
        appearance: JSON.parse(JSON.stringify(node.appearance)) as PathNode['appearance'],
        opacity: 1,
        blendMode: 'normal',
        closed: true,
        anchors: [corner(deco.x0, y0), corner(deco.x1, y0), corner(deco.x1, y1), corner(deco.x0, y1)],
      });
    }
  }
  return { ...createGroup(newIds, children as GroupNode['children']), transform: [...node.transform] as GroupNode['transform'], opacity: node.opacity, blendMode: node.blendMode, name: node.name ?? 'Texto' };
}

/**
 * Outlines for text that stays editable (distorted text): the group carries the text's whole appearance, so its fills,
 * strokes and effects stay editable in Apariencia and act on the whole word, while the shapes inside are unpainted.
 */
export function outlineWarpedText(source: TextNode, newIds: IdGenerator): GroupNode {
  const group = outlineText(source, newIds);
  const bare = (node: Node): Node => {
    const children = 'children' in node && Array.isArray(node.children) ? (node.children as Node[]).map(bare) : undefined;
    return { ...node, appearance: { items: [] }, ...(children ? { children } : {}) } as Node;
  };
  return { ...group, children: group.children.map(bare) as GroupNode['children'], appearance: JSON.parse(JSON.stringify(source.appearance)) as GroupNode['appearance'] };
}
