# ADR 0015: Deployment diagrams

- Status: Accepted
- Date: 2026-12-26
- Issues: #474, #423, #1
- Amends: [ADR 0002](0002-uml-document-format.md), [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

Cartouche has no kind for where the parts of a system run ([Feature #423](https://github.com/GravionLabs/cartouche/issues/423)). UML draws it as a deployment diagram: nodes, and the artifacts deployed onto them. A released format cannot be changed or removed before a new version.

## Decision

The owner decided on 2026-12-26:

1. Deployment diagrams are **a kind of their own**, not further types of the [component diagram](0011-component-diagrams.md).
2. The files are named `*.uml.yaml`, the kind is `deployment-diagram`, and the code is in `packages/uml/src/deployment/`.
3. Nodes and artifacts are **one flat list `elements`** with a `type` (`node`, `artifact`) and `parent`.
4. **Nodes lie in nodes, artifacts in nodes.**
5. A node has a **free text `stereotype`** instead of fixed types.
6. There are **two relations**, each with an optional text: a `communication-path` between nodes and a `depends-on` between artifacts.
7. There are **no properties** such as replicas or region; the `description` carries them.
8. [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies to the kind: version 1 only grows, also from Cartouche 1.0 on ([ADR 1134](1134-formats-from-1-0-on.md)).

Further, as for component diagrams:

9. The version is 1; [deployment-diagram-format.md](../specs/deployment-diagram-format.md) lists the fields. `node` is the default `type` and is not written.
10. An element that others lie in **has no position**: the reader refuses one, and the writer leaves it out. Positions are those of **the whole diagram**, not relative to the parent.
11. The stereotype is stored without the «». On an artifact it is an error.

What `parent`, `from` and `to` name is not checked while reading, so that such a diagram can be opened and repaired. The same holds for rules 4 and 6.

## Consequences

- Moving an element into or out of a node changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist, one that is an artifact, and a circle.
- The JSON Schema cannot express that an element with others inside has no position; only the reader checks it.
- Instances of nodes, and values such as replicas that a program could read, would add fields or values.

## Alternatives

- **Nodes and artifacts as further types of the component diagram.** One diagram would mix what a system consists of with where it runs, and every program would have to say which types and relations fit together.
- **Fixed types of nodes.** Any list of them would miss some.
- **A field per property, such as replicas or region.** Every platform has others, and each would stay in the format for good.
