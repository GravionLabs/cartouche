# ADR 0011: Component diagrams

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-23
- Issues: #309, #226, #1
- Amends: [ADR 0002](0002-uml-document-format.md)

## Context

Cartouche has no kind for the parts of a system ([Feature #226](https://github.com/GravionLabs/cartouche/issues/226)). UML draws them as components that provide and require interfaces and lie in packages or in other components. The format is hard to change once it is published.

## Decision

The owner decided on 2026-12-23:

1. The diagrams are **UML component diagrams**, not the C4 model.
2. **Interfaces are elements of their own.** Components provide or require them, so several components can share one.
3. Components lie in packages or in other components. **Nesting is stored flat** with `parent`, as in [state diagrams](0009-state-diagrams.md).
4. There are **three relations**, each with an optional text: `provides`, `requires` and `depends-on`.
5. A component has a **free text `stereotype`**, such as «service» or «database», instead of fixed types.
6. The first version has **no ports**.
7. The files are named `*.uml.yaml`.

Further:

8. The code is in `packages/uml/src/component/`, and there is no new package. The kind is `component-diagram`, version 1; [component-diagram-format.md](../specs/component-diagram-format.md) lists its fields.
9. Components, packages and interfaces are **one list `elements`** with a `type`; `component` is the default and is not written.
10. An element that others lie in **has no position**: its place and size follow from them. The reader refuses one, and the writer leaves it out. Positions are those of **the whole diagram**, not relative to the parent.
11. A package lies only in a package, never in a component. Nothing lies in an interface.
12. `provides` and `requires` lead from a component to an interface. `depends-on` connects components and packages; to an interface a component has `requires`.
13. The stereotype is stored without the «». On a package or an interface it is an error.

As for classes, positions are optional (rule 7 of ADR 0002). What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired. The same holds for rules 11 and 12.

## Consequences

- Moving an element into or out of another changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist, one of a type that holds nothing, and a circle.
- A package or component with others inside cannot be made larger than what it holds.
- The JSON Schema cannot express that an element with others inside has no position; only the reader checks it.
- Mermaid has no component diagram; its `flowchart` is the target of an export.
- Ports, and the nodes and artifacts of deployment diagrams, would add fields or values of `type`.

## Alternatives

- **The C4 model.** Its levels and fixed element types are another notation than the UML of the other kinds.
- **Interfaces as fields of a component.** Two components could not share one.
- **A list per type.** A change of the type would move an element to another list, and `parent` could name an entry of two lists.
- **Nested lists, or positions relative to the parent.** Rejected as for state diagrams (ADR 0009).
- **Fixed types of components.** Any list of them would miss some.
