import type { FlowchartNode, FlowchartShape } from '@gravionlabs/cartouche-flowchart';

/** What each shape is called, also the text of a new node. */
export const SHAPE_TEXTS: Readonly<Record<FlowchartShape, string>> = {
  process: 'Process',
  decision: 'Decision',
  terminator: 'Terminator',
  'input-output': 'Input or output',
  database: 'Database',
  subprocess: 'Subprocess',
  circle: 'Circle',
};

/** The text of a node in one line, as it is told. */
export const nodeName = ({ text }: Pick<FlowchartNode, 'text'>): string =>
  text.replace(/\s*\n\s*/g, ' ');
