import { ApplicationRef, ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { activityDiagramEditor } from '../kinds/activity/activity-diagram-editor';
import { c4DiagramEditor } from '../kinds/c4/c4-diagram-editor';
import { classDiagramEditor } from '../kinds/class/class-diagram-editor';
import { componentDiagramEditor } from '../kinds/component/component-diagram-editor';
import { dataFlowDiagramEditor } from '../kinds/dfd/dfd-diagram-editor';
import { erDiagramEditor } from '../kinds/er/er-diagram-editor';
import { sequenceEditor } from '../kinds/sequence';
import { WalkthroughStore } from '../kinds/sequence/walkthrough-store';
import { stateDiagramEditor } from '../kinds/state/state-diagram-editor';
import { useCaseDiagramEditor } from '../kinds/use-case/use-case-diagram-editor';
import { InspectorPanel } from './inspector-panel';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

@Component({
  selector: 'cx-docked-program',
  imports: [InspectorPanel, Shell],
  template: `
    <cx-shell [dockedInspector]="docked()" />
    @if (docked()) {
      <cx-inspector-panel (reading)="read = read + 1" (editing)="edited = edited + 1" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DockedProgram {
  readonly docked = signal(true);
  read = 0;
  edited = 0;
}

const C4 = `kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
`;

const DFD = `kind: data-flow-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: external
    name: Customer
`;

/** Each kind with the text of a document and the id of one element of it. */
const KINDS: readonly [DiagramEditorKind, (() => Promise<string>) | string, string][] = [
  [classDiagramEditor, () => classDiagramEditor.samples![0]!.load(), 'classes'],
  [sequenceEditor, () => sequenceEditor.samples![0]!.load(), 'participants'],
  [erDiagramEditor, () => erDiagramEditor.samples![0]!.load(), 'entities'],
  [stateDiagramEditor, () => stateDiagramEditor.samples![0]!.load(), 'states'],
  [activityDiagramEditor, () => activityDiagramEditor.samples![0]!.load(), 'nodes'],
  [componentDiagramEditor, () => componentDiagramEditor.samples![0]!.load(), 'elements'],
  [useCaseDiagramEditor, () => useCaseDiagramEditor.samples![0]!.load(), 'elements'],
  [c4DiagramEditor, C4, 'elements'],
  [dataFlowDiagramEditor, DFD, 'elements'],
];

describe('InspectorPanel', () => {
  let fixture: ComponentFixture<DockedProgram>;
  let element: HTMLElement;
  let registry: DocumentRegistry;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(...KINDS.map(([kind]) => kind)),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(DockedProgram);
    element = fixture.nativeElement;
    document.body.append(element);
    await settle();
  });
  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  async function open(at: number) {
    const [kind, source, list] = KINDS[at]!;
    const module = await kind.load();
    const { model } = module.kind.parse(typeof source === 'string' ? source : await source());
    const shown = await registry.open(kind, { model, name: kind.label });
    await settle();
    const id = (model as Record<string, { id: string }[]>)[list]![0]!.id;
    return { shown, id };
  }

  const panel = () => element.querySelector<HTMLElement>('cx-inspector-panel')!;
  const nothing = () => panel().querySelector<HTMLElement>('.nothing')!;
  const shows = (e: Element) => getComputedStyle(e).display !== 'none';
  const select = async (shown: { injector: { get: typeof TestBed.inject } }, ids: string[]) => {
    shown.injector.get(Selection).set(ids);
    await settle();
  };

  it.each(KINDS.map(([kind], at) => [kind.label, at] as const))(
    'has the fields of the selection, and says without one that there is none: %s',
    async (_, at) => {
      const { shown, id } = await open(at);

      expect(nothing().textContent.trim()).toBe('Nothing is selected.');
      expect(shows(nothing())).toBe(true);

      await select(shown, [id]);

      expect(panel().querySelector('cx-inspector-frame input')).not.toBeNull();
      expect(shows(nothing())).toBe(false);
      // Nothing floats over the canvas.
      expect(element.querySelector('cx-shell cx-inspector-frame, .inspector')).toBeNull();
    },
  );

  it('covers no part of the canvas, unlike the floating inspector', async () => {
    const { shown, id } = await open(0);
    const controls = shown.injector.get(CanvasControls);
    const cover = vi.spyOn(controls, 'cover');

    await select(shown, [id]);

    const frames = () => cover.mock.calls.filter(([e]) => e.matches('cx-inspector-frame'));
    expect(frames()).toEqual([]);

    fixture.componentInstance.docked.set(false);
    await settle();

    expect(frames()).toHaveLength(1);
    expect(element.querySelector('.inspector cx-inspector-frame')).not.toBeNull();
  });

  it('shows the inspector of the active document, and none after the last tab', async () => {
    const first = await open(0);
    await select(first.shown, [first.id]);
    const second = await open(2);

    expect(panel().querySelector('cx-class-inspector')).toBeNull();
    expect(panel().querySelector('cx-er-inspector')).not.toBeNull();

    registry.activate(first.shown.id);
    await settle();
    expect(panel().querySelector('cx-class-inspector cx-inspector-frame')).not.toBeNull();

    registry.close(second.shown.id);
    registry.close(first.shown.id);
    await settle();
    expect(panel().textContent.trim()).toBe('Nothing is selected.');
  });

  it('shows a selected note and says when its text is to be typed', async () => {
    const { shown } = await open(0);
    shown.store.apply((model) => ({
      ...(model as object),
      annotations: [{ id: 'why', type: 'note', text: 'Why' }],
    }));
    await select(shown, ['why']);
    const text = () => panel().querySelector('cx-annotation-inspector textarea');
    expect(text()).not.toBeNull();
    expect(shows(nothing())).toBe(false);
    expect(fixture.componentInstance.edited).toBe(0);

    shown.injector.get(CanvasControls).wantField('why');
    await settle();

    expect(fixture.componentInstance.edited).toBe(1);
    expect(document.activeElement).toBe(text());
  });

  it('says when the inspector comes to show something to read', async () => {
    const { shown } = await open(1);
    expect(fixture.componentInstance.read).toBe(0);

    shown.injector.get(WalkthroughStore).start();
    await settle();

    expect(panel().querySelector('cx-walkthrough-panel')).not.toBeNull();
    expect(fixture.componentInstance.read).toBe(1);
    expect(shows(nothing())).toBe(false);
  });
});
