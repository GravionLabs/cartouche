import { NODE_COLORS, type NodeColor } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';

/**
 * The color of every branch by the id of its node: its own, else that of its nearest ancestor that
 * has one, the root included, else one of the palette by its place under the root. The root is not in
 * the map: it is no branch.
 */
export function branchColors({ root }: MindMap): ReadonlyMap<string, NodeColor> {
  const colors = new Map<string, NodeColor>();
  const paint = (node: MindMapNode, inherited: NodeColor): void => {
    const color = node.color ?? inherited;
    colors.set(node.id, color);
    for (const child of node.children) paint(child, color);
  };
  root.children.forEach((child, index) =>
    paint(child, root.color ?? NODE_COLORS[index % NODE_COLORS.length]!),
  );
  return colors;
}
