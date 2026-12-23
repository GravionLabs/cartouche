// How the choice and the legend show the kinds of relations.
import { USE_CASE_MARKERS, type UseCaseRelationKind } from '@gravionlabs/cartouche-uml';
import type { LegendRow } from '../relation-legend';
import { RELATION_TEXTS } from './use-case-texts';

/** What a relation between two use cases says, in words that name which does what. */
export const relationMeaning = (kind: UseCaseRelationKind, from: string, to: string): string =>
  ({
    association: `${from} takes part in ${to}`,
    include: `${from} includes ${to}`,
    extend: `${from} extends ${to}`,
    generalization: `${from} is a special kind of ${to}`,
  })[kind];

const { arrow, triangle } = USE_CASE_MARKERS;

const end = (name: string, marker: typeof arrow | typeof triangle) => ({
  name,
  fill: marker.fill,
  path: marker.path,
  transform: `translate(${63 - marker.refX} ${7 - marker.refY})`,
});

export const USE_CASE_LEGEND_ROWS: readonly LegendRow[] = [
  { kind: 'association', name: RELATION_TEXTS.association, line: 'M1 7H63', ends: [] },
  // The same line; the text at it tells the two apart.
  ...(['include', 'extend'] as const).map((kind) => ({
    kind,
    name: `${RELATION_TEXTS[kind]} «${kind}»`,
    line: 'M1 7H63',
    dashed: true,
    ends: [end('arrow', arrow)],
  })),
  {
    kind: 'generalization',
    name: RELATION_TEXTS.generalization,
    line: `M1 7H${63 - triangle.refX}`,
    ends: [end('triangle', triangle)],
  },
];
