import type { DeploymentDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { DEPLOYMENT_SAMPLES } from './samples';

/**
 * The editor of deployment diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label`, `filePatterns` and `imports` repeat those of
 * the kind and its importers.
 */
export const deploymentDiagramEditor: DiagramEditorKind<DeploymentDiagram> = {
  id: 'deployment-diagram',
  label: 'deployment diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  imports: [
    {
      label: 'Docker Compose',
      patterns: ['*compose.yaml', '*compose.yml', '*compose.*.yaml', '*compose.*.yml'],
    },
  ],
  load: () => import('./deployment-diagram-module').then((m) => m.deploymentDiagramModule),
  description: 'Nodes and the artifacts deployed onto them.',
  samples: DEPLOYMENT_SAMPLES,
};
