<img src="assets/icon/icon.svg" width="96" height="96" alt="Cartouche">

# Draw diagrams. Review them like code.

An open-source visual editor that keeps each diagram as a YAML file in git.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/guide/hero-dark.png">
  <img src="docs/images/guide/hero-light.png" alt="A class diagram of a library beside the YAML file it is drawn from, in the Cartouche editor">
</picture>

[**Website**](https://gravionlabs.github.io/cartouche/) · [**Guide**](docs/guide/README.md) · [**Compare with other tools**](docs/guide/compare.md)

## Try it and install it

[**Try it online**](https://gravionlabs.github.io/cartouche/app/), or take what you need from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest):

| Part | How |
| :-- | :-- |
| Desktop app | [installers](docs/guide/install.md#desktop-app) for macOS, Windows and Linux |
| VS Code | [install the extension](docs/guide/install.md#vs-code-extension) from the release |
| Command line | [`cartouche`](docs/guide/install.md#command-line): `lint`, `export`, `convert` and `diff` |
| Container image | [the web app on your machine](docs/self-hosting.md), `ghcr.io/gravionlabs/cartouche` |

It is at an early stage: there is no package on npm yet. The extension is in the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=gravionlabs.cartouche-vscode). [What stays stable](docs/guide/stability.md) says what you can rely on from 1.0 on.

## Diagrams

Cartouche draws [class](docs/guide/class-diagrams.md) (also [from C# code](docs/guide/class-diagrams-from-code.md)), [sequence](docs/guide/sequence-diagrams.md), [state](docs/guide/state-diagrams.md), [activity](docs/guide/activity-diagrams.md), [component](docs/guide/component-diagrams.md), [use case](docs/guide/use-case-diagrams.md), [deployment](docs/guide/deployment-diagrams.md), [entity-relationship](docs/guide/er-diagrams.md) and [C4 diagrams](docs/guide/c4-diagrams.md), [data flow diagrams](docs/guide/data-flow-diagrams.md), [mind maps](docs/guide/mind-maps.md) and [flowcharts](docs/guide/flowcharts.md). The [guide](docs/guide/README.md) says what the editor does with each, and how to [review](docs/guide/reviews.md) diagrams in a pull request, put them on [documentation sites](docs/guide/documentation-sites.md), let [coding agents](docs/guide/agents.md) write them or [show them on a web page](packages/cartouche/README.md#viewer).

## The file format

One file holds one diagram, for example a `*.uml.yaml` file:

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

Positions are optional: a class without one is placed by the automatic layout. All fields are described in the [format of class diagrams](docs/specs/class-diagram-format.md), beside the formats of the other kinds; [order-domain.uml.yaml](docs/examples/order-domain.uml.yaml) is a larger example.

## Setup from source

You need Node.js 26 and [pnpm](https://pnpm.io/installation).

```sh
git clone https://github.com/GravionLabs/cartouche.git
cd cartouche
pnpm install
pnpm start
```

The web app is then served at `http://localhost:4200`. For the command line, build first:

```sh
pnpm build
node packages/cartouche/dist/cli.js lint docs/examples/*.uml.yaml
```

[Contributing](CONTRIBUTING.md) has the other commands. See also the [architecture decisions](docs/adr/) and the [security policy](SECURITY.md).

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT license ([LICENSE-MIT](LICENSE-MIT))

at your option.
