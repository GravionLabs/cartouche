import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type Flowchart,
  flowchartKind,
  layoutFlowchart,
  parseFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
import { Shell } from '../../shell/shell';
import { groupNodes, removeElements } from './flowchart-changes';
import { flowchartEditor } from './flowchart-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - id: start
    shape: terminator
    text: Order received
  - id: stock
    shape: decision
    text: In stock?
  - id: store
    shape: database
    text: Orders
    color: blue
  - id: ship
    type: group
    text: Shipping
  - id: pack
    shape: subprocess
    text: Pack
    parent: ship
lines:
  - id: check
    from: start
    to: stock
    style: thick
  - id: yes
    from: stock
    to: pack
    text: yes
    style: dotted
  - id: save
    from: stock
    to: store
    arrow: both
  - id: near
    from: store
    to: ship
    arrow: none
`;

describe('flowchart editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(flowchartEditor)],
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
  async function open(model: Flowchart = parseFlowchart(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(flowchartEditor, { model, name: 'Order' });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as Flowchart;
  const said = () =>
    [...element.querySelectorAll('cx-flowchart-canvas .announcement')]
      .map((e) => e.textContent)
      .join('');
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const field = () =>
    vi.waitFor(() => {
      const found = element.querySelector<HTMLTextAreaElement>('cx-flowchart-canvas .rename')!;
      expect(found).not.toBeNull();
      return found;
    });

  it('loads its components only when a document is made', async () => {
    const module = await flowchartEditor.load();
    const { id, filePatterns } = module.kind;

    expect(flowchartEditor).toMatchObject({ id, filePatterns });
    expect(module.kind).toBe(flowchartKind);
  });

  it('draws the shapes, frames and lines at the places of the SVG', async () => {
    const document = await open();
    const { elements, routes, labels } = layoutFlowchart(model(document));

    expect(canvas().groups()).toMatchObject([
      { id: 'ship', position: { x: elements.get('ship')!.x, y: elements.get('ship')!.y } },
    ]);
    expect(
      canvas()
        .nodes()
        .map(({ id }) => id),
    ).toEqual(['start', 'stock', 'store', 'pack']);
    expect(canvas().connections()).toMatchObject([
      { id: 'check', stroke: 'thick', endMarker: 'arrow', path: routes.get('check') },
      {
        id: 'yes',
        stroke: 'dotted',
        texts: [{ text: 'yes', position: { x: labels[0]!.x }, size: labels[0]!.box }],
      },
      { id: 'save', startMarker: 'arrow-start', endMarker: 'arrow' },
      { id: 'near', label: 'Line between Orders and Shipping' },
    ]);
    expect(canvas().connections()[3]).not.toHaveProperty('endMarker');
    expect(element.querySelectorAll('.flow-node path.outline')).toHaveLength(4);
    expect(element.querySelectorAll('.flow-node path.detail')).toHaveLength(2);
    expect(element.querySelector('f-connection.cx-dotted')).not.toBeNull();
    expect(element.querySelector('f-connection.cx-thick')).not.toBeNull();
    expect(document.store.canUndo()).toBe(false);
  });

  it('saves a new flowchart with the ending of the kind', async () => {
    const document = await open(flowchartKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Order.flow.yaml')).toContain('kind: flowchart');
  });

  it('adds each shape from the toolbar and deletes it, telling both', async () => {
    const document = await open(flowchartKind.create('New'));
    const shapes = [
      'process',
      'decision',
      'terminator',
      'input-output',
      'database',
      'subprocess',
      'circle',
    ];
    for (const shape of shapes) {
      element.querySelector<HTMLElement>(`[data-action="add-${shape}"]`)!.click();
      await settle();
    }

    expect(model(document).nodes.map(({ shape }) => shape ?? 'process')).toEqual(shapes);
    expect(said()).toContain('Circle added');

    canvas().deleteRequested.emit(['circle']);
    await settle();
    expect(model(document).nodes).toHaveLength(6);
    expect(said()).toContain('Circle removed');
    document.store.undo();
    expect(model(document).nodes).toHaveLength(7);
  });

  describe('an empty diagram', () => {
    const buttons = () => [
      ...element.querySelectorAll<HTMLButtonElement>('cx-flowchart-canvas .empty-diagram button'),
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
      opened = await open(flowchartKind.create('New'));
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
      expect(buttons().map((b) => b.textContent?.trim())).toEqual(['Add start', 'Add process']);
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

      expectAdded({ shape: 'terminator', text: 'Start' }, 'Start added');
      expect(fit).toHaveBeenCalled();
      opened.store.undo();
      expect(model(opened).nodes).toEqual([]);
      expect(opened.store.canUndo()).toBe(false);
    });

    it('adds the other element with the second button, and takes the focus', async () => {
      buttons()[1]!.click();
      await settle();

      expect(buttons()).toEqual([]);
      expectAdded({ text: 'Process' }, 'Process added');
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

  it('adds a process with the button of an empty flowchart and tells it', async () => {
    const document = await open(flowchartKind.create('New'));

    element.querySelector<HTMLElement>('.empty-diagram button:last-of-type')!.click();
    await settle();

    expect(model(document).nodes).toHaveLength(1);
    expect(said()).toContain('Process added');
    document.store.undo();
    expect(model(document).nodes).toHaveLength(0);
  });

  it('moves the text of a database down as far as the SVG does', async () => {
    await open();

    const contents = [...element.querySelectorAll<HTMLElement>('.flow-node .content')];

    // start, stock, store (the database), pack
    expect(contents.map(({ style }) => style.top)).toEqual(['0px', '0px', '7.5px', '0px']);
  });

  it('moves a node as one undo step', async () => {
    const document = await open();
    const before = model(document);
    const { x, y } = layoutFlowchart(before).elements.get('store')!;

    canvas().moved.emit([{ id: 'store', position: { x: x + 200, y } }]);
    await settle();

    expect(layoutFlowchart(model(document)).elements.get('store')).toMatchObject({ x: x + 200, y });
    expect(said()).toContain('Orders moved');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('drags a node and a group into a group and out again, each as one undo step', async () => {
    const document = await open();
    const parentOf = (id: string) => model(document).nodes.find((n) => n.id === id)?.parent;
    const drop = async (id: string, at: { x: number; y: number }) => {
      canvas().moved.emit([{ id, position: at, at }]);
      await settle();
    };
    const inShipping = () => {
      const { x, y, width, height } = layoutFlowchart(model(document)).elements.get('ship')!;
      return { x: x + width - 1, y: y + height - 1 };
    };

    await drop('start', inShipping());
    expect(parentOf('start')).toBe('ship');
    expect(said()).toContain('Order received moved into Shipping');
    await drop('start', { x: 2000, y: 2000 });
    expect(parentOf('start')).toBeUndefined();
    document.store.undo();
    expect(parentOf('start')).toBe('ship');

    document.store.apply((current) => groupNodes(current as Flowchart, ['store']).diagram);
    await settle();
    const group = parentOf('store')!;
    // `near` joins the store with Shipping, which cannot take what holds the store.
    const before = model(document);
    await drop(group, inShipping());
    expect(parentOf(group)).toBeUndefined();
    document.store.apply((current) => removeElements(current as Flowchart, ['near']));
    await settle();
    await drop(group, inShipping());
    expect(parentOf(group)).toBe('ship');
    expect(model(document)).not.toBe(before);
    document.store.undo();
    expect(parentOf(group)).toBeUndefined();
  });

  it('renames a node and a group in place', async () => {
    const document = await open();
    for (const [id, label] of [
      ['stock', 'Decision In stock?'],
      ['ship', 'Group Shipping'],
    ] as const) {
      await select(document, id);
      await press(element.querySelector(`[aria-label^="${label}"]`)!, 'F2');
      const input = await field();
      input.value = `${id} renamed`;
      await press(input, 'Enter');

      expect(model(document).nodes.find((n) => n.id === id)?.text).toBe(`${id} renamed`);
    }
  });

  it('draws a line, takes its text on the line and moves its end', async () => {
    const document = await open();

    canvas().connectRequested.emit({ sourceId: 'pack', targetId: 'store' });
    await settle();
    const { id } = model(document).lines.at(-1)!;
    expect(said()).toContain('Line from Pack to Orders added');

    await press(element.querySelector('f-flow')!, 'Enter');
    const input = await field();
    input.value = 'done';
    await press(input, 'Enter');
    expect(model(document).lines.at(-1)?.text).toBe('done');

    canvas().relinked.emit({ id, sourceId: 'pack', targetId: 'start' });
    await settle();
    expect(model(document).lines.at(-1)?.to).toBe('start');
    expect(said()).toContain('Line now leads from Pack to Order received');

    document.store.undo();
    expect(model(document).lines.at(-1)?.to).toBe('store');
    document.store.undo();
    expect(model(document).lines.at(-1)).not.toHaveProperty('text');
    document.store.undo();
    expect(model(document).lines).toHaveLength(4);
  });

  it('tells that no line leads from a group into itself', async () => {
    const document = await open();
    const before = model(document);

    canvas().connectRequested.emit({ sourceId: 'ship', targetId: 'pack' });
    await settle();

    expect(model(document)).toBe(before);
    expect(said()).toContain('No line from Shipping to Pack');
  });
});
