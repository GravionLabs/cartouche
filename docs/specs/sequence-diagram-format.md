# Format of sequence diagrams, version 1

To draw such a diagram in the editor, see [sequence diagrams](../guide/sequence-diagrams.md) in the guide.

A sequence diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [sequence-diagram.schema.json](sequence-diagram.schema.json) describes the same fields for editors, and [uml.schema.json](uml.schema.json) chooses by `kind` between it and the schemas of class, state, activity, component, use case and deployment diagrams; [place-order.uml.yaml](../examples/place-order.uml.yaml) is a sample.

The file holds no coordinate: the order of participants and messages is the layout.

```yaml
kind: sequence-diagram
version: 1
name: Place order
participants:
  - id: customer
    name: Customer
    kind: actor
  - id: shop
    name: Shop
    kind: participant
messages:
  - id: submit
    from: customer
    to: shop
    text: submit order
    kind: sync
    activate: true
  - fragment: alt
    label: in stock
    messages:
      - id: accepted
        from: shop
        to: customer
        text: accepted
        kind: reply
    else:
      - label: sold out
        messages:
          - id: refused
            from: shop
            to: customer
            text: refused
            kind: reply
notes:
  - on: shop
    after: submit
    text: Checks the stock.
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](sequence-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/sequence-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `sequence-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `numbered` | no | `true` or `false`; `false` is not written |
| `participants` | no | list of participants, from left to right |
| `groups` | no | list of groups of participants |
| `messages` | no | list of messages, references and fragments, from top to bottom |
| `notes` | no | list of [notes](#note) at participants |
| `annotations` | no | list of [notes with a line, and frames](#notes-and-frames) |

With `numbered: true` every message is shown with a number: from 1, in the order of the file, also inside fragments. A reference has none. The numbers are not in the file.

### Participant

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |
| `kind` | yes | `actor`, `participant`, `boundary`, `control`, `entity`, `database` |

### Group

A group is a named box behind participants that stand beside each other ([ADR 0810](../adr/0810-groups-of-participants.md)).

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `name` | yes | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `participants` | no | list of `id`s of participants |

```yaml
kind: sequence-diagram
version: 1
name: Pay
participants:
  - id: customer
    name: Customer
    kind: actor
  - id: shop
    name: Shop
    kind: control
  - id: orders
    name: Orders
    kind: database
groups:
  - id: system
    name: Our system
    color: teal
    participants:
      - shop
      - orders
```

A participant is in one group at most, and groups do not nest. Neither the order of the groups nor that of the `id`s in one has a meaning: the list of participants alone says who stands where. The box reaches from the first to the last of its participants, from above their heads to the end of the lifelines; a group without a known participant is not drawn. A Cartouche that does not know the field refuses a file with it.

### Message

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of a participant |
| `to` | yes | the `id` of a participant |
| `text` | no | text |
| `kind` | yes | `sync`, `async`, `reply`, `create`, `destroy` |
| `activate` | no | `true` or `false`; `false` is not written |

### Fragment

An entry of a list of messages with the field `fragment` is a fragment, one with the field `ref` a reference, any other a message. Fragments nest.

| Field | Required | Value |
| :-- | :-- | :-- |
| `fragment` | yes | `alt`, `opt`, `loop`, `par`, `break`, `critical` |
| `label` | no | text, e.g. the condition |
| `messages` | no | list of messages, references and fragments |
| `else` | no | list of further branches, each with `label` and `messages`, both optional |

The first branch of a `critical` fragment is what has to happen; its further branches, under `else` as those of an `alt`, are its options, each with the circumstance it handles as `label`.

### Reference

A reference to another interaction (UML's interaction use). It stands wherever a message can, and is drawn as a frame with `ref` in the corner and the text in the middle, across all lifelines from the leftmost to the rightmost participant of `over`.

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `ref` | yes | text: what it refers to |
| `over` | yes | list of `id`s of participants, at least one |
| `file` | no | a path to another diagram, relative to the folder of this file; an editor opens it when the user asks for it, and `cartouche lint` [checks it](#validation) |

```yaml
kind: sequence-diagram
version: 1
name: Check out
participants:
  - id: shop
    name: Shop
    kind: participant
  - id: bank
    name: Bank
    kind: boundary
messages:
  - id: payment
    ref: Take the payment
    over:
      - shop
      - bank
    file: payment.uml.yaml
```

Mermaid has no `ref`: the export writes a note over the participants with the text. The `file` is not exported to Mermaid.

### Note

| Field | Required | Value |
| :-- | :-- | :-- |
| `on` | yes | the `id` of a participant, or a list of `id`s, at least one |
| `after` | no | the `id` of the message or reference the note follows; without it the note stands before the first message |
| `text` | yes | text |

A note at one participant is drawn beside its lifeline. A note over several is drawn across all lifelines from the leftmost to the rightmost of them, as a reference is. One `id` is written without a list; a list with one `id` is read as that `id`.

```yaml
kind: sequence-diagram
version: 1
name: Order number
participants:
  - id: customer
    name: Customer
    kind: actor
  - id: shop
    name: Shop
    kind: control
messages:
  - id: submit
    from: customer
    to: shop
    text: submit order
    kind: sync
notes:
  - on: shop
    after: submit
    text: Checks the stock.
  - on:
      - customer
      - shop
    text: Both see the order number.
```

Mermaid and PlantUML write `note over` with the first and the last participant. Reading Mermaid keeps the participants the note names. A Cartouche that only knows a single `id` refuses a file with a list.

### Notes and frames

The list `annotations` holds notes with a line to an element, and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | yes | the `id` of the participant, group, message or reference its line leads to |
| `color` | no | as for a [group](#group) |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for a [group](#group) |
| `around` | yes | list of the `id`s of participants, groups, messages and references, at least one |

A note here always leads to an element and is placed automatically, as the elements are: one without `to` or with a `position` is refused at reading. A frame has no position and no size either. A note or frame cannot name another one. Nor can it name a fragment or one of the `notes` of the diagram, which have no `id`; those `notes` are something else and stay as they are.

```yaml
kind: sequence-diagram
version: 1
name: Pay
participants:
  - id: shop
    name: Shop
    kind: control
  - id: bank
    name: Bank
    kind: boundary
messages:
  - id: charge
    from: shop
    to: bank
    text: charge
    kind: sync
  - id: charged
    from: bank
    to: shop
    kind: reply
annotations:
  - id: why-retry
    type: note
    text: Sent again after 5 s.
    to: charge
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - charge
      - charged
```

The picture shows a note as a small card with a line to its element, beside it or, without room there, below the diagram. It covers no head, message text, activation, name of a group, label of a fragment, reference or note. A frame is a colored border behind its elements, with its name above them, or below them where something stands above, and it moves along the border where both ends are taken; of a participant it encloses the head, not the lifeline. Notes and frames move no element, and the picture grows for them. A note whose `to` is unknown stands below the diagram without a line; an unknown `id` in `around` is left out, and a frame without a known element is not drawn.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. Mermaid and PlantUML text have them as comments (`%%`, `'`), each with its text or name and the names of the elements. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Element ids

`pathOf` and `elementAt` of the kind connect the diagram with its file. Participants, groups, messages, references and the entries of `annotations` are named by their `id`. Fragments and the entries of `notes` have no `id` in the file; each is named `@` followed by its path, e.g.

| Element | Name |
| :-- | :-- |
| the third entry of `messages` | `@messages[2]` |
| a fragment in a further branch of it | `@messages[2].else[0].messages[1]` |
| the first note | `@notes[0]` |

If a participant, group, message or entry of `annotations` has that very `id`, a further `@` is put in front until the name is free. A name of this form holds only for the model it was made from: inserting or moving an entry changes it.

`elementAt` gives the innermost element that holds the value at a path. A branch is not an element of its own: its `label` belongs to the fragment.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `messages[2].else[0].messages[0].to`.
- The `id` of a participant, group, message, reference or entry of `annotations` is unique among all of them, also those inside fragments.
- Whether `from`, `to`, `on`, `after`, `around` and the `participants` of a group name something that exists is not a matter of the format: such a diagram opens, and validation reports it.
- An optional text that is empty is the same as an absent one, and so is an empty `else`, `groups`, `notes` or `annotations`.
- A note in `annotations` without `to`, or with an empty one, and one with a `position` are errors.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Validation

A diagram that can be read may still have mistakes. They are findings: they name the element by its element id and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` of a message is no participant | error | `unknown-participant` | path of the message, `.from` or `.to` |
| `on` of a note, or an entry of it, is no participant | error | `unknown-participant` | `notes[i].on`, for a list `notes[i].on[j]` |
| `on` of a note names a participant again | warning | `repeated-participant` | `notes[i].on[j]` |
| an entry of `participants` of a group is no participant | error | `unknown-participant` | `groups[i].participants[j]` |
| a group names a participant again | warning | `repeated-participant` | `groups[i].participants[j]` |
| a participant is in an earlier group too | error | `participant-in-two-groups` | `groups[i].participants[j]` |
| the participants of a group do not stand beside each other | error | `group-apart` | `groups[i].participants` |
| a group names no participant | warning | `empty-group` | `groups[i]` |
| an entry of `over` of a reference is no participant | error | `unknown-participant` | path of the reference, `.over[i]` |
| the `file` of a reference is an absolute path or has a scheme, such as `https:` or a drive letter | warning | `file-not-relative` | path of the reference, `.file` |
| the `file` of a reference does not exist | warning | `file-not-found` | path of the reference |
| the `file` of a reference is there but is no sequence diagram | warning | `file-not-a-sequence-diagram` | path of the reference |
| a message goes to a participant after a `destroy` message to it | error | `destroyed-participant` | path of the message, `.to` |
| a `create` message goes to a participant that already took part, as sender or receiver | error | `created-participant-exists` | path of the message, `.to` |
| `after` of a note is no message or reference | error | `unknown-message` | `notes[i].after` |
| a `reply` has no earlier `sync` message in the other direction | warning | `reply-without-call` | path of the message |
| a fragment has no message in any of its branches | info | `empty-fragment` | path of the fragment |
| `to` of a note in `annotations` is no participant, group, message or reference | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no participant, group, message or reference | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

The last two rules on `file` need the files beside the diagram, so only `cartouche lint` and the **Problems** list of VS Code have them, not that of the editor in the browser and the desktop app. The path is taken from the folder of the diagram, also with `../`. A folder, or a file that cannot be read as a diagram, is no sequence diagram. There is no such finding for a diagram from standard input or one that was never saved, for a path that is not relative, and for a file that may not be read or is larger than the 5 MB of a diagram. A finding says nothing of the content of the named file, and the references in that file are not followed.

A participant in `over` of a reference has taken part, so a later `create` message to it is an error.

The rules look into nested fragments, in the order of the file. The branches of a fragment exclude each other, as those of an `alt` do: each is checked from the state before the fragment, and what follows the fragment comes after every branch. Three exceptions: the first branch of a `critical` always runs, and each of its options is checked from the state after it; the branches of a `par` all run and are checked one after the other, and nothing of a `break` counts for what follows it, because it ends the enclosing fragment.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "sequence-diagram",
  "version": 1,
  "name": "Order"
}
```

- **The same document.** A JSON document has the keys, values and version of the YAML one, so the fields above and [sequence-diagram.schema.json](sequence-diagram.schema.json) describe it too.
- **Reading.** JSON is read as YAML 1.2, which contains it, with the same checks and limits. The content decides, never the file name. An error in the syntax has its line and column, and so has every finding of `cartouche lint`.
- **Writing** has one fixed form: UTF-8 without byte order mark, two spaces of indentation, a line break (`\n`) after each line and at the end, keys and lists in the order of the YAML form, unset and empty optional fields left out, no `$schema`, strings escaped as `JSON.stringify` does. The same diagram always gives the same bytes.
- **Comments** of a YAML file are not in its JSON copy.

`cartouche convert` writes one form from the other, `cartouche export --to json` and the export menu of the editor write the copy. The editor opens JSON and always saves YAML: it never writes into a `*.json` file.

## Text exports

The kind has the exporters Mermaid (`<name>.mmd`), PlantUML (`<name>.puml`), Markdown (`<name>.md`) and [JSON](#json). This section says what the Mermaid text does with groups, and what the PlantUML text shows and leaves out.

### Groups in Mermaid

A group is written as a `box` with its color, mostly see-through, or `transparent` without one. Mermaid creates participants only outside of a box, so one that a `create` message brings into being is not in it. A group without a known participant is left out, a participant in two groups is in the box of the first, and a group whose participants stand apart is written as several boxes.

Reading Mermaid makes a group of each `box`. Its color is kept when it is a name of CSS, `rgb` or `rgba`, without how see-through it is. A box without a name is called `Group`, one without participants is left out, and participants that were named before their box are moved beside the others in it.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written. [Cartouche reads such a text back](../guide/sequence-diagrams.md#from-plantuml).

`numbered` is written as `autonumber`, in PlantUML as in Mermaid. A message that is left out or written as a comment has no number there, so those after it are numbered one lower than in the diagram.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram
- the `file` of a reference
- a group without a known participant, the unknown participants of any other group, and a participant in a second group
- a reference over no known participant, and the unknown participants of any other reference
- a message from or to an unknown participant, a note over no known participant, and the unknown participants of any other note
- `create` for a participant that already took part, or that creates itself, and a second `destroy` of a participant; each is written as an ordinary message
- `activate` of a `reply` of a participant to itself while an activation of it is open, and of a message that destroys its receiver or reaches one that is destroyed already

A group is written as a `box` with a light tint of its color, one whose participants stand apart as several boxes. A note that follows an unknown message is written at the end. A reference or note over several participants reaches from the first to the last of them. Left out without a comment are the ids, and line breaks within a name or text, which become spaces.
