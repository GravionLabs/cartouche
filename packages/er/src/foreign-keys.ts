// Turns tables with foreign keys into relationships. It knows no format that tables are read from.

import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import type { Cardinalities, Entity, Relationship } from './model';

/** An entity with the unique keys that its attributes cannot show, as those over several columns. */
export type Table = Entity & {
  readonly uniqueKeys?: readonly (readonly string[])[];
};

export interface ForeignKey {
  /** The id of the table that has the key. */
  readonly table: string;
  /** Names of attributes of that table. */
  readonly columns: readonly string[];
  /** The id of the table that the key names. */
  readonly references: string;
  /** Names of attributes of the named table, when a format says them; else its key is meant. */
  readonly referencedColumns?: readonly string[];
  /** The label of the relationship, when a format gives one. */
  readonly label?: string;
  /**
   * The ends that a format gives: `from` of the named table, `to` of the one with the key. Without
   * one, the columns of the key say it.
   */
  readonly cardinality?: Partial<Cardinalities>;
}

/** The same columns in any order give the same text. */
const columnSet = (columns: readonly string[]): string =>
  JSON.stringify([...new Set(columns)].sort());

/**
 * A relationship for each foreign key, from the named table to the one that has the key. A key that
 * is said twice gives one, and a key of or to a table that is not among `tables` none. A key without
 * a label gets its columns as one where two relationships have the same ends. A relationship with
 * many at its `from` end is never identifying.
 */
export function relationshipsOf(
  tables: readonly Table[],
  foreignKeys: readonly ForeignKey[],
): Relationship[] {
  const known = new Map(
    tables.map((table) => {
      const attributes = new Map(table.attributes.map((a) => [a.name, a]));
      const primary = table.attributes.filter((a) => a.key).map((a) => a.name);
      const unique = new Set(
        [
          primary,
          ...table.attributes.filter((a) => a.unique).map((a) => [a.name]),
          ...(table.uniqueKeys ?? []),
        ].map(columnSet),
      );
      return [table.id, { attributes, primary: new Set(primary), unique }];
    }),
  );

  const said = new Set<string>();
  const keys = foreignKeys.filter(({ table, columns, references, referencedColumns }) => {
    const key = JSON.stringify([
      table,
      references,
      columnSet(columns),
      columnSet(referencedColumns ?? []),
    ]);
    if (said.has(key) || !known.has(table) || !known.has(references)) return false;
    said.add(key);
    return true;
  });

  // A relationship is a line without a direction, so its ends count in either order.
  const pairOf = ({ table, references }: ForeignKey): string =>
    JSON.stringify([table, references].sort());
  const between = new Map<string, number>();
  for (const key of keys) between.set(pairOf(key), (between.get(pairOf(key)) ?? 0) + 1);

  const id = ids();
  const distinct = ids();
  return keys.map((foreignKey) => {
    const { table, columns, references } = foreignKey;
    const { attributes, primary, unique } = known.get(table)!;
    const pair = pairOf(foreignKey);
    let { label } = foreignKey;
    if (label === undefined && between.get(pair)! > 1) {
      // Keys of two tables to each other can have columns of the same names.
      const wanted = `${pair} ${columns.join(', ')}`;
      label = columns.join(', ') + distinct(wanted).slice(wanted.length);
    }
    const given = foreignKey.cardinality;
    const identifying =
      given?.from !== 'many' &&
      given?.from !== 'zero-or-many' &&
      columns.every((column) => primary.has(column));
    return {
      id: id(`${references}-${table}`),
      from: references,
      to: table,
      ...(label !== undefined && { label }),
      ...(identifying && { identifying }),
      cardinality: {
        from:
          given?.from ??
          (columns.some((column) => attributes.get(column)?.optional) ? 'zero-or-one' : 'one'),
        to: given?.to ?? (unique.has(columnSet(columns)) ? 'zero-or-one' : 'zero-or-many'),
      },
    };
  });
}
