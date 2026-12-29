// What the comparisons of all kinds of diagrams share.

import type { ElementChange, FieldChange } from '@gravionlabs/cartouche-format';

/** The fields by name, each with its value; `undefined` for one that is not set. */
export type Fields = Readonly<Record<string, unknown>>;

/** The fields whose values differ, in the order of `from`. */
export function fieldChanges(from: Fields, to: Fields): FieldChange[] {
  return Object.keys({ ...from, ...to }).flatMap((field) => {
    const before = from[field] ?? null;
    const after = to[field] ?? null;
    return content(before) === content(after) ? [] : [{ field, old: before, new: after }];
  });
}

/** A `changed` entry, or none when no field differs. */
export function changed(
  element: string,
  name: string,
  id: string | undefined,
  fields: readonly FieldChange[],
): ElementChange[] {
  if (fields.length === 0) return [];
  return [{ change: 'changed', element, name, ...(id !== undefined && { id }), fields }];
}

export interface Pairs<T> {
  readonly removed: readonly T[];
  readonly added: readonly T[];
  readonly kept: readonly (readonly [T, T])[];
}

/** Pairs the old and new values with the same key, those with a repeated key in their order. */
export function pair<T>(from: readonly T[], to: readonly T[], key: (value: T) => string): Pairs<T> {
  const open = new Map<string, T[]>();
  for (const value of to) open.set(key(value), [...(open.get(key(value)) ?? []), value]);
  const removed: T[] = [];
  const kept: (readonly [T, T])[] = [];
  const taken = new Set<T>();
  for (const old of from) {
    const now = open.get(key(old))?.shift();
    if (now === undefined) removed.push(old);
    else {
      kept.push([old, now]);
      taken.add(now);
    }
  }
  return { removed, added: to.filter((value) => !taken.has(value)), kept };
}

/**
 * The `order` field of the fewest entries that have to move to get from the old order to the new
 * one, by their index in `indexes`: pairs of old and new index. It names the entry that stayed which
 * the moved one follows, in the old and in the new order. Places would not do: added and removed
 * siblings shift them too, so a moved entry can have the same one twice.
 */
export function reordered(
  indexes: readonly (readonly number[])[],
  names: readonly string[],
): Map<number, FieldChange[]> {
  const byOld = indexes.map((_, i) => i).sort((a, b) => indexes[a]![0]! - indexes[b]![0]!);
  // The longest run that keeps its order stays; the others moved.
  const runs: number[][] = [];
  byOld.forEach((i, at) => {
    let best: number[] = [];
    for (let j = 0; j < at; j++) {
      const run = runs[j]!;
      if (indexes[byOld[j]!]![1]! < indexes[i]![1]! && run.length > best.length) best = run;
    }
    runs.push([...best, i]);
  });
  const stay = new Set(runs.reduce((a, b) => (b.length > a.length ? b : a), []));
  /** The last entry that stayed before this one, in the old (0) or the new (1) order. */
  const follows = (i: number, side: 0 | 1) =>
    [...stay]
      .filter((other) => indexes[other]![side]! < indexes[i]![side]!)
      .sort((a, b) => indexes[b]![side]! - indexes[a]![side]!)[0];
  const words = (i: number | undefined) => (i === undefined ? 'first' : `after ${names[i]!}`);
  return new Map(
    byOld
      .filter((i) => !stay.has(i))
      .map((i) => {
        // Never the same entry: else the moved one could have stayed between the same two.
        const old = words(follows(i, 0));
        const next = follows(i, 1);
        // Another entry with the same name.
        const now = words(next) === old ? `after another ${names[next!]!}` : words(next);
        return [i, [{ field: 'order', old, new: now }]];
      }),
  );
}

/**
 * The new list with what was removed from the old one put back where it was: after the entry that
 * both have and that it followed. `kept` gives the entry of the new list that an old one is now,
 * `removed` the entry to put back; both are `undefined` for what is neither.
 */
export function merge<T, O = T>(
  now: readonly T[],
  old: readonly O[],
  kept: (value: O) => T | undefined,
  removed: (value: O) => T | undefined,
): T[] {
  const result = [...now];
  let at = 0;
  for (const value of old) {
    const stays = kept(value);
    if (stays !== undefined && result.includes(stays)) {
      at = result.indexOf(stays) + 1;
      continue;
    }
    const back = removed(value);
    if (back !== undefined) result.splice(at++, 0, back);
  }
  return result;
}

/** Equal for equal values, whatever the order of their fields. */
export function content(value: unknown): string {
  return JSON.stringify(value, (_, held: unknown) =>
    held && typeof held === 'object' && !Array.isArray(held)
      ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1)))
      : held,
  );
}
