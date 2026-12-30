// The statements that change a table after its `CREATE TABLE`, as a dump of `pg_dump` has them:
// `ALTER TABLE`, `CREATE UNIQUE INDEX` and `COMMENT ON`. They work on the drafts of the tables.

import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { type Draft, type Note, resolver } from './sql-draft';
import { comparedAs, type Name, type Statement, type TableName } from './sql-statement';
import type { TableParts } from './sql-table';

/** What the statements share while they are read. */
interface Changes {
  readonly find: (name: TableName) => Draft | undefined;
  readonly parts: TableParts;
  readonly found: Set<Note>;
  /** What looks up columns, run in this order when all columns are added. */
  readonly later: (() => void)[];
}

/** Whether the statement changes a table, so that it has to wait until all tables are known. */
export function isChange(statement: Statement): boolean {
  const first = statement.keyword();
  if (first === 'ALTER') return statement.keyword(1) === 'TABLE';
  if (first === 'COMMENT') return statement.keyword(1) === 'ON';
  return (
    first === 'CREATE' && statement.keyword(1) === 'UNIQUE' && statement.keyword(2) === 'INDEX'
  );
}

/**
 * Applies the statements for which `isChange` holds to `drafts`, in their order. What a table is
 * not among `drafts` for is left out with a notice.
 *
 * @throws DiagramFormatError when a statement cannot be followed
 */
export function applyChanges(
  statements: readonly Statement[],
  drafts: readonly Draft[],
  parts: TableParts,
  found: Set<Note>,
): void {
  const resolve = resolver(drafts);
  const changes: Changes = {
    find: (name) => resolve(name, undefined),
    parts,
    found,
    later: [],
  };
  for (const statement of statements) {
    if (statement.take('ALTER', 'TABLE')) alterTable(statement, changes);
    else if (statement.take('COMMENT', 'ON')) comment(statement, changes);
    else if (statement.take('CREATE', 'UNIQUE', 'INDEX')) uniqueIndex(statement, changes);
  }
  for (const change of changes.later) change();
}

function alterTable(statement: Statement, changes: Changes): void {
  // Moves tables of a tablespace and names none of them.
  if (statement.take('ALL', 'IN')) {
    changes.found.add('changes');
    return;
  }
  statement.take('IF', 'EXISTS');
  statement.take('ONLY');
  const table = statement.tableName();
  statement.takeSign('*');
  const draft = changes.find(table);
  if (!draft) {
    changes.found.add('absent');
    return;
  }
  do {
    if (statement.take('ADD')) add(statement, draft, changes);
    else if (statement.take('ALTER')) alterColumn(statement, draft, changes);
    else {
      // Such as `OWNER TO`, which leaves the columns and keys as they are, is not among these.
      if (['DROP', 'RENAME', 'INHERIT', 'CHANGE'].includes(statement.keyword() ?? ''))
        draft.incomplete = true;
      leaveOut(statement, changes, 'changes');
    }
  } while (statement.takeSign(','));
  if (!statement.done()) statement.fail('A "," or a ";" is expected here');
}

/** Skips to the `,` before the next change; the one of `ARRAY[1, 2]` belongs to this one. */
function skipChange(statement: Statement): void {
  let brackets = 0;
  while (!statement.done() && (brackets > 0 || !statement.is(','))) {
    // Without the `;` the next table would be taken for a part of this change.
    if (statement.keyword() === 'CREATE') statement.fail('A ";" is expected before this');
    if (statement.is('[')) brackets++;
    else if (statement.is(']')) brackets--;
    statement.skip();
  }
}

function leaveOut(statement: Statement, changes: Changes, note: Note): void {
  skipChange(statement);
  changes.found.add(note);
}

/** The kinds of constraints of a table that are read or named in a notice. */
const CONSTRAINTS = new Set(['PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'EXCLUDE']);

function add(statement: Statement, draft: Draft, changes: Changes): void {
  const column = statement.take('COLUMN');
  const first = statement.keyword() ?? '';
  if (!column && changes.parts.atIndex(statement)) {
    changes.parts.element(statement, draft, changes.later);
    return;
  }
  if (!column && (first === 'CONSTRAINT' || CONSTRAINTS.has(first))) {
    // Where the kind of the constraint stands: after `CONSTRAINT` comes a name, or none.
    let kind = 0;
    if (first === 'CONSTRAINT') kind = CONSTRAINTS.has(statement.keyword(1) ?? '') ? 1 : 2;
    // A key `USING INDEX` takes its columns from an index.
    const byIndex = [1, 2].some(
      (ahead) =>
        statement.keyword(kind + ahead) === 'USING' &&
        statement.keyword(kind + ahead + 1) === 'INDEX' &&
        statement.keyword(kind + ahead + 2) !== 'TABLESPACE',
    );
    if (!CONSTRAINTS.has(statement.keyword(kind) ?? '') || byIndex) {
      draft.incomplete = true;
      leaveOut(statement, changes, 'changes');
    } else changes.parts.element(statement, draft, changes.later);
    return;
  }
  const ifNotExists = statement.take('IF', 'NOT', 'EXISTS');
  const word = statement.peek();
  const name = word && { value: word.value, quoted: word.kind === 'quoted' };
  // The same names that `column` refuses as said twice.
  if (name && (draft.written.has(name.value) || draft.compared.has(comparedAs(name)))) {
    // Such a column may be gone by a change that was left out.
    if (ifNotExists) skipChange(statement);
    else if (draft.incomplete) leaveOut(statement, changes, 'changes');
    if (ifNotExists || draft.incomplete) return;
  }
  changes.parts.column(statement, draft);
}

function alterColumn(statement: Statement, draft: Draft, changes: Changes): void {
  statement.take('COLUMN');
  const word = statement.peek();
  const name = statement.name();
  const notNull = statement.take('SET', 'NOT', 'NULL');
  if (notNull || statement.take('DROP', 'NOT', 'NULL')) {
    changes.later.push(() => {
      const column = draft.byName.find(name);
      if (!column && draft.incomplete) changes.found.add('changes');
      else if (!column) {
        throw new DiagramFormatError('The table has no column of this name', [], {
          line: word!.line,
          column: word!.column,
          endLine: word!.line,
          endColumn: word!.column + word!.raw.length,
        });
      } else column.notNull = notNull;
    });
  } else if (statement.take('SET', 'DEFAULT') || statement.take('DROP', 'DEFAULT')) {
    leaveOut(statement, changes, 'defaults');
  } else if (statement.take('ADD', 'GENERATED')) {
    leaveOut(statement, changes, 'generated');
  } else if (
    statement.take('SET', 'STATISTICS') ||
    statement.take('SET', 'STORAGE') ||
    statement.take('SET', 'COMPRESSION')
  ) {
    leaveOut(statement, changes, 'storage');
  } else leaveOut(statement, changes, 'changes');
}

/** `CREATE UNIQUE INDEX` on one plain column of all rows makes the column unique. */
function uniqueIndex(statement: Statement, changes: Changes): void {
  const column = indexedColumn(statement);
  const draft = column && changes.find(column.table);
  if (!draft) {
    changes.found.add('indexes');
    return;
  }
  changes.later.push(() => {
    const found = draft.byName.find(column.name);
    if (found) found.unique = true;
    else changes.found.add('indexes');
  });
}

/** The table and the column of an index on one plain column and without `WHERE`. */
function indexedColumn(statement: Statement): { table: TableName; name: Name } | undefined {
  // The name of the index may be missing, and it says nothing.
  while (!statement.done() && !statement.take('ON')) statement.skip();
  if (statement.done()) return undefined;
  statement.take('ONLY');
  const table = statement.tableName();
  if (statement.take('USING')) statement.name();
  if (!statement.takeSign('(')) return undefined;
  const kind = statement.peek()?.kind;
  if (kind !== 'name' && kind !== 'quoted') return undefined;
  const name = statement.name();
  // A call, such as `lower(email)`, is no column.
  if (statement.is('(') || statement.is('.')) return undefined;
  skipColumnOptions(statement);
  // What else follows, such as an operator, makes an expression of the column.
  if (!statement.takeSign(')')) return undefined;
  while (!statement.done()) {
    if (statement.keyword() === 'WHERE') return undefined;
    statement.skip();
  }
  return { table, name };
}

/** What is no class of operators: the words of the order, and the tests written after a value. */
const NO_OPERATOR_CLASS = new Set(['ASC', 'DESC', 'NULLS', 'ISNULL', 'NOTNULL']);

/** What may follow a column of an index: collation, class of operators with options, and order. */
function skipColumnOptions(statement: Statement): void {
  const isName = () => ['name', 'quoted'].includes(statement.peek()?.kind ?? '');
  if (statement.take('COLLATE')) {
    if (statement.peek()?.kind === 'string') statement.next();
    else if (isName()) statement.tableName();
  }
  if (isName() && !NO_OPERATOR_CLASS.has(statement.keyword() ?? '')) {
    statement.tableName();
    if (statement.is('(')) statement.skip();
  }
  if (!statement.take('ASC')) statement.take('DESC');
  if (!statement.take('NULLS', 'FIRST')) statement.take('NULLS', 'LAST');
}

function comment(statement: Statement, changes: Changes): void {
  if (statement.take('COLUMN')) {
    changes.found.add('columnComments');
    return;
  }
  if (!statement.take('TABLE')) {
    changes.found.add('statements');
    return;
  }
  const table = statement.tableName();
  if (!statement.take('IS')) statement.fail('IS is expected here');
  const text = commentText(statement);
  if (!statement.done()) statement.fail('A ";" is expected before this');
  const draft = changes.find(table);
  if (!draft) changes.found.add('absent');
  // An empty comment, as `NULL`, takes the comment away.
  else draft.description = text || undefined;
}

const ESCAPES: Readonly<Record<string, string>> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

/** The text of a string in quotes, after `E` or between dollar quotes, or of `NULL`. */
function commentText(statement: Statement): string {
  if (statement.take('NULL')) return '';
  const escaped = statement.keyword() === 'E' && statement.peek(1)?.kind === 'string';
  if (escaped) statement.next();
  const word = statement.peek();
  if (word?.kind !== 'string') statement.fail('A string is expected here');
  const { raw } = statement.next();
  if (raw.startsWith('$')) {
    const tag = raw.indexOf('$', 1) + 1;
    return raw.slice(tag, -tag);
  }
  const text = raw.slice(1, -1);
  if (!escaped) return text.replaceAll("''", "'");
  return text.replace(/\\([\s\S])|''/g, (_, sign?: string) =>
    sign === undefined ? "'" : (ESCAPES[sign] ?? sign),
  );
}
