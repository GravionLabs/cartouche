// Boxes to stand for the layout in the specs of the edits.

import type { Rect } from '@gravionlabs/cartouche-format';
import type { Flowchart } from './model';

/**
 * A box of 160 by 60 per node, at its position or else in a column far to the left. A group others
 * lie in covers them.
 */
export function boxes({ nodes }: Flowchart): ReadonlyMap<string, Rect> {
  const rects = new Map<string, Rect>();
  nodes.forEach((node, i) => {
    const { x, y } = node.position ?? { x: -1000, y: i * 100 };
    rects.set(node.id, { x, y, width: 160, height: 60 });
  });
  const cover = (id: string, seen: ReadonlySet<string>): Rect => {
    const inside = nodes
      .filter((n) => n.parent === id && !seen.has(n.id))
      .map((n) => cover(n.id, new Set([...seen, n.id])));
    if (inside.length === 0) return rects.get(id)!;
    const x = Math.min(...inside.map((r) => r.x));
    const y = Math.min(...inside.map((r) => r.y));
    return {
      x,
      y,
      width: Math.max(...inside.map((r) => r.x + r.width)) - x,
      height: Math.max(...inside.map((r) => r.y + r.height)) - y,
    };
  };
  for (const { id } of nodes) rects.set(id, cover(id, new Set([id])));
  return rects;
}
