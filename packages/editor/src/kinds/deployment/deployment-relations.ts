// How the legend shows the kinds of relations.
import { CLASS_MARKERS } from '@gravionlabs/cartouche-uml';
import type { LegendRow } from '../relation-legend';
import { RELATION_TEXTS } from './deployment-texts';

const arrow = CLASS_MARKERS.arrow;

export const DEPLOYMENT_LEGEND_ROWS: readonly LegendRow[] = [
  {
    kind: 'communication-path',
    name: RELATION_TEXTS['communication-path'],
    line: 'M1 7H63',
    ends: [],
  },
  {
    kind: 'depends-on',
    name: RELATION_TEXTS['depends-on'],
    line: 'M1 7H63',
    dashed: true,
    ends: [
      {
        name: 'arrow',
        fill: arrow.fill,
        path: arrow.path,
        transform: `translate(${63 - arrow.refX} ${7 - arrow.refY})`,
      },
    ],
  },
];
