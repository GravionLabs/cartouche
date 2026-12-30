import {
  type ErDiagram,
  erDiagramKind,
  parseErDiagram,
  readErDiagramSql,
  serializeErDiagram,
  validateErDiagram,
} from '@gravionlabs/cartouche-er';
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';

const read = (...lines: string[]) => readErDiagramSql(lines.join('\n'), { name: 'shop' });

/** The attributes of the only or first entity. */
const attributes = (...lines: string[]) => read(...lines).model.entities[0]!.attributes;

const names = (model: ErDiagram) => model.entities.map(({ name }) => name);

/** The message, line and column of what reading throws. */
function problem(text: string) {
  try {
    readErDiagramSql(text);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    return [error.message, error.range?.line, error.range?.column];
  }
  return undefined;
}

describe('readErDiagramSql: columns', () => {
  it('reads each CREATE TABLE with its columns in order and the types as written', () => {
    const { model, notes } = read(
      'CREATE TABLE IF NOT EXISTS a (',
      '  price numeric(10, 2),',
      '  at timestamp   with time zone,',
      '  tags text[],',
      '  grid integer[3][3],',
      '  anything,',
      '  "Name" character /* c */ varying (20)',
      ');',
      'create temporary table b (x int);',
      'CREATE TEMP TABLE c (x int);',
      'CREATE UNLOGGED TABLE d (x int)',
    );

    expect(names(model)).toEqual(['a', 'b', 'c', 'd']);
    expect(model.name).toBe('shop');
    expect(model.entities[0]!.attributes.map(({ name, type }) => [name, type])).toEqual([
      ['price', 'numeric(10, 2)'],
      ['at', 'timestamp with time zone'],
      ['tags', 'text[]'],
      ['grid', 'integer[3][3]'],
      ['anything', ''],
      ['Name', 'character varying (20)'],
    ]);
    expect(notes).toEqual([]);
  });

  it('reads names in double quotes, backticks and brackets', () => {
    const { model } = read('CREATE TABLE "my ""t""" (`a b` int, [c d] int, "e" int);');

    expect(names(model)).toEqual(['my "t"']);
    expect(model.entities[0]!.attributes.map(({ name }) => name)).toEqual(['a b', 'c d', 'e']);
  });

  it.each([
    ['an operator with `#`', 'CREATE TABLE a (x int CHECK ((x # 1) > 0), y text);'],
    [
      'a string that ends in a backslash',
      String.raw`CREATE TABLE a (x text DEFAULT 'C:\', y text);`,
    ],
  ])('reads %s as PostgreSQL and SQLite do', (_, text) => {
    expect(attributes(text).map(({ name }) => name)).toEqual(['x', 'y']);
  });
});

describe('readErDiagramSql: keys', () => {
  it('reads keys at the column, and marks what may be without a value', () => {
    expect(
      attributes(
        'CREATE TABLE a (',
        '  id int CONSTRAINT pk PRIMARY KEY,',
        '  code text NOT NULL UNIQUE,',
        '  note text NULL,',
        '  other int REFERENCES a',
        ');',
      ),
    ).toEqual([
      { name: 'id', type: 'int', key: true },
      { name: 'code', type: 'text', unique: true },
      { name: 'note', type: 'text', optional: true },
      { name: 'other', type: 'int', foreign: true, optional: true },
    ]);
  });

  it('reads keys of the table, with and without a name, also of columns declared later', () => {
    const { model, notes } = read(
      'CREATE TABLE a (',
      '  CONSTRAINT pk PRIMARY KEY (X, "y"),',
      '  x int, y int, z int,',
      '  UNIQUE (z),',
      '  CONSTRAINT two UNIQUE (x, z),',
      '  FOREIGN KEY (z) REFERENCES a (x),',
      '  CONSTRAINT fk FOREIGN KEY (y) REFERENCES a',
      ');',
    );

    expect(model.entities[0]!.attributes).toEqual([
      { name: 'x', type: 'int', key: true },
      { name: 'y', type: 'int', key: true, foreign: true },
      { name: 'z', type: 'int', foreign: true, unique: true, optional: true },
    ]);
    expect(model.relationships).toHaveLength(2);
    expect(notes).toEqual(['Unique keys over several columns are left out.']);
  });
});

describe('readErDiagramSql: relationships', () => {
  const tables = (model: ErDiagram) => model.relationships.map(({ from, to }) => [from, to]);

  it('leads from the named table to the one with the key, also when it comes later', () => {
    const { model } = read(
      'CREATE TABLE lines (order_id int NOT NULL REFERENCES "Orders");',
      'CREATE TABLE "Orders" (id int PRIMARY KEY);',
    );

    expect(model.relationships).toEqual([
      {
        id: 'Orders-lines',
        from: 'Orders',
        to: 'lines',
        cardinality: { from: 'one', to: 'zero-or-many' },
      },
    ]);
  });

  it('takes a quoted name first as it is', () => {
    const { model } = read(
      'CREATE TABLE users (id int);',
      'CREATE TABLE "Users" (id int);',
      'CREATE TABLE a (u int REFERENCES "Users", v int REFERENCES USERS);',
    );

    expect(tables(model)).toEqual([
      ['Users', 'a'],
      ['users', 'a'],
    ]);
  });

  it('labels two keys between the same tables with their columns', () => {
    const { model } = read(
      'CREATE TABLE p (id int PRIMARY KEY);',
      'CREATE TABLE m (a int REFERENCES p, b int REFERENCES p);',
    );

    expect(model.relationships.map(({ label }) => label)).toEqual(['a', 'b']);
    expect(validateErDiagram(model).filter((f) => f.code === 'duplicate-relationship')).toEqual([]);
  });

  it('gives a key to a table that is not in the file a notice and no relationship', () => {
    const { model, notes } = read('CREATE TABLE a (b int REFERENCES gone);');

    expect(model.relationships).toEqual([]);
    expect(model.entities[0]!.attributes[0]!.foreign).toBe(true);
    expect(notes).toEqual([
      'Foreign keys to tables that are not in the file give no relationship.',
    ]);
  });
});

describe('readErDiagramSql: schemas', () => {
  it('leaves a schema out with a notice', () => {
    const { model, notes } = read('CREATE TABLE app.a (x int);');

    expect(names(model)).toEqual(['a']);
    expect(notes).toEqual(['Schemas before names are left out.']);
  });

  it('keeps the schemas of tables that would have one name, and follows them', () => {
    const { model, notes } = read(
      'CREATE TABLE one.a (id int);',
      'CREATE TABLE two.a (id int);',
      'CREATE TABLE two.b (x int REFERENCES a, y int REFERENCES one.a);',
    );

    expect(names(model)).toEqual(['one.a', 'two.a', 'b']);
    expect(model.relationships.map(({ from }) => from)).toEqual(['two.a', 'one.a']);
    expect(notes).toEqual(['Schemas before names are left out.']);
  });

  it.each(['auth', '"Public"'])('takes no table without a schema for one of %s', (schema) => {
    const { model, notes } = read(
      'CREATE TABLE users (id int PRIMARY KEY);',
      `CREATE TABLE p (u int REFERENCES ${schema}.users(id));`,
    );

    expect(model.relationships).toEqual([]);
    expect(notes).toEqual([
      'Foreign keys to tables that are not in the file give no relationship.',
    ]);
  });

  it.each(['public', 'MAIN'])('takes a table without a schema for one of %s', (schema) => {
    const { model } = read(
      'CREATE TABLE users (id int PRIMARY KEY);',
      `CREATE TABLE p (u int REFERENCES ${schema}.users);`,
    );

    expect(model.relationships.map(({ from, to }) => [from, to])).toEqual([['users', 'p']]);
  });

  it('reads a table that is created twice once', () => {
    const { model, notes } = read(
      'CREATE TABLE a (x int);',
      'CREATE TABLE IF NOT EXISTS A (y int);',
    );

    expect(names(model)).toEqual(['a']);
    expect(notes).toEqual(['A table that is created more than once is read once.']);
  });
});

describe('readErDiagramSql: what is left out', () => {
  it('names each kind of thing once, in fixed sentences', () => {
    const { model, notes } = read(
      "INSERT INTO a VALUES ('secret');",
      "INSERT INTO a VALUES ('secret 2');",
      'CREATE TABLE a (',
      '  id int GENERATED BY DEFAULT AS IDENTITY (START 5) PRIMARY KEY,',
      '  b text COLLATE "C" DEFAULT NULL CHECK (b <> \'\'),',
      "  c text DEFAULT CASE WHEN 1 THEN 'x' END NOT NULL,",
      '  d int AS (id * 2) STORED,',
      '  e int[] DEFAULT ARRAY[1, 2] STORAGE plain,',
      '  f int REFERENCES a ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,',
      '  CHECK (id > 0) NO INHERIT,',
      '  EXCLUDE USING gist (c WITH &&),',
      '  LIKE other INCLUDING ALL',
      ') WITHOUT ROWID, STRICT;',
      'CREATE TABLE b (x int) INHERITS (a);',
      'CREATE TABLE c AS SELECT 1;',
      'CREATE TABLE d (x, y) AS SELECT 1, 2;',
      'CREATE TABLE e PARTITION OF a FOR VALUES IN (1);',
      'CREATE TABLE f ();',
      'CREATE UNIQUE INDEX i ON a (b);',
      'CREATE OR REPLACE VIEW v AS SELECT 1;',
      'CREATE FUNCTION g() RETURNS int BEGIN ATOMIC SELECT 1; END;',
      'ALTER TABLE a ADD COLUMN z int;',
      'PRAGMA foreign_keys = ON;',
    );

    expect(names(model)).toEqual(['a', 'b']);
    expect(notes).toEqual([
      'Default values are left out.',
      'Check constraints are left out.',
      'Generated values, such as identities, are left out.',
      'Collations are left out.',
      'Storage options of tables, columns and keys are left out.',
      'Options of constraints, such as ON DELETE, are left out.',
      'Exclusion constraints are left out.',
      'Columns that a table inherits or copies with LIKE are missing.',
      'Tables made from a query, as a partition or of a type are left out.',
      'Tables without columns are left out.',
      'Statements on data, such as INSERT, are left out.',
      'Views are left out.',
      'Functions and procedures are left out.',
      'Other statements are left out.',
    ]);
    expect(JSON.stringify([model, notes])).not.toContain('secret');
  });

  it.each([
    'CREATE TEMP TABLE t ON COMMIT DROP AS SELECT 1;',
    'CREATE TABLE t WITH (fillfactor=70) AS SELECT 1;',
    'CREATE TABLE t USING heap TABLESPACE fast AS SELECT 1;',
  ])('skips a table from a query with options: %s', (text) => {
    const { model, notes } = read(text, 'CREATE TABLE a (x int);');

    expect(names(model)).toEqual(['a']);
    expect(notes).toEqual(['Tables made from a query, as a partition or of a type are left out.']);
  });

  it('skips a trigger of SQLite with its body as one statement', () => {
    const { model, notes } = read(
      'CREATE TRIGGER t AFTER INSERT ON a BEGIN',
      '  UPDATE a SET x = CASE WHEN x THEN 1 END;',
      '  CREATE TABLE not_one (x);',
      'END;',
      'CREATE TABLE a (x);',
    );

    expect(names(model)).toEqual(['a']);
    expect(notes).toEqual(['Triggers are left out.']);
  });

  it.each([
    ['a string', "INSERT INTO x VALUES ('a; CREATE TABLE no (x); ''b');"],
    ['an escape string', "SELECT E'\\'; CREATE TABLE no (x);';"],
    ['a dollar quote', "DO $do$ ' ; CREATE TABLE no (x); $do$;"],
    ['a line comment', "-- ' ; CREATE TABLE no (x);"],
    ['a nested comment', "/* /* */ ' ; CREATE TABLE no (x); */"],
    ['a comment that SQLite does not nest', '/* src/*.c */'],
    ['an array with a bracket in a string', "SELECT ARRAY['];'];"],
  ])('takes %s as a whole', (_, text) => {
    expect(names(read(text, 'CREATE TABLE a (x int);').model)).toEqual(['a']);
  });
});

describe('readErDiagramSql: errors', () => {
  it.each([
    ['', 'The file has no CREATE TABLE that can be read', 1, 1],
    ['CREATE TABLE a AS SELECT 1;', 'The file has no CREATE TABLE that can be read', 1, 1],
    ['CREATE TABLE a', 'A "(" is expected here', 1, 15],
    ['CREATE TABLE a\nCREATE TABLE b AS SELECT 1;', 'A "(" is expected here', 2, 1],
    ['CREATE TABLE a (\n  x int,\n);', 'A name is expected here', 3, 1],
    ['CREATE TABLE a (x int', 'A "," or a ")" is expected here', 1, 22],
    ['CREATE TABLE a (x int NOT);', 'This part of a column is not read', 1, 23],
    ['CREATE TABLE a (x int)\nCREATE TABLE b (y int);', 'A ";" is expected before this', 2, 1],
    ['CREATE TABLE a (x int,\r\n X text);', 'This column is in the table twice', 2, 2],
    ['CREATE TABLE a (x int, UNIQUE (y));', 'The table has no column of this name', 1, 32],
    ['CREATE TABLE a (x int PRIMARY KEY, PRIMARY KEY (x));', 'A table has one primary key', 1, 52],
    ["CREATE TABLE a (x int);\n  'open", 'The end of this string is missing', 2, 3],
    ['/* open', 'The end of this comment is missing', 1, 1],
    ['"open', 'The closing quote of this name is missing', 1, 1],
    ['$$ open', 'The end of this dollar quote is missing', 1, 1],
  ])('refuses %j', (text, message, line, column) => {
    expect(problem(text)).toEqual([message, line, column]);
  });
});

describe('the importer sql', () => {
  it('reads *.sql as a diagram of the kind that opens again without errors', async () => {
    const importer = erDiagramKind.importers!.find(({ id }) => id === 'sql')!;
    const content = '\ufeffCREATE TABLE a (id int PRIMARY KEY, p int REFERENCES a);';

    const { model } = await importer.import([{ name: 'Shop.v2.sql', content }]);

    expect(importer.filePatterns).toEqual(['*.sql']);
    expect(model.name).toBe('Shop.v2');
    expect(parseErDiagram(serializeErDiagram(model))).toEqual(model);
    expect(validateErDiagram(model).filter(({ severity }) => severity === 'error')).toEqual([]);
  });
});
