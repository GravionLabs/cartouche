# Compare

Cartouche is a visual editor whose files are made to be read and reviewed in git. Other tools are good at other things. This page puts Cartouche next to seven of them.

The statements about other tools were checked in December 2026, each against the page of the tool that it links. "Not stated" means that no such statement was found on the tool's pages, not that the tool cannot do it.

## Cartouche

- **Visual editing:** yes, in the [browser, the desktop app](getting-started.md#draw-a-diagram) and [VS Code](vscode.md), beside the YAML.
- **Stored file:** one [YAML file per diagram](getting-started.md#write-a-diagram); positions are optional.
- **Kinds of diagram:** class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 context and container, [data flow](data-flow-diagrams.md), mind maps and [flowcharts](flowcharts.md); see the [guide](README.md).
- **Checks:** [`cartouche lint`](command-line.md#check) and the list of problems in the editor.
- **Comparison of versions:** [`cartouche diff`](command-line.md#compare), in words or as a picture, also [in pull requests](reviews.md).
- **License:** [MIT](../../LICENSE-MIT) or [Apache-2.0](../../LICENSE-APACHE).

## Mermaid

- **Visual editing:** the syntax needs [no drag-and-drop](https://github.com/mermaid-js/mermaid); [Mermaid Chart](https://mermaid.js.org/ecosystem/mermaid-chart.html), a commercial editor by the creators of Mermaid, edits visually and as text.
- **Stored file:** [text definitions](https://mermaid.js.org/intro/), also as blocks in Markdown.
- **Kinds of diagram:** [many](https://mermaid.js.org/intro/), among them flowchart, sequence, class, state, entity relationship, C4, mind map, Gantt and timeline.
- **Checks:** parsing [reports errors with line and column](https://mermaid.js.org/config/usage.html).
- **Comparison of versions:** as text, where [diffs and reviews work](https://github.com/mermaid-js/mermaid); a comparison of the drawn diagrams is not stated.
- **License:** [MIT](https://raw.githubusercontent.com/mermaid-js/mermaid/develop/LICENSE).

## PlantUML

- **Visual editing:** not stated. It [works as a generator](https://plantuml.com/faq) from text, with limited control over the precise layout.
- **Stored file:** [textual descriptions](https://plantuml.com/).
- **Kinds of diagram:** [UML and others](https://plantuml.com/), such as sequence, class, activity, state, deployment, timing, Gantt, mind map and wireframes.
- **Checks:** [`--check-syntax`](https://plantuml.com/command-line).
- **Comparison of versions:** not stated.
- **License:** [GPL, with builds under LGPL, Apache, Eclipse and MIT licenses](https://plantuml.com/faq).

## D2

- **Visual editing:** not stated.
- **Stored file:** [text in the D2 language](https://d2lang.com/tour/intro/).
- **Kinds of diagram:** diagrams to [document software](https://d2lang.com/tour/design/), among them [sequence diagrams](https://d2lang.com/tour/sequence-diagrams/), [SQL tables](https://d2lang.com/tour/sql-tables/) and [UML classes](https://d2lang.com/tour/uml-classes/); mind maps and Gantt charts are [not planned](https://d2lang.com/tour/design/).
- **Checks:** [`d2 validate`](https://d2lang.com/tour/man/).
- **Comparison of versions:** two versions can be [drawn side by side](https://d2lang.com/tour/version-visualization/) in one diagram that imports both.
- **License:** [MPL-2.0](https://github.com/d2lang/d2).

## LikeC4

- **Visual editing:** of the layout: [manual changes in the VS Code extension, with limited functionality](https://likec4.dev/dsl/views/layout/). The elements are written in its language.
- **Stored file:** [a model written in its own language](https://likec4.dev/), kept in git.
- **Kinds of diagram:** software architecture, as [element, dynamic and deployment views](https://likec4.dev/dsl/views/) of one model.
- **Checks:** [`likec4 validate`](https://likec4.dev/guides/validate-your-model/) finds syntax and semantic errors and manual layouts that no longer match the model.
- **Comparison of versions:** [model diffs](https://likec4.dev/dsl/diff/), named sets of changes written beside the model, can be compared with the model before them; a comparison of two versions of the files is not stated.
- **License:** [MIT](https://github.com/likec4/likec4).

## Structurizr

- **Visual editing:** of the layout only: its [diagram editor does not change the content](https://docs.structurizr.com/server/diagrams/editor).
- **Stored file:** [`workspace.dsl`, and `workspace.json` with the layout](https://docs.structurizr.com/local/workflow).
- **Kinds of diagram:** [the C4 model](https://structurizr.com/): system landscape, context, container, component, dynamic and deployment diagrams of one model.
- **Checks:** [`validate`](https://docs.structurizr.com/validate) and [`inspect`](https://docs.structurizr.com/inspect).
- **Comparison of versions:** its server [keeps earlier versions](https://docs.structurizr.com/server/workspace-versions) to view and revert to; it has [no built-in diff of branches](https://docs.structurizr.com/server/workspace-branches).
- **License:** [Apache-2.0](https://github.com/structurizr/structurizr); the prebuilt binaries of the server [need a license](https://docs.structurizr.com/).

## draw.io

- **Visual editing:** yes, it is an [editor for general diagramming](https://github.com/jgraph/drawio).
- **Stored file:** [`.drawio`, an XML document](https://www.drawio.com/docs/reference/file-format/), which can also be held in an SVG or PNG picture.
- **Kinds of diagram:** [general diagramming, with many types](https://www.drawio.com/docs/diagram-types/), such as UML, entity relationship, C4, BPMN, flowcharts and network diagrams.
- **Checks:** not stated.
- **Comparison of versions:** not stated; with Google Drive, earlier [revisions can be viewed](https://www.drawio.com/docs/integrations/google/google-drive-revision-history/).
- **License:** [Apache-2.0 for the source code, with other terms for icons and templates](https://github.com/jgraph/drawio).

## UMLet

- **Visual editing:** yes, to [draw UML diagrams](https://www.umlet.com/), with the text of an element edited in a panel.
- **Stored file:** [`.uxf`, an XML dialect](https://github.com/umlet/umlet/blob/master/umlet-vscode/README.md).
- **Kinds of diagram:** [UML](https://www.umlet.com/): class, use case, sequence, state, deployment and activity diagrams.
- **Checks:** not stated.
- **Comparison of versions:** not stated.
- **License:** [GPL-3.0](https://github.com/umlet/umlet).

## When another tool fits better

- **Mermaid**, when a diagram is to be a few lines in a Markdown page that [GitHub, GitLab and others draw themselves](https://mermaid.js.org/intro/), or when you need a kind that Cartouche does not have, such as a [Gantt chart or a timeline](https://mermaid.js.org/intro/).
- **LikeC4**, when you describe a whole architecture as one model and want [many views of it](https://likec4.dev/dsl/views/), with [your own element types and any depth of nesting](https://github.com/likec4/likec4), to [explore interactively](https://likec4.dev/).
- **draw.io**, when you want a [general diagram editor](https://github.com/jgraph/drawio), or need [network, BPMN or other diagrams](https://www.drawio.com/docs/diagram-types/) that Cartouche does not have.

## What Cartouche does not do

- It has no free-form drawing: only the kinds above, each with its own elements.
- It does not build many views from one model: each file is one diagram.
- Its C4 diagrams stop at context and container level.
- It reads no D2, LikeC4, Structurizr, draw.io or UMLet files. From other tools it [reads some kinds of Mermaid](command-line.md#mermaid) and, of PlantUML, [class diagrams](command-line.md#plantuml).
- GitHub does not draw its files by itself; commit the exported picture, and let a [workflow check it](reviews.md).
- It is not on npm, and its VS Code extension is in no marketplace.
