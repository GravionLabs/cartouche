# ADR 0012: Use case diagrams

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-23
- Issues: #360, #227, #1
- Amends: [ADR 0002](0002-uml-document-format.md)

## Context

Cartouche has no kind for what the users of a system do with it ([Feature #227](https://github.com/GravionLabs/cartouche/issues/227)). UML draws it as a use case diagram: actors, use cases, the systems they belong to and the relations between them. Mermaid has no such diagram. The format is hard to change once it is published.

## Decision

The owner decided on 2026-12-23 that the kind is built. The following was proposed in the planning of the same day ([#227](https://github.com/GravionLabs/cartouche/issues/227)):

1. The files are named `*.uml.yaml`, the kind is `use-case-diagram`, version 1, and the code is in `packages/uml/src/use-case/`, with no new package. [use-case-diagram-format.md](../specs/use-case-diagram-format.md) lists its fields.
2. Actors, use cases and systems are **one list `elements`** with a `type`, as in [component diagrams](0011-component-diagrams.md); `use-case` is the default and is not written.
3. Use cases lie in a system or outside of one, **stored flat** with `parent`. Systems do not lie in each other, and actors lie outside.
4. There are **four relations**, each with an optional text: `association`, `include`, `extend` and `generalization`. `include` leads from the use case that includes to the included one, `extend` from the extending use case to the extended one, `generalization` from the special to the general element.
5. An actor has a **free text `stereotype`**, such as «system» for one that is no person. It is stored without the «». On a use case or a system it is an error.
6. The first version has **no extension points, packages or multiplicities**.

Further:

7. A system that use cases lie in **has no position**: its place and size follow from them. The reader refuses one, and the writer leaves it out. An empty system may have one. Positions are those of **the whole diagram**, not relative to the system.

As for classes, positions are optional (rule 7 of ADR 0002). What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired. The same holds for rule 3.

## Consequences

- Moving a use case into or out of a system changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist or is no system, and one on an actor or a system.
- A system with use cases in it cannot be made larger than what it holds.
- The JSON Schema cannot express that a system with use cases in it has no position; only the reader checks it.
- Mermaid has no use case diagram; its `flowchart` is the target of an export.
- Extension points, packages and multiplicities would add fields or values of `type`.

## Alternatives

- **A list per type.** A change of the type would move an element to another list, and `parent` or an end of a relation could name an entry of several lists.
- **Use cases nested in their system, or positions relative to it.** Rejected as for state diagrams ([ADR 0009](0009-state-diagrams.md)).
- **Fixed types of actors.** Any list of them would miss some.
