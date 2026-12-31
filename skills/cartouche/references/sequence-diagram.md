# Sequence diagrams

Lists: `participants` (left to right), `groups` (optional), `messages` (top to bottom), `notes` and `annotations` (optional). There are no coordinates: the order is the layout.

- A participant has `id`, `name` and `kind`: `actor`, `participant`, `boundary`, `control`, `entity`, `database`.
- A group draws a named box behind participants that stand beside each other in `participants`: `id`, `name`, `participants` (their ids) and may have `color`. A participant is in one group at most, and groups do not nest.
- A message has `id`, `from`, `to`, `kind` and may have `text` and `activate`. Kinds: `sync`, `async`, `reply`, `create`, `destroy`. A `reply` answers an earlier `sync` in the other direction.
- A reference to another interaction (UML `ref`) stands in the list of messages: `id`, `ref` (its text), `over` (participant ids, at least one) and may have `file`, a relative path to another diagram. It has no `from`, `to` or `kind`; a note may follow it. Write `file` relative to the folder of the file that holds it, with the ending of a diagram, and inside the same project folder.
- A fragment stands in the list of messages and has no `id`: `fragment` (`alt`, `opt`, `loop`, `par`, `break`, `critical`), `label`, `messages`, and for further branches `else` (each with `label` and `messages`). The options of a `critical` are its `else` branches. Fragments nest.
- A note has `on`, `text`, and may have `after` (a message). `on` is one participant id, or a list of ids for a note over several, drawn from the leftmost to the rightmost of them. Write one id without a list.
- In `annotations`, `to` and `around` name participants, groups, messages or references. A fragment and an entry of `notes` have no id and cannot be named.
- `numbered: true` on the diagram (after `description`) shows a number on every message, from 1 in their order, also inside fragments; a reference has none. Do not write numbers into the texts.

```yaml
kind: sequence-diagram
version: 1
name: Place order
participants:
  - id: customer
    name: Customer
    kind: actor
  - id: shop
    name: Shop
    kind: control
  - id: orders
    name: Orders
    kind: database
groups:
  - id: system
    name: Our system
    participants:
      - shop
      - orders
messages:
  - id: submit
    from: customer
    to: shop
    text: submit order
    kind: sync
    activate: true
  - fragment: alt
    label: in stock
    messages:
      - id: save
        from: shop
        to: orders
        text: save(order)
        kind: sync
      - id: payment
        ref: Take the payment
        over:
          - customer
          - shop
        file: payment.uml.yaml
      - id: accepted
        from: shop
        to: customer
        text: accepted
        kind: reply
    else:
      - label: sold out
        messages:
          - id: refused
            from: shop
            to: customer
            text: refused
            kind: reply
notes:
  - on: shop
    after: submit
    text: Checks the stock.
annotations:
  - id: why-first
    type: note
    text: Saved before the payment.
    to: save
  - id: phase-one
    type: frame
    name: Phase 1
    around:
      - submit
      - save
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/sequence-diagram-format.md>
