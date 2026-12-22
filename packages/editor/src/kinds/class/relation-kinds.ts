import type { RelationKind } from '@gravionlabs/cartouche-uml';

/** What each kind of relation is called and means, for the choice and the legend. */
export const RELATION_KIND_TEXTS: Readonly<
  Record<RelationKind, { readonly name: string; readonly meaning: string }>
> = {
  association: { name: 'Association', meaning: 'knows the other' },
  dependency: { name: 'Dependency', meaning: 'uses the other' },
  inheritance: { name: 'Inheritance', meaning: 'is a kind of the other' },
  aggregation: { name: 'Aggregation', meaning: 'has parts that live on without it' },
  composition: { name: 'Composition', meaning: 'owns parts that end with it' },
  realization: { name: 'Realization', meaning: 'implements the interface' },
};
