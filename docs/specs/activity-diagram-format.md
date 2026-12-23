# Format of activity diagrams, version 1

No program of Cartouche opens these diagrams yet; `packages/uml/src/activity/` reads, writes and draws them.

An activity diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows a flow of work with decisions and parallel paths ([ADR 0010](../adr/0010-activity-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [activity-diagram.schema.json](activity-diagram.schema.json) describes the same fields for editors.

```yaml
kind: activity-diagram
version: 1
name: Handle order
nodes:
  - id: start
    type: initial
    position:
      x: 0
      y: 0
  - id: check
    name: Check order
  - id: complete
    type: decision
    name: Complete?
  - id: ask
    name: Ask for the missing data
  - id: split
    type: fork
  - id: pack
    name: Pack goods
  - id: bill
    name: Send invoice
  - id: join
    type: fork
  - id: end
    type: final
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
```

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `activity-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `nodes` | no | list of nodes |
| `flows` | no | list of flows |

### Node

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `action`, `initial`, `final`, `decision` or `fork`; `action` is the default and is not written |
| `name` | for `action` | text; optional for `decision`; not allowed for the other types, also not empty |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner |

| Type | What |
| :-- | :-- |
| `action` | a step of the work |
| `initial` | where the flow starts |
| `final` | where it ends |
| `decision` | the diamond: it splits the flow into alternatives, or merges them again |
| `fork` | the bar: it forks the flow into parallel paths, or joins them again |

Whether a diamond splits or merges, and whether a bar forks or joins, follows from the flows that lead to it and from it.

### Flow

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of a node |
| `to` | yes | the `id` of a node |
| `guard` | no | text without the square brackets, the condition under which the flow is taken |

A flow may lead back to an earlier node.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `nodes[2].name`.
- The `id` of a node or flow is unique in the whole document.
- Whether `from` and `to` name something that exists is not a matter of the format: such a diagram opens.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so is the type `action`. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "activity-diagram",
  "version": 1,
  "name": "Handle order"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).
