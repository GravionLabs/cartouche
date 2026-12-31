# ADR 0928: Data flow diagrams

- Status: Accepted
- Date: 2026-12-30
- Issues: #928, #824
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md), [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

A threat model starts from a data flow diagram: external entities, processes, data stores, the flows between them and the trust boundaries they cross. Cartouche has no kind for it ([Feature #824](https://github.com/GravionLabs/cartouche/issues/824)). The nearest one, the [C4 diagram](0017-c4-diagrams.md), has boundaries that say who owns something. A released format cannot be changed or removed before a new version.

## Decision

The owner decided on 2026-12-30:

1. Data flow diagrams are **a kind of their own**, not an addition to C4: boundaries of C4 mean ownership, not trust.
2. The files are named **`*.dfd.yaml`**, and the code is a **package of its own**, `packages/dfd`.
3. A **flow** has a text and an optional protocol. Whether it is encrypted is not part of the first version.
4. **Lint** reports mistakes of the diagram, such as a flow between two stores, and no threats.

The kind is `data-flow-diagram`, version 1; [data-flow-diagram-format.md](../specs/data-flow-diagram-format.md) lists its fields.

Further, settled with the format:

5. Elements are one flat list `elements` with a `type` (`external`, `process`, `store`, `boundary`) and `parent`. `process` is the default and is not written.
6. A boundary that others lie in **has no position**: the reader refuses one, and the writer leaves it out. Positions are those of **the whole diagram**, not relative to the parent.
7. What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired.
8. Which boundaries a flow crosses is **not a field**. It follows from where its ends lie, so the file cannot contradict itself.
9. The diagram has the optional `direction` and `spacing` of the other kinds with a layout.
10. [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies to the kind: version 1 only grows, also from Cartouche 1.0 on ([ADR 1134](1134-formats-from-1-0-on.md)).

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  dfd/   @gravionlabs/cartouche-dfd: data flow diagrams with trust boundaries; no framework
```

| From | May import |
| :-- | :-- |
| `dfd` | `format`, `drawing` |

Where the table allows `er`, it allows `dfd` under the same conditions: `editor` only below `src/kinds/`, and `cartouche`, `viewer`, `apps/web`, `apps/vscode` and `apps/site`. `dfd`, `flowchart`, `mindmap`, `c4`, `er` and `uml` do not import each other.

## Amendment to ADR 0002

Rule 1 names `*.uml.yaml` for the UML kinds. A data flow diagram is named `*.dfd.yaml`, and its JSON copy `*.dfd.json`. All other rules hold for it unchanged. As for class diagrams, positions are optional (rule 7).

## Consequences

- Two kinds draw systems with frames around them, so the guide has to say when to take which.
- Moving an element into or out of a boundary changes one line of the file, no position, and possibly which flows cross a boundary.
- Who walks the nesting has to expect a `parent` that does not exist, one that is no boundary, and a circle.
- The JSON Schema cannot express that ids are unique, nor that a boundary with elements inside has no position; only the reader checks them.
- The checks of values that C4 and data flow diagrams share are in `packages/format` (`checks.ts`). The readers of the other kinds still have their own copy and can move to it.

## Alternatives

- **A flag for trust on the boundary of C4.** One frame would mean two things, and the levels of C4 do not fit processes and stores.
- **Trust boundaries as lines across flows,** as some tools draw them. A line has no inside, so nothing could tell which flows cross it.
- **A field `encrypted` on a flow.** Left out of the first version; it can be added as an optional field, and the protocol often says it.
- **A list of its own for boundaries.** Every other nested kind has one list, and the shared layout and canvas build on it.
