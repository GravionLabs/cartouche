// Lines of different relations that run on one another, moved apart: of two such lines only one is
// seen.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { Ends } from '../route/orthogonal';
import type { RectIndex } from '../route/rect-index';
import { type Link, PARALLEL_GAP } from '../route/straight';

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

/** A level or upright piece of a line: where it is, and from where to where it runs. */
interface Piece {
  readonly line: number;
  readonly across: 'x' | 'y';
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

function pieceOf(line: number, a: Point, b: Point): Piece {
  const across = a.x === b.x ? 'x' : 'y';
  const along = across === 'x' ? 'y' : 'x';
  return {
    line,
    across,
    at: a[across],
    from: Math.min(a[along], b[along]),
    to: Math.max(a[along], b[along]),
  };
}

/** The pieces of all lines by where they are, so that each is compared only with those close by. */
class Pieces {
  private readonly strips = new Map<string, Set<Piece>>();
  private readonly lines: Piece[][] = [];

  /** Takes the points of a line for those it had. */
  set(line: number, points: readonly Point[]): void {
    for (const piece of this.lines[line] ?? []) this.strip(piece).delete(piece);
    this.lines[line] = points.slice(1).map((point, i) => pieceOf(line, points[i]!, point));
    for (const piece of this.lines[line]!) this.strip(piece).add(piece);
  }

  /** The pieces of other lines that one runs on for more than a point. */
  under({ line, across, at, from, to }: Piece): Piece[] {
    const found: Piece[] = [];
    const strip = Math.floor(at / NEAR);
    for (const near of [strip - 1, strip, strip + 1]) {
      for (const other of this.strips.get(`${across}${near}`) ?? []) {
        if (other.line === line || Math.abs(other.at - at) >= NEAR) continue;
        if (Math.min(to, other.to) - Math.max(from, other.from) > 1) found.push(other);
      }
    }
    return found;
  }

  /** How many pairs of pieces of a line, as it would be, and of the others run on one another. */
  shared(line: number, points: readonly Point[]): number {
    return points
      .slice(1)
      .reduce((sum, point, i) => sum + this.under(pieceOf(line, points[i]!, point)).length, 0);
  }

  private strip({ across, at }: Piece): Set<Piece> {
    const key = `${across}${Math.floor(at / NEAR)}`;
    let strip = this.strips.get(key);
    if (!strip) this.strips.set(key, (strip = new Set()));
    return strip;
  }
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
  const pieces = new Pieces();
  result.forEach((points, index) => pieces.set(index, points));

  /** Moves the piece of a line from point `i` on, so that the line runs on less. */
  const move = (index: number, i: number): boolean => {
    const line = { ...lines[index]!, points: result[index]! };
    const { points, obstacles } = line;
    const before = pieces.shared(index, points);
    const through = crossed(points, obstacles);
    for (const by of SHIFTS) {
      const candidate = moved(line, i, by, rects, ends);
      if (!candidate || pieces.shared(index, candidate) >= before) continue;
      if (crossed(candidate, obstacles) > through) continue;
      result[index] = candidate;
      pieces.set(index, candidate);
      return true;
    }
    return false;
  };

  /** Moves a line, or one before it that it runs on, at one place. */
  const moveAt = (index: number): boolean => {
    const points = result[index]!;
    return points.slice(1).some((point, i) => {
      const piece = pieceOf(index, points[i]!, point);
      const earlier = pieces.under(piece).filter(({ line }) => line < index);
      return (
        earlier.length > 0 &&
        (move(index, i) ||
          earlier.some((other) =>
            result[other.line]!.slice(1).some((to, j) => {
              const under = pieces.under(pieceOf(other.line, result[other.line]![j]!, to));
              return under.some(({ line }) => line === index) && move(other.line, j);
            }),
          ))
      );
    });
  };

  // Each move leaves fewer stretches in common, so this ends.
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < result.length; index++) {
      while (moveAt(index)) changed = true;
    }
  }
  return result;
}
