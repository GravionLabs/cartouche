# Format of component diagrams, version 1

The command `cartouche` checks, converts and exports these diagrams ([guide](../guide/command-line.md)), the viewer shows them, and the web app, the desktop app and the VS Code extension open and edit their components, packages and interfaces. `diff` compares them: elements and relations by their id. Model, reader, writer, [findings](#findings), edits, layout and drawing are in `packages/uml/src/component/`.

A component diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows the parts of a system, their interfaces and dependencies ([ADR 0011](../adr/0011-component-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [component-diagram.schema.json](component-diagram.schema.json) describes the same fields for editors.

```yaml
kind: component-diagram
version: 1
name: Shop
elements:
  - id: backend
    type: package
    name: Backend
  - id: orders
    name: Orders
    stereotype: service
    parent: backend
  - id: cart
    name: Cart
    position:
      x: 0
      y: 0
    parent: orders
  - id: store
    name: Order store
    stereotype: database
    position:
      x: 240
      y: 0
    parent: backend
  - id: payments
    type: interface
    name: Payments
  - id: provider
    name: Payment provider
relations:
  - id: pays
    kind: requires
    from: orders
    to: payments
  - id: offers
    kind: provides
    from: provider
    to: payments
  - id: saves
    kind: depends-on
    from: orders
    to: store
    label: saves orders
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](component-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/component-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `component-diagram` |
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
| `type` | no | `component`, `package` or `interface`; `component` is the default and is not written |
| `name` | yes | text |
| `stereotype` | no | text without the «», such as `service` or `database`; only of a component |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for an element that others lie in |
| `parent` | no | the `id` of the package or component this one lies in |

### Elements in elements

The list of elements is flat: an element that lies in a package or a component names it in `parent`. This can go on over several levels. A package lies only in a package, never in a component, and nothing lies in an interface.

An element that others lie in has no `position` of its own, because its place and size follow from the elements in it. A package or component without anything inside may have one. A `position` is always one of the whole diagram, not relative to the parent, so moving an element into or out of another leaves its position as it is.

There are no ports.

### Relation

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `kind` | yes | `provides`, `requires` or `depends-on` |
| `from` | yes | the `id` of an element |
| `to` | yes | the `id` of an element |
| `label` | no | text |

`provides` and `requires` lead from the component to the interface. `depends-on` connects components and packages; to an interface a component has `requires`.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the component, package, interface or relation its line leads to |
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
kind: component-diagram
version: 1
name: Shop
elements:
  - id: storefront
    name: Storefront
  - id: orders
    name: Orders
annotations:
  - id: why
    type: note
    text: Billing may be down.
    to: storefront
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - storefront
      - orders
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no element, label, heading or other note. A note that lies on its element has no line. A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element, relation, note or frame is unique in the whole document.
- A `stereotype` on a package or an interface is an error, also an empty one.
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
| an element lies in an interface | error | `interface-parent` | `elements[i].parent` |
| a package lies in a component | error | `package-in-component` | `elements[i].parent` |
| a `provides` or `requires` does not lead from a component to an interface | error | `not-component-to-interface` | `relations[i].from` or `.to` |
| a `depends-on` leads from or to an interface | error | `depends-on-interface` | `relations[i].from` or `.to` |
| a `depends-on` leads from an element to itself | error | `self-dependency` | `relations[i]` |
| no relation leads to or from an interface | warning | `unused-interface` | `elements[i]` |
| an element has the same name as an earlier one of the same type and parent | warning | `duplicate-element-name` | `elements[i].name` |
| a relation has the same kind, `from` and `to` as an earlier one | warning | `duplicate-relation` | `relations[i]` |
| a component both provides and requires an interface; reported once | warning | `provided-and-required` | `relations[i]`, the later one |
| `to` of a note is no element or relation | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no element or relation | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on relations come first, then those on elements, then those on notes and frames. An interface that is required and not provided is no finding: its provider may lie outside the diagram.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `component`, the position of an element that others lie in and a stereotype of another type than a component. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "component-diagram",
  "version": 1,
  "name": "Shop"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Exports

Besides [JSON](#json), a component diagram is exported as Mermaid (`*.mmd`), as PlantUML (`*.puml`) and as Markdown (`*.md`). Cartouche reads a Mermaid `flowchart` as a [flowchart](flowchart-format.md#reading-mermaid), not as a component diagram.

### Mermaid

Mermaid has no component diagram, so the text is a `flowchart`:

- `direction` is written as `TB`, `BT`, `LR` or `RL`; without one it is `TB`.
- An element is named `n0`, `n1`, … in the text:

| Element | In the text |
| :-- | :-- |
| package, component with others inside | `subgraph n0["name"]` … `end` |
| component | `n0["«stereotype»<br/>name"]`, a box |
| interface | `n0(("name"))`, a circle |

- `provides` is a line without an arrow (`---`), `requires` one with an arrow (`-->`), `depends-on` a dotted one with an arrow (`-.->`). Each has its `label`; without one, `provides` and `requires` are labelled with the name of their kind.
- The name of the diagram is its `accTitle`; the description and a text on what is there, what lies in what and what is connected are its `accDescr`.

A flowchart cannot show the following. Each is written as a comment (`%%`) that names it:

- a relation whose `from` or `to` names no element
- a relation between a block and something inside it, over any number of levels
- the `description` of an element

Left out without a comment are the ids of elements and relations, except in those comments, positions, spacing and colors, a `parent` that names no element or an interface, the elements of a circle of parents as their parents, and line breaks within a name or text, which become spaces.

Names and texts are written with Mermaid's entity codes, such as `#58;` for a colon, so that none is read as a part of the syntax. An empty name becomes a space that does not break.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title:

- An element is named `n0`, `n1`, … in the text and labelled with its `name`:

| Element | In the text |
| :-- | :-- |
| component | `component "name" as n0 <<stereotype>>` |
| package with others inside | `package "name" as n0` |
| package with nothing inside | `folder "name" as n0`, which looks the same; PlantUML would show `n0` as the heading of an empty package |
| interface | `interface "name" as n0` |

- A component or package that others lie in is a block around them.
- `provides` is a line without an arrow (`--`), `requires` one that ends in a half circle (`--(`), `depends-on` a dotted one with an arrow (`..>`). Each has its `label`, and no text without one.
- `direction` is written for the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram and of an element
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that names no element or an interface, or that leads in a circle back to the element itself; the element lies outside every block
- a relation whose `from` or `to` names no element

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written; a stereotype with such a character stands between `<<` and `>>` instead of «».

### Markdown

The page has the name, the description and the picture, referred to as `<name of the file>.svg` next to the page; the export does not write the picture. It has these tables:

- packages with what they lie in and their description
- components with stereotype, what they lie in, the interfaces they provide and require, each with the label of the relation in parentheses, and their description
- interfaces with what they lie in and their description
- dependencies (`depends-on`) with from, to and label
- only if there are any, the other relations: a `provides` or `requires` that does not start at a component or does not lead to an interface

A name of an element that does not exist is its id, marked as unknown.
