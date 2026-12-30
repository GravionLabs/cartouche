# Use case diagrams

The use case diagram editor draws who uses a system and what they do with it. Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of use case diagrams](../specs/use-case-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Start a diagram

Choose **New…**, then **Empty** use case diagram or one of the samples: a web shop with its customer and clerk, a library that works with another system, or online banking with include, extend and a generalization of actors. **Open…** opens a file, and so does dropping it on the page.

## Actors, use cases and systems

- An **actor** is who takes part from outside: a person, a role or another system. It is drawn as a stick figure with its name below. Add it with **Add actor** in the toolbar below the canvas. An actor that is no person can say so with a **stereotype**, such as `system`; type it without the «» in the inspector.
- A **use case** is one thing an actor gets done, such as placing an order. It is drawn as an ellipse. Add it with **Add use case**, or `N` for one beside the selected element.
- A **system** is the boundary around the use cases that it offers. It is drawn as a frame with its name at the top. Add it with **Add system**.

**Rename** an element with a double click, with `F2`, or in the inspector. Drag a use case onto a system to put it inside, and out of it again, or choose its **Parent** in the inspector. Only use cases lie in a system: actors stay outside, and systems do not lie in each other. A system with use cases inside is as large as they need; moving it moves them too. Deleting it with `Delete` deletes what is inside, with all their relations; `Ctrl+Z` brings them back. With several elements selected, the inspector colors them all at once; where their colors differ, it says **Mixed**, and one undo takes the change back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/use-case-actors-dark.png">
  <img src="../images/guide/use-case-actors-light.png" alt="A library with its use cases, a member, a librarian and a national catalog that is a system">
</picture>

## Relations

`Alt` with an arrow key moves the selected elements, with what lies inside them, by one step of the grid.

Draw a relation by dragging from the dot of an element to another one, or with `C` and the arrow keys. There are four, and the direction matters for the last three:

| Relation | Leads | Means | Drawn as |
| :-- | :-- | :-- | :-- |
| association | between an actor and a use case | the actor takes part in the use case | a line without an arrow |
| include | from the including use case to the included one | the first one always does the second one as a part of it | a dashed line with an arrow and «include» |
| extend | from the extending use case to the extended one | the first one adds to the second one under some condition | a dashed line with an arrow and «extend» |
| generalization | from the special actor or use case to the general one | the first one is a kind of the second one | a line with a hollow triangle at the general one |

So the arrow of `include` points at the part that is shared, such as signing in, and the arrow of `extend` points at the use case that works without the addition. Between two use cases the editor asks which relation you mean. A relation may have a **label**, such as the condition of an `extend`, and the **Relations** legend at the top of the canvas shows which line is which. No relation leads from or to a system.

**Add the next element** by letting go of a line on the empty canvas. A menu offers **Use case** and **Actor**, with the type of the element it starts at first and chosen already. Between an actor and a use case the relation is an association that leads from the actor; between two actors it is a generalization. Between two use cases the dialog asks for the kind, and **Cancel** adds nothing. The element lies where you let go, outside all systems, on the grid while **Snap to grid** is on and beside an element it would cover; no other element moves. Type its name right away. One undo takes back element, relation and name. `Escape` or a click elsewhere closes the menu and adds nothing, on a system no menu opens, and a line from a system adds nothing, which screen readers are told. In view mode and while the document is locked nothing is added.

The label is edited where it stands on the line: with a double click on it, or with `Enter` or `F2` while only the relation is selected; so a relation without a label gets one. `Enter` or leaving the field keeps what you type, `Shift+Enter` starts a new line, `Escape` keeps the old label, and an empty field removes it. Each change is one step to undo. In view mode and while the document is locked nothing opens. A double click on «include» or «extend» edits the label below it.

There are **no extension points**: an `extend` does not say at which step of the extended use case it takes place. Write the condition into its label, and the rest into the description of the use case.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/use-case-relations-dark.png">
  <img src="../images/guide/use-case-relations-light.png" alt="Online banking with include, extend and a business customer that is a special customer">
</picture>

## Drawing with the keyboard

It is drawn with the keyboard like a [class diagram](class-diagrams.md#drawing-with-the-keyboard), and each step is announced to screen readers.

- `N` adds a use case beside the selected element (to the right, or where there is room), in the same system, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the use case again.
- `C` starts a relation from the selected element. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. Between two use cases a dialog asks for the kind: the arrow keys choose, `Enter` adds, `Esc` cancels.
- A line dragged from the dot of an actor or a use case and let go on the empty canvas opens a menu with **Use case** and **Actor**, the type of the start chosen already: the arrow keys choose, `Enter` or a click takes it, `Esc` or a click elsewhere adds nothing. Between two use cases the dialog for the kind follows, and `Esc` adds nothing. The name can be typed right away.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `F2` renames the selected element. `Home` and `End` select the first and the last element, `Tab` reaches the systems. Actors and systems, and the first use case of an empty diagram, are added with buttons, which `Tab` reaches. A use case is put into a system, or out of it, with **Parent** in the inspector.

## Arrange and check

Elements without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as an actor that takes part in nothing; the rules are in [the format](../specs/use-case-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/use-case-inspector-dark.png">
  <img src="../images/guide/use-case-inspector-light.png" alt="The use cases of a web shop, with Place an order selected and its fields in the inspector">
</picture>

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, PlantUML text, a Markdown page with tables of the actors and use cases, and JSON. The [command line](command-line.md) does the same:

```sh
cartouche lint shop.uml.yaml
cartouche export shop.uml.yaml --to mermaid --out shop.mmd
```

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected elements and the use cases in a selected system, the systems around them and the relations between the selected ones. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

**PlantUML** text is a `.puml` file. It leaves out positions, spacing and colors, and writes what it cannot show, such as descriptions or a relation between a system and a use case inside it, as a comment (`'`). See [the format](../specs/use-case-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

### What Mermaid cannot show

Mermaid has no use case diagram, so the export is a flowchart. An actor is a circle there, not a stick figure, and a use case a box with round ends, not an ellipse. A generalization has an ordinary arrow with the text `is a`, and `include` and `extend` have a filled arrowhead. Mermaid places the actors by itself, so they may not stand beside the system. A flowchart cannot show these, so each is written as a comment (`%%`):

- the description of an element
- a relation between a system and a use case inside it
- a relation that names an element that does not exist

Positions, spacing and colors are left out: see [the format](../specs/use-case-diagram-format.md#mermaid).

Cartouche reads a Mermaid `flowchart` as a [flowchart](../specs/flowchart-format.md#reading-mermaid), also one that it wrote for a use case diagram.

## Write it by hand

```yaml
kind: use-case-diagram
version: 1
name: Newsletter
elements:
  - id: reader
    type: actor
    name: Reader
  - id: newsletter
    type: system
    name: Newsletter
  - id: subscribe
    name: Subscribe
    parent: newsletter
  - id: confirm
    name: Confirm the address
    parent: newsletter
relations:
  - id: reader-subscribes
    kind: association
    from: reader
    to: subscribe
  - id: subscribe-confirms
    kind: include
    from: subscribe
    to: confirm
```

Every field is listed in [the format of use case diagrams](../specs/use-case-diagram-format.md).
