# Kinds of diagrams, formats and the command

- A new kind adds its id to the options of the rule `cartouche/no-concrete-kind` in `.oxlintrc.json`.
- A new kind whose elements lie in others makes its canvas with `NestedCanvas` and its inspector with `NestedInspector` (`nested-canvas.ts`, `nested-inspector.ts` in `packages/editor/src/kinds/`), on the `NestedKind` of its changes; the kind itself holds only what is special about it.
- A change of a format or of the command `cartouche` changes the skill for coding agents in `skills/cartouche/`.
