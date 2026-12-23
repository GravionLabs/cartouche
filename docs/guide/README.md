# Guide

Cartouche keeps UML class, sequence, state, activity and component diagrams and entity-relationship diagrams as small YAML files in git. Draw them in the editor in the browser, or write the files by hand; the `cartouche` command checks and draws them. It is at an early stage, and nothing is published to a package registry yet.

1. [Getting started](getting-started.md): write a diagram, check it and run the editor.
2. [Class diagrams](class-diagrams.md): draw and edit them.
3. [Sequence diagrams](sequence-diagrams.md): participants, messages, fragments and notes.
4. [State diagrams](state-diagrams.md): states, also inside others, transitions and exports.
5. [Activity diagrams](activity-diagrams.md): actions, decisions, forks and joins, and exports.
6. [Component diagrams](component-diagrams.md): components, packages, interfaces and their relations.
7. [Entity-relationship diagrams](er-diagrams.md): entities, cardinalities and exports.
8. [Command line](command-line.md): check, export and convert diagrams.
9. [VS Code](vscode.md): edit diagrams beside their text.
10. [Keyboard shortcuts](shortcuts.md): the keys of the editor.
11. [Accessibility](accessibility.md): what is checked and what does not work yet.
12. [Coding agents](agents.md): let an agent write the diagrams.

The fields of the files are described in the formats of [class diagrams](../specs/class-diagram-format.md), [sequence diagrams](../specs/sequence-diagram-format.md), [state diagrams](../specs/state-diagram-format.md), [activity diagrams](../specs/activity-diagram-format.md), [component diagrams](../specs/component-diagram-format.md) and [entity-relationship diagrams](../specs/er-diagram-format.md). For APIs and tools a diagram can also be JSON; the editor opens it and saves YAML.
