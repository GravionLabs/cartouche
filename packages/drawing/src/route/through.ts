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
 * long as `straight` where that takes no further corner; a given point the end piece runs on through
 * does not end it. It goes around the two rectangles and the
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

  // A point closer in front of a side than the marker is long, and off the straight line out of it,
  // is where the line turns. Through a point on that line it can run on.
  const room = (point: Point, out: Direction, near: readonly Point[], wanted: number) => {
    const turn = near.find((p) => !equal(direction(point, p), out));
    if (!turn) return wanted;
    const ahead = (turn.x - point.x) * out.x + (turn.y - point.y) * out.y;
    return ahead > 0 ? Math.min(ahead, wanted) : wanted;
  };
  const roomAtStart = room(start, first, points, straight.start);
  const roomAtEnd = room(end, { x: -last.x, y: -last.y }, [...points].reverse(), straight.end);

  const stops = [start, ...points, end];
  // For each way the line can arrive at a point, the best line that does. The end pieces run over
  // points, so the way also tells apart what is still to be said about them.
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
      const own = costOf(points);
      // A single piece between two points may run back the way the line came: no corner helps there.
      const straightBack = points.length === 2;
      for (const way of before) {
        const back =
          !isFirst &&
          reverses(
            direction(way.points[way.points.length - 2]!, way.points[way.points.length - 1]!),
            head,
          );
        // Without the points in the middle of a straight piece, also where two stretches meet.
        const seam =
          !isFirst && equal(head, direction(way.points[way.points.length - 2]!, a))
            ? way.points.slice(0, -1)
            : way.points;
        const line = [...seam, ...points.slice(1)];
        const tailLength = distance(line[line.length - 2]!, line[line.length - 1]!);
        // The piece at the start is measured once, when the line turns or ends.
        const short =
          Number(
            way.points.length <= 2 &&
              (line.length > 2 || isLast) &&
              distance(line[0]!, line[1]!) < roomAtStart,
          ) + Number(isLast && tailLength < roomAtEnd);
        const cost = own.map(
          (value, k) =>
            value +
            way.cost[k]! +
            Number(back && k === (straightBack ? 4 : 1)) +
            // A turn where two stretches meet is a corner as well.
            Number(k === 2 && !isFirst && turns(way.points, head)) +
            (k === 3 ? short : 0),
        );
        const stillAtEnd = equal(tail, last) ? Math.min(tailLength, roomAtEnd) : 0;
        const key = `${tail.x},${tail.y},${line.length === 2},${stillAtEnd}`;
        const best = next.get(key);
        if (!best || less(cost, best.cost)) next.set(key, { points: line, cost });
      }
    }
    arrived = next;
  }
  // So far off that a step out of a side is lost in the rounding of numbers: only right angles.
  if (arrived.size === 0) {
    return joined(
      stops.flatMap((stop, i) => (i === 0 ? [stop] : [{ x: stop.x, y: stops[i - 1]!.y }, stop])),
    );
  }
  return joined([...arrived.values()].reduce((a, b) => (less(b.cost, a.cost) ? b : a)).points);

  /** The ways from one stop to the next that are worth comparing. */
  function stretches(a: Point, b: Point): (readonly Point[])[] {
    // From an end, or a point on the straight line out of its side, also with a piece that runs
    // straight on away from that side first.
    const froms = [[a]];
    if (a === start || equal(direction(start, a), first)) {
      for (const by of margins) {
        const on = out(start, from, leaves, by);
        if (equal(direction(a, on), first)) froms.push([a, on]);
      }
    }
    const tos = [[b]];
    if (b === end || equal(direction(b, end), last)) {
      for (const by of margins) {
        const on = out(end, to, enters, by);
        if (equal(direction(on, b), last)) tos.push([on, b]);
      }
    }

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

  /** The cost of one stretch by itself, without what only the whole line tells. */
  function costOf(way: readonly Point[]): Cost {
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
    const crossed = crossedBy(way, ends).size + crossedBy(way, obstacles).size;
    return [crossed, back, corners, 0, 0, length];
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
