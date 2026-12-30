// The columns and constraints of a table, as `CREATE TABLE` and `ALTER TABLE … ADD` write them.

import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import type { Column, Draft, Note } from './sql-draft';
import {
  atElementEnd,
  comparedAs,
  type Name,
  type Statement,
  type TableName,
} from './sql-statement';
import type { SqlWord } from './sql-source';

/** The words that end the type of a column. */
const AFTER_TYPE = new Set([
  'CONSTRAINT',
  'NOT',
  'NULL',
  'DEFAULT',
  'PRIMARY',
  'UNIQUE',
  'REFERENCES',
  'CHECK',
  'COLLATE',
  'GENERATED',
  'AS',
  'DEFERRABLE',
  'STORAGE',
  'COMPRESSION',
]);

export class TableParts {
  constructor(private readonly found: Set<Note>) {}

  element(statement: Statement, draft: Draft, constraints: (() => void)[]): void {
    let named = false;
    if (statement.take('CONSTRAINT')) {
      named = true;
      // SQLite takes a constraint without a name.
      if (!['PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK'].includes(statement.keyword() ?? '')) {
        statement.name();
      }
    }
    const first = statement.keyword();
    if (statement.take('PRIMARY', 'KEY')) {
      const columns = this.keyColumns(statement);
      constraints.push(columns.resolve(draft, (found) => this.primaryKey(statement, draft, found)));
    } else if (first === 'UNIQUE') {
      statement.next();
      if (statement.take('NULLS')) {
        statement.take('NOT');
        statement.next();
      }
      const columns = this.keyColumns(statement);
      constraints.push(
        columns.resolve(draft, (found) => {
          if (found.length === 1) found[0]!.unique = true;
          else {
            draft.uniqueKeys.push(found.map((column) => column.name));
            this.found.add('uniqueKeys');
          }
        }),
      );
    } else if (statement.take('FOREIGN', 'KEY')) {
      const columns = this.keyColumns(statement);
      if (!statement.take('REFERENCES')) statement.fail('REFERENCES is expected here');
      const to = this.references(statement);
      constraints.push(columns.resolve(draft, (found) => this.foreignKey(draft, found, to)));
    } else if (statement.take('CHECK')) {
      statement.group();
      statement.take('NO', 'INHERIT');
      this.found.add('checks');
    } else if (first === 'EXCLUDE' && (statement.is('(', 1) || statement.keyword(1) === 'USING')) {
      this.found.add('exclusions');
      while (!atElementEnd(statement)) statement.skip();
      return;
    } else if (first === 'LIKE') {
      this.found.add('copied');
      draft.incomplete = true;
      while (!atElementEnd(statement)) statement.skip();
      return;
    } else if (named) {
      statement.fail('This constraint is not read');
    } else {
      this.column(statement, draft);
      return;
    }
    this.constraintOptions(statement);
  }

  /** What may follow a constraint of a table. */
  private constraintOptions(statement: Statement): void {
    while (!atElementEnd(statement)) {
      if (this.option(statement)) continue;
      if (statement.take('INCLUDE') || statement.take('WITH')) statement.group();
      else if (statement.take('USING', 'INDEX', 'TABLESPACE')) statement.name();
      else statement.fail('This part of a constraint is not read');
      this.found.add('storage');
    }
  }

  /** Takes an option that every constraint may have, when one comes next. */
  private option(statement: Statement): boolean {
    if (statement.take('NOT', 'DEFERRABLE') || statement.take('DEFERRABLE')) {
      // Nothing more.
    } else if (statement.take('INITIALLY') || statement.take('MATCH')) statement.next();
    else if (statement.take('NOT', 'VALID')) {
      // Nothing more.
    } else if (statement.take('ON', 'CONFLICT')) statement.next();
    else if (statement.take('ON', 'DELETE') || statement.take('ON', 'UPDATE')) {
      if (statement.take('SET') || statement.take('NO')) {
        statement.next();
        if (statement.is('(')) statement.group();
      } else statement.next();
    } else return false;
    this.found.add('options');
    return true;
  }

  column(statement: Statement, draft: Draft): void {
    const at = statement.peek();
    const said = statement.name();
    const name = said.value;
    if (draft.written.has(name) || draft.compared.has(comparedAs(said))) {
      throw new DiagramFormatError('This column is in the table twice', [], {
        line: at!.line,
        column: at!.column,
        endLine: at!.line,
        endColumn: at!.column + at!.raw.length,
      });
    }
    draft.written.add(name);
    draft.compared.add(comparedAs(said));
    const column: Column = { name, type: this.type(statement) };
    draft.columns.push(column);
    draft.byName.add(said, column);
    while (!atElementEnd(statement)) this.columnConstraint(statement, draft, column);
  }

  /** The type as written, with one space where there is space or a comment. */
  private type(statement: Statement): string {
    let type = '';
    let depth = 0;
    while (!statement.done()) {
      if (depth === 0 && (atElementEnd(statement) || AFTER_TYPE.has(statement.keyword() ?? ''))) {
        break;
      }
      if (statement.is('(')) depth++;
      else if (statement.is(')')) depth--;
      const { raw, spaced } = statement.next();
      type += type !== '' && spaced ? ` ${raw}` : raw;
    }
    return type;
  }

  private columnConstraint(statement: Statement, draft: Draft, column: Column): void {
    if (statement.take('CONSTRAINT')) {
      statement.name();
    } else if (this.option(statement)) {
      // Noted there.
    } else if (statement.take('NOT', 'NULL')) {
      column.notNull = true;
    } else if (statement.take('NULL')) {
      // Says nothing more.
    } else if (statement.take('PRIMARY', 'KEY')) {
      if (!statement.take('ASC')) statement.take('DESC');
      this.primaryKey(statement, draft, [column]);
    } else if (statement.take('UNIQUE')) {
      if (statement.take('NULLS')) {
        statement.take('NOT');
        statement.next();
      }
      column.unique = true;
    } else if (statement.take('REFERENCES')) {
      this.foreignKey(draft, [column], this.references(statement));
    } else if (statement.take('DEFAULT')) {
      this.expression(statement);
      this.found.add('defaults');
    } else if (statement.take('CHECK')) {
      statement.group();
      statement.take('NO', 'INHERIT');
      this.found.add('checks');
    } else if (statement.take('COLLATE')) {
      if (statement.peek()?.kind === 'string') statement.next();
      else statement.tableName();
      this.found.add('collations');
    } else if (statement.take('GENERATED')) {
      if (!statement.take('ALWAYS') && !statement.take('BY', 'DEFAULT')) {
        statement.fail('ALWAYS or BY DEFAULT is expected here');
      }
      if (!statement.take('AS')) statement.fail('AS is expected here');
      if (statement.take('IDENTITY')) {
        if (statement.is('(')) statement.group();
      } else this.generated(statement);
      this.found.add('generated');
    } else if (statement.take('AS')) {
      this.generated(statement);
      this.found.add('generated');
    } else if (statement.take('AUTOINCREMENT')) {
      this.found.add('generated');
    } else if (statement.take('STORAGE') || statement.take('COMPRESSION')) {
      statement.next();
      this.found.add('storage');
    } else {
      statement.fail('This part of a column is not read');
    }
  }

  private generated(statement: Statement): void {
    statement.group();
    if (!statement.take('STORED')) statement.take('VIRTUAL');
  }

  /** The value of `DEFAULT`: one word or group, and what belongs to it. */
  expression(statement: Statement): void {
    let nested = 0;
    let first = true;
    while (!statement.done()) {
      const keyword = statement.keyword() ?? '';
      if (!first && nested === 0) {
        // `ON` starts an option of the constraints around it.
        if (atElementEnd(statement) || AFTER_TYPE.has(keyword) || keyword === 'ON') return;
      }
      // The `,` of `ARRAY[1, 2]` and the words of `CASE` do not end the value.
      if (keyword === 'CASE' || statement.is('[')) nested++;
      else if (keyword === 'END' || statement.is(']')) nested--;
      statement.skip();
      first = false;
    }
    if (first) statement.fail('A value is expected here');
  }

  /** The columns of a key in parentheses, to be looked up when all columns are known. */
  private keyColumns(statement: Statement) {
    statement.expect('(');
    const names: { name: Name; word: SqlWord }[] = [];
    do {
      const word = statement.peek()!;
      names.push({ name: statement.name(), word });
      // Such as `ASC` or `COLLATE nocase`.
      while (!atElementEnd(statement)) statement.skip();
    } while (statement.takeSign(','));
    statement.expect(')');
    return {
      resolve: (draft: Draft, then: (columns: Column[]) => void) => () => {
        const columns = new Set<Column>();
        for (const { name, word } of names) {
          const column = draft.byName.find(name);
          if (column) columns.add(column);
          else if (draft.incomplete) {
            this.found.add('changes');
            return;
          } else {
            throw new DiagramFormatError('The table has no column of this name', [], {
              line: word.line,
              column: word.column,
              endLine: word.line,
              endColumn: word.column + word.raw.length,
            });
          }
        }
        then([...columns]);
      },
    };
  }

  /** The table that `REFERENCES` names; its columns say nothing about the relationship. */
  private references(statement: Statement): TableName {
    const to = statement.tableName();
    if (statement.is('(')) statement.group();
    return to;
  }

  private primaryKey(statement: Statement, draft: Draft, columns: readonly Column[]): void {
    if (draft.keyed) {
      if (!draft.incomplete) statement.fail('A table has one primary key');
      // The first one may be gone by a change that was left out.
      this.found.add('changes');
      return;
    }
    draft.keyed = true;
    for (const column of columns) column.key = true;
  }

  private foreignKey(draft: Draft, columns: readonly Column[], to: TableName): void {
    for (const column of columns) column.foreign = true;
    draft.references.push({ columns: columns.map((column) => column.name), to });
  }
}
