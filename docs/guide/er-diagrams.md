# Entity-relationship diagrams

The entity-relationship editor draws a logical data model in crow's foot notation: entities, their attributes and the relationships between them, without indexes and SQL. Each change is written into one `*.er.yaml` file, which you can also edit by hand: see [the format of entity-relationship diagrams](../specs/er-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

## Start a diagram

Choose **New…**, then **Empty** entity-relationship diagram or one of the samples: a shop, a blog or a library. **Open…** opens a file, and so does dropping it on the page.

## From Mermaid

**Import…** → **Mermaid** takes a `*.mmd` or `*.mermaid` file with a Mermaid `erDiagram`; **Open…** and dropping take it too. It becomes a new, unsaved entity-relationship diagram; the Mermaid file is not changed. [The command line](command-line.md#mermaid) converts such files, and Markdown files with one Mermaid block.

Entities with their aliases, attributes with their types (also generic ones such as `List~int~`), the keys `PK`, `FK` and `UK` and a `?` for an optional one, relationships with their cardinalities, in signs or in words, their labels and whether they are identifying, the direction, the title and `accDescr` are read. A notice says what was left out or read differently:

- styles: `classDef`, `class`, `style` and `:::`
- settings: `%%{init: …}%%` directives and everything in the frontmatter but the title
- subgraphs; their entities are kept
- relationships of a subgraph
- comments of attributes, but for those in which the export keeps a name or type that Mermaid cannot write
- parent markers (`u`), which are read as exactly one

A direction within a subgraph and comments (`%%`) are not kept, and no notice names them. A comment above an entity becomes its description only in a text written by the export.

## From SQL

**Import…** → **SQL** takes a `*.sql` file of PostgreSQL, SQLite, MySQL or MariaDB; **Open…** and dropping take it too. Its `CREATE TABLE` statements and the later changes of these tables, as a dump of `pg_dump --schema-only`, a plain dump with data or a dump of `mysqldump` has them, become a new, unsaved entity-relationship diagram; the SQL file is not changed. [The command line](command-line.md#sql) converts such files.

Read are:

- `CREATE TABLE`, also with `IF NOT EXISTS`, `TEMPORARY`, `TEMP` or `UNLOGGED`, with its columns in order and their types as written; a column of SQLite may have none
- `PRIMARY KEY`, `UNIQUE`, `NOT NULL` and `REFERENCES` at a column, and `PRIMARY KEY`, `UNIQUE` and `FOREIGN KEY` of the table, with or without `CONSTRAINT <name>`; a column that is neither `NOT NULL` nor in the primary key is optional
- names as they are, in `"…"`, `` `…` `` or `[…]`
- `ALTER TABLE`, also with `IF EXISTS` and `ONLY`, with one or several of `ADD [CONSTRAINT <name>] PRIMARY KEY`, `UNIQUE` or `FOREIGN KEY`, `ADD [COLUMN] [IF NOT EXISTS]`, and `ALTER [COLUMN] … SET NOT NULL` or `DROP NOT NULL`
- `CREATE UNIQUE INDEX` on one plain column and without `WHERE`, which makes the attribute unique
- `COMMENT ON TABLE` and the `COMMENT` of a table of MySQL, which are the description of the entity
- of MySQL and MariaDB also `UNIQUE KEY` or `UNIQUE INDEX` on one column, which makes the attribute unique; `unsigned`, `zerofill` and the values of `enum(…)` and `set(…)` stay in the type as written

The later statements may stand before or after the table they name. The rows after `COPY … FROM stdin;` up to the line `\.` are skipped, as are the lines of `psql` that start with `\`; no row gets into the diagram or a notice.

Each foreign key is a relationship from the table it names to the table that has it. The end at the named table is **exactly one**, or **zero or one** when a column of the key is optional. The other end is **zero or many**, or **zero or one** when the columns are exactly the primary key or a unique key. The relationship is identifying when all its columns are in the primary key. Two foreign keys between the same tables are labeled with their columns.

A notice names each kind of thing that was left out, without any text of the file:

- schemas before names, but where two tables would then have one name
- defaults, checks, generated values such as identities, collations and storage options of tables, columns and keys
- options of constraints, such as `ON DELETE` and `DEFERRABLE`
- unique keys over several columns, which still count for the cardinalities
- exclusion constraints, and the columns that `INHERITS` and `LIKE` would copy
- tables made from a query, as a partition or of a type, tables without columns, and a second `CREATE TABLE` of a table
- foreign keys to tables that are not in the file; their columns stay marked as foreign keys
- other indexes, comments on columns, and changes of tables that are not in the file
- other changes of a table, such as `DROP COLUMN`, `RENAME` and `OWNER TO`: the diagram may then differ from the schema. The same holds for a key, a column or `NOT NULL` that does not fit a table that inherits or copies columns, or whose columns or keys such a change left out of date
- all other statements: those on data such as `INSERT` and `COPY`, views, triggers, functions and the rest

A file is read by the rules of MySQL and MariaDB when it has a name in backticks together with `ENGINE=`, `AUTO_INCREMENT`, a `KEY` line or a `/*!` comment; you do not choose the dialect. Then:

- `KEY`, `INDEX`, `FULLTEXT` and `SPATIAL` lines of a table are left out as indexes
- strings may stand in `"…"` and take `\` as an escape, `#` and `-- ` start a comment, and `/*!…*/` blocks are skipped with all they hold
- `DELIMITER` changes what ends a statement until it is changed back

`AUTO_INCREMENT`, `ON UPDATE CURRENT_TIMESTAMP`, `CHARACTER SET`, the `COMMENT` of a column, `VISIBLE` and the other options behind a table are left out with a notice.

SQL Server and Oracle are not supported. Strings, dollar quotes and comments are skipped as a whole. A file without a table that can be read, and a `CREATE TABLE` or a change of a table that cannot be followed, are not opened; the message gives line and column.

## From DBML

**Import…** → **DBML** takes a `*.dbml` file of [DBML](https://dbml.dbdiagram.io/docs), the language of dbdiagram.io; **Open…** and dropping take it too. Its tables and references become a new, unsaved entity-relationship diagram; the DBML file is not changed. [The command line](command-line.md#dbml) converts such files.

Read are:

- `Table`, with an alias, its columns in order, their types, and the settings `pk` or `primary key`, `unique`, `not null` and `null`; a column that is neither `not null` nor in the primary key is optional
- a `pk` in an `indexes` block, also over several columns
- `TablePartial`, put into the tables that name it with `~`; a column of the table wins over one of a partial, and of two partials the one that is named later
- `Ref` in its long, short and inline form, with `<`, `>`, `-` and `<>`, a `?` on either side and several columns
- the `Note` of a table, which is the description of the entity, and the name and `Note` of the `Project`, which are those of the diagram; without a `Project` the diagram is named after the file

A reference becomes a relationship:

| DBML | Relationship |
| :-- | :-- |
| `<`, `>` | `one` to `zero-or-many` |
| `-` | `one` to `zero-or-one` |
| `<>` | `zero-or-many` at both ends |

The column of the many side is marked as a foreign key; for `-` it is the second one, and in the inline form the one that has the `ref`. `<>` marks none, since neither table has the key of the other. `one` is `zero-or-one` where a column of the foreign key is optional or a `?` stands at the named side; a `?` at the other side changes nothing. The name of a `Ref` is the label of the relationship; several references between the same tables without a name get their columns as labels.

A notice names each kind of thing that was left out, without any text of the file:

- schemas before names, but where two tables would then have one name
- enumerations, table groups, sticky notes and records
- colors, checks, default values, automatic increments and notes of columns
- indexes other than a primary key
- settings of references, such as `delete` and `update`, and other settings
- imports of other files with `use` and `reuse`; nothing is loaded
- blocks that the reader does not know

A file without a table, a reference to a table or column that does not exist, a table or column that is declared twice, a type with spaces that is not in `"…"`, and other text that cannot be followed are not opened; the message gives line and column. So are partials that would give the tables more than 100,000 columns and references.

## Draw

- **Add an entity** with **Add entity** in the toolbar below the canvas.
- **Rename** it with a double click on its name, with `F2`, or in the inspector. `Enter` keeps what you type, `Escape` or an empty name keeps the old one.
- **Relate** two entities by dragging from the dot of one to the other, or with `C` and the arrow keys. The editor then asks for the cardinality at each end.
- **Add the next entity** by letting go of a relationship on the empty canvas: the dialog asks for the cardinalities, and the entity is added there with the relationship to it, on the grid while **Snap to grid** is on and beside an entity it would cover; no other entity moves. Type its name right away. One undo takes back entity, relationship and name. **Cancel** or `Escape` in the dialog adds neither.
- **Edit the label of a relationship** with a double click on it, or with `Enter` or `F2` while only the relationship is selected; so a relationship without a label gets one. `Enter` or leaving the field keeps what you type, `Shift+Enter` starts a new line, which the diagram shows as a space, `Escape` keeps the old label, and an empty field removes it. Each change is one step to undo. In view mode and while the document is locked nothing opens. The cardinalities at the ends are chosen in the inspector.
- **Move** an entity by dragging it. Drag an end of a selected relationship to another entity to move that end. `Alt` with an arrow key moves the selected entities by one step of the grid.
- **Lead a relationship by hand** with the handles it shows while only it is selected: one on each bend and a smaller one in the middle of each piece. They work as [on a relation of a class diagram](class-diagrams.md#draw): drag the middle of a piece to add a bend, drag a bend to move it, and double-click a bend to remove it. A relationship of an entity to itself has no handles, and there are none in view mode or while the document is locked.
- **Delete** the selection with `Delete`. `Ctrl+Z` brings it back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/er-inspector-dark.png">
  <img src="../images/guide/er-inspector-light.png" alt="The data model of a shop with the entity Order selected and its attributes in the inspector">
</picture>

## Drawing with the keyboard

It is drawn with the keyboard like a [class diagram](class-diagrams.md#drawing-with-the-keyboard), and each step is announced to screen readers.

- `N` adds an entity beside the selected one (to the right, or where there is room) and starts renaming it. `Enter` confirms the name; one undo removes the entity again.
- `A` adds an attribute to the selected entity: an empty field opens on the card. `Enter` adds the line and opens the next one, `Enter` on an empty field or `Esc` ends.
- `Tab` goes from the diagram to the attributes of the selected entity and the button below it. The up and down arrow keys move between the attributes, `Enter` or `F2` edits the one with the focus as one line, `Esc` goes back to the diagram.
- With one relationship selected, `Enter` or `F2` edits its label on the line; a relationship without a label gets one. `Enter` keeps what you type, `Escape` keeps the old label, and an empty field removes it.
- With one relationship selected, `Tab` goes from the diagram to the handles on its line. `Enter` on a middle handle adds a bend there, the arrow keys move a bend by one step of the grid, `Delete` removes it, and `Esc` goes back to the diagram.
- `C` starts a relationship from the selected entity. The arrow keys choose the target, `Enter` opens the choice of the cardinalities, `Esc` ends without a change.
- A relationship dragged from the dot of an entity and let go on the empty canvas opens the choice of the cardinalities, then adds an entity there with the relationship. The name of the entity can be typed right away. `Esc` in the choice adds neither, `Esc` while dragging gives the relationship up.
- `Home` and `End` select the first and the last element.

## Attributes

Attributes are added and edited on the card of their entity:

- **Add** one with **Attribute** below the selected entity, or with `A`. `Enter` adds the line and opens the next one; `Enter` on an empty field or `Escape` ends.
- **Edit** one with a double click on it. From the keyboard, `Tab` goes to the attributes of the selected entity, the up and down arrow keys move between them, and `Enter` or `F2` edits. `Enter` keeps the line, `Escape` keeps the old one, and an empty line removes the attribute.

Each change is one step of undo. View mode and a read-only document offer neither. The inspector edits the same attributes, and the name, description and color of the entity.

A line is the name, the type after a `:`, then any of `key`, `foreign`, `unique` and `optional`, as in `id: uuid key` or `email: text unique optional`. The type is one word, apart from what stands in brackets, as in `decimal(10, 2)`. A name with spaces or a type such as `double precision`, written in the file or in the inspector, stays as long as you leave it as it is while you edit the rest of the line.

With several entities selected, the inspector colors them all at once; where their colors differ, it says **Mixed**, and one undo takes the change back.

On the card, `PK` marks a part of the primary key, `FK` of a foreign key and `U` a unique attribute. A `?` behind the name marks an optional one. The attributes of the key come first.

## Cardinalities

Each end of a relationship says how many of the entity at that end belong to one of the other:

| Cardinality | In the editor | Sign at the end of the line |
| :-- | :-- | :-- |
| `one` | exactly one | two bars |
| `zero-or-one` | zero or one | a circle and a bar |
| `many` | one or many | a bar and a crow's foot |
| `zero-or-many` | zero or many | a circle and a crow's foot |

A customer who places any number of orders, each of one customer, is **exactly one** at the customer and **zero or many** at the order.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/er-cardinality-dark.png">
  <img src="../images/guide/er-cardinality-light.png" alt="The choice of the cardinalities of a new relationship from Category to Payment">
</picture>

Select a relationship to change its ends, cardinalities and label. An **Identifying** relationship, one whose key is a part of the key of the other entity, is drawn solid; any other is dashed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/er-relationship-dark.png">
  <img src="../images/guide/er-relationship-light.png" alt="The relationship between Order and OrderLine selected, with its cardinalities in the inspector">
</picture>

## Arrange and check

Entities without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**, which removes all positions and the [bends](../specs/er-diagram-format.md#relationship) of relationships, as for [class diagrams](class-diagrams.md#arrange); aligning and distributing are only in class diagrams. **Problems** lists what is wrong, such as an entity without a key; the rules are in [the format](../specs/er-diagram-format.md#validation). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export**, after **Save as** in the top bar, makes SVG and PNG pictures, a Mermaid `erDiagram`, PlantUML text, a Markdown page with a table of each entity, and JSON. Mermaid cannot say that an attribute is optional, and it leaves out positions, the bends of relationships and colors.

**PlantUML** text is a `.puml` file. It leaves out positions, the bends of relationships, spacing and colors, and writes what it cannot show, such as the description of the diagram or of an entity, as a comment (`'`). See [the format](../specs/er-diagram-format.md#plantuml), and [the command line](command-line.md#plantuml-in-gitlab) on showing it in GitLab.

With entities selected, the menu also offers **Selection only** for SVG and PNG. The picture then has the selected entities and the relationships between them. The notes and frames that a [copy](class-diagrams.md#copy-and-paste) would take are drawn too. Everything is where it is in the diagram, and the file is named with `-selection` added; the other files always have the whole diagram. **Copy picture** takes the selection too, where [copying a picture](class-diagrams.md#the-text-saving-and-exporting) is offered.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/er-export-dark.png">
  <img src="../images/guide/er-export-light.png" alt="The export menu of an entity-relationship diagram">
</picture>

The [command line](command-line.md) does the same:

```sh
cartouche lint shop.er.yaml
cartouche export shop.er.yaml --to svg --out shop.svg
```

## Write it by hand

```yaml
kind: er-diagram
version: 1
name: Orders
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
```

Every field is listed in [the format of entity-relationship diagrams](../specs/er-diagram-format.md).
