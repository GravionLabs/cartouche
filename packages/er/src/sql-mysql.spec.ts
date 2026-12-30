import { readErDiagramSql, validateErDiagram } from '@gravionlabs/cartouche-er';
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import dump from './testing/shop-mysql.sql?raw';

/** A schema that is told as one of MySQL by the `/*!` comment before it. */
const read = (...lines: string[]) =>
  readErDiagramSql(['SELECT `x`; /*!40101 SET NAMES utf8 */;', ...lines].join('\n'), {
    name: 'shop',
  });

const attributes = (...lines: string[]) => read(...lines).model.entities[0]!.attributes;

const names = (...lines: string[]) => read(...lines).model.entities.map(({ name }) => name);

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

const INDEXES = 'Indexes are left out.';
const STORAGE = 'Storage options of tables, columns and keys are left out.';
const DATA = 'Statements on data, such as INSERT, are left out.';

describe('readErDiagramSql of MySQL: indexes', () => {
  it.each([
    'KEY (a)',
    'KEY `i` (`a`, b(10)) USING BTREE',
    'INDEX i USING HASH (a) COMMENT "x" INVISIBLE',
    'FULLTEXT (a)',
    'FULLTEXT KEY `i` (a) /*!50100 WITH PARSER `ngram` */',
    'SPATIAL INDEX i (a)',
  ])('leaves %s out with a notice', (line) => {
    const { model, notes } = read(`CREATE TABLE t (a int, ${line});`);

    expect(model.entities[0]!.attributes.map(({ name }) => name)).toEqual(['a']);
    expect(notes).toEqual([DATA, INDEXES]);
  });

  it('takes a quoted key or index for a column', () => {
    expect(attributes('CREATE TABLE t (`key` int, `INDEX` int);').map(({ name }) => name)).toEqual([
      'key',
      'INDEX',
    ]);
  });

  it.each([
    'UNIQUE KEY `u` (`a`)',
    'UNIQUE INDEX (a)',
    'UNIQUE u (a)',
    'UNIQUE KEY u USING BTREE (a) KEY_BLOCK_SIZE=8 COMMENT "x" VISIBLE',
    'CONSTRAINT c UNIQUE KEY u (a) USING BTREE',
  ])('makes the attribute unique for %s', (line) => {
    expect(attributes(`CREATE TABLE t (a int, ${line});`)[0]!.unique).toBe(true);
  });

  it('counts a unique key over several columns, and none over an expression', () => {
    const several = read('CREATE TABLE t (a int, b int, UNIQUE KEY u (a, b));');
    const expression = read('CREATE TABLE t (a int, UNIQUE KEY u (a, (lower(`a`))));');

    expect(several.notes).toContain('Unique keys over several columns are left out.');
    expect(expression.model.entities[0]!.attributes[0]!.unique).toBeUndefined();
    expect(expression.notes).toContain(INDEXES);
  });

  it('reads the keys that ALTER TABLE adds', () => {
    const { model } = read(
      'CREATE TABLE t (a int, b int);',
      'ALTER TABLE t ADD KEY k (a), ADD UNIQUE KEY u (b), ADD PRIMARY KEY USING BTREE (a),',
      '  ADD FOREIGN KEY f (b) REFERENCES t (a);',
    );

    expect(model.entities[0]!.attributes).toEqual([
      { name: 'a', type: 'int', key: true },
      { name: 'b', type: 'int', foreign: true, unique: true, optional: true },
    ]);
  });
});

describe('readErDiagramSql of MySQL: columns and tables', () => {
  it.each([
    ['AUTO_INCREMENT', 'Generated values, such as identities, are left out.'],
    ["DEFAULT '1' ON UPDATE CURRENT_TIMESTAMP(6)", 'Default values are left out.'],
    ['ON UPDATE now()', 'Default values are left out.'],
    ['CHARACTER SET utf8mb4', STORAGE],
    ['CHARSET latin1', STORAGE],
    ["DEFAULT '' COMMENT 'it\\'s'", 'Comments on columns are left out.'],
    ['VISIBLE', STORAGE],
    ['INVISIBLE', STORAGE],
  ])('leaves %s of a column out', (part, note) => {
    const { model, notes } = read(`CREATE TABLE t (a int ${part} NOT NULL);`);

    expect(model.entities[0]!.attributes).toEqual([{ name: 'a', type: 'int' }]);
    expect(notes).toContain(note);
  });

  it('takes KEY behind UNIQUE at a column', () => {
    expect(attributes('CREATE TABLE t (a int UNIQUE KEY);')[0]!.unique).toBe(true);
  });

  it('keeps unsigned, zerofill and the values of enum and set in the type', () => {
    const types = attributes(
      "CREATE TABLE t (a int(8) unsigned zerofill, b enum('x','it\\'s', \"y\"), c set('a','b'));",
    ).map(({ type }) => type);

    expect(types).toEqual([
      'int(8) unsigned zerofill',
      "enum('x','it\\'s', \"y\")",
      "set('a','b')",
    ]);
  });

  it.each([
    ["COMMENT='it\\'s \"a\" ''b''\\n\\%'", "it's \"a\" 'b'\n\\%"],
    ['COMMENT "say ""x"" \'\'"', 'say "x" \'\''],
    ["COMMENT=''", undefined],
  ])('takes the %s of a table for its description', (option, description) => {
    const { model, notes } = read(`CREATE TABLE t (a int) ENGINE=InnoDB ${option};`);

    expect(model.entities[0]!.description).toBe(description);
    expect(notes).toContain(STORAGE);
  });

  it('refuses a COMMENT of a table without a string', () => {
    expect(problem('CREATE TABLE `t` (a int) ENGINE=x COMMENT=5;')).toEqual([
      'A string is expected here',
      1,
      43,
    ]);
  });
});

describe('readErDiagramSql of MySQL: comments, strings and DELIMITER', () => {
  it.each([
    ['a # comment', "# '; CREATE TABLE no (x int);"],
    ['a -- comment', "-- '; CREATE TABLE no (x int);"],
    ['an empty -- comment', '--'],
    ['a /*! block', "/*!50100 CREATE TABLE no (x text DEFAULT '*/') */;"],
    ['a /*! block with comments', "/*!50003 # it's */\n -- it's */\n /* it's */ SELECT 1 */;"],
    ['a comment that is not nested', '/* src/*.c */'],
    ["a \\' in a string", "INSERT INTO x VALUES ('a\\'; CREATE TABLE no (x int);');"],
    ["a \\' in a string in double quotes", 'SELECT "a\\"; CREATE TABLE no (x int);";'],
    ['dollar signs', 'SELECT $$;'],
  ])('takes %s as a whole', (_, text) => {
    expect(names(text, 'CREATE TABLE a (x int);')).toEqual(['a']);
  });

  it('takes -- without a space for no comment', () => {
    expect(attributes('CREATE TABLE a (x int DEFAULT 1--1, y int);')).toHaveLength(2);
  });

  it.each(['$$', '//', ';;', '|'])(
    'ends statements at %s until DELIMITER changes it back',
    (mark) => {
      const found = names(
        `DELIMITER ${mark}`,
        `CREATE PROCEDURE p() BEGIN CASE x WHEN 1 THEN SELECT 1; END CASE; CREATE TABLE no (x int); END${mark}`,
        `CREATE TABLE a (x int)${mark}`,
        'delimiter ;',
        'CREATE TABLE b (x int);',
        'CREATE TABLE c (x int);',
      );

      expect(found).toEqual(['a', 'b', 'c']);
    },
  );

  it('keeps a delimiter in a string', () => {
    expect(attributes('DELIMITER $$', "CREATE TABLE a (x int COMMENT '$$', y int)$$")).toHaveLength(
      2,
    );
  });

  it('refuses a /*! comment that does not end', () => {
    expect(problem('CREATE TABLE `a` (x int) ENGINE=x;\n  /*!40101 SET')).toEqual([
      'The end of this comment is missing',
      2,
      3,
    ]);
  });
});

describe('readErDiagramSql of MySQL: a dump of mysqldump', () => {
  const { model, notes } = readErDiagramSql(dump, { name: 'shop' });

  it('gives the expected diagram', () => {
    expect(model).toMatchSnapshot();
    expect(validateErDiagram(model).filter(({ severity }) => severity === 'error')).toEqual([]);
  });

  it('names what is left out, and lets no row get out', () => {
    expect(notes).toMatchInlineSnapshot(`
      [
        "Default values are left out.",
        "Check constraints are left out.",
        "Generated values, such as identities, are left out.",
        "Collations are left out.",
        "Storage options of tables, columns and keys are left out.",
        "Options of constraints, such as ON DELETE, are left out.",
        "Statements on data, such as INSERT, are left out.",
        "Indexes are left out.",
        "Comments on columns are left out.",
        "Other statements are left out.",
      ]
    `);
    expect(JSON.stringify([model, notes])).not.toMatch(/secret-row|leaked|not_one/);
  });
});
