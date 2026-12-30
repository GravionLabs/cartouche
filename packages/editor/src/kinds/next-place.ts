// Where an element goes that is added where a line was let go, for whatever kind.
import type { Point, Rect } from '@gravionlabs/cartouche-format';
// Not the package as a whole, which brings YAML and the layout: the shell places notes with this.
import { overlaps, placesFor } from '@gravionlabs/cartouche-format/arrange';
import { onDot } from '../canvas/grid-preference';

/** From where to where a new element may reach across the flow, as a lane allows. */
export interface Room {
  readonly axis: 'x' | 'y';
  readonly start: number;
  readonly end: number;
}

/** How far apart, and how many at most, the places tried in a lane are. */
const LANE_STEP = 10;
const LANE_STEPS = 24;

/**
 * Places for an element of this size around `at` that cover none of the others, the nearest first, on
 * the grid with a `gap`; the last one is that inside the room, in the middle of one too narrow for it.
 */
export function nextPlaces(
  { width, height }: Rect,
  at: Point,
  others: readonly Rect[],
  room: Room | undefined,
  gap: number | undefined,
): readonly Point[] {
  const snap = (value: number, round = Math.round) =>
    gap === undefined ? Math.round(value) : onDot(value, gap, round);
  const free = ({ x, y }: Point) => !others.some((o) => overlaps({ x, y, width, height }, o));
  const around = (start: Point): Point[] =>
    placesFor({ ...start, width, height }, others, undefined, {
      x: start.x + width / 2,
      y: start.y + height / 2,
    })
      .map(({ x, y }) => ({ x: snap(x), y: snap(y) }))
      .filter(free);
  const wanted = { x: at.x - width / 2, y: at.y - height / 2 };
  const start = { x: snap(wanted.x), y: snap(wanted.y) };
  const distance = ({ x, y }: Point) => Math.hypot(x - start.x, y - start.y);
  const nearestFirst = (places: readonly Point[]) =>
    [...new Map(places.map((place) => [`${place.x} ${place.y}`, place])).values()].sort(
      (a, b) => distance(a) - distance(b),
    );
  if (!room) return [...nearestFirst(around(start)), start];

  const { axis } = room;
  const last = room.end - (axis === 'x' ? width : height);
  const inside =
    last < room.start
      ? (room.start + last) / 2
      : Math.min(Math.max(wanted[axis], room.start), last);
  // A node farther into an empty lane can push the lanes after it, so also those nearer its start.
  const back = Math.max(inside - room.start, 0);
  const step = Math.max(gap ?? LANE_STEP, back / LANE_STEPS);
  const tried = Array.from({ length: Math.floor(back / step) + 1 }, (_, i) => inside - i * step);
  const across = new Set(
    [...tried, room.start].flatMap((value) => [snap(value, Math.ceil), snap(value, Math.floor)]),
  );
  const inLane = [...across].flatMap((value) => around({ ...start, [axis]: value }));
  const [middle] = around({ ...start, [axis]: snap(inside) });
  return [...nearestFirst([...around(start), ...inLane]), middle ?? start];
}
