import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type DataFlowDiagram, parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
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
  - id: inner
    type: boundary
    name: Inner
    parent: cloud
  - id: web
    name: Web
    parent: cloud
  - id: orders
    type: store
    name: Orders
    parent: inner
  - id: later
    type: boundary
    name: Later
flows:
  - id: order
    from: customer
    to: orders
    text: order
    protocol: HTTPS
  - id: local
    from: customer
    to: customer
`;

describe('data flow diagram inspector', () => {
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
        provideEditorKinds(dataFlowDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    await dataFlowDiagramEditor.load();
    document_ = await TestBed.inject(DocumentRegistry).open(dataFlowDiagramEditor, {
      model: parseDataFlowDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as DataFlowDiagram;
  const item = (id: string) => model().elements.find((e) => e.id === id)!;
  const flow = (id: string) => model().flows.find((f) => f.id === id)!;
  const select = async (...ids: string[]) => {
    document_.injector.get(Selection).set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-dfd-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const options = (name: string) =>
    [...inspector().querySelectorAll<HTMLOptionElement>(`[name="${name}"] option`)].map((o) => [
      o.value,
      o.disabled,
    ]);
  const crossed = () =>
    [...inspector().querySelectorAll('.entries button')].map((b) => b.textContent.trim());
  const undo = async () => {
    document_.store.undo();
    await settle();
  };

  it('sets the name, description, color and boundary of an element, each as one undo step', async () => {
    await select('customer');
    const before = model();

    await change('name', 'Buyer');
    expect(item('customer').name).toBe('Buyer');
    await undo();
    expect(model()).toEqual(before);

    await change('description', ' Orders goods. ');
    expect(item('customer').description).toBe('Orders goods.');
    await undo();
    expect(model()).toEqual(before);

    inspector().querySelector<HTMLButtonElement>('[aria-label="blue"]')!.click();
    await settle();
    expect(item('customer').color).toBe('blue');
    await undo();
    expect(model()).toEqual(before);

    await change('parent', 'later');
    expect(item('customer').parent).toBe('later');
    await undo();
    expect(model()).toEqual(before);
  });

  it('keeps the name of an element when it is emptied', async () => {
    await select('web');

    await change('name', '  ');

    expect(item('web').name).toBe('Web');
    expect(field('name').value).toBe('Web');
    expect(document_.store.canUndo()).toBe(false);
  });

  it('changes the type, and says that a boundary takes the flows along', async () => {
    await select('customer');

    await change('type', 'boundary');

    expect(item('customer').type).toBe('boundary');
    expect(model().flows).toEqual([]);
    expect(inspector().querySelector('.announcement')!.textContent).toBe('2 flows removed');
    await undo();
    expect(item('customer').type).toBe('external');
    expect(model().flows.map((f) => f.id)).toEqual(['order', 'local']);
  });

  it('offers no other type for a boundary with content, and says why', async () => {
    await select('cloud');

    expect(options('type')).toEqual([
      ['external', true],
      ['process', true],
      ['store', true],
      ['boundary', false],
    ]);
    const hint = inspector().querySelector('.hint')!;
    expect(hint.textContent).toContain('cannot get another type');
    expect(field('type').getAttribute('aria-describedby')).toBe(hint.id);

    await select('later');

    expect(options('type').some(([, disabled]) => disabled)).toBe(false);
    expect(inspector().querySelector('.hint')).toBeNull();
  });

  it('sets the text, protocol and ends of a flow, each as one undo step', async () => {
    await select('order');
    const before = model();

    for (const [name, value] of [
      ['text', 'invoice'],
      ['protocol', 'AMQP'],
      ['from', 'web'],
      ['to', 'web'],
    ] as const) {
      await change(name, value);
      expect(flow('order')[name]).toBe(value);
      await undo();
      expect(model()).toEqual(before);
    }

    await change('protocol', '');
    expect(flow('order')).not.toHaveProperty('protocol');
  });

  it('offers no boundary as an end of a flow', async () => {
    await select('order');

    expect(options('from').map(([id]) => id)).toEqual(['customer', 'web', 'orders']);
    expect(options('to').map(([id]) => id)).toEqual(['customer', 'web', 'orders']);
  });

  it('lists the trust boundaries a flow crosses, in the order the data passes them', async () => {
    await select('order');

    expect(crossed()).toEqual(['Cloud', 'Inner']);

    await change('to', 'web');
    expect(crossed()).toEqual(['Cloud']);

    await select('local');
    expect(crossed()).toEqual([]);
    expect(inspector().textContent).toContain('None');
  });

  it('selects a crossed boundary from the list', async () => {
    await select('order');

    inspector().querySelector<HTMLButtonElement>('.entries button')!.click();
    await settle();

    expect(document_.injector.get(Selection).ids()).toEqual(['cloud']);
  });

  it('sets the name, description, direction and spacing of the diagram, each as one undo step', async () => {
    const before = model();

    for (const [name, value] of [
      ['name', 'Checkout'],
      ['description', 'How an order is paid.'],
      ['direction', 'left-right'],
      ['spacing', 'compact'],
    ] as const) {
      await change(name, value);
      expect(model()[name]).toBe(value);
      await undo();
      expect(model()).toEqual(before);
    }

    await change('name', ' ');
    expect(model().name).toBe('Shop');
    expect(field('name').value).toBe('Shop');
    expect(document_.store.canUndo()).toBe(false);
  });

  it('colors several elements and puts them into a boundary', async () => {
    await select('customer', 'web');

    inspector().querySelector<HTMLButtonElement>('[aria-label="blue"]')!.click();
    await settle();

    expect([item('customer').color, item('web').color]).toEqual(['blue', 'blue']);

    field('parent').value = 'later';
    inspector().querySelector<HTMLButtonElement>('[data-action="move-into"]')!.click();
    await settle();

    expect([item('customer').parent, item('web').parent]).toEqual(['later', 'later']);
  });

  it.each([
    ['view mode', () => TestBed.inject(ViewMode).toggle()],
    ['a locked document', () => document_.store.lock()],
  ])('shows the values and offers no change in %s', async (_, enter) => {
    const disabled = () =>
      [...inspector().querySelectorAll('input, select, textarea, [role="radio"]')].map((e) =>
        e.matches(':disabled'),
      );
    const deletes = () => inspector().querySelector('.footer button');
    enter();

    for (const [ids, name, value] of [
      [['order'], 'protocol', 'HTTPS'],
      [['web'], 'name', 'Web'],
      [[], 'name', 'Shop'],
      [['customer', 'web'], 'parent', ''],
    ] as const) {
      await select(...ids);

      expect(field(name).value).toBe(value);
      expect(disabled().length).toBeGreaterThan(0);
      expect(disabled()).not.toContain(false);
      expect(deletes()).toBeNull();
    }
  });

  it('keeps the list of crossed boundaries usable in view mode', async () => {
    TestBed.inject(ViewMode).toggle();
    await select('order');

    expect(inspector().querySelector('.entries button')!.matches(':disabled')).toBe(false);
  });
});
