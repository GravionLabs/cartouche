# Keyboard shortcuts

Press `?` in the editor, or use the button with the keyboard in the bottom toolbar, to see this list. On macOS, Cmd replaces Ctrl and Option replaces Alt.

The column Diagram says where a shortcut works: in every kind of diagram, or only in class, entity-relationship, sequence, state, activity, component, deployment, use case or C4 diagrams, in mind maps or in flowcharts. The dialog lists those of the open diagram.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/shortcuts-dark.png">
  <img src="../images/guide/shortcuts-light.png" alt="The dialog with the keyboard shortcuts of a class diagram">
</picture>

In the explorer of the desktop app `F2` renames the file of the tree that has the focus, `Delete` moves it to the trash after a question, and `Shift+F10` or the menu key open its context menu. The web app has no explorer.

A field you type in keeps its own keys: only Open, Save, Save as, Print and the command palette work there too. No shortcut acts while a dialog is open.

The command palette of the web and desktop apps lists every command that can be done now, with its keys, and the recent files; typing narrows the list and `Enter` runs a command. The button at the bottom of the activity bar opens it too.

## Drawing a class diagram

A class diagram can be drawn with the keyboard alone, and each step is announced to screen readers. The keys below that select, relate and move act while the diagram has the focus.

- `N` adds a class beside the selected one (to the right, or where there is room), in the same package, and starts renaming it. `Enter` confirms the name; one undo removes the class again.
- `A` adds an attribute and `M` a method to the selected class: an empty field opens on the card. `Enter` adds the line and opens the next one, `Enter` on an empty field or `Esc` ends.
- `Tab` goes from the diagram to the bar below the selected class, and from its last button on to the packages.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `C` starts a relation from the selected class. The arrow keys choose the target, `Enter` opens the choice of the kind, `Esc` ends without a change.
- A relation dragged from the dot of a class and let go on the empty canvas opens the choice of the kind, then adds a class there with the relation, in the package under the pointer. The name of the class can be typed right away. `Esc` in the choice adds neither, `Esc` while dragging gives the relation up.
- `Home` and `End` select the first and the last element, `Tab` reaches the packages (with a class selected, after its bar).

## Drawing an entity-relationship diagram

It is drawn with the keyboard like a class diagram, and each step is announced to screen readers.

- `N` adds an entity beside the selected one (to the right, or where there is room) and starts renaming it. `Enter` confirms the name; one undo removes the entity again.
- `A` adds an attribute to the selected entity: an empty field opens on the card. `Enter` adds the line and opens the next one, `Enter` on an empty field or `Esc` ends.
- `Tab` goes from the diagram to the attributes of the selected entity and the button below it. The up and down arrow keys move between the attributes, `Enter` or `F2` edits the one with the focus as one line, `Esc` goes back to the diagram.
- With one relationship selected, `Enter` or `F2` edits its label on the line; a relationship without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `C` starts a relationship from the selected entity. The arrow keys choose the target, `Enter` opens the choice of the cardinalities, `Esc` ends without a change.
- A relationship dragged from the dot of an entity and let go on the empty canvas opens the choice of the cardinalities, then adds an entity there with the relationship. The name of the entity can be typed right away. `Esc` in the choice adds neither, `Esc` while dragging gives the relationship up.
- `Home` and `End` select the first and the last element.

## Drawing a state diagram

It is drawn with the keyboard like a class diagram, and each step is announced to screen readers.

- `N` adds the next state after the selected one, in the same parent, with the transition to it, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the state with its transition. The new state lies ahead in the direction of the diagram, else where there is room; while no state has a position of its own, the automatic layout places it. From an end the state is added without a transition, which is announced.
- `Shift+N` opens the menu of the states to add after the selected one, as a transition let go on the empty canvas does, and adds the chosen one the same way. The **+** beside the selected element does the same.
- `C` starts a transition from the selected state. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. A new transition out of a state or a choice opens the field for its text: `Enter` keeps it, `Esc` leaves the transition without one.
- A transition dragged from the dot of a state and let go on the empty canvas opens a menu of the states to add there: State is chosen already, the arrow keys choose **Choice**, **Fork** or **End**, `Enter` or a click adds it with the transition, `Esc` or a click elsewhere adds nothing. The name of a state can be typed right away, and after `Enter` the text of the transition from a state or a choice; `Esc` in the name ends both. `Esc` while dragging gives the transition up.
- One selected transition has a **+** on it, and **Insert** in its context menu: both open the menu of the states to insert there (State, **Choice** or **Fork**; no **End**, since nothing follows it). The transition then leads to the new state and keeps its text, a new one leads from it to the old target, and the name can be typed right away. One `Ctrl+Z` takes it all back.
- With one transition selected, `Enter` or `F2` edits its text on the line as `trigger [guard] / action`; a transition without a text gets one. `Enter` keeps what you type, `Escape` keeps the old text, and an empty field removes it. A line that cannot be read stays in the field with what is wrong.
- `Home` and `End` select the first and the last element, `Tab` reaches the states with others inside. An empty diagram offers **Add start** and **Add state**, and `N` there adds the start. These, further starts, ends, choices, forks, joins and histories are added with buttons, which `Tab` reaches; a history goes into the selected state; activities are edited in the inspector.

## Drawing an activity diagram

It is drawn with the keyboard like a class diagram, and each step is announced to screen readers.

- `N` adds the next action after the selected node, in the same lane, with the flow to it, and starts renaming it. `Enter` confirms the name; one undo removes the action with its flow. The new action lies ahead in the direction of the diagram, else where there is room; while no node has a position of its own, the automatic layout places it. From an end the action is added without a flow, which is announced.
- `Shift+N` opens the menu of the nodes to add after the selected one, as a flow let go on the empty canvas does, and adds the chosen one the same way. The **+** beside the selected element does the same.
- `C` starts a flow from the selected node. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. A new flow out of a decision opens the field for its guard: `Enter` keeps it, `Esc` leaves the flow without one.
- A flow dragged from the dot of a node and let go on the empty canvas opens a menu of the nodes to add there: Action is chosen already, the arrow keys choose another one, `Enter` or a click adds it with the flow, `Esc` or a click elsewhere adds nothing. The name of an action or a decision can be typed right away, and after `Enter` the guard of a flow out of a decision; `Esc` in the name ends both. `Esc` while dragging gives the flow up.
- One selected flow has a **+** on it, and **Insert** in its context menu: both open the menu of the nodes to insert there (Action, Decision or Fork; no End, since nothing follows it). The flow then leads to the new node and keeps its guard, a new one leads from it to the old target, and the name of an action or a decision can be typed right away. One `Ctrl+Z` takes it all back.
- With one flow selected, `Enter` or `F2` edits its guard on the line, without the square brackets; a flow without a guard gets one. `Enter` keeps what you type, `Escape` keeps the old guard, and an empty field removes it.
- `Home` and `End` select the first and the last element. `F2` renames an action or a decision: `Enter` confirms the name, `Shift+Enter` breaks the line. An empty diagram offers **Add start** and **Add action**, and `N` there adds the start. These, decisions, forks, further starts and ends are added with buttons, which `Tab` reaches; descriptions are edited in the inspector.

## Drawing a component diagram

It is drawn with the keyboard like a class diagram, and each step is announced to screen readers.

- `N` adds a component beside the selected element (to the right, or where there is room), in the same parent, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the component again.
- `C` starts a relation from the selected element. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. Between a component and an interface a dialog asks whether the component provides or requires it: the arrow keys choose, `Enter` adds, `Esc` cancels.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- A line dragged from the dot of an element and let go on the empty canvas adds an element with a relation to it. Where several types fit, a menu opens with the type of the start chosen already: the arrow keys choose, `Enter` or a click takes it, `Esc` or a click elsewhere adds nothing. Where several relations fit, the dialog follows, and `Esc` adds nothing. The name can be typed right away.
- `F2` renames the selected element. `Home` and `End` select the first and the last element, `Tab` reaches the elements with others inside. The first component of an empty diagram, packages and interfaces are added with buttons, which `Tab` reaches. An element is put into a package or component, or out of it, with **Parent** in the inspector.

## A deployment diagram

Nodes and artifacts are added with the buttons of the bottom toolbar, the first node of an empty diagram also with the button in its middle. `F2` renames the selected element, `Shift+Enter` breaks the line, and `Delete` removes what is selected, also a relation; a node is removed with what lies in it. `Home` and `End` select the first and the last element. A line dragged from the dot of a node to another node adds a communication path, one from an artifact to another artifact a dependency; no other line adds anything, and screen readers are told why. `C` starts such a line from the selected element, the arrow keys choose the target, `Enter` adds it and `Esc` ends without a change. Each end of a selected relation can be dragged to another element of the same type. `Esc` while a line or an end is dragged changes nothing. A node or artifact is dragged into a node, which is marked, and out of it; the selected elements go together, and `Esc` while dragging changes nothing. Without the mouse, the inspector has "Parent" for one element and "Inside" for several. 

- `N` adds an element of the same type as the selected one beside it (to the right, or where there is room), in the same node, and starts renaming it. `Enter` confirms the name; one undo removes the element again. The first element, or one of the other type, is added with the buttons, which `Tab` reaches.
- A line dragged from the dot of a node or an artifact and let go on the empty canvas adds another one of the same type with the relation to it, and its name can be typed right away.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` copy, cut, paste and duplicate the selected elements with what lies in them and the relations among them. The copies get new ids.

## A C4 diagram

A C4 diagram can be drawn with the keyboard alone, and each step is announced to screen readers. The buttons of the bottom toolbar, which `Tab` reaches, add a person, system, container or boundary. `F2` renames the selected element, `Shift+Enter` breaks the line, and `Delete` removes what is selected, also a relation. `Home` and `End` select the first and the last element.

- `N` adds an element of the same type as the selected one beside it (to the right, or where there is room), in the same boundary, and starts renaming it. `Enter` confirms the name; one undo removes the element again. The first element, or one of another type, is added with the buttons.
- With one relation selected, `Enter`, `F2` or a double click edits its text on the line; a relation without a text gets one. `Enter` keeps what you type, `Escape` keeps the old text, and an empty field removes it. The technology is edited in the inspector.
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` copy, cut, paste and duplicate the selected elements with what lies in them and the relations among them. The copies get new ids.
- A line dragged from the dot of a person, system or container to another one adds a relation and shows a field for its text: `Enter` or leaving the field keeps the text, `Shift+Enter` breaks the line, `Esc` leaves the relation without one. A boundary is neither start nor target. With the keyboard, `C` starts a relation from the selected element, the arrow keys choose the target, `Enter` adds it and `Esc` ends without a change.
- Such a line let go on the empty canvas opens a menu of the elements to add there, with the type of the start chosen already: the arrow keys choose **Person**, **System** or **Container**, `Enter` or a click adds it with the relation, `Esc` or a click elsewhere adds nothing. The name can be typed right away, and after `Enter` the text of the relation; `Esc` in the name ends both.
- Each end of a selected relation can be dragged to another element. `Esc` while a line or an end is dragged changes nothing.
- A person, system, container or boundary is dragged into a boundary, which is marked, and out of it again; several selected elements go together, and one undo takes it back. `Esc` while dragging changes nothing. Without the mouse, choose **Parent** in the inspector, or for several elements **Inside** and then **Move**.

## Drawing a use case diagram

It is drawn with the keyboard like a class diagram, and each step is announced to screen readers.

- `N` adds a use case beside the selected element (to the right, or where there is room), in the same system, and starts renaming it. `Enter` confirms the name, `Shift+Enter` breaks the line; one undo removes the use case again.
- `C` starts a relation from the selected element. The arrow keys choose the target, `Enter` adds it, `Esc` ends without a change. Between two use cases a dialog asks for the kind: the arrow keys choose, `Enter` adds, `Esc` cancels.
- A line dragged from the dot of an actor or a use case and let go on the empty canvas opens a menu with **Use case** and **Actor**, the type of the start chosen already: the arrow keys choose, `Enter` or a click takes it, `Esc` or a click elsewhere adds nothing. Between two use cases the dialog for the kind follows, and `Esc` adds nothing. The name can be typed right away.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `F2` renames the selected element. `Home` and `End` select the first and the last element, `Tab` reaches the systems. Actors and systems, and the first use case of an empty diagram, are added with buttons, which `Tab` reaches. A use case is put into a system, or out of it, with **Parent** in the inspector.

## A mind map

A mind map can be built with the keyboard alone, and each step is announced to screen readers. It arranges itself, so a node has no place of its own: moving one changes its parent or its place among its siblings.

- With one node selected, `Enter` adds a sibling after it (on the central topic: a child) and `Tab` adds a child. The new node is in renaming: `Enter` keeps what you type, `Shift+Enter` breaks the line, and `Esc` removes the new node again and selects the one you added it from.
- The arrow keys move through the tree as it lies on screen: towards the central topic selects the parent, away from it the child nearest in height, up and down the sibling above or below on the same side. From the central topic the left and right arrows select a child on that side.
- Dragging a node takes its branch with it. Dropped on a node it becomes that node's last child, dropped between two siblings it takes that place; a dashed frame or a bar marks where it would go. Dropped anywhere else or on its own branch nothing changes, `Esc` while dragging changes nothing, and the central topic is not dragged. One undo takes a move back.
- Without the mouse, `Alt` and the up or down arrow move the selected node with its branch among its siblings. `Alt` and the arrow towards the central topic move it a level out, to right after its parent; the arrow away from it moves it a level in, as the last child of the sibling above it on its side. `Space` picks up nothing in a mind map.
- `F2` renames the selected node: `Enter` confirms the name, `Esc` keeps the old name.
- `Delete` removes the selected node with its branch and selects the sibling below it, else the one above, else the parent. The central topic cannot be deleted.
- `.` folds the branches of the selected node away and shows them again, as does the button beside a node with children. A folded node shows how many nodes it hides. Folding is part of the view only: it changes no file, no undo step and no export. A search, and a selection of a hidden node, unfold what hides it.
- `Ctrl+C`, `Ctrl+X` and `Ctrl+D` take whole branches; the copies get new ids. `Ctrl+V` adds them below the selected node, or below the central topic with none selected. `Ctrl+D` puts a copy after each selected node. The central topic is neither cut nor duplicated.
- `Tab` adds only while one node is selected. `Esc` ends the selection, and `Tab` then moves on out of the diagram; `Shift+Tab` always moves back.
- The buttons **Child** and **Sibling** below the selected node are for the pointer; `Enter` and `Tab` do the same.

## A flowchart

A flowchart can be drawn with the keyboard alone, and each step is announced to screen readers. The buttons of the bottom toolbar, which `Tab` reaches, add a node of each shape. [Flowcharts](flowcharts.md) says more about drawing one.

- `N` adds the next process after the selected node or group, in the same group, with the line to it, and starts renaming it. `Enter` confirms the text, `Shift+Enter` breaks the line; one undo removes the process with its line. The new process lies ahead in the direction of the diagram, else where there is room; while no node has a position of its own, the automatic layout places it. From an end, a terminator that a line leads into and none out of, the process is added without a line, which is announced.
- `Shift+N` opens the menu of the shapes to add after the selected node, as a line let go on the empty canvas does, and adds the chosen one the same way. The **+** beside the selected element does the same.
- An empty flowchart offers **Add start** and **Add process**, which `Tab` reaches, and `N` there adds the start.
- `C` starts a line from the selected node or group. The arrow keys choose the target, `Enter` adds it and `Esc` ends without a change.
- A line dragged from the dot of a node and let go on the empty canvas opens a menu of the shapes to add there: Process is chosen already, the arrow keys choose another one, `Enter` or a click adds it with the line, `Esc` or a click elsewhere adds nothing. The text can be typed right away. `Esc` while dragging gives the line up.
- One selected line has a **+** on it, and **Insert** in its context menu: both open the menu of the shapes to insert there. The line then leads to the new node and keeps its text and look, a new one leads from it to the old target, and the text can be typed right away. One `Ctrl+Z` takes it all back.
- With one line selected, `Enter`, `F2` or a double click edits its text on the line; a line without a text gets one. `Enter` keeps what you type, `Escape` keeps the old text, and an empty field removes it.
- `F2` renames the selected node or group. `Delete` removes what is selected, also a line; what lies in a removed group stays. `Home` and `End` select the first and the last node or group, the arrow keys the nearest node or line, `Ctrl` with an arrow follows a line and `Tab` reaches the groups.
- `Ctrl+G` puts the selected nodes into a new group and `Ctrl+Shift+G` takes it apart; the context menu and the toolbar do the same.
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` copy, cut, paste and duplicate the selected nodes with what lies in them and the lines among them, also between tabs and windows. The copies get new ids.
- The inspector changes the text, shape, color and group of nodes and the text, style and arrow of lines, also of several at once. A node or group is also dragged into and out of a group.

## Moving with the keyboard

In every kind of diagram but a mind map `Space` picks up the selected element, the arrow keys move it (`Shift` for larger steps) and `Space` drops it. In class diagrams `Alt` and an arrow key move the selected class by one step of the grid; in entity-relationship, state, activity, component, deployment, use case and C4 diagrams and in flowcharts they move all selected elements, with what lies inside them. Each key press is its own step of undo. While you type a new message, `Enter` adds it and `Esc` ends without one.

## View mode

`V` or the eye in the bottom toolbar hides the controls that add something, to read a diagram or take a screenshot: the "+" between messages, the dots lines are drawn from, and the bars that appear for a selection. Nothing else changes: you can still select, move, use the inspector and the keyboard. It holds for all open diagrams until you switch it off or close the editor, which always opens in edit mode. Exports never contain these controls. A [read-only document in VS Code](vscode.md#edit-beside-the-text) is always in view mode and cannot be changed at all.

## Walking through a sequence diagram

The button **Walkthrough** in the top bar (in VS Code above the diagram) goes through a sequence diagram message by message, for a review or a presentation. The current message and its participants are highlighted, earlier messages stay visible and later ones are faded. Fragments are entered in order and a `loop` runs once; at an `alt` you choose the branch. After the first branch of a `critical` with options, you choose one of the options or **No option**. Nothing can be edited meanwhile; the button, `Esc` or **End walkthrough** ends it. Each step is announced to screen readers.

## Zooming to the selection

`Z` or its button in the bottom toolbar shows all selected elements in the part of the view that no panel covers, at most at 100 %. Without a selection the button is disabled.

## Settings

`Ctrl+,`, the gear of the activity bar, above the button of the command palette, or the command palette of the web and desktop apps opens the settings in a tab beside those of the diagrams, with the theme and the grid. A choice applies at once and is remembered. The tab is changed and closed like that of a diagram, and while it is shown no key of a diagram acts. The [VS Code extension](vscode.md) has no settings tab.

## Context menu

A right click on an element or on the empty canvas opens a menu; so do `Shift+F10` and the menu key, for the selection, or for the canvas without one. An element is selected by the right click, unless it is selected already. Its menu has **Rename**, the commands of the kind for a selection, **Cut**, **Copy**, **Duplicate**, **Delete**, **Zoom to selection** and **Copy picture**. That of the canvas has the commands that add, **Paste**, **Select all**, **Fit** and **Copy picture**. An element added there lies where the menu was opened, with its middle under the pointer: on the grid while snapping is on, and moved on where it would cover another one; no other element moves. It goes into the lane, package or group there, if that may hold it, and its name can be typed right away; one `Ctrl+Z` takes it all back. The menu of a group, such as a package, has the commands that add, too, and what they add goes inside. Opened with the keyboard, the menu of the canvas adds in the middle of the view. The buttons of the toolbar leave the place to the layout, as the menu does in sequence diagrams. **Paste** is there only where the browser lets the clipboard be read without asking, such as after you have allowed it; elsewhere use `Mod+V`. Entries that cannot act are greyed out, and view mode and a locked document offer no change. The arrow keys move through the menu, `Escape` closes it. Text fields and the source panel keep the menu of the system.

## Finding an element

`Ctrl+F` or the magnifier in the bottom toolbar opens a search field over the diagram. It finds, regardless of case, classes by their name, stereotype, notes and values, their attributes by name and type and their methods by name, parameters and return type, packages by their name and description and relations by their label; in an entity-relationship diagram entities by their name and description and the names and types of their attributes and relationships by their label; in a sequence diagram participants, messages, fragments and notes by their text; in a state diagram states by their name, description and activities, starts, ends, choices, forks, joins and histories also by what they are called, and transitions by their label; in an activity diagram nodes by their name, description and the name of their lane and flows by their guard; in a component diagram elements by their name, stereotype and description and relations by their label; in a deployment diagram nodes and artifacts by their name, stereotype and description and relations by their label; in a use case diagram actors, use cases and systems by their name, stereotype and description and relations by their label; in a C4 diagram elements by their name, technology and description and relations by their text and technology; in a mind map nodes by their text, also those in folded branches, which the search unfolds; in a flowchart nodes, groups and lines by their text. It says how many elements were found. `Enter` goes to the next one and `Shift+Enter` to the previous one: it is selected, and the view moves only if it is not visible. A view zoomed out further than 75 % is zoomed in to 75 %; a larger zoom stays, and of an element too large for the view the top left corner is shown. `Esc` closes the field and keeps the selection. In the source panel `Ctrl+F` stays the search of the text.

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
| `N` | Add a class beside the selected one | Outside fields | Class |
| `A` | Add an attribute to the selected class | Outside fields | Class |
| `M` | Add a method to the selected class | Outside fields | Class |
| `Enter` | Edit the label of the selected relation | Outside fields | Class |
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
