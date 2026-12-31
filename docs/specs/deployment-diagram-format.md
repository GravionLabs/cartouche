# Format of deployment diagrams, version 1

The command [`cartouche`](../guide/command-line.md) checks, exports and converts these diagrams (`lint`, `export`, `convert`, and `diff`, which matches elements and relations by their id), and the viewer `<cartouche-diagram>` shows them. The web app and the desktop app open and draw them: nodes and artifacts are added, moved, renamed and deleted on the canvas, dragged into and out of nodes there (or put into them in the inspector), and relations are drawn, moved and deleted, and their labels edited, there; the other fields of elements and relations are edited in the inspector. The [VS Code extension](../guide/vscode.md) edits them too. [The guide](../guide/deployment-diagrams.md) shows how to draw them. Model, reader, writer, layout, SVG and the [exports](#exports) are in `packages/uml/src/deployment/`; there are also [findings](#findings) and edit functions.

A deployment diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows where the parts of a system run: nodes, and the artifacts deployed onto them ([ADR 0015](../adr/0015-deployment-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [deployment-diagram.schema.json](deployment-diagram.schema.json) describes the same fields for editors.

```yaml
kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: worker
    name: Worker
    description: 3 replicas in one region.
    parent: cluster
  - id: orders
    type: artifact
    name: orders.jar
    position:
      x: 0
      y: 0
    parent: worker
  - id: config
    type: artifact
    name: orders.yaml
    position:
      x: 0
      y: 120
    parent: worker
  - id: database
    name: Database server
    stereotype: device
    position:
      x: 360
      y: 0
relations:
  - id: stores
    kind: communication-path
    from: worker
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
```

## Drawing

`layoutDeploymentDiagram` keeps given positions and places the other elements in the `direction` and `spacing` of the diagram; a node with others inside encloses them. `renderDeploymentDiagramSvg` draws a node as a three-dimensional box with its name and «stereotype», in its heading when others lie in it, and an artifact as a card with the document symbol, «artifact» and its name. A `communication-path` is a plain line, a `depends-on` a dashed line with an open arrow; both end at the visible outline and show their `label`. The text alternative says what lies in what and names the paths and dependencies.

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](deployment-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/deployment-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `deployment-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `elements` | no | list of elements |
| `relations` | no | list of relations |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Element

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `node` or `artifact`; `node` is the default and is not written |
| `name` | yes | text |
| `stereotype` | no | text without the «», such as `device` or `execution environment`; only of a node |
| `description` | no | text; also what has no field of its own, such as replicas or a region |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for an element that others lie in |
| `parent` | no | the `id` of the node this one lies in |

### Elements in elements

The list of elements is flat: an element that lies in a node names it in `parent`. Nodes lie in nodes, over any number of levels, and artifacts lie in nodes. Nothing lies in an artifact.

An element that others lie in has no `position` of its own, because its place and size follow from the elements in it. A node without anything inside may have one. A `position` is always one of the whole diagram, not relative to the parent, so moving an element into or out of another leaves its position as it is.

### Relation

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `kind` | yes | `communication-path` or `depends-on` |
| `from` | yes | the `id` of an element |
| `to` | yes | the `id` of an element |
| `label` | no | text |

A `communication-path` connects nodes, `depends-on` artifacts.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the node, artifact or relation its line leads to |
| `color` | no | as for an element |
| `position` | no | `x` and `y`, the top-left corner |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for an element |
| `around` | yes | list of the `id`s of elements and relations, at least one |

A frame has no position and no size: both follow from its elements. A frame around an element that others lie in encloses all of it. A note or frame cannot name another one.

```yaml
kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: web
    name: Web server
  - id: database
    name: Database server
annotations:
  - id: why
    type: note
    text: Billing may be down.
    to: web
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - web
      - database
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no element, label, heading or other note. A note that lies on its element has no line. A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element, relation, note or frame is unique in the whole document.
- A `stereotype` on an artifact is an error, also an empty one.
- A `position` of an element that others lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from`, `to` and `around` name something that exists, and something of a fitting type, is not checked: such a diagram opens.
- An optional text that is empty is otherwise the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name an element or relation by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` names no element | error | `unknown-element` | `relations[i].from` or `.to` |
| `parent` names no element | error | `unknown-parent` | `elements[i].parent` |
| elements lie in each other in a circle; reported once, at the first of them | error | `parent-cycle` | `elements[i].parent` |
| an element lies in an artifact | error | `artifact-parent` | `elements[i].parent` |
| a `communication-path` leads from or to an artifact | error | `communication-path-with-artifact` | `relations[i].from` or `.to` |
| a `depends-on` leads from or to a node | error | `depends-on-node` | `relations[i].from` or `.to` |
| a relation leads from an element to itself | error | `self-relation` | `relations[i]` |
| an element has the same name as an earlier one with the same parent, whatever their types | warning | `duplicate-element-name` | `elements[i].name` |
| a relation has the same kind and ends as an earlier one; a `communication-path` has no direction, so also the other way round | warning | `duplicate-relation` | `relations[i]` |
| `to` of a note is no element or relation | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no element or relation | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on relations come first, then those on elements, then those on notes and frames.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `node`, the position of an element that others lie in and a stereotype of an artifact. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "deployment-diagram",
  "version": 1,
  "name": "Shop"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Exports

Besides [JSON](#json), a deployment diagram is exported as Mermaid (`*.mmd`), as PlantUML (`*.puml`) and as Markdown (`*.md`). Cartouche reads a Mermaid `flowchart` as a [flowchart](flowchart-format.md#reading-mermaid), not as a deployment diagram, and does not read PlantUML. `cartouche convert`, the web app and the desktop app make a deployment diagram from a [Docker Compose file](../guide/deployment-diagrams.md#from-a-compose-file).

### Mermaid

Mermaid has no deployment diagram, so the text is a `flowchart`:

- `direction` is written as `TB`, `BT`, `LR` or `RL`; without one it is `TB`.
- An element is named `n0`, `n1`, … in the text:

| Element | In the text |
| :-- | :-- |
| node with others inside | `subgraph n0["«stereotype»<br/>name"]` … `end` |
| node without anything inside | `n0[["«stereotype»<br/>name"]]`, a box with a double side |
| artifact | `n0[/"name"/]`, a slanted box |

- `communication-path` is a line without an arrow (`---`), `depends-on` a dotted one with an arrow (`-.->`). Each has its `label`, if it has one.
- The name of the diagram is its `accTitle`; the description and a text on what is there, what lies in what and what is connected are its `accDescr`.

A flowchart cannot show the following. Each is written as a comment (`%%`) that names it:

- a relation whose `from` or `to` names no element
- a relation between a node and something inside it, over any number of levels
- the `description` of an element

Left out without a comment are the ids of elements and relations, except in those comments, positions, spacing and colors, a `parent` that names no element or an artifact, the elements of a circle of parents as their parents, and line breaks within a name or text, which become spaces.

Names and texts are written with Mermaid's entity codes, such as `#58;` for a colon, so that none is read as a part of the syntax. An empty name becomes a space that does not break.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title:

- An element is named `n0`, `n1`, … in the text and labelled with its `name`:

| Element | In the text |
| :-- | :-- |
| node | `node "name" as n0 <<stereotype>>`, with `{` … `}` around what lies in it |
| artifact | `artifact "name" as n1` |

- `communication-path` is a plain line (`--`), `depends-on` a dashed one with an arrow (`..>`). Each has its `label`, if it has one. They follow all elements. A line between a node and something inside it, or from a node to itself, is written too; PlantUML may draw it poorly.
- `direction` `top-bottom` is `top to bottom direction`, `left-right` is `left to right direction`.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the `description` of the diagram and of an element
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that names no element or an artifact, or that leads in a circle back to the element itself; the element lies outside every node
- a relation whose `from` or `to` names no element

Left out without a comment are ids, except in those comments, positions, spacing and colors, and line breaks within a name or text, which become spaces.

A character of a name or text that PlantUML would read as syntax is written as `<U+XXXX>`. A stereotype with such a character stands between `<<` and `>>` instead of «». An empty name becomes a space that does not break.

### Markdown

The page has the name, the description and the picture, referred to as `<name of the file>.svg` next to the page; the export does not write the picture. It has these tables:

- elements with type, name, stereotype, what they lie in and their description
- relations with from, kind, to and label

A name of an element that does not exist is its id, marked as unknown.
