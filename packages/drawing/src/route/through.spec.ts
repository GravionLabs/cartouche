import type { Point, Rect } from '@gravionlabs/cartouche-format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { crossedBy, orthogonal } from './orthogonal';
import { RectIndex } from './rect-index';
import { orthogonalThrough } from './through';

const from = { x: 0, y: 0, width: 100, height: 60 };
const to = { x: 400, y: 0, width: 100, height: 60 };
const start = { x: 100, y: 30 };
const end = { x: 400, y: 30 };

const route = (through: readonly Point[]) => orthogonalThrough(start, end, through, from, to);

const upright = (way: readonly Point[]) =>
  way.every((p, i) => i === 0 || p.x === way[i - 1]!.x || p.y === way[i - 1]!.y);

/** Whether a line passes the points one after the other. */
function passes(way: readonly Point[], points: readonly Point[]): boolean {
  let piece = 1;
  let here = way[0]!;
  return points.every((point) => {
    for (; piece < way.length; piece++, here = way[piece - 1]!) {
      const next = way[piece]!;
      const between = (axis: 'x' | 'y') =>
        point[axis] >= Math.min(here[axis], next[axis]) &&
        point[axis] <= Math.max(here[axis], next[axis]);
      if (between('x') && between('y')) {
        here = point;
        return true;
      }
    }
    return false;
  });
}

describe('orthogonalThrough', () => {
  it('is the line of orthogonal without points', () => {
    const far = { x: 300, y: 200, width: 100, height: 60 };
    const low = { x: 300, y: 230 };
    const obstacles = new RectIndex([{ x: 180, y: 0, width: 40, height: 100 }]);
    const straight = { start: 30, end: 30 };
    expect(orthogonalThrough(start, low, [], from, far, obstacles, 8, straight)).toEqual(
      orthogonal(start, low, from, far, obstacles, 8, straight),
    );
  });

  it('leads the line over a point above the elements, without turning back', () => {
    expect(route([{ x: 250, y: -50 }])).toEqual([
      start,
      { x: 175, y: 30 },
      { x: 175, y: -50 },
      { x: 250, y: -50 },
      { x: 250, y: 30 },
      end,
    ]);
  });

  it('passes the points in the order they are given', () => {
    const points = [
      { x: 150, y: 100 },
      { x: 250, y: -50 },
      { x: 350, y: 100 },
    ];
    const way = route(points);
    expect(upright(way)).toBe(true);
    expect(passes(way, points)).toBe(true);
    expect([way[0], way[way.length - 1]]).toEqual([start, end]);
  });

  it('adds no corner for points on a straight piece or in one place', () => {
    const points = [
      { x: 150, y: 30 },
      { x: 150, y: 30 },
      { x: 250, y: 30 },
      { x: 350, y: 30 },
    ];
    expect(route(points)).toEqual([start, end]);
    expect(route([start, ...points, end])).toEqual([start, end]);
  });

  it('runs back along a straight piece for points listed against its direction', () => {
    const points = [
      { x: 300, y: 30 },
      { x: 200, y: 30 },
    ];
    expect(route(points)).toEqual([start, { x: 300, y: 30 }, { x: 200, y: 30 }, end]);
  });

  it('skips a point inside one of the two elements, not one on its border', () => {
    const inside = [
      { x: 50, y: 30 },
      { x: 450, y: 10 },
    ];
    expect(route(inside)).toEqual([start, end]);
    const corner = { x: 0, y: 0 };
    expect(passes(route([corner]), [corner])).toBe(true);
  });

  it('keeps the room for markers where the bend leaves it', () => {
    const straight = { start: 30, end: 40 };
    const behind = { x: -50, y: 200 };
    const way = orthogonalThrough(start, end, [behind], from, to, new RectIndex(), 0, straight);
    expect(way[1]!.x - way[0]!.x).toBeGreaterThanOrEqual(30);
    expect(way[way.length - 1]!.x - way[way.length - 2]!.x).toBeGreaterThanOrEqual(40);
    expect(way[1]!.y).toBe(start.y);
    expect(way[way.length - 2]!.y).toBe(end.y);
  });

  it('goes to a point closer than the room for a marker without a detour', () => {
    const near = { x: 105, y: 100 };
    const way = orthogonalThrough(start, end, [near], from, to, new RectIndex(), 0, {
      start: 30,
      end: 0,
    });
    expect(way.slice(0, 3)).toEqual([start, { x: 105, y: 30 }, near]);
  });

  it('counts a marker room across a point on the straight piece at the start', () => {
    const straight = { start: 30, end: 30 };
    const points = [
      { x: 101, y: 30 },
      { x: 250, y: 200 },
    ];
    expect(orthogonalThrough(start, end, points, from, to, new RectIndex(), 0, straight)).toEqual([
      start,
      { x: 176, y: 30 },
      { x: 176, y: 200 },
      { x: 250, y: 200 },
      { x: 250, y: 30 },
      end,
    ]);
  });

  it('counts a marker room across a point on the straight piece at the end', () => {
    const straight = { start: 30, end: 30 };
    const points = [
      { x: 350, y: 30 },
      { x: 350, y: 100 },
      { x: 399, y: 30 },
    ];
    expect(orthogonalThrough(start, end, points, from, to, new RectIndex(), 0, straight)).toEqual([
      start,
      { x: 350, y: 30 },
      { x: 350, y: 100 },
      { x: 369, y: 100 },
      { x: 369, y: 30 },
      end,
    ]);
  });

  const block = () => new RectIndex([{ x: 200, y: 0, width: 60, height: 60 }]);
  const marker = { start: 30, end: 30 };

  it('runs on past a point near the start before it goes around an obstacle', () => {
    const points = [{ x: 101, y: 30 }];
    expect(orthogonalThrough(start, end, points, from, to, block(), 0, marker)).toEqual([
      start,
      { x: 130, y: 30 },
      { x: 130, y: -12 },
      { x: 370, y: -12 },
      { x: 370, y: 30 },
      end,
    ]);
  });

  it('comes from far enough to a point near the end after it went around an obstacle', () => {
    const points = [{ x: 399, y: 30 }];
    expect(orthogonalThrough(start, end, points, from, to, block(), 0, marker)).toEqual([
      start,
      { x: 130, y: 30 },
      { x: 130, y: -12 },
      { x: 370, y: -12 },
      { x: 370, y: 30 },
      end,
    ]);
  });

  it('keeps the start marker room when the line turns back behind a point near the start', () => {
    const points = [
      { x: 101, y: 30 },
      { x: -50, y: 30 },
    ];
    const way = orthogonalThrough(start, end, points, from, to, new RectIndex(), 0, marker);
    expect(way[1]).toEqual({ x: 130, y: 30 });
    expect(passes(way, points)).toBe(true);
  });

  it('goes around its own element to a point behind it', () => {
    const way = route([{ x: -80, y: 30 }]);
    expect(crossedBy(way, new RectIndex([from, to])).size).toBe(0);
    expect(passes(way, [{ x: -80, y: 30 }])).toBe(true);
  });

  it('goes around an obstacle between two points', () => {
    const card = { x: 200, y: 0, width: 100, height: 60 };
    const obstacles = new RectIndex([card]);
    const way = orthogonalThrough(start, end, [{ x: 150, y: 30 }], from, to, obstacles);
    expect(crossedBy(way, obstacles).size).toBe(0);
  });

  const at = fc.integer({ min: -600, max: 900 });
  const point = fc.record({ x: at, y: at });
  const length = fc.integer({ min: 20, max: 200 });
  const card: fc.Arbitrary<Rect> = fc.record({ x: at, y: at, width: length, height: length });
  const onBorder = (rect: Rect, side: number): Point => {
    const x = rect.x + Math.round(rect.width / 2);
    const y = rect.y + Math.round(rect.height / 2);
    return [
      { x, y: rect.y },
      { x: rect.x + rect.width, y },
      { x, y: rect.y + rect.height },
      { x: rect.x, y },
    ][side]!;
  };
  const side = fc.integer({ min: 0, max: 3 });
  const inside = (p: Point, r: Rect) =>
    p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;

  it('is upright, ends on both elements and passes every point outside them in order', () => {
    // A coarse grid as well, so that points often share a place or a line.
    const coarse = fc.record({
      x: fc.constantFrom(-100, 0, 100, 200),
      y: fc.constantFrom(-100, 0, 100, 200),
    });
    fc.assert(
      fc.property(
        card,
        card,
        side,
        side,
        fc.array(fc.oneof(point, coarse), { maxLength: 5 }),
        (a, b, s, e, points) => {
          const first = onBorder(a, s);
          const last = onBorder(b, e);
          const way = orthogonalThrough(first, last, points, a, b);
          const wanted = points.filter((p) => !inside(p, a) && !inside(p, b));
          expect(upright(way)).toBe(true);
          expect(way[0]).toEqual(first);
          expect(way[way.length - 1]).toEqual(last);
          expect(passes(way, wanted)).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('is the line of orthogonal when every point is inside an element', () => {
    fc.assert(
      fc.property(card, card, side, side, (a, b, s, e) => {
        const first = onBorder(a, s);
        const last = onBorder(b, e);
        const middle = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
        expect(orthogonalThrough(first, last, [middle], a, b)).toEqual(
          orthogonal(first, last, a, b),
        );
      }),
    );
  });

  it.each([1e16, 1e300])(
    'gives an upright line to an element at %s, where a step is lost',
    (at) => {
      const far = { x: at, y: at, width: 100, height: 60 };
      const points = [{ x: 200, y: 90 }];
      const way = orthogonalThrough(start, { x: at, y: at }, points, from, far);
      expect(upright(way)).toBe(true);
      expect(passes(way, points)).toBe(true);
      expect([way[0], way[way.length - 1]]).toEqual([start, { x: at, y: at }]);
    },
  );

  it('gives an upright line for any finite points', () => {
    const value = fc.double({ noNaN: true, noDefaultInfinity: true });
    fc.assert(
      fc.property(fc.array(fc.record({ x: value, y: value }), { maxLength: 4 }), (points) => {
        expect(upright(route(points))).toBe(true);
      }),
    );
  });
});
