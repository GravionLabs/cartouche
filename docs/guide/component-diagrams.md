# Component diagrams

The component diagram editor draws the parts of a system: its components, the interfaces between them and what depends on what. Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of component diagrams](../specs/component-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams. To show a system among its users, or the applications and data stores it consists of, take a [C4 diagram](c4-diagrams.md).

## Start a diagram

Choose **New…**, then **Empty** component diagram or one of the samples: the services of a web shop with their database, a layered application with packages, or a component with parts inside. **Open…** opens a file, and so does dropping it on the page.

## Components, packages and interfaces

- A **component** is a part of the system that can be replaced: a service, a library, a database. Add it with **Add component** in the toolbar below the canvas, or `N` for one beside the selected element.
- A **package** groups components and other packages, such as the layers of an application. Add it with **Add package**.
- An **interface** is what one component offers and another uses. It is drawn as a circle with its name below. Add it with **Add interface**.

**Rename** an element with a double click, with `F2`, or in the inspector. Drag an element onto a package or a component to put it inside, and out of it again, or choose its **Parent** in the inspector. A component may hold parts of its own; a package lies only in a package, and nothing lies in an interface. A package or component with elements inside is as large as they need; moving it moves them too. Deleting it with `Delete` deletes what is inside, with all their relations; `Ctrl+Z` brings them back. With several elements selected, the inspector colors them all at once; where their colors differ, it says **Mixed**, and one undo takes the change back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/component-packages-dark.png">
  <img src="../images/guide/component-packages-light.png" alt="The packages Presentation, Business and Data of a layered application with their components">
</picture>

## Drawing with the keyboard

It is drawn with the keyboard like a [class diagram](class-diagrams.md#drawing-with-the-keyboard), and each step is announced to screen readers.

- `N` adds a component beside the selected element (to the right, or where there is room), in the same parent, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the component again.
- `C` starts a relation from the selected element. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. Between a component and an interface a dialog asks whether the component provides or requires it: the arrow keys choose, `Enter` adds, `Esc` cancels.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- A line dragged from the dot of an element and let go on the empty canvas adds an element with a relation to it. Where several types fit, a menu opens with the type of the start chosen already: the arrow keys choose, `Enter` or a click takes it, `Esc` or a click elsewhere adds nothing. Where several relations fit, the dialog follows, and `Esc` adds nothing. The name can be typed right away.
- `F2` renames the selected element. `Home` and `End` select the first and the last element, `Tab` reaches the elements with others inside. The first component of an empty diagram, packages and interfaces are added with buttons, which `Tab` reaches. An element is put into a package or component, or out of it, with **Parent** in the inspector.

## Relations

`Alt` with an arrow key moves the selected elements, with what lies inside them, by one step of the grid.

Draw a relation by dragging from the dot of an element to another one, or with `C` and the arrow keys. There are three:

| Relation | Leads | Means | Drawn as |
| :-- | :-- | :-- | :-- |
| provides | from a component to an interface | the component implements the interface | a line to the circle |
| requires | from a component to an interface | the component uses the interface | a line that ends in a half circle around the circle |
| depends on | from a component or package to another | the one needs the other | a dashed line with an arrow |

Between a component and an interface the editor asks which of the two you mean. A relation may have a **label**, and the **Relations** legend at the top of the canvas shows which line is which.

**Add the next element** by letting go of a line on the empty canvas. A menu offers what the element it starts at may be related to, with its type first and chosen already: **Component** and **Interface** from a component. A package or an interface can only be followed by a component, so there is no menu. Packages are not offered. Where the ends allow several relations, the dialog asks which one, and **Cancel** adds nothing. The element lies where you let go, outside all packages and components with parts, on the grid while **Snap to grid** is on and beside an element it would cover; no other element moves. Type its name right away. One undo takes back element, relation and name. `Escape` or a click elsewhere closes the menu and adds nothing, and on an element with others inside no menu opens. In view mode and while the document is locked nothing is added.

The label is edited where it stands on the line: with a double click on it, or with `Enter` or `F2` while only the relation is selected; so a relation without a label gets one. `Enter` or leaving the field keeps what you type, `Shift+Enter` starts a new line, `Escape` keeps the old label, and an empty field removes it. Each change is one step to undo. In view mode and while the document is locked nothing opens.

## Interfaces of a component with parts

There are **no ports**. To say what a component with parts offers or needs, draw the interface outside of it, beside its border, and let the part that does the work provide or require it. The line crosses the border, so the reader sees which part answers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/component-parts-dark.png">
  <img src="../images/guide/component-parts-light.png" alt="An order service with four parts inside, and the interfaces they provide and require outside its border">
</picture>

## Stereotypes

A **stereotype** says what kind of component it is, such as `service`, `database` or `web app`. Type it without the «» in the inspector; the field suggests those the diagram already has. It is drawn above the name. Only components have one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/component-inspector-dark.png">
  <img src="../images/guide/component-inspector-light.png" alt="The services of a web shop, with the component Orders selected and its stereotype in the inspector">
</picture>

## Arrange and check

Elements without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as an interface that no relation leads to; the rules are in [the format](../specs/component-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, PlantUML text, a Markdown page with tables of the packages, components, interfaces and dependencies, and JSON. The [command line](command-line.md) does the same:

```sh
cartouche lint shop.uml.yaml
cartouche export shop.uml.yaml --to mermaid --out shop.mmd
```

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected elements and those inside them, the elements around them and the relations between the selected ones. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

**PlantUML** text is a `.puml` file. It leaves out positions, spacing and colors, and writes what it cannot show, such as descriptions, as a comment (`'`). See [the format](../specs/component-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

### What Mermaid cannot show

Mermaid has no component diagram, so the export is a flowchart. An interface is a circle there, `provides` a line without an arrow and `requires` one with an arrow, each labelled with its name: there is no half circle. Stereotypes are written into the boxes. A flowchart cannot show these, so each is written as a comment (`%%`):

- the description of an element
- a relation between a package or component and something inside it
- a relation that names an element that does not exist

Positions, spacing and colors are left out: see [the format](../specs/component-diagram-format.md#mermaid).

Cartouche reads a Mermaid `flowchart` as a [flowchart](../specs/flowchart-format.md#reading-mermaid), also one that it wrote for a component diagram.

## Write it by hand

```yaml
kind: component-diagram
version: 1
name: Newsletter
elements:
  - id: website
    name: Website
  - id: subscriptions
    type: interface
    name: Subscriptions
  - id: mailing
    type: package
    name: Mailing
  - id: newsletter
    name: Newsletter
    stereotype: service
    parent: mailing
  - id: addresses
    name: Addresses
    stereotype: database
    parent: mailing
relations:
  - id: website-subscribes
    kind: requires
    from: website
    to: subscriptions
  - id: newsletter-subscriptions
    kind: provides
    from: newsletter
    to: subscriptions
  - id: newsletter-addresses
    kind: depends-on
    from: newsletter
    to: addresses
```

Every field is listed in [the format of component diagrams](../specs/component-diagram-format.md).
