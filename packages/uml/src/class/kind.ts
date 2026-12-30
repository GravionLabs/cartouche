// A module of its own: a bundle that only takes `classDiagramViewKind` then leaves the readers out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { ClassDiagramLayout } from './layout';
import { classDiagramMermaidImporter } from './mermaid-read';
import type { ClassDiagram } from './model';
import { classDiagramPlantUmlImporter } from './plantuml-read';
import { classDiagramViewKind } from './view-kind';

/** Class diagrams for the registry of a program. */
export const classDiagramKind: DiagramKind<ClassDiagram, ClassDiagramLayout> = {
  ...classDiagramViewKind,
  importers: [classDiagramMermaidImporter, classDiagramPlantUmlImporter],
};
