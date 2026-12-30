# Activity diagrams

The activity diagram editor draws a flow of work: its actions, the decisions on the way, the paths that run in parallel and who does what, in [lanes](#lanes). Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of activity diagrams](../specs/activity-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Which diagram?

- An **activity diagram** says what is done, in which order, under which condition and what runs at the same time.
- A [state diagram](state-diagrams.md) fits better when one object waits for events: an order that stays **Paid** until the parcel is handed over.
- A [sequence diagram](sequence-diagrams.md) fits better when the point is who sends which message to whom.

- A [flowchart](flowcharts.md) fits better for a loose flow that does not need the rules of UML, such as one with a database or a box for input.

There are no object nodes, signals or activities inside others.

## Start a diagram

Choose **New…**, then **Empty** activity diagram or one of the samples: an order from receipt to delivery, a sign-in with a retry, the review of a change or the return of an order in four lanes. **Open…** opens a file, and so does dropping it on the page.

## Draw

An empty diagram offers **Add start** in its middle, and **Add action** beside it; `N` there adds the start.

- **Add an action** with **Add action** in the toolbar below the canvas, or `N` for the next one after the selected node, with the flow to it; `Shift+N` asks which node comes next. From an end `N` and `Shift+N` add the node without a flow.
- **Add the next node with +**: with one node selected a **+** stands beside it in the direction of the flow. A click, or `Tab` to it and `Enter`, opens the menu of `Shift+N`, and the chosen node is added as with that key. An end has none. It is gone while something is dragged, in view mode and in a locked document, and no export or print shows it.
- **Insert a node into a flow** with the **+** on the selected flow, or **Insert** in its context menu: an action, decision or fork. The flow then leads to the new node and keeps its guard, and a new flow leads from it on. The node gets the lane both ends are in, else none. It lies in the middle of the line, moved on where it would cover another one; while no node has a position of its own, the automatic layout places it.
- **Add a start** and an **end** with **Add start** and **Add end**: where the flow begins and where it is over.
- **Rename** an action or a decision with a double click, with `F2`, or in the inspector.
- **Draw a flow** by dragging from the dot of a node to another one, or with `C` and the arrow keys. It may lead back to an earlier node. Nothing leads into a start or out of an end. A new flow out of a decision opens the field for its [guard](#decisions-and-guards) at once: `Enter` or a click elsewhere keeps the guard, `Escape` or an empty field leaves the flow without one, and one undo takes back flow and guard. View mode and a locked document open no field.
- **Add the next node** by letting go of a flow on the empty canvas: a menu offers **Action**, **Decision**, **Fork** and **End**. The node is added there with the flow to it, on the grid while **Snap to grid** is on and beside a node it would cover; no other node moves. Type the name of an action or a decision right away. From a decision the field for the guard of the new flow follows: after `Enter` in the name, or at once for a fork or an end, which have no name. `Escape` in the name, or a click elsewhere, ends both. One undo takes back node, flow, name and guard. `Escape` or a click elsewhere closes the menu and adds nothing.
- **Move** a node by dragging it. Drag an end of a selected flow to another node to move that end. `Alt` with an arrow key moves the selected nodes by one step of the grid.
- **Delete** the selection with `Delete`; its flows go with it. `Ctrl+Z` brings them back.

In the inspector a node has a type, a name, a description and a color. An action needs a name, a decision may have one, and the other types have none.

## Drawing with the keyboard

It is drawn with the keyboard like a [class diagram](class-diagrams.md#drawing-with-the-keyboard), and each step is announced to screen readers.

- `N` adds the next action after the selected node, in the same lane, with the flow to it, and starts renaming it. `Enter` confirms the name; one undo removes the action with its flow. The new action lies ahead in the direction of the diagram, else where there is room; while no node has a position of its own, the automatic layout places it. From an end the action is added without a flow, which is announced.
- `Shift+N` opens the menu of the nodes to add after the selected one, as a flow let go on the empty canvas does, and adds the chosen one the same way. The **+** beside the selected element does the same.
- `C` starts a flow from the selected node. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. A new flow out of a decision opens the field for its guard: `Enter` keeps it, `Esc` leaves the flow without one.
- A flow dragged from the dot of a node and let go on the empty canvas opens a menu of the nodes to add there: Action is chosen already, the arrow keys choose another one, `Enter` or a click adds it with the flow, `Esc` or a click elsewhere adds nothing. The name of an action or a decision can be typed right away, and after `Enter` the guard of a flow out of a decision; `Esc` in the name ends both. `Esc` while dragging gives the flow up.
- One selected flow has a **+** on it, and **Insert** in its context menu: both open the menu of the nodes to insert there (Action, Decision or Fork; no End, since nothing follows it). The flow then leads to the new node and keeps its guard, a new one leads from it to the old target, and the name of an action or a decision can be typed right away. One `Ctrl+Z` takes it all back.
- With one flow selected, `Enter` or `F2` edits its guard on the line, without the square brackets; a flow without a guard gets one. `Enter` keeps what you type, `Escape` keeps the old guard, and an empty field removes it.
- `Home` and `End` select the first and the last element. `F2` renames an action or a decision: `Enter` confirms the name, `Shift+Enter` breaks the line. An empty diagram offers **Add start** and **Add action**, and `N` there adds the start. These, decisions, forks, further starts and ends are added with buttons, which `Tab` reaches; descriptions are edited in the inspector.

## Decisions and guards

A **decision**, the diamond, splits the flow into alternatives: add it with **Add decision**. The **guard** of each flow out of it is the condition under which that flow is taken, drawn in square brackets; type it without them. Double-click the guard of a flow, or press `Enter` or `F2` with only the flow selected, and type it where it stands, without the square brackets; a flow without a guard gets one this way. `Enter` or a click elsewhere keeps what you type, `Escape` keeps the old guard, and an empty field removes it. In the inspector, select the decision to edit the guards of all its flows, or select one flow. At most one flow out of a decision may be without a guard.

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

## Lanes

A **lane** (swimlane) says who does what: a role, a team or a system. Each node lies in at most one lane. The lanes run in the direction of the flow: they are columns from top to bottom or bottom to top, and rows from left to right or right to left. The layout moves the nodes of a lane into it, so you need no positions. The sample **Return of an order** has four lanes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/activity-lanes-dark.png">
  <img src="../images/guide/activity-lanes-light.png" alt="The return of an order in the lanes Customer, Support, Warehouse and Accounting, and the list of lanes in the inspector">
</picture>

### Edit lanes

- With nothing selected the inspector lists the lanes: type a new name to rename one, **Move up** and **Move down** change their order, **Remove** takes one away and keeps its nodes, and **Add lane** adds one as the last.
- With nodes selected the field **Lane** of the inspector puts them into a lane, or with **None** into none.
- With several nodes selected the inspector also colors them all at once; where their colors differ, it says **Mixed**, and one undo takes the change back.
- Drag a node into another lane and it belongs to that lane; the lane that takes it is marked while you drag. Dropped beside the lanes, also in the strip for nodes without one, or beyond their ends, it has no lane. Several selected nodes go together. One undo takes back place and lane; Escape while dragging changes nothing.
- A node moved with the keyboard gets the lane its middle is moved to, and a screen reader is told.
- A node added after another one (`N`, `Shift+N`) is in the same lane.
- A node added by letting go of a flow is in the lane under the pointer. It can be moved sideways within the lane, so that the other lanes stay where they are; only a lane too narrow for the node gets wider and pushes the lanes after it.

In a diagram with lanes, give every node one: **Problems** warns about a node without a lane and reports a lane that does not exist. In the text the diagram lists its `lanes`, in their order, and a node names its lane in `lane`: see [the format](../specs/activity-diagram-format.md#lane).

### Lanes in the exports

- **SVG** and **PNG** draw each lane as a band with a border and its name; nodes without a lane are in a strip after the last one. The text alternative names the lane of each node.
- **Mermaid** writes each lane as a `subgraph` with its name, which holds its nodes.
- **PlantUML** writes each lane as a `partition` with its name, which holds its nodes; PlantUML places the partitions itself.
- **Markdown** adds the column **Lane** to the table of the nodes.
- **JSON** has `lanes` and `lane` as the YAML does.

## Arrange and check

Nodes without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as an action that no path from a start reaches; the rules are in [the format](../specs/activity-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, PlantUML text, a Markdown page with a table of the nodes and one of the flows, and JSON. The [command line](command-line.md) does the same:

```sh
cartouche lint order.uml.yaml
cartouche export order.uml.yaml --to mermaid --out order.mmd
```

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected nodes, the lanes they are in and the flows between them. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

Mermaid has no activity diagram, so the export is a flowchart. It writes the description of a node, and a flow that names no node, as a comment (`%%`), and leaves out positions, spacing and colors: see [the format](../specs/activity-diagram-format.md#mermaid).

PlantUML text is a `.puml` file in PlantUML's legacy activity syntax. It leaves out positions, spacing and colors, and writes what it cannot show, such as the description of a node or a second start or end, as a comment (`'`): see [the format](../specs/activity-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

Cartouche reads a Mermaid `flowchart` as a [flowchart](../specs/flowchart-format.md#reading-mermaid), also one that it wrote for an activity diagram.

## Compare

[`cartouche diff`](command-line.md#compare) says what changed between two activity diagrams, and draws it with `--to svg` or `--to png`. Lanes, nodes and flows are matched by their id: a node that moved to another lane is one change of its `lane`, and a lane that moved among the others is a change of its `order`.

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
