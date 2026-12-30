// Every kind whose model has notes and frames (ADR 0975) shows them on its canvas.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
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

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const EDITORS: readonly DiagramEditorKind[] = [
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
] as readonly DiagramEditorKind[];

describe('notes and frames on the canvas of every kind that has them', () => {
  let element: HTMLElement | undefined;

  afterEach(() => element?.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  it.each(EDITORS.map((editor) => [editor.label, editor] as const))('%s', async (_, editor) => {
    const { kind } = await editor.load();
    const support = kind.annotations;
    // A kind without them has nothing to show, and nothing is missed.
    if (!support) return;
    const { model } = kind.parse(await editor.samples![0]!.load());
    const [first, second] = support.targets(model);
    const annotated = support.replace(model, [
      { id: 'test-note', type: 'note', text: 'Because', to: first! },
      { id: 'test-frame', type: 'frame', name: 'Phase 1', around: [first!, second!] },
    ]);
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
    });
    element = TestBed.createComponent(Shell).nativeElement as HTMLElement;
    document.body.append(element);
    await settle();
    await TestBed.inject(DocumentRegistry).open(editor, { model: annotated, name: 'Annotated' });
    await settle();

    const label = (selector: string) =>
      element!.querySelector(selector)?.getAttribute('aria-label');
    // By its name, not by its id.
    expect(label('.cx-note')).toMatch(/^Note on .+: Because$/);
    expect(label('.cx-note')).not.toContain(`on ${first}:`);
    expect(label('.cx-frame')).toMatch(/^Frame Phase 1, around .+; .+$/);
  });
});
