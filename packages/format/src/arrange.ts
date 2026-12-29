// Arranging and placing boxes, as every kind of diagram with movable boxes needs it.

import type { Alignment, Axis, Direction } from './direction';
import type { Point, Rect } from './point';

/** The room left between what was there and what is added or pasted beside it. */
export const PASTE_GAP = 40;

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The smallest rectangle around all of these, of which there is at least one. */
export function unionRects(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

/**
 * The places of the boxes brought to the left, right, top or bottom edge of the outermost of them,
 * or to the middle between these edges; in the order given.
 */
export function alignedPlaces(rects: readonly Rect[], alignment: Alignment): readonly Point[] {
  const across = alignment === 'left' || alignment === 'center' || alignment === 'right';
  const [at, size] = across ? (['x', 'width'] as const) : (['y', 'height'] as const);
  const start = Math.min(...rects.map((r) => r[at]));
  const end = Math.max(...rects.map((r) => r[at] + r[size]));
  return rects.map((r) => {
    const value =
      alignment === 'left' || alignment === 'top'
        ? start
        : alignment === 'right' || alignment === 'bottom'
          ? end - r[size]
          : (start + end - r[size]) / 2;
    return { x: r.x, y: r.y, [at]: value };
  });
}

/**
 * The places of the boxes spread between the outermost edges, with the same gap from one to the next
 * and in the order of their middles; in the order given. Without room for all, the gap is negative.
 */
export function distributedPlaces(rects: readonly Rect[], axis: Axis): readonly Point[] {
  const [at, size] = axis === 'across' ? (['x', 'width'] as const) : (['y', 'height'] as const);
  const start = Math.min(...rects.map((r) => r[at]));
  const end = Math.max(...rects.map((r) => r[at] + r[size]));
  const taken = rects.reduce((sum, r) => sum + r[size], 0);
  const gap = (end - start - taken) / (rects.length - 1);
  const middle = (r: Rect) => r[at] + r[size] / 2;
  const places = new Map<Rect, number>();
  let next = start;
  for (const r of [...rects].sort((a, b) => middle(a) - middle(b))) {
    places.set(r, next);
    next += r[size] + gap;
  }
  return rects.map((r) => ({ x: r.x, y: r.y, [at]: places.get(r)! }));
}

/** Of the places right, below, left and above: the one the flow runs to first, the one back last. */
const FLOW_ORDER: Readonly<Record<Direction, readonly number[]>> = {
  'top-bottom': [1, 0, 2, 3],
  'bottom-top': [3, 0, 2, 1],
  'left-right': [0, 1, 3, 2],
  'right-left': [2, 1, 3, 0],
};

/**
 * The first free place to the right of a rectangle, below it, left of it and above it, each past
 * whatever is in the way there. With a `direction` they come in the order of a flow that runs there:
 * ahead first, then to the sides, then back.
 */
export function placesBeside(
  from: Rect,
  { width, height }: Rect,
  others: readonly Rect[],
  { direction }: { readonly direction?: Direction } = {},
): readonly Rect[] {
  const slide = (start: Point, past: (other: Rect) => Partial<Point>): Rect => {
    let rect = { ...start, width, height };
    for (;;) {
      const other = others.find((candidate) => overlaps(rect, candidate));
      if (!other) return rect;
      rect = { ...rect, ...past(other) };
    }
  };
  const { x, y } = from;
  const places = [
    slide({ x: x + from.width + PASTE_GAP, y }, (o) => ({ x: o.x + o.width + PASTE_GAP })),
    slide({ x, y: y + from.height + PASTE_GAP }, (o) => ({ y: o.y + o.height + PASTE_GAP })),
    slide({ x: x - PASTE_GAP - width, y }, (o) => ({ x: o.x - PASTE_GAP - width })),
    slide({ x, y: y - PASTE_GAP - height }, (o) => ({ y: o.y - PASTE_GAP - height })),
  ];
  return direction ? FLOW_ORDER[direction].map((i) => places[i]!) : places;
}

/**
 * Places for a block that cover nothing, the best first: beside `originals`, to their right or else
 * below them; without, around `middle`, the nearest first.
 */
export function placesFor(
  block: Rect,
  obstacles: readonly Rect[],
  originals: Rect | undefined,
  middle: Point | undefined,
  fits: (rect: Rect) => boolean = () => true,
): readonly Point[] {
  const { width, height } = block;
  const slide = (start: Point, past: (other: Rect) => Partial<Point>): Rect => {
    let rect = { ...start, width, height };
    for (;;) {
      const other = obstacles.find((candidate) => overlaps(rect, candidate));
      if (!other) return rect;
      rect = { ...rect, ...past(other) };
    }
  };
  const right = (from: Point) => slide(from, (o) => ({ x: o.x + o.width + PASTE_GAP }));
  const down = (from: Point) => slide(from, (o) => ({ y: o.y + o.height + PASTE_GAP }));
  if (originals) {
    const places = [
      right({ x: originals.x + originals.width + PASTE_GAP, y: originals.y }),
      down({ x: originals.x, y: originals.y + originals.height + PASTE_GAP }),
    ];
    const fitting = places.filter(fits);
    return fitting.length > 0 ? fitting : places.slice(0, 1);
  }
  const all = obstacles.length > 0 ? unionRects(obstacles) : undefined;
  const start = middle
    ? { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2) }
    : { x: all ? all.x + all.width + PASTE_GAP : 0, y: all ? all.y : 0 };
  const distance = (r: Rect) => Math.hypot(r.x - start.x, r.y - start.y);
  return [
    right(start),
    down(start),
    slide(start, (o) => ({ x: o.x - PASTE_GAP - width })),
    slide(start, (o) => ({ y: o.y - PASTE_GAP - height })),
  ].sort((a, b) => distance(a) - distance(b));
}
