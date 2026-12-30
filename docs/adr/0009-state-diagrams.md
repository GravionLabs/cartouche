# ADR 0009: State diagrams

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-23
- Issues: #289, #224, #1
- Amends: [ADR 0002](0002-uml-document-format.md)
- Amended: 2026-12-29 ([#577](https://github.com/GravionLabs/cartouche/issues/577)), four pseudostates

## Context

Cartouche has no kind for the states of an object ([Feature #224](https://github.com/GravionLabs/cartouche/issues/224)). UML draws states that lie in other states, and the format is hard to change once it is published.

## Decision

The owner decided on 2026-12-23:

1. The first version has **no orthogonal regions** and **no history states**.

Further:

2. State diagrams are UML: the code is in `packages/uml/src/state/`, the files are named `*.uml.yaml`, and there is no new package. The kind is `state-diagram`, version 1; [state-diagram-format.md](../specs/state-diagram-format.md) lists its fields.
3. **Nesting is stored flat.** `states` is one list, and a state that lies in another names it in `parent`.
4. A state that others lie in **has no position**: its place and size follow from them. The reader refuses one, and the writer leaves it out.
5. Positions are those of **the whole diagram**, not relative to the parent.
6. A state has a `type`, `state`, `initial` or `final`; `state` is the default and is not written.
7. A transition may connect any two states, also one with others inside, across its border, or a state with itself.

As for classes, positions are optional (rule 7 of ADR 0002). What `parent`, `from` and `to` name, and states that lie in each other in a circle, are not checked while reading, so that such a diagram can be opened and repaired.

## Consequences

- Moving a state into or out of another changes one line and no position.
- Who walks the nesting has to expect a `parent` that does not exist, and a circle.
- A state with others inside cannot be made larger than what it holds.
- The JSON Schema cannot express rule 4; only the reader checks it.
- Regions, history, choice, fork and join would add fields or values of `type`.

## Alternatives

- **Nested lists of states.** The file shows the nesting, but moving a state moves a block of lines, and every path to an element depends on its depth.
- **Positions relative to the parent.** A state with others inside has no position to be relative to.
- **Position and size for a state with others inside.** They could contradict the states in it.
- **A package of its own.** State diagrams are UML and share the file name and the reader's checks with the other kinds of `uml`.

## Amendment: pseudostates (2026-12-29, #577)

The owner decided on 2026-12-29 to add **choice, fork, join and shallow history**. Orthogonal regions, deep history, junction and terminate stay out. This replaces point 1 as far as history states go, and point 6 in its list of types.

- `type` of a state takes four new values: `choice`, `fork`, `join` and `history`. Each is a pseudostate like `initial` and `final`: it needs no `name`, and nothing can lie in it.
- They are added values of version 1 ([ADR 0014](0014-changes-of-version-1-until-1-0.md)): a file without them is read and written as before, and an earlier version refuses a file that uses one.
