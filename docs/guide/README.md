# Guide

Cartouche keeps diagrams as small YAML files in git. Draw them in the editor in the browser, or write the files by hand; the `cartouche` command checks and draws them. It is at an early stage, and nothing is published to a package registry yet.

## Start

- [Getting started](getting-started.md): try the editor, install it, write a diagram and check it.
- [Install](install.md): the desktop app, the VS Code extension, the command and the container image.
- [Compare](compare.md): Cartouche next to other diagram tools, and when another one fits better.
- [What stays stable](stability.md): what a 1.x keeps, what may change, and which versions get fixes.

## Diagrams

- [Class diagrams](class-diagrams.md): draw and edit them.
- [Class diagrams from code](class-diagrams-from-code.md): the C# code of a project, on the command line, in the web app and in VS Code.
- [Sequence diagrams](sequence-diagrams.md): participants, messages, fragments and notes.
- [State diagrams](state-diagrams.md): states, also inside others, transitions and exports.
- [Activity diagrams](activity-diagrams.md): actions, decisions, forks and joins, and exports.
- [Component diagrams](component-diagrams.md): components, packages, interfaces and their relations.
- [Use case diagrams](use-case-diagrams.md): actors, use cases, systems and the four relations.
- [Deployment diagrams](deployment-diagrams.md): nodes, artifacts and how they are connected.
- [Entity-relationship diagrams](er-diagrams.md): entities, cardinalities and exports.
- [C4 diagrams](c4-diagrams.md): a system's context and containers, and when to take them.
- [Mind maps](mind-maps.md): topics and branches, typing, dragging, folding and exports.
- [Flowcharts](flowcharts.md): steps, decisions and groups, Mermaid, exports, and when to take an activity diagram.
- [Data flow diagrams](data-flow-diagrams.md): elements, flows and trust boundaries, and when to take a C4 diagram.
- [Notes and frames](notes-and-frames.md): annotate a diagram of any kind.
- [Samples](https://gravionlabs.github.io/cartouche/samples/): example diagrams, to look at and to open in the editor.

## Editor

- [The editor](editor.md): the window, the explorer, the command palette, printing and drafts.
- [VS Code](vscode.md): edit diagrams beside their text.
- [Keyboard shortcuts](shortcuts.md): the keys of the editor.
- [Accessibility](accessibility.md): what is checked and what does not work yet.

## Automate

- [Command line](command-line.md): check, export and convert diagrams.
- [Reviews of diagrams](reviews.md): lint, check exports and see the changes of a pull request as pictures.
- [Coding agents](agents.md): let an agent write the diagrams.
- [Documentation sites](documentation-sites.md): draw diagrams on the pages of a Starlight or VitePress site.
- [The viewer](viewer.md): show a diagram read-only on a web page or in an Angular app.

## Reference

- [Lint rules](lint-rules.md): every code of the checks with its severity and one sentence.
- [Class diagram format](../specs/class-diagram-format.md): the fields of classes, members, relations and packages.
- [Sequence diagram format](../specs/sequence-diagram-format.md): the fields of participants, messages, fragments and notes.
- [State diagram format](../specs/state-diagram-format.md): the fields of states and transitions.
- [Activity diagram format](../specs/activity-diagram-format.md): the fields of actions, decisions, forks and the flows between them.
- [Component diagram format](../specs/component-diagram-format.md): the fields of components, packages, interfaces and relations.
- [Use case diagram format](../specs/use-case-diagram-format.md): the fields of actors, use cases, systems and relations.
- [Deployment diagram format](../specs/deployment-diagram-format.md): the fields of nodes, artifacts and connections.
- [Entity-relationship diagram format](../specs/er-diagram-format.md): the fields of entities, attributes and relationships.
- [C4 diagram format](../specs/c4-diagram-format.md): the fields of people, systems, containers and relations.
- [Mind map format](../specs/mindmap-format.md): the fields of topics and branches.
- [Flowchart format](../specs/flowchart-format.md): the fields of steps, decisions, groups and connections.
- [Data flow diagram format](../specs/data-flow-diagram-format.md): the fields of elements, trust boundaries and flows.

For APIs and tools a diagram can also be JSON; the editor opens it and saves YAML.
