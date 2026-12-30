// A line of right angles that is led through given points.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { distance } from '../svg/markup';
import { crossedBy, type Ends, orthogonal, out, STUBS, upDown } from './orthogonal';
import { RectIndex } from './rect-index';

/** The way a piece of a line runs: along one axis, one step long. */
interface Direction {
  readonly x: number;
  readonly y: number;
}

/**
 * What is bad about a line, the worst first: rectangles it runs through, places where it turns back
 * on itself to get on, corners, end pieces too short for their marker, stretches it runs back over
 * from one given point to the next, and its length. Smaller is better, place by place.
 */
type Cost = readonly number[];

/** A line up to a given point, or one stretch between two of them. */
interface Way {
  readonly points: readonly Point[];
  readonly cost: Cost;
}

/**
 * A line of right angles from `start` on the border of `from` to `end` on the border of `to` that
 * passes through the points of `through` in their order. A point inside one of the two rectangles is
 * skipped. Without a point left it is the line of `orthogonal`, which alone uses `shift`.
 *
 * The line leaves and enters each rectangle square to the side, and its end pieces are at least as
 * long as `straight` where that takes no further corner. It goes around the two rectangles and the
 * `obstacles` where a way between two points can; the points themselves are never moved.
 */
export function orthogonalThrough(
  start: Point,
  end: Point,
  through: readonly Point[],
  from: Rect,
  to: Rect,
  obstacles: RectIndex = new RectIndex(),
  shift = 0,
  straight: Ends = { start: 0, end: 0 },
): readonly Point[] {
  const points = through.filter((point) => !inside(point, from) && !inside(point, to));
  // The line is at its ends anyway.
  while (points.length > 0 && same(points[0]!, start)) points.shift();
  while (points.length > 0 && same(points[points.length - 1]!, end)) points.pop();
  if (points.length === 0) return orthogonal(start, end, from, to, obstacles, shift, straight);

  const leaves = upDown(start, from, start, points[0]!);
  const enters = upDown(end, to, points[points.length - 1]!, end);
  const first = direction(start, out(start, from, leaves, 1));
  const last = direction(out(end, to, enters, 1), end);
  const ends = new RectIndex([from, to]);
  const margins = [
    ...new Set([...STUBS, Math.max(STUBS[0], straight.start), Math.max(STUBS[0], straight.end)]),
  ];

  // A point closer in front of a side than the marker is long is where the line turns.
  const room = (point: Point, out: Direction, near: Point, wanted: number) => {
    const ahead = (near.x - point.x) * out.x + (near.y - point.y) * out.y;
    return ahead > 0 ? Math.min(ahead, wanted) : wanted;
  };
  const roomAtStart = room(start, first, points[0]!, straight.start);
  const roomAtEnd = room(end, { x: -last.x, y: -last.y }, points[points.length - 1]!, straight.end);

  const stops = [start, ...points, end];
  // For each way the line can arrive at a point, the best line that does.
  let arrived = new Map<string, Way>();
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    // The same point again: there is nothing to draw.
    if (same(a, b)) continue;
    const isFirst = i === 1;
    const isLast = i === stops.length - 1;
    const before = isFirst
      ? [{ points: [start], cost: [0, 0, 0, 0, 0, 0] }]
      : [...arrived.values()];
    const next = new Map<string, Way>();
    for (const points of stretches(a, b)) {
      const head = direction(points[0]!, points[1]!);
      const tail = direction(points[points.length - 2]!, points[points.length - 1]!);
      if (isFirst && !equal(head, first)) continue;
      if (isLast && !equal(tail, last)) continue;
      const own = costOf(points, isFirst, isLast);
      // A single piece between two points may run back the way the line came: no corner helps there.
      const straightBack = points.length === 2;
      for (const way of before) {
        const back =
          !isFirst &&
          reverses(
            direction(way.points[way.points.length - 2]!, way.points[way.points.length - 1]!),
            head,
          );
        const cost = own.map(
          (value, k) =>
            value +
            way.cost[k]! +
            Number(back && k === (straightBack ? 4 : 1)) +
            // A turn where two stretches meet is a corner as well.
            Number(k === 2 && !isFirst && turns(way.points, head)),
        );
        const key = `${tail.x},${tail.y}`;
        const best = next.get(key);
        if (!best || less(cost, best.cost)) {
          next.set(key, { points: [...way.points, ...points.slice(1)], cost });
        }
      }
    }
    arrived = next;
  }
  return joined([...arrived.values()].reduce((a, b) => (less(b.cost, a.cost) ? b : a)).points);

  /** The ways from one stop to the next that are worth comparing. */
  function stretches(a: Point, b: Point): (readonly Point[])[] {
    // From an end, also with a piece straight out of its side first.
    const froms = [[a]];
    if (a === start) froms.push(...margins.map((by) => [a, out(a, from, leaves, by)]));
    const tos = [[b]];
    if (b === end) tos.push(...margins.map((by) => [out(b, to, enters, by), b]));

    const found: (readonly Point[])[] = [];
    for (const head of froms) {
      for (const tail of tos) {
        const p = head[head.length - 1]!;
        const q = tail[0]!;
        // Where the middle piece can lie: at either point, halfway, or beside one of the two ends.
        const rails = (axis: 'x' | 'y', size: 'width' | 'height') =>
          new Set([
            p[axis],
            q[axis],
            Math.round(p[axis] / 2 + q[axis] / 2),
            ...[from, to].flatMap((rect) =>
              margins.flatMap((by) => [rect[axis] - by, rect[axis] + rect[size] + by]),
            ),
          ]);
        const middles = [
          ...[...rails('x', 'width')].map((x) => [
            { x, y: p.y },
            { x, y: q.y },
          ]),
          ...[...rails('y', 'height')].map((y) => [
            { x: p.x, y },
            { x: q.x, y },
          ]),
        ];
        for (const middle of middles) {
          const way = joined([...head, ...middle, ...tail]);
          if (way.length > 1) found.push(way);
        }
      }
    }
    return found;
  }

  function costOf(way: readonly Point[], isFirst: boolean, isLast: boolean): Cost {
    let back = 0;
    let corners = 0;
    let length = 0;
    for (let i = 1; i < way.length; i++) {
      length += distance(way[i - 1]!, way[i]!);
      if (i === 1) continue;
      const before = direction(way[i - 2]!, way[i - 1]!);
      const after = direction(way[i - 1]!, way[i]!);
      if (reverses(before, after)) back++;
      else if (!equal(before, after)) corners++;
    }
    const short =
      Number(isFirst && distance(way[0]!, way[1]!) < roomAtStart) +
      Number(isLast && distance(way[way.length - 2]!, way[way.length - 1]!) < roomAtEnd);
    const crossed = crossedBy(way, ends).size + crossedBy(way, obstacles).size;
    return [crossed, back, corners, short, 0, length];
  }
}

/** Whether a point is inside a rectangle; on its border is not. */
const inside = (point: Point, { x, y, width, height }: Rect) =>
  point.x > x && point.x < x + width && point.y > y && point.y < y + height;

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

const direction = (from: Point, to: Point): Direction => ({
  x: Math.sign(to.x - from.x),
  y: Math.sign(to.y - from.y),
});

const equal = (a: Direction, b: Direction) => a.x === b.x && a.y === b.y;

const reverses = (a: Direction, b: Direction) => a.x * b.x + a.y * b.y < 0;

/** Whether a line that goes on in the direction `head` turns a corner there. */
function turns(way: readonly Point[], head: Direction): boolean {
  const tail = direction(way[way.length - 2]!, way[way.length - 1]!);
  return head.x * tail.y !== 0 || head.y * tail.x !== 0;
}

function less(a: Cost, b: Cost): boolean {
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at]! < b[at]!;
}

/**
 * Without doubled points and without points in the middle of a straight piece. A point where the
 * line turns back stays: it may be one the line has to pass.
 */
function joined(points: readonly Point[]): readonly Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last && same(last, point)) continue;
    const before = kept[kept.length - 2];
    if (before && last && equal(direction(before, last), direction(last, point))) kept.pop();
    kept.push(point);
  }
  return kept;
}
