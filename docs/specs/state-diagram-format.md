# Format of state diagrams, version 1

The command `cartouche` checks, converts and exports these diagrams ([guide](../guide/command-line.md)), the viewer shows them and the editor draws them ([guide](../guide/state-diagrams.md)). Validation, the layout and the SVG are in `packages/uml/src/state/`.

A state diagram is one YAML file named `*.uml.yaml`; for exchange it can also be [JSON](#json). It shows the states of an object and the transitions between them ([ADR 0009](../adr/0009-state-diagrams.md)). The rules every Cartouche document follows are in [ADR 0002](../adr/0002-uml-document-format.md). [state-diagram.schema.json](state-diagram.schema.json) describes the same fields for editors.

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
    position:
      x: 0
      y: 0
  - id: open
    name: Open
    entry: reserve stock
    exit: release stock
  - id: open-start
    type: initial
    parent: open
  - id: unpaid
    name: Unpaid
    position:
      x: 0
      y: 120
    parent: open
    do: wait for payment
  - id: paid
    name: Paid
    position:
      x: 240
      y: 120
    parent: open
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: open
  - id: begin
    from: open-start
    to: unpaid
  - id: remind
    from: unpaid
    to: unpaid
    trigger: after 7 days
    action: send reminder
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
    guard: amount is complete
  - id: cancel
    from: open
    to: end
    trigger: cancel
```

## Schema for editors

An editor that runs the [YAML language server](https://github.com/redhat-developer/yaml-language-server) completes and checks a file that binds itself to [the schema of its format](state-diagram.schema.json) with this comment as its first line:

```text
# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/state-diagram.schema.json
```

The editor (web app, desktop app and VS Code) keeps this line when it saves the file as YAML, as long as it is the first line ([ADR 0569](../adr/0569-keep-the-schema-line.md)). No other comment is kept, and a JSON file, an export and what the command `cartouche` writes have no such line. [uml.schema.json](uml.schema.json) covers every `*.uml.yaml` file, whatever its kind.

## Fields

The fields are written in the order of these tables. An unknown field is an error; only a top-level `$schema` is accepted, ignored and not written.

### Diagram

| Field | Required | Value |
| :-- | :-- | :-- |
| `kind` | yes | `state-diagram` |
| `version` | yes | `1` |
| `name` | yes | text |
| `description` | no | text |
| `direction` | no | `top-bottom`, `bottom-top`, `left-right`, `right-left` |
| `spacing` | no | `compact`, `normal`, `spacious` |
| `states` | no | list of states |
| `transitions` | no | list of transitions |
| `annotations` | no | list of [notes and frames](#notes-and-frames) |

### State

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | no | `state`, `initial`, `final`, `choice`, `fork`, `join` or `history`; `state` is the default and is not written |
| `name` | for `state` | text |
| `description` | no | text |
| `color` | no | `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb` |
| `position` | no | `x` and `y`, the top-left corner; not for a state that others lie in |
| `parent` | no | the `id` of the state this one lies in |
| `entry` | no | text, what is done on entering |
| `do` | no | text, what is done while in the state |
| `exit` | no | text, what is done on leaving |

`initial` is where a diagram, or a state with others inside, starts; `final` is where it ends. A `choice` is where one of several ways is taken by their guards; a guard `else` is the way taken when no other holds. Like `initial` and `final`, a choice needs no `name`, it is drawn as a small shape (a diamond) without name and activities, its `color` colors that shape, and no state can lie in it. A `fork` splits one way into several that are all taken, and a `join` brings several together into one. Both are like a choice, but drawn as a bar across the direction of the diagram, long enough for the transitions on one side; its `color` fills it. A `history` (shallow history) lies in a state: a way into it enters that state again at the state directly inside that was left last, and its way out, at most one, says where to go when the state was not left before. It is like a choice, but drawn as a circle with an H.

### States in states

The list of states is flat: a state that lies in another names it in `parent`. This can go on over several levels.

A state that others lie in has no `position` of its own, because its place and size follow from the states in it. A `position` is always one of the whole diagram, not relative to the parent, so moving a state into or out of another leaves its position as it is.

There are no orthogonal regions and no deep history.

### Transition

| Field | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `from` | yes | the `id` of a state |
| `to` | yes | the `id` of a state |
| `trigger` | no | text, the event that causes the transition |
| `guard` | no | text without the square brackets, the condition under which it is taken |
| `action` | no | text, what is done on the way |

A transition may start or end at a state with others inside, may cross its border and may lead back to the state it comes from.

### Notes and frames

The list `annotations` holds notes and colored frames around a group of elements ([ADR 0975](../adr/0975-notes-and-frames.md)). They have no meaning for the model.

| Field of a note | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `note` |
| `text` | yes | text |
| `to` | no | the `id` of the state or transition its line leads to |
| `color` | no | as for a state |
| `position` | no | `x` and `y`, the top-left corner |

| Field of a frame | Required | Value |
| :-- | :-- | :-- |
| `id` | yes | text |
| `type` | yes | `frame` |
| `name` | no | text |
| `color` | no | as for a state |
| `around` | yes | list of the `id`s of states and transitions, at least one |

A frame has no position and no size: both follow from its elements. A note or frame cannot name another one.

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: unpaid
    name: Unpaid
  - id: paid
    name: Paid
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: unpaid
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
  - id: close
    from: paid
    to: end
annotations:
  - id: why-events
    type: note
    text: Events, because billing may be down.
    to: pay
  - id: phase-one
    type: frame
    name: Phase 1
    around: [unpaid, paid]
```

The picture shows a note as a small card with a line to its element. A note with a `position` stands there. Any other stands beside its element, or below the diagram when it has no known `to` or there is no room beside it, and covers no state, heading of a state with states inside, label or other note. A note that lies on its element has no line.

A frame is a colored border behind its elements, with its name above them, or below them where another text stands above. A frame whose elements all lie in another frame is drawn inside that one. An unknown id in `around` is left out, and a frame without a known element is not drawn. Notes and frames do not move the elements.

The text alternative of the picture says how many notes and frames it shows. [`cartouche diff`](../guide/command-line.md#compare) lists each one that was added, removed or changed, and its picture marks it. In Mermaid and PlantUML text a note to a state is `note right of`, except to an initial or final state in Mermaid, which is `[*]` there, and to a history in PlantUML, which has no statement of its own; those, every other note and every frame are a comment (`%%`, `'`) with its text or name and the names of the elements. [Reading Mermaid](#reading-mermaid) leaves such a note out, with a notice, and does not keep the comments. [The Markdown page](class-diagram-format.md#notes-and-frames) lists them too; saving a file keeps them.

## Reading

- A document is read completely or not at all. An error names the path of the value, e.g. `states[2].position`.
- The `id` of a state, transition, note or frame is unique in the whole document.
- A `position` of a state that others lie in is an error. The JSON Schema cannot say this.
- Whether `parent`, `from` and `to` name something that exists is not a matter of the format, and neither is whether states lie in each other in a circle: such a diagram opens.
- An optional text that is empty is the same as an absent one.
- A newer `version` is refused with a request to update Cartouche.
- Version 1 only gains optional fields and values, also from Cartouche 1.0 on; a breaking change raises `version` ([ADR 1134](../adr/1134-formats-from-1-0-on.md)). So a file of an earlier release stays readable, and a file with a newer field needs a newer Cartouche.

## Validation

A diagram that can be read may still have mistakes. They are findings: they name the element by its `id` and the place in the document by its path, and they never stop a diagram from opening or being saved.

Each code with its severity and one sentence is on [the lint rules page](../guide/lint-rules.md).

| Rule | Severity | Code | Path |
| :-- | :-- | :-- | :-- |
| `from` or `to` names no state | error | `unknown-state` | `transitions[i].from` or `.to` |
| `parent` names no state | error | `unknown-parent` | `states[i].parent` |
| states lie in each other in a circle, or a state in itself; once per circle, at its first state | error | `parent-cycle` | `states[i].parent` |
| `parent` is a pseudostate (`initial`, `final`, `choice`, `fork`, `join`, `history`) | error | `pseudostate-parent` | `states[i].parent` |
| a transition leads into an initial state | error | `transition-into-initial` | `transitions[i].to` |
| a transition leaves a final state | error | `transition-out-of-final` | `transitions[i].from` |
| a second initial state with the same parent, or a second one of the diagram | error | `duplicate-initial-state` | `states[i]` |
| no transition reaches a state, see below; not for initial states | warning | `unreachable-state` | `states[i]` |
| a state with states inside, or a diagram with states, has no initial state among them | warning | `missing-initial-state` | `states[i]`, or `states` without an element |
| two states of the type `state` with the same parent have the same name | warning | `duplicate-state-name` | `states[i].name` |
| two transitions from one state have the same `trigger` and `guard`, also if both have none; from a fork, only two to the same state | warning | `duplicate-transition` | `transitions[i]` |
| a transition without a `guard` leaves a choice that more than one transition leaves; `else` is a guard | warning | `unguarded-choice` | `transitions[i]` |
| no transition leads to a choice, or none leaves it | warning | `incomplete-choice` | `states[i]` |
| more than one transition leads to a fork, or fewer than two leave it | warning | `unbalanced-fork` | `states[i]` |
| fewer than two transitions lead to a join, or more than one leaves it | warning | `unbalanced-join` | `states[i]` |
| a history without `parent` | error | `history-outside-state` | `states[i]` |
| a second history with the same parent | error | `duplicate-history` | `states[i]` |
| more than one transition leaves a history | warning | `history-ways-out` | `states[i]` |
| `to` of a note is no state or transition | error | `unknown-note-target` | `annotations[i].to` |
| an entry of `around` of a frame is no state or transition | error | `unknown-frame-element` | `annotations[i].around[j]` |
| a frame names an element more than once | warning | `repeated-frame-element` | `annotations[i].around[j]` of each but the first |

Which states are reached follows from a walk that starts at the initial states of the diagram:

- A transition leads on from a state that is reached to its target.
- Entering a state, as the target of a transition, enters it at the initial state inside, and from there the transitions of that one lead on.
- A state that is reached also reaches the states it lies in, and their transitions count for all states in them. Entering a state inside does not enter the others at their initial state.
- A way into a history is a way into the state it lies in, which is entered at its initial state too, and reaches each state and final state directly inside it, as any of them may have been left last.
- A diagram without an initial state of its own has no known start: every state that a transition from another state leads to counts as entered.

## Writing

The same diagram always gives the same bytes: the order of fields above, lists in their order, no line wrapped, one line break at the end. Unset and empty optional fields are left out, and so are the type `state` and the position of a state that others lie in. Positions are whole numbers. Comments, anchors and `$schema` are not kept, except the schema line at the top of a file the editor saves.

## JSON

A diagram can also be passed as JSON, for exchange between APIs and tools ([ADR 0005](../adr/0005-embeddable-viewer-and-json.md)). The file that is kept stays `*.uml.yaml`; a tool that writes a JSON copy names it `*.uml.json`.

```json
{
  "kind": "state-diagram",
  "version": 1,
  "name": "Order"
}
```

A JSON document has the keys, values and version of the YAML one. It is read with the same checks and written in the fixed form of [the JSON of class diagrams](class-diagram-format.md#json).

## Exports

Besides [JSON](#json), a state diagram is exported as Mermaid (`*.mmd`), as PlantUML (`*.puml`) and as Markdown (`*.md`). A Mermaid state diagram can also be [read](#reading-mermaid).

### Mermaid

The text is a `stateDiagram-v2`:

- A state is named `s0`, `s1`, … and labelled with its `name`. A state that others lie in is written as a block around them.
- `initial` and `final` states are `[*]`, in the block of their `parent`. Mermaid draws all initial states of one block as one start, and all final states as one end.
- A choice, fork or join is `state s2 <<choice>>`, `<<fork>>` or `<<join>>`, in the block of its `parent`.
- Mermaid has no history. It is written as a state named `H`, `state "H" as s3`, in the block of its `parent`, and a comment says so.
- `direction` is written for the diagram.
- A transition has the label `trigger [guard] / action`, with the parts that are set. It is written in the block that both of its states lie in. A `/` of a trigger is written as `#47;`, so that it is not read as the start of the action.
- The `description` and then `entry / …`, `do / …` and `exit / …` are lines of the state. A description that itself starts like one of these has its first letter written as a code. Mermaid allows no such lines on a state with others inside, so there they are a note next to it.
- The name of the diagram is its `accTitle`; the description and the sentences on what is drawn are its `accDescr`.

Mermaid cannot show the following. Each is written as a comment (`%%`) that names it:

- a transition between states that lie in different states, also between a state and one inside it
- a transition from a final state or to an initial state
- a transition whose `from` or `to` names no state
- the `name`, `description` and activities of a pseudostate
- a history, which is a state named `H` instead
- an initial or final state without a transition that is shown

Left out without a comment are the ids of states, except in those comments, positions, spacing and colors, and line breaks within a name or text, which become spaces. A `parent` that names no state of the type `state`, or that leads in a circle back to the state itself, leaves the state outside every block.

Names and texts are written with Mermaid's entity codes, such as `#58;` for a colon, so that none is read as a part of the syntax. An empty label becomes a space that does not break.

### Reading Mermaid

A file `*.mmd` or `*.mermaid` that starts with `stateDiagram` or `stateDiagram-v2` is read into a state diagram: by `cartouche convert`, also from the one Mermaid block of a Markdown page, and by Open in the editor.

- The name of the diagram is its `accTitle` or `title`, else the name of the file. `accDescr` is its description, without the sentences on what is drawn that the writer ends it with.
- `direction` outside of all states is the direction of the diagram.
- A state has the name that the text uses for it as its `id`. Its `name` is the text of `state "…" as`, else its first line `s : …` that is no activity, as Mermaid shows it, else that `id`. Further lines are its `description`.
- A line `entry / …`, `do / …` or `exit / …` is that activity.
- A state lies in the state in whose block it stands. A block says so before a `state` statement does, and that before a transition does.
- `[*]` at the start of a transition is the initial state of its block, at the end the final state. There is one of each per block. A `[*]` with no other transition is left out.
- A choice, fork or join (`state f <<choice>>`, `<<fork>>`, `<<join>>`, also with `[[…]]`) is a state of that type, in the block it stands in, with its texts and its transitions.
- The text of a transition is split into `trigger [guard] / action`. A text that is not written that way is the trigger as a whole.
- A note `note right of` right after the `}` of its state gives lines of that state, as the writer writes it. It gives no notice.
- Comments (`%%`, `#`) are not kept, neither are positions, spacing and colors, which the text does not have.

The state named `H` that the export writes for a history is read as a state of that name.

What Cartouche has no place for is left out, and a notice names each kind of thing once; the rest is read. `cartouche convert` prints the notices on standard error.

- Concurrent regions: the `--` within a state is left out, and the states of all regions lie in that state, with one initial and one final state.
- Every note but the one of the writer. A state that only a note names is read, as Mermaid shows it.
- Styles: `classDef`, `class`, `style`, `linkStyle` and `:::`.
- Links and callbacks: `click`.
- A direction within a state.
- Directives and settings: `%%{…}%%`, `hide empty description`, `scale`, and the settings before the diagram but `title`.

A text that is no state diagram is an error with line and column, and nothing is read. So are a choice, fork or join with a block of its own, one written without `state` (`f <<fork>>`), and states nested more than 100 deep. The ids of the initial and final state of a state with an id of more than 100 characters do not repeat it.

### PlantUML

The text stands between `@startuml` and `@enduml`, with the name of the diagram as its title:

- A state is named `s0`, `s1`, … and labelled with its `name`. A state that others lie in is written as a block around them.
- Pseudostates are states of their own with `<<start>>`, `<<end>>`, `<<choice>>`, `<<fork>>` and `<<join>>`, in the block of their `parent`, so a transition can also lead to or from one across the border of a block.
- A history is `[H]` of the block it lies in, `s1[H]` in a transition, and has no statement of its own.
- `direction` is written for the diagram.
- A transition has the label `trigger [guard] / action`, with the parts that are set.
- The `description` and then `entry / …`, `do / …` and `exit / …` are lines of the state, also of one with others inside.

PlantUML cannot show the following. Each is written as a comment (`'`):

- the description of the diagram
- the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
- the `name`, `description` and activities of a pseudostate
- a `parent` that names no state of the type `state`, or that leads in a circle back to the state itself; the state lies outside every block
- a transition whose `from` or `to` names no state
- a history that no transition starts or ends at

Left out without a comment are ids, positions, spacing and colors, and line breaks within a name or text, which become spaces. A character that PlantUML could read as syntax is written as `<U+XXXX>`, so names and texts appear as written.

### Markdown

The page has the name, the description and the picture, referred to as `<name of the file>.svg` next to the page; the export does not write the picture. It has a table of the states with what each lies in, its activities and its description, and a table of the transitions with from, to, trigger, guard and action. A reference to a state that does not exist shows the id, marked as unknown.

