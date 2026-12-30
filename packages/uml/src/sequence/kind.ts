// A module of its own: a bundle that only takes `sequenceDiagramViewKind` then leaves the reader out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { SequenceDiagramLayout } from './layout';
import { sequenceDiagramMermaidImporter } from './mermaid-read';
import type { SequenceDiagram } from './model';
import { sequenceDiagramPlantUmlImporter } from './plantuml-read';
import { sequenceDiagramViewKind } from './view-kind';

/** Sequence diagrams for the registry of a program. */
export const sequenceDiagramKind: DiagramKind<SequenceDiagram, SequenceDiagramLayout> = {
  ...sequenceDiagramViewKind,
  importers: [sequenceDiagramMermaidImporter, sequenceDiagramPlantUmlImporter],
};
