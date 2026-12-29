// The room a node takes and how its shape shares it with the text, from the fixed estimate of
// `textSize`. In pixels.

import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { FlowchartLine, FlowchartNode, FlowchartShape } from './model';

/** The measures a node is made of, for whoever draws it. */
export const FLOWCHART_CARD = {
  line: textSize('x').height,
  paddingX: 12,
  paddingY: 10,
  minWidth: 120,
  /** The corners of a process, of a subprocess and of a group. */
  radius: 4,
  /** How far the upper side of an input or output is to the right of the lower one. */
  slant: 16,
  /** The half height of the ellipses of a database. */
  lid: 10,
  /** The room of each of the two bars of a subprocess. */
  bar: 10,
  /** The least diameter of a circle. */
  circle: 56,
} as const;

export const shapeOf = ({ shape }: FlowchartNode): FlowchartShape => shape ?? 'process';

/** The size of a node that nothing lies in: its shape around its text. */
function cardSize(shape: FlowchartShape, text: Size): Size {
  const { paddingX, paddingY, minWidth, slant, lid, bar, circle } = FLOWCHART_CARD;
  const width = text.width + 2 * paddingX;
  const height = text.height + 2 * paddingY;
  const atLeast = (w: number, h = height): Size => ({
    width: Math.max(minWidth, Math.ceil(w)),
    height: Math.ceil(h),
  });
  switch (shape) {
    case 'process':
      return atLeast(width);
    case 'decision':
      // A box of the text in the middle of a diamond touches its sides when the diamond is twice
      // as wide and twice as high.
      return atLeast(2 * width, 2 * height);
    case 'terminator':
      return atLeast(width + height);
    case 'input-output':
      return atLeast(width + 2 * slant);
    case 'database':
      return atLeast(width, height + 2 * lid + lid / 2);
    case 'subprocess':
      return atLeast(width + 2 * bar);
    case 'circle': {
      const diameter = Math.max(circle, Math.ceil(Math.hypot(width, height)));
      return { width: diameter, height: diameter };
    }
  }
}

/**
 * The size of a node or a group. For one that is drawn as a frame around others (`holds`) it is the
 * least it takes: its height is that of its heading.
 */
export function flowchartSize(node: FlowchartNode, holds = false): Size {
  const { paddingX, paddingY, minWidth, line } = FLOWCHART_CARD;
  const text = textSize(node.text);
  if (holds) return { width: text.width + 2 * paddingX, height: text.height + 2 * paddingY };
  if (node.type === 'group') {
    // A group with nothing in it: its heading and room for a row below.
    return {
      width: Math.max(minWidth, text.width + 2 * paddingX),
      height: text.height + 2 * paddingY + line + 2 * paddingY,
    };
  }
  return cardSize(shapeOf(node), text);
}

/** The label of a line; empty without a text. */
export const flowchartLabel = ({ text }: FlowchartLine): string => text ?? '';
