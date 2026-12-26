// Where lines meet the shapes that do not fill their rectangle.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { C4_CARD, type C4Look } from './size';

/** How far the outline lies behind the side of the rectangle, `at` pixels along that side. */
function depth(look: C4Look, side: 'level' | 'upright', at: number, length: number): number {
  const { lid, cap, round } = C4_CARD;
  /** The ellipse that spans the whole side, `reach` deep. */
  const arc = (reach: number) => {
    const u = Math.min(1, Math.abs((2 * at) / length - 1));
    return reach * (1 - Math.sqrt(1 - u * u));
  };
  if (look === 'database' && side === 'level') return arc(lid);
  if (look === 'queue' && side === 'upright') return arc(cap);
  if (look !== 'person') return 0;
  const corner = Math.max(0, round - Math.max(0, Math.min(at, length - at)));
  return round - Math.sqrt(round * round - corner * corner);
}

/**
 * The end of a line, on a side of the rectangle of an element, moved along its last piece, which
 * comes from `next`, onto the outline of what is drawn there.
 */
export function ontoOutline(point: Point, next: Point, rect: Rect, look: C4Look): Point {
  const { x, y, width, height } = rect;
  if (point.x === next.x && (point.y === y || point.y === y + height)) {
    const by = depth(look, 'level', point.x - x, width);
    return { x: point.x, y: point.y === y ? y + by : y + height - by };
  }
  if (point.y === next.y && (point.x === x || point.x === x + width)) {
    const by = depth(look, 'upright', point.y - y, height);
    return { x: point.x === x ? x + by : x + width - by, y: point.y };
  }
  return point;
}
