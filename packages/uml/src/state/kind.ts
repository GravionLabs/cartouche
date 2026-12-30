// A module of its own: a bundle that only takes `stateDiagramViewKind` then leaves the reader and `part` out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { StateDiagramLayout } from './layout';
import { stateDiagramMermaidImporter } from './mermaid-read';
import type { StateDiagram } from './model';
import { stateDiagramPart } from './part';
import { stateDiagramViewKind } from './view-kind';

/** State diagrams as a kind. */
export const stateDiagramKind: DiagramKind<StateDiagram, StateDiagramLayout> = {
  ...stateDiagramViewKind,
  part: stateDiagramPart,
  importers: [stateDiagramMermaidImporter],
};
