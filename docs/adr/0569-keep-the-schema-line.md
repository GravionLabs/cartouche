# ADR 0569: The schema line at the top of a file is kept

- Status: Accepted
- Date: 2026-12-27
- Issues: #569
- Amends: [ADR 0002](0002-uml-document-format.md)

## Context

The format documents recommend a first line `# yaml-language-server: $schema=…`, so that an editor completes and checks the file. [ADR 0002](0002-uml-document-format.md), rule 11, keeps no comments, since a file is written from the model. The first save in Cartouche therefore removed the binding that the documents ask for.

## Decision

The owner decided on 2026-12-27:

1. **Comments are not kept, except the schema line at the top** of a YAML file. This amends rule 11 of ADR 0002.
2. The schema line is the **first line** of the file (a byte order mark before it does not count) when it is a comment of the form `# yaml-language-server: $schema=…`. It is kept as it was written, without its line break. The same comment anywhere else is a comment like any other.
3. **It is carried beside the model**, not in it. What a kind writes for a model (`DiagramKind.serialize`) is unchanged; the editor puts the line before that text. This amends rule 9: **the same model gives the same bytes after the schema line**. Rule 10 holds as before.
4. A change of the line is a change of the document. It is made in the source panel or outside the editor and has no undo step of its own.
5. JSON has no comments: a JSON copy has no schema line. `cartouche convert`, the exports and new diagrams write none.

## Consequences

- A file stays bound to its schema through open, edit and save.
- The text of a file no longer comes from the model alone: whoever writes or compares it takes the model and the line together.
- Every other comment is still lost, and the editor still says so before the first change is saved.

## Alternatives

- **Keep every comment.** Needs edits of the syntax tree instead of the model (ADR 0002, alternatives).
- **A field of the model.** `$schema` in YAML is accepted and ignored (ADR 0002, rule 13); the language server's comment would then still be lost.
- **Always write the line.** Adds noise to files whose authors did not ask for it, with an address that may not fit their setup.
