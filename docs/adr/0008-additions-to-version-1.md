# ADR 0008: Additions to version 1 of the UML formats

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-22
- Issues: #207, #208, #209, #182, #433, #407, #1
- Amends: [ADR 0002](0002-uml-document-format.md)
- Amended by: [ADR 0014](0014-changes-of-version-1-until-1-0.md) (Accepted): additions from the first release on; [ADR 1017](1017-open-a-referenced-diagram.md) (Proposed): what the field `file` of a reference means, and its opening

## Context

[Feature #182](https://github.com/GravionLabs/cartouche/issues/182) adds what is commonly missed in the two UML formats. Rule 16 of ADR 0002 raises `version` with every change of the fields or of their meaning; rule 19 lets version 1 change until Cartouche 1.0 is released. Nothing is published yet.

That reason ends with the first published release (0.1.0). From then on [ADR 0014](0014-changes-of-version-1-until-1-0.md) applies.

## Decision

The owner decided on 2026-12-22: the additions of this Feature **join version 1**. No new version and no conversion.

### `critical` fragments (#208)

- `fragment` of a sequence diagram also takes `critical`.
- Its first branch is what has to happen. Its options are its further branches, under `else` as those of an `alt`, so no field is new.

### Values of an enumeration (#207)

- A class has the optional field `values`, a list of texts, none of them empty, between `abstract` and `attributes`.
- A value has no visibility, number or type. Any class may have the field; validation warns when its stereotype is not `enumeration` or `enum`.

### References to other interactions (#209)

- A list of messages also takes a reference, UML's interaction use: an entry with `id`, `ref` (what it refers to), `over` (at least one participant) and, optionally, `file`, a relative path to another diagram. It is told apart by its field `ref`.
- Its `id` is in the name space of participants and messages, and a note can follow it as it follows a message.
- `file` is only text. Nothing opens it; validation warns when it is absolute or has a scheme.
- Mermaid has no `ref`: the export writes a note over the participants.

### Navigability of associations (#433)

The owner decided on 2026-12-25: before the first published release, so it **joins version 1** too.

- A relation has the optional field `navigable` with `to`, `from` or `both`, between `to` and `label`. It names the ends that are navigable; each is drawn with an open arrowhead.
- Without the field nothing is said about the direction, as before.
- Only an `association` shows it. On another kind it is kept in the file, not drawn, and validation warns.
- Mermaid writes it as `-->`, `<--` and `<-->`. Reading a solid line with a head keeps `from` and `to` as written and sets the field; before, `A <-- B` became an association from B to A.
- The cross of an end that is explicitly not navigable, and `navigable` on aggregations and compositions, are left out; the latter can be added without a new field.

### Static and abstract members (#407)

The owner decided on 2026-12-25: before the first published release, so they **join version 1** too.

- An attribute of a class has the optional field `static`, a method the optional fields `static` and `abstract`, each `true` or `false`, after `visibility`, `static` first. `false` is not written.
- A static member is underlined, an abstract method is in italics. Size and layout of a card do not change.
- In a member line the words `static` and `abstract` stand after the visibility, as in `+static create(): Order`.
- Mermaid marks a static member with `$` and an abstract method with `*`, one mark per member; a method that is both is written with `$`.
- `abstract` on an attribute is left out: UML knows it for classes and operations only.

## Consequences

- A file without the additions is read and written as before.
- A build of Cartouche from before an addition refuses a file that uses it, and names the value or field rather than a newer version. No such build is published.

## Alternatives

- **Version 2.** It would need a conversion and a test with a file of version 1, for good, for files nobody outside the project has.
- **A reference as a fragment `ref`.** A fragment holds messages and has no id; a reference holds none and is named by one.
- **Values as attributes.** They would keep a visibility they do not have.
- **A field `option` for the branches of a `critical`.** It reads like Mermaid, but every program would have to handle a second kind of branch list.
