# Kinds of diagrams, samples, formats and the command

- The editor shell knows no concrete kind of diagram and no concrete host: a kind registers through `DiagramKind`, files and menus go through `Host` ([ADR 0003](../adr/0003-diagram-kind-and-host.md)).
- A new kind adds its id to the options of the rule `cartouche/no-concrete-kind` in `.oxlintrc.json`.
- A new kind whose elements lie in others makes its canvas with `NestedCanvas` and its inspector with `NestedInspector` (`nested-canvas.ts`, `nested-inspector.ts` in `packages/editor/src/kinds/`), on the `NestedKind` of its changes; the kind itself holds only what is special about it.
- A new file in `samples/` is also added to the `samples.ts` of its kind in `packages/editor/src/kinds/`.
- A change of a format or of the command `cartouche` changes the skill for coding agents in `skills/cartouche/`.
