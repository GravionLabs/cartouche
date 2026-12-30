import {
  activityDiagramEditor,
  c4DiagramEditor,
  classDiagramEditor,
  componentDiagramEditor,
  dataFlowDiagramEditor,
  deploymentDiagramEditor,
  erDiagramEditor,
  flowchartEditor,
  mindMapEditor,
  stateDiagramEditor,
  useCaseDiagramEditor,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';

/** The kinds of diagrams of the extension: those of the web app. */
export const kinds = [
  classDiagramEditor,
  sequenceEditor,
  erDiagramEditor,
  stateDiagramEditor,
  activityDiagramEditor,
  componentDiagramEditor,
  useCaseDiagramEditor,
  deploymentDiagramEditor,
  c4DiagramEditor,
  mindMapEditor,
  flowchartEditor,
  dataFlowDiagramEditor,
];
