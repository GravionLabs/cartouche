# ADR 0016: Lanes of activity diagrams

- Status: Accepted
- Date: 2026-12-26
- Issues: #467, #425, #1
- Amends: [ADR 0010](0010-activity-diagrams.md)

## Context

[ADR 0010](0010-activity-diagrams.md) left swimlanes out of the first version of activity diagrams (rule 3), so a diagram cannot say who performs an action, and a file with `lanes` is refused. A released format cannot be changed or removed before a new version.

## Decision

The owner decided on 2026-12-26:

1. A diagram has an optional list **`lanes`** of `id` and `name`. **The order of the list is the order of the lanes.**
2. A node names its lane in the optional field **`lane`**.
3. Lanes **run in the direction of the flow**: columns for `top-bottom` and `bottom-top`, rows for `left-right` and `right-left`.
4. A lane has **no position and no size**.
5. A node **may lie outside all lanes**; in a diagram with lanes that is a warning.
6. There are **no lanes inside lanes**.
7. Both fields **join version 1** under [ADR 0014](0014-changes-of-version-1-until-1-0.md).
8. Where given positions would mix lanes, **the stored positions stay**, and the picture moves a whole lane across the flow until the lanes follow each other in the order of the list.

As for the other references, what `lane` names is not checked while reading; a node that names no existing lane is an error among the findings. The `id` of a lane is unique in the whole document. [activity-diagram-format.md](../specs/activity-diagram-format.md) lists the fields.

## Consequences

- A file without lanes is read and written as before.
- A build of 0.1.0 refuses a file with lanes and names the field (ADR 0014, rule 3).
- Moving a node into another lane changes one line and no position.
- A picture with lanes can show a node elsewhere across the flow than its stored position says (rule 8).
- Lanes inside lanes, and a position or size of a lane, would add fields.

## Alternatives

- **A list of nodes in each lane.** A node could be named in two lanes, and moving one would change two lists.
- **A position and size per lane.** They could contradict the positions of the nodes, and every change would have to keep them in step.
- **Changing the stored positions of nodes that would mix lanes.** Opening or drawing a file would change it.
