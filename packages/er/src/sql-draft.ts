// The tables of an SQL file as far as they are read, before they become entities: what is left out
// of them, and how a name finds one.

import { comparedAs, type Name, type TableName } from './sql-statement';

/** What is left out, in the order the notes are given. */
export const NOTES = {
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
  changes: 'Other changes of tables are left out; the diagram may differ from the schema.',
  absent: 'Changes of tables that are not in the file are left out.',
  columnComments: 'Comments on columns are left out.',
  statements: 'Other statements are left out.',
} as const;
export type Note = keyof typeof NOTES;

/**
 * Finds what a name stands for: first what SQL takes for the same name, then for a quoted one what is
 * written like it, then without regard to case.
 */
export class Names<T> {
  private readonly compared = new Map<string, T>();
  private readonly exact = new Map<string, T>();
  private readonly folded = new Map<string, T>();

  add(name: Name, value: T): void {
    const same = comparedAs(name);
    if (!this.compared.has(same)) this.compared.set(same, value);
    if (!this.exact.has(name.value)) this.exact.set(name.value, value);
    const lower = name.value.toLowerCase();
    if (!this.folded.has(lower)) this.folded.set(lower, value);
  }

  find(name: Name): T | undefined {
    return (
      this.compared.get(comparedAs(name)) ??
      (name.quoted ? this.exact.get(name.value) : undefined) ??
      this.folded.get(name.value.toLowerCase())
    );
  }
}

export interface Column {
  readonly name: string;
  readonly type: string;
  notNull?: boolean;
  key?: boolean;
  unique?: boolean;
  foreign?: boolean;
}

export interface Reference {
  readonly columns: readonly string[];
  readonly to: TableName;
}

export interface Draft {
  readonly name: TableName;
  readonly columns: Column[];
  readonly byName: Names<Column>;
  /** The names of the columns as written and as SQL compares them, to refuse one said twice. */
  readonly written: Set<string>;
  readonly compared: Set<string>;
  readonly uniqueKeys: string[][];
  readonly references: Reference[];
  keyed: boolean;
  /**
   * Whether columns or keys may be missing or out of date: the table inherits or copies some, or a
   * change of them was left out. A change that does not fit such a table is left out too.
   */
  incomplete?: boolean;
  /** What `COMMENT ON TABLE` says. */
  description?: string | undefined;
}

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
    if (schema) this.bySchema.add(schema, draft);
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
export function resolver(drafts: readonly Draft[]) {
  const compared = new Map<string, SameName>();
  const exact = new Map<string, SameName>();
  const folded = new Map<string, SameName>();
  const add = (map: Map<string, SameName>, key: string, draft: Draft): void => {
    const same = map.get(key) ?? new SameName();
    same.add(draft);
    map.set(key, same);
  };
  for (const draft of drafts) {
    const { value } = draft.name.name;
    add(compared, comparedAs(draft.name.name), draft);
    add(exact, value, draft);
    add(folded, value.toLowerCase(), draft);
  }
  return ({ schema, name }: TableName, from: Name | undefined): Draft | undefined => {
    const own = compared.get(comparedAs(name));
    const found = own?.find(schema, from);
    // Without a schema, a name that several tables have stands for none that differs in case.
    if (found || (own && !schema)) return found;
    const same =
      (name.quoted ? exact.get(name.value) : undefined) ?? folded.get(name.value.toLowerCase());
    return same?.find(schema, from);
  };
}
