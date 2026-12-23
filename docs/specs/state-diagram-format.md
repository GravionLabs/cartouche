# Format of state diagrams, version 1

No program opens such a diagram yet: validation is still to come. The layout and the SVG are in `packages/uml/src/state/`.

A state diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows the states of an object and the transitions between them ([ADR 0009](../adr/0009-state-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [state-diagram.schema.json](state-diagram.schema.json) describes the same fields for editors.

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
    position:
      x: 0
      y: 0
  - id: open
    name: Open
    entry: reserve stock
    exit: release stock
  - id: unpaid
    name: Unpaid
    position:
      x: 0
      y: 120
    parent: open
    do: wait for payment
  - id: paid
    name: Paid
    position:
      x: 240
      y: 120
    parent: open
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: unpaid
  - id: remind
    from: unpaid
    to: unpaid
    trigger: after 7 days
    action: send reminder
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
    guard: amount is complete
  - id: cancel
    from: open
    to: end
    trigger: cancel
```

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `state-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `states` | no | list of states |
| `transitions` | no | list of transitions |

### State

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `state`, `initial` or `final`; `state` is the default and is not written |
| `name` | for `state` | text |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a state that others lie in |
| `parent` | no | the `id` of the state this one lies in |
| `entry` | no | text, what is done on entering |
| `do` | no | text, what is done while in the state |
| `exit` | no | text, what is done on leaving |

`initial` is where a diagram, or a state with others inside, starts; `final` is where it ends.

### States in states

The list of states is flat: a state that lies in another names it in `parent`. This can go on over several levels.

A state that others lie in has no `position` of its own, because its place and size follow from the states in it. A `position` is always one of the whole diagram, not relative to the parent, so moving a state into or out of another leaves its position as it is.

There are no orthogonal regions and no history states.

### Transition

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of a state |
| `to` | yes | the `id` of a state |
| `trigger` | no | text, the event that causes the transition |
| `guard` | no | text without the square brackets, the condition under which it is taken |
| `action` | no | text, what is done on the way |

A transition may start or end at a state with others inside, may cross its border and may lead back to the state it comes from.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `states[2].position`.
- The `id` of a state or transition is unique in the whole document.
- A `position` of a state that others lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from` and `to` name something that exists is not a matter of the format, and neither is whether states lie in each other in a circle: such a diagram opens.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `state` and the position of a state that others lie in. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "state-diagram",
  "version": 1,
  "name": "Order"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).
