// Room for elements that are higher or wider than the ones their places were given for, as those of a
// comparison that show what was removed from them.

import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** An element of a drawing: what it takes up with the places as they were given, and what it does now. */
export interface Grown {
  readonly id: string;
  /** The id of the element it lies in. */
  readonly group?: string;
  readonly before: Rect;
  readonly now: Rect;
}

const right = ({ x, width }: Rect): number => x + width;
const bottom = ({ y, height }: Rect): number => y + height;
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

/** Where to cut the drawing and how far to pull the two sides apart, by the place of the cut. */
type Cuts = Map<number, number>;

/**
 * Where a place goes so that nothing is covered by what has grown: where a grown element or its
 * group would cover something that was clear of it, everything below it (or to its right) moves on by
 * what it has grown, so that the arrangement stays as it is. `undefined` without such a place.
 */
export function roomFor(items: readonly Grown[]): ((point: Point) => Point) | undefined {
  const down: Cuts = new Map();
  const across: Cuts = new Map();
  const cut = (cuts: Cuts, at: number, by: number) => cuts.set(at, Math.max(by, cuts.get(at) ?? 0));
  for (const a of items) {
    for (const b of items) {
      if (a === b || a.group === b.id || b.group === a.id) continue;
      if (overlaps(a.before, b.before) || !overlaps(a.now, b.now)) continue;
      if (b.before.y >= bottom(a.before)) {
        cut(down, bottom(a.before), bottom(a.now) - bottom(a.before));
      } else if (b.before.x >= right(a.before) && a.before.y < bottom(b.before)) {
        // One beside the other; what is above `a` is found from the side of `b`.
        cut(across, right(a.before), right(a.now) - right(a.before));
      }
    }
  }
  if (down.size === 0 && across.size === 0) return undefined;

  const along = (cuts: Cuts, value: number) =>
    [...cuts].reduce((sum, [at, by]) => (at <= value ? sum + by : sum), value);
  return ({ x, y }) => ({ x: along(across, x), y: along(down, y) });
}
