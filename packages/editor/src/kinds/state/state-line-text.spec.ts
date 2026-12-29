// The field for the text that opens by itself for a new transition out of a state or a choice.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type StateDiagram, parseStateDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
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
  - { id: start, type: initial }
  - { id: check, name: Check }
  - { id: pick, type: choice }
  - { id: split, type: fork }
  - { id: ship, name: Ship }
`;

describe('the text of a new line in a state diagram', () => {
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
  const said = () => element.querySelector('cx-state-canvas .announcement')!.textContent;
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
  const undoOnce = (before: StateDiagram) => {
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  };
  const LABEL = 'Trigger [guard] / action';

  it.each(['Enter', 'leaving the field'])(
    'asks for the text out of a state, which %s keeps in the same step of undo',
    async (way) => {
      const before = model();

      await connect('check', 'ship');
      await opens(LABEL);
      expect(said()).toBe('Transition from Check to Ship added. Type its text, then press Enter.');
      if (way === 'Enter') await type('pay [full] / book');
      else await leave('pay [full] / book');

      expect(model().transitions).toMatchObject([
        { from: 'check', to: 'ship', trigger: 'pay', guard: 'full', action: 'book' },
      ]);
      undoOnce(before);
    },
  );

  it('starts the field of a way out of a choice with the brackets of its guard', async () => {
    await connect('pick', 'ship');
    await opens(LABEL);

    expect(field()!.value).toBe('[]');
    await type('[]');
    expect(model().transitions[0]!.guard).toBeUndefined();
  });

  it.each([
    ['Escape', 'Escape', 'typed'],
    ['an empty field', 'Enter', ''],
  ])('keeps the transition without a text after %s', async (_, key, text) => {
    const before = model();
    await connect('check', 'ship');
    await opens(LABEL);

    await type(text, key);

    expect(field()).toBeNull();
    expect(model().transitions).toEqual([expect.not.objectContaining({ trigger: text })]);
    undoOnce(before);
  });

  it.each(['start', 'split'])('opens no field for a transition out of %s', async (from) => {
    await connect(from, 'ship');

    await staysShut();
    expect(model().transitions).toHaveLength(1);
  });

  it.each(['view mode', 'a locked document'])('opens no field in %s', async (mode) => {
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    await connect('check', 'ship');
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();

    await staysShut();
    expect(said()).not.toContain('Type its');
  });

  it('takes the name of an added state first, then the text, in one step of undo', async () => {
    const before = model();

    await letGo('check', 'State');
    await opens('Name');
    await type('Packed');
    await opens(LABEL);
    expect(said()).toBe('Named Packed. Type its text, then press Enter.');
    await type('pack');

    expect(model().states.at(-1)!.name).toBe('Packed');
    expect(model().transitions.at(-1)!.trigger).toBe('pack');
    undoOnce(before);
  });

  it('opens no field for the text after Escape in the name', async () => {
    await letGo('check', 'State');
    await opens('Name');

    await type('Packed', 'Escape');

    await staysShut();
    expect(model().transitions).toHaveLength(1);
  });

  it('asks for the text at once where what was added has no name', async () => {
    const before = model();

    await letGo('check', 'End');
    await opens(LABEL);
    await type('close');

    expect(model().transitions.at(-1)!.trigger).toBe('close');
    undoOnce(before);
  });
});
