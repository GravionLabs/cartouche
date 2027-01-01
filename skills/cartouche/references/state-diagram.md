# State diagrams

The states of one object and the transitions between them. Lists: `states`, `transitions` and `annotations` (optional). There are no orthogonal regions and no deep history.

- A state has `id` and `name`, and may have `type`, `description`, `color`, `parent`, `entry`, `do` and `exit`.
- `type` is `state` (the default, leave it out), `initial`, `final`, `choice`, `fork`, `join` or `history`; all but `state` need no `name`.
- A `choice` is a diamond where one of several ways is taken. It needs a transition in and one out; with several out, give each a `guard`, and `else` to the way for the rest.
- A `fork` is a bar that splits one transition into several that are all taken: one in, two or more out. A `join` brings them together: two or more in, one out.
- A `history` enters a state again where it was left (shallow history). It names that state in `parent`, one per state, and has at most one way out, to where to go the first time.
- A state inside another names it in `parent`; the list is flat. No state lies in a `choice`, `fork`, `join` or `history`. Give each state with others inside, and the diagram, one `initial` state.
- A transition has `id`, `from`, `to`, and may have `trigger` (the event), `guard` (the condition, without square brackets) and `action`. It is drawn as `trigger [guard] / action`.
- In `annotations`, `to` and `around` name states or transitions.

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
    entry: reserve stock
  - id: open-start
    type: initial
    parent: open
  - id: unpaid
    name: Unpaid
    parent: open
  - id: paid
    name: Paid
    parent: open
    do: pick and pack
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: open
  - id: begin
    from: open-start
    to: unpaid
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
    guard: amount is complete
    action: send receipt
  - id: cancel
    from: open
    to: end
    trigger: cancel
annotations:
  - id: why-receipt
    type: note
    text: The receipt is a legal duty.
    to: pay
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/state-diagram-format.md>
