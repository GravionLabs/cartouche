// The shape of each type of element, and where lines meet it.

import { cornerDepth, num, ontoSide, rectElement } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { DataFlowElementType } from './model';
import { DATA_FLOW_CARD } from './size';

/** The radius of the corners of a type in a box. */
export function radiusOf(type: DataFlowElementType, { width, height }: Rect): number {
  if (type === 'process') return Math.min(DATA_FLOW_CARD.round, width / 2, height / 2);
  return type === 'boundary' ? DATA_FLOW_CARD.frame : 0;
}

/**
 * An external entity as a rectangle, a process with round corners, a store as two parallel lines and a
 * boundary as a dashed frame. `fill` is the attributes that fill it, `color` that of its lines.
 */
export function dataFlowShape(
  type: DataFlowElementType,
  box: Rect,
  { fill, color }: { readonly fill: string; readonly color: string },
): string {
  const line = `stroke="${color}" stroke-width="1.5"`;
  if (type === 'store') {
    const [left, right, top, bottom] = [box.x, box.x + box.width, box.y, box.y + box.height];
    const lines = [top, bottom].map((y) => `M${num(left)} ${num(y)}H${num(right)}`).join('');
    return `${rectElement(box, 0, fill)}<path d="${lines}" fill="none" ${line}/>`;
  }
  const dashed = type === 'boundary' ? ' stroke-dasharray="12 6"' : '';
  return rectElement(box, radiusOf(type, box), `${fill} ${line}${dashed}`);
}

/** The end of a line on the outline of an element, as of `ontoSide`. */
export const ontoShape = (
  point: Point,
  next: Point,
  rect: Rect,
  type: DataFlowElementType,
): Point =>
  ontoSide(point, next, rect, (_, at, length) =>
    type === 'process' ? cornerDepth(radiusOf(type, rect), at, length) : 0,
  );
