// The lines between elements that may lie in others, for the kinds in which a line that runs behind an
// element would read as one that ends there.

import type { Nestable } from '@gravionlabs/cartouche-format';
import { around } from '../route/detour';
import { RectIndex } from '../route/rect-index';
import type { Link } from '../route/straight';
import { moveApart } from './apart';
import { drawNestedLines, type LinkLabel, type NestedLines, type RoutedLink } from './lines';

/**
 * As `drawNestedLines`, with lines that go around the elements in their way where there is a way, and
 * that do not run on one another.
 */
export function drawDetouredLines<E extends Nestable, L extends Link>(
  diagram: Omit<NestedLines<E, L>, 'keepApart'>,
  {
    sideways,
    detourPast,
  }: {
    /** For a diagram that runs to the left or right. */
    readonly sideways: boolean;
    /**
     * `cardIndex`, for a line that enters or leaves an element to cross its heading rather than go
     * around. Passed in, so that it is only in the bundles of the kinds that use it.
     */
    readonly detourPast?: typeof cardIndex;
  },
): { readonly lines: readonly RoutedLink<L>[]; readonly labels: readonly LinkLabel[] } {
  const inWayFor = detourPast?.(diagram);
  return drawNestedLines({
    ...diagram,
    keepApart: (lines, rects, ends) => {
      const detoured = lines.map((line) => {
        // A loop, and a line between an element and one that holds it, stay as they are.
        if (line.inward) return line;
        const [from, to] = [rects.get(line.link.from)!, rects.get(line.link.to)!];
        const inWay = inWayFor?.(line.holders) ?? line.obstacles;
        return { ...line, points: around(line.points, from, to, inWay, sideways) };
      });
      return moveApart(detoured, rects, ends);
    },
  });
}

/** As `obstacleIndex`, without the headings of the elements that hold an end of the line. */
export function cardIndex<E extends Nestable>({
  elements,
  rects,
}: Pick<NestedLines<E, Link>, 'elements' | 'rects'>): (holders: ReadonlySet<string>) => RectIndex {
  const made = new Map<string, RectIndex>();
  return (holders) => {
    const key = JSON.stringify([...holders].sort());
    let index = made.get(key);
    if (!index) {
      const cards = elements.filter(({ id }) => !holders.has(id));
      index = new RectIndex(cards.map(({ id }) => rects.get(id)!));
      made.set(key, index);
    }
    return index;
  };
}
