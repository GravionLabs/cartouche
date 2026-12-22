// The first line of each connection between cards, straight from border to border: what
// `orthogonal` turns into right angles, for every kind of diagram with cards.

import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** How far apart lines between the same two cards run. */
export const PARALLEL_GAP = 16;
/** How far the loop of a line from a card to itself reaches out; a further one goes farther. */
export const LOOP = 32;

/** What joins two cards. */
export interface Link {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

/** The same for both directions between two cards. */
export const pairOf = ({ from, to }: Pick<Link, 'from' | 'to'>): string =>
  JSON.stringify([from, to].sort());

/** The links between the same two cards together, whichever way they run. */
export function byPair<T extends Link>(links: readonly T[]): Map<string, T[]> {
  const pairs = new Map<string, T[]>();
  for (const link of links) {
    const key = pairOf(link);
    const pair = pairs.get(key);
    if (pair) pair.push(link);
    else pairs.set(key, [link]);
  }
  return pairs;
}

/**
 * The line of each link by its id, from the border of `from` to the border of `to`, in whole pixels;
 * from a card to itself a loop. A link to a card that is not there has none.
 */
export function straightRoutes(
  links: readonly Link[],
  cards: ReadonlyMap<string, Rect>,
): Map<string, readonly Point[]> {
  const known = links.filter(({ from, to }) => cards.has(from) && cards.has(to));
  const pairs = byPair(known);

  return new Map(
    known.map((link) => {
      const pair = pairs.get(pairOf(link))!;
      const index = pair.indexOf(link);
      const from = cards.get(link.from)!;
      if (link.from === link.to) return [link.id, loop(from, index)];
      const to = cards.get(link.to)!;
      // The same side for both directions of a pair.
      const [first, second] = link.from < link.to ? [from, to] : [to, from];
      const a = center(first);
      const b = center(second);
      const length = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) || 1;
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      const shift = { x: (-(b.y - a.y) / length) * offset, y: ((b.x - a.x) / length) * offset };
      const start = inside(from, add(center(from), shift));
      const end = inside(to, add(center(to), shift));
      return [link.id, [border(from, start, end), border(to, end, start)]];
    }),
  );
}

/** Out of the right side and back into the top. */
function loop({ x, y, width, height }: Rect, index: number): Point[] {
  const reach = LOOP + index * PARALLEL_GAP;
  const leave = { x: x + width, y: y + Math.round(height / 3) };
  const enter = { x: x + Math.round((width * 2) / 3), y };
  return [
    leave,
    { x: leave.x + reach, y: leave.y },
    { x: leave.x + reach, y: y - reach },
    { x: enter.x, y: y - reach },
    enter,
  ];
}

/** Where the line from a point inside the rectangle to another point leaves it. */
function border(rect: Rect, from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const limit = (start: number, delta: number, min: number, max: number) =>
    delta > 0 ? (max - start) / delta : delta < 0 ? (min - start) / delta : Infinity;
  const t = Math.min(
    1,
    limit(from.x, dx, rect.x, rect.x + rect.width),
    limit(from.y, dy, rect.y, rect.y + rect.height),
  );
  return { x: Math.round(from.x + t * dx) + 0, y: Math.round(from.y + t * dy) + 0 };
}

const inside = (rect: Rect, { x, y }: Point): Point => ({
  x: Math.min(rect.x + rect.width, Math.max(rect.x, x)),
  y: Math.min(rect.y + rect.height, Math.max(rect.y, y)),
});

const center = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
