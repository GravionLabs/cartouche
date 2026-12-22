import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { distance } from './markup';

/** How far a line that goes around something runs straight out of a side before it turns. */
const STUBS = [12, 24];

/**
 * A straight line between the borders of two rectangles as a line of right angles between the same
 * two points: it leaves and enters each rectangle square to the side the point is on. `shift` moves
 * the middle piece, to keep apart several lines between the same two rectangles.
 *
 * Of the ways to do that, the one through the fewest `obstacles` is taken; the plain one when it is
 * free.
 */
export function orthogonal(
  start: Point,
  end: Point,
  from: Rect,
  to: Rect,
  obstacles: readonly Rect[] = [],
  shift = 0,
): readonly Point[] {
  const vertical = (point: Point, rect: Rect): boolean => {
    const level = point.y === rect.y || point.y === rect.y + rect.height;
    const upright = point.x === rect.x || point.x === rect.x + rect.width;
    // At a corner, or inside overlapping rectangles, the longer way decides.
    if (level === upright) return Math.abs(end.y - start.y) >= Math.abs(end.x - start.x);
    return level;
  };
  const leaves = vertical(start, from);
  const enters = vertical(end, to);

  /** The point `by` pixels out of the side a point is on. */
  const out = (point: Point, rect: Rect, upDown: boolean, by: number): Point =>
    upDown
      ? { x: point.x, y: point.y + (point.y > rect.y + rect.height / 2 ? by : -by) }
      : { x: point.x + (point.x > rect.x + rect.width / 2 ? by : -by), y: point.y };

  let plain: readonly Point[];
  if (leaves && enters) {
    const y = Math.round((start.y + end.y) / 2 + shift);
    plain = [
      { x: start.x, y },
      { x: end.x, y },
    ];
  } else if (!leaves && !enters) {
    const x = Math.round((start.x + end.x) / 2 + shift);
    plain = [
      { x, y: start.y },
      { x, y: end.y },
    ];
  } else {
    plain = [leaves ? { x: start.x, y: end.y } : { x: end.x, y: start.y }];
  }

  const ways = [simplified([start, ...plain, end])];
  for (const by of STUBS) {
    const a = out(start, from, leaves, by);
    const b = out(end, to, enters, by);
    for (const corner of [
      { x: b.x, y: a.y },
      { x: a.x, y: b.y },
    ]) {
      ways.push(simplified([start, a, corner, b, end]));
    }
  }

  let best = ways[0]!;
  let fewest = crossed(best, obstacles);
  for (const way of ways.slice(1)) {
    // A way that turns back on itself at an end would hide the marker there.
    if (!squareAtEnds(way, start, end, out(start, from, leaves, 1), out(end, to, enters, 1))) {
      continue;
    }
    const count = crossed(way, obstacles);
    if (count < fewest) [best, fewest] = [way, count];
  }
  return best;
}

/** Whether the first and last piece of a line run out of the sides of their ends. */
function squareAtEnds(
  way: readonly Point[],
  start: Point,
  end: Point,
  outOfStart: Point,
  outOfEnd: Point,
): boolean {
  const runs = (from: Point, next: Point, out: Point) =>
    (next.x - from.x) * (out.x - from.x) + (next.y - from.y) * (out.y - from.y) > 0;
  return runs(start, way[1]!, outOfStart) && runs(end, way[way.length - 2]!, outOfEnd);
}

/** How many rectangles a line of right angles runs through; along a border is not through. */
function crossed(way: readonly Point[], rects: readonly Rect[]): number {
  return rects.filter((r) =>
    way.slice(1).some((b, i) => {
      const a = way[i]!;
      return (
        distance(a, b) > 0 &&
        Math.min(a.x, b.x) < r.x + r.width &&
        Math.max(a.x, b.x) > r.x &&
        Math.min(a.y, b.y) < r.y + r.height &&
        Math.max(a.y, b.y) > r.y
      );
    }),
  ).length;
}

/** Without doubled points and without points in the middle of a straight piece. */
function simplified(points: readonly Point[]): readonly Point[] {
  const distinct = points.filter(
    (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
  );
  return distinct.filter((p, i) => {
    const before = distinct[i - 1];
    const after = distinct[i + 1];
    if (!before || !after) return true;
    // Also where the line turns back on itself: the spike goes.
    return !(before.x === p.x && p.x === after.x) && !(before.y === p.y && p.y === after.y);
  });
}
