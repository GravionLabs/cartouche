# ADR 0018: Mind maps

- Status: Accepted
- Date: 2026-12-26
- Issues: #498, #426, #1
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md), [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

Cartouche has no kind for mind maps ([Feature #426](https://github.com/GravionLabs/cartouche/issues/426)). A mind map is a tree, unlike the other kinds, whose elements are flat lists joined by ids. A released format cannot be changed or removed before a new version.

## Decision

The owner accepted on 2026-12-26:

1. The files are named **`*.mindmap.yaml`**.
2. The **tree is nested in the file**: a node holds its `children`.
3. The code is a **package of its own**, `packages/mindmap`.
4. **Folding belongs to the view** and is not stored.

The kind is `mindmap`, version 1; [mindmap-format.md](../specs/mindmap-format.md) lists its fields.

Further:

5. There is one `root`. A node has an `id`, unique in the document, a `text`, an optional `color` and optional `children` in order. There are no positions and no relations.
6. The depth is limited by the one limit of all documents (ADR 0002, rule 14): 49 levels of branches below the root.
7. [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies to the kind: version 1 only grows, also from Cartouche 1.0 on ([ADR 1134](1134-formats-from-1-0-on.md)).

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  mindmap/   @gravionlabs/cartouche-mindmap: mind maps; no framework
```

| From | May import |
| :-- | :-- |
| `mindmap` | `format`, `drawing` |

Where the table allows `er`, it allows `mindmap` under the same conditions: `editor` only below `src/kinds/`, and `cartouche`, `viewer`, `apps/web`, `apps/vscode` and `apps/site`. `mindmap`, `c4`, `er` and `uml` do not import each other.

## Amendment to ADR 0002

Rule 1 names `*.uml.yaml` for the UML kinds. A mind map is named `*.mindmap.yaml`, and its JSON copy `*.mindmap.json`. It is a kind that is **not flat**: its elements lie in one another in the file, and not in lists that name each other by id. All other rules hold for it unchanged.

## Consequences

- Moving a branch moves its lines in the file and changes their indentation; a diff shows all of them.
- A tree cannot have a circle or a node without a parent, so there is nothing of this to check.
- The path of a node in the document changes when a branch before it is added or removed; its `id` stays.
- Whoever edits the model has to keep to the limit of the depth: the writer would write a deeper tree, which the reader refuses.
- The JSON Schema cannot express that ids are unique, nor the limit of the depth; only the reader checks them.
- What the readers share, the checks of values, now exists four times. Moving them to `format` would end that.

## Alternatives

- **A flat list of nodes with `parent`,** as in C4 diagrams. Easier to move a branch, but the file no longer shows the tree, and it could hold circles.
- **A higher limit of the depth for this kind.** A mind map of 49 levels is far beyond what a person draws.
- **Storing what is folded.** Opening and closing a branch would change the file.
