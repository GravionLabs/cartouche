// Data flow diagrams for the specs of the exporters.

import { dataFlowDiagramKind } from './kind';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';

export function diagram(elements: DataFlowElement[], flows: DataFlow[] = []): DataFlowDiagram {
  return { ...dataFlowDiagramKind.create('A'), elements, flows };
}

/** Every type, a boundary in a boundary, and flows that cross none, one and two boundaries. */
export const nested: DataFlowDiagram = {
  ...diagram(
    [
      { id: 'customer', type: 'external', name: 'Customer' },
      { id: 'cloud', type: 'boundary', name: 'Cloud' },
      { id: 'web', type: 'process', name: 'Web', description: 'Serves\npages.', parent: 'cloud' },
      { id: 'data', type: 'boundary', name: 'Data zone', parent: 'cloud' },
      { id: 'orders', type: 'store', name: 'Orders', parent: 'data' },
      { id: 'report', type: 'process', name: 'Report', parent: 'data' },
    ],
    [
      { id: 'ask', from: 'customer', to: 'web', text: 'cart', protocol: 'HTTPS' },
      { id: 'save', from: 'web', to: 'orders', text: 'order' },
      { id: 'read', from: 'orders', to: 'report' },
      { id: 'send', from: 'report', to: 'customer', protocol: 'SMTP' },
    ],
  ),
  name: 'Shop',
  description: 'Sells goods.',
  direction: 'left-right',
};

/** Signs and words that the targets read as syntax. */
export const AWKWARD = [
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_',
  'two\nlines',
  'direction TB',
  'end',
  'subgraph x',
  'flowchart LR',
  '@enduml',
  'title x',
  'a --> b',
  'a ==> b',
  'x"]\nn9["y',
  '}',
  '- item',
  '1. item',
  '# heading',
  '```',
  '%%{init: {}}%%',
  ' ',
  '\n',
];

/** A diagram that has the text wherever it can have one, also as ids. */
export function filledWith(value: string): DataFlowDiagram {
  return {
    ...diagram(
      [
        { id: value, type: 'boundary', name: value, description: value },
        { id: 'p', type: 'process', name: value, description: value, parent: value },
        { id: 's', type: 'store', name: value, parent: value },
        { id: 'x', type: 'external', name: value },
      ],
      [
        { id: value, from: 'x', to: 'p', text: value, protocol: value },
        { id: 't', from: 'p', to: 's', protocol: value },
        { id: 'u', from: value, to: 'gone', text: value },
      ],
    ),
    name: value,
    description: value,
  };
}
