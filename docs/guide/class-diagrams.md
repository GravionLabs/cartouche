# Class diagrams

The class diagram editor draws packages, classes and the relations between them. Each change is written into one YAML file, which you can also edit by hand: see [the format of class diagrams](../specs/class-diagram-format.md).

This picture is drawn from [order-domain.uml.yaml](../examples/order-domain.uml.yaml) by the SVG renderer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/examples/order-domain-dark.svg">
  <img src="../images/examples/order-domain-light.svg" alt="A class diagram of orders">
</picture>

## Start a diagram

Choose **New…**. The dialog lists the kinds of diagram on the left and shows the chosen one on the right: take **Empty** or one of its samples, each shown with a small picture of its diagram. It opens with the kind you last created a diagram of on this device. **Open…** opens a file, and so does dropping it on the page.

With the keyboard: the arrow keys change the kind, `Tab` goes to the right side, and `Enter` creates the diagram; on a kind, an empty one. In a narrow window the kinds are a select field above the samples.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/new-dialog-dark.png">
  <img src="../images/guide/new-dialog-light.png" alt="The New diagram dialog with the kinds of diagram on the left and, for class diagrams, Empty and the samples on the right">
</picture>

## From Mermaid

**Import…** → **Mermaid** takes a `*.mmd` or `*.mermaid` file with a Mermaid `classDiagram`; **Open…** and dropping take it too. It becomes a new, unsaved class diagram; the Mermaid file is not changed. [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

Classes, their members with the marks of static (`$`) and abstract (`*`) members, stereotypes and `abstract`, the values of an enumeration (members that are only a name, without a visibility and without `$`), namespaces as packages, with a namespace in another one as a package inside it under its own short name, notes on a class, the direction and the relations with labels and multiplicities are read. A notice says what was left out or read differently:

- styles, links, callbacks and notes that belong to no class
- settings: `%%{init: …}%%` directives, `hide empty members box` and everything in the frontmatter but the title
- abstract (`*`) marks of attributes, and a second stereotype of a class
- lollipop interfaces
- the second end of a two-way arrow. A solid line without triangle or diamond keeps its heads: `-->`, `<--` and `<-->` are associations that are [navigable](#draw) at the ends with a head
- a dashed line without an arrow is read as a dependency, a dashed diamond as a solid one

The default value of an attribute stays with its type, as in `int = 0`. The names of nested namespaces, with the names around them joined by dots, may have 1000 characters together. A dotted name such as `namespace A.B` is read as Mermaid reads it: each part is a package, so `namespace A.B` gives the package `A` and the package `B` inside it; a namespace that repeats a dotted name, or names the same parts, is the same package. A label such as `["Bee"]` names the last part only.

## From C#

**Import…** → **C#** in the web app and the desktop app takes `*.cs` files, and so does **Open…**. All that you pick together become one new, unsaved class diagram, named after the first; the C# files are not changed. A dropped file becomes a diagram of its own. The code is only read, as text, and does not leave your machine; the parser is loaded with the first C# file.

[Class diagrams from code](class-diagrams-from-code.md) shows the three ways and what is read. [The command line](command-line.md#import-code) says what is read and how it is drawn. It also takes whole folders and has options, such as public types only. A diagram takes at most 200 types; above that, pick fewer files.

A notice names what is missing from the diagram, with file and line: the first 20 places, and how many more there are.

## From PlantUML

**Import…** → **PlantUML** takes a `*.puml` or `*.plantuml` file with a PlantUML class diagram; **Open…** and dropping take it too. It becomes a new, unsaved class diagram; the PlantUML file is not changed. [The command line](command-line.md#plantuml) converts such files.

The text stands between `@startuml` and `@enduml`, one diagram in a file. These are read:

- `class`, `abstract class`, `abstract`, `interface`, `enum`, `annotation`, `dataclass`, `exception`, `metaclass`, `protocol`, `record`, `stereotype` and `struct`, with a quoted name, an `as` alias, generic parameters and a stereotype. All but `class` and `abstract` give a class without a stereotype one of their own name, `enum` that of `enumeration`
- `extends` and `implements` on a declaration, each with one name or several, as inheritance and realization
- members with a visibility and the marks `{static}`, `{abstract}`, `{field}` and `{method}`, in the body or as `Class : member`. A member with parentheses is a method. In an enumeration, a member that is only a name, without a visibility, is a value
- `package` and `namespace`, also inside one another
- names of the form `a.b.C`: the class `C` in the package `b` in the package `a`; `.C` is a class outside of all packages. `package a.b` and `namespace a.b` make the same packages. Inside a package, such a name starts in that package, unless its first part is already a package or class outside of all packages. A quoted name of a package stays whole, and so does every name after `set separator none`; after `set separator ::` the names are split at `::`
- the relations `--`, `..>`, `--|>`, `o--`, `*--` and `..|>`, their mirrored forms and lines of any length, with multiplicities and a label; `^--` is `<|--`. `-->`, `<--` and `<-->` are associations that are [navigable](#draw) at the ends with a head
- arrows with a direction (`-left->`, `-l->`), a style or color (`-[#red,dashed]->`) or both. The direction is not kept; a `dashed` or `dotted` arrow is read as a dashed line
- arrows from or to a member (`A::id --> B::id`), as arrows of the classes
- notes of a class, `note left of`, `right of`, `top of` or `bottom of`, after a `:` on the same line or on lines up to `end note`; without `of` they belong to the class that was stated or first named last
- `title`, `left to right direction` and `top to bottom direction`, and comments (`'` and `/' … '/`)

A `\n` in a name, title, label, multiplicity or note is a new line; in a member it stays as written, as does other markup of PlantUML.

A notice says what was left out or read differently, once for each:

- `skinparam`, `hide`, `show`, `remove`, `restore`, `<style>` blocks, the spot of a stereotype, `!theme` and `!pragma`
- `!include` and `!define`; nothing is loaded and nothing is replaced
- `scale`, `header`, `footer`, `legend` and `caption`
- colors, styles, links and tags of classes, packages, notes and relations; a second stereotype of a class; stereotypes of packages and relations
- the marks `+`, `-`, `#` and `~` before a class
- separators in a body (`--`, `..`, `==`, `__`, also with a title); the members are kept
- notes that belong to no class, and notes on a relation
- association classes (`(A, B) .. C`), lollipops (`()--`), `[hidden]` arrows and qualifiers (`A [id] --> B`); the classes are kept
- `together`; its classes are kept
- `+--`, and relations with `#`, `x` or `}` at an end, which are read as plain associations
- a dashed line without an arrow, which is read as a dependency, and a dashed diamond, read as a solid one
- the second end of an arrow with two heads, other than `<-->`

Anything else is not read: the file is refused, with the line and column. That includes `!if`, loops, functions and procedures, whose result is not known without running them.

PlantUML has no word for the kind of a diagram. A component, use case, state, activity, deployment, object or entity-relationship diagram is told by its statements and refused with the first line that says so. A [sequence diagram](sequence-diagrams.md#from-plantuml) is told by its statements too and read as one. A text with nothing but plain lines such as `A --> B` is a sequence diagram, as PlantUML takes it.

## Draw

- **Add a class** with **Add class** in the toolbar below the canvas, or press `N` to add one beside the selected class. **Add package** adds a package.
- **Rename** a class or package with a double click on its name, with `F2`, or in the inspector. The field opens with the name selected: `Enter` keeps what you type, `Escape` or an empty name keeps the old one. A double click does nothing while the document is locked.
- **Edit the label of a relation** with a double click on it, or with `Enter` or `F2` while only the relation is selected; so a relation without a label gets one. `Enter` or leaving the field keeps what you type, `Shift+Enter` starts a new line, `Escape` keeps the old label, and an empty field removes it. Each change is one step to undo. In view mode and while the document is locked nothing opens. The multiplicities at the ends are edited in the inspector.
- **Add to a class** with the bar below the selected class: **Attribute**, **Method**, and under **More** a note, the stereotype when the class has none, and a value when it is an enumeration. An empty field opens at the end of that part of the card and shows the form, such as `+name: Type` or `+name(param: Type): Type`. `Enter` adds the line and opens the next field, so several are typed in a row; `Enter` on an empty field or `Esc` ends. Leaving the field adds what can be read. A line with parentheses typed as an attribute becomes a method, and the next field follows there. Each added line is one step to undo, and an empty field is not saved or exported. `A` adds an attribute and `M` a method with the keyboard. The bar is not shown with several elements selected, while dragging or while the document is locked.
- **Edit a line on the card** with a double click on an attribute, a method, a note, the stereotype or a value of an enumeration. A member is edited as one line, such as `+total: Money` or `+pay(amount: Money): void`. `Enter` or leaving the field keeps what you type, `Escape` keeps the old text; in a note, `Shift+Enter` starts a new line. An attribute typed as a method moves to the methods, and the other way round. An empty text removes the line, and `Ctrl+Z` brings it back. When a member cannot be read, `Enter` leaves the field open and says why; leaving the field then keeps the old member. Nothing opens while the document is locked.
- **Move** a class by dragging it, or with `Alt` and an arrow key. A class that is moved into or out of a package changes its package. A package takes everything in it along, and dragged over another package it goes into that one (see [Packages in packages](#packages-in-packages)).
- **Relate** two classes by dragging from the dot of one to the other, or with `C` and the arrow keys. The editor then asks for the kind.
- **Lead a relation by hand** with the handles it shows while only it is selected: one on each bend and a smaller one in the middle of each piece. Drag the middle of a piece to add a bend there, drag a bend to move it, and double-click a bend to remove it. The line follows while you drag, and each change is one step to undo; `Esc` while dragging changes nothing. With **Snap to grid** on, a bend goes to the grid, unless `Alt` is held. A relation of a class to itself has no handles, and there are none in view mode or while the document is locked.
- **Delete** the selection with `Delete`. What lies in a deleted package stays, in the package around it if there is one. `Ctrl+Z` brings it back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/relation-choice-dark.png">
  <img src="../images/guide/relation-choice-light.png" alt="The choice of the kind of a new relation from PlaceOrder to Order">
</picture>

- **Add the next class** by letting go of a relation on the empty canvas: the dialog asks for the kind, and the class is added there with the relation to it, in the package under the pointer, on the grid while **Snap to grid** is on and beside an element it would cover; no other class or package moves, though the package grows to hold it. Type its name right away. One undo takes back class, relation and name. **Cancel** or `Escape` in the dialog adds neither.

Zoomed out so far that the text of a class would be smaller than 4 px on the screen (a zoom under a third of 100 %), its card shows only its outline and color; zoom in to read it again. A card with an open text field is always shown whole, and exports and print are not affected.

The six kinds are association, dependency, inheritance, aggregation, composition and realization. The **Relations** legend at the top of the canvas shows which line is which. Drag an end of a selected relation to another class to move it.

An association can say which class knows the other: choose **Navigable** in the inspector, and an open arrowhead stands at each navigable end. In the file it is the field `navigable`.

## Notes and frames

A diagram can have notes and colored frames around elements, in the list [`annotations`](../specs/class-diagram-format.md#notes-and-frames) of its [source](#the-text-saving-and-exporting). The canvas shows them where the exported picture has them: a note as a small card with a line to its element, a frame as a border around its elements.

A click on a note, or on the border or name of a frame, selects it; a press inside a frame goes to what lies there. The arrow keys reach both, the search finds a note by its text and a frame by its name, and a problem of one is marked on it.

- **Add note** in the toolbar, in the context menu or with `T` adds a note with a line to the selected element. Without one selected element the note is free: it lies where the menu was opened, or in the middle of the view.
- **Add frame**, also in the menu of an element or with `Shift+F`, adds a frame around the selected elements and needs at least one.
- **Add to frame**, with one frame and elements outside it selected, adds these to the frame; it is also in the menu of an element.
- **Move** a note by dragging it; it then stays at its place in the file. A frame is dragged by its border or name and takes its elements along; one around relations only stays. An element dragged out of a frame remains in it, and the frame grows. Notes, frames and elements that are selected together move together, also with the [keyboard](shortcuts.md#moving-with-the-keyboard).
- `Delete` or **Delete** removes the selected notes and frames, alone or together with elements; the elements of a deleted frame stay.
- Copying, cutting and pasting take notes and frames along, see [Copy and paste](#copy-and-paste).
- When an element is deleted, its note stays without a line, a frame loses the element, and a frame without elements goes.

Each of these is one step of undo. In [view mode](shortcuts.md#view-mode) notes and frames are neither added nor deleted. Component, deployment, use case, C4 and data flow diagrams and flowcharts have notes and frames in the same way. In sequence diagrams and mind maps they cannot be moved, as they are placed automatically. The exported Markdown page of every kind lists them in a section **Notes and frames**.

The inspector changes a selected note or frame; `Enter` or a double click on a note goes to its text, on a frame to its name.

- A note has its text over several lines, its color and the element it leads to, chosen by name; a note need not lead to one, except in sequence diagrams and mind maps. A text that was emptied comes back.
- A frame has its name, its color and the list of its elements, each with a button that takes it out, and **Add element**. The last element cannot be taken out; delete the frame instead.
- Several notes and frames, selected without elements, get one color at once.

## Packages in packages

A package can lie in another. Drag it over the other one, which is marked, and let go; or choose the other one in the field **Parent** of its inspector. In the [source](#the-text-saving-and-exporting) it is the `id` of the package around it, as its `parent`.

```yaml
kind: class-diagram
version: 1
name: Shop
packages:
  - id: domain
    name: Domain
  - id: orders
    name: Orders
    parent: domain
classes:
  - id: order
    name: Order
    package: orders
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/class-packages-dark.svg">
  <img src="../images/guide/class-packages-light.svg" alt="Ordering packages: the package Core holds Application and Domain, and Domain holds Orders and Customers; Adapters lies outside">
</picture>

This is the sample **Ordering packages**, which **New** offers.

A package is drawn inside its parent, which is as large as what lies in it needs. A size set by hand is the smallest one then. Drag a package, or move it with the keyboard, and everything that lies in it moves along, as one step of undo. What counts is where the pointer lets go: a package dragged out of its parent lies in the package around that one, or in none. `Esc` while dragging changes nothing. Selected packages and classes dragged together all go into the package under the pointer. A package moved with the keyboard stays in its parent, which grows; to move it elsewhere with the keyboard, use **Parent** in the inspector. What is moved with **Parent** or **Move** is set down in free room of its new package, or outside of all packages; nothing else moves. With several elements selected, a package among them, choose under **Inside** and press **Move**. The field offers no package that would give a circle, the change is announced, and `Ctrl+Z` takes it back as one step. A class dropped where packages lie in each other goes into the innermost one.

The Mermaid and PlantUML files nest the packages, and the Markdown page says what each lies in. **Problems** lists a parent that does not exist and packages that lie in each other in a circle.

## Drawing with the keyboard

A class diagram can be drawn with the keyboard alone, and each step is announced to screen readers. The keys below that select, relate and move act while the diagram has the focus.

- `N` adds a class beside the selected one (to the right, or where there is room), in the same package, and starts renaming it. `Enter` confirms the name; one undo removes the class again.
- `A` adds an attribute and `M` a method to the selected class: an empty field opens on the card. `Enter` adds the line and opens the next one, `Enter` on an empty field or `Esc` ends.
- `Tab` goes from the diagram to the bar below the selected class, and from its last button on to the packages.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- With one relation selected, `Tab` goes from the diagram to the handles on its line, and from the last one on to the packages. `Enter` on a middle handle adds a bend there, the arrow keys move a bend by one step of the grid, `Delete` removes it, and `Esc` goes back to the diagram.
- `C` starts a relation from the selected class. The arrow keys choose the target, `Enter` opens the choice of the kind, `Esc` ends without a change.
- A relation dragged from the dot of a class and let go on the empty canvas opens the choice of the kind, then adds a class there with the relation, in the package under the pointer. The name of the class can be typed right away. `Esc` in the choice adds neither, `Esc` while dragging gives the relation up.
- `Home` and `End` select the first and the last element, `Tab` reaches the packages (with a class selected, after its bar; with a relation, after its handles).

## Copy and paste

`Ctrl+C`, `Ctrl+X` and `Ctrl+V` copy, cut and paste the selected classes and packages, within a diagram, between tabs and between windows. `Ctrl+D` duplicates the selection and leaves the clipboard alone. On macOS, Cmd replaces Ctrl.

- A selected package takes its classes and the packages inside it with it. Relations come along when both of their classes are copied.
- A note comes along with the class, package or relation it leads to, a frame when all of its elements are copied. A selected frame takes its elements with it; a selected note is also copied alone, then without its line. A pasted note that was put somewhere stands as far from its element as the original. Every kind of diagram does the same, except that sequence diagrams and mind maps have no note without its element.
- The copies keep names, members, notes and colors and get new ids. They are selected, and one undo removes them.
- They stand beside the originals, else in the middle of the view. A copy also joins the package of its original, unless that package has a given size without room for it and does not grow, as one in or around another does. Where the automatic layout places classes of the diagram, it places the copies too.
- The clipboard holds a class diagram in YAML with only the selection, which you can also paste into a file. A whole class diagram copied from a file is pasted the same way. Other text is ignored; a Cartouche file that cannot be pasted says why.

A field you type in and the source panel keep these keys for their text.

## Edit the details

The inspector on the right shows what is selected. In a window of 800 px and more it is a panel beside the diagram, which the rail at the right edge opens and closes and whose width you can change; in a narrower window, and in VS Code, it floats over the canvas and appears when something is selected. The name and description of the diagram are in the card at the top left, its direction and spacing in the layout menu of the toolbar.

- **Class:** name, stereotype, abstract, package, color, values, attributes, methods and notes. A new member is typed as one line, such as `+total: Money` or `-add(line: OrderLine): void`, then `Enter`. The words `static` and `abstract` after the visibility, in any order, make a member static (underlined) or a method abstract (italic), as in `+static create(): Order` or `#abstract validate()`; remove the word to remove the mark. An attribute cannot be abstract. In `+static: int` and `+abstract()` the word is the name. A class with the stereotype `enumeration` or `enum` also has its **Values**: type one and press `Enter`, change it in its field, and move or remove it with the buttons beside it.
- **Relation:** kind, both ends, label and the multiplicity at each end. An association also has **Navigable**: not specified, to one of the two classes, or both ways. Another kind removes it.
- **Package:** name, parent, layer and description.
- **Several classes:** the package and the color of all of them at once. With packages among them, **Inside** moves them into a package. Where they differ, the field says **Mixed**; each change is one step of undo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/class-inspector-dark.png">
  <img src="../images/guide/class-inspector-light.png" alt="A class diagram with the class Order selected and its fields in the inspector">
</picture>

## Arrange

Classes without a position are placed by the automatic layout. The **layout** menu of the toolbar sets the direction and the spacing, and **Lay out anew** removes all positions, also those of notes, and the [bends](../specs/class-diagram-format.md#relation) of relations; one undo brings them back. The **grid** menu shows or hides the grid and can [snap dragged elements to it](editor.md#grid); these are settings of your browser, not of the diagram.

The same **layout** menu brings selected classes into line. With two or more selected, **Align left**, **center**, **right**, **top**, **middle** and **bottom** move them to that edge of the outermost one, or to the middle between the outer edges. With three or more, **Distribute across** and **Distribute down** leave the outer edges where they are and make the gaps between the classes equal. In the menu, the arrow keys move between the entries and `Enter` chooses one.

- Classes without a position get one, and the other classes stay where they are.
- No class changes its package; a package with a given position or size grows when a class would stick out of it.
- Classes may lie on each other afterwards, for instance after **Align left** on classes in one row. One undo brings everything back.

## Check

**Problems** in the toolbar lists what is wrong, such as a relation to a class that does not exist. Choose an entry to select the element. These are the same findings as of [the command line](command-line.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/problems-dark.png">
  <img src="../images/guide/problems-light.png" alt="The list of problems with an error and a warning">
</picture>

## The text, saving and exporting

**Source**, in the rail at the right edge, shows the YAML beside the diagram, in place of the inspector. In a window narrower than 800 px it is at the right end of the top bar, and in VS Code above the diagram. Edit either side: a mistake in the text is reported with its line and column, and the diagram keeps its last valid state.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/source-panel-dark.png">
  <img src="../images/guide/source-panel-light.png" alt="A class diagram next to its YAML in the source panel">
</picture>

**Save** writes the file. In Chrome and Edge it overwrites the file you opened; other browsers download a copy. Unsaved diagrams are kept in the browser and are [open again at the next start](editor.md#unsaved-diagrams). **Export**, after **Save as** in the top bar, opens a menu that makes SVG, PNG, Mermaid, PlantUML, Markdown and JSON files, and **Print…** in it [prints the diagram](editor.md#print). The theme is chosen at the right of the top bar.

**PlantUML** text is a `.puml` file. It leaves out positions, sizes and colors, and writes what it cannot show, such as the description of the diagram or the layer of a package, as a comment (`'`). See [the format](../specs/class-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

At the top of the menu you choose how SVG and PNG are drawn, for downloading and copying, also with **Selection only**:

- **Theme**: light, dark or automatic. An automatic SVG is dark where the system or browser is set to dark, and light elsewhere. A PNG has one theme, so with automatic it is light, and the menu says so. The choice does not follow the theme of the editor.
- **Background**: the color of the theme, or none, so that what the picture lies on shows through.
- **PNG size**: 1, 2, 3 or 4 times the size of the SVG. A very large PNG is made smaller, to 16,384 px at most per side, and the editor says so.

At first it is light, on a background, at twice the size. The choice is remembered on this device, for all diagrams, and **Copy picture** follows it too. The other files are not affected.

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected classes, the classes and packages inside a selected package, the packages around them and the relations between them, where they are in the diagram, and the notes and frames that a [copy](#copy-and-paste) would take. It is named after the file with `-selection` added. The other files always have the whole diagram.

**Copy** at the PNG puts the picture on the clipboard, to paste it into another program; with **Selection only** it is that of the selection. The desktop app and browsers that can write pictures to the clipboard offer it, in diagrams of every kind. In VS Code, which has no such menu, right-click the diagram and choose **Copy picture**. The desktop app also has **Copy Picture** in the Edit menu, which takes the selection when there is one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/export-menu-dark.png">
  <img src="../images/guide/export-menu-light.png" alt="The export menu">
</picture>

## Write it by hand

The smallest diagram with a relation:

```yaml
kind: class-diagram
version: 1
name: Payment
classes:
  - id: payment
    name: Payment
    stereotype: interface
    methods:
      - visibility: +
        name: charge
        params: "amount: Money"
        returns: void
  - id: card
    name: CardPayment
relations:
  - id: card-realizes-payment
    kind: realization
    from: card
    to: payment
```

Every field is listed in [the format of class diagrams](../specs/class-diagram-format.md).
