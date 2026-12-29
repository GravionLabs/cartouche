import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  addState,
  addTransition,
  changeState,
  parseStateDiagram,
  type StateDiagram,
} from '@gravionlabs/cartouche-uml';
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
  - id: start
    type: initial
  - id: open
    name: Open
  - id: draft
    name: Draft
    parent: open
  - id: ready
    name: Ready
    parent: draft
  - id: closed
    name: Closed
  - id: done
    type: final
transitions:
  - id: submit
    from: draft
    to: closed
    trigger: submit
`;

describe('state diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(stateDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    document_ = await TestBed.inject(DocumentRegistry).open(stateDiagramEditor, {
      model: parseStateDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as StateDiagram;
  const state = (id: string) => model().states.find((s) => s.id === id)!;
  const transition = () => model().transitions[0]!;
  const select = async (id: string) => {
    document_.injector.get(Selection).set([id]);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-state-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
  const errors = () =>
    [...inspector().querySelectorAll('.error')].map((error) => error.textContent!.trim());
  /** Each change can be taken back on its own. */
  const oneUndoStep = async (act: () => Promise<unknown>) => {
    const before = model();
    await act();
    const after = model();
    expect(after).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
    expect(model()).toBe(after);
    await settle();
  };

  it('edits the name, description, color and activities of a state', async () => {
    await select('closed');
    await oneUndoStep(() => change('name', 'Archived'));
    await oneUndoStep(() => change('description', 'Over.'));
    await oneUndoStep(async () => {
      inspector().querySelector<HTMLElement>('cx-color-swatches [aria-label="red"]')!.click();
      await settle();
    });
    await oneUndoStep(() => change('entry', 'lock'));
    await oneUndoStep(() => change('do', 'wait'));
    await oneUndoStep(() => change('exit', 'unlock'));
    expect(state('closed')).toMatchObject({
      name: 'Archived',
      description: 'Over.',
      color: 'red',
      entry: 'lock',
      do: 'wait',
      exit: 'unlock',
    });

    await oneUndoStep(() => change('do', '  '));
    expect(state('closed').do).toBeUndefined();
  });

  it('offers as parent only states that are allowed, and sets it', async () => {
    // Not the state itself, nothing inside it, no start or end.
    await select('draft');
    expect(options('parent')).toEqual(['None', 'Open', 'Closed']);
    await select('open');
    expect(options('parent')).toEqual(['None', 'Closed']);

    await select('draft');
    expect(field('parent').value).toBe('open');
    await oneUndoStep(() => change('parent', 'closed'));
    expect(state('draft').parent).toBe('closed');
    await oneUndoStep(() => change('parent', ''));
    expect(state('draft').parent).toBeUndefined();
  });

  it('takes a state out of a circle of parents', async () => {
    document_.store.apply(() => ({
      ...model(),
      states: model().states.map((s) => (s.id === 'open' ? { ...s, parent: 'draft' } : s)),
    }));
    await select('open');
    await change('parent', '');
    expect(state('open').parent).toBeUndefined();
  });

  it('shows no activities for a start, but those a file gives it', async () => {
    await select('start');
    expect(field('entry')).toBeNull();
    expect(field('parent')).not.toBeNull();

    document_.store.apply(() => changeState(model(), 'start', { entry: 'x' }));
    await settle();
    await change('entry', '');
    expect(state('start').entry).toBeUndefined();
  });

  it('changes the type of a pseudostate as one undo step, and offers only what fits', async () => {
    await select('done');
    const refused = () =>
      [...field('type').querySelectorAll('option')]
        .filter((o) => o.disabled)
        .map((o) => o.textContent!.trim());
    // The diagram has a start already, and the end lies in no state.
    expect(options('type')).toEqual(['Start', 'End', 'Choice', 'Fork', 'Join', 'History']);
    expect(refused()).toEqual(['Start', 'History']);
    const before = model();

    await change('type', 'choice');
    expect(state('done').type).toBe('choice');
    document_.store.undo();
    expect(model()).toBe(before);

    await select('closed');
    expect(inspector().querySelector('[name="type"]')).toBeNull();
  });

  it('starts the line of a way out of a choice with its guard', async () => {
    document_.store.apply((m) =>
      addTransition(addState(m as StateDiagram, { type: 'choice' }), {
        from: 'choice',
        to: 'closed',
      }),
    );
    await select('choice-closed');
    const before = model();
    expect(field('line').value).toBe('[]');

    await change('line', '[]');
    expect(model()).toBe(before);
    await change('line', '[paid]');
    expect(model().transitions.at(-1)).toMatchObject({ guard: 'paid' });
  });

  it('edits both states of a transition and offers only those that can be', async () => {
    await select('submit');
    expect(options('from')).toEqual(['Start', 'Open', 'Draft', 'Ready', 'Closed']);
    expect(options('to')).toEqual(['Open', 'Draft', 'Ready', 'Closed', 'End']);

    await oneUndoStep(() => change('from', 'ready'));
    await oneUndoStep(() => change('to', 'done'));
    expect(transition()).toMatchObject({ from: 'ready', to: 'done' });
  });

  it('edits the trigger, guard and action each on its own and as one line', async () => {
    await select('submit');
    await oneUndoStep(() => change('guard', 'complete'));
    await oneUndoStep(() => change('action', 'book'));
    await oneUndoStep(() => change('trigger', 'send'));
    expect(field('line').value).toBe('send [complete] / book');

    await oneUndoStep(() => change('line', 'pay [paid]/ ship '));
    expect(transition()).toMatchObject({ trigger: 'pay', guard: 'paid', action: 'ship' });
    expect(field('line').value).toBe('pay [paid] / ship');
    expect(field('trigger').value).toBe('pay');

    await oneUndoStep(() => change('line', ''));
    expect(transition()).toEqual({ id: 'submit', from: 'draft', to: 'closed' });
  });

  it('explains a mistake of the line at the field', async () => {
    await select('submit');
    const before = model();
    await change('line', 'submit [ok');

    expect(model()).toBe(before);
    expect(field('line').value).toBe('submit [ok');
    expect(field('line').getAttribute('aria-invalid')).toBe('true');
    expect(errors()).toEqual(['The "]" after the guard is missing.']);

    field('line').dispatchEvent(new Event('input'));
    await settle();
    expect(errors()).toEqual([]);

    await change('line', 'submit []');
    await change('trigger', 'send');
    expect(errors()).toEqual([]);
    expect(field('line').value).toBe('send');
  });

  it('leaves a line nobody typed in as it is, although it would be read otherwise', async () => {
    await select('submit');
    await change('trigger', 'I/O done');
    const before = model();

    // As saving with the keyboard does.
    field('line').dispatchEvent(new Event('change'));
    await settle();

    expect(model()).toBe(before);
  });

  it('keeps the focus while typing', async () => {
    await select('closed');
    const name = field('name');
    name.focus();
    await change('name', 'Archived');

    expect(field('name')).toBe(name);
    expect(document.activeElement).toBe(name);

    await select('submit');
    const line = field('line');
    line.focus();
    await change('line', 'go');
    expect(field('line')).toBe(line);
    expect(document.activeElement).toBe(line);
  });

  it('colors several states at once, shows differing colors as mixed, in one undo step', async () => {
    const selectAll = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const colors = () =>
      ['open', 'closed'].map((id) => model().states.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeState(m as never, 'open', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('open', 'closed', 'submit');
    expect(label()).toBe('Color: Mixed');
    expect(checked()).toEqual([]);

    const before = model();
    swatch('red').click();
    await settle();
    expect(colors()).toEqual(['red', 'red']);
    expect(label()).toBe('Color');
    expect(checked()).toEqual(['red']);

    // The color they have already is no further step.
    swatch('red').click();
    await settle();
    document_.store.undo();
    await settle();
    expect(model()).toBe(before);
    expect(label()).toBe('Color: Mixed');

    swatch('Default').click();
    await settle();
    expect(colors()).toEqual([undefined, undefined]);
    expect(checked()).toEqual(['Default']);
  });
});
