# Getting started

Nothing has to be built: try the editor online, or install Cartouche from its latest release.

## Try it online

The [online demo](https://gravionlabs.github.io/cartouche/app/) is the editor in your browser. There you draw a diagram, see its YAML next to it and save the file.

## Install

The [latest release](https://github.com/GravionLabs/cartouche/releases/latest) carries the [desktop app](install.md#desktop-app), the [VS Code extension](install.md#vs-code-extension) and the [command](install.md#command-line), and there is a [container image](install.md#container-image) of the web app. To install the command, with Node 22.17 or later:

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

To work on Cartouche itself, see [Contributing](../../CONTRIBUTING.md).

## Write a diagram

One `*.uml.yaml` file holds one UML diagram; an [entity-relationship diagram](er-diagrams.md) is a `*.er.yaml` file, a [C4 diagram](c4-diagrams.md) a `*.c4.yaml` file, a [mind map](mind-maps.md) a `*.mindmap.yaml` file and a [flowchart](flowcharts.md) a `*.flow.yaml` file. Save this as `shop.uml.yaml`:

```yaml
kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
  - id: line
    name: OrderLine
relations:
  - id: order-lines
    kind: composition
    from: order
    to: line
    multiplicity:
      to: 1..*
```

No class has a position: the automatic layout places them. All fields are in the [format of class diagrams](../specs/class-diagram-format.md) and of [sequence diagrams](../specs/sequence-diagram-format.md).

## Check it

```sh
cartouche lint shop.uml.yaml
```

A mistake is printed with file, line and column. The command ends with `0` without errors, `1` with errors and `2` when it was called wrongly.

## What it looks like

These pictures are drawn from the files in [docs/examples](../examples/) by the SVG renderers.

[order-domain.uml.yaml](../examples/order-domain.uml.yaml), a class diagram:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/examples/order-domain-dark.svg">
  <img src="../images/examples/order-domain-light.svg" alt="A class diagram of orders">
</picture>

[place-order.uml.yaml](../examples/place-order.uml.yaml), a sequence diagram:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/examples/place-order-dark.svg">
  <img src="../images/examples/place-order-light.svg" alt="How an order is placed">
</picture>

## Samples

The **New…** dialog of the editor lists the kinds of diagram and offers samples of the chosen one, among them common design patterns, the life of an order, the review of a change, the services of a web shop, the use cases of a library, services on a cluster, the data models of a shop, a blog and a library, the context and containers of a ticket shop, and mind maps of a product launch and a study plan. They are the files of [samples](../../samples/).

While no diagram is open, the start page offers **New…**, **Open…**, **Open Folder…** (in the desktop app), the recent files (in the desktop app) and one sample of each kind of diagram. A sample opened there is an unsaved copy.

## The editor

The editor runs [online](https://gravionlabs.github.io/cartouche/app/), in the [desktop app](install.md#desktop-app) and in your own [container](install.md#container-image).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/window-dark.png">
  <img src="../images/guide/window-light.png" alt="The window of the editor: the toolbar on top, the activity bar and the sidebar on the left, the tab and the canvas in the middle, the inspector and the rail with Inspector and Source on the right and the status bar at the bottom">
</picture>

The parts of the window:

- The **toolbar** on top: **New…**, **Open…**, **Save**, **Save as** and **Export**, and at its right end the theme and what belongs to the open diagram, such as **Walkthrough** of a sequence diagram.
- The **activity bar** at the left edge: **Diagrams**, in the desktop app **Explorer**, and at its bottom **Settings** and the button of the [command palette](#command-palette).
- The **sidebar** beside it shows the chosen view. The view **Diagrams** lists the open diagrams, each with a dot while it has unsaved changes, and in the desktop app the recent files. Choose one to show it. The button of the view shown closes the sidebar and opens it again.
- The **tabs**, one for each open diagram, above the **canvas**, which has its own toolbar below.
- The **panel** on the right shows one of two things, chosen in the **rail** at the right edge: the **Inspector**, which shows what is selected, or the **Source**, the diagram as text ([The text, saving and exporting](class-diagrams.md#the-text-saving-and-exporting)). Choose the other button to switch, or the pressed one to close the panel; the command palette and the menu of the desktop app have **Toggle Inspector** and **Toggle Source**. Text in the source that is not part of the diagram yet stays while you look at the inspector. A walkthrough switches to the inspector.
- The **status bar** at the bottom shows the zoom of the diagram, from 5 to 200 %: `−` and `+` change it, and a click on the percentage sets 100 %. The desktop app also shows its version there.

Drag the edge of the sidebar or of the panel, or focus it and use the arrow keys, Home and End, to change its width; widths, the open state and which of the two the panel shows are remembered, and the panel has one width whichever of the two it shows. In a window narrower than 800 px the sidebar starts closed and lies over the diagram, and the inspector floats over the canvas, without a rail, and **Source** at the right end of the top bar opens the source beside the canvas. A short message that needs no answer appears for a moment at the edge of the window; an error or a question stays until you answer it. The [settings](shortcuts.md#settings) open in a tab.

### Browser and desktop app

| | Web app | Desktop app |
| :-- | :-- | :-- |
| [Explorer](#explorer) of a folder | no | yes |
| Recent files | no | in the sidebar, on the start page and in the command palette |
| **Save** | overwrites the file in Chrome and Edge, downloads a copy in other browsers | writes the file |
| Menu of the system | no | has the commands of the command palette, with the recent files |
| Window | the tab of the browser | at least 720 by 480 |
| Version in the status bar | no | yes |

### Grid

The **grid** menu of the toolbar shows or hides the grid, switches **Snap to grid** and sets the size of the grid: dense, normal or wide. The [settings](shortcuts.md#settings) have the same. These are settings of your browser, not of the diagram, and are remembered.

**Snap to grid** is off at first. With it on, the element you drag lands with its top left corner on a dot of the grid when you release it, also while the grid is hidden. Elements dragged together move by the same distance, so their distances to each other stay. Hold `Alt` (`Option` on a Mac) when you release to place them freely for that one drag. Snapping applies to drags in class, entity-relationship, state, activity, component, deployment, use case and C4 diagrams and in flowcharts; sequence diagrams and mind maps have no free positions. Moving with the keyboard, aligning and the automatic layout do not snap.

### Explorer

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/explorer-dark.png">
  <img src="../images/guide/explorer-light.png" alt="The explorer with the folder shop: the folders domain and flows and the diagrams, and the chosen class diagram open beside it">
</picture>

The desktop app has a second view in the sidebar, **Explorer**: the diagrams of a folder as a tree. **Open Folder…**, in the view, on the start page, in the command palette and in the menu, chooses the folder; the app offers the last one again at the next start. The web app has no explorer, in any browser: it opens and saves single files. A click or Enter on a file opens it in a tab, or shows the tab it already has, and the diagram shown is the selected item. An open file with unsaved changes has a dot, one changed outside the editor `!`, and one deleted outside `×` with its name struck through; a deleted file stays in the tree while it is open. **Refresh**, or coming back to the window, reads the folder again and leaves the folders open or closed as they were. A very large folder is not listed completely, and the view says so.

**New Diagram…**, in the view and in the context menu of the tree, asks for the kind and the name, adds the ending of the kind, writes the empty diagram and opens it. From the context menu it goes into the folder chosen there, or beside the file; with the button it goes into the folder that was opened. **Rename…** in the context menu of a file, or `F2`, gives it another name and keeps its ending; an open tab follows with its unsaved changes and saves to the new file. **Delete…** there, or the `Delete` key, moves the file to the trash of the system after a question, which says when it has unsaved changes; Cancel is the default. An open tab stays, marked as deleted, and saving it asks where. There is no permanent delete: a file the system cannot put into the trash stays, and a message says why. The context menu opens by a right click, `Shift+F10` or the menu key. A name that is empty, starts with a dot, holds `/` or `\`, is `..` or is taken is refused, and no file is ever replaced.

### Command palette

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/command-palette-dark.png">
  <img src="../images/guide/command-palette-light.png" alt="The command palette over the editor, with the commands of the groups File and View and their keys">
</picture>

The button at the bottom of the activity bar or `Ctrl+K` (`Cmd+K` on macOS) opens the command palette. It lists every command that can be done now, with its keys, and in the desktop app the recent files. Type to narrow the list, choose with the arrow keys and run the command with `Enter`; `Escape` closes it.

### Print

**Print…** in the export menu, in the command palette and in the menu of the desktop app, or `Ctrl+P` (`Cmd+P` on macOS), prints the open diagram alone on one page; the print dialog of the system also saves it as PDF. The page shows the whole diagram in its light colors without background, as large as the paper takes it, whatever you chose for an export. A wide diagram asks for the paper across and a tall one for upright; not every browser follows that, so check the orientation in the dialog. A diagram much larger than the paper, such as a long sequence diagram, is scaled down to fit and is still one page. Without an open diagram there is nothing to print, and `Ctrl+P` does what your browser does with it. The [VS Code extension](vscode.md) does not print: export an SVG or a PNG there.

## When a file changes outside the editor

The desktop app tells you when another program, such as git, changes or deletes a file that is open. The web app does so when its window gets the focus again, in browsers that save files in place, such as Chrome and Edge. In the other browsers it does not look at a file again after opening it. It also says nothing while the browser no longer allows it to read the file; saving then says so.

A diagram without unsaved changes is reloaded at once, and a short message says so. Zoom, position and the selection stay where the elements still exist, and one undo brings the old state back.

With unsaved changes, or with text you have typed that is not part of the diagram yet, such as an invalid text in the source panel, a message appears above the diagram instead and replaces nothing until you answer it. It also appears while the file cannot be read, for example because it is only half written; the next readable change of an unchanged diagram is then reloaded.

- **Reload** takes the file as it is now. With unsaved changes the button says **Reload and lose my changes**.
- **Keep** leaves the document as it is. Saving it then asks before it overwrites the file.

A deleted file is reported too. The document stays open, counts as unsaved, and saving it asks where.

## Unsaved diagrams

Changes you have not saved are kept as a draft in the browser, or in the desktop app. At the next start these diagrams are simply open again, in their tabs and with the dot of unsaved changes, and a short message says how many there are. Closing such a tab asks first; if you do not keep the changes, the draft is deleted. A diagram you never changed, such as a sample you only looked at, leaves no draft.

A reopened diagram is shown with the zoom and at the place you left it; if nothing of it would be in view there, it is fitted. A file you open yourself is fitted.

- A reopened diagram no longer knows its file: **Save** asks for the place again.
- With Cartouche open in two windows, each keeps its own diagrams. Those of a window that was closed or has crashed are opened by the window started next.
- A draft that cannot be read is named in a message, where you can **Download** what is stored or **Delete** it.
