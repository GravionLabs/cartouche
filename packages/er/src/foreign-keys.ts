// Turns tables with foreign keys into relationships. It knows no format that tables are read from.

import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import type { Entity, Relationship } from './model';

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
}

/** The same columns in any order give the same text. */
const columnSet = (columns: readonly string[]): string =>
  JSON.stringify([...new Set(columns)].sort());

/**
 * A relationship for each foreign key, from the named table to the one that has the key. A key that
 * is said twice gives one, and a key of or to a table that is not among `tables` none. Where two
 * relationships have the same ends, their columns are their labels.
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
  const keys = foreignKeys.filter(({ table, columns, references }) => {
    const key = JSON.stringify([table, references, columnSet(columns)]);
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
    let label: string | undefined;
    if (between.get(pair)! > 1) {
      // Keys of two tables to each other can have columns of the same names.
      const wanted = `${pair} ${columns.join(', ')}`;
      label = columns.join(', ') + distinct(wanted).slice(wanted.length);
    }
    const identifying = columns.every((column) => primary.has(column));
    return {
      id: id(`${references}-${table}`),
      from: references,
      to: table,
      ...(label !== undefined && { label }),
      ...(identifying && { identifying }),
      cardinality: {
        from: columns.some((column) => attributes.get(column)?.optional) ? 'zero-or-one' : 'one',
        to: unique.has(columnSet(columns)) ? 'zero-or-one' : 'zero-or-many',
      },
    };
  });
}
