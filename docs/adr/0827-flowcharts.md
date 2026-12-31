# ADR 0827: Flowcharts

- Status: Accepted
- Date: 2026-12-29
- Issues: #827, #823
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md), [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

Cartouche has no kind for flowcharts ([Feature #823](https://github.com/GravionLabs/cartouche/issues/823)), the most used diagram of Mermaid. The nearest kind, the [activity diagram](0010-activity-diagrams.md), has the rules of UML. A released format cannot be changed or removed before a new version.

## Decision

The owner confirmed on 2026-12-29:

1. Flowcharts are **a kind of their own** beside activity diagrams, `flowchart`. An activity diagram has rules (one start, guards, forks, lanes), a flowchart has shapes without rules.
2. The files are named **`*.flow.yaml`**, and the code is a **package of its own**, `packages/flowchart`: a flowchart is not UML.
3. The **shapes** of the first version are process (the default), decision, terminator, input or output, database, subprocess and circle. Reading Mermaid turns any other shape into the nearest one and says so.
4. A **line** is solid, dotted or thick, has an arrow at the end, at both ends or none, and a text.
5. **Groups** are flat with `parent`, one inside another, as in the other nested kinds, without a direction of their own. A line may start or end at a group, but not lead to something inside that group.

The kind is `flowchart`, version 1; [flowchart-format.md](../specs/flowchart-format.md) lists its fields.

Further, settled with the format:

6. Nodes and groups are one list `nodes`. A group has the `type` `group`; `node` is the default and is not written. A group has a `text` and no `shape`.
7. The shape `process` can be written by hand and is dropped on saving. A solid line and an arrow at the end have no value: they are the absence of `style` and `arrow`.
8. A group that others lie in **has no position**: the reader refuses one, and the writer leaves it out. Positions are those of **the whole diagram**, not relative to the parent.
9. What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired. That a line does not lead into its own group is a matter of validation.
10. [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies to the kind: version 1 only grows, also from Cartouche 1.0 on ([ADR 1134](1134-formats-from-1-0-on.md)).

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  flowchart/   @gravionlabs/cartouche-flowchart: flowcharts; no framework
```

| From | May import |
| :-- | :-- |
| `flowchart` | `format`, `drawing` |

Where the table allows `er`, it allows `flowchart` under the same conditions: `editor` only below `src/kinds/`, and `cartouche`, `viewer`, `apps/web`, `apps/vscode` and `apps/site`. `flowchart`, `mindmap`, `c4`, `er` and `uml` do not import each other.

## Amendment to ADR 0002

Rule 1 names `*.uml.yaml` for the UML kinds. A flowchart is named `*.flow.yaml`, and its JSON copy `*.flow.json`. All other rules hold for it unchanged. As for class diagrams, positions are optional (rule 7).

## Consequences

- Two kinds can show a flow of work, so the guide has to say when to take which.
- Moving a node into or out of a group changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist, one that is no group, and a circle.
- The JSON Schema cannot express that ids are unique, nor that a group with nodes inside has no position; only the reader checks them.
- What the readers share, the checks of values, now exists five times. Moving them to `format` would end that.

## Alternatives

- **One kind for flowcharts and activity diagrams.** It would lose either the rules of UML or the freedom of a flowchart.
- **`group` as a further shape.** One field less, but a group is no box: it has no shape and gets its place from what lies in it.
- **A list of its own for groups.** Every other nested kind has one list, and the shared layout and canvas build on it.
- **A direction per group,** as Mermaid has. Left out of the first version; it can be added as an optional field.
