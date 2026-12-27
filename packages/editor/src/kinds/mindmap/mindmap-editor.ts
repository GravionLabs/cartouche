import type { MindMap } from '@gravionlabs/cartouche-mindmap';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { MINDMAP_SAMPLES } from './samples';

/**
 * The editor of mind maps. Its components and the functions of the kind are a chunk that is loaded
 * with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const mindMapEditor: DiagramEditorKind<MindMap> = {
  id: 'mindmap',
  label: 'Mind map',
  filePatterns: ['*.mindmap.yaml', '*.mindmap.json'],
  load: () => import('./mindmap-module').then((m) => m.mindMapModule),
  description: 'A topic in the middle and the branches of ideas around it.',
  samples: MINDMAP_SAMPLES,
};
