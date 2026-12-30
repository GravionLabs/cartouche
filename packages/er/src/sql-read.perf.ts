// The reader of SQL: its time grows linearly with the text, also with a long `INSERT`.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { readErDiagramSql } from './sql-read';

/** How many times the small text the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

/** `count` tables with a foreign key to an earlier one, and an `INSERT` of 10 rows for each. */
function sql(count: number): string {
  const tables = Array.from({ length: count }, (_, i) =>
    [
      `CREATE TABLE app.t${i} (`,
      '  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,',
      `  parent_id bigint NOT NULL REFERENCES t${Math.floor(i / 2)} ON DELETE CASCADE,`,
      "  code text NOT NULL UNIQUE DEFAULT 'none', -- a comment",
      '  price numeric(10, 2) CHECK (price > 0),',
      '  at timestamp with time zone DEFAULT now(),',
      '  note text,',
      '  UNIQUE (parent_id, code)',
      ');',
    ].join('\n'),
  );
  const rows = Array.from({ length: count * 10 }, (_, i) => `(${i}, 'a; row ''${i}''')`);
  return `${tables.join('\n')}\nINSERT INTO t0 VALUES\n${rows.join(',\n')};\n`;
}

/** One table and an `INSERT` of `rows` rows. */
function insert(rows: number): string {
  const values = Array.from({ length: rows }, (_, i) => `(${i}, 'a; row ''${i}''')`);
  return `CREATE TABLE t (id int);\nINSERT INTO t VALUES\n${values.join(',\n')};\n`;
}

/** A table of MySQL and one long `INSERT` of `rows` rows, as `mysqldump` writes it. */
function mysqlInsert(rows: number): string {
  const values = Array.from({ length: rows }, (_, i) => `(${i},'a; row \\'${i}\\'')`);
  return `CREATE TABLE \`t\` (\`id\` int) ENGINE=InnoDB;\nINSERT INTO \`t\` VALUES ${values.join(',')};\n`;
}

/** One table and a `COPY` of `rows` rows. */
function copy(rows: number): string {
  const values = Array.from({ length: rows }, (_, i) => `${i}\ta; row '${i}\t\\N`);
  return `CREATE TABLE t (id int);\nCOPY t FROM stdin;\n${values.join('\n')}\n\\.\n`;
}

/** `count` tables whose keys are added later, as a dump has them. */
function altered(count: number): string {
  return Array.from({ length: count }, (_, i) =>
    [
      `CREATE TABLE public.t${i} (id bigint NOT NULL, parent_id bigint NOT NULL);`,
      `ALTER TABLE ONLY public.t${i} ADD CONSTRAINT t${i}_pkey PRIMARY KEY (id);`,
      `ALTER TABLE ONLY public.t${i} ADD CONSTRAINT t${i}_fk FOREIGN KEY (parent_id)`,
      `  REFERENCES public.t${Math.floor(i / 2)}(id);`,
      `CREATE UNIQUE INDEX t${i}_i ON public.t${i} USING btree (parent_id);`,
    ].join('\n'),
  ).join('\n');
}

describe('reading SQL', () => {
  const time = (text: string): number => measure(() => readErDiagramSql(text));

  it.each([
    ['1600 entities', sql, 200, 180],
    ['an INSERT of 80000 rows', insert, 10_000, 220],
    ['a mysqldump INSERT of 80000 rows', mysqlInsert, 10_000, 220],
    ['a COPY of 80000 rows', copy, 10_000, 220],
    ['1600 tables with keys added later', altered, 200, 180],
  ])('grows linearly and is within its budget with %s', (name, text, size, budget) => {
    const small = time(text(size));
    const large = time(text(size * FACTOR));
    expectWithinBudget(`er-diagram, ${name}: read SQL`, large, budget);
    expect(large / small).toBeLessThan(MOST);
  });
});
