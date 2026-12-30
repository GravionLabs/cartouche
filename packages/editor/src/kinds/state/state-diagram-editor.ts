import type { StateDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { STATE_SAMPLES } from './samples';

/**
 * The editor of state diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label`, `filePatterns` and `imports` repeat those of
 * the kind and its importers.
 */
export const stateDiagramEditor: DiagramEditorKind<StateDiagram> = {
  id: 'state-diagram',
  label: 'state diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  imports: [{ label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] }],
  load: () => import('./state-diagram-module').then((m) => m.stateDiagramModule),
  description: 'States, what is done in them and the transitions between them.',
  samples: STATE_SAMPLES,
};
