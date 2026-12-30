// Sequence diagrams for a program; the kind and its editor are loaded with the first document.
import type { SequenceDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { SEQUENCE_SAMPLES } from './samples';

/**
 * The editor of sequence diagrams. `id`, `label`, `filePatterns` and `imports` repeat those
 * of the kind and its importers.
 */
export const sequenceEditor: DiagramEditorKind<SequenceDiagram> = {
  id: 'sequence-diagram',
  label: 'sequence diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  imports: [
    { label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] },
    { label: 'PlantUML', patterns: ['*.puml', '*.plantuml'] },
  ],
  load: async () => (await import('./module')).sequenceModule,
  description: 'Participants and the messages between them, in order.',
  samples: SEQUENCE_SAMPLES,
};
