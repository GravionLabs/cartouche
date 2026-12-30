// axe on the views of a data flow diagram under every theme.
import { describeKindA11y } from '../../testing/kind-a11y';
import { dataFlowDiagramEditor } from './dfd-diagram-editor';

const SAMPLE = `kind: data-flow-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: external
    name: Customer
  - id: cloud
    type: boundary
    name: Cloud
  - id: web
    name: Web
    description: Checks the order.
    parent: cloud
  - id: orders
    type: store
    name: Orders
    color: blue
    parent: cloud
flows:
  - id: order
    from: customer
    to: web
    text: order
    protocol: HTTPS
  - id: save
    from: web
    to: orders
`;

describeKindA11y('data flow diagrams', dataFlowDiagramEditor, [
  { name: 'a data flow diagram', text: SAMPLE, shown: 'cx-dfd-canvas .type-store' },
  {
    name: 'an empty data flow diagram',
    text: 'kind: data-flow-diagram\nversion: 1\nname: Empty\n',
    shown: 'cx-dfd-canvas .empty-diagram button',
  },
  {
    name: 'the name of an element being typed',
    text: SAMPLE,
    shown: 'cx-dfd-canvas .rename',
    naming: 'web',
  },
]);
