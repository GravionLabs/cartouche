import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  addState,
  layoutStateDiagram,
  parseStateDiagram,
  type StateDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { stateDiagramEditor } from './state-diagram-editor';
import { STATE_SHORTCUTS } from './state-shortcuts';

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
  - id: open
    name: Open
  - id: draft
    name: Draft
    parent: open
    entry: reset the form
    do: wait
    exit: log
    position: { x: 40, y: 120 }
  - id: ready
    name: Ready
    parent: open
    position: { x: 360, y: 120 }
  - { id: done, name: Done, description: nothing left to ship, position: { x: 800, y: 120 } }
transitions:
  - id: check
    from: draft
    to: ready
    trigger: submit
    guard: valid
    action: notify
`;

describe('state diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(stateDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(stateDiagramEditor, {
      model: parseStateDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as StateDiagram;
  const ids = () => model().states.map((s) => s.id);
  const state = (id: string) => model().states.find((s) => s.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutStateDiagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () => element.querySelector('cx-state-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds the next state and its transition with N, named in the same undo step', async () => {
    const before = model();
    await select('done');

    await press('n');
    await naming();

    const added = model().states.at(-1)!;
    expect(added.name).toBe('State');
    expect(added.parent).toBeUndefined();
    expect(rect(added.id).y).toBeGreaterThanOrEqual(rect('done').y + rect('done').height);
    expect(model().transitions.at(-1)).toMatchObject({ from: 'done', to: added.id });
    expect(said()).toBe('State added after Done. Type its name, then press Enter.');

    await type('Closed');

    expect(model().states.at(-1)!.name).toBe('Closed');
    expect(said()).toBe('Named Closed');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('adds beside a state in another one into the same, and keeps the name after Escape', async () => {
    await select('ready');
    await press('n');
    await naming();
    await type('Stock', 'Escape');

    expect(model().states.at(-1)).toMatchObject({ name: 'State', parent: 'open' });
    expect(said()).toBe('Name kept: State');
  });

  it('adds nothing with N without one selected state, in a field or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['check'], ['draft', 'ready']]) {
      await select(...chosen);
      await press('n');
    }
    await select('done');
    await press('F2');
    await press('n', {}, field());
    await press('Escape', {}, field());
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('draws a transition with C and Enter, and announces it', async () => {
    await select('done');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().transitions).toHaveLength(2);
    const added = model().transitions.at(-1)!;
    expect(added.from).toBe('done');
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toMatch(
      /^Transition from Done to .+ added\. Type its text, then press Enter\.$/,
    );
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Trigger [guard] / action'),
    );
  });

  it('draws a transition with C from what was just selected, before the canvas shows it', async () => {
    await select('draft');

    selection().set(['done']);
    await press('c');
    await press('Enter');

    expect(model().transitions.at(-1)!.from).toBe('done');
  });

  it('adds no transition after C and Escape', async () => {
    const before = model();
    await select('done');

    await press('c');
    await press('Escape');

    expect(model()).toBe(before);
  });

  it('copies a state with those inside and their transitions, and pastes them', async () => {
    await select('open');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 3 states');
    expect(text).toContain('kind: state-diagram');
    await clipboard('paste', text);

    expect(ids()).toEqual(['open', 'draft', 'ready', 'done', 'open-2', 'draft-2', 'ready-2']);
    expect(state('draft-2').parent).toBe('open-2');
    expect(model().transitions.at(-1)).toMatchObject({
      from: 'draft-2',
      to: 'ready-2',
      trigger: 'submit',
    });
    expect(selection().ids()).toEqual(['open-2', 'draft-2', 'ready-2', 'draft-ready']);
    expect(said()).toBe('Pasted 3 states');
    document_.store.undo();
    expect(ids()).toEqual(['open', 'draft', 'ready', 'done']);
  });

  it('draws a transition into a choice with C, the arrows and Enter', async () => {
    document_.store.apply((m) =>
      addState(m as StateDiagram, { type: 'choice', position: { x: 200, y: 500 } }),
    );
    await settle();
    await select('done');
    // jsdom lays nothing out, and the arrows go by where the states are.
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const id = this.closest('[data-cx-id]')?.getAttribute('data-cx-id');
      const at = id ? layoutStateDiagram(model()).elements.get(id) : undefined;
      return new DOMRect(at?.x, at?.y, at?.width, at?.height);
    });

    await press('c');
    expect(canvasSaid()).not.toContain('Choice');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(canvasSaid()).toContain('Choice');
    await press('Enter');
    spy.mockRestore();

    const added = model().transitions.at(-1)!;
    expect(added).toMatchObject({ from: 'done', to: 'choice' });
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toBe('Transition from Done to Choice added. Type its text, then press Enter.');
  });

  it('says why a history is not duplicated, and cuts and pastes it', async () => {
    document_.store.apply((m) => addState(m as StateDiagram, { type: 'history', parent: 'done' }));
    await select('history');
    const before = model();

    await press('d', { ctrlKey: true, code: 'KeyD' });

    expect(model()).toBe(before);
    expect(said()).toBe('No history added: its state is gone or has a history already');

    await select('history');
    const data = await clipboard('cut');
    expect(ids()).not.toContain('history');
    await clipboard('paste', data);
    expect(model().states.filter((s) => s.type === 'history')).toMatchObject([{ parent: 'done' }]);
  });

  it('cuts and duplicates states', async () => {
    await select('done');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids()).toEqual(['open', 'draft', 'ready', 'done', 'done-2']);
    expect(said()).toBe('Duplicated 1 state');

    await select('open');
    const text = await clipboard('cut');
    expect(ids()).toEqual(['done', 'done-2']);
    expect(model().transitions).toEqual([]);
    expect(said()).toBe('Cut 3 states');
    await clipboard('paste', text);
    expect(ids()).toEqual(['done', 'done-2', 'open', 'draft', 'ready']);
    expect(state('ready').parent).toBe('open');
    expect(model().transitions).toHaveLength(1);
  });

  it('says why a diagram of another kind is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: Other\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toContain('Nothing was pasted.');
  });

  it('aligns states of the same parent from the layout menu', async () => {
    const menu = async (item: string) => {
      element.querySelector<HTMLElement>('[data-action=layout]')!.click();
      await settle();
      const found = [
        ...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]'),
      ].find((e) => e.textContent!.trim() === item)!;
      found.click();
      await settle();
      return found;
    };
    await select('draft', 'ready');
    await menu('Align left');
    expect(rect('draft').x).toBe(rect('ready').x);

    document_.store.undo();
    const before = model();
    await select('draft', 'done');
    await menu('Align left');
    expect(model()).toBe(before);
  });

  it.each([
    ['dra', 'draft'],
    ['reset', 'draft'],
    ['wait', 'draft'],
    ['log', 'draft'],
    ['submit', 'check'],
    ['valid', 'check'],
    ['notify', 'check'],
    ['left to ship', 'done'],
  ])('finds "%s"', async (query, id) => {
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
  });

  const step = () => TestBed.inject(GridPreference).gap();
  const corners = (...chosen: string[]) => chosen.map((id) => [rect(id).x, rect(id).y]);

  it('moves the selected states with Alt and an arrow, each press its own step of undo', async () => {
    const before = model();
    const moved = ['open', 'done', 'draft', 'ready'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('open', 'done');

    await alt('ArrowRight');
    const once = model();
    expect(corners(...moved)).toEqual(by(step()));
    expect(said()).toBe('2 states moved right');

    await alt('ArrowRight');
    expect(corners(...moved)).toEqual(by(2 * step()));

    document_.store.undo();
    expect(model()).toBe(once);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves one of the states up, down and left, and names it', async () => {
    const [[x, y]] = corners('done') as [[number, number]];
    await select('done');

    await alt('ArrowDown');
    expect(corners('done')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Done moved down');
    await alt('ArrowLeft');
    expect(corners('done')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('done')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Done moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('check');
    await alt('ArrowRight');
    await select('done');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('moves what lies inside a selected holder once, also when it is selected too', async () => {
    const from = corners('draft', 'ready');
    await select('open', 'draft');

    await alt('ArrowDown');

    expect(corners('draft', 'ready')).toEqual(from.map(([x, y]) => [x, y! + step()]));
  });

  it('lists the shortcuts of state diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining(['Select the nearest element', ...STATE_SHORTCUTS.map((s) => s.name)]),
    );
    expect(names.join()).not.toContain('class');
  });
});
