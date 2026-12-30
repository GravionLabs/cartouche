import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  layoutDataFlowDiagram,
  parseDataFlowDiagram,
  setDataFlowParent,
} from '@gravionlabs/cartouche-dfd';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
import { Shell } from '../../shell/shell';
import { dataFlowDiagramEditor } from './dfd-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: data-flow-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: external
    name: Customer
  - id: cloud
    type: boundary
    name: Cloud
  - id: later
    type: boundary
    name: Later
  - id: web
    name: Web
    description: Checks the order.
    parent: cloud
  - id: orders
    type: store
    name: Orders
    color: blue
    parent: cloud
flows:
  - id: order
    from: customer
    to: web
    text: order
    protocol: HTTPS
  - id: save
    from: web
    to: orders
`;

describe('data flow diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(dataFlowDiagramEditor)],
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
  async function open(model = parseDataFlowDiagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(dataFlowDiagramEditor, { model, name: 'Shop' });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as DataFlowDiagram;
  const elementOf = (document: OpenDocument, id: string) =>
    model(document).elements.find((e) => e.id === id);
  const lineOf = (id: string) =>
    canvas()
      .connections()
      .find((connection) => connection.id === id);
  const action = (id: string) =>
    element.querySelector<HTMLButtonElement>(`[data-action="add-${id}"]`)!;
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const field = () => element.querySelector<HTMLTextAreaElement>('cx-dfd-canvas .rename');
  const select = async (document: OpenDocument, id: string) => {
    document.injector.get(Selection).set([id]);
    await settle();
  };

  it('loads its components only when a document is made', async () => {
    const { kind } = await dataFlowDiagramEditor.load();
    const { id, label, filePatterns } = kind;

    expect(dataFlowDiagramEditor).toMatchObject({ id, label, filePatterns });
  });

  it('draws the shapes, boundaries and flows at the places of the SVG', async () => {
    const document = await open();
    const { elements, routes } = layoutDataFlowDiagram(model(document));
    const at = (id: string) => ({ x: elements.get(id)!.x, y: elements.get(id)!.y });

    expect(canvas().groups()).toMatchObject([
      { id: 'cloud', position: at('cloud'), label: 'Trust boundary Cloud, with elements inside' },
      { id: 'later', position: at('later'), label: 'Trust boundary Later' },
    ]);
    expect(canvas().nodes()).toMatchObject([
      { id: 'customer', position: at('customer'), label: 'External entity Customer' },
      { id: 'web', position: at('web'), label: 'Process Web', parentId: 'cloud' },
      { id: 'orders', position: at('orders'), label: 'Data store Orders' },
    ]);
    expect(lineOf('order')).toMatchObject({
      path: routes.get('order'),
      stroke: 'thick',
      endMarker: 'crossing',
      label: 'Flow from Customer to Web across the trust boundary Cloud, order, HTTPS',
      texts: [{ text: 'order\n[HTTPS]' }],
    });
    expect(lineOf('save')).toMatchObject({
      path: routes.get('save'),
      endMarker: 'arrow',
      label: 'Flow from Web to Orders',
      texts: [],
    });
    expect(lineOf('save')).not.toHaveProperty('stroke');

    const outline = (id: string) =>
      element.querySelector(`[data-cx-id="${id}"] .outline .lines`)!.getAttribute('d')!;
    // The two lines of a store, and closed outlines.
    expect(outline('orders').match(/[A-Z]/g)).toEqual(['M', 'H', 'M', 'H']);
    expect(outline('web')).toMatch(/A24 24 .*Z$/);
    expect(outline('customer')).toMatch(/A0 0 .*Z$/);
    expect(element.querySelector('[data-cx-id="web"] .description')?.textContent).toBe(
      'Checks the order.',
    );
    expect(document.store.canUndo()).toBe(false);
  });

  it('explains what is drawn in the legend, and nothing else', async () => {
    await open(parseDataFlowDiagram(SAMPLE.replace('from: customer', 'from: orders')));

    const rows = [...element.querySelectorAll('cx-relation-legend li')];

    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      'External entity',
      'Process',
      'Data store',
      'Trust boundary',
      'Data flow',
    ]);
  });

  it('marks a flow at once when an element moves into another boundary, and back', async () => {
    const document = await open();

    document.store.apply((current) =>
      setDataFlowParent(current as DataFlowDiagram, 'orders', 'later'),
    );
    await settle();
    expect(lineOf('save')).toMatchObject({
      stroke: 'thick',
      endMarker: 'crossing',
      label: 'Flow from Web to Orders across the trust boundaries Cloud and Later',
    });
    expect(element.querySelectorAll('f-connection.cx-thick')).toHaveLength(2);

    document.store.undo();
    await settle();
    expect(lineOf('save')).toMatchObject({ endMarker: 'arrow' });
    expect(element.querySelectorAll('f-connection.cx-thick')).toHaveLength(1);
  });

  it.each(['external', 'process', 'store', 'boundary'])(
    'adds, renames and deletes an element of the type %s, each as one step of undo',
    async (type) => {
      const document = await open(dataFlowDiagramKind.create('New'));
      const names = () => model(document).elements.map((e) => e.name);

      action(type).click();
      await settle();
      const [added] = model(document).elements;
      expect(added?.type).toBe(type);

      await press(element.querySelector(`[data-cx-id="${added!.id}"]`)!, 'F2');
      await until(() => expect(field()).not.toBeNull());
      field()!.value = 'Mine';
      await press(field()!, 'Enter');
      expect(names()).toEqual(['Mine']);

      canvas().deleteRequested.emit([added!.id]);
      await settle();
      expect(names()).toEqual([]);

      document.store.undo();
      expect(names()).toEqual(['Mine']);
      document.store.undo();
      expect(names()).toEqual([added!.name]);
      document.store.undo();
      expect(names()).toEqual([]);
      expect(document.store.canUndo()).toBe(false);
    },
  );

  it('adds a process with the button of an empty diagram', async () => {
    const document = await open(dataFlowDiagramKind.create('New'));

    element.querySelector<HTMLElement>('cx-dfd-canvas .empty-diagram button')!.click();
    await settle();

    expect(model(document).elements).toMatchObject([{ type: 'process', name: 'Process' }]);
    expect(element.querySelector('.empty-diagram')).toBeNull();
  });

  it('moves an element and a boundary, each as one step of undo', async () => {
    const document = await open();
    const before = model(document);
    const place = (id: string) => layoutDataFlowDiagram(model(document)).elements.get(id)!;
    const web = place('web');
    const cloud = place('cloud');

    // Without a pointer it stays in its boundary.
    canvas().moved.emit([{ id: 'web', position: { x: web.x + 40, y: web.y } }]);
    await settle();
    expect(place('web')).toMatchObject({ x: web.x + 40, y: web.y });
    expect(elementOf(document, 'web')?.parent).toBe('cloud');
    document.store.undo();
    expect(model(document)).toBe(before);

    canvas().moved.emit([{ id: 'cloud', position: { x: cloud.x, y: cloud.y + 500 } }]);
    await settle();
    expect(place('web')).toMatchObject({ x: web.x, y: web.y + 500 });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  const centerOf = (document: OpenDocument, id: string) => {
    const { x, y, width, height } = layoutDataFlowDiagram(model(document)).elements.get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const drop = async (id: string, at: { x: number; y: number }) => {
    canvas().moved.emit([{ id, position: at, at }]);
    await settle();
  };
  const marked = () =>
    [...element.querySelectorAll('cx-dfd-canvas .drop-target .name')].map((name) =>
      name.textContent?.trim(),
    );
  const spoken = () => element.querySelector('cx-dfd-canvas .announcement')!.textContent;

  it('marks the boundary that would take what is dragged, and none in a locked document', async () => {
    const document = await open();
    const over = async (id: string, target: string) => {
      canvas().draggedOver.emit({ ids: [id], at: centerOf(document, target) });
      await settle();
      return marked();
    };

    expect(await over('customer', 'later')).toEqual(['Later']);
    expect(await over('customer', 'web')).toEqual(['Cloud']);
    expect(await over('cloud', 'cloud')).toEqual([]);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);

    document.store.lock();
    expect(await over('customer', 'later')).toEqual([]);
  });

  it('drops an element into an empty boundary and out again, each as one step of undo', async () => {
    const document = await open();
    const before = model(document);

    await drop('orders', centerOf(document, 'later'));
    expect(elementOf(document, 'orders')?.parent).toBe('later');
    expect(spoken()).toBe('Orders moved into Later');
    expect(lineOf('save')).toMatchObject({ stroke: 'thick', endMarker: 'crossing' });
    document.store.undo();
    expect(model(document)).toBe(before);
    await settle();
    expect(lineOf('save')).toMatchObject({ endMarker: 'arrow' });

    await drop('web', { x: 4000, y: 4000 });
    expect(elementOf(document, 'web')).not.toHaveProperty('parent');
    expect(spoken()).toBe('Web moved out of Cloud');
    expect(lineOf('order')).toMatchObject({ endMarker: 'arrow' });
    expect(lineOf('save')).toMatchObject({ endMarker: 'crossing' });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('deletes the flows of an element with it, and brings all back in one step', async () => {
    const document = await open();
    const before = model(document);
    await select(document, 'web');

    element.querySelector<HTMLElement>('[data-action="delete"]')!.click();
    await settle();

    expect(elementOf(document, 'web')).toBeUndefined();
    expect(model(document).flows).toEqual([]);
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('changes nothing while the document is locked', async () => {
    const document = await open();
    const before = model(document);
    document.store.lock();
    await select(document, 'web');

    canvas().moved.emit([{ id: 'web', position: { x: 900, y: 900 } }]);
    canvas().deleteRequested.emit(['web']);
    for (const type of ['external', 'process', 'store', 'boundary']) action(type)?.click();
    await select(document, 'web');
    await press(element.querySelector('[data-cx-id="web"]')!, 'F2');
    await until(() => expect(field()).not.toBeNull());
    field()!.value = 'Mine';
    await press(field()!, 'Enter');

    expect(model(document)).toBe(before);
  });

  it('offers nothing to add and changes nothing in the view mode of a read-only file', async () => {
    const document = await open();
    const before = model(document);
    TestBed.inject(ViewMode).setReadOnly();
    document.store.lock();
    await settle();

    expect(action('process')).toBeNull();
    canvas().moved.emit([{ id: 'web', position: { x: 900, y: 900 } }]);
    canvas().deleteRequested.emit(['web']);
    await settle();
    expect(model(document)).toBe(before);
  });

  it('opens both forms and saves YAML, with all the canvas does not show', async () => {
    const text = SAMPLE.replace('name: Shop\n', 'name: Shop\ndescription: Not on the canvas.\n');
    host.writeFile('shop.dfd.json', JSON.stringify(parseDataFlowDiagram(text)));
    host.pickNext('shop.dfd.json');

    await TestBed.inject(DocumentFiles).open();
    await settle();
    const document = registry.active()!;
    await until(() => expect(canvas()['rendered']()).toBe(true));
    canvas().moved.emit([{ id: 'customer', position: { x: 700, y: 30 } }]);
    await settle();
    await TestBed.inject(DocumentFiles).saveAs(document);

    const saved = parseDataFlowDiagram(host.readFile('shop.dfd.yaml')!);
    expect(saved).toMatchObject({
      description: 'Not on the canvas.',
      flows: parseDataFlowDiagram(text).flows,
    });
    expect(saved.elements.find(({ id }) => id === 'customer')?.position).toEqual({ x: 700, y: 30 });
    expect(saved.elements.find(({ id }) => id === 'orders')?.color).toBe('blue');
  });

  it('says why a pasted data flow diagram is not taken', async () => {
    const document = await open();
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => 'kind: data-flow-diagram\nversion: 1\n' },
    });

    globalThis.document.body.dispatchEvent(paste);

    expect(document.store.notice()).toMatch(/^Nothing was pasted\./);
  });
});
