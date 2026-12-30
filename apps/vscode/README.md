# Cartouche

Edit UML class, sequence, state, activity, component, use case and deployment diagrams (`*.uml.yaml`), entity-relationship diagrams (`*.er.yaml`),
C4 context and container diagrams (`*.c4.yaml`), mind maps (`*.mindmap.yaml`), flowcharts (`*.flow.yaml`) and data flow diagrams (`*.dfd.yaml`) that are kept as YAML files, as diagrams, next to the text.

![A class diagram in the Cartouche editor with its YAML source beside it](https://raw.githubusercontent.com/GravionLabs/cartouche/main/docs/images/guide/hero-light.png)

*The editor, here in the web app.*

- A `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file opens as a diagram. The file stays a text document of VS Code, so undo, redo and saving work as
  usual, and you can show the text instead or beside the diagram.
- **Cartouche: New Diagram…** starts a diagram.
- **Cartouche: Class Diagram from Code…** draws the types of a folder or of `*.cs` files.
- **Cartouche: Import Diagram…** and **Import as Diagram** in the context menu of the Explorer draw files of Mermaid,
  PlantUML, SQL, DBML and Docker Compose as new diagrams; the files are not changed.
- **Cartouche: Export Diagram…** writes SVG, PNG and the other formats of the kind of diagram.
- The context menu of a diagram file in the Explorer shows it as a diagram or as text and exports it.
- Findings of the open files show in the Problems panel; this needs nothing else.
- The JSON form of a diagram, `*.uml.json`, `*.er.json`, `*.c4.json`, `*.mindmap.json`, `*.flow.json` and `*.dfd.json`, opens as text. It is completed and checked against the
  schema by VS Code itself, and its findings show in the Problems panel too.
- With the [YAML extension of Red Hat](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml)
  (`redhat.vscode-yaml`), which you install yourself, the YAML is also checked against the schema of the format. Without
  it there is no schema check.
- The Markdown preview draws ```` ```uml ````, ```` ```er ````, ```` ```c4 ````, ```` ```mindmap ````, ```` ```flow ```` and ```` ```dfd ```` fences and image links to `*.uml.yaml`, `*.er.yaml`,
  `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and `*.dfd.yaml` files.

The setting `cartouche.defaultView` decides whether a file opens as a diagram or as text.

## Install

Search for **Cartouche** in the Extensions view, or install `gravionlabs.cartouche-vscode`; it needs VS Code 1.100
or newer. A version 0.x is a pre-release, so choose **Install Pre-Release Version** or run:

```sh
code --install-extension gravionlabs.cartouche-vscode --pre-release
```

Where your editor's store does not list it, download `cartouche-vscode-<version>.vsix` from the
[latest release](https://github.com/GravionLabs/cartouche/releases/latest) and run
`code --install-extension cartouche-vscode-<version>.vsix`, or choose **Install from VSIX…** in the Extensions view.

To make the file yourself, run this in a clone of the repository (Node.js 26 and pnpm); it is written to
`apps/vscode/vsix/`:

```sh
pnpm install
pnpm --filter cartouche-vscode package <version>
```

## License

MIT or Apache-2.0, at your option. The source is at <https://github.com/GravionLabs/cartouche>.
