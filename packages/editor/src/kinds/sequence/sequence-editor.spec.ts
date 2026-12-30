import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  layoutSequenceDiagram,
  parseSequenceDiagram,
  sequenceDiagramKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { CanvasControls } from '../../canvas/canvas-controls';
import type { OpenDocument } from '../../documents/document-registry';
import { DocumentRegistry } from '../../documents/document-registry';
import type { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { removeElements } from './edits';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';
import { WalkthroughStore } from './walkthrough-store';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('sequence diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let open: OpenDocument;

  it('repeats id, label and file patterns of its kind, which is loaded with the editor', async () => {
    const { kind } = await sequenceEditor.load();
    const { id, label, filePatterns } = sequenceEditor;

    expect(kind).toBe(sequenceDiagramKind);
    expect({ id, label, filePatterns }).toEqual({
      id: kind.id,
      label: kind.label,
      filePatterns: kind.filePatterns,
    });
  });
  let store: DocumentStore<SequenceDiagram>;

  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] }),
  );

  async function show(model = parseSequenceDiagram(SAMPLE)): Promise<void> {
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, { model, name: 'Sample' });
    store = open.store as DocumentStore<SequenceDiagram>;
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const labels = () => all('.f-node').map((node) => node.getAttribute('aria-label'));
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const button = () => element.querySelector<HTMLButtonElement>('[data-action="delete"]')!;
  const participants = () => store.model().participants.map((p) => p.id);
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  async function press(key: string, shiftKey = false): Promise<void> {
    flow().dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    await fixture.whenStable();
  }

  it('shows heads, lifelines, activations and a connection for each message', async () => {
    await show();

    expect(all('.cx-seq-participant .name').map((e) => e.textContent)).toEqual([
      'Alice',
      'Bob',
      'Carl',
    ]);
    expect(all('.lifeline')).toHaveLength(3);
    expect(all('.activation')).toHaveLength(1);
    expect(all('.cross')).toHaveLength(1);
    expect(all('f-connection')).toHaveLength(5);
    expect(all('f-connection.cx-dashed')).toHaveLength(1);
    expect(all('.cx-seq-message .cx-port')).toHaveLength(10);
    expect(all('f-minimap')).toHaveLength(1);
  });

  it('puts a cross at the end of a destroy arrow, also in a branch', async () => {
    const model = parseSequenceDiagram(
      SAMPLE.replace(
        'text: store\n            kind: sync',
        'text: store\n            kind: destroy',
      ),
    );
    await show(model);
    const { routes, elements, lifelines } = layoutSequenceDiagram(model);
    const end = routes.get('other')!.at(-1)!.y;
    expect(end).toBeLessThan(lifelines.get('c')!.bottom);

    const crosses = canvas()
      .nodes()
      .flatMap((node) => ('crosses' in node ? [{ id: node.id, at: node.crosses }] : []))
      .filter(({ at }) => (at as number[]).length > 0);
    expect(crosses).toEqual([
      { id: 'a', at: [routes.get('last')!.at(-1)!.y - elements.get('a')!.y] },
      { id: 'c', at: [end - elements.get('c')!.y] },
    ]);
    expect(all('.cross')).toHaveLength(2);
  });

  it('gives every node a handle to drag it by', async () => {
    await show();

    expect(all('.f-node.f-drag-handle')).toHaveLength(all('.f-node').length);
  });

  it('draws a message to oneself as a loop beside its text', async () => {
    await show();
    const self = canvas().connections()[1]!;

    expect(self).toMatchObject({ route: 'segment', sides: { source: 'right', target: 'right' } });
    expect(self.offset).toBeGreaterThan(0);
    expect(all('.text.beside').map((e) => e.textContent)).toEqual(['think']);
  });

  it('names every element for screen readers', async () => {
    await show();

    expect(labels()).toContain('Actor Alice, participant 1 of 3');
    expect(labels()).toContain('Message 1 of 5: hello, synchronous message from Alice to Bob');
    expect(flow().getAttribute('role')).toBe('application');
  });

  it('marks a message with findings, on its node and in its name', async () => {
    // A message to the participant that `last` has destroyed.
    await show(
      parseSequenceDiagram(
        `${SAMPLE}  - id: late\n    from: b\n    to: a\n    text: hi\n    kind: sync\n`,
      ),
    );

    const marked = all('.f-node[data-severity]');
    expect(marked.map((node) => node.getAttribute('data-severity'))).toEqual(['error']);
    expect(marked[0]!.getAttribute('aria-label')).toBe(
      'Message 6 of 6: hi, synchronous message from Bob to Alice, 1 error',
    );
  });

  it('says that there are no participants', async () => {
    await show(sequenceDiagramKind.create('Empty'));

    expect(element.textContent).toContain('This sequence diagram has no participants yet.');
  });

  it('switches snapping to the grid off, as its elements have no free positions', async () => {
    await show();

    expect(canvas().unsnapped()).toBe(true);
  });

  it('puts participants in another order as one undo step', async () => {
    await show();
    const x = (id: string) => sequenceDiagramKind.layout(store.model()).elements.get(id)!.x;

    canvas().moved.emit([{ id: 'a', position: { x: x('c') + 10, y: 0 } }]);
    await fixture.whenStable();

    expect(participants()).toEqual(['b', 'c', 'a']);
    store.undo();
    expect(participants()).toEqual(['a', 'b', 'c']);
    expect(store.canUndo()).toBe(false);
  });

  it('puts a node that changed nothing back to its place', async () => {
    await show();
    const before = canvas().nodes()[0]!.position;

    canvas().moved.emit([{ id: 'a', position: { x: before.x + 3, y: before.y + 50 } }]);
    await fixture.whenStable();

    expect(store.canUndo()).toBe(false);
    expect(canvas().nodes()[0]!.position).toEqual(before);
    expect(canvas().nodes()[0]!.position).not.toBe(before);
  });

  it('tells the canvas what floats over it, as long as it is there', async () => {
    await show();
    const controls = open.injector.get(CanvasControls);
    const panels = () => [...controls['panels'].keys()];
    const minimap = element.querySelector('f-minimap')!;
    expect(panels()).toContain(minimap);

    open.injector.get(Selection).set(['first']);
    await fixture.whenStable();
    const actions = element.querySelector('.actions')!;
    expect(panels()).toContain(actions);

    open.injector.get(Selection).clear();
    await fixture.whenStable();
    expect(panels()).not.toContain(actions);

    await click('.plus');
    const form = element.querySelector('.new-message')!;
    expect(panels()).toContain(form);
    await click('[data-cancel]');
    expect(panels()).not.toContain(form);

    fixture.destroy();
    expect(panels()).not.toContain(minimap);
  });

  it.each([
    ['the panel grows', { width: 1000 }, { width: 1000, height: 200 }],
    ['the canvas gets narrower', { width: 10 }, { width: 0, height: 0 }],
  ])(
    'names the participants of the current message when %s after the step',
    async (_, canvasAfter, panelAfter) => {
      const resized: { run: () => void; of: Set<Element> }[] = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          private readonly entry = { run: () => {}, of: new Set<Element>() };
          constructor(callback: ResizeObserverCallback) {
            this.entry.run = () => callback([], this);
            resized.push(this.entry);
          }
          observe(target: Element): void {
            this.entry.of.add(target);
          }
          unobserve(target: Element): void {
            this.entry.of.delete(target);
          }
          disconnect(): void {
            this.entry.of.clear();
          }
        },
      );
      await show();
      const host = element.querySelector('cx-canvas')!;
      const area = vi
        .spyOn(host, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 0, 1000, 600));
      open.injector.get(WalkthroughStore).start();
      await fixture.whenStable();
      const panel = element.querySelector('cx-walkthrough-panel cx-inspector-frame')!;
      const names = () => all('.pinned').map((name) => name.textContent!.trim());
      // Both heads are in view and clear of the panel.
      expect(names()).toEqual([]);

      area.mockReturnValue(new DOMRect(0, 0, canvasAfter.width, 600));
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, panelAfter.width, panelAfter.height),
      );
      const changed = panelAfter.height > 0 ? panel : host;
      for (const { run, of } of resized) if (of.has(changed)) run();
      await fixture.whenStable();

      expect(names()).toEqual(['Alice', 'Bob']);
      vi.unstubAllGlobals();
    },
  );

  it('deletes the selection with the toolbar, as one undo step', async () => {
    await show();
    expect(button().getAttribute('aria-disabled')).toBe('true');

    open.injector.get(Selection).set(['b', 'last']);
    await fixture.whenStable();
    button().click();
    await fixture.whenStable();

    expect(participants()).toEqual(['a', 'c']);
    expect(open.injector.get(Selection).ids()).toEqual([]);
    store.undo();
    expect(participants()).toEqual(['a', 'b', 'c']);
    expect(store.canUndo()).toBe(false);
  });

  it('offers delete only while a selected element is in the diagram', async () => {
    await show();
    open.injector.get(Selection).set(['last']);
    await fixture.whenStable();
    expect(button().getAttribute('aria-disabled')).not.toBe('true');

    // Removed elsewhere, as in the source panel: the selection keeps the id.
    store.apply((model) => removeElements(model, ['last']));
    await fixture.whenStable();

    expect(open.injector.get(Selection).ids()).toEqual(['last']);
    expect(button().getAttribute('aria-disabled')).toBe('true');
  });

  it('lists the shortcuts that work in it, and none of class diagrams', async () => {
    await show();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    await fixture.whenStable();

    const names = all('cx-shortcuts-dialog td').map((cell) => cell.textContent);
    expect(names).toContain('Select the nearest element');
    expect(names).toContain('Delete the selection');
    for (const name of [
      'Add a class beside the selected one',
      'Draw a relation from the selected class',
      'Follow a relation',
      'Move the selected class by one grid step',
    ]) {
      expect(names).not.toContain(name);
    }
  });

  /** In the page and drawn, so that f-flow takes keys and finds neighbors. */
  async function showInPage(): Promise<void> {
    await show();
    document.body.appendChild(element);
    await vi.waitFor(() => expect(canvas()['rendered']()).toBe(true), { timeout: 4000 });
    // jsdom lays out nothing, so f-flow could tell no direction from another.
    const { elements } = layoutSequenceDiagram(store.model());
    const names = new Map(store.model().participants.map((p) => [p.name, p.id]));
    for (const node of all('.f-node')) {
      const id = names.get(node.querySelector('.name')?.textContent ?? '');
      if (id === undefined) continue;
      const { x, y, width, height } = elements.get(id)!;
      const rect = { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height };
      vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
    }
    flow().focus();
    // Where the keys of the drawing area start from.
    await keyInPage({ key: 'Home' });
    expect(selection().ids()).toEqual(['a']);
  }
  async function keyInPage(init: KeyboardEventInit): Promise<void> {
    flow().dispatchEvent(
      new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    await fixture.whenStable();
  }

  it.each([
    ['N', { key: 'n' }],
    ['C', { key: 'c' }],
    ['Ctrl with an arrow', { key: 'ArrowRight', ctrlKey: true }],
    ['Cmd with an arrow', { key: 'ArrowRight', metaKey: true }],
    ['Alt with an arrow', { key: 'ArrowRight', altKey: true }],
  ])('does nothing with %s, a key of class diagrams', async (_, init) => {
    await showInPage();
    const model = store.model();

    await keyInPage(init);

    expect(selection().ids()).toEqual(['a']);
    expect(store.model()).toBe(model);
    expect(canvas().connecting()).toBe(false);
    element.remove();
  });

  it('moves on with an arrow alone', async () => {
    await showInPage();

    await keyInPage({ key: 'ArrowRight' });

    expect(selection().ids()).toEqual(['first']);
    element.remove();
  });

  it('selects with the arrows and deletes from the keyboard', async () => {
    await show();

    await press('Home');
    expect(open.injector.get(Selection).ids()).toEqual(['a']);
    await press('Delete');

    expect(participants()).toEqual(['b', 'c']);
  });

  const groups = () => all('.f-group');
  const selection = () => open.injector.get(Selection);
  async function select(...ids: string[]): Promise<void> {
    selection().set(ids);
    await fixture.whenStable();
  }
  async function click(selector: string): Promise<void> {
    element.querySelector<HTMLButtonElement>(selector)!.click();
    await fixture.whenStable();
  }
  const messages = () => store.model().messages;

  it('shows frames with operator, conditions and dividers behind the nodes', async () => {
    await show();
    const layout = layoutSequenceDiagram(store.model());

    expect(groups().map((g) => g.getAttribute('aria-label'))).toEqual(['Fragment alt [yes] [no]']);
    expect(all('.f-group .operator').map((e) => e.textContent)).toEqual(['alt']);
    expect(all('.f-group .condition').map((e) => e.textContent)).toEqual(['[yes]', '[no]']);
    const box = layout.elements.get('@messages[2]')!;
    expect(all('.divider')[0]!.style.top).toBe(
      `${layout.dividers.get('@messages[2]')![0]! - box.y}px`,
    );
    // The layer of the groups comes before that of the nodes, which draw the lifelines.
    const node = element.querySelector('.cx-seq-participant')!;
    expect(
      groups()[0]!.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps a nested frame a child of the frame around it, and clears lifelines for labels', async () => {
    await show();
    await select('inside');
    await click('[data-wrap="opt"]');

    const [outer, inner] = canvas().groups();
    expect(outer!.parentId).toBeUndefined();
    expect(inner!.parentId).toBe(outer!.id);
    const masks = canvas()
      .nodes()
      .flatMap((node) => ('lifelineMask' in node ? [node.lifelineMask] : []));
    expect(masks.filter(Boolean)).not.toHaveLength(0);
  });

  it('puts selected messages into a fragment and selects it', async () => {
    await show();
    await select('first', 'second');

    await click('[data-wrap="loop"]');

    expect(messages()[0]).toMatchObject({
      fragment: 'loop',
      messages: [{ id: 'first' }, { id: 'second' }],
    });
    expect(selection().ids()).toEqual(['@messages[0]']);
    expect(groups()).toHaveLength(2);
    store.undo();
    expect(store.canUndo()).toBe(false);
  });

  it('offers a critical fragment', async () => {
    await show();
    await select('first', 'second');

    await click('[data-wrap="critical"]');

    expect(messages()[0]).toMatchObject({ fragment: 'critical' });
  });

  it('nests frames, each of which can be selected', async () => {
    await show();
    await select('inside');
    await click('[data-wrap="opt"]');

    expect(groups().map((g) => g.getAttribute('aria-label'))).toEqual([
      'Fragment alt [yes] [no]',
      'Fragment opt',
    ]);
    const [outer, inner] = canvas().groups();
    expect(inner!.position.x).toBeGreaterThan(outer!.position.x);
    expect(inner!.position.y).toBeGreaterThan(outer!.position.y);
    groups()[0]!.focus();
    await fixture.whenStable();
    expect(selection().ids()).toEqual([outer!.id]);
    groups()[1]!.focus();
    await fixture.whenStable();
    expect(selection().ids()).toEqual([inner!.id]);
  });

  it('refuses messages that do not follow each other, with a reason', async () => {
    await show();
    await select('first', 'last');
    const before = store.model();

    await click('[data-wrap="alt"]');

    expect(element.querySelector('[role="alert"]')!.textContent).toContain(
      'do not follow each other',
    );
    expect(store.model()).toBe(before);
    await select('first');
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('dissolves a fragment and keeps its messages', async () => {
    await show();
    await select('@messages[2]');

    await click('[data-dissolve]');

    expect(messages().map((m) => 'id' in m && m.id)).toEqual([
      'first',
      'second',
      'inside',
      'other',
      'last',
    ]);
    expect(groups()).toHaveLength(0);
    store.undo();
    expect(store.canUndo()).toBe(false);
  });

  it('changes the fragment of a message dragged into and out of a frame', async () => {
    await show();
    const drag = async (id: string, onto: string, by: number) => {
      const layout = layoutSequenceDiagram(store.model());
      const box = layout.elements.get(id)!;
      const dy = layout.routes.get(onto)![0]!.y - layout.routes.get(id)![0]!.y + by;
      canvas().moved.emit([{ id, position: { x: box.x, y: box.y + dy } }]);
      await fixture.whenStable();
    };

    await drag('first', 'inside', 5);
    expect(messages()[1]).toMatchObject({ messages: [{ id: 'inside' }, { id: 'first' }] });

    await drag('first', 'last', 30);
    expect(messages().at(-1)).toMatchObject({ id: 'first' });
    expect(messages()[1]).toMatchObject({ messages: [{ id: 'inside' }] });
  });

  it.each([
    ['new message', '.new-message input', '.new-message [name="to"]'],
    ['new note', '.add-note input', '.add-note button'],
  ])('asks about a changed file while a %s is typed', async (_, input, elsewhere) => {
    const host = TestBed.inject(HOST) as MemoryHost;
    host.writeFile('a.sequence.yaml', SAMPLE);
    host.pickNext('a.sequence.yaml');
    const [file] = (await host.open({ filters: [] }))!;
    const model = parseSequenceDiagram(file!.content);
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model,
      name: file!.ref.name,
      file: file!.ref,
    });
    store = open.store as DocumentStore<SequenceDiagram>;
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    document.body.append(element);
    onTestFinished(() => element.remove());
    await fixture.whenStable();
    if (input.startsWith('.new-message')) await click('.plus');
    else await select('c');

    const field = element.querySelector<HTMLInputElement>(input)!;
    field.focus();
    field.value = 'typed';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    element.querySelector<HTMLElement>(elsewhere)!.focus();
    expect(document.activeElement).not.toBe(field);
    host.writeFile('a.sequence.yaml', SAMPLE.replace('name: Sample', 'name: Theirs'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();

    expect(element.querySelector('[data-answer=reload]')).not.toBeNull();
    expect(store.model().name).toBe('Sample');
    expect(element.querySelector<HTMLInputElement>(input)?.value).toBe('typed');
  });

  it('adds a note at a participant and after a message, and removes it', async () => {
    await show();
    const add = async (text: string) => {
      element.querySelector<HTMLInputElement>('.add-note input')!.value = text;
      await click('.add-note button');
    };

    await select('c');
    await add('  ');
    expect(store.model().notes).toBeUndefined();
    await add('a store');
    await select('first');
    await add('says hello');
    await select('b', 'second');
    await add('thinks');

    expect(store.model().notes).toEqual([
      { on: ['c'], text: 'a store' },
      { on: ['a'], after: 'first', text: 'says hello' },
      { on: ['b'], after: 'second', text: 'thinks' },
    ]);
    expect(labels()).toContain('Note at Carl: a store');
    expect(all('.note-text').map((e) => e.textContent)).toEqual([
      'a store',
      'says hello',
      'thinks',
    ]);
    const layout = layoutSequenceDiagram(store.model());
    expect(
      canvas()
        .nodes()
        .find((n) => n.id === '@notes[0]')!.position.x,
    ).toBeGreaterThan(layout.lifelines.get('c')!.x);

    await select('@notes[0]', '@notes[2]');
    await click('[data-action="delete"]');

    expect(store.model().notes).toEqual([{ on: ['a'], after: 'first', text: 'says hello' }]);
  });

  it('offers nothing for an empty selection', async () => {
    await show();

    expect(element.querySelector('.actions')).toBeNull();
  });

  const lifeline = (id: string) => layoutSequenceDiagram(store.model()).lifelines.get(id)!;
  const arrow = (id: string) => layoutSequenceDiagram(store.model()).routes.get(id)![0]!.y;
  async function drag(from: string, to: { x: number; y: number }, y = to.y): Promise<void> {
    // Points of the window are points of the diagram here.
    vi.spyOn(canvas(), 'toCanvas').mockImplementation((x, at) => ({ x, y: at }));
    const pointer = (type: string, clientX: number, clientY: number) =>
      new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true });
    element
      .querySelector(`[data-lifeline="${from}"]`)!
      .dispatchEvent(pointer('pointerdown', lifeline(from).x, y));
    document.dispatchEvent(pointer('pointermove', to.x, to.y));
    await fixture.whenStable();
    document.dispatchEvent(pointer('pointerup', to.x, to.y));
    await fixture.whenStable();
  }
  const textField = () => element.querySelector<HTMLInputElement>('.new-message input');
  async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string, key = 'Enter') {
    field.value = value;
    field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }
  const chosen = (name: string) =>
    element.querySelector<HTMLSelectElement>(`.new-message [name="${name}"]`)!.value;

  it('adds a message dragged from lifeline to lifeline at that height, as one undo step', async () => {
    await show();

    await drag('a', { x: lifeline('c').x + 4, y: arrow('first') + 8 });
    expect(element.querySelector('.draft-line')).not.toBeNull();
    expect([chosen('from'), chosen('to')]).toEqual(['a', 'c']);
    expect(document.activeElement).toBe(textField());
    expect(store.canUndo()).toBe(false);
    await type(textField()!, 'ask');

    expect(messages()[1]).toMatchObject({ from: 'a', to: 'c', text: 'ask', kind: 'sync' });
    expect(selection().ids()).toEqual([(messages()[1] as { id: string }).id]);
    expect(textField()).toBeNull();
    store.undo();
    expect(store.canUndo()).toBe(false);
  });

  it('adds a dragged message inside the branch it is dropped in', async () => {
    await show();

    await drag('a', { x: lifeline('c').x, y: arrow('other') + 8 });
    await type(textField()!, 'deep');

    expect(messages()[2]).toMatchObject({
      else: [{ messages: [{ id: 'other' }, { text: 'deep' }] }],
    });
  });

  it('adds a message to oneself dragged along one lifeline', async () => {
    await show();

    await drag('a', { x: lifeline('a').x, y: arrow('first') + 30 }, arrow('first') + 4);

    expect([chosen('from'), chosen('to')]).toEqual(['a', 'a']);
  });

  it('adds nothing for a press, a drop beside the lifelines or Escape', async () => {
    await show();
    await select('b');

    await drag('a', { x: lifeline('a').x + 2, y: arrow('first') });
    expect(selection().ids()).toEqual([]);
    expect(textField()).toBeNull();

    await drag('a', { x: lifeline('c').x + 200, y: arrow('first') });
    expect(textField()).toBeNull();

    await drag('a', { x: lifeline('b').x, y: arrow('first') });
    await type(textField()!, 'no', 'Escape');
    expect(textField()).toBeNull();
    expect(store.canUndo()).toBe(false);
  });

  it('adds a message with a plus between two rows', async () => {
    await show();
    const pluses = all('.plus');
    // Around every entry of the top list and of both branches.
    expect(pluses).toHaveLength(9);

    pluses[1]!.click();
    await fixture.whenStable();
    expect([chosen('from'), chosen('to')]).toEqual(['b', 'a']);
    await type(textField()!, 'back');

    expect(messages()[1]).toMatchObject({ from: 'b', to: 'a', text: 'back' });
    store.undo();
    expect(store.canUndo()).toBe(false);
  });

  it('hides the pluses and the bar of the selection in view mode, not a message begun', async () => {
    await show();
    const toggle = () => element.querySelector<HTMLElement>('[data-action="view-mode"]')!.click();
    open.injector.get(Selection).set(['first']);
    await fixture.whenStable();
    expect(all('[aria-label="Groups, fragments and notes"]')).toHaveLength(1);

    toggle();
    await fixture.whenStable();
    expect(all('.plus, [aria-label="Groups, fragments and notes"]')).toEqual([]);

    toggle();
    await fixture.whenStable();
    expect(all('[aria-label="Groups, fragments and notes"]')).toHaveLength(1);
    all('.plus')[1]!.click();
    await fixture.whenStable();
    toggle();
    await fixture.whenStable();
    expect(all('.plus')).toEqual([]);
    await type(textField()!, 'back');
    expect(messages()[1]).toMatchObject({ text: 'back' });
  });

  it.each([
    ['from', 'ghost', 'b'],
    ['to', 'b', 'ghost'],
  ])('offers the usual ends after a message whose %s is no participant', async (_, from, to) => {
    await show(
      parseSequenceDiagram(
        `${SAMPLE}  - id: lost\n    from: ${from}\n    to: ${to}\n    text: boo\n    kind: sync\n`,
      ),
    );

    // The last plus is the one behind that message.
    all('.plus').at(-1)!.click();
    await fixture.whenStable();
    expect([chosen('from'), chosen('to')]).toEqual(['a', 'b']);
    await type(textField()!, 'kept');

    expect(messages().at(-1)).toMatchObject({ from: 'a', to: 'b', text: 'kept' });
  });

  // f-flow listens for touchstart on the document and would drag the node under the finger.
  it('keeps a touch on a lifeline, a plus or a rename field from f-flow', async () => {
    await show(parseSequenceDiagram(`${SAMPLE}notes:\n  - on: c\n    text: a store\n`));
    // On the way to the document; the event stops here, as f-flow cannot read one made by a test.
    const reached = vi.fn<(event: Event) => void>((event) => event.stopPropagation());
    flow().addEventListener('touchstart', reached);
    const touch = (selector: string) =>
      element
        .querySelector(selector)!
        .dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }));

    touch('[data-lifeline="a"]');
    touch('.plus');
    // A participant, a message, a note and the condition of a frame.
    for (const id of ['a', 'first', '@notes[0]', '@messages[2]']) {
      await select(id);
      await f2();
      touch('textarea.rename');
      await type(renameField()!, 'as it was', 'Escape');
    }
    expect(reached).not.toHaveBeenCalled();

    touch('cx-sequence-canvas .head');
    expect(reached).toHaveBeenCalledOnce();
  });

  it('adds the first message of a diagram, with the ends as chosen', async () => {
    await show(
      parseSequenceDiagram(SAMPLE.slice(0, SAMPLE.indexOf('messages:')) + 'messages: []\n'),
    );
    await click('.plus');
    const to = element.querySelector<HTMLSelectElement>('.new-message [name="to"]')!;
    to.value = 'c';
    to.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await type(textField()!, 'start');

    expect(messages()).toEqual([expect.objectContaining({ from: 'a', to: 'c', text: 'start' })]);
  });

  const renameField = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');
  async function f2(): Promise<void> {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', cancelable: true }));
    await fixture.whenStable();
  }

  it.each([
    ['a', 'Ann', () => store.model().participants[0]!.name],
    ['first', 'hi', () => (messages()[0] as { text?: string }).text],
    ['@messages[2]', 'maybe', () => (messages()[2] as { label?: string }).label],
  ] as const)('renames %s in place with F2, as one undo step', async (id, value, read) => {
    await show();
    await select(id);
    await f2();
    await type(renameField()!, value);

    expect(read()).toBe(value);
    expect(renameField()).toBeNull();
    store.undo();
    expect(store.canUndo()).toBe(false);
  });

  it('renames a note with F2, and Escape keeps the text', async () => {
    await show(parseSequenceDiagram(`${SAMPLE}notes:\n  - on: c\n    text: a store\n`));
    await select('@notes[0]');
    await f2();
    await type(renameField()!, 'dropped', 'Escape');
    expect(store.canUndo()).toBe(false);

    await f2();
    await type(renameField()!, 'kept');
    expect(store.model().notes![0]!.text).toBe('kept');
  });

  async function doubleClick(selector: string): Promise<void> {
    element
      .querySelector(selector)!
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }
  const node = (label: string) => `[aria-label^="${label}"]`;

  it.each([
    [`${node('Actor Alice')} .name`, 'a', 'Alice'],
    [`${node('Message 1 of 5')} .text`, 'first', 'hello'],
    [`${node('Message 2 of 5')} .text.beside`, 'second', 'think'],
    ['.f-group .condition', '@messages[2]', undefined],
  ])('edits what a double click hits in place: %s', async (selector, id, value) => {
    await show();
    const shown = element.querySelector(selector)!.textContent!.replace(/^\[|\]$/g, '');
    const before = store.model();

    await doubleClick(selector);

    expect(selection().ids()).toEqual([id]);
    const field = renameField()!;
    expect(field.value).toBe(value ?? shown);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
    await type(field, 'changed');
    expect(renameField()).toBeNull();
    expect(store.model()).not.toBe(before);
    store.undo();
    expect(store.model()).toBe(before);
    expect(store.canUndo()).toBe(false);
  });

  it.each([
    ['Escape', 'Other'],
    ['Enter', ''],
  ])('keeps the name after a double click with %s and "%s"', async (key, value) => {
    await show();
    const before = store.model();

    await doubleClick(`${node('Actor Alice')} .name`);
    await type(renameField()!, value, key);

    expect(renameField()).toBeNull();
    expect(store.model()).toBe(before);
  });

  it('does not edit after a drag, during a walkthrough or in a locked document', async () => {
    await show();
    const name = `${node('Actor Alice')} .name`;
    element.querySelector(name)!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('pointerup', { clientX: 40 }));
    await doubleClick(name);
    expect(renameField()).toBeNull();
    // Nor after a drag that ends where it began.
    element.querySelector(name)!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('pointerup'));
    element.querySelector(name)!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));
    document.dispatchEvent(new MouseEvent('pointermove'));
    document.dispatchEvent(new MouseEvent('pointerup'));
    await doubleClick(name);
    expect(renameField()).toBeNull();
    // A press that stays where it is counts again after the one behind it.
    for (let i = 0; i < 2; i++) {
      element.querySelector(name)!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      document.dispatchEvent(new MouseEvent('pointerup'));
    }

    const unlock = store.lock();
    await doubleClick(name);
    expect(renameField()).toBeNull();
    unlock();

    const walkthrough = open.injector.get(WalkthroughStore);
    walkthrough.start();
    await fixture.whenStable();
    expect(store.locked()).toBe(true);
    await doubleClick(name);
    expect(renameField()).toBeNull();
    walkthrough.end();
    await fixture.whenStable();

    await doubleClick(name);
    expect(renameField()!.value).toBe('Alice');
  });

  it('adds participants with the toolbar, each with a name of its own', async () => {
    await show(sequenceDiagramKind.create('Empty'));

    await click('[data-action="add-participant"]');
    await click('[data-action="add-participant"]');

    expect(store.model().participants.map((p) => p.name)).toEqual(['Participant', 'Participant2']);
    expect(selection().ids()).toEqual([participants()[1]]);
  });
});
