// Lines of different relations that run on one another, moved apart: of two such lines only one is
// seen.

import { type Ends, type Link, PARALLEL_GAP, type RectIndex } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** Pieces closer than this to each other look like one. */
const NEAR = 4;
/** How far a piece is moved, in this order. */
const SHIFTS = [1, -1, 2, -2, 3, -3].map((times) => times * PARALLEL_GAP);
/** How far from the corner of its element an end of a line stays. */
const CORNER_ROOM = 8;

/** A line of right angles, with what moving its pieces has to respect. */
export interface MovableLine {
  readonly link: Link;
  readonly points: readonly Point[];
  /** What it should not run through. */
  readonly obstacles: RectIndex;
}

/** Whether two level or upright pieces run on one another for more than a point. */
function share(a: Point, b: Point, c: Point, d: Point): boolean {
  return (['x', 'y'] as const).some((across) => {
    const along = across === 'x' ? 'y' : 'x';
    if (a[across] !== b[across] || c[across] !== d[across]) return false;
    if (Math.abs(a[across] - c[across]) >= NEAR) return false;
    const from = Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along]));
    const to = Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along]));
    return to - from > 1;
  });
}

/** How many pairs of pieces of two lines run on one another. */
function shared(one: readonly Point[], other: readonly Point[]): number {
  let count = 0;
  for (let i = 1; i < one.length; i++) {
    for (let j = 1; j < other.length; j++) {
      if (share(one[i - 1]!, one[i]!, other[j - 1]!, other[j]!)) count++;
    }
  }
  return count;
}

/** How many rectangles a line runs through. */
function crossed(points: readonly Point[], rects: RectIndex): number {
  const through = new Set<Rect>();
  points.slice(1).forEach((b, i) => {
    const a = points[i]!;
    rects.collect(
      {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      },
      through,
    );
  });
  return through.size;
}

/**
 * The line with the piece from point `index` to the next one moved sideways by `by`; nothing where
 * an end would leave the side of its element or a piece beside it would turn round or get too short.
 */
function moved(
  { link, points }: MovableLine,
  index: number,
  by: number,
  rects: ReadonlyMap<string, Rect>,
  ends: Ends,
): Point[] | undefined {
  const [a, b] = [points[index]!, points[index + 1]!];
  const across = a.x === b.x ? 'x' : 'y';
  const to = a[across] + by;
  const last = points.length - 1;

  const onSide = (id: string): boolean => {
    const rect = rects.get(id)!;
    const start = rect[across];
    const length = across === 'x' ? rect.width : rect.height;
    return to >= start + CORNER_ROOM && to <= start + length - CORNER_ROOM;
  };
  if (index === 0 && !onSide(link.from)) return undefined;
  if (index + 1 === last && !onSide(link.to)) return undefined;

  /** Whether the piece between an end of the moved one and its other neighbor stays long enough. */
  const holds = (end: Point, neighbor: Point, room: number): boolean => {
    const before = end[across] - neighbor[across];
    const after = to - neighbor[across];
    return before * after > 0 && Math.abs(after) >= Math.min(Math.abs(before), room);
  };
  if (index > 0 && !holds(a, points[index - 1]!, ends.start)) return undefined;
  if (index + 1 < last && !holds(b, points[index + 2]!, ends.end)) return undefined;

  return points.map((point, i) =>
    i === index || i === index + 1 ? { ...point, [across]: to } : point,
  );
}

/**
 * The lines with no stretch in common, as far as moving their pieces sideways can do that without
 * running through more. Of two lines on one another the later one moves, if it can.
 */
export function moveApart(
  lines: readonly MovableLine[],
  rects: ReadonlyMap<string, Rect>,
  ends: Ends,
): (readonly Point[])[] {
  const result = lines.map(({ points }) => points);
  const sharedWithOthers = (index: number, points: readonly Point[]) =>
    result.reduce((sum, other, i) => sum + (i === index ? 0 : shared(points, other)), 0);

  /** Moves a piece of a line that runs on `other`, so that the line runs on less. */
  const move = (index: number, other: readonly Point[]): boolean => {
    const line = { ...lines[index]!, points: result[index]! };
    const { points, obstacles } = line;
    const before = sharedWithOthers(index, points);
    const through = crossed(points, obstacles);
    for (let i = 0; i + 1 < points.length; i++) {
      if (shared([points[i]!, points[i + 1]!], other) === 0) continue;
      for (const by of SHIFTS) {
        const candidate = moved(line, i, by, rects, ends);
        if (!candidate || crossed(candidate, obstacles) > through) continue;
        if (sharedWithOthers(index, candidate) >= before) continue;
        result[index] = candidate;
        return true;
      }
    }
    return false;
  };

  // Each move leaves fewer stretches in common, so this ends.
  const moveOne = (): boolean =>
    result.some((points, later) =>
      result
        .slice(0, later)
        .some(
          (other, earlier) =>
            shared(points, other) > 0 && (move(later, other) || move(earlier, points)),
        ),
    );
  while (moveOne());
  return result;
}
