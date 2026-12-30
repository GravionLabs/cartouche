import type { Flowchart } from '@gravionlabs/cartouche-flowchart';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { FLOWCHART_SAMPLES } from './samples';

/**
 * The editor of flowcharts. Its components and the functions of the kind are a chunk that is loaded
 * with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const flowchartEditor: DiagramEditorKind<Flowchart> = {
  id: 'flowchart',
  label: 'flowchart',
  filePatterns: ['*.flow.yaml', '*.flow.json'],
  imports: [{ label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] }],
  load: () => import('./flowchart-module').then((m) => m.flowchartModule),
  description: 'Steps, decisions and the ways between them.',
  samples: FLOWCHART_SAMPLES,
};
