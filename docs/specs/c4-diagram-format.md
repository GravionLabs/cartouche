# Format of C4 diagrams, version 1

The command [`cartouche`](../guide/command-line.md) checks, draws, converts and [compares](../guide/command-line.md#compare) these diagrams and the viewer shows them; `diff` matches elements and relations by their id. The web app, the desktop app and the [VS Code extension](../guide/vscode.md) open, draw and save them: persons, systems, containers and boundaries are added, moved, renamed and deleted there, and relations are drawn with their text, have their ends moved and are deleted. The technology of a relation, a later change of its text, what lies in a boundary and the other fields are written in the file. Model, reader, writer, [findings](#findings), edits, [layout and drawing](#drawing) and the [text exports](#text-exports) are in `packages/c4/`.

A C4 diagram is one YAML file named `*.c4.yaml`; for exchange it can also be [JSON](#json). It shows a software system at one of the first two levels of the [C4 model](https://c4model.com): its context (who uses it and which other systems it talks to) or its containers (the applications and data stores it consists of) ([ADR 0017](../adr/0017-c4-diagrams.md)). No field says which level it is. The component level is left to [UML component diagrams](component-diagram-format.md). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [c4-diagram.schema.json](c4-diagram.schema.json) describes the same fields for editors.

```yaml
kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
    position:
      x: 0
      y: 0
  - id: shop
    type: boundary
    name: Shop
  - id: web
    type: container
    name: Web app
    technology: Angular
    description: Where customers order.
    position:
      x: 0
      y: 200
    parent: shop
  - id: database
    type: container
    name: Database
    technology: PostgreSQL
    shape: database
    position:
      x: 360
      y: 200
    parent: shop
  - id: payments
    name: Payment provider
    external: true
    position:
      x: 360
      y: 0
relations:
  - id: orders
    from: customer
    to: web
    text: Orders goods
    technology: HTTPS
  - id: stores
    from: web
    to: database
    text: Reads and writes orders
  - id: pays
    from: web
    to: payments
    text: Charges
```

## Drawing

Elements without a `position` are placed in layers in the `direction` and `spacing` of the diagram; a given position is kept, and an element with others inside takes its place and size from them.

| Element | Drawn as |
| :-- | :-- |
| person | a card with round corners and the figure of a person |
| system | a plain card |
| container, application | a card with a title bar |
| container, database | a cylinder |
| container, queue | a cylinder on its side |
| boundary, and any element with others inside | a dashed frame with its heading |
| external element | its outline twice, one inside the other |

A card has the name, the type in brackets (with the `technology` of a container) and the `description`; a frame has only name and type. Long texts are wrapped. A relation is a line with an arrow at `to`, labelled with its `text` and below it its `technology` in brackets; one from an element to itself is a loop, and one that names an unknown element is left out. A legend below the diagram explains the types and shapes that are drawn, and the style of external elements if there is one.

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](c4-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/c4-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `c4-diagram` |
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
| `type` | no | `person`, `system`, `container` or `boundary`; `system` is the default and is not written |
| `name` | yes | text |
| `external` | no | `true` for what lies outside of what is described; `false` is the default and is not written |
| `technology` | no | text; only of a container |
| `shape` | no | `application`, `database` or `queue`; `application` is the default and is not written; only of a container |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a boundary that other elements lie in |
| `parent` | no | the `id` of the element this one lies in |

### Elements in elements

The list of elements is flat: an element that lies in another, usually a container in a boundary, names it in `parent`. A boundary that other elements lie in has no `position` of its own, because its place and size follow from the elements in it. A boundary without anything inside may have one. A `position` is always one of the whole diagram, not relative to the parent, so moving an element into or out of a boundary leaves its position as it is.

### Relation

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of an element |
| `to` | yes | the `id` of an element |
| `text` | no | text: what happens |
| `technology` | no | text: how, such as `HTTPS` |

There is one kind of relation; it leads from `from` to `to`.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). Its fields, how it is written and how it is drawn are those of [class diagrams](class-diagram-format.md#notes-and-frames); here `to` and `around` name an element or a relation. They have no meaning for the model and do not move the elements. A note never covers the legend: the legend stands below the notes and frames too. The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element, relation, note or frame is unique in the whole document.
- A `technology` or `shape` on another type than `container` is an error, also an empty one or `application`.
- A `position` of a boundary that other elements lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from`, `to` and `around` name something that exists, and something of a fitting type, is not checked while reading: such a diagram opens, with [findings](#findings).
- An optional text that is empty is otherwise the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name an element or relation by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a relation names no element | error | `unknown-element` | `relations[i].from` or `.to` |
| `from` or `to` of a relation is a boundary | error | `boundary-relation` | `relations[i].from` or `.to` |
| `parent` names no element | error | `unknown-parent` | `elements[i].parent` |
| `parent` is no boundary | error | `parent-not-boundary` | `elements[i].parent` |
| elements lie in each other in a circle; reported once, at the element that comes first | error | `parent-cycle` | `elements[i].parent` |
| a relation has no text | warning | `relation-without-text` | `relations[i]` |
| a person, system or container has no relation, in a diagram that has a relation | warning | `element-without-relation` | `elements[i]` |
| an element has the same name as an earlier one | warning | `duplicate-element-name` | `elements[i].name` |
| no element lies in a boundary | warning | `empty-boundary` | `elements[i]` |
| `to` of a note is no element or relation | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no element or relation | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on relations come first, then those on elements, then those on notes and frames.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `system`, the shape `application`, `external: false`, the position of a boundary that other elements lie in and a technology or shape of another type than a container. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.c4.yaml`; a tool that writes a JSON copy names it `*.c4.json`.

```json
{
  "kind": "c4-diagram",
  "version": 1,
  "name": "Shop"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json). The Mermaid text is read as a [flowchart](flowchart-format.md#reading-mermaid), not as a C4 diagram; PlantUML is not read.

### Mermaid

A `flowchart` in the direction of the diagram, `TB` without one; the [C4 syntax of Mermaid](https://mermaid.js.org/syntax/c4.html) is experimental and not used. The name is the `accTitle`; the description and sentences on what is shown are the `accDescr`. Elements are named `n0`, `n1`, … and labelled with name, type and technology. A boundary is a subgraph, a person a stadium, a database a cylinder, a queue a box with doubled sides, and everything else a box. External elements have the class `external`. A relation is an arrow labelled with its text and, in brackets, its technology. The description of an element is a `%%` comment.

A flowchart cannot show, or this text leaves out:

- the ids of elements, positions, spacing and colors
- that an element lies in one that is no boundary, in one that does not exist or in a circle: it is shown outside
- a relation whose `from` or `to` names no element, one whose ends lie in one another and one from a boundary with elements to itself: each is a `%% not shown` comment

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title. It uses elements of plain PlantUML with a stereotype and includes no [C4 library](https://github.com/plantuml-stdlib/C4-PlantUML). Elements are named `n0`, `n1`, … and labelled with their names:

| Element | In the text |
| :-- | :-- |
| person | `actor "name" as n0 <<person>>` |
| system | `rectangle "name" as n0 <<system>>` |
| container, application | `rectangle "name" as n0 <<container: technology>>` |
| container, database | `database "name" as n0 <<container: technology>>` |
| container, queue | `queue "name" as n0 <<container: technology>>` |
| boundary | `rectangle "name" as n0 <<boundary>>`, a block around what lies in it |

- The stereotype of an external element says so: `<<external system>>`.
- A relation is an arrow (`-->`) from `from` to `to`, labelled with its `text` and below it its `technology` in brackets.
- PlantUML would drop a `>` at the end of a stereotype that ends with a `<U+XXXX>` code, so a space follows the code. It also drops brackets around a whole label, so those of a technology without a text are written as codes.
- `direction` is written for the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram and of an element
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that names no element or one that is no boundary, or that leads in a circle back to the element itself; the element lies outside every block
- a relation whose `from` or `to` names no element

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written; a stereotype with such a character stands between `<<` and `>>` instead of «».

### Markdown

The name, the description, a table of the elements (name, type with the shape of a container, technology, external, the element it lies in, description) and a sentence for each relation, such as `Customer uses Web app: Orders goods (HTTPS).` There is no picture.
