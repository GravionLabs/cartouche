// The shape of each type of element, and where lines meet it.

import { cornerDepth, num, ontoSide, rectElement, rectPath } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { DataFlowElementType } from './model';
import { DATA_FLOW_CARD } from './size';

/** The radius of the corners of a type in a box. */
export function radiusOf(type: DataFlowElementType, { width, height }: Rect): number {
  if (type === 'process') return Math.min(DATA_FLOW_CARD.round, width / 2, height / 2);
  return type === 'boundary' ? DATA_FLOW_CARD.frame : 0;
}

/** The two lines of a store, above and below its text. */
function storeLines({ x, y, width, height }: Rect): string {
  return [y, y + height].map((at) => `M${num(x)} ${num(at)}H${num(x + width)}`).join('');
}

/**
 * The same shape as paths, for the canvas of the editor: `body` is filled, and `lines` is what has a
 * line, which is the outline of the body but for a store.
 */
export function dataFlowOutline(
  type: DataFlowElementType,
  box: Rect,
): { readonly body: string; readonly lines: string } {
  const body = rectPath(box, radiusOf(type, box));
  return { body, lines: type === 'store' ? storeLines(box) : body };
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
    return `${rectElement(box, 0, fill)}<path d="${storeLines(box)}" fill="none" ${line}/>`;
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
