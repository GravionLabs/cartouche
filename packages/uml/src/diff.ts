// What the comparisons of all UML kinds share.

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

/** Equal for equal values, whatever the order of their fields. */
export function content(value: unknown): string {
  return JSON.stringify(value, (_, held: unknown) =>
    held && typeof held === 'object' && !Array.isArray(held)
      ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1)))
      : held,
  );
}
