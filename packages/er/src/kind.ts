// A module of its own: a bundle that only takes `erDiagramViewKind` then leaves the readers out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { ErDiagramLayout } from './layout';
import { erDiagramDbmlImporter } from './dbml-read';
import { erDiagramMermaidImporter } from './mermaid-read';
import type { ErDiagram } from './model';
import { erDiagramSqlImporter } from './sql-read';
import { erDiagramViewKind } from './view-kind';

/** What entity-relationship diagrams offer of their kind. */
export const erDiagramKind: DiagramKind<ErDiagram, ErDiagramLayout> = {
  ...erDiagramViewKind,
  importers: [erDiagramMermaidImporter, erDiagramSqlImporter, erDiagramDbmlImporter],
};
