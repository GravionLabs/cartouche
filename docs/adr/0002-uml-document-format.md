# ADR 0002: The document format of UML diagrams

- Status: Accepted
- Date: 2026-12-22
- Issues: #11, #2, #1
- Amended by: [ADR 0005](0005-embeddable-viewer-and-json.md) (Accepted): JSON as a second form for exchange; [ADR 0006](0006-entity-relationship-diagrams.md) (Accepted): the file name of entity-relationship diagrams; [ADR 0008](0008-additions-to-version-1.md) (Accepted): additions to version 1; [ADR 0009](0009-state-diagrams.md) (Accepted): a third UML kind, state diagrams; [ADR 0010](0010-activity-diagrams.md) (Accepted): a fourth UML kind, activity diagrams; [ADR 0011](0011-component-diagrams.md) (Accepted): a fifth UML kind, component diagrams; [ADR 0012](0012-use-case-diagrams.md) (Accepted): a sixth UML kind, use case diagrams; [ADR 0014](0014-changes-of-version-1-until-1-0.md) (Accepted): how version 1 changes from the first release until 1.0; [ADR 0015](0015-deployment-diagrams.md) (Accepted): a seventh UML kind, deployment diagrams; [ADR 0017](0017-c4-diagrams.md) (Accepted): the file name of C4 diagrams; [ADR 0018](0018-mind-maps.md) (Accepted): the file name of mind maps, a kind that is not flat; [ADR 0569](0569-keep-the-schema-line.md) (Accepted): the schema line at the top of a file is kept, which amends rules 9 and 11; [ADR 0810](0810-groups-of-participants.md) (Accepted): groups of participants in sequence diagrams; [ADR 0812](0812-packages-in-packages.md) (Accepted): packages in packages in class diagrams; [ADR 0827](0827-flowcharts.md) (Accepted): the file name of flowcharts; [ADR 0928](0928-data-flow-diagrams.md) (Accepted): the file name of data flow diagrams; [ADR 0975](0975-notes-and-frames.md) (Accepted): notes and frames, one optional list `annotations` in every kind; [ADR 1011](1011-bends-of-lines.md) (Proposed): an optional list `bends` on free lines, hand-placed points kept in the file; [ADR 1134](1134-formats-from-1-0-on.md) (Accepted): how the formats change from 1.0 on, which amends rules 16 and 19

## Context

Diagrams are documentation that lies next to the code. They are stored in git, reviewed as a diff and edited by hand, by the editor and by tools. Files of users outlive the code that wrote them, so the rules that hold for every kind are decided before the first reader is written.

Version 1 has two kinds, class diagrams and sequence diagrams. Later kinds, first of all Ariadne's sagas, must fit under the same rules. Ariadne's files (`*.saga.yaml`) have a `version` but no field that names the kind.

The full lists of fields are written with the models (#21, #34).

## Decision

### Files

1. **One YAML file holds one diagram.** Both UML kinds are named `*.uml.yaml`. The double extension tells them apart from other YAML files, so dialogs can filter and VS Code can register an editor. The plain `*.uml` is avoided because other UML tools use it for XML.
2. **The content decides, never the name.** The top-level field `kind` chooses the reader: `class-diagram` or `sequence-diagram`. A file with another name opens as well.
3. Every document starts with:

   ```yaml
   kind: class-diagram
   version: 1
   name: Order domain
   ```

   `kind` is written first, then `version`. `version` counts per kind.

### Documents without `kind`

4. A document without `kind` is an error that names the known kinds.
5. **Exception: a registered kind may claim documents without the field** by looking at their content. This is meant for formats older than Cartouche. A saga kind would claim a document that has a `version` but no `kind`. If more than one kind claims a document, it is an error, never a guess. The UML kinds claim nothing.
6. When a claimed document is saved, its kind decides whether the field is written.

### Positions

7. **Class diagrams: positions are optional.** The arrangement of classes carries meaning for the reader and cannot be computed. A class without `position` is placed by the automatic layout, so a file written by hand needs none. Positions are written as whole numbers.
8. **Sequence diagrams: there are no positions.** The order of participants and messages in the file is the meaning of the diagram and gives the whole layout. A diff then shows only what changed in the interaction.

### Writing

9. **Writing is deterministic.** Keys have a fixed order, elements keep the order of the model, unset and empty optional fields are left out, lines are not wrapped, the file ends with one line break. The same model gives the same bytes on every system.
10. **A file written by Cartouche is unchanged after opening and saving.** A file written by hand is brought into this form with the first save.
11. **Comments and YAML anchors are not kept**, because the file is written from the model. When a document with comments is opened, the editor says so before its first change is saved. Text that should stay belongs into `description` or `notes`. The one exception is the schema line at the top of a file ([ADR 0569](0569-keep-the-schema-line.md)).

### Reading

12. **All or nothing.** A document that cannot be read completely gives an error with the path in the document and changes nothing that is open.
13. **An unknown field is an error**, so that saving never drops something silently. The only exception is a top-level `$schema`: it is accepted, ignored and not written.
14. Size, nesting and aliases are limited, so that a harmful file is refused with a message. The limits are part of `packages/format` and hold for all kinds.
15. Elements are referred to by `id`, unique in the document. Names can be changed without touching references.

### Versions

16. **A breaking change of the fields or of their meaning raises `version`** by one; the version lets an older reader say why it cannot open the file. A new optional field or value does not raise it (rule 19, [ADR 1134](1134-formats-from-1-0-on.md)).
17. **A reader accepts every earlier version of its kind** and converts it while reading. What was converted is shown to the user, and the document counts as changed until it is saved. Writing always uses the newest version.
18. A newer version than the reader knows is an error that asks for a newer Cartouche.
19. Version 1 of every kind only grows from the first published release on: it gains optional fields and values without a new number, and any other change raises `version`. [ADR 0014](0014-changes-of-version-1-until-1-0.md) says what counts as which, and [ADR 1134](1134-formats-from-1-0-on.md) keeps the rule from 1.0 on.

## Consequences

- Diffs are small and reviews can read them.
- Every version needs a conversion and a test with a file of the version before, for good.
- Older installations cannot open files of a newer version, even if only one optional field is new. This is accepted for the certainty that nothing is lost.
- Losing comments can surprise people who write YAML by hand. The notice of rule 11 is the mitigation; keeping comments would be a later, additional feature and needs no new format.
- A JSON Schema per kind, and one that chooses by `kind`, can describe the format completely.

## Alternatives

- **One extension per kind** (`*.class.yaml`, `*.sequence.yaml`). A new kind would need a new file association in every shell, and the name could contradict the content.
- **Positions always, or in a second file.** Always: noise in every diff and a burden for files written by hand. A second file: two files that can get out of step.
- **Ignoring unknown fields.** Friendlier to older readers, but they would delete the new fields when saving.
- **An existing text format such as Mermaid or PlantUML as the file.** Both leave the arrangement to their tool, and a change in the editor could not be written back without rewriting the user's text. Mermaid is an export.
- **Keeping comments through the syntax tree of the YAML library.** Possible, but every edit would have to change the tree instead of the model, and the output would no longer be determined by the model alone.

## Amendment: JSON for exchange (ADR 0005, after 1.0)

- **Rule 1** holds for the files that people keep. A tool may write a copy of a document as JSON, named `*.uml.json`.
- **Rules 3, 12 to 18** hold for JSON as for YAML: same model, same version, same reader.
- **Rules 9 and 10.** The JSON copy has its own fixed form (ADR 0005). Saving in the editor always writes YAML: a JSON document that is opened and saved becomes a YAML file.
