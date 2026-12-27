import type { C4Diagram } from '@gravionlabs/cartouche-c4';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { C4_SAMPLES } from './samples';

/**
 * The editor of C4 diagrams. Its components and the functions of the kind are a chunk that is loaded
 * with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const c4DiagramEditor: DiagramEditorKind<C4Diagram> = {
  id: 'c4-diagram',
  label: 'C4 diagram',
  filePatterns: ['*.c4.yaml', '*.c4.json'],
  load: () => import('./c4-diagram-module').then((m) => m.c4DiagramModule),
  description: 'Persons, software systems and containers, and the boundaries around them.',
  samples: C4_SAMPLES,
};
