# ADR 0975: Notes and frames in every kind of diagram

- Status: Accepted
- Date: 2026-12-30
- Issues: #975, #431
- Amends: [ADR 0002](0002-uml-document-format.md), under the rule of [ADR 0014](0014-changes-of-version-1-until-1-0.md), and [ADR 0003](0003-diagram-kind-and-host.md)

## Context

Only two kinds had notes, each in its own way: a class has a list of texts (`notes`), a sequence diagram has notes `on` a participant, `after` a message. The other kinds had none, and no kind had frames. The owner wanted notes and frames in all twelve kinds, instead of free drawing.

## Decision

Every kind has one optional list `annotations` with notes and frames, the same in all twelve. It is the last field of a document.

```yaml
annotations:
  - id: why-events
    type: note
    text: Events, because billing may be down.
    to: order
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around: [order, line]
```

| Entry | Required | Optional |
| :-- | :-- | :-- |
| Note | `id`, `type: note`, `text` | `to`, the id of the element its line leads to; `color`; `position` |
| Frame | `id`, `type: frame`, `around`, the ids of its elements | `name`, `color` |

- The place and size of a frame follow from its elements, so it still fits after a new layout. It has no meaning for the model, unlike a package or a system.
- The ids of annotations are in the name space of all ids of the document (ADR 0002, rule 15).
- `to` and `around` name only elements that have an id in the file. A fragment or an own note of a sequence diagram has none and cannot be named.
- An unknown id in `to` or `around` is a finding of lint and no reading error, so that the file can be opened and repaired.

The owner decided on #431:

- **A frame without elements**, a free rectangle, is left out: `around` has at least one entry.
- **Sequence diagrams and mind maps** have frames and linked notes only. A note there must have `to` and has no `position`; it is placed automatically.
- **Deleting an element** leaves its note without a line and takes the element out of its frames; a frame that becomes empty goes. In a sequence diagram or mind map a linked note goes with its element.
- **Each kind calls the shared functions itself**, explicitly, in its reader, writer, layout and drawing. Tests over all kinds fail for a kind that misses a call.

The types, reader, writer, findings and edits are in `packages/format`, the placement and drawing in `packages/drawing`. The shell of the editor reaches annotations only through an optional field `annotations` of `DiagramKind` and `DiagramLayout`, so it still names no kind, and the import directions of [ADR 0001](0001-stack-workspace-and-packages.md) stay.

Version 1 stays under the rule of ADR 0014: the list is a new optional field, and a file without it means what it meant. The `notes` of classes and of sequence diagrams stay as they are.

## Consequences

- Existing files do not change, also when they are saved again.
- An earlier release refuses a file with `annotations` and names the field.
- A new kind has notes and frames only when it calls the shared functions.
- Class and sequence diagrams have two ways to write a note.

## Alternatives

- **Free drawing**, with strokes, shapes and pictures. That is what an Elysion board is for; the file would no longer be YAML that can be read, checked and compared.
- **Notes and frames of their own in each kind.** Twelve readers and drawings of the same thing, which would drift apart.
- **One hook that adds annotations to every kind without its doing.** A new kind would need no work, but layout and drawing differ from kind to kind, and the calls would be hidden.
- **Converting the own notes into annotations.** It changes files of earlier releases, which version 1 does not allow (ADR 0014).
