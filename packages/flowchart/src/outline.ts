// Where lines meet the shapes that do not fill their rectangle.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { FlowchartShape } from './model';
import { FLOWCHART_CARD } from './size';

/** A side of the rectangle of a node. */
type Side = 'top' | 'bottom' | 'left' | 'right';

/** How far the outline lies behind a side of the rectangle, `at` pixels along that side. */
function depth(shape: FlowchartShape, side: Side, at: number, { width, height }: Rect): number {
  const level = side === 'top' || side === 'bottom';
  const length = level ? width : height;
  const across = level ? height : width;
  /** -1 at one end of the side, 0 in its middle, 1 at the other end. */
  const u = Math.max(-1, Math.min(1, (2 * at) / length - 1));
  /** The ellipse that spans the whole side, `reach` deep. */
  const arc = (reach: number) => reach * (1 - Math.sqrt(1 - u * u));
  switch (shape) {
    case 'decision':
      return (across / 2) * Math.abs(u);
    case 'circle':
      return arc(across / 2);
    case 'database':
      return level ? arc(FLOWCHART_CARD.lid) : 0;
    case 'terminator': {
      const radius = height / 2;
      const corner = Math.max(0, radius - Math.max(0, Math.min(at, length - at)));
      return radius - Math.sqrt(radius * radius - corner * corner);
    }
    case 'input-output': {
      const slant = Math.min(FLOWCHART_CARD.slant, width / 2);
      if (side === 'left') return slant * (1 - at / height);
      if (side === 'right') return slant * (at / height);
      // The slanted sides cut off the left end of the upper side and the right end of the lower one.
      const short = side === 'top' ? slant - at : at - (width - slant);
      return (height * Math.max(0, short)) / slant;
    }
    case 'process':
    case 'subprocess':
      return 0;
  }
}

/**
 * The end of a line, on a side of the rectangle of a node, moved along its last piece, which comes
 * from `next`, onto the outline of the shape that is drawn there.
 */
export function ontoShape(point: Point, next: Point, rect: Rect, shape: FlowchartShape): Point {
  const { x, y, width, height } = rect;
  if (point.x === next.x && (point.y === y || point.y === y + height)) {
    const top = point.y === y;
    const by = depth(shape, top ? 'top' : 'bottom', point.x - x, rect);
    return { x: point.x, y: top ? y + by : y + height - by };
  }
  if (point.y === next.y && (point.x === x || point.x === x + width)) {
    const left = point.x === x;
    const by = depth(shape, left ? 'left' : 'right', point.y - y, rect);
    return { x: left ? x + by : x + width - by, y: point.y };
  }
  return point;
}
