# Mind maps

A topic in the middle with branches that lie in one another. There are no positions and no relations across branches.

- The diagram has `name`, an optional `description`, and `root`, exactly one node.
- A node has `id` (unique in the whole file) and `text`, and may have `color` and `children`, a list of nodes in their order. Leave out an empty `children`.
- A branch without a `color` has that of its parent. Give colors only to set a branch apart.
- At most 49 levels below the root.
- `annotations` stands after `root`; `to` and `around` name nodes.

```yaml
kind: mindmap
version: 1
name: Product launch
root:
  id: launch
  text: Product launch
  children:
    - id: marketing
      text: Marketing
      color: blue
      children:
        - id: site
          text: Website
    - id: support
      text: Support
annotations:
  - id: who-writes
    type: note
    text: Who writes the texts?
    to: site
  - id: first-week
    type: frame
    name: First week
    around:
      - marketing
      - site
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/mindmap-format.md>
