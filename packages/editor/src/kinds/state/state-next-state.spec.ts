// The state added where a transition was let go on the empty canvas.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type StateDiagram,
  layoutStateDiagram,
  parseStateDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { stateDiagramEditor } from './state-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: state-diagram
version: 1
name: Order
states:
  - { id: check, name: Check, position: { x: 0, y: 0 } }
  - { id: active, name: Active }
  - { id: idle, name: Idle, parent: active, position: { x: 300, y: 80 } }
  - { id: done, type: final, position: { x: 48, y: 300 } }
transitions:
  - { id: go, from: check, to: idle }
`;

describe('a transition let go on the empty canvas of a state diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(stateDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    await settle();
    opened = await TestBed.inject(DocumentRegistry).open(stateDiagramEditor, {
      model: parseStateDiagram(SAMPLE),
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
  const model = () => opened.store.model() as StateDiagram;
  const said = () =>
    [...element.querySelectorAll('cx-state-canvas .announcement')]
      .map((region) => region.textContent)
      .join('');
  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const labels = () => entries().map((entry) => entry.textContent!.trim());
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');
  /** Far below everything, on the empty canvas. */
  const letGo = (sourceId: string, at = { x: 600, y: 600 }) =>
    canvas().lineLetGo.emit({ sourceId, at, point: { x: 100, y: 100 } });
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

  it('asks which state to add, and names it in the same step of undo', async () => {
    const before = model();

    letGo('check');
    await until(() => expect(entries()).not.toEqual([]));
    expect(labels()).toEqual(['State', 'Choice', 'Fork', 'End']);
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe('State'));
    expect(model()).toBe(before);
    await choose('State');

    const added = model().states.at(-1)!;
    expect(added).toMatchObject({ type: 'state', name: 'State' });
    expect(added.parent).toBeUndefined();
    expect(model().transitions.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('State added after Check. Type its name, then press Enter.');

    await name('Packed');
    expect(model().states.at(-1)!.name).toBe('Packed');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it.each([
    ['Choice', 'choice'],
    ['Fork', 'fork'],
    ['End', 'final'],
  ])('adds %s, which has no name, and says so', async (label, type) => {
    letGo('check');
    await choose(label);

    expect(model().states.at(-1)!.type).toBe(type);
    // Out of the state it comes from, the transition is expected to have a text.
    expect(said()).toBe(`${label} added after Check. Type its text, then press Enter.`);
    await until(() => expect(field()?.getAttribute('aria-label')).toBe('Trigger [guard] / action'));
  });

  it('opens no menu for a transition from an end, and says why', async () => {
    letGo('done');
    await settle();

    expect(entries()).toEqual([]);
    expect(said()).toBe('No transition from End: nothing leads out of an end');
  });

  it('opens no menu on a state with others inside', async () => {
    const before = model();
    const { x, y, width, height } = layoutStateDiagram(before).elements.get('active')!;

    letGo('check', { x: x + width - 2, y: y + height - 2 });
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
          const diagram = current as StateDiagram;
          return { ...diagram, states: diagram.states.filter(({ id }) => id !== 'check') };
        });
      }
      const before = model();
      await choose('State');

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
    await choose('State');

    const added = model().states.at(-1)!;
    expect(added).toMatchObject({ type: 'state' });
    expect(model().transitions.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('State added after Check. Type its name, then press Enter.');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds the chosen type without a line after Shift+N on an end, and says so', async () => {
    const before = model().transitions;

    await shiftN('done');
    await choose('State');

    expect(model().states.at(-1)).toMatchObject({ type: 'state' });
    expect(model().transitions).toEqual(before);
    expect(said()).toBe(
      'State added beside End, without a line: nothing leads out of an end. ' +
        'Type its name, then press Enter.',
    );
  });

  it('opens no menu with Shift+N while locked', async () => {
    opened.store.lock();

    await shiftN('check');

    expect(entries()).toEqual([]);
  });

  it('offers no end for inserting, and names the node put into the line', async () => {
    opened.injector.get(Selection).set(['go']);
    await settle();
    await until(() => expect(element.querySelector('button.cx-line-insert')).not.toBeNull());

    element.querySelector<HTMLButtonElement>('button.cx-line-insert')!.click();
    await until(() => expect(entries()).not.toEqual([]));
    expect(entries().map((entry) => entry.textContent!.trim())).toEqual([
      'State',
      'Choice',
      'Fork',
    ]);
    await choose('State');

    const added = model().states.at(-1)!;
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
  });
});
