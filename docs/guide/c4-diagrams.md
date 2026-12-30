# C4 diagrams

The C4 editor shows a software system the way the [C4 model](https://c4model.com) does: who uses it, which systems it talks to and which applications and data stores it consists of. Each change is written into one `*.c4.yaml` file, which you can also edit by hand: see [the format of C4 diagrams](../specs/c4-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Start a diagram

Choose **New…**, then **Empty** C4 diagram or one of the samples: the context and the containers of a shop for event tickets. **Open…** opens a file, and so does dropping it on the page.

## The levels

C4 looks at a system in four levels, from far to near. Cartouche draws the first two, one diagram for each; no field says which level a diagram is.

- The **context** diagram has the system as one box, the people who use it and the other systems it talks to. It is for everyone, also for readers who do not build software.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/c4-context-dark.png">
  <img src="../images/guide/c4-context-light.png" alt="The context of a ticket shop: a visitor and an organizer use it, and it talks to a payment provider and an email service">
</picture>

- The **container** diagram opens that box: a boundary with the applications and data stores inside, and what each of them talks to. A container here is something that runs or stores data, not a Docker container.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/c4-containers-dark.png">
  <img src="../images/guide/c4-containers-light.png" alt="The containers of the ticket shop: a web app, an API, a database, a queue and a mailer inside its boundary">
</picture>

Keep the names and ids of people and other systems the same in both, so a reader finds them again.

The third level, components, and the fourth, code, are not C4 diagrams in Cartouche: take [component diagrams](component-diagrams.md) and [class diagrams](class-diagrams.md).

## C4 or a UML component diagram?

| Take | When |
| :-- | :-- |
| a **C4** diagram | you explain a whole system: its users, its neighbors and what has to run; readers need no UML |
| a UML **[component diagram](component-diagrams.md)** | you design the inside of one application: its parts, the interfaces they provide and require, and what depends on what |

## Elements and relations

| Element | What it is | Drawn as |
| :-- | :-- | :-- |
| **Person** | somebody who uses the system | a card with round corners and the figure of a person |
| **System** | a software system, yours or another | a plain card |
| **Container** | an application, a database or a queue of a system | a card with a title bar, a cylinder, a cylinder on its side |
| **Boundary** | a frame around what belongs together, such as one system | a dashed frame with its heading |

Add them with the buttons of the toolbar below the canvas, or `N` for one of the same type beside the selected element. **Rename** with a double click, with `F2` or in the inspector. Drag an element into a boundary and out of it again, or choose its **Parent** in the inspector; only a boundary holds other elements. Mark what lies outside of what you describe as **external** in the inspector: it gets a second outline. A container also has a technology and a shape there.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/c4-inspector-dark.png">
  <img src="../images/guide/c4-inspector-light.png" alt="The containers of the ticket shop, with the database selected and its technology and shape in the inspector">
</picture>

There is one kind of **relation**, an arrow from one element to another with a text that says what happens, such as "Buys tickets", and a technology that says how, such as `HTTPS`. Draw it by dragging from the dot of an element to another one, or with `C` and the arrow keys; no relation leads from or to a boundary. [Keyboard shortcuts](shortcuts.md) lists all keys.

**Add the next element** by letting go of a line on the empty canvas. A menu offers **Person**, **System** and **Container**, with the type of the element the line starts at first and chosen already. The element lies where you let go, outside all boundaries, on the grid while **Snap to grid** is on and beside an element it would cover; no other element moves. Type its name; after `Enter` the field for the text of the new relation follows. `Escape` in the name, or a click elsewhere, ends both. One undo takes back element, relation, name and text. `Escape` or a click elsewhere closes the menu and adds nothing, and on a boundary with elements inside no menu opens. In view mode and while the document is locked nothing is added.

## Drawing with the keyboard

A C4 diagram can be drawn with the keyboard alone, and each step is announced to screen readers. The buttons of the bottom toolbar, which `Tab` reaches, add a person, system, container or boundary. `F2` renames the selected element, `Shift+Enter` breaks the line, and `Delete` removes what is selected, also a relation. `Home` and `End` select the first and the last element.

- `N` adds an element of the same type as the selected one beside it (to the right, or where there is room), in the same boundary, and starts renaming it. `Enter` confirms the name; one undo removes the element again. The first element, or one of another type, is added with the buttons.
- With one relation selected, `Enter`, `F2` or a double click edits its text on the line; a relation without a text gets one. `Enter` keeps what you type, `Escape` keeps the old text, and an empty field removes it. The technology is edited in the inspector.
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` copy, cut, paste and duplicate the selected elements with what lies in them and the relations among them. The copies get new ids.
- A line dragged from the dot of a person, system or container to another one adds a relation and shows a field for its text: `Enter` or leaving the field keeps the text, `Shift+Enter` breaks the line, `Esc` leaves the relation without one. A boundary is neither start nor target. With the keyboard, `C` starts a relation from the selected element, the arrow keys choose the target, `Enter` adds it and `Esc` ends without a change.
- Such a line let go on the empty canvas opens a menu of the elements to add there, with the type of the start chosen already: the arrow keys choose **Person**, **System** or **Container**, `Enter` or a click adds it with the relation, `Esc` or a click elsewhere adds nothing. The name can be typed right away, and after `Enter` the text of the relation; `Esc` in the name ends both.
- Each end of a selected relation can be dragged to another element. `Esc` while a line or an end is dragged changes nothing.
- A person, system, container or boundary is dragged into a boundary, which is marked, and out of it again; several selected elements go together, and one undo takes it back. `Esc` while dragging changes nothing. Without the mouse, choose **Parent** in the inspector, or for several elements **Inside** and then **Move**.

## The legend

A C4 diagram explains itself. The **Legend** on the canvas, and below the diagram in the SVG and PNG pictures, shows the types and shapes that the diagram has, and the style of external elements if there is one. You do not write it.

## Arrange and check

Elements without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as a relation without a text or an element that nothing connects to; the rules are in [the format](../specs/c4-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures with the legend, a Mermaid `flowchart`, PlantUML, a Markdown page with a table of the elements and a sentence for each relation, and JSON. The Markdown page has no picture.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/c4-export-dark.png">
  <img src="../images/guide/c4-export-light.png" alt="The export menu of a C4 diagram">
</picture>

The [command line](command-line.md) does the same:

```sh
cartouche lint shop.c4.yaml
cartouche export shop.c4.yaml --to svg --out shop.svg
```

`cartouche diff` says in words what changed between two versions of a diagram, or draws it with the changes marked: see [Compare](command-line.md#compare).

```sh
cartouche diff old.c4.yaml shop.c4.yaml
cartouche diff old.c4.yaml shop.c4.yaml --to svg --out changes.svg
```

The Mermaid text is a flowchart, not the experimental C4 syntax of Mermaid. What it cannot show is listed in [the format](../specs/c4-diagram-format.md#mermaid). Cartouche reads it as a [flowchart](../specs/flowchart-format.md#reading-mermaid), not as a C4 diagram.

The PlantUML text needs no C4 library: it shows the elements as plain PlantUML boxes, actors, databases and queues with a stereotype. See [the format](../specs/c4-diagram-format.md#plantuml).

## Write it by hand

```yaml
kind: c4-diagram
version: 1
name: Newsletter
elements:
  - id: reader
    type: person
    name: Reader
  - id: newsletter
    type: boundary
    name: Newsletter
  - id: website
    type: container
    name: Website
    parent: newsletter
  - id: addresses
    type: container
    name: Addresses
    technology: PostgreSQL
    shape: database
    parent: newsletter
relations:
  - id: subscribes
    from: reader
    to: website
    text: Subscribes
    technology: HTTPS
  - id: stores
    from: website
    to: addresses
    text: Stores addresses
```

Every field is listed in [the format of C4 diagrams](../specs/c4-diagram-format.md).
