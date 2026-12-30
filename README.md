<img src="assets/icon/icon.svg" width="96" height="96" alt="">

# Cartouche

A diagram editor for UML class, sequence, state, activity, component, use case and deployment diagrams, entity-relationship diagrams, C4 context and container diagrams, mind maps and flowcharts that are kept in git as small YAML files, next to the code they describe. You draw in the browser or write the YAML, check it on the command line and export a picture. A cartouche is the title block in the corner of a technical drawing: it says what the sheet shows.

[**Website**](https://gravionlabs.github.io/cartouche/) · [**Try it online**](https://gravionlabs.github.io/cartouche/app/) · [**Guide**](docs/guide/README.md) · [**Getting started**](#getting-started) · [**Coding agents**](docs/guide/agents.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/guide/hero-dark.png">
  <img src="docs/images/guide/hero-light.png" alt="A class diagram of a library beside the YAML file it is drawn from, in the Cartouche editor">
</picture>

**Status: early.** The [website](https://gravionlabs.github.io/cartouche/) has the web app as a demo, and the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) carries the desktop app, the VS Code extension and the command. There is no package on npm yet, and the extension is in no marketplace.

## What works today

| Part | What it does |
| :-- | :-- |
| Class diagrams | [file format](docs/specs/class-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output |
| Sequence diagrams | [file format](docs/specs/sequence-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output |
| State diagrams | [file format](docs/specs/state-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/state-diagrams.md) |
| Activity diagrams | [file format](docs/specs/activity-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/activity-diagrams.md) |
| Component diagrams | [file format](docs/specs/component-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/component-diagrams.md) |
| Use case diagrams | [file format](docs/specs/use-case-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/use-case-diagrams.md) |
| Deployment diagrams | [file format](docs/specs/deployment-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/deployment-diagrams.md) |
| Entity-relationship diagrams | crow's foot notation: [file format](docs/specs/er-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output; [guide](docs/guide/er-diagrams.md) |
| C4 diagrams | context and container level: [file format](docs/specs/c4-diagram-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output, and `diff`; [guide](docs/guide/c4-diagrams.md) |
| Mind maps | a topic with branches: [file format](docs/specs/mindmap-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output, and `diff`; web app, desktop app and VS Code extension; [guide](docs/guide/mind-maps.md) |
| Flowcharts | steps, decisions and groups joined by lines: [file format](docs/specs/flowchart-format.md), validation, automatic layout; SVG, PNG, Mermaid, PlantUML and Markdown output, and Mermaid flowcharts are read; web app, desktop app and VS Code extension, with groups and the look of nodes and lines changed on the canvas and in the inspector; [guide](docs/guide/flowcharts.md) |
| Data flow diagrams | external entities, processes, stores and trust boundaries: [file format](docs/specs/data-flow-diagram-format.md), validation, automatic layout, flows across a boundary marked; SVG and PNG output; web app and desktop app |
| Web app | [online](https://gravionlabs.github.io/cartouche/app/) as a demo, or on your machine: draw and edit every kind, see below |
| Desktop app | the editor as a [Tauri app](docs/desktop.md) that opens and saves files directly; installers for macOS, Windows and Linux are on the [release](https://github.com/GravionLabs/cartouche/releases/latest) |
| VS Code | an extension that edits class, sequence, state, activity, component, use case, deployment, entity-relationship and C4 diagrams, mind maps and flowcharts beside their text; [install it from the release](docs/guide/vscode.md) |
| Documentation sites | plugins of remark (Starlight) and markdown-it (VitePress) that draw the diagrams of a page while the site is built; [guide](docs/guide/documentation-sites.md) |
| Command line | `cartouche lint`, `export` and `convert` (YAML and JSON), and `diff`, also for [flowcharts](docs/specs/flowchart-format.md) and for class, sequence, state, activity, component, use case, deployment, entity-relationship and C4 diagrams and mind maps; [usage](packages/cartouche/README.md) |
| Viewer | the read-only element `<cartouche-diagram>` for web pages, with an Angular component; [usage](packages/cartouche/README.md#viewer) |
| Coding agents | a [skill and a Claude Code plugin](docs/guide/agents.md) to write, check and export diagrams |
| Self-hosting | the web app as a [container image](docs/self-hosting.md), `ghcr.io/gravionlabs/cartouche` |

## The editor

- New diagrams from empty ones or from [samples](samples/); open and save YAML files, also open their JSON form.
- Several documents in tabs, each with its own undo and redo; unsaved work is kept as a draft and is open again at the next start.
- In class diagrams: add, move and delete classes and packages, draw relations, and edit everything in the inspector. A class diagram can be [drawn with the keyboard alone](docs/guide/class-diagrams.md#drawing-with-the-keyboard).
- In sequence diagrams: add, reorder and delete participants and messages, work with fragments and notes, rename in place and edit in the inspector.
- In state diagrams: add states, draw transitions, put states into others and edit triggers, guards, actions and activities in the inspector.
- In activity diagrams: add actions, decisions and forks, draw flows and edit names and guards in the inspector.
- In component diagrams: add components, packages and interfaces, put elements into others, draw relations and edit stereotypes in the inspector.
- In use case diagrams: add actors, use cases and systems, put use cases into systems, draw relations and edit them in the inspector.
- In deployment diagrams: add nodes and artifacts, put them into nodes, draw communication paths and dependencies and edit them in the inspector.
- In entity-relationship diagrams: add and move entities, draw relationships with their cardinalities and edit attributes in the inspector.
- In C4 diagrams: add persons, systems, containers and boundaries, move, rename and delete them, drag them into and out of boundaries, draw relations between them with their text, move their ends and delete them, and edit elements and relations in the inspector.
- In mind maps: add children and siblings, rename nodes in place, edit text and color in the inspector, fold branches, search, copy and paste whole branches and delete them; the layout follows the tree.
- In flowcharts: add nodes of seven shapes, draw lines, group nodes and set their text, shape and color in the inspector.
- In data flow diagrams: add external entities, processes, stores and trust boundaries, move, rename and delete them, and see which flows cross a boundary; flows are written in the YAML.
- A source panel with the YAML next to the diagram, a list of problems, and export to SVG, PNG, Mermaid, Markdown and PlantUML.
- Light, dark, high contrast or system theme.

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

## Planned

- the package on npm;
- the VS Code extension in a marketplace.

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

For the command line, build first:

```sh
pnpm build
node packages/cartouche/dist/cli.js lint docs/examples/*.uml.yaml
```

## Self-hosting

`docker compose up -d` builds and runs the web app on your own machine, at `http://localhost:8080`; see [self-hosting](docs/self-hosting.md).

## The site

`pnpm run pages` builds the public site from `docs/` and joins it with the web app into `dist/pages`. The workflow [pages.yml](.github/workflows/pages.yml) publishes it at <https://gravionlabs.github.io/cartouche/> on a push to `main`, while the repository variable `DEPLOY_PAGES` is `true`.

## More

- [Contributing](CONTRIBUTING.md)
- [Architecture decisions](docs/adr/)
- [Security policy](SECURITY.md)

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT license ([LICENSE-MIT](LICENSE-MIT))

at your option.
