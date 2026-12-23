import type { ComponentDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { COMPONENT_SAMPLES } from './samples';

/**
 * The editor of component diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const componentDiagramEditor: DiagramEditorKind<ComponentDiagram> = {
  id: 'component-diagram',
  label: 'component diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  load: () => import('./component-diagram-module').then((m) => m.componentDiagramModule),
  description: 'Components, packages and interfaces, and what depends on what.',
  samples: COMPONENT_SAMPLES,
};
