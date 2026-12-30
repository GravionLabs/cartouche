# Mind maps

A mind map has a topic in the middle and branches of ideas around it. Each change is written into one `*.mindmap.yaml` file, which you can also edit by hand: see [the format of mind maps](../specs/mindmap-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit mind maps.

## Start a mind map

Choose **New…**, then **Empty** mind map or one of the samples: what has to be done for a product launch, and a plan to prepare for an exam. **Open…** opens a file, and so does dropping it on the page.

A mind map arranges itself. A node has no position of its own, only a parent and a place among its siblings, so there is no layout menu.

## From Mermaid

**Import…** → **Mermaid** takes a `*.mmd` or `*.mermaid` file with a Mermaid `mindmap`; **Open…** and dropping take it too. It becomes a new, unsaved mind map; the Mermaid file is not changed. [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

The indentation gives the tree, as in Mermaid: a node hangs below the last one before it that is indented less. A node in a shape becomes its text. What Cartouche has no place for is left out, and a notice names it once:

- shapes of nodes, also the boxes of an exported mind map
- icons (`::icon(…)`) and classes (`:::name`)
- the marks of emphasis, such as `**bold**` and `_italic_`, which Mermaid draws as Markdown in every text; the words stay
- directives and settings, but for the title, which names the mind map (without one the file does)

Comments are not kept, and no notice names them. A second root, or a tree deeper than a mind map can hold, is refused with its line and column. The details are in [the format](../specs/mindmap-format.md#reading-mermaid).

## Type a mind map

Select a node. `Enter` adds a sibling after it (on the central topic: a child) and `Tab` adds a child. The new node is ready for its text: `Enter` keeps it, `Shift+Enter` breaks the line and `Esc` removes the new node again. The arrow keys move through the tree, `F2` or a double click renames a node, and `Delete` removes it with its branch. The central topic stays. With the mouse, the buttons **Child** and **Sibling** below the selected node do what `Tab` and `Enter` do. [Keyboard shortcuts](shortcuts.md) lists all keys.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/mindmap-typing-dark.png">
  <img src="../images/guide/mindmap-typing-light.png" alt="The mind map of a product launch with a new node, Payment methods, typed next to Pricing">
</picture>

The inspector sets the text and the color of a node, or the color of several. A branch without a color of its own has that of its parent.

## Drawing with the keyboard

A mind map can be built with the keyboard alone, and each step is announced to screen readers. It arranges itself, so a node has no place of its own: moving one changes its parent or its place among its siblings.

- With one node selected, `Enter` adds a sibling after it (on the central topic: a child) and `Tab` adds a child. The new node is in renaming: `Enter` keeps what you type, `Shift+Enter` breaks the line, and `Esc` removes the new node again and selects the one you added it from.
- The arrow keys move through the tree as it lies on screen: towards the central topic selects the parent, away from it the child nearest in height, up and down the sibling above or below on the same side. From the central topic the left and right arrows select a child on that side.
- Dragging a node takes its branch with it. Dropped on a node it becomes that node's last child, dropped between two siblings it takes that place; a dashed frame or a bar marks where it would go. Dropped anywhere else or on its own branch nothing changes, `Esc` while dragging changes nothing, and the central topic is not dragged. One undo takes a move back.
- Without the mouse, `Alt` and the up or down arrow move the selected node with its branch among its siblings. `Alt` and the arrow towards the central topic move it a level out, to right after its parent; the arrow away from it moves it a level in, as the last child of the sibling above it on its side. `Space` picks up nothing in a mind map.
- `F2` renames the selected node: `Enter` confirms the name, `Esc` keeps the old name.
- `Delete` removes the selected node with its branch and selects the sibling below it, else the one above, else the parent. The central topic cannot be deleted.
- `.` folds the branches of the selected node away and shows them again, as does the button beside a node with children. A folded node shows how many nodes it hides. Folding is part of the view only: it changes no file, no undo step and no export. A search, and a selection of a hidden node, unfold what hides it.
- `Ctrl+C`, `Ctrl+X` and `Ctrl+D` take whole branches; the copies get new ids. `Ctrl+V` adds them below the selected node, or below the central topic with none selected. `Ctrl+D` puts a copy after each selected node. The central topic is neither cut nor duplicated. [Notes and frames](class-diagrams.md#copy-and-paste) go with their topics.
- `Tab` adds only while one node is selected. `Esc` ends the selection, and `Tab` then moves on out of the diagram; `Shift+Tab` always moves back.
- The buttons **Child** and **Sibling** below the selected node are for the pointer; `Enter` and `Tab` do the same.

## Drag branches

Drag a node to move it with its branch. Dropped on a node it becomes that node's last child, dropped between two siblings it takes that place; a dashed frame or a bar marks where it would go. Dropped anywhere else or on its own branch nothing changes, and so it does with `Esc` while dragging. The central topic is not dragged. Without the mouse, `Alt` and an arrow key move the selected node.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/mindmap-dragging-dark.png">
  <img src="../images/guide/mindmap-dragging-light.png" alt="A node of the product launch dragged onto another branch, which is marked">
</picture>

## Fold branches

The button beside a node with children, or `.` for the selected one, folds its branches away and shows them again. A folded node shows how many nodes it hides. Folding belongs to the view: it changes no file, no undo step and no export. A search, and a selection of a hidden node, unfold what hides it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/mindmap-folding-dark.png">
  <img src="../images/guide/mindmap-folding-light.png" alt="The mind map of a product launch with two branches folded away">
</picture>

## Export

**Export** makes SVG and PNG pictures, Mermaid `mindmap` text, PlantUML mind map text, a Markdown page with the tree as a nested list, and JSON. Folded branches are in all of them. The Markdown page has no picture. What Mermaid, PlantUML and Markdown leave out is listed in [the format](../specs/mindmap-format.md#text-exports); Cartouche reads the Mermaid text [back](#from-mermaid), the PlantUML text and the Markdown page not.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/mindmap-export-dark.png">
  <img src="../images/guide/mindmap-export-light.png" alt="The export menu of a mind map">
</picture>

The [command line](command-line.md) does the same:

```sh
cartouche lint ideas.mindmap.yaml
cartouche export ideas.mindmap.yaml --to svg --out ideas.svg
cartouche diff old.mindmap.yaml ideas.mindmap.yaml
```

[`diff`](command-line.md#compare) says which topics were added, removed or changed, which moved to another parent and which changed their order among their siblings; with `--to svg` or `--to png` it draws them.

**Problems** and `lint` report an empty text and two children of one node with the same text; the rules are in [the format](../specs/mindmap-format.md#validation). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Write it by hand

```yaml
kind: mindmap
version: 1
name: Holiday
root:
  id: holiday
  text: Holiday
  children:
    - id: travel
      text: Travel
      color: blue
      children:
        - id: train
          text: Book the train
    - id: pack
      text: Packing
```

Every field is listed in [the format of mind maps](../specs/mindmap-format.md).
