import type { ErDiagram } from '@gravionlabs/cartouche-er';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { ER_SAMPLES } from './samples';

/**
 * The editor of entity-relationship diagrams. Its components and the functions of the kind are a
 * chunk that is loaded with the first document; `id`, `label` and `filePatterns` repeat those of
 * the kind, `importPatterns` those of its importers.
 */
export const erDiagramEditor: DiagramEditorKind<ErDiagram> = {
  id: 'er-diagram',
  label: 'entity-relationship diagram',
  filePatterns: ['*.er.yaml', '*.er.json'],
  importPatterns: ['*.mmd', '*.mermaid', '*.sql', '*.dbml'],
  load: () => import('./er-diagram-module').then((m) => m.erDiagramModule),
  description: 'Entities, their attributes and the relationships between them.',
  samples: ER_SAMPLES,
};
