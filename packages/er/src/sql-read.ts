// A reader of our own for the `CREATE TABLE` statements of PostgreSQL, SQLite, MySQL and MariaDB and for
// those that change their tables later, as a dump has them. It reads foreign text: every step goes forward, so that the time grows linearly with the input, and all it throws
// is a `DiagramFormatError` with a position. Nothing of the file gets into a notice or an error.

import { DiagramFormatError, type Imported, type Importer } from '@gravionlabs/cartouche-format';
import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import { type ForeignKey, relationshipsOf } from './foreign-keys';
import { type Attribute, ER_DIAGRAM_KIND, ER_DIAGRAM_VERSION, type ErDiagram } from './model';
import { applyChanges, isChange } from './sql-alter';
import { sqlDialect } from './sql-dialect';
import { type Column, type Draft, Names, type Note, NOTES, resolver } from './sql-draft';
import { sqlWords } from './sql-source';
import { comparedAs, type Statement, statements } from './sql-statement';
import { TableParts } from './sql-table';

export const ER_SQL_FILE_PATTERNS = ['*.sql'] as const;

/** SQL files as an importer of the kind. It reads the first file it gets. */
export const erDiagramSqlImporter: Importer<ErDiagram> = {
  id: 'sql',
  label: 'SQL',
  filePatterns: ER_SQL_FILE_PATTERNS,
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readErDiagramSql(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

const DATA = new Set(['INSERT', 'UPDATE', 'DELETE', 'COPY', 'REPLACE', 'SELECT', 'WITH', 'MERGE']);

class Reader {
  /** The tables with their schemas, as SQL compares the two names. */
  private readonly defined = new Map<string, Draft>();
  /** The names of all tables that are created, also of those that are left out. */
  private readonly created = new Set<string>();
  private drafts: Draft[] = [];
  /** The statements that change a table, read when all tables are known. */
  private readonly changes: Statement[] = [];
  private readonly found = new Set<Note>();
  private parts!: TableParts;

  read(text: string, name: string): Imported<ErDiagram> {
    const mysql = sqlDialect(text) === 'mysql';
    this.parts = new TableParts(this.found, mysql);
    for (const statement of statements(sqlWords(text, { mysql }))) {
      if (statement.done()) continue;
      if (isChange(statement)) this.changes.push(statement);
      else this.statement(statement);
    }
    applyChanges(this.changes, [...this.defined.values()], this.parts, this.found);
    this.drafts = [...this.defined.values()].filter((draft) => draft.columns.length > 0);
    if (this.drafts.length < this.defined.size) this.found.add('empty');
    if (this.drafts.length === 0) {
      throw new DiagramFormatError('The file has no CREATE TABLE that can be read', [], {
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 2,
      });
    }
    const model = this.model(name);
    const notes = (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
    return { model, notes };
  }

  private statement(statement: Statement): void {
    const first = statement.keyword();
    if (first === 'CREATE') {
      let ahead = 1;
      while (
        ['GLOBAL', 'LOCAL', 'TEMPORARY', 'TEMP', 'UNLOGGED', 'OR', 'REPLACE'].includes(
          statement.keyword(ahead) ?? '',
        )
      ) {
        ahead++;
      }
      const what = statement.keyword(ahead);
      if (what === 'TABLE') {
        for (let i = 0; i <= ahead; i++) statement.next();
        this.table(statement);
        return;
      }
      const after = what === 'UNIQUE' || what === 'MATERIALIZED' || what === 'CONSTRAINT';
      const kind = after ? statement.keyword(ahead + 1) : what;
      if (kind === 'INDEX') this.found.add('indexes');
      else if (kind === 'VIEW') this.found.add('views');
      else if (kind === 'TRIGGER') this.found.add('triggers');
      else if (kind === 'FUNCTION' || kind === 'PROCEDURE') this.found.add('routines');
      else this.found.add('statements');
    } else if (first !== undefined && DATA.has(first)) this.found.add('data');
    else this.found.add('statements');
  }

  private table(statement: Statement): void {
    statement.take('IF', 'NOT', 'EXISTS');
    const name = statement.tableName();
    const key = JSON.stringify([name.schema && comparedAs(name.schema), comparedAs(name.name)]);
    const before = this.defined.get(key);
    // Only one table of a name is kept. Later changes may be meant for another one, such as that of
    // another schema.
    const again = this.created.has(key);
    this.created.add(key);
    if (before) before.incomplete = true;
    if (['PARTITION', 'OF'].includes(statement.keyword() ?? '')) {
      this.found.add('derived');
      return;
    }
    const columnsFollow = statement.is('(');
    if (columnsFollow ? isQuery(statement) : asFollows(statement, 0)) {
      this.found.add('derived');
      return;
    }
    if (!columnsFollow) statement.fail('A "(" is expected here');
    statement.expect('(');
    const draft: Draft = {
      name,
      columns: [],
      byName: new Names(),
      written: new Set(),
      compared: new Set(),
      uniqueKeys: [],
      references: [],
      keyed: false,
    };
    // A constraint may name a column that is declared after it.
    const constraints: (() => void)[] = [];
    if (!statement.takeSign(')')) {
      do this.parts.element(statement, draft, constraints);
      while (statement.takeSign(','));
      if (!statement.takeSign(')')) statement.fail('A "," or a ")" is expected here');
    }
    this.tableOptions(statement, draft);
    for (const constraint of constraints) constraint();
    // Only now: a mistake within the statement itself is still refused.
    if (again) draft.incomplete = true;

    // A table without columns may get them later, or from a second statement.
    if (!before || (before.columns.length === 0 && draft.columns.length > 0)) {
      if (before) this.found.add('empty');
      this.defined.set(key, draft);
    } else this.found.add(draft.columns.length > 0 ? 'twice' : 'empty');
  }

  private tableOptions(statement: Statement, draft: Draft): void {
    while (!statement.done()) {
      // Without the `;` the next table would be taken for an option of this one.
      if (statement.keyword() === 'CREATE') statement.fail('A ";" is expected before this');
      if (statement.take('INHERITS')) {
        statement.group();
        this.found.add('copied');
        draft.incomplete = true;
      } else this.parts.tableOption(statement, draft);
    }
  }

  private model(name: string): ErDiagram {
    // Which names would be the name of two tables without their schemas.
    const uses = new Map<string, number>();
    for (const { name } of this.drafts) {
      const lower = name.name.value.toLowerCase();
      uses.set(lower, (uses.get(lower) ?? 0) + 1);
    }
    const id = ids();
    const entityIds = new Map<Draft, string>();
    const entities = this.drafts.map((draft) => {
      const { schema, name: own } = draft.name;
      const qualified = schema !== undefined && uses.get(own.value.toLowerCase())! > 1;
      if (schema && !qualified) this.found.add('schemas');
      const entityName = qualified ? `${schema.value}.${own.value}` : own.value;
      const entityId = id(entityName);
      entityIds.set(draft, entityId);
      return {
        id: entityId,
        name: entityName,
        ...(draft.description !== undefined && { description: draft.description }),
        attributes: draft.columns.map(attribute),
      };
    });

    const resolve = resolver(this.drafts);
    const foreignKeys: ForeignKey[] = [];
    for (const draft of this.drafts) {
      for (const { columns, to } of draft.references) {
        const target = resolve(to, draft.name.schema);
        if (to.schema && target && uses.get(to.name.value.toLowerCase()) === 1) {
          this.found.add('schemas');
        }
        if (!target) this.found.add('missing');
        else {
          foreignKeys.push({
            table: entityIds.get(draft)!,
            columns,
            references: entityIds.get(target)!,
          });
        }
      }
    }

    return {
      kind: ER_DIAGRAM_KIND,
      version: ER_DIAGRAM_VERSION,
      name: name || 'Untitled',
      entities,
      relationships: relationshipsOf(
        entities.map((entity, i) => ({ ...entity, uniqueKeys: this.drafts[i]!.uniqueKeys })),
        foreignKeys,
      ),
    };
  }
}

/** Whether the `(` ahead holds only names of the columns of `CREATE TABLE … AS`. */
function isQuery(statement: Statement): boolean {
  let ahead = 1;
  for (;;) {
    const kind = statement.peek(ahead)?.kind;
    if (kind !== 'name' && kind !== 'quoted') return false;
    if (statement.is(')', ahead + 1)) break;
    if (!statement.is(',', ahead + 1)) return false;
    ahead += 2;
  }
  return asFollows(statement, ahead + 2);
}

/** Whether the `AS` of a query comes, possibly after options of the table. */
function asFollows(statement: Statement, from: number): boolean {
  for (let ahead = from; statement.peek(ahead); ahead++) {
    const keyword = statement.keyword(ahead);
    // Without the `;` this would reach into the next statement.
    if (keyword === 'CREATE') return false;
    if (keyword === 'AS') return true;
  }
  return false;
}

function attribute({ name, type, key, foreign, unique, notNull }: Column): Attribute {
  return {
    name,
    type,
    ...(key && { key }),
    ...(foreign && { foreign }),
    ...(unique && { unique }),
    ...(!notNull && !key && { optional: true }),
  };
}

/**
 * An entity-relationship diagram from the `CREATE TABLE` statements of PostgreSQL, SQLite, MySQL or
 * MariaDB, and what later statements change of these tables. `name` is the name of the diagram. The notes say what is left out, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readErDiagramSql(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ErDiagram> {
  return new Reader().read(text, name);
}
