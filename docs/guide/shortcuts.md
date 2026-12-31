# Keyboard shortcuts

Press `?` in the editor, or use the button with the keyboard in the bottom toolbar, to see this list. On macOS, Cmd replaces Ctrl and Option replaces Alt.

The keys used most:

- `Ctrl+O` opens a diagram, `Ctrl+S` saves it.
- `Ctrl+Z` undoes, `Ctrl+Shift+Z` or `Ctrl+Y` redoes.
- `N` adds the next element (mind maps take `Enter` and `Tab`; sequence diagrams have no such key).
- `C` draws a relation or line from the selected element (not in mind maps and sequence diagrams).
- `T` adds a note to the selected element, `Shift+F` a frame around the selected ones.
- `Enter`, `F2` or a double click on a selected note opens its text on the canvas; there `Mod+Enter` keeps it and `Esc` gives it up. `Enter` or a double click on a frame goes to its name in the inspector.
- `F2` renames the selection, `Delete` removes it.
- `Ctrl+F` finds an element, `0` fits the diagram to the screen, `+` and `-` zoom.
- `Ctrl+K` opens the command palette, `?` the list of all keys.

How a kind of diagram is drawn with the keyboard stands on its page: [class](class-diagrams.md#drawing-with-the-keyboard), [entity-relationship](er-diagrams.md#drawing-with-the-keyboard), [state](state-diagrams.md#drawing-with-the-keyboard), [activity](activity-diagrams.md#drawing-with-the-keyboard), [component](component-diagrams.md#drawing-with-the-keyboard), [deployment](deployment-diagrams.md#drawing-with-the-keyboard), [C4](c4-diagrams.md#drawing-with-the-keyboard), [use case](use-case-diagrams.md#drawing-with-the-keyboard) and [data flow](data-flow-diagrams.md#drawing-with-the-keyboard) diagrams, [mind maps](mind-maps.md#drawing-with-the-keyboard) and [flowcharts](flowcharts.md#drawing-with-the-keyboard).

The column Diagram says where a shortcut works: in every kind of diagram, in those that can have [notes and frames](notes-and-frames.md), or only in class, entity-relationship, sequence, state, activity, component, deployment, use case, C4 or data flow diagrams, in mind maps or in flowcharts. The dialog lists those of the open diagram.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/shortcuts-dark.png">
  <img src="../images/guide/shortcuts-light.png" alt="The dialog with the keyboard shortcuts of a class diagram">
</picture>

In the explorer of the desktop app `F2` renames the file of the tree that has the focus, `Delete` moves it to the trash after a question, and `Shift+F10` or the menu key open its context menu. The web app has no explorer.

A field you type in keeps its own keys: only Open, Save, Save as, Print and the command palette work there too. No shortcut acts while a dialog is open.

`Ctrl+K` opens the [command palette](editor.md#command-palette).

## Moving with the keyboard

In every kind of diagram but a mind map `Space` picks up the selected element, the arrow keys move it (`Shift` for larger steps) and `Space` drops it. In class diagrams `Alt` and an arrow key move the selected class by one step of the grid; in entity-relationship, state, activity, component, deployment, use case, C4 and data flow diagrams and in flowcharts they move all selected elements, with what lies inside them. Both ways also move selected [notes and frames](notes-and-frames.md), a frame with its elements, and in class diagrams `Alt` then moves all that is selected; in sequence diagrams and mind maps notes and frames stay. Each key press is its own step of undo. While you type a new message, `Enter` adds it and `Esc` ends without one.

## View mode

`V` or the eye in the bottom toolbar hides the controls that add something, to read a diagram or take a screenshot: the "+" between messages, the dots lines are drawn from, the handles on the bends of a relation or relationship, and the bars that appear for a selection. [Notes and frames](notes-and-frames.md) are neither added nor deleted, nor is a selection that has one. Nothing else changes: you can still select, move, use the inspector and the keyboard; only the inspector of a data flow diagram shows its values without changing them. It holds for all open diagrams until you switch it off or close the editor, which always opens in edit mode. Exports never contain these controls. A [read-only document in VS Code](vscode.md#edit-beside-the-text) is always in view mode and cannot be changed at all.

## Walking through a sequence diagram

The button **Walkthrough** in the top bar (in VS Code above the diagram) goes through a sequence diagram message by message, for a review or a presentation. The current message and its participants are highlighted, earlier messages stay visible and later ones are faded. Fragments are entered in order and a `loop` runs once; at an `alt` you choose the branch. After the first branch of a `critical` with options, you choose one of the options or **No option**. Nothing can be edited meanwhile; the button, `Esc` or **End walkthrough** ends it. Each step is announced to screen readers.

## Zooming to the selection

`Z` or its button in the bottom toolbar shows all selected elements in the part of the view that no panel covers, at most at 100 %. Without a selection the button is disabled.

## Settings

`Ctrl+,`, the gear of the activity bar, above the button of the command palette, or the command palette of the web and desktop apps opens the settings in a tab beside those of the diagrams, with the theme and the grid. A choice applies at once and is remembered. The tab is changed and closed like that of a diagram, and while it is shown no key of a diagram acts. The [VS Code extension](vscode.md) has no settings tab.

## Context menu

A right click on an element or on the empty canvas opens a menu; so do `Shift+F10` and the menu key, for the selection, or for the canvas without one. An element is selected by the right click, unless it is selected already. Its menu has **Rename**, the commands for a selection, such as **Add note**, **Add frame** and **Add to frame**, **Cut**, **Copy**, **Duplicate**, **Delete**, **Zoom to selection** and **Copy picture**. That of the canvas has the commands that add, **Paste**, **Select all**, **Fit** and **Copy picture**. An element added there lies where the menu was opened, with its middle under the pointer: on the grid while snapping is on, and moved on where it would cover another one; no other element moves. It goes into the lane, package or group there, if that may hold it, and its name can be typed right away; one `Ctrl+Z` takes it all back. A free note lies there too, but may cover an element; it is moved on only from another note. The menu of a group, such as a package, has the commands that add, too, and what they add goes inside. Opened with the keyboard, the menu of the canvas adds in the middle of the view. The buttons of the toolbar leave the place to the layout, but for a free note, which goes into the middle of the view, as the menu does in sequence diagrams. **Paste** is there only where the browser lets the clipboard be read without asking, such as after you have allowed it; elsewhere use `Mod+V`. Entries that cannot act are greyed out, and view mode and a locked document offer no change. The arrow keys move through the menu, `Escape` closes it. Text fields and the source panel keep the menu of the system.

## Finding an element

`Ctrl+F` or the magnifier in the bottom toolbar opens a search field over the diagram. It finds, regardless of case, classes by their name, stereotype, notes and values, their attributes by name and type and their methods by name, parameters and return type, packages by their name and description and relations by their label; in an entity-relationship diagram entities by their name and description and the names and types of their attributes and relationships by their label; in a sequence diagram participants, messages, fragments and notes by their text; in a state diagram states by their name, description and activities, starts, ends, choices, forks, joins and histories also by what they are called, and transitions by their label; in an activity diagram nodes by their name, description and the name of their lane and flows by their guard; in a component diagram elements by their name, stereotype and description and relations by their label; in a deployment diagram nodes and artifacts by their name, stereotype and description and relations by their label; in a use case diagram actors, use cases and systems by their name, stereotype and description and relations by their label; in a C4 diagram elements by their name, technology and description and relations by their text and technology; in a data flow diagram elements by their name and description and flows by their text and protocol; in a mind map nodes by their text, also those in folded branches, which the search unfolds; in a flowchart nodes, groups and lines by their text. In every kind that has them it also finds notes by their text and frames by their name. It says how many elements were found. `Enter` goes to the next one and `Shift+Enter` to the previous one: it is selected, and the view moves only if it is not visible. A view zoomed out further than 75 % is zoomed in to 75 %; a larger zoom stays, and of an element too large for the view the top left corner is shown. `Esc` closes the field and keeps the selection. In the source panel `Ctrl+F` stays the search of the text.

## File

| Keys | Does | Where | Diagram |
| :-- | :-- | :-- | :-- |
| `Ctrl+O` | Open a diagram | Everywhere | All |
| `Ctrl+S` | Save | Everywhere | All |
| `Ctrl+Shift+S` | Save as | Everywhere | All |
| `Ctrl+P` | Print the diagram | Everywhere | All |

## Documents

| Keys | Does | Where | Diagram |
| :-- | :-- | :-- | :-- |
| `Alt+1` to `Alt+8` | Show the tab with that number | Outside fields | All |
| `Alt+9` | Show the last tab | Outside fields | All |
| `Alt+PageUp` | Show the previous tab | Outside fields | All |
| `Alt+PageDown` | Show the next tab | Outside fields | All |
| `Alt+W` | Close the tab | Outside fields | All |

## Edit

| Keys | Does | Where | Diagram |
| :-- | :-- | :-- | :-- |
| `Ctrl+Z` | Undo | Outside fields | All |
| `Ctrl+Shift+Z`, `Ctrl+Y` | Redo | Outside fields | All |
| `Delete`, `Backspace` | Delete the selection | Outside fields | All |
| `F2` | Rename the selection | Outside fields | All |
| `Shift+F10`, `ContextMenu` | Open the context menu | Outside fields | All |
| `↑`, `↓`, `←`, `→` | Select the nearest element | Outside fields | All |
| `Ctrl+A` | Select everything | Outside fields | All |
| `Esc` | Clear the selection | Outside fields | All |
| `T` | Add a note, linked to the selected element | Outside fields | With notes and frames |
| `Shift+F` | Add a frame around the selected elements | Outside fields | With notes and frames |
| `N` | Add a class beside the selected one | Outside fields | Class |
| `A` | Add an attribute to the selected class | Outside fields | Class |
| `M` | Add a method to the selected class | Outside fields | Class |
| `Enter` | Edit the label of the selected relation | Outside fields | Class |
| `Enter` | Add a bend, on a middle handle of the selected relation | Outside fields | Class |
| `↑`, `↓`, `←`, `→` | Move the bend with the focus by one grid step | Outside fields | Class |
| `Delete`, `Backspace` | Remove the bend with the focus | Outside fields | Class |
| `C` | Draw a relation from the selected class | Outside fields | Class |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relation | Outside fields | Class |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected class by one grid step | Outside fields | Class |
| `Ctrl+C` | Copy the selected classes and packages | Outside fields | Class |
| `Ctrl+X` | Cut the selected classes and packages | Outside fields | Class |
| `Ctrl+V` | Paste classes and packages | Outside fields | Class |
| `Ctrl+D` | Duplicate the selected classes and packages | Outside fields | Class |
| `N` | Add an entity beside the selected one | Outside fields | Entity-relationship |
| `A` | Add an attribute to the selected entity | Outside fields | Entity-relationship |
| `Enter` | Edit the label of the selected relationship | Outside fields | Entity-relationship |
| `Enter` | Add a bend, on a middle handle of the selected relationship | Outside fields | Entity-relationship |
| `↑`, `↓`, `←`, `→` | Move the bend with the focus by one grid step | Outside fields | Entity-relationship |
| `Delete`, `Backspace` | Remove the bend with the focus | Outside fields | Entity-relationship |
| `C` | Draw a relationship from the selected entity | Outside fields | Entity-relationship |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relationship | Outside fields | Entity-relationship |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected entities by one grid step | Outside fields | Entity-relationship |
| `Ctrl+C` | Copy the selected entities | Outside fields | Entity-relationship |
| `Ctrl+X` | Cut the selected entities | Outside fields | Entity-relationship |
| `Ctrl+V` | Paste entities | Outside fields | Entity-relationship |
| `Ctrl+D` | Duplicate the selected entities | Outside fields | Entity-relationship |
| `Ctrl+C` | Copy the selected messages, fragments and participants | Outside fields | Sequence |
| `Ctrl+X` | Cut the selected messages, fragments and participants | Outside fields | Sequence |
| `Ctrl+V` | Paste messages, fragments and participants | Outside fields | Sequence |
| `Ctrl+D` | Duplicate the selected messages, fragments and participants | Outside fields | Sequence |
| `Ctrl+G` | Group the selected participants | Outside fields | Sequence |
| `Ctrl+Shift+G` | Take the selected groups apart | Outside fields | Sequence |
| `N` | Add the next state with its transition | Outside fields | State |
| `Shift+N` | Choose the next state and add it with its transition | Outside fields | State |
| `Enter` | Edit the text of the selected transition | Outside fields | State |
| `C` | Draw a transition from the selected state | Outside fields | State |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a transition | Outside fields | State |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected states by one grid step | Outside fields | State |
| `Ctrl+C` | Copy the selected states | Outside fields | State |
| `Ctrl+X` | Cut the selected states | Outside fields | State |
| `Ctrl+V` | Paste states | Outside fields | State |
| `Ctrl+D` | Duplicate the selected states | Outside fields | State |
| `N` | Add the next action with its flow | Outside fields | Activity |
| `Shift+N` | Choose the next node and add it with its flow | Outside fields | Activity |
| `Enter` | Edit the guard of the selected flow | Outside fields | Activity |
| `C` | Draw a flow from the selected node | Outside fields | Activity |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a flow | Outside fields | Activity |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected nodes by one grid step | Outside fields | Activity |
| `Ctrl+C` | Copy the selected nodes | Outside fields | Activity |
| `Ctrl+X` | Cut the selected nodes | Outside fields | Activity |
| `Ctrl+V` | Paste nodes | Outside fields | Activity |
| `Ctrl+D` | Duplicate the selected nodes | Outside fields | Activity |
| `N` | Add a component beside the selected element | Outside fields | Component |
| `Enter` | Edit the label of the selected relation | Outside fields | Component |
| `C` | Draw a relation from the selected element | Outside fields | Component |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relation | Outside fields | Component |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected elements by one grid step | Outside fields | Component |
| `Ctrl+C` | Copy the selected elements | Outside fields | Component |
| `Ctrl+X` | Cut the selected elements | Outside fields | Component |
| `Ctrl+V` | Paste elements | Outside fields | Component |
| `Ctrl+D` | Duplicate the selected elements | Outside fields | Component |
| `N` | Add an element of the same type beside the selected one | Outside fields | Deployment |
| `Enter` | Edit the label of the selected relation | Outside fields | Deployment |
| `C` | Draw a relation from the selected element | Outside fields | Deployment |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relation | Outside fields | Deployment |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected elements by one grid step | Outside fields | Deployment |
| `Ctrl+C` | Copy the selected elements | Outside fields | Deployment |
| `Ctrl+X` | Cut the selected elements | Outside fields | Deployment |
| `Ctrl+V` | Paste elements | Outside fields | Deployment |
| `Ctrl+D` | Duplicate the selected elements | Outside fields | Deployment |
| `N` | Add a use case beside the selected element | Outside fields | Use case |
| `Enter` | Edit the label of the selected relation | Outside fields | Use case |
| `C` | Draw a relation from the selected element | Outside fields | Use case |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relation | Outside fields | Use case |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected elements by one grid step | Outside fields | Use case |
| `Ctrl+C` | Copy the selected elements | Outside fields | Use case |
| `Ctrl+X` | Cut the selected elements | Outside fields | Use case |
| `Ctrl+V` | Paste elements | Outside fields | Use case |
| `Ctrl+D` | Duplicate the selected elements | Outside fields | Use case |
| `N` | Add an element of the same type beside the selected one | Outside fields | C4 |
| `Enter` | Edit the text of the selected relation | Outside fields | C4 |
| `C` | Draw a relation from the selected element | Outside fields | C4 |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a relation | Outside fields | C4 |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected elements by one grid step | Outside fields | C4 |
| `Ctrl+C` | Copy the selected elements | Outside fields | C4 |
| `Ctrl+X` | Cut the selected elements | Outside fields | C4 |
| `Ctrl+V` | Paste elements | Outside fields | C4 |
| `Ctrl+D` | Duplicate the selected elements | Outside fields | C4 |
| `N` | Add the next process with its flow | Outside fields | Data flow |
| `Shift+N` | Choose the next element and add it with its flow | Outside fields | Data flow |
| `Enter` | Edit the text of the selected flow | Outside fields | Data flow |
| `C` | Draw a flow from the selected element | Outside fields | Data flow |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a flow | Outside fields | Data flow |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected elements by one grid step | Outside fields | Data flow |
| `Ctrl+C` | Copy the selected elements | Outside fields | Data flow |
| `Ctrl+X` | Cut the selected elements | Outside fields | Data flow |
| `Ctrl+V` | Paste elements | Outside fields | Data flow |
| `Ctrl+D` | Duplicate the selected elements | Outside fields | Data flow |
| `Enter` | Add a topic after the selected one; on the central topic, a child | Outside fields | Mind map |
| `Tab` | Add a child to the selected topic | Outside fields | Mind map |
| `↑`, `↓`, `←`, `→` | Select the parent, a child or a sibling of the selected topic | Outside fields | Mind map |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected topic among its siblings, or one level out or in | Outside fields | Mind map |
| `Ctrl+C` | Copy the selected topics with their branches | Outside fields | Mind map |
| `Ctrl+X` | Cut the selected topics with their branches | Outside fields | Mind map |
| `Ctrl+V` | Paste topics below the selected one | Outside fields | Mind map |
| `Ctrl+D` | Duplicate the selected topics | Outside fields | Mind map |
| `N` | Add the next process with its line | Outside fields | Flowchart |
| `Shift+N` | Choose the next node and add it with its line | Outside fields | Flowchart |
| `Enter` | Edit the text of the selected line | Outside fields | Flowchart |
| `C` | Draw a line from the selected node | Outside fields | Flowchart |
| `Ctrl+↑`, `Ctrl+↓`, `Ctrl+←`, `Ctrl+→` | Follow a line | Outside fields | Flowchart |
| `Alt+↑`, `Alt+↓`, `Alt+←`, `Alt+→` | Move the selected nodes by one grid step | Outside fields | Flowchart |
| `Ctrl+G` | Group the selected nodes | Outside fields | Flowchart |
| `Ctrl+Shift+G` | Take the selected groups apart | Outside fields | Flowchart |
| `Ctrl+C` | Copy the selected nodes | Outside fields | Flowchart |
| `Ctrl+X` | Cut the selected nodes | Outside fields | Flowchart |
| `Ctrl+V` | Paste nodes | Outside fields | Flowchart |
| `Ctrl+D` | Duplicate the selected nodes | Outside fields | Flowchart |

## View

| Keys | Does | Where | Diagram |
| :-- | :-- | :-- | :-- |
| `Ctrl+F` | Find an element | Outside fields | All |
| `V` | View mode | Outside fields | All |
| `+` | Zoom in | Outside fields | All |
| `-` | Zoom out | Outside fields | All |
| `0` | Fit to screen | Outside fields | All |
| `Z` | Zoom to selection | Outside fields | All |
| `F` | Full screen | Outside fields | All |
| `Ctrl+,` | Settings | Outside fields | All |
| `←` | Walkthrough: previous message | Outside fields | Sequence |
| `→` | Walkthrough: next message | Outside fields | Sequence |
| `↑`, `Home` | Walkthrough: go to the start | Outside fields | Sequence |
| `↓`, `End` | Walkthrough: go to the end | Outside fields | Sequence |
| `Esc` | End the walkthrough | Outside fields | Sequence |
| `.` | Fold or unfold the branches of the selected topic | Outside fields | Mind map |

## Help

| Keys | Does | Where | Diagram |
| :-- | :-- | :-- | :-- |
| `Ctrl+K` | Command palette | Everywhere | All |
| `?` | Keyboard shortcuts | Outside fields | All |
