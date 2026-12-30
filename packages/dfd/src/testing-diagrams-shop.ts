// A small valid diagram for the specs: a shop whose data center is a trust boundary.

import { parseDataFlowDiagram } from './parse';

export const shop = parseDataFlowDiagram(`
kind: data-flow-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: external, name: Customer, position: { x: 0, y: 0 } }
  - { id: datacenter, type: boundary, name: Data center }
  - { id: checkout, name: Take the order, position: { x: 360, y: 0 }, parent: datacenter }
  - { id: orders, type: store, name: Orders, position: { x: 720, y: 0 }, parent: datacenter }
flows:
  - { id: order, from: customer, to: checkout, text: cart, protocol: HTTPS }
  - { id: confirm, from: checkout, to: customer, text: receipt }
  - { id: save, from: checkout, to: orders, text: order }
`);
