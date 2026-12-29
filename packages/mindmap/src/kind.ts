import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { MindMapLayout } from './layout';
import { mindMapMermaidImporter } from './mermaid-read';
import type { MindMap } from './model';
import { mindMapViewKind } from './view-kind';

/** The kind of mind maps. */
export const mindMapKind: DiagramKind<MindMap, MindMapLayout> = {
  ...mindMapViewKind,
  importers: [mindMapMermaidImporter],
};
