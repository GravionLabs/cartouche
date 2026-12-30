import type { DataFlowElement, DataFlowElementType } from '@gravionlabs/cartouche-dfd';
import type { Direction, Spacing } from '@gravionlabs/cartouche-format';

/** What an element of each type is called, also the name of a new one. */
export const TYPE_TEXTS: Readonly<Record<DataFlowElementType, string>> = {
  external: 'External entity',
  process: 'Process',
  store: 'Data store',
  boundary: 'Trust boundary',
};

export const DIRECTION_TEXTS: Readonly<Record<Direction, string>> = {
  'top-bottom': 'Top to bottom',
  'bottom-top': 'Bottom to top',
  'left-right': 'Left to right',
  'right-left': 'Right to left',
};

export const SPACING_TEXTS: Readonly<Record<Spacing, string>> = {
  compact: 'Compact',
  normal: 'Normal',
  spacious: 'Spacious',
};

/** A text on one line, as it is told. */
export const onOneLine = (text: string): string => text.replace(/\s*\n\s*/g, ' ');

/** A name on one line. */
export const elementName = ({ name }: DataFlowElement): string => onOneLine(name);
