# Guide

Cartouche keeps UML class and sequence diagrams as small YAML files in git. It is at an early stage: the file formats, validation, layout and drawing exist. The editor in the browser creates, opens, shows and saves both kinds:

- **Class diagrams:** it shows packages and classes, which you can move and delete. It does not yet show relations.
- **Sequence diagrams:** it shows participants and messages, which you can reorder and delete. It does not yet show fragments and notes, or create messages.

What the canvas cannot do yet is written in the source panel.

1. [Getting started](getting-started.md): write a diagram, check it and run the editor.
2. [Keyboard shortcuts](shortcuts.md): the keys of the editor.

The fields of the files are described in the formats of [class diagrams](../specs/class-diagram-format.md) and [sequence diagrams](../specs/sequence-diagram-format.md). For APIs and tools a diagram can also be JSON; the editor opens it and saves YAML.
