# Deployment diagrams

Where the parts of a system run: nodes, and the artifacts deployed onto them. Lists: `elements`, `relations` and `annotations`.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `node` (the default, leave it out) or `artifact`.
- Only a node may have a `stereotype`, written without «», such as `device` or `execution environment`.
- An element inside a node names it in `parent`; the list is flat. Nothing lies in an artifact.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`.
- `communication-path` connects two nodes, `depends-on` two artifacts.
- In `annotations`, `to` and `around` name elements or relations.

```yaml
kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
  - id: config
    type: artifact
    name: orders.yaml
    parent: cluster
  - id: database
    name: Database server
    stereotype: device
relations:
  - id: stores
    kind: communication-path
    from: cluster
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
annotations:
  - id: note-cluster
    type: note
    text: Ask the operators before a change.
    to: cluster
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/deployment-diagram-format.md>
