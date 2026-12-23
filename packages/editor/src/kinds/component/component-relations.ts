// How the choice and the legend show the kinds of relations.
import { CLASS_MARKERS, COMPONENT_CARD } from '@gravionlabs/cartouche-uml';
import type { LegendRow } from '../relation-legend';
import { RELATION_TEXTS } from './component-texts';

/** The circle of an interface in the legend, and the half circle around it, as large as fits. */
const SOCKET = 6;
const CIRCLE = (SOCKET * COMPONENT_CARD.radius) / COMPONENT_CARD.socket;
const MIDDLE = 63 - SOCKET;

const circle = {
  name: 'interface',
  fill: 'hollow',
  path: `M${MIDDLE - CIRCLE} 7a${CIRCLE} ${CIRCLE} 0 1 0 ${2 * CIRCLE} 0a${CIRCLE} ${CIRCLE} 0 1 0 ${-2 * CIRCLE} 0`,
} as const;

const arrow = CLASS_MARKERS.arrow;

export const COMPONENT_LEGEND_ROWS: readonly LegendRow[] = [
  {
    kind: 'provides',
    name: RELATION_TEXTS.provides,
    line: `M1 7H${MIDDLE - CIRCLE}`,
    ends: [circle],
  },
  {
    kind: 'requires',
    name: RELATION_TEXTS.requires,
    line: `M1 7H${MIDDLE - SOCKET}`,
    // Open towards the line.
    ends: [
      {
        name: 'socket',
        fill: 'none',
        path: `M${MIDDLE} ${7 + SOCKET}A${SOCKET} ${SOCKET} 0 0 1 ${MIDDLE} ${7 - SOCKET}`,
      },
      circle,
    ],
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
