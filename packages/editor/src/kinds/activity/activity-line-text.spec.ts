// The field for the guard that opens by itself for a new flow out of a decision.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ActivityDiagram, parseActivityDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { activityDiagramEditor } from './activity-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: start, type: initial }
  - { id: check, name: Check }
  - { id: paid, type: decision, name: Paid? }
  - { id: split, type: fork }
  - { id: ship, name: Ship }
`;

describe('the guard of a new line in an activity diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(activityDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    await settle();
    opened = await TestBed.inject(DocumentRegistry).open(activityDiagramEditor, {
      model: parseActivityDiagram(SAMPLE),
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
  const model = () => opened.store.model() as ActivityDiagram;
  const said = () => element.querySelector('cx-activity-canvas .announcement')!.textContent;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');
  /** The field opens some frames later, after the flow has sorted what was added. */
  const opens = async (label: string) => {
    await until(() => expect(field()?.getAttribute('aria-label')).toBe(label));
    await until(() => expect(document.activeElement).toBe(field()));
  };
  const staysShut = async () => {
    await settle();
    await settle();
    expect(field()).toBeNull();
  };
  const type = async (text: string, key = 'Enter') => {
    field()!.value = text;
    field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settle();
  };
  const leave = async (text: string) => {
    field()!.value = text;
    field()!.blur();
    await settle();
  };
  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };
  const letGo = async (sourceId: string, label: string) => {
    canvas().lineLetGo.emit({ sourceId, at: { x: 600, y: 600 }, point: { x: 100, y: 100 } });
    const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
    await until(() => expect(entries()).not.toEqual([]));
    entries()
      .find((entry) => entry.textContent!.trim() === label)!
      .click();
    await settle();
  };
  const undoOnce = (before: ActivityDiagram) => {
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  };

  it.each(['Enter', 'leaving the field'])(
    'asks for the guard out of a decision, which %s keeps in the same step of undo',
    async (way) => {
      const before = model();

      await connect('paid', 'ship');
      await opens('Guard');
      expect(said()).toBe('Flow from Paid? to Ship added. Type its guard, then press Enter.');
      if (way === 'Enter') await type('in stock');
      else await leave('in stock');

      expect(model().flows).toMatchObject([{ from: 'paid', to: 'ship', guard: 'in stock' }]);
      undoOnce(before);
    },
  );

  it.each([
    ['Escape', 'Escape', 'typed'],
    ['an empty field', 'Enter', ''],
  ])('keeps the flow without a guard after %s', async (_, key, text) => {
    const before = model();
    await connect('paid', 'ship');
    await opens('Guard');

    await type(text, key);

    expect(field()).toBeNull();
    expect(model().flows).toHaveLength(1);
    expect(model().flows[0]!.guard).toBeUndefined();
    undoOnce(before);
  });

  it.each(['start', 'check', 'split'])('opens no field for a flow out of %s', async (from) => {
    await connect(from, 'ship');

    await staysShut();
    expect(model().flows).toHaveLength(1);
  });

  it('keeps what is typed for one flow when the next one is drawn', async () => {
    await connect('paid', 'ship');
    await opens('Guard');
    field()!.value = 'yes';

    await connect('paid', 'check');
    await opens('Guard');

    expect(model().flows.map((f) => f.guard)).toEqual(['yes', undefined]);
  });

  it.each(['view mode', 'a locked document'])('opens no field in %s', async (mode) => {
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    await connect('paid', 'ship');
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();

    await staysShut();
    expect(said()).not.toContain('Type its');
  });

  it('takes the name of an added action first, then the guard, in one step of undo', async () => {
    const before = model();

    await letGo('paid', 'Action');
    await opens('Name');
    await type('Pack');
    await opens('Guard');
    expect(said()).toBe('Named Pack. Type its guard, then press Enter.');
    await type('yes');

    expect(model().nodes.at(-1)!.name).toBe('Pack');
    expect(model().flows.at(-1)!.guard).toBe('yes');
    undoOnce(before);
  });

  it.each([
    ['Escape', () => type('Pack', 'Escape')],
    ['leaving the field', () => leave('Pack')],
  ])('opens no field for the guard after %s in the name', async (_, end) => {
    await letGo('paid', 'Action');
    await opens('Name');

    await end();

    await staysShut();
    expect(model().flows).toHaveLength(1);
  });

  it('asks for the guard at once where what was added has no name', async () => {
    const before = model();

    await letGo('paid', 'End');
    await opens('Guard');
    expect(said()).toBe('End added after Paid?. Type its guard, then press Enter.');
    await type('no');

    expect(model().flows.at(-1)!.guard).toBe('no');
    undoOnce(before);
  });

  it('asks only for the name after a flow out of an action', async () => {
    await letGo('check', 'Action');
    await opens('Name');
    await type('Pack');

    await staysShut();
    expect(model().flows).toMatchObject([{ from: 'check' }]);
  });
});
