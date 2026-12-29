# Flowcharts

A flowchart shows the steps of a flow as boxes of a few shapes, joined by lines, with groups around them. Each change is written into one `*.flow.yaml` file, which you can also edit by hand: see [the format of flowcharts](../specs/flowchart-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit flowcharts.

## Flowchart or activity diagram?

- A **flowchart** fits a loose flow that anyone can read: a decision, a way through a support desk, a process with a database or an input in it. It has no rules about where a flow starts, forks or ends.
- An [activity diagram](activity-diagrams.md) is the one of UML. It fits when the rules matter: paths that run at the same time between a fork and a join, guards on the ways out of a decision, and lanes that say who does what. **Problems** holds you to them.

## Start a flowchart

Choose **New…**, then **Empty** flowchart or one of the samples: the triage of a bug, and an expense claim in three groups. **Open…** opens a file, and so does dropping it on the page.

## Draw

- **Add a node** with the buttons of the toolbar below the canvas, one for each shape: process, decision, terminator, input or output, database, subprocess and circle. `N` adds the next process after the selected node, with the line to it, and `Shift+N` asks for its shape. From an end, a terminator that a line leads into and none out of, the node is added without a line. An empty flowchart offers **Add start** in its middle, a terminator with the text "Start", and **Add process** beside it; `N` there adds the start.
- **Add the next node with +**: with one node selected a **+** stands beside it in the direction of the flow. A click, or `Tab` to it and `Enter`, opens the menu of `Shift+N`, and the chosen node is added as with that key. It is gone while something is dragged, in view mode and in a locked document, and no export or print shows it.
- **Insert a node into a line** with the **+** on the selected line, or **Insert** in its context menu, in any shape. The line then leads to the new node and keeps its text and look, and a new line leads from it on. The node gets the group both ends lie in, else none. It lies in the middle of the line, moved on where it would cover another one; while no node has a position of its own, the automatic layout places it.
- **Rename** a node or a group with a double click, with `F2`, or in the inspector.
- **Draw a line** by dragging from the dot of a node or group to another one, or with `C` and the arrow keys.
- **Add the next node** by letting go of a line on the empty canvas: a menu offers the shapes, with **Process** chosen. The node is added there with the line to it, outside all groups, on the grid while **Snap to grid** is on and beside a node it would cover; no other node moves. Type its text right away. One undo takes back node, line and text. `Escape` or a click elsewhere closes the menu and adds nothing, and on a group no menu opens.
- **Label a line** with a double click on it, or with `Enter` when only it is selected. Drag an end of a selected line to move that end.
- **Move** a node by dragging it, or with `Alt` and an arrow key. A node without a position is placed by the layout; the layout menu sets the direction and the spacing, aligns and distributes the selected nodes and lays the diagram out anew.
- **Delete** the selection with `Delete`. `Ctrl+Z` brings it back.

The inspector sets the text, shape, color and group of nodes and the text, style (solid, dotted, thick) and arrow of lines, also of several at once. [Keyboard shortcuts](shortcuts.md#a-flowchart) lists the keys.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/flowchart-drawing-dark.png">
  <img src="../images/guide/flowchart-drawing-light.png" alt="The triage of a bug with the decision Reproduced? selected and its shape in the inspector">
</picture>

## Groups

Select nodes and choose **Group**, or press `Ctrl+G`; `Ctrl+Shift+G` takes a group apart and keeps what was in it. Drag a node into a group or out of it, or choose the group in the inspector. Groups can lie in one another, and a line may start or end at a group. A group is as large as what lies in it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/flowchart-groups-dark.png">
  <img src="../images/guide/flowchart-groups-light.png" alt="An expense claim in the groups Employee, Manager and Finance">
</picture>

## From Mermaid

**Open…** and dropping also take a `*.mmd` or `*.mermaid` file with a Mermaid `flowchart` or `graph`. It becomes a new, unsaved flowchart; the Mermaid file is not changed. Subgraphs become groups. What Cartouche has no place for, such as styles, classes and clicks, is left out or changed, and a notice names it once; the details are in [the format](../specs/flowchart-format.md#reading-mermaid). [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/flowchart-mermaid-dark.png">
  <img src="../images/guide/flowchart-mermaid-light.png" alt="A Mermaid flowchart of a release opened as a flowchart, with a notice of what was left out">
</picture>

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, PlantUML text, a Markdown page with tables of the nodes and lines, and JSON. The Markdown page shows the picture `<name>.svg` next to it, so export the SVG under the same name. What Mermaid, PlantUML and Markdown leave out is listed in [the format](../specs/flowchart-format.md#export). Cartouche reads the Mermaid text [back](#from-mermaid), the PlantUML text and the Markdown page not.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/flowchart-export-dark.png">
  <img src="../images/guide/flowchart-export-light.png" alt="The export menu of a flowchart">
</picture>

The [command line](command-line.md) does the same:

```sh
cartouche lint refund.flow.yaml
cartouche export refund.flow.yaml --to svg --out refund.svg
cartouche diff old.flow.yaml refund.flow.yaml
```

[`diff`](command-line.md#compare) says which nodes, groups and lines were added, removed or changed. **Problems** and `lint` report, among others, a decision with fewer than two ways out and an empty group; the rules are in [the format](../specs/flowchart-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Write it by hand

```yaml
kind: flowchart
version: 1
name: Refund
nodes:
  - id: request
    shape: terminator
    text: Refund asked for
  - id: paid
    shape: decision
    text: Paid already?
  - id: money
    text: Send the money back
  - id: cancel
    text: Cancel the order
lines:
  - id: received
    from: request
    to: paid
  - id: yes
    from: paid
    to: money
    text: yes
  - id: no
    from: paid
    to: cancel
    text: no
```

Every field is listed in [the format of flowcharts](../specs/flowchart-format.md).
