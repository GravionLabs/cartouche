// A stand-in for the layout, which C4 diagrams do not have yet: every element is a box of one size
// at its position, or in a row for one without; a boundary encloses what lies in it.

import { nestingOf, type Rect, unionRects } from '@gravionlabs/cartouche-format';
import type { C4Diagram, C4Element } from './model';

export const BOX = { width: 100, height: 60 };

export function boxes(diagram: C4Diagram): ReadonlyMap<string, Rect> {
  const nesting = nestingOf(diagram.elements);
  const rects = new Map<string, Rect>();
  let unplaced = 0;
  const place = ({ id, position }: C4Element): Rect => {
    const inside = nesting.childrenOf.get(id);
    const { x, y } = position ?? { x: unplaced * 150, y: 1000 };
    let rect: Rect = { x, y, ...BOX };
    if (inside) {
      const around = unionRects(inside.map(place));
      rect = {
        x: around.x - 10,
        y: around.y - 30,
        width: around.width + 20,
        height: around.height + 40,
      };
    } else if (!position) unplaced += 1;
    rects.set(id, rect);
    return rect;
  };
  nesting.roots.forEach(place);
  return rects;
}
