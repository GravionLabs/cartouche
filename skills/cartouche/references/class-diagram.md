# Class diagrams

Lists: `packages`, `classes`, `relations` and `annotations`, all optional.

- A package has `id` and `name`, and may have `parent`, `layer` and `description`. A package inside another names it in `parent`; the list is flat, and a class names only the package it lies in directly.
- A class has `id` and `name`, and may have `package`, `stereotype` (without guillemets), `abstract`, `values`, `attributes`, `methods`, `notes` (list of texts) and `color`.
- An enumeration has the stereotype `enumeration` and lists its `values` (texts, no visibility): `values: [OPEN, PAID]`.
- An attribute has `visibility` (`+`, `-`, `#`, `~`; required), `name` and `type`. A method has `visibility`, `name`, `params` (one text, what stands between the parentheses) and `returns`. Neither has an id.
- Both may have `static: true` (drawn underlined), a method also `abstract: true` (drawn in italics). They stand after `visibility`, `static` first. An attribute has no `abstract`.
- A relation has `id`, `kind`, `from`, `to`, and may have `navigable`, `label`, `multiplicity` (`from`, `to`) and `bends`. Kinds: `association`, `dependency`, `inheritance`, `aggregation`, `composition`, `realization`.
- Direction: `from` of an `inheritance` is the subclass, of a `realization` the implementing class, and of an `aggregation` or `composition` the whole.
- `navigable` (`to`, `from`, `both`) is for an `association` only and names the ends with an open arrowhead: `to` when `from` knows `to`. Leave it out when the direction is not meant to be said.
- `bends` is a list of points (`x`, `y`, whole numbers in the coordinates of the diagram) that the line of a relation passes, in the order from `from` to `to`, without its ends.
- In `annotations`, `to` and `around` name packages, classes or relations.

```yaml
kind: class-diagram
version: 1
name: Order domain
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
    attributes:
      - visibility: "-"
        name: total
        type: Money
    methods:
      - visibility: +
        static: true
        name: create
        returns: Order
      - visibility: +
        name: addLine
        params: "productId: string, quantity: number"
        returns: void
  - id: line
    name: OrderLine
    package: domain
  - id: repository
    name: OrderRepository
    stereotype: interface
    methods:
      - visibility: +
        name: save
        params: "order: Order"
        returns: Promise<void>
  - id: sql-repository
    name: SqlOrderRepository
relations:
  - id: order-lines
    kind: composition
    from: order
    to: line
    multiplicity:
      from: "1"
      to: 1..*
  - id: repository-order
    kind: association
    from: repository
    to: order
    navigable: to
  - id: sql-realizes-repository
    kind: realization
    from: sql-repository
    to: repository
annotations:
  - id: why-interface
    type: note
    text: The domain does not know the database.
    to: repository
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around: [order, line]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/class-diagram-format.md>
