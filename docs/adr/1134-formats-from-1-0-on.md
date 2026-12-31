# ADR 1134: How the formats change from Cartouche 1.0 on

- Status: Accepted
- Date: 2026-12-31
- Issues: #1134, #1129
- Amends: [ADR 0002](0002-uml-document-format.md) (rules 16 and 19), [ADR 0014](0014-changes-of-version-1-until-1-0.md) (decision 4)

## Context

[ADR 0014](0014-changes-of-version-1-until-1-0.md) lets version 1 of a format grow until Cartouche 1.0. From 1.0 on, its decision 4 and rule 16 of [ADR 0002](0002-uml-document-format.md) raised `version` with every change, also with a new optional field. Each such field would need a conversion that converts nothing, in each of the twelve kinds, and the formats still grow.

## Decision

The owner decided on 2026-12-31 that version 1 may grow within 1.x and only a breaking change raises `version`. The rule of 0.x stays, for every kind: **a file of any release stays readable in every later 1.x.**

1. **Allowed without a new number**, also after 1.0: a new optional field, and a new value where the format lists the allowed ones, as in ADR 0014, decision 1. Without the new field a file means what it meant before. The same holds for a later version of a format.
2. **A breaking change raises `version` of that kind** by one, with a conversion while reading. ADR 0014, decision 2, says what is breaking: renaming or removing a field or value, changing its meaning, making an optional field required, or refusing what was read before.
3. **Every 1.x reads every earlier version** of every kind, also those of 0.x.
4. **A raised `version` needs no new major version of Cartouche.** It comes in a minor version, because every 1.x still opens every earlier file. An older 1.x refuses the newer file with a message, as it does with a new field.

## Consequences

- The price: an older 1.x refuses a file with a newer field or value as a whole, although both read "version 1". It never drops what it does not know. For a field the message names it and says that a newer Cartouche may know it; for a value it lists the ones it knows.
- For a raised `version` the message names both versions and asks to update Cartouche.
- Saving writes the newest version (ADR 0002, rule 17). After a file of an earlier version is saved, an older 1.x can no longer open it.
- People who share files need a Cartouche at least as new as the one that wrote them.
- Each raised `version` costs a conversion and a test with a file of the version before, which stay for all of 1.x.

## Alternatives

- **Raising `version` with every change from 1.0 on**, as ADR 0014 had it. The number alone would say whether a build reads a file, but an older build would refuse the file all the same, and every optional field would need an empty conversion.
- **A new major version of Cartouche for each raised `version`.** It would announce a break to users whose files all still open.
- **Ignoring unknown fields.** An older build would open the file and delete the new fields when saving (ADR 0002, rule 13).
