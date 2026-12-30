// Where the texts of lines go, clear of the cards and of each other, for every kind of diagram.

import type { Point, Rect, Size } from '@gravionlabs/cartouche-format';
import { distance, toward } from '../svg/markup';
import { RectIndex, overlaps } from './rect-index';

/** How much of a line stays visible at each end of a label that lies on it. */
const VISIBLE = 6;
/** How far from a point a text at it is looked for, and in which steps. */
const REACH = 240;
const STEP = 4;
/**
 * How far from its line a label may stand, from the line to the nearest side of the label. Enough to
 * get past cards of about 450 px between which a line runs at half their height.
 */
export const LABEL_REACH = 240;

/** A place for a text: the point it is anchored at and the room it takes there. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly anchor?: 'middle' | 'end';
  readonly box: Rect;
}

export function placeAt(x: number, y: number, size: Size, anchor?: 'middle' | 'end'): Place {
  const left = anchor === 'middle' ? x - size.width / 2 : anchor === 'end' ? x - size.width : x;
  return { x, y, anchor, box: { x: left, y: y - size.height / 2, ...size } };
}

/** Places above, below, left and right of a point, the nearest first. */
export function placesAround(point: Point, size: Size): Place[] {
  const places: Place[] = [];
  for (let gap = STEP; gap <= REACH; gap += STEP) places.push(...placesAt(point, size, gap));
  return places;
}

/** The places above, below, left and right of a point, `gap` away from it. */
function placesAt({ x, y }: Point, size: Size, gap: number): Place[] {
  const up = size.height / 2 + gap;
  const aside = size.width / 2 + gap;
  return (
    [
      [0, -up],
      [0, up],
      [-aside, 0],
      [aside, 0],
    ] as const
  ).map(([dx, dy]) => placeAt(x + dx, y + dy, size, 'middle'));
}

/** Places beside a line, the nearest first: at its middle, then towards its ends. */
function besideLine(points: readonly Point[], size: Size): Place[] {
  const along = [0.5, 0.25, 0.75].map((share) => pointAlong(points, share));
  const places: Place[] = [];
  for (let gap = STEP; gap <= LABEL_REACH; gap += STEP) {
    for (const point of along) places.push(...placesAt(point, size, gap));
  }
  return places;
}

const clearOf =
  (...rects: readonly RectIndex[]) =>
  (place: Place) =>
    !rects.some((index) => index.overlaps(place.box));

/** The first place clear of `taken` and of the lines; else the first one clear of `taken`. */
export function freeOf(
  places: readonly Place[],
  taken: RectIndex,
  lines: RectIndex,
): Place | undefined {
  return places.find(clearOf(taken, lines)) ?? places.find(clearOf(taken));
}

/** The room of each straight piece of lines of right angles. */
export function segmentIndex(lines: readonly (readonly Point[])[]): RectIndex {
  const segments = new RectIndex();
  for (const points of lines) {
    points.slice(1).forEach((b, i) => {
      const a = points[i]!;
      segments.add({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      });
    });
  }
  return segments;
}

/**
 * The place of the label of a line: in the middle of it, else beside it, clear of `taken` and if
 * possible of the lines. A label that finds no such place within `LABEL_REACH` covers something of
 * `taken`, but no other text (`placed`) where that can be helped: on its line, or else the nearest
 * place beside it.
 */
export function labelPlace(
  points: readonly Point[],
  size: Size,
  taken: RectIndex,
  placed: RectIndex,
  lines: RectIndex,
): Place {
  const middle = pointAlong(points, 0.5);
  const onLine = placeAt(middle.x, middle.y, size, 'middle');
  const { x, y, width, height } = onLine.box;
  const wide = {
    x: x - VISIBLE,
    y: y - VISIBLE,
    width: width + 2 * VISIBLE,
    height: height + 2 * VISIBLE,
  };
  // In the middle of the line only when both ends of the line still show.
  const hides = [points[0]!, points[points.length - 1]!].some((end) =>
    overlaps(wide, { ...end, width: 0, height: 0 }),
  );
  if (!hides && clearOf(taken)(onLine)) return onLine;
  const beside = besideLine(points, size);
  return freeOf(beside, taken, lines) ?? [onLine, ...beside].find(clearOf(placed)) ?? onLine;
}

/** The point this share of its length along a line. */
export function pointAlong(points: readonly Point[], share: number): Point {
  let rest =
    share * points.slice(1).reduce((sum, point, i) => sum + distance(points[i]!, point), 0);
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1]!, points[i]!);
    if (rest <= length) return toward(points[i - 1]!, points[i]!, rest);
    rest -= length;
  }
  return points[0]!;
}
