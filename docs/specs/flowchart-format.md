# Format of flowcharts, version 1

The command [`cartouche`](../../packages/cartouche/README.md) checks, exports, converts and [compares](../guide/command-line.md#compare) flowcharts, and the [viewer](../../packages/cartouche/README.md#viewer) shows them; the web app, the desktop app and the [VS Code extension](../guide/vscode.md) open, draw and save them. `diff` matches nodes, groups and lines by their id. Model, reader, writer, [exporters](#export), layout and drawing are in `packages/flowchart/`.

How to draw one is in [the guide](../guide/flowcharts.md). A flowchart is one YAML file named `*.flow.yaml`; for exchange it can also be [JSON](#json). It shows the steps of a flow as boxes of a few shapes, joined by lines, and groups around them ([ADR 0827](../adr/0827-flowcharts.md)). It has no rules about where a flow starts, forks or ends; [activity diagrams](activity-diagram-format.md) have those of UML. The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [flowchart.schema.json](flowchart.schema.json) describes the same fields for editors.

```yaml
kind: flowchart
version: 1
name: Order
nodes:
  - id: start
    shape: terminator
    text: Order received
    position:
      x: 0
      y: 0
  - id: check
    shape: decision
    text: In stock?
    position:
      x: 0
      y: 120
  - id: warehouse
    type: group
    text: Warehouse
    color: teal
  - id: pack
    text: Pack the goods
    position:
      x: 0
      y: 280
    parent: warehouse
  - id: stock
    shape: database
    text: Stock
    position:
      x: 240
      y: 280
    parent: warehouse
  - id: reorder
    shape: subprocess
    text: Reorder
    position:
      x: 240
      y: 120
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
  - id: books
    from: pack
    to: stock
    style: dotted
    arrow: both
  - id: delivered
    from: reorder
    to: warehouse
    style: thick
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](flowchart.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/flowchart.schema.json
```

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `flowchart` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `nodes` | no | list of nodes and groups |
| `lines` | no | list of lines |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Node

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `node` or `group`; `node` is the default and is not written |
| `shape` | no | one of the [shapes](#shapes); `process` is the default and is not written; not of a group |
| `text` | yes | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a group that others lie in |
| `parent` | no | the `id` of the group this one lies in |

### Shapes

| Shape | For |
| :-- | :-- |
| `process` | a step |
| `decision` | a question whose answers lead on |
| `terminator` | a start or an end |
| `input-output` | what comes in or goes out |
| `database` | stored data |
| `subprocess` | a step that is a flow of its own |
| `circle` | a connector |

### Groups

A group is a node of the `type` `group`, a frame with a `text` around others. The list of nodes is flat: a node or group that lies in a group names it in `parent`, and groups can lie in one another over several levels.

A group that others lie in has no `position` of its own, because its place and size follow from what lies in it. A group without anything inside may have one. A `position` is always one of the whole diagram, not relative to the parent, so moving a node into or out of a group leaves its position as it is. A group has no direction of its own.

### Line

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of a node or a group |
| `to` | yes | the `id` of a node or a group |
| `text` | no | text |
| `style` | no | `dotted` or `thick`; without it the line is solid |
| `arrow` | no | `both` for an arrow at each end, `none` for no arrow; without it there is one, at `to` |

A line may start or end at a group, may cross its border and may lead back to the node it comes from. A line between a group and something inside it is an [error](#findings).

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). Its fields, how it is written and how it is drawn are those of [class diagrams](class-diagram-format.md#notes-and-frames); here `to` and `around` name a node, a group or a line. They have no meaning for the model and do not move the elements. The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Drawing

A node without a `position` is placed automatically, in layers, in the `direction` and `spacing` of the diagram; a given `position` is kept. A node is as large as its text needs in its shape; a text is not wrapped, only broken where it has a line break. A group, and a node that others lie in (a [finding](#findings)), is a frame with its text at the top left around what lies in it.

Lines run at right angles from the outline of a shape, or from the border of a group. A line that would run through a node, as one that leads back up, goes around beside it. A line from a node to itself is a loop; one that names no node is not drawn.

A `dotted` or `thick` line is drawn as such, and an arrow is drawn where `arrow` says. The picture is a light or a dark SVG with the `name` as its title, and as its text alternative the `description`, how much there is, what lies in each group and a sentence for each line.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `nodes[2].position`.
- The `id` of a node, group, line, note or frame is unique in the whole document. The JSON Schema cannot say this.
- A `shape` of a group is an error, also `process`.
- A `position` of a group that others lie in is an error. The JSON Schema cannot say this.
- What `parent`, `from`, `to` and `around` name is not checked while reading: neither that it exists, nor that a parent is a group, nor that groups do not lie in each other in a circle, nor that a line does not lead into its own group. Such a diagram opens and has [findings](#findings).
- An optional text that is empty is the same as an absent one. A required text must not be empty.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A file that can be read may still have mistakes. They are reported as findings with the path of the value; nothing stops the file from being opened, edited or written.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a line names no node or group | error | `unknown-node` | `lines[i].from`, `lines[i].to` |
| a line joins a group with something inside it, however deep, in either direction | error | `line-into-own-group` | `lines[i]` |
| `parent` names nothing | error | `unknown-parent` | `nodes[i].parent` |
| `parent` names a node that is no group | error | `parent-not-group` | `nodes[i].parent` |
| groups or nodes lie in each other in a circle; one finding per circle | error | `parent-cycle` | `nodes[i].parent` of the first |
| a line has the same `from`, `to` and `text` as an earlier one, also if both have no text; two lines whose `arrow` is `both`, or `none`, also the other way round. `style` does not count | warning | `duplicate-line` | `lines[i]` of the later one |
| the `text` of a node or group is white space only | warning | `node-without-text` | `nodes[i].text` |
| nothing lies in a group | warning | `empty-group` | `nodes[i]` |
| fewer than two lines lead away from a `decision`: those from it, and those to it with an `arrow` of `both` | warning | `decision-without-choice` | `nodes[i]` |
| `to` of a note is no node, group or line | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no node, group or line | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

## Writing

The same flowchart always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `node`, the shape `process`, the shape of a group and the position of a group that others lie in. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

## JSON

A flowchart can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.flow.yaml`; a tool that writes a JSON copy names it `*.flow.json`.

```json
{
  "kind": "flowchart",
  "version": 1,
  "name": "Order"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Export

A flowchart is exported as Mermaid, PlantUML, Markdown and [JSON](#json). Mermaid is [read back](#reading-mermaid), PlantUML and Markdown are not.

### Mermaid

A [`flowchart`](https://mermaid.js.org/syntax/flowchart.html) in the direction of the flowchart, `TB` without one. The name is the `accTitle`; the description and sentences on what is shown are the `accDescr`. Nodes are named `n0`, `n1`, … and labelled with their text. A group is a subgraph; an empty one stays.

| Shape | In the text |
| :-- | :-- |
| `process` | `n0["text"]` |
| `decision` | `n0{"text"}` |
| `terminator` | `n0(["text"])` |
| `input-output` | `n0[/"text"/]` |
| `database` | `n0[("text")]` |
| `subprocess` | `n0[["text"]]` |
| `circle` | `n0(("text"))` |

| `style` | `arrow` at `to` | `both` | `none` |
| :-- | :-- | :-- | :-- |
| solid | `-->` | `<-->` | `---` |
| `dotted` | `-.->` | `<-.->` | `-.-` |
| `thick` | `==>` | `<==>` | `===` |

The text of a line stands on its link. Mermaid cannot show the following. Each is written as a `%% not shown` comment:

- a `parent` that names no node or one that is no group, or that leads in a circle back to the node itself; the node lies outside every subgraph
- a line whose `from` or `to` names no node, one whose ends lie in one another and one from a group with something inside to itself

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces.

### Reading Mermaid

A `flowchart` or `graph` in a `*.mmd` or `*.mermaid` file is read into a new flowchart, as Mermaid reads it: by `cartouche convert`, also from the one Mermaid block of a Markdown page, and by Open in the editor. So is the `flowchart` that Cartouche writes for an activity, component, use case, deployment or C4 diagram: it becomes a flowchart, not the diagram it was written from.

- **Name and description:** `accTitle` or the title of the frontmatter, else the name of the file; `accDescr`, without the sentences on what is shown that the writer adds.
- **Direction:** `TB`, `TD`, `BT`, `LR` or `RL` after `flowchart`. From top to bottom is the default and is not written.
- **Nodes:** the name of a node is its id, and its text when it has no other. A text in quotes may hold any character; `<br>`, `\n` and a line break break a line, and entity codes such as `#35;` become their characters. A text of only spaces is a space that does not break.
- **Subgraphs** are groups. A node lies in the first subgraph that ends after it was mentioned inside; a second subgraph of the same name adds to the first. A name with a space, without a title in brackets, is only the title, and the id is `subGraph0`, `subGraph1`, …
- **Lines:** each part of a chain (`a --> b --> c`) and each pair of nodes joined with `&` is one line. A line with a name (`a e1@--> b`) has it as its id, another one gets the ids of its ends.

| Shape | Read from | Nearest shape of |
| :-- | :-- | :-- |
| `process` | `[text]` | `(text)`, `>text]` and every name that is not listed here |
| `decision` | `{text}` | `{{text}}` |
| `terminator` | `([text])` | `(-text-)`, `delay` |
| `input-output` | `[/text/]` | `[\text\]`, `[/text\]`, `[\text/]`, documents, manual input, display, paper tape |
| `database` | `[(text)]` | data stores, disks, internal and stored data |
| `subprocess` | `[[text]]` | lined, divided and stacked processes |
| `circle` | `((text))` | `(((text)))`, start, stop, junction and summary |

The names of `@{ shape: … }` are read too, with `label`.

Each of these is left out or changed, and named once in a notice:

- a shape that becomes the nearest one
- icons and images; a node with only an icon shows its name
- the marks of emphasis in a Markdown text (``"`…`"`` or a `label`)
- `style` and `linkStyle`, `classDef`, `class` and `:::name`, and `click`
- a `direction` statement
- how long a line is
- a cross or circle at an end of a line, which becomes an arrow
- an invisible line (`~~~`)
- a line between a subgraph and something inside it; every other line to or from a subgraph is kept
- directives, other settings of the frontmatter and other data in `@{ … }`

Comments are left out without a notice. A text that is no flowchart is refused with its line and column, as is one with more than 10,000 lines between nodes or with subgraphs more than 100 levels deep.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the flowchart as its title, and uses plain elements. Nodes are named `n0`, `n1`, … and labelled with their text:

| Node | In the text |
| :-- | :-- |
| `process` | `rectangle` |
| `decision` | `hexagon`, as PlantUML has no diamond |
| `terminator` | `usecase`, an ellipse |
| `input-output` | `rectangle` and a comment on the shape |
| `database` | `database` |
| `subprocess` | `rectangle` and a comment on the shape |
| `circle` | `circle` |
| group | `package`, a block around what lies in it; `folder` when nothing lies in it |

A solid line is `-->`, a dotted one `-[dotted]->` and a thick one `-[bold]->`; `arrow: both` adds `<` and `none` leaves out `>`. The text of a line is its label. `direction` is written for the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the flowchart
- the shapes `input-output` and `subprocess`
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that names no node or one that is no group, or that leads in a circle back to the node itself; the node lies outside every block
- a line whose `from` or `to` names no node

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written.

### Markdown

The name, the description, the picture `<name of the file>.svg` next to the page, a table of the nodes and groups (text, shape, the group it lies in) and a table of the lines (from, to, text, style, arrow). A `from`, `to` or `parent` that names nothing shows the id marked as unknown, and a `parent` that is no group is marked so. Ids, positions, direction, spacing and colors are left out. No export writes the picture itself.
