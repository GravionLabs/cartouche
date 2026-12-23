// The kinds of this program: registered once, here (ADR 0001).

import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { createKindRegistry, type KindRegistry } from '@gravionlabs/cartouche-format';
import {
  activityDiagramKind,
  classDiagramKind,
  componentDiagramKind,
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
  erDiagramKind,
]);
