// Where a node that is dragged over the drawn map would go: on a node, to become its last child, or
// between two siblings, to take that place. The places are those of the layout before the drag.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { moveNode } from './edits';
import type { MindMapLayout } from './layout';
import type { MindMap, MindMapNode } from './model';
import { allIds, findNode } from './tree';

/** How far above the first sibling and below the last one a place between them is still meant. */
const REACH = 24;

export interface DropPlace {
  /** The new parent, and the place among its children without the dragged node. */
  readonly parent: string;
  readonly place: number;
  /**
   * What shows the place: the parent itself for a node dropped on it, else the sibling the dragged
   * node is put before or after.
   */
  readonly mark: { readonly id: string; readonly at: 'on' | 'before' | 'after' };
}

/** Whether the point lies in the box; a node without one, in a folded branch, holds none. */
const holds = (box: Rect | undefined, at: Point): boolean =>
  !!box &&
  at.x >= box.x &&
  at.x <= box.x + box.width &&
  at.y >= box.y &&
  at.y <= box.y + box.height;

/**
 * Where the node `id` goes when it is let go at `at`. Nothing where that changes nothing: away from
 * every node and place, on its own branch, where it already is, for the root, and where the branch
 * would get too deep.
 */
export function dropPlaceOf(
  mindMap: MindMap,
  { elements }: Pick<MindMapLayout, 'elements'>,
  id: string,
  at: Point,
): DropPlace | undefined {
  const dragged = findNode(mindMap.root, id);
  if (!dragged?.parent) return undefined;
  const own = allIds(dragged.node);
  if ([...own].some((one) => holds(elements.get(one), at))) return undefined;
  const under = [...allIds(mindMap.root)].find((one) => holds(elements.get(one), at));
  const found =
    under === undefined
      ? between(mindMap, elements, dragged.node, at)
      : {
          parent: under,
          place: findNode(mindMap.root, under)!.node.children.filter((c) => c !== dragged.node)
            .length,
          mark: { id: under, at: 'on' as const },
        };
  if (!found || moveNode(mindMap, id, found.parent, found.place) === mindMap) return undefined;
  return found;
}

/** The place between siblings at the point; where two columns reach there, that of the nearer node. */
function between(
  mindMap: MindMap,
  elements: ReadonlyMap<string, Rect>,
  dragged: MindMapNode,
  at: Point,
): DropPlace | undefined {
  let best: { distance: number; found: DropPlace } | undefined;
  const middle = ({ x, width }: Rect) => x + width / 2;
  const center = middle(elements.get(mindMap.root.id)!);
  const visit = (parent: MindMapNode) => {
    const others = parent.children.filter((child) => child !== dragged);
    // The children of a folded node are not drawn, so there is no place between them.
    const drawn = others.filter((child) => elements.has(child.id));
    // The children of the root lie in a column on each side of it.
    for (const left of [true, false]) {
      const column = drawn.filter((c) => middle(elements.get(c.id)!) < center === left);
      if (column.length === 0) continue;
      const boxes = column.map((child) => elements.get(child.id)!);
      const from = Math.min(...boxes.map((b) => b.x));
      const to = Math.max(...boxes.map((b) => b.x + b.width));
      if (at.x < from || at.x > to) continue;
      for (let slot = 0; slot <= column.length; slot++) {
        const above = boxes[slot - 1];
        const below = boxes[slot];
        const top = above ? above.y + above.height : below!.y - REACH;
        const bottom = below ? below.y : top + REACH;
        if (at.y < top || at.y > bottom) continue;
        const distance = Math.min(above ? at.y - top : Infinity, below ? bottom - at.y : Infinity);
        if (best && best.distance <= distance) continue;
        const next = column[slot];
        const sibling = next ?? column[slot - 1]!;
        best = {
          distance,
          found: {
            parent: parent.id,
            place: others.indexOf(sibling) + (next ? 0 : 1),
            mark: { id: sibling.id, at: next ? 'before' : 'after' },
          },
        };
      }
    }
    parent.children.forEach((child) => {
      if (child !== dragged) visit(child);
    });
  };
  visit(mindMap.root);
  return best?.found;
}
