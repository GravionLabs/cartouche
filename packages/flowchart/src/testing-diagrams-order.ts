// A flowchart with groups for the specs of the edits.

import { parseFlowchart } from './parse';

export const order = parseFlowchart(`kind: flowchart
version: 1
name: Order
nodes:
  - { id: start, shape: terminator, text: Order received, position: { x: 0, y: 0 } }
  - { id: check, shape: decision, text: In stock?, position: { x: 0, y: 120 } }
  - { id: warehouse, type: group, text: Warehouse, color: teal }
  - { id: shelf, type: group, text: Shelf, parent: warehouse }
  - { id: pack, text: Pack the goods, position: { x: 0, y: 280 }, parent: shelf }
  - { id: stock, shape: database, text: Stock, position: { x: 240, y: 280 }, parent: warehouse }
  - { id: reorder, shape: subprocess, text: Reorder, position: { x: 240, y: 120 } }
lines:
  - { id: received, from: start, to: check }
  - { id: available, from: check, to: pack, text: in stock }
  - { id: missing, from: check, to: reorder, text: sold out }
  - { id: books, from: pack, to: stock, style: dotted, arrow: both }
`);
