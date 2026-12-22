import type { Cardinality } from '@gravionlabs/cartouche-er';

/** Each cardinality in words. */
export const CARDINALITY_TEXTS: Readonly<Record<Cardinality, string>> = {
  one: 'exactly one',
  'zero-or-one': 'zero or one',
  many: 'one or many',
  'zero-or-many': 'zero or many',
};
