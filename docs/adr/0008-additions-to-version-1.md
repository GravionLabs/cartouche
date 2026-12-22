# ADR 0008: Additions to version 1 of the UML formats

- Status: Proposed
- Date: 2026-12-22
- Issues: #207, #208, #209, #182, #1
- Amends: [ADR 0002](0002-uml-document-format.md)

## Context

[Feature #182](https://github.com/GravionLabs/cartouche/issues/182) adds what is commonly missed in the two UML formats. Rule 16 of ADR 0002 raises `version` with every change of the fields or of their meaning; rule 19 lets version 1 change until Cartouche 1.0 is released. Nothing is published yet.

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

## Consequences

- A file without the additions is read and written as before.
- A build of Cartouche from before an addition refuses a file that uses it, and names the value or field rather than a newer version. No such build is published.

## Alternatives

- **Version 2.** It would need a conversion and a test with a file of version 1, for good, for files nobody outside the project has.
- **A reference as a fragment `ref`.** A fragment holds messages and has no id; a reference holds none and is named by one.
- **Values as attributes.** They would keep a visibility they do not have.
- **A field `option` for the branches of a `critical`.** It reads like Mermaid, but every program would have to handle a second kind of branch list.
