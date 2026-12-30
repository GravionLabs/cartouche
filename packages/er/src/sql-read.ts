// A reader of our own for the `CREATE TABLE` statements of PostgreSQL and SQLite. It reads foreign
// text: every step goes forward, so that the time grows linearly with the input, and all it throws
// is a `DiagramFormatError` with a position. Nothing of the file gets into a notice or an error.

import {
  DiagramFormatError,
  type Imported,
  type Importer,
  type SourceRange,
} from '@gravionlabs/cartouche-format';
import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import { type ForeignKey, relationshipsOf } from './foreign-keys';
import { type Attribute, ER_DIAGRAM_KIND, ER_DIAGRAM_VERSION, type ErDiagram } from './model';
import { type SqlSource, type SqlWord, sqlWords } from './sql-source';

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

/** What is left out, in the order the notes are given. */
const NOTES = {
  schemas: 'Schemas before names are left out.',
  defaults: 'Default values are left out.',
  checks: 'Check constraints are left out.',
  generated: 'Generated values, such as identities, are left out.',
  collations: 'Collations are left out.',
  storage: 'Storage options of tables, columns and keys are left out.',
  options: 'Options of constraints, such as ON DELETE, are left out.',
  uniqueKeys: 'Unique keys over several columns are left out.',
  exclusions: 'Exclusion constraints are left out.',
  copied: 'Columns that a table inherits or copies with LIKE are missing.',
  derived: 'Tables made from a query, as a partition or of a type are left out.',
  empty: 'Tables without columns are left out.',
  twice: 'A table that is created more than once is read once.',
  missing: 'Foreign keys to tables that are not in the file give no relationship.',
  data: 'Statements on data, such as INSERT, are left out.',
  indexes: 'Indexes are left out.',
  views: 'Views are left out.',
  triggers: 'Triggers are left out.',
  routines: 'Functions and procedures are left out.',
  alterations: 'ALTER TABLE is left out; keys and columns that it adds are missing.',
  statements: 'Other statements are left out.',
} as const;
type Note = keyof typeof NOTES;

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

const DATA = new Set(['INSERT', 'UPDATE', 'DELETE', 'COPY', 'REPLACE', 'SELECT', 'WITH', 'MERGE']);

interface Name {
  readonly value: string;
  readonly quoted: boolean;
}

interface TableName {
  readonly schema?: Name | undefined;
  readonly name: Name;
}

/** Finds what a name stands for: a plain one without regard to case, a quoted one first as it is. */
class Names<T> {
  private readonly exact = new Map<string, T>();
  private readonly folded = new Map<string, T>();

  add(name: string, value: T): void {
    if (!this.exact.has(name)) this.exact.set(name, value);
    const lower = name.toLowerCase();
    if (!this.folded.has(lower)) this.folded.set(lower, value);
  }

  find({ value, quoted }: Name): T | undefined {
    return (quoted ? this.exact.get(value) : undefined) ?? this.folded.get(value.toLowerCase());
  }
}

interface Column {
  readonly name: string;
  readonly type: string;
  notNull?: boolean;
  key?: boolean;
  unique?: boolean;
  foreign?: boolean;
}

interface Reference {
  readonly columns: readonly string[];
  readonly to: TableName;
}

interface Draft {
  readonly name: TableName;
  readonly columns: Column[];
  readonly byName: Names<Column>;
  /** The names of the columns as written and as SQL compares them, to refuse one said twice. */
  readonly written: Set<string>;
  readonly compared: Set<string>;
  readonly uniqueKeys: string[][];
  readonly references: Reference[];
  keyed: boolean;
}

/** The words of one statement, without its `;`, read from left to right. */
class Statement {
  private at = 0;

  constructor(
    private readonly words: readonly SqlWord[],
    /** Where the statement ends. */
    private readonly end: SourceRange,
  ) {}

  peek(ahead = 0): SqlWord | undefined {
    return this.words[this.at + ahead];
  }

  done(): boolean {
    return this.at >= this.words.length;
  }

  /** The word ahead in capitals, when it is one without quotes. */
  keyword(ahead = 0): string | undefined {
    const word = this.peek(ahead);
    return word?.kind === 'name' ? word.value.toUpperCase() : undefined;
  }

  is(sign: string, ahead = 0): boolean {
    const word = this.peek(ahead);
    return word?.kind === 'sign' && word.raw === sign;
  }

  next(): SqlWord {
    const word = this.words[this.at];
    if (!word) this.fail('The statement ends too early');
    this.at++;
    return word;
  }

  /** Takes these keywords, when all of them come next. */
  take(...keywords: string[]): boolean {
    if (!keywords.every((keyword, i) => this.keyword(i) === keyword)) return false;
    this.at += keywords.length;
    return true;
  }

  takeSign(sign: string): boolean {
    if (!this.is(sign)) return false;
    this.at++;
    return true;
  }

  expect(sign: string): void {
    if (!this.takeSign(sign)) this.fail(`A "${sign}" is expected here`);
  }

  /** Skips one word, or all from a `(` to its `)`. */
  skip(): void {
    if (!this.is('(')) {
      this.next();
      return;
    }
    let depth = 0;
    do {
      if (this.done()) this.fail('A ")" is missing');
      if (this.is('(')) depth++;
      else if (this.is(')')) depth--;
      this.at++;
    } while (depth > 0);
  }

  /** Skips a group in parentheses, which has to be there. */
  group(): void {
    if (!this.is('(')) this.fail('A "(" is expected here');
    this.skip();
  }

  name(): Name {
    const word = this.peek();
    if ((word?.kind !== 'name' && word?.kind !== 'quoted') || word.value === '') {
      this.fail('A name is expected here');
    }
    this.at++;
    return { value: word.value, quoted: word.kind === 'quoted' };
  }

  tableName(): TableName {
    let name = this.name();
    let schema: Name | undefined;
    while (this.takeSign('.')) {
      schema = name;
      name = this.name();
    }
    return { schema, name };
  }

  fail(problem: string): never {
    const word = this.peek();
    const range = word
      ? {
          line: word.line,
          column: word.column,
          endLine: word.line,
          endColumn: word.column + word.raw.length,
        }
      : this.end;
    throw new DiagramFormatError(problem, [], range);
  }
}

/** The statements of the text, each ends at a `;` outside of parentheses and of a body. */
function* statements({ words, end }: SqlSource): Generator<Statement> {
  let from = 0;
  let depth = 0;
  /** What the statement defines that may have a body with `;` in it. */
  let body: 'trigger' | 'routine' | undefined;
  /** How many `BEGIN` and `CASE` of a body are open. */
  let blocks = 0;
  for (let at = 0; at < words.length; at++) {
    const word = words[at]!;
    const keyword = word.kind === 'name' ? word.value.toUpperCase() : undefined;
    if (word.raw === '(') depth++;
    else if (word.raw === ')') depth = Math.max(0, depth - 1);
    else if (word.raw === ';' && depth === 0 && blocks === 0) {
      yield new Statement(words.slice(from, at), {
        line: word.line,
        column: word.column,
        endLine: word.line,
        endColumn: word.column + 1,
      });
      from = at + 1;
      body = undefined;
    } else if (keyword !== undefined && words[from]!.value.toUpperCase() === 'CREATE') {
      // `CREATE OR REPLACE CONSTRAINT TRIGGER` is the longest way to the word that says what it is.
      if (at - from <= 4 && keyword === 'TRIGGER') body = 'trigger';
      else if (at - from <= 3 && (keyword === 'FUNCTION' || keyword === 'PROCEDURE')) {
        body = 'routine';
      } else if (
        keyword === 'BEGIN' &&
        (body === 'trigger' ||
          (body === 'routine' && words[at + 1]?.value.toUpperCase() === 'ATOMIC'))
      ) {
        blocks++;
      } else if (blocks > 0 && keyword === 'CASE') blocks++;
      else if (blocks > 0 && keyword === 'END') blocks--;
    }
  }
  if (from < words.length) yield new Statement(words.slice(from), end);
}

class Reader {
  private readonly drafts: Draft[] = [];
  /** The tables with their schemas, as SQL compares the two names. */
  private readonly defined = new Set<string>();
  private readonly found = new Set<Note>();

  read(text: string, name: string): Imported<ErDiagram> {
    for (const statement of statements(sqlWords(text))) {
      if (!statement.done()) this.statement(statement);
    }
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
    else if (first === 'ALTER' && statement.keyword(1) === 'TABLE') this.found.add('alterations');
    else this.found.add('statements');
  }

  private table(statement: Statement): void {
    statement.take('IF', 'NOT', 'EXISTS');
    const name = statement.tableName();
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
      do this.element(statement, draft, constraints);
      while (statement.takeSign(','));
      if (!statement.takeSign(')')) statement.fail('A "," or a ")" is expected here');
    }
    this.tableOptions(statement);
    for (const constraint of constraints) constraint();

    if (draft.columns.length === 0) {
      this.found.add('empty');
      return;
    }
    const key = JSON.stringify([name.schema && comparedAs(name.schema), comparedAs(name.name)]);
    if (this.defined.has(key)) {
      this.found.add('twice');
      return;
    }
    this.defined.add(key);
    this.drafts.push(draft);
  }

  private tableOptions(statement: Statement): void {
    while (!statement.done()) {
      // Without the `;` the next table would be taken for an option of this one.
      if (statement.keyword() === 'CREATE') statement.fail('A ";" is expected before this');
      if (statement.take('INHERITS')) {
        statement.group();
        this.found.add('copied');
      } else {
        statement.skip();
        this.found.add('storage');
      }
    }
  }

  private element(statement: Statement, draft: Draft, constraints: (() => void)[]): void {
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

  private column(statement: Statement, draft: Draft): void {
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
    draft.byName.add(name, column);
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
  private expression(statement: Statement): void {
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
        const columns = names.map(({ name, word }) => {
          const column = draft.byName.find(name);
          if (column) return column;
          throw new DiagramFormatError('The table has no column of this name', [], {
            line: word.line,
            column: word.column,
            endLine: word.line,
            endColumn: word.column + word.raw.length,
          });
        });
        then([...new Set(columns)]);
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
    if (draft.keyed) statement.fail('A table has one primary key');
    draft.keyed = true;
    for (const column of columns) column.key = true;
  }

  private foreignKey(draft: Draft, columns: readonly Column[], to: TableName): void {
    for (const column of columns) column.foreign = true;
    draft.references.push({ columns: columns.map((column) => column.name), to });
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

/** A `,` or `)` ends a column or a constraint of a table, as the end of the statement does. */
const atElementEnd = (statement: Statement): boolean =>
  statement.done() || statement.is(',') || statement.is(')');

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

/** A name as SQL tells two apart: a plain one without regard to case. */
const comparedAs = ({ value, quoted }: Name): string => (quoted ? value : value.toLowerCase());

/** The schemas that a table without one is in: that of PostgreSQL and that of SQLite. */
const DEFAULT_SCHEMAS = new Set(['public', 'main']);

/** The tables of one name without the schema. */
class SameName {
  private readonly bySchema = new Names<Draft>();
  private without?: Draft;
  private first?: Draft;
  private count = 0;

  add(draft: Draft): void {
    const { schema } = draft.name;
    if (schema) this.bySchema.add(schema.value, draft);
    else this.without ??= draft;
    this.first ??= draft;
    this.count++;
  }

  /**
   * The table with `schema`; for a default schema also the one that says none. A name without one means the schema `from` of the table that says it,
   * then the table without a schema, then `public`, then the only one of this name.
   */
  find(schema: Name | undefined, from: Name | undefined): Draft | undefined {
    if (schema) {
      const byDefault = DEFAULT_SCHEMAS.has(comparedAs(schema));
      return this.bySchema.find(schema) ?? (byDefault ? this.without : undefined);
    }
    return (
      (from && this.bySchema.find(from)) ??
      this.without ??
      this.bySchema.find({ value: 'public', quoted: false }) ??
      (this.count === 1 ? this.first : undefined)
    );
  }
}

/** The table that a name stands for, said by a table of the schema `from`. */
function resolver(drafts: readonly Draft[]) {
  const exact = new Map<string, SameName>();
  const folded = new Map<string, SameName>();
  const add = (map: Map<string, SameName>, key: string, draft: Draft): void => {
    const same = map.get(key) ?? new SameName();
    same.add(draft);
    map.set(key, same);
  };
  for (const draft of drafts) {
    const { value } = draft.name.name;
    add(exact, value, draft);
    add(folded, value.toLowerCase(), draft);
  }
  return ({ schema, name }: TableName, from: Name | undefined): Draft | undefined => {
    const same =
      (name.quoted ? exact.get(name.value) : undefined) ?? folded.get(name.value.toLowerCase());
    return same?.find(schema, from);
  };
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
 * An entity-relationship diagram from the `CREATE TABLE` statements of PostgreSQL or SQLite. `name`
 * is the name of the diagram. The notes say what is left out, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readErDiagramSql(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ErDiagram> {
  return new Reader().read(text, name);
}
