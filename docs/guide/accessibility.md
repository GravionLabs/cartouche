# Accessibility

Cartouche aims to meet WCAG 2.2 level AA in the editor, the viewer and the exports. It does not claim to: the automatic checks find problems, they cannot prove there are none, and no test with a screen reader is recorded yet.

## Without a mouse

A class diagram can be drawn with the keyboard alone: add classes with `N`, relate them with `C`, rename with `F2`, move with `Alt` and the arrow keys, and follow a relation with `Ctrl` and the arrow keys. Each of these steps is announced to screen readers. `Alt` and the arrow keys also move the selected elements of entity-relationship, state, activity, component, use case, deployment, C4 and data flow diagrams and of flowcharts. A [flowchart](flowcharts.md#drawing-with-the-keyboard) can be drawn with the keyboard alone too. All keys are in [Keyboard shortcuts](shortcuts.md).

An entity-relationship diagram has `C` and `Ctrl` with the arrow keys for its relationships, `A` to add an attribute to the selected entity and `Enter` or `F2` to edit one on its card, and an **Add entity** button in the toolbar. A C4 diagram has `C` and `Ctrl` with the arrow keys for its relations and buttons in the toolbar that add a person, system, container or boundary. A data flow diagram has `N` for the next process with its flow and `Shift+N` to choose what comes next, `C` and `Ctrl` with the arrow keys for its flows, each told with the trust boundaries it crosses, and buttons in the toolbar that add an external entity, process, data store or trust boundary.

In every kind of diagram the arrow keys select the nearest element, `Space` picks it up, the arrows move it (`Shift` for larger steps) and `Space` drops it; that reorders participants and messages of a sequence diagram. A mind map is different: the arrow keys move through its tree, `Space` picks up nothing, `Alt` with an arrow moves a topic with its branch, and `Enter` and `Tab` [add nodes](mind-maps.md#drawing-with-the-keyboard). The **+** between two rows is a button reached with `Tab`, and so are the fields and buttons for fragments and notes. A group of participants is reached with `Tab`, which selects it.

The arrow keys also reach [notes and frames](notes-and-frames.md): a frame at its name, or at its upper border without one, and `Tab` reaches frames too. In a mind map an arrow goes to them where no topic follows. `T` and `Shift+F` add them, `Enter` on a selected note opens its text on the canvas, as `F2` does, on a selected frame it goes to its name in the inspector, and `Delete` removes it. They are moved with the same keys as elements, except in sequence diagrams and mind maps. A screen reader hears a note as "Note", with the name of its element and its text, and a frame as "Frame", with its name and the names of what it holds. The text alternative of an exported picture only says how many notes and frames there are; the Markdown page lists them with their texts and elements.

## Themes and motion

The editor has light, dark and high contrast themes. **System theme** follows your settings, including a request for more contrast. Animated moves of the view are off when your system asks for reduced motion.

## VS Code

In VS Code the theme follows the color theme of VS Code, and there is no choice of its own. The background of the canvas, the text, the font and the focus ring are those of VS Code; the other colors are Cartouche's:

| VS Code theme | Cartouche uses |
| :-- | :-- |
| Light, Dark | the light, the dark theme |
| High Contrast | the high contrast theme |
| High Contrast Light | the light theme |

## Exports

An SVG has the name of the diagram as its title, a text alternative as its description and `role="img"`. Mermaid text has `accTitle` and `accDescr`. PlantUML text has the name of the diagram as its title and no text alternative. A PNG cannot carry a text alternative: give it an `alt` text where you put it, or use the SVG.

## What is checked automatically

The tests of every change run [axe-core](https://github.com/dequelabs/axe-core) on the shell, the tabs, the dialogs, the menus, the source panel, the inspector, the canvas of each kind of diagram in the editor and the walkthrough panel of a sequence diagram. In the web app they do so in all three themes; in the editor on every view in the light theme, and in the dark and the high contrast theme on the views whose elements or attributes differ by theme (before a release on every view in all three). They also check that targets are at least 24 by 24 px, and check the colors of the themes against WCAG AA. They run without a browser, so they do not judge the painted page.

## Known limitations

- No test by a person with a screen reader is recorded; the steps are in the [checklist](../specs/accessibility-checklist.md), whose results table is empty.
- There is no high contrast light theme: VS Code's High Contrast Light gets the ordinary light one.
- The colors that come from VS Code are not checked for contrast.
- Colors you pick for a class are not checked for contrast.
- The source panel is the text editor CodeMirror; its accessibility has not been tested here.

## Report a problem

[Open an issue](https://github.com/GravionLabs/cartouche/issues/new) and say what you were doing, what you use (browser, screen reader, theme) and what you expected.
