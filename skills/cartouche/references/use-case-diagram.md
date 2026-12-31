# Use case diagrams

Who uses a system and what they do with it. Lists: `elements`, `relations` and `annotations`. There are no extension points, packages or multiplicities.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `use-case` (the default, leave it out), `actor` or `system`.
- A `stereotype`, without guillemets, is only for an actor, such as `system` for one that is no person.
- A use case of a system names it in `parent`; the list is flat. Actors stay outside, and systems do not nest.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`. Kinds: `association`, `include`, `extend`, `generalization`.
- `association` connects an actor and a use case.
- Direction: `include` leads from the use case that includes to the included one, `extend` from the extending use case to the extended one, and `generalization` from the special element to the general one (two actors or two use cases).
- In `annotations`, `to` and `around` name elements or relations.

```yaml
kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: member
    type: actor
    name: Member
  - id: bank
    type: actor
    name: Bank
    stereotype: system
  - id: shop
    type: system
    name: Web shop
  - id: order
    name: Place an order
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: coupon
    name: Redeem a coupon
    parent: shop
relations:
  - id: customer-order
    kind: association
    from: customer
    to: order
  - id: bank-pay
    kind: association
    from: bank
    to: pay
  - id: order-pay
    kind: include
    from: order
    to: pay
  - id: coupon-order
    kind: extend
    from: coupon
    to: order
    label: has a coupon
  - id: member-customer
    kind: generalization
    from: member
    to: customer
annotations:
  - id: note-pay
    type: note
    text: Ask the operators before a change.
    to: pay
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/use-case-diagram-format.md>
