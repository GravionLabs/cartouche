# Format of class diagrams, version 1

To draw such a diagram in the editor, see [class diagrams](../guide/class-diagrams.md) in the guide.

A class diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [class-diagram.schema.json](class-diagram.schema.json) describes the same fields for editors; [order-domain.uml.yaml](../examples/order-domain.uml.yaml) is a sample.

```yaml
kind: class-diagram
version: 1
name: Order domain
packages:
  - id: pkg-domain
    name: Domain
classes:
  - id: order
    name: Order
    package: pkg-domain
    attributes:
      - visibility: "-"
        name: total
        type: Money
    methods:
      - visibility: +
        static: true
        name: create
        returns: Order
      - visibility: +
        name: checkout
        returns: void
  - id: line
    name: OrderLine
relations:
  - id: order-lines
    kind: composition
    from: order
    to: line
    multiplicity:
      to: 1..*
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](class-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/class-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `class-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `packages` | no | list of packages |
| `classes` | no | list of classes |
| `relations` | no | list of relations |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Package

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |
| `parent` | no | the `id` of the package this one lies in |
| `layer` | no | text, e.g. `domain` |
| `description` | no | text |
| `position` | no | `x` and `y`, the top-left corner |
| `size` | no | `width` and `height`, not negative |

The list of packages is flat: a package that lies in another names it in `parent` ([ADR 0812](../adr/0812-packages-in-packages.md)). This can go on over several levels. A class names only the package it lies in directly. A `position` is always one of the whole diagram, not relative to the parent.

The picture draws a package inside its parent. A package that holds others or lies in one is as large as what lies in it needs: its `size` is then only the smallest one, and it also grows beyond its `position`. Any other package keeps a given `size`. A package with an unknown parent, or in a circle, is drawn beside the others.

```yaml
kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
  - id: orders
    name: Orders
    parent: domain
classes:
  - id: order
    name: Order
    package: orders
```

### Class

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |
| `package` | no | the `id` of a package |
| `stereotype` | no | text without the guillemets, e.g. `interface` |
| `abstract` | no | `true` or `false`; `false` is not written |
| `values` | no | the values of an enumeration: list of texts, none of them empty |
| `attributes` | no | list of attributes |
| `methods` | no | list of methods |
| `notes` | no | list of texts, none of them empty |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner |

The `values` of an enumeration have no visibility; they are shown in a part below the name, in the order of the file.

```yaml
kind: class-diagram
version: 1
name: Order states
classes:
  - id: status
    name: Status
    stereotype: enumeration
    values:
      - OPEN
      - PAID
```

### Attribute and method

| Field | Required | Value |
| :-- | :-- | :-- |
| `visibility` | yes | `+`, `-`, `#` or `~` |
| `static` | no | `true` or `false`; `false` is not written |
| `abstract` | no | of a method only: `true` or `false`; `false` is not written |
| `name` | yes | text |
| `type` | no | of an attribute only: text |
| `params` | no | of a method only: text |
| `returns` | no | of a method only: text |

A `static` member is underlined, an `abstract` method is in italics; a method can be both.

```yaml
kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
    abstract: true
    attributes:
      - visibility: "-"
        static: true
        name: count
        type: int
    methods:
      - visibility: +
        static: true
        name: create
        returns: Order
      - visibility: "#"
        abstract: true
        name: validate
```

`visibility` is `+` (public), `-` (private), `#` (protected) or `~` (package). Write `"-"`, `"#"` and `"~"` in quotes: without them YAML reads something else. `params` is the text between the parentheses, e.g. `"id: string, count: number"`.

### Relation

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `kind` | yes | `association`, `dependency`, `inheritance`, `aggregation`, `composition`, `realization` |
| `from` | yes | the `id` of a class |
| `to` | yes | the `id` of a class |
| `navigable` | no | `to`, `from` or `both`: the ends of an `association` that are navigable |
| `label` | no | text |
| `multiplicity` | no | `from` and `to`, texts such as `"1"` or `0..*`; a number has to be quoted |
| `bends` | no | list of points, each with `x` and `y`: where the line passes |

`navigable` says which class knows the other; an open arrowhead stands at each navigable end. `to` is the class at `to`, so `from` knows it, `from` the class at `from`, and `both` both. Without the field nothing is said about the direction, and the line has no arrowhead. Another kind of relation keeps the field but does not show it.

```yaml
kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
  - id: customer
    name: Customer
relations:
  - id: order-customer
    kind: association
    from: order
    to: customer
    navigable: to
```

`bends` leads the line by hand ([ADR 1011](../adr/1011-bends-of-lines.md)). The points are in the order from `from` to `to`, in the coordinates of the whole diagram like a `position`, and the two ends are not among them. The line stays at right angles and passes every point; a point inside one of the two classes is skipped. Without the field the line takes its automatic way. A relation of a class to itself keeps the field but is drawn as its usual loop.

```yaml
kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
    position:
      x: 0
      y: 0
  - id: customer
    name: Customer
    position:
      x: 0
      y: 300
relations:
  - id: order-customer
    kind: association
    from: order
    to: customer
    bends:
      - x: 300
        y: 100
      - x: 300
        y: 250
```

The bends follow the changes of the diagram as [ADR 1011](../adr/1011-bends-of-lines.md) says: they move with the two classes when both move by the same distance, and stay when only one end moves. Putting an end on another class removes them, and so does **Lay out anew**. Pasted relations have them moved with the pasted block, and none when the block has no place. `cartouche diff` counts changed `bends` as a changed position, not as changed content, and its picture draws the bends of both versions.

`from` of an inheritance is the subclass and of a realization the implementing class; `from` of an aggregation or composition is the whole.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the package, class or relation its line leads to |
| `color` | no | as for a class |
| `position` | no | `x` and `y`, the top-left corner |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for a class |
| `around` | yes | list of the `id`s of packages, classes and relations, at least one |

A frame has no position and no size: both follow from its elements. A note or frame cannot name another one. The `notes` of a class are something else and stay as they are.

```yaml
kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
  - id: line
    name: OrderLine
annotations:
  - id: why-events
    type: note
    text: Events, because billing may be down.
    to: order
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - order
      - line
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no class, label, name or other note. A note that lies on its element has no line.

A frame is a colored border behind its elements, with its name above them, or below them where another text stands above; where both ends are taken, it moves along the border. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. In Mermaid and PlantUML text a note to a class is a note of that language, `note for` and `note bottom of`; every other note and every frame is a comment (`%%`, `'`) with its text or name and the names of the elements. Reading such Mermaid text back gives a note of the class, not an entry of `annotations`, and the comments are not kept. Saving a file keeps notes and frames.

The Markdown page of every kind with notes or frames ends with a section "Notes and frames": a table of the notes with their text and the name of the element each leads to, and one of the frames with their name and the names of their elements; a table without a row is left out. A line, such as a relation or message, is named by its own text or label. Without one, the page of a C4 or entity-relationship diagram names it by its sentence, that of a sequence diagram names a message by its number, and that of the other kinds by what it connects (`A → B`). An unknown id is marked as unknown.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `classes[2].methods[0].visibility`.
- The `id` of a package, class, relation, note or frame is unique in the whole document.
- Whether `package`, `parent`, `from`, `to` and `around` name something that exists is not a matter of the format: such a diagram opens, and validation reports it.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Validation

A diagram that can be read may still have mistakes. They are findings: they name the element by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a relation is no class | error | `unknown-class` | `relations[i].from` or `.to` |
| `package` of a class is no package | error | `unknown-package` | `classes[i].package` |
| `parent` of a package is no package | error | `unknown-parent` | `packages[i].parent` |
| packages lie in each other in a circle, or a package in itself; reported once, at the first of them | error | `parent-cycle` | `packages[i].parent` |
| classes inherit from each other in a cycle, or a class from itself | error | `inheritance-cycle` | `relations[i]` |
| two classes of a package have the same name | warning | `duplicate-class-name` | `classes[i].name` of each but the first |
| a realization leads to a class without the stereotype `interface` | warning | `realization-of-non-interface` | `relations[i]` |
| a package has no classes and no packages in it | info | `empty-package` | `packages[i]` |
| a value appears twice in a class | warning | `duplicate-value` | `classes[i].values[j]` of each but the first |
| a class has values and its stereotype is not `enumeration` or `enum` | warning | `values-without-enumeration` | `classes[i].values` |
| a relation that is no association has `navigable` | warning | `navigable-without-association` | `relations[i].navigable` |
| two relations have the same kind, ends and label; for `association` in either direction | warning | `duplicate-relation` | `relations[i]` of the later one |
| `to` of a note is no package, class or relation | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no package, class or relation | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

Classes without a `package` are not compared by name. Classes that are all tied into one another by inheritance give one finding, at the first of their relations.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out. Positions, sizes and bends are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "class-diagram",
  "version": 1,
  "name": "Order"
}
```

- **The same document.** A JSON document has the keys, values and version of the YAML one, so the fields above and [class-diagram.schema.json](class-diagram.schema.json) describe it too.
- **Reading.** JSON is read as YAML 1.2, which contains it, with the same checks and limits. The content decides, never the file name. An error in the syntax has its line and column, and so has every finding of `cartouche lint`.
- **Writing** has one fixed form: UTF-8 without byte order mark, two spaces of indentation, a line break (`\n`) after each line and at the end, keys and lists in the order of the YAML form, unset and empty optional fields left out, no `$schema`, strings escaped as `JSON.stringify` does. The same diagram always gives the same bytes.
- **Comments** of a YAML file are not in its JSON copy.

`cartouche convert` writes one form from the other, `cartouche export --to json` and the export menu of the editor write the copy. The editor opens JSON and always saves YAML: it never writes into a `*.json` file.

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json). This section says how packages in packages are written, and what the PlantUML text shows and leaves out. Mermaid and PlantUML have no place for the `bends` of a relation: both leave them out without a comment, and draw the line their own way.

### Packages in packages

Mermaid nests the namespaces and PlantUML the packages. A `parent` that names no package, or that leads in a circle back to the package itself, is a comment (`%%` or `'`), and the package is written outside every other. Mermaid has no empty namespaces, so a package without classes, in it or in a package inside it, is left out there.

The Markdown page has a table of the packages with what each lies in, if a package has a `parent`. The text alternative of the picture says which packages lie in which.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written. So are a colon in the name of an attribute or in a value, a `(` in the name of a method and parentheses in parameters that do not close, which would end a part of a member. [Cartouche reads such a text back](../guide/class-diagrams.md#from-plantuml).

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- the layer and description of a package
- `navigable` on another kind of relation than `association`
- a `package` that names no package; the class lies outside every package
- a `parent` that names no package, or that leads in a circle back to the package itself; the package lies outside every other
- a relation whose `from` or `to` names no class

The values of a class without the stereotype `enumeration` or `enum` are not shown apart from its attributes.

Left out without a comment are ids, positions, sizes, the `bends` of relations, spacing and colors, and line breaks within a name or text, which become spaces.
