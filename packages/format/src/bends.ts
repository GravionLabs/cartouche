// What happens to the list of bends of a line (ADR 1011), as pure functions. They name no kind of
// diagram. A list is never changed; when nothing changes, the list itself is returned.

import { type Point, roundPoint } from './point';

/** All bends moved by the offset. */
export function shiftedBends(bends: readonly Point[], by: Point): readonly Point[] {
  if (bends.length === 0 || (by.x === 0 && by.y === 0)) return bends;
  return bends.map(({ x, y }) => roundPoint({ x: x + by.x, y: y + by.y }));
}

/**
 * The bends of a line whose ends moved by these offsets: by the same offset, the bends move with
 * them; else they stay.
 */
export function bendsAfterMove(bends: readonly Point[], from: Point, to: Point): readonly Point[] {
  return from.x === to.x && from.y === to.y ? shiftedBends(bends, from) : bends;
}

/** With a bend at `index`, before the one there; `bends.length` adds it at the end. */
export function bendInserted(
  bends: readonly Point[],
  index: number,
  point: Point,
): readonly Point[] {
  if (!Number.isInteger(index) || index < 0 || index > bends.length) return bends;
  return [...bends.slice(0, index), roundPoint(point), ...bends.slice(index)];
}

/** With the bend at `index` at another place; a place outside the list changes nothing. */
export function bendMoved(bends: readonly Point[], index: number, point: Point): readonly Point[] {
  const old = bends[index];
  const to = roundPoint(point);
  if (!old || (old.x === to.x && old.y === to.y)) return bends;
  return bends.map((bend, i) => (i === index ? to : bend));
}

/** Without the bend at `index`; a place outside the list changes nothing. */
export function bendRemoved(bends: readonly Point[], index: number): readonly Point[] {
  return bends[index] ? bends.filter((_, i) => i !== index) : bends;
}
