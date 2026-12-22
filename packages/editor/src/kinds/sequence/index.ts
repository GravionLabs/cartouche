// Sequence diagrams for a program: the kind now, its editor when the first document is made.
import { sequenceDiagramKind, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';

export const sequenceEditor: DiagramEditorKind<SequenceDiagram> = {
  kind: sequenceDiagramKind,
  load: async () => (await import('./module')).sequenceModule,
  description: 'Participants and the messages between them, in order.',
};
