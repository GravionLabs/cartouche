// Where lines meet the shapes that do not fill their rectangle.

import { cornerDepth, ontoSide, type Side } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { C4_CARD, type C4Look } from './size';

/** How far the outline lies behind the side of the rectangle, `at` pixels along that side. */
function depth(look: C4Look, side: Side, at: number, length: number): number {
  const { lid, cap, round } = C4_CARD;
  /** The ellipse that spans the whole side, `reach` deep. */
  const arc = (reach: number) => {
    const u = Math.min(1, Math.abs((2 * at) / length - 1));
    return reach * (1 - Math.sqrt(1 - u * u));
  };
  const level = side === 'top' || side === 'bottom';
  if (look === 'database' && level) return arc(lid);
  if (look === 'queue' && !level) return arc(cap);
  return look === 'person' ? cornerDepth(round, at, length) : 0;
}

/** The end of a line on the outline of an element, as of `ontoSide`. */
export const ontoOutline = (point: Point, next: Point, rect: Rect, look: C4Look): Point =>
  ontoSide(point, next, rect, (side, at, length) => depth(look, side, at, length));
