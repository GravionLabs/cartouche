# ADR 0810: Groups of participants in sequence diagrams

- Status: Accepted
- Date: 2026-12-29
- Issues: #810
- Amends: [ADR 0002](0002-uml-document-format.md), under the rule of [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

A sequence diagram could not say which participants belong together, such as the parts of one system. Mermaid and PlantUML draw a `box` around them, and reading Mermaid left it out.

## Decision

A sequence diagram has an optional list `groups`. Each group has an `id`, a `name`, an optional `color` and the ids of its `participants`. Version 1 stays: a file without the list means what it meant.

- The `id` is unique in the whole document, as every other.
- The participants of a group stand beside each other, and a participant is in one group at most. A file that breaks this can be read, and lint reports an error; an empty group is a warning.
- There are no groups inside groups.
- The order of the diagram stays in `participants` alone. An edit that moves, deletes or copies participants keeps the groups valid.

## Consequences

- Existing files do not change, also when they are saved again.
- An earlier release refuses a file with `groups` and names the field.
- Moving a participant can change its group, so one edit can change two lists of the file.

## Alternatives

- **A field `group` on each participant**, as the `lane` of an activity diagram. A participant could not be in two groups, but the name and color need a list all the same, and an empty group and one that stands apart would still be possible.
- **Participants inside the groups.** The order would be in two places, and every file with a group would have participants on two levels.
