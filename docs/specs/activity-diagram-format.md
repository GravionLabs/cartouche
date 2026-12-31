# Format of activity diagrams, version 1

The command `cartouche` checks, converts and exports these diagrams ([guide](../guide/command-line.md)), the viewer shows them, and the web app, the desktop app and the VS Code extension edit them. `diff` compares them: lanes, nodes and flows by their id, the lanes also by their order. Reading, writing and drawing are in `packages/uml/src/activity/`.

An activity diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows a flow of work with decisions and parallel paths ([ADR 0010](../adr/0010-activity-diagrams.md), [ADR 0021](../adr/0021-lanes-of-activity-diagrams.md) for lanes). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [activity-diagram.schema.json](activity-diagram.schema.json) describes the same fields for editors.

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

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](activity-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/activity-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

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
| `lanes` | no | list of [lanes](#lane), in the order of the lanes |
| `nodes` | no | list of nodes |
| `flows` | no | list of flows |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Lane

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |

A lane says who does what. The lanes run in the direction of the flow: they are columns for `top-bottom` (also the direction of a diagram without one) and `bottom-top`, and rows for `left-right` and `right-left`. A lane has no position and no size, and no lane lies in another. An empty list is the same as an absent one.

```yaml
kind: activity-diagram
version: 1
name: Ship order
lanes:
  - id: sales
    name: Sales
  - id: warehouse
    name: Warehouse
nodes:
  - id: start
    type: initial
    lane: sales
  - id: check
    name: Check order
    lane: sales
  - id: pack
    name: Pack goods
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
    to: pack
  - id: packed
    from: pack
    to: end
```

### Lanes in the picture

The SVG and PNG pictures draw each lane as a band with a border and its name, behind the nodes and flows; the name is at the start of the flow (at the top for `top-bottom`, at the bottom for `bottom-top`, on the left for `left-right`, on the right for `right-left`), before every line and text of the diagram. Their text alternative names the lane of each node.

- Every node of a lane lies fully inside its band, and the bands follow each other in the order of the list without overlapping. Along the flow every node is where it would be without lanes.
- The nodes outside all lanes, also those that name an unknown lane, lie in a strip after the last lane, without a name and a border.
- A band is at least as wide (a row: as high) as the name of its lane needs, also without any node.
- Given positions are kept when they keep the lanes apart and in order: the nodes of a lane end where those of the next one begin or before, and there is room for the names. Otherwise a whole lane is moved across the flow until they do, keeping the places of its nodes relative to each other. The file is not changed.

The canvas of the editor draws the lanes in the same places, and a node dragged into a lane there gets that `lane`. The editor also edits lanes: its inspector adds, renames, reorders and removes them (the nodes of a removed lane stay, without one) and sets the lane of the selected nodes; [Mermaid](#mermaid), [PlantUML](#plantuml) and [Markdown](#markdown) show the lanes too.

### Node

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `action`, `initial`, `final`, `decision` or `fork`; `action` is the default and is not written |
| `name` | for `action` | text; optional for `decision`; not allowed for the other types, also not empty |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner |
| `lane` | no | the `id` of a lane |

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

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the lane, node or flow its line leads to |
| `color` | no | as for a node |
| `position` | no | `x` and `y`, the top-left corner |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for a node |
| `around` | yes | list of the `id`s of lanes, nodes and flows, at least one |

A frame has no position and no size: both follow from its elements. A note or frame cannot name another one.

```yaml
kind: activity-diagram
version: 1
name: Handle order
nodes:
  - id: start
    type: initial
  - id: pack
    name: Pack goods
  - id: bill
    name: Send invoice
  - id: end
    type: final
flows:
  - id: begin
    from: start
    to: pack
  - id: packed
    from: pack
    to: bill
  - id: done
    from: bill
    to: end
annotations:
  - id: why-first
    type: note
    text: Before packing, so that nothing is sent unpaid.
    to: bill
  - id: money
    type: frame
    name: Money
    around: [pack, bill]
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no node, guard, name of a decision or of a lane or other note. A note that lies on its element has no line.

A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements. A frame around nodes of several lanes encloses them and changes no lane.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `nodes[2].name`.
- The `id` of a lane, node, flow, note or frame is unique in the whole document.
- Whether `from`, `to` and `lane` name something that exists is not a matter of the format: such a diagram opens.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name the element by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` names no node | error | `unknown-node` | `flows[i].from` or `.to` |
| `lane` of a node names no lane | error | `unknown-lane` | `nodes[i].lane` |
| a node names no lane in a diagram with lanes | warning | `node-outside-lanes` | `nodes[i]` |
| a flow leads into an initial node | error | `flow-into-initial` | `flows[i].to` |
| a flow leaves a final node | error | `flow-out-of-final` | `flows[i].from` |
| no path of flows from an initial node reaches a node; not in a diagram without an initial node | warning | `unreachable-node` | `nodes[i]` |
| a diagram with nodes has no initial node | warning | `missing-initial-node` | `nodes`, without an element |
| no flow leaves an action or a decision | warning | `no-outgoing-flow` | `nodes[i]` |
| more than one flow leaves an action or an initial node; a decision or a fork says which is meant | warning | `multiple-outgoing-flows` | `nodes[i]` |
| more than one flow out of a decision has no guard | warning | `missing-guard` | `nodes[i]` |
| a flow out of a decision has the same guard as an earlier one out of it | warning | `duplicate-guard` | `flows[i].guard` |
| a flow out of a fork has a guard | warning | `guard-after-fork` | `flows[i].guard` |
| a decision or fork has exactly one flow in and one out | warning | `needless-node` | `nodes[i]` |
| a flow leads between the same nodes as an earlier one, in the same direction, with the same guard or also none | warning | `duplicate-flow` | `flows[i]` |
| `to` of a note is no lane, node or flow | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no lane, node or flow | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on flows come first, then those on nodes, then the one on the diagram as a whole.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so is the type `action`. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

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

## Exports

Besides [JSON](#json), an activity diagram is exported as Mermaid (`*.mmd`), as PlantUML (`*.puml`) and as Markdown (`*.md`). Cartouche reads a Mermaid `flowchart` as a [flowchart](flowchart-format.md#reading-mermaid), not as an activity diagram.

### Mermaid

Mermaid has no activity diagram, so the text is a `flowchart`:

- `direction` is written as `TB`, `BT`, `LR` or `RL`; without one it is `TB`.
- A node is named `n0`, `n1`, … and has a shape for its type:

| Type | Shape in the text | Looks like |
| :-- | :-- | :-- |
| `action` | `n0("name")` | a box with rounded corners, with the name |
| `decision` | `n0{"name"}` | a diamond, with the name or empty |
| `initial` | `n0@{ shape: f-circ }` | a filled circle |
| `final` | `n0@{ shape: fr-circ }` | a framed circle |
| `fork` | `n0@{ shape: fork }` | a bar |

- A lane is a `subgraph` named `l0`, `l1`, … in the order of the list, titled with its name, and holds its nodes. A lane without nodes stays, as an empty `subgraph`. A node without a lane, or with one that does not exist, stands outside them. The flows follow the subgraphs.
- A flow is an arrow, labelled `[guard]` when it has a guard.
- The name of the diagram is its `accTitle`; the description and the text on what follows on what are its `accDescr`.

A flowchart cannot show the following. Each is written as a comment (`%%`) that names it:

- the `description` of a node
- a flow whose `from` or `to` names no node

Left out without a comment are the ids of nodes and flows, except in those comments, the ids of lanes, a lane of a node that does not exist, positions, spacing and colors, and line breaks within a name or text, which become spaces.

Names and texts are written with Mermaid's entity codes, such as `#58;` for a colon, so that none is read as a part of the syntax. An empty label becomes a space that does not break.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title, in PlantUML's [legacy activity syntax](https://plantuml.com/activity-diagram-legacy) with free arrows:

- `direction` is written for the diagram.
- An `action` is a text with an alias `n0`, `n1`, …, a `fork` is a synchronization bar `===n0===`, `initial` and `final` nodes are `(*)`.
- A `decision` is a diamond with its `name` (without one, empty). The legacy syntax shows a diamond only within `if`, so the first flow into the decision that can carry it is written as `--> if "name" as n1 then` with `endif`, and free arrows lead to and from the alias. These flows come before the others. A fork that leads into the diamond is written as its hidden arrow followed by an arrow without a source, as PlantUML would otherwise draw a second bar.
- A decision without a flow from another node into it, such as a named decision that nothing leads to, is written like an action and named in a comment. So is one of the decisions that only each other lead to.
- The syntax has no statement that only declares a node, so each action, fork and decision that is no diamond is declared by a hidden arrow to itself (`-[hidden]->`). It is drawn also without any flow.
- A lane is a `partition` with its name, also without nodes. PlantUML places the partitions itself. A lane with the name of an earlier one, or of an alias, `start` or `end`, gets spaces after its name, as PlantUML would otherwise take both for one.
- A flow is an arrow `-->`, labelled `[guard]` when it has a guard. The arrow that first names a `(*)` of a lane stands in its `partition`.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- the `description` of a node
- a decision as a diamond, when no flow into it can carry the `if`
- a second initial or final node: there is one start and one end, which take the flows of all
- an initial or final node without a flow that is shown
- a lane of an initial or final node that the first arrow naming it cannot give, because that arrow names both and their lanes differ, or leads into a diamond in another lane
- a flow whose `from` or `to` names no node
- a flow into an initial node or out of a final node

Left out without a comment are the ids of nodes and flows, except in those comments, the ids of lanes, a lane of a node that does not exist, the order of the lanes, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written. In a comment, a space follows the `@` of `@start`, which PlantUML would read as the start of a diagram.

### Markdown

The page has the name, the description and the picture, referred to as `<name of the file>.svg` next to the page; the export does not write the picture. It has a table of the nodes with type, name and description, and in a diagram with lanes a column "Lane" after the name, which names the lane of each node; it is empty for a node without one, and a lane that does not exist shows its id, marked as unknown. It also has a table of the flows with from, to and guard. A node without a name has its id in parentheses as the name, and a flow shows it as its type and id, such as `(fork split)`. A flow from or to a node that does not exist shows the id, marked as unknown.
