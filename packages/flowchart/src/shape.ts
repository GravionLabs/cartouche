// The outline of each shape, for the SVG and for whoever else draws a node.

import { cylinder, diamond, num } from '@gravionlabs/cartouche-drawing';
import type { Rect } from '@gravionlabs/cartouche-format';
import type { FlowchartShape } from './model';
import { FLOWCHART_CARD } from './size';

export interface FlowchartOutline {
  /** The closed outline as a path, which is filled. */
  readonly outline: string;
  /** Lines inside it that are not filled. */
  readonly detail?: string;
}

/** A rectangle with rounded corners as a path. */
function rounded({ x, y, width, height }: Rect, radius: number): string {
  const r = num(radius);
  const arc = (toX: number, toY: number) => `A${r} ${r} 0 0 1 ${num(toX)} ${num(toY)}`;
  const [right, bottom] = [x + width, y + height];
  return [
    `M${num(x + radius)} ${num(y)}H${num(right - radius)}`,
    arc(right, y + radius),
    `V${num(bottom - radius)}`,
    arc(right - radius, bottom),
    `H${num(x + radius)}`,
    arc(x, bottom - radius),
    `V${num(y + radius)}`,
    `${arc(x + radius, y)}Z`,
  ].join('');
}

export function flowchartOutline(shape: FlowchartShape, box: Rect): FlowchartOutline {
  const { x, y, width, height } = box;
  const { radius, slant, lid, bar } = FLOWCHART_CARD;
  switch (shape) {
    case 'process':
      return { outline: rounded(box, radius) };
    case 'decision':
      return { outline: diamond(box) };
    case 'terminator':
      return { outline: rounded(box, height / 2) };
    case 'input-output':
      return {
        outline: `M${num(x + slant)} ${num(y)}H${num(x + width)}L${num(x + width - slant)} ${num(y + height)}H${num(x)}Z`,
      };
    case 'database': {
      const { body, rim } = cylinder(box, lid);
      return { outline: body, detail: rim };
    }
    case 'subprocess':
      return {
        outline: rounded(box, radius),
        detail: [x + bar, x + width - bar]
          .map((at) => `M${num(at)} ${num(y)}V${num(y + height)}`)
          .join(''),
      };
    case 'circle':
      return { outline: rounded(box, width / 2) };
  }
}
