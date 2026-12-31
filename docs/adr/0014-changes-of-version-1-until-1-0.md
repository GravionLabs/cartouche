# ADR 0014: How version 1 of the formats changes until Cartouche 1.0

- Status: Accepted
- Date: 2026-12-25
- Issues: #404, #403
- Amends: [ADR 0002](0002-uml-document-format.md), [ADR 0008](0008-additions-to-version-1.md)
- Amended by: [ADR 0015](0015-deployment-diagrams.md) (Accepted): an eighth kind, deployment diagrams, to which the rule applies too; [ADR 0017](0017-c4-diagrams.md) (Accepted): a ninth kind, C4 diagrams, to which it applies as well; [ADR 0018](0018-mind-maps.md) (Accepted): a tenth kind, mind maps, to which it applies too; [ADR 0827](0827-flowcharts.md) (Accepted): an eleventh kind, flowcharts, to which it applies too; [ADR 0928](0928-data-flow-diagrams.md) (Accepted): a twelfth kind, data flow diagrams, to which it applies too; [ADR 1134](1134-formats-from-1-0-on.md) (Accepted): decision 4, the rule stays the same from 1.0 on

## Context

Rule 16 of ADR 0002 raises `version` with every change of the fields or of their meaning. Rule 19 let version 1 change in any way, without a new number, until Cartouche 1.0, and [ADR 0008](0008-additions-to-version-1.md) joined its additions to version 1 because nothing was published. That ends with the first release (0.1.0): from then on users hold files, and they have to know whether a later 0.x still reads them.

## Decision

The owner decided on 2026-12-25. The rule holds for all seven kinds (class, sequence, state, activity, component, use case and entity-relationship diagrams), from the first published release until Cartouche 1.0: **version 1 only grows, and a file of any release stays readable.**

1. **Allowed without a new number:** a new optional field, and a new value where the format lists the allowed ones. Without the new field a file means what it meant before.
2. **Not allowed in version 1:** renaming or removing a field or value, changing its meaning, making an optional field required, or refusing what was read before. Such a change raises `version` of that kind, with a conversion while reading (ADR 0002, rules 16 and 17).
3. **An older build** refuses a file with an addition as a whole and names the field or value (ADR 0002, rules 12 and 13); it never drops it. For an unknown field the message says that a newer Cartouche may know it.
4. **From 1.0 on** decisions 1 to 3 stay as they are: only a breaking change raises `version`, as [ADR 1134](1134-formats-from-1-0-on.md) says. It replaces the first form of this decision, a new number for every change.

## Consequences

- A file of an earlier release opens in every later release before 1.0.
- The price: two builds of 0.x that both read "version 1" may differ in what they read. The number alone does not say whether a build reads a file; the error names what it does not know.
- A breaking change stays possible, for the cost of a new version, a conversion and a test with a file of the version before.

## Alternatives

- **Freezing version 1 with 0.1.0.** Every new optional field would raise `version` and need a conversion that converts nothing, while the formats still grow.
- **Allowing breaking changes until 1.0**, as rule 19 did. A file of one release could be unreadable, or mean something else, in the next one.
