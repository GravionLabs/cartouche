<img src="assets/icon/icon.svg" width="96" height="96" alt="">

# Cartouche

A UML diagram editor for class and sequence diagrams that are kept in git as small YAML files, next to the code they describe. It is planned for the web, VS Code and the desktop. A cartouche is the title block in the corner of a technical drawing: it says what the sheet shows.

[**Website**](https://gravionlabs.github.io/cartouche/) · [**Try the editor**](https://gravionlabs.github.io/cartouche/app/) · [**Guide**](docs/guide/README.md)

**Status: early.** The web app creates, opens, shows and saves class and sequence diagrams. In a class diagram you can move and delete classes and packages, in a sequence diagram reorder and delete participants and messages, put messages into fragments or take them out, and add and remove notes. In a class diagram you can also draw relations, and edit everything in the inspector: classes with their members, relations, packages and the diagram. In a sequence diagram you can also add participants, draw messages from lifeline to lifeline or with a plus between two rows, rename in place with F2, and edit participants, messages, fragments and notes in the inspector. The file formats and much of the logic behind the editor exist and are tested.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/guide/class-inspector-dark.png">
  <img src="docs/images/guide/class-inspector-light.png" alt="A class diagram in the editor, with the inspector of the class Order">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/guide/sequence-fragment-dark.png">
  <img src="docs/images/guide/sequence-fragment-light.png" alt="A sequence diagram in the editor, with loop, alt and opt fragments">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/guide/source-panel-dark.png">
  <img src="docs/images/guide/source-panel-light.png" alt="A class diagram next to its YAML in the source panel">
</picture>

## What works today

| Part | State |
| :-- | :-- |
| Class diagrams | [file format](docs/specs/class-diagram-format.md), reading and writing, validation, automatic layout, edits of the model, Mermaid and Markdown output |
| Sequence diagrams | [file format](docs/specs/sequence-diagram-format.md), reading and writing, validation |
| Editor | a canvas, document tabs with undo and redo for each document, a source panel, and the editors of class and sequence diagrams |
| Web app | [online](https://gravionlabs.github.io/cartouche/app/) and local: new, open and save class and sequence diagrams, with a light, dark or system theme |

The logic is in packages of this repository; nothing is published to a package registry.

## Planned

- SVG output;
- a command line to check and export diagrams;
- a VS Code extension and a desktop app.

The work is tracked in [Epic #1](https://github.com/GravionLabs/cartouche/issues/1).

## The class diagram format

One `*.uml.yaml` file holds one diagram:

```yaml
kind: class-diagram
version: 1
name: Order domain
classes:
  - id: order
    name: Order
    attributes:
      - visibility: "-"
        name: total
        type: Money
    methods:
      - visibility: +
        name: checkout
        returns: void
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

Positions are optional: a class without one is placed by the automatic layout. All fields are described in the [format of class diagrams](docs/specs/class-diagram-format.md); [order-domain.uml.yaml](docs/examples/order-domain.uml.yaml) is a larger example.

## Getting started

You need Node.js 26 and [pnpm](https://pnpm.io/installation).

```sh
git clone https://github.com/GravionLabs/cartouche.git
cd cartouche
pnpm install
pnpm start
```

The web app is then served at `http://localhost:4200`.

## Self-hosting

`docker compose up -d` builds and runs the web app on your own machine, at `http://localhost:8080`; see [self-hosting](docs/self-hosting.md).

## The site

`pnpm run pages` builds the public site from `docs/` and joins it with the web app into `dist/pages`.

## More

- [Contributing](CONTRIBUTING.md)
- [Architecture decisions](docs/adr/)
- [Security policy](SECURITY.md)

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT license ([LICENSE-MIT](LICENSE-MIT))

at your option.
