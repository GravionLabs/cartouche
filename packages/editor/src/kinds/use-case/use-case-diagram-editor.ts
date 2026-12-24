import type { UseCaseDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { USE_CASE_SAMPLES } from './samples';

/**
 * The editor of use case diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const useCaseDiagramEditor: DiagramEditorKind<UseCaseDiagram> = {
  id: 'use-case-diagram',
  label: 'use case diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  load: () => import('./use-case-diagram-module').then((m) => m.useCaseDiagramModule),
  description: 'Actors and what they do with a system.',
  samples: USE_CASE_SAMPLES,
};
