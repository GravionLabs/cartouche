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

## Draw a diagram

Open the [online demo](https://gravionlabs.github.io/cartouche/app/) or the desktop app.

1. Choose **New…**, then **Empty** class diagram.
2. Choose **Add class** in the toolbar below the canvas, twice. Double-click a name to change it.
3. Drag from the dot of one class to the other and choose the kind of the relation.
4. **Save** writes the file. Chrome, Edge and the desktop app write it in place; other browsers download a copy.

## Write a diagram

One `*.uml.yaml` file holds one UML diagram; an [entity-relationship diagram](er-diagrams.md) is a `*.er.yaml` file, a [C4 diagram](c4-diagrams.md) a `*.c4.yaml` file, a [mind map](mind-maps.md) a `*.mindmap.yaml` file, a [flowchart](flowcharts.md) a `*.flow.yaml` file and a [data flow diagram](data-flow-diagrams.md) a `*.dfd.yaml` file. Save this as `shop.uml.yaml`:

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

## Where to go next

- [The editor](editor.md): the window, the explorer, the command palette and more.
- Your kind of diagram, listed in the [guide](README.md), and its samples under **New…**.
- [Keyboard shortcuts](shortcuts.md): draw without the mouse.
- [Command line](command-line.md): check, export and compare diagrams.
