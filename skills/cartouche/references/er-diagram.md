# Entity-relationship diagrams

A logical model in crow's foot notation, without indexes and SQL. Lists: `entities`, `relationships` and `annotations` (optional).

- An entity has `id`, `name`, and may have `description`, `attributes` and `color`.
- An attribute has `name`, and may have `type`, `key`, `foreign`, `unique` and `optional` (each `true` or `false`).
- A relationship has `id`, `from`, `to`, `cardinality` (`from`, `to`; both required), and may have `label`, `identifying` and `bends`. A cardinality is `one`, `zero-or-one`, `many` (at least one) or `zero-or-many`; it says how many of the entity at that end belong to one of the other.
- `bends` is a list of points (`x`, `y`) that the line of a relationship passes, in the order from `from` to `to`, without its ends.
- In `annotations`, `to` and `around` name entities or relationships.

```yaml
kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
      - name: customer_id
        type: uuid
        foreign: true
relationships:
  - id: customer-orders
    from: customer
    to: order
    label: places
    cardinality:
      from: one
      to: zero-or-many
annotations:
  - id: sales
    type: frame
    name: Sales
    around: [customer, order]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/er-diagram-format.md>
