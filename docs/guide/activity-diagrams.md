# Activity diagrams

The activity diagram editor draws a flow of work: its actions, the decisions on the way and the paths that run in parallel. Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of activity diagrams](../specs/activity-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Which diagram?

- An **activity diagram** says what is done, in which order, under which condition and what runs at the same time.
- A [state diagram](state-diagrams.md) fits better when one object waits for events: an order that stays **Paid** until the parcel is handed over.
- A [sequence diagram](sequence-diagrams.md) fits better when the point is who sends which message to whom.

A file can name [lanes (swimlanes) and the lane of each node](../specs/activity-diagram-format.md#lane). The canvas and the exported SVG and PNG draw them.

- Drag a node into another lane and it belongs to that lane; the lane that takes it is marked while you drag. Dropped beside the lanes, also in the strip for nodes without one, or beyond their ends, it has no lane. Several selected nodes go together. One undo takes back place and lane; Escape while dragging changes nothing.
- A node moved with the keyboard gets the lane its middle is moved to, and a screen reader is told.
- An action added beside a node (N) is in the same lane.
- With nothing selected the inspector lists the lanes: type a new name to rename one, **Move up** and **Move down** change their order, **Remove** takes one away and keeps its nodes, and **Add lane** adds one as the last.
- With nodes selected the field **Lane** of the inspector puts them into a lane, or with **None** into none.

There are no object nodes, signals or activities inside others.

## Start a diagram

Choose **New…**, then **Empty** activity diagram or one of the samples: an order from receipt to delivery, a sign-in with a retry or the review of a change. **Open…** opens a file, and so does dropping it on the page.

## Draw

- **Add an action** with **Add action** in the toolbar below the canvas, or `N` for one beside the selected node.
- **Add a start** and an **end** with **Add start** and **Add end**: where the flow begins and where it is over.
- **Rename** an action or a decision with a double click, with `F2`, or in the inspector.
- **Draw a flow** by dragging from the dot of a node to another one, or with `C` and the arrow keys. It may lead back to an earlier node. Nothing leads into a start or out of an end.
- **Move** a node by dragging it. Drag an end of a selected flow to another node to move that end.
- **Delete** the selection with `Delete`; its flows go with it. `Ctrl+Z` brings them back.

In the inspector a node has a type, a name, a description and a color. An action needs a name, a decision may have one, and the other types have none.

## Decisions and guards

A **decision**, the diamond, splits the flow into alternatives: add it with **Add decision**. The **guard** of each flow out of it is the condition under which that flow is taken, drawn in square brackets; type it without them. Select the decision to edit the guards of all its flows, or select one flow. At most one flow out of a decision may be without a guard.

A decision also merges alternatives that come together again. A flow that leads back, such as a retry after a wrong password, needs nothing special.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/activity-decision-dark.png">
  <img src="../images/guide/activity-decision-light.png" alt="A sign-in with the decision Valid? selected and the guards of its flows in the inspector">
</picture>

## Forks and joins

A **fork**, the bar, starts paths that run at the same time: add it with **Add fork**. A second bar **joins** them: the flow goes on when all of them have arrived. It is the same type of node; whether it forks or joins follows from its flows. Flows out of a fork have no guard.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/activity-fork-dark.png">
  <img src="../images/guide/activity-fork-light.png" alt="An order that is picked and packed while it is invoiced and paid, between a fork and a join">
</picture>

## Arrange and check

Nodes without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as an action that no path from a start reaches; the rules are in [the format](../specs/activity-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, a Markdown page with a table of the nodes and one of the flows, and JSON. The [command line](command-line.md) does the same:

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected nodes, the lanes they are in and the flows between them. They are where they are in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

```sh
cartouche lint order.uml.yaml
cartouche export order.uml.yaml --to mermaid --out order.mmd
```

Mermaid has no activity diagram, so the export is a flowchart. It writes the description of a node, and a flow that names no node, as a comment (`%%`), and leaves out positions, spacing and colors: see [the format](../specs/activity-diagram-format.md#mermaid).

Cartouche does not read Mermaid flowcharts, and `cartouche diff` does not compare activity diagrams.

## Write it by hand

```yaml
kind: activity-diagram
version: 1
name: Publish an article
nodes:
  - id: start
    type: initial
  - id: write
    name: Write
  - id: ready
    type: decision
    name: Ready?
  - id: publish
    name: Publish
  - id: end
    type: final
flows:
  - id: begin
    from: start
    to: write
  - id: written
    from: write
    to: ready
  - id: again
    from: ready
    to: write
    guard: no
  - id: accept
    from: ready
    to: publish
    guard: yes
  - id: done
    from: publish
    to: end
```

Every field is listed in [the format of activity diagrams](../specs/activity-diagram-format.md).
