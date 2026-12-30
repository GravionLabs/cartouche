import type { DataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { DFD_SAMPLES } from './samples';

/**
 * The editor of data flow diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const dataFlowDiagramEditor: DiagramEditorKind<DataFlowDiagram> = {
  id: 'data-flow-diagram',
  label: 'Data flow diagram',
  filePatterns: ['*.dfd.yaml', '*.dfd.json'],
  load: () => import('./dfd-diagram-module').then((m) => m.dfdDiagramModule),
  description:
    'Where data comes from, is worked on and rests, and the trust boundaries it crosses.',
  samples: DFD_SAMPLES,
};
