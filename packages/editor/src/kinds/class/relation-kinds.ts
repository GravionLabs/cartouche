import {
  CLASS_MARKERS,
  CLASS_RELATION_STYLES,
  RELATION_KINDS,
  type RelationKind,
} from '@gravionlabs/cartouche-uml';
import type { RelationOption } from '../relation-choice';
import type { LegendRow } from '../relation-legend';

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

/** The kinds to choose from, association first. */
export const RELATION_OPTIONS: readonly RelationOption<RelationKind>[] = RELATION_KINDS.map(
  (kind) => ({ kind, ...RELATION_KIND_TEXTS[kind] }),
);

export const RELATION_LEGEND_ROWS: readonly LegendRow[] = RELATION_KINDS.map((kind) => {
  const { start, end, dashed } = CLASS_RELATION_STYLES[kind];
  const ends = [
    { name: start, x: 1 },
    { name: end, x: 63 },
  ].flatMap(({ name, x }) => {
    if (!name) return [];
    const { refX, refY, path, fill } = CLASS_MARKERS[name];
    return [{ name, path, fill, transform: `translate(${x - refX} ${7 - refY})` }];
  });
  // The line stops where an end begins, so that none shows through an open one.
  const from = start ? CLASS_MARKERS[start].width - 1 : 1;
  const to = end && CLASS_MARKERS[end].fill !== 'none' ? 64 - CLASS_MARKERS[end].width : 63;
  return { kind, name: RELATION_KIND_TEXTS[kind].name, line: `M${from} 7H${to}`, ends, dashed };
});
