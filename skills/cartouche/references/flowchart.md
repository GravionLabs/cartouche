# Flowcharts

The steps of a flow as boxes of a few shapes, joined by lines, with groups around them. There are no rules about where a flow starts, forks or ends; use an activity diagram when UML rules matter.

- The diagram has `name`, an optional `description`, `direction` (`top-bottom`, `bottom-top`, `left-right`, `right-left`) and `spacing`, and the lists `nodes`, `lines` and `annotations`.
- A node has `id` and `text`, and may have `shape`, `color`, `position` and `parent`. `shape` is `process` (the default, not written), `decision`, `terminator`, `input-output`, `database`, `subprocess` or `circle`.
- A group is a node with `type: group` and no `shape`; others name it in `parent`, and a group with others inside has no `position`.
- A line has `id`, `from` and `to` (a node or a group), and may have `text`, `style` (`dotted`, `thick`) and `arrow` (`both`, `none`).
- In `annotations`, `to` and `around` name nodes, groups or lines.

```yaml
kind: flowchart
version: 1
name: Order
nodes:
  - id: start
    shape: terminator
    text: Order received
  - id: check
    shape: decision
    text: In stock?
  - id: warehouse
    type: group
    text: Warehouse
  - id: pack
    text: Pack the goods
    parent: warehouse
  - id: reorder
    shape: subprocess
    text: Reorder
lines:
  - id: received
    from: start
    to: check
  - id: available
    from: check
    to: pack
    text: in stock
  - id: missing
    from: check
    to: reorder
    text: sold out
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: missing
  - id: first-release
    type: frame
    name: First release
    around:
      - check
      - reorder
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/flowchart-format.md>
