# Format of use case diagrams, version 1

No program opens these diagrams yet. Model, reader and writer are in `packages/uml/src/use-case/`.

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

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element or relation is unique in the whole document.
- A `stereotype` on a use case or a system is an error, also an empty one.
- A `position` of a system that a use case names as its `parent` is an error. The JSON Schema cannot say this.
- Whether `parent`, `from` and `to` name something that exists, and something of a fitting type, is not checked, and neither is a `parent` on an actor or a system: such a diagram opens.
- An optional text that is empty is otherwise the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `use-case`, the position of a system that use cases lie in and a stereotype of another type than an actor. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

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

Besides [JSON](#json), a use case diagram is exported as Mermaid (`*.mmd`) and as Markdown (`*.md`). Cartouche does not read Mermaid flowcharts.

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

### Markdown

The page has the name and the description of the diagram, a reference to the picture `<name>.svg` next to it (the export does not write that file), and:

- **Actors**: a table with the stereotype, the use cases the actor takes part in (by an `association` in either direction) and the description
- **Use cases**: for each system a heading, its description and a table of its use cases with what they include and extend and their descriptions; use cases in no system follow in a table of their own
- **Generalizations**: a list, one `A is a B` each
- **Other relations**: a table of the relations that none of the above shows, such as an association of two actors; only if there is one

A `label` follows the name in parentheses. A name that a relation does not find is its `id`, marked as unknown.
