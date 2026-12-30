// axe on the views of a flowchart under every theme.
import { describeKindA11y } from '../../testing/kind-a11y';
import { flowchartEditor } from './flowchart-editor';

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - id: stock
    shape: decision
    text: In stock?
  - id: store
    shape: database
    text: Orders
    color: blue
  - id: ship
    type: group
    text: Shipping
  - id: pack
    text: Pack
    parent: ship
lines:
  - id: yes
    from: stock
    to: pack
    text: yes
  - id: save
    from: stock
    to: store
    style: dotted
`;

describeKindA11y('flowcharts', flowchartEditor, [
  { name: 'a flowchart', text: SAMPLE, shown: '.flow-node' },
  {
    name: 'an empty flowchart',
    text: 'kind: flowchart\nversion: 1\nname: Empty\n',
    shown: 'cx-flowchart-canvas .empty-diagram button',
  },
  {
    name: 'the text of a node being typed',
    text: SAMPLE,
    shown: 'cx-flowchart-canvas .rename',
    naming: 'stock',
  },
]);
