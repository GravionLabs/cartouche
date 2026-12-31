# Command line

The command `cartouche` checks diagrams, draws, converts and compares them, and [imports C# code](#import-code) as a class diagram, without a browser. Use it in CI and in documentation builds.

It handles class, sequence, [state](../specs/state-diagram-format.md), [activity](../specs/activity-diagram-format.md), [component](../specs/component-diagram-format.md), [use case](../specs/use-case-diagram-format.md) and [deployment diagrams](../specs/deployment-diagram-format.md) (`*.uml.yaml`), [entity-relationship diagrams](../specs/er-diagram-format.md) (`*.er.yaml`), [C4 context and container diagrams](../specs/c4-diagram-format.md) (`*.c4.yaml`), [mind maps](../specs/mindmap-format.md) (`*.mindmap.yaml`), [flowcharts](../specs/flowchart-format.md) (`*.flow.yaml`) and [data flow diagrams](../specs/data-flow-diagram-format.md) (`*.dfd.yaml`). `diff` compares class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts. Every command also takes the JSON form, `*.uml.json`, `*.er.json`, `*.c4.json`, `*.mindmap.json`, `*.flow.json` or `*.dfd.json`. Only [`import`](#import-code) searches a folder; the other commands take files or globs.

## Standard input

`lint`, `export` and `convert` read the diagram from standard input when the file is `-`, so a script needs no temporary file:

```sh
git show main:shop.uml.yaml | cartouche lint -
cartouche export - --to svg --out shop.svg < shop.uml.yaml
cartouche convert - --to yaml < shop.uml.json
```

- Standard input is read as a diagram in YAML or JSON only. A [Mermaid](#mermaid), [PlantUML](#plantuml), [SQL](#sql) or [DBML](#dbml) text or a [Compose file](#docker-compose) needs a file name.
- A finding names it `<stdin>`; the exit codes are those of a file.
- `export - --to md` needs `--out`, which names the picture of the page.
- A file that is named `-` is given as `./-`.

## Install

The command needs Node 22.17 or later. It is not on npm yet; this installs it from the latest release:

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

`cartouche --version` prints the version, `cartouche --help` the usage. In a clone of the repository, `pnpm --filter @gravionlabs/cartouche build` builds it, and `node packages/cartouche/dist/cli.js` runs it without installing.

## Check

```sh
cartouche lint [--format text|json|github] [--max-warnings <n>] <files or globs>
cartouche lint "docs/**/*.uml.yaml" "docs/**/*.er.yaml" "docs/**/*.c4.yaml" "docs/**/*.mindmap.yaml" "docs/**/*.flow.yaml" "docs/**/*.dfd.yaml"
```

Each finding is one line, `file:line:column: severity code: message`; nothing is printed when all is well. `--max-warnings <n>` also exits with `1` when the files have more than `n` warnings in all, a whole number from `0`; infos do not count, and a line on standard error says how many there are and how many are allowed. Without it warnings do not change the exit code. A value that is no such number is wrong use (`2`). `--format json` gives `{ "findings": [...] }` for other tools, and `--format github` the annotations of [GitHub Actions](#in-github-actions). A file that cannot be read as a diagram has one finding with the code `format`. The findings are those of the **Problems** list of the editor, with [two more](#the-file-of-a-reference) on the file that a reference names, which of the editors only VS Code has; each code with its severity is also on [the lint rules page](lint-rules.md), and they are listed in the formats of [class](../specs/class-diagram-format.md#validation), [sequence](../specs/sequence-diagram-format.md#validation), [state](../specs/state-diagram-format.md#validation), [activity](../specs/activity-diagram-format.md#findings), [component](../specs/component-diagram-format.md#findings), [use case](../specs/use-case-diagram-format.md#findings), [deployment](../specs/deployment-diagram-format.md#findings), [entity-relationship](../specs/er-diagram-format.md#validation), [C4 diagrams](../specs/c4-diagram-format.md#findings), [mind maps](../specs/mindmap-format.md#validation), [flowcharts](../specs/flowchart-format.md#findings) and [data flow diagrams](../specs/data-flow-diagram-format.md#findings).

| Exit code | Meaning |
| :-- | :-- |
| `0` | no errors; there may be warnings and infos |
| `1` | errors |
| `2` | wrong use, such as a file that does not exist |

### Findings as JSON

`--format json` prints one object with the list `findings`, empty when there is nothing to say:

```jsonc
{
  "findings": [
    {
      "file": "shop.uml.yaml",
      "line": 12,
      "column": 5,
      "severity": "error",
      "code": "unknown-class",
      "message": "The relation \"places\" refers to the unknown class \"invoice\" in \"to\"",
      "elementId": "places"
    }
  ]
}
```

| Field | Is | May be missing |
| :-- | :-- | :-- |
| `file` | the file as it was given or as a glob found it; `<stdin>` for standard input | no |
| `line` | the line in the file, from 1; `1` when the place cannot be told | no |
| `column` | the column in that line, from 1; `1` when the place cannot be told | no |
| `severity` | `error`, `warning` or `info` | no |
| `code` | the [code of the rule](lint-rules.md); `format` for a file that cannot be read as a diagram | no |
| `message` | what is wrong, for a person; its words may change | no |
| `elementId` | the id of the element the finding is about | yes: for a finding about the diagram as a whole, and for `format` |

### The file of a reference

A reference of a sequence diagram can name another sequence diagram in `file`. `lint` warns when that file does not exist (`file-not-found`) or is no sequence diagram (`file-not-a-sequence-diagram`), at the line of the reference. The path is taken from the folder of the checked file, not from the one the command runs in, and may go up with `../`.

Of the editors, only [VS Code](vscode.md#problems) has these two warnings in its **Problems** list. `lint` leaves them out for a diagram from standard input, for a path that is not relative, which has [a warning of its own](lint-rules.md#sequence-diagrams), and for a file that may not be read or is larger than the 5 MB of a diagram. It says nothing of what is in the named file and does not follow its references. With `--max-warnings 0` a broken reference makes the command end with `1`.

## Export

```sh
cartouche export <file> --to svg|png|mermaid|plantuml|md|json [--out <path>] [--theme light|dark|auto] [--scale <n>] [--background none] [--force]
cartouche export shop.uml.yaml --to svg --out shop.svg
cartouche export shop.er.yaml --to mermaid
cartouche export shop.uml.yaml --to plantuml --out shop.puml
```

- Without `--out` the result goes to standard output. An existing file is replaced only with `--force`.
- `--theme` sets the colors of `svg` and `png`; `light` when not set. `auto`, for `svg` only, is [one picture for light and dark](#one-picture-for-light-and-dark).
- `--scale` sets the size of a `png`: the pixels per unit of the SVG, a number from 0.5 to 8. Without it the scale is 2, twice the size of the SVG. It needs `--to png`.
- `--background none` leaves the background of `svg` and `png` out, so that the picture is transparent. The colors of the drawing stay those of the theme: put a `light` one on a light page, a `dark` one on a dark page; one of `auto` needs a page that follows the system too. Labels on lines keep the small area behind them, so that no line runs through them. It takes no other value and no other target.
- `png` has at most 16384 px per side. A larger one is drawn smaller, and the command reports the scale it reached and the scale asked for on standard error. It is drawn with the font Inter that comes with the command, so a character that Inter lacks is missing.
- `plantuml` writes [PlantUML text](#plantuml-in-gitlab) for class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts.
- `md` is a page that shows the picture as `<name>.svg` next to it, where `<name>` is that of `--out`, or of the input. Export the SVG under the same name. The page of a C4 diagram has tables and sentences and no picture, that of a mind map a nested list and no picture.
- `<name>` is the file name without `.uml`, `.er`, `.c4`, `.mindmap`, `.flow` or `.dfd` and the ending: `export shop.c4.yaml` names its files `shop.*`.

`export` does not validate; run `lint` first. It ends with `0` when the file was written, `1` when the diagram cannot be read or drawn, `2` on wrong use.

### Several diagrams into a folder

```sh
cartouche export <files or globs> --to svg|png|mermaid|plantuml|md|json --out-dir <folder> [--name <pattern>] [--theme light|dark|auto] [--scale <n>] [--background none] [--force]
cartouche export "docs/**/*.uml.yaml" --to svg --out-dir docs/images
```

- Each diagram gets one file directly in the folder; the folders of the inputs are not kept. The folder is made when it is missing. Globs are read as `lint` reads them; a glob without a match is wrong use. Standard input has no name, so `-` is not taken.
- A file is named after its diagram, with the ending of the target: `.svg`, `.png`, `.mmd`, `.puml`, `.md`, or `.uml.json`, `.er.json`, `.c4.json`, `.mindmap.json`, `.flow.json` and `.dfd.json`.
- `--name <pattern>` sets the name before the ending. `{name}` is the name of the diagram, `{theme}` is `light`, `dark` or `auto` as `--theme` says (`light` when not set); the default is `{name}`. Another placeholder or a path separator is wrong use.
- A Markdown page names its picture by the same rule, so `--to svg` and `--to md` with the same options into one folder fit together.
- Light and dark pictures in one folder:

  ```sh
  cartouche export "docs/**/*.uml.yaml" --to svg --out-dir images --name "{name}-{theme}"
  cartouche export "docs/**/*.uml.yaml" --to svg --out-dir images --name "{name}-{theme}" --theme dark
  ```

- Two diagrams that would get the same file name, such as `x.uml.yaml` of two folders, are wrong use; the message names both, and nothing is written. So is a file that exists, without `--force`.
- A diagram that cannot be read as one or drawn is reported like by `lint`, on standard error; the others are written and the command ends with `1`. A file that cannot be opened ends with `2` before anything is written.
- `--out` names one file and is for one diagram.

### One picture for light and dark

```sh
cartouche export shop.uml.yaml --to svg --theme auto --out shop.svg
```

The SVG holds the colors of both themes and is dark where the browser reports `prefers-color-scheme: dark`, so a page needs one file and a plain `<img src="shop.svg">` or `![Shop](shop.svg)`, no `<picture>` element.

- It works where a browser shows the SVG: in an `<img>`, inline in the page or opened by itself.
- A program that ignores the media query, such as many converters and image viewers, shows the light picture.
- It follows the system or browser setting, not a theme button of the page. An SVG inline in the page never notices such a button. In an `<img>`, Chrome and Edge take the CSS property `color-scheme` of the page into account where it is set, Safari does not. If the page has its own switch, export `light` and `dark` and let the page choose.
- Colors that elements have in the file are the same in both, as in the pictures of the two themes.
- `png` cannot follow, so `--to png --theme auto` is wrong use. The targets that are not pictures ignore the theme.

### Check committed exports

```sh
cartouche export <file> --to svg|mermaid|plantuml|md|json --out <path> --check [--theme light|dark|auto] [--background none]
cartouche export <files or globs> --to svg|mermaid|plantuml|md|json --out-dir <folder> --check [--name <pattern>] [--theme light|dark|auto] [--background none]
cartouche export "docs/**/*.uml.yaml" --to svg --out-dir docs/images --check
```

`--check` writes nothing and compares each export with the file that the same call without it would write, so give it the options that the files were written with. It names each file that is missing or differs on standard output:

```text
docs/images/shop.svg: differs
docs/images/bill.svg: missing
```

| Exit code | Meaning |
| :-- | :-- |
| `0` | every file is up to date; nothing is printed |
| `1` | a file is missing or differs, or a diagram cannot be read or drawn |
| `2` | wrong use, or an existing file that cannot be read |

- The files are compared as text; CRLF and LF line ends count as the same.
- `png` is refused: that its bytes are the same on every system is not tested. Check the SVG instead.
- `--check` needs `--out` or `--out-dir` and does not go with `--force`.
- A file in the folder that no diagram gives, such as the picture of a deleted diagram, is not reported.
- Another version of the command may draw differently; use the same version to write and to check.

### PlantUML in GitLab

`--to plantuml` writes text between `@startuml` and `@enduml`, and a mind map between `@startmindmap` and `@endmindmap`. What it shows and leaves out is described for [class](../specs/class-diagram-format.md#plantuml), [sequence](../specs/sequence-diagram-format.md#plantuml), [state](../specs/state-diagram-format.md#plantuml), [activity](../specs/activity-diagram-format.md#plantuml), [component](../specs/component-diagram-format.md#plantuml), [use case](../specs/use-case-diagram-format.md#plantuml), [deployment](../specs/deployment-diagram-format.md#plantuml), [entity-relationship](../specs/er-diagram-format.md#plantuml), [C4 diagrams](../specs/c4-diagram-format.md#plantuml), [mind maps](../specs/mindmap-format.md#plantuml), [flowcharts](../specs/flowchart-format.md#plantuml) and [data flow diagrams](../specs/data-flow-diagram-format.md#plantuml).

[GitLab renders PlantUML](https://docs.gitlab.com/administration/integration/plantuml/) in Markdown, in a fenced block with the language `plantuml`. GitLab.com does so without setup; on a self-managed instance an administrator enables it and connects a PlantUML server. Paste the text into such a block:

````markdown
```plantuml
@startuml
title Order domain
class "Order" as c0
@enduml
```
````

Or commit the exported file and include it, with a path relative to the Markdown file, so that the page follows the next export:

````markdown
```plantuml
::include{file=shop.puml}
```
````

GitLab shows an included file only in the committed page, not in the preview of its editor. [`--check`](#check-committed-exports) tells whether the committed file still matches its diagram.

## Convert to JSON and back

```sh
cartouche convert <file> --to yaml|json [--out <path>] [--force]
```

Between YAML and JSON nothing of the diagram is lost, but comments, anchors and `$schema` are not kept. A `*.yaml` file never gets JSON and a `*.json` file never YAML. The exit codes are those of `export`.

### Mermaid

`convert` also reads six kinds of Mermaid diagrams: class (`classDiagram`), sequence (`sequenceDiagram`), state (`stateDiagram-v2` or `stateDiagram`), entity-relationship diagrams (`erDiagram`), mind maps (`mindmap`) and flowcharts (`flowchart` or `graph`). It takes a `*.mmd` or `*.mermaid` file, or a `*.md` or `*.markdown` file with exactly one Mermaid block.

```sh
cartouche convert diagram.mmd --to yaml --out diagram.uml.yaml
```

What Cartouche has no place for is left out and named on standard error; the guides of [class diagrams](class-diagrams.md#from-mermaid), [sequence diagrams](sequence-diagrams.md#from-mermaid), [state diagrams](state-diagrams.md#from-mermaid), [entity-relationship diagrams](er-diagrams.md#from-mermaid) and [mind maps](mind-maps.md#from-mermaid) and [flowcharts](flowcharts.md#from-mermaid) list it. A syntax error is reported with its line and column and ends with `1`, as does a Markdown file with no or several Mermaid blocks.

### Docker Compose

`convert` reads a Compose file into a [deployment diagram](deployment-diagrams.md#from-a-compose-file): its services, their images, what they depend on, and their networks, named volumes and published ports.

```sh
cartouche convert compose.yaml --to yaml --out services.uml.yaml
```

The name has to end in `compose.yaml` or `compose.yml`, as that of `docker-compose.yml` does; something in between, as in `compose.dev.yml`, is fine. A file with such a name that has the field `kind` at its top is a diagram of Cartouche and is read as one. What is left out is named on standard error. A file that cannot be read ends with `1` and is reported with line and column, without a piece of its text, because it may hold passwords.

### PlantUML

`convert` also reads a PlantUML class or sequence diagram from a `*.puml` or `*.plantuml` file; the content says which of the two it is. No other kind of PlantUML diagram is read.

```sh
cartouche convert shop.puml --to yaml --out shop.uml.yaml
```

What is left out is named on standard error; the guides of [class diagrams](class-diagrams.md#from-plantuml) and [sequence diagrams](sequence-diagrams.md#from-plantuml) list what is read and what is left out. A statement that is not read is reported with its line and column and ends with `1`.

### SQL

`convert` reads the `CREATE TABLE` statements of a `*.sql` file of PostgreSQL, SQLite, MySQL or MariaDB, and the later changes of these tables, into an entity-relationship diagram; a dump of `pg_dump` in the plain format or of `mysqldump` is such a file.

```sh
cartouche convert schema.sql --to yaml --out shop.er.yaml
```

What is left out is named on standard error; [the guide of entity-relationship diagrams](er-diagrams.md#from-sql) lists what is read and what is left out. A file without a table that can be read, or a `CREATE TABLE` or a change of a table that cannot be followed, is reported with its line and column and ends with `1`.

### DBML

`convert` reads the tables and references of a `*.dbml` file, in the language of dbdiagram.io, into an entity-relationship diagram. It loads no other file.

```sh
cartouche convert schema.dbml --to yaml --out shop.er.yaml
```

What is left out is named on standard error; [the guide of entity-relationship diagrams](er-diagrams.md#from-dbml) lists what is read and what is left out. A file without a table, a reference to a table or column that does not exist, or text that cannot be followed is reported with its line and column and ends with `1`.

## Import code

```sh
cartouche import <files or folders> [--out <path>] [--name <text>] [--max-types <n>]
                 [--public-only] [--without-members] [--dependencies] [--force]
cartouche import src/ --out domain.uml.yaml
```

Reads C# files and writes one [class diagram](../specs/class-diagram-format.md) in YAML, to `--out` or to standard output. The code is only read, as text: it is not run or built, needs no installed compiler and does not leave the machine.

- The diagram has the classes, interfaces, structs, records and enums of the files, with namespaces as packages, enumerations with their values, and abstract classes.
- A base class is an `inheritance`, an interface of a class, record or struct a `realization`, an interface that extends another an `inheritance`; what the base is follows from the given files, not from its name.
- A field or property whose type is in the diagram is an `association` to it, navigable to it, with the name of the member as label; it is then no attribute. A collection (an array, a collection type of .NET, of a dictionary the values) has the multiplicity `0..*`, a nullable type `0..1`. No relation is a composition or an aggregation.
- `--dependencies` adds one `dependency` from a class to each other type of the diagram that only the parameters and return types of its methods use.
- A name is looked up in the enclosing types, the namespace and its parents, then the `using` lines and aliases of the file (and the `global using` lines of all files). A name that fits several types gives no relation and a warning, and so does a base outside of the given files or one that would close a circle of base classes.
- Fields, constants, properties and events are attributes with name and type, and so are the positional parameters of a record. Methods and constructors have their parameters as `name: Type` and what they return; the parameters of a class or struct itself are its constructor. Types are written as in the code. Operators, indexers and finalizers are left out, with one warning per type that counts them. Attributes of the code (`[Obsolete]`), documentation comments and default values are not read.
- Visibility: `public` is `+`, `private` is `-`, `protected`, `protected internal` and `private protected` are `#`, `internal` is `~`. Without a modifier a member of a class or struct is private, one of an interface public. `static` and `const` members are static; `abstract` methods, and methods of an interface without a body, are abstract.
- `--public-only` leaves out the types that are not public, with all inside them, and the members that are not public. `--without-members` leaves out attributes and methods, but not the values of an enumeration or the relations. Both keep a large diagram readable.
- A folder is read with everything below it, without `bin/`, `obj/`, `node_modules/`, folders with a leading dot, `*.g.cs` and `*.Designer.cs`. Symbolic links are not followed. A file that is named is always read. After 2,000 files of folders the walk stops with a warning.
- `--name` sets the name of the diagram; without it, it is the name of the first folder or file that is given.
- A diagram takes at most 200 types; `--max-types <n>` raises the limit.
- What is not read, or not drawn as the code says it, is one line on standard error, `path:line: message`, with `/` in paths on every system: for example a syntax error, a delegate, a second type of one name that is no partial part, or a file above 2 MB. The rest is read.
- An existing file is replaced only with `--force`, and `--out` takes no name for JSON, as with [`convert`](#convert-to-json-and-back). The command writes the whole diagram anew: changes made to the file are lost.

| Exit code | Meaning |
| :-- | :-- |
| `0` | the diagram was written, there may be warnings |
| `1` | no type was found, or there are more types than the limit; nothing is written |
| `2` | wrong use, such as a file that does not exist |

## Compare

```sh
cartouche diff <old> <new> [--format text|json] [--positions] [--exit-zero]
git show main:shop.uml.yaml | cartouche diff - shop.uml.yaml
```

Says in words what changed, so that a review need not read the YAML diff:

```text
added class "Invoice"
changed attribute "Order.total": type "number" → "Money"
2 positions changed
```

Elements are matched by their id, so a renamed class is one change, and a changed id is a removed and an added element; attributes and methods, which have no id, are matched by their name, and fragments and notes of a sequence diagram by what they hold. The order of participants, messages and fragments of a sequence diagram, of the lanes of an activity diagram and of the topics of a mind map among their siblings counts; no other order does. `--positions` lists changed positions instead of counting them. Class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts are compared. A node of a flowchart that moved into or out of a group is one change of its `parent`. A topic of a mind map that moved to another parent is one change, whatever is below it. The notes and frames in `annotations` are compared in every kind: a note is named by the start of its text, a frame by its name or else its id. The elements and fields of each kind and the data of `--format json` are described in the [README of the package](../../packages/cartouche/README.md).

### As a picture

```sh
cartouche diff <old> <new> --to svg|png [--out <path>] [--theme light|dark|auto] [--force] [--exit-zero]
git show main:shop.uml.yaml | cartouche diff - shop.uml.yaml --to svg --out changes.svg
```

Draws the new diagram with what was removed put back, so that both states are in one picture:

| Mark | Color | Sign | Line |
| :-- | :-- | :-- | :-- |
| added | green | plus | solid |
| removed | red | minus | dashed |
| changed | amber | wave | solid |

The rest is muted, and a legend below the drawing names the signs. In a class card a changed attribute or method is marked by itself, in an entity card a changed attribute, in a sequence diagram a single message. In a mind map, which has no positions, a removed topic goes back under the parent it had, a removed central topic under the new one. A removed element stands where it was; without a position, or when something new stands there now, the layout places it. Where a card that shows its removed members would cover something, what is below it or to its right moves on to make room. A removed message has no effect on activations and lifelines. The text alternative of the picture lists the changes. Without a difference the picture is that of `export`. What only moved on the canvas is not marked. Notes and frames are marked too, and a removed note leads to the element it was about, also to a removed one.

`--out`, `--theme` and `--force` work as for `export`, `--theme auto` for `svg` only too; `--format` and `--positions` belong to the words. The exit codes are the same as without `--to`: the picture is written also when the command ends with `1`.

| Exit code | Meaning |
| :-- | :-- |
| `0` | no difference; with `--exit-zero` also a difference |
| `1` | a difference |
| `2` | wrong use, an unreadable diagram, two different kinds or a picture that cannot be drawn |

## In GitHub Actions

The action of this repository lints the diagrams and checks their committed exports in one step, and in a pull request [draws the changed diagrams](reviews.md#the-changed-diagrams-of-a-pull-request). [Reviews of diagrams](reviews.md#the-workflow) has the complete workflow file and what a reviewer gets to see. These are the inputs of the step `uses: GravionLabs/cartouche@<tag>`:

| Input | Default | What |
| :-- | :-- | :-- |
| `files` | required | diagram files or globs, one per line, as for [`lint`](#check) |
| `version` | see below | the release whose command is installed, such as `0.3.0` |
| `max-warnings` | none | the most warnings the lint allows, a whole number from `0`; without it warnings do not fail the lint. Passed to `lint` only when set, so an older `version` that does not know it still works |
| `out-dir` | none | the folder of the committed exports; without it the exports are not checked |
| `to` | `svg` | the target of the exports: `svg`, `mermaid`, `plantuml`, `md` or `json` |
| `name` | `{name}` | the [name pattern](#several-diagrams-into-a-folder) of the exports |
| `theme` | `light` | the theme of the exports and of the pictures of changes, `light` or `dark`; with `auto`, for exports to `svg`, the pictures of changes are light |
| `diff` | `true` | whether a pull request [gets its changed diagrams drawn](reviews.md#the-changed-diagrams-of-a-pull-request), `true` or `false` |
| `artifact-name` | `cartouche-diagrams` | the name of the artifact with those pictures, unique within a run |

- Without `version` it is the release whose tag the action is used with (`@v1.2.3`). Otherwise, as with a commit, a branch or a tag such as `v1`, it is the newest release of the major version of the action, so that an action of 1.x never installs 2.0.0; pre-releases do not count. As long as that major version has no release, it is the latest one. Another version of the command may draw differently: `version`, or the tag without it, has to be the one the exports were written with.
- The action downloads `cartouche.tgz` of that release, compares it with the `SHA256SUMS` of the release and fails when it differs. The dependencies of the command come from npm within the ranges of the package; the checksum does not cover them.
- It runs [`lint --format github`](#annotations) and, with `out-dir`, [`export --check`](#check-committed-exports) on the same files. Both run also when the first one fails; the step fails when one does, and its log and the job summary say which. Its outputs `lint` and `export` are `passed` or `failed`, `export` also `skipped`; [`diff-report` and `artifact-url`](reviews.md#the-changed-diagrams-of-a-pull-request) are about the changes.
- Light and dark pictures are two steps, each with its `theme` and `name: '{name}-{theme}'`. Give one of them `diff: 'false'`, or both an `artifact-name` of their own.
- It needs no token and no secret. It is tested on Linux runners. It sets up Node 24, which the later steps of the job also get.

### Annotations

Without the action, after the [install](#install) steps above:

```sh
cartouche lint --format github "docs/**/*.uml.yaml"
```

The step fails when a diagram has errors. `--format github` prints one [workflow command](https://docs.github.com/actions/reference/workflows-and-actions/workflow-commands) per finding instead of its line of text, so that GitHub shows it as an annotation at its line, also in the changed files of a pull request:

```text
::error file=docs/shop.uml.yaml,line=10,col=11,title=unknown-class::The relation "places" refers to the unknown class "customer" in "from"
```

An error is an `error`, a warning a `warning` and an info a `notice`; the title is the code of the rule. The exit codes are those of the other formats. Run the step in the root of the repository: the file of an annotation is the path as `lint` names it. GitHub shows only a limited number of annotations of one step.

To fail the step when a committed picture no longer shows its diagram, [check the exports](#check-committed-exports):

```sh
cartouche export "docs/**/*.uml.yaml" --to svg --out-dir docs/images --check
```
