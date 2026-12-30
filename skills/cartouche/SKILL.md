---
name: cartouche
description: Write, check, compare and export UML class diagrams, sequence diagrams, state diagrams, activity diagrams, component diagrams, use case diagrams, deployment diagrams (*.uml.yaml), entity-relationship diagrams (*.er.yaml), C4 context and container diagrams (*.c4.yaml), mind maps (*.mindmap.yaml), flowcharts (*.flow.yaml) and data flow diagrams with trust boundaries (*.dfd.yaml) as YAML files with the cartouche command. Use when the user wants to draw, design, document, review or check a class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 or data flow diagram, a mind map or a flowchart kept in git, lint a *.uml.yaml, *.er.yaml, *.c4.yaml, *.mindmap.yaml, *.flow.yaml or *.dfd.yaml file, or export one as SVG, PNG, Mermaid, PlantUML or a Markdown page.
license: MIT OR Apache-2.0
compatibility: Needs the cartouche command (Node 22.17 or later); the skill says how to install it.
---

# Cartouche: class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts in YAML

Cartouche keeps a diagram as a small YAML file next to the code it describes: `*.uml.yaml` for UML, `*.er.yaml` for an
entity-relationship diagram, `*.c4.yaml` for a C4 context or container diagram, `*.mindmap.yaml` for a mind map, `*.flow.yaml` for a flowchart, `*.dfd.yaml` for a data flow diagram. One file holds one diagram; its `kind` is `class-diagram`, `sequence-diagram`,
`state-diagram`, `activity-diagram`, `component-diagram`, `use-case-diagram`, `deployment-diagram`, `er-diagram`, `c4-diagram`, `mindmap`, `flowchart` or `data-flow-diagram`. The `cartouche` command checks and draws them.

Use this skill when the user asks for a class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 or data flow diagram (a threat model starts from one), a mind map or a flowchart that should live in the
repository, or has a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file to change, check or export. To draw existing C# code, use `import` (below) and then lint the result and tell the user what it left out. For other
languages, or for more than the types, read the code and write the diagram from it.

## Before you start

Check that the command is there:

```sh
cartouche --help
```

If it is not, ask the user before you install it. It comes from the latest release and needs Node 22.17 or later:

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

Inside a clone of the Cartouche repository, `node packages/cartouche/dist/cli.js` works without installing.

## The loop

Do all four steps every time you write or change a diagram.

1. **Write** the YAML file, named `<name>.uml.yaml`, `<name>.er.yaml` for an entity-relationship diagram, `<name>.c4.yaml`
   for a C4 diagram, `<name>.mindmap.yaml` for a mind map, `<name>.flow.yaml` for a flowchart, or `<name>.dfd.yaml` for a data
   flow diagram.
2. **Check** it:

   ```sh
   cartouche lint docs/order.uml.yaml
   ```

3. **Fix** what it reports and lint again, until there is no error. Fix warnings too, or tell the user why one stays. A team that wants CI to fail on warnings uses `--max-warnings <n>`: it exits `1` when there are more than `n` warnings in all.
4. **Export** it:

   ```sh
   cartouche export docs/order.uml.yaml --to svg --out docs/order.svg
   ```

### lint

`cartouche lint [--format text|json|github] [--max-warnings <n>] <files or globs>` prints one finding per line,
`file:line:column: severity code: message`, and nothing when all is well. Severities are `error` (fix it), `warning`
(probably a mistake) and `info` (a hint). A file that cannot be read as a diagram, e.g. with an unknown field, has one
finding with the code `format`; fix it and lint again, because the other checks have not run yet.
Every code of the checks with its severity and one sentence is listed on <https://github.com/GravionLabs/cartouche/blob/main/docs/guide/lint-rules.md>; read it before you explain a finding.
`--format json` gives `{ "findings": [{ file, line, column, severity, code, message, elementId }] }`.
`--format github` is for a step of GitHub Actions: each finding becomes an annotation at its line (`error`, `warning`,
`notice` for an info). Run it in the root of the repository, so that the paths of the files fit.

Exit codes: `0` no errors (there may be warnings and infos, so read the output), `1` errors, `2` wrong use.

### export

`cartouche export <file> --to svg|png|mermaid|plantuml|md|json [--out <path>] [--theme light|dark|auto] [--scale <n>] [--background none] [--force]`

- `plantuml` writes PlantUML text (`.puml`) for class, sequence, state, activity, component, use case,
  deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts. It has no positions, and only that of a mind map has colors; most of what else it cannot show is a `'` comment.
  A C4 diagram is written as plain PlantUML, without the C4 library.
- Without `--out` the result goes to standard output.
- `--theme auto` (`svg` only; exit `2` with `png`) writes one picture that is light or dark as the reader's system asks, for
  a plain `<img>` or `![…](…)`. Where a program ignores `prefers-color-scheme`, it is the light picture; it does not
  follow a theme button of the page.
- `--background none` (`svg` and `png` only) makes the picture transparent; the colors stay those of `--theme`.
- Several diagrams go into a folder with one call:
  `cartouche export "docs/**/*.uml.yaml" --to svg --out-dir docs/images`. Each file is named after its diagram, with the
  ending of the target, directly in the folder. `--name "{name}-{theme}"` sets the name before the ending (only these two
  placeholders), so light and dark (`--theme dark`) fit into one folder; use the same options for `--to md`. Two diagrams
  that would get one name write nothing (exit `2`); a diagram that cannot be read is reported, the others are written
  (exit `1`).
- An existing file is replaced only with `--force`, so exporting again after a change needs it. Do not use it on a
  file that you did not export yourself without asking.
- `md` is a page that shows the picture as `<name>.svg` next to it, `<name>` being that of `--out`: export the SVG
  under that name too.
- To look at a diagram yourself (if you can read images), export a PNG and open it:
  `cartouche export docs/order.uml.yaml --to png --out /tmp/order.png`.
- A PNG has twice the size of the SVG unless `--scale <n>` asks otherwise (a number from 0.5 to 8; it needs `--to png`).
  It has at most 16384 px per side. A larger diagram is reduced, with a line on standard error; use `svg` when
  the text has to stay sharp.

Exit codes: `0` written, `1` the diagram cannot be read or drawn, `2` wrong use. Export does not validate: lint first.

To check that committed exports still show their diagrams, repeat the call that wrote them with `--check`, with `--out`
or `--out-dir`: `cartouche export "docs/**/*.uml.yaml" --to svg --out-dir docs/images --check`. It writes nothing, names
each file that is missing or differs, and ends with `0` (up to date), `1` (outdated, or a diagram cannot be read) or `2`
(wrong use). CRLF and LF count as the same. It refuses `png`, whose bytes are not known to be the same on every system,
and `--force`. It does not report a file in the folder that no diagram gives.

### convert and JSON

`cartouche convert <file> --to yaml|json [--out <path>] [--force]`

A diagram can be JSON as well, with the same keys and checks; `lint` and `export` take it. Use JSON only to pass a
diagram to an API or a tool, named `<name>.uml.json`, `<name>.er.json`, `<name>.c4.json`, `<name>.mindmap.json`, `<name>.flow.json` or `<name>.dfd.json`. Keep the file in the repository as YAML: `convert` never
writes JSON into a `*.yaml` file or YAML into a `*.json` file. Comments of a YAML file are lost in the JSON copy. Exit
codes: as for `export`.

`convert` also reads a Mermaid class (`classDiagram`), sequence (`sequenceDiagram`), state (`stateDiagram-v2`,
`stateDiagram`), entity-relationship diagram (`erDiagram`), mind map (`mindmap`) or flowchart (`flowchart`, `graph`), from a `*.mmd` or `*.mermaid` file or a `*.md` file with
exactly one Mermaid block:

```sh
cartouche convert diagram.mmd --to yaml --out docs/diagram.uml.yaml
```

What it leaves out is named on standard error; tell the user, then lint the result. An entity-relationship diagram
belongs in `<name>.er.yaml`, a mind map in `<name>.mindmap.yaml`, a flowchart in `<name>.flow.yaml`, the three others in `<name>.uml.yaml`. Other kinds of Mermaid diagrams are not read.

It also reads a Docker Compose file into a deployment diagram, when the name ends in `compose.yaml` or `compose.yml`, or is like `compose.dev.yml`, and
the file has no field `kind` at its top:

```sh
cartouche convert compose.yaml --to yaml --out docs/services.uml.yaml
```

Each service is a node with its `image` as an artifact in it, each entry of `depends_on` a `communication-path`; the
description of a service says what it depends on and names its networks, its named volumes (with their paths in the
container) and its published ports (`ports`, as written). Left out are paths of the host, `tmpfs` and anonymous volumes,
`network_mode`, `expose`, the settings of networks and volumes, networks and volumes that no service uses and all other
settings, so no value of `environment` or `secrets` gets out. `include` and `extends` are not followed.

`convert` also reads the `CREATE TABLE` statements of an SQL file (`*.sql`) of PostgreSQL, SQLite, MySQL or MariaDB into an
entity-relationship diagram (`cartouche convert schema.sql --to yaml --out docs/shop.er.yaml`): columns with their
types, keys, and a relationship per foreign key, also from a dump of `mysqldump` or of `pg_dump` in the plain format: keys and columns that
`ALTER TABLE` adds, `CREATE UNIQUE INDEX`, `COMMENT ON TABLE` and the `COMMENT` of a table are read and rows are skipped. Other statements,
defaults, checks and the like are left out and named on standard error.

`convert` also reads a DBML file (`*.dbml`), the language of dbdiagram.io, into an entity-relationship diagram
(`cartouche convert schema.dbml --to yaml --out docs/shop.er.yaml`): tables with their columns and notes, table
partials and every form of `Ref`. Enumerations, table groups, records, defaults and the like are left out and named on
standard error.

`convert` also reads a PlantUML class or sequence diagram from a `*.puml` or `*.plantuml` file, between `@startuml` and
`@enduml` (`cartouche convert shop.puml --to yaml --out docs/shop.uml.yaml`); the content says which of the two it is.
In a class diagram the class syntax of hand-written text is read, such as `extends`, `Class : member`, `a.b.C` and
arrows with a direction. What has no place, such as `skinparam`, colors, links, `legend`, association classes or
`!include`, is left out and named on standard error; other statements, such as `!if`, are refused at their line. In a
sequence diagram participants, the arrows `->`, `->>`, `-->`, `-->>` and their mirrored forms, `create`, `destroy`,
activations, `alt`, `opt`, `loop`, `par`, `break`, `critical`, one-line notes and `ref over`, `box`, `autonumber` and
`title` are read; anything else, also `skinparam` or `++`, is refused at its line. Other kinds of PlantUML diagrams are
refused.

### import

`cartouche import <files or folders> [--out <path>] [--name <text>] [--max-types <n>] [--public-only]
[--without-members] [--dependencies] [--force]`

Writes a class diagram of the C# types in the files and folders, with namespaces as packages:
`cartouche import src/Domain --out docs/domain.uml.yaml`. It has the types, the values of enumerations,
attributes and methods, and as relations inheritance, realizations and associations (a field or property whose type
is in the diagram, which is then no attribute); `--dependencies` adds a dependency to each type that only methods
use. No composition or aggregation: add those from the code, then lint. `--public-only` leaves out what
is not public, `--without-members` attributes and methods, not the relations; use them for a large folder. Folders are read without `bin/`, `obj/`,
`node_modules/`, hidden folders, `*.g.cs`, `*.Designer.cs` and symbolic links. Above 200 types it writes nothing: choose
a smaller folder, or raise the limit with `--max-types`. What it leaves out is named on standard error, as
`path:line: message`; tell the user. Exit codes: `0` written, `1` no type or too many, `2` wrong use. It writes the whole
diagram anew, so do not use `--force` on a diagram that was changed by hand without asking.

### Standard input

`lint`, `export` and `convert` take `-` as the file and read the diagram from standard input, so a text you hold needs
no temporary file: `git show main:docs/order.uml.yaml | cartouche lint -`. It is read as YAML or JSON only; a Mermaid
or PlantUML text or a Compose file needs a file name. Findings name it `<stdin>`, and `export - --to md` needs `--out`, which names the picture of the
page. The Markdown page of a diagram with `annotations` ends with a section "Notes and frames": the notes with the
element each leads to, and the frames with their elements.

### diff

`cartouche diff <old> <new> [--format text|json] [--positions] [--exit-zero]`

Compares two class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 or data flow
diagrams, mind maps or flowcharts of the same kind. Says which elements were added, removed or changed, one line each;
use it to tell the user what you changed, or to review a change of a diagram: `git show main:docs/order.uml.yaml |
cartouche diff - docs/order.uml.yaml`. Changed positions are only counted unless `--positions` is given. Keep the ids of
elements, as they are what is matched. Notes and frames in `annotations` are compared in every kind.

`cartouche diff <old> <new> --to svg|png [--out <path>] [--theme light|dark|auto] [--force]` draws both states in one
picture with added, removed and changed elements marked; use it to show the user a change. Same exit codes.

Exit codes: `0` no difference, `1` a difference (`0` with `--exit-zero`), `2` error, such as two different kinds.

## Rules for all formats

- `kind`, `version: 1` and `name` are required. An unknown field is an error.
- Ids are unique in the whole file. References (`from`, `to`, `package`, `parent`, `on`, `after`) name ids, not names. Attributes and methods have no id.
- Quote values that YAML would read as something else: the visibilities `"-"`, `"#"` and `"~"`, a multiplicity that is
  a number (`"1"`), and any text with `: ` in it.
- The Cartouche editor keeps no comment of a file it saves, except a `# yaml-language-server: $schema=…` first line. Put
  text that must stay into `description` or `notes`.

## Notes and frames

Every kind has the optional list `annotations`, always last: notes and colored frames that explain the diagram and mean
nothing for the model. The fields of each kind are in its section below.

- A note is a card with a `text`. With `to` it has a line to an element, without it is free. A frame is a border `around`
  elements, with an optional `name`. Both may have a `color`.
- In sequence diagrams and mind maps a note needs `to` and has no `position`.
- Use a frame to point something out; use a package, system, boundary or group when the elements belong together in the
  model.
- Delete or rename an element and fix `to` and `around` too: `lint` reports an id that does not exist.
- The `notes` of a class and of a sequence diagram are something else: text of the class, or a step of the sequence.

A free note, a note to a class and two frames:

```yaml
kind: class-diagram
version: 1
name: Payment with notes and frames
description: A checkout pays through a provider that can be exchanged, with notes and frames that explain it.
classes:
  - id: cart
    name: Cart
    methods:
      - visibility: +
        name: total
        returns: Money
  - id: checkout
    name: Checkout
    methods:
      - visibility: +
        name: pay
        params: "amount: Money"
        returns: Receipt
  - id: payment-provider
    name: PaymentProvider
    stereotype: interface
    methods:
      - visibility: +
        name: charge
        params: "amount: Money"
        returns: Receipt
  - id: card-provider
    name: CardProvider
  - id: invoice-provider
    name: InvoiceProvider
relations:
  - id: cart-checkout
    kind: association
    from: cart
    to: checkout
    navigable: to
  - id: checkout-provider
    kind: association
    from: checkout
    to: payment-provider
    navigable: to
  - id: card-realizes-provider
    kind: realization
    from: card-provider
    to: payment-provider
  - id: invoice-realizes-provider
    kind: realization
    from: invoice-provider
    to: payment-provider
annotations:
  - id: open-question
    type: note
    text: Refunds are not drawn yet.
  - id: why-interface
    type: note
    text: The checkout does not know who takes the money.
    to: payment-provider
  - id: ordering
    type: frame
    name: Ordering
    color: blue
    around:
      - cart
      - checkout
  - id: providers
    type: frame
    name: Providers
    color: teal
    around:
      - payment-provider
      - card-provider
      - invoice-provider
```

## Class diagrams

Lists: `packages`, `classes`, `relations` and `annotations`, all optional.

- A package has `id` and `name`, and may have `parent`, `layer` and `description`. A package inside another names it in
  `parent`; the list is flat, and a class names only the package it lies in directly. `lint` reports an unknown parent
  and packages that lie in each other in a circle. The picture draws a package inside its parent, which grows
  to hold it; Mermaid and PlantUML export nest them too.
- A class has `id` and `name`, and may have `package`, `stereotype` (without guillemets), `abstract`, `values`,
  `attributes`, `methods`, `notes` (list of texts) and `color`.
- An enumeration has the stereotype `enumeration` and lists its `values` (texts, no visibility): `values: [OPEN, PAID]`.
- An attribute has `visibility` (`+`, `-`, `#`, `~`; required), `name` and `type`. A method has `visibility`, `name`,
  `params` (one text, what stands between the parentheses) and `returns`.
- Both may have `static: true` (drawn underlined), a method also `abstract: true` (drawn in italics). They stand after
  `visibility`, `static` first. An attribute has no `abstract`.
- A relation has `id`, `kind`, `from`, `to`, and may have `navigable`, `label`, `multiplicity` (`from`, `to`) and `bends`. Kinds:
  `association`, `dependency`, `inheritance`, `aggregation`, `composition`, `realization`.
- Direction: `from` of an `inheritance` is the subclass, of a `realization` the implementing class, and of an
  `aggregation` or `composition` the whole.
- `navigable` (`to`, `from`, `both`) is for an `association` only and names the ends with an open arrowhead: `to` when
  `from` knows `to`. Leave it out when the direction is not meant to be said.
- `bends` is a list of points (`x`, `y`, whole numbers in the coordinates of the diagram) that the line of a relation
  passes, in the order from `from` to `to`, without its ends. Leave it out unless the user asks for a certain way: the
  line finds its own. Keep the ones a file already has: they may be placed by hand in the editor. Mermaid and PlantUML
  export leave them out.
- `annotations` is the last list. A note has `id`, `type: note` and `text`, and may have `to` (the id of the package,
  class or relation it is about) and `color`. A frame has `id`, `type: frame` and `around` (at least one id of a
  package, class or relation), and may have `name` and `color`. `lint` reports an unknown id in `to` or `around`, and
  one that `around` has twice. The picture shows both and places them by itself; Mermaid and PlantUML text have a note
  to a class as a note and everything else as comments.
- Leave out `position` and `size`: the layout is computed. Keep the ones a file already has.

```yaml
kind: class-diagram
version: 1
name: Order domain
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
    attributes:
      - visibility: "-"
        name: total
        type: Money
    methods:
      - visibility: +
        static: true
        name: create
        returns: Order
      - visibility: +
        name: addLine
        params: "productId: string, quantity: number"
        returns: void
  - id: line
    name: OrderLine
    package: domain
  - id: repository
    name: OrderRepository
    stereotype: interface
    methods:
      - visibility: +
        name: save
        params: "order: Order"
        returns: Promise<void>
  - id: sql-repository
    name: SqlOrderRepository
relations:
  - id: order-lines
    kind: composition
    from: order
    to: line
    multiplicity:
      from: "1"
      to: 1..*
  - id: repository-order
    kind: association
    from: repository
    to: order
    navigable: to
  - id: sql-realizes-repository
    kind: realization
    from: sql-repository
    to: repository
annotations:
  - id: why-interface
    type: note
    text: The domain does not know the database.
    to: repository
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around: [order, line]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/class-diagram-format.md>

## Sequence diagrams

Lists: `participants` (left to right), `groups` (optional), `messages` (top to bottom), `notes` and `annotations` (optional). There are no coordinates: the order is
the layout.

- A participant has `id`, `name` and `kind`: `actor`, `participant`, `boundary`, `control`, `entity`, `database`.
- A group draws a named box behind participants that stand beside each other: `id`, `name`, `participants` (their ids)
  and may have `color` (a palette name or `#rrggbb`). A participant is in one group at most, and groups do not nest.
  `lint` reports an unknown participant, one in two groups and a group whose participants do not follow each other in
  `participants`, and warns about an empty group. Mermaid and PlantUML export write a `box`, and reading a Mermaid `box`
  makes a group.
- A message has `id`, `from`, `to`, `kind` and may have `text` and `activate`. Kinds: `sync`, `async`, `reply`,
  `create`, `destroy`. A `reply` answers an earlier `sync` in the other direction.
- A reference to another interaction (UML `ref`) stands in the list of messages: `id`, `ref` (its text), `over`
  (participant ids, at least one) and may have `file`, a relative path to another diagram. It has no `from`, `to` or
  `kind`; a note may follow it. Mermaid export writes it as a note. Write `file` relative to the folder of the file
  that holds it, with the ending of a diagram, and inside the same project folder: the entry "Open diagram" of the
  editor opens nothing else. VS Code opens only the YAML form. The entry is missing in the web app, which cannot reach
  the files beside the diagram. `lint` warns when the
  file does not exist (`file-not-found`) or is no sequence diagram (`file-not-a-sequence-diagram`), but not for a diagram
  from standard input. Of the editors, only the Problems list of VS Code has these two.
- A fragment stands in the list of messages and has no `id`: `fragment` (`alt`, `opt`, `loop`, `par`, `break`, `critical`),
  `label`, `messages`, and for further branches `else` (each with `label` and `messages`). The options of a `critical` are its `else` branches. Fragments nest.
- A note has `on`, `text`, and may have `after` (a message). `on` is one participant id, or a list of ids for a
  note over several, drawn from the leftmost to the rightmost of them. Write one id without a list.
- `annotations` is the last list, for notes with a line and for frames. A note has `id`, `type: note`, `text` and `to`
  (the id of a participant, group, message or reference), and may have `color`; without `to` or with `position` the
  file is refused. A frame has `id`, `type: frame` and `around` (at least one such id), and may have `name` and
  `color`. A fragment and an entry of `notes` have no id and cannot be named. The picture places both by itself;
  Mermaid and PlantUML text have them as comments.
- `numbered: true` on the diagram (after `description`) shows a number on every message, from 1 in their order, also
  inside fragments; a reference has none. Do not write numbers into the texts. Mermaid and PlantUML export write
  `autonumber`, and reading a Mermaid `autonumber` sets the field.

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
    kind: control
  - id: orders
    name: Orders
    kind: database
groups:
  - id: system
    name: Our system
    participants:
      - shop
      - orders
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
      - id: save
        from: shop
        to: orders
        text: save(order)
        kind: sync
      - id: payment
        ref: Take the payment
        over:
          - customer
          - shop
        file: payment.uml.yaml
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
annotations:
  - id: why-first
    type: note
    text: Saved before the payment.
    to: save
  - id: phase-one
    type: frame
    name: Phase 1
    around:
      - submit
      - save
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/sequence-diagram-format.md>

## State diagrams

The states of one object and the transitions between them. Lists: `states`, `transitions` and `annotations` (optional). There are no
orthogonal regions and no deep history.

- A state has `id` and `name`, and may have `type`, `description`, `color`, `parent`, `entry`, `do` and `exit`.
- `type` is `state` (the default, leave it out), `initial`, `final`, `choice`, `fork`, `join` or `history`; all but `state` need no `name`.
- A `choice` is a diamond where one of several ways is taken. It needs a transition in and one out; with several
  out, give each a `guard`, and `else` to the way for the rest. No state can lie in it.
- A `fork` is a bar that splits one transition into several that are all taken: one in, two or more out. A `join`
  brings them together: two or more in, one out. No state can lie in either.
- A `history` enters a state again where it was left (shallow history). It names that state in `parent`, one per
  state, and has at most one way out, to where to go the first time. No state can lie in it.
- A state inside another names it in `parent`; the list is flat. Give each state with others inside, and the
  diagram, one `initial` state.
- A transition has `id`, `from`, `to`, and may have `trigger` (the event), `guard` (the condition, without square
  brackets) and `action`. It is drawn as `trigger [guard] / action`.
- No transition leads into an `initial` state or leaves a `final` one.
- Quote names that YAML would read as something else, such as `"On"` and `"Off"`.
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- Mermaid export cannot show a transition between states that lie in different states; it writes it as a comment.
- `annotations` is the last list. A note has `id`, `type: note` and `text`, and may have `to` (the id of the state or
  transition it is about) and `color`. A frame has `id`, `type: frame` and `around` (at least one id of such
  elements), and may have `name` and `color`. `lint` reports an unknown id in `to` or `around`, and one that `around`
  has twice. The picture shows both and places them by itself; Mermaid and PlantUML text have most notes to a state as
  notes and everything else as comments.

```yaml
kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
    entry: reserve stock
  - id: open-start
    type: initial
    parent: open
  - id: unpaid
    name: Unpaid
    parent: open
  - id: paid
    name: Paid
    parent: open
    do: pick and pack
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: open
  - id: begin
    from: open-start
    to: unpaid
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
    guard: amount is complete
    action: send receipt
  - id: cancel
    from: open
    to: end
    trigger: cancel
annotations:
  - id: why-receipt
    type: note
    text: The receipt is a legal duty.
    to: pay
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/state-diagram-format.md>

## Activity diagrams

A flow of work with decisions and parallel paths. Lists: `lanes` (optional), `nodes`, `flows` and `annotations` (optional). There are no object
nodes or activities inside others. For the states of one object use a state diagram, for messages between
participants a sequence diagram.

- A lane (swimlane: who does it) has `id` and `name`; the order of the list is the order of the lanes. A node
  names its lane in `lane`. In a diagram with lanes, give every node one. SVG and PNG draw them as
  columns (rows for `left-right` and `right-left`) and move the nodes of a lane into it, so positions are not needed.
  `lint` reports a `lane` that names no lane and warns about a node without one. Mermaid export writes each lane as a
  `subgraph`, Markdown export adds a column "Lane" to the table of the nodes.
- A node has `id`, and may have `type`, `name`, `description`, `color` and `lane`.
- `type` is `action` (the default, leave it out), `initial`, `final`, `decision` (the diamond) or `fork` (the bar).
  An action needs a `name`, a decision may have one, the others must not have one.
- A decision splits into alternatives or merges them; a fork starts parallel paths or joins them. There is no
  `merge` or `join` type: it follows from the flows.
- A flow has `id`, `from`, `to`, and may have `guard` (the condition, without square brackets). It may lead back.
- Only a decision or a fork has more than one flow out. At most one flow out of a decision is without a guard;
  flows out of a fork have none. No flow leads into an `initial` node or leaves a `final` one.
- Quote guards and names that YAML would read as something else.
- `annotations` is the last list. A note has `id`, `type: note` and `text`, and may have `to` (the id of the lane,
  node or flow it is about) and `color`. A frame has `id`, `type: frame` and `around` (at least one id of such
  elements), and may have `name` and `color`. `lint` reports an unknown id in `to` or `around`, and one that `around`
  has twice. The picture shows both and places them by itself; Mermaid and PlantUML text have them as comments.
- Leave out `position`: the layout is computed. Keep the ones a file already has.

```yaml
kind: activity-diagram
version: 1
name: Handle order
lanes:
  - id: sales
    name: Sales
  - id: warehouse
    name: Warehouse
  - id: accounting
    name: Accounting
nodes:
  - id: start
    type: initial
    lane: sales
  - id: check
    name: Check order
    lane: sales
  - id: complete
    type: decision
    name: Complete?
    lane: sales
  - id: ask
    name: Ask for the missing data
    lane: sales
  - id: split
    type: fork
    lane: warehouse
  - id: pack
    name: Pack goods
    lane: warehouse
  - id: bill
    name: Send invoice
    lane: accounting
  - id: join
    type: fork
    lane: warehouse
  - id: end
    type: final
    lane: warehouse
flows:
  - id: begin
    from: start
    to: check
  - id: checked
    from: check
    to: complete
  - id: incomplete
    from: complete
    to: ask
    guard: data is missing
  - id: again
    from: ask
    to: check
  - id: accept
    from: complete
    to: split
    guard: else
  - id: to-pack
    from: split
    to: pack
  - id: to-bill
    from: split
    to: bill
  - id: packed
    from: pack
    to: join
  - id: billed
    from: bill
    to: join
  - id: done
    from: join
    to: end
annotations:
  - id: money
    type: frame
    name: Money
    around: [pack, bill]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/activity-diagram-format.md>

## Component diagrams

The parts of a system, the interfaces between them and what depends on what. Lists: `elements`, `relations` and `annotations`.
There are no ports.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `component` (the default, leave it out), `package` or `interface`.
- A `stereotype`, without guillemets, such as `service` or `database`, is only for a component.
- An element inside another names it in `parent`; the list is flat. A package lies only in a package, never in a
  component, and nothing lies in an interface.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`. Kinds: `provides`, `requires`, `depends-on`.
- `provides` (implements) and `requires` (uses) lead from a component to an interface. `depends-on` connects
  components and packages, never an interface.
- For what a component with parts offers or needs at its border, leave the interface outside and relate the part
  to it.
- `annotations` is the last list: notes and frames, with the fields as in class diagrams. `to` of a note and `around`
  of a frame name elements or relations. The picture places them by itself; Mermaid and PlantUML text have them as
  comments.
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- Mermaid export is a flowchart. It writes descriptions, and a relation between an element and something inside it,
  as comments.

```yaml
kind: component-diagram
version: 1
name: Shop
elements:
  - id: storefront
    name: Storefront
    stereotype: web app
  - id: ordering-api
    type: interface
    name: Ordering
  - id: backend
    type: package
    name: Backend
  - id: orders
    name: Orders
    stereotype: service
    parent: backend
  - id: database
    name: Order database
    stereotype: database
    parent: backend
relations:
  - id: storefront-ordering
    kind: requires
    from: storefront
    to: ordering-api
  - id: orders-ordering
    kind: provides
    from: orders
    to: ordering-api
  - id: orders-database
    kind: depends-on
    from: orders
    to: database
    label: stores orders
annotations:
  - id: note-database
    type: note
    text: Ask the operators before a change.
    to: database
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/component-diagram-format.md>

## Use case diagrams

Who uses a system and what they do with it. Lists: `elements`, `relations` and `annotations`. There are no extension points,
packages or multiplicities.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `use-case` (the default, leave it out), `actor` or `system`.
- A `stereotype`, without guillemets, is only for an actor, such as `system` for one that is no person.
- A use case of a system names it in `parent`; the list is flat. Actors stay outside, and systems do not nest.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`. Kinds: `association`, `include`, `extend`,
  `generalization`. No relation leads from or to a system.
- `association` connects an actor and a use case.
- Direction: `include` leads from the use case that includes to the included one, `extend` from the extending use case
  to the extended one, and `generalization` from the special element to the general one (two actors or two use cases).
- `annotations` is the last list: notes and frames, with the fields as in class diagrams. `to` of a note and `around`
  of a frame name elements or relations. The picture places them by itself; Mermaid and PlantUML text have them as
  comments.
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- Mermaid export is a flowchart with an actor as a circle. It writes descriptions, and a relation between a system and
  a use case inside it, as comments.

```yaml
kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: member
    type: actor
    name: Member
  - id: bank
    type: actor
    name: Bank
    stereotype: system
  - id: shop
    type: system
    name: Web shop
  - id: order
    name: Place an order
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: coupon
    name: Redeem a coupon
    parent: shop
relations:
  - id: customer-order
    kind: association
    from: customer
    to: order
  - id: bank-pay
    kind: association
    from: bank
    to: pay
  - id: order-pay
    kind: include
    from: order
    to: pay
  - id: coupon-order
    kind: extend
    from: coupon
    to: order
    label: has a coupon
  - id: member-customer
    kind: generalization
    from: member
    to: customer
annotations:
  - id: note-pay
    type: note
    text: Ask the operators before a change.
    to: pay
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/use-case-diagram-format.md>

## Entity-relationship diagrams

A logical model in crow's foot notation, without indexes and SQL. Lists: `entities`, `relationships` and `annotations` (optional).

- An entity has `id`, `name`, and may have `description`, `attributes` and `color`.
- An attribute has `name`, and may have `type`, `key`, `foreign`, `unique` and `optional` (each `true` or `false`).
- A relationship has `id`, `from`, `to`, `cardinality` (`from`, `to`; both required), and may have `label`,
  `identifying` and `bends`. A cardinality is `one`, `zero-or-one`, `many` (at least one) or `zero-or-many`; it says how many of
  the entity at that end belong to one of the other.
- `bends` is a list of points (`x`, `y`) that the line of a relationship passes, as for a relation of a class diagram.
  Leave it out unless the user asks for a certain way, and keep the ones a file already has. Mermaid and PlantUML export
  leave them out.
- `annotations` is the last list. A note has `id`, `type: note` and `text`, and may have `to` (the id of the entity or
  relationship it is about) and `color`. A frame has `id`, `type: frame` and `around` (at least one id of such
  elements), and may have `name` and `color`. `lint` reports an unknown id in `to` or `around`, and one that `around`
  has twice. The picture shows both and places them by itself; Mermaid and PlantUML text have them as comments.
- Leave out `position`: the layout is computed. Keep the ones a file already has.

```yaml
kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
      - name: customer_id
        type: uuid
        foreign: true
relationships:
  - id: customer-orders
    from: customer
    to: order
    label: places
    cardinality:
      from: one
      to: zero-or-many
annotations:
  - id: sales
    type: frame
    name: Sales
    around: [customer, order]
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/er-diagram-format.md>

## Deployment diagrams

Where the parts of a system run: nodes, and the artifacts deployed onto them. Lists: `elements`, `relations` and `annotations`.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `node` (the default, leave it out) or `artifact`.
- Only a node may have a `stereotype`, written without «», such as `device` or `execution environment`.
- An element inside a node names it in `parent`; the list is flat. Nothing lies in an artifact.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`.
- `communication-path` connects two nodes, `depends-on` two artifacts.
- `annotations` is the last list: notes and frames, with the fields as in class diagrams. `to` of a note and `around`
  of a frame name elements or relations. The picture places them by itself; Mermaid and PlantUML text have them as
  comments.
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- Mermaid export is a flowchart, PlantUML export has `node` and `artifact`; what either cannot show is written as comments.

```yaml
kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
  - id: config
    type: artifact
    name: orders.yaml
    parent: cluster
  - id: database
    name: Database server
    stereotype: device
relations:
  - id: stores
    kind: communication-path
    from: cluster
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
annotations:
  - id: note-cluster
    type: note
    text: Ask the operators before a change.
    to: cluster
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/deployment-diagram-format.md>

## C4 diagrams

A software system at the context level (who uses it, which systems it talks to) or the container level (the
applications and data stores it consists of). Lists: `elements` and `relations`. There is no field for the level and no
component level; use a component diagram for that.

- An element has `id` and `name`, and may have `type`, `description`, `color`, `parent` and `external`.
- `type` is `system` (the default, leave it out), `person`, `container` or `boundary` (a frame around others).
- `external: true` marks what lies outside of what is described.
- Only a container may have `technology` and `shape`: `application` (the default, leave it out), `database` or `queue`.
- An element inside another names its boundary in `parent`; the list is flat. Only a boundary can be a parent.
- A relation has `id`, `from`, `to`, and may have `text` (what happens) and `technology` (how). Give each a `text`.
  No relation leads from or to a boundary.
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- Mermaid export is a flowchart; the Markdown page has tables and sentences and no picture.
- `annotations` is the last list, for notes and frames as in [class diagrams](#class-diagrams); `to` and `around` name
  an element or a relation. The picture shows them; Mermaid and PlantUML text have them as comments.

```yaml
kind: c4-diagram
version: 1
name: Shop containers
elements:
  - id: customer
    type: person
    name: Customer
    external: true
  - id: shop
    type: boundary
    name: Shop
  - id: web
    type: container
    name: Web app
    technology: Angular
    parent: shop
  - id: database
    type: container
    name: Database
    technology: PostgreSQL
    shape: database
    parent: shop
relations:
  - id: orders
    from: customer
    to: web
    text: Orders goods
    technology: HTTPS
  - id: stores
    from: web
    to: database
    text: Reads and writes orders
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: orders
  - id: first-release
    type: frame
    name: First release
    around:
      - web
      - database
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/c4-diagram-format.md>

## Mind maps

A topic in the middle with branches that lie in one another. There are no positions and no relations across
branches.

- The diagram has `name`, an optional `description`, and `root`, exactly one node.
- A node has `id` (unique in the whole file) and `text`, and may have `color` and `children`, a list of nodes in their
  order. Leave out an empty `children`.
- `color` is `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb`; a branch without one has
  that of its parent. Give colors only to set a branch apart.
- At most 49 levels below the root.
- `annotations`, after `root`, is an optional list of notes and frames. A note has `id`, `type: note`, `text` and `to`
  (the id of a node), and may have `color`; without `to` or with `position` the file is refused. A frame has `id`,
  `type: frame` and `around` (at least one id of a node), and may have `name` and `color`. The picture places both by
  itself; Mermaid and PlantUML text have them as comments.
- Mermaid export is a `mindmap` and PlantUML export a `@startmindmap` with all branches on one side; the Markdown page is a nested list and has no picture.

```yaml
kind: mindmap
version: 1
name: Product launch
root:
  id: launch
  text: Product launch
  children:
    - id: marketing
      text: Marketing
      color: blue
      children:
        - id: site
          text: Website
    - id: support
      text: Support
annotations:
  - id: who-writes
    type: note
    text: Who writes the texts?
    to: site
  - id: first-week
    type: frame
    name: First week
    around:
      - marketing
      - site
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/mindmap-format.md>

## Flowcharts

The steps of a flow as boxes of a few shapes, joined by lines, with groups around them. There are no rules about where a
flow starts, forks or ends; use an activity diagram when UML rules matter.

- The diagram has `name`, an optional `description`, `direction` (`top-bottom`, `bottom-top`, `left-right`,
  `right-left`) and `spacing`, and the lists `nodes` and `lines`.
- A node has `id` and `text`, and may have `shape`, `color`, `position` and `parent`. `shape` is `process` (the default,
  not written), `decision`, `terminator`, `input-output`, `database`, `subprocess` or `circle`.
- A group is a node with `type: group` and no `shape`; others name it in `parent`, and a group with others inside has
  no `position`.
- A line has `id`, `from` and `to` (a node or a group), and may have `text`, `style` (`dotted`, `thick`) and `arrow`
  (`both`, `none`).
- Leave positions out: the layout places the nodes. Give a `decision` at least two ways out.
- `convert` reads a Mermaid `flowchart` or `graph`. Styles, classes, clicks, icons, a direction inside a subgraph and
  lengths of lines are left out, and a shape that is not in the list becomes the nearest one.
- `annotations` is the last list, for notes and frames as in [class diagrams](#class-diagrams); `to` and `around` name
  a node, a group or a line. The picture shows them; Mermaid and PlantUML text have them as comments.

```yaml
kind: flowchart
version: 1
name: Order
nodes:
  - id: start
    shape: terminator
    text: Order received
  - id: check
    shape: decision
    text: In stock?
  - id: warehouse
    type: group
    text: Warehouse
  - id: pack
    text: Pack the goods
    parent: warehouse
  - id: reorder
    shape: subprocess
    text: Reorder
lines:
  - id: received
    from: start
    to: check
  - id: available
    from: check
    to: pack
    text: in stock
  - id: missing
    from: check
    to: reorder
    text: sold out
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: missing
  - id: first-release
    type: frame
    name: First release
    around:
      - check
      - reorder
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/flowchart-format.md>

## Data flow diagrams

Where data comes from, what works on it, where it rests and which trust boundaries it crosses: what a threat model
starts from. Lists: `elements` and `flows`. `cartouche lint` finds mistakes of the diagram, not threats; do not tell
the user that a clean diagram is a secure system.

- The diagram has `name`, an optional `description`, `direction` (`top-bottom`, `bottom-top`, `left-right`,
  `right-left`) and `spacing`.
- An element has `id` and `name`, and may have `type`, `description`, `color`, `position` and `parent`.
- `type` is `process` (the default, leave it out), `external` (a person or system outside of what is described),
  `store` (where data rests) or `boundary` (a trust boundary).
- An element inside a boundary names it in `parent`; the list is flat and boundaries nest. Only a boundary can be a
  parent, and one with others inside has no `position`.
- A flow has `id`, `from`, `to`, and may have `text` (which data) and `protocol` (how it is sent). An answer is a flow
  of its own. No flow leads from or to a boundary.
- One end of each flow is a process, and each process has a flow in and a flow out.
- Which boundaries a flow crosses is not written: it follows from where its ends lie. The Markdown page
  (`--to md`) lists these flows under "Flows across trust boundaries".
- Leave out `position`: the layout is computed. Keep the ones a file already has.
- `annotations` is the last list, for notes and frames as in [class diagrams](#class-diagrams); `to` and `around` name
  an element or a flow. The picture shows them; Mermaid and PlantUML text have them as comments.

```yaml
kind: data-flow-diagram
version: 1
name: Sign in
elements:
  - id: user
    type: external
    name: User
  - id: server
    type: boundary
    name: Server
  - id: check
    name: Check the password
    parent: server
  - id: network
    type: boundary
    name: Private network
    parent: server
  - id: accounts
    type: store
    name: Accounts
    parent: network
flows:
  - id: credentials
    from: user
    to: check
    text: email, password
    protocol: HTTPS
  - id: lookup
    from: accounts
    to: check
    text: password hash
    protocol: SQL over TLS
  - id: session
    from: check
    to: user
    text: session cookie
    protocol: HTTPS
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: credentials
  - id: first-release
    type: frame
    name: First release
    around:
      - check
      - accounts
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/data-flow-diagram-format.md>
