# Format of entity-relationship diagrams, version 1

The web app and the desktop app draw and edit these diagrams ([guide](../guide/er-diagrams.md)), and the command `cartouche` checks and exports them.

An entity-relationship diagram is one YAML file named `*.er.yaml`; for exchange it can also be [JSON](#json). It describes a logical model: entities, attributes with an optional data type, and relationships in crow's foot notation, without indexes and SQL ([ADR 0006](../adr/0006-entity-relationship-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [er-diagram.schema.json](er-diagram.schema.json) describes the same fields for editors.

```yaml
kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
      - name: email
        type: text
        unique: true
      - name: phone
        optional: true
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
      - name: customer_id
        type: uuid
        foreign: true
relationships:
  - id: customer-orders
    from: customer
    to: order
    label: places
    cardinality:
      from: one
      to: zero-or-many
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](er-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/er-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `er-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `entities` | no | list of entities |
| `relationships` | no | list of relationships |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Entity

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |
| `description` | no | text |
| `attributes` | no | list of attributes |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner |

### Attribute

| Field | Required | Value |
| :-- | :-- | :-- |
| `name` | yes | text |
| `type` | no | the data type, any text, e.g. `uuid` |
| `key` | no | `true` or `false`: part of the primary key |
| `foreign` | no | `true` or `false`: part of a foreign key |
| `unique` | no | `true` or `false` |
| `optional` | no | `true` or `false`: may be without a value |

`false` is not written. An attribute can be `key` and `foreign` at once.

### Relationship

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of an entity |
| `to` | yes | the `id` of an entity |
| `label` | no | text |
| `identifying` | no | `true` or `false`; `false` is not written. An identifying relationship is a solid line, any other a dashed one |
| `cardinality` | yes | `from` and `to`, both required |
| `bends` | no | list of points, each with `x` and `y`: where the line passes |

Each end of `cardinality` says how many of the entity at that end take part: `one`, `zero-or-one`, `many` (one or more) or `zero-or-many`. In the sample, an order belongs to one customer, and a customer has any number of orders.

`bends` leads the line by hand ([ADR 1011](../adr/1011-bends-of-lines.md)). The points are in the order from `from` to `to`, in the coordinates of the whole diagram like a `position`, and the two ends are not among them. The line stays at right angles and passes every point; a point inside one of the two entities is skipped. Without the field the line takes its automatic way. A relationship of an entity to itself keeps the field but is drawn as its usual loop.

```yaml
kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
    position:
      x: 0
      y: 0
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
    position:
      x: 0
      y: 300
relationships:
  - id: customer-orders
    from: customer
    to: order
    cardinality:
      from: one
      to: zero-or-many
    bends:
      - x: 300
        y: 50
      - x: 300
        y: 350
```

The bends follow the changes of the diagram as [ADR 1011](../adr/1011-bends-of-lines.md) says: they move with the two entities when both move by the same distance, and stay when only one end moves. Putting an end on another entity removes them, and so does **Lay out anew**. Pasted relationships have them moved with the pasted block, and none when the block has no place. `cartouche diff` counts changed `bends` as a changed position, not as changed content, and its picture draws the bends of both versions.

## Drawing

Entities without a `position` are placed in layers, in the `direction` and `spacing` of the diagram, to the right of those with one. An entity is a card with its name and one row per attribute: `PK` (key), `FK` (foreign key) and `U` (unique), the name, and the type at the right. A `?` behind the name marks an optional attribute. The attributes of the key come first, with a line after them.

A relationship ends in a crow's foot sign on each card: two bars for `one`, a circle and a bar for `zero-or-one`, a bar and a foot for `many`, a circle and a foot for `zero-or-many`. A relationship of an entity to itself is a loop at the top right corner of its card. A relationship to an entity that does not exist is not drawn.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the entity or relationship its line leads to |
| `color` | no | as for an entity |
| `position` | no | `x` and `y`, the top-left corner |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for an entity |
| `around` | yes | list of the `id`s of entities and relationships, at least one |

A frame has no position and no size: both follow from its elements. A note or frame cannot name another one.

```yaml
kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
relationships:
  - id: customer-orders
    from: customer
    to: order
    label: places
    cardinality:
      from: one
      to: zero-or-many
annotations:
  - id: why-kept
    type: note
    text: Kept for ten years.
    to: order
  - id: sales
    type: frame
    name: Sales
    around: [customer, order]
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no entity, sign of a relationship, label or other note. A note that lies on its element has no line.

A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `entities[1].attributes[0].key`.
- The `id` of an entity, relationship, note or frame is unique in the whole document.
- Whether `from` and `to` name an entity is not a matter of the format: such a diagram opens, and validation reports it.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Validation

A diagram that can be read may still have mistakes. They are findings: they name the element by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved. A finding about an attribute names its entity.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a relationship is no entity | error | `unknown-entity` | `relationships[i].from` or `.to` |
| two attributes of an entity have the same name | error | `duplicate-attribute-name` | `entities[i].attributes[j].name` of each but the first |
| an entity has no `key` attribute | warning | `entity-without-key` | `entities[i]` |
| an entity is in no relationship, while the diagram has relationships | warning | `entity-without-relationship` | `entities[i]` |
| an attribute is `key` and `optional` | warning | `optional-key` | `entities[i].attributes[j]` |
| two entities have the same name | warning | `duplicate-entity-name` | `entities[i].name` of each but the first |
| two relationships have the same ends and label, in either direction | warning | `duplicate-relationship` | `relationships[i]` of the later one |
| `to` of a note is no entity or relationship | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no entity or relationship | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

Names are compared exactly, so `id` and `Id` are two names. The findings of relationships come first, then those of the entities.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields and flags that are `false` are left out. Positions and bends are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.er.yaml`; a tool that writes a JSON copy names it `*.er.json`. The keys, values and version are those of the YAML form, it is read with the same checks, and it is written in the fixed form of ADR 0005.

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json). This section says what the PlantUML text shows and leaves out. Mermaid and PlantUML have no place for the `bends` of a relationship: both leave them out without a comment, and draw the line their own way.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram and of an entity
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a relationship whose `from` or `to` names no entity

Left out without a comment are ids, positions, the `bends` of relationships, spacing and colors, and line breaks within a name or text, which become spaces.
