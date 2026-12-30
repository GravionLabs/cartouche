# Deployment diagrams

The deployment diagram editor draws where the parts of a system run: nodes, and the artifacts deployed onto them. Each change is written into one `*.uml.yaml` file, which you can also edit by hand: see [the format of deployment diagrams](../specs/deployment-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Start a diagram

Choose **New…**, then **Empty** deployment diagram or one of the samples: a web application on servers with its database, services in containers on a cluster, or a device that talks to a cloud backend. **Open…** opens a file, and so does dropping it on the page.

### From a Compose file

**Import…** → **Docker Compose** in the web app and the desktop app takes a Compose file with any name that ends in `.yaml` or `.yml`. So do **Open…** and dropping, when the name ends in `compose.yaml` or `compose.yml`, as that of `docker-compose.yml` does, or has something in between, as `compose.dev.yml`. It becomes a new, unsaved deployment diagram; the Compose file is not changed. A file with such a name that has the field `kind` at its top is a diagram of Cartouche and opens as that diagram, with its file. The [VS Code extension](vscode.md#import-files-of-other-tools) imports a Compose file with **Import as Diagram** in the Explorer or **Cartouche: Import Docker Compose…**.

[The command line](command-line.md#docker-compose) makes the same diagram:

```sh
cartouche convert compose.yaml --to yaml --out services.uml.yaml
```

- Each service is a node with the stereotype `container`. Its `image` is an artifact in it, named as written, with variables such as `${TAG:-latest}`. A service with `build` and without `image` has no artifact; its description says `Built from source.`
- Each entry of `depends_on` is a communication path. It has no arrow, so the description of the service says what it needs: `Depends on: db, cache.` Two services that need each other have one path. A dependency on the service itself, or on one that is not in the file, is left out.
- The description has one line for each of these facts, after those above, and none for what a service does not have:
  - `Networks: front, back.` from `networks`, written as a list or a mapping.
  - `Volumes: data → /var/lib/postgresql/data.` from `volumes`, in the short and the long form: named volumes only, each with its path in the container. A source that starts with `/`, `\`, `.` or `~`, has a `$` in it or is a drive such as `C:\data` is a path of the host and is left out, as are `tmpfs` and anonymous volumes.
  - `Ports: 8080:80.` from `ports`: the short form as written, also a number, and the long form as `published:target`, with `/protocol` when it has one. Variables stay as written.
- The diagram has the `name` of the project, else that of the file. YAML anchors, aliases and merge keys (`<<`) are resolved.

Everything else is left out, also the settings of networks and volumes, such as `driver_opts`: they are no elements of the diagram. Notices name `include` and `extends`, whose files are not read, `profiles`, `deploy`, `network_mode`, `expose`, the volumes that are not listed, networks and volumes that no service uses, and other settings of services. **No value of `environment`, `env_file`, `secrets`, `configs`, `command`, `labels` or `build` gets into the diagram, a notice or an error.** Service names, the project name and images are copied as they are, so keep passwords out of those, also out of the default value of a variable.

## Nodes, artifacts and stereotypes

- A **node** is something that runs software: a server, a device, a container, an execution environment. It is drawn as a three-dimensional box. Add it with **Add node** in the toolbar below the canvas, or `N` with a node selected for one beside it.
- An **artifact** is what is deployed: a program, an archive, a script, a configuration file. It is drawn as a card with a document symbol and «artifact». Add it with **Add artifact**.
- A **stereotype** says what kind of node it is, such as `device` or `execution environment`. It is free text, drawn in «» above the name; type it without the «» in the inspector. Only a node has one.

**Rename** an element with a double click, with `F2`, or in the inspector. Drag an element onto a node to put it inside, and out of it again, or choose its **Parent** in the inspector. Nodes lie in nodes, over any number of levels, artifacts lie in nodes, and nothing lies in an artifact. A node with elements inside is as large as they need; moving it moves them too. Deleting it with `Delete` deletes what is inside, with all their relations; `Ctrl+Z` brings them back.

Cartouche draws **no instances**: there is no `name : Type` notation for one particular server or one running copy, and no multiplicity. Say how many there are, or in which region, in the **description** of the node.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/deployment-nodes-dark.png">
  <img src="../images/guide/deployment-nodes-light.png" alt="A web application on a web server, an application server with a Java runtime, and a database server">
</picture>

## The two relations

Draw a relation by dragging from the dot of an element to another one, or with `C` and the arrow keys. The ends decide which of the two it is:

| Relation | Connects | Means | Drawn as |
| :-- | :-- | :-- | :-- |
| communication path | two nodes | they talk to each other | a line without an arrow |
| dependency (`depends-on`) | two artifacts | the first one needs the second one | a dashed line with an arrow at the second one |

No other line can be drawn. A relation may have a **label**, such as the protocol of a communication path; the **Relations** legend at the top of the canvas shows which line is which. Edit the label where it stands on the line: with a double click on it, or with `Enter` or `F2` while only the relation is selected. That an artifact is deployed onto a node is not a relation: it lies in the node.

**Add the next element** by letting go of a line on the empty canvas: a node adds a node with a communication path, an artifact an artifact that it depends on. There is only one type each time, so no menu opens. The element lies where you let go, outside all nodes, on the grid while **Snap to grid** is on and beside an element it would cover; no other element moves. Type its name right away. One undo takes back element, relation and name. On a node with elements inside nothing is added, nor in view mode or while the document is locked.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/deployment-relations-dark.png">
  <img src="../images/guide/deployment-relations-light.png" alt="A sensor and a phone connected to a cloud backend, with the legend of the two relations">
</picture>

## Drawing with the keyboard

Nodes and artifacts are added with the buttons of the bottom toolbar, the first node of an empty diagram also with the button in its middle. `F2` renames the selected element, `Shift+Enter` breaks the line, and `Delete` removes what is selected, also a relation; a node is removed with what lies in it. `Home` and `End` select the first and the last element. A line dragged from the dot of a node to another node adds a communication path, one from an artifact to another artifact a dependency; no other line adds anything, and screen readers are told why. `C` starts such a line from the selected element, the arrow keys choose the target, `Enter` adds it and `Esc` ends without a change. Each end of a selected relation can be dragged to another element of the same type. `Esc` while a line or an end is dragged changes nothing. A node or artifact is dragged into a node, which is marked, and out of it; the selected elements go together, and `Esc` while dragging changes nothing. Without the mouse, the inspector has "Parent" for one element and "Inside" for several. 

- `N` adds an element of the same type as the selected one beside it (to the right, or where there is room), in the same node, and starts renaming it. `Enter` confirms the name; one undo removes the element again. The first element, or one of the other type, is added with the buttons, which `Tab` reaches.
- A line dragged from the dot of a node or an artifact and let go on the empty canvas adds another one of the same type with the relation to it, and its name can be typed right away.
- With one relation selected, `Enter` or `F2` edits its label on the line; a relation without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` and `Ctrl+D` copy, cut, paste and duplicate the selected elements with what lies in them and the relations among them. The copies get new ids.

## Arrange and check

Elements without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists what is wrong, such as two elements with one name in the same node; the rules are in [the format](../specs/deployment-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/deployment-inspector-dark.png">
  <img src="../images/guide/deployment-inspector-light.png" alt="Services on a cluster, with the node Orders selected and its fields in the inspector">
</picture>

## Export

**Export** makes SVG and PNG pictures, a Mermaid `flowchart`, PlantUML text, a Markdown page with tables of the elements and relations, and JSON. The [command line](command-line.md) does the same:

```sh
cartouche lint shop.uml.yaml
cartouche export shop.uml.yaml --to mermaid --out shop.mmd
cartouche export shop.uml.yaml --to plantuml --out shop.puml
```

With elements selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected elements and those inside them, the nodes around them and the relations between the selected ones. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

### What Mermaid cannot show

Mermaid has no deployment diagram, so the export is a flowchart. A node with elements inside is a subgraph there, an empty one a box with a double side and an artifact a slanted box, none of them three-dimensional. A flowchart cannot show these, so each is written as a comment (`%%`):

- the description of an element
- a relation between a node and something inside it
- a relation that names an element that does not exist

Positions, spacing and colors are left out: see [the format](../specs/deployment-diagram-format.md#mermaid).

**PlantUML** text is a `.puml` file. It leaves out positions, spacing and colors, and writes what it cannot show, such as descriptions, as a comment (`'`). See [the format](../specs/deployment-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

Cartouche reads a Mermaid `flowchart` as a [flowchart](../specs/flowchart-format.md#reading-mermaid), also one that it wrote for a deployment diagram. It does not read PlantUML.

## Compare two states

[`cartouche diff`](command-line.md#compare) says what changed between two deployment diagrams, and draws it with `--to svg` or `--to png`. Nodes, artifacts and relations are matched by their id: an element that moved into or out of a node is one change of its `parent`, and changed positions are only counted unless `--positions` lists them.

## Write it by hand

```yaml
kind: deployment-diagram
version: 1
name: Blog
elements:
  - id: server
    name: Server
    stereotype: device
  - id: blog
    type: artifact
    name: blog.jar
    parent: server
  - id: database
    name: Database server
    stereotype: device
relations:
  - id: stores
    kind: communication-path
    from: server
    to: database
    label: TCP
```

Every field is listed in [the format of deployment diagrams](../specs/deployment-diagram-format.md).
