import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { c4DiagramEditor } from './c4/c4-diagram-editor';
import { classDiagramEditor } from './class/class-diagram-editor';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { dataFlowDiagramEditor } from './dfd/dfd-diagram-editor';
import { erDiagramEditor } from './er/er-diagram-editor';
import { flowchartEditor } from './flowchart/flowchart-editor';
import { mindMapEditor } from './mindmap/mindmap-editor';
import { sequenceEditor } from './sequence';
import { stateDiagramEditor } from './state/state-diagram-editor';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

describe('the formats an editor names', () => {
  it.each([
    activityDiagramEditor,
    c4DiagramEditor,
    classDiagramEditor,
    componentDiagramEditor,
    dataFlowDiagramEditor,
    deploymentDiagramEditor,
    erDiagramEditor,
    flowchartEditor,
    mindMapEditor,
    sequenceEditor,
    stateDiagramEditor,
    useCaseDiagramEditor,
  ])('are those of the importers of the $label', async (editor) => {
    const { kind } = await editor.load();

    // Import and Open offer a file to the importers only when the editor names its format.
    expect(editor.imports ?? []).toEqual(
      (kind.importers ?? []).map(({ label, filePatterns }) => ({ label, patterns: filePatterns })),
    );
  });
});
