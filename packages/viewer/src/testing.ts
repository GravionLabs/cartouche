/** Diagrams for the tests, one of each kind. */
export const classes = `kind: class-diagram
version: 1
name: Shop
packages:
  - { id: sales, name: Sales }
classes:
  - id: order
    name: Order
    package: sales
    attributes:
      - { name: total, type: Money, visibility: '-' }
  - { id: item, name: Item }
relations:
  - { id: has, kind: composition, from: order, to: item, label: holds }
`;

export const sequence = `kind: sequence-diagram
version: 1
name: Order
participants:
  - { id: client, name: Client, kind: actor }
  - { id: shop, name: Shop, kind: participant }
messages:
  - { id: place, from: client, to: shop, kind: sync, text: place order }
  - fragment: opt
    label: in stock
    messages:
      - { id: done, from: shop, to: client, kind: reply, text: confirmed }
notes:
  - { on: shop, after: place, text: checks the stock }
`;

export const entities = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    color: '#aa5500'
    attributes:
      - { name: id, type: uuid, key: true }
  - id: order
    name: Order
    attributes:
      - { name: customer_id, type: uuid, foreign: true }
relationships:
  - { id: places, from: customer, to: order, label: places, cardinality: { from: one, to: many } }
`;

export const states = `kind: state-diagram
version: 1
name: Order
states:
  - { id: start, type: initial }
  - { id: open, name: Open }
  - { id: unpaid, name: Unpaid, parent: open }
  - { id: paid, name: Paid, parent: open }
  - { id: end, type: final }
transitions:
  - { id: create, from: start, to: unpaid }
  - { id: pay, from: unpaid, to: paid, trigger: payment received, guard: complete, action: book }
  - { id: cancel, from: open, to: end, trigger: cancel }
`;

export const activities = `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: start, type: initial }
  - { id: check, name: Check order }
  - { id: complete, type: decision, name: Complete? }
  - { id: end, type: final }
flows:
  - { id: begin, from: start, to: check }
  - { id: checked, from: check, to: complete }
  - { id: again, from: complete, to: check, guard: data is missing }
  - { id: accept, from: complete, to: end, guard: else }
`;

export const components = `kind: component-diagram
version: 1
name: Shop
elements:
  - { id: backend, type: package, name: Backend }
  - { id: orders, name: Orders, stereotype: service, parent: backend }
  - { id: payments, type: interface, name: Payments }
  - { id: provider, name: Payment provider }
  - { id: store, name: Order store }
relations:
  - { id: pays, kind: requires, from: orders, to: payments }
  - { id: offers, kind: provides, from: provider, to: payments }
  - { id: saves, kind: depends-on, from: orders, to: store, label: saves orders }
`;

export const useCases = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: actor, name: Customer }
  - { id: member, type: actor, name: Member }
  - { id: shop, type: system, name: Web shop }
  - { id: order, name: Place an order, parent: shop }
  - { id: pay, name: Pay, parent: shop }
  - { id: coupon, name: Redeem a coupon, parent: shop }
relations:
  - { id: orders, kind: association, from: customer, to: order }
  - { id: payment, kind: include, from: order, to: pay }
  - { id: discount, kind: extend, from: coupon, to: order, label: has a coupon }
  - { id: is-customer, kind: generalization, from: member, to: customer }
`;

export const c4 = `kind: c4-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: person, name: Customer }
  - { id: shop, type: boundary, name: Web shop }
  - { id: web, type: container, name: Web app, technology: Angular, parent: shop }
  - { id: database, type: container, name: Database, shape: database, parent: shop }
relations:
  - { id: orders, from: customer, to: web, text: Orders goods, technology: HTTPS }
  - { id: stores, from: web, to: database, text: Reads and writes }
`;

export const deployment = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - { id: cluster, name: Cluster, stereotype: execution environment }
  - { id: orders, type: artifact, name: orders.jar, parent: cluster }
  - { id: config, type: artifact, name: orders.yaml, parent: cluster }
  - { id: database, name: Database server, stereotype: device }
relations:
  - { id: stores, kind: communication-path, from: cluster, to: database, label: TCP }
  - { id: reads, kind: depends-on, from: orders, to: config }
`;

export const mindMap = `kind: mindmap
version: 1
name: Product launch
root:
  id: launch
  text: Product launch
  children:
    - id: marketing
      text: Marketing
      color: blue
      children:
        - id: site
          text: Website
    - id: support
      text: Support
`;

export const flowchart = `kind: flowchart
version: 1
name: Order
nodes:
  - { id: check, shape: decision, text: In stock? }
  - { id: warehouse, type: group, text: Warehouse }
  - { id: pack, text: Pack the goods, parent: warehouse }
lines:
  - { id: available, from: check, to: pack, text: in stock }
`;

export const dataFlow = `kind: data-flow-diagram
version: 1
name: Order
elements:
  - { id: customer, type: external, name: Customer }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: web, name: Take the order, parent: cloud }
flows:
  - { id: order, from: customer, to: web, text: cart }
`;
