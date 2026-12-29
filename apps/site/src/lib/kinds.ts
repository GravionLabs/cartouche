// The kinds of this program: registered once, here (ADR 0001).

import { c4DiagramKind } from '@gravionlabs/cartouche-c4';
import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { flowchartKind } from '@gravionlabs/cartouche-flowchart';
import { mindMapKind } from '@gravionlabs/cartouche-mindmap';
import {
  activityDiagramKind,
  classDiagramKind,
  componentDiagramKind,
  deploymentDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

export {
  activityDiagramKind,
  c4DiagramKind,
  classDiagramKind,
  componentDiagramKind,
  deploymentDiagramKind,
  erDiagramKind,
  flowchartKind,
  mindMapKind,
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
};

/** The example of `docs/examples` that is drawn for each kind, and how its pictures are called. */
export const EXAMPLES = [
  { file: 'order-domain.uml.yaml', kind: classDiagramKind, alt: 'A class diagram of orders' },
  { file: 'place-order.uml.yaml', kind: sequenceDiagramKind, alt: 'How an order is placed' },
] as const;
