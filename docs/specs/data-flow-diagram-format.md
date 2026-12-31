# Format of data flow diagrams, version 1

A data flow diagram shows where data comes from, what works on it, where it rests and which trust boundaries it crosses on the way: the picture a threat model starts from ([ADR 0928](../adr/0928-data-flow-diagrams.md)). It is one YAML file named `*.dfd.yaml`; for exchange it can also be [JSON](#json). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [data-flow-diagram.schema.json](data-flow-diagram.schema.json) describes the same fields for editors. Model, reader, writer, findings, edits, [layout and drawing](#drawing), [text exports](#text-exports) and [comparison](#comparing) are in `packages/dfd/`. The web app, the desktop app and the VS Code extension open, draw and save these diagrams ([guide](../guide/data-flow-diagrams.md)). The command [`cartouche`](../../packages/cartouche/README.md) checks, exports, converts and [compares](../guide/command-line.md#compare) these diagrams, and the viewer and the Markdown plugins of the package show them.

```yaml
kind: data-flow-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: external
    name: Customer
    position:
      x: 0
      y: 0
  - id: datacenter
    type: boundary
    name: Data center
  - id: checkout
    name: Take the order
    description: Checks address and cart.
    position:
      x: 360
      y: 0
    parent: datacenter
  - id: orders
    type: store
    name: Orders
    position:
      x: 720
      y: 0
    parent: datacenter
flows:
  - id: order
    from: customer
    to: checkout
    text: address, cart
    protocol: HTTPS
  - id: save
    from: checkout
    to: orders
    text: order
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](data-flow-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/data-flow-diagram.schema.json
```

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `data-flow-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `elements` | no | list of elements |
| `flows` | no | list of flows |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### Element

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `external`, `process`, `store` or `boundary`; `process` is the default and is not written |
| `name` | yes | text |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a boundary that other elements lie in |
| `parent` | no | the `id` of the boundary this element lies in |

| Type | What it is |
| :-- | :-- |
| `external` | a person or system outside of what is described, which sends or receives data |
| `process` | what works on data |
| `store` | where data rests, such as a database or a file |
| `boundary` | a trust boundary: what lies in it trusts each other more than what lies outside |

### Elements in boundaries

The list of elements is flat: an element that lies in a boundary names it in `parent`, and a boundary can lie in another one. A boundary that other elements lie in has no `position` of its own, because its place and size follow from the elements in it. A boundary without anything inside may have one. A `position` is always one of the whole diagram, not relative to the parent, so moving an element into or out of a boundary leaves its position as it is.

### Flow

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of an element |
| `to` | yes | the `id` of an element |
| `text` | no | text: the data it carries |
| `protocol` | no | text: how the data is sent, such as `HTTPS` |

Data flows from `from` to `to`; an answer is a flow of its own. Which trust boundaries a flow crosses is not written: it follows from where its ends lie.

## Drawing

Elements without a `position` are placed in layers in the `direction` and `spacing` of the diagram; a given position is kept, and a boundary with others inside takes its place and size from them. A `parent` that names nothing, or an element that is no boundary, is ignored.

| Type | Drawn as |
| :-- | :-- |
| `external` | a rectangle |
| `process` | a shape with round corners |
| `store` | two parallel lines, above and below its text |
| `boundary` | a dashed frame with its name at the top left |

An external entity, a process and a store show their `name` and `description`, a boundary only its `name`. Long texts are wrapped. A flow is a line at right angles with an arrow at `to`, labelled with its `text` and below it its `protocol` in brackets. It goes around elements in its way where it can. One from an element to itself is a loop, and one that names an unknown element is left out.

A flow **crosses** each boundary that holds exactly one of its ends, directly or further in. A boundary does not hold itself: a flow from outside that ends at the boundary, and not at something in it, does not cross it. A flow that crosses a boundary has a thick line and a filled arrow, others a thin line and an open one. A legend below the diagram explains the shapes and lines that are drawn.

The picture is a light or a dark SVG with the `name` as its title, and as its text alternative the `description`, how much there is, what lies in each boundary and a sentence for each flow, with the boundaries it crosses.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). Its fields, how it is written and how it is drawn are those of [class diagrams](class-diagram-format.md#notes-and-frames); here `to` and `around` name an element or a flow. They have no meaning for the model and do not move the elements. A note never covers the legend: the legend stands below the notes and frames too. The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json) (`<name>.dfd.json`).

### Mermaid

A `flowchart` in the direction of the diagram, `TB` without one. The name is the `accTitle`; the description and sentences on what is shown are the `accDescr`. Elements are named `n0`, `n1`, … and labelled with their names. An external entity is a box, a process a box with round corners, a store a cylinder and a boundary a subgraph. A flow is an arrow labelled with its `text` and, in brackets, its `protocol`; one that crosses a trust boundary is a thick line (`==>`). The description of an element is a `%%` comment.

A flowchart cannot show, or this text leaves out:

- the ids of elements, positions, spacing and colors
- a `parent` that names no element or one that is no boundary, or that leads in a circle back to the element itself: the element is shown outside, and a `%% parent of … not shown` comment says so
- a flow whose `from` or `to` names no element, one whose ends lie in one another and one from a boundary with elements to itself: each is a `%% not shown` comment

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title, in the style of a deployment diagram. Elements are named `n0`, `n1`, … and labelled with their names:

| Element | In the text |
| :-- | :-- |
| external entity | `rectangle "name" as n0 <<external entity>>` |
| process | `component "name" as n0 <<process>>` |
| data store | `database "name" as n0 <<data store>>` |
| boundary | `rectangle "name" as n0 <<trust boundary>>`, a block around what lies in it |

A flow is an arrow (`-->`) from `from` to `to`, labelled with its `text` and below it its `protocol` in brackets; one that crosses a trust boundary is thick (`-[thickness=3]->`). `direction` is written for the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram and of an element
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- a `parent` that names no element or one that is no boundary, or that leads in a circle back to the element itself; the element lies outside every block
- a flow whose `from` or `to` names no element

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written.

### Markdown

The name and the description; a table for each type (external entities, processes, data stores, trust boundaries) with the name, the boundary the element lies in and its description; a table of all flows with from, to, text and protocol; and the section "Flows across trust boundaries" with the same columns and the boundaries crossed, in the order the data passes them. Without such a flow the section says so. There is no picture. A `from`, `to` or `parent` that names no element shows the id marked as unknown.

## Comparing

Two diagrams are compared by the `id` of their elements, flows, notes and frames; the order of the lists is not part of a diagram. Reported is what was added or removed, and for what stayed the fields that differ: `name`, `description`, `direction` and `spacing` of the diagram, `type`, `name`, `description`, `color` and `parent` of an element, `from`, `to`, `text` and `protocol` of a flow, `text`, `to` and `color` of a note, `name`, `color` and `around` of a frame. A changed `position` is only counted, and listed on request.

A flow that stayed also has the field `crosses`: the `id`s of the boundaries it [crosses](#drawing), sorted, or nothing. So a flow that crosses other boundaries than before is reported as changed, also when only the `parent` of an element or of a boundary changed.

The picture of a comparison shows both states. What was added, removed and changed is marked with a color and a sign, what was removed is also dashed, and the rest is muted; a second legend explains the marks. A flow keeps the line and arrow of a [crossing](#drawing): a removed one as it crossed before, every other one as it crosses now.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element, flow, note or frame is unique in the whole document.
- A `position` of a boundary that other elements lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from`, `to` and `around` name something that exists, and something of a fitting type, is not checked while reading, so that such a diagram can be opened and repaired.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name an element or flow by its `id` and the place in the document by its path, and they never stop a diagram from being read or written. None of them is about threats.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a flow names no element | error | `unknown-element` | `flows[i].from` or `.to` |
| `from` or `to` of a flow is a boundary | error | `boundary-flow` | `flows[i].from` or `.to` |
| `parent` names no element | error | `unknown-parent` | `elements[i].parent` |
| `parent` is no boundary | error | `parent-not-boundary` | `elements[i].parent` |
| elements lie in each other in a circle; reported once, at the element that comes first | error | `parent-cycle` | `elements[i].parent` |
| neither end of a flow is a process | warning | `flow-without-process` | `flows[i]` |
| a flow has the same `from`, `to` and `text` as an earlier one | warning | `duplicate-flow` | `flows[i]` |
| no flow leads to a process | warning | `process-without-incoming` | `elements[i]` |
| no flow leaves a process | warning | `process-without-outgoing` | `elements[i]` |
| a store or external entity has no flow | warning | `element-without-flow` | `elements[i]` |
| `to` of a note is no element or flow | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no element or flow | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The findings on flows come first, then those on elements, then those on notes and frames.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `process` and the position of a boundary that other elements lie in. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.dfd.yaml`; a tool that writes a JSON copy names it `*.dfd.json`.

```json
{
  "kind": "data-flow-diagram",
  "version": 1,
  "name": "Shop"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).
