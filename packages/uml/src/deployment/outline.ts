// The visible outline of the box of a node, which is less than its rectangle at two corners.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { DEPLOYMENT_CARD } from './size';

/**
 * The end of a level or upright piece of a line that comes from `next` and ends on the rectangle of
 * a node, moved along it onto the outline of its box: where the box is cut off at the top left and
 * at the bottom right, the rectangle is not the box.
 */
export function onNodeOutline(end: Point, next: Point, { x, y, width, height }: Rect): Point {
  const { depth } = DEPLOYMENT_CARD;
  const [right, bottom] = [x + width, y + height];
  if (end.y === next.y) {
    if (end.x === x && end.y < y + depth) return { x: x + y + depth - end.y, y: end.y };
    if (end.x === right && end.y > bottom - depth) {
      return { x: right - (end.y - (bottom - depth)), y: end.y };
    }
  } else if (end.x === next.x) {
    if (end.y === y && end.x < x + depth) return { x: end.x, y: y + depth - (end.x - x) };
    if (end.y === bottom && end.x > right - depth) {
      return { x: end.x, y: bottom - (end.x - (right - depth)) };
    }
  }
  return end;
}
