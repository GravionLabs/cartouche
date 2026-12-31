# Notes and frames

Every kind of diagram can have notes and colored frames around elements. A **note** is a small card with a text, usually with a line to an element. A **frame** is a colored border around a group of elements, with a name. They explain a diagram to its reader and have no meaning for the model. In the file they are the last list, `annotations` (see [the format](../specs/class-diagram-format.md#notes-and-frames)).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/notes-and-frames-dark.svg">
  <img src="../images/guide/notes-and-frames-light.svg" alt="A checkout and its payment providers in two frames, with a note on the interface and a free note below">
</picture>

This is the sample **Payment with notes and frames**, which **New** offers for class diagrams.

## Add

- **Add note** in the toolbar, in the context menu or with `T` adds a note with a line to the selected element. Without one selected element the note is free: it lies where the menu was opened, or in the middle of the view. Sequence diagrams and mind maps call it **Add linked note**, as a note there needs an element.
- **Add frame**, also in the menu of an element or with `Shift+F`, adds a frame around the selected elements. It needs at least one.

A click on a note, or on the border or name of a frame, selects it; a press inside a frame goes to what lies there. The arrow keys reach both, the search finds a note by its text and a frame by its name, and a problem of one is marked on it.

## Change

A double click on a note, or `Enter` or `F2` with only the note selected, opens its text where it stands, all of it selected. `Enter` breaks the line; `Ctrl`/`Cmd` + `Enter` or leaving the field keeps the text, `Esc` keeps the old one, and so does a text that was emptied. In [view mode](shortcuts.md#view-mode) no field opens.

The inspector also changes a selected note or frame; `Enter` or a double click on a frame goes to its name there.

- A note has its text over several lines, its color and the element it leads to, chosen by name; a note need not lead to one, except in sequence diagrams and mind maps. A text that was emptied comes back.
- A frame has its name, its color and the list of its elements, each with a button that takes it out, and **Add element**. The last element cannot be taken out; delete the frame instead.
- **Add to frame**, with one frame and elements outside it selected, adds these to the frame; it is also in the menu of an element.
- Several notes and frames, selected without elements, get one color at once.

## Move

- Drag a note to move it; it then stays at its place in the file.
- Drag a frame by its border or name; it takes its elements along. One around relations only stays. An element dragged out of a frame remains in it, and the frame grows.
- Notes, frames and elements that are selected together move together, also with the [keyboard](shortcuts.md#moving-with-the-keyboard).

A frame has no position or size of its own: both follow from its elements. **Lay out anew** removes the positions of the notes.

## Delete and copy

- `Delete` or **Delete** removes the selected notes and frames, alone or together with elements. The elements of a deleted frame stay.
- When an element is deleted, its note stays, without a line. A frame loses the element, and a frame without elements goes. In sequence diagrams and mind maps the note goes with its element.
- Copying, cutting and pasting take notes and frames along, see [Copy and paste](class-diagrams.md#copy-and-paste).

Each change is one step of undo. In [view mode](shortcuts.md#view-mode) notes and frames are neither added nor deleted.

## Sequence diagrams and mind maps

Class, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams and flowcharts work as described above. Sequence diagrams and mind maps are placed automatically, so:

- A note always leads to an element. There are no free notes, and a file with one is refused.
- Notes and frames cannot be moved.
- Deleting an element deletes the notes on it.
- In a sequence diagram a note or frame can name participants, groups, messages and references, but not a fragment or one of its [own notes](sequence-diagrams.md#fragments-and-notes).
- In a mind map a frame encloses the topics it names, not their branches. A note on a folded topic is not shown, and neither is a frame around folded topics only.

## Frame, package, system or board

- Take a **package**, **system**, **boundary** or **group** when the elements belong together in the model: the classes of a package, the use cases that a system offers, the containers inside a boundary. An element lies in at most one of them, the exports to other formats keep the structure where their language can, and it moves as a whole.
- Take a **frame** to point something out to a reader, such as the first phase of a plan or the part that a review is about. It changes nothing in the model, can hold relations too, can cut across packages, and an element can be in several frames.
- Take an **Elysion board** when you want to draw freely: sketches, strokes, shapes and pictures. Cartouche has none of these; its files stay small YAML that can be read, checked and compared.

## Exports

| Export | Notes and frames |
| :-- | :-- |
| SVG, PNG, print, **Copy picture** | drawn as on the canvas; with **Selection only**, those that a copy would take |
| Mermaid, PlantUML | comments (`%%`, `'`) with the text or name and the names of the elements. Exceptions: a note to a class is a real note, and so is one to a state, but not to an initial or final state in Mermaid or to a history in PlantUML |
| Markdown page | a section **Notes and frames** with a table of each |
| JSON | the list `annotations`, as in the file |

The text alternative of a picture says how many notes and frames it shows. Importing such Mermaid text again does not read the comments back; the note to a class comes back as a [note of the class](class-diagrams.md#notes-and-frames), and the one to a state is left out. [`cartouche diff`](command-line.md#compare) lists the notes and frames that were added, removed or changed.

## By hand

```yaml
kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
  - id: line
    name: OrderLine
annotations:
  - id: why-events
    type: note
    text: Events, because billing may be down.
    to: order
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - order
      - line
```

`cartouche lint` reports a note or frame that names an element which does not exist.
