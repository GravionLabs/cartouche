// The room an element takes and the texts on it, from the fixed estimate of `textSize`. In pixels.

import { textSize, wrapText } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { DataFlow, DataFlowElement } from './model';

/** The measures an element is made of, for whoever draws it. */
export const DATA_FLOW_CARD = {
  line: textSize('x').height,
  paddingX: 14,
  paddingY: 10,
  minWidth: 140,
  /** The characters of a row of a card, after which it is wrapped. */
  wrap: 26,
  /** The same for a label: narrower, so that it stays at its line. */
  labelWrap: 18,
  /** The radius of the corners of a process; less in a low box. */
  round: 24,
  /** The radius of the corners of a boundary. */
  frame: 8,
} as const;

export interface DataFlowTexts {
  readonly name: readonly string[];
  readonly description: readonly string[];
}

/** The rows of an element. A boundary has no description, only its name as a heading. */
export function dataFlowTexts({ type, name, description }: DataFlowElement): DataFlowTexts {
  const { wrap } = DATA_FLOW_CARD;
  return {
    name: wrapText(name, wrap),
    description: type === 'boundary' ? [] : wrapText(description ?? '', wrap),
  };
}

/**
 * The size of an element. For a boundary that others lie in (`holds`) it is the least it takes: its
 * height is that of its heading.
 */
export function dataFlowSize(element: DataFlowElement, holds = false): Size {
  const { line, paddingX, paddingY, minWidth } = DATA_FLOW_CARD;
  const texts = dataFlowTexts(element);
  const rows = [...texts.name, ...texts.description];
  const width = textSize(rows.join('\n')).width + 2 * paddingX;
  const height = rows.length * line + 2 * paddingY;
  if (holds) return { width, height };
  // A boundary with nothing in it: its heading and room for a row below.
  const room = element.type === 'boundary' ? line + 2 * paddingY : 0;
  return { width: Math.max(minWidth, width), height: height + room };
}

/** The label of a flow: its text and below it its protocol in brackets; empty for neither. */
export const dataFlowLabel = ({ text, protocol }: DataFlow): string =>
  [text ?? '', protocol ? `[${protocol}]` : '']
    .flatMap((part) => wrapText(part, DATA_FLOW_CARD.labelWrap))
    .join('\n');
