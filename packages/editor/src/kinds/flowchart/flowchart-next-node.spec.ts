// The node added where a line was let go on the empty canvas.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type Flowchart, layoutFlowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { flowchartEditor } from './flowchart-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - { id: check, text: Check, position: { x: 0, y: 0 } }
  - { id: team, type: group, text: Team }
  - { id: ship, text: Ship, parent: team, position: { x: 300, y: 80 } }
  - { id: spare, type: group, text: Spare, position: { x: 0, y: 300 } }
  - { id: end, shape: terminator, text: Over, position: { x: 600, y: 0 } }
lines:
  - { id: over, from: ship, to: end }
  - { id: go, from: check, to: ship }
`;

describe('a line let go on the empty canvas of a flowchart', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(flowchartEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    await settle();
    opened = await TestBed.inject(DocumentRegistry).open(flowchartEditor, {
      model: parseFlowchart(SAMPLE),
      name: 'Order',
    });
    await settle();
    await drawn();
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  const drawn = () => until(() => expect(canvas().shown()).toBe(true));
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = () => opened.store.model() as Flowchart;
  const said = () =>
    [...element.querySelectorAll('cx-flowchart-canvas .announcement')]
      .map((region) => region.textContent)
      .join('');
  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const labels = () => entries().map((entry) => entry.textContent!.trim());
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');
  /** Far below everything, on the empty canvas. */
  const letGo = (sourceId: string, at = { x: 600, y: 600 }) =>
    canvas().lineLetGo.emit({ sourceId, at, point: { x: 100, y: 100 } });
  const middleOf = (id: string) => {
    const { x, y, width, height } = layoutFlowchart(model()).elements.get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  async function choose(label: string): Promise<void> {
    await until(() => expect(entries()).not.toEqual([]));
    entries()
      .find((entry) => entry.textContent!.trim() === label)!
      .click();
    await settle();
  }
  async function name(text: string): Promise<void> {
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
    field()!.value = text;
    field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  }

  it('asks which shape to add, and names it in the same step of undo', async () => {
    const before = model();

    letGo('check');
    await until(() => expect(entries()).not.toEqual([]));
    expect(labels()).toEqual([
      'Process',
      'Decision',
      'Terminator',
      'Input or output',
      'Database',
      'Subprocess',
      'Circle',
    ]);
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe('Process'));
    expect(model()).toBe(before);
    await choose('Process');

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ type: 'node', text: 'Process' });
    // The most common shape is stored as none.
    expect(added.shape).toBeUndefined();
    expect(added.parent).toBeUndefined();
    expect(model().lines.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Process added after Check. Type its name, then press Enter.');

    await name('Pack');
    expect(model().nodes.at(-1)!.text).toBe('Pack');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('puts another shape into renaming too', async () => {
    letGo('check');
    await choose('Circle');

    expect(model().nodes.at(-1)!.shape).toBe('circle');
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
  });

  it.each(['team', 'spare'])('opens no menu on the group %s', async (group) => {
    const before = model();

    letGo('check', middleOf(group));
    await settle();

    expect(entries()).toEqual([]);
    expect(said()).toBe('');
    expect(model()).toBe(before);
  });

  it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    letGo('check');
    await settle();

    expect(entries()).toEqual([]);
    expect(said()).toBe('');
  });

  it.each(['view mode', 'locked', 'without the source'])(
    'adds nothing when the document is %s by the time of the choice',
    async (state) => {
      letGo('check');
      await until(() => expect(entries()).not.toEqual([]));
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else if (state === 'locked') opened.store.lock();
      else {
        opened.store.apply((current) => {
          const diagram = current as Flowchart;
          return { ...diagram, nodes: diagram.nodes.filter(({ id }) => id !== 'check') };
        });
      }
      const before = model();
      await choose('Process');

      expect(model()).toBe(before);
      expect(said()).toBe('');
    },
  );

  async function shiftN(selected: string): Promise<void> {
    opened.injector.get(Selection).set([selected]);
    await settle();
    const event = { key: 'N', shiftKey: true, bubbles: true, cancelable: true };
    element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keydown', event));
    await settle();
  }

  it('asks for the type with Shift+N, and adds it after the selected one in one step', async () => {
    const before = model();

    await shiftN('check');
    await choose('Decision');

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ shape: 'decision' });
    expect(model().lines.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Decision added after Check. Type its name, then press Enter.');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds the chosen type without a line after Shift+N on an end, and says so', async () => {
    const before = model().lines;

    await shiftN('end');
    await choose('Decision');

    expect(model().nodes.at(-1)).toMatchObject({ shape: 'decision' });
    expect(model().lines).toEqual(before);
    expect(said()).toBe(
      'Decision added beside Over, without a line: nothing leads out of an end. ' +
        'Type its name, then press Enter.',
    );
  });

  it('opens no menu with Shift+N while locked', async () => {
    opened.store.lock();

    await shiftN('check');

    expect(entries()).toEqual([]);
  });
});
