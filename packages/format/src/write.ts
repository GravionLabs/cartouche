// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram-yaml.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { stringify } from 'yaml';

/**
 * A document as text, the same bytes for the same value on every system (ADR 0002, rule 9): keys
 * in the order of the object, lists in their order, no line wrapped, one line break at the end.
 * A writer builds its objects with the keys in the order of the file and leaves out what is unset
 * with {@link omitUnset}.
 */
export function writeYaml(document: object): string {
  // An object used twice is written twice, never as an anchor and an alias.
  return stringify(document, { lineWidth: 0, aliasDuplicateObjects: false });
}

/**
 * The object without its unset and empty fields: `undefined`, `''`, `[]` and `{}`. `false` and `0`
 * stay. For the optional fields of a document; the order of the rest is kept.
 */
export function omitUnset<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => !isEmpty(v))) as Partial<T>;
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return typeof value === 'object' && value !== null && Object.keys(value).length === 0;
}
