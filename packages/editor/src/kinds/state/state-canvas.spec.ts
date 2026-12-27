import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  drawStateTransitions,
  layoutStateDiagram,
  parseStateDiagram,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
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
    entry: reset
    exit: log
  - id: ready
    name: Ready
    color: blue
    parent: open
  - id: done
    type: final
transitions:
  - id: begin
    from: start
    to: open
  - id: check
    from: draft
    to: ready
    trigger: check
    guard: valid
  - id: close
    from: open
    to: done
    trigger: close
`;

describe('state diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(stateDiagramEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function drawn(): Promise<void> {
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
  }
  async function open(model: StateDiagram = parseStateDiagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(stateDiagramEditor, { model, name: 'Order' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as StateDiagram;
  const state = (document: OpenDocument, id: string) =>
    model(document).states.find((s) => s.id === id);
  const layout = (document: OpenDocument) => layoutStateDiagram(model(document)).elements;
  const named = (label: string) =>
    element.querySelector<HTMLElement>(`[aria-label^="${label}"]:is(.f-node, .f-group)`)!;
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const heading = () =>
    [...element.querySelectorAll('cx-state-inspector .heading > *')].map((e) =>
      e.textContent?.trim(),
    );

  it('loads its components only when a document is made', async () => {
    const module = await stateDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(stateDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(stateDiagramEditor.importPatterns).toEqual(
      module.kind.importers?.flatMap((importer) => importer.filePatterns),
    );
    expect(module.kind).toBe(stateDiagramKind);
  });

  it('shows what the SVG shows, at the same places, also inside other states', async () => {
    await open();
    const diagram = parseStateDiagram(SAMPLE);
    const { elements } = layoutStateDiagram(diagram);
    const rect = (id: string) => elements.get(id)!;

    expect(canvas().groups()).toMatchObject([
      {
        id: 'open',
        position: { x: rect('open').x, y: rect('open').y },
        size: { width: rect('open').width, height: rect('open').height },
      },
    ]);
    expect(
      canvas()
        .nodes()
        .map(({ id, position, parentId }) => [id, position, parentId]),
    ).toEqual(
      ['start', 'draft', 'ready', 'done'].map((id) => [
        id,
        { x: rect(id).x, y: rect(id).y },
        id === 'draft' || id === 'ready' ? 'open' : undefined,
      ]),
    );
    const draft = named('State Draft').querySelector<HTMLElement>('.state-card')!;
    expect(draft.querySelector('.name')!.textContent).toBe('Draft');
    expect(draft.querySelector('.activities')!.textContent).toBe('entry / reset\nexit / log');
    expect(draft.style.width).toBe(`${rect('draft').width}px`);
    expect(draft.style.height).toBe(`${rect('draft').height}px`);
    expect(named('State Open').querySelector('.name')!.textContent).toBe('Open');
    expect(named('Start').querySelector('.state-dot')).not.toBeNull();
    expect(named('End').querySelector('.state-dot.final')).not.toBeNull();
  });

  it('draws the lines and labels of the SVG, also to a state with others inside', async () => {
    await open();
    const diagram = parseStateDiagram(SAMPLE);
    const svg = drawStateTransitions(diagram, layoutStateDiagram(diagram));
    const connections = canvas().connections();

    expect(connections.map((c) => c.path)).toEqual(svg.transitions.map((t) => t.points));
    expect(connections[1]).toMatchObject({
      sourceId: 'draft',
      targetId: 'ready',
      endMarker: 'arrow',
      label: 'Transition from Draft to Ready, check [valid]',
    });
    expect(connections.flatMap((c) => c.texts!.map((t) => t.text))).toEqual(
      svg.texts.map((t) => t.text),
    );
    // Ends on the group, so that it can be drawn from and to it.
    expect(element.querySelector('.f-group .cx-dot')).not.toBeNull();
    expect(element.querySelectorAll('.f-group .cx-anchor')).toHaveLength(2);
  });

  it('shows the activities of a state with others inside as they are', async () => {
    await open(parseStateDiagram(SAMPLE.replace('name: Open\n', 'name: Open\n    entry: greet\n')));

    expect(named('State Open').querySelector('.activities')!.textContent).toBe('entry / greet');
  });

  it.each([
    ['two states in each other', '    parent: b\n', '    parent: a\n'],
    ['a state in itself', '    parent: a\n', ''],
  ])('opens %s as plain cards, which can be moved', async (_, first, second) => {
    const document = await open(
      parseStateDiagram(`kind: state-diagram
version: 1
name: Circle
states:
  - id: a
    name: A
${first}  - id: b
    name: B
${second}`),
    );

    expect(canvas().groups()).toEqual([]);
    expect(
      canvas()
        .nodes()
        .map((node) => [node.id, node.parentId]),
    ).toEqual([
      ['a', undefined],
      ['b', undefined],
    ]);

    canvas().moved.emit([{ id: 'a', position: { x: 300, y: 40 } }]);
    await settle();
    expect(state(document, 'a')!.position).toEqual({ x: 300, y: 40 });
  });

  it('changes nothing by opening', async () => {
    const files = TestBed.inject(DocumentFiles);
    host.writeFile('order.uml.yaml', SAMPLE);
    host.pickNext('order.uml.yaml');
    await files.open();
    await drawn();

    const [opened] = registry.documents();
    expect(opened!.store.kind.id).toBe('state-diagram');
    expect(opened!.store.dirty()).toBe(false);
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(stateDiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Order.uml.yaml')).toContain('kind: state-diagram');
  });

  it('adds a state, a start and an end, and deletes them', async () => {
    const document = await open(stateDiagramKind.create('Empty'));

    await click('.empty-diagram button');
    await click('[data-action=add-start]');
    await click('[data-action=add-end]');

    expect(model(document).states.map((s) => [s.type, s.name])).toEqual([
      ['state', 'State'],
      ['initial', undefined],
      ['final', undefined],
    ]);
    expect(element.querySelector('.empty-diagram')).toBeNull();
    await click('[data-action=delete]');
    expect(model(document).states).toHaveLength(2);
  });

  it('moves the states inside with a state, as one undo step', async () => {
    const document = await open();
    const before = model(document);
    const at = layout(document);

    // As f-flow reports a move with the keyboard: only the group.
    const { x, y } = at.get('open')!;
    canvas().moved.emit([{ id: 'open', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    for (const id of ['draft', 'ready']) {
      expect(state(document, id)!.position).toEqual({
        x: at.get(id)!.x + 300,
        y: at.get(id)!.y + 20,
      });
    }
    expect(state(document, 'open')!.position).toBeUndefined();
    expect(state(document, 'done')!.position).toEqual({
      x: at.get('done')!.x,
      y: at.get('done')!.y,
    });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('does not change a diagram for a move to where things are', async () => {
    const document = await open();
    const before = model(document);
    const { x, y } = layout(document).get('done')!;

    canvas().moved.emit([{ id: 'done', position: { x, y } }]);
    await settle();

    expect(model(document)).toBe(before);
  });

  it('renames a state in place, also one with others inside', async () => {
    const document = await open();
    const field = () => element.querySelector<HTMLTextAreaElement>('.rename')!;

    await select(document, 'ready');
    await press(element.querySelector('f-flow')!, 'F2');
    field().value = 'Checked';
    await press(field(), 'Enter');
    expect(state(document, 'ready')!.name).toBe('Checked');

    named('State Open').querySelector('.name')!.dispatchEvent(new MouseEvent('dblclick'));
    await settle();
    field().value = 'Active';
    await press(field(), 'Enter');
    expect(state(document, 'open')!.name).toBe('Active');

    named('State Active').querySelector('.name')!.dispatchEvent(new MouseEvent('dblclick'));
    await settle();
    field().value = 'Other';
    await press(field(), 'Escape');
    expect(state(document, 'open')!.name).toBe('Active');
  });

  it('adds a transition drawn from one state to another, but none into a start', async () => {
    const document = await open();

    canvas().connectRequested.emit({ sourceId: 'ready', targetId: 'open' });
    await settle();
    expect(model(document).transitions.at(-1)).toMatchObject({ from: 'ready', to: 'open' });
    const added = model(document);

    canvas().connectRequested.emit({ sourceId: 'ready', targetId: 'start' });
    await settle();
    expect(model(document)).toBe(added);
    expect(element.querySelector('cx-state-canvas .announcement')!.textContent).toBe(
      'No transition from Ready to Start',
    );
  });

  it('moves an end of a transition to another state', async () => {
    const document = await open();

    canvas().relinked.emit({ id: 'close', sourceId: 'ready', targetId: 'done' });
    await settle();

    expect(model(document).transitions.at(-1)).toMatchObject({ from: 'ready', to: 'done' });
  });

  it('removes a state with those inside and their transitions', async () => {
    const document = await open();

    await select(document, 'open');
    await click('[data-action=delete]');

    expect(model(document).states.map((s) => s.id)).toEqual(['start', 'done']);
    expect(model(document).transitions).toEqual([]);
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();
    expect(heading()).toEqual(['Diagram', 'Order']);

    await select(document, 'open');
    expect(heading()).toEqual(['State', 'Open']);
    await select(document, 'start');
    expect(heading()).toEqual(['Start', 'Start']);
    await select(document, 'check');
    expect(heading()).toEqual(['Transition', 'Draft → Ready']);
    await select(document, 'open', 'done');
    expect(heading()).toEqual(['Selection', '2 elements']);

    await select(document, 'draft');
    const field = element.querySelector<HTMLInputElement>('cx-state-inspector [name=name]')!;
    field.value = '';
    field.dispatchEvent(new Event('change'));
    await settle();
    // A state needs its name.
    expect(field.value).toBe('Draft');
    expect(state(document, 'draft')!.name).toBe('Draft');
  });

  it('marks the state that would take what is dragged, and drops into it as one step', async () => {
    const document = await open();
    const before = model(document);
    const { x, y, width, height } = layout(document).get('done')!;
    const ready = layout(document).get('ready')!;
    const at = { x: ready.x + ready.width / 2, y: ready.y + ready.height / 2 };
    const marked = () =>
      [...element.querySelectorAll('.drop-target')].map(
        (e) => e.querySelector('.name')!.textContent,
      );

    canvas().draggedOver.emit({ ids: ['open'], at });
    await settle();
    expect(marked()).toEqual([]);

    canvas().draggedOver.emit({ ids: ['draft'], at });
    await settle();
    expect(marked()).toEqual(['Ready']);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);

    canvas().moved.emit([{ id: 'done', position: { x: x + width, y: y + height }, at }]);
    await settle();
    // Nothing lies in an end, but it may lie in a state.
    expect(state(document, 'done')!.parent).toBe('ready');
    expect(element.querySelector('cx-state-canvas .announcement')!.textContent).toBe(
      'End moved into Ready',
    );
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('puts states into another and out again from the inspector', async () => {
    const document = await open();
    const before = model(document);
    const choose = async (value: string) => {
      element.querySelector<HTMLSelectElement>('cx-state-inspector [name=parent]')!.value = value;
      await click('[data-action=move-into]');
    };
    /** One state has a list that applies what is chosen. */
    const pick = async (value: string) => {
      const list = element.querySelector<HTMLSelectElement>('cx-state-inspector [name=parent]')!;
      list.value = value;
      list.dispatchEvent(new Event('change'));
      await settle();
    };
    const options = () =>
      [...element.querySelectorAll('cx-state-inspector [name=parent] option')].map((o) =>
        o.textContent!.trim(),
      );
    const said = () => element.querySelector('cx-state-inspector .announcement')!.textContent;

    // Nothing can take it, and it lies in nothing.
    await select(document, 'open');
    expect(options()).toEqual(['None']);
    await select(document, 'ready');
    expect(options()).toEqual(['None', 'Open', 'Draft']);
    await pick('draft');
    expect(state(document, 'ready')!.parent).toBe('draft');
    expect(said()).toBe('Ready moved into Draft');
    await pick('');
    expect(state(document, 'ready')!.parent).toBeUndefined();
    expect(said()).toBe('Ready moved out of Draft');
    document.store.undo();
    document.store.undo();
    expect(model(document)).toBe(before);

    await select(document, 'draft', 'done');
    expect(options()[0]).toBe('Different states');
    await choose('ready');
    expect([state(document, 'draft')!.parent, state(document, 'done')!.parent]).toEqual([
      'ready',
      'ready',
    ]);
    expect(said()).toBe('Draft and End moved into Ready');
  });

  it('lays out anew and changes the direction', async () => {
    const document = await open();
    canvas().moved.emit([{ id: 'done', position: { x: 900, y: 40 } }]);
    await settle();

    await click('[data-action=layout]');
    const items = [...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]')];
    items.find((item) => item.textContent!.includes('Lay out anew'))!.click();
    await settle();

    expect(model(document).states.some((s) => s.position)).toBe(false);
  });
});
