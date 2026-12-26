# ADR 0010: Activity diagrams

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-23
- Issues: #323, #225, #1
- Amends: [ADR 0002](0002-uml-document-format.md)
- Amended by: [ADR 0016](0016-lanes-of-activity-diagrams.md) (Accepted): lanes

## Context

Cartouche has no kind for a flow of work with decisions and parallel paths ([Feature #225](https://github.com/GravionLabs/cartouche/issues/225)). The format is hard to change once it is published.

## Decision

The owner decided on 2026-12-23:

1. The first version has **actions, initial and final nodes, decisions and forks**. One diamond stands for splitting and merging, one bar for forking and joining.
2. A flow has an optional **guard**.
3. The first version has **no swimlanes and no object nodes**.

Further:

4. Activity diagrams are UML: the code is in `packages/uml/src/activity/`, the files are named `*.uml.yaml`, and there is no new package. The kind is `activity-diagram`, version 1; [activity-diagram-format.md](../specs/activity-diagram-format.md) lists its fields.
5. The diagram has two flat lists, `nodes` and `flows`; nothing lies in anything else.
6. A node has a `type`, `action`, `initial`, `final`, `decision` or `fork`; `action` is the default and is not written.
7. **`decision` is one type** for the diamond that splits and the one that merges. Both are drawn the same, and which one a diamond is follows from its flows. A second type could contradict them, and adding or removing a flow would make the type wrong.
8. **`fork` is one type** for the bar that forks and the one that joins, for the same reason: both are the same bar, and the flows tell which it is.
9. An `action` needs a `name`, a `decision` may have one, and on the other types a `name` is an error.
10. A flow may connect any two nodes, also back to an earlier one. Its `guard` is stored without the square brackets.
11. Mermaid has no activity diagram; its `flowchart` is the export target. What a flowchart cannot show is written as a comment, as for the other kinds.

As for classes, positions are optional (rule 7 of ADR 0002). What `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired.

## Consequences

- Turning a split into a merge changes flows only.
- A diamond that merges and splits at once, or a bar that joins and forks at once, can be written. Whether that is a mistake is for validation to say.
- The reader does not look into a `guard`; one written with brackets keeps them.
- Swimlanes, object nodes, signals and activities inside others would add fields or values of `type`, which older versions refuse.

## Alternatives

- **Types `merge` and `join` of their own.** The file says what is meant, but it can say it wrongly.
- **One list per type of node.** Changing the type of a node would move it to another list, and a path to an element would depend on its type.
- **A package of its own.** Activity diagrams are UML and share the file name and the reader's checks with the other kinds of `uml`.
