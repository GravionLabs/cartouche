import {
  activityDiagramEditor,
  c4DiagramEditor,
  classDiagramEditor,
  componentDiagramEditor,
  dataFlowDiagramEditor,
  deploymentDiagramEditor,
  type DiagramEditorKind,
  erDiagramEditor,
  flowchartEditor,
  mindMapEditor,
  stateDiagramEditor,
  useCaseDiagramEditor,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';
import { loadStylesheet } from './load-stylesheet';

/** A kind with a canvas, whose styles (`canvas.css`, see `angular.json`) come with its chunk. */
function withCanvasStyles<T>(editor: DiagramEditorKind<T>): DiagramEditorKind<T> {
  return {
    ...editor,
    load: () =>
      Promise.all([editor.load(), loadStylesheet('canvas.css')]).then(([module]) => module),
  };
}

/** The kinds of diagrams of the web app. */
export const kinds = [
  withCanvasStyles(classDiagramEditor),
  withCanvasStyles(sequenceEditor),
  withCanvasStyles(erDiagramEditor),
  withCanvasStyles(stateDiagramEditor),
  withCanvasStyles(activityDiagramEditor),
  withCanvasStyles(componentDiagramEditor),
  withCanvasStyles(useCaseDiagramEditor),
  withCanvasStyles(deploymentDiagramEditor),
  withCanvasStyles(c4DiagramEditor),
  withCanvasStyles(dataFlowDiagramEditor),
  withCanvasStyles(mindMapEditor),
  withCanvasStyles(flowchartEditor),
];
