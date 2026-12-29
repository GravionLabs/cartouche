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
import { ViewMode } from '../../canvas/view-mode';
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

  describe('an empty diagram', () => {
    const buttons = () => [
      ...element.querySelectorAll<HTMLButtonElement>('cx-activity-canvas .empty-diagram button'),
    ];
    const focused = () => document.activeElement?.localName;
    const pressN = async () => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
      );
      await settle();
    };
    let opened: OpenDocument;

    beforeEach(async () => {
      // The focus only works in a page.
      document.body.appendChild(element);
      opened = await open(activityDiagramKind.create('Empty'));
    });

    afterEach(() => element.remove());

    const expectAdded = (added: object, message: string) => {
      const [only, ...more] = model(opened).nodes;
      expect(only).toMatchObject(added);
      expect(more).toEqual([]);
      expect(opened.injector.get(Selection).ids()).toEqual([only!.id]);
      expect(said()).toContain(message);
      expect(focused()).toBe('f-flow');
    };

    it('offers the start first and emphasized', () => {
      expect(buttons().map((b) => b.textContent?.trim())).toEqual(['Add start', 'Add action']);
      expect(buttons().map((b) => b.classList.contains('hx-button-outlined'))).toEqual([
        false,
        true,
      ]);
    });

    it.each([
      ['the first button', async () => buttons()[0]!.click()],
      ['N', pressN],
    ])('adds the start with %s, in view, as one undo step', async (_, add) => {
      const fit = vi.spyOn(canvas(), 'fitWhenDrawn');

      await add();
      await settle();

      expectAdded({ type: 'initial' }, 'Start added');
      expect(fit).toHaveBeenCalled();
      opened.store.undo();
      expect(model(opened).nodes).toEqual([]);
      expect(opened.store.canUndo()).toBe(false);
    });

    it('adds the other element with the second button, and takes the focus', async () => {
      buttons()[1]!.click();
      await settle();

      expect(buttons()).toEqual([]);
      expectAdded({ type: 'action', name: 'Action' }, 'Action added');
    });

    it('changes nothing while locked', async () => {
      opened.store.lock();

      await pressN();
      for (const button of buttons()) button.click();
      await settle();

      expect(model(opened).nodes).toEqual([]);
      expect(opened.injector.get(Selection).ids()).toEqual([]);
    });
  });

  it('adds every type of node and deletes one', async () => {
    const document = await open(activityDiagramKind.create('Empty'));

    await click('.empty-diagram button:last-of-type');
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

  // Two lanes beside each other, with a node outside them in the strip after them.
  const LANED = `kind: activity-diagram
version: 1
name: Order
lanes:
  - id: sales
    name: Sales
  - id: stock
    name: Stock
nodes:
  - id: take
    name: Take order
    lane: sales
  - id: confirm
    name: Confirm
    lane: sales
  - id: pick
    name: Pick
    lane: stock
  - id: note
    name: Note
flows:
  - id: one
    from: take
    to: confirm
  - id: two
    from: confirm
    to: pick
`;
  const laned = () => parseActivityDiagram(LANED);
  const bands = (document: OpenDocument) => {
    const { lanes, outside } = layoutActivityDiagram(model(document));
    return { sales: lanes![0]!, stock: lanes![1]!, outside: outside! };
  };
  const middle = ({
    x,
    y,
    width,
    height,
  }: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => ({
    x: x + width / 2,
    y: y + height / 2,
  });
  /** The move of a drag that lets go at `at`, with the nodes shifted as the pointer went. */
  const dragged = (document: OpenDocument, ids: string[], at: { x: number; y: number }) => {
    const from = middle(layout(document).get(ids[0]!)!);
    return ids.map((id) => {
      const { x, y } = layout(document).get(id)!;
      return { id, position: { x: x + at.x - from.x, y: y + at.y - from.y }, at };
    });
  };
  const lanesOf = (document: OpenDocument) =>
    Object.fromEntries(model(document).nodes.map((n) => [n.id, n.lane]));
  const groups = () => [...element.querySelectorAll<HTMLElement>('cx-activity-canvas .f-group')];
  const marked = () =>
    [...element.querySelectorAll('.activity-lane.drop-target .lane-name')].map(
      (e) => e.textContent,
    );

  it('shows the lanes where the layout places them, behind nodes and flows', async () => {
    const document = await open(laned());
    const { sales, stock } = bands(document);

    expect(canvas().groups()).toMatchObject(
      [sales, stock].map((band) => ({
        id: band.id,
        position: { x: band.x, y: band.y },
        size: { width: band.width, height: band.height },
        inert: true,
      })),
    );
    expect(groups().map((g) => g.textContent!.trim())).toEqual(['Sales', 'Stock']);
    expect(groups().map((g) => g.getAttribute('aria-label'))).toEqual(['Lane Sales', 'Lane Stock']);
    const name = groups()[0]!.querySelector<HTMLElement>('.lane-name')!;
    expect([name.style.left, name.style.top]).toEqual([
      `${sales.heading.x - sales.x}px`,
      `${sales.heading.y - sales.y}px`,
    ]);
    expect(name.classList).toContain('edge-bottom');
    // The layer of the groups comes before those of the lines and nodes.
    const behind = groups()[0]!.compareDocumentPosition(named('Action Take order'));
    expect(behind & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['bottom-top', 'edge-top'],
    ['left-right', 'edge-right'],
    ['right-left', 'edge-left'],
  ])('draws the line of a lane name toward the nodes for %s', async (direction, edge) => {
    await open(
      parseActivityDiagram(LANED.replace('name: Order', `name: Order\ndirection: ${direction}`)),
    );

    expect(element.querySelector('.lane-name')!.classList).toContain(edge);
  });

  it('does not let a lane be selected, focused, dragged or connected', async () => {
    const document = await open(laned());
    const before = model(document);

    for (const lane of groups()) {
      expect(lane.hasAttribute('tabindex')).toBe(false);
      expect(lane.hasAttribute('data-cx-id')).toBe(false);
      expect(lane.querySelector('.cx-dot, .cx-group-end, .cx-anchor')).toBeNull();
      expect(lane.classList).toContain('f-group-selection-disabled');
      expect(lane.classList).toContain('f-group-dragging-disabled');
    }
    // Select everything, then Delete on the canvas: the lanes stay.
    await press(element.querySelector('f-flow')!, 'Delete');
    expect(model(document)).toBe(before);
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }));
    await settle();
    expect(document.injector.get(Selection).ids()).toContain('take');
    expect(document.injector.get(Selection).ids()).not.toContain('sales');
    await press(element.querySelector('f-flow')!, 'Delete');
    expect(model(document).lanes).toEqual(before.lanes);
  });

  it('gives a node dropped into another lane that lane, in one undo step', async () => {
    const document = await open(laned());
    const before = model(document);
    const to = middle(bands(document).stock);
    const [move] = dragged(document, ['take'], to);

    canvas().moved.emit([move!]);
    await settle();

    expect(node(document, 'take')).toMatchObject({
      lane: 'stock',
      position: { x: Math.round(move!.position.x), y: Math.round(move!.position.y) },
    });
    expect(said()).toBe('Take order moved into lane Stock');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it.each(['in the strip', 'outside all lanes'])(
    'takes the lane of a node dropped %s',
    async (where) => {
      const document = await open(laned());
      const { sales, outside } = bands(document);
      const to =
        where === 'in the strip' ? middle(outside) : { x: sales.x - 200, y: sales.y - 200 };

      canvas().moved.emit(dragged(document, ['take'], to));
      await settle();

      expect(node(document, 'take')!.lane).toBeUndefined();
      expect(node(document, 'take')!.position).toBeDefined();
      expect(said()).toBe('Take order moved out of lane Sales');
    },
  );

  it('moves several dragged nodes together into the lane under the pointer', async () => {
    const document = await open(laned());
    const before = model(document);

    canvas().moved.emit(dragged(document, ['take', 'note'], middle(bands(document).stock)));
    await settle();

    expect(lanesOf(document)).toEqual({
      take: 'stock',
      confirm: 'sales',
      pick: 'stock',
      note: 'stock',
    });
    expect(said()).toBe('Take order and Note moved into lane Stock');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('marks the lane that would take what is dragged', async () => {
    const document = await open(laned());
    const { sales, stock, outside } = bands(document);
    const over = async (at: { x: number; y: number } | undefined) => {
      canvas().draggedOver.emit(at && { ids: ['take'], at });
      await settle();
      return marked();
    };

    expect(await over(middle(stock))).toEqual(['Stock']);
    // Its own lane takes nothing from it, and neither does the strip.
    expect(await over(middle(sales))).toEqual([]);
    expect(await over(middle(outside))).toEqual([]);
    expect(await over(middle(stock))).toEqual(['Stock']);
    expect(await over(undefined)).toEqual([]);
  });

  it('changes the lane of a node moved without a pointer by where its middle goes', async () => {
    const document = await open(laned());
    const { x, y, width, height } = layout(document).get('take')!;
    const { stock } = bands(document);

    canvas().moved.emit([
      { id: 'take', position: { x: middle(stock).x - width / 2, y: middle(stock).y - height / 2 } },
    ]);
    await settle();
    expect(node(document, 'take')!.lane).toBe('stock');
    expect(said()).toBe('Take order moved into lane Stock');

    document.store.undo();
    const before = model(document);
    // A small step stays in the lane; put down where it was, nothing changes at all.
    canvas().moved.emit([{ id: 'take', position: { x, y } }]);
    await settle();
    expect(model(document)).toBe(before);
    canvas().moved.emit([{ id: 'take', position: { x: x + 10, y } }]);
    await settle();
    expect(node(document, 'take')!.lane).toBe('sales');
  });

  it('gives each node moved without a pointer the lane it is moved to', async () => {
    const document = await open(laned());
    const { sales } = bands(document);
    const at = layout(document);
    const shift = (id: string, to: number) => {
      const { y, width } = at.get(id)!;
      return { id, position: { x: to - width / 2, y } };
    };

    canvas().moved.emit([shift('take', sales.x - 300), shift('note', middle(sales).x)]);
    await settle();

    expect(node(document, 'take')!.lane).toBeUndefined();
    expect(node(document, 'note')!.lane).toBe('sales');
    expect(said()).toBe('Take order moved out of lane Sales, Note moved into lane Sales');
  });

  it('gives the action added beside a node the lane of that node', async () => {
    const document = await open(laned());

    await select(document, 'pick');
    await press(element.querySelector('f-flow')!, 'n');

    expect(model(document).nodes).toHaveLength(5);
    expect(model(document).nodes.at(-1)!.lane).toBe('stock');
  });

  it('keeps the lanes of a diagram that names none', async () => {
    const document = await open(
      parseActivityDiagram(SAMPLE.replace('name: Ship', 'name: Ship\n    lane: gone')),
    );
    const { x, y } = layout(document).get('ship')!;

    canvas().moved.emit([{ id: 'ship', position: { x: x + 40, y }, at: { x, y } }]);
    canvas().draggedOver.emit({ ids: ['ship'], at: { x, y } });
    await settle();

    expect(node(document, 'ship')!.lane).toBe('gone');
    expect(canvas().groups()).toEqual([]);
    expect(said()).toBe('');
  });

  describe('the guard of a flow', () => {
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea[aria-label="Guard"]');
    const line = (id: string) => element.querySelector<HTMLElement>(`f-connection[id="${id}"]`)!;
    const doubleClick = async (id: string) => {
      line(id)
        .querySelector('.cx-line-text')!
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await settle();
    };
    const type = async (value: string, key = 'Enter') => {
      field()!.value = value;
      field()!.dispatchEvent(new Event('input', { bubbles: true }));
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    const leave = async (value: string) => {
      field()!.value = value;
      field()!.dispatchEvent(new FocusEvent('blur'));
      await settle();
    };
    async function selected(...ids: string[]) {
      const opened = await open();
      await select(opened, ...ids);
      return opened;
    }
    const flow = (opened: OpenDocument, id: string) =>
      model(opened).flows.find((f) => f.id === id)!;

    it('is edited in place after a double click, without brackets, as one undo step', async () => {
      const opened = await open();
      const before = model(opened);

      await doubleClick('yes');
      expect(field()!.value).toBe('paid');
      expect(opened.injector.get(Selection).ids()).toEqual(['yes']);
      await type('  settled ');

      expect(flow(opened, 'yes').guard).toBe('settled');
      expect(field()).toBeNull();
      expect(said()).toBe('Guard changed');
      opened.store.undo();
      expect(opened.store.model()).toBe(before);
    });

    it.each(['Enter', 'F2'])(
      'is started with %s on the selected flow that has none',
      async (key) => {
        const opened = await selected('then');

        await press(document.body, key);
        expect(field()!.value).toBe('');
        await type('ready');

        expect(flow(opened, 'then').guard).toBe('ready');
      },
    );

    it('is kept when the field is left', async () => {
      const opened = await selected('yes');

      await press(document.body, 'Enter');
      await leave('settled');

      expect(field()).toBeNull();
      expect(flow(opened, 'yes').guard).toBe('settled');
    });

    it('is removed by an empty field', async () => {
      const opened = await selected('yes');

      await press(document.body, 'F2');
      await type(' ');

      expect(flow(opened, 'yes')).not.toHaveProperty('guard');
      expect(said()).toBe('Guard removed');
    });

    it('stays as it was after Escape, and after Enter without a change', async () => {
      const opened = await selected('yes');
      const before = opened.store.model();

      await press(document.body, 'Enter');
      await type('other', 'Escape');
      await press(document.body, 'Enter');
      await type('paid');

      expect(field()).toBeNull();
      expect(opened.store.model()).toBe(before);
      expect(opened.store.canUndo()).toBe(false);
    });

    it.each(['view mode', 'a locked document'])('is not offered in %s', async (mode) => {
      const opened = await selected('yes');
      if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
      else opened.store.lock();
      await settle();

      await doubleClick('yes');
      await press(document.body, 'Enter');
      await press(document.body, 'F2');

      expect(field()).toBeNull();
    });
  });
});
