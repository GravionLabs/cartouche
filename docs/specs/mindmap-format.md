# Format of mind maps, version 1

The command [`cartouche`](../guide/command-line.md) checks, exports, converts and compares mind maps (`lint`, `export`, `convert`, `diff`) and the viewer shows them. The web app, the desktop app and the [VS Code extension](../guide/vscode.md) [open and edit them](#in-the-editor). Model, reader, writer, [findings](#validation), edits, [layout and drawing](#layout-and-drawing) and the [text exports](#text-exports) are in `packages/mindmap/`.

A mind map is one YAML file named `*.mindmap.yaml`; for exchange it can also be [JSON](#json). It has one topic in the middle, the `root`, with branches that lie in one another as the file nests them ([ADR 0018](../adr/0018-mind-maps.md)). There are no positions, which follow from the tree, and no relations across branches. Which branches are folded belongs to the view and is not stored. The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [mindmap.schema.json](mindmap.schema.json) describes the same fields for editors.

```yaml
kind: mindmap
version: 1
name: Product launch
description: What is left to do before the release.
root:
  id: launch
  text: Product launch
  children:
    - id: marketing
      text: Marketing
      color: blue
      children:
        - id: site
          text: Website
        - id: news
          text: Announcement
    - id: support
      text: Support
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](mindmap.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/mindmap.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `mindmap` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `root` | yes | a node |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

A new mind map has a root whose text is its name. Later the two are independent.

### Node

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `text` | yes | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `children` | no | list of nodes, in their order |

### Notes and frames

The list `annotations` holds notes with a line to an element, and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | yes | the `id` of the node its line leads to |
| `color` | no | as for a node |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for a node |
| `around` | yes | list of the `id`s of nodes, at least one |

A note here always leads to an element and is placed automatically, as the elements are: one without `to` or with a `position` is refused at reading. A frame has no position and no size either. A note or frame cannot name another one.

```yaml
kind: mindmap
version: 1
name: Product launch
root:
  id: launch
  text: Product launch
  children:
    - id: marketing
      text: Marketing
    - id: support
      text: Support
annotations:
  - id: who-writes
    type: note
    text: Who writes the texts?
    to: marketing
  - id: first-week
    type: frame
    name: First week
    color: teal
    around:
      - marketing
```

The picture shows a note as a small card with a line to its node, beside it or, without room there, below the map; it covers no node. A frame is a colored border behind its nodes, with its name above them, or below them where another text stands above; it encloses the nodes it names, not their branches. Notes and frames move no node, and the picture grows for them. A note whose `to` is unknown stands below the map without a line; an unknown `id` in `around` is left out, and a frame without a known node is not drawn. Where nodes are folded, a note of a hidden node and a frame around hidden nodes alone are not placed; a frame around some hidden nodes encloses the others.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Layout and drawing

Where the nodes lie follows from the tree alone, so the same map always gives the same picture.

- The root is in the middle. The first of its children are on the right, the others on the left, split where the heights of the two sides differ least; of two equal splits the one with more on the right. Each side shows its branches from top to bottom in the order of the file.
- A branch grows away from the root. A text keeps its line breaks, and a line longer than 32 characters is broken at a space, a longer word within. Blank lines before and after a text are not shown.
- A branch has its `color`, else that of its nearest ancestor that has one, the root included, else one of the eight named colors by its place under the root, in the order of their table above.
- The layout can leave out the branches of folded nodes and marks those nodes. Which side a branch is on follows from the whole tree, so folding never moves one across. The picture as SVG shows everything, in a light or a dark theme.

## Depth

A tree has at most **49 levels of branches** below the root: the children of the root are the first level, their children the second. The limit follows from the one of every Cartouche document, at most 100 mappings and lists inside one another (ADR 0002, rule 14): each level takes two, the list `children` and the node in it. A deeper file is refused with the message that it is nested more than 100 levels deep. A node of the 49th level cannot have a `children` list, not even an empty one.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `root.children[2].text`.
- The `id` of a node, note or frame is unique in the whole document. The JSON Schema cannot say this, nor the limit of the depth.
- A note without `to`, or with an empty one, and one with a `position` are errors. Whether `to` and `around` name a node that exists is a matter of [validation](#validation).
- An optional text that is empty is the same as an absent one. A required text must not be empty.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Validation

A mind map that can be read may still have mistakes. They are findings: they name the node, note or frame by its `id` and the place in the document by its path, and they never stop a mind map from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| the `text` of a node is empty or only white space | warning | `empty-text` | `text` of the node, e.g. `root.children[0].text` |
| two children of one node have the same text | warning | `duplicate-sibling-text` | `text` of each but the first |
| `to` of a note is no node | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no node | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names a node more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

A file cannot hold a text without any character, which is refused at [reading](#reading). Texts are compared exactly, so `Site` and `site` are two texts; blank texts are reported as empty only. The findings are in the order of the file.

## Writing

The same mind map always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so is an empty list `children` or `annotations`. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A mind map can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.mindmap.yaml`; a tool that writes a JSON copy names it `*.mindmap.json`.

```json
{
  "kind": "mindmap",
  "version": 1,
  "name": "Trip",
  "root": {
    "id": "root",
    "text": "Trip"
  }
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## In the editor

The [guide to mind maps](../guide/mind-maps.md) shows this with pictures.

The canvas shows what the SVG shows; a node has no position of its own. Dragging a node, or `Alt` with an arrow key, moves it with its branch to another parent or to another place among its siblings; the central topic stays. The selected node has buttons that add a child and a sibling after it (the root has no sibling); the new node is selected and its text is typed at once. A node is renamed in place with a double click or F2, and Delete removes it with its branch; the root cannot be deleted. The inspector edits the text and color of a node, the color of several, and with nothing selected the name and description of the map, which are also on the card over the canvas. There is no layout menu.

A node with children is folded and unfolded with the button beside it or with `.`; folded it shows how many nodes it hides. Folding belongs to the view: the file, the undo history and the exports do not know it. The search finds nodes by their text and unfolds what hides a hit. Copy, cut, paste and duplicate take whole branches; the copies get new ids, and paste adds them below the selected node.

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json) (`<name>.mindmap.json`). Mermaid is [read back](#reading-mermaid), PlantUML and Markdown are not. In all three, the text of a node is on one line: line breaks and other runs of white space become one space, and characters that would be read as syntax are escaped. A text of only spaces stays a node with a space.

### Mermaid

A [`mindmap`](https://mermaid.js.org/syntax/mindmap.html) with the root and all branches in their order, indented by two spaces for each level. Nodes are named `n0`, `n1`, … and are boxes. The name of the mind map, its description, the ids and the colors are left out.

### Reading Mermaid

A `mindmap` in a `*.mmd` or `*.mermaid` file is read into a new mind map, as Mermaid reads it:

- The indentation of a node is the number of white space characters before it; a tab counts as one. A node is a branch of the last node before it that is indented less. The first node is the root; another node that is not indented more than it is an error. So is a tree of more than 49 levels of branches.
- A node is its text, or a shape around it, with or without a name in front: `[…]`, `(…)`, `((…))`, `))…((`, `)…(`, `{{…}}`. The name in front of a shape is left out. `<br>` breaks a line, with a shape or without one; a node without a shape that is only `<br>` stays a node with a space that does not break. A text in quotes may hold the characters of shapes; in a shape it may run over several lines, which stay lines of the node. Mermaid's entity codes, such as `#35;`, become their characters.
- Mermaid draws every text as Markdown, not only one in ``"`…`"``. The marks of emphasis (`*`, `**`, `_`, `__`) are left out where CommonMark reads them as such; `snake_case`, `2 * 3`, an escaped `\*`, code in backticks and an entity code such as `#42;` keep their characters. Other Markdown stays as it is written.
- A text of only spaces in quotes stays a node with a space that does not break.
- Shapes, `::icon(…)`, `:::classes`, the marks of emphasis and directives and settings are left out; each of these is named once in a notice. Of the frontmatter only the title is kept, as the name of the mind map; without one it is that of the file.

The nodes get the ids `n0`, `n1`, … in the order of the text. There are no colors and there is no description.

### PlantUML

A [mind map](https://plantuml.com/mindmap-diagram) between `@startmindmap` and `@endmindmap` with the name as title, and the root and all branches in their order, with one more `*` for each level. A color that the file sets on a node, or else on its nearest ancestor, is the background of its box; a named color is written as the `#rrggbb` that Cartouche draws it in. The description is a `'` comment.

Left out without a comment are the ids, the colors that the picture gives a branch by its place under the root, and the sides: PlantUML draws all branches to the right of the root, where Cartouche puts a part of them to its left.

### Markdown

The name as heading, the description and the tree as a nested list with the root at the top. There is no picture; ids and colors are left out.
