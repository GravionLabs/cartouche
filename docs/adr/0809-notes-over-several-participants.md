# ADR 0809: A note over several participants

- Status: Accepted
- Date: 2026-12-29
- Issues: #809
- Amends: [ADR 0008](0008-additions-to-version-1.md), under the rule of [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

A note of a sequence diagram names one participant in `on`. UML, Mermaid and PlantUML put a note over several, and reading Mermaid left such a note out.

## Decision

`on` takes one participant id, as before, or a list of at least one. One id is written without a list. The model always holds a list; only reading and writing know the short form. Version 1 stays: a file of an earlier release means what it meant.

A note over several reaches from the first to the last of them in the order of the diagram, as a reference does with `over`.

## Consequences

- Existing files do not change, also when they are saved again.
- An earlier release refuses a file that uses a list.
- `on` of the exported type `Note` is a list, which changes the code that uses the package.

## Alternatives

- **A second field `over`.** Two fields would say the same, and a file could have both.
- **A list for every note in the file.** Every file with a note would change when saved, and earlier releases could not read it.
