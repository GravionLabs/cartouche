// The lines between elements that may lie in others, for the kinds in which a line that runs behind an
// element would read as one that ends there.

import { ancestorsOf, type Nestable, nestingOf } from '@gravionlabs/cartouche-format';
import { around } from '../route/detour';
import { RectIndex } from '../route/rect-index';
import type { Link } from '../route/straight';
import { moveApart } from './apart';
import {
  drawNestedLines,
  linkLabels,
  type LinkLabel,
  type NestedLines,
  obstacleIndex,
  type RoutedLink,
} from './lines';

/**
 * As `drawNestedLines`, with lines that go around the elements in their way where there is a way, and
 * that do not run on one another.
 */
export function drawDetouredLines<E extends Nestable, L extends Link>(
  diagram: Omit<NestedLines<E, L>, 'keepApart'>,
  {
    sideways,
    throughHeadings = false,
  }: {
    /** For a diagram that runs to the left or right. */
    readonly sideways: boolean;
    /** Whether a line that enters or leaves an element may cross its heading rather than go around. */
    readonly throughHeadings?: boolean;
  },
): { readonly lines: readonly RoutedLink<L>[]; readonly labels: readonly LinkLabel[] } {
  const { rects, ends } = diagram;
  const nesting = nestingOf(diagram.elements);
  const placed = { ...diagram, nesting };
  const obstaclesFor = obstacleIndex(placed);
  const made = new Map<string, RectIndex>();
  /** As `obstaclesFor`, without the headings. */
  const cardsFor = (holders: ReadonlySet<string>): RectIndex => {
    const key = JSON.stringify([...holders].sort());
    let index = made.get(key);
    if (!index) {
      const cards = diagram.elements.filter(({ id }) => !holders.has(id));
      index = new RectIndex(cards.map(({ id }) => rects.get(id)!));
      made.set(key, index);
    }
    return index;
  };
  const movable = drawNestedLines(diagram).lines.map(({ link, points }) => {
    const { from, to } = link;
    const above = [ancestorsOf(nesting, from), ancestorsOf(nesting, to)] as const;
    const holders = new Set(above.flat());
    const obstacles = obstaclesFor(holders);
    // A loop, and a line between an element and one that holds it, stay as they are.
    const within = from === to || above[0].includes(to) || above[1].includes(from);
    return {
      link,
      obstacles,
      points: within
        ? points
        : around(
            points,
            rects.get(from)!,
            rects.get(to)!,
            throughHeadings ? cardsFor(holders) : obstacles,
            sideways,
          ),
    };
  });
  const apart = moveApart(movable, rects, ends);
  const lines = movable.map(({ link }, i) => ({ link, points: apart[i]! }));
  return { lines, labels: linkLabels(lines, diagram.labelOf, placed) };
}
