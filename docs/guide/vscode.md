# Cartouche in VS Code

The VS Code extension opens class, sequence, state, activity, component, use case and deployment diagrams (`*.uml.yaml`), entity-relationship diagrams (`*.er.yaml`), [C4 context and container diagrams](../specs/c4-diagram-format.md) (`*.c4.yaml`), [mind maps](../specs/mindmap-format.md) (`*.mindmap.yaml`), [flowcharts](../specs/flowchart-format.md) (`*.flow.yaml`) and [data flow diagrams](../specs/data-flow-diagram-format.md) (`*.dfd.yaml`) as diagrams, next to the text. The file stays a normal text document of VS Code, so save, undo, redo, git and "Reopen Editor With" work as always.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/vscode-beside-text-dark.png">
  <img alt="VS Code with a class diagram of the observer pattern on the left and its YAML on the right" src="../images/guide/vscode-beside-text-light.png">
</picture>

## Install

Install [Cartouche from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=gravionlabs.cartouche-vscode), either

- in VS Code: search for **Cartouche** in the Extensions view and choose **Install**, or
- in a terminal: `code --install-extension gravionlabs.cartouche-vscode`.

It needs VS Code 1.100 or newer. VS Code updates an extension from the Marketplace by itself.

Without the Marketplace, download `cartouche-vscode-<version>.vsix` from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) and run `code --install-extension cartouche-vscode-<version>.vsix`, or choose **Install from VSIX…** in the "…" menu of the Extensions view. A file is not updated by itself: install the newer one over the old one.

To remove it, uninstall "Cartouche" in the Extensions view.

## Restricted Mode and virtual workspaces

The extension works in full in a folder that you have not trusted ([Restricted Mode](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust)), and no setting is restricted there. It runs no code of the folder, starts no process and asks no network. It reads the files you open, also from a [reference](#follow-a-reference), the files that the references of an open diagram name, to say in [Problems](#problems) whether they are sequence diagrams (also outside the workspace, if the path leads there), the C# files you make a [class diagram](#class-diagram-from-code) from, the files you [import](#import-files-of-other-tools), and the diagram files inside the workspace that a Markdown preview links to, and it writes only what you edit, create or export.

In a [virtual workspace](https://code.visualstudio.com/api/extension-guides/virtual-workspaces), whose files are not on a disk, as a repository opened from GitHub without a clone, the support is limited:

- **Works:** diagrams open and can be edited where VS Code can write the file, **New Diagram…**, **Open diagram** of a [reference](#follow-a-reference), **Class Diagram from Code…** and the [import](#import-files-of-other-tools) of files of other tools (the files are read through VS Code), **Export Diagram…**, the [Problems](#problems) panel, and fenced diagrams in the Markdown preview.
- **Does not work:** the Markdown preview draws no linked diagram file.

## Edit beside the text

Open a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file, or start one with **Cartouche: New Diagram…** (also in the context menu of a folder in the Explorer). The diagram opens first; the buttons at the top right of the editor switch to the text or open it to the side. Diagram and text show the same document: a change in one is in the other at once, and one change in the diagram is one undo step. Draw as in the editor in the browser: see [class diagrams](class-diagrams.md), [sequence diagrams](sequence-diagrams.md), [entity-relationship diagrams](er-diagrams.md), [C4 diagrams](c4-diagrams.md), [mind maps](mind-maps.md), [flowcharts](flowcharts.md), [data flow diagrams](../specs/data-flow-diagram-format.md) and the [keyboard shortcuts](shortcuts.md). The diagram follows the color theme of VS Code.

A document that VS Code cannot write, such as the old side of a change in Source Control or an entry of the Timeline, is only shown: [view mode](shortcuts.md#view-mode) stays on, nothing can be added, moved or removed, and there is no inspector. A sequence diagram can still be [walked through](shortcuts.md#walking-through-a-sequence-diagram).

## Follow a reference

A [reference of a sequence diagram](sequence-diagrams.md#references) can name the file of another diagram. **Open diagram** in the inspector opens it as a diagram in a tab of VS Code, or shows that tab when it is open. It opens only what a reference may lead to:

- The path starts at the folder of the diagram that holds the reference, and is written with `/`.
- It stays inside the workspace folder that holds the diagram. Without one, the file has to be in the folder of the diagram or below it.
- It names a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file; the JSON form is not opened.
- No folder or file on the way from there is a symbolic link.

When the file is missing or refused, a message below the entry names the path and says why. A diagram that was never saved has no entry.

## Problems

The findings of the open files are in the **Problems** panel, on their lines; they are those of [`cartouche lint`](command-line.md#check), and they are checked while you type. Those on [the file of a reference](command-line.md#the-file-of-a-reference) follow when that file is created, changed, renamed or deleted; a diagram that was never saved, or one beside which VS Code cannot read, has none. A file that cannot be read as a diagram is listed there too. The JSON form of a diagram, `*.uml.json`, `*.er.json`, `*.c4.json`, `*.mindmap.json`, `*.flow.json` and `*.dfd.json`, is listed in the same way while its text is open; it opens as text, not as a diagram.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/vscode-problems-dark.png">
  <img alt="The YAML of a class diagram above the Problems panel, which lists an unknown class in a relation as an error and a class name used twice as a warning" src="../images/guide/vscode-problems-light.png">
</picture>

For completion and validation against the schema while you edit the text, also install the [Red Hat YAML extension](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml); Cartouche contributes the schema for it. The JSON form needs no other extension: VS Code completes and checks it against the same schema.

## Commands

All are in the Command Palette, under "Cartouche". The context menu of a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file in the Explorer offers **Show as Diagram**, **Show as Text** and **Export Diagram…** for that file; that of a file of another tool offers [**Import as Diagram**](#import-files-of-other-tools).

| Command | Id | Does |
| :-- | :-- | :-- |
| **New Diagram…** | `cartouche.newDiagram` | asks for the kind and the file, writes an empty diagram and opens it |
| **Class Diagram from Code…** | `cartouche.classDiagramFromCode` | opens the class diagram of C# code as a new document, see [Class diagram from code](#class-diagram-from-code) |
| **Import Diagram…** | `cartouche.importDiagram` | asks for the format and then for the files, see [Import files of other tools](#import-files-of-other-tools) |
| **Import Mermaid…**, **Import PlantUML…**, **Import SQL…**, **Import DBML…**, **Import Docker Compose…** | `cartouche.import.mermaid`, `cartouche.import.plantuml`, `cartouche.import.sql`, `cartouche.import.dbml`, `cartouche.import.compose` | asks for files of this format and opens each as a new diagram |
| **Import as Diagram** (in the context menu of the Explorer only) | `cartouche.importFile` | opens the selected files of other tools as new diagrams, see [Import files of other tools](#import-files-of-other-tools) |
| **Show as Text** | `cartouche.showText` | replaces the diagram with the text |
| **Show as Diagram** | `cartouche.showDiagram` | replaces the text with the diagram |
| **Open Text to the Side** | `cartouche.openTextToSide` | opens the text beside the diagram |
| **Open Diagram to the Side** | `cartouche.openDiagramToSide` | opens the diagram beside the text |
| **Export Diagram…** | `cartouche.export` | writes the diagram in another format, see [Exports](#exports) |

### Ids

A command has the id of the table. The editor that shows a diagram has the id `cartouche.diagram`. These ids [stay in every 1.x](stability.md#what-stays-in-1x).

A key for a command goes into `keybindings.json` (**Preferences: Open Keyboard Shortcuts (JSON)**). This one shows the text of the diagram you are in:

```jsonc
[
  {
    "key": "ctrl+alt+t",
    "command": "cartouche.showText",
    "when": "activeCustomEditorId == cartouche.diagram"
  }
]
```

`workbench.editorAssociations` in `settings.json` says which editor VS Code opens a file with. This one names Cartouche for `*.uml.yaml` files, for when something else opens them:

```jsonc
{
  "workbench.editorAssociations": {
    "*.uml.yaml": "cartouche.diagram"
  }
}
```

To open diagram files as text, use [`cartouche.defaultView`](#settings).

## Class diagram from code

**Cartouche: Class Diagram from Code…** draws the types of C# code. Choose it in the context menu of a folder or of one or more `*.cs` files in the Explorer, or in the Command Palette, which asks for a folder.

- A folder is read with its subfolders, without `bin/`, `obj/`, `node_modules/`, folders with a leading dot, generated files (`*.g.cs`, `*.designer.cs`) and symbolic links, up to 2,000 files; a file above 2 MB is left out. These are the limits of [`cartouche import`](command-line.md).
- The diagram opens as an untitled `<name>.uml.yaml`, named after the folder or the first file. Nothing is written until you save it; saving writes it into that folder, or beside that file. If a file or an open document of that name exists there, the name gets a number, as `shop-2.uml.yaml`.
- What is missing from the diagram is listed in the **Output** panel under "Cartouche", as `path:line: message`.
- With no type, or more than 200 types, no document opens. Choose fewer files or folders.
- The progress notification can cancel the reading.

The code is only read, never run, and stays on your machine.

## Import files of other tools

Cartouche draws a diagram from a file of another tool, by the rules of [`cartouche convert`](command-line.md):

| Format | Files | Becomes |
| :-- | :-- | :-- |
| Mermaid | `*.mmd`, `*.mermaid` | by the content: a [class](class-diagrams.md), [sequence](sequence-diagrams.md), [state](state-diagrams.md) or [entity-relationship diagram](er-diagrams.md), a [mind map](mind-maps.md) or a [flowchart](flowcharts.md) |
| PlantUML | `*.puml`, `*.plantuml` | a class or sequence diagram |
| SQL | `*.sql` | an [entity-relationship diagram](er-diagrams.md) |
| DBML | `*.dbml` | an entity-relationship diagram |
| Docker Compose | names that end in `compose.yaml` or `compose.yml`, also with something in between, as `compose.dev.yml` | a [deployment diagram](deployment-diagrams.md) |

Right-click one or more such files in the Explorer and choose **Import as Diagram**. In the Command Palette, **Cartouche: Import Mermaid…** and the command of each other format ask for the files, of whose names only the last ending has to be one of the format; **Cartouche: Import Diagram…** asks for the format first. Its list has C# too, which runs [Class Diagram from Code…](#class-diagram-from-code). A Mermaid block in a Markdown file is not read here; `cartouche convert` does that.

- Each file opens as an untitled diagram beside it, named after it with the ending of its kind, as `shop.er.yaml` for `shop.sql`. Nothing is written until you save it, and the file you imported is never changed. If a file or an open document of that name exists, the name gets a number, as `shop-2.er.yaml`.
- What is left out is listed in the **Output** panel under "Cartouche", with the path of the file.
- A file that cannot be read gives an error with file, line and column, and a file that no importer reads is named too. The other selected files are still imported.

## Settings

| Setting | Values | Does |
| :-- | :-- | :-- |
| `cartouche.defaultView` | `diagram` (default), `text` | what a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file opens as |

With `text`, a diagram that you open with "Open With" while the file is not open yet, and a diagram tab restored after a restart, show the text first.

## Exports

To paste a picture of the diagram into another program, right-click the canvas or an element and choose **Copy picture**. It puts a PNG in the light colors on the clipboard, that of the selection when there is one. When the clipboard refuses it, the editor says that it was not copied.

**Cartouche: Export Diagram…** asks for the format (SVG, PNG, Mermaid, PlantUML, Markdown or JSON) and then where to save the file. It exports the document as it is in VS Code, also with unsaved changes; SVG and PNG use the light colors. The Markdown page shows the picture as `<name>.svg` next to it, so export the SVG under the same name; that of a mind map is a nested list without a picture.

## Markdown preview

The Markdown preview of VS Code draws a diagram from a fenced block with the language `uml`, `er`, `c4`, `mindmap`, `flow` or `dfd`, or from an image link to a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file:

````markdown
```uml
kind: class-diagram
version: 1
name: Order lines
classes:
  - id: order
    name: Order
```

![sign in](sign-in.uml.yaml)
````

A link that starts with `/` is seen from the workspace folder. Only files inside the workspace are read, and a changed file is drawn once it is saved. A Starlight or VitePress site draws the same blocks and links with [a plugin](documentation-sites.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/vscode-markdown-preview-dark.png">
  <img alt="A Markdown file beside its preview, which draws a class diagram from a fenced block and a sequence diagram from a linked file" src="../images/guide/vscode-markdown-preview-light.png">
</picture>
