# Sequence diagrams

The sequence diagram editor draws participants, the messages between them, references to other interactions, fragments and notes. The file holds no coordinates: the order of participants and messages is the layout. See [the format of sequence diagrams](../specs/sequence-diagram-format.md).

This picture is drawn from [place-order.uml.yaml](../examples/place-order.uml.yaml) by the SVG renderer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/examples/place-order-dark.svg">
  <img src="../images/examples/place-order-light.svg" alt="How an order is placed">
</picture>

## Start a diagram

Choose **New…**, then **Empty** sequence diagram or one of the samples.

## From Mermaid

**Import…** → **Mermaid** takes a `*.mmd` or `*.mermaid` file with a Mermaid `sequenceDiagram`; **Open…** and dropping take it too. It becomes a new, unsaved sequence diagram; the Mermaid file is not changed. [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

Participants and actors with their aliases and kinds, all message arrows, `create` and `destroy`, activations (`activate` and `+`, `-`), notes over one or more participants, a `box` around participants with its name and color, and `alt`, `opt`, `loop`, `par`, `break` and `critical` with their branches are read. A participant that is only used in a message is added where it is used first. Blocks can be nested as deep as [the file](../specs/sequence-diagram-format.md) allows. A notice says what was left out or read differently:

- `rect`, links and details
- a `box` without participants, and a color of a box that is not a name, `rgb` or `rgba`; a `box` without a name is called `Group`
- a start, step or stop of `autonumber`: a diagram that uses it numbers all its messages from 1
- settings: `%%{init: …}%%` directives and everything in the frontmatter but the title
- a note left or right of a participant is read as a note on it
- collections and queues are read as participants
- arrows without a head, with a cross, with two ends or with half a head are drawn with one whole head; central connections are left out
- activations and their ends that the format cannot say: in Cartouche a message activates its receiver, and the activation ends after the next reply of that participant, at its destruction or at the end
- a `create` or `destroy` without a message to its participant

## From PlantUML

**Import…** → **PlantUML** takes a `*.puml` or `*.plantuml` file with a PlantUML sequence diagram; **Open…** and dropping take it too. It becomes a new, unsaved sequence diagram; the PlantUML file is not changed. [The command line](command-line.md#plantuml) converts such files.

The text stands between `@startuml` and `@enduml`, one diagram in a file. These are read:

- `participant`, `actor`, `boundary`, `control`, `entity`, `database`, `queue` and `collections`, with a quoted name and an `as` alias in either order, and with `order`, a stereotype and a color. A participant that is only used in a message is added where it is used first
- messages `->`, `->>`, `-->` and `-->>` and their mirrored forms, with a text; `\n` is a new line. A solid line with a filled head is synchronous, with an open one asynchronous; a dotted line is a reply. Also arrows with a color or style (`-[#red]>`), half or doubled heads, `x`, `o` and two ends
- `++`, `--`, `**` and `!!` after a message, also `--++` and `++--`, with a color: they activate the receiver, end an activation of the sender, create the receiver and destroy it
- `return` with a text: the reply to the message that started the last open activation
- `autoactivate on` and `off`
- `create` and `destroy`: a message after `create`, or before `destroy`, of its receiver has that kind
- `activate` and `deactivate`
- `alt`, `opt`, `loop`, `par`, `break` and `critical` with `else`, inside one another, as deep as [the file](../specs/sequence-diagram-format.md) allows, closed by `end`, also with the word of a block after it
- `group`: as the block its first word names, as in `group loop 3 times`, else as `opt` with its label
- `note over`, `note left` and `note right`, with or without `of` a participant, also `hnote` and `rnote`; with the text after `:` or on the lines up to `end note`
- `ref over`, with the text after `:` or on the lines up to `end ref`
- `box … end box` around participants, with a name and a color (`#rrggbb`, `#rgb` or a CSS name)
- `autonumber`, `title` and comments (`'` and `/' … '/`)

A notice says what was left out or read differently, once for each:

- `queue` and `collections` are read as participants; colors and stereotypes of participants are left out
- `group` is read as a block
- colors and other styles of arrows, activations and notes, circles (`o`) and the shapes of `hnote` and `rnote`
- an arrow with a cross, with two ends or with half a head is drawn with one whole head
- messages from or to outside the diagram (`[->`, `->]`, `?->`)
- dividers (`==`), delays (`...`), space (`|||`), `newpage`, `mainframe`, anchors and the durations between them, `hide footbox` and links
- a note left or right becomes a note on a participant: the one it names, else the outermost one on that side of the message or reference before it
- a start, step or stop of `autonumber`: a diagram that uses it numbers all its messages from 1
- a `box` without participants, and a color of a box that is not read; a `box` without a name is called `Group`
- activations and their ends that the format cannot say: in Cartouche a message activates its receiver, and the activation ends after the next reply of that participant, at its destruction or at the end
- a `--` where no activation is open
- a `create` or `destroy` without a message to its participant

Anything else is not read: the file is refused, with the line and column. That includes a `return` without an open activation, parallel messages (`&`), colors of blocks, `note across`, `skinparam`, any `hide` but `hide footbox`, `!include` and the rest of the preprocessor.

PlantUML has no word for the kind of a diagram; [its statements tell it](class-diagrams.md#from-plantuml).

## Participants

The name and description of the diagram are in the card at the top left of the canvas. The inspector on the right shows what is selected: [beside the diagram or over it](class-diagrams.md), as the window allows.

**Add participant** in the toolbar below the canvas adds one. Rename it with a double click on its name or with `F2`, choose its kind (actor, participant, boundary, control, entity or database) in the inspector, and drag it to another place from left to right.

## Groups

Participants that stand beside each other can be grouped under a name, such as the parts of one system. The group is drawn as a named box behind them, also in exports. Groups are made in the editor, written in the file, or come with a `box` of a Mermaid or PlantUML file.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/sequence-groups-dark.png">
  <img src="../images/guide/sequence-groups-light.png" alt="A sequence diagram with a group of two participants, selected, and its name and color in the inspector">
</picture>

- Select participants that stand beside each other and press `Ctrl+G`, **Group participants** in the bar at the top of the canvas or **Group** in the toolbar or the context menu. The field for the name of the new group opens. When they cannot be grouped, the bar says why.
- Select a group by its name, or with `Tab`. Rename it with a double click on the name or with `F2`, and choose its name and color in the inspector.
- **Take group apart**, `Ctrl+Shift+G` or `Delete` removes the group; its participants stay.

Each of these is one step of undo and is announced to screen readers. In the file a group looks like this:

```yaml
kind: sequence-diagram
version: 1
name: Order
participants:
  - id: customer
    kind: actor
    name: Customer
  - id: shop
    kind: participant
    name: Shop
  - id: orders
    kind: participant
    name: Orders
groups:
  - id: system
    name: Our system
    color: teal
    participants:
      - shop
      - orders
messages:
  - id: place
    from: customer
    to: shop
    text: place an order
    kind: sync
  - id: save
    from: shop
    to: orders
    text: save the order
    kind: sync
```

When you drag a participant, its new place says in which group it is: between two participants of a group it joins that group, and away from its own group, also beyond the border of the box, it leaves it. While you drag, the group it would be in has a dashed outline. Drag the participants of a group together to move the group. A group goes away with its last participant, and a copied participant brings its group along.

## Messages

- Drag from a lifeline to another lifeline, or to itself; the message is made at the height where you let go.
- Or press a **+** between two rows to add a message at that place.

Choose sender and receiver, type the text and press `Enter`. `Esc` adds nothing.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/sequence-message-dark.png">
  <img src="../images/guide/sequence-message-light.png" alt="A new message being added between two rows, with fields for sender, receiver and text">
</picture>

In the inspector a message has a kind (synchronous, asynchronous, reply, create or destroy) and **Activates the receiver**. Drag a message up or down to change the order.

A double click on the text of a message, on the condition of a fragment or on the name of a participant edits it in place, as `F2` does for the selection, with the text selected. `Enter` keeps what you type and `Escape` keeps the old text; a participant keeps its name when the field is left empty. During a walkthrough and in a locked document a double click does nothing.

## Numbers

With nothing selected, the inspector shows the diagram: **Number the messages** gives each message a number at the start of its text, from 1 in their order, also inside fragments. A reference has none. The numbers follow the order when you change it, and are also in exports and the walkthrough. In the file it is `numbered: true`.

## References

A long sequence can be split: a reference (`ref`) stands for another interaction. Select the participants it is over (`Ctrl` or `Cmd` with a click for more than one) and press **Add reference** in the toolbar; it is added at the end. Drag it up or down to its place, also into a fragment, and copy and delete it as a message.

In the inspector it has a text, the participants it is over (at least one) and a file: a relative path to the diagram it refers to. It is drawn across all lifelines from the first to the last of its participants. Mermaid has no `ref`, so the Mermaid export writes a note over them. A walkthrough stops at it as one step.

**Open diagram**, below the file in the inspector, opens the named diagram in a tab, or shows its tab when it is open already. The path starts at the folder of the diagram that holds the reference. Only a diagram inside the opened folder is opened or, when the diagram is in no opened folder, one beside it or in a folder below it. When the file cannot be opened, a message below the entry names the path and says why.

The entry is there only for a relative path in a diagram that is saved as a file, and only where Cartouche can reach the files beside it. The desktop app and the VS Code extension offer it ([what it opens in VS Code](vscode.md#follow-a-reference)). The web app cannot reach them; the path is only text there.

## Fragments and notes

Select messages that follow each other, then pick **alt**, **opt**, **loop**, **par**, **break** or **critical** after **Put into**. Select a fragment to change its operator or condition, to add further branches, or to **Dissolve fragment**, which keeps its messages. The first branch of a **critical** fragment is what has to happen; its further branches are its options.

To add a note, select one participant or message, type the text and press **Add note**. To put it over several participants, select the note and check them under **Over** in the inspector (at least one stays). It is then drawn across all lifelines from the first to the last of them. Deleting a participant takes a note with it only when that was its last one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/sequence-fragment-dark.png">
  <img src="../images/guide/sequence-fragment-light.png" alt="A sequence diagram with loop, alt and opt fragments">
</picture>

These notes are part of the sequence: they are in the list `notes`, stand on or over participants at their place between the messages, and Mermaid and PlantUML have them as notes. The **linked notes** of [notes and frames](notes-and-frames.md), added with **Add linked note** or `T`, are another thing: they explain a participant, group, message or reference with a line to it, and are comments in Mermaid and PlantUML.

## Copy and paste

`Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` (on macOS with Cmd) copy, cut, paste and duplicate the selected messages and fragments, within a diagram and into another one. Notes on a copied message come along, as do the [notes and frames](class-diagrams.md#copy-and-paste) of the list `annotations` that go with what is copied; those of a participant that the other diagram has already are not added again. They are pasted behind the selected message or fragment, else at the end, and `Ctrl+D` puts the copies behind the originals. What was added is selected, and one undo takes it away.

In another diagram a participant of a copied message is the one with the same id, else with the same name; a missing one is added at the right. Copied alone, a participant is pasted as a copy without messages. A cut fragment goes with all it holds, and a cut participant with its messages; `Delete` on a fragment only takes its frame away. The clipboard holds a sequence diagram in YAML. During a walkthrough nothing is cut or pasted.

## Check, save and export

**Problems**, **Source**, **Save** and **Export** work as for [class diagrams](class-diagrams.md#check). A sequence diagram has no layout menu.

[**Print…**](editor.md#print) puts the whole diagram on one page, also one much longer than a page: it is then scaled down, and its texts with it. To print a long sequence readably, split it with [references](#references).

**PlantUML** text is a `.puml` file. What it cannot show, such as the description of the diagram or the file of a reference, is written as a comment (`'`). See [the format](../specs/sequence-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

**Selection only** in the export menu draws the selected messages and fragments, with the notes on their messages, the participants that take part and the groups around these; a selected participant is drawn too. The [notes and frames](notes-and-frames.md) that a copy would take come with them.

## Write it by hand

A call, its answer and a condition:

```yaml
kind: sequence-diagram
version: 1
name: Sign in
participants:
  - id: user
    name: User
    kind: actor
  - id: auth
    name: Auth
    kind: control
messages:
  - id: sign-in
    from: user
    to: auth
    text: sign in
    kind: sync
    activate: true
  - fragment: alt
    label: password is right
    messages:
      - id: welcome
        from: auth
        to: user
        text: welcome
        kind: reply
    else:
      - label: password is wrong
        messages:
          - id: refused
            from: auth
            to: user
            text: try again
            kind: reply
```

Every field is listed in [the format of sequence diagrams](../specs/sequence-diagram-format.md).
