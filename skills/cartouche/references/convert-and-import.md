# Other sources: JSON, Mermaid, PlantUML, SQL, DBML, Docker Compose and C# code

`cartouche convert <file> --to yaml` reads a diagram in another form and `cartouche import` reads C# code; `cartouche --help` has their options.

## JSON

A diagram can be JSON as well, with the same keys and checks; `lint` and `export` take it. Use JSON only to pass a diagram to an API or a tool, named `<name>.uml.json`, `<name>.er.json`, `<name>.c4.json`, `<name>.mindmap.json`, `<name>.flow.json` or `<name>.dfd.json`. Keep the file in the repository as YAML: `convert` never writes JSON into a `*.yaml` file or YAML into a `*.json` file. Comments of a YAML file are lost in the JSON copy.

## Mermaid

`convert` reads a Mermaid class (`classDiagram`), sequence (`sequenceDiagram`), state (`stateDiagram-v2`, `stateDiagram`), entity-relationship diagram (`erDiagram`), mind map (`mindmap`) or flowchart (`flowchart`, `graph`), from a `*.mmd` or `*.mermaid` file or a `*.md` file with exactly one Mermaid block:

```sh
cartouche convert diagram.mmd --to yaml --out docs/diagram.uml.yaml
```

Other kinds of Mermaid diagrams are not read. Of a flowchart, styles, classes, clicks, icons, a direction inside a subgraph and lengths of lines are left out, and a shape that Cartouche does not have becomes the nearest one.

## Docker Compose

`convert` reads a Docker Compose file into a deployment diagram, when the name ends in `compose.yaml` or `compose.yml`, or is like `compose.dev.yml`, and the file has no field `kind` at its top:

```sh
cartouche convert compose.yaml --to yaml --out docs/services.uml.yaml
```

Each service is a node with its `image` as an artifact in it, each entry of `depends_on` a `communication-path`; the description of a service says what it depends on and names its networks, its named volumes (with their paths in the container) and its published ports (`ports`, as written). Left out are paths of the host, `tmpfs` and anonymous volumes, `network_mode`, `expose`, the settings of networks and volumes, networks and volumes that no service uses and all other settings, so no value of `environment` or `secrets` gets out. `include` and `extends` are not followed.

## SQL and DBML

`convert` reads the `CREATE TABLE` statements of an SQL file (`*.sql`) of PostgreSQL, SQLite, MySQL or MariaDB into an entity-relationship diagram (`cartouche convert schema.sql --to yaml --out docs/shop.er.yaml`): columns with their types, keys, and a relationship per foreign key, also from a dump of `mysqldump` or of `pg_dump` in the plain format: keys and columns that `ALTER TABLE` adds, `CREATE UNIQUE INDEX`, `COMMENT ON TABLE` and the `COMMENT` of a table are read and rows are skipped. Other statements, defaults, checks and the like are left out.

It reads a DBML file (`*.dbml`), the language of dbdiagram.io, into an entity-relationship diagram (`cartouche convert schema.dbml --to yaml --out docs/shop.er.yaml`): tables with their columns and notes, table partials and every form of `Ref`. Enumerations, table groups, records, defaults and the like are left out.

## PlantUML

`convert` reads a PlantUML class or sequence diagram from a `*.puml` or `*.plantuml` file, between `@startuml` and `@enduml` (`cartouche convert shop.puml --to yaml --out docs/shop.uml.yaml`); the content says which of the two it is. Other kinds of PlantUML diagrams are refused.

- In a class diagram the class syntax of hand-written text is read, such as `extends`, `Class : member`, `a.b.C` and arrows with a direction. What has no place, such as `skinparam`, colors, links, `legend`, association classes or `!include`, is left out; other statements, such as `!if`, are refused at their line.
- In a sequence diagram participants, the arrows `->`, `->>`, `-->`, `-->>` and their mirrored forms, `create`, `destroy`, activations, `alt`, `opt`, `loop`, `par`, `break`, `critical`, one-line notes and `ref over`, `box`, `autonumber` and `title` are read; anything else, also `skinparam` or `++`, is refused at its line.

## C# code

`cartouche import src/Domain --out docs/domain.uml.yaml` writes a class diagram of the C# types in the files and folders, with namespaces as packages. It has the types, the values of enumerations, attributes and methods, and as relations inheritance, realizations and associations (a field or property whose type is in the diagram, which is then no attribute); `--dependencies` adds a dependency to each type that only methods use. No composition or aggregation: add those from the code, then lint.

For a large folder, `--public-only` leaves out what is not public and `--without-members` attributes and methods, not the relations. Above 200 types it writes nothing: choose a smaller folder, or raise the limit with `--max-types`.
