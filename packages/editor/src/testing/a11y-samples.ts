// The diagrams `a11y.spec.ts` opens, one of each kind.
import { SAMPLE as SEQUENCE_BASE } from '../kinds/sequence/testing';

export const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add, params: "line: Line", returns: void }
  - id: line
    name: Line
relations:
  - id: has
    kind: composition
    from: order
    to: line
`;

export const ER_SAMPLE = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - { name: id, type: uuid, key: true }
  - id: order
    name: Order
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality: { from: one, to: zero-or-many }
`;

export const MIND_MAP_SAMPLE = `kind: mindmap
version: 1
name: Release
root:
  id: release
  text: Release
  children:
    - id: docs
      text: Docs
    - id: tests
      text: Tests
`;

export const STATE_SAMPLE = `kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
  - id: draft
    name: Draft
    parent: open
    entry: reset
  - id: done
    type: final
transitions:
  - id: begin
    from: start
    to: open
  - id: close
    from: open
    to: done
    trigger: close
`;

export const ACTIVITY_SAMPLE = `kind: activity-diagram
version: 1
name: Order
nodes:
  - id: start
    type: initial
  - id: check
    name: Check
  - id: paid
    type: decision
    name: Paid?
  - id: split
    type: fork
  - id: done
    type: final
flows:
  - id: begin
    from: start
    to: check
  - id: yes
    from: paid
    to: done
    guard: paid
`;

export const COMPONENT_SAMPLE = `kind: component-diagram
version: 1
name: Shop
elements:
  - id: shop
    type: package
    name: Shop
  - id: orders
    name: Orders
    stereotype: service
    parent: shop
  - id: cart
    name: Cart
    parent: orders
  - id: web
    name: Web
  - id: api
    type: interface
    name: Orders API
relations:
  - id: provides
    kind: provides
    from: orders
    to: api
  - id: requires
    kind: requires
    from: web
    to: api
`;

export const DEPLOYMENT_SAMPLE = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
  - id: config
    type: artifact
    name: orders.yaml
  - id: database
    name: Database
relations:
  - id: stores
    kind: communication-path
    from: cluster
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
`;

export const USE_CASE_SAMPLE = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order goods
    parent: shop
  - id: pay
    name: Pay
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: includes
    kind: include
    from: order
    to: pay
`;

export const C4_SAMPLE = `kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
    external: true
  - id: platform
    type: boundary
    name: Platform
  - id: web
    type: container
    name: Web
    technology: Angular
    parent: platform
  - id: db
    type: container
    name: Orders
    shape: database
    parent: platform
relations:
  - id: uses
    from: customer
    to: web
    text: orders
`;

// The sample of the sequence tests, with what it lacks: a reference and a note.
export const SEQUENCE_SAMPLE = `${SEQUENCE_BASE}  - id: again
    ref: Sign in
    over: [a, b]
notes:
  - on: c
    text: a store
`;
