// A small C4 diagram for the specs of the findings, edits and clipboard.

import { parseC4Diagram } from './parse';

export const shop = parseC4Diagram(`kind: c4-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: person, name: Customer, position: { x: 0, y: 0 } }
  - { id: company, type: boundary, name: Company }
  - { id: shop, type: boundary, name: Shop, parent: company }
  - id: web
    type: container
    name: Web app
    technology: Angular
    description: Where customers order.
    color: blue
    position: { x: 0, y: 200 }
    parent: shop
  - id: database
    type: container
    name: Database
    technology: PostgreSQL
    shape: database
    position: { x: 300, y: 260 }
    parent: shop
  - { id: payments, name: Payment provider, external: true, position: { x: 700, y: 40 } }
relations:
  - { id: orders, from: customer, to: web, text: Orders goods, technology: HTTPS }
  - { id: stores, from: web, to: database, text: Reads and writes }
  - { id: pays, from: web, to: payments, text: Charges }
`);
