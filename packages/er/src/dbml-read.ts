// A reader of our own for DBML, the language of dbdiagram.io. It reads foreign text: every step goes
// forward, so that the time grows linearly with the input, and all it throws is a
// `DiagramFormatError` with a position. Nothing of the file gets into a notice or an error.

import { DiagramFormatError, type Imported, type Importer } from '@gravionlabs/cartouche-format';
import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import { type DbmlReader, type DbmlWord, dbmlWords } from './dbml-source';
import { type ForeignKey, relationshipsOf } from './foreign-keys';
import { type Attribute, ER_DIAGRAM_KIND, ER_DIAGRAM_VERSION, type ErDiagram } from './model';

export const ER_DBML_FILE_PATTERNS = ['*.dbml'] as const;

/** DBML files as an importer of the kind. It reads the first file it gets. */
export const erDiagramDbmlImporter: Importer<ErDiagram> = {
  id: 'dbml',
  label: 'DBML',
  filePatterns: ER_DBML_FILE_PATTERNS,
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readErDiagramDbml(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

/** What is left out, in the order the notes are given. */
const NOTES = {
  schemas: 'Schemas before names are left out.',
  enums: 'Enumerations are left out.',
  groups: 'Table groups are left out.',
  stickyNotes: 'Sticky notes are left out.',
  records: 'Records are left out.',
  colors: 'Colors are left out.',
  checks: 'Checks are left out.',
  defaults: 'Default values are left out.',
  increments: 'Automatic increments are left out.',
  columnNotes: 'Notes of columns are left out.',
  indexes: 'Indexes other than a primary key are left out.',
  references: 'Settings of references, such as delete and update, are left out.',
  settings: 'Other settings are left out.',
  modules: 'Imports of other files (use, reuse) are left out; nothing is loaded.',
  unknown: 'Blocks that are not known are left out.',
} as const;
type Note = keyof typeof NOTES;

/** The schema of a table that names none. */
const DEFAULT_SCHEMA = 'public';

/**
 * A table gets a copy of all that a partial has, so that a short text could ask for a huge diagram.
 * Columns, keys and references of all tables together end here.
 */
const MAX_FROM_PARTIALS = 100_000;

interface Endpoint {
  /** The name of a table, with or without its schema, or an alias. */
  readonly table: readonly DbmlWord[];
  readonly columns: readonly DbmlWord[];
}

interface Operator {
  readonly sign: '<' | '>' | '-' | '<>';
  readonly leftOptional: boolean;
  readonly rightOptional: boolean;
}

/** A `ref` of a column: that column is the left side. */
interface InlineRef {
  readonly operator: Operator;
  readonly to: Endpoint;
}

interface Column {
  readonly word: DbmlWord;
  readonly type: string;
  readonly notNull: boolean;
  readonly key: boolean;
  readonly unique: boolean;
  readonly refs: readonly InlineRef[];
}

interface Ref {
  readonly name?: string | undefined;
  readonly left: Endpoint;
  readonly operator: Operator;
  readonly right: Endpoint;
}

/** What a `Table` and a `TablePartial` hold. */
interface Body {
  /** The own columns and the names of the partials, in the order of the text. */
  readonly items: ({ readonly column: Column } | { readonly partial: DbmlWord })[];
  readonly columnNames: Set<string>;
  /** The columns of each `pk` of an `indexes` block. */
  readonly keys: DbmlWord[][];
  description?: string | undefined;
}

interface Table extends Body {
  readonly schema: string;
  /** Whether the text says the schema. */
  readonly qualifier: boolean;
  readonly name: string;
}

/** A table with its partials in it. */
interface Built {
  readonly table: Table;
  readonly columns: Map<string, Omit<Column, 'key'> & { key: boolean; foreign?: boolean }>;
  readonly description?: string | undefined;
}

const tableKey = (schema: string, name: string): string => JSON.stringify([schema, name]);

class Reader {
  private readonly tables = new Map<string, Table>();
  private readonly aliases = new Map<string, Table>();
  private readonly partials = new Map<string, Body>();
  private readonly refs: Ref[] = [];
  private readonly found = new Set<Note>();
  private project?: string;
  private description?: string | undefined;
  private fromPartials = 0;
  private words!: DbmlReader;

  read(text: string, name: string): Imported<ErDiagram> {
    this.words = dbmlWords(text);
    if (this.words.frontMatter) this.found.add('unknown');
    while (!this.words.done()) this.element();
    if (this.tables.size === 0) {
      throw new DiagramFormatError('The file has no Table that can be read', [], {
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

  private element(): void {
    const words: DbmlReader = this.words;
    switch (words.keyword()) {
      case 'project':
        words.next();
        this.projectBlock();
        break;
      case 'table':
        words.next();
        this.table();
        break;
      case 'tablepartial':
        words.next();
        this.partial();
        break;
      case 'ref':
        words.next();
        this.refElement();
        break;
      case 'enum':
        this.leaveOut('enums');
        break;
      case 'tablegroup':
        this.leaveOut('groups');
        break;
      case 'note':
        this.leaveOut('stickyNotes');
        break;
      case 'records':
        this.leaveOut('records');
        break;
      case 'use':
      case 'reuse':
        this.moduleImport();
        break;
      default:
        this.unknown();
    }
  }

  private leaveOut(note: Note): void {
    this.found.add(note);
    this.words.skipBlock();
  }

  private moduleImport(): void {
    const words: DbmlReader = this.words;
    words.next();
    if (words.is('{')) words.skip();
    else words.expect('*');
    if (words.keyword() !== 'from') words.fail('"from" is expected here');
    words.next();
    words.string();
    this.found.add('modules');
  }

  /** A block of a later version of the language, or a line such as `Word: …`. */
  private unknown(): void {
    const words: DbmlReader = this.words;
    if (words.peek()?.kind !== 'name') words.fail('A block such as Table or Ref is expected here');
    words.next();
    this.found.add('unknown');
    let ahead = 0;
    while (words.sameLine(ahead) && !words.is('{', ahead) && !words.is(':', ahead)) ahead++;
    if (words.sameLine(ahead) && words.is(':', ahead)) {
      while (words.sameLine()) words.skip();
    } else words.skipBlock();
  }

  private projectBlock(): void {
    const words: DbmlReader = this.words;
    if (!words.is('{')) this.project = words.name().value;
    words.expect('{');
    while (!words.takeSign('}')) {
      if (words.keyword() === 'note' && (words.is(':', 1) || words.is('{', 1))) {
        this.description = this.note();
      } else if (words.is(':', 1)) {
        words.name();
        words.next();
        words.next();
        this.found.add('settings');
      } else if (words.is('{', 1)) this.leaveOut('unknown');
      else words.fail('A setting or a "}" is expected here');
    }
  }

  /** `Note: '…'` or `Note { '…' }`, from the word `Note` on. */
  private note(): string | undefined {
    const words: DbmlReader = this.words;
    words.next();
    if (words.takeSign(':')) return words.string() || undefined;
    words.expect('{');
    const text = words.string();
    words.expect('}');
    return text || undefined;
  }

  private tableName(): { schema: string; qualifier: boolean; name: DbmlWord } {
    const words: DbmlReader = this.words;
    let name = words.name();
    const qualifier = words.takeSign('.');
    let schema = DEFAULT_SCHEMA;
    if (qualifier) {
      schema = name.value;
      name = words.name();
    }
    return { schema, qualifier, name };
  }

  private table(): void {
    const words: DbmlReader = this.words;
    const { schema, qualifier, name } = this.tableName();
    let alias: DbmlWord | undefined;
    if (words.keyword() === 'as') {
      words.next();
      alias = words.name();
    }
    const table: Table = {
      schema,
      qualifier,
      name: name.value,
      items: [],
      columnNames: new Set(),
      keys: [],
    };
    const key = tableKey(schema, name.value);
    if (this.tables.has(key)) words.fail('This table is declared twice', name);
    this.tables.set(key, table);
    if (alias) {
      if (this.aliases.has(alias.value)) words.fail('This alias is given twice', alias);
      this.aliases.set(alias.value, table);
    }
    this.body(table, true);
  }

  private partial(): void {
    const name = this.words.name();
    if (this.partials.has(name.value)) {
      this.words.fail('This TablePartial is declared twice', name);
    }
    const body: Body = { items: [], columnNames: new Set(), keys: [] };
    this.partials.set(name.value, body);
    this.body(body, false);
  }

  private body(body: Body, partials: boolean): void {
    const words: DbmlReader = this.words;
    if (words.is('[')) {
      this.settings((key, word) => {
        if (key === 'note') body.description = words.string() || undefined;
        else {
          this.found.add(key === 'headercolor' || key === 'color' ? 'colors' : 'settings');
          this.value(word);
        }
      });
    }
    words.expect('{');
    while (!words.takeSign('}')) {
      const keyword = words.keyword();
      if (words.is('~')) {
        const sign = words.next();
        if (!partials) words.fail('A TablePartial cannot hold another one', sign);
        body.items.push({ partial: words.name() });
      } else if (keyword === 'note' && (words.is(':', 1) || words.is('{', 1))) {
        body.description = this.note();
      } else if (keyword === 'indexes' && words.is('{', 1)) {
        words.next();
        this.indexes(body);
      } else if (keyword === 'checks' && words.is('{', 1)) this.leaveOut('checks');
      else if (keyword === 'records' && ['{', '(', '['].some((sign) => words.is(sign, 1))) {
        this.leaveOut('records');
      } else if (words.is('{', 1)) this.leaveOut('unknown');
      else {
        const column = this.column();
        if (body.columnNames.has(column.word.value)) {
          words.fail('The table has a column of this name already', column.word);
        }
        body.columnNames.add(column.word.value);
        body.items.push({ column });
      }
    }
  }

  private indexes(body: Body): void {
    const words: DbmlReader = this.words;
    words.expect('{');
    while (!words.takeSign('}')) {
      const columns: DbmlWord[] = [];
      let expression = false;
      const part = (): void => {
        if (words.peek()?.kind === 'expression') {
          expression = true;
          words.next();
        } else columns.push(words.name());
        // `(a [desc], b)`
        if (words.is('[') && words.sameLine()) words.skip();
      };
      if (words.takeSign('(')) {
        do part();
        while (words.takeSign(','));
        words.expect(')');
      } else if (words.peek()?.kind === 'expression') part();
      else columns.push(words.name());
      let primary = false;
      if (words.is('[')) {
        this.settings((key, word) => {
          if (key === 'pk' || key === 'primary key') primary = true;
          this.value(word);
        });
      }
      if (primary && !expression) body.keys.push(columns);
      else this.found.add('indexes');
    }
  }

  private column(): Column {
    const words: DbmlReader = this.words;
    const word = words.name();
    const type = this.type();
    let notNull = false;
    let key = false;
    let unique = false;
    const refs: InlineRef[] = [];
    if (words.is('[')) {
      this.settings((setting, at) => {
        switch (setting) {
          case 'pk':
          case 'primary key':
            key = true;
            break;
          case 'unique':
            unique = true;
            break;
          case 'not null':
            notNull = true;
            break;
          case 'null':
            break;
          case 'ref': {
            const operator = this.operator();
            const to = this.endpoint();
            if (to.columns.length !== 1) {
              words.fail('A ref of a column names one column', to.columns[0]);
            }
            refs.push({ operator, to });
            return;
          }
          case 'increment':
            this.found.add('increments');
            break;
          case 'default':
            this.found.add('defaults');
            break;
          case 'check':
            this.found.add('checks');
            break;
          case 'note':
            this.found.add('columnNotes');
            break;
          case 'color':
            this.found.add('colors');
            break;
          default:
            this.found.add('settings');
        }
        this.value(at);
      });
    }
    if (words.sameLine() && !words.is('}')) words.fail('The end of the line is expected here');
    return { word, type, notNull, key, unique, refs };
  }

  /** A type as written, such as `decimal(10, 2)` or `int[]`; spaces need `"…"`. */
  private type(): string {
    const words: DbmlReader = this.words;
    if (!words.sameLine() || words.is('}') || words.is('[')) {
      words.fail('The type of the column is expected here');
    }
    let type = words.name().value;
    const add = (): void => {
      const word = words.next();
      type += (word.spaced ? ' ' : '') + (word.kind === 'quoted' ? word.value : word.raw);
    };
    for (;;) {
      const word = words.peek();
      if (!words.sameLine() || !word) return type;
      if (words.is('.') && !word.spaced) {
        add();
        add();
      } else if (words.is('(')) {
        let depth = 0;
        do {
          if (words.done()) words.fail('A ")" is missing');
          if (words.is('(')) depth++;
          else if (words.is(')')) depth--;
          add();
        } while (depth > 0);
      } else if (words.is('[') && !word.spaced && isArray(words)) {
        while (!words.is(']')) add();
        add();
      } else return type;
    }
  }

  /**
   * The settings in `[…]`. `read` gets the words of each before its `:` in small letters, and reads
   * or skips its value.
   */
  private settings(read: (key: string, word: DbmlWord) => void): void {
    const words: DbmlReader = this.words;
    words.expect('[');
    if (words.takeSign(']')) return;
    do {
      const first = words.peek();
      const key: string[] = [];
      while (words.peek()?.kind === 'name' || words.peek()?.kind === 'quoted') {
        key.push(words.next().value.toLowerCase());
      }
      if (!first || key.length === 0) words.fail('A setting is expected here');
      words.takeSign(':');
      read(key.join(' '), first);
    } while (words.takeSign(','));
    if (!words.takeSign(']')) words.fail('A "," or a "]" is expected here');
  }

  /** Skips the value of a setting, if it has one. */
  private value(setting: DbmlWord): void {
    const words: DbmlReader = this.words;
    while (!words.is(',') && !words.is(']')) {
      if (words.done()) words.fail('A "]" is missing', setting);
      words.skip();
    }
  }

  private operator(): Operator {
    const words: DbmlReader = this.words;
    const leftOptional = words.takeSign('?');
    const sign = (['<>', '<', '>', '-'] as const).find((each) => words.is(each));
    if (!sign) words.fail('One of <, >, - and <> is expected here');
    words.next();
    return { sign, leftOptional, rightOptional: words.takeSign('?') };
  }

  /** `table.column`, `schema.table.column` or `table.(a, b)`. */
  private endpoint(): Endpoint {
    const words: DbmlReader = this.words;
    const parts = [words.name()];
    const columns: DbmlWord[] = [];
    while (words.takeSign('.')) {
      if (words.takeSign('(')) {
        do columns.push(words.name());
        while (words.takeSign(','));
        words.expect(')');
        break;
      }
      parts.push(words.name());
    }
    if (columns.length === 0) {
      if (parts.length < 2) words.fail('A column, as in table.column, is expected', parts[0]);
      columns.push(parts.pop()!);
    }
    if (parts.length > 2) words.fail('A table, with or without its schema, is expected', parts[0]);
    return { table: parts, columns };
  }

  private refElement(): void {
    const words: DbmlReader = this.words;
    const name = words.is(':') || words.is('{') ? undefined : words.name().value;
    const one = (): void => {
      const left = this.endpoint();
      const operator = this.operator();
      const right = this.endpoint();
      if (left.columns.length !== right.columns.length) {
        words.fail('Both sides need the same number of columns', right.columns[0]);
      }
      if (words.is('[')) {
        this.settings((key, word) => {
          this.found.add(key === 'color' ? 'colors' : 'references');
          this.value(word);
        });
      }
      this.refs.push({ name, left, operator, right });
    };
    if (words.takeSign(':')) {
      one();
      return;
    }
    if (!words.takeSign('{')) words.fail('A ":" or a "{" is expected here');
    while (!words.takeSign('}')) one();
  }

  /** The columns of a table with those of its partials; its own ones win, then the later partial. */
  private build(table: Table): Built {
    const words: DbmlReader = this.words;
    // Of a partial that is named twice, the last place counts.
    const lastPlace = new Map<string, number>();
    table.items.forEach((item, i) => {
      if ('partial' in item) lastPlace.set(item.partial.value, i);
    });
    const winners = new Map<string, Column>();
    const keys = [...table.keys];
    let description = table.description;
    let fromPartial: string | undefined;
    const bodies = table.items.map((item, i): Column[] => {
      if ('column' in item) return [item.column];
      const { value } = item.partial;
      const partial = this.partials.get(value);
      if (!partial) words.fail('There is no TablePartial of this name', item.partial);
      if (lastPlace.get(value) !== i) return [];
      const columns = partial.items.flatMap((each) => ('column' in each ? [each.column] : []));
      this.fromPartials += 1 + partial.keys.reduce((sum, key) => sum + key.length, 0);
      for (const column of columns) {
        this.fromPartials += 1 + column.refs.length;
        if (!table.columnNames.has(column.word.value)) winners.set(column.word.value, column);
      }
      if (this.fromPartials > MAX_FROM_PARTIALS) {
        words.fail('The partials give the tables too many columns', item.partial);
      }
      for (const key of partial.keys) keys.push(key);
      fromPartial = partial.description ?? fromPartial;
      return columns;
    });
    description ??= fromPartial;

    const columns: Built['columns'] = new Map();
    table.items.forEach((item, i) => {
      for (const column of bodies[i]!) {
        const name = column.word.value;
        if ('column' in item || winners.get(name) === column) columns.set(name, { ...column });
      }
    });
    for (const key of keys) {
      for (const word of key) {
        const column = columns.get(word.value);
        if (!column) words.fail('The table has no column of this name', word);
        column.key = true;
      }
    }
    return { table, columns, description };
  }

  /** The table of an endpoint; each of its columns has to be there. */
  private find(endpoint: Endpoint, built: ReadonlyMap<Table, Built>): Built {
    const [first, second] = endpoint.table;
    const table = second
      ? this.tables.get(tableKey(first!.value, second.value))
      : (this.tables.get(tableKey(DEFAULT_SCHEMA, first!.value)) ?? this.aliases.get(first!.value));
    if (!table) this.words.fail('There is no table of this name', first);
    const found = built.get(table)!;
    for (const column of endpoint.columns) {
      if (!found.columns.has(column.value)) {
        this.words.fail('The table has no column of this name', column);
      }
    }
    return found;
  }

  private model(name: string): ErDiagram {
    const built = new Map([...this.tables.values()].map((table) => [table, this.build(table)]));

    const refs = [...this.refs];
    for (const { table, columns } of built.values()) {
      for (const column of columns.values()) {
        for (const { operator, to } of column.refs) {
          const schema = { ...column.word, value: table.schema };
          const own = { ...column.word, value: table.name };
          const left = { table: [schema, own], columns: [column.word] };
          // With `-` the column with the ref has the key, which is the second side otherwise.
          refs.push(
            operator.sign === '-'
              ? {
                  left: to,
                  operator: {
                    sign: '-',
                    leftOptional: operator.rightOptional,
                    rightOptional: operator.leftOptional,
                  },
                  right: left,
                }
              : { left, operator, right: to },
          );
        }
      }
    }

    // Which names would be the name of two tables without their schemas.
    const uses = new Map<string, number>();
    for (const { name } of this.tables.values()) uses.set(name, (uses.get(name) ?? 0) + 1);
    const id = ids();
    const entityIds = new Map<Built, string>();
    const names = new Map<Built, string>();
    for (const each of built.values()) {
      const { schema, qualifier, name: own } = each.table;
      const qualified = schema !== DEFAULT_SCHEMA && uses.get(own)! > 1;
      if (qualifier && !qualified) this.found.add('schemas');
      const entityName = qualified ? `${schema}.${own}` : own;
      names.set(each, entityName);
      entityIds.set(each, id(entityName));
    }

    const foreignKeys: ForeignKey[] = refs.map(({ name: label, left, operator, right }) => {
      const manyToMany = operator.sign === '<>';
      // `<` names the table with the key second, as `-` and, for the direction of the line, `<>` do.
      const swapped = operator.sign === '>';
      const [named, keyed] = swapped ? [right, left] : [left, right];
      const namedOptional = swapped ? operator.rightOptional : operator.leftOptional;
      const to = this.find(keyed, built);
      const from = this.find(named, built);
      const columns = keyed.columns.map(({ value }) => value);
      if (!manyToMany) for (const column of columns) to.columns.get(column)!.foreign = true;
      return {
        table: entityIds.get(to)!,
        columns,
        references: entityIds.get(from)!,
        referencedColumns: named.columns.map(({ value }) => value),
        ...(label !== undefined && { label }),
        cardinality: manyToMany
          ? { from: 'zero-or-many', to: 'zero-or-many' }
          : {
              // Without it, the columns of the key say whether the named side is optional.
              ...(namedOptional && { from: 'zero-or-one' }),
              to: operator.sign === '-' ? 'zero-or-one' : 'zero-or-many',
            },
      };
    });

    const entities = [...built.values()].map((each) => ({
      id: entityIds.get(each)!,
      name: names.get(each)!,
      ...(each.description !== undefined && { description: each.description }),
      attributes: [...each.columns.values()].map(attribute),
    }));

    return {
      kind: ER_DIAGRAM_KIND,
      version: ER_DIAGRAM_VERSION,
      name: this.project || name || 'Untitled',
      ...(this.description !== undefined && { description: this.description }),
      entities,
      relationships: relationshipsOf(entities, foreignKeys),
    };
  }
}

/** Whether the `[` ahead belongs to a type, as in `int[]` or `int[3]`, and starts no settings. */
function isArray(words: DbmlReader): boolean {
  return words.is(']', 1) || (/^\d+$/.test(words.keyword(1) ?? '') && words.is(']', 2));
}

function attribute({
  word,
  type,
  key,
  foreign,
  unique,
  notNull,
}: Omit<Column, 'refs'> & { readonly foreign?: boolean }): Attribute {
  return {
    name: word.value,
    type,
    ...(key && { key }),
    ...(foreign && { foreign }),
    ...(unique && { unique }),
    ...(!notNull && !key && { optional: true }),
  };
}

/**
 * An entity-relationship diagram from a DBML text. `name` is the name of the diagram when the text
 * has no `Project` with one. The notes say what is left out, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readErDiagramDbml(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ErDiagram> {
  return new Reader().read(text, name);
}
