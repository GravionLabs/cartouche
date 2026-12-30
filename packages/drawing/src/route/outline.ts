// Where a line leaves the shape at one of its ends.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { Side } from '../svg/shapes';

/** A shape that fills a rectangle: the rectangle itself, or the ellipse within it. */
export type Outline = 'rect' | 'ellipse';

/**
 * Where the straight line from `inner` towards `outer` leaves the shape in `rect`. `inner` lies in
 * the shape; one that does not is taken as its middle. The middle itself when both are one point.
 */
export function leaving(shape: Outline, rect: Rect, inner: Point, outer: Point): Point {
  const a = rect.width / 2;
  const b = rect.height / 2;
  const center = { x: rect.x + a, y: rect.y + b };
  if (a <= 0 || b <= 0) return center;
  // In units of the half axes: the ellipse is the circle of radius 1, the rectangle a square.
  let u = (inner.x - center.x) / a;
  let v = (inner.y - center.y) / b;
  const within =
    shape === 'ellipse' ? Math.hypot(u, v) < 1 : Math.max(Math.abs(u), Math.abs(v)) < 1;
  if (!within) [u, v] = [0, 0];
  const du = (outer.x - (center.x + u * a)) / a;
  const dv = (outer.y - (center.y + v * b)) / b;
  if (du === 0 && dv === 0) return center;

  let t: number;
  if (shape === 'ellipse') {
    const square = du * du + dv * dv;
    const half = u * du + v * dv;
    t = (-half + Math.sqrt(half * half - square * (u * u + v * v - 1))) / square;
  } else {
    const limit = (from: number, by: number) => (by === 0 ? Infinity : (Math.sign(by) - from) / by);
    t = Math.min(limit(u, du), limit(v, dv));
  }
  return { x: center.x + (u + t * du) * a, y: center.y + (v + t * dv) * b };
}

/**
 * How far a round corner lies behind the side of its rectangle, `at` pixels along that side of this
 * `length`.
 */
export function cornerDepth(radius: number, at: number, length: number): number {
  const corner = Math.max(0, radius - Math.max(0, Math.min(at, length - at)));
  return radius - Math.sqrt(radius * radius - corner * corner);
}

/**
 * The end of a line, on a side of a rectangle, moved along its last piece, which comes from `next`,
 * onto the outline of what is drawn there. `depth` is how far that lies behind a side, `at`
 * pixels along the side of this `length`.
 */
export function ontoSide(
  point: Point,
  next: Point,
  { x, y, width, height }: Rect,
  depth: (side: Side, at: number, length: number) => number,
): Point {
  if (point.x === next.x && (point.y === y || point.y === y + height)) {
    const top = point.y === y;
    const by = depth(top ? 'top' : 'bottom', point.x - x, width);
    return { x: point.x, y: top ? y + by : y + height - by };
  }
  if (point.y === next.y && (point.x === x || point.x === x + width)) {
    const left = point.x === x;
    const by = depth(left ? 'left' : 'right', point.y - y, height);
    return { x: left ? x + by : x + width - by, y: point.y };
  }
  return point;
}
