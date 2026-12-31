# Format of use case diagrams, version 1

The command `cartouche` checks, converts and exports these diagrams ([guide](../guide/command-line.md)), and the viewer shows them. The editor opens them: actors, use cases and systems are made, moved, renamed and deleted on the canvas, relations are drawn, shown and deleted there, and their ends are moved. Model, reader, writer, [findings](#findings), edits, layout and drawing are in `packages/uml/src/use-case/`.

A use case diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows what the users of a system do with it ([ADR 0012](../adr/0012-use-case-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [use-case-diagram.schema.json](use-case-diagram.schema.json) describes the same fields for editors.

```yaml
kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: member
    type: actor
    name: Member
    position:
      x: 0
      y: 160
  - id: bank
    type: actor
    name: Bank
    stereotype: system
  - id: shop
    type: system
    name: Web shop
  - id: order
    name: Place an order
    position:
      x: 240
      y: 0
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: coupon
    name: Redeem a coupon
    parent: shop
  - id: help
    name: Ask for help
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: paid
    kind: association
    from: bank
    to: pay
  - id: asks
    kind: association
    from: customer
    to: help
  - id: payment
    kind: include
    from: order
    to: pay
  - id: discount
    kind: extend
    from: coupon
    to: order
    label: has a coupon
  - id: is-customer
    kind: generalization
    from: member
    to: customer
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](use-case-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/use-case-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `use-case-diagram` |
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
| `type` | no | `use-case`, `actor` or `system`; `use-case` is the default and is not written |
| `name` | yes | text |
| `stereotype` | no | text without the «», such as `system` for an actor that is no person; only of an actor |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a system that use cases lie in |
| `parent` | no | the `id` of the system a use case lies in |

### Use cases in systems

The list of elements is flat: a use case that lies in a system names it in `parent`. Systems do not lie in each other, and actors lie outside of them.

A system that use cases lie in has no `position` of its own, because its place and size follow from them. An empty system may have one. A `position` is always one of the whole diagram, not relative to the system, so moving a use case into or out of one leaves its position as it is.

There are no extension points, packages or multiplicities.

### Relation

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `kind` | yes | `association`, `include`, `extend` or `generalization` |
| `from` | yes | the `id` of an element |
| `to` | yes | the `id` of an element |
| `label` | no | text |

| Kind | Leads from | to |
| :-- | :-- | :-- |
| `association` | one of the two that take part, such as the actor | the other, such as the use case |
| `include` | the use case that includes | the included one |
| `extend` | the extending use case | the extended one |
| `generalization` | the special element | the general one |

## Picture

A diagram without `direction` goes to the right. A system encloses its use cases. An actor without a `position` stands outside of all systems and use cases, beside those it takes part in, on the side where its lines cross the fewest use cases. An actor is a stick figure with «stereotype» and name below, a use case an ellipse, a system a frame with its name at the top. Relations are straight lines from outline to outline: `include` and `extend` dashed with an open arrow and their keyword, `generalization` with a hollow triangle at the general element.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the element or relation its line leads to |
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
kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: order
    name: Place an order
  - id: pay
    name: Pay
  - id: customer
    type: actor
    name: Customer
relations:
  - id: customer-order
    kind: association
    from: customer
    to: order
  - id: order-pay
    kind: include
    from: order
    to: pay
annotations:
  - id: why
    type: note
    text: Billing may be down.
    to: order
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - order
      - pay
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no element, label, heading or other note. A note that lies on its element has no line. A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element, relation, note or frame is unique in the whole document.
- A `stereotype` on a use case or a system is an error, also an empty one.
- A `position` of a system that a use case names as its `parent` is an error. The JSON Schema cannot say this.
- Whether `parent`, `from`, `to` and `around` name something that exists, and something of a fitting type, is not checked, and neither is a `parent` on an actor or a system: such a diagram opens.
- An optional text that is empty is otherwise the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name an element or relation by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a relation names no element | error | `unknown-element` | `relations[i].from`, `.to` |
| `parent` names no element | error | `unknown-parent` | `elements[i].parent` |
| `parent` names an element that is no system | error | `parent-not-system` | `elements[i].parent` |
| an actor or a system has a `parent` | error | `only-use-case-in-system` | `elements[i].parent` |
| a relation connects an element with itself | error | `self-relation` | `relations[i]` |
| a relation from or to a system, of any kind | error | `system-relation` | `relations[i].from`, `.to` |
| an `association` that does not connect an actor and a use case | error | `association-not-actor-and-use-case` | `relations[i]` |
| an `include` or `extend` with an actor at an end | error | `not-between-use-cases` | `relations[i].from`, `.to` |
| a `generalization` between elements of different types | error | `generalization-of-different-types` | `relations[i]` |
| `generalization` relations run in a circle | error | `generalization-cycle` | `relations[i]` |
| `include` relations run in a circle | error | `include-cycle` | `relations[i]` |
| a use case without any relation | warning | `unused-use-case` | `elements[i]` |
| an actor without any relation | warning | `unused-actor` | `elements[i]` |
| two elements of the same type and parent have the same name | warning | `duplicate-element-name` | `elements[i].name` of the later one |
| two relations of the same kind between the same two elements; for `association` in either direction | warning | `duplicate-relation` | `relations[i]` of the later one |
| `to` of a note is no element or relation | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no element or relation | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on relations come first, then those on elements, then those on notes and frames. A circle is reported once for all relations of its kind that are connected both ways, at the first of them. A relation of an element with itself is only a `self-relation`, not also a circle or a wrong pair of types.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `use-case`, the position of a system that use cases lie in and a stereotype of another type than an actor. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "use-case-diagram",
  "version": 1,
  "name": "Shop"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Exports

Besides [JSON](#json), a use case diagram is exported as Mermaid (`*.mmd`), as PlantUML (`*.puml`) and as Markdown (`*.md`). Cartouche reads a Mermaid `flowchart` as a [flowchart](flowchart-format.md#reading-mermaid), not as a use case diagram.

### Mermaid

Mermaid has no use case diagram, so the text is a `flowchart`:

- `direction` is written as `TB`, `BT`, `LR` or `RL`; without one it is `TB`.
- An element is named `n0`, `n1`, … in the text:

| Element | In the text |
| :-- | :-- |
| system | `subgraph n0["name"]` … `end`, with its use cases inside |
| use case | `n0(["name"])`, a node with round ends |
| actor | `n0(("«stereotype»<br/>name"))`, a circle |

- The relations are lines. A `label` follows the text of the kind, after a space:

| Kind | In the text | Text on the line |
| :-- | :-- | :-- |
| `association` | `---`, without an arrow | only the `label` |
| `include` | `-.->`, dotted with an arrow | «include» |
| `extend` | `-.->`, dotted with an arrow | «extend» |
| `generalization` | `-->`, with an arrow | `is a` |

- The name of the diagram is its `accTitle`; the description and a text on what is there, what lies in which system and what is connected are its `accDescr`.

Compared with UML, the picture of Mermaid lacks the following:

- an actor is a circle, not a stick figure
- a use case is a box with round ends, not an ellipse
- a generalization has an ordinary arrow and the text `is a`, not a hollow triangle
- `include` and `extend` have a filled arrowhead, not an open one
- actors are not kept outside of the systems on the left and right; Mermaid places all nodes by itself
- `position`, `spacing` and `color` are left out

A flowchart also cannot show the following. Each is written as a comment (`%%`) that names it:

- a relation whose `from` or `to` names no element
- a relation between a system and a use case inside it
- the `description` of an element

A `parent` that is not the `id` of a system, or one of an actor or a system, is left out: the element is written outside of all systems.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title:

- An element is named `n0`, `n1`, … in the text and labelled with its `name`:

| Element | In the text |
| :-- | :-- |
| system | `rectangle "name" as n0`, a block around its use cases |
| use case | `usecase "name" as n0` |
| actor | `actor "name" as n0 <<stereotype>>` |

- A `label` follows the text of the kind, after a space:

| Kind | In the text | Text on the line |
| :-- | :-- | :-- |
| `association` | `--`, without an arrow | only the `label` |
| `include` | `..>`, dotted with an arrow | «include» |
| `extend` | `..>`, dotted with an arrow | «extend» |
| `generalization` | `--\|>`, with a hollow triangle | only the `label` |

- `direction` is written for the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram and of an element
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that is not the `id` of a system, or one of an actor or a system; the element lies outside every system
- a relation whose `from` or `to` names no element
- a relation between a system and a use case inside it

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written; a stereotype with such a character stands between `<<` and `>>` instead of «».

### Markdown

The page has the name and the description of the diagram, a reference to the picture `<name>.svg` next to it (the export does not write that file), and:

- **Actors**: a table with the stereotype, the use cases the actor takes part in (by an `association` in either direction) and the description
- **Use cases**: for each system a heading, its description and a table of its use cases with what they include and extend and their descriptions; use cases in no system follow in a table of their own
- **Generalizations**: a list, one `A is a B` each
- **Other relations**: a table of the relations that none of the above shows, such as an association of two actors; only if there is one

A `label` follows the name in parentheses. A name that a relation does not find is its `id`, marked as unknown.
