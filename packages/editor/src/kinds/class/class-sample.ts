/** The class diagram the "New diagram" dialog offers as a sample. */
export const CLASS_SAMPLE = `kind: class-diagram
version: 1
name: Orders
direction: top-bottom
packages:
  - id: pkg-domain
    name: Domain
    layer: domain
  - id: pkg-application
    name: Application
    layer: application
classes:
  - id: order
    name: Order
    package: pkg-domain
    attributes:
      - visibility: "-"
        name: status
        type: OrderStatus
    methods:
      - visibility: +
        name: checkout
        returns: void
  - id: order-line
    name: OrderLine
    package: pkg-domain
    attributes:
      - visibility: "-"
        name: quantity
        type: number
  - id: order-repository
    name: OrderRepository
    package: pkg-application
    stereotype: interface
    methods:
      - visibility: +
        name: save
        params: "order: Order"
        returns: Promise<void>
  - id: place-order
    name: PlaceOrder
    package: pkg-application
    methods:
      - visibility: +
        name: execute
        returns: Promise<string>
relations:
  - id: order-lines
    kind: composition
    from: order
    to: order-line
    label: lines
    multiplicity:
      from: "1"
      to: 1..*
  - id: place-order-uses-repository
    kind: dependency
    from: place-order
    to: order-repository
`;
