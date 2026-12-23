import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type ActivityDiagram, parseActivityDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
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
  - id: start
    type: initial
  - id: check
    name: Check
  - id: paid
    type: decision
    name: Paid?
  - id: split
    type: fork
  - id: join
    type: fork
  - id: done
    type: final
flows:
  - id: begin
    from: start
    to: check
  - id: then
    from: check
    to: paid
  - id: yes
    from: paid
    to: split
    guard: paid
  - id: no
    from: paid
    to: done
`;

describe('activity diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;
  let host: MemoryHost;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(activityDiagramEditor)],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    document_ = await TestBed.inject(DocumentRegistry).open(activityDiagramEditor, {
      model: parseActivityDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as ActivityDiagram;
  const node = (id: string) => model().nodes.find((n) => n.id === id)!;
  const flow = (id: string) => model().flows.find((f) => f.id === id)!;
  const flowIds = () => model().flows.map(({ id }) => id);
  const select = async (...ids: string[]) => {
    document_.injector.get(Selection).set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-activity-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    inspector().querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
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

  it('edits the name, description and color of a node', async () => {
    await select('check');
    await oneUndoStep(() => change('name', 'Verify'));
    await oneUndoStep(() => change('description', 'Look.'));
    await oneUndoStep(() => click('cx-color-swatches [aria-label="red"]'));
    expect(node('check')).toMatchObject({ name: 'Verify', description: 'Look.', color: 'red' });
  });

  it('gives an action its name back and takes that of a decision', async () => {
    await select('check');
    await change('name', '  ');
    expect(node('check').name).toBe('Check');
    expect(field('name').value).toBe('Check');

    await select('paid');
    await oneUndoStep(() => change('name', ''));
    expect(node('paid').name).toBeUndefined();
  });

  it('shows no name for a node whose type has none', async () => {
    await select('split');
    expect(field('type').value).toBe('fork');
    expect(field('name')).toBeNull();
  });

  it('changes a type that loses nothing without a question', async () => {
    await select('check');
    await oneUndoStep(() => change('type', 'decision'));
    expect(node('check')).toMatchObject({ type: 'decision', name: 'Check' });
    expect(host.questions).toEqual([]);
  });

  it.each([
    ['check', 'fork', 'As fork the node loses its name "Check".'],
    ['check', 'initial', 'As start the node loses its name "Check" and the flow into it.'],
    ['paid', 'final', 'As end the node loses its name "Paid?" and the 2 flows out of it.'],
  ])('asks before %s becomes %s, and Cancel changes nothing', async (id, type, message) => {
    await select(id);
    const before = model();
    const was = node(id).type;
    await change('type', type);

    expect(host.questions.at(-1)?.message).toBe(message);
    expect(model()).toBe(before);
    expect(field('type').value).toBe(was);

    host.answerNext('change');
    await oneUndoStep(() => change('type', type));
    expect(node(id).type).toBe(type);
    expect(node(id).name).toBeUndefined();
  });

  it('asks for the name a node needs to become an action', async () => {
    await select('split');
    const before = model();
    await change('type', 'action');
    expect(model()).toBe(before);
    expect(document.activeElement).toBe(field('new-name'));

    await click('[type="submit"]');
    expect(model()).toBe(before);
    expect(inspector().querySelector('.error')!.textContent!.trim()).toBe(
      'An action needs a name.',
    );

    // Leaving the field is no answer.
    await change('new-name', 'Pack');
    expect(model()).toBe(before);
    await oneUndoStep(() => click('[type="submit"]'));
    expect(node('split')).toMatchObject({ type: 'action', name: 'Pack' });
    expect(field('name').value).toBe('Pack');
    expect(document.activeElement).toBe(field('type'));
  });

  it.each(['the button', 'Escape'])('keeps the type after Cancel with %s', async (way) => {
    await select('split');
    const before = model();
    await change('type', 'action');
    field('new-name').value = 'Pack';
    if (way === 'Escape') {
      field('new-name').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await settle();
    } else await click('[data-action="keep-type"]');

    expect(model()).toBe(before);
    expect(field('new-name')).toBeNull();
    expect(field('type').value).toBe('fork');
    expect(inspector()).not.toBeNull();
  });

  it('drops the question for a name when another node is selected', async () => {
    await select('split');
    await change('type', 'action');
    await select('join');
    expect(field('new-name')).toBeNull();
    expect(field('type').value).toBe('fork');
  });

  it('lists the flows out of a decision and edits their guards', async () => {
    await select('paid');
    const labels = [...inspector().querySelectorAll('.field > span')].map((s) =>
      s.textContent!.trim(),
    );
    expect(labels).toContain('Guard to Fork (split)');
    expect(labels).toContain('Guard to End');
    expect(field('guard-yes').value).toBe('paid');

    await oneUndoStep(() => change('guard-no', ' not paid '));
    expect(flow('no').guard).toBe('not paid');
    await oneUndoStep(() => change('guard-yes', ''));
    expect(flow('yes').guard).toBeUndefined();
    expect(flowIds()).toEqual(['begin', 'then', 'yes', 'no']);
  });

  it('edits the ends and the guard of a flow and offers only ends that are allowed', async () => {
    await select('then');
    expect(options('from')).toEqual(['Start', 'Check', 'Paid?', 'Fork (split)', 'Fork (join)']);
    expect(options('to')).toEqual(['Check', 'Paid?', 'Fork (split)', 'Fork (join)', 'End']);

    await oneUndoStep(() => change('from', 'split'));
    await oneUndoStep(() => change('to', 'done'));
    await oneUndoStep(() => change('guard', 'late'));
    expect(flow('then')).toEqual({ id: 'then', from: 'split', to: 'done', guard: 'late' });
  });

  it('leaves what nobody typed in as it is', async () => {
    document_.store.apply(() => ({
      ...model(),
      flows: model().flows.map((f) => (f.id === 'yes' ? { ...f, guard: 'a\nb' } : f)),
    }));
    await select('yes');
    const before = model();
    // As saving with the keyboard does.
    field('guard').dispatchEvent(new Event('change'));
    await settle();
    expect(model()).toBe(before);
  });

  it('keeps the focus while typing', async () => {
    await select('paid');
    for (const name of ['name', 'guard-yes']) {
      const input = field(name);
      input.focus();
      await change(name, 'other');
      expect(field(name)).toBe(input);
      expect(document.activeElement).toBe(input);
    }
  });

  it('counts several elements and names the diagram without a selection', async () => {
    const heading = () => inspector().querySelector('h2')!.textContent;
    expect(heading()).toBe('Order');
    await select('check', 'then');
    expect(heading()).toBe('2 elements');
  });
});
