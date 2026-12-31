# Activity diagrams

A flow of work with decisions and parallel paths. Lists: `lanes` (optional), `nodes`, `flows` and `annotations` (optional). There are no object nodes or activities inside others. For the states of one object use a state diagram, for messages between participants a sequence diagram.

- A lane (swimlane: who does it) has `id` and `name`; the order of the list is the order of the lanes. A node names its lane in `lane`. In a diagram with lanes, give every node one.
- A node has `id`, and may have `type`, `name`, `description`, `color` and `lane`.
- `type` is `action` (the default, leave it out), `initial`, `final`, `decision` (the diamond) or `fork` (the bar). An action needs a `name`, a decision may have one, the others must not have one.
- A decision splits into alternatives or merges them; a fork starts parallel paths or joins them. There is no `merge` or `join` type: it follows from the flows.
- A flow has `id`, `from`, `to`, and may have `guard` (the condition, without square brackets). It may lead back.
- Only a decision or a fork has more than one flow out. At most one flow out of a decision is without a guard; flows out of a fork have none.
- In `annotations`, `to` and `around` name lanes, nodes or flows.

```yaml
kind: activity-diagram
version: 1
name: Handle order
lanes:
  - id: sales
    name: Sales
  - id: warehouse
    name: Warehouse
  - id: accounting
    name: Accounting
nodes:
  - id: start
    type: initial
    lane: sales
  - id: check
    name: Check order
    lane: sales
  - id: complete
    type: decision
    name: Complete?
    lane: sales
  - id: ask
    name: Ask for the missing data
    lane: sales
  - id: split
    type: fork
    lane: warehouse
  - id: pack
    name: Pack goods
    lane: warehouse
  - id: bill
    name: Send invoice
    lane: accounting
  - id: join
    type: fork
    lane: warehouse
  - id: end
    type: final
    lane: warehouse
flows:
  - id: begin
    from: start
    to: check
  - id: checked
    from: check
    to: complete
  - id: incomplete
    from: complete
    to: ask
    guard: data is missing
  - id: again
    from: ask
    to: check
  - id: accept
    from: complete
    to: split
    guard: else
  - id: to-pack
    from: split
    to: pack
  - id: to-bill
    from: split
    to: bill
  - id: packed
    from: pack
    to: join
  - id: billed
    from: bill
    to: join
  - id: done
    from: join
    to: end
annotations:
  - id: money
    type: frame
    name: Money
    around: [pack, bill]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/activity-diagram-format.md>
