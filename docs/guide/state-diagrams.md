# State diagrams

The state diagram editor draws the states of one object and the transitions between them, with states inside others. Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of state diagrams](../specs/state-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams. A file can also hold a choice (`type: choice`), drawn as a diamond: give each way out of it a guard, with `else` for the rest. A fork (`type: fork`) splits one way into several that are all taken, and a join (`type: join`) brings them together; both are drawn as a bar across the direction of the diagram. Give a fork one way in and two or more out, a join the other way round. A history (`type: history`) lies in a state and is drawn as a circle with an H: a transition into it enters the state again at the state that was left last (shallow history). Give it at most one way out, to where to go the first time. There are no orthogonal regions or deep history.

## Start a diagram

Choose **New…**, then **Empty** state diagram or one of the samples: the life of an order, a door with a lock, a media player, the dispatch of an order or a phone call. **Open…** opens a file, and so does dropping it on the page.

## From Mermaid

**Import…** → **Mermaid** takes a `*.mmd` or `*.mermaid` file with a Mermaid `stateDiagram-v2` or `stateDiagram`; **Open…** and dropping take it too. It becomes a new, unsaved state diagram; the Mermaid file is not changed. [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

States with their names (`state "…" as`, `s : …`) and descriptions, their activities (`entry / …`, `do / …`, `exit / …`), states inside others, choices, forks and joins (`<<choice>>`, `<<fork>>`, `<<join>>`), starts and ends (`[*]`), transitions with `trigger [guard] / action`, the direction of the diagram, its title and `accDescr` are read, as is the `note right of` that the export writes after a state with others inside. A notice says what was left out:

- concurrent regions: the `--` is left out, and the states of all regions lie together in their state
- all other notes
- styles: `classDef`, `class`, `style`, `linkStyle` and `:::`
- links and callbacks (`click`)
- a direction within a state
- settings: `%%{init: …}%%` directives, `hide empty description`, `scale` and everything in the frontmatter but the title

Comments are not kept, and no notice names them. The details are in [the format](../specs/state-diagram-format.md#reading-mermaid).

## Draw

An empty diagram offers **Add start** in its middle, and **Add state** beside it; `N` there adds the start.

- **Add a state** with **Add state** in the toolbar below the canvas, or `N` for the next one after the selected state, with the transition to it; `Shift+N` asks which state comes next. From an end `N` and `Shift+N` add the state without a transition. **Add start** and **Add end** add where the diagram begins and where it is over, and **Add choice**, **Add fork** and **Add join** add these. **Add history** adds a history into the selected state; where it cannot be used, its tooltip says why.
- **Add the next state with +**: with one state selected a **+** stands beside it in the direction of the flow. A click, or `Tab` to it and `Enter`, opens the menu of `Shift+N`, and the chosen state is added as with that key. An end has none. It is gone while something is dragged, in view mode and in a locked document, and no export or print shows it.
- **Insert a state into a transition** with the **+** on the selected transition, or **Insert** in its context menu: a state, choice or fork. The transition then leads to the new state and keeps its text, and a new transition leads from it on. The state gets the parent both ends lie in, else none. It lies in the middle of the line, moved on where it would cover another one; while no state has a position of its own, the automatic layout places it.
- **Rename** a state with a double click on its name, with `F2`, or in the inspector.
- **Draw a transition** by dragging from the dot of a state to another one, or with `C` and the arrow keys. It may lead back to the state it comes from. Nothing leads into a start or out of an end. The text of a way out of a choice starts with its guard: the field holds `[]`, with the cursor between. A new transition out of a state or a choice opens the field for its [`trigger [guard] / action`](#triggers-guards-and-actions) at once, one out of a start or a fork does not: `Enter` or a click elsewhere keeps the text, `Escape` or an empty field leaves the transition without one, and one undo takes back transition and text. View mode and a locked document open no field.
- **Add the next state** by letting go of a transition on the empty canvas: a menu offers **State**, **Choice**, **Fork** and **End**. The state is added there with the transition to it, outside all other states, on the grid while **Snap to grid** is on and beside a state it would cover; no other state moves. Type the name of a state right away. From a state or a choice the field for the text of the new transition follows: after `Enter` in the name, or at once for a choice, a fork or an end, which have no name. `Escape` in the name, or a click elsewhere, ends both. One undo takes back state, transition, name and text. `Escape` or a click elsewhere closes the menu and adds nothing, and on a state with others inside no menu opens. A history is added into a state with **Add history**.
- **Move** a state by dragging it. Drag an end of a selected transition to another state to move that end. `Alt` with an arrow key moves the selected states, with the states inside them, by one step of the grid.
- **Delete** the selection with `Delete`; the states inside a state and their transitions go with it. `Ctrl+Z` brings them back.

In the inspector a state has a name, a description, a color and its activities. A start, end, choice, fork, join or history also has a **Type**, which changes it into another of these where its transitions and its place allow that. A history stays in a state, one for each state. **Entry** is done on entering the state, **Do** while it lasts and **Exit** on leaving it. The card shows them as `entry / …`, `do / …` and `exit / …`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/state-inspector-dark.png">
  <img src="../images/guide/state-inspector-light.png" alt="The life of an order with the state Paid selected and its activities in the inspector">
</picture>

## Drawing with the keyboard

It is drawn with the keyboard like a [class diagram](class-diagrams.md#drawing-with-the-keyboard), and each step is announced to screen readers.

- `N` adds the next state after the selected one, in the same parent, with the transition to it, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the state with its transition. The new state lies ahead in the direction of the diagram, else where there is room; while no state has a position of its own, the automatic layout places it. From an end the state is added without a transition, which is announced.
- `Shift+N` opens the menu of the states to add after the selected one, as a transition let go on the empty canvas does, and adds the chosen one the same way. The **+** beside the selected element does the same.
- `C` starts a transition from the selected state. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. A new transition out of a state or a choice opens the field for its text: `Enter` keeps it, `Esc` leaves the transition without one.
- A transition dragged from the dot of a state and let go on the empty canvas opens a menu of the states to add there: State is chosen already, the arrow keys choose **Choice**, **Fork** or **End**, `Enter` or a click adds it with the transition, `Esc` or a click elsewhere adds nothing. The name of a state can be typed right away, and after `Enter` the text of the transition from a state or a choice; `Esc` in the name ends both. `Esc` while dragging gives the transition up.
- One selected transition has a **+** on it, and **Insert** in its context menu: both open the menu of the states to insert there (State, **Choice** or **Fork**; no **End**, since nothing follows it). The transition then leads to the new state and keeps its text, a new one leads from it to the old target, and the name can be typed right away. One `Ctrl+Z` takes it all back.
- With one transition selected, `Enter` or `F2` edits its text on the line as `trigger [guard] / action`; a transition without a text gets one. `Enter` keeps what you type, `Escape` keeps the old text, and an empty field removes it. A line that cannot be read stays in the field with what is wrong.
- `Home` and `End` select the first and the last element, `Tab` reaches the states with others inside. An empty diagram offers **Add start** and **Add state**, and `N` there adds the start. These, further starts, ends, choices, forks, joins and histories are added with buttons, which `Tab` reaches; a history goes into the selected state; activities are edited in the inspector.

## Choices, forks, joins and histories

The dispatch of an order has a choice, a fork and a join. The choice takes its way by the guards, here whether the items are in stock, and `else` is the way for the rest. The fork starts packing and invoicing side by side, and the join waits for both before the order is dispatched.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/state-order-dispatch-dark.svg">
  <img src="../images/guide/state-order-dispatch-light.svg" alt="Order dispatch: a choice on stock, a fork into packing and invoicing, and a join before dispatch">
</picture>

A history brings a state back to where it was left. In the phone call, **On hold** resumes into the call at **Talking** or **Muted**, whichever was left last; the way out of the history says where the call goes the first time, to **Talking**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/state-phone-call-dark.svg">
  <img src="../images/guide/state-phone-call-light.svg" alt="Phone call: the state In call holds a history, which resumes Talking or Muted after On hold">
</picture>

## Triggers, guards and actions

A transition says when it is taken and what happens on the way, written as `trigger [guard] / action`:

- the **trigger** is the event that causes it, such as `payment received`;
- the **guard** is the condition under which it is taken, such as `amount is complete`;
- the **action** is what is done on the way, such as `send receipt`.

Each part can be left out. Double-click the text of a transition, or press `Enter` or `F2` with only the transition selected, and type the line where it stands; a transition without a text gets one this way. `Enter` or a click elsewhere keeps what you type, `Escape` keeps the old line, and an empty field removes the text. A line that cannot be read, such as one with a `[` that is not closed, changes nothing: after `Enter` the field stays open and says what is wrong, and a click elsewhere keeps the old line.

In the inspector of a selected transition you can also type the whole line, or each part in its own field.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/state-transition-dark.png">
  <img src="../images/guide/state-transition-light.png" alt="The transition from New to Paid selected, with its trigger, guard and action in the inspector">
</picture>

## States inside others

A state can hold other states, over several levels: the media player is **On**, and while it is, it is **Stopped** or has a **Track loaded**, which is **Playing** or **Paused**. A transition from the outer state, such as `power` from **On**, counts for all states in it. Give each state with others inside its own start, which says where it is entered.

Drag a state into another one to put it inside, and out of it to take it out; or choose its **Parent** in the inspector. With several states selected, **Inside** moves them together. The inspector also colors them all at once; where their colors differ, it says **Mixed**, and one undo takes the change back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/state-nested-dark.png">
  <img src="../images/guide/state-nested-light.png" alt="A media player whose state On holds Stopped and Track loaded, which holds Playing and Paused">
</picture>

## Arrange and check

States without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as a state that no transition reaches; the rules are in [the format](../specs/state-diagram-format.md#validation). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures, a Mermaid `stateDiagram-v2`, PlantUML text, a Markdown page with a table of the states and one of the transitions, and JSON. The [command line](command-line.md) does the same:

```sh
cartouche lint order.uml.yaml
cartouche export order.uml.yaml --to mermaid --out order.mmd
```

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected states and those inside them, the states around them and the transitions between the selected ones. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

**PlantUML** text is a `.puml` file. It leaves out positions, spacing and colors, and writes what it cannot show, such as the description of the diagram or the activities of an initial or final state, as a comment (`'`). See [the format](../specs/state-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

### What Mermaid cannot show

The export writes each of these as a comment (`%%`) in the text instead of drawing it:

- a transition between states that lie in different states, also between a state and one inside it;
- a transition from an end or into a start, or one that names no state;
- the name, description and activities of a start or end;
- a start or end without a transition that is shown.

Mermaid has no history: the export writes a state named `H` instead, and says so in a comment.

It leaves out positions, spacing and colors without a comment, and line breaks within a text become spaces. Mermaid draws all starts inside one state as one, and all ends as one. The description and activities of a state with others inside become a note next to it.

## Write it by hand

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: new
    name: New
    entry: reserve stock
  - id: paid
    name: Paid
transitions:
  - id: create
    from: start
    to: new
  - id: pay
    from: new
    to: paid
    trigger: payment received
    guard: amount is complete
    action: send receipt
```

Every field is listed in [the format of state diagrams](../specs/state-diagram-format.md).
