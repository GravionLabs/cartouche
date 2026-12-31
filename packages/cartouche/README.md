# @gravionlabs/cartouche

UML class, sequence, state, activity, component, use case and deployment diagrams, entity-relationship diagrams, C4
context and container diagrams, mind maps, flowcharts and data flow diagrams in YAML.

A diagram file is `*.uml.yaml`, `*.er.yaml` for an entity-relationship diagram, `*.c4.yaml` for a C4 diagram,
`*.mindmap.yaml` for a mind map, `*.flow.yaml` for a flowchart or `*.dfd.yaml` for a data flow diagram. Every command also takes its JSON form, `*.uml.json`, `*.er.json`, `*.c4.json`,
`*.mindmap.json`, `*.flow.json` or `*.dfd.json`, for exchange with APIs and tools. `diff` compares class, sequence, state, activity, component, use case,
deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts.

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

Installs the command of the latest release; `cartouche --version` prints which one it is.

[What stays stable](https://github.com/GravionLabs/cartouche/blob/main/docs/guide/stability.md) says which commands, outputs,
functions and parts of the viewer stay in every 1.x.

```sh
cartouche lint [--format text|json|github] [--max-warnings <n>] <files or globs>
```

Prints the findings with file and line; [the fields of `--format json`](https://github.com/GravionLabs/cartouche/blob/main/docs/guide/command-line.md#findings-as-json) are in the guide. Exit codes: `0` no errors, `1` errors, `2` wrong use. `--max-warnings <n>` also exits `1` when the files have more than `n` warnings in all (a whole number from `0`; infos do not count) and says how many on standard error.

`--format github` prints one workflow command per finding, which GitHub Actions shows as an annotation at its line:
`::error file=…,line=…,col=…,title=<code>::<message>`, with `warning` and `notice` (for an info) likewise. Run it in the
root of the repository, so that the paths of the files fit.

```sh
cartouche export <file> --to svg|png|mermaid|plantuml|md|json [--out <path>] [--theme light|dark|auto] [--scale <n>] [--background none] [--force]
```

Writes one diagram to `--out`, without it to standard output. An existing file is replaced only with `--force`. Exit
codes: `0` written, `1` unreadable diagram or failed drawing, `2` wrong use.

- `svg` and `png` draw the picture; `--theme` chooses its colors, `light` when not set.
- `--theme auto`, for `svg` only, writes one picture with the colors of both themes, which is dark where
  `prefers-color-scheme` is, as in an `<img>` of a browser. A program that ignores it shows the light picture. It follows
  the system of the reader, not a theme button of the page. With `png` it is wrong use.
- `--scale` sets the size of a `png` in pixels per unit of the SVG: a number from 0.5 to 8, `2` when not given. It needs `--to png`.
- `--background none` leaves the background of `svg` and `png` out, so that the picture is transparent. The colors of the
  drawing stay those of the theme: put a `light` one on a light page, a `dark` one on a dark page. Labels on lines keep
  the small area behind them. It takes no other value and no other target.
- `png` needs no browser and has twice the size of the SVG. It is drawn with the font Inter that comes with the
  package (OFL-1.1), never with fonts of the system, so it is the same everywhere. A character that Inter lacks, such
  as a Chinese one, is missing in the picture. The longest side is at most 16384 px; a larger diagram is reduced,
  which the command reports on standard error.
- `plantuml` writes PlantUML text for class, sequence, state, activity, component, use case, deployment,
  entity-relationship, C4 and data flow diagrams, mind maps and flowcharts.
- `md` is a page that shows the picture as `<name>.svg` next to it, `<name>` being that of `--out`, else of the input.
  Export the SVG under that name.
- `json` is the JSON copy of the diagram, the same as `convert --to json`.

```sh
cartouche export <files or globs> --to svg|png|mermaid|plantuml|md|json --out-dir <folder> [--name <pattern>] [--scale <n>]
                 [--theme light|dark|auto] [--background none] [--force]
```

Writes each diagram directly into the folder, which is made when it is missing; the folders of the inputs are not kept.
A file is named after its diagram and ends as the target does (`.svg`, `.png`, `.mmd`, `.puml`, `.md`, `.uml.json`, `.er.json`,
`.c4.json`, `.mindmap.json`, `.flow.json`, `.dfd.json`). `--name` sets the name before the ending, from `{name}` and `{theme}` (`light`, `dark` or `auto` as `--theme` says);
`{name}-{theme}` keeps both themes in one folder. A Markdown page names its picture by the same rule. Two diagrams that
would get one file name, or an existing file without `--force`, are wrong use (`2`) and nothing is written. A diagram
that cannot be read or drawn is reported like by `lint`, the others are written, and the exit code is `1`.

```sh
cartouche export <file> --to svg|mermaid|plantuml|md|json --out <path> --check [--theme light|dark|auto] [--background none]
cartouche export <files or globs> --to svg|mermaid|plantuml|md|json --out-dir <folder> --check [--name <pattern>]
                 [--theme light|dark|auto] [--background none]
```

With `--check` nothing is written: each export is compared, as text, with the file that the same call without it would
write; CRLF and LF line ends count as the same. Each file that is missing or differs is named on standard output, as
`<path>: missing` or `<path>: differs`. Exit codes: `0` up to date, `1` a missing or differing file or an unreadable
diagram, `2` wrong use. `png` is refused, since its bytes are not tested to be the same on every system; `--force` does
not go with `--check`. A file in the folder that no diagram gives is not reported.

```sh
cartouche import <files or folders> [--out <path>] [--name <text>] [--max-types <n>]
                 [--public-only] [--without-members] [--dependencies] [--force]
```

Writes one class diagram in YAML of the types in C# files and folders, with namespaces as packages, to `--out` or to
standard output; fields, properties and methods, with
inheritances, realizations and associations, and with `--dependencies` the dependencies of methods. `--public-only`
leaves out what is not public, `--without-members` the attributes and methods, but no relation. What is not read is named on standard error. Exit codes: `0`
written, `1` no type or more than the limit of 200 (`--max-types`), `2` wrong use. The
[guide](https://github.com/GravionLabs/cartouche/blob/main/docs/guide/command-line.md#import-code) has the details.

```sh
cartouche convert <file> --to yaml|json [--out <path>] [--force]
```

Writes one diagram in the other form, to `--out` or to standard output, always in the fixed form of the format: nothing
of the diagram is lost, but comments, anchors and `$schema` are not kept. An existing file is replaced only with
`--force`; a `*.yaml` file never gets JSON and a `*.json` file never YAML. Exit codes: as for `export`.

`convert` also reads six kinds of Mermaid diagrams: class (`classDiagram`), sequence (`sequenceDiagram`), state
(`stateDiagram-v2` or `stateDiagram`), entity-relationship diagrams (`erDiagram`), mind maps (`mindmap`) and
flowcharts (`flowchart` or `graph`), from a `*.mmd` or `*.mermaid` file or a `*.md` or `*.markdown` file with exactly
one Mermaid block. It reads a PlantUML class or sequence diagram from a `*.puml` or `*.plantuml` file, and no other kind of PlantUML.
It reads the `CREATE TABLE` statements of an SQL file (`*.sql`) of PostgreSQL, SQLite, MySQL or MariaDB as an entity-relationship
diagram, with keys and foreign keys as relationships. It reads the tables and references of a DBML file (`*.dbml`), the
language of dbdiagram.io, as such a diagram too.
What Cartouche has no place for is left out and named on standard error.

It reads a Docker Compose file too, one whose name ends in `compose.yaml` or `compose.yml`, or is like `compose.dev.yml`, and that has no field `kind`
at its top, into a deployment diagram: a node per service with its image in it, and a communication path per
dependency. The description of a node lists its networks, its named volumes with their paths in the container and its
published ports. No other values of the file, such as those of `environment`, get into the diagram, a notice or an error.

`lint`, `export` and `convert` read the diagram from standard input when the file is `-`, as in
`cartouche export - --to svg < shop.uml.yaml`: YAML or JSON only, a Mermaid, PlantUML, SQL or DBML text or a Compose file needs a file name. A finding names it
`<stdin>`. `export - --to md` needs `--out`, which names the picture of the page. A file that is named `-` is given as
`./-`.

```sh
cartouche diff <old> <new> [--format text|json] [--positions] [--exit-zero]
cartouche diff <old> <new> --to svg|png [--out <path>] [--theme light|dark|auto] [--force] [--exit-zero]
```

Says what changed between two diagrams of one kind, one line per element. `-` reads one of them from standard input:
`git show main:shop.uml.yaml | cartouche diff - shop.uml.yaml`. Exit codes: `0` no difference, `1` a difference (`0`
with `--exit-zero`), `2` wrong use, an unreadable diagram or two different kinds.

It compares class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow
diagrams, mind maps and flowcharts.

Elements are matched by id; the attributes and methods of a class and the attributes of an entity, which have none, by
their name; fragments and notes of a sequence diagram by what they hold. The order of the participants, messages and
fragments of a sequence diagram, of the lanes of an activity diagram and of the topics of a mind map among their siblings
counts; no other order does. A topic that moved to another parent is one change, whatever is below it. A mind map has no
positions. The notes and frames in `annotations` are compared in every kind. Changed positions, and sizes of packages of a class diagram, are only counted, unless `--positions` is given.

With `--to` it draws the new diagram with what was removed put back, and marks what was added (green, plus), removed
(red, minus, dashed) and changed (amber, wave); the rest is muted and a legend names the signs. Without a difference
it is the picture of `export`. The exit codes are the same. `drawDocumentDiff` does the same in code.

`--format json` gives the same as data:

```json
{
  "kind": "class-diagram",
  "changes": [
    { "change": "added", "element": "class", "name": "Invoice", "id": "invoice" },
    {
      "change": "changed",
      "element": "attribute",
      "name": "Order.total",
      "id": "order",
      "fields": [{ "field": "type", "old": "number", "new": "Money" }]
    }
  ],
  "positionsChanged": 2
}
```

| Field | Is |
| :-- | :-- |
| `kind` | the kind of both diagrams |
| `changes[].change` | `added`, `removed` or `changed` |
| `changes[].element` | what changed; [by kind](#elements-and-fields-by-kind) |
| `changes[].name` | what a reader knows it by: a name, `Class.member`, the label or ends of a relation, the text of a message, note or topic; of a note in `annotations` the start of its text, of a frame its name or else its id |
| `changes[].id` | the element id; of the class or entity for a member, of the old diagram for a removed element, none for `diagram`; a fragment or note has one made of its place, such as `@messages[2]` |
| `changes[].fields` | for `changed`: `field`, `old` and `new`; `null` for a value that is not set |
| `positionsChanged` | the number of elements whose position or size differs, listed or not |

#### Elements and fields by kind

Every kind has the element `diagram`, for what is said about the diagram as a whole. `position`, and `size` of a
package of a class diagram, are listed only with `--positions`.

| `kind` | `element` | `fields[].field` |
| :-- | :-- | :-- |
| `class-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `package` | `name`, `parent`, `layer`, `description`, `position`, `size` |
| | `class` | `name`, `package`, `stereotype`, `abstract`, `values`, `notes`, `color`, `position` |
| | `attribute` | `visibility`, `static`, `name`, `type` |
| | `method` | `visibility`, `static`, `abstract`, `name`, `params`, `returns` |
| | `relation` | `kind`, `from`, `to`, `navigable`, `label`, `multiplicity.from`, `multiplicity.to` |
| `sequence-diagram` | `diagram` | `name`, `description` |
| | `participant` | `name`, `kind`, `order` |
| | `message` | `from`, `to`, `text`, `kind`, `activate`, `order`, `within` |
| | `reference` | `ref`, `over`, `file`, `order`, `within` |
| | `fragment` | `fragment`, `label`, `else`, `branches`, `order`, `within` |
| | `note` | `on`, `after`, `text` |
| `state-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `state` (also initial and final) | `type`, `name`, `description`, `color`, `parent`, `entry`, `do`, `exit`, `position` |
| | `transition` | `from`, `to`, `trigger`, `guard`, `action` |
| `activity-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `lane` | `name`, `order` |
| | `node` | `type`, `name`, `description`, `color`, `lane`, `position` |
| | `flow` | `from`, `to`, `guard` |
| `component-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `component`, `package`, `interface` | `type`, `name`, `stereotype`, `description`, `color`, `parent`, `position` |
| | `relation` | `kind`, `from`, `to`, `label` |
| `use-case-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `actor`, `use case`, `system` | `type`, `name`, `stereotype`, `description`, `color`, `parent`, `position` |
| | `relation` | `kind`, `from`, `to`, `label` |
| `er-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `entity` | `name`, `description`, `color`, `position` |
| | `attribute` | `name`, `type`, `key`, `foreign`, `unique`, `optional` |
| | `relationship` | `from`, `to`, `label`, `identifying`, `cardinality.from`, `cardinality.to` |
| `deployment-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `node`, `artifact` | `type`, `name`, `stereotype`, `description`, `color`, `parent`, `position` |
| | `relation` | `kind`, `from`, `to`, `label` |
| `c4-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `person`, `system`, `container`, `boundary` | `type`, `name`, `external`, `technology`, `shape`, `description`, `color`, `parent`, `position` |
| | `relation` | `from`, `to`, `text`, `technology` |
| `mindmap` | `diagram` | `name`, `description` |
| | `topic` | `text`, `color`, `parent`, `order` |
| `flowchart` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `node`, `group` | `type`, `shape`, `text`, `color`, `parent`, `position` |
| | `line` | `from`, `to`, `text`, `style`, `arrow` |
| `data-flow-diagram` | `diagram` | `name`, `description`, `direction`, `spacing` |
| | `external`, `process`, `store`, `boundary` | `type`, `name`, `description`, `color`, `parent`, `position` |
| | `flow` | `from`, `to`, `text`, `protocol`, `crosses` |
| state, component, use case, deployment, C4 and data flow diagrams, flowcharts | `note` | `text`, `to`, `color`, `position` |
| | `frame` | `name`, `color`, `around` (sorted) |

A field is one of the file, or `crosses` (the ids of the trust boundaries a flow of a data flow diagram crosses), `order` (for a lane that moved among the lanes, as `first` or `after <name>`; for a
participant, message, reference or fragment that moved: what it follows among the participants, or in its list of
messages, as `first` or `after <name>`, counting only those that did not move; `after another <name>` where old and new
have the same words; for a topic of a mind map that moved among the same siblings, in the same way), `parent` (the id of
the topic it moved below; `null` for the central topic), `branches` (the new order of the branches of a fragment, as their old numbers from 1, the first
branch included) or `within` (the fragment, and branch, that holds a message or fragment; where old and new have the
same words, the new one starts with `another` or ends with `(another branch)`).

## In a program

The entry `@gravionlabs/cartouche` has the functions behind the command. It needs no browser and no framework. This
program opens a file, checks it and writes the SVG:

```js
import { readFile, writeFile } from 'node:fs/promises';
import { kindRegistry, lintDocument, openDocument } from '@gravionlabs/cartouche';

const text = await readFile('shop.uml.yaml', 'utf8');
const findings = lintDocument(text);
for (const { line, column, severity, code, message } of findings) {
  console.log(`shop.uml.yaml:${line}:${column}: ${severity} ${code}: ${message}`);
}
if (findings.some(({ severity }) => severity === 'error')) {
  process.exitCode = 1;
} else {
  const { kind, model } = openDocument(text, kindRegistry);
  await writeFile('shop.svg', kind.svg(model, { theme: 'light' }));
}
```

### For every kind

| Name | Does |
| :-- | :-- |
| `openDocument(text, kindRegistry)` | reads a text of any kind and gives its `kind`, its `model` and the `notes` of the reading |
| `kindRegistry` | all kinds of diagrams; `kindRegistry.get(id)` gives one, `kindRegistry.all()` all |
| `lintDocument(text)` | the findings of a text with line and column, as `lint` prints them, also for a text that cannot be read |
| `diffDocuments(before, after, options)` | what changed between two diagrams of one kind, each given as `{ file, text }`; `file` names it in messages |
| `drawDocumentDiff(before, after, options)` | the picture of that comparison: its `svg`, and whether the two `differs` |

### By kind

`parse…` reads a text into a model, `serialize…` writes it back, `validate…` gives its findings, `layout…` places its
elements, and the `render…` functions write it as Mermaid, PlantUML and Markdown. `…Kind` does all of this for a kind
that is not known before, and draws the SVG with `svg(model, options)`.

| Kind | Kind object | Read | Write | Check | Layout | Text | Schema |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| Class diagram | `classDiagramKind` | `parseClassDiagram` | `serializeClassDiagram` | `validateClassDiagram` | `layoutClassDiagram` | `renderClassDiagramMermaid`<br>`renderClassDiagramPlantUml`<br>`renderClassDiagramMarkdown` | `class-diagram` |
| Sequence diagram | `sequenceDiagramKind` | `parseSequenceDiagram` | `serializeSequenceDiagram` | `validateSequenceDiagram` | `layoutSequenceDiagram` | `renderSequenceDiagramMermaid`<br>`renderSequenceDiagramPlantUml`<br>`renderSequenceDiagramMarkdown` | `sequence-diagram` |
| State diagram | `stateDiagramKind` | `parseStateDiagram` | `serializeStateDiagram` | `validateStateDiagram` | `layoutStateDiagram` | `renderStateDiagramMermaid`<br>`renderStateDiagramPlantUml`<br>`renderStateDiagramMarkdown` | `state-diagram` |
| Activity diagram | `activityDiagramKind` | `parseActivityDiagram` | `serializeActivityDiagram` | `validateActivityDiagram` | `layoutActivityDiagram` | `renderActivityDiagramMermaid`<br>`renderActivityDiagramPlantUml`<br>`renderActivityDiagramMarkdown` | `activity-diagram` |
| Component diagram | `componentDiagramKind` | `parseComponentDiagram` | `serializeComponentDiagram` | `validateComponentDiagram` | `layoutComponentDiagram` | `renderComponentDiagramMermaid`<br>`renderComponentDiagramPlantUml`<br>`renderComponentDiagramMarkdown` | `component-diagram` |
| Use case diagram | `useCaseDiagramKind` | `parseUseCaseDiagram` | `serializeUseCaseDiagram` | `validateUseCaseDiagram` | `layoutUseCaseDiagram` | `renderUseCaseDiagramMermaid`<br>`renderUseCaseDiagramPlantUml`<br>`renderUseCaseDiagramMarkdown` | `use-case-diagram` |
| Deployment diagram | `deploymentDiagramKind` | `parseDeploymentDiagram` | `serializeDeploymentDiagram` | `validateDeploymentDiagram` | `layoutDeploymentDiagram` | `renderDeploymentDiagramMermaid`<br>`renderDeploymentDiagramPlantUml`<br>`renderDeploymentDiagramMarkdown` | `deployment-diagram` |
| Entity-relationship diagram | `erDiagramKind` | `parseErDiagram` | `serializeErDiagram` | `validateErDiagram` | `layoutErDiagram` | `renderErDiagramMermaid`<br>`renderErDiagramPlantUml`<br>`renderErDiagramMarkdown` | `er-diagram` |
| C4 diagram | `c4DiagramKind` | `parseC4Diagram` | `serializeC4Diagram` | `validateC4Diagram` | `layoutC4Diagram` | `renderC4DiagramMermaid`<br>`renderC4DiagramPlantUml`<br>`renderC4DiagramMarkdown` | `c4-diagram` |
| Mind map | `mindMapKind` | `parseMindMap` | `serializeMindMap` | `validateMindMap` | `layoutMindMap` | `renderMindMapMermaid`<br>`renderMindMapPlantUml`<br>`renderMindMapMarkdown` | `mindmap` |
| Flowchart | `flowchartKind` | `parseFlowchart` | `serializeFlowchart` | `validateFlowchart` | `layoutFlowchart` | `renderFlowchartMermaid`<br>`renderFlowchartPlantUml`<br>`renderFlowchartMarkdown` | `flowchart` |
| Data flow diagram | `dataFlowDiagramKind` | `parseDataFlowDiagram` | `serializeDataFlowDiagram` | `validateDataFlowDiagram` | `layoutDataFlowDiagram` | `renderDataFlowDiagramMermaid`<br>`renderDataFlowDiagramPlantUml`<br>`renderDataFlowDiagramMarkdown` | `data-flow-diagram` |

The name of a type of a model starts with its kind, such as `ClassAttribute`, `StateTransition`, `SequenceNote` or
`ErEntity`; a single class is a `ClassNode` and a single state a `StateNode`.

The JSON schema of a kind, for editors, is `@gravionlabs/cartouche/<schema>.schema.json`, `<schema>` as in the table, and
`@gravionlabs/cartouche/uml.schema.json` covers every `*.uml.yaml` file. Each schema is also at
`https://gravionlabs.github.io/cartouche/schemas/<file name>`, its `$id`; a file binds itself to it with a first line
such as `# yaml-language-server: $schema=https://gravionlabs.github.io/cartouche/schemas/uml.schema.json`.

### Errors

| Error | Is thrown |
| :-- | :-- |
| `DiagramFormatError` | by `openDocument`, the `parse…` functions and the `parse` of a kind, when a text is not a readable diagram: it is no valid YAML or JSON, is too large or too deeply nested, is of no known kind or of another one, or has a missing or wrong field. `path` leads to the value; `range` has line and column when the reader of the text knows them, as for a syntax error |
| `DiagramVersionError` | by the same, when the file has a newer format `version` than this Cartouche reads; `version` is that of the file. It is a `DiagramFormatError`, so test for it first |
| `DiffError` | by `diffDocuments` and `drawDocumentDiff`, when a text cannot be read, the two are of different kinds or their kind cannot be compared. The message is complete; for a text that cannot be read it has the line that `lint` prints |

`lintDocument` throws none of them for a bad text: it gives a finding with the code `format`.

## Markdown

Two plugins draw the diagrams of a page when a documentation site is built. They take the same options and give the same
pictures and messages:

| Entry | Export | For |
| :-- | :-- | :-- |
| `@gravionlabs/cartouche/markdown-it` | `cartoucheMarkdownIt` | [markdown-it](https://github.com/markdown-it/markdown-it), which VitePress and others read Markdown with |
| `@gravionlabs/cartouche/remark` | `remarkCartouche` | [remark](https://github.com/remarkjs/remark), for a site that takes `remarkPlugins`, also for MDX |

They draw, for every kind:

- a fence of the language `uml`, `er`, `c4`, `mindmap`, `flow` or `dfd` that holds the YAML of a diagram;
- an image link to a file `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml`, such as
  `![Orders](models/orders.uml.yaml)`.

```js
import { cartoucheMarkdownIt } from '@gravionlabs/cartouche/markdown-it';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt().use(cartoucheMarkdownIt, { root: 'docs', onError: 'throw' });
const html = md.render(text, { path: '/work/docs/guide/page.md' });
```

```js
import { remarkCartouche } from '@gravionlabs/cartouche/remark';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';

const processor = unified()
  .use(remarkParse)
  .use(remarkCartouche, { root: 'docs', onError: 'throw' })
  .use(remarkRehype)
  .use(rehypeStringify);
const html = String(await processor.process({ path: '/work/docs/guide/page.md', value: text }));
```

| Option | Default | Is |
| :-- | :-- | :-- |
| `root` | the working directory | the folder of the site. Only files below it are read, also with `..`, an absolute path or a symbolic link |
| `onError` | `'message'` | what a diagram that cannot be read does: `'message'` puts the reason, with the line in the diagram, in its place and draws the rest of the page; `'throw'` throws an error, which ends the build and names the page, the link or the number of the diagram fence on the page, the line in the diagram and the reason |

A link that starts with `/` is seen from `root`, any other from the folder of the page. The file of the page is `path`: with
markdown-it in the second argument of `render`, which VitePress sets, with remark in the file (vfile) that is processed,
which Astro sets. A relative `path` is seen from `root`; without one, every link is.

An image by reference (`![Orders][orders]`) is drawn, too. The plugin of remark adds no raw HTML: its pictures need neither
`rehype-raw` nor `allowDangerousHtml`.

Each diagram is two pictures, a light and a dark one. The stylesheet `@gravionlabs/cartouche/markdown.css` shows the
light one, and the dark one below an element with `data-theme="dark"` (Starlight, Docusaurus) or the class `dark`
(VitePress). Without the stylesheet both are seen.

In VitePress, the plugin goes into `.vitepress/config.mts` and the stylesheet into `.vitepress/theme/index.ts`:

```ts
import { cartoucheMarkdownIt } from '@gravionlabs/cartouche/markdown-it';
import { defineConfig } from 'vitepress';

export default defineConfig({
  markdown: { config: (md) => void md.use(cartoucheMarkdownIt, { onError: 'throw' }) },
});
```

```ts
import DefaultTheme from 'vitepress/theme';
import '@gravionlabs/cartouche/markdown.css';

export default DefaultTheme;
```

In Astro with Starlight, both go into `astro.config.mjs`:

```js
import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import { remarkCartouche } from '@gravionlabs/cartouche/remark';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Astro 7 reads Markdown with remark only when it is told to; before, `remarkPlugins` stands in `markdown` itself.
  markdown: {
    processor: unified({ remarkPlugins: [[remarkCartouche, { onError: 'throw' }]] }),
  },
  integrations: [
    starlight({ title: 'Docs', customCss: ['@gravionlabs/cartouche/markdown.css'] }),
  ],
});
```

## Viewer

`@gravionlabs/cartouche/viewer` shows a diagram read-only, with zoom, pan and selection, as the custom element
`<cartouche-diagram>`. It needs no framework.

```js
import { defineCartoucheDiagram } from '@gravionlabs/cartouche/viewer';

defineCartoucheDiagram();
```

```html
<cartouche-diagram src="shop.uml.yaml" theme="auto"></cartouche-diagram>
```

The element is 320 pixels high and as wide as its place, unless CSS says otherwise. The user zooms with the wheel, a
pinch, the buttons, `+` and `-`, pans by dragging or with the arrow keys and fits with `0`. Tab goes through the elements
of the diagram, Enter or Space picks one, picking it again or Escape clears the selection.

The package also exports the class `CartoucheDiagramElement` and the types `DiagramLoadDetail`, `DiagramSelectDetail`,
`ViewerError`, `ViewerFetcher` and `ViewerTheme`.

### Attributes and properties

| Name | As | Type | Is |
| :-- | :-- | :-- | :-- |
| `src` | attribute, property | `string \| null` | the address of a diagram file, loaded with `fetch` or with `fetcher` |
| `source` | attribute, property | `string \| null` | the text of a diagram; wins over `src` |
| `theme` | attribute, property | `'light' \| 'dark' \| 'auto'` | the colors; `auto`, the default, also for any other value, follows `prefers-color-scheme`; setting `null` removes the attribute |
| `selection` | property | `string \| null` | the id of the picked element. Setting it fires no `select`. Set before the diagram is loaded, it is kept, unless the diagram has no element with this id. A new `src` or `source` clears it |
| `fetcher` | property | `(url: string, signal: AbortSignal) => Promise<string>` | loads `src` in another way than `fetch`; set it before the file is loaded. `signal` aborts when the file is no longer wanted; a `status` number of a rejection is shown as the HTTP status |

### Methods

| Name | Does |
| :-- | :-- |
| `zoomIn()` | zooms one step in, around the middle |
| `zoomOut()` | zooms one step out |
| `fit()` | shows the whole diagram, centered |

### Events

Each is a `CustomEvent` with a `detail`.

| Name | When | `detail` |
| :-- | :-- | :-- |
| `load` | the diagram was read and drawn | `{ kind }`, the id of its kind, such as `class-diagram` |
| `error` | nothing is shown | `{ reason, message, status }`: `reason` is `load`, `read` or `draw`; `message` is a short text; `status` is the HTTP status of a `load` that got an answer, else not set |
| `select` | the user picked an element or cleared the selection | `{ selection }`: `null`, or `{ id, path }`, the id of the element and its place in the file, such as `['classes', 0]` |

`select` bubbles and leaves shadow roots; `load` and `error` stay on the element, like those of an image.

### CSS properties

Each sets one color of the viewer, in both themes.

| Name | Colors |
| :-- | :-- |
| `--cartouche-background` | the background |
| `--cartouche-card` | the boxes of the diagram and the buttons |
| `--cartouche-border` | the border of the viewer and of the buttons, and lines of this tone in the diagram |
| `--cartouche-text` | the text |
| `--cartouche-muted` | lines and text that stand back |
| `--cartouche-primary` | what the theme accents |
| `--cartouche-focus` | the outline of what has the keyboard focus |
| `--cartouche-selection` | the outline of the picked element |

A color that a diagram file sets itself stays.

### Parts

Each is styled with `cartouche-diagram::part(<name>)`.

| Name | Is |
| :-- | :-- |
| `viewport` | the area that is zoomed and panned, with the border and the background |
| `diagram` | the drawing |
| `toolbar` | the bar of the buttons |
| `button` | each of the three buttons |
| `status` | the message while loading and after an error |

## Angular

`@gravionlabs/cartouche/viewer/angular` is the same element as a standalone component. It supports **Angular 22**, with
or without zone.js; `@angular/core` and `@angular/common` are optional peer dependencies, so only an app that uses this
entry needs them.

```ts
import { provideHttpClient } from '@angular/common/http';
import { CartoucheDiagram, provideCartoucheViewer } from '@gravionlabs/cartouche/viewer/angular';

bootstrapApplication(App, {
  // The settings are optional: `theme` is that of every diagram without one of its own.
  providers: [provideHttpClient(), provideCartoucheViewer({ theme: 'auto' })],
});

@Component({
  imports: [CartoucheDiagram],
  template: `<cartouche-diagram [src]="url" (loaded)="..." (failed)="..." (selected)="..." />`,
})
class Page {}
```

| Input | Type | Is |
| :-- | :-- | :-- |
| `src` | `string \| null` | the address of a diagram file, loaded with the app's `HttpClient`, so interceptors and sign-in apply |
| `source` | `string \| null` | the text of a diagram; wins over `src` |
| `theme` | `'light' \| 'dark' \| 'auto' \| null` | the colors; `auto`, the default, follows `prefers-color-scheme` |
| `selection` | `string \| null` | the id of the picked element |

| Output | Type | Element's event |
| :-- | :-- | :-- |
| `loaded` | `DiagramLoadDetail` | `load` |
| `failed` | `ViewerError` | `error` |
| `selected` | `DiagramSelectDetail` | `select` |

The host of the component is the element itself, so its `--cartouche-*` CSS properties are set on `cartouche-diagram`.
On a server nothing is loaded or drawn; the browser does that.
