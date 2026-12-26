# Format of deployment diagrams, version 1

No program opens these diagrams yet: the command `cartouche`, the viewer, the web app, the desktop app and the VS Code extension do not know the kind. Model, reader, writer, layout and SVG are in `packages/uml/src/deployment/`; there are also [findings](#findings) and edit functions.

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

Cartouche does not keep comments: a file it saves or writes has lost the line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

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

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `elements[2].position`.
- The `id` of an element or relation is unique in the whole document.
- A `stereotype` on an artifact is an error, also an empty one.
- A `position` of an element that others lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from` and `to` name something that exists, and something of a fitting type, is not checked: such a diagram opens.
- An optional text that is empty is otherwise the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values until Cartouche 1.0, so a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Findings

A diagram that can be read may still have mistakes. They are findings: they name an element or relation by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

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

The findings on relations come first, then those on elements.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `node`, the position of an element that others lie in and a stereotype of an artifact. Positions are whole numbers. Comments, anchors and `$schema` are not kept.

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
