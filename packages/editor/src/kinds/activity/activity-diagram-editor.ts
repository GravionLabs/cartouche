import type { ActivityDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { ACTIVITY_SAMPLES } from './samples';

/**
 * The editor of activity diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const activityDiagramEditor: DiagramEditorKind<ActivityDiagram> = {
  id: 'activity-diagram',
  label: 'activity diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  load: () => import('./activity-diagram-module').then((m) => m.activityDiagramModule),
  description: 'Actions, decisions and parallel paths of a flow of work.',
  samples: ACTIVITY_SAMPLES,
};
