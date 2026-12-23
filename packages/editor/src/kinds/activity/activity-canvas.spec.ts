import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type ActivityDiagram,
  activityDiagramKind,
  drawActivityFlows,
  layoutActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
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
    name: Check order
  - id: paid
    type: decision
    name: Paid?
  - id: split
    type: fork
  - id: ship
    name: Ship
    color: blue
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
    guard: not paid
  - id: go
    from: split
    to: ship
  - id: end
    from: ship
    to: done
`;

describe('activity diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(activityDiagramEditor)],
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
  async function open(model: ActivityDiagram = parseActivityDiagram(SAMPLE)) {
    const document = await registry.open(activityDiagramEditor, { model, name: 'Order' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as ActivityDiagram;
  const node = (document: OpenDocument, id: string) =>
    model(document).nodes.find((n) => n.id === id);
  const layout = (document: OpenDocument) => layoutActivityDiagram(model(document)).elements;
  const named = (label: string) =>
    element.querySelector<HTMLElement>(`.f-node[aria-label^="${label}"]`)!;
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
    [...element.querySelectorAll('cx-activity-inspector .heading > *')].map((e) =>
      e.textContent?.trim(),
    );
  const said = () => element.querySelector('cx-activity-canvas .announcement')!.textContent;

  it('loads its components only when a document is made', async () => {
    const module = await activityDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(activityDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(module.kind).toBe(activityDiagramKind);
  });

  it('shows the shapes of the SVG at the same places', async () => {
    const document = await open();
    const elements = layout(document);
    const drawing = drawActivityFlows(model(document), layoutActivityDiagram(model(document)));

    expect(
      canvas()
        .nodes()
        .map(({ id, position }) => [id, position]),
    ).toEqual(
      model(document).nodes.map(({ id }) => [
        id,
        { x: elements.get(id)!.x, y: elements.get(id)!.y },
      ]),
    );
    const card = named('Action Check order').querySelector<HTMLElement>('.activity-action')!;
    expect(card.textContent!.trim()).toBe('Check order');
    expect(card.style.width).toBe(`${elements.get('check')!.width}px`);
    expect(card.style.height).toBe(`${elements.get('check')!.height}px`);
    expect(named('Start').querySelector('.activity-initial')).not.toBeNull();
    expect(named('End').querySelector('.activity-final')).not.toBeNull();
    expect(named('Fork').querySelector('.activity-fork')).not.toBeNull();
    const name = named('Decision Paid?').querySelector<HTMLElement>('.decision-name')!;
    const box = drawing.names[0]!.box;
    expect(name.textContent).toBe('Paid?');
    expect(name.style.left).toBe(`${box.x - elements.get('paid')!.x}px`);
    expect(name.style.top).toBe(`${box.y - elements.get('paid')!.y}px`);
  });

  it('draws the lines and guards of the SVG', async () => {
    await open();
    const diagram = parseActivityDiagram(SAMPLE);
    const svg = drawActivityFlows(diagram, layoutActivityDiagram(diagram));
    const connections = canvas().connections();

    expect(connections.map((c) => c.path)).toEqual(svg.flows.map((f) => f.points));
    expect(connections[2]).toMatchObject({
      sourceId: 'paid',
      targetId: 'split',
      endMarker: 'arrow',
      label: 'Flow from Paid? to Fork, [paid]',
    });
    expect(connections.flatMap((c) => c.texts!.map((t) => [t.text, t.position]))).toEqual(
      svg.guards.map((g) => [g.text, { x: g.x, y: g.y }]),
    );
  });

  it('changes nothing by opening, and saves what was opened', async () => {
    const files = TestBed.inject(DocumentFiles);
    host.writeFile('order.uml.yaml', SAMPLE);
    host.pickNext('order.uml.yaml');
    await files.open();
    await drawn();

    const [opened] = registry.documents();
    expect(opened!.store.kind.id).toBe('activity-diagram');
    expect(opened!.store.dirty()).toBe(false);
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(activityDiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Order.uml.yaml')).toContain('kind: activity-diagram');
  });

  it('adds every type of node and deletes one', async () => {
    const document = await open(activityDiagramKind.create('Empty'));

    await click('.empty-diagram button');
    for (const action of ['add-action', 'add-decision', 'add-fork', 'add-start', 'add-end']) {
      await click(`[data-action=${action}]`);
    }

    expect(model(document).nodes.map((n) => [n.type, n.name])).toEqual([
      ['action', 'Action'],
      ['action', 'Action2'],
      ['decision', undefined],
      ['fork', undefined],
      ['initial', undefined],
      ['final', undefined],
    ]);
    expect(element.querySelector('.empty-diagram')).toBeNull();
    await click('[data-action=delete]');
    expect(model(document).nodes).toHaveLength(5);
  });

  it('moves a node as one undo step, and keeps the others where they are', async () => {
    const document = await open();
    const before = model(document);
    const at = layout(document);
    const { x, y } = at.get('ship')!;

    canvas().moved.emit([{ id: 'ship', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    expect(node(document, 'ship')!.position).toEqual({ x: x + 300, y: y + 20 });
    expect(node(document, 'done')!.position).toEqual({
      x: at.get('done')!.x,
      y: at.get('done')!.y,
    });
    document.store.undo();
    expect(model(document)).toBe(before);

    canvas().moved.emit([{ id: 'ship', position: { x, y } }]);
    await settle();
    expect(model(document)).toBe(before);
  });

  it('renames actions and decisions in place', async () => {
    const document = await open();
    const field = () => element.querySelector<HTMLTextAreaElement>('.rename')!;
    const flow = () => element.querySelector('f-flow')!;

    await select(document, 'ship');
    await press(flow(), 'F2');
    field().value = 'Send';
    await press(field(), 'Enter');
    expect(node(document, 'ship')!.name).toBe('Send');

    named('Decision Paid?')
      .querySelector('.activity-decision')!
      .dispatchEvent(new MouseEvent('dblclick'));
    await settle();
    field().value = 'Settled?';
    await press(field(), 'Enter');
    expect(node(document, 'paid')!.name).toBe('Settled?');

    await select(document, 'check');
    await press(flow(), 'F2');
    field().value = 'Other';
    await press(field(), 'Escape');
    expect(node(document, 'check')!.name).toBe('Check order');

    await select(document, 'split');
    await press(flow(), 'F2');
    expect(field()).toBeNull();
  });

  it('adds a flow from one node to another', async () => {
    const document = await open();

    canvas().connectRequested.emit({ sourceId: 'ship', targetId: 'check' });
    await settle();

    expect(model(document).flows.at(-1)).toMatchObject({ from: 'ship', to: 'check' });
    expect(said()).toBe('Flow from Ship to Check order added');
  });

  it.each([
    ['ship', 'start', 'No flow from Ship to Start: nothing leads into a start'],
    ['done', 'ship', 'No flow from End to Ship: nothing leads out of an end'],
  ])('refuses a flow from %s to %s and says why', async (sourceId, targetId, message) => {
    const document = await open();
    const before = model(document);

    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();

    expect(model(document)).toBe(before);
    expect(said()).toBe(message);
  });

  it('moves the ends of a flow, but not to where none may be', async () => {
    const document = await open();

    canvas().relinked.emit({ id: 'end', sourceId: 'split', targetId: 'done' });
    await settle();
    expect(model(document).flows.at(-1)).toMatchObject({ from: 'split', to: 'done' });
    const moved = model(document);

    canvas().relinked.emit({ id: 'end', sourceId: 'split', targetId: 'start' });
    await settle();
    expect(model(document)).toBe(moved);
    expect(said()).toBe('No flow from Fork to Start: nothing leads into a start');

    canvas().relinked.emit({ id: 'end', sourceId: 'done', targetId: 'done' });
    await settle();
    expect(model(document)).toBe(moved);
    expect(said()).toBe('No flow from End to End: nothing leads out of an end');
  });

  it('removes a node with its flows', async () => {
    const document = await open();

    await select(document, 'paid');
    await click('[data-action=delete]');

    expect(model(document).nodes).toHaveLength(5);
    expect(model(document).flows.map((f) => f.id)).toEqual(['begin', 'go', 'end']);
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();
    expect(heading()).toEqual(['Diagram', 'Order']);

    await select(document, 'check');
    expect(heading()).toEqual(['Action', 'Check order']);
    await select(document, 'split');
    expect(heading()).toEqual(['Fork', 'Fork']);
    await select(document, 'yes');
    expect(heading()).toEqual(['Flow', 'Paid? → Fork']);
    await select(document, 'check', 'ship');
    expect(heading()).toEqual(['Selection', '2 elements']);
  });

  it('lays out anew', async () => {
    const document = await open();
    canvas().moved.emit([{ id: 'done', position: { x: 900, y: 40 } }]);
    await settle();

    await click('[data-action=layout]');
    const items = [...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]')];
    items.find((item) => item.textContent!.includes('Lay out anew'))!.click();
    await settle();

    expect(model(document).nodes.some((n) => n.position)).toBe(false);
  });
});
