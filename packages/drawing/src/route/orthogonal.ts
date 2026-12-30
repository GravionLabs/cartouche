import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { distance } from '../svg/markup';
import { RectIndex } from './rect-index';

/** How far a line that goes around something runs straight out of a side before it turns. */
export const STUBS = [12, 24] as const;

/** How long the straight piece at each end of a line should at least be. */
export interface Ends {
  readonly start: number;
  readonly end: number;
}

/**
 * A straight line between the borders of two rectangles as a line of right angles between the same
 * two points: it leaves and enters each rectangle square to the side the point is on. `shift` moves
 * the middle piece, to keep apart several lines between the same two rectangles.
 *
 * Of the ways to do that, the one through the fewest `obstacles` is taken, and among those one with
 * the fewest end pieces shorter than `straight`; the plain one when nothing is better.
 */
export function orthogonal(
  start: Point,
  end: Point,
  from: Rect,
  to: Rect,
  obstacles: RectIndex = new RectIndex(),
  shift = 0,
  straight: Ends = { start: 0, end: 0 },
): readonly Point[] {
  // Overlapping cards can put both ends on one point; there is nothing to turn.
  if (start.x === end.x && start.y === end.y) return [start, end];
  const leaves = upDown(start, from, start, end);
  const enters = upDown(end, to, start, end);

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
  // First with end pieces as long as wanted, then with short ones for where there is no room.
  const stubs = [
    ...STUBS.map((by) => [Math.max(by, straight.start), Math.max(by, straight.end)] as const),
    ...STUBS.map((by) => [by, by] as const),
  ];
  for (const [first, last] of stubs) {
    const a = out(start, from, leaves, first);
    const b = out(end, to, enters, last);
    for (const corner of [
      { x: b.x, y: a.y },
      { x: a.x, y: b.y },
    ]) {
      ways.push(simplified([start, a, corner, b, end]));
    }
  }

  /** How many of the two end pieces of a way are too short. */
  const short = (way: readonly Point[]) =>
    Number(distance(way[0]!, way[1]!) < straight.start) +
    Number(distance(way[way.length - 2]!, way[way.length - 1]!) < straight.end);

  let best = ways[0]!;
  let fewest = crossedBy(best, obstacles).size;
  let shortest = short(best);
  for (const way of ways.slice(1)) {
    // A way that turns back on itself at an end would hide the marker there.
    if (!squareAtEnds(way, start, end, out(start, from, leaves, 1), out(end, to, enters, 1))) {
      continue;
    }
    const count = crossedBy(way, obstacles).size;
    const tooShort = short(way);
    if (count < fewest || (count === fewest && tooShort < shortest)) {
      [best, fewest, shortest] = [way, count, tooShort];
    }
  }
  return best;
}

/**
 * Whether a line leaves a point on the border of `rect` upwards or downwards, not to a side. At a
 * corner, or inside overlapping rectangles, the longer way of the line from `start` to `end` decides.
 */
export function upDown(point: Point, rect: Rect, start: Point, end: Point): boolean {
  const level = point.y === rect.y || point.y === rect.y + rect.height;
  const upright = point.x === rect.x || point.x === rect.x + rect.width;
  if (level === upright) return Math.abs(end.y - start.y) >= Math.abs(end.x - start.x);
  return level;
}

/** The point `by` pixels out of the side of `rect` a point is on. */
export function out(point: Point, rect: Rect, upDown: boolean, by: number): Point {
  return upDown
    ? { x: point.x, y: point.y + (point.y > rect.y + rect.height / 2 ? by : -by) }
    : { x: point.x + (point.x > rect.x + rect.width / 2 ? by : -by), y: point.y };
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

/** The rectangles that a line of right angles runs through; along a border is not through. */
export function crossedBy(way: readonly Point[], rects: RectIndex): Set<Rect> {
  const through = new Set<Rect>();
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]!;
    const b = way[i]!;
    if (distance(a, b) === 0) continue;
    rects.collect(
      {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      },
      through,
    );
  }
  return through;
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
