import type { DataFlowElement, DataFlowElementType } from '@gravionlabs/cartouche-dfd';

/** What an element of each type is called, also the name of a new one. */
export const TYPE_TEXTS: Readonly<Record<DataFlowElementType, string>> = {
  external: 'External entity',
  process: 'Process',
  store: 'Data store',
  boundary: 'Trust boundary',
};

/** A text on one line, as it is told. */
export const onOneLine = (text: string): string => text.replace(/\s*\n\s*/g, ' ');

/** A name on one line. */
export const elementName = ({ name }: DataFlowElement): string => onOneLine(name);
