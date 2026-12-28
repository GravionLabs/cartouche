# Guide

Cartouche keeps UML class, sequence, state, activity, component, use case and deployment diagrams, entity-relationship diagrams, C4 context and container diagrams and mind maps as small YAML files in git. Draw them in the editor in the browser, or write the files by hand; the `cartouche` command checks and draws them. It is at an early stage, and nothing is published to a package registry yet.

1. [Getting started](getting-started.md): try the editor, install it, write a diagram and check it.
2. [Install](install.md): the desktop app, the VS Code extension, the command and the container image.
3. [Class diagrams](class-diagrams.md): draw and edit them.
4. [Sequence diagrams](sequence-diagrams.md): participants, messages, fragments and notes.
5. [State diagrams](state-diagrams.md): states, also inside others, transitions and exports.
6. [Activity diagrams](activity-diagrams.md): actions, decisions, forks and joins, and exports.
7. [Component diagrams](component-diagrams.md): components, packages, interfaces and their relations.
8. [Use case diagrams](use-case-diagrams.md): actors, use cases, systems and the four relations.
9. [Deployment diagrams](deployment-diagrams.md): nodes, artifacts and how they are connected.
10. [Entity-relationship diagrams](er-diagrams.md): entities, cardinalities and exports.
11. [C4 diagrams](c4-diagrams.md): a system's context and containers, and when to take them.
12. [Mind maps](mind-maps.md): topics and branches, typing, dragging, folding and exports.
13. [Command line](command-line.md): check, export and convert diagrams.
14. [Reviews of diagrams](reviews.md): lint, check exports and see the changes of a pull request as pictures.
15. [VS Code](vscode.md): edit diagrams beside their text.
16. [Keyboard shortcuts](shortcuts.md): the keys of the editor.
17. [Accessibility](accessibility.md): what is checked and what does not work yet.
18. [Coding agents](agents.md): let an agent write the diagrams.

The fields of the files are described in the formats of [class diagrams](../specs/class-diagram-format.md), [sequence diagrams](../specs/sequence-diagram-format.md), [state diagrams](../specs/state-diagram-format.md), [activity diagrams](../specs/activity-diagram-format.md), [component diagrams](../specs/component-diagram-format.md), [use case diagrams](../specs/use-case-diagram-format.md), [deployment diagrams](../specs/deployment-diagram-format.md), [entity-relationship diagrams](../specs/er-diagram-format.md), [C4 diagrams](../specs/c4-diagram-format.md) and [mind maps](../specs/mindmap-format.md). For APIs and tools a diagram can also be JSON; the editor opens it and saves YAML.
