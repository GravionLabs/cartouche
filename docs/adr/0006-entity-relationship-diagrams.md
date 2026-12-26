# ADR 0006: Entity-relationship diagrams

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-22
- Issues: #211, #183, #1
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md)

## Context

Cartouche draws class and sequence diagrams. Data models are documented next to the code in the same way ([Feature #183](https://github.com/GravionLabs/cartouche/issues/183)). They are not UML, and the format is hard to change once it is published.

ADR 0001 also predates `packages/drawing`, which holds what every drawn diagram needs.

## Decision

The owner decided on 2026-12-22:

1. An entity-relationship diagram is a **logical model**: entities, attributes with an **optional data type**, and relationships. It has **no indexes and no SQL**.
2. It uses **crow's foot notation only**.
3. Its files are named **`*.er.yaml`**, because the kind is not UML.
4. It is a **package of its own**, `packages/er`.

The kind is `er-diagram`, version 1; [er-diagram-format.md](../specs/er-diagram-format.md) lists its fields.

## Amendment to ADR 0001

Two packages join the workspace, both `private`:

```
packages/
  drawing/   @gravionlabs/cartouche-drawing: what every drawn diagram needs; no framework
  er/        @gravionlabs/cartouche-er: entity-relationship diagrams; no framework
```

| From | May import |
| :-- | :-- |
| `drawing` | `format` |
| `uml` | `format`, `drawing` |
| `er` | `format`, `drawing` |

Where the table of ADR 0001 allows `uml`, it allows `er` under the same conditions: `editor` only below `src/kinds/`, and `cartouche`, `viewer`, `apps/web`, `apps/vscode` and `apps/site`. `er` and `uml` do not import each other. `drawing` is bundled into the published package as `format` is.

## Amendment to ADR 0002

Rule 1 names `*.uml.yaml` for the UML kinds. An entity-relationship diagram is named `*.er.yaml`, and its JSON copy `*.er.json`. All other rules hold for it unchanged. As for class diagrams, positions are optional (rule 7).

## Consequences

- A change of one family of diagrams does not touch the other.
- What the readers of `uml` and `er` share, the checks of values, exists twice, as do the arbitraries of their property tests. Moving the checks to `format` would end that.
- Every shell needs a second file pattern when it registers the kind.
- A physical model with indexes or SQL would need new fields and a new `version`.

## Alternatives

- **A kind inside `packages/uml`.** No second reader, but the package and the file name would claim that the diagrams are UML.
- **A physical model.** It ties the format to the types and features of databases.
- **Chen notation, or a choice of notations.** More to draw and to explain for the same information.
