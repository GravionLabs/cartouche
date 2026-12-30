// The kinds of this program: registered once, here (ADR 0001).

import { c4DiagramKind } from '@gravionlabs/cartouche-c4';
import { dataFlowDiagramKind } from '@gravionlabs/cartouche-dfd';
import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { flowchartKind } from '@gravionlabs/cartouche-flowchart';
import { createKindRegistry, type KindRegistry } from '@gravionlabs/cartouche-format';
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

/** All kinds of diagrams that Cartouche knows. */
export const kindRegistry: KindRegistry = createKindRegistry([
  classDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramKind,
  erDiagramKind,
  c4DiagramKind,
  mindMapKind,
  flowchartKind,
  dataFlowDiagramKind,
]);
