# ADR 0017: C4 context and container diagrams

- Status: Accepted
- Date: 2026-12-26
- Issues: #486, #424, #1
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md), [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

Cartouche has no kind for the [C4 model](https://c4model.com) ([Feature #424](https://github.com/GravionLabs/cartouche/issues/424)). It is not UML. A released format cannot be changed or removed before a new version.

## Decision

The owner decided on 2026-12-26:

1. The files are named **`*.c4.yaml`**, and the code is a **package of its own**, `packages/c4`.
2. There is **one diagram per file** (ADR 0002, rule 1).
3. The levels are **context and container**. The component level is left to [UML component diagrams](0011-component-diagrams.md).
4. Elements are **one flat list `elements`** with a `type` (`person`, `system`, `container`, `boundary`) and `parent`.
5. There is **one relation**, with a `text` and an optional `technology`.

The kind is `c4-diagram`, version 1; [c4-diagram-format.md](../specs/c4-diagram-format.md) lists its fields. There is no field for the level: the elements show it.

Further:

6. `system` is the default `type` and is not written. A flag `external` marks what lies outside of what is described.
7. A container, and nothing else, has a `technology` and a `shape` (`application`, the default, `database`, `queue`).
8. A boundary that other elements lie in **has no position**: the reader refuses one, and the writer leaves it out. Positions are those of **the whole diagram**, not relative to the parent.
9. What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired.
10. [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies to the kind: version 1 only grows, also from Cartouche 1.0 on ([ADR 1134](1134-formats-from-1-0-on.md)).

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  c4/   @gravionlabs/cartouche-c4: C4 context and container diagrams; no framework
```

| From | May import |
| :-- | :-- |
| `c4` | `format`, `drawing` |

Where the table allows `er`, it allows `c4` under the same conditions: `editor` only below `src/kinds/`, and `cartouche`, `viewer`, `apps/web`, `apps/vscode` and `apps/site`. `c4`, `er` and `uml` do not import each other.

## Amendment to ADR 0002

Rule 1 names `*.uml.yaml` for the UML kinds. A C4 diagram is named `*.c4.yaml`, and its JSON copy `*.c4.json`. All other rules hold for it unchanged. As for class diagrams, positions are optional (rule 7).

## Consequences

- Moving an element into or out of a boundary changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist, one that is no boundary, and a circle.
- The JSON Schema cannot express that a boundary with elements inside has no position; only the reader checks it.
- What the readers share, the checks of values, now exists three times. Moving them to `format` would end that.
- The dynamic and deployment diagrams of C4, and the component level, would be further types or a kind of their own.

## Alternatives

- **A kind inside `packages/uml`.** The package and the file name would claim that the diagrams are UML.
- **Several diagrams of one model in a file.** Against rule 1 of ADR 0002, and every shell would have to choose one.
- **A type per combination, such as external system or database.** A flag and a shape say the same with fewer types.
- **A field for the level.** It could contradict the elements.
