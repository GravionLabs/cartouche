import {
  erDiagramKind,
  parseErDiagram,
  readErDiagramDbml,
  serializeErDiagram,
  validateErDiagram,
} from '@gravionlabs/cartouche-er';
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';

const read = (...lines: string[]) => readErDiagramDbml(lines.join('\n'), { name: 'shop' });

/** The message, line and column of what reading throws. */
function problem(...lines: string[]) {
  try {
    read(...lines);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    return [error.message, error.range?.line, error.range?.column];
  }
  return undefined;
}

const TABLES = [
  'Table users as U {',
  '  id int [pk]',
  '  code text [not null]',
  '}',
  'Table posts {',
  '  id int [pk]',
  '  user_id int [not null]',
  '  editor_id int',
  '}',
];

/** The relationships of the two tables above with these lines, as short texts. */
const relationships = (...lines: string[]) =>
  read(...TABLES, ...lines).model.relationships.map(
    ({ from, to, label, identifying, cardinality }) =>
      `${from} ${cardinality.from} / ${to} ${cardinality.to}` +
      (label === undefined ? '' : ` "${label}"`) +
      (identifying ? ' identifying' : ''),
  );

/** The names of the foreign attributes, as `entity.attribute`. */
const foreign = (...lines: string[]) =>
  read(...TABLES, ...lines).model.entities.flatMap(({ name, attributes }) =>
    attributes.filter((a) => a.foreign).map((a) => `${name}.${a.name}`),
  );

describe('readErDiagramDbml: tables', () => {
  it('reads columns with their types and settings', () => {
    const { model, notes } = read(
      '// a comment',
      'TABLE "my table" {',
      '  id integer [PK]',
      '  "full name" "double precision" [primary key] /* c */',
      '  price decimal(10, 2) [not null, unique]',
      '  tags text[] [null]',
      '  grid int[3]',
      '  state public.status',
      '}',
    );

    expect(model.name).toBe('shop');
    expect(model.entities).toEqual([
      {
        id: 'my table',
        name: 'my table',
        attributes: [
          { name: 'id', type: 'integer', key: true },
          { name: 'full name', type: 'double precision', key: true },
          { name: 'price', type: 'decimal(10, 2)', unique: true },
          { name: 'tags', type: 'text[]', optional: true },
          { name: 'grid', type: 'int[3]', optional: true },
          { name: 'state', type: 'public.status', optional: true },
        ],
      },
    ]);
    expect(notes).toEqual([]);
  });

  it('takes a pk of an indexes block and leaves its other entries out', () => {
    const { model, notes } = read(
      'Table a {',
      '  x int',
      '  y int',
      '  z int [not null]',
      '  indexes {',
      "    (x, y) [pk, name: 'k']",
      '    z [unique]',
      '    (z [desc], `lower(x)`)',
      '    `x*2` [type: hash]',
      '  }',
      '}',
    );

    expect(model.entities[0]!.attributes.map(({ key, unique }) => [key, unique])).toEqual([
      [true, undefined],
      [true, undefined],
      [undefined, undefined],
    ]);
    expect(notes).toEqual(['Indexes other than a primary key are left out.']);
  });

  it('gives the diagram the name and note of the Project and entities their notes', () => {
    const { model } = read(
      'Project "Web shop" {',
      "  database_type: 'PostgreSQL'",
      "  Note: '''",
      '    Sells \\',
      '    things.',
      "      It\\'s small.",
      "  '''",
      '}',
      'Table a {',
      '  note text',
      "  Note { 'Of the table' }",
      '}',
      "Table b [note: 'In the header'] {",
      '  indexes int',
      '}',
    );

    expect([model.name, model.description]).toEqual(['Web shop', "Sells things.\n  It's small."]);
    expect(model.entities.map(({ description }) => description)).toEqual([
      'Of the table',
      'In the header',
    ]);
  });

  it('puts partials into tables; own columns win, then the later partial', () => {
    const { model } = read(
      'Table a {',
      '  ~first',
      '  own int',
      '  ~second',
      '  ~second',
      '}',
      'TablePartial first {',
      '  id int [pk]',
      '  own text',
      '  at date',
      '}',
      'TablePartial second {',
      '  at timestamp',
      '  owner int [ref: > b.id]',
      "  Note: 'From a partial'",
      '}',
      'Table b {',
      '  id int [pk]',
      '}',
    );

    expect(model.entities[0]!.attributes.map(({ name, type }) => `${name} ${type}`)).toEqual([
      'id int',
      'own int',
      'at timestamp',
      'owner int',
    ]);
    expect(model.entities[0]!.description).toBe('From a partial');
    expect(model.relationships.map(({ from, to }) => [from, to])).toEqual([['b', 'a']]);
  });

  it('names tables of one name with their schemas', () => {
    const { model, notes } = read(
      'Table a.users { id int [pk] }',
      'Table b.users { id int [pk, ref: > a.users.id] }',
      'Table c.other { id int }',
    );

    expect(model.entities.map(({ name }) => name)).toEqual(['a.users', 'b.users', 'other']);
    expect(model.relationships.map(({ from, to }) => [from, to])).toEqual([['a.users', 'b.users']]);
    expect(notes).toEqual(['Schemas before names are left out.']);
  });

  it('names a schema that is written as left out, also the default one', () => {
    expect(read('Table public.a { id int }').notes).toEqual(['Schemas before names are left out.']);
  });
});

describe('readErDiagramDbml: references', () => {
  const MANY = 'users zero-or-one / posts zero-or-many';
  const ONE = 'users one / posts zero-or-many';

  it.each([
    ['long', ['Ref {', '  posts.user_id > users.id', '}'], ONE],
    ['short, the other way round', ['Ref: users.id < posts.user_id'], ONE],
    ['with an alias', ['Ref: posts.user_id > U.id'], ONE],
    ['inline >', ['Table c { u int [not null, ref: > users.id] }'], 'users one / c zero-or-many'],
    ['inline <', ['Table c { u int [pk, ref: < posts.user_id] }'], 'c one / posts zero-or-many'],
    ['with an optional column', ['Ref: posts.editor_id > users.id'], MANY],
    ['with ? at the named side', ['Ref: posts.user_id >? users.id'], MANY],
    ['with ? at the named side of <', ['Ref: users.id ?< posts.user_id'], MANY],
    ['with ? at the other side', ['Ref: posts.user_id ?> users.id'], ONE],
    ['with - ', ['Ref: users.id - posts.user_id'], 'users one / posts zero-or-one'],
    ['with - and ?', ['Ref: users.id ?- posts.user_id'], 'users zero-or-one / posts zero-or-one'],
    [
      'inline -',
      ['Table c { u int [not null, ref: -? users.id] }'],
      'users zero-or-one / c zero-or-one',
    ],
    ['with <>', ['Ref: posts.id <> users.id'], 'posts zero-or-many / users zero-or-many'],
    ['with a name', ['Ref writes: posts.user_id > users.id [delete: cascade]'], `${ONE} "writes"`],
  ])('reads a reference %s', (_, lines, expected) => {
    expect(relationships(...lines)).toEqual([expected]);
  });

  it('marks the column of the many side, of - the second one, of <> none', () => {
    expect(foreign('Ref: users.id < posts.user_id')).toEqual(['posts.user_id']);
    expect(foreign('Ref: posts.user_id > users.id')).toEqual(['posts.user_id']);
    expect(foreign('Ref: posts.user_id - users.id')).toEqual(['users.id']);
    expect(foreign('Table c { u int [ref: - users.id] }')).toEqual(['c.u']);
    expect(foreign('Ref: posts.id <> users.id')).toEqual([]);
  });

  it('reads several columns and marks a key of the primary key as identifying', () => {
    const { model } = read(
      'Table a {',
      '  x int',
      '  y int',
      '  indexes { (x, y) [pk] }',
      '}',
      'Table b {',
      '  x int [pk]',
      '  y int [pk]',
      '}',
      'Ref: b.(x, y) > a.(x, y)',
    );

    expect(model.relationships).toEqual([
      {
        id: 'a-b',
        from: 'a',
        to: 'b',
        identifying: true,
        cardinality: { from: 'one', to: 'zero-or-many' },
      },
    ]);
    expect(model.entities[1]!.attributes.map((a) => a.foreign)).toEqual([true, true]);
  });

  it('labels two references without a name between the same tables with their columns', () => {
    expect(
      relationships('Ref: posts.user_id > users.id', 'Ref: posts.editor_id > users.id'),
    ).toEqual([`${ONE} "user_id"`, `${MANY} "editor_id"`]);
  });

  it('keeps two references of one column to two columns', () => {
    expect(
      relationships('Ref: posts.user_id > users.id', 'Ref: posts.user_id > users.code'),
    ).toHaveLength(2);
  });
});

describe('readErDiagramDbml: what is left out', () => {
  it('names each kind of thing once, with no text of the file', () => {
    const { model, notes } = read(
      '---',
      'diagram_type: secret',
      '---',
      "use * from './secret'",
      "reuse { table secret } from './secret'",
      "Enum secret { secret [note: '}'] }",
      'enum s.other { "}" }',
      "TableGroup secret [note: 'x'] { a }",
      "Note secret { '''",
      "  } secret'''",
      '}',
      'records a(id) {',
      "  '}'",
      '}',
      'Dep: a -> secret',
      'Later secret { nested { "}" } // }',
      '}',
      'Table s.a [headercolor: #fff, owner: "secret"] {',
      '  id int [increment, default: -1.5, note: \'secret\', check: `secret > 0`, x: "y"]',
      "  checks { `secret` [name: 'n'] }",
      '  records { 1 }',
      '  later { secret }',
      '}',
      'Ref: s.a.id > s.a.id [update: set null, color: #fff]',
    );

    expect(model.entities.map(({ name }) => name)).toEqual(['a']);
    expect(notes).toEqual([
      'Schemas before names are left out.',
      'Enumerations are left out.',
      'Table groups are left out.',
      'Sticky notes are left out.',
      'Records are left out.',
      'Colors are left out.',
      'Checks are left out.',
      'Default values are left out.',
      'Automatic increments are left out.',
      'Notes of columns are left out.',
      'Settings of references, such as delete and update, are left out.',
      'Other settings are left out.',
      'Imports of other files (use, reuse) are left out; nothing is loaded.',
      'Blocks that are not known are left out.',
    ]);
    expect(JSON.stringify(model)).not.toContain('secret');
  });
});

describe('readErDiagramDbml: errors', () => {
  const A = 'Table a { id int }';

  it.each([
    ['an empty text', [''], 'The file has no Table that can be read', 1, 1],
    ['an unknown table', [A, 'Ref: a.id > b.id'], 'There is no table of this name', 2, 13],
    ['an unknown column', [A, 'Ref: a.id > a.x'], 'The table has no column of this name', 2, 15],
    [
      'an unknown column of a key',
      ['Table a {', '  indexes { x [pk] }', '}'],
      'The table has no column of this name',
      2,
      13,
    ],
    ['an unknown partial', ['Table a { ~p }'], 'There is no TablePartial of this name', 1, 12],
    ['a table twice', [A, A], 'This table is declared twice', 2, 7],
    [
      'a column twice',
      ['Table a {', '  id int', '  id int', '}'],
      'The table has a column of this name already',
      3,
      3,
    ],
    [
      'a type with spaces',
      ['Table a {', '  id big int', '}'],
      'The end of the line is expected here',
      2,
      10,
    ],
    [
      'a column without a type',
      ['Table a {', '  id', '}'],
      'The type of the column is expected here',
      3,
      1,
    ],
    ['an open table', ['Table a {', '  id int'], 'A name is expected here', 2, 9],
    ['an open string', ["Table a { Note: 'x", '}'], 'The end of this string is missing', 1, 17],
    ['an open comment', [A, '/* x'], 'The end of this comment is missing', 2, 1],
    [
      'sides of different lengths',
      [A, 'Ref: a.(id, id) > a.id'],
      'Both sides need the same number of columns',
      2,
      21,
    ],
    ['no operator', [A, 'Ref: a.id = a.id'], 'One of <, >, - and <> is expected here', 2, 11],
    ['a stray sign', [A, '}'], 'A block such as Table or Ref is expected here', 2, 1],
  ])('refuses %s', (_, lines, message, line, column) => {
    expect(problem(...lines)).toEqual([message, line, column]);
  });

  it('refuses partials that give the tables too many columns', () => {
    const columns = Array.from({ length: 1000 }, (_, i) => `c${i} int`);
    const tables = Array.from({ length: 101 }, (_, i) => `Table t${i} { ~p }`);

    expect(problem('TablePartial p {', ...columns, '}', ...tables)?.[0]).toBe(
      'The partials give the tables too many columns',
    );
  });
});

describe('the dbml importer of the kind', () => {
  it('reads a *.dbml file into a diagram that can be saved and has no errors', async () => {
    const importer = erDiagramKind.importers!.find(({ id }) => id === 'dbml')!;
    const { model } = await importer.import([
      { name: 'store.dbml', content: [...TABLES, 'Ref: posts.user_id > users.id'].join('\r\n') },
    ]);

    expect(importer.filePatterns).toEqual(['*.dbml']);
    expect(model.name).toBe('store');
    expect(validateErDiagram(model).filter((f) => f.severity === 'error')).toEqual([]);
    expect(parseErDiagram(serializeErDiagram(model))).toEqual(model);
  });
});
